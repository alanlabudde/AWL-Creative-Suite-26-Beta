import * as THREE from "three";
import { getNuclearSmokeSize } from "./tailSmokeControl";
import { getMurmurationParentScale } from "./riverMurmurationPursuit";
import {
  getMurmurationTierSettings,
  MURMURATION_MAX_CHILDREN,
  MURMURATION_MAX_PARENTS,
  MURMURATION_DEFAULT_TRAIL_DOT_SIZE,
  MURMURATION_DEFAULT_PARENT_STROBE_COLOR,
  MURMURATION_MAX_TRAIL_DOT_SIZE,
  MURMURATION_MIN_TRAIL_DOT_SIZE,
  MURMURATION_TRAIL_SAMPLE_CAPACITY,
  RiverMurmurationSimulation,
} from "./riverMurmuration";
import {
  clampMurmurationSmokeOpacity,
  evaluateMurmurationSmokePuff,
  fillMurmurationSmokeDistancesBehind,
  getMurmurationSmokeVariation,
  getMurmurationSmokeSpacingOffset,
  MURMURATION_DEFAULT_SMOKE_COLOR,
  MURMURATION_DEFAULT_SMOKE_OPACITY,
  MURMURATION_DEFAULT_SMOKE_COLOR_JITTER,
  MURMURATION_DEFAULT_SMOKE_POSITION_JITTER,
  MURMURATION_DEFAULT_SMOKE_SIZE_JITTER,
  MURMURATION_DEFAULT_SMOKE_SPACING_JITTER,
  MURMURATION_SHIP_LENGTH_UNITS,
  MURMURATION_SMOKE_REFERENCE_SPEED,
} from "./riverMurmurationSmoke";
import { getMurmurationStrobeState, getMurmurationStrobePeriod, MURMURATION_STROBE_PERIOD_SECONDS } from "./riverMurmurationStrobe";
import type { MurmurationSmokeVariation } from "./riverMurmurationSmoke";
import type { GiraffeTier } from "../../shared/giraffeMode";

const VERTEX_SHADER = /* glsl */`
attribute float aShapeKind;
attribute vec3 aShapeScale;
attribute vec3 aTint;
attribute vec3 aPhase;
attribute vec3 aParentFeedback;

varying vec3 vLocalPosition;
varying vec3 vLocalCamera;
flat varying float vShapeKind;
flat varying vec3 vShapeScale;
flat varying vec3 vTint;
flat varying vec3 vPhase;
flat varying vec3 vParentFeedback;
flat varying mat4 vClipFromLocal;

void main() {
  vLocalPosition = position * 3.5;
  vLocalCamera = (inverse(instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;
  vShapeKind = aShapeKind;
  vShapeScale = aShapeScale;
  vTint = aTint;
  vPhase = aPhase;
  vParentFeedback = aParentFeedback;
  vClipFromLocal = projectionMatrix * modelViewMatrix * instanceMatrix;
  gl_Position = vClipFromLocal * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */`
uniform float uFade;
uniform float uObjectBlur;
uniform int uMaxSteps;
uniform float uTime;
uniform vec3 uLightDirection;
uniform vec3 uParentColor;

varying vec3 vLocalPosition;
varying vec3 vLocalCamera;
flat varying float vShapeKind;
flat varying vec3 vShapeScale;
flat varying vec3 vTint;
flat varying vec3 vPhase;
flat varying vec3 vParentFeedback;
flat varying mat4 vClipFromLocal;

out vec4 outColor;

