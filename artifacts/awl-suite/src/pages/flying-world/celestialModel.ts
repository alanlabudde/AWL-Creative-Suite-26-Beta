import {
  altAzToWorldDirection, cosmodialAssetUrl, DEFAULT_OBSERVER_LOCATION, worldDirectionToEnu,
  type CelestialObserverLocation,
} from "./cosmodialSky.ts";

export type Vec3Tuple = [number, number, number];
type Time = object;
type Observer = object;
type AltAz = { alt: number; az: number };
interface Astro {
  Body: Record<string, string>;
  makeTime(date: Date): Time;
  makeObserver(lat: number, lon: number, height?: number): Observer;
  altAzOfBody(body: string, observer: Observer, time: Time): AltAz;
  altAzOfStar(ra: number, dec: number, observer: Observer, time: Time): AltAz;
  bodyAngularRadiusDeg(body: string, observer: Observer, time: Time): number;
  bodyMagnitude(body: string, time: Time): number;
  bodyPhaseAngleDeg(body: string, time: Time): number;
  northPoleJ2000(body: string, time: Time): { raDeg: number; decDeg: number };
  moonLibrationDeg(time: Time): { lonDeg: number; latDeg: number };
  moonPhaseInfo(time: Time): { illumPct: number; phaseName: string };
  lunarShadow(observer: Observer, time: Time): { altaz: AltAz; umbraDeg: number; penumbraDeg: number };
  horToEqjRotation(observer: Observer, time: Time): number[][];
  eqjToGalRotation(): number[][];
}
export interface Atmosphere {
  zenithColor: Vec3Tuple;
  horizonColor: Vec3Tuple;
  belowZenithColor: Vec3Tuple;
  belowHorizonColor: Vec3Tuple;
  sunGlowColor: Vec3Tuple;
  sunGlowStrength: number;
  mwVisibility: number;
  horizonAirglow: number;
  belowAirglow: number;
  starDayFade: number;
  extinction: number;
}
interface AtmosphereModule {
  skyParams(alt: number): Atmosphere;
  eclipseDeepFraction(obscuration: number): number;
  eclipseDarkenedSunAlt(alt: number, obscuration: number): number;
  skyVeil(ray: Vec3Tuple, sun: Vec3Tuple, params: Atmosphere): Vec3Tuple;
  enuToGalMatrix(hor: number[][], gal: number[][]): Float32Array;
}
interface MoonModule {
  altazSepDeg(a: AltAz, b: AltAz): number;
  discObscuration(separation: number, sunRadius: number, moonRadius: number): number;
}
interface Astronomy {
  MoonPhase(time: Date): number;
  SearchMoonPhase(angle: number, start: Date, days: number): { date: Date } | null;
}
interface Modules { astro: Astro; atmosphere: AtmosphereModule; moon: MoonModule; astronomy: Astronomy }
let modulesPromise: Promise<Modules> | null = null;
export function loadCelestialModules(): Promise<Modules> {
  if (!modulesPromise) {
    const load = (path: string) => import(/* @vite-ignore */ cosmodialAssetUrl(path));
    modulesPromise = Promise.all([
      load("js/core/astro.js"), load("js/render/atmosphere.js"),
      load("js/core/moon.js"), load("js/vendor/astronomy.js"),
    ]).then(([astro, atmosphere, moon, astronomy]) => ({ astro, atmosphere, moon, astronomy }))
      .catch(error => { modulesPromise = null; throw error; });
  }
  return modulesPromise;
}

export interface CelestialBody {
  name: string;
  direction: Vec3Tuple;
  altDeg: number;
  azDeg: number;
  radiusDeg: number;
  color: string;
  magnitude: number;
}
export interface CelestialSnapshot {
  timestampMs: number;
  observer: CelestialObserverLocation;
  sun: CelestialBody;
  moon: CelestialBody & {
    phaseAngleDeg: number;
    phaseName: string;
    illumination: number;
    poleDirection: Vec3Tuple;
    libration: { lonDeg: number; latDeg: number };
    veil: Vec3Tuple;
    shadow: { direction: Vec3Tuple; umbraDeg: number; penumbraDeg: number } | null;
  };
  planets: CelestialBody[];
  atmosphere: Atmosphere;
  enuToGal: Float32Array;
  obscuration: number;
}

export function validateObserver(location: CelestialObserverLocation): CelestialObserverLocation {
  if (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90
    || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180
    || !Number.isFinite(location.elevationMeters ?? 0)) {
    throw new Error("Enter latitude −90 to 90 and longitude −180 to 180.");
  }
  return { ...location, elevationMeters: location.elevationMeters ?? 0 };
}

