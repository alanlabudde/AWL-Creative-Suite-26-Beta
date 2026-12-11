import type { GiraffeTier } from "../../shared/giraffeMode";

export interface CosmodialStar {
  ra: number;
  dec: number;
  mag: number;
  bv: number;
}

export interface NightSkyTierSettings {
  maxStars: number;
  maxMagnitude: number;
  width: number;
  height: number;
}

export interface CosmodialPointStar {
  direction: [number, number, number];
  magnitude: number;
  color: [number, number, number];
  alphaScale: number;
}

export interface CosmodialStarSizeConstants {
  REF_FOV: number;
  MAX_ZOOM_SCALE: number;
  STAR_BASE_R: number;
  STAR_MAG_SHRINK: number;
  STAR_MAX_R: number;
  STAR_MIN_R: number;
  STAR_DIM_EXP: number;
}

export interface CosmodialSkyAssets {
  /** Starless gradient used behind the Three.js scene. */
  backgroundCanvas: HTMLCanvasElement;
  /** Equirectangular copy used for the lake/environment reflection. */
  reflectionCanvas: HTMLCanvasElement;
  /** Magnitude-tagged stars drawn as GPU points in the visible sky. */
  pointStars: CosmodialPointStar[];
  starSizeConstants: CosmodialStarSizeConstants;
  zoomScaleForFov: (fov: number) => number;
}

export interface CosmodialConstellationSky {
  linePositions: Float32Array;
  labels: Array<{
    name: string;
    direction: [number, number, number];
  }>;
}

export interface CelestialObserverLocation {
  latitude: number;
  longitude: number;
  elevationMeters?: number;
  label?: string;
}

export const DEFAULT_OBSERVER_LOCATION: Required<CelestialObserverLocation> = {
  latitude: 35.9606,
  longitude: -83.9207,
  elevationMeters: 270,
  label: "Knoxville, TN",
};

/** Public assets follow the artifact prefix; file URLs let the same modules run in Node tests. */
export function cosmodialAssetUrl(path: string): string {
  const relative = path.replace(/^\/+/, "");
  if (typeof window === "undefined") {
    return new URL(`../../../public/cosmodial/${relative}`, import.meta.url).href;
  }
  const base = import.meta.env?.BASE_URL ?? "/";
  return new URL(`${base.replace(/\/?$/, "/")}cosmodial/${relative}`, window.location.origin).href;
}

export function worldDirectionToEnu(direction: [number, number, number]): [number, number, number] {
  return [direction[0], direction[2], direction[1]];
}

interface CosmodialObserver {
  [key: string]: unknown;
}

interface CosmodialTime {
  [key: string]: unknown;
}

interface CosmodialAstroModule {
  makeObserver(latitude: number, longitude: number, heightMeters?: number): CosmodialObserver;
  makeTime(date: Date): CosmodialTime;
  altAzOfStar(
    raDegJ2000: number,
    decDegJ2000: number,
    observer: CosmodialObserver,
    time: CosmodialTime,
  ): { alt: number; az: number };
}

interface CosmodialStarStyleModule {
  STAR_CONSTS: CosmodialStarSizeConstants;
  bvToRGB(bv: number): { r: number; g: number; b: number };
  colorBrightness(color: { r: number; g: number; b: number }): number;
  starSize(magnitude: number, zoom?: number): { radius: number; alpha: number };
  zoomScale(fov: number): number;
}

const TAU = Math.PI * 2;

export const DEFAULT_NIGHT_SKY_BACKGROUND_COLOR = "#0b2a5c";
const NIGHT_GRADIENT_PROFILE = [
  { offset: 0, channelScale: [2 / 16, 7 / 29, 19 / 50] },
  { offset: 0.34, channelScale: [7 / 16, 16 / 29, 31 / 50] },
  { offset: 0.5, channelScale: [1, 1, 1] },
  { offset: 0.66, channelScale: [7 / 16, 16 / 29, 31 / 50] },
  { offset: 1, channelScale: [2 / 16, 7 / 29, 19 / 50] },
] as const;

const TIER_SETTINGS: Record<GiraffeTier, NightSkyTierSettings> = {
  full: { maxStars: 4_500, maxMagnitude: 5.8, width: 2048, height: 1024 },
  balanced: { maxStars: 2_200, maxMagnitude: 5.0, width: 1024, height: 512 },
  turbo: { maxStars: 900, maxMagnitude: 4.2, width: 1024, height: 512 },
};

let catalogPromise: Promise<CosmodialStar[]> | null = null;
let constellationCatalogPromise: Promise<unknown[]> | null = null;
let astroPromise: Promise<CosmodialAstroModule> | null = null;
let starStylePromise: Promise<CosmodialStarStyleModule> | null = null;

