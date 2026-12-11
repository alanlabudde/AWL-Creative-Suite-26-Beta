import * as THREE from "three";
import type { CosmodialConstellationSky } from "./cosmodialSky";
import type { FlyingWorldTelemetry } from "./FlyingWorldEngine";

const readoutRightScratch = new THREE.Vector3();
const readoutUpScratch = new THREE.Vector3();
const readoutForwardScratch = new THREE.Vector3();
const targetDirectionScratch = new THREE.Vector3();
const targetForwardScratch = new THREE.Vector3();

export interface FlightHudReadout {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  sprite: THREE.Sprite;
}

function makeTextTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D, width: number, height: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create a Flying World HUD canvas.");
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function makeHudSprite(
  texture: THREE.Texture,
  renderOrder: number,
  depthTest = false,
): THREE.Sprite {
  const material = new THREE.SpriteMaterial({
    map: texture,
    color: "#ffffff",
    transparent: true,
    depthTest,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = renderOrder;
  sprite.frustumCulled = false;
  return sprite;
}

function makeConstellationLabelTexture(name: string): THREE.CanvasTexture {
  return makeTextTexture(256, 64, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    context.font = '600 26px "Avenir Next", system-ui, sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.shadowColor = "rgba(109, 193, 255, .9)";
    context.shadowBlur = 8;
    context.fillStyle = "rgba(194, 224, 255, .9)";
    context.fillText(name.toUpperCase(), width / 2, height / 2, width - 12);
  });
}

export function createConstellationOverlay(data: CosmodialConstellationSky): THREE.Group {
  const group = new THREE.Group();
  group.name = "flying-world-constellation-hud";
  group.visible = false;

  if (data.linePositions.length > 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(data.linePositions, 3));
    geometry.computeBoundingSphere();
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
      color: "#a5d6ff",
      transparent: true,
      opacity: 0.6,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    }));
    lines.name = "flying-world-constellation-lines";
    lines.renderOrder = 2;
    lines.frustumCulled = false;
    group.add(lines);
  }

  for (const label of data.labels) {
    const sprite = makeHudSprite(makeConstellationLabelTexture(label.name), 3, true);
    sprite.name = `flying-world-constellation-label-${label.name}`;
    sprite.position.set(...label.direction);
    sprite.scale.set(0.12, 0.03, 1);
    group.add(sprite);
  }

  return group;
}

function makeTargetTexture(label: string): THREE.CanvasTexture {
  return makeTextTexture(256, 64, (context, width, height) => {
    context.clearRect(0, 0, width, height);
    context.shadowColor = "rgba(255, 45, 65, .95)";
    context.shadowBlur = 9;
    context.strokeStyle = "#ff5969";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(12, 13);
    context.lineTo(42, 43);
    context.moveTo(42, 13);
    context.lineTo(12, 43);
    context.stroke();
    context.shadowBlur = 0;
    context.font = '700 20px "SFMono-Regular", Consolas, monospace';
    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "rgba(255, 232, 232, .96)";
    context.fillText(label.toUpperCase(), 56, height / 2);
  });
}

export function createGroundTargetMarker(label: string): THREE.Sprite {
  const sprite = makeHudSprite(makeTargetTexture(label), 20);
  sprite.name = `flying-world-target-${label.toLowerCase().replaceAll(" ", "-")}`;
  sprite.scale.set(0, 0, 1);
  sprite.visible = false;
  return sprite;
}

const SEGMENTS: Record<string, string[]> = {
  "0": ["a", "b", "c", "d", "e", "f"],
  "1": ["b", "c"],
  "2": ["a", "b", "g", "e", "d"],
  "3": ["a", "b", "g", "c", "d"],
  "4": ["f", "g", "b", "c"],
  "5": ["a", "f", "g", "c", "d"],
  "6": ["a", "f", "g", "e", "c", "d"],
  "7": ["a", "b", "c"],
  "8": ["a", "b", "c", "d", "e", "f", "g"],
  "9": ["a", "b", "c", "d", "f", "g"],
  "-": ["g"],
};

function drawSevenSegmentNumber(
  context: CanvasRenderingContext2D,
  value: string,
  startX: number,
  centerY: number,
): void {
  const digitWidth = 26;
  const digitHeight = 38;
  const thickness = 4;
  const cellGap = 5;
  const segments: Record<string, [number, number, number, number]> = {
    a: [thickness, 0, digitWidth - thickness * 2, thickness],
    g: [thickness, digitHeight / 2 - thickness / 2, digitWidth - thickness * 2, thickness],
    d: [thickness, digitHeight - thickness, digitWidth - thickness * 2, thickness],
    f: [0, thickness / 2, thickness, digitHeight / 2 - thickness],
    b: [digitWidth - thickness, thickness / 2, thickness, digitHeight / 2 - thickness],
    e: [0, digitHeight / 2 + thickness / 2, thickness, digitHeight / 2 - thickness],
    c: [digitWidth - thickness, digitHeight / 2 + thickness / 2, thickness, digitHeight / 2 - thickness],
  };
  const top = centerY - digitHeight / 2;
  let x = startX;

  for (const character of value) {
    if (character === ".") {
      context.fillRect(x + 2, top + digitHeight - thickness, thickness, thickness);
      x += thickness + 2;
      continue;
    }
    for (const segment of SEGMENTS[character] ?? []) {
      const [offsetX, offsetY, width, height] = segments[segment];
      context.fillRect(x + offsetX, top + offsetY, width, height);
    }
    x += digitWidth + cellGap;
  }
}

