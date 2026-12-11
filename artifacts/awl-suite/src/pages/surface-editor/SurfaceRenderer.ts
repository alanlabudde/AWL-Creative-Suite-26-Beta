import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { composeArtworkTile } from './tileCompositor';
import type { PolyhedronRenderData } from './polyhedronAdapter';
import {
  buildFaceColorAttribute,
  colorPolyhedronFaces,
  getPaletteSwatches,
  type PolyhedronColorMode,
  type PolyhedronPaletteMode,
} from './polyhedron-palette';
import type { CubeFspCandidate } from './cubeFsp';
import {
  restoreTransparentSegmentOrder,
  restoreTransparentTriangleOrder,
  sortTransparentSegments,
  sortTransparentTriangles,
} from './packing/transparentSort';
import { depthBandFromPercent, VisibleGeometryDepthRange } from './depthRange';
import { getCubeFspOpacityState } from './cubeFspAppearance';
import { scalePolyhedronVertices } from './polyhedronPhysics';
import { clampTheaterObjectScale } from './theaterObjectScale';
import { wireOverlayDepth } from './wireOverlayDepth';
import { scaffoldPoses, type PackingPrototype, type Pose } from './packing/geometry';
import { MAX_PACKING_BODIES } from './packing/limits';
import { resolveCanvasPeriodicContacts } from './scenePhysics';
import {
  GOLDEN_RATIO,
  MAX_COLLISION_FOOTPRINT_PERCENT,
  MAX_SCENE_SPEED,
  SCENE_BASE_HEIGHT,
  getSceneVolume,
  gravityFromPercent,
  interactionForceMagnitude,
  wrapCoordinate,
  MIN_COLLISION_FOOTPRINT_PERCENT,
  type SceneVolume,
} from './sceneVolume';
import {
  buildBranchFrames,
  evaluateSurface,
  sampleSurface,
  surfaceParameterBounds,
  type SurfaceKind,
  type SurfaceParameters,
} from './surfaceMath';

export type SurfaceMaterialKind = 'checker' | 'image' | 'solid';
export type BackgroundMaterialKind = 'checker' | 'image' | 'solid';
export type SurfaceDisplayMode = 'surface' | 'mesh' | 'overlay';
export type SurfaceGeometryMode = 'surface' | 'polyhedron';
export type SceneCameraMode = 'auto' | 'perspective' | 'oblique' | 'isometric';
export type ScatterDepthBoundary = 'bounce' | 'wrap';

export interface SurfaceRenderSettings extends SurfaceParameters {
  geometryMode: SurfaceGeometryMode;
  polyhedronRecipe: string;
  tilingEnabled: boolean;
  tilingLayers: number;
  surface: SurfaceKind;
  resolution: number;
  meshLineQuality: number;
  zoom: number;
  stretchX: number;
  stretchY: number;
  stretchZ: number;
  panX: number;
  panY: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  wiggle: boolean;
  wiggleAmount: number;
  wiggleSpeed: number;
  tileShape: 'square' | 'hdtv';
  material: SurfaceMaterialKind;
  solidColor: string;
  polyhedronColorMode: PolyhedronColorMode;
  polyhedronPalette: PolyhedronPaletteMode;
  vividPalette: boolean;
  polyhedronPaletteTintEnabled: boolean;
  polyhedronPaletteOverrides: Partial<Record<PolyhedronPaletteMode, string[]>>;
  polyhedronPaletteHueShifts: Partial<Record<PolyhedronPaletteMode, number>>;
  checkerSize: number;
  checkerLight: string;
  checkerDark: string;
  textureRepeat: number;
  textureScale: number;
  toroidalWrap: boolean;
  scatterDepthBoundary: ScatterDepthBoundary;
  overlap: boolean;
  overlapAmount: number;
  branchDepth: number;
  branchCount: number;
  branchJoins: boolean;
  branchJoinStrength: number;
  ambientIntensity: number;
  keyIntensity: number;
  fillIntensity: number;
  keyColor: string;
  fillColor: string;
  keyAzimuth: number;
  keyElevation: number;
  fogEnabled: boolean;
  fogColor: string;
  fogDensity: number;
  fogStartPercent: number;
  fogEndPercent: number;
  depthOfField: boolean;
  focusPosition: number;
  focusBand: number;
  blurStrength: number;
  blurTone: number;
  meshBrightness: number;
  backgroundColor: string;
  backgroundMode: BackgroundMaterialKind;
  backgroundCheckerSize: number;
  backgroundCheckerLight: string;
  backgroundCheckerDark: string;
  backgroundImageScale: number;
  meshColor: string;
  meshLineWidth: number;
  displayMode: SurfaceDisplayMode;
  netView: boolean;
  modelOpacity: number;
  depthOpacityEnabled: boolean;
  nearOpacity: number;
  farOpacity: number;
  depthTintEnabled: boolean;
  nearTintColor: string;
  farTintColor: string;
  depthTintStrength: number;
  projection: number;
  sceneCameraMode?: SceneCameraMode;
  cameraTravel: number;
  telephotoOptical: number;
  theaterObjectScale: number;
  theaterRoomEnabled: boolean;
  theaterImageRepeat: number;
  theaterImageScale: number;
  shadowsEnabled: boolean;
  shadowOpacity: number;
  shadowStrength: number;
  shadowSoftness: number;
  surfaceRoughness: number;
  surfaceMetalness: number;
  reflectionStrength: number;
  theaterWallMaterial: SurfaceMaterialKind;
  theaterWallColor: string;
  theaterWallOpacity: number;
  theaterForcefieldOpacity: number;
  theaterEdgeColor: string;
  theaterEdgeWidth: number;
  theaterEdgeOpacity: number;
}

const BASE_VIEW_HEIGHT = 5.2;
const FOCUS_DISTANCE_MIN = 4.5;
const FOCUS_DISTANCE_MAX = 13.5;
const CUBE_FSP_WORLD_SIZE = 4.2;
const CUBE_FSP_REGION_COLORS = [
  '#2a7768', '#4f8c74', '#7f8151', '#8a6550', '#4b7180',
  '#83546a', '#647f45', '#8b784d', '#536d83', '#7b6741',
];

const depthOfFieldVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const depthOfFieldFragmentShader = `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec2 resolution;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float focusDistance;
  uniform float focusBand;
  uniform float blurStrength;
  uniform float blurTone;
  uniform float fisheyeStrength;
  uniform float isPerspective;
  varying vec2 vUv;

  void main() {
    vec2 centeredUv = vUv - vec2(0.5);
    float radial2 = dot(centeredUv * 2.0, centeredUv * 2.0);
    vec2 sampleUv = centeredUv * (1.0 - 0.28 * fisheyeStrength * radial2) + vec2(0.5);
    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      gl_FragColor = vec4(0.0);
      return;
    }
    vec4 centerColor = texture2D(tColor, sampleUv);
    float depth = texture2D(tDepth, sampleUv).x;
    if (depth >= 0.99999 || blurStrength <= 0.001) {
      gl_FragColor = centerColor;
      return;
    }

    float viewDistance = mix(cameraNear, cameraFar, depth);
    if (isPerspective > 0.5) {
      float ndcDepth = depth * 2.0 - 1.0;
      viewDistance = (2.0 * cameraNear * cameraFar)
        / (cameraFar + cameraNear - ndcDepth * (cameraFar - cameraNear));
    }
    float distanceOutsideFocus = max(0.0, abs(viewDistance - focusDistance) - focusBand * 0.5);
    float blurRadius = clamp(distanceOutsideFocus / 4.5, 0.0, 1.0) * blurStrength * 24.0;
    if (blurRadius < 0.75) {
      gl_FragColor = centerColor;
      return;
    }

    vec2 pixel = blurRadius / resolution;
    vec4 colorSum = centerColor * 2.0;
    float weightSum = 2.0;
    for (int sampleIndex = 0; sampleIndex < 8; sampleIndex++) {
      float angle = 0.78539816339 * float(sampleIndex);
      vec2 direction = vec2(cos(angle), sin(angle));
      colorSum += texture2D(tColor, sampleUv + direction * pixel);
      weightSum += 1.0;
    }
    vec4 blurredColor = colorSum / weightSum;
    float toneBias = clamp(blurTone, -1.0, 1.0);
    if (abs(toneBias) > 0.001) {
      if (toneBias > 0.0) {
        blurredColor.rgb = mix(blurredColor.rgb, vec3(blurredColor.a), toneBias);
      } else {
        blurredColor.rgb *= 1.0 + toneBias;
      }
    }
    gl_FragColor = blurredColor;
  }
`;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function collisionDensityForFootprint(percent: number): number {
  const scale = Math.max(0.01, percent / 100);
  return 1 / (scale * scale * scale);
}

function radians(degrees: number): number {
  return degrees * Math.PI / 180;
}

export function createCheckerCanvas(settings: SurfaceRenderSettings): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the checkerboard texture.');
  const cellCount = Math.max(2, Math.round(settings.checkerSize));
  const cellSize = canvas.width / cellCount;
  for (let y = 0; y < cellCount; y++) {
    for (let x = 0; x < cellCount; x++) {
      context.fillStyle = (x + y) % 2 === 0 ? settings.checkerLight : settings.checkerDark;
      context.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }
  return canvas;
}