export function getNightSkyTierSettings(tier: GiraffeTier): NightSkyTierSettings {
  return TIER_SETTINGS[tier];
}

export function normalizeNightSkyColor(color: string): string {
  return /^#[\da-f]{6}$/i.test(color) ? color.toLowerCase() : DEFAULT_NIGHT_SKY_BACKGROUND_COLOR;
}

export function getNightSkyGradientStops(color: string = DEFAULT_NIGHT_SKY_BACKGROUND_COLOR): {
  offset: number;
  color: string;
}[] {
  const normalizedColor = normalizeNightSkyColor(color);
  const channels = [
    Number.parseInt(normalizedColor.slice(1, 3), 16),
    Number.parseInt(normalizedColor.slice(3, 5), 16),
    Number.parseInt(normalizedColor.slice(5, 7), 16),
  ];
  return NIGHT_GRADIENT_PROFILE.map(({ offset, channelScale }) => ({
    offset,
    color: `#${channels.map((channel, index) => Math.round(channel * channelScale[index]).toString(16).padStart(2, "0")).join("")}`,
  }));
}

export function getStarDrawingRadii(relativeBrightness: number, pixelScale: number): {
  coreRadius: number;
  haloRadius: number;
} {
  const brightness = Math.max(0, Math.min(1, relativeBrightness));
  return {
    // These marks are only for the reflection map: sub-pixel cores were averaging away
    // during environment-map filtering, so give them enough area to survive the PMREM.
    coreRadius: (0.5 + brightness * 0.35) * pixelScale,
    haloRadius: (0.65 + brightness * 0.35) * pixelScale,
  };
}

/** Convert the standard astronomical azimuth convention to Flying World's axes. */
export function altAzToWorldDirection(altitudeDegrees: number, azimuthDegrees: number): [number, number, number] {
  const altitude = altitudeDegrees * Math.PI / 180;
  const azimuth = azimuthDegrees * Math.PI / 180;
  const horizontal = Math.cos(altitude);
  return [
    horizontal * Math.sin(azimuth), // East = +X
    Math.sin(altitude),             // Up = +Y
    horizontal * Math.cos(azimuth), // North = +Z
  ];
}

export function clipConstellationSegmentToHorizon(
  startDirection: [number, number, number],
  startAltitudeDegrees: number,
  endDirection: [number, number, number],
  endAltitudeDegrees: number,
): [[number, number, number], [number, number, number]] | null {
  if (!Number.isFinite(startAltitudeDegrees) || !Number.isFinite(endAltitudeDegrees)
    || (startAltitudeDegrees < 0 && endAltitudeDegrees < 0)) return null;

  const clipBelowPoint = (
    above: [number, number, number],
    below: [number, number, number],
    aboveAltitude: number,
    belowAltitude: number,
  ): [number, number, number] => {
    const fraction = aboveAltitude / (aboveAltitude - belowAltitude);
    const x = above[0] + (below[0] - above[0]) * fraction;
    const z = above[2] + (below[2] - above[2]) * fraction;
    const length = Math.hypot(x, z) || 1;
    return [x / length, 0, z / length];
  };

  if (startAltitudeDegrees < 0) {
    return [clipBelowPoint(endDirection, startDirection, endAltitudeDegrees, startAltitudeDegrees), endDirection];
  }
  if (endAltitudeDegrees < 0) {
    return [startDirection, clipBelowPoint(startDirection, endDirection, startAltitudeDegrees, endAltitudeDegrees)];
  }
  return [startDirection, endDirection];
}

function loadConstellationCatalog(): Promise<unknown[]> {
  if (!constellationCatalogPromise) {
    constellationCatalogPromise = fetch(cosmodialAssetUrl("data/constellations.json"))
      .then(async response => {
        if (!response.ok) throw new Error(`Cosmodial constellation request failed (${response.status}).`);
        const data: unknown = await response.json();
        if (!Array.isArray(data)) throw new Error("Cosmodial constellation data has an invalid format.");
        return data;
      })
      .catch(error => {
        constellationCatalogPromise = null;
        throw error;
      });
  }
  return constellationCatalogPromise;
}

function readRaDec(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const ra = value[0];
  const dec = value[1];
  if (typeof ra !== "number" || typeof dec !== "number"
    || !Number.isFinite(ra) || !Number.isFinite(dec)) return null;
  return [ra, dec];
}