function altitudeDisplay(telemetry: FlyingWorldTelemetry): { value: string; unit: string } {
  if (telemetry.altitudeReference === "MSL" && Math.abs(telemetry.altitude) >= 1000) {
    return {
      value: (telemetry.altitude / 1000).toFixed(2),
      unit: "KM MSL",
    };
  }
  return {
    value: telemetry.altitude.toFixed(1),
    unit: telemetry.altitudeReference === "MSL" ? "M MSL" : "M SIM",
  };
}

export function createFlightHudReadout(): FlightHudReadout {
  const texture = makeTextTexture(512, 112, () => {});
  const canvas = texture.image as HTMLCanvasElement;
  const sprite = makeHudSprite(texture, 30);
  sprite.name = "flying-world-digital-flight-readout";
  return { canvas, texture, sprite };
}

export function drawFlightHudReadout(readout: FlightHudReadout, telemetry: FlyingWorldTelemetry): void {
  const context = readout.canvas.getContext("2d");
  if (!context) throw new Error("Could not draw the Flying World HUD readout.");
  const width = readout.canvas.width;
  const height = readout.canvas.height;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "rgba(4, 12, 19, .82)";
  context.strokeStyle = "rgba(255, 83, 99, .7)";
  context.lineWidth = 2;
  context.beginPath();
  context.roundRect(2, 2, width - 4, height - 4, 14);
  context.fill();
  context.stroke();
  context.strokeStyle = "rgba(255, 115, 126, .22)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(14, height / 2);
  context.lineTo(width - 14, height / 2);
  context.stroke();

  context.font = '700 17px "SFMono-Regular", Consolas, monospace';
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.fillStyle = "rgba(255, 176, 181, .9)";
  context.fillText("AIR", 17, 30);
  context.fillText(telemetry.altitudeReference === "MSL" ? "ALT MSL" : "SIM ALT", 17, 84);
  context.fillStyle = "rgba(255, 72, 88, .95)";
  context.shadowColor = "rgba(255, 45, 61, .8)";
  context.shadowBlur = 10;
  drawSevenSegmentNumber(context, Math.max(0, telemetry.airspeed).toFixed(1).padStart(5, "0"), 104, 30);
  const altitude = altitudeDisplay(telemetry);
  drawSevenSegmentNumber(context, altitude.value.padStart(6, "0"), 104, 84);
  context.shadowBlur = 0;
  context.font = '700 14px "SFMono-Regular", Consolas, monospace';
  context.fillStyle = "rgba(255, 190, 194, .88)";
  context.fillText("M/S", 448, 32);
  context.fillText(altitude.unit, 448, 86);
  readout.texture.needsUpdate = true;
}

export function placeFlightHudReadout(
  readout: FlightHudReadout,
  camera: THREE.PerspectiveCamera,
  viewportWidth: number,
  viewportHeight: number,
): void {
  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const distance = 1.2;
  const frustumHeight = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const frustumWidth = frustumHeight * camera.aspect;
  const panelWidthPx = Math.min(320, Math.max(230, width * 0.38));
  const panelHeightPx = panelWidthPx * (112 / 512);
  const leftMarginPx = 14;
  const topMarginPx = 48;
  const offsetX = -frustumWidth / 2 + ((leftMarginPx + panelWidthPx / 2) / width) * frustumWidth;
  const offsetY = frustumHeight / 2 - ((topMarginPx + panelHeightPx / 2) / height) * frustumHeight;
  const right = readoutRightScratch.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = readoutUpScratch.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const forward = camera.getWorldDirection(readoutForwardScratch);
  readout.sprite.position.copy(camera.position)
    .addScaledVector(forward, distance)
    .addScaledVector(right, offsetX)
    .addScaledVector(up, offsetY);
  readout.sprite.quaternion.copy(camera.quaternion);
  readout.sprite.scale.set(
    frustumHeight * panelWidthPx / height,
    frustumHeight * panelHeightPx / height,
    1,
  );
}

export function placeGroundTargetMarker(
  sprite: THREE.Sprite,
  target: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  viewportHeight: number,
): boolean {
  const toTarget = targetDirectionScratch.copy(target).sub(camera.position);
  const forward = camera.getWorldDirection(targetForwardScratch);
  if (toTarget.dot(forward) <= 0) {
    sprite.visible = false;
    return false;
  }
  const distance = Math.max(1, toTarget.length());
  const worldUnitsPerPixel = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    / Math.max(1, viewportHeight);
  sprite.position.copy(target);
  sprite.quaternion.copy(camera.quaternion);
  sprite.scale.set(worldUnitsPerPixel * 150, worldUnitsPerPixel * 38, 1);
  sprite.visible = true;
  return true;
}