function createTileAspectImage(
  source: HTMLCanvasElement,
  tileShape: SurfaceRenderSettings['tileShape'],
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = tileShape === 'square' ? 1024 : 576;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not prepare the image for the selected tile shape.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

type TheaterWallFace = 'back' | 'left' | 'right' | 'ceiling' | 'floor';

function mapTheaterWallTexture(
  geometry: THREE.BufferGeometry,
  matrixWorld: THREE.Matrix4,
  volume: SceneVolume,
  face: TheaterWallFace,
): void {
  const positions = geometry.getAttribute('position');
  if (!positions) return;
  const uv = new Float32Array(positions.count * 2);
  const halfWidth = volume.width / 2;
  const halfHeight = volume.height / 2;
  const halfDepth = volume.depth / 2;
  const point = new THREE.Vector3();

  for (let index = 0; index < positions.count; index += 1) {
    point.fromBufferAttribute(positions, index).applyMatrix4(matrixWorld);
    if (face === 'back') {
      uv[index * 2] = (point.x + halfWidth) / volume.width;
      uv[index * 2 + 1] = (point.y + halfHeight) / volume.height;
    } else if (face === 'left') {
      uv[index * 2] = (halfDepth - point.z) / volume.depth;
      uv[index * 2 + 1] = (point.y + halfHeight) / volume.height;
    } else if (face === 'right') {
      uv[index * 2] = (point.z + halfDepth) / volume.depth;
      uv[index * 2 + 1] = (point.y + halfHeight) / volume.height;
    } else {
      uv[index * 2] = (point.x + halfWidth) / volume.width;
      uv[index * 2 + 1] = (halfDepth - point.z) / volume.depth;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function applyTextureSettings(texture: THREE.Texture, settings: SurfaceRenderSettings): void {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  const repeat = clamp(settings.textureRepeat * settings.textureScale, 0.25, 32);
  texture.repeat.set(repeat, repeat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

export function createStudioEnvironment(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the studio reflection environment.');
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, '#a9c4d1');
  gradient.addColorStop(0.32, '#e9e1cb');
  gradient.addColorStop(0.56, '#597982');
  gradient.addColorStop(1, '#142126');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const softbox = (x: number, width: number, alpha: number) => {
    const light = context.createLinearGradient(x, 0, x + width, 0);
    light.addColorStop(0, 'rgba(255,255,255,0)');
    light.addColorStop(0.5, `rgba(255,250,231,${alpha})`);
    light.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = light;
    context.fillRect(x, 18, width, 196);
  };
  softbox(76, 70, 0.8);
  softbox(252, 46, 0.45);
  softbox(390, 82, 0.65);
  const accent = context.createLinearGradient(0, 0, canvas.width, 0);
  accent.addColorStop(0, 'rgba(27,170,169,0.26)');
  accent.addColorStop(0.5, 'rgba(27,170,169,0)');
  accent.addColorStop(1, 'rgba(207,104,70,0.24)');
  context.fillStyle = accent;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class SurfaceRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 100);
  private perspectiveCamera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
  private sceneCameraTarget = new THREE.Vector3();
  private ambient: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private environmentTexture: THREE.CanvasTexture;
  private dofTarget: THREE.WebGLRenderTarget;
  private depthTarget: THREE.WebGLRenderTarget;
  private dofScene = new THREE.Scene();
  private dofCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private dofMaterial: THREE.ShaderMaterial;
  private depthMaterial: THREE.MeshDepthMaterial;
  private branchJoinGeometry = new THREE.SphereGeometry(0.55, 20, 14);
  private branchJoinWireGeometry: LineSegmentsGeometry;
  private wireMaterial: LineMaterial;
  private depthWireMaterial: LineMaterial;
  private mainRoot = new THREE.Group();
  private cubeFspRoot = new THREE.Group();
  private cubeFspCandidate: CubeFspCandidate | null = null;
  private cubeFspPhoto: HTMLCanvasElement | null = null;
  private cubeFspPhotoTexture: THREE.CanvasTexture | null = null;
  private cubeFspNegativeTexture: THREE.CanvasTexture | null = null;
  private cubeFspViewMode: 'face' | 'inspect' | 'negative' = 'face';
  private cubeFspExploded = 0;
  private cubeFspHiddenChildren = new Map<THREE.Object3D, boolean>();
  private wrapRoots: THREE.Group[] = [];
  private wrapCellOffsets: Array<{ x: number; y: number; z: number }> = [];
  private sceneVolume: SceneVolume | null = null;
  private sceneRoomVisual: THREE.Group | null = null;
  private theaterEdgeMaterial: LineMaterial | null = null;
  private sceneRoomTexture: THREE.CanvasTexture | null = null;
  private sceneRoomKey = '';
  private multiBoundaryColliders: import('@dimforge/rapier3d-compat').Collider[] = [];
  private surfaceGeometry: THREE.BufferGeometry | null = null;
  private surfaceWireGeometry: LineSegmentsGeometry | null = null;
  private wireBasePositions: Float32Array | null = null;
  private basePositions: Float32Array | null = null;
  private polyhedronData: PolyhedronRenderData | null = null;
  private polyhedronDataRecipe = '';
  private facePaletteKey = '';
  private solidRoot: THREE.Group | null = null;
  private solidFloor: THREE.Mesh | null = null;
  private physicsWorld: import('@dimforge/rapier3d-compat').World | null = null;
  private physicsBody: import('@dimforge/rapier3d-compat').RigidBody | null = null;
  private physicsCollider: import('@dimforge/rapier3d-compat').Collider | null = null;
  private rapierModule: typeof import('@dimforge/rapier3d-compat') | null = null;
  private physicsAccumulator = 0;
  private lastPhysicsElapsed: number | null = null;
  private multiPhysicsWorld: import('@dimforge/rapier3d-compat').World | null = null;
  private multiPhysicsRoot: THREE.Group | null = null;
  private multiPhysicsBodies: Array<{
    body: import('@dimforge/rapier3d-compat').RigidBody;
    collider: import('@dimforge/rapier3d-compat').Collider;
    visual: THREE.Group;
    source: PolyhedronRenderData;
    baseVertices: Float32Array;
    prototype: PackingPrototype;
    sizeFactor: number;
    initialSizeFactor: number;
    collisionRadius: number;
    heading: THREE.Vector3;
    initialPose: Pose;
    selectionOutline: LineSegments2;
    wrapCopies: THREE.Group[];
    dragging: boolean;
  }> = [];
  private multiClusterOutline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial> | null = null;
  private multiClusterOutlineCopies: THREE.LineLoop[] = [];
  private scatterSelectionHighlightsVisible = true;
  private selectedScatterBodyIndex: number | null = null;
  private selectedScatterBodyIndices = new Set<number>();
  private allScatterBodiesSelected = false;
  private scatterBodyDrag: {
    index: number;
    plane: THREE.Plane;
    grabOffset: THREE.Vector3;
    cellOffset: THREE.Vector3;
  } | null = null;
  private scatterGroupDrag: {
    plane: THREE.Plane;
    grabOffset: THREE.Vector3;
    startCenter: THREE.Vector3;
    startPositions: THREE.Vector3[];
    scaleFactor: number;
    rotation: THREE.Quaternion;
    indices: number[];
  } | null = null;
  private readonly scatterRaycaster = new THREE.Raycaster();
  private readonly scatterPointer = new THREE.Vector2();
  private multiPhysicsAccumulator = 0;
  private lastMultiPhysicsElapsed: number | null = null;
  private multiPhysicsSceneScale = 1;
  private multiPhysicsAttraction = 0;
  private multiPhysicsThrustPercent = 0;
  private multiPhysicsThrustActive = false;
  private multiPhysicsCollisionFootprintPercent = 100;
  private multiGravityPercent = 0;
  private multiPhysicsPaused = false;
  private multiPhysicsPaletteKey = '';
  private material: THREE.MeshPhysicalMaterial | null = null;
  private currentTexture: THREE.Texture | null = null;
  private checkerTexture: THREE.CanvasTexture | null = null;
  private imageTexture: THREE.CanvasTexture | null = null;
  private textureCanvas: HTMLCanvasElement | null = null;
  private imageTextureCanvas: HTMLCanvasElement | null = null;
  private uploadedImage: HTMLCanvasElement | null = null;
  private uploadedBackground: HTMLCanvasElement | null = null;
  private settings: SurfaceRenderSettings;
  private geometryKey = '';
  private materialKey = '';
  private lastRenderSize = { width: 0, height: 0 };
  private rootLocalBounds = new THREE.Box3(
    new THREE.Vector3(-1, -1, -1),
    new THREE.Vector3(1, 1, 1),
  );
  private readonly visibleDepthRange = new VisibleGeometryDepthRange();
  private disposed = false;
  private surfaceWiggleWasActive = false;
  private readonly depthAppearanceUniforms = {
    depthNear: { value: 0 },
    depthFar: { value: 1 },
    fogEnabled: { value: 0 },
    fogColor: { value: new THREE.Color('#3a6274') },
    fogDensity: { value: 0.06 },
    fogStart: { value: 0 },
    fogEnd: { value: 1 },
    opacityEnabled: { value: 0 },
    nearOpacity: { value: 0.22 },
    farOpacity: { value: 1 },
    tintEnabled: { value: 0 },
    tintStrength: { value: 0.35 },
    nearTint: { value: new THREE.Color('#79cbe0') },
    farTint: { value: new THREE.Color('#efbd75') },
  };

  constructor(settings: SurfaceRenderSettings) {
    this.settings = { ...settings };
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.camera.position.set(0, 0, 9);
    this.camera.lookAt(0, 0, 0);
    this.perspectiveCamera.position.set(0, 0, 9);
    this.perspectiveCamera.lookAt(0, 0, 0);
    this.dofCamera.position.z = 1;
    this.environmentTexture = createStudioEnvironment();
    this.scene.environment = this.environmentTexture;
    this.wireMaterial = new LineMaterial({
      color: settings.meshColor,
      linewidth: settings.meshLineWidth,
      worldUnits: false,
      transparent: true,
      opacity: settings.modelOpacity / 100,
      depthWrite: true,
      depthTest: true,
      fog: true,
    });
    this.installWireDepthShader();
    this.depthWireMaterial = new LineMaterial({
      color: 0xffffff,
      linewidth: settings.meshLineWidth,
      worldUnits: false,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      depthTest: true,
      colorWrite: false,
      fog: false,
    });
    const joinWireSource = new THREE.WireframeGeometry(this.branchJoinGeometry);
    this.branchJoinWireGeometry = new LineSegmentsGeometry();
    this.branchJoinWireGeometry.setPositions(
      Array.from(joinWireSource.getAttribute('position').array as ArrayLike<number>),
    );
    joinWireSource.dispose();

    this.ambient = new THREE.AmbientLight(0xffffff, settings.ambientIntensity);
    this.keyLight = new THREE.DirectionalLight(settings.keyColor, settings.keyIntensity);
    this.fillLight = new THREE.DirectionalLight(settings.fillColor, settings.fillIntensity);
    this.fillLight.position.set(5, -2, 4);
    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 64),
      new THREE.ShadowMaterial({ color: 0x132127, opacity: settings.shadowOpacity / 100 }),
    );
    this.shadowPlane.name = 'surface-shadow-catcher';
    this.shadowPlane.position.z = -4;
    this.shadowPlane.receiveShadow = true;
    this.cubeFspRoot.name = 'cube-fsp-root';
    this.mainRoot.add(this.cubeFspRoot);
    this.scene.add(this.ambient, this.keyLight, this.fillLight, this.shadowPlane, this.mainRoot);
    this.depthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.BasicDepthPacking,
      colorWrite: false,
    });
    this.dofTarget = new THREE.WebGLRenderTarget(1, 1, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.dofTarget.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.dofTarget.depthTexture.format = THREE.DepthFormat;
    this.depthTarget = new THREE.WebGLRenderTarget(1, 1, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.depthTarget.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.depthTarget.depthTexture.format = THREE.DepthFormat;
    this.dofMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.dofTarget.texture },
        tDepth: { value: this.dofTarget.depthTexture },
        resolution: { value: new THREE.Vector2(1, 1) },
        cameraNear: { value: this.camera.near },
        cameraFar: { value: this.camera.far },
        isPerspective: { value: 0 },
        fisheyeStrength: { value: 0 },
        focusDistance: {
          value: FOCUS_DISTANCE_MIN
            + (FOCUS_DISTANCE_MAX - FOCUS_DISTANCE_MIN) * settings.focusPosition / 100,
        },
        focusBand: { value: settings.focusBand },
        blurStrength: { value: settings.blurStrength / 100 },
        blurTone: { value: 0 },
      },
      vertexShader: depthOfFieldVertexShader,
      fragmentShader: depthOfFieldFragmentShader,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    const dofQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dofMaterial);
    this.dofScene.add(dofQuad);
    this.syncLighting();
    this.rebuildSurface();
    this.updateMaterial();
    this.syncAppearance();
  }

  get renderCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setImageTile(image: HTMLCanvasElement | null): void {
    this.uploadedImage = image;
    this.materialKey = '';
    this.sceneRoomKey = '';
    this.updateMaterial();
    this.syncAppearance();
    this.syncSceneRoomVisual();
  }

  setBackgroundImage(image: HTMLCanvasElement | null): void {
    this.uploadedBackground = image;
    this.sceneRoomKey = '';
    this.syncSceneRoomVisual();
  }

  setCubeFspLayer(
    candidate: CubeFspCandidate | null,
    photo: HTMLCanvasElement | null,
    viewMode: 'face' | 'inspect' | 'negative',
    exploded = 0,
  ): void {
    this.cubeFspExploded = clamp(exploded, 0, 200);
    const layoutChanged = candidate !== this.cubeFspCandidate
      || photo !== this.cubeFspPhoto
      || viewMode !== this.cubeFspViewMode;
    if (photo !== this.cubeFspPhoto) {
      this.cubeFspPhotoTexture?.dispose();
      this.cubeFspPhotoTexture = null;
      if (photo) {
        this.cubeFspPhotoTexture = new THREE.CanvasTexture(photo);
        applyTextureSettings(this.cubeFspPhotoTexture, this.settings);
      }
    }
    this.cubeFspCandidate = candidate;
    this.cubeFspPhoto = photo;
    this.cubeFspViewMode = viewMode;
    if (!layoutChanged) {
      this.syncCubeFspExplosion();
      return;
    }
    this.rebuildCubeFspLayer();
    this.syncCubeFspExplosion();
    this.syncCubeFspVisibility();
    this.syncAppearance();
  }

  private rebuildCubeFspLayer(): void {
    const ownedMaterials = new Set<THREE.Material>();
    this.cubeFspRoot.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof LineSegments2) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => {
          if (material !== this.wireMaterial && material !== this.depthWireMaterial) {
            ownedMaterials.add(material);
          }
        });
      }
    });
    ownedMaterials.forEach(material => material.dispose());
    this.cubeFspRoot.clear();
    this.cubeFspNegativeTexture?.dispose();
    this.cubeFspNegativeTexture = null;

    const candidate = this.cubeFspCandidate;
    if (!candidate) return;
    const worldSize = CUBE_FSP_WORLD_SIZE;
    const half = worldSize / 2;

    if (this.cubeFspViewMode === 'negative') {
      const canvas = document.createElement('canvas');
      canvas.width = candidate.gridSize * 8;
      canvas.height = candidate.gridSize * 8;
      const context = canvas.getContext('2d');
      if (context) {
        const cell = canvas.width / candidate.gridSize;
        context.fillStyle = '#10181b';
        context.fillRect(0, 0, canvas.width, canvas.height);
        for (let y = 0; y < candidate.gridSize; y += 1) {
          for (let x = 0; x < candidate.gridSize; x += 1) {
            const index = y * candidate.gridSize + x;
            if (candidate.occupied[index]) continue;
            const region = candidate.negativeLabels[index];
            context.fillStyle = CUBE_FSP_REGION_COLORS[(region - 1) % CUBE_FSP_REGION_COLORS.length]
              ?? '#43816f';
            context.fillRect(x * cell, y * cell, cell, cell);
          }
        }
        this.cubeFspNegativeTexture = new THREE.CanvasTexture(canvas);
        this.cubeFspNegativeTexture.colorSpace = THREE.SRGBColorSpace;
        this.cubeFspNegativeTexture.needsUpdate = true;
        const material = new THREE.MeshPhysicalMaterial({
          map: this.cubeFspNegativeTexture,
          side: THREE.DoubleSide,
          roughness: 1,
          transparent: this.settings.modelOpacity < 100,
          opacity: this.settings.modelOpacity / 100,
          depthWrite: this.settings.modelOpacity >= 100,
        });
        this.installSurfaceDepthShader(material);
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(worldSize, worldSize),
          material,
        );
        plane.name = 'cube-fsp-negative';
        plane.position.z = half + 0.01;
        this.cubeFspRoot.add(plane);
      }
    } else {
      const placements = candidate.placements;
      const gridSize = candidate.gridSize;
      const cellSize = worldSize / gridSize;
      const texture = this.cubeFspPhotoTexture ?? this.currentTexture;
      if (this.cubeFspPhotoTexture) applyTextureSettings(this.cubeFspPhotoTexture, this.settings);
      const palette = getPaletteSwatches(
        this.settings.polyhedronPalette,
        this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette],
        this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
        this.settings.vividPalette,
      );
      placements.forEach((placement, index) => {
        let paletteIndex = index % palette.length;
        if (this.settings.polyhedronColorMode === 'size') {
          paletteIndex = Math.min(
            palette.length - 1,
            Math.floor((placement.size / gridSize) * palette.length),
          );
        } else if (this.settings.polyhedronColorMode === 'adjacency') {
          paletteIndex = Math.abs(Math.floor(placement.x * 7 + placement.y * 11)) % palette.length;
        }
        const color = this.cubeFspPhotoTexture
          || texture && this.settings.material === 'image'
          ? '#ffffff'
          : this.settings.polyhedronColorMode === 'source'
            ? this.settings.solidColor
            : palette[paletteIndex];
        const material = this.material?.clone() ?? new THREE.MeshPhysicalMaterial();
        material.vertexColors = false;
        material.map = texture;
        material.color.set(color);
        material.envMap = this.environmentTexture;
        material.envMapIntensity = clamp(this.settings.reflectionStrength / 100, 0, 2);
        material.roughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
        material.metalness = clamp(this.settings.surfaceMetalness / 100, 0, 1);
        material.clearcoat = clamp(this.settings.reflectionStrength / 100, 0, 1);
        material.clearcoatRoughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
        const opacityState = getCubeFspOpacityState(
          this.settings.modelOpacity,
          this.settings.depthOpacityEnabled,
          this.settings.nearOpacity,
          this.settings.farOpacity,
        );
        material.transparent = opacityState.transparent;
        material.opacity = opacityState.opacity;
        material.depthWrite = opacityState.depthWrite;
        this.installSurfaceDepthShader(material);

        const size = placement.size * cellSize;
        const offsetsX = candidate.toroidal && placement.x + placement.size > gridSize
          ? [0, -gridSize]
          : [0];
        const offsetsY = candidate.toroidal && placement.y + placement.size > gridSize
          ? [0, -gridSize]
          : [0];
        offsetsY.forEach(offsetY => offsetsX.forEach(offsetX => {
          const left = -half + (placement.x + offsetX) * cellSize;
          const top = half - (placement.y + offsetY) * cellSize;
          const geometry = new THREE.BoxGeometry(size, size, size);
          const cube = new THREE.Mesh(geometry, Array(6).fill(material));
          cube.name = 'cube-fsp-body';
          cube.userData.cubeFspIndex = index;
          cube.position.set(left + size / 2, top - size / 2, half - size / 2);
          cube.userData.packedPosition = cube.position.clone();
          cube.castShadow = true;
          cube.receiveShadow = true;
          cube.visible = this.settings.displayMode !== 'mesh';
          this.cubeFspRoot.add(cube);

          const edgeSource = new THREE.EdgesGeometry(geometry);
          const edgeGeometry = new LineSegmentsGeometry();
          edgeGeometry.setPositions(Array.from(edgeSource.getAttribute('position').array));
          edgeSource.dispose();
          const edges = new LineSegments2(edgeGeometry, this.wireMaterial);
          edges.name = 'cube-fsp-wireframe';
          edges.position.copy(cube.position);
          edges.position.z += 0.003;
          edges.userData.packedPosition = edges.position.clone();
          edges.visible = this.settings.displayMode !== 'surface';
          this.cubeFspRoot.add(edges);
        }));
      });
    }

    const frameGeometry = new LineSegmentsGeometry();
    frameGeometry.setPositions([
      -half, -half, half + 0.02, half, -half, half + 0.02,
      half, -half, half + 0.02, half, half, half + 0.02,
      half, half, half + 0.02, -half, half, half + 0.02,
      -half, half, half + 0.02, -half, -half, half + 0.02,
    ]);
    const frame = new LineSegments2(frameGeometry, this.wireMaterial);
    frame.name = 'cube-fsp-wireframe-frame';
    this.cubeFspRoot.add(frame);
    this.cubeFspRoot.visible = true;
  }

  private syncCubeFspExplosion(): void {
    const candidate = this.cubeFspCandidate;
    const inspect = this.cubeFspViewMode === 'inspect';
    let largest = 0;
    candidate?.placements.forEach(piece => { largest = Math.max(largest, piece.size); });
    const centerZ = candidate
      ? CUBE_FSP_WORLD_SIZE / 2 - largest * CUBE_FSP_WORLD_SIZE / candidate.gridSize / 2
      : 0;
    const factor = inspect ? 1 + this.cubeFspExploded / 100 : 1;
    this.cubeFspRoot.position.z = inspect ? -centerZ : 0;
    this.cubeFspRoot.children.forEach(child => {
      const packed = child.userData.packedPosition as THREE.Vector3 | undefined;
      if (packed) {
        child.position.copy(packed);
        if (inspect) {
          child.position.z -= centerZ;
          child.position.multiplyScalar(factor);
          child.position.z += centerZ;
        }
      }
      if (child.name === 'cube-fsp-wireframe-frame') {
        child.visible = !inspect || this.cubeFspExploded === 0;
      }
    });
  }

  private syncCubeFspVisibility(): void {
    const active = Boolean(this.cubeFspCandidate);
    this.cubeFspRoot.visible = active;
    if (!active) {
      this.cubeFspHiddenChildren.forEach((visible, child) => { child.visible = visible; });
      this.cubeFspHiddenChildren.clear();
      return;
    }
    this.mainRoot.children.forEach(child => {
      if (child === this.cubeFspRoot) return;
      if (!this.cubeFspHiddenChildren.has(child)) this.cubeFspHiddenChildren.set(child, child.visible);
      child.visible = false;
    });
    this.cubeFspRoot.traverse(object => {
      if (object instanceof THREE.Mesh && object.name === 'cube-fsp-body') {
        object.visible = active && this.cubeFspViewMode !== 'negative'
          && this.settings.displayMode !== 'mesh'
          && this.settings.modelOpacity > 0.001;
      } else if (object instanceof LineSegments2 && object.name.includes('cube-fsp-wireframe')) {
        object.visible = active && (
          object.name.endsWith('-frame') && (this.cubeFspViewMode !== 'inspect' || this.cubeFspExploded === 0)
          || this.cubeFspViewMode !== 'negative' && this.settings.displayMode !== 'surface'
            && !object.name.endsWith('-frame')
        );
      } else if (object.name === 'cube-fsp-negative') {
        object.visible = active && this.cubeFspViewMode === 'negative';
      }
    });
  }

  private syncCubeFspAppearance(): void {
    if (!this.cubeFspCandidate || this.cubeFspViewMode === 'negative') return;
    const texture = this.cubeFspPhotoTexture ?? this.currentTexture;
    const palette = getPaletteSwatches(
      this.settings.polyhedronPalette,
      this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette],
      this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
      this.settings.vividPalette,
    );
    this.cubeFspRoot.traverse(object => {
      if (!(object instanceof THREE.Mesh) || object.name !== 'cube-fsp-body') return;
      const index = Number(object.userData.cubeFspIndex) || 0;
      const placement = this.cubeFspCandidate?.placements[index];
      const size = placement?.size ?? 1;
      let paletteIndex = index % palette.length;
      if (this.settings.polyhedronColorMode === 'size') {
        paletteIndex = Math.min(palette.length - 1, Math.floor(size / this.cubeFspCandidate!.gridSize * palette.length));
      } else if (this.settings.polyhedronColorMode === 'adjacency' && placement) {
        paletteIndex = Math.abs(Math.floor(placement.x * 7 + placement.y * 11)) % palette.length;
      }
      const color = this.cubeFspPhotoTexture
        || texture && this.settings.material === 'image'
        ? '#ffffff'
        : this.settings.polyhedronColorMode === 'source'
          ? this.settings.solidColor
          : palette[paletteIndex];
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(material => {
        if (!(material instanceof THREE.MeshPhysicalMaterial)) return;
        const map = this.cubeFspPhotoTexture
          ? this.cubeFspPhotoTexture
          : this.currentTexture;
        if (material.map !== map) {
          material.map = map;
          material.needsUpdate = true;
        }
        material.color.set(color);
        const opacityState = getCubeFspOpacityState(
          this.settings.modelOpacity,
          this.settings.depthOpacityEnabled,
          this.settings.nearOpacity,
          this.settings.farOpacity,
        );
        material.opacity = opacityState.opacity;
        material.roughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
        material.metalness = clamp(this.settings.surfaceMetalness / 100, 0, 1);
        material.envMapIntensity = clamp(this.settings.reflectionStrength / 100, 0, 2);
        material.clearcoat = clamp(this.settings.reflectionStrength / 100, 0, 1);
        material.clearcoatRoughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
        if (material.transparent !== opacityState.transparent) {
          material.transparent = opacityState.transparent;
          material.needsUpdate = true;
        }
        material.depthWrite = opacityState.depthWrite;
      });
    });
    if (this.cubeFspPhotoTexture) applyTextureSettings(this.cubeFspPhotoTexture, this.settings);
    this.syncCubeFspVisibility();
  }

  setScatterSelectionHighlightsVisible(visible: boolean): void {
    this.scatterSelectionHighlightsVisible = Boolean(visible);
    this.syncScatterSelectionIndicators();
    this.updateScatterAttractVisuals();
  }

  private getSceneVolumeForAspect(aspect: number): SceneVolume {
    const volume = getSceneVolume(aspect);
    return { ...volume, depth: SCENE_BASE_HEIGHT * GOLDEN_RATIO };
  }

  private getArtworkAspect(): number {
    if (this.lastRenderSize.width > 1 && this.lastRenderSize.height > 1) {
      return this.lastRenderSize.width / this.lastRenderSize.height;
    }
    return this.settings.tileShape === 'square' ? 1 : 16 / 9;
  }

  private createSceneRoomVisual(volume: SceneVolume): THREE.Group {
    const room = new THREE.Group();
    room.name = 'theater-bounding-brick';
    const { theaterWallMaterial, theaterWallColor } = this.settings;
    const textureCanvas = theaterWallMaterial === 'checker'
      ? createCheckerCanvas(this.settings)
      : theaterWallMaterial === 'image' && this.uploadedBackground
        ? this.uploadedBackground
        : null;
    const texture = textureCanvas ? new THREE.CanvasTexture(textureCanvas) : null;
    if (texture) {
      if (theaterWallMaterial === 'image') {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        const imageRepeat = clamp(
          this.settings.theaterImageRepeat * this.settings.theaterImageScale,
          0.25,
          32,
        );
        texture.repeat.set(imageRepeat, imageRepeat);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        texture.needsUpdate = true;
      } else {
        applyTextureSettings(texture, this.settings);
      }
      this.sceneRoomTexture = texture;
    }
    const addWall = (
      name: string,
      width: number,
      height: number,
      position: THREE.Vector3,
      rotation: THREE.Euler,
    ) => {
      const geometry = new THREE.PlaneGeometry(width, height);
      const imageMaterial = texture && theaterWallMaterial === 'image';
      const material = imageMaterial
        ? new THREE.MeshBasicMaterial({
          color: '#ffffff',
          map: texture,
          transparent: this.settings.theaterWallOpacity < 100,
          opacity: clamp(this.settings.theaterWallOpacity, 0, 100) / 100,
          side: THREE.DoubleSide,
          depthWrite: this.settings.theaterWallOpacity >= 100,
          toneMapped: false,
        })
        : new THREE.MeshStandardMaterial({
          color: theaterWallColor,
          map: texture,
          roughness: 0.92,
          metalness: 0,
          transparent: this.settings.theaterWallOpacity < 100,
          opacity: clamp(this.settings.theaterWallOpacity, 0, 100) / 100,
          side: THREE.DoubleSide,
          depthWrite: this.settings.theaterWallOpacity >= 100,
        });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.position.copy(position);
      mesh.rotation.copy(rotation);
      mesh.updateMatrix();
      mesh.updateMatrixWorld(true);
      const face = name.replace('theater-wall-', '') as TheaterWallFace;
      if (imageMaterial) {
        mapTheaterWallTexture(
          geometry,
          mesh.matrixWorld,
          volume,
          face,
        );
      }
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      room.add(mesh);
    };
    const hw = volume.width / 2, hh = volume.height / 2, hd = volume.depth / 2;
    addWall('theater-wall-back', volume.width, volume.height, new THREE.Vector3(0, 0, -hd), new THREE.Euler());
    addWall('theater-wall-left', volume.depth, volume.height, new THREE.Vector3(-hw, 0, 0), new THREE.Euler(0, -Math.PI / 2, 0));
    addWall('theater-wall-right', volume.depth, volume.height, new THREE.Vector3(hw, 0, 0), new THREE.Euler(0, Math.PI / 2, 0));
    addWall('theater-wall-ceiling', volume.width, volume.depth, new THREE.Vector3(0, hh, 0), new THREE.Euler(-Math.PI / 2, 0, 0));
    addWall('theater-wall-floor', volume.width, volume.depth, new THREE.Vector3(0, -hh, 0), new THREE.Euler(Math.PI / 2, 0, 0));

    const forcefield = new THREE.Mesh(
      new THREE.PlaneGeometry(volume.width, volume.height),
      new THREE.MeshBasicMaterial({
        color: this.settings.theaterEdgeColor,
        transparent: true,
        opacity: clamp(this.settings.theaterForcefieldOpacity, 0, 30) / 100,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    forcefield.name = 'theater-forcefield-front';
    forcefield.position.z = hd;
    forcefield.renderOrder = 2;
    forcefield.userData.nonSelectable = true;
    room.add(forcefield);

    const box = new THREE.BoxGeometry(volume.width, volume.height, volume.depth);
    const boxEdges = new THREE.EdgesGeometry(box);
    const edgeGeometry = new LineSegmentsGeometry();
    edgeGeometry.setPositions(Array.from(boxEdges.attributes.position.array));
    boxEdges.dispose();
    box.dispose();
    const edgeMaterial = new LineMaterial({
      color: this.settings.theaterEdgeColor,
      transparent: true,
      opacity: clamp(this.settings.theaterEdgeOpacity, 0, 100) / 100,
      linewidth: clamp(this.settings.theaterEdgeWidth, 1, 12),
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    edgeMaterial.resolution.set(
      Math.max(1, this.lastRenderSize.width),
      Math.max(1, this.lastRenderSize.height),
    );
    this.theaterEdgeMaterial = edgeMaterial;
    const edges = new LineSegments2(edgeGeometry, edgeMaterial);
    edges.name = 'theater-brick-edges';
    edges.renderOrder = 1;
    room.add(edges);
    return room;
  }

  private syncSceneRoomVisual(): void {
    const volume = this.sceneVolume
      ?? this.getSceneVolumeForAspect(this.getArtworkAspect());
    const key = JSON.stringify({
      wrap: this.settings.toroidalWrap,
      theaterRoomEnabled: this.settings.theaterRoomEnabled,
      volume,
      wallMaterial: this.settings.theaterWallMaterial,
      wallColor: this.settings.theaterWallColor,
      wallOpacity: this.settings.theaterWallOpacity,
      forcefieldOpacity: this.settings.theaterForcefieldOpacity,
      edgeColor: this.settings.theaterEdgeColor,
      edgeWidth: this.settings.theaterEdgeWidth,
      edgeOpacity: this.settings.theaterEdgeOpacity,
      checkerSize: this.settings.checkerSize,
      checkerLight: this.settings.checkerLight,
      checkerDark: this.settings.checkerDark,
      textureRepeat: this.settings.textureRepeat,
      textureScale: this.settings.textureScale,
      tileShape: this.settings.tileShape,
    });
    if (key === this.sceneRoomKey) {
      if (this.settings.theaterWallMaterial === 'image' && this.sceneRoomTexture) {
        const imageRepeat = clamp(
          this.settings.theaterImageRepeat * this.settings.theaterImageScale,
          0.25,
          32,
        );
        this.sceneRoomTexture.repeat.set(imageRepeat, imageRepeat);
        this.sceneRoomTexture.needsUpdate = true;
      }
      return;
    }
    this.sceneRoomKey = key;
    if (this.sceneRoomVisual) {
      this.scene.remove(this.sceneRoomVisual);
      this.sceneRoomVisual.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof LineSegments2) object.geometry.dispose();
        if (object instanceof THREE.Mesh || object instanceof LineSegments2) {
          const material = object.material;
          if (Array.isArray(material)) material.forEach(entry => entry.dispose());
          else material.dispose();
        }
      });
      this.sceneRoomVisual = null;
    }
    this.sceneRoomTexture?.dispose();
    this.sceneRoomTexture = null;
    this.theaterEdgeMaterial = null;
    if (this.settings.toroidalWrap || !this.settings.theaterRoomEnabled) return;
    this.sceneRoomVisual = this.createSceneRoomVisual(volume);
    this.scene.add(this.sceneRoomVisual);
  }

  private clearSceneBoundaryColliders(): void {
    if (!this.multiPhysicsWorld) {
      this.multiBoundaryColliders = [];
      return;
    }
    this.multiBoundaryColliders.forEach(collider => this.multiPhysicsWorld?.removeCollider(collider, false));
    this.multiBoundaryColliders = [];
  }

  private syncSceneBoundaryColliders(): void {
    this.clearSceneBoundaryColliders();
    const world = this.multiPhysicsWorld;
    const rapier = this.rapierModule;
    const volume = this.sceneVolume;
    if (!world || !rapier || !volume || this.settings.toroidalWrap) return;
    const { width, height, depth } = volume;
    const thickness = 0.12;
    const wall = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => {
      const collider = rapier.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setFriction(0.6)
        .setRestitution(0.52);
      this.multiBoundaryColliders.push(world.createCollider(collider));
    };
    wall(thickness / 2, height / 2 + thickness, depth / 2 + thickness, -width / 2 - thickness / 2, 0, 0);
    wall(thickness / 2, height / 2 + thickness, depth / 2 + thickness, width / 2 + thickness / 2, 0, 0);
    wall(width / 2 + thickness, thickness / 2, depth / 2 + thickness, 0, -height / 2 - thickness / 2, 0);
    wall(width / 2 + thickness, thickness / 2, depth / 2 + thickness, 0, height / 2 + thickness / 2, 0);
    wall(width / 2 + thickness, height / 2 + thickness, thickness / 2, 0, 0, -depth / 2 - thickness / 2);
    wall(width / 2 + thickness, height / 2 + thickness, thickness / 2, 0, 0, depth / 2 + thickness / 2);
  }

  setPolyhedronData(data: PolyhedronRenderData): void {
    this.polyhedronData = data;
    this.polyhedronDataRecipe = data.recipe;
    if (
      !this.disposed
      && this.settings.geometryMode === 'polyhedron'
      && this.settings.polyhedronRecipe.replace(/\s+/g, '') === data.recipe
    ) {
      this.rebuildSurface();
      this.syncAppearance();
    }
  }

  async startPhysics(): Promise<void> {
    if (this.settings.geometryMode !== 'polyhedron') {
      throw new Error('Switch to Polyhedron geometry before starting the bounce test.');
    }
    const data = this.polyhedronData;
    if (!data || data.recipe !== this.settings.polyhedronRecipe.replace(/\s+/g, '')) {
      throw new Error('Wait for the current solid to finish building, then start the test.');
    }
    if (!this.solidRoot) throw new Error('The current solid is not ready for physics.');
    const startingRecipe = data.recipe;

    this.stopScatterAttract();
    this.stopPhysics();
    if (!this.rapierModule) {
      const rapier = await import('@dimforge/rapier3d-compat');
      await rapier.init();
      this.rapierModule = rapier;
    }
    if (
      this.disposed
      || this.settings.geometryMode !== 'polyhedron'
      || this.settings.polyhedronRecipe.replace(/\s+/g, '') !== startingRecipe
      || this.polyhedronData !== data
    ) {
      throw new Error('The solid changed before the physics test could start. Try again when it finishes building.');
    }
    const RAPIER = this.rapierModule;
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 60;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(6, 0.12, 4)
        .setTranslation(0, -1.38, 0)
        .setFriction(0.72)
        .setRestitution(0.45),
    );

    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, 2.2, 0)
        .setLinearDamping(0.08)
        .setAngularDamping(0.2),
    );
    const collider = RAPIER.ColliderDesc.convexHull(this.getScaledPolyhedronVertices(data));
    if (!collider) {
      world.free();
      throw new Error('Rapier could not build a convex collision hull for this solid.');
    }
    collider.setFriction(0.55).setRestitution(0.58);
    const physicsCollider = world.createCollider(collider, body);

    this.physicsWorld = world;
    this.physicsBody = body;
    this.physicsCollider = physicsCollider;
    this.physicsAccumulator = 0;
    this.lastPhysicsElapsed = null;
    this.setPhysicsFloorVisible(true);
    this.resetPhysics();
  }

  private createScatterBody(
    world: import('@dimforge/rapier3d-compat').World,
    root: THREE.Group,
    index: number,
    source: PolyhedronRenderData,
    prototype: PackingPrototype,
    sizeFactor: number,
    position: THREE.Vector3,
    rotation: THREE.Quaternion,
    sceneScale: number,
    collisionFootprintPercent = this.multiPhysicsCollisionFootprintPercent,
  ): (typeof this.multiPhysicsBodies)[number] {
    const rapier = this.rapierModule;
    if (!rapier) throw new Error('The physics engine is not ready to add an object.');
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w })
        .setLinearDamping(0.075)
        .setAngularDamping(0.18)
        .setCcdEnabled(true),
    );
    let visual: THREE.Group | null = null;
    try {
      const collisionScale = Math.max(0.01, sizeFactor * collisionFootprintPercent / 100);
      const scaledVertices = scalePolyhedronVertices(source.vertices, {
        x: this.settings.stretchX * collisionScale,
        y: this.settings.stretchY * collisionScale,
        z: this.settings.stretchZ * collisionScale,
      });
      for (let vertex = 0; vertex < scaledVertices.length; vertex++) scaledVertices[vertex] *= sceneScale;
      const colliderDescription = rapier.ColliderDesc.convexHull(scaledVertices);
      if (!colliderDescription) throw new Error(`Rapier could not build the collision hull for ${source.name}.`);
      colliderDescription
        .setFriction(0.52)
        .setRestitution(0.42)
        .setDensity(collisionDensityForFootprint(collisionFootprintPercent));
      const collider = world.createCollider(colliderDescription, body);

      const geometry = new THREE.BufferGeometry();
      const positions = Float32Array.from(source.fillPositions, value => value * sceneScale);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(source.fillUvs, 2));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const colors = colorPolyhedronFaces(
        source,
        this.settings.polyhedronColorMode,
        this.settings.polyhedronPalette,
        this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette],
        this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
        this.settings.vividPalette,
      );
      if (colors) {
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(
          buildFaceColorAttribute(colors, source.fillFaceIndices), 3,
        ));
      }
      const mesh = new THREE.Mesh(geometry, this.material ?? undefined);
      mesh.name = 'surface-fill';
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const edgePositions = Float32Array.from(source.edgePositions, value => value * sceneScale);
      const edgeGeometry = new LineSegmentsGeometry();
      edgeGeometry.setPositions(edgePositions);
      edgeGeometry.computeBoundingSphere();
      const wire = new LineSegments2(edgeGeometry, this.wireMaterial);
      wire.name = 'surface-wireframe';
      wire.castShadow = true;
      wire.receiveShadow = true;

      visual = new THREE.Group();
      visual.name = 'polyhedron-body';
      visual.add(mesh, wire);
      visual.userData.scatterBodyIndex = index;
      const selectionMaterial = new LineMaterial({
        color: '#ffd166',
        linewidth: 2.4,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        toneMapped: false,
      });
      selectionMaterial.resolution.copy(this.wireMaterial.resolution);
      const selectionOutline = new LineSegments2(edgeGeometry, selectionMaterial);
      selectionOutline.name = 'scatter-selection-outline';
      selectionOutline.visible = false;
      visual.add(selectionOutline);
      visual.scale.set(
        this.settings.stretchX * sizeFactor,
        this.settings.stretchY * sizeFactor,
        this.settings.stretchZ * sizeFactor,
      );
      visual.userData.sizeFactor = sizeFactor;
      root.add(visual);

      let radiusSquared = 0;
      for (let vertex = 0; vertex < source.vertices.length; vertex += 3) {
        radiusSquared = Math.max(
          radiusSquared,
          source.vertices[vertex] ** 2
            + source.vertices[vertex + 1] ** 2
            + source.vertices[vertex + 2] ** 2,
        );
      }
      const heading = new THREE.Vector3(
        Math.sin(index * 12.9898 + 1.7),
        Math.cos(index * 78.233 + 0.6),
        Math.sin(index * 39.425 + 2.1),
      ).normalize();
      const initialPose: Pose = { position: position.clone(), rotation: rotation.clone() };
      return {
        body,
        collider,
        visual,
        source,
        baseVertices: Float32Array.from(source.vertices),
        prototype,
        sizeFactor,
        initialSizeFactor: sizeFactor,
        heading,
        initialPose,
        collisionRadius: Math.sqrt(radiusSquared) * collisionScale * sceneScale
          * Math.max(this.settings.stretchX, this.settings.stretchY, this.settings.stretchZ),
        selectionOutline,
        wrapCopies: [],
        dragging: false,
      };
    } catch (error) {
      if (visual) {
        root.remove(visual);
        visual.traverse(object => {
          if (object instanceof THREE.Mesh || object instanceof LineSegments2) object.geometry.dispose();
          if (object instanceof LineSegments2 && object.name === 'scatter-selection-outline') {
            object.material.dispose();
          }
        });
      }
      world.removeRigidBody(body);
      throw error;
    }
  }

  async startScatterAttract(
    sources: PolyhedronRenderData[],
    prototypes: PackingPrototype[],
    gravityPercent = 0,
    interactionPercent = 0,
    bodyScales: number[] = [],
  ): Promise<void> {
    if (this.settings.geometryMode !== 'polyhedron') {
      throw new Error('Switch to Polyhedron geometry before starting Scatter & Attract.');
    }
    if (!sources.length || sources.length !== prototypes.length || sources.length > MAX_PACKING_BODIES) {
      throw new Error(`Scatter & Attract needs between 1 and ${MAX_PACKING_BODIES} valid selected solids.`);
    }
    const startingRecipe = this.settings.polyhedronRecipe.replace(/\s+/g, '');
    this.stopPhysics();
    this.stopScatterAttract();
    if (!this.rapierModule) {
      const rapier = await import('@dimforge/rapier3d-compat');
      await rapier.init();
      this.rapierModule = rapier;
    }
    if (this.disposed || this.settings.geometryMode !== 'polyhedron'
      || this.settings.polyhedronRecipe.replace(/\s+/g, '') !== startingRecipe) {
      throw new Error('The selected solid changed before Scatter & Attract could start. Try again when it finishes building.');
    }
    const RAPIER = this.rapierModule;
    // A camera fit must not cancel the user's chosen overall object size.
    // Establish the scene scale from unscaled source geometry and keep it fixed.
    const sourceRadii = sources.map(source => {
      let radiusSquared = 0;
      for (let index = 0; index < source.vertices.length; index += 3) {
        radiusSquared = Math.max(radiusSquared,
          source.vertices[index] ** 2 + source.vertices[index + 1] ** 2 + source.vertices[index + 2] ** 2);
      }
      return Math.sqrt(radiusSquared);
    });
    const largestRadius = Math.max(...sourceRadii);
    const initialShapeOrientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      radians(this.settings.rotationX),
      radians(this.settings.rotationY),
      radians(this.settings.rotationZ),
      'XYZ',
    ));
    const initial = scaffoldPoses(sources.length, largestRadius, 'cubic').map(pose => ({
      ...pose,
      // Static solids are rotated on the artwork root. Carry that same
      // orientation into each new rigid body so scene start doesn't change the
      // solid's apparent shape or orientation.
      rotation: initialShapeOrientation.clone().multiply(pose.rotation),
    }));
    const worldRadius = Math.max(...initial.map((pose, index) =>
      pose.position.length() + sourceRadii[index]));
    const sceneScale = 1.35 / Math.max(worldRadius, 1e-6);
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 60;
    const multiRoot = new THREE.Group();
    multiRoot.name = 'scatter-attract-bodies';
    const bodies: typeof this.multiPhysicsBodies = [];
    let clusterOutline: typeof this.multiClusterOutline = null;
    try {
      for (let index = 0; index < sources.length; index++) {
        const source = sources[index];
        const prototype = prototypes[index];
        const sizeFactor = Number.isFinite(bodyScales[index])
          ? clamp(bodyScales[index], 0.01, 16)
          : (prototype.sizeFactor ?? 1);
        const pose = initial[index];
        const translation = pose.position.clone().multiplyScalar(sceneScale);
        bodies.push(this.createScatterBody(
          world, multiRoot, index, source, prototype, sizeFactor, translation, pose.rotation, sceneScale,
        ));
      }
      const outlinePoints = Array.from({ length: 97 }, (_, index) => {
        const angle = (index / 96) * Math.PI * 2;
        return new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
      });
      clusterOutline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(outlinePoints),
        new THREE.LineBasicMaterial({
          color: '#ffd166',
          transparent: true,
          opacity: 0.96,
          depthTest: false,
          toneMapped: false,
        }),
      );
      clusterOutline.name = 'scatter-cluster-selection-outline';
      clusterOutline.visible = false;
      clusterOutline.renderOrder = 4;
      multiRoot.add(clusterOutline);
      this.multiPhysicsSceneScale = sceneScale;
      this.multiPhysicsAttraction = clamp(interactionPercent, -100, 100);
      this.multiGravityPercent = clamp(gravityPercent, -100, 100);
      this.multiPhysicsWorld = world;
      this.multiPhysicsBodies = bodies;
      this.multiPhysicsRoot = multiRoot;
      this.multiClusterOutline = clusterOutline;
      this.selectedScatterBodyIndex = null;
      this.selectedScatterBodyIndices.clear();
      this.allScatterBodiesSelected = false;
      this.scatterBodyDrag = null;
      this.scatterGroupDrag = null;
      this.sceneVolume = this.getSceneVolumeForAspect(this.settings.tileShape === 'square' ? 1 : 16 / 9);
      this.syncSceneRoomVisual();
      this.syncSceneBoundaryColliders();
      this.multiPhysicsAccumulator = 0;
      this.lastMultiPhysicsElapsed = null;
      this.multiPhysicsPaused = false;
      this.multiPhysicsPaletteKey = this.getFacePaletteKey();
      this.mainRoot.add(multiRoot);
      if (this.solidRoot) this.solidRoot.visible = false;
      this.rootLocalBounds.makeEmpty();
      this.updateScatterAttractVisuals();
      this.refreshWrapRootCopies();
      this.setScatterAttractParameters(gravityPercent, interactionPercent);
    } catch (error) {
      clusterOutline?.geometry.dispose();
      clusterOutline?.material.dispose();
      bodies.forEach(item => {
        item.visual.traverse(object => {
          if (object instanceof THREE.Mesh || object instanceof LineSegments2) {
            object.geometry.dispose();
          }
        });
      });
      world.free();
      throw error;
    }
  }

  setScatterAttractParameters(gravityPercent: number, interactionPercent: number): void {
    if (!this.multiPhysicsWorld) return;
    this.multiGravityPercent = clamp(gravityPercent, -100, 100);
    const gravity = gravityFromPercent(this.multiGravityPercent);
    const localGravity = new THREE.Vector3(0, -gravity, 0)
      .applyQuaternion(this.mainRoot.quaternion.clone().invert());
    this.multiPhysicsWorld.gravity = { x: localGravity.x, y: localGravity.y, z: localGravity.z };
    this.multiPhysicsAttraction = clamp(interactionPercent, -100, 100);
    this.multiPhysicsBodies.forEach(item => item.body.wakeUp());
  }

  getScatterBodySourceCounts(): Record<string, number> {
    return this.multiPhysicsBodies.reduce<Record<string, number>>((counts, item) => {
      const recipe = item.source.recipe.replace(/\s+/g, '');
      counts[recipe] = (counts[recipe] ?? 0) + 1;
      return counts;
    }, {});
  }

  reconcileScatterAttractBodies(
    sources: PolyhedronRenderData[],
    prototypes: PackingPrototype[],
    bodyScales: number[] = [],
  ): number[] {
    const world = this.multiPhysicsWorld;
    const root = this.multiPhysicsRoot;
    if (!world || !root) throw new Error('Start Scatter & Attract before changing its live body count.');
    if (sources.length !== prototypes.length || sources.length > MAX_PACKING_BODIES) {
      throw new Error(`The live scene can contain at most ${MAX_PACKING_BODIES} bodies.`);
    }
    const desiredCounts = new Map<string, number>();
    sources.forEach(source => {
      const recipe = source.recipe.replace(/\s+/g, '');
      desiredCounts.set(recipe, (desiredCounts.get(recipe) ?? 0) + 1);
    });
    const selectedBodies = new Set(
      this.getSelectedScatterBodyIndices()
        .map(index => this.multiPhysicsBodies[index])
        .filter(Boolean),
    );
    const wasAllSelected = this.allScatterBodiesSelected;
    const currentCounts = new Map<string, number>();
    this.multiPhysicsBodies.forEach(item => {
      const recipe = item.source.recipe.replace(/\s+/g, '');
      currentCounts.set(recipe, (currentCounts.get(recipe) ?? 0) + 1);
    });
    const removeIndices = new Set<number>();
    const excessByRecipe = new Map<string, number>();
    currentCounts.forEach((count, recipe) => {
      excessByRecipe.set(recipe, Math.max(0, count - (desiredCounts.get(recipe) ?? 0)));
    });
    for (let index = this.multiPhysicsBodies.length - 1; index >= 0; index--) {
      const recipe = this.multiPhysicsBodies[index].source.recipe.replace(/\s+/g, '');
      const excess = excessByRecipe.get(recipe) ?? 0;
      if (excess <= 0) continue;
      removeIndices.add(index);
      excessByRecipe.set(recipe, excess - 1);
    }
    if (removeIndices.size) this.removeScatterBodies(removeIndices);

    const remainingCounts = new Map<string, number>();
    this.multiPhysicsBodies.forEach(item => {
      const recipe = item.source.recipe.replace(/\s+/g, '');
      remainingCounts.set(recipe, (remainingCounts.get(recipe) ?? 0) + 1);
    });
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index];
      const recipe = source.recipe.replace(/\s+/g, '');
      const currentCount = remainingCounts.get(recipe) ?? 0;
      if (currentCount >= (desiredCounts.get(recipe) ?? 0)) continue;
      const prototype = prototypes[index];
      const sizeFactor = Number.isFinite(bodyScales[index])
        ? clamp(bodyScales[index], 0.01, 16)
        : (prototype.sizeFactor ?? 1);
      const placement = this.findScatterSpawnPlacement(source, sizeFactor);
      const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        'XYZ',
      ));
      const bodyIndex = this.multiPhysicsBodies.length;
      const body = this.createScatterBody(
        world,
        root,
        bodyIndex,
        source,
        prototype,
        sizeFactor,
        placement.position,
        orientation,
        this.multiPhysicsSceneScale,
        placement.collisionFootprintPercent,
      );
      this.multiPhysicsBodies.push(body);
      remainingCounts.set(recipe, currentCount + 1);
    }

    const addedSelection = wasAllSelected;
    this.selectedScatterBodyIndices = new Set(
      this.multiPhysicsBodies.flatMap((item, index) => (
        addedSelection || selectedBodies.has(item) ? [index] : []
      )),
    );
    this.allScatterBodiesSelected = addedSelection && this.multiPhysicsBodies.length > 0;
    this.selectedScatterBodyIndex = this.selectedScatterBodyIndices.size === 1
      ? this.selectedScatterBodyIndices.values().next().value ?? null
      : null;
    this.multiPhysicsBodies.forEach((item, index) => {
      item.visual.userData.scatterBodyIndex = index;
      item.wrapCopies.forEach(copy => {
        copy.userData.scatterBodyIndex = index;
        copy.name = `scatter-body-${index}-tile-copy`;
      });
    });
    this.syncScatterSelectionIndicators();
    if (this.multiClusterOutline) this.multiClusterOutline.visible = false;
    this.refreshWrapRootCopies();
    this.updateScatterAttractVisuals();
    if (this.multiPhysicsThrustActive) {
      this.multiPhysicsBodies.forEach(item => item.body.wakeUp());
    }
    return this.getSelectedScatterBodyIndices();
  }

  private removeScatterBodies(indices: Set<number>): void {
    if (!this.multiPhysicsWorld) return;
    for (const index of Array.from(indices).sort((a, b) => b - a)) {
      const item = this.multiPhysicsBodies[index];
      if (!item) continue;
      item.wrapCopies.forEach(copy => copy.removeFromParent());
      item.visual.removeFromParent();
      item.visual.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof LineSegments2) object.geometry.dispose();
        if (object instanceof LineSegments2 && object.name === 'scatter-selection-outline') {
          object.material.dispose();
        }
      });
      this.multiPhysicsWorld.removeRigidBody(item.body);
      this.multiPhysicsBodies.splice(index, 1);
    }
    this.selectedScatterBodyIndices.clear();
    this.selectedScatterBodyIndex = null;
    this.allScatterBodiesSelected = false;
  }

  private findScatterSpawnPlacement(
    source: PolyhedronRenderData,
    sizeFactor: number,
  ): { position: THREE.Vector3; collisionFootprintPercent: number } {
    const volume = this.sceneVolume ?? this.getSceneVolumeForAspect(this.settings.tileShape === 'square' ? 1 : 16 / 9);
    const spawnRadius = this.sourceCollisionRadius(
      source.vertices,
      sizeFactor * this.multiPhysicsCollisionFootprintPercent / 100,
    );
    const ranges = {
      x: Math.max(0.01, volume.width / 2 - spawnRadius),
      y: Math.max(0.01, volume.height / 2 - spawnRadius),
      z: Math.max(0.01, volume.depth / 2 - spawnRadius),
    };
    const center = this.sceneCameraTarget.clone();
    const candidates = Array.from({ length: 64 }, () => new THREE.Vector3(
      center.x + (Math.random() * 2 - 1) * ranges.x,
      center.y + (Math.random() * 2 - 1) * ranges.y,
      center.z + (Math.random() * 2 - 1) * ranges.z,
    ));
    const footprintLevels = Array.from(new Set([
      this.multiPhysicsCollisionFootprintPercent,
      this.multiPhysicsCollisionFootprintPercent * 0.8,
      this.multiPhysicsCollisionFootprintPercent * 0.6,
      this.multiPhysicsCollisionFootprintPercent * 0.4,
      this.multiPhysicsCollisionFootprintPercent * 0.2,
      MIN_COLLISION_FOOTPRINT_PERCENT,
    ].map(value => clamp(
      value,
      MIN_COLLISION_FOOTPRINT_PERCENT,
      MAX_COLLISION_FOOTPRINT_PERCENT,
    ))));
    const camera = this.settings.toroidalWrap ? this.getCanvasTorusCamera() : null;
    let bestPosition = candidates[0] ?? center.clone();
    let bestScore = -Infinity;
    let bestFootprint = MIN_COLLISION_FOOTPRINT_PERCENT;
    for (const footprint of footprintLevels) {
      const candidateRadius = this.sourceCollisionRadius(
        source.vertices,
        sizeFactor * footprint / 100,
      );
      let acceptable: THREE.Vector3 | null = null;
      let levelBest = -Infinity;
      let levelBestPosition = bestPosition;
      for (const candidate of candidates) {
        let clearance = Infinity;
        for (const item of this.multiPhysicsBodies) {
          const translation = item.body.translation();
          const bodyPosition = new THREE.Vector3(translation.x, translation.y, translation.z);
          const delta = camera
            ? this.nearestCanvasTorusDelta(bodyPosition, candidate, camera)
            : candidate.clone().sub(bodyPosition);
          clearance = Math.min(clearance, delta.length() - candidateRadius - item.collisionRadius);
        }
        if (clearance > levelBest) {
          levelBest = clearance;
          levelBestPosition = candidate;
        }
        if (clearance >= 0.02) {
          acceptable = candidate;
          break;
        }
      }
      if (levelBest > bestScore) {
        bestScore = levelBest;
        bestPosition = levelBestPosition;
        bestFootprint = footprint;
      }
      if (acceptable) return { position: acceptable, collisionFootprintPercent: footprint };
    }
    return { position: bestPosition, collisionFootprintPercent: bestFootprint };
  }

  setScatterAttractBodyScales(scales: number[]): void {
    if (!this.multiPhysicsWorld || !this.rapierModule) return;
    for (let index = 0; index < this.multiPhysicsBodies.length; index++) {
      const factor = Number.isFinite(scales[index]) ? clamp(scales[index], 0.01, 16) : 1;
      this.applyScatterAttractBodyScale(index, factor);
    }
    this.updateScatterAttractVisuals();
    this.refreshWrapRootCopies();
  }

  setScatterCollisionFootprintPercent(percent: number): void {
    const next = clamp(
      percent,
      MIN_COLLISION_FOOTPRINT_PERCENT,
      MAX_COLLISION_FOOTPRINT_PERCENT,
    );
    if (Math.abs(next - this.multiPhysicsCollisionFootprintPercent) < 1e-4) return;
    this.multiPhysicsCollisionFootprintPercent = next;
    this.syncScatterAttractColliderScale();
    this.refreshWrapRootCopies();
    this.updateScatterAttractVisuals();
  }

  getSelectedScatterBodyIndex(): number | null {
    return this.selectedScatterBodyIndex;
  }

  getScatterBodyCount(): number {
    return this.multiPhysicsBodies.length;
  }

  hasActivePhysics(): boolean {
    return Boolean(this.physicsBody || this.multiPhysicsWorld);
  }

  getSelectedScatterBodyIndices(): number[] {
    return Array.from(this.selectedScatterBodyIndices).sort((a, b) => a - b);
  }

  getScatterBodyInfo(index: number): { label: string; sizeFactor: number } | null {
    const item = this.multiPhysicsBodies[index];
    return item ? { label: item.source.name, sizeFactor: item.sizeFactor } : null;
  }

  getScatterBodyRotation(index: number): { x: number; y: number; z: number; w: number } | null {
    const body = this.multiPhysicsBodies[index]?.body;
    if (!body) return null;
    const rotation = body.rotation();
    return { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w };
  }

  selectScatterBody(index: number | null): void {
    this.selectedScatterBodyIndex = index !== null && this.multiPhysicsBodies[index] ? index : null;
    this.selectedScatterBodyIndices.clear();
    if (this.selectedScatterBodyIndex !== null) this.selectedScatterBodyIndices.add(this.selectedScatterBodyIndex);
    this.allScatterBodiesSelected = false;
    this.syncScatterSelectionIndicators();
    this.updateScatterAttractVisuals();
  }

  selectScatterBodies(indices: number[]): void {
    this.selectedScatterBodyIndices = new Set(
      indices.filter(index => Number.isInteger(index) && this.multiPhysicsBodies[index]),
    );
    this.selectedScatterBodyIndex = this.selectedScatterBodyIndices.size === 1
      ? this.selectedScatterBodyIndices.values().next().value ?? null
      : null;
    this.allScatterBodiesSelected = this.multiPhysicsBodies.length > 0
      && this.selectedScatterBodyIndices.size === this.multiPhysicsBodies.length;
    this.syncScatterSelectionIndicators();
    this.updateScatterAttractVisuals();
  }

  toggleScatterBodySelection(index: number): number[] {
    if (!this.multiPhysicsBodies[index]) return this.getSelectedScatterBodyIndices();
    if (this.selectedScatterBodyIndices.has(index)) this.selectedScatterBodyIndices.delete(index);
    else this.selectedScatterBodyIndices.add(index);
    this.allScatterBodiesSelected = this.multiPhysicsBodies.length > 0
      && this.selectedScatterBodyIndices.size === this.multiPhysicsBodies.length;
    this.selectedScatterBodyIndex = this.selectedScatterBodyIndices.size === 1
      ? this.selectedScatterBodyIndices.values().next().value ?? null
      : null;
    this.syncScatterSelectionIndicators();
    this.updateScatterAttractVisuals();
    return this.getSelectedScatterBodyIndices();
  }

  selectAllScatterBodies(selected: boolean): void {
    this.allScatterBodiesSelected = selected;
    this.selectedScatterBodyIndices = selected
      ? new Set(this.multiPhysicsBodies.map((_, index) => index))
      : new Set<number>();
    this.selectedScatterBodyIndex = null;
    this.syncScatterSelectionIndicators();
    this.updateScatterAttractVisuals();
  }

  areAllScatterBodiesSelected(): boolean {
    return this.allScatterBodiesSelected;
  }

  private syncScatterSelectionIndicators(): void {
    const syncIndicators = (root: THREE.Group) => {
      root.traverse(object => {
        if (object.name === 'scatter-cluster-selection-outline') {
          object.visible = this.scatterSelectionHighlightsVisible
            && root === this.multiPhysicsRoot
            && this.allScatterBodiesSelected;
          return;
        }
        if (!(object instanceof THREE.Group) || !Number.isInteger(object.userData.scatterBodyIndex)) return;
        const selected = !this.allScatterBodiesSelected
          && this.selectedScatterBodyIndices.has(object.userData.scatterBodyIndex);
        const indicator = object.getObjectByName('scatter-selection-outline');
        if (indicator) indicator.visible = this.scatterSelectionHighlightsVisible && selected;
      });
    };
    if (this.multiPhysicsRoot) syncIndicators(this.multiPhysicsRoot);
    this.wrapRoots.forEach(root => syncIndicators(root));
  }

  beginScatterGroupDrag(
    clientX: number,
    clientY: number,
    rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
    indices = this.getSelectedScatterBodyIndices(),
  ): boolean {
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    if (!selectedIndices.length || rect.width <= 0 || rect.height <= 0) return false;
    this.endScatterBodyDrag();
    const rawPositions = selectedIndices.map(index => {
      const { body } = this.multiPhysicsBodies[index];
      const point = body.translation();
      return new THREE.Vector3(point.x, point.y, point.z);
    });
    const positions = this.settings.toroidalWrap
      ? this.unwrapCanvasTorusPositions(rawPositions)
      : rawPositions;
    const center = positions.reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .multiplyScalar(1 / positions.length);
    const camera = this.getActiveCamera();
    this.scatterPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.scatterRaycaster.setFromCamera(this.scatterPointer, camera);
    const normal = camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center);
    const hitPoint = this.scatterRaycaster.ray.intersectPlane(plane, new THREE.Vector3()) ?? center;
    selectedIndices.forEach(index => {
      const item = this.multiPhysicsBodies[index];
      item.dragging = true;
      item.body.setBodyType(this.rapierModule?.RigidBodyType.KinematicPositionBased ?? 2, true);
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
    this.scatterBodyDrag = null;
    this.scatterGroupDrag = {
      plane,
      grabOffset: center.clone().sub(hitPoint),
      startCenter: center,
      startPositions: positions,
      scaleFactor: 1,
      rotation: new THREE.Quaternion(),
      indices: selectedIndices,
    };
    return true;
  }

  dragScatterGroupTo(
    clientX: number,
    clientY: number,
    rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  ): void {
    const drag = this.scatterGroupDrag;
    if (!drag || rect.width <= 0 || rect.height <= 0) return;
    this.scatterPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.scatterRaycaster.setFromCamera(this.scatterPointer, this.getActiveCamera());
    const point = this.scatterRaycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!point) return;
    const delta = point.add(drag.grabOffset).sub(drag.startCenter);
    const positions = this.constrainScatterGroupPositions(
      drag.startPositions.map(position =>
        drag.startCenter.clone()
          .add(position.clone().sub(drag.startCenter).multiplyScalar(drag.scaleFactor).applyQuaternion(drag.rotation))
          .add(delta)),
      drag.indices,
    );
    drag.indices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      const position = positions[positionIndex];
      item.body.setTranslation(position, true);
    });
    this.updateScatterAttractVisuals();
  }

  moveScatterGroupBy(dx: number, dy: number, dz = 0, indices = this.getSelectedScatterBodyIndices()): void {
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    if (!selectedIndices.length) return;
    const rawPositions = selectedIndices.map(index => {
      const current = this.multiPhysicsBodies[index].body.translation();
      return new THREE.Vector3(current.x + dx, current.y + dy, current.z + dz);
    });
    const positions = this.settings.toroidalWrap
      ? this.unwrapCanvasTorusPositions(rawPositions)
      : rawPositions;
    const constrained = this.constrainScatterGroupPositions(positions, selectedIndices);
    selectedIndices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      item.body.setTranslation(constrained[positionIndex], true);
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body.wakeUp();
    });
    this.updateScatterAttractVisuals();
  }

  nudgeScatterSelectionInView(
    dx: number,
    dy: number,
    mode: 'move' | 'rotate',
    indices = this.getSelectedScatterBodyIndices(),
  ): void {
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    const directionLength = Math.hypot(dx, dy);
    if (!selectedIndices.length || !directionLength) return;
    const camera = this.getActiveCamera();
    camera.updateMatrixWorld(true);
    const rawPositions = selectedIndices.map(index => {
      const point = this.multiPhysicsBodies[index].body.translation();
      return new THREE.Vector3(point.x, point.y, point.z);
    });
    const positions = this.settings.toroidalWrap
      ? this.unwrapCanvasTorusPositions(rawPositions)
      : rawPositions;
    const center = positions.reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .multiplyScalar(1 / positions.length);

    if (mode === 'move') {
      const projected = center.clone().project(camera);
      const stepPixels = Math.min(this.lastRenderSize.width, this.lastRenderSize.height) * 0.04;
      const target = new THREE.Vector3(
        projected.x + (dx / directionLength) * stepPixels * 2 / Math.max(1, this.lastRenderSize.width),
        projected.y + (dy / directionLength) * stepPixels * 2 / Math.max(1, this.lastRenderSize.height),
        projected.z,
      ).unproject(camera);
      const delta = target.sub(center);
      const moved = this.constrainScatterGroupPositions(
        positions.map(position => position.clone().add(delta)),
        selectedIndices,
      );
      selectedIndices.forEach((index, positionIndex) => {
        const body = this.multiPhysicsBodies[index].body;
        body.setTranslation(moved[positionIndex], true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.wakeUp();
      });
      this.wrapPhysicsBodies();
      this.updateScatterAttractVisuals();
      return;
    }

    const step = radians(12) / directionLength;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const rotateRight = new THREE.Quaternion().setFromAxisAngle(right, dy * step);
    const rotateUp = new THREE.Quaternion().setFromAxisAngle(up, dx * step);
    const rotation = rotateUp.multiply(rotateRight);
    const rotatedPositions = positions.map(position =>
      center.clone().add(position.clone().sub(center).applyQuaternion(rotation)));
    const constrained = this.constrainScatterGroupPositions(rotatedPositions, selectedIndices);
    selectedIndices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      const body = item.body;
      const current = body.rotation();
      const nextRotation = rotation.clone().multiply(
        new THREE.Quaternion(current.x, current.y, current.z, current.w),
      );
      const velocity = body.linvel();
      const angularVelocity = body.angvel();
      const nextVelocity = new THREE.Vector3(velocity.x, velocity.y, velocity.z).applyQuaternion(rotation);
      const nextAngularVelocity = new THREE.Vector3(
        angularVelocity.x, angularVelocity.y, angularVelocity.z,
      ).applyQuaternion(rotation);
      body.setTranslation(constrained[positionIndex], true);
      body.setRotation({
        x: nextRotation.x, y: nextRotation.y, z: nextRotation.z, w: nextRotation.w,
      }, true);
      body.setLinvel({ x: nextVelocity.x, y: nextVelocity.y, z: nextVelocity.z }, true);
      body.setAngvel({ x: nextAngularVelocity.x, y: nextAngularVelocity.y, z: nextAngularVelocity.z }, true);
      body.wakeUp();
    });
    this.wrapPhysicsBodies();
    this.updateScatterAttractVisuals();
  }

  scaleScatterGroupBy(factor: number, indices = this.getSelectedScatterBodyIndices()): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    if (!selectedIndices.length) return;
    const rawPositions = selectedIndices.map(index => {
      const point = this.multiPhysicsBodies[index].body.translation();
      return new THREE.Vector3(point.x, point.y, point.z);
    });
    const positions = this.settings.toroidalWrap
      ? this.unwrapCanvasTorusPositions(rawPositions)
      : rawPositions;
    const center = positions.reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .multiplyScalar(1 / positions.length);
    const scaledPositionTargets = positions.map(position =>
      center.clone().add(position.clone().sub(center).multiplyScalar(factor)));
    selectedIndices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      const scaledSize = clamp(item.sizeFactor * factor, 0.01, 16);
      this.applyScatterAttractBodyScale(index, scaledSize);
    });
    const scaledPositions = this.constrainScatterGroupPositions(scaledPositionTargets, selectedIndices);
    const groupDrag = this.scatterGroupDrag;
    if (groupDrag && groupDrag.indices.length === selectedIndices.length
      && groupDrag.indices.every((index, position) => index === selectedIndices[position])) {
      groupDrag.scaleFactor = clamp(groupDrag.scaleFactor * factor, 0.01, 16);
    }
    selectedIndices.forEach((index, positionIndex) => {
      const body = this.multiPhysicsBodies[index].body;
      body.setTranslation(scaledPositions[positionIndex], true);
      body.wakeUp();
      this.syncScatterBodyScaleCopies(index);
    });
    this.wrapPhysicsBodies();
    this.updateScatterAttractVisuals();
  }

  rotateScatterGroupBy(
    angleDegrees: number,
    axis: 'x' | 'y' | 'z' = 'z',
    indices = this.getSelectedScatterBodyIndices(),
  ): void {
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    if (!selectedIndices.length || !Number.isFinite(angleDegrees)) return;
    const volume = this.sceneVolume;
    const toroidal = Boolean(this.settings.toroidalWrap && volume);
    const rawPositions = selectedIndices.map(index => {
      const { body } = this.multiPhysicsBodies[index];
      const point = body.translation();
      return new THREE.Vector3(point.x, point.y, point.z);
    });
    const positions = toroidal ? this.unwrapCanvasTorusPositions(rawPositions) : rawPositions;
    const center = positions.reduce(
      (sum, point) => sum.add(point),
      new THREE.Vector3(),
    ).multiplyScalar(1 / positions.length);
    const rotation = new THREE.Quaternion().setFromAxisAngle(
      axis === 'x' ? new THREE.Vector3(1, 0, 0)
        : axis === 'y' ? new THREE.Vector3(0, 1, 0)
          : new THREE.Vector3(0, 0, 1),
      radians(angleDegrees),
    );
    const rotatedPositions = positions.map(position =>
      center.clone().add(position.clone().sub(center).applyQuaternion(rotation)));
    const constrainedPositions = this.constrainScatterGroupPositions(rotatedPositions, selectedIndices);
    const groupDrag = this.scatterGroupDrag;
    if (groupDrag && groupDrag.indices.length === selectedIndices.length
      && groupDrag.indices.every((index, position) => index === selectedIndices[position])) {
      groupDrag.rotation.premultiply(rotation);
    }
    selectedIndices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      const position = constrainedPositions[positionIndex];
      const current = item.body.rotation();
      const bodyRotation = rotation.clone().multiply(new THREE.Quaternion(current.x, current.y, current.z, current.w));
      const linear = item.body.linvel();
      const angular = item.body.angvel();
      const nextLinear = new THREE.Vector3(linear.x, linear.y, linear.z).applyQuaternion(rotation);
      const nextAngular = new THREE.Vector3(angular.x, angular.y, angular.z).applyQuaternion(rotation);
      if (!item.dragging) {
        item.body.setBodyType(this.rapierModule?.RigidBodyType.KinematicPositionBased ?? 2, true);
      }
      item.body.setTranslation(position, true);
      item.body.setRotation({ x: bodyRotation.x, y: bodyRotation.y, z: bodyRotation.z, w: bodyRotation.w }, true);
      item.body.setLinvel({ x: nextLinear.x, y: nextLinear.y, z: nextLinear.z }, true);
      item.body.setAngvel({ x: nextAngular.x, y: nextAngular.y, z: nextAngular.z }, true);
      if (!item.dragging) item.body.setBodyType(this.rapierModule?.RigidBodyType.Dynamic ?? 0, true);
      item.body.wakeUp();
    });
    this.updateScatterAttractVisuals();
  }

  pickScatterBody(
    clientX: number,
    clientY: number,
    rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  ): { index: number; cellOffset: { x: number; y: number; z: number } } | null {
    if (!this.multiPhysicsRoot || rect.width <= 0 || rect.height <= 0) return null;
    this.scatterPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const camera = this.getActiveCamera();
    camera.updateMatrixWorld(true);
    this.mainRoot.updateMatrixWorld(true);
    this.wrapRoots.forEach(root => root.updateMatrixWorld(true));
    this.scatterRaycaster.setFromCamera(this.scatterPointer, camera);
    const hits = this.scatterRaycaster.intersectObjects([this.mainRoot, ...this.wrapRoots], true);
    for (const hit of hits) {
      let bodyVisual: THREE.Object3D | null = hit.object;
      while (bodyVisual && !Number.isInteger(bodyVisual.userData.scatterBodyIndex)) {
        bodyVisual = bodyVisual.parent;
      }
      if (!bodyVisual) continue;
      const index = bodyVisual.userData.scatterBodyIndex as number;
      const liveBody = this.multiPhysicsBodies[index];
      if (liveBody && bodyVisual !== liveBody.visual) {
        const canonical = liveBody.visual.getWorldPosition(new THREE.Vector3());
        const shown = bodyVisual.getWorldPosition(new THREE.Vector3());
        const offset = shown.sub(canonical);
        return { index, cellOffset: { x: offset.x, y: offset.y, z: offset.z } };
      }
      let renderRoot: THREE.Object3D | null = bodyVisual;
      while (renderRoot?.parent && renderRoot.parent !== this.scene) renderRoot = renderRoot.parent;
      const wrapIndex = renderRoot ? this.wrapRoots.indexOf(renderRoot as THREE.Group) : -1;
      const offset = wrapIndex >= 0 ? this.wrapCellOffsets[wrapIndex] : null;
      return { index, cellOffset: offset ?? { x: 0, y: 0, z: 0 } };
    }
    return null;
  }

  beginScatterBodyDrag(
    index: number,
    cellOffset: { x: number; y: number; z: number },
    clientX: number,
    clientY: number,
    rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  ): boolean {
    const item = this.multiPhysicsBodies[index];
    if (!item || rect.width <= 0 || rect.height <= 0) return false;
    this.endScatterBodyDrag();
    const bodyPosition = item.body.translation();
    const offset = new THREE.Vector3(cellOffset.x, cellOffset.y, cellOffset.z);
    const shownCenter = new THREE.Vector3(bodyPosition.x, bodyPosition.y, bodyPosition.z).add(offset);
    const camera = this.getActiveCamera();
    this.scatterPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.scatterRaycaster.setFromCamera(this.scatterPointer, camera);
    const normal = camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, shownCenter);
    const hitPoint = this.scatterRaycaster.ray.intersectPlane(plane, new THREE.Vector3()) ?? shownCenter;
    item.dragging = true;
    item.body.setBodyType(this.rapierModule?.RigidBodyType.KinematicPositionBased ?? 2, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.scatterBodyDrag = {
      index,
      plane,
      grabOffset: shownCenter.sub(hitPoint),
      cellOffset: offset,
    };
    return true;
  }

  dragScatterBodyTo(
    clientX: number,
    clientY: number,
    rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  ): void {
    const drag = this.scatterBodyDrag;
    const item = drag ? this.multiPhysicsBodies[drag.index] : null;
    if (!drag || !item || rect.width <= 0 || rect.height <= 0) return;
    this.scatterPointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.scatterRaycaster.setFromCamera(this.scatterPointer, this.getActiveCamera());
    const point = this.scatterRaycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
    if (!point) return;
    const target = point.add(drag.grabOffset).sub(drag.cellOffset);
    const position = this.constrainSceneBodyPosition(item, target);
    item.body.setTranslation(position, true);
    this.updateScatterAttractVisuals();
  }

  endScatterBodyDrag(): void {
    const drag = this.scatterBodyDrag;
    const groupDrag = this.scatterGroupDrag;
    this.scatterBodyDrag = null;
    this.scatterGroupDrag = null;
    if (groupDrag) {
      groupDrag.indices.forEach(index => {
        const item = this.multiPhysicsBodies[index];
        item.dragging = false;
        item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        item.body.setBodyType(this.rapierModule?.RigidBodyType.Dynamic ?? 0, true);
        item.body.wakeUp();
      });
    }
    if (!drag) return;
    const item = this.multiPhysicsBodies[drag.index];
    if (!item) return;
    item.dragging = false;
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    item.body.setBodyType(this.rapierModule?.RigidBodyType.Dynamic ?? 0, true);
    item.body.wakeUp();
  }

  setScatterAttractBodyScale(index: number, requestedFactor: number): void {
    const item = this.multiPhysicsBodies[index];
    if (!item || !this.applyScatterAttractBodyScale(index, requestedFactor)) return;
    this.syncScatterBodyScaleCopies(index);
    item.body.wakeUp();
    this.updateScatterAttractVisuals();
  }

  moveScatterBodyBy(index: number, dx: number, dy: number, dz = 0): void {
    const item = this.multiPhysicsBodies[index];
    if (!item) return;
    const position = item.body.translation();
    const next = this.constrainSceneBodyPosition(item, new THREE.Vector3(
      position.x + dx, position.y + dy, position.z + dz,
    ));
    item.body.setTranslation(next, true);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    item.body.wakeUp();
    this.updateScatterAttractVisuals();
  }

  rotateScatterBodyBy(index: number, angleDegrees: number, axis: 'x' | 'y' | 'z' = 'z'): void {
    const item = this.multiPhysicsBodies[index];
    if (!item || !Number.isFinite(angleDegrees)) return;
    const current = item.body.rotation();
    const rotation = new THREE.Quaternion(current.x, current.y, current.z, current.w)
      .premultiply(new THREE.Quaternion().setFromAxisAngle(
        axis === 'x' ? new THREE.Vector3(1, 0, 0)
          : axis === 'y' ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, 0, 1),
        radians(angleDegrees),
      ));
    item.body.setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, true);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    item.body.wakeUp();
    this.updateScatterAttractVisuals();
  }

  setScatterBodyRotation(
    index: number,
    baseRotation: { x: number; y: number; z: number; w: number },
    angleDegrees: number,
  ): void {
    const item = this.multiPhysicsBodies[index];
    if (!item) return;
    const rotation = new THREE.Quaternion(baseRotation.x, baseRotation.y, baseRotation.z, baseRotation.w)
      .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), radians(angleDegrees)));
    item.body.setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, true);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    item.body.wakeUp();
    this.updateScatterAttractVisuals();
  }

  private constrainSceneBodyPosition(item: (typeof this.multiPhysicsBodies)[number], position: THREE.Vector3) {
    const next = position.clone();
    const volume = this.sceneVolume;
    if (!volume) return next;
    if (this.settings.toroidalWrap) {
      const camera = this.getCanvasTorusCamera();
      const wrapped = this.wrapCanvasTorusPosition(next, camera);
      return this.constrainCanvasTorusDepth(item, wrapped, camera);
    }
    const visualRadius = this.sourceCollisionRadius(item.baseVertices, item.sizeFactor);
    next.x = clamp(next.x, -Math.max(0, volume.width / 2 - visualRadius), Math.max(0, volume.width / 2 - visualRadius));
    next.y = clamp(next.y, -Math.max(0, volume.height / 2 - visualRadius), Math.max(0, volume.height / 2 - visualRadius));
    next.z = clamp(next.z, -Math.max(0, volume.depth / 2 - visualRadius), Math.max(0, volume.depth / 2 - visualRadius));
    return next;
  }

  private constrainScatterGroupPositions(
    positions: THREE.Vector3[],
    indices = this.getSelectedScatterBodyIndices(),
  ): THREE.Vector3[] {
    const volume = this.sceneVolume;
    if (!volume || positions.length !== indices.length) return positions;
    if (this.settings.toroidalWrap) {
      const camera = this.getCanvasTorusCamera();
      return positions.map((position, index) => {
        const item = this.multiPhysicsBodies[indices[index]];
        const wrapped = this.wrapCanvasTorusPosition(position, camera);
        return item ? this.constrainCanvasTorusDepth(item, wrapped, camera) : wrapped;
      });
    }
    const lower = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const upper = new THREE.Vector3(Infinity, Infinity, Infinity);
    const half = new THREE.Vector3(volume.width / 2, volume.height / 2, volume.depth / 2);
    indices.forEach((index, positionIndex) => {
      const item = this.multiPhysicsBodies[index];
      const position = positions[positionIndex];
      const radius = this.sourceCollisionRadius(item.baseVertices, item.sizeFactor);
      lower.x = Math.max(lower.x, -half.x + radius - position.x);
      lower.y = Math.max(lower.y, -half.y + radius - position.y);
      lower.z = Math.max(lower.z, -half.z + radius - position.z);
      upper.x = Math.min(upper.x, half.x - radius - position.x);
      upper.y = Math.min(upper.y, half.y - radius - position.y);
      upper.z = Math.min(upper.z, half.z - radius - position.z);
    });
    const center = positions.reduce((sum, point) => sum.add(point), new THREE.Vector3())
      .multiplyScalar(1 / positions.length);
    const axisOffset = (min: number, max: number, centerValue: number) =>
      min <= max ? clamp(0, min, max) : -centerValue;
    const offset = new THREE.Vector3(
      axisOffset(lower.x, upper.x, center.x),
      axisOffset(lower.y, upper.y, center.y),
      axisOffset(lower.z, upper.z, center.z),
    );
    return positions.map(position => position.clone().add(offset));
  }

  private applyScatterAttractBodyScale(index: number, requestedFactor: number): boolean {
    const item = this.multiPhysicsBodies[index];
    const world = this.multiPhysicsWorld;
    const rapier = this.rapierModule;
    if (!item || !world || !rapier) return false;
    const factor = clamp(requestedFactor, 0.01, 16);
    if (Math.abs(factor - item.sizeFactor) < 1e-4) return false;
    const collisionScale = Math.max(0.01, factor * this.multiPhysicsCollisionFootprintPercent / 100);
    const vertices = scalePolyhedronVertices(item.baseVertices, {
      x: this.settings.stretchX * collisionScale * this.multiPhysicsSceneScale,
      y: this.settings.stretchY * collisionScale * this.multiPhysicsSceneScale,
      z: this.settings.stretchZ * collisionScale * this.multiPhysicsSceneScale,
    });
    const description = rapier.ColliderDesc.convexHull(vertices);
    if (!description) return false;
    description
      .setFriction(0.52)
      .setRestitution(0.42)
      .setDensity(collisionDensityForFootprint(this.multiPhysicsCollisionFootprintPercent));
    world.removeCollider(item.collider, false);
    item.collider = world.createCollider(description, item.body);
    item.body.recomputeMassPropertiesFromColliders();
    item.sizeFactor = factor;
    item.collisionRadius = this.sourceCollisionRadius(item.baseVertices, collisionScale);
    item.visual.userData.sizeFactor = factor;
    item.visual.scale.set(
      this.settings.stretchX * factor,
      this.settings.stretchY * factor,
      this.settings.stretchZ * factor,
    );
    item.body.wakeUp();
    return true;
  }

  private syncScatterBodyScaleCopies(index: number): void {
    const source = this.multiPhysicsBodies[index]?.visual;
    if (!source) return;
    this.wrapRoots.forEach(root => {
      root.traverse(object => {
        if (object instanceof THREE.Group && object.userData.scatterBodyIndex === index) {
          object.scale.copy(source.scale);
        }
      });
    });
  }

  randomizeScatterDirections(): void {
    this.multiPhysicsBodies.forEach(item => {
      item.heading.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      if (item.heading.lengthSq() < 1e-6) item.heading.set(1, 0, 0);
      item.heading.normalize();
    });
  }

  setScatterThrustPercent(strengthPercent: number): void {
    this.multiPhysicsThrustPercent = clamp(strengthPercent, 0, 100);
    if (this.multiPhysicsThrustPercent === 0) this.setScatterThrustActive(false);
    else if (this.multiPhysicsThrustActive) this.multiPhysicsBodies.forEach(item => item.body.wakeUp());
  }

  setScatterThrustActive(active: boolean): void {
    this.multiPhysicsThrustActive = Boolean(active && this.multiPhysicsWorld
      && this.multiPhysicsThrustPercent > 0);
    if (this.multiPhysicsThrustActive) this.multiPhysicsBodies.forEach(item => item.body.wakeUp());
  }

  expandScatterPositions(ratio: number): void {
    if (!Number.isFinite(ratio) || ratio <= 0 || !this.multiPhysicsBodies.length) return;
    const rawPositions = this.multiPhysicsBodies.map(({ body }) => {
      const position = body.translation();
      return new THREE.Vector3(position.x, position.y, position.z);
    });
    const positions = this.settings.toroidalWrap
      ? this.unwrapCanvasTorusPositions(rawPositions)
      : rawPositions;
    const center = new THREE.Vector3();
    positions.forEach(position => center.add(position));
    center.multiplyScalar(1 / this.multiPhysicsBodies.length);
    this.multiPhysicsBodies.forEach(({ body, baseVertices, sizeFactor }, index) => {
      const expanded = positions[index].clone()
        .sub(center).multiplyScalar(ratio).add(center);
      if (this.sceneVolume && !this.settings.toroidalWrap) {
        const margin = this.sourceCollisionRadius(baseVertices, sizeFactor);
        expanded.x = clamp(expanded.x, -Math.max(0, this.sceneVolume.width / 2 - margin), Math.max(0, this.sceneVolume.width / 2 - margin));
        expanded.y = clamp(expanded.y, -Math.max(0, this.sceneVolume.height / 2 - margin), Math.max(0, this.sceneVolume.height / 2 - margin));
        expanded.z = clamp(expanded.z, -Math.max(0, this.sceneVolume.depth / 2 - margin), Math.max(0, this.sceneVolume.depth / 2 - margin));
      }
      body.setTranslation(expanded, true);
    });
    if (this.settings.toroidalWrap) this.wrapPhysicsBodies();
    this.updateScatterAttractVisuals();
  }

  setScatterAttractPaused(paused: boolean): void {
    this.multiPhysicsPaused = paused;
    this.lastMultiPhysicsElapsed = null;
  }

  resetScatterAttract(): void {
    this.multiPhysicsBodies.forEach(({ body, initialPose, initialSizeFactor }, index) => {
      this.applyScatterAttractBodyScale(index, initialSizeFactor);
      body.setTranslation({
        x: initialPose.position.x,
        y: initialPose.position.y,
        z: initialPose.position.z,
      }, true);
      body.setRotation({
        x: initialPose.rotation.x,
        y: initialPose.rotation.y,
        z: initialPose.rotation.z,
        w: initialPose.rotation.w,
      }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      body.resetForces(true);
      body.resetTorques(true);
      this.syncScatterBodyScaleCopies(index);
    });
    this.updateScatterAttractVisuals();
  }

  stopScatterAttract(): void {
    this.endScatterBodyDrag();
    this.clearSceneBoundaryColliders();
    this.multiPhysicsWorld?.free();
    this.multiPhysicsWorld = null;
    this.multiPhysicsBodies.forEach(item => {
      item.visual.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof LineSegments2) {
          object.geometry.dispose();
          if (object.name === 'scatter-selection-outline') {
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach(material => material.dispose());
          }
        }
      });
    });
    if (this.multiPhysicsRoot) {
      this.mainRoot.remove(this.multiPhysicsRoot);
      this.multiPhysicsRoot = null;
    }
    this.multiPhysicsBodies = [];
    if (this.multiClusterOutline) {
      this.multiClusterOutline.geometry.dispose();
      this.multiClusterOutline.material.dispose();
      this.multiClusterOutline = null;
    }
    this.multiClusterOutlineCopies = [];
    this.multiPhysicsAccumulator = 0;
    this.lastMultiPhysicsElapsed = null;
    this.multiPhysicsAttraction = 0;
    this.multiPhysicsThrustPercent = 0;
    this.multiPhysicsThrustActive = false;
    this.multiGravityPercent = 0;
    this.multiPhysicsPaused = false;
    this.selectedScatterBodyIndex = null;
    this.selectedScatterBodyIndices.clear();
    this.allScatterBodiesSelected = false;
    this.sceneVolume = null;
    this.syncSceneRoomVisual();
    if (this.solidRoot) this.solidRoot.visible = true;
    if (!this.physicsBody) this.setPhysicsFloorVisible(false);
    this.refreshWrapRootCopies();
    if (this.polyhedronData?.vertices.length) {
      const fill = this.solidRoot?.getObjectByName('surface-fill');
      const bounds = fill instanceof THREE.Mesh ? fill.geometry.boundingBox : null;
      this.rootLocalBounds.copy(bounds
        ?? new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)));
    }
  }

  stopPhysics(): void {
    this.physicsWorld?.free();
    this.physicsWorld = null;
    this.physicsBody = null;
    this.physicsCollider = null;
    this.physicsAccumulator = 0;
    this.lastPhysicsElapsed = null;
    this.setPhysicsFloorVisible(false);
    this.setSolidPose(new THREE.Vector3(), new THREE.Quaternion());
  }

  resetPhysics(): void {
    if (!this.physicsBody) return;
    this.physicsBody.setTranslation({ x: 0, y: 2.2, z: 0 }, true);
    this.physicsBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.physicsBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.physicsBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.setSolidPose(new THREE.Vector3(0, 2.2, 0), new THREE.Quaternion());
  }

  configure(settings: SurfaceRenderSettings): void {
    const previousToroidalWrap = this.settings.toroidalWrap;
    const previousTileShape = this.settings.tileShape;
    const previousSceneCameraMode = this.settings.sceneCameraMode;
    const sceneBoundaryChanged = previousToroidalWrap !== settings.toroidalWrap
      || previousTileShape !== settings.tileShape
      || previousSceneCameraMode !== settings.sceneCameraMode;
    const physicsScaleChanged = settings.stretchX !== this.settings.stretchX
      || settings.stretchY !== this.settings.stretchY
      || settings.stretchZ !== this.settings.stretchZ;
    this.settings = { ...settings };
    if (this.sceneVolume && (previousTileShape !== settings.tileShape
      || previousToroidalWrap !== settings.toroidalWrap
      || previousSceneCameraMode !== settings.sceneCameraMode)) {
      this.sceneVolume = this.getSceneVolumeForAspect(settings.tileShape === 'square' ? 1 : 16 / 9);
      this.syncSceneRoomVisual();
      this.syncSceneBoundaryColliders();
    }
    const nextGeometryKey = this.getGeometryKey();
    if (nextGeometryKey !== this.geometryKey) this.rebuildSurface();
    const nextMaterialKey = this.getMaterialKey();
    if (nextMaterialKey !== this.materialKey) this.updateMaterial();
    else this.syncPolyhedronFaceColors();
    if (physicsScaleChanged && this.physicsBody) this.syncPhysicsColliderScale();
    if (physicsScaleChanged && this.multiPhysicsWorld) this.syncScatterAttractColliderScale();
    this.syncScatterAttractFaceColors();
    this.syncLighting();
    this.syncBranchJoins();
    this.updateCamera();
    this.syncWrapRoots();
    if (sceneBoundaryChanged) this.refreshWrapRootCopies();
    this.syncAppearance();
    this.syncSceneRoomVisual();
    if (this.settings.shadowsEnabled) this.renderer.shadowMap.needsUpdate = true;
  }

  renderTo(
    output: HTMLCanvasElement,
    width: number,
    height: number,
    elapsedSeconds: number,
  ): void {
    if (this.disposed) return;
    if (!this.cubeFspCandidate) {
      this.stepPhysics(elapsedSeconds);
      this.stepScatterAttract(elapsedSeconds);
    }
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    if (safeWidth !== this.lastRenderSize.width || safeHeight !== this.lastRenderSize.height) {
      this.renderer.setSize(safeWidth, safeHeight, false);
      this.camera.left = -BASE_VIEW_HEIGHT * (safeWidth / safeHeight) / 2;
      this.camera.right = BASE_VIEW_HEIGHT * (safeWidth / safeHeight) / 2;
      this.camera.top = BASE_VIEW_HEIGHT / 2;
      this.camera.bottom = -BASE_VIEW_HEIGHT / 2;
      this.camera.updateProjectionMatrix();
      this.perspectiveCamera.aspect = safeWidth / safeHeight;
      this.updateCamera();
      this.dofTarget.setSize(safeWidth, safeHeight);
      this.depthTarget.setSize(safeWidth, safeHeight);
      this.dofMaterial.uniforms.resolution.value.set(safeWidth, safeHeight);
      this.wireMaterial.resolution.set(safeWidth, safeHeight);
      this.depthWireMaterial.resolution.set(safeWidth, safeHeight);
      this.lastRenderSize = { width: safeWidth, height: safeHeight };
      this.mainRoot.traverse(object => {
        if (object instanceof LineSegments2 && object.name === 'scatter-selection-outline') {
          object.material.resolution.set(safeWidth, safeHeight);
        }
      });
      this.theaterEdgeMaterial?.resolution.set(safeWidth, safeHeight);
      if (this.sceneVolume) {
        this.sceneVolume = this.getSceneVolumeForAspect(safeWidth / safeHeight);
        this.syncSceneRoomVisual();
        this.syncSceneBoundaryColliders();
      } else if (!this.settings.toroidalWrap) {
        // The theater uses the full preview frame, whose aspect may differ from
        // the exported tile. Resize its fixed brick and front force field with it.
        this.syncSceneRoomVisual();
      }
      this.syncWrapRoots();
      if (this.sceneVolume) this.refreshWrapRootCopies();
    }
    this.updateCamera();
    this.syncCubeFspVisibility();
    if (this.cubeFspCandidate) {
      this.wrapRoots.forEach(root => { root.visible = false; });
      if (this.sceneRoomVisual) this.sceneRoomVisual.visible = false;
      this.shadowPlane.visible = false;
    } else {
      if (this.sceneRoomVisual) this.sceneRoomVisual.visible = true;
      this.shadowPlane.visible = this.settings.shadowsEnabled;
    }

    const wiggle = this.settings.wiggle ? Math.sin(elapsedSeconds * this.settings.wiggleSpeed) : 0;
    const wiggleRadians = radians(wiggle * this.settings.wiggleAmount);
    const rotationX = radians(this.settings.rotationX);
    const rotationY = radians(this.settings.rotationY);
    const rotationZ = radians(this.settings.rotationZ);
    const activeCamera = this.getActiveCamera();
    activeCamera.updateMatrixWorld(true);
    const cameraFrustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(activeCamera.projectionMatrix, activeCamera.matrixWorldInverse),
    );
    const roots = this.cubeFspCandidate ? [this.mainRoot] : [this.mainRoot, ...this.wrapRoots];
    const liveSceneVolume = Boolean(this.sceneVolume) && !this.cubeFspCandidate;
    roots.forEach((root, index) => {
      const offset = index === 0 ? null : this.wrapCellOffsets[index - 1] ?? null;
      // In a live physics scene the theater walls and Rapier bounds stay fixed.
      // The camera orbits the room; the visual room is never dragged or rotated
      // independently of its collision boundary.
      root.rotation.set(
        liveSceneVolume ? 0 : rotationX + wiggleRadians,
        liveSceneVolume ? 0 : rotationY + wiggleRadians * 0.65,
        liveSceneVolume ? 0 : rotationZ,
      );
      const worldOffset = new THREE.Vector3(offset?.x ?? 0, offset?.y ?? 0, offset?.z ?? 0);
      if (this.sceneVolume && !this.settings.toroidalWrap) worldOffset.applyQuaternion(root.quaternion);
      root.position.set(
        (liveSceneVolume ? 0 : this.settings.panX) + worldOffset.x,
        (liveSceneVolume ? 0 : this.settings.panY) + worldOffset.y,
        worldOffset.z,
      );
      const scaleOnCollider = this.settings.geometryMode === 'polyhedron'
        && Boolean(this.physicsBody || this.multiPhysicsWorld);
      const stretchBaked = this.settings.geometryMode === 'polyhedron' && this.polyhedronData?.stretchBaked;
      const theaterObjectScale = !this.settings.toroidalWrap
        && !this.settings.netView
        && !this.settings.tilingEnabled
        && this.settings.geometryMode === 'polyhedron'
        && !scaleOnCollider
        && !this.cubeFspCandidate
         ? clampTheaterObjectScale(this.settings.theaterObjectScale) / 100
        : 1;
      root.scale.set(
        (scaleOnCollider || stretchBaked ? 1 : this.settings.stretchX) * theaterObjectScale,
        (scaleOnCollider || stretchBaked ? 1 : this.settings.stretchY) * theaterObjectScale,
        (scaleOnCollider || stretchBaked ? 1 : this.settings.stretchZ) * theaterObjectScale,
      );
      root.traverse(object => {
        if (object.name !== 'polyhedron-body') return;
        const sizeFactor = Number(object.userData.sizeFactor) || 1;
        object.scale.set(
          scaleOnCollider ? this.settings.stretchX * sizeFactor : 1,
          scaleOnCollider ? this.settings.stretchY * sizeFactor : 1,
          scaleOnCollider ? this.settings.stretchZ * sizeFactor : 1,
        );
      });
      root.updateMatrixWorld(true);
      const worldBounds = new THREE.Box3().copy(this.rootLocalBounds).applyMatrix4(root.matrixWorld);
      // Test the copies in projected camera space. Flat world-X/Y checks hide
      // copies translated along Z (or diagonally) that should enter the HDTV
      // tile in an isometric view.
      root.visible = index === 0
        || (this.settings.toroidalWrap && cameraFrustum.intersectsBox(worldBounds));
    });
    this.syncScatterWrapCopyTransforms();
    const depthRange = this.visibleDepthRange.measure(roots, activeCamera);
    const { near: depthNear, far: depthFar } = depthRange;
    this.depthAppearanceUniforms.depthNear.value = depthNear;
    this.depthAppearanceUniforms.depthFar.value = depthFar;
    const fogBand = depthBandFromPercent(
      depthRange,
      this.settings.fogStartPercent,
      this.settings.fogEndPercent,
    );
    this.depthAppearanceUniforms.fogStart.value = fogBand.near;
    this.depthAppearanceUniforms.fogEnd.value = fogBand.far;

    const transparentAppearance = this.settings.depthOpacityEnabled || this.settings.modelOpacity < 99.9;
    const geometryChanging = this.settings.wiggle || this.surfaceWiggleWasActive;
    if (!transparentAppearance || geometryChanging) {
      this.mainRoot.traverse(object => {
        if (object instanceof LineSegments2) restoreTransparentSegmentOrder(object.geometry);
      });
    }
    if (!transparentAppearance) {
      this.mainRoot.traverse(object => {
        if (object instanceof THREE.Mesh) restoreTransparentTriangleOrder(object.geometry);
      });
    }
    if (!this.cubeFspCandidate) this.applySurfaceWiggle(elapsedSeconds);
    if (transparentAppearance) {
      const sortedMeshes = new Set<THREE.BufferGeometry>();
      const sortedLines = new Set<THREE.BufferGeometry>();
      this.mainRoot.traverse(object => {
        if (
          object instanceof THREE.Mesh
          && (object.name === 'surface-fill' || object.name === 'surface-branch-join'
            || object.name === 'cube-fsp-body')
          && !sortedMeshes.has(object.geometry)
        ) {
          sortedMeshes.add(object.geometry);
          sortTransparentTriangles(object, activeCamera, geometryChanging);
        } else if (
          object instanceof LineSegments2
          && object.name.includes('wireframe')
          && !sortedLines.has(object.geometry)
        ) {
          sortedLines.add(object.geometry);
          sortTransparentSegments(object, activeCamera, geometryChanging);
        }
      });
    }
    if (this.settings.shadowsEnabled && this.settings.wiggle) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    const fisheyeStrength = clamp(this.settings.projection - 3, 0, 1);
    const usePostProcess = (this.settings.depthOfField && this.settings.blurStrength > 0)
      || fisheyeStrength > 0;
    if (usePostProcess) {
      const fallbackFocus = this.perspectiveCamera.position.length();
      const visibleNear = Number.isFinite(depthNear) ? depthNear : fallbackFocus - 4.5;
      const visibleFar = Number.isFinite(depthFar) ? depthFar : fallbackFocus + 4.5;
      const visibleRange = Math.max(0.1, visibleFar - visibleNear);
      const focusPadding = Math.max(0.12, visibleRange * 0.08);
      const focusMin = Math.max(activeCamera.near + 0.1, visibleNear - focusPadding);
      const focusMax = Math.max(
        focusMin + 0.1,
        Math.min(activeCamera.far - 0.1, visibleFar + focusPadding),
      );
      this.dofMaterial.uniforms.focusDistance.value = focusMin
        + (focusMax - focusMin) * clamp(this.settings.focusPosition / 100, 0, 1);
      this.dofMaterial.uniforms.focusBand.value = clamp(this.settings.focusBand, 0.08, 4);
      this.dofMaterial.uniforms.blurStrength.value = this.settings.depthOfField
        ? clamp(this.settings.blurStrength / 100, 0, 4)
        : 0;
      this.dofMaterial.uniforms.blurTone.value = this.settings.displayMode === 'mesh'
        ? clamp(this.settings.blurTone / 100, -1, 1)
        : 0;
      this.dofMaterial.uniforms.fisheyeStrength.value = fisheyeStrength;
      this.dofMaterial.uniforms.isPerspective.value = this.getActiveCamera() === this.perspectiveCamera ? 1 : 0;
      this.dofMaterial.uniforms.cameraNear.value = activeCamera.near;
      this.dofMaterial.uniforms.cameraFar.value = activeCamera.far;
      const needsTransparentDepthPass = this.settings.depthOpacityEnabled
        || this.settings.modelOpacity < 99.9;
      if (needsTransparentDepthPass) {
        this.renderDepthPrepass(activeCamera);
        this.dofMaterial.uniforms.tDepth.value = this.depthTarget.depthTexture;
      } else {
        this.dofMaterial.uniforms.tDepth.value = this.dofTarget.depthTexture;
      }
      this.renderer.setRenderTarget(this.dofTarget);
      this.renderer.clear();
      this.renderer.render(this.scene, activeCamera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.dofScene, this.dofCamera);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, activeCamera);
    }
    composeArtworkTile(output, this.renderer.domElement, safeWidth, safeHeight, {
      overlapEnabled: this.settings.overlap,
      overlapPercent: this.settings.overlapAmount * 80,
      background: this.settings.backgroundColor,
      backgroundImage: this.uploadedBackground,
      backgroundMode: this.settings.theaterRoomEnabled ? 'solid' : this.settings.backgroundMode,
      backgroundCheckerSize: this.settings.backgroundCheckerSize,
      backgroundCheckerLight: this.settings.backgroundCheckerLight,
      backgroundCheckerDark: this.settings.backgroundCheckerDark,
      backgroundImageScale: this.settings.backgroundImageScale,
    });
  }

  private renderDepthPrepass(camera: THREE.Camera): void {
    const visibility: Array<[THREE.Object3D, boolean]> = [];
    const lineMaterials: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = [];
    const previousOverride = this.scene.overrideMaterial;
    const previousTarget = this.renderer.getRenderTarget();
    const meshOnly = this.settings.displayMode === 'mesh';
    this.scene.traverse(object => {
      if (object.name === 'theater-forcefield-front') {
        // The transparent front plane is a visual force field, not a solid
        // foreground layer in the depth-of-field map.
        visibility.push([object, object.visible]);
        object.visible = false;
      } else if (object.name === 'theater-brick-edges' && meshOnly && object instanceof THREE.Mesh) {
        visibility.push([object, object.visible]);
        lineMaterials.push([object, object.material]);
        object.material = this.depthWireMaterial;
      } else if (object.name === 'surface-shadow-catcher') {
        visibility.push([object, object.visible]);
        object.visible = false;
      } else if (object.name.includes('wireframe')) {
        visibility.push([object, object.visible]);
        object.visible = meshOnly && (
          !this.cubeFspCandidate || object.name.startsWith('cube-fsp-')
        );
        if (meshOnly && object instanceof THREE.Mesh) {
          lineMaterials.push([object, object.material]);
          object.material = this.depthWireMaterial;
        }
      } else if (object.name === 'surface-fill' || object.name === 'surface-branch-join'
        || object.name === 'cube-fsp-body') {
        visibility.push([object, object.visible]);
        object.visible = !meshOnly && (
          !this.cubeFspCandidate || object.name === 'cube-fsp-body'
        );
      }
    });
    try {
      // In mesh-only mode the visible image contains lines, not filled faces.
      // Its depth pass must use those same line fragments; using the solid fill
      // makes rear lines inherit the front surface's depth and keeps them sharp.
      this.scene.overrideMaterial = meshOnly ? null : this.depthMaterial;
      this.renderer.setRenderTarget(this.depthTarget);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, camera);
    } finally {
      this.scene.overrideMaterial = previousOverride;
      lineMaterials.forEach(([mesh, material]) => { mesh.material = material; });
      visibility.forEach(([object, visible]) => { object.visible = visible; });
      this.renderer.setRenderTarget(previousTarget);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.stopPhysics();
    this.stopScatterAttract();
    this.disposed = true;
    this.wrapRoots.forEach(root => this.scene.remove(root));
    this.scene.remove(this.mainRoot);
    this.cubeFspCandidate = null;
    this.rebuildCubeFspLayer();
    this.cubeFspPhotoTexture?.dispose();
    this.cubeFspPhotoTexture = null;
    this.cubeFspNegativeTexture?.dispose();
    this.cubeFspNegativeTexture = null;
    this.surfaceGeometry?.dispose();
    this.surfaceWireGeometry?.dispose();
    if (this.solidFloor) {
      this.solidFloor.geometry.dispose();
      const floorMaterial = this.solidFloor.material;
      if (Array.isArray(floorMaterial)) floorMaterial.forEach(material => material.dispose());
      else floorMaterial.dispose();
      this.solidFloor = null;
    }
    this.material?.dispose();
    this.wireMaterial.dispose();
    this.checkerTexture?.dispose();
    this.imageTexture?.dispose();
    this.imageTextureCanvas = null;
    this.dofTarget.dispose();
    this.depthTarget.dispose();
    this.dofMaterial.dispose();
    this.depthMaterial.dispose();
    this.depthWireMaterial.dispose();
    this.dofScene.traverse(object => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.branchJoinGeometry.dispose();
    this.branchJoinWireGeometry.dispose();
    this.shadowPlane.geometry.dispose();
    this.shadowPlane.material.dispose();
    this.environmentTexture.dispose();
    this.renderer.dispose();
    this.basePositions = null;
  }

  private getGeometryKey(): string {
    if (this.settings.geometryMode === 'polyhedron') {
      return `polyhedron|${this.settings.polyhedronRecipe.replace(/\s+/g, '')}`;
    }
    const {
      surface, pitch, revolutions, vMin, vMax, resolution, meshLineQuality,
      branchDepth, branchCount, branchJoins,
    } = this.settings;
    return [
      surface, pitch, revolutions, vMin, vMax, resolution, meshLineQuality,
      branchDepth, branchCount, branchJoins,
    ].join('|');
  }

  private getMaterialKey(): string {
    const {
      material, solidColor, checkerSize, checkerLight, checkerDark, textureRepeat, textureScale,
      tileShape, geometryMode, polyhedronColorMode, polyhedronPaletteTintEnabled, vividPalette,
    } = this.settings;
    return [
      material, solidColor, checkerSize, checkerLight, checkerDark, textureRepeat, textureScale,
      tileShape, geometryMode, polyhedronColorMode, polyhedronPaletteTintEnabled, vividPalette,
    ].join('|');
  }

  private getFacePaletteKey(): string {
    return [
      this.polyhedronData?.recipe ?? '',
      this.settings.polyhedronColorMode,
      this.settings.polyhedronPalette,
      this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
      JSON.stringify(this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette] ?? []),
      this.settings.vividPalette,
    ].join('|');
  }

  private getActiveCamera(): THREE.OrthographicCamera | THREE.PerspectiveCamera {
    if (this.cubeFspCandidate && this.cubeFspViewMode !== 'inspect') return this.camera;
    const viewMode = this.getSceneCameraMode();
    const perspective = viewMode
      ? viewMode === 'perspective'
      : this.settings.projection > 0.05;
    return perspective ? this.perspectiveCamera : this.camera;
  }

  private getSceneCameraMode(): 'perspective' | 'oblique' | 'isometric' | null {
    if (this.settings.sceneCameraMode === 'perspective'
      || this.settings.sceneCameraMode === 'oblique'
      || this.settings.sceneCameraMode === 'isometric') {
      return this.settings.sceneCameraMode;
    }
    // Keep the toroidal camera consistent before and after a physics scene starts.
    // Auto uses an orthographic isometric view for the repeating 3D volume and
    // perspective for a bounded theater.
    return this.settings.toroidalWrap ? 'isometric' : 'perspective';
  }

  private getViewDimensions(): { width: number; height: number } {
    const viewMode = this.getSceneCameraMode();
    const usePerspective = viewMode ? viewMode === 'perspective' : this.settings.projection > 0.05;
    if (!usePerspective) {
      return {
        width: (this.camera.right - this.camera.left) / Math.max(this.camera.zoom, 0.001),
        height: (this.camera.top - this.camera.bottom) / Math.max(this.camera.zoom, 0.001),
      };
    }
    const distance = Math.max(0.1, this.perspectiveCamera.position.distanceTo(this.sceneCameraTarget));
    const height = 2 * distance * Math.tan(radians(this.perspectiveCamera.fov) / 2)
      / Math.max(this.perspectiveCamera.zoom, 0.001);
    return { width: height * this.perspectiveCamera.aspect, height };
  }

  private getCanvasTorusCamera() {
    const camera = this.getActiveCamera();
    camera.updateMatrixWorld(true);
    return camera;
  }

  private canvasTorusImageOffsets(
    _firstPosition: { x: number; y: number; z: number },
    secondPosition: { x: number; y: number; z: number },
    camera = this.getCanvasTorusCamera(),
    includeDepthWrap = false,
  ): THREE.Vector3[] {
    const source = new THREE.Vector3(secondPosition.x, secondPosition.y, secondPosition.z);
    const forward = camera.getWorldDirection(new THREE.Vector3()).normalize();
    const depthOffsets = includeDepthWrap && this.settings.scatterDepthBoundary === 'wrap' && this.sceneVolume
      ? [-this.sceneVolume.depth, 0, this.sceneVolume.depth]
      : [0];
    const offsets: THREE.Vector3[] = [];
    for (const depthOffset of depthOffsets) {
      const depthImage = source.clone().addScaledVector(forward, depthOffset);
      const projected = depthImage.clone().project(camera);
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        if (x === 0 && y === 0 && depthOffset === 0) continue;
        const image = new THREE.Vector3(projected.x + 2 * x, projected.y + 2 * y, projected.z)
          .unproject(camera);
        offsets.push(image.sub(source));
      }
    }
    return offsets;
  }

  private nearestCanvasTorusDelta(
    firstPosition: THREE.Vector3,
    secondPosition: THREE.Vector3,
    camera = this.getCanvasTorusCamera(),
  ): THREE.Vector3 {
    let best = secondPosition.clone().sub(firstPosition);
    let bestDistanceSquared = best.lengthSq();
    const forward = camera.getWorldDirection(new THREE.Vector3()).normalize();
    const depthOffsets = this.settings.scatterDepthBoundary === 'wrap' && this.sceneVolume
      ? [-this.sceneVolume.depth, 0, this.sceneVolume.depth]
      : [0];
    for (const depthOffset of depthOffsets) {
      const depthImage = secondPosition.clone().addScaledVector(forward, depthOffset);
      const projected = depthImage.clone().project(camera);
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        if (x === 0 && y === 0 && depthOffset === 0) continue;
        const image = new THREE.Vector3(projected.x + 2 * x, projected.y + 2 * y, projected.z)
          .unproject(camera);
        const candidate = image.sub(firstPosition);
        const distanceSquared = candidate.lengthSq();
        if (distanceSquared < bestDistanceSquared) {
          best = candidate;
          bestDistanceSquared = distanceSquared;
        }
      }
    }
    return best;
  }

  private constrainCanvasTorusDepth(
    item: (typeof this.multiPhysicsBodies)[number],
    position: THREE.Vector3,
    camera = this.getCanvasTorusCamera(),
  ): THREE.Vector3 {
    const volume = this.sceneVolume;
    if (!volume) return position;
    const forward = camera.getWorldDirection(new THREE.Vector3()).normalize();
    const depth = position.clone().sub(this.sceneCameraTarget).dot(forward);
    if (this.settings.scatterDepthBoundary === 'wrap') {
      const wrappedDepth = wrapCoordinate(depth, volume.depth);
      return position.clone().addScaledVector(forward, wrappedDepth - depth);
    }
    const radius = this.sourceCollisionRadius(item.baseVertices, item.sizeFactor);
    const limit = Math.max(0.05, volume.depth * 0.5 - radius);
    const boundedDepth = clamp(depth, -limit, limit);
    return position.clone().addScaledVector(forward, boundedDepth - depth);
  }

  private applyCanvasTorusDepthBoundary(): void {
    const volume = this.sceneVolume;
    if (!volume || !this.settings.toroidalWrap || !this.multiPhysicsBodies.length) return;
    const camera = this.getCanvasTorusCamera();
    const forward = camera.getWorldDirection(new THREE.Vector3()).normalize();
    this.multiPhysicsBodies.forEach(item => {
      const current = item.body.translation();
      const position = new THREE.Vector3(current.x, current.y, current.z);
      const relativeDepth = position.clone().sub(this.sceneCameraTarget).dot(forward);
      const bounded = this.constrainCanvasTorusDepth(item, position, camera);
      if (bounded.distanceToSquared(position) < 1e-12) return;
      item.body.setTranslation(bounded, true);
      if (this.settings.scatterDepthBoundary === 'bounce') {
        const velocity = item.body.linvel();
        const depthVelocity = velocity.x * forward.x + velocity.y * forward.y + velocity.z * forward.z;
        const limit = Math.max(
          0.05,
          volume.depth * 0.5 - this.sourceCollisionRadius(item.baseVertices, item.sizeFactor),
        );
        const movingOutward = (relativeDepth > limit && depthVelocity > 0)
          || (relativeDepth < -limit && depthVelocity < 0);
        if (movingOutward) {
          const reflected = {
            x: velocity.x - forward.x * depthVelocity * 1.55,
            y: velocity.y - forward.y * depthVelocity * 1.55,
            z: velocity.z - forward.z * depthVelocity * 1.55,
          };
          item.body.setLinvel(reflected, true);
        }
      }
    });
  }

  private unwrapCanvasTorusPositions(
    positions: THREE.Vector3[],
    camera = this.getCanvasTorusCamera(),
  ): THREE.Vector3[] {
    if (positions.length < 2) return positions.map(position => position.clone());
    const reference = positions[0];
    return positions.map((position, index) => index === 0
      ? position.clone()
      : reference.clone().add(this.nearestCanvasTorusDelta(reference, position, camera)));
  }

  private wrapCanvasTorusPosition(
    position: THREE.Vector3,
    camera = this.getCanvasTorusCamera(),
  ): THREE.Vector3 {
    const projected = position.clone().project(camera);
    projected.x = wrapCoordinate(projected.x, 2);
    projected.y = wrapCoordinate(projected.y, 2);
    return projected.unproject(camera);
  }

  private syncScatterWrapVisualCopies(): void {
    const enabled = Boolean(this.multiPhysicsRoot && this.settings.toroidalWrap);
    this.multiPhysicsBodies.forEach(item => {
      const desired = enabled ? 8 : 0;
      while (item.wrapCopies.length > desired) {
        const copy = item.wrapCopies.pop();
        copy?.removeFromParent();
      }
      while (item.wrapCopies.length < desired) {
        const copy = item.visual.clone(true) as THREE.Group;
        copy.name = `scatter-body-${item.visual.userData.scatterBodyIndex}-tile-copy`;
        copy.userData.isCanvasTorusCopy = true;
        this.multiPhysicsRoot?.add(copy);
        item.wrapCopies.push(copy);
      }
    });
    const desiredOutlineCopies = enabled && this.multiClusterOutline ? 8 : 0;
    while (this.multiClusterOutlineCopies.length > desiredOutlineCopies) {
      this.multiClusterOutlineCopies.pop()?.removeFromParent();
    }
    while (this.multiClusterOutlineCopies.length < desiredOutlineCopies) {
      const copy = this.multiClusterOutline!.clone();
      copy.name = 'scatter-cluster-selection-outline';
      this.multiPhysicsRoot?.add(copy);
      this.multiClusterOutlineCopies.push(copy);
    }
    if (enabled) this.syncScatterWrapCopyTransforms();
  }

  private syncScatterWrapCopyTransforms(): void {
    if (!this.settings.toroidalWrap || !this.multiPhysicsRoot) return;
    const camera = this.getCanvasTorusCamera();
    this.multiPhysicsBodies.forEach(item => {
      if (!item.wrapCopies.length) return;
      const position = item.visual.position;
      const offsets = this.canvasTorusImageOffsets(position, position, camera);
      item.wrapCopies.forEach((copy, index) => {
        const offset = offsets[index];
        if (!offset) return;
        copy.position.copy(position).add(offset);
        copy.quaternion.copy(item.visual.quaternion);
        copy.scale.copy(item.visual.scale);
      });
    });
    if (this.multiClusterOutline && this.multiClusterOutlineCopies.length) {
      const position = this.multiClusterOutline.position;
      const offsets = this.canvasTorusImageOffsets(
        position,
        position,
        camera,
      );
      this.multiClusterOutlineCopies.forEach((copy, index) => {
        const offset = offsets[index];
        if (!offset) return;
        copy.position.copy(this.multiClusterOutline!.position).add(offset);
        copy.quaternion.copy(this.multiClusterOutline!.quaternion);
        copy.scale.copy(this.multiClusterOutline!.scale);
        copy.visible = this.multiClusterOutline!.visible;
      });
    }
  }

  moveSelectedBodiesInViewDepth(
    distanceTowardCamera: number,
    indices = this.getSelectedScatterBodyIndices(),
  ): void {
    if (!Number.isFinite(distanceTowardCamera) || Math.abs(distanceTowardCamera) < 1e-6) return;
    const forward = this.getActiveCamera().getWorldDirection(new THREE.Vector3());
    const delta = forward.multiplyScalar(-distanceTowardCamera);
    const selectedIndices = indices.filter(index => Boolean(this.multiPhysicsBodies[index]));
    selectedIndices.forEach(index => {
      const item = this.multiPhysicsBodies[index];
      const current = item.body.translation();
      const position = new THREE.Vector3(current.x, current.y, current.z).add(delta);
      item.body.setTranslation(this.constrainSceneBodyPosition(item, position), true);
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body.wakeUp();
    });
    this.updateScatterAttractVisuals();
  }

  private updateCamera(): void {
    const projection = clamp(this.settings.projection, 0, 4);
    const travel = clamp(this.settings.cameraTravel, -100, 100);
    const zoom = clamp(this.settings.zoom, 0.25, 64);
    // Refresh even without a resize: changing view must not retain another
    // mode's orthographic bounds. Face-on fits the real packing boundary.
    const flatPacking = this.cubeFspCandidate && this.cubeFspViewMode !== 'inspect';
    const viewHeight = flatPacking ? CUBE_FSP_WORLD_SIZE : BASE_VIEW_HEIGHT;
    const aspect = this.lastRenderSize.width > 0 && this.lastRenderSize.height > 0
      ? this.lastRenderSize.width / this.lastRenderSize.height : 1;
    this.camera.left = -viewHeight * aspect / 2;
    this.camera.right = viewHeight * aspect / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    if (this.cubeFspCandidate && this.cubeFspViewMode !== 'inspect') {
      this.camera.position.set(0, 0, 9);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateMatrixWorld(true);
      return;
    }
    const z = Math.max(3.5, 9 - travel * 0.055);
    const baseFov = this.sceneVolume || !this.settings.toroidalWrap
      ? 52 + projection * 8
      : 18 + projection * 19;
    this.perspectiveCamera.fov = clamp(baseFov - this.settings.telephotoOptical * 2.1, 8, 125);
    this.perspectiveCamera.zoom = zoom;
    const viewMode = this.getSceneCameraMode();
    const target = new THREE.Vector3();
    const theaterVolume = this.settings.toroidalWrap
      ? null
      : this.sceneVolume ?? this.getSceneVolumeForAspect(this.getArtworkAspect());
    this.sceneCameraTarget.copy(target);
    let orbitOffset = viewMode === 'isometric'
      ? new THREE.Vector3(z * 0.62, z * 0.62, z * 0.62)
      : new THREE.Vector3(0, 0, z);
    if (theaterVolume && viewMode === 'perspective') {
      // Fit the room's front force-field exactly to the canvas. The camera sits
      // just far enough behind that plane for its projected height to match the
      // viewport, while the back wall still recedes in perspective.
      const frontDistance = (theaterVolume.height / 2)
        / Math.tan(radians(this.perspectiveCamera.fov) / 2)
        * Math.max(zoom, 0.001);
      orbitOffset = new THREE.Vector3(0, 0, theaterVolume.depth / 2 + frontDistance);
    }
    if (viewMode === 'isometric') {
      this.camera.position.copy(target).add(orbitOffset);
      this.camera.lookAt(target);
    } else {
      this.camera.position.copy(target).add(orbitOffset);
      this.camera.lookAt(target);
    }
    this.camera.updateMatrixWorld(true);
    this.perspectiveCamera.position.copy(target).add(orbitOffset);
    this.perspectiveCamera.lookAt(target);
    this.perspectiveCamera.updateProjectionMatrix();
    if (viewMode === 'oblique') {
      // Oblique projection keeps the HDTV front face rectangular and offsets
      // the rear face diagonally for a readable brick depth cue.
      this.camera.projectionMatrix.elements[8] = 0.34;
      this.camera.projectionMatrix.elements[9] = -0.26;
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }
    this.perspectiveCamera.updateMatrixWorld(true);
  }

  private syncLighting(): void {
    this.ambient.intensity = clamp(this.settings.ambientIntensity, 0, 3);
    this.keyLight.intensity = clamp(this.settings.keyIntensity, 0, 5);
    this.fillLight.intensity = clamp(this.settings.fillIntensity, 0, 5);
    this.keyLight.color.set(this.settings.keyColor);
    this.fillLight.color.set(this.settings.fillColor);
    this.keyLight.castShadow = this.settings.shadowsEnabled;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -14;
    this.keyLight.shadow.camera.right = 14;
    this.keyLight.shadow.camera.top = 14;
    this.keyLight.shadow.camera.bottom = -14;
    this.keyLight.shadow.camera.near = 0.1;
    this.keyLight.shadow.camera.far = 50;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.keyLight.shadow.intensity = clamp(this.settings.shadowStrength / 100, 0, 1);
    const softness = clamp(this.settings.shadowSoftness / 100, 0, 1);
    this.keyLight.shadow.radius = softness * 7;
    this.keyLight.shadow.blurSamples = Math.round(4 + softness * 28);
    this.shadowPlane.visible = this.settings.shadowsEnabled;
    this.shadowPlane.material.opacity = clamp(this.settings.shadowOpacity / 100, 0, 1);
    const azimuth = radians(this.settings.keyAzimuth);
    const elevation = radians(this.settings.keyElevation);
    this.keyLight.position.set(
      Math.cos(elevation) * Math.cos(azimuth) * 9,
      Math.sin(elevation) * 9,
      Math.cos(elevation) * Math.sin(azimuth) * 9,
    );
    // Fog uses the shared camera-space depth range, with an independent
    // start/end band controlled by the atmospheric fog sliders.
    this.scene.fog = null;
    this.keyLight.shadow.camera.updateProjectionMatrix();
  }

  private syncBranchJoins(): void {
    const strength = clamp(this.settings.branchJoinStrength / 100, 0, 1) * 1.5;
    const updateJoin = (mesh: THREE.Mesh) => {
      mesh.visible = this.settings.branchJoins && strength > 0;
      mesh.scale.setScalar(strength);
    };
    this.mainRoot.traverse(object => {
      if (object instanceof THREE.Mesh && object.name === 'surface-branch-join') updateJoin(object);
    });
    this.wrapRoots.forEach(root => {
      root.traverse(object => {
        if (object instanceof THREE.Mesh && object.name === 'surface-branch-join') updateJoin(object);
      });
    });
  }

  private syncAppearance(): void {
    const opacity = clamp(this.settings.modelOpacity / 100, 0, 1);
    this.depthAppearanceUniforms.opacityEnabled.value = this.settings.depthOpacityEnabled ? 1 : 0;
    this.depthAppearanceUniforms.nearOpacity.value = clamp(this.settings.nearOpacity / 100, 0, 1);
    this.depthAppearanceUniforms.farOpacity.value = clamp(this.settings.farOpacity / 100, 0, 1);
    this.depthAppearanceUniforms.fogEnabled.value = this.settings.fogEnabled ? 1 : 0;
    this.depthAppearanceUniforms.fogColor.value.set(this.settings.fogColor);
    this.depthAppearanceUniforms.fogDensity.value = clamp(this.settings.fogDensity, 0, 0.4);
    this.depthAppearanceUniforms.tintEnabled.value = this.settings.depthTintEnabled ? 1 : 0;
    this.depthAppearanceUniforms.tintStrength.value = clamp(this.settings.depthTintStrength / 100, 0, 1);
    this.depthAppearanceUniforms.nearTint.value.set(this.settings.nearTintColor);
    this.depthAppearanceUniforms.farTint.value.set(this.settings.farTintColor);
    if (this.material) {
      this.material.opacity = opacity;
      this.material.roughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
      this.material.metalness = clamp(this.settings.surfaceMetalness / 100, 0, 1);
      this.material.envMapIntensity = clamp(this.settings.reflectionStrength / 100, 0, 2);
      this.material.clearcoat = clamp(this.settings.reflectionStrength / 100, 0, 1);
      this.material.clearcoatRoughness = clamp(this.settings.surfaceRoughness / 100, 0.02, 1);
      const transparent = opacity < 0.999 || this.settings.depthOpacityEnabled;
      // Keep translucent color layers from blocking one another. Depth-of-field
      // reads a separate depth-only pass when transparency is active.
      const depthWrite = !transparent;
      if (this.material.transparent !== transparent) {
        this.material.transparent = transparent;
        this.material.needsUpdate = true;
      }
      this.material.depthWrite = depthWrite;
      Object.assign(this.material, wireOverlayDepth(this.settings.displayMode, this.settings.meshLineWidth));
    }
    this.wireMaterial.color
      .set(this.settings.meshColor)
      .multiplyScalar(clamp(this.settings.meshBrightness / 100, 1, 4));
    this.wireMaterial.linewidth = clamp(this.settings.meshLineWidth, 0.25, 111);
    this.depthWireMaterial.linewidth = this.wireMaterial.linewidth;
    this.wireMaterial.opacity = opacity;
    if (this.solidFloor?.material instanceof THREE.MeshStandardMaterial) {
      this.solidFloor.material.color.set(this.settings.meshColor);
    }
    const depthSortedWireFocus = this.settings.displayMode === 'mesh'
      && this.settings.depthOfField;
    this.wireMaterial.depthWrite = depthSortedWireFocus
      || (!this.settings.depthOpacityEnabled
        && (this.settings.depthOfField || this.settings.displayMode === 'mesh'));
    const showSurface = this.settings.displayMode !== 'mesh' && opacity > 0.001;
    const showMesh = this.settings.displayMode !== 'surface' && opacity > 0.001;
    const updateRoot = (root: THREE.Group) => {
      root.traverse(object => {
        if (object.name === 'surface-fill') object.visible = showSurface;
        if (object.name === 'surface-wireframe') object.visible = showMesh;
        if (object.name === 'surface-branch-join') {
          object.visible = showSurface && this.settings.branchJoins;
        }
        if (object.name === 'surface-branch-join-wireframe') {
          object.visible = showMesh && this.settings.branchJoins;
        }
      });
    };
    updateRoot(this.mainRoot);
    this.wrapRoots.forEach(updateRoot);
    if (this.cubeFspViewMode === 'negative' && this.cubeFspRoot.children.length) {
      this.cubeFspRoot.traverse(object => {
        if (object instanceof THREE.Mesh && object.name === 'cube-fsp-negative') {
          const material = object.material;
          if (material instanceof THREE.MeshPhysicalMaterial) {
            material.opacity = opacity;
            material.transparent = opacity < 0.999 || this.settings.depthOpacityEnabled;
            material.depthWrite = !material.transparent;
          }
        }
      });
    }
    this.syncCubeFspAppearance();
  }

  private installSurfaceDepthShader(material: THREE.MeshPhysicalMaterial): void {
    const uniforms = this.depthAppearanceUniforms;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        uDepthNear: uniforms.depthNear,
        uDepthFar: uniforms.depthFar,
        uDepthOpacityEnabled: uniforms.opacityEnabled,
        uNearOpacity: uniforms.nearOpacity,
        uFarOpacity: uniforms.farOpacity,
        uDepthTintEnabled: uniforms.tintEnabled,
        uDepthTintStrength: uniforms.tintStrength,
        uNearTint: uniforms.nearTint,
        uFarTint: uniforms.farTint,
        uFogEnabled: uniforms.fogEnabled,
        uFogColor: uniforms.fogColor,
        uFogDensity: uniforms.fogDensity,
        uFogStart: uniforms.fogStart,
        uFogEnd: uniforms.fogEnd,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vSurfaceDepth;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvSurfaceDepth = -mvPosition.z;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vSurfaceDepth;
uniform float uDepthNear;
uniform float uDepthFar;
uniform float uDepthOpacityEnabled;
uniform float uNearOpacity;
uniform float uFarOpacity;
uniform float uDepthTintEnabled;
uniform float uDepthTintStrength;
uniform vec3 uNearTint;
uniform vec3 uFarTint;
uniform float uFogEnabled;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogStart;
uniform float uFogEnd;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float surfaceDepthT = clamp((vSurfaceDepth - uDepthNear) / max(uDepthFar - uDepthNear, 0.001), 0.0, 1.0);
surfaceDepthT = surfaceDepthT * surfaceDepthT * (3.0 - 2.0 * surfaceDepthT);
float surfaceDepthOpacity = mix(uNearOpacity, uFarOpacity, surfaceDepthT);
diffuseColor.a *= mix(1.0, surfaceDepthOpacity, uDepthOpacityEnabled);
vec3 surfaceDepthTint = mix(uNearTint, uFarTint, surfaceDepthT);
diffuseColor.rgb = mix(diffuseColor.rgb, surfaceDepthTint, uDepthTintEnabled * uDepthTintStrength);`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `float fogDepthT = clamp((vSurfaceDepth - uFogStart) / max(uFogEnd - uFogStart, 0.001), 0.0, 1.0);
float fogAmount = (1.0 - exp(-uFogDensity * 8.0 * fogDepthT)) * uFogEnabled;
gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, fogAmount);`,
      );
    };
    material.customProgramCacheKey = () => 'surface-depth-appearance-v2';
  }

  private installWireDepthShader(): void {
    const uniforms = this.depthAppearanceUniforms;
    this.wireMaterial.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        uDepthNear: uniforms.depthNear,
        uDepthFar: uniforms.depthFar,
        uDepthOpacityEnabled: uniforms.opacityEnabled,
        uNearOpacity: uniforms.nearOpacity,
        uFarOpacity: uniforms.farOpacity,
        uDepthTintEnabled: uniforms.tintEnabled,
        uDepthTintStrength: uniforms.tintStrength,
        uNearTint: uniforms.nearTint,
        uFarTint: uniforms.farTint,
        uFogEnabled: uniforms.fogEnabled,
        uFogColor: uniforms.fogColor,
        uFogDensity: uniforms.fogDensity,
        uFogStart: uniforms.fogStart,
        uFogEnd: uniforms.fogEnd,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vSurfaceDepth;')
        .replace(
          'vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation',
          `vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation
vSurfaceDepth = -mvPosition.z;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vSurfaceDepth;
uniform float uDepthNear;
uniform float uDepthFar;
uniform float uDepthOpacityEnabled;
uniform float uNearOpacity;
uniform float uFarOpacity;
uniform float uDepthTintEnabled;
uniform float uDepthTintStrength;
uniform vec3 uNearTint;
uniform vec3 uFarTint;
uniform float uFogEnabled;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uFogStart;
uniform float uFogEnd;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float surfaceDepthT = clamp((vSurfaceDepth - uDepthNear) / max(uDepthFar - uDepthNear, 0.001), 0.0, 1.0);
surfaceDepthT = surfaceDepthT * surfaceDepthT * (3.0 - 2.0 * surfaceDepthT);
float surfaceDepthOpacity = mix(uNearOpacity, uFarOpacity, surfaceDepthT);
alpha *= mix(1.0, surfaceDepthOpacity, uDepthOpacityEnabled);
diffuseColor.a = alpha;
vec3 surfaceDepthTint = mix(uNearTint, uFarTint, surfaceDepthT);
diffuseColor.rgb = mix(diffuseColor.rgb, surfaceDepthTint, uDepthTintEnabled * uDepthTintStrength);`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `float fogDepthT = clamp((vSurfaceDepth - uFogStart) / max(uFogEnd - uFogStart, 0.001), 0.0, 1.0);
float fogAmount = (1.0 - exp(-uFogDensity * 8.0 * fogDepthT)) * uFogEnabled;
gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogColor, fogAmount);`,
      );
    };
    this.wireMaterial.customProgramCacheKey = () => 'wire-depth-appearance-v2';
    this.wireMaterial.needsUpdate = true;
  }

  private rebuildSurface(): void {
    this.geometryKey = this.getGeometryKey();
    this.stopPhysics();
    this.wrapRoots.forEach(root => this.scene.remove(root));
    this.wrapRoots = [];
    this.mainRoot.clear();
    this.mainRoot.add(this.cubeFspRoot);
    this.surfaceGeometry?.dispose();
    this.surfaceWireGeometry?.dispose();
    if (this.solidFloor) {
      this.solidFloor.geometry.dispose();
      const floorMaterial = this.solidFloor.material;
      if (Array.isArray(floorMaterial)) floorMaterial.forEach(material => material.dispose());
      else floorMaterial.dispose();
    }
    this.solidFloor = null;
    this.solidRoot = null;
    this.surfaceGeometry = null;
    this.surfaceWireGeometry = null;
    this.wireBasePositions = null;
    this.basePositions = null;

    if (this.settings.geometryMode === 'polyhedron') {
      if (
        this.polyhedronData
        && this.polyhedronDataRecipe === this.settings.polyhedronRecipe.replace(/\s+/g, '')
      ) {
        this.rebuildPolyhedron();
        this.restoreScatterAfterRebuild();
      } else {
        this.rootLocalBounds.set(
          new THREE.Vector3(-1, -1, -1),
          new THREE.Vector3(1, 1, 1),
        );
        this.syncWrapRoots();
      }
      return;
    }

    const segmentsU = clamp(Math.round(this.settings.resolution), 24, 96);
    const segmentsV = clamp(Math.round(segmentsU * 0.62), 16, 64);
    const bounds = surfaceParameterBounds(this.settings.surface, this.settings);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const vertexNormals: number[] = [];

    for (let y = 0; y <= segmentsV; y++) {
      const v = bounds.vMin + (bounds.vMax - bounds.vMin) * y / segmentsV;
      for (let x = 0; x <= segmentsU; x++) {
        const u = bounds.uMin + (bounds.uMax - bounds.uMin) * x / segmentsU;
        const sample = sampleSurface(this.settings.surface, u, v, this.settings.pitch);
        const normal = new THREE.Vector3(...sample.du).cross(new THREE.Vector3(...sample.dv)).normalize();
        positions.push(...sample.position);
        vertexNormals.push(normal.x, normal.y, normal.z);
        uvs.push(x / segmentsU, y / segmentsV);
      }
    }

    for (let y = 0; y < segmentsV; y++) {
      for (let x = 0; x < segmentsU; x++) {
        const a = y * (segmentsU + 1) + x;
        const b = a + segmentsU + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(vertexNormals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingBox();
    const center = geometry.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3();
    geometry.translate(-center.x, -center.y, -center.z);
    geometry.computeBoundingSphere();
    this.surfaceGeometry = geometry;
    this.basePositions = Float32Array.from(geometry.getAttribute('position').array as ArrayLike<number>);

    const mesh = new THREE.Mesh(geometry, this.material ?? undefined);
    mesh.name = 'surface-fill';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mainRoot.add(mesh);
    this.buildSurfaceWireframe(
      bounds,
      segmentsU,
      segmentsV,
      center,
    );
    const surfaceWire = new LineSegments2(this.surfaceWireGeometry!, this.wireMaterial);
    surfaceWire.name = 'surface-wireframe';
    surfaceWire.castShadow = true;
    this.mainRoot.add(surfaceWire);

    const branchFrames = buildBranchFrames(
      this.settings.surface,
      this.settings,
      this.settings.branchDepth,
      this.settings.branchCount,
      32,
      [center.x, center.y, center.z],
    );
    const baseRadius = geometry.boundingSphere?.radius ?? 1;
    this.rootLocalBounds.copy(
      geometry.boundingBox ?? new THREE.Box3(
        new THREE.Vector3(-baseRadius, -baseRadius, -baseRadius),
        new THREE.Vector3(baseRadius, baseRadius, baseRadius),
      ),
    );
    branchFrames.forEach(frame => {
      const radius = frame.scale * baseRadius + (this.settings.branchJoins ? 0.83 : 0);
      const center = new THREE.Vector3(...frame.position);
      this.rootLocalBounds.expandByPoint(center.clone().addScalar(radius));
      this.rootLocalBounds.expandByPoint(center.clone().addScalar(-radius));
    });
    branchFrames.forEach(frame => {
      const branch = new THREE.Group();
      branch.position.set(...frame.position);
      branch.scale.setScalar(frame.scale);
      const basis = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(...frame.tangent),
        new THREE.Vector3(...frame.bitangent),
        new THREE.Vector3(...frame.normal),
      );
      branch.quaternion.setFromRotationMatrix(basis);
      if (this.settings.branchJoins) {
        const join = new THREE.Mesh(this.branchJoinGeometry, this.material ?? undefined);
        join.name = 'surface-branch-join';
        join.castShadow = true;
        join.receiveShadow = true;
        branch.add(join);
        const joinWire = new LineSegments2(this.branchJoinWireGeometry, this.wireMaterial);
        joinWire.name = 'surface-branch-join-wireframe';
        joinWire.castShadow = true;
        branch.add(joinWire);
      }
      const branchSurface = new THREE.Mesh(geometry, this.material ?? undefined);
      branchSurface.name = 'surface-fill';
      branchSurface.castShadow = true;
      branchSurface.receiveShadow = true;
      branch.add(branchSurface);
      const branchWire = new LineSegments2(this.surfaceWireGeometry!, this.wireMaterial);
      branchWire.name = 'surface-wireframe';
      branchWire.castShadow = true;
      branch.add(branchWire);
      this.mainRoot.add(branch);
    });
    this.syncBranchJoins();
    this.syncWrapRoots();
  }

  private rebuildPolyhedron(): void {
    const data = this.polyhedronData;
    if (!data) return;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.fillPositions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.fillUvs, 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    this.surfaceGeometry = geometry;
    this.basePositions = Float32Array.from(data.fillPositions);
    this.facePaletteKey = '';
    this.syncPolyhedronFaceColors();

    const mesh = new THREE.Mesh(geometry, this.material ?? undefined);
    mesh.name = 'surface-fill';
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const wireGeometry = new LineSegmentsGeometry();
    wireGeometry.setPositions(data.edgePositions);
    wireGeometry.computeBoundingSphere();
    this.surfaceWireGeometry = wireGeometry;
    this.wireBasePositions = Float32Array.from(data.edgePositions);
    const wire = new LineSegments2(wireGeometry, this.wireMaterial);
    wire.name = 'surface-wireframe';
    wire.castShadow = true;
    wire.receiveShadow = true;

    const solidRoot = new THREE.Group();
    solidRoot.name = 'polyhedron-body';
    solidRoot.add(mesh, wire);
    this.solidRoot = solidRoot;
    this.mainRoot.add(solidRoot);
    this.rootLocalBounds.copy(
      geometry.boundingBox ?? new THREE.Box3(
        new THREE.Vector3(-1, -1, -1),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    this.syncWrapRoots();
  }

  private setPhysicsFloorVisible(visible: boolean): void {
    if (visible && !this.solidFloor) {
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(12, 0.08, 0.18),
        new THREE.MeshStandardMaterial({
          color: this.settings.meshColor,
          roughness: 0.82,
          metalness: 0.08,
          transparent: true,
          opacity: 0.76,
        }),
      );
      floor.name = 'physics-floor';
      floor.position.set(0, -1.30, 0);
      floor.receiveShadow = true;
      this.solidFloor = floor;
      this.mainRoot.add(floor);
      this.wrapRoots.forEach(root => {
        if (!root.getObjectByName('physics-floor')) root.add(floor.clone());
      });
    }
    if (this.solidFloor) this.solidFloor.visible = visible;
    this.wrapRoots.forEach(root => {
      root.traverse(object => {
        if (object.name === 'physics-floor') object.visible = visible;
      });
    });
  }

  private setSolidPose(position: THREE.Vector3, rotation: THREE.Quaternion): void {
    const applyPose = (object: THREE.Object3D) => {
      object.position.copy(position);
      object.quaternion.copy(rotation);
      object.updateMatrix();
    };
    if (this.solidRoot) applyPose(this.solidRoot);
    this.wrapRoots.forEach(root => {
      root.traverse(object => {
        if (object.name === 'polyhedron-body') applyPose(object);
      });
    });
  }

  private getScaledPolyhedronVertices(data: PolyhedronRenderData): Float32Array {
    return scalePolyhedronVertices(data.vertices, {
      x: this.settings.stretchX,
      y: this.settings.stretchY,
      z: this.settings.stretchZ,
    });
  }

  private syncPhysicsColliderScale(): void {
    const data = this.polyhedronData;
    const collider = this.physicsCollider;
    const body = this.physicsBody;
    const rapier = this.rapierModule;
    if (!data || !collider || !body || !rapier) return;
    const description = rapier.ColliderDesc.convexHull(this.getScaledPolyhedronVertices(data));
    if (!description) return;
    collider.setShape(description.shape);
    body.recomputeMassPropertiesFromColliders();
    body.wakeUp();
  }

  private restoreScatterAfterRebuild(): void {
    if (!this.multiPhysicsRoot) return;
    this.mainRoot.add(this.multiPhysicsRoot);
    if (this.solidRoot) this.solidRoot.visible = false;
    this.updateScatterAttractVisuals();
    this.refreshWrapRootCopies();
  }

  private syncScatterAttractColliderScale(): void {
    const rapier = this.rapierModule;
    if (!rapier) return;
    this.multiPhysicsBodies.forEach(item => {
      const collisionScale = Math.max(
        0.01,
        item.sizeFactor * this.multiPhysicsCollisionFootprintPercent / 100,
      );
      const vertices = scalePolyhedronVertices(item.baseVertices, {
        x: this.settings.stretchX * collisionScale,
        y: this.settings.stretchY * collisionScale,
        z: this.settings.stretchZ * collisionScale,
      });
      for (let index = 0; index < vertices.length; index++) vertices[index] *= this.multiPhysicsSceneScale;
      const description = rapier.ColliderDesc.convexHull(vertices);
      if (!description) return;
      item.collider.setShape(description.shape);
      item.collider.setDensity(
        collisionDensityForFootprint(this.multiPhysicsCollisionFootprintPercent),
      );
      item.collisionRadius = this.sourceCollisionRadius(item.baseVertices, collisionScale);
      item.visual.scale.set(
        this.settings.stretchX * item.sizeFactor,
        this.settings.stretchY * item.sizeFactor,
        this.settings.stretchZ * item.sizeFactor,
      );
      item.body.recomputeMassPropertiesFromColliders();
      item.body.wakeUp();
    });
  }

  private sourceCollisionRadius(vertices: Float32Array, factor: number): number {
    let radiusSquared = 0;
    for (let index = 0; index < vertices.length; index += 3) {
      radiusSquared = Math.max(radiusSquared,
        (vertices[index] * this.settings.stretchX) ** 2
        + (vertices[index + 1] * this.settings.stretchY) ** 2
        + (vertices[index + 2] * this.settings.stretchZ) ** 2);
    }
    return Math.sqrt(radiusSquared) * factor * this.multiPhysicsSceneScale;
  }

  private syncScatterAttractFaceColors(): void {
    if (!this.multiPhysicsBodies.length) return;
    const key = this.getFacePaletteKey();
    if (key === this.multiPhysicsPaletteKey) return;
    this.multiPhysicsPaletteKey = key;
    this.multiPhysicsBodies.forEach(item => {
      const mesh = item.visual.getObjectByName('surface-fill');
      if (!(mesh instanceof THREE.Mesh) || !(mesh.geometry instanceof THREE.BufferGeometry)) return;
      const colors = colorPolyhedronFaces(
        item.source, this.settings.polyhedronColorMode, this.settings.polyhedronPalette,
        this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette],
        this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
        this.settings.vividPalette,
      );
      if (!colors) {
        mesh.geometry.deleteAttribute('color');
        return;
      }
      mesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(
        buildFaceColorAttribute(colors, item.source.fillFaceIndices), 3,
      ));
    });
  }

  private updateScatterAttractVisuals(): void {
    if (!this.multiPhysicsRoot || !this.multiPhysicsBodies.length) return;
    this.multiPhysicsBodies.forEach(({ body, visual }) => {
      const position = body.translation();
      const rotation = body.rotation();
      visual.position.set(position.x, position.y, position.z);
      visual.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      visual.updateMatrix();
    });
    if (this.multiClusterOutline) {
      const selectedIndices = this.getSelectedScatterBodyIndices();
      const selectedBodies = selectedIndices.map(index => this.multiPhysicsBodies[index]).filter(Boolean);
      const showGroupOutline = selectedBodies.length > 1;
      const rawPositions = selectedBodies.map(({ body }) => {
        const translation = body.translation();
        return new THREE.Vector3(translation.x, translation.y, translation.z);
      });
      const positions = this.settings.toroidalWrap
        ? this.unwrapCanvasTorusPositions(rawPositions)
        : rawPositions;
      const center = new THREE.Vector3();
      let radius = 0;
      positions.forEach(position => center.add(position));
      if (selectedBodies.length) center.multiplyScalar(1 / selectedBodies.length);
      selectedBodies.forEach(({ baseVertices, sizeFactor }, index) => {
        const position = positions[index];
        const visibleRadius = this.sourceCollisionRadius(baseVertices, sizeFactor);
        radius = Math.max(radius, center.distanceTo(position) + visibleRadius);
      });
      this.multiClusterOutline.position.copy(this.settings.toroidalWrap
        ? this.wrapCanvasTorusPosition(center)
        : center);
      this.multiClusterOutline.scale.setScalar(Math.max(0.05, radius * 1.08));
      const cameraWorldQuaternion = this.getActiveCamera().getWorldQuaternion(new THREE.Quaternion());
      const rootWorldQuaternion = this.multiPhysicsRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.multiClusterOutline.quaternion.copy(rootWorldQuaternion.multiply(cameraWorldQuaternion));
      this.multiClusterOutline.visible = this.scatterSelectionHighlightsVisible && showGroupOutline;
      this.multiClusterOutline.updateMatrix();
    }
    this.syncScatterWrapCopyTransforms();
    this.multiPhysicsRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    this.multiPhysicsBodies.forEach(({ visual }) => bounds.expandByObject(visual));
    if (!bounds.isEmpty()) this.rootLocalBounds.copy(bounds);
  }

  private stepScatterAttract(elapsedSeconds: number): void {
    const world = this.multiPhysicsWorld;
    const bodies = this.multiPhysicsBodies;
    if (!world || !bodies.length) return;
    if (this.multiPhysicsPaused) {
      this.lastMultiPhysicsElapsed = elapsedSeconds;
      return;
    }
    if (this.lastMultiPhysicsElapsed === null) {
      this.lastMultiPhysicsElapsed = elapsedSeconds;
      return;
    }
    const frameDelta = clamp(elapsedSeconds - this.lastMultiPhysicsElapsed, 0, 0.1);
    this.lastMultiPhysicsElapsed = elapsedSeconds;
    this.multiPhysicsAccumulator += frameDelta;
    let steps = 0;
    while (this.multiPhysicsAccumulator >= 1 / 60 && steps < 6) {
      this.syncScatterGravityDirection();
      const torusCamera = this.settings.toroidalWrap && this.sceneVolume
        ? this.getCanvasTorusCamera()
        : null;
      // Rapier accumulates applied forces. Clear them before each fresh force pass.
      bodies.forEach(({ body }) => body.resetForces(true));
      if (Math.abs(this.multiPhysicsAttraction) > 0.001) {
        const direction = Math.sign(this.multiPhysicsAttraction);
        for (let a = 0; a < bodies.length; a++) for (let b = a + 1; b < bodies.length; b++) {
          const first = bodies[a].body;
          const second = bodies[b].body;
          const pA = first.translation();
          const pB = second.translation();
          const delta = torusCamera
            ? this.nearestCanvasTorusDelta(
              new THREE.Vector3(pA.x, pA.y, pA.z),
              new THREE.Vector3(pB.x, pB.y, pB.z),
              torusCamera,
            )
            : new THREE.Vector3(pB.x - pA.x, pB.y - pA.y, pB.z - pA.z);
          const { x: dx, y: dy, z: dz } = delta;
          const distanceSquared = dx * dx + dy * dy + dz * dz;
          if (distanceSquared < 1e-8) continue;
          const distance = Math.sqrt(distanceSquared);
          const massA = first.mass(), massB = second.mass();
          const reducedMass = 2 * massA * massB / Math.max(1e-8, massA + massB);
          const magnitude = interactionForceMagnitude(this.multiPhysicsAttraction, distanceSquared)
            * reducedMass * 4 / Math.sqrt(bodies.length);
          const sign = direction;
          const force = {
            x: dx / distance * magnitude * sign,
            y: dy / distance * magnitude * sign,
            z: dz / distance * magnitude * sign,
          };
          first.addForce(force, true);
          second.addForce({ x: -force.x, y: -force.y, z: -force.z }, true);
        }
      }
      if (this.multiPhysicsThrustActive && this.multiPhysicsThrustPercent > 0) {
        const normalized = this.multiPhysicsThrustPercent / 100;
        const forceMagnitude = 0.06 + 1.25 * normalized * normalized;
        bodies.forEach(item => {
          if (item.dragging) return;
          const force = forceMagnitude * Math.max(0.01, item.body.mass());
          item.body.addForce({
            x: item.heading.x * force,
            y: item.heading.y * force,
            z: item.heading.z * force,
          }, true);
        });
      }
      world.step();
      if (this.settings.toroidalWrap && this.sceneVolume) {
        this.wrapPhysicsBodies();
        this.applyCanvasTorusDepthBoundary();
        this.wrapPhysicsBodies();
        const contactCamera = this.getCanvasTorusCamera();
        resolveCanvasPeriodicContacts(
          bodies,
          (first, second) => this.canvasTorusImageOffsets(first, second, contactCamera, true),
        );
        this.applyCanvasTorusDepthBoundary();
        this.wrapPhysicsBodies();
      } else {
        this.constrainScatterVisualsToRoom();
      }
      this.clampScatterAttractVelocities();
      this.multiPhysicsAccumulator -= 1 / 60;
      steps++;
    }
    if (steps === 6) this.multiPhysicsAccumulator = 0;
    this.updateScatterAttractVisuals();
  }

  private syncScatterGravityDirection(): void {
    const world = this.multiPhysicsWorld;
    if (!world) return;
    const gravity = gravityFromPercent(this.multiGravityPercent);
    const local = new THREE.Vector3(0, -gravity, 0)
      .applyQuaternion(this.mainRoot.quaternion.clone().invert());
    world.gravity = { x: local.x, y: local.y, z: local.z };
  }

  private constrainScatterVisualsToRoom(): void {
    const volume = this.sceneVolume;
    if (!volume || this.settings.toroidalWrap) return;
    const half = { x: volume.width / 2, y: volume.height / 2, z: volume.depth / 2 };
    this.multiPhysicsBodies.forEach(item => {
      const position = item.body.translation();
      const velocity = item.body.linvel();
      const radius = this.sourceCollisionRadius(item.baseVertices, item.sizeFactor);
      const limits = {
        x: Math.max(0, half.x - radius),
        y: Math.max(0, half.y - radius),
        z: Math.max(0, half.z - radius),
      };
      const next = {
        x: clamp(position.x, -limits.x, limits.x),
        y: clamp(position.y, -limits.y, limits.y),
        z: clamp(position.z, -limits.z, limits.z),
      };
      const nextVelocity = { x: velocity.x, y: velocity.y, z: velocity.z };
      (['x', 'y', 'z'] as const).forEach(axis => {
        if (next[axis] === position[axis]) return;
        const movingOutward = position[axis] < -limits[axis]
          ? nextVelocity[axis] < 0
          : nextVelocity[axis] > 0;
        if (movingOutward) nextVelocity[axis] *= -0.52;
      });
      if (next.x !== position.x || next.y !== position.y || next.z !== position.z) {
        item.body.setTranslation(next, true);
        item.body.setLinvel(nextVelocity, true);
      }
    });
  }

  private wrapPhysicsBodies(): void {
    if (!this.sceneVolume) return;
    const camera = this.getCanvasTorusCamera();
    this.multiPhysicsBodies.forEach(({ body }) => {
      const position = body.translation();
      const wrapped = this.wrapCanvasTorusPosition(
        new THREE.Vector3(position.x, position.y, position.z),
        camera,
      );
      if (wrapped.distanceToSquared(new THREE.Vector3(position.x, position.y, position.z)) > 1e-12) {
        body.setTranslation(wrapped, true);
      }
    });
  }

  private clampScatterAttractVelocities(): void {
    this.multiPhysicsBodies.forEach(({ body, dragging }) => {
      if (dragging) return;
      const velocity = body.linvel();
      const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
      if (speed > MAX_SCENE_SPEED) {
        const scale = MAX_SCENE_SPEED / speed;
        body.setLinvel({ x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale }, true);
      }
      const angular = body.angvel();
      const spin = Math.hypot(angular.x, angular.y, angular.z);
      const maxSpin = 7.5;
      if (spin > maxSpin) {
        const scale = maxSpin / spin;
        body.setAngvel({ x: angular.x * scale, y: angular.y * scale, z: angular.z * scale }, true);
      }
    });
  }

  private stepPhysics(elapsedSeconds: number): void {
    const world = this.physicsWorld;
    const body = this.physicsBody;
    if (!world || !body) return;
    if (this.lastPhysicsElapsed === null) {
      this.lastPhysicsElapsed = elapsedSeconds;
      return;
    }
    const frameDelta = clamp(elapsedSeconds - this.lastPhysicsElapsed, 0, 0.1);
    this.lastPhysicsElapsed = elapsedSeconds;
    this.physicsAccumulator += frameDelta;
    let steps = 0;
    while (this.physicsAccumulator >= 1 / 60 && steps < 6) {
      world.step();
      this.physicsAccumulator -= 1 / 60;
      steps += 1;
    }
    if (steps === 6) this.physicsAccumulator = 0;
    const translation = body.translation();
    const rotation = body.rotation();
    this.setSolidPose(
      new THREE.Vector3(translation.x, translation.y, translation.z),
      new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
    );
    if (this.surfaceGeometry?.boundingBox && this.solidRoot) {
      this.solidRoot.updateMatrix();
      this.rootLocalBounds.copy(this.surfaceGeometry.boundingBox).applyMatrix4(this.solidRoot.matrix);
    }
  }

  private applySurfaceWiggle(elapsedSeconds: number): void {
    const geometry = this.surfaceGeometry;
    const base = this.basePositions;
    if (!geometry || !base) return;
    if (!this.settings.wiggle && !this.surfaceWiggleWasActive) return;
    this.surfaceWiggleWasActive = this.settings.wiggle;
    const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
    const time = elapsedSeconds * this.settings.wiggleSpeed;
    const amplitude = this.settings.wiggle ? this.settings.wiggleAmount * 0.14 : 0;
    for (let index = 0; index < base.length; index += 3) {
      const x = base[index];
      const y = base[index + 1];
      positions.array[index] = x;
      positions.array[index + 1] = y;
      positions.array[index + 2] = base[index + 2]
        + Math.sin(x * 2.6 + time) * Math.cos(y * 2.1 - time * 0.72) * amplitude;
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    const wireGeometry = this.surfaceWireGeometry;
    const wireBasePositions = this.wireBasePositions;
    if (wireGeometry && wireBasePositions) {
      const startAttribute = wireGeometry.attributes.instanceStart as THREE.InterleavedBufferAttribute;
      const data = startAttribute.data;
      const wirePositions = data.array as Float32Array;
      for (let index = 0; index < wireBasePositions.length; index += 3) {
        const x = wireBasePositions[index];
        const y = wireBasePositions[index + 1];
        wirePositions[index] = x;
        wirePositions[index + 1] = y;
        wirePositions[index + 2] = wireBasePositions[index + 2]
          + Math.sin(x * 2.6 + time) * Math.cos(y * 2.1 - time * 0.72) * amplitude;
      }
      data.needsUpdate = true;
      wireGeometry.computeBoundingSphere();
    }
  }

  private buildSurfaceWireframe(
    bounds: ReturnType<typeof surfaceParameterBounds>,
    segmentsU: number,
    segmentsV: number,
    center: THREE.Vector3,
  ): void {
    const qualityScale = 1 + (clamp(this.settings.meshLineQuality, 1, 4) - 1) / 3;
    const samplesU = Math.ceil(segmentsU * qualityScale);
    const samplesV = Math.ceil(segmentsV * qualityScale);
    const linePositions: number[] = [];
    const pointAt = (u: number, v: number) => {
      const position = evaluateSurface(this.settings.surface, u, v, this.settings.pitch);
      return new THREE.Vector3(
        position[0] - center.x,
        position[1] - center.y,
        position[2] - center.z,
      );
    };
    const pushCurve = (sample: (step: number) => THREE.Vector3, steps: number) => {
      let previous = sample(0);
      for (let step = 1; step <= steps; step++) {
        const current = sample(step);
        linePositions.push(
          previous.x, previous.y, previous.z,
          current.x, current.y, current.z,
        );
        previous = current;
      }
    };

    // Keep the number of visible parameter curves tied to surface resolution.
    // Mesh line quality only samples each curve more finely: it does not add
    // surface faces or increase the number of visible grid lines.
    for (let row = 0; row <= segmentsV; row++) {
      const v = bounds.vMin + (bounds.vMax - bounds.vMin) * row / segmentsV;
      pushCurve(step => pointAt(
        bounds.uMin + (bounds.uMax - bounds.uMin) * step / samplesU,
        v,
      ), samplesU);
    }
    for (let column = 0; column <= segmentsU; column++) {
      const u = bounds.uMin + (bounds.uMax - bounds.uMin) * column / segmentsU;
      pushCurve(step => pointAt(
        u,
        bounds.vMin + (bounds.vMax - bounds.vMin) * step / samplesV,
      ), samplesV);
    }

    const lineArray = new Float32Array(linePositions);
    const wireGeometry = new LineSegmentsGeometry();
    wireGeometry.setPositions(lineArray);
    wireGeometry.computeBoundingSphere();
    this.surfaceWireGeometry = wireGeometry;
    this.wireBasePositions = lineArray;
  }

  private updateMaterial(): void {
    const oldMaterial = this.material;
    if (this.settings.material === 'solid') {
      this.checkerTexture?.dispose();
      this.checkerTexture = null;
      this.imageTexture?.dispose();
      this.imageTexture = null;
      this.imageTextureCanvas = null;
      this.currentTexture = null;
    } else if (this.settings.material === 'image' && this.uploadedImage) {
      this.imageTexture?.dispose();
      this.imageTextureCanvas = createTileAspectImage(this.uploadedImage, this.settings.tileShape);
      this.imageTexture = new THREE.CanvasTexture(this.imageTextureCanvas);
      applyTextureSettings(this.imageTexture, this.settings);
      this.checkerTexture?.dispose();
      this.checkerTexture = null;
      this.currentTexture = this.imageTexture;
    } else {
      this.checkerTexture?.dispose();
      this.textureCanvas = createCheckerCanvas(this.settings);
      this.checkerTexture = new THREE.CanvasTexture(this.textureCanvas);
      applyTextureSettings(this.checkerTexture, this.settings);
      this.imageTexture?.dispose();
      this.imageTexture = null;
      this.imageTextureCanvas = null;
      this.currentTexture = this.checkerTexture;
    }
    this.material = new THREE.MeshPhysicalMaterial({
      map: this.currentTexture,
      color: this.settings.geometryMode !== 'polyhedron' || this.settings.polyhedronColorMode === 'source'
        ? this.settings.material === 'solid' ? new THREE.Color(this.settings.solidColor) : new THREE.Color('#ffffff')
        : this.settings.polyhedronPaletteTintEnabled
          ? new THREE.Color(this.settings.solidColor)
          : new THREE.Color('#ffffff'),
      side: THREE.DoubleSide,
      vertexColors: this.settings.geometryMode === 'polyhedron' && this.settings.polyhedronColorMode !== 'source',
      roughness: clamp(this.settings.surfaceRoughness / 100, 0.02, 1),
      metalness: clamp(this.settings.surfaceMetalness / 100, 0, 1),
      clearcoat: clamp(this.settings.reflectionStrength / 100, 0, 1),
      clearcoatRoughness: clamp(this.settings.surfaceRoughness / 100, 0.02, 1),
      envMapIntensity: clamp(this.settings.reflectionStrength / 100, 0, 2),
      transparent: true,
      alphaTest: 0.015,
    });
    this.installSurfaceDepthShader(this.material);
    const updateRootMaterial = (root: THREE.Group) => {
      root.traverse(object => {
        if (
          object instanceof THREE.Mesh
          && (object.name === 'surface-fill' || object.name === 'surface-branch-join')
        ) {
          object.material = this.material!;
        }
      });
    };
    updateRootMaterial(this.mainRoot);
    this.wrapRoots.forEach(updateRootMaterial);
    this.syncPolyhedronFaceColors();
    oldMaterial?.dispose();
    this.materialKey = this.getMaterialKey();
  }

  private syncPolyhedronFaceColors(): void {
    const data = this.polyhedronData;
    const geometry = this.surfaceGeometry;
    if (!data || !geometry || this.settings.geometryMode !== 'polyhedron') return;
    const key = this.getFacePaletteKey();
    if (key === this.facePaletteKey) return;
    this.facePaletteKey = key;
    const faceColors = colorPolyhedronFaces(
      data,
      this.settings.polyhedronColorMode,
      this.settings.polyhedronPalette,
      this.settings.polyhedronPaletteOverrides[this.settings.polyhedronPalette],
      this.settings.polyhedronPaletteHueShifts[this.settings.polyhedronPalette] ?? 0,
      this.settings.vividPalette,
    );
    if (!faceColors) {
      geometry.deleteAttribute('color');
      return;
    }
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(buildFaceColorAttribute(faceColors, data.fillFaceIndices), 3),
    );
  }

  private syncWrapRoots(): void {
    if (this.cubeFspCandidate) return;
    if (this.multiPhysicsRoot) {
      this.wrapRoots.forEach(root => this.scene.remove(root));
      this.wrapRoots = [];
      this.wrapCellOffsets = [];
      this.syncScatterWrapVisualCopies();
      return;
    }
    const shouldWrap = this.settings.toroidalWrap;
    const { width: currentCameraWidth, height: currentCameraHeight } = this.getViewDimensions();
    const volume = this.sceneVolume;
    const extent = volume ?? { width: currentCameraWidth, height: currentCameraHeight, depth: 1 };
    const offsets: Array<{ x: number; y: number; z: number }> = [];
    if (shouldWrap) {
      const zRange = volume ? [-1, 0, 1] : [0];
      for (const z of zRange) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        if (x === 0 && y === 0 && z === 0) continue;
        offsets.push({ x: x * extent.width, y: y * extent.height, z: z * extent.depth });
      }
    }
    this.wrapCellOffsets = offsets;

    if (offsets.length !== this.wrapRoots.length) {
      this.wrapRoots.forEach(root => this.scene.remove(root));
      this.wrapRoots = offsets.map(() => {
        const root = this.mainRoot.clone(true);
        this.scene.add(root);
        return root;
      });
    }
    this.wrapRoots.forEach(root => {
      const outline = root.getObjectByName('scatter-cluster-selection-outline');
      if (outline) outline.visible = false;
    });
  }

  private refreshWrapRootCopies(): void {
    this.wrapRoots.forEach(root => this.scene.remove(root));
    this.wrapRoots = [];
    this.syncWrapRoots();
  }

}