export async function createCosmodialConstellationSky(
  timestamp: Date,
  location: CelestialObserverLocation = DEFAULT_OBSERVER_LOCATION,
): Promise<CosmodialConstellationSky> {
  const [catalog, astro] = await Promise.all([
    loadConstellationCatalog(),
    loadCosmodialAstro(),
  ]);
  const observer = astro.makeObserver(
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const time = astro.makeTime(timestamp);
  const linePositions: number[] = [];
  const labels: CosmodialConstellationSky["labels"] = [];

  for (const entry of catalog) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as { name?: unknown; label?: unknown; lines?: unknown };
    if (typeof record.name !== "string") continue;
    const labelCoord = readRaDec(record.label);
    if (labelCoord) {
      const altAz = astro.altAzOfStar(labelCoord[0], labelCoord[1], observer, time);
      if (Number.isFinite(altAz.alt) && Number.isFinite(altAz.az) && altAz.alt >= 0) {
        labels.push({ name: record.name, direction: altAzToWorldDirection(altAz.alt, altAz.az) });
      }
    }

    if (!Array.isArray(record.lines)) continue;
    for (const polyline of record.lines) {
      if (!Array.isArray(polyline) || polyline.length < 2) continue;
      let previous: { direction: [number, number, number]; altitude: number } | null = null;
      for (const rawCoord of polyline) {
        const coord = readRaDec(rawCoord);
        if (!coord) {
          previous = null;
          continue;
        }
        const altAz = astro.altAzOfStar(coord[0], coord[1], observer, time);
        if (!Number.isFinite(altAz.alt) || !Number.isFinite(altAz.az)) {
          previous = null;
          continue;
        }
        const current = { direction: altAzToWorldDirection(altAz.alt, altAz.az), altitude: altAz.alt };
        if (previous) {
          const clipped = clipConstellationSegmentToHorizon(
            previous.direction,
            previous.altitude,
            current.direction,
            current.altitude,
          );
          if (clipped) linePositions.push(...clipped[0], ...clipped[1]);
        }
        previous = current;
      }
    }
  }

  return { linePositions: Float32Array.from(linePositions), labels };
}

/** Three.js equirectangular mapping, returned as top-left-origin canvas pixel coordinates. */
export function directionToEquirectCanvasPoint(
  direction: [number, number, number],
  width: number,
  height: number,
): { x: number; y: number } {
  const [east, up, north] = direction;
  const u = Math.atan2(north, east) / TAU + 0.5;
  const v = Math.asin(Math.max(-1, Math.min(1, up))) / Math.PI + 0.5;
  return {
    x: ((u % 1) + 1) % 1 * width,
    y: (1 - v) * height,
  };
}