export async function getCelestialSnapshot(
  date: Date, location = DEFAULT_OBSERVER_LOCATION as CelestialObserverLocation,
): Promise<CelestialSnapshot> {
  if (!Number.isFinite(date.getTime())) throw new Error("Choose a valid date and time.");
  const resolved = validateObserver(location);
  const { astro, atmosphere, moon } = await loadCelestialModules();
  const observer = astro.makeObserver(resolved.latitude, resolved.longitude, resolved.elevationMeters);
  const time = astro.makeTime(date);
  const body = (name: string, color: string): CelestialBody => {
    const key = astro.Body[name];
    const aa = astro.altAzOfBody(key, observer, time);
    return {
      name, color, altDeg: aa.alt, azDeg: aa.az,
      direction: altAzToWorldDirection(aa.alt, aa.az),
      radiusDeg: astro.bodyAngularRadiusDeg(key, observer, time),
      magnitude: name === "Sun" ? -26.7 : astro.bodyMagnitude(key, time),
    };
  };
  const sun = body("Sun", "#ffd27f");
  const moonBody = body("Moon", "#eeeeee");
  const obscuration = moon.discObscuration(
    moon.altazSepDeg({ alt: sun.altDeg, az: sun.azDeg }, { alt: moonBody.altDeg, az: moonBody.azDeg }),
    sun.radiusDeg, moonBody.radiusDeg,
  );
  const params = atmosphere.skyParams(atmosphere.eclipseDarkenedSunAlt(sun.altDeg, obscuration));
  params.sunGlowStrength *= 1 - atmosphere.eclipseDeepFraction(obscuration);
  const phaseInfo = astro.moonPhaseInfo(time);
  const pole = astro.northPoleJ2000(astro.Body.Moon, time);
  // A pole is a direction, not a refracted celestial body's apparent position.
  const poleAa = astro.altAzOfStar(pole.raDeg, pole.decDeg, observer, time);
  const shadow = astro.lunarShadow(observer, time);
  const shadowVisible = moon.altazSepDeg(shadow.altaz, { alt: moonBody.altDeg, az: moonBody.azDeg })
    < shadow.penumbraDeg + moonBody.radiusDeg;
  return {
    timestampMs: date.getTime(), observer: resolved, sun,
    moon: {
      ...moonBody, phaseAngleDeg: astro.bodyPhaseAngleDeg(astro.Body.Moon, time),
      phaseName: phaseInfo.phaseName, illumination: phaseInfo.illumPct,
      poleDirection: altAzToWorldDirection(poleAa.alt, poleAa.az),
      libration: astro.moonLibrationDeg(time),
      veil: atmosphere.skyVeil(worldDirectionToEnu(moonBody.direction), worldDirectionToEnu(sun.direction), params),
      shadow: shadowVisible ? { direction: altAzToWorldDirection(shadow.altaz.alt, shadow.altaz.az),
        umbraDeg: shadow.umbraDeg, penumbraDeg: shadow.penumbraDeg } : null,
    },
    planets: [
      ["Mercury", "#b0a48f"], ["Venus", "#fff4d6"], ["Mars", "#ff6a4d"],
      ["Jupiter", "#e3c8a0"], ["Saturn", "#e8d9a0"],
    ].map(([name, color]) => body(name, color)),
    atmosphere: params,
    enuToGal: atmosphere.enuToGalMatrix(astro.horToEqjRotation(observer, time), astro.eqjToGalRotation()),
    obscuration,
  };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (a: number, b: number, n: number) => { const t = clamp01((n - a) / (b - a)); return t * t * (3 - 2 * t); };
export function computeAstronomicalSunlight(alt: number, intensity: number, shadows: boolean) {
  const safeAlt = Number.isFinite(alt) ? alt : -90;
  const horizon = smooth(0, 4, safeAlt);
  const shadowStrength = smooth(0.25, 5, safeAlt);
  return {
    intensity: Math.max(0, Number.isFinite(intensity) ? intensity : 0) * horizon,
    castShadow: shadows && shadowStrength > 0.001 && horizon > 0,
    shadowStrength,
    lowSunWarmth: (1 - smooth(0, 16, safeAlt)) * 0.65,
  };
}

/** One revision owns snapshot loads and preset searches, including cancellation by Live / Now. */
export class CelestialSession {
  revision = 0;
  invalidate() { return ++this.revision; }
  isCurrent(revision: number) { return revision === this.revision; }
}

export const MOON_PHASE_PRESETS = [
  { icon: "🌑", label: "New Moon", angle: 0 },
  { icon: "🌒", label: "Waxing crescent", angle: 45 },
  { icon: "🌓", label: "First quarter", angle: 90 },
  { icon: "🌔", label: "Waxing gibbous", angle: 135 },
  { icon: "🌕", label: "Full Moon", angle: 180 },
  { icon: "🌖", label: "Waning gibbous", angle: 225 },
  { icon: "🌗", label: "Last quarter", angle: 270 },
  { icon: "🌘", label: "Waning crescent", angle: 315 },
] as const;
export const SUN_PRESETS = [
  { id: "dawn", icon: "🌄", label: "Dawn" },
  { id: "sunrise", icon: "🌅", label: "Sunrise" },
  { id: "morning", icon: "☀️", label: "Morning" },
  { id: "noon", icon: "🌞", label: "Solar noon" },
  { id: "afternoon", icon: "☀️", label: "Afternoon" },
  { id: "sunset", icon: "🌇", label: "Sunset" },
  { id: "dusk", icon: "🌆", label: "Dusk" },
  { id: "night", icon: "🌃", label: "Night" },
] as const;
export type SunPreset = typeof SUN_PRESETS[number]["id"];
const HOUR = 3_600_000;
export const phaseDifference = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Searches physical lunar elongation (0..360), NOT the renderer's illumination angle (0..180). */
export async function resolveMoonPreview(
  angle: number, anchor: Date, location: CelestialObserverLocation, daytime = false,
): Promise<Date> {
  const { astronomy, astro } = await loadCelestialModules();
  const event = astronomy.SearchMoonPhase(angle, anchor, 35);
  if (!event) throw new Error("No matching Moon phase was found in the next 35 days.");
  const observer = astro.makeObserver(location.latitude, location.longitude, location.elevationMeters ?? 0);
  let best = event.date.getTime();
  let score = Infinity;
  // Small phase tolerance permits a visible preview near the exact phase; never invent a Moon position.
  const range = daytime ? 24 : 12;
  for (let halfHour = -range * 2; halfHour <= range * 2; halfHour++) {
    const ms = event.date.getTime() + halfHour * HOUR / 2;
    if (ms < anchor.getTime()) continue;
    const date = new Date(ms);
    const time = astro.makeTime(date);
    const alt = astro.altAzOfBody(astro.Body.Moon, observer, time).alt;
    const sunAlt = astro.altAzOfBody(astro.Body.Sun, observer, time).alt;
    const diff = phaseDifference(astronomy.MoonPhase(date), angle);
    const penalty = Math.max(0, 10 - alt) * 4 + (daytime ? Math.max(0, 10 - sunAlt) * 5 : 0);
    const nextScore = diff + penalty;
    if (nextScore < score) { score = nextScore; best = ms; }
  }
  return new Date(best);
}

/** Finds the next local solar maximum, then searches its rising/setting half-day. */
export async function resolveSunPreview(
  stage: SunPreset, anchor: Date, location: CelestialObserverLocation,
): Promise<Date> {
  const { astro } = await loadCelestialModules();
  const observer = astro.makeObserver(location.latitude, location.longitude, location.elevationMeters ?? 0);
  const altitude = (ms: number) => astro.altAzOfBody(astro.Body.Sun, observer, astro.makeTime(new Date(ms))).alt;
  const start = anchor.getTime();
  let noon = start, peak = -Infinity;
  for (let ms = start; ms <= start + 24 * HOUR; ms += HOUR / 6) {
    const alt = altitude(ms);
    if (alt > peak) { peak = alt; noon = ms; }
  }
  for (let ms = noon - HOUR / 4, end = noon + HOUR / 4; ms <= end; ms += 60_000) {
    const alt = altitude(ms);
    if (alt > peak) { peak = alt; noon = ms; }
  }
  if (stage === "noon") return new Date(noon);
  let from = noon - 12 * HOUR, to = noon;
  let target = stage === "dawn" ? -6 : stage === "sunrise" ? 0.3 : Math.min(25, Math.max(1, peak * 0.65));
  if (["afternoon", "sunset", "dusk", "night"].includes(stage)) {
    from = noon; to = noon + 12 * HOUR;
    target = stage === "sunset" ? 0.3 : stage === "dusk" ? -6 : stage === "night" ? -90 : target;
  }
  let best = from, error = Infinity;
  for (let ms = from; ms <= to; ms += 60_000) {
    const diff = Math.abs(altitude(ms) - target);
    if (diff < error) { error = diff; best = ms; }
  }
  if (stage !== "night" && error > 2) {
    throw new Error("That Sun stage does not occur at this location near this date (polar day/night).");
  }
  return new Date(best);
}

export function starSnapshotKey(date: Date, location: CelestialObserverLocation) {
  return `${location.latitude}:${location.longitude}:${location.elevationMeters ?? 0}:${Math.floor(date.getTime() / 600_000)}`;
}