float hashCell(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float sdBox(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sceneSdf(vec3 p) {
  if (vShapeKind < 0.5) {
    float width = 0.17;
    float xBar = sdBox(p, vec3(0.95 * vShapeScale.x, width, width));
    float yBar = sdBox(p, vec3(width, 0.95 * vShapeScale.y, width));
    float zBar = sdBox(p, vec3(width, width, 0.95 * vShapeScale.z));
    return min(xBar, min(yBar, zBar));
  }
  return (abs(p.x) + abs(p.y) + abs(p.z) - 0.92) * 0.57735027;
}

vec3 estimateNormal(vec3 p) {
  const float e = 0.003;
  return normalize(vec3(
    sceneSdf(p + vec3(e, -e, -e)) - sceneSdf(p + vec3(-e, e, e)),
    sceneSdf(p + vec3(-e, e, -e)) - sceneSdf(p + vec3(e, -e, e)),
    sceneSdf(p + vec3(-e, -e, e)) - sceneSdf(p + vec3(e, e, -e))
  ));
}

void main() {
  vec3 rayDirection = normalize(vLocalPosition - vLocalCamera);
  vec3 rayPosition = vLocalPosition;
  float travelled = 0.0;
  float distanceToSurface = 0.0;
  float blurWidth = uObjectBlur * 0.08;
  bool hit = false;

  for (int stepIndex = 0; stepIndex < 28; stepIndex++) {
    if (stepIndex >= uMaxSteps) break;
    distanceToSurface = sceneSdf(rayPosition);
    if (distanceToSurface < 0.012 + blurWidth) {
      hit = true;
      break;
    }
    float stepLength = max(distanceToSurface * 1.08, 0.004);
    rayPosition += rayDirection * stepLength;
    travelled += stepLength;
    if (travelled > 3.55) break;
  }
  if (!hit || uFade <= 0.001) discard;
  vec3 fadeCell = floor(rayPosition * 24.0 + vPhase * 31.0);
  if (hashCell(fadeCell) > uFade) discard;

  vec3 normal = estimateNormal(rayPosition);
  float diffuse = max(dot(normal, normalize(uLightDirection)), 0.0);
  float rim = pow(1.0 - max(dot(normal, -rayDirection), 0.0), 2.0);
  float tumbleShade = 0.93 + 0.07 * sin(uTime * 1.7 + vPhase.x + vPhase.y);
  vec3 color = vTint * (0.36 + diffuse * 0.72) * tumbleShade;
  color += vTint * rim * 0.16;
  // Zero feedback marks children: their colors and lighting are unchanged.
  if (vParentFeedback.x > 0.5) {
    color = mix(color, uParentColor, 0.7 + 0.3 * vParentFeedback.y);
    if (vParentFeedback.x > 1.5 && vParentFeedback.x < 2.5) {
      color = vec3(0.0);
    } else if (vParentFeedback.x >= 2.5) {
      color = vec3(1.0);
    }
    // Contact takes priority over blinking; hold it briefly to make hits readable.
    if (vParentFeedback.z > 0.5) color = vec3(1.0, 0.015, 0.01);
  }

  float edgeAlpha = blurWidth > 0.0001
    ? 1.0 - smoothstep(0.012 - blurWidth, 0.012 + blurWidth, distanceToSurface)
    : 1.0;
  vec4 clipPosition = vClipFromLocal * vec4(rayPosition, 1.0);
  gl_FragDepth = clamp(clipPosition.z / clipPosition.w * 0.5 + 0.5, 0.0, 1.0);
  outColor = vec4(color, edgeAlpha);
}
`;

const TRAIL_DAB_VERTEX_SHADER = /* glsl */`
attribute float aTrailAlpha;
attribute vec3 aTrailTint;

varying float vTrailAlpha;
varying vec3 vTrailTint;
varying vec3 vNormalView;
varying vec3 vPositionView;

void main() {
  vec4 viewPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  vNormalView = normalize(mat3(modelViewMatrix * instanceMatrix) * normal);
  vPositionView = viewPosition.xyz;
  vTrailAlpha = aTrailAlpha;
  vTrailTint = aTrailTint;
}
`;

const TRAIL_DAB_FRAGMENT_SHADER = /* glsl */`
uniform float uOpacity;
uniform vec3 uTrailColor;

varying float vTrailAlpha;
varying vec3 vTrailTint;
varying vec3 vNormalView;
varying vec3 vPositionView;

out vec4 outColor;

void main() {
  vec3 normal = normalize(vNormalView);
  vec3 viewDirection = normalize(-vPositionView);
  float facing = max(dot(normal, viewDirection), 0.0);
  float softEdge = smoothstep(0.02, 0.72, facing);
  float diffuse = 0.52 + 0.38 * max(dot(normal, normalize(vec3(-0.34, 0.78, 0.48))), 0.0);
  float rim = pow(1.0 - facing, 2.0) * 0.18;
  vec3 color = uTrailColor * vTrailTint * (diffuse + rim);
  float alpha = uOpacity * vTrailAlpha * (0.3 + softEdge * 0.7);
  outColor = vec4(color, alpha);
}
`;

const TRAIL_RIBBON_VERTEX_SHADER = /* glsl */`
attribute vec3 aRibbonColor;
attribute float aRibbonAlpha;

varying vec3 vRibbonColor;
varying float vRibbonAlpha;
varying vec2 vRibbonUv;

void main() {
  vRibbonColor = aRibbonColor;
  vRibbonAlpha = aRibbonAlpha;
  vRibbonUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const TRAIL_RIBBON_FRAGMENT_SHADER = /* glsl */`
uniform float uOpacity;

varying vec3 vRibbonColor;
varying float vRibbonAlpha;
varying vec2 vRibbonUv;

out vec4 outColor;

void main() {
  float softLeft = smoothstep(0.0, 0.18, vRibbonUv.y);
  float softRight = 1.0 - smoothstep(0.82, 1.0, vRibbonUv.y);
  float softEdge = softLeft * softRight;
  float grain = 0.9 + 0.1 * sin(vRibbonUv.x * 7.0 + vRibbonUv.y * 9.0);
  outColor = vec4(vRibbonColor, uOpacity * vRibbonAlpha * softEdge * grain);
}
`;

function stableUnit(index: number, salt: number): number {
  let value = (index + 1) ^ salt;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  value = (value ^ (value >>> 16)) >>> 0;
  return value / 0xffffffff;
}

export class RiverMurmurationRenderer {
  readonly mesh: THREE.InstancedMesh;
  readonly parentMesh: THREE.InstancedMesh;
  readonly trailDabs: THREE.InstancedMesh;
  readonly trailRibbon: THREE.Mesh;

  private readonly material: THREE.ShaderMaterial;
  private readonly trailMaterial: THREE.ShaderMaterial;
  private readonly trailRibbonMaterial: THREE.ShaderMaterial;
  private readonly trailGeometry: THREE.SphereGeometry;
  private readonly trailRibbonGeometry: THREE.BufferGeometry;
  private readonly trailAlphaAttribute: THREE.InstancedBufferAttribute;
  private readonly trailDistanceBehind = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY);
  private readonly ribbonPositions = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY * 2 * 3);
  private readonly ribbonColors = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY * 2 * 3);
  private readonly ribbonAlphas = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY * 2);
  private readonly ribbonUvs = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY * 2 * 2);
  private readonly ribbonIndices = new Uint16Array((MURMURATION_TRAIL_SAMPLE_CAPACITY - 1) * 6);
  private readonly parsedSmokeColor = new THREE.Color(MURMURATION_DEFAULT_SMOKE_COLOR);
  private readonly colorScratch = new THREE.Color();
  private readonly smokeColorHsl = { h: 0, s: 0, l: 0 };
  private readonly tangentScratch = new THREE.Vector3();
  private readonly sideScratch = new THREE.Vector3();
  private readonly incomingDirectionScratch = new THREE.Vector3();
  private readonly outgoingDirectionScratch = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly referenceRight = new THREE.Vector3(1, 0, 0);
  private readonly dummy = new THREE.Object3D();
  private readonly parentRotation = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly childRotation = new THREE.Euler();
  private readonly parentQuaternion = new THREE.Quaternion();
  private readonly childQuaternion = new THREE.Quaternion();
  private readonly localOffset = new THREE.Vector3();
  private readonly worldPosition = new THREE.Vector3();
  private readonly parentGeometry: THREE.BoxGeometry;
  private readonly parentFeedback = new Float32Array(MURMURATION_MAX_PARENTS * 3);
  private readonly parentFeedbackAttribute: THREE.InstancedBufferAttribute;
  private readonly parentBlinkPhases = new Float32Array(MURMURATION_MAX_PARENTS);
  private lastFeedbackTime: number | null = null;
  private readonly motionPreference = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  private readonly trailAlphas = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY);
  private readonly trailTints = new Float32Array(MURMURATION_TRAIL_SAMPLE_CAPACITY * 3);
  private readonly trailTintAttribute: THREE.InstancedBufferAttribute;
  private smokeEnabled = false;
  private smokeNuclearActive = false;
  private smokeForwardY = 0;
  private smokeShape: "dots" | "ribbon" = "ribbon";
  private smokeColorHex = MURMURATION_DEFAULT_SMOKE_COLOR;
  private parentStrobeColorHex = MURMURATION_DEFAULT_PARENT_STROBE_COLOR;
  private trailOpacity = MURMURATION_DEFAULT_SMOKE_OPACITY;
  private smokeSizeJitter = MURMURATION_DEFAULT_SMOKE_SIZE_JITTER;
  private smokePositionJitter = MURMURATION_DEFAULT_SMOKE_POSITION_JITTER;
  private smokeSpacingJitter = MURMURATION_DEFAULT_SMOKE_SPACING_JITTER;
  private smokeColorJitter = MURMURATION_DEFAULT_SMOKE_COLOR_JITTER;
  private activeChildCount = getMurmurationTierSettings("balanced").childCount;
  private activeParentCount = getMurmurationTierSettings("balanced").parentCount;
  private currentFade = 0;
  private currentTrailPointCount = 0;
  private trailVisible = false;
  private trailDotSize = MURMURATION_DEFAULT_TRAIL_DOT_SIZE;

  constructor(scene: THREE.Scene, readonly simulation: RiverMurmurationSimulation) {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    geometry.setAttribute(
      "aShapeKind",
      new THREE.InstancedBufferAttribute(simulation.childShapeKinds, 1).setUsage(THREE.StaticDrawUsage),
    );
    geometry.setAttribute(
      "aShapeScale",
      new THREE.InstancedBufferAttribute(simulation.childAxisScales, 3).setUsage(THREE.StaticDrawUsage),
    );
    geometry.setAttribute(
      "aTint",
      new THREE.InstancedBufferAttribute(simulation.childTints, 3).setUsage(THREE.StaticDrawUsage),
    );
    geometry.setAttribute(
      "aPhase",
      new THREE.InstancedBufferAttribute(simulation.childPhases, 3).setUsage(THREE.StaticDrawUsage),
    );
    geometry.setAttribute(
      "aParentFeedback",
      new THREE.InstancedBufferAttribute(new Float32Array(MURMURATION_MAX_CHILDREN * 3), 3)
        .setUsage(THREE.StaticDrawUsage),
    );
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uFade: { value: 0 },
        uObjectBlur: { value: 0 },
        uMaxSteps: { value: 20 },
        uTime: { value: 0 },
        uLightDirection: { value: new THREE.Vector3(-0.38, 0.78, -0.5).normalize() },
        uParentColor: { value: new THREE.Color(MURMURATION_DEFAULT_PARENT_STROBE_COLOR) },
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, this.material, MURMURATION_MAX_CHILDREN);
    this.mesh.name = "river-murmuration-instanced-sdf-children";
    this.mesh.count = this.activeChildCount;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 1;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.parentGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.parentGeometry.setAttribute(
      "aShapeKind",
      new THREE.InstancedBufferAttribute(simulation.parentShapeKinds, 1).setUsage(THREE.StaticDrawUsage),
    );
    this.parentGeometry.setAttribute(
      "aShapeScale",
      new THREE.InstancedBufferAttribute(simulation.parentShapeScales, 3).setUsage(THREE.StaticDrawUsage),
    );
    this.parentGeometry.setAttribute(
      "aTint",
      new THREE.InstancedBufferAttribute(simulation.parentTints, 3).setUsage(THREE.StaticDrawUsage),
    );
    this.parentGeometry.setAttribute(
      "aPhase",
      new THREE.InstancedBufferAttribute(simulation.parentShapePhases, 3).setUsage(THREE.StaticDrawUsage),
    );
    this.parentFeedbackAttribute = new THREE.InstancedBufferAttribute(
      this.parentFeedback,
      3,
    ).setUsage(THREE.DynamicDrawUsage);
    this.parentGeometry.setAttribute("aParentFeedback", this.parentFeedbackAttribute);
    this.parentMesh = new THREE.InstancedMesh(this.parentGeometry, this.material, MURMURATION_MAX_PARENTS);
    this.parentMesh.name = "river-murmuration-instanced-sdf-parents";
    this.parentMesh.count = this.activeParentCount;
    this.parentMesh.frustumCulled = false;
    this.parentMesh.castShadow = false;
    this.parentMesh.receiveShadow = false;
    this.parentMesh.renderOrder = 2;
    this.parentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.parentMesh.visible = false;
    scene.add(this.parentMesh);

    this.trailGeometry = new THREE.SphereGeometry(1, 10, 8);
    this.trailAlphaAttribute = new THREE.InstancedBufferAttribute(this.trailAlphas, 1)
      .setUsage(THREE.DynamicDrawUsage);
    this.trailTints.fill(1);
    this.trailTintAttribute = new THREE.InstancedBufferAttribute(this.trailTints, 3)
      .setUsage(THREE.DynamicDrawUsage);
    this.trailGeometry.setAttribute("aTrailAlpha", this.trailAlphaAttribute);
    this.trailGeometry.setAttribute("aTrailTint", this.trailTintAttribute);
    this.trailMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: TRAIL_DAB_VERTEX_SHADER,
      fragmentShader: TRAIL_DAB_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: this.trailOpacity / 100 },
        uTrailColor: { value: new THREE.Vector3(0.82, 0.98, 1) },
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.trailDabs = new THREE.InstancedMesh(
      this.trailGeometry,
      this.trailMaterial,
      MURMURATION_TRAIL_SAMPLE_CAPACITY,
    );
    this.trailDabs.name = "river-murmuration-ship-trail-paint-dabs";
    this.trailDabs.count = 0;
    this.trailDabs.frustumCulled = false;
    this.trailDabs.renderOrder = 4;
    this.trailDabs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trailDabs.visible = false;
    scene.add(this.trailDabs);

    for (let segment = 0; segment < MURMURATION_TRAIL_SAMPLE_CAPACITY - 1; segment += 1) {
      const left = segment * 2;
      const right = left + 1;
      const nextLeft = left + 2;
      const nextRight = left + 3;
      const indexOffset = segment * 6;
      this.ribbonIndices[indexOffset] = left;
      this.ribbonIndices[indexOffset + 1] = right;
      this.ribbonIndices[indexOffset + 2] = nextLeft;
      this.ribbonIndices[indexOffset + 3] = nextLeft;
      this.ribbonIndices[indexOffset + 4] = right;
      this.ribbonIndices[indexOffset + 5] = nextRight;
    }

    this.trailRibbonGeometry = new THREE.BufferGeometry();
    const ribbonPositionAttribute = new THREE.BufferAttribute(this.ribbonPositions, 3)
      .setUsage(THREE.DynamicDrawUsage);
    const ribbonColorAttribute = new THREE.BufferAttribute(this.ribbonColors, 3)
      .setUsage(THREE.DynamicDrawUsage);
    const ribbonAlphaAttribute = new THREE.BufferAttribute(this.ribbonAlphas, 1)
      .setUsage(THREE.DynamicDrawUsage);
    const ribbonUvAttribute = new THREE.BufferAttribute(this.ribbonUvs, 2)
      .setUsage(THREE.DynamicDrawUsage);
    this.trailRibbonGeometry.setAttribute("position", ribbonPositionAttribute);
    this.trailRibbonGeometry.setAttribute("aRibbonColor", ribbonColorAttribute);
    this.trailRibbonGeometry.setAttribute("aRibbonAlpha", ribbonAlphaAttribute);
    this.trailRibbonGeometry.setAttribute("uv", ribbonUvAttribute);
    this.trailRibbonGeometry.setIndex(new THREE.BufferAttribute(this.ribbonIndices, 1));
    this.trailRibbonGeometry.setDrawRange(0, 0);
    this.trailRibbonMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: TRAIL_RIBBON_VERTEX_SHADER,
      fragmentShader: TRAIL_RIBBON_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: this.trailOpacity / 100 },
      },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.trailRibbon = new THREE.Mesh(this.trailRibbonGeometry, this.trailRibbonMaterial);
    this.trailRibbon.name = "river-murmuration-world-space-smoke-strip";
    this.trailRibbon.frustumCulled = false;
    this.trailRibbon.renderOrder = 4;
    this.trailRibbon.visible = false;
    scene.add(this.trailRibbon);
  }

  setTier(tier: GiraffeTier): void {
    const settings = getMurmurationTierSettings(tier);
    this.activeChildCount = settings.childCount;
    this.activeParentCount = settings.parentCount;
    this.mesh.count = settings.childCount;
    this.parentMesh.count = settings.parentCount;
    this.material.uniforms.uMaxSteps.value = settings.maxRaymarchSteps;
    this.updateInstances(0);
  }

  setFade(fade: number, time: number): void {
    this.currentFade = THREE.MathUtils.clamp(fade, 0, 1);
    this.material.uniforms.uFade.value = this.currentFade;
    this.material.uniforms.uTime.value = Number.isFinite(time) ? time : 0;
    const feedbackTime = Number.isFinite(time) ? time : 0;
    const delta = this.lastFeedbackTime === null ? 0 : THREE.MathUtils.clamp(feedbackTime - this.lastFeedbackTime, 0, .25);
    this.lastFeedbackTime = feedbackTime;
    for (let parent = 0; parent < this.activeParentCount; parent++) {
      const proximity = this.simulation.parentShipProximity[parent];
      this.parentBlinkPhases[parent] = (this.parentBlinkPhases[parent]
        + delta / getMurmurationStrobePeriod(proximity)) % 1;
      const state = this.motionPreference?.matches ? "base"
        : getMurmurationStrobeState(this.parentBlinkPhases[parent] * MURMURATION_STROBE_PERIOD_SECONDS);
      this.parentFeedback[parent * 3] = state === "black" ? 2 : state === "white" ? 3 : 1;
      this.parentFeedback[parent * 3 + 1] = proximity;
      this.parentFeedback[parent * 3 + 2] = this.simulation.parentContactSeconds[parent] > 0 ? 1 : 0;
    }
    this.parentFeedbackAttribute.needsUpdate = true;
    this.mesh.visible = this.currentFade > 0.001;
    this.parentMesh.visible = this.currentFade > 0.001;
    this.updateTrailVisibility();
  }

  setTrailVisible(visible: boolean): void {
    this.trailVisible = visible;
    this.updateTrailVisibility();
  }

  setTrailDotSize(size: number): number {
    this.trailDotSize = Number.isFinite(size)
      ? THREE.MathUtils.clamp(size, MURMURATION_MIN_TRAIL_DOT_SIZE, MURMURATION_MAX_TRAIL_DOT_SIZE)
      : MURMURATION_DEFAULT_TRAIL_DOT_SIZE;
    return this.trailDotSize;
  }

  setSmokeEnabled(enabled: boolean): void {
    this.smokeEnabled = enabled;
    this.updateTrailVisibility();
  }

  setSmokeShape(shape: "dots" | "ribbon"): void {
    this.smokeShape = shape;
    this.updateTrailVisibility();
  }

  setNuclearSmokeClimb(active: boolean, forwardY: number): void {
    this.smokeNuclearActive = active;
    this.smokeForwardY = forwardY;
  }

  setSmokeJitter(settings: { size: number; position: number; spacing: number; color: number }): void {
    this.smokeSizeJitter = THREE.MathUtils.clamp(settings.size, 0, 100);
    this.smokePositionJitter = THREE.MathUtils.clamp(settings.position, 0, 100);
    this.smokeSpacingJitter = THREE.MathUtils.clamp(settings.spacing, 0, 100);
    this.smokeColorJitter = THREE.MathUtils.clamp(settings.color, 0, 100);
  }

  setTrailOpacity(opacity: number): number {
    this.trailOpacity = clampMurmurationSmokeOpacity(opacity);
    this.trailMaterial.uniforms.uOpacity.value = this.trailOpacity / 100;
    this.trailRibbonMaterial.uniforms.uOpacity.value = this.trailOpacity / 100;
    return this.trailOpacity;
  }

  setSmokeColor(color: string): string {
    this.smokeColorHex = /^#[0-9a-f]{6}$/i.test(color) ? color : MURMURATION_DEFAULT_SMOKE_COLOR;
    this.parsedSmokeColor.set(this.smokeColorHex);
    return this.smokeColorHex;
  }

  setParentStrobeColor(color: string): string {
    this.parentStrobeColorHex = /^#[0-9a-f]{6}$/i.test(color)
      ? color
      : MURMURATION_DEFAULT_PARENT_STROBE_COLOR;
    (this.material.uniforms.uParentColor.value as THREE.Color).set(this.parentStrobeColorHex);
    return this.parentStrobeColorHex;
  }

  setObjectBlur(amount: number): void {
    this.material.uniforms.uObjectBlur.value = THREE.MathUtils.clamp(amount, 0, 100) / 100;
  }

  updateInstances(time: number, trailTime = time): void {
    const { simulation } = this;
    const distribution = simulation.distributionSettings;
    const globalSize = distribution.objectSize / 100;
    const sizeVariation = distribution.sizeVariation / 100;
    for (let parent = 0; parent < this.activeParentCount; parent += 1) {
      const offset = parent * 3;
      this.parentRotation.set(
        simulation.parentAngles[offset],
        simulation.parentAngles[offset + 1],
        simulation.parentAngles[offset + 2],
      );
      this.parentQuaternion.setFromEuler(this.parentRotation);
      this.dummy.position.set(
        simulation.parentPositions[offset],
        simulation.parentPositions[offset + 1],
        simulation.parentPositions[offset + 2],
      );
      this.dummy.quaternion.copy(this.parentQuaternion);
      this.dummy.scale.setScalar(getMurmurationParentScale(parent, simulation.parentSizes[parent],
        distribution.objectSize, distribution.sizeVariation));
      this.dummy.updateMatrix();
      this.parentMesh.setMatrixAt(parent, this.dummy.matrix);
    }
    this.parentMesh.instanceMatrix.needsUpdate = true;

    const childSpread = simulation.distributionSettings.childSpread / 100;
    for (let child = 0; child < this.activeChildCount; child += 1) {
      const parent = simulation.childParent[child];
      const parentOffset = parent * 3;
      const childOffset = child * 3;
      const phaseOffset = child * 3;
      const parentAngles = simulation.parentAngles;
      this.parentRotation.set(
        parentAngles[parentOffset] + Math.sin(time * 0.45 + simulation.childPhases[phaseOffset]) * 0.1,
        parentAngles[parentOffset + 1],
        parentAngles[parentOffset + 2] + Math.cos(time * 0.38 + simulation.childPhases[phaseOffset + 2]) * 0.1,
      );
      this.parentQuaternion.setFromEuler(this.parentRotation);
      this.localOffset.set(
        simulation.childOffsets[childOffset] * childSpread,
        simulation.childOffsets[childOffset + 1] * childSpread,
        simulation.childOffsets[childOffset + 2] * childSpread,
      ).applyQuaternion(this.parentQuaternion);
      this.worldPosition.set(
        simulation.parentPositions[parentOffset],
        simulation.parentPositions[parentOffset + 1],
        simulation.parentPositions[parentOffset + 2],
      ).add(this.localOffset);

      const size = simulation.childSizes[child];
      const childSizeVariation = 1 + (stableUnit(child, 0x7ac3) * 2 - 1) * 0.65 * sizeVariation;
      this.dummy.position.copy(this.worldPosition);
      this.childRotation.set(
        simulation.childPhases[phaseOffset] + time * 0.13,
        simulation.childPhases[phaseOffset + 1] + time * 0.16,
        simulation.childPhases[phaseOffset + 2] + time * 0.11,
      );
      this.childQuaternion.setFromEuler(this.childRotation);
      this.dummy.quaternion.copy(this.parentQuaternion).multiply(this.childQuaternion);
      this.dummy.scale.setScalar(size * globalSize * childSizeVariation);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(child, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.updateTrail(time, trailTime);
  }

  updateTrailOnly(time: number, trailTime = time): void {
    this.updateTrail(time, trailTime);
  }

  private getSmokeTint(variation: MurmurationSmokeVariation): THREE.Color {
    const amount = this.smokeColorJitter / 100;
    if (amount <= 0) return this.parsedSmokeColor;
    const hue = (this.smokeColorHsl.h + variation.hueNoise * 0.035 * amount + 1) % 1;
    const saturation = THREE.MathUtils.clamp(
      this.smokeColorHsl.s + variation.saturationNoise * 0.22 * amount,
      0,
      1,
    );
    const lightness = THREE.MathUtils.clamp(
      this.smokeColorHsl.l + variation.lightnessNoise * 0.14 * amount,
      0.08,
      0.95,
    );
    return this.colorScratch.setHSL(hue, saturation, lightness);
  }

  private updateTrail(time: number, trailTime: number): void {
    const samples = this.simulation.trailSamples;
    const duration = this.simulation.trailDurationSeconds;
    const count = Math.min(samples.length, MURMURATION_TRAIL_SAMPLE_CAPACITY);
    const ribbonActive = this.smokeEnabled && this.smokeShape === "ribbon";
    const selectedSmokeSize = getNuclearSmokeSize(this.trailDotSize, this.smokeForwardY, this.smokeNuclearActive);
    fillMurmurationSmokeDistancesBehind(samples, this.trailDistanceBehind);
    if (this.smokeEnabled) this.parsedSmokeColor.getHSL(this.smokeColorHsl);

    let distanceAlongPath = 0;
    for (let index = 0; index < count; index += 1) {
      const sample = samples[index];
      const previous = samples[Math.max(0, index - 1)];
      const next = samples[Math.min(count - 1, index + 1)];
      if (index > 0) {
        const prior = samples[index - 1];
        distanceAlongPath += Math.hypot(sample.x - prior.x, sample.y - prior.y, sample.z - prior.z);
      }
      const tangentX = next.x - previous.x;
      const tangentY = next.y - previous.y;
      const tangentZ = next.z - previous.z;
      const tangentLength = Math.hypot(tangentX, tangentY, tangentZ);
      this.tangentScratch.set(
        tangentLength > 1e-6 ? tangentX / tangentLength : 0,
        tangentLength > 1e-6 ? tangentY / tangentLength : 0,
        tangentLength > 1e-6 ? tangentZ / tangentLength : 1,
      );
      const interval = next.time - previous.time;
      const pathSpeed = interval > 1e-6 ? tangentLength / interval : 0;
      const speedResponse = THREE.MathUtils.clamp(pathSpeed / MURMURATION_SMOKE_REFERENCE_SPEED, 0, 1);

      let curvatureResponse = 0;
      if (index > 0 && index < count - 1) {
        const incoming = this.incomingDirectionScratch.set(
          sample.x - previous.x,
          sample.y - previous.y,
          sample.z - previous.z,
        );
        const outgoing = this.outgoingDirectionScratch.set(
          next.x - sample.x,
          next.y - sample.y,
          next.z - sample.z,
        );
        if (incoming.lengthSq() > 1e-8 && outgoing.lengthSq() > 1e-8) {
          incoming.normalize();
          outgoing.normalize();
          curvatureResponse = THREE.MathUtils.clamp(
            Math.acos(THREE.MathUtils.clamp(incoming.dot(outgoing), -1, 1)) / (Math.PI / 3),
            0,
            1,
          );
        }
      }

      this.sideScratch.crossVectors(this.tangentScratch, this.worldUp);
      if (this.sideScratch.lengthSq() < 1e-6) {
        this.sideScratch.crossVectors(this.tangentScratch, this.referenceRight);
      }
      if (this.sideScratch.lengthSq() < 1e-6) this.sideScratch.set(1, 0, 0);
      else this.sideScratch.normalize();

      const segmentBefore = index > 0
        ? Math.hypot(sample.x - previous.x, sample.y - previous.y, sample.z - previous.z)
        : Infinity;
      const segmentAfter = index < count - 1
        ? Math.hypot(next.x - sample.x, next.y - sample.y, next.z - sample.z)
        : Infinity;
      const localSpacing = Math.min(segmentBefore, segmentAfter);
      const age = duration > 0 ? Math.max(0, trailTime - sample.time) : duration;
      let variation: MurmurationSmokeVariation | null = null;
      let tint = this.parsedSmokeColor;
      let centerX = sample.x;
      let centerY = sample.y;
      let centerZ = sample.z;
      let smokeSize = this.trailDotSize;
      if (this.smokeEnabled) {
        variation = getMurmurationSmokeVariation(sample);
        const puff = evaluateMurmurationSmokePuff(
          sample,
          this.trailDistanceBehind[index],
          age,
          duration,
          selectedSmokeSize,
          this.smokeSizeJitter,
          this.smokePositionJitter,
          variation,
        );
        this.trailAlphas[index] = puff.opacity;
        const spacingOffset = getMurmurationSmokeSpacingOffset(
          sample,
          localSpacing,
          this.smokeSpacingJitter,
          variation,
        );
        centerX += puff.offsetX + this.tangentScratch.x * spacingOffset;
        centerY += puff.offsetY + this.tangentScratch.y * spacingOffset;
        centerZ += puff.offsetZ + this.tangentScratch.z * spacingOffset;
        const speedScale = 0.84 + speedResponse * 0.32;
        const curvatureScale = 0.9 + curvatureResponse * 0.26;
        smokeSize = Math.min(MURMURATION_MAX_TRAIL_DOT_SIZE, puff.size * speedScale * curvatureScale);
        tint = this.getSmokeTint(variation);
      } else {
        this.trailAlphas[index] = duration > 0
          ? Math.pow(Math.max(0, 1 - age / duration), 0.85)
          : 0;
      }
      this.trailTints[index * 3] = this.smokeEnabled ? tint.r : 1;
      this.trailTints[index * 3 + 1] = this.smokeEnabled ? tint.g : 1;
      this.trailTints[index * 3 + 2] = this.smokeEnabled ? tint.b : 1;
      this.dummy.position.set(centerX, centerY, centerZ);
      this.dummy.scale.setScalar(smokeSize);
      this.dummy.quaternion.identity();
      this.dummy.updateMatrix();
      this.trailDabs.setMatrixAt(index, this.dummy.matrix);

      if (ribbonActive && variation) {
        const halfWidth = Math.max(0.025, smokeSize);
        const leftVertex = index * 2;
        const rightVertex = leftVertex + 1;
        const positionOffset = leftVertex * 3;
        const rightPositionOffset = rightVertex * 3;
        const uOffset = leftVertex * 2;
        const rightUOffset = rightVertex * 2;
        const leftX = centerX + this.sideScratch.x * halfWidth;
        const leftY = centerY + this.sideScratch.y * halfWidth;
        const leftZ = centerZ + this.sideScratch.z * halfWidth;
        const rightX = centerX - this.sideScratch.x * halfWidth;
        const rightY = centerY - this.sideScratch.y * halfWidth;
        const rightZ = centerZ - this.sideScratch.z * halfWidth;
        const ribbonU = distanceAlongPath / MURMURATION_SHIP_LENGTH_UNITS;

        this.ribbonPositions[positionOffset] = leftX;
        this.ribbonPositions[positionOffset + 1] = leftY;
        this.ribbonPositions[positionOffset + 2] = leftZ;
        this.ribbonPositions[rightPositionOffset] = rightX;
        this.ribbonPositions[rightPositionOffset + 1] = rightY;
        this.ribbonPositions[rightPositionOffset + 2] = rightZ;
        this.ribbonUvs[uOffset] = ribbonU;
        this.ribbonUvs[uOffset + 1] = 0;
        this.ribbonUvs[rightUOffset] = ribbonU;
        this.ribbonUvs[rightUOffset + 1] = 1;
        this.ribbonAlphas[leftVertex] = this.trailAlphas[index];
        this.ribbonAlphas[rightVertex] = this.trailAlphas[index];
        this.ribbonColors[positionOffset] = tint.r;
        this.ribbonColors[positionOffset + 1] = tint.g;
        this.ribbonColors[positionOffset + 2] = tint.b;
        this.ribbonColors[rightPositionOffset] = tint.r;
        this.ribbonColors[rightPositionOffset + 1] = tint.g;
        this.ribbonColors[rightPositionOffset + 2] = tint.b;
      }
    }

    this.trailDabs.count = count;
    this.trailDabs.instanceMatrix.needsUpdate = true;
    this.trailAlphaAttribute.needsUpdate = true;
    this.trailTintAttribute.needsUpdate = true;
    this.trailRibbonGeometry.setDrawRange(0, ribbonActive ? Math.max(0, count - 1) * 6 : 0);
    (this.trailRibbonGeometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailRibbonGeometry.getAttribute("aRibbonColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailRibbonGeometry.getAttribute("aRibbonAlpha") as THREE.BufferAttribute).needsUpdate = true;
    (this.trailRibbonGeometry.getAttribute("uv") as THREE.BufferAttribute).needsUpdate = true;
    this.currentTrailPointCount = count;

    const fieldMode = this.simulation.activeFieldMode;
    const trailColor = this.trailMaterial.uniforms.uTrailColor.value as THREE.Vector3;
    if (fieldMode === "attract") {
      trailColor.set(0.56, 0.94, 1);
    } else if (fieldMode === "repel") {
      trailColor.set(1, 0.76, 0.38);
    } else {
      trailColor.set(0.82, 0.98, 1);
    }
    if (this.smokeEnabled) {
      trailColor.set(1, 1, 1);
    }
    this.trailRibbonMaterial.uniforms.uOpacity.value = this.trailOpacity / 100;
    this.material.uniforms.uTime.value = Number.isFinite(time) ? time : 0;
    this.updateTrailVisibility();
  }

  private updateTrailVisibility(): void {
    const hasTrail = this.trailVisible && this.currentTrailPointCount > 1;
    this.trailDabs.visible = hasTrail && (!this.smokeEnabled || this.smokeShape === "dots");
    this.trailRibbon.visible = hasTrail && this.smokeEnabled && this.smokeShape === "ribbon";
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    scene.remove(this.parentMesh);
    this.parentGeometry.dispose();
    this.material.dispose();
    scene.remove(this.trailDabs);
    this.trailGeometry.dispose();
    this.trailMaterial.dispose();
    scene.remove(this.trailRibbon);
    this.trailRibbonGeometry.dispose();
    this.trailRibbonMaterial.dispose();
  }
}