function loadStarCatalog(): Promise<CosmodialStar[]> {
  if (!catalogPromise) {
    catalogPromise = fetch(cosmodialAssetUrl("data/stars.json"))
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Cosmodial star catalog request failed (${response.status}).`);
        }
        const raw: unknown = await response.json();
        if (!Array.isArray(raw)) throw new Error("Cosmodial star catalog has an invalid format.");

        return raw
          .filter((entry): entry is CosmodialStar => {
            if (typeof entry !== "object" || entry === null) return false;
            const candidate = entry as Partial<CosmodialStar>;
            return Number.isFinite(candidate.ra)
              && Number.isFinite(candidate.dec)
              && Number.isFinite(candidate.mag)
              && Number.isFinite(candidate.bv)
              && (candidate.mag as number) <= TIER_SETTINGS.full.maxMagnitude;
          })
          .map(entry => ({ ra: entry.ra, dec: entry.dec, mag: entry.mag, bv: entry.bv }))
          .sort((a, b) => a.mag - b.mag);
      })
      .catch(error => {
        catalogPromise = null;
        throw error;
      });
  }
  return catalogPromise;
}

function loadCosmodialAstro(): Promise<CosmodialAstroModule> {
  if (!astroPromise) {
    const moduleUrl = cosmodialAssetUrl("js/core/astro.js");
    astroPromise = import(/* @vite-ignore */ moduleUrl) as Promise<CosmodialAstroModule>;
    astroPromise = astroPromise.catch(error => {
      astroPromise = null;
      throw error;
    });
  }
  return astroPromise;
}

function loadCosmodialStarStyle(): Promise<CosmodialStarStyleModule> {
  if (!starStylePromise) {
    const moduleUrl = cosmodialAssetUrl("js/render/starstyle.js");
    starStylePromise = import(/* @vite-ignore */ moduleUrl) as Promise<CosmodialStarStyleModule>;
    starStylePromise = starStylePromise.catch(error => {
      starStylePromise = null;
      throw error;
    });
  }
  return starStylePromise;
}

function paintNightGradient(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
): void {
  const sky = context.createLinearGradient(0, 0, 0, height);
  for (const stop of getNightSkyGradientStops(color)) sky.addColorStop(stop.offset, stop.color);
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
}

export function createNightSkyBackgroundCanvas(
  width = 1024,
  height = 512,
  color = DEFAULT_NIGHT_SKY_BACKGROUND_COLOR,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the night-sky background canvas.");
  paintNightGradient(context, width, height, color);
  return canvas;
}

export async function createCosmodialSkyAssets(
  tier: GiraffeTier,
  timestamp: Date,
  nightSkyColor = DEFAULT_NIGHT_SKY_BACKGROUND_COLOR,
  location: CelestialObserverLocation = DEFAULT_OBSERVER_LOCATION,
): Promise<CosmodialSkyAssets> {
  const settings = getNightSkyTierSettings(tier);
  const [stars, astro, starStyle] = await Promise.all([
    loadStarCatalog(),
    loadCosmodialAstro(),
    loadCosmodialStarStyle(),
  ]);
  const observer = astro.makeObserver(
    location.latitude,
    location.longitude,
    location.elevationMeters ?? 0,
  );
  const time = astro.makeTime(timestamp);
  const selectedStars = stars.slice(0, settings.maxStars);

  const backgroundCanvas = createNightSkyBackgroundCanvas(settings.width, settings.height, nightSkyColor);

  const reflectionCanvas = document.createElement("canvas");
  reflectionCanvas.width = settings.width;
  reflectionCanvas.height = settings.height;
  const context = reflectionCanvas.getContext("2d");
  if (!context) throw new Error("Could not create the night-sky reflection canvas.");
  paintNightGradient(context, settings.width, settings.height, nightSkyColor);

  const pixelScale = settings.width / 1024;
  const pointStars: CosmodialPointStar[] = [];
  for (const star of selectedStars) {
    const { alt, az } = astro.altAzOfStar(star.ra, star.dec, observer, time);
    if (!Number.isFinite(alt) || !Number.isFinite(az)) continue;
    const direction = altAzToWorldDirection(alt, az);
    const point = directionToEquirectCanvasPoint(direction, settings.width, settings.height);
    const starRgb = starStyle.bvToRGB(star.bv);
    const alphaScale = starStyle.colorBrightness(starRgb);
    pointStars.push({
      direction,
      magnitude: star.mag,
      color: [starRgb.r / 255, starRgb.g / 255, starRgb.b / 255],
      alphaScale,
    });
    const relativeBrightness = Math.max(
      0,
      Math.min(1, (settings.maxMagnitude - star.mag) / Math.max(1, settings.maxMagnitude + 1.5)),
    );
    const magnitudeAlpha = starStyle.starSize(star.mag).alpha;
    const haloAlpha = magnitudeAlpha * alphaScale;
    const { r: red, g: green, b: blue } = starRgb;
    const coreRed = Math.round(red + (255 - red) * 0.8);
    const coreGreen = Math.round(green + (255 - green) * 0.8);
    const coreBlue = Math.round(blue + (255 - blue) * 0.8);
    const coreAlpha = magnitudeAlpha * (0.8 + relativeBrightness * 0.2);

    const { coreRadius, haloRadius } = getStarDrawingRadii(relativeBrightness, pixelScale);
    const drawStar = (x: number) => {
      const halo = context.createRadialGradient(
        x,
        point.y,
        coreRadius * 0.35,
        x,
        point.y,
        haloRadius,
      );
      halo.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${haloAlpha * 0.1})`);
      halo.addColorStop(0.55, `rgba(${red}, ${green}, ${blue}, ${haloAlpha * 0.025})`);
      halo.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      context.fillStyle = halo;
      context.fillRect(x - haloRadius, point.y - haloRadius, haloRadius * 2, haloRadius * 2);

      context.fillStyle = `rgba(${coreRed}, ${coreGreen}, ${coreBlue}, ${coreAlpha})`;
      context.beginPath();
      context.arc(x, point.y, coreRadius, 0, TAU);
      context.fill();
    };

    drawStar(point.x);
    if (point.x < haloRadius + 1) {
      drawStar(point.x + settings.width);
    } else if (point.x > settings.width - haloRadius - 1) {
      drawStar(point.x - settings.width);
    }
  }

  return {
    backgroundCanvas,
    reflectionCanvas,
    pointStars,
    starSizeConstants: starStyle.STAR_CONSTS,
    zoomScaleForFov: starStyle.zoomScale,
  };
}

/** Backwards-compatible helper for callers that only need the reflection texture. */
export async function createCosmodialStarCanvas(
  tier: GiraffeTier,
  timestamp: Date,
  nightSkyColor = DEFAULT_NIGHT_SKY_BACKGROUND_COLOR,
): Promise<HTMLCanvasElement> {
  return (await createCosmodialSkyAssets(tier, timestamp, nightSkyColor)).reflectionCanvas;
}
