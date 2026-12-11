import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Download, Palette, Redo2, Undo2, Wind } from 'lucide-react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import SurfaceEditorControls, { type SurfaceEditorControlsProps } from './SurfaceEditorControls';
import CubeFspWorkspace from './CubeFspWorkspace';
import SdfWorkshop from './sdf-workshop/SdfWorkshop';
import { workshopMeshToRenderData } from './sdf-workshop/stageAdapter';
import type { WorkshopMesh } from './sdf-workshop/types';
import { composeLibraryStage, currentStageMesh, type LibraryStageGroup } from './sdf-workshop/libraryStage';
import StageObjectControls from './sdf-workshop/StageObjectControls';
import SourceDownloads from './SourceDownloads';
import ConwayColorLegend from './ConwayColorLegend';
import type { CubeFspCandidate } from './cubeFsp';
import MeshAppearanceControls from './MeshAppearanceControls';
import PolyhedronNetCanvas, { drawPolyhedronNet } from './PolyhedronNetView';
import type { PolyhedronNetLayout } from './polyhedronNet';
import type { PolyhedronSummary } from './PolyhedronControls';
import PackingControls from './PackingControls';
import MultiPackingControls from './MultiPackingControls';
import ScatterAttractControls from './ScatterAttractControls';
import MixedSizeControls from './MixedSizeControls';
import TheaterRoomControls from './TheaterRoomControls';
import { clampTheaterObjectScale } from './theaterObjectScale';
import {
  makeBodySizeFactors,
  MAX_COLLISION_FOOTPRINT_PERCENT,
  MAX_SCENE_OBJECT_SIZE_PERCENT,
  MIN_COLLISION_FOOTPRINT_PERCENT,
  SCENE_BASE_HEIGHT,
  type BodySizeSettings,
} from './sceneVolume';
import { usePacking } from './packing/usePacking';
import { useMultiPacking } from './packing/useMultiPacking';
import { buildMixedPackingBodies } from './packing/multiGeometry';
import {
  OBJECT_SELECTION_CHANGED_EVENT,
  readStagedPolyhedra,
  scaleStagedPolyhedraCounts,
  type ObjectSetStageMode,
  type StagedPolyhedron,
} from './objectSelection';
import { MAX_PACKING_BODIES } from './packing/limits';
import {
  buildGeneratedConwayRenderData,
  type PolyhedronRenderData,
} from './polyhedronAdapter';
import {
  isSpaceFillingAssemblyRecipe,
  isStaticSpaceTilingRecipe,
} from './space-filling';
import { SurfaceRenderer, type SurfaceDisplayMode, type SurfaceRenderSettings } from './SurfaceRenderer';
import type { SurfaceKind } from './surfaceMath';
import { StudioHistory } from './studio-history';
import {
  getPaletteSwatches,
  paletteTextColor,
  POLYHEDRON_PALETTES,
  type PolyhedronPaletteMode,
} from './polyhedron-palette';

const DEFAULT_SETTINGS: SurfaceRenderSettings = {
  geometryMode: 'surface',
  polyhedronRecipe: 'C',
  tilingEnabled: false,
  tilingLayers: 1,
  surface: 'dini',
  pitch: 0.28,
  revolutions: 2,
  vMin: 0.16,
  vMax: 2.96,
  resolution: 56,
  meshLineQuality: 2,
  zoom: 1.88,
  stretchX: 1,
  stretchY: 1,
  stretchZ: 1,
  panX: 0,
  panY: 0,
  rotationX: -24,
  rotationY: 16,
  rotationZ: 0,
  wiggle: false,
  wiggleAmount: 0.55,
  wiggleSpeed: 0.72,
  tileShape: 'hdtv',
  material: 'solid',
  solidColor: '#cbd3dc',
  polyhedronColorMode: 'adjacency',
  polyhedronPalette: 'tibetan',
  vividPalette: false,
  polyhedronPaletteTintEnabled: false,
  polyhedronPaletteOverrides: {},
  polyhedronPaletteHueShifts: {},
  checkerSize: 8,
  checkerLight: '#e8c879',
  checkerDark: '#24535a',
  textureRepeat: 1,
  textureScale: 1,
  toroidalWrap: false,
  scatterDepthBoundary: 'bounce',
  overlap: false,
  overlapAmount: 0.35,
  branchDepth: 0,
  branchCount: 2,
  branchJoins: true,
  branchJoinStrength: 50,
  ambientIntensity: 1.5,
  keyIntensity: 3.2,
  fillIntensity: 1.6,
  keyColor: '#fff4df',
  fillColor: '#54cfc7',
  keyAzimuth: 120,
  keyElevation: 35,
  fogEnabled: false,
  fogColor: '#3a6274',
  fogDensity: 0.06,
  fogStartPercent: 0,
  fogEndPercent: 100,
  depthOfField: false,
  focusPosition: 50,
  focusBand: 0.7,
  blurStrength: 70,
  blurTone: 0,
  meshBrightness: 100,
  backgroundColor: '#eeeeee',
  backgroundMode: 'solid',
  backgroundCheckerSize: 8,
  backgroundCheckerLight: '#e8c879',
  backgroundCheckerDark: '#24535a',
  backgroundImageScale: 100,
  meshColor: '#000000',
  meshLineWidth: 5,
  displayMode: 'surface',
  netView: false,
  modelOpacity: 100,
  depthOpacityEnabled: false,
  nearOpacity: 20,
  farOpacity: 100,
  depthTintEnabled: false,
  nearTintColor: '#79cbe0',
  farTintColor: '#efbd75',
  depthTintStrength: 35,
  projection: 0,
  sceneCameraMode: 'auto',
  cameraTravel: 0,
  telephotoOptical: 0,
  theaterObjectScale: 100,
  theaterRoomEnabled: false,
  theaterImageRepeat: 1,
  theaterImageScale: 1,
  shadowsEnabled: false,
  shadowOpacity: 42,
  shadowStrength: 75,
  shadowSoftness: 10,
  surfaceRoughness: 62,
  surfaceMetalness: 12,
  reflectionStrength: 28,
  theaterWallMaterial: 'checker',
  theaterWallColor: '#3a4653',
  theaterWallOpacity: 100,
  theaterForcefieldOpacity: 4,
  theaterEdgeColor: '#111318',
  theaterEdgeWidth: 2,
  theaterEdgeOpacity: 50,
};

const EXPORT_WIDTH = 2048;
const PALETTE_LABELS: Record<PolyhedronPaletteMode, string> = {
  primaries: 'Primaries',
  'black-white': 'Black & white',
  organic: 'Organic',
  tibetan: 'Tibetan tapestry',
  'four-color': 'Four-color map',
};

function asErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong while rendering the surface.';
}

type ActivePointer = { x: number; y: number };
type SingleGesture = {
  kind: 'single';
  pointerId: number;
  startX: number;
  startY: number;
  width: number;
  height: number;
  mode: 'pan' | 'rotate';
  panX: number;
  panY: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  sceneBodyIndex: number | null;
  sceneCellOffset: { x: number; y: number; z: number };
  sceneSelectAll: boolean;
  sceneGroupSelected: boolean;
  sceneSelectedIndices: number[];
};
type MultiGesture = {
  kind: 'multi';
  pointerIds: [number, number];
  startDistance: number;
  startAngle: number;
  startCenterX: number;
  startCenterY: number;
  width: number;
  height: number;
  zoom: number;
  panX: number;
  panY: number;
  rotationZ: number;
  sceneBodyIndex: number | null;
  sceneCellOffset: { x: number; y: number; z: number };
  sceneStartScale: number;
  sceneStartRotation: { x: number; y: number; z: number; w: number } | null;
  sceneSelectAll: boolean;
  sceneGroupSelected: boolean;
  sceneSelectedIndices: number[];
  sceneStartGroupScalePercent: number;
  sceneStartOverallSize: number;
  theaterStartObjectScale: number;
  sceneLastAngle: number;
};
type Gesture = SingleGesture | MultiGesture;
type StudioSnapshot = {
  settings: SurfaceRenderSettings;
  chromeEnabled: boolean;
  chromeRestore: { surfaceRoughness: number; surfaceMetalness: number; reflectionStrength: number } | null;
  paused: boolean;
  interactionMode: 'pan' | 'rotate';
  imageTile: HTMLCanvasElement | null;
  backgroundImage: HTMLCanvasElement | null;
  hasTexture: boolean;
  hasBackgroundImage: boolean;
};

function studioSnapshotsEqual(left: StudioSnapshot, right: StudioSnapshot): boolean {
  return JSON.stringify({
    settings: left.settings,
    chromeEnabled: left.chromeEnabled,
    chromeRestore: left.chromeRestore,
    paused: left.paused,
    interactionMode: left.interactionMode,
    hasTexture: left.hasTexture,
    hasBackgroundImage: left.hasBackgroundImage,
  }) === JSON.stringify({
    settings: right.settings,
    chromeEnabled: right.chromeEnabled,
    chromeRestore: right.chromeRestore,
    paused: right.paused,
    interactionMode: right.interactionMode,
    hasTexture: right.hasTexture,
    hasBackgroundImage: right.hasBackgroundImage,
  })
    && left.imageTile === right.imageTile
    && left.backgroundImage === right.backgroundImage;
}

function wrapDegrees(value: number): number {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

function flatNetFitZoom(layout: PolyhedronNetLayout | null, tileShape: 'square' | 'hdtv'): number {
  if (!layout) return 0.94;
  const width = Math.max(1e-6, layout.bounds.maxX - layout.bounds.minX);
  const height = Math.max(1e-6, layout.bounds.maxY - layout.bounds.minY);
  const tileWidth = 5.2 * (tileShape === 'square' ? 1 : 16 / 9);
  return Math.max(0.25, Math.min(0.94, (5.2 * 0.92) / height, (tileWidth * 0.92) / width));
}

function getSceneDragViewSize(
  settings: SurfaceRenderSettings,
  width: number,
  height: number,
): { width: number; height: number } {
  const zoom = Math.max(0.25, Math.min(64, settings.zoom));
  const cameraMode = settings.sceneCameraMode ?? 'auto';
  const perspective = cameraMode === 'perspective'
    || (cameraMode === 'auto' && !settings.toroidalWrap);
  if (!perspective) {
    const viewHeight = SCENE_BASE_HEIGHT / zoom;
    return { width: viewHeight * width / Math.max(1, height), height: viewHeight };
  }
  const travel = Math.max(-100, Math.min(100, settings.cameraTravel));
  const cameraDistance = Math.max(3.5, 9 - travel * 0.055);
  const projection = Math.max(0, Math.min(4, settings.projection));
  const telephoto = Number.isFinite(settings.telephotoOptical) ? settings.telephotoOptical : 0;
  const fov = Math.max(8, Math.min(125, 52 + projection * 8 - telephoto * 2.1));
  const viewHeight = 2 * cameraDistance * Math.tan(fov * Math.PI / 360) / zoom;
  return { width: viewHeight * width / Math.max(1, height), height: viewHeight };
}

function keepScenePanOnScreen(
  panX: number,
  panY: number,
  settings: SurfaceRenderSettings,
  width: number,
  height: number,
): { panX: number; panY: number } {
  const view = getSceneDragViewSize(settings, width, height);
  // Limit scene panning to a small fraction of the visible frame so a finger
  // swipe cannot carry the whole room and collection out of view.
  return {
    panX: Math.max(-view.width * 0.12, Math.min(view.width * 0.12, panX)),
    panY: Math.max(-view.height * 0.12, Math.min(view.height * 0.12, panY)),
  };
}

async function decodeTextureImage(file: File): Promise<HTMLCanvasElement> {
  let source: CanvasImageSource & { width: number; height: number; close?: () => void };
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file);
    } catch {
      source = await decodeImageElement(file);
    }
  } else {
    source = await decodeImageElement(file);
  }

  const largestSide = Math.max(source.width, source.height);
  const scale = Math.min(1, 2048 / Math.max(1, largestSide));
  const image = document.createElement('canvas');
  image.width = Math.max(1, Math.round(source.width * scale));
  image.height = Math.max(1, Math.round(source.height * scale));
  const context = image.getContext('2d');
  if (!context) {
    source.close?.();
    throw new Error('This browser could not prepare the image texture.');
  }
  context.drawImage(source, 0, 0, image.width, image.height);
  source.close?.();
  return image;
}

async function decodeBackgroundImage(file: File): Promise<HTMLCanvasElement> {
  let source: CanvasImageSource & { width: number; height: number; close?: () => void };
  if (typeof createImageBitmap === 'function') {
    try {
      source = await createImageBitmap(file);
    } catch {
      source = await decodeImageElement(file);
    }
  } else {
    source = await decodeImageElement(file);
  }
  const largestSide = Math.max(source.width, source.height);
  const scale = Math.min(1, 2048 / Math.max(1, largestSide));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    source.close?.();
    throw new Error('This browser could not prepare the background image.');
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close?.();
  return canvas;
}

async function decodeImageElement(
  file: File,
): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('This image could not be opened.'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ToroidalSurfaceEditor() {
  const [settings, setSettings] = useState<SurfaceRenderSettings>(DEFAULT_SETTINGS);
  const [chromeEnabled, setChromeEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [interactionMode, setInteractionMode] = useState<'pan' | 'rotate'>('rotate');
  const [hasTexture, setHasTexture] = useState(false);
  const [hasBackgroundImage, setHasBackgroundImage] = useState(false);
  const [backgroundSettingsOpen, setBackgroundSettingsOpen] = useState(false);
  const [selectionHighlightsVisible, setSelectionHighlightsVisible] = useState(true);
  const [textureError, setTextureError] = useState<string | null>(null);
  const [backgroundError, setBackgroundError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [polyhedronSummary, setPolyhedronSummary] = useState<PolyhedronSummary | null>(null);
  const [polyhedronData, setPolyhedronData] = useState<PolyhedronRenderData | null>(null);
  const [operatorPreviewRecipe, setOperatorPreviewRecipe] = useState<string | null>(null);
  const operatorPreviewSource = useRef<PolyhedronRenderData | null>(null);
  const [sdfWorkshopOpen, setSdfWorkshopOpen] = useState(() => new URLSearchParams(window.location.search).get('sdfWorkshop') === '1');
  const sdfStageMeshes = useRef(new Map<string, PolyhedronRenderData>());
  const libraryStages = useRef(new Map<string, LibraryStageGroup>());
  const [libraryOpenRequest, setLibraryOpenRequest] = useState(0);
  const stageRecipeClock = useRef(0);
  const sdfLastRecipe = useRef('C');
  if (!settings.polyhedronRecipe.startsWith('sdf:')) sdfLastRecipe.current = settings.polyhedronRecipe;
  const [packingSource, setPackingSource] = useState<PolyhedronRenderData | null>(null);
  const [stagedSelection, setStagedSelection] = useState<StagedPolyhedron[]>(readStagedPolyhedra);
  const [polyhedronLoading, setPolyhedronLoading] = useState(false);
  const [polyhedronError, setPolyhedronError] = useState<string | null>(null);
  const [netLayout, setNetLayout] = useState<PolyhedronNetLayout | null>(null);
  const [netError, setNetError] = useState<string | null>(null);
  const [physicsActive, setPhysicsActive] = useState(false);
  const [physicsLoading, setPhysicsLoading] = useState(false);
  const [physicsError, setPhysicsError] = useState<string | null>(null);
  const [scatterAttractActive, setScatterAttractActive] = useState(false);
  const [scatterAttractPaused, setScatterAttractPaused] = useState(false);
  const [scatterAttractLoading, setScatterAttractLoading] = useState(false);
  const [scatterAttractCountUpdating, setScatterAttractCountUpdating] = useState(false);
  const [scatterAttractFrozen, setScatterAttractFrozen] = useState(false);
  const [scatterAttractAtObjectSet, setScatterAttractAtObjectSet] = useState(false);
  const [scatterAttractError, setScatterAttractError] = useState<string | null>(null);
  const [objectPickerOpenRequest, setObjectPickerOpenRequest] = useState(0);
  const [scatterGravityPercent, setScatterGravityPercent] = useState(0);
  const [scatterInteractionPercent, setScatterInteractionPercent] = useState(0);
  const [scatterBodyCountMultiplierPercent, setScatterBodyCountMultiplierPercent] = useState(100);
  const [collisionFootprintPercent, setCollisionFootprintPercent] = useState(100);
  const [bodySizeSettings, setBodySizeSettings] = useState<BodySizeSettings>({
    overallPercent: 100, variationPercent: 0, minimumPercent: 70, maximumPercent: 130, seed: 1,
  });
  const [thrustPercent, setThrustPercent] = useState(0);
  const [thrustActive, setThrustActive] = useState(false);
  const [expansionPercent, setExpansionPercent] = useState(100);
  const [fullView, setFullView] = useState(false);
  const [cubeFspOpen, setCubeFspOpen] = useState(
    () => new URLSearchParams(window.location.search).get('workspace') === 'cube-fsp',
  );
  const [cubeFspLayer, setCubeFspLayer] = useState<{
    candidate: CubeFspCandidate | null;
    photo: HTMLCanvasElement | null;
    viewMode: 'face' | 'inspect' | 'negative';
    exploded: number;
  }>({ candidate: null, photo: null, viewMode: 'face', exploded: 0 });
  const cubeViewMemoryRef = useRef<Partial<Record<'face' | 'inspect' | 'negative' | 'studio',
    Pick<SurfaceRenderSettings, 'sceneCameraMode' | 'rotationX' | 'rotationY' | 'rotationZ'
      | 'panX' | 'panY' | 'zoom' | 'cameraTravel' | 'projection' | 'telephotoOptical'>>>>({});
  const previousCubeViewRef = useRef<'face' | 'inspect' | 'negative' | 'studio'>('studio');
  const [selectedSceneBody, setSelectedSceneBody] = useState<{
    index: number;
    label: string;
    sizeFactor: number;
  } | null>(null);
  const [selectedSceneBodyIndices, setSelectedSceneBodyIndices] = useState<number[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedGroupSizePercent, setSelectedGroupSizePercent] = useState(100);
  const [scatterTransformMode, setScatterTransformMode] = useState<'move' | 'rotate'>('move');
  const [sceneSelectAll, setSceneSelectAll] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [paletteEditorOpen, setPaletteEditorOpen] = useState(false);
  const [, setStudioHistoryVersion] = useState(0);
  const outputRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cubeFspOpenRef = useRef(cubeFspOpen);
  const studioHistoryRef = useRef<StudioHistory<StudioSnapshot> | null>(null);
  const pendingStudioSnapshotRef = useRef<StudioSnapshot | null>(null);
  const studioHistoryTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backgroundFileInputRef = useRef<HTMLInputElement>(null);
  const rendererRef = useRef<SurfaceRenderer | null>(null);
  const selectedSceneBodyRef = useRef(selectedSceneBody);
  const selectedSceneBodyIndicesRef = useRef(selectedSceneBodyIndices);
  const liveCountReconcileTimerRef = useRef<number | null>(null);
  const liveCountReconcileGenerationRef = useRef(0);
  const liveCountReconcileBusyRef = useRef(false);
  const liveCountReconcileRequestRef = useRef<{
    selection: StagedPolyhedron[];
    sizeFactors: number[];
  } | null>(null);
  const multiSelectModeRef = useRef(multiSelectMode);
  const selectedGroupSizePercentRef = useRef(selectedGroupSizePercent);
  const sceneSelectAllRef = useRef(sceneSelectAll);
  const selectedSceneCellOffsetRef = useRef({ x: 0, y: 0, z: 0 });
  const polyhedronDataRef = useRef<PolyhedronRenderData | null>(null);
  const packingStretch = useMemo(() => ({
    x: settings.stretchX, y: settings.stretchY, z: settings.stretchZ,
  }), [settings.stretchX, settings.stretchY, settings.stretchZ]);
  const bodySizeFactors = useMemo(
    () => makeBodySizeFactors(stagedSelection, bodySizeSettings),
    [stagedSelection, bodySizeSettings],
  );
  const scatterSourceSelection = useMemo(
    () => stagedSelection.length
      ? stagedSelection
      : [{
        recipe: settings.polyhedronRecipe,
        label: polyhedronSummary?.name ?? settings.polyhedronRecipe,
        count: 1,
      }],
    [stagedSelection, settings.polyhedronRecipe, polyhedronSummary?.name],
  );
  const scatterSelection = useMemo(
    () => scaleStagedPolyhedraCounts(scatterSourceSelection, scatterBodyCountMultiplierPercent, MAX_PACKING_BODIES),
    [scatterSourceSelection, scatterBodyCountMultiplierPercent],
  );
  const scatterBodySizeFactors = useMemo(
    () => makeBodySizeFactors(scatterSelection, bodySizeSettings),
    [scatterSelection, bodySizeSettings],
  );
  const publishAssemblyData = useCallback((data: PolyhedronRenderData) => {
    polyhedronDataRef.current = data;
    setPolyhedronData(data);
    rendererRef.current?.setPolyhedronData(data);
    setPolyhedronSummary({
      name: data.name, vertexCount: data.vertexCount, edgeCount: data.edgeCount,
      faceCount: data.faceCount, cellCount: data.cellCount, isCellAssembly: data.isCellAssembly,
      tilingLayerCounts: data.tilingLayerCounts,
    });
  }, []);
  const packing = usePacking(packingSource, publishAssemblyData);
  const multiPacking = useMultiPacking(stagedSelection, packingSource, packingStretch, bodySizeFactors, publishAssemblyData);
  useEffect(() => {
    const syncSelection = (event?: Event) => {
      const detail = (event as CustomEvent<StagedPolyhedron[]> | undefined)?.detail;
      setStagedSelection(Array.isArray(detail) ? detail : readStagedPolyhedra());
      if (event) setScatterBodyCountMultiplierPercent(100);
    };
    window.addEventListener(OBJECT_SELECTION_CHANGED_EVENT, syncSelection);
    return () => window.removeEventListener(OBJECT_SELECTION_CHANGED_EVENT, syncSelection);
  }, []);
  const settingsRef = useRef(settings);
  const pausedRef = useRef(paused);
  const chromeEnabledRef = useRef(chromeEnabled);
  const hasTextureRef = useRef(hasTexture);
  const hasBackgroundImageRef = useRef(hasBackgroundImage);
  const interactionModeRef = useRef(interactionMode);
  const elapsedRef = useRef(0);
  const imageTileRef = useRef<HTMLCanvasElement | null>(null);
  const backgroundImageRef = useRef<HTMLCanvasElement | null>(null);
  const activePointersRef = useRef(new Map<number, ActivePointer>());
  const gestureRef = useRef<Gesture | null>(null);
  const chromeRestoreRef = useRef<{
    surfaceRoughness: number;
    surfaceMetalness: number;
    reflectionStrength: number;
  } | null>(null);

  if (!studioHistoryRef.current) {
    studioHistoryRef.current = new StudioHistory(studioSnapshotsEqual, 10);
  }
  settingsRef.current = settings;
  pausedRef.current = paused;
  chromeEnabledRef.current = chromeEnabled;
  hasTextureRef.current = hasTexture;
  hasBackgroundImageRef.current = hasBackgroundImage;
  interactionModeRef.current = interactionMode;
  selectedSceneBodyRef.current = selectedSceneBody;
  selectedSceneBodyIndicesRef.current = selectedSceneBodyIndices;
  multiSelectModeRef.current = multiSelectMode;
  selectedGroupSizePercentRef.current = selectedGroupSizePercent;
  sceneSelectAllRef.current = sceneSelectAll;

  const captureStudioSnapshot = (): StudioSnapshot => ({
    settings: { ...settingsRef.current },
    chromeEnabled: chromeEnabledRef.current,
    chromeRestore: chromeRestoreRef.current ? { ...chromeRestoreRef.current } : null,
    paused: pausedRef.current,
    interactionMode: interactionModeRef.current,
    imageTile: imageTileRef.current,
    backgroundImage: backgroundImageRef.current,
    hasTexture: hasTextureRef.current,
    hasBackgroundImage: hasBackgroundImageRef.current,
  });

  const finishStudioTransaction = () => {
    if (studioHistoryTimerRef.current !== null) {
      window.clearTimeout(studioHistoryTimerRef.current);
      studioHistoryTimerRef.current = null;
    }
    const before = pendingStudioSnapshotRef.current;
    pendingStudioSnapshotRef.current = null;
    if (!before) return;
    studioHistoryRef.current?.commit(before, captureStudioSnapshot());
    setStudioHistoryVersion(version => version + 1);
  };

  const beginStudioTransaction = () => {
    if (!pendingStudioSnapshotRef.current) {
      pendingStudioSnapshotRef.current = captureStudioSnapshot();
    }
  };

  const scheduleStudioTransaction = (delay = 350) => {
    beginStudioTransaction();
    if (studioHistoryTimerRef.current !== null) {
      window.clearTimeout(studioHistoryTimerRef.current);
    }
    studioHistoryTimerRef.current = window.setTimeout(finishStudioTransaction, delay);
  };

  const isContinuousEditTarget = (target: EventTarget | null) => (
    target instanceof HTMLInputElement
      ? target.type === 'range' || target.type === 'text'
      : target instanceof HTMLTextAreaElement
  );

  const ignoreHistoryTarget = (target: EventTarget | null) => (
    target instanceof Element
    && (Boolean(target.closest('[data-studio-history-action]')) || Boolean(target.closest('input[type="file"]')))
  );

  const handleUndo = () => {
    finishStudioTransaction();
    const previous = studioHistoryRef.current?.undo(captureStudioSnapshot());
    if (!previous) return;
    applyStudioSnapshot(previous);
  };

  const handleRedo = () => {
    finishStudioTransaction();
    const next = studioHistoryRef.current?.redo(captureStudioSnapshot());
    if (!next) return;
    applyStudioSnapshot(next);
  };

  const applyStudioSnapshot = (snapshot: StudioSnapshot) => {
    setOperatorPreviewRecipe(null);
    operatorPreviewSource.current = null;
    rendererRef.current?.stopPhysics();
    rendererRef.current?.stopScatterAttract();
    setPhysicsActive(false);
    setScatterAttractActive(false);
    setThrustActive(false);
    setScatterAttractFrozen(false);
    setScatterAttractPaused(false);
    setPhysicsError(null);
    settingsRef.current = { ...snapshot.settings };
    setSettings({ ...snapshot.settings });
    pausedRef.current = snapshot.paused;
    setPaused(snapshot.paused);
    interactionModeRef.current = snapshot.interactionMode;
    setInteractionMode(snapshot.interactionMode);
    chromeEnabledRef.current = snapshot.chromeEnabled;
    setChromeEnabled(snapshot.chromeEnabled);
    chromeRestoreRef.current = snapshot.chromeRestore ? { ...snapshot.chromeRestore } : null;
    imageTileRef.current = snapshot.imageTile;
    backgroundImageRef.current = snapshot.backgroundImage;
    hasTextureRef.current = snapshot.hasTexture;
    hasBackgroundImageRef.current = snapshot.hasBackgroundImage;
    rendererRef.current?.setImageTile(snapshot.imageTile);
    rendererRef.current?.setBackgroundImage(snapshot.backgroundImage);
    setHasTexture(snapshot.hasTexture);
    setHasBackgroundImage(snapshot.hasBackgroundImage);
    setTextureError(null);
    setBackgroundError(null);
    setNetLayout(null);
    setNetError(null);
    setStudioHistoryVersion(version => version + 1);
  };

  const setField = useCallback(<K extends keyof SurfaceRenderSettings>(
    key: K,
    value: SurfaceRenderSettings[K],
  ) => {
    setSettings(current => ({ ...current, [key]: value }));
  }, []);

  const handleToroidalWrapChange = useCallback((value: boolean) => {
    setSettings(current => ({
      ...current,
      toroidalWrap: value,
      theaterRoomEnabled: false,
    }));
  }, []);

  const updatePaletteSwatch = (index: number, color: string) => {
    const palette = settings.polyhedronPalette;
    const baseColors = (
      settings.polyhedronPaletteOverrides[palette] ?? POLYHEDRON_PALETTES[palette]
    ).slice();
    baseColors[index] = color;
    setField('polyhedronPaletteOverrides', {
      ...settings.polyhedronPaletteOverrides,
      [palette]: baseColors,
    });
  };

  const updatePaletteHueShift = (value: number) => {
    const palette = settings.polyhedronPalette;
    setField('polyhedronPaletteHueShifts', {
      ...settings.polyhedronPaletteHueShifts,
      [palette]: value,
    });
  };

  const resetCurrentPalette = () => {
    const palette = settings.polyhedronPalette;
    const overrides = { ...settings.polyhedronPaletteOverrides };
    const shifts = { ...settings.polyhedronPaletteHueShifts };
    delete overrides[palette];
    delete shifts[palette];
    setField('polyhedronPaletteOverrides', overrides);
    setField('polyhedronPaletteHueShifts', shifts);
  };

  const paletteBaseColors = (
    settings.polyhedronPaletteOverrides[settings.polyhedronPalette]
    ?? POLYHEDRON_PALETTES[settings.polyhedronPalette]
  );
  const paletteHueShift = settings.polyhedronPaletteHueShifts[settings.polyhedronPalette] ?? 0;
  const palettePreviewColors = getPaletteSwatches(
    settings.polyhedronPalette,
    settings.polyhedronPaletteOverrides[settings.polyhedronPalette],
    paletteHueShift,
    settings.vividPalette,
  );

  const handleNetLayoutChange = useCallback((layout: PolyhedronNetLayout | null, error: string | null) => {
    setNetLayout(layout);
    setNetError(error);
    if (layout && settingsRef.current.netView) {
      setSettings(current => ({
        ...current,
        zoom: flatNetFitZoom(layout, current.tileShape),
        panX: 0,
        panY: 0,
      }));
    }
  }, []);

  const canUndoStudio = studioHistoryRef.current?.canUndo ?? false;
  const canRedoStudio = studioHistoryRef.current?.canRedo ?? false;

  const handleChromeToggle = useCallback(() => {
    if (!chromeEnabled) {
      chromeRestoreRef.current = {
        surfaceRoughness: settings.surfaceRoughness,
        surfaceMetalness: settings.surfaceMetalness,
        reflectionStrength: settings.reflectionStrength,
      };
      setSettings(current => ({
        ...current,
        material: 'solid',
        surfaceRoughness: 4,
        surfaceMetalness: 100,
        reflectionStrength: 100,
      }));
      setChromeEnabled(true);
      return;
    }

    const restore = chromeRestoreRef.current;
    setSettings(current => ({
      ...current,
      material: 'solid',
      surfaceRoughness: restore?.surfaceRoughness ?? DEFAULT_SETTINGS.surfaceRoughness,
      surfaceMetalness: restore?.surfaceMetalness ?? DEFAULT_SETTINGS.surfaceMetalness,
      reflectionStrength: restore?.reflectionStrength ?? DEFAULT_SETTINGS.reflectionStrength,
    }));
    chromeRestoreRef.current = null;
    setChromeEnabled(false);
  }, [
    chromeEnabled,
    settings.surfaceRoughness,
    settings.surfaceMetalness,
    settings.reflectionStrength,
  ]);

  const handleMaterialChange = useCallback((value: 'checker' | 'image' | 'solid') => {
    const restore = chromeEnabled ? chromeRestoreRef.current : null;
    setSettings(current => ({
      ...current,
      material: value,
      ...(restore ?? {}),
    }));
    if (chromeEnabled) {
      chromeRestoreRef.current = null;
      setChromeEnabled(false);
    }
  }, [chromeEnabled]);

  const handleObjectFillChange = (value: 'checker' | 'image' | 'solid') => {
    if (value === 'image') {
      handleMaterialChange('image');
      handleUploadTexture();
      return;
    }
    handleMaterialChange(value);
  };

  const handleBackgroundModeChange = (value: SurfaceRenderSettings['backgroundMode']) => {
    if (value === 'image') {
      setField('backgroundMode', value);
      if (backgroundImageRef.current) setField('theaterWallMaterial', 'image');
      handleUploadBackground();
      return;
    }
    setField('backgroundMode', value);
  };

  useEffect(() => {
    const output = outputRef.current;
    if (!output) return;

    let renderer: SurfaceRenderer;
    try {
      renderer = new SurfaceRenderer(settingsRef.current);
      rendererRef.current = renderer;
      if (polyhedronDataRef.current) renderer.setPolyhedronData(polyhedronDataRef.current);
      if (imageTileRef.current) renderer.setImageTile(imageTileRef.current);
      if (backgroundImageRef.current) renderer.setBackgroundImage(backgroundImageRef.current);
      renderer.setCubeFspLayer(
        cubeFspLayer.candidate,
        cubeFspLayer.photo,
        cubeFspLayer.viewMode,
        cubeFspLayer.exploded,
      );
    } catch (error) {
      setRenderError(`3D rendering is unavailable in this browser: ${asErrorMessage(error)}`);
      return;
    }

    let frameId = 0;
    let previousTime = 0;
    let lastRenderTime = 0;
    const renderFrame = (now: number) => {
      frameId = window.requestAnimationFrame(renderFrame);
      const currentSettings = settingsRef.current;
      if (currentSettings.geometryMode === 'polyhedron' && currentSettings.netView) return;
      const hasPostEffect = (currentSettings.depthOfField && currentSettings.blurStrength > 0)
        || currentSettings.projection > 3;
      const heavyEffects = currentSettings.shadowsEnabled
        && currentSettings.depthOfField
        && currentSettings.blurStrength > 150
        && currentSettings.projection > 3;
      const effectInterval = heavyEffects
        ? 160
        : currentSettings.shadowsEnabled || hasPostEffect
          ? 56
          : 32;
      if (now - lastRenderTime < effectInterval) return;
      if (previousTime > 0 && !pausedRef.current) {
        elapsedRef.current += Math.min(0.1, (now - previousTime) / 1000);
      }
      previousTime = now;
      lastRenderTime = now;

      const rect = output.getBoundingClientRect();
       const tileAspect = cubeFspOpenRef.current || currentSettings.tileShape === 'square' ? 1 : 16 / 9;
      const aspect = tileAspect;
      const displayPixelRatio = Math.min(2, window.devicePixelRatio || 1);
      const meshQualityScale = currentSettings.displayMode === 'surface'
        ? 1
        : 1 + (Math.max(1, Math.min(4, currentSettings.meshLineQuality)) - 1) * 0.12;
      const width = Math.max(
        320,
        Math.min(
          1600,
          Math.round((rect.width || 720) * displayPixelRatio * meshQualityScale),
        ),
      );
      const height = Math.max(180, Math.round(width / aspect));
      try {
        renderer.renderTo(output, width, height, elapsedRef.current);
        setRenderError(null);
      } catch (error) {
        setRenderError(`The surface could not be rendered: ${asErrorMessage(error)}`);
      }
    };
    frameId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(frameId);
      renderer.dispose();
      if (rendererRef.current === renderer) rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.configure(settings);
  }, [settings]);

  useEffect(() => {
    cubeFspOpenRef.current = cubeFspOpen;
    rendererRef.current?.setCubeFspLayer(
      cubeFspOpen ? cubeFspLayer.candidate : null,
      cubeFspLayer.photo,
      cubeFspLayer.viewMode,
      cubeFspLayer.exploded,
    );
  }, [cubeFspOpen, cubeFspLayer]);

  const handleCubeFspLayerChange = useCallback((
    candidate: CubeFspCandidate | null,
    photo: HTMLCanvasElement | null,
    viewMode: 'face' | 'inspect' | 'negative',
    exploded: number,
  ) => {
    setCubeFspLayer({ candidate, photo, viewMode, exploded });
  }, []);

  const handleFaceOnReset = useCallback((previousView: 'face' | 'inspect' | 'negative') => {
    const current = settingsRef.current;
    cubeViewMemoryRef.current[previousView] = {
      sceneCameraMode: current.sceneCameraMode,
      rotationX: current.rotationX,
      rotationY: current.rotationY,
      rotationZ: current.rotationZ,
      panX: current.panX,
      panY: current.panY,
      zoom: current.zoom,
      cameraTravel: current.cameraTravel,
      projection: current.projection,
      telephotoOptical: current.telephotoOptical,
    };
    const faceView = {
      sceneCameraMode: 'perspective' as const,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      panX: 0,
      panY: 0,
      zoom: 1,
      cameraTravel: 0,
      projection: 0,
      telephotoOptical: 0,
    };
    cubeViewMemoryRef.current.face = faceView;
    previousCubeViewRef.current = 'face';
    setSettings(value => ({ ...value, ...faceView, netView: false }));
  }, []);

  useEffect(() => {
    const nextView = cubeFspOpen ? cubeFspLayer.viewMode : 'studio';
    const previousView = previousCubeViewRef.current;
    if (nextView === previousView) return;
    const current = settingsRef.current;
    const { sceneCameraMode, rotationX, rotationY, rotationZ, panX, panY, zoom,
      cameraTravel, projection, telephotoOptical } = current;
    cubeViewMemoryRef.current[previousView] = {
      sceneCameraMode, rotationX, rotationY, rotationZ, panX, panY, zoom,
      cameraTravel, projection, telephotoOptical,
    };
    const restored = cubeViewMemoryRef.current[nextView] ?? {
      sceneCameraMode: nextView === 'inspect' ? 'isometric' as const : 'perspective' as const,
      rotationX: 0, rotationY: 0, rotationZ: 0, panX: 0, panY: 0, zoom: 1,
      cameraTravel: 0, projection: 0, telephotoOptical: 0,
    };
    previousCubeViewRef.current = nextView;
    setSettings(value => ({ ...value, ...restored, netView: false }));
  }, [cubeFspOpen, cubeFspLayer.viewMode]);

  useEffect(() => {
    rendererRef.current?.setScatterAttractBodyScales(bodySizeFactors);
  }, [bodySizeFactors]);

  useEffect(() => {
    rendererRef.current?.setScatterCollisionFootprintPercent(collisionFootprintPercent);
  }, [collisionFootprintPercent]);

  useEffect(() => {
    rendererRef.current?.setScatterSelectionHighlightsVisible(selectionHighlightsVisible);
  }, [selectionHighlightsVisible]);

  useEffect(() => {
    const hasLiveScene = scatterAttractActive || (scatterAttractFrozen && !scatterAttractAtObjectSet);
    if (hasLiveScene) return;
    liveCountReconcileGenerationRef.current++;
    liveCountReconcileRequestRef.current = null;
    if (liveCountReconcileTimerRef.current !== null) {
      window.clearTimeout(liveCountReconcileTimerRef.current);
      liveCountReconcileTimerRef.current = null;
    }
    setScatterAttractCountUpdating(false);
  }, [scatterAttractActive, scatterAttractFrozen, scatterAttractAtObjectSet]);

  useEffect(() => () => {
    if (liveCountReconcileTimerRef.current !== null) {
      window.clearTimeout(liveCountReconcileTimerRef.current);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && fullView) setFullView(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fullView]);

  useEffect(() => {
    if (settings.geometryMode !== 'polyhedron') {
      setPackingSource(null);
      setPolyhedronLoading(false);
      setPolyhedronError(null);
      setPolyhedronData(null);
      setPolyhedronSummary(null);
      return;
    }

    let cancelled = false;
    setPackingSource(null);
    setPolyhedronLoading(true);
    setPolyhedronError(null);
    import('./polyhedronAdapter')
      .then(({ buildPolyhedronRenderData }) => {
        if (cancelled) return;
        const activeRecipe = operatorPreviewRecipe ?? settings.polyhedronRecipe;
        const generated = operatorPreviewRecipe?.match(/^(.*?)(sdf:\d+)$/);
        const generatedSource = generated ? sdfStageMeshes.current.get(generated[2]) : null;
        const data = generated && generatedSource
          ? buildGeneratedConwayRenderData(generatedSource, generated[1], activeRecipe)
          : sdfStageMeshes.current.get(activeRecipe) ?? buildPolyhedronRenderData(activeRecipe, {
          tileIn3D: settings.tilingEnabled,
          tilingLayers: settings.tilingLayers,
        });
        if (cancelled) return;
        setPackingSource(data);
        polyhedronDataRef.current = data;
        setPolyhedronData(data);
        rendererRef.current?.setPolyhedronData(data);
        setPolyhedronSummary({
          name: data.name,
          vertexCount: data.vertexCount,
          edgeCount: data.edgeCount,
          faceCount: data.faceCount,
          cellCount: data.cellCount,
          isCellAssembly: data.isCellAssembly,
          tilingLayerCounts: data.tilingLayerCounts,
        });
      })
      .catch(error => {
        if (!cancelled) {
          polyhedronDataRef.current = null;
          setPolyhedronData(null);
          setPolyhedronSummary(null);
          setPolyhedronError(`Could not build that solid: ${asErrorMessage(error)}`);
        }
      })
      .finally(() => {
        if (!cancelled) setPolyhedronLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    settings.geometryMode,
    settings.polyhedronRecipe,
    operatorPreviewRecipe,
    settings.tilingEnabled,
    settings.tilingLayers,
  ]);

  const handleSurfaceChange = (surface: SurfaceKind) => {
    const domain = surface === 'dini'
      ? { vMin: 0.16, vMax: 2.96 }
      : surface === 'pseudosphere'
        ? { vMin: 0.04, vMax: 4.2 }
        : { vMin: 0, vMax: Math.PI * 2 };
    setSettings(current => ({ ...current, surface, ...domain }));
  };

  const handleVMinChange = (value: number) => {
    setSettings(current => ({
      ...current,
      vMin: value,
      vMax: Math.max(current.vMax, value + 0.1),
    }));
  };

  const handleVMaxChange = (value: number) => {
    setSettings(current => ({
      ...current,
      vMax: Math.max(value, current.vMin + 0.1),
    }));
  };

  const handleUploadTexture = () => {
    setTextureError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    beginStudioTransaction();
    if (studioHistoryTimerRef.current !== null) {
      window.clearTimeout(studioHistoryTimerRef.current);
      studioHistoryTimerRef.current = null;
    }
    setTextureError(null);
    try {
      const image = await decodeTextureImage(file);
      imageTileRef.current = image;
      rendererRef.current?.setImageTile(image);
      hasTextureRef.current = true;
      setHasTexture(true);
      handleMaterialChange('image');
      scheduleStudioTransaction();
    } catch (error) {
      setTextureError(asErrorMessage(error));
      scheduleStudioTransaction();
    }
  };

  const handleClearTexture = () => {
    imageTileRef.current = null;
    rendererRef.current?.setImageTile(null);
    hasTextureRef.current = false;
    setHasTexture(false);
    handleMaterialChange('checker');
  };

  const handleUploadBackground = () => {
    setBackgroundError(null);
    backgroundFileInputRef.current?.click();
  };

  const handleBackgroundFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    beginStudioTransaction();
    if (studioHistoryTimerRef.current !== null) {
      window.clearTimeout(studioHistoryTimerRef.current);
      studioHistoryTimerRef.current = null;
    }
    setBackgroundError(null);
    try {
      const image = await decodeBackgroundImage(file);
      backgroundImageRef.current = image;
      rendererRef.current?.setBackgroundImage(image);
      hasBackgroundImageRef.current = true;
      setHasBackgroundImage(true);
      setField('backgroundMode', 'image');
      setField('backgroundImageScale', 100);
      setField('theaterWallMaterial', 'image');
      setField('theaterWallOpacity', 100);
      scheduleStudioTransaction();
    } catch (error) {
      setBackgroundError(asErrorMessage(error));
      scheduleStudioTransaction();
    }
  };

  const handleClearBackground = () => {
    backgroundImageRef.current = null;
    rendererRef.current?.setBackgroundImage(null);
    hasBackgroundImageRef.current = false;
    setHasBackgroundImage(false);
    setBackgroundError(null);
    setField('backgroundMode', 'solid');
    if (settingsRef.current.theaterWallMaterial === 'image') {
      setField('theaterWallMaterial', 'checker');
    }
  };

  const handleIsometricView = () => {
    setSettings(current => ({
      ...current,
      projection: 0,
      rotationX: 35.264,
      rotationY: 45,
      rotationZ: 0,
    }));
  };

  const handleReset = () => {
    rendererRef.current?.stopPhysics();
    rendererRef.current?.stopScatterAttract();
    setPhysicsActive(false);
    setScatterAttractActive(false);
    setThrustActive(false);
    setScatterAttractFrozen(false);
    setScatterAttractPaused(false);
    setPhysicsError(null);
    interactionModeRef.current = 'rotate';
    setInteractionMode('rotate');
    setSettings(current => ({
      ...DEFAULT_SETTINGS,
      surface: current.surface,
      material: hasTexture ? current.material : DEFAULT_SETTINGS.material,
      overlap: current.overlap,
    }));
    setNetLayout(null);
    setNetError(null);
    setPaused(false);
    setChromeEnabled(false);
    chromeRestoreRef.current = null;
    elapsedRef.current = 0;
    setExportMessage(null);
  };

  const handleExport = async () => {
    const renderer = rendererRef.current;
    if (!renderer || exporting) return;
    setExporting(true);
    setExportMessage(null);
    try {
      const aspect = cubeFspOpen || settings.tileShape === 'square' ? 1 : 16 / 9;
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = EXPORT_WIDTH;
      exportCanvas.height = Math.round(EXPORT_WIDTH / aspect);
      const exportNet = !cubeFspOpen && settings.geometryMode === 'polyhedron' && settings.netView;
      if (exportNet) {
        if (!netLayout) throw new Error(netError ?? 'The flat net is still being prepared.');
        drawPolyhedronNet(
          exportCanvas,
          netLayout,
          settings,
          imageTileRef.current,
          backgroundImageRef.current,
          polyhedronData,
        );
      } else {
        renderer.renderTo(
          exportCanvas,
          EXPORT_WIDTH,
          Math.round(EXPORT_WIDTH / aspect),
          elapsedRef.current,
        );
      }
      const result = await saveCanvasAs(
        exportCanvas,
        exportNet ? 'Polyhedron Flat Net' : 'Graham Bell',
        `${exportNet ? 'polyhedron-flat-net' : 'graham-bell'}-${Date.now()}.jpg`,
        'image/jpeg',
        0.94,
      );
      setExportMessage(result.outcome === 'failed' ? 'Export failed. Try again.' : exportNet ? 'Flat net exported.' : 'Tile exported.');
    } catch (error) {
      setExportMessage(`Export failed: ${asErrorMessage(error)}`);
    } finally {
      setExporting(false);
    }
  };

  const makeGesture = (): Gesture | null => {
    const entries = Array.from(activePointersRef.current.entries());
    const stage = stageRef.current;
    if (!stage || entries.length === 0) return null;
    const rect = stage.getBoundingClientRect();
    const current = settingsRef.current;
    const selectedIndex = rendererRef.current?.getSelectedScatterBodyIndex() ?? null;
    const selectedIndices = rendererRef.current?.getSelectedScatterBodyIndices() ?? [];
    const sceneGroupSelected = sceneSelectAllRef.current || selectedIndices.length > 1;
    const selectedInfo = selectedIndex === null
      ? null
      : rendererRef.current?.getScatterBodyInfo(selectedIndex) ?? null;
    if (entries.length === 1) {
      const [pointerId, point] = entries[0];
      return {
        kind: 'single',
        pointerId,
        startX: point.x,
        startY: point.y,
        width: rect.width,
        height: rect.height,
        mode: interactionModeRef.current,
        panX: current.panX,
        panY: current.panY,
        rotationX: current.rotationX,
        rotationY: current.rotationY,
        rotationZ: current.rotationZ,
        sceneBodyIndex: selectedIndex,
        sceneCellOffset: { ...selectedSceneCellOffsetRef.current },
        sceneSelectAll: sceneSelectAllRef.current,
        sceneGroupSelected,
        sceneSelectedIndices: selectedIndices,
      };
    }
    const [[firstId, first], [secondId, second]] = entries;
    return {
      kind: 'multi',
      pointerIds: [firstId, secondId],
      startDistance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      startAngle: Math.atan2(second.y - first.y, second.x - first.x),
      startCenterX: (first.x + second.x) / 2,
      startCenterY: (first.y + second.y) / 2,
      width: rect.width,
      height: rect.height,
      zoom: current.zoom,
      panX: current.panX,
      panY: current.panY,
      rotationZ: current.rotationZ,
      sceneBodyIndex: selectedIndex,
      sceneCellOffset: { ...selectedSceneCellOffsetRef.current },
      sceneStartScale: selectedInfo?.sizeFactor ?? 1,
      sceneStartRotation: selectedIndex === null
        ? null
        : rendererRef.current?.getScatterBodyRotation(selectedIndex) ?? null,
      sceneSelectAll: sceneSelectAllRef.current,
      sceneGroupSelected,
      sceneSelectedIndices: selectedIndices,
      sceneStartGroupScalePercent: selectedGroupSizePercentRef.current,
      sceneStartOverallSize: bodySizeSettings.overallPercent,
      theaterStartObjectScale: current.theaterObjectScale,
      sceneLastAngle: Math.atan2(second.y - first.y, second.x - first.x),
    };
  };

  const syncSelectedSceneBodies = useCallback((indices: number[], labelHint?: string) => {
    const renderer = rendererRef.current;
    const normalized = Array.from(new Set(indices)).filter(index => Number.isInteger(index) && index >= 0);
    renderer?.selectScatterBodies(normalized);
    selectedSceneBodyIndicesRef.current = normalized;
    setSelectedSceneBodyIndices(normalized);
    selectedGroupSizePercentRef.current = 100;
    setSelectedGroupSizePercent(100);
    if (normalized.length !== 1) {
      selectedSceneBodyRef.current = null;
      setSelectedSceneBody(null);
      return;
    }
    const index = normalized[0];
    const info = renderer?.getScatterBodyInfo(index);
    const next = info
      ? { index, label: `${labelHint ?? info.label} · object ${index + 1}`, sizeFactor: info.sizeFactor }
      : null;
    selectedSceneBodyRef.current = next;
    setSelectedSceneBody(next);
  }, []);

  const beginSceneBodyDragAt = (index: number, x: number, y: number) => {
    const canvas = outputRef.current;
    if (!canvas) return;
    rendererRef.current?.beginScatterBodyDrag(
      index,
      selectedSceneCellOffsetRef.current,
      x,
      y,
      canvas.getBoundingClientRect(),
    );
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType !== 'touch') return;
    const sceneInteraction = !cubeFspOpen && (scatterAttractActive || scatterAttractFrozen);
    const hadPointer = activePointersRef.current.size > 0;
    const renderer = rendererRef.current;
    const selectAll = sceneSelectAllRef.current;
    const multiSelecting = multiSelectModeRef.current;
    let sceneHit: ReturnType<SurfaceRenderer['pickScatterBody']> = null;
    if (sceneInteraction && !hadPointer) {
      const canvas = outputRef.current;
      sceneHit = !selectAll && canvas
        ? renderer?.pickScatterBody(event.clientX, event.clientY, canvas.getBoundingClientRect()) ?? null
        : null;
      if (selectAll) {
        renderer?.selectAllScatterBodies(true);
        selectedSceneBodyRef.current = null;
        setSelectedSceneBody(null);
      } else if (multiSelecting) {
        if (sceneHit) {
          const nextIndices = renderer?.toggleScatterBodySelection(sceneHit.index) ?? [];
          syncSelectedSceneBodies(nextIndices);
        }
      } else {
        const existingSelection = renderer?.getSelectedScatterBodyIndices() ?? [];
        const clickedSelectedMember = sceneHit !== null
          && existingSelection.length > 1
          && existingSelection.includes(sceneHit.index);
        if (!clickedSelectedMember) {
          selectedSceneCellOffsetRef.current = sceneHit?.cellOffset ?? { x: 0, y: 0, z: 0 };
          syncSelectedSceneBodies(sceneHit ? [sceneHit.index] : []);
        }
      }
    } else if (sceneInteraction && hadPointer) {
      renderer?.endScatterBodyDrag();
    }
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is not available in every embedded browser.
    }
    gestureRef.current = multiSelecting ? null : makeGesture();
    if (sceneInteraction && !multiSelecting && !hadPointer && interactionModeRef.current === 'pan') {
      const canvasRect = outputRef.current?.getBoundingClientRect();
      const selectedIndices = renderer?.getSelectedScatterBodyIndices() ?? [];
      const groupSelected = selectAll || selectedIndices.length > 1;
      if (canvasRect && groupSelected) {
        renderer?.beginScatterGroupDrag(event.clientX, event.clientY, canvasRect, selectedIndices);
      } else if (sceneHit) {
        beginSceneBodyDragAt(sceneHit.index, event.clientX, event.clientY);
      }
    }
    const gesture = gestureRef.current;
    if (
      sceneInteraction
      && !multiSelecting
      && hadPointer
      && gesture?.kind === 'multi'
    ) {
      const canvasRect = outputRef.current?.getBoundingClientRect();
      if (canvasRect && gesture.sceneGroupSelected) {
        renderer?.beginScatterGroupDrag(gesture.startCenterX, gesture.startCenterY, canvasRect, gesture.sceneSelectedIndices);
      } else if (gesture.sceneBodyIndex !== null) {
        beginSceneBodyDragAt(gesture.sceneBodyIndex, gesture.startCenterX, gesture.startCenterY);
      }
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(event.pointerId)) return;
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (!cubeFspOpen && (scatterAttractActive || scatterAttractFrozen)) {
      const renderer = rendererRef.current;
      const canvasRect = outputRef.current?.getBoundingClientRect();
      if (gesture.kind === 'single' && gesture.pointerId === event.pointerId) {
        if (scatterAttractAtObjectSet && (gesture.sceneGroupSelected || gesture.sceneBodyIndex !== null)) {
          setScatterAttractAtObjectSet(false);
        }
        if (gesture.mode === 'rotate') {
          const dx = event.clientX - gesture.startX;
          const dy = event.clientY - gesture.startY;
          const sensitivity = 0.55;
          if (gesture.sceneGroupSelected) {
            renderer?.rotateScatterGroupBy(-dx * sensitivity, 'y', gesture.sceneSelectedIndices);
            renderer?.rotateScatterGroupBy(dy * sensitivity, 'x', gesture.sceneSelectedIndices);
          } else if (gesture.sceneBodyIndex !== null) {
            renderer?.rotateScatterBodyBy(gesture.sceneBodyIndex, -dx * sensitivity, 'y');
            renderer?.rotateScatterBodyBy(gesture.sceneBodyIndex, dy * sensitivity, 'x');
          }
          gesture.startX = event.clientX;
          gesture.startY = event.clientY;
        } else if (canvasRect && gesture.sceneGroupSelected) {
          renderer?.dragScatterGroupTo(event.clientX, event.clientY, canvasRect);
        } else if (gesture.sceneBodyIndex !== null && canvasRect) {
          renderer?.dragScatterBodyTo(event.clientX, event.clientY, canvasRect);
        }
        return;
      }
      if (gesture.kind === 'multi' && gesture.pointerIds.includes(event.pointerId)) {
        const first = activePointersRef.current.get(gesture.pointerIds[0]);
        const second = activePointersRef.current.get(gesture.pointerIds[1]);
        if (!first || !second || !canvasRect) return;
        const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
        const angle = Math.atan2(second.y - first.y, second.x - first.x);
        const angleDelta = wrapDegrees((angle - gesture.startAngle) * 180 / Math.PI);
        const centerX = (first.x + second.x) / 2;
        const centerY = (first.y + second.y) / 2;
        if (gesture.sceneGroupSelected) {
          if (scatterAttractAtObjectSet) setScatterAttractAtObjectSet(false);
          renderer?.dragScatterGroupTo(centerX, centerY, canvasRect);
          const scaleRatio = distance / gesture.startDistance;
          const targetGroupScalePercent = Math.max(
            1,
            Math.min(MAX_SCENE_OBJECT_SIZE_PERCENT, gesture.sceneStartGroupScalePercent * scaleRatio),
          );
          const currentGroupScalePercent = Math.max(1, selectedGroupSizePercentRef.current);
          renderer?.scaleScatterGroupBy(targetGroupScalePercent / currentGroupScalePercent, gesture.sceneSelectedIndices);
          selectedGroupSizePercentRef.current = Math.round(targetGroupScalePercent);
          setSelectedGroupSizePercent(Math.round(targetGroupScalePercent));
          const lastAngle = gesture.sceneLastAngle;
          const incrementalAngle = wrapDegrees((angle - lastAngle) * 180 / Math.PI);
          if (Math.abs(incrementalAngle) > 0.05) {
            renderer?.rotateScatterGroupBy(-incrementalAngle, 'z', gesture.sceneSelectedIndices);
          }
          const latestGesture = gestureRef.current;
          if (latestGesture?.kind === 'multi') latestGesture.sceneLastAngle = angle;
          return;
        }
        if (gesture.sceneBodyIndex === null) return;
        if (gesture.sceneBodyIndex === null) return;
        if (scatterAttractAtObjectSet) setScatterAttractAtObjectSet(false);
        renderer?.dragScatterBodyTo(centerX, centerY, canvasRect);
        renderer?.setScatterAttractBodyScale(
          gesture.sceneBodyIndex,
          gesture.sceneStartScale * distance / gesture.startDistance,
        );
        if (gesture.sceneStartRotation) {
          renderer?.setScatterBodyRotation(
            gesture.sceneBodyIndex,
            gesture.sceneStartRotation,
            angleDelta,
          );
        }
        const info = renderer?.getScatterBodyInfo(gesture.sceneBodyIndex);
        if (info) {
          const next = {
            index: gesture.sceneBodyIndex,
            label: `${info.label} · object ${gesture.sceneBodyIndex + 1}`,
            sizeFactor: info.sizeFactor,
          };
          selectedSceneBodyRef.current = next;
          setSelectedSceneBody(next);
        }
      }
      return;
    }
    const current = settingsRef.current;
    let next = current;
    if (gesture.kind === 'single' && gesture.pointerId === event.pointerId) {
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      const sceneInteraction = !cubeFspOpen && (scatterAttractActive || scatterAttractFrozen);
      const viewSize = sceneInteraction
        ? getSceneDragViewSize(current, gesture.width, gesture.height)
        : {
          height: 5.2,
          width: 5.2 * gesture.width / Math.max(1, gesture.height),
        };
      if (gesture.mode === 'pan') {
        const panX = gesture.panX + dx / gesture.width * viewSize.width;
        const panY = gesture.panY - dy / gesture.height * viewSize.height;
        next = sceneInteraction
          ? { ...current, ...keepScenePanOnScreen(panX, panY, current, gesture.width, gesture.height) }
          : { ...current, panX, panY };
      } else {
        const rotationSensitivity = sceneInteraction ? 0.3 : 0.6;
        next = current.geometryMode === 'polyhedron' && current.netView
          ? { ...current, rotationZ: wrapDegrees(gesture.rotationZ - dx * rotationSensitivity) }
          : {
            ...current,
            rotationX: sceneInteraction
              ? Math.max(-75, Math.min(75, gesture.rotationX + dy * rotationSensitivity))
              : wrapDegrees(gesture.rotationX + dy * rotationSensitivity),
            rotationY: wrapDegrees(gesture.rotationY - dx * rotationSensitivity),
          };
      }
    } else if (
      gesture.kind === 'multi'
      && gesture.pointerIds.includes(event.pointerId)
    ) {
      const first = activePointersRef.current.get(gesture.pointerIds[0]);
      const second = activePointersRef.current.get(gesture.pointerIds[1]);
      if (!first || !second) return;
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const angle = Math.atan2(second.y - first.y, second.x - first.x);
      let angleDelta = (angle - gesture.startAngle) * 180 / Math.PI;
      angleDelta = wrapDegrees(angleDelta);
      const centerX = (first.x + second.x) / 2;
      const centerY = (first.y + second.y) / 2;
      const sceneInteraction = !cubeFspOpen && (scatterAttractActive || scatterAttractFrozen);
      const theaterObjectInteraction = !sceneInteraction
        && !cubeFspOpen
        && !current.toroidalWrap
        && current.geometryMode === 'polyhedron'
        && !current.netView
        && !current.tilingEnabled
        && !physicsActive
        && !physicsLoading;
      if (theaterObjectInteraction) {
        // This branch resizes the solid instead of zooming the room. It must
        // still translate with the two-finger midpoint, including in Rotate.
        const panUnitsPerPixel = 5.2 / Math.max(1, gesture.height);
        next = {
          ...current,
          panX: gesture.panX + (centerX - gesture.startCenterX) * panUnitsPerPixel,
          panY: gesture.panY - (centerY - gesture.startCenterY) * panUnitsPerPixel,
          theaterObjectScale: clampTheaterObjectScale(
            gesture.theaterStartObjectScale * distance / gesture.startDistance,
          ),
        };
      } else {
        const zoom = Math.max(0.25, Math.min(64, gesture.zoom * distance / gesture.startDistance));
        const viewSize = sceneInteraction
          ? getSceneDragViewSize({ ...current, zoom }, gesture.width, gesture.height)
          : {
            height: 5.2,
            width: 5.2 * gesture.width / Math.max(1, gesture.height),
          };
        const panX = gesture.panX + (centerX - gesture.startCenterX) / gesture.width * viewSize.width;
        const panY = gesture.panY - (centerY - gesture.startCenterY) / gesture.height * viewSize.height;
        const boundedPan = sceneInteraction
          ? keepScenePanOnScreen(panX, panY, { ...current, zoom }, gesture.width, gesture.height)
          : { panX, panY };
        next = {
          ...current,
          zoom,
          ...boundedPan,
          rotationZ: interactionModeRef.current === 'rotate'
            ? current.rotationZ
            : wrapDegrees(gesture.rotationZ - angleDelta * (sceneInteraction ? 0.75 : 1)),
        };
      }
    }
    if (next !== current) {
      settingsRef.current = next;
      setSettings(next);
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const sceneInteraction = !cubeFspOpen && (scatterAttractActive || scatterAttractFrozen);
    activePointersRef.current.delete(event.pointerId);
    if (sceneInteraction) {
      rendererRef.current?.endScatterBodyDrag();
      const gesture = makeGesture();
      gestureRef.current = gesture;
      const canvasRect = outputRef.current?.getBoundingClientRect();
      if (gesture?.kind === 'single' && gesture.sceneGroupSelected && canvasRect) {
        const point = activePointersRef.current.get(gesture.pointerId);
        if (point) rendererRef.current?.beginScatterGroupDrag(point.x, point.y, canvasRect, gesture.sceneSelectedIndices);
      } else if (gesture?.kind === 'single' && gesture.sceneBodyIndex !== null) {
        const point = activePointersRef.current.get(gesture.pointerId);
        if (point) beginSceneBodyDragAt(gesture.sceneBodyIndex, point.x, point.y);
      } else if (gesture?.kind === 'multi' && canvasRect && gesture.sceneGroupSelected) {
        rendererRef.current?.beginScatterGroupDrag(
          gesture.startCenterX,
          gesture.startCenterY,
          canvasRect,
          gesture.sceneSelectedIndices,
        );
      } else if (gesture?.kind === 'multi' && gesture.sceneBodyIndex !== null) {
        beginSceneBodyDragAt(gesture.sceneBodyIndex, gesture.startCenterX, gesture.startCenterY);
      }
      return;
    }
    gestureRef.current = makeGesture();
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handleWheel = (event: WheelEvent) => {
      // React's delegated wheel listener is passive; use a native non-passive
      // listener so zooming the artwork does not also scroll the page.
      event.preventDefault();
      const current = settingsRef.current;
      const theaterArtworkPinch = event.ctrlKey
        && !current.toroidalWrap
        && current.geometryMode === 'polyhedron'
        && !current.netView
        && !current.tilingEnabled
        && !rendererRef.current?.hasActivePhysics();
      const next = theaterArtworkPinch
        ? {
          ...current,
          theaterObjectScale: clampTheaterObjectScale(
            current.theaterObjectScale * Math.exp(-event.deltaY * 0.001),
          ),
        }
        : {
          ...current,
          zoom: Math.max(0.25, Math.min(64, current.zoom * Math.exp(-event.deltaY * 0.001))),
        };
      settingsRef.current = next;
      setSettings(next);
    };
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, []);

  const handleInteractionModeChange = (mode: 'pan' | 'rotate') => {
    interactionModeRef.current = mode;
    setInteractionMode(mode);
  };

  const handleGeometryModeChange: SurfaceEditorControlsProps['onGeometryModeChange'] = value => {
    setOperatorPreviewRecipe(null);
    operatorPreviewSource.current = null;
    if (value !== 'polyhedron') {
      rendererRef.current?.stopPhysics();
      rendererRef.current?.stopScatterAttract();
      setPhysicsActive(false);
      setScatterAttractActive(false);
      setThrustActive(false);
      setScatterAttractFrozen(false);
      setScatterAttractPaused(false);
      setPhysicsError(null);
    }
    setSettings(current => ({
      ...current,
      geometryMode: value,
      ...(value === 'surface' ? { netView: false } : {}),
    }));
  };

  const handlePolyhedronRecipeChange = (recipe: string) => {
    setOperatorPreviewRecipe(null);
    operatorPreviewSource.current = null;
    const nextRecipe = recipe.replace(/\s+/g, '');
    if (!nextRecipe || nextRecipe === settingsRef.current.polyhedronRecipe.replace(/\s+/g, '')) return;
    // Conway buttons prepend operators to the displayed recipe. Resolve that
    // prefix against the original session mesh, preserving chained operations.
    const generated = nextRecipe.match(/^(.*?)(sdf:\d+)$/);
    if (generated && generated[1] && !sdfStageMeshes.current.has(nextRecipe)) {
      const source = sdfStageMeshes.current.get(generated[2]);
      if (!source) { setPolyhedronError('This generated shape is no longer available in this session.'); return; }
      try {
        sdfStageMeshes.current.set(nextRecipe, buildGeneratedConwayRenderData(source, generated[1], nextRecipe));
      } catch (error) {
        setPolyhedronError(`Could not apply Conway operator: ${asErrorMessage(error)}`);
        return;
      }
    }
    rendererRef.current?.stopPhysics();
    rendererRef.current?.stopScatterAttract();
    setPhysicsActive(false);
    setScatterAttractActive(false);
    setThrustActive(false);
    setScatterAttractFrozen(false);
    setScatterAttractPaused(false);
    setPhysicsError(null);
    setPolyhedronData(null);
    polyhedronDataRef.current = null;
    setPolyhedronSummary(null);
    setNetLayout(null);
    setNetError(null);
    setSettings(current => ({
      ...current,
      polyhedronRecipe: nextRecipe,
      tilingEnabled: current.tilingEnabled && isStaticSpaceTilingRecipe(nextRecipe),
      ...(isSpaceFillingAssemblyRecipe(nextRecipe)
        ? {
          netView: false,
          tilingEnabled: false,
          polyhedronColorMode: current.polyhedronColorMode === 'source'
            ? 'conway'
            : current.polyhedronColorMode,
        }
        : {}),
      ...(
        current.tilingEnabled && isStaticSpaceTilingRecipe(nextRecipe)
          ? { netView: false }
          : {}
      ),
    }));
  };

  const handleTilingEnabledChange = (enabled: boolean) => {
    if (enabled && !isStaticSpaceTilingRecipe(settingsRef.current.polyhedronRecipe)) return;
    if (enabled) {
      rendererRef.current?.stopPhysics();
      rendererRef.current?.stopScatterAttract();
      setPhysicsActive(false);
      setScatterAttractActive(false);
      setThrustActive(false);
      setScatterAttractFrozen(false);
      setScatterAttractPaused(false);
      setPhysicsError(null);
    }
    setSettings(current => ({
      ...current,
      tilingEnabled: enabled,
      ...(enabled ? { netView: false } : {}),
    }));
  };

  const handleFitView = () => {
    const flatPacking = cubeFspOpen && cubeFspLayer.viewMode !== 'inspect';
    setSettings(current => ({
      ...current,
      ...(flatPacking ? { rotationX: 0, rotationY: 0, rotationZ: 0 } : {}),
      zoom: flatPacking ? 1 : current.geometryMode === 'polyhedron' && current.netView
        ? flatNetFitZoom(netLayout, current.tileShape)
        : 0.94,
      panX: 0,
      panY: 0,
    }));
  };

  const handleDisplayModeChange = (mode: SurfaceDisplayMode) => {
    setField('displayMode', mode);
  };

  const handleNetViewToggle = () => {
    if (!settings.netView) {
      const stagedBodyCount = stagedSelection.reduce((sum, item) => sum + item.count, 0);
      if (settings.tilingEnabled || polyhedronData?.isCellAssembly
        || stagedBodyCount > 1 || scatterAttractActive || scatterAttractFrozen || scatterAttractLoading
        || physicsActive || physicsLoading) return;
      rendererRef.current?.stopPhysics();
      rendererRef.current?.stopScatterAttract();
      setPhysicsActive(false);
      setScatterAttractActive(false);
      setThrustActive(false);
      setScatterAttractFrozen(false);
      setScatterAttractPaused(false);
      setPhysicsError(null);
      setSettings(current => ({
        ...current,
        netView: true,
        zoom: flatNetFitZoom(netLayout, current.tileShape),
        panX: 0,
        panY: 0,
      }));
      return;
    }
    setField('netView', false);
  };

  const handlePhysicsToggle = async () => {
    const renderer = rendererRef.current;
    if (!renderer || physicsLoading || scatterAttractActive || scatterAttractLoading || scatterAttractFrozen
      || packing.busy || packing.hasResult || multiPacking.busy || multiPacking.hasResult) return;
    setPhysicsError(null);
    if (physicsActive) {
      renderer.stopPhysics();
      setPhysicsActive(false);
      return;
    }
    setPhysicsLoading(true);
    try {
      await renderer.startPhysics();
      setPhysicsActive(true);
    } catch (error) {
      setPhysicsError(asErrorMessage(error));
    } finally {
      setPhysicsLoading(false);
    }
  };

  const handlePhysicsReset = () => {
    rendererRef.current?.resetPhysics();
  };

  const resolveGeneratedPackingSource = (recipe: string): PolyhedronRenderData | undefined => {
    if (!recipe.startsWith('sdf:')) return undefined;
    const generated = sdfStageMeshes.current.get(recipe);
    if (generated) return generated;
    const current = polyhedronDataRef.current;
    return current?.recipe === recipe ? current : undefined;
  };

  const handleScatterAttractToggle = async () => {
    const renderer = rendererRef.current;
    if (!renderer || scatterAttractLoading) return;
    if (scatterAttractActive) {
      renderer.setScatterAttractPaused(true);
      renderer.setScatterThrustActive(false);
      setScatterAttractActive(false);
      setScatterAttractAtObjectSet(false);
      setThrustActive(false);
      setScatterAttractPaused(true);
      setScatterAttractFrozen(true);
      return;
    }
    if (scatterAttractFrozen && !scatterAttractAtObjectSet) {
      renderer.setScatterAttractPaused(false);
      setScatterAttractFrozen(false);
      setScatterAttractActive(true);
      setScatterAttractPaused(false);
      return;
    }
    if (physicsActive || physicsLoading || packing.busy
      || settings.netView || settings.tilingEnabled) return;
    if (packing.hasResult) packing.onReset();
    if (multiPacking.hasResult || multiPacking.busy) multiPacking.onReset();
    setScatterAttractLoading(true);
    setScatterAttractError(null);
    try {
      const bodies = await buildMixedPackingBodies(
        scatterSelection, packingStretch, scatterBodySizeFactors, true, resolveGeneratedPackingSource,
      );
      await renderer.startScatterAttract(
        bodies.sources, bodies.prototypes, scatterGravityPercent, scatterInteractionPercent, scatterBodySizeFactors,
      );
      renderer.setScatterThrustPercent(thrustPercent);
      renderer.setScatterThrustActive(false);
      if (sceneSelectAllRef.current) {
        renderer.selectAllScatterBodies(true);
      } else if (bodies.sources.length === 1) {
        renderer.selectScatterBody(0);
      } else {
        renderer.selectScatterBodies([]);
      }
      const nextIndices = renderer.getSelectedScatterBodyIndices();
      selectedSceneBodyIndicesRef.current = nextIndices;
      setSelectedSceneBodyIndices(nextIndices);
      const soleSelectedBody = nextIndices.length === 1
        ? renderer.getScatterBodyInfo(nextIndices[0])
        : null;
      const nextSelectedBody = soleSelectedBody && nextIndices.length === 1
        ? {
          index: nextIndices[0],
          label: `${soleSelectedBody.label} · object ${nextIndices[0] + 1}`,
          sizeFactor: soleSelectedBody.sizeFactor,
        }
        : null;
      selectedSceneBodyRef.current = nextSelectedBody;
      setSelectedSceneBody(nextSelectedBody);
      selectedGroupSizePercentRef.current = 100;
      setSelectedGroupSizePercent(100);
      setScatterAttractActive(true);
      setThrustActive(false);
      setScatterAttractPaused(false);
      setScatterAttractFrozen(false);
      setScatterAttractAtObjectSet(false);
      setExpansionPercent(100);
    } catch (error) {
      setScatterAttractError(asErrorMessage(error));
    } finally {
      setScatterAttractLoading(false);
    }
  };

  const handleScatterGravityChange = (value: number) => {
    setScatterGravityPercent(value);
    rendererRef.current?.setScatterAttractParameters(value, scatterInteractionPercent);
  };

  const handleScatterInteractionChange = (value: number) => {
    setScatterInteractionPercent(value);
    rendererRef.current?.setScatterAttractParameters(scatterGravityPercent, value);
  };

  const handleScatterAttractReset = () => {
    rendererRef.current?.resetScatterAttract();
    rendererRef.current?.setScatterAttractPaused(scatterAttractFrozen);
    setExpansionPercent(100);
    selectedGroupSizePercentRef.current = 100;
    setSelectedGroupSizePercent(100);
    if (scatterAttractFrozen) {
      rendererRef.current?.setScatterAttractPaused(true);
      setScatterAttractPaused(true);
    } else {
      setScatterAttractPaused(false);
    }
  };
  const handleScatterAttractPausedChange = (value: boolean) => {
    setScatterAttractPaused(value);
    rendererRef.current?.setScatterAttractPaused(value);
  };
  const handleThrustChange = (value: number) => {
    setThrustPercent(value);
    rendererRef.current?.setScatterThrustPercent(value);
    if (value === 0) setThrustActive(false);
  };
  const handleThrustActiveChange = (value: boolean) => {
    rendererRef.current?.setScatterThrustActive(value);
    setThrustActive(value);
  };
  const handleScatterClear = () => {
    rendererRef.current?.stopScatterAttract();
    selectedSceneBodyRef.current = null;
    setSelectedSceneBody(null);
    selectedSceneBodyIndicesRef.current = [];
    setSelectedSceneBodyIndices([]);
    setSelectedGroupSizePercent(100);
    selectedGroupSizePercentRef.current = 100;
    sceneSelectAllRef.current = false;
    setSceneSelectAll(false);
    multiSelectModeRef.current = false;
    setMultiSelectMode(false);
    setScatterAttractActive(false);
    setThrustActive(false);
    setScatterAttractFrozen(false);
    setScatterAttractAtObjectSet(false);
    setScatterAttractPaused(false);
    setScatterAttractError(null);
  };
  const handleReturnToObjectSet = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    renderer.resetScatterAttract();
    renderer.setScatterAttractPaused(true);
    renderer.setScatterThrustActive(false);
    renderer.selectScatterBodies([]);
    selectedSceneBodyRef.current = null;
    setSelectedSceneBody(null);
    selectedSceneBodyIndicesRef.current = [];
    setSelectedSceneBodyIndices([]);
    selectedGroupSizePercentRef.current = 100;
    setSelectedGroupSizePercent(100);
    sceneSelectAllRef.current = false;
    setSceneSelectAll(false);
    multiSelectModeRef.current = false;
    setMultiSelectMode(false);
    setScatterAttractActive(false);
    setScatterAttractPaused(true);
    setScatterAttractFrozen(true);
    setScatterAttractAtObjectSet(true);
    setThrustActive(false);
    setExpansionPercent(100);
    setScatterAttractError(null);
  };
  const processLiveScatterCountRequests = async () => {
    if (liveCountReconcileBusyRef.current) return;
    liveCountReconcileBusyRef.current = true;
    try {
      while (liveCountReconcileRequestRef.current) {
        const request = liveCountReconcileRequestRef.current;
        liveCountReconcileRequestRef.current = null;
        const generation = liveCountReconcileGenerationRef.current;
        const renderer = rendererRef.current;
        if (!renderer || !(scatterAttractActive || (scatterAttractFrozen && !scatterAttractAtObjectSet))) continue;
        const desiredCounts = new Map<string, number>();
        request.selection.forEach(item => {
          const recipe = item.recipe.replace(/\s+/g, '');
          desiredCounts.set(recipe, (desiredCounts.get(recipe) ?? 0) + item.count);
        });
        const currentCounts = renderer.getScatterBodySourceCounts();
        const recipes = new Set([...Array.from(desiredCounts.keys()), ...Object.keys(currentCounts)]);
        const alreadyMatches = Array.from(recipes).every(recipe =>
          (desiredCounts.get(recipe) ?? 0) === (currentCounts[recipe] ?? 0));
        if (alreadyMatches) continue;
        try {
          const built = request.selection.length
            ? await buildMixedPackingBodies(
              request.selection, packingStretch, request.sizeFactors, true, resolveGeneratedPackingSource,
            )
            : { sources: [], prototypes: [], bodyScales: [] };
          if (generation !== liveCountReconcileGenerationRef.current || rendererRef.current !== renderer) continue;
          const selectedIndices = renderer.reconcileScatterAttractBodies(
            built.sources, built.prototypes, built.bodyScales,
          );
          syncSelectedSceneBodies(selectedIndices);
          const count = renderer.getScatterBodyCount();
          const allSelected = count > 0 && selectedIndices.length === count;
          sceneSelectAllRef.current = allSelected;
          setSceneSelectAll(allSelected);
          setScatterAttractError(null);
        } catch (error) {
          if (generation === liveCountReconcileGenerationRef.current) {
            setScatterAttractError(asErrorMessage(error));
          }
        }
      }
    } finally {
      liveCountReconcileBusyRef.current = false;
      setScatterAttractCountUpdating(false);
    }
  };

  const handleScatterBodyCountMultiplierChange = (value: number) => {
    const sourceTotal = scatterSourceSelection.reduce((sum, item) => sum + item.count, 0);
    const maximumMultiplier = sourceTotal > 0
      ? Math.max(100, Math.floor(MAX_PACKING_BODIES / sourceTotal * 100))
      : 400;
    const nextMultiplier = Math.max(0, Math.min(maximumMultiplier, Math.round(value)));
    setScatterBodyCountMultiplierPercent(nextMultiplier);
    if (!(scatterAttractActive || (scatterAttractFrozen && !scatterAttractAtObjectSet))) return;

    const nextSelection = scaleStagedPolyhedraCounts(
      scatterSourceSelection, nextMultiplier, MAX_PACKING_BODIES,
    );
    liveCountReconcileGenerationRef.current++;
    liveCountReconcileRequestRef.current = {
      selection: nextSelection,
      sizeFactors: makeBodySizeFactors(nextSelection, bodySizeSettings),
    };
    setScatterAttractCountUpdating(true);
    if (liveCountReconcileTimerRef.current !== null) {
      window.clearTimeout(liveCountReconcileTimerRef.current);
    }
    liveCountReconcileTimerRef.current = window.setTimeout(() => {
      liveCountReconcileTimerRef.current = null;
      void processLiveScatterCountRequests();
    }, 180);
  };
  const handleBodySizeChange = (patch: Partial<BodySizeSettings>) => {
    setBodySizeSettings(current => {
      const next = { ...current, ...patch };
      if (patch.minimumPercent !== undefined) next.maximumPercent = Math.max(next.minimumPercent, next.maximumPercent);
      if (patch.maximumPercent !== undefined) next.minimumPercent = Math.min(next.minimumPercent, next.maximumPercent);
      return next;
    });
  };
  const handleCollisionFootprintChange = (value: number) => {
    const next = Math.max(
      MIN_COLLISION_FOOTPRINT_PERCENT,
      Math.min(MAX_COLLISION_FOOTPRINT_PERCENT, value),
    );
    setCollisionFootprintPercent(next);
    rendererRef.current?.setScatterCollisionFootprintPercent(next);
  };
  const handleBodySizeReroll = () => {
    setBodySizeSettings(current => ({ ...current, seed: current.seed + 1 }));
  };
  const handleExpansionChange = (value: number) => {
    rendererRef.current?.expandScatterPositions(value / expansionPercent);
    setExpansionPercent(value);
  };
  const handleSceneSelectAllChange = (value: boolean) => {
    sceneSelectAllRef.current = value;
    setSceneSelectAll(value);
    if (value) {
      multiSelectModeRef.current = false;
      setMultiSelectMode(false);
      rendererRef.current?.selectAllScatterBodies(true);
      syncSelectedSceneBodies(rendererRef.current?.getSelectedScatterBodyIndices() ?? []);
    } else {
      rendererRef.current?.selectAllScatterBodies(false);
      syncSelectedSceneBodies([]);
    }
  };
  const handleMultiSelectModeChange = (value: boolean) => {
    multiSelectModeRef.current = value;
    setMultiSelectMode(value);
    if (value && sceneSelectAllRef.current) {
      sceneSelectAllRef.current = false;
      setSceneSelectAll(false);
      rendererRef.current?.selectAllScatterBodies(false);
      syncSelectedSceneBodies([]);
    }
  };
  const handleSelectedBodySizeChange = (factor: number) => {
    const selected = selectedSceneBodyRef.current;
    if (!selected) return;
    setScatterAttractAtObjectSet(false);
    rendererRef.current?.setScatterAttractBodyScale(selected.index, factor);
    const info = rendererRef.current?.getScatterBodyInfo(selected.index);
    if (!info) return;
    const next = { ...selected, sizeFactor: info.sizeFactor };
    selectedSceneBodyRef.current = next;
    setSelectedSceneBody(next);
  };
  const handleSelectedGroupSizeChange = (percent: number) => {
    const indices = selectedSceneBodyIndicesRef.current;
    if (indices.length < 2 && !sceneSelectAllRef.current) return;
    const nextPercent = Math.max(1, Math.min(MAX_SCENE_OBJECT_SIZE_PERCENT, percent));
    const previousPercent = Math.max(1, selectedGroupSizePercentRef.current);
    rendererRef.current?.scaleScatterGroupBy(nextPercent / previousPercent, indices);
    setScatterAttractAtObjectSet(false);
    selectedGroupSizePercentRef.current = Math.round(nextPercent);
    setSelectedGroupSizePercent(Math.round(nextPercent));
  };
  const handleScatterDirectionNudge = (dx: number, dy: number) => {
    setScatterAttractAtObjectSet(false);
    rendererRef.current?.nudgeScatterSelectionInView(
      dx, dy, scatterTransformMode, selectedSceneBodyIndicesRef.current,
    );
  };
  const handleSelectedDepthChange = (distanceTowardCamera: number) => {
    const indices = selectedSceneBodyIndicesRef.current;
    if (!indices.length) return;
    setScatterAttractAtObjectSet(false);
    rendererRef.current?.moveSelectedBodiesInViewDepth(distanceTowardCamera, indices);
  };

  const controlProps: SurfaceEditorControlsProps = {
    sdfWorkshopTrigger: (
      <button type="button" className="ts-button ts-fuzzy-helper-trigger" data-testid="button-open-sdf-workshop"
        onClick={() => setSdfWorkshopOpen(true)}>
        SDF Jellybean &amp; Future Fuzzy Helper Shapeshifter Module
      </button>
    ),
    theaterRoomControls: (
      <TheaterRoomControls
        settings={settings}
        hasImage={hasBackgroundImage}
        artworkScaleDisabled={scatterAttractActive || scatterAttractFrozen
          || physicsActive || physicsLoading || settings.geometryMode !== 'polyhedron'
          || settings.netView || settings.tilingEnabled}
        onChange={setField}
      />
    ),
    cubeFspControlSlot: true,
    cubeFspActive: cubeFspOpen,
    packingControls: (
      <>
        <MixedSizeControls
          selection={stagedSelection}
          settings={bodySizeSettings}
          disabled={!stagedSelection.length || multiPacking.busy}
          onChange={handleBodySizeChange}
          onReroll={handleBodySizeReroll}
        />
        <PackingControls
          {...packing}
          name={packingSource?.name ?? ''}
          disabled={!packingSource || polyhedronLoading || physicsActive || physicsLoading
            || scatterAttractActive || scatterAttractFrozen || scatterAttractLoading
            || multiPacking.busy || multiPacking.hasResult || settings.netView || settings.tilingEnabled || !!packingSource.isCellAssembly}
        />
        <MultiPackingControls
          {...multiPacking}
          selection={stagedSelection}
          onStart={() => {
            handleScatterClear();
            multiPacking.onStart();
          }}
          disabled={!packingSource || polyhedronLoading || physicsActive || physicsLoading
            || scatterAttractLoading
            || packing.busy || packing.hasResult || settings.netView || settings.tilingEnabled}
        />
        <ScatterAttractControls
          selection={scatterSelection}
          sourceSelection={scatterSourceSelection}
          active={scatterAttractActive}
          paused={scatterAttractPaused}
          frozen={scatterAttractFrozen}
          atObjectSet={scatterAttractAtObjectSet}
          countUpdating={scatterAttractCountUpdating}
          toroidalWrap={settings.toroidalWrap}
          depthBoundaryMode={settings.scatterDepthBoundary}
          loading={scatterAttractLoading}
          gravityPercent={scatterGravityPercent}
          interactionPercent={scatterInteractionPercent}
          countMultiplierPercent={scatterBodyCountMultiplierPercent}
          thrustPercent={thrustPercent}
          thrustActive={thrustActive}
          clusterSizePercent={selectedGroupSizePercent}
          collisionFootprintPercent={collisionFootprintPercent}
          expansionPercent={expansionPercent}
          error={scatterAttractError}
          disabled={polyhedronLoading || physicsActive || physicsLoading
            || packing.busy
            || settings.netView || settings.tilingEnabled}
          onGravityChange={handleScatterGravityChange}
          onInteractionChange={handleScatterInteractionChange}
          onCountMultiplierChange={handleScatterBodyCountMultiplierChange}
          onPausedChange={handleScatterAttractPausedChange}
          onDepthBoundaryModeChange={value => setField('scatterDepthBoundary', value)}
          onToggle={() => { void handleScatterAttractToggle(); }}
          onReset={handleScatterAttractReset}
          onReturnToObjectSet={handleReturnToObjectSet}
          onThrustChange={handleThrustChange}
          onThrustActiveChange={handleThrustActiveChange}
          onCollisionFootprintChange={handleCollisionFootprintChange}
          onRandomizeDirections={() => rendererRef.current?.randomizeScatterDirections()}
          onExpansionChange={handleExpansionChange}
          selectedBody={selectedSceneBody}
          selectedCount={sceneSelectAll
            ? rendererRef.current?.getScatterBodyCount() ?? selectedSceneBodyIndices.length
            : selectedSceneBodyIndices.length}
          selectAll={sceneSelectAll}
          multiSelect={multiSelectMode}
          onSelectAllChange={handleSceneSelectAllChange}
          onMultiSelectChange={handleMultiSelectModeChange}
          onSelectedSizeChange={handleSelectedBodySizeChange}
          onSelectedGroupSizeChange={handleSelectedGroupSizeChange}
          transformMode={scatterTransformMode}
          onTransformModeChange={setScatterTransformMode}
          onDirectionNudge={handleScatterDirectionNudge}
          onSelectedDepthChange={handleSelectedDepthChange}
          onEditObjectSet={() => setObjectPickerOpenRequest(request => request + 1)}
        />
      </>
    ),
    objectPickerDisabled: scatterAttractActive
      || (scatterAttractFrozen && !scatterAttractAtObjectSet)
      || scatterAttractLoading,
    objectPickerOpenRequest,
    onStageObjectSet: handleStageObjectSet,
    netView: settings.netView,
    displayMode: settings.displayMode,
    geometryMode: settings.geometryMode,
    onGeometryModeChange: handleGeometryModeChange,
    surface: settings.surface,
    onSurfaceChange: handleSurfaceChange,
    polyhedronRecipe: settings.polyhedronRecipe,
    onPolyhedronRecipeChange: handlePolyhedronRecipeChange,
    onOperationPreview: recipe => {
      if (recipe && !operatorPreviewSource.current) {
        operatorPreviewSource.current = polyhedronDataRef.current;
      }
      // Preview is transient: do not mutate saved settings or studio history.
      if (recipe) {
        rendererRef.current?.stopPhysics();
        rendererRef.current?.stopScatterAttract();
        setPhysicsActive(false);
        setScatterAttractActive(false);
      }
      setOperatorPreviewRecipe(recipe);
    },
    onOperationApply: recipe => {
      beginStudioTransaction();
      handlePolyhedronRecipeChange(recipe);
      scheduleStudioTransaction(60);
    },
    polyhedronFaceCounts: (operatorPreviewSource.current ?? polyhedronData)?.faces.reduce<Record<number, number>>((counts, face) => {
      counts[face.length] = (counts[face.length] ?? 0) + 1;
      return counts;
    }, {}) ?? {},
    canUndoStudio,
    canRedoStudio,
    onUndoStudio: handleUndo,
    onRedoStudio: handleRedo,
    polyhedronSummary,
    polyhedronLoading,
    polyhedronError,
    tilingEnabled: settings.tilingEnabled,
    onTilingEnabledChange: handleTilingEnabledChange,
    tilingLayers: settings.tilingLayers,
    onTilingLayersChange: (value: number) => setField('tilingLayers', value),
    physicsActive,
    physicsLoading,
    physicsError,
    onPhysicsToggle: handlePhysicsToggle,
    onPhysicsReset: handlePhysicsReset,
    paused,
    onPausedChange: setPaused,
    onReset: handleReset,
    zoom: settings.zoom,
    stretchX: settings.stretchX,
    stretchY: settings.stretchY,
    stretchZ: settings.stretchZ,
    onZoomChange: (value: number) => setField('zoom', value),
    onStretchXChange: (value: number) => setField('stretchX', value),
    onStretchYChange: (value: number) => setField('stretchY', value),
    onStretchZChange: (value: number) => setField('stretchZ', value),
    pitch: settings.pitch,
    revolutions: settings.revolutions,
    vMin: settings.vMin,
    vMax: settings.vMax,
    onPitchChange: (value: number) => setField('pitch', value),
    onRevolutionsChange: (value: number) => setField('revolutions', value),
    onVMinChange: handleVMinChange,
    onVMaxChange: handleVMaxChange,
    rotationX: settings.rotationX,
    rotationY: settings.rotationY,
    rotationZ: settings.rotationZ,
    onRotationXChange: (value: number) => setField('rotationX', value),
    onRotationYChange: (value: number) => setField('rotationY', value),
    onRotationZChange: (value: number) => setField('rotationZ', value),
    projection: settings.projection,
    onProjectionChange: (value: number) => setField('projection', value),
    cameraTravel: settings.cameraTravel,
    onCameraTravelChange: (value: number) => setField('cameraTravel', value),
    telephotoOptical: settings.telephotoOptical,
    onTelephotoOpticalChange: (value: number) => setField('telephotoOptical', value),
    onIsometricView: handleIsometricView,
    wiggle: settings.wiggle,
    onWiggleChange: (value: boolean) => setField('wiggle', value),
    wiggleAmount: settings.wiggleAmount,
    wiggleSpeed: settings.wiggleSpeed,
    onWiggleAmountChange: (value: number) => setField('wiggleAmount', value),
    onWiggleSpeedChange: (value: number) => setField('wiggleSpeed', value),
    resolution: settings.resolution,
    onResolutionChange: (value: number) => setField('resolution', value),
    meshLineQuality: settings.meshLineQuality,
    onMeshLineQualityChange: (value: number) => setField('meshLineQuality', value),
    tileShape: settings.tileShape,
    onTileShapeChange: (value: 'square' | 'hdtv') => setField('tileShape', value),
    material: settings.material,
    onMaterialChange: handleMaterialChange,
    solidColor: settings.solidColor,
    onSolidColorChange: (value: string) => setField('solidColor', value),
    chromeEnabled,
    onChromeToggle: handleChromeToggle,
    checkerSize: settings.checkerSize,
    onCheckerSizeChange: (value: number) => setField('checkerSize', value),
    checkerLight: settings.checkerLight,
    checkerDark: settings.checkerDark,
    onCheckerLightChange: (value: string) => setField('checkerLight', value),
    onCheckerDarkChange: (value: string) => setField('checkerDark', value),
    hasTexture,
    textureRepeat: settings.textureRepeat,
    onTextureRepeatChange: (value: number) => setField('textureRepeat', value),
    textureScale: settings.textureScale,
    onTextureScaleChange: (value: number) => setField('textureScale', value),
    onUploadTexture: handleUploadTexture,
    onClearTexture: handleClearTexture,
    toroidalWrap: settings.toroidalWrap,
    onToroidalWrapChange: handleToroidalWrapChange,
    overlap: settings.overlap,
    onOverlapChange: (value: boolean) => setField('overlap', value),
    overlapAmount: settings.overlapAmount,
    onOverlapAmountChange: (value: number) => setField('overlapAmount', value),
    branchDepth: settings.branchDepth,
    branchCount: settings.branchCount,
    onBranchDepthChange: (value: number) => setField('branchDepth', value),
    onBranchCountChange: (value: number) => setField('branchCount', value),
    branchJoins: settings.branchJoins,
    onBranchJoinsChange: (value: boolean) => setField('branchJoins', value),
    branchJoinStrength: settings.branchJoinStrength,
    onBranchJoinStrengthChange: (value: number) => setField('branchJoinStrength', value),
    ambientIntensity: settings.ambientIntensity,
    keyIntensity: settings.keyIntensity,
    fillIntensity: settings.fillIntensity,
    onAmbientIntensityChange: (value: number) => setField('ambientIntensity', value),
    onKeyIntensityChange: (value: number) => setField('keyIntensity', value),
    onFillIntensityChange: (value: number) => setField('fillIntensity', value),
    keyColor: settings.keyColor,
    fillColor: settings.fillColor,
    onKeyColorChange: (value: string) => setField('keyColor', value),
    onFillColorChange: (value: string) => setField('fillColor', value),
    keyAzimuth: settings.keyAzimuth,
    keyElevation: settings.keyElevation,
    onKeyAzimuthChange: (value: number) => setField('keyAzimuth', value),
    onKeyElevationChange: (value: number) => setField('keyElevation', value),
    fogEnabled: settings.fogEnabled,
    onFogEnabledChange: (value: boolean) => setField('fogEnabled', value),
    fogColor: settings.fogColor,
    onFogColorChange: (value: string) => setField('fogColor', value),
    fogDensity: settings.fogDensity,
    onFogDensityChange: (value: number) => setField('fogDensity', value),
    fogStartPercent: settings.fogStartPercent,
    onFogStartPercentChange: (value: number) => setField(
      'fogStartPercent',
      Math.min(value, settings.fogEndPercent - 1),
    ),
    fogEndPercent: settings.fogEndPercent,
    onFogEndPercentChange: (value: number) => setField(
      'fogEndPercent',
      Math.max(value, settings.fogStartPercent + 1),
    ),
    depthOfField: settings.depthOfField,
    onDepthOfFieldChange: (value: boolean) => setField('depthOfField', value),
    focusPosition: settings.focusPosition,
    onFocusPositionChange: (value: number) => setField('focusPosition', value),
    focusBand: settings.focusBand,
    onFocusBandChange: (value: number) => setField('focusBand', value),
    blurStrength: settings.blurStrength,
    onBlurStrengthChange: (value: number) => setField('blurStrength', value),
    blurTone: settings.blurTone,
    onBlurToneChange: (value: number) => setField('blurTone', value),
    meshBrightness: settings.meshBrightness,
    onMeshBrightnessChange: (value: number) => setField('meshBrightness', value),
    depthOpacityEnabled: settings.depthOpacityEnabled,
    onDepthOpacityEnabledChange: (value: boolean) => setField('depthOpacityEnabled', value),
    nearOpacity: settings.nearOpacity,
    onNearOpacityChange: (value: number) => setField('nearOpacity', value),
    farOpacity: settings.farOpacity,
    onFarOpacityChange: (value: number) => setField('farOpacity', value),
    depthTintEnabled: settings.depthTintEnabled,
    onDepthTintEnabledChange: (value: boolean) => setField('depthTintEnabled', value),
    nearTintColor: settings.nearTintColor,
    onNearTintColorChange: (value: string) => setField('nearTintColor', value),
    farTintColor: settings.farTintColor,
    onFarTintColorChange: (value: string) => setField('farTintColor', value),
    depthTintStrength: settings.depthTintStrength,
    onDepthTintStrengthChange: (value: number) => setField('depthTintStrength', value),
    modelOpacity: settings.modelOpacity,
    onModelOpacityChange: (value: number) => setField('modelOpacity', value),
    shadowsEnabled: settings.shadowsEnabled,
    onShadowsEnabledChange: (value: boolean) => setField('shadowsEnabled', value),
    shadowOpacity: settings.shadowOpacity,
    onShadowOpacityChange: (value: number) => setField('shadowOpacity', value),
    shadowStrength: settings.shadowStrength,
    onShadowStrengthChange: (value: number) => setField('shadowStrength', value),
    shadowSoftness: settings.shadowSoftness,
    onShadowSoftnessChange: (value: number) => setField('shadowSoftness', value),
    surfaceRoughness: settings.surfaceRoughness,
    onSurfaceRoughnessChange: (value: number) => setField('surfaceRoughness', value),
    surfaceMetalness: settings.surfaceMetalness,
    onSurfaceMetalnessChange: (value: number) => setField('surfaceMetalness', value),
    reflectionStrength: settings.reflectionStrength,
    onReflectionStrengthChange: (value: number) => setField('reflectionStrength', value),
    onExport: handleExport,
  };

  const publishWorkshopMesh = (mesh: WorkshopMesh): string => {
    stageRecipeClock.current = Math.max(Date.now(), stageRecipeClock.current + 1);
    const recipe = `sdf:${stageRecipeClock.current}`;
    const data = workshopMeshToRenderData(mesh, recipe);
    beginStudioTransaction();
    sdfStageMeshes.current.set(recipe, data);
    rendererRef.current?.stopPhysics();
    rendererRef.current?.stopScatterAttract();
    setPhysicsActive(false);
    setPhysicsError(null);
    setScatterAttractActive(false);
    setScatterAttractFrozen(false);
    setScatterAttractPaused(false);
    setThrustActive(false);
    setCubeFspOpen(false);
    setSettings(current => ({
      ...current, geometryMode: 'polyhedron', polyhedronRecipe: recipe,
      tilingEnabled: false, netView: false, stretchX: 1, stretchY: 1, stretchZ: 1, paused: false,
    }));
    setExportMessage('Shape sent to Stage · bounce test is off.');
    scheduleStudioTransaction(60);
    return recipe;
  };
  const addLibraryStageObject = (mesh: WorkshopMesh, name: string) => {
    const previous = libraryStages.current.get(settings.polyhedronRecipe);
    const currentData = settings.geometryMode === 'polyhedron'
      ? polyhedronData?.recipe === settings.polyhedronRecipe
        ? polyhedronData
        : sdfStageMeshes.current.get(settings.polyhedronRecipe) ?? null
      : null;
    if (!previous && settings.geometryMode === 'polyhedron' && !currentData) {
      throw new Error('Wait for the current Stage shape to finish building before adding an object.');
    }
    const group: LibraryStageGroup = previous ? { ...previous, items: [...previous.items] } : {
      base: currentData
        ? currentStageMesh(currentData, [settings.stretchX, settings.stretchY, settings.stretchZ]) : null,
      restore: {
        geometryMode: settings.geometryMode, polyhedronRecipe: settings.polyhedronRecipe,
        stretchX: settings.stretchX, stretchY: settings.stretchY, stretchZ: settings.stretchZ,
        tilingEnabled: settings.tilingEnabled, netView: settings.netView,
      },
      items: [],
    };
    group.items.push({ id: crypto.randomUUID(), name, mesh });
    const recipe = publishWorkshopMesh(composeLibraryStage(group));
    libraryStages.current.set(recipe, group);
  };
  const removeLibraryStageObject = (id?: string) => {
    const current = libraryStages.current.get(settings.polyhedronRecipe);
    if (!current) return;
    const items = id ? current.items.filter(item => item.id !== id) : [];
    if (!items.length) {
      beginStudioTransaction();
      setSettings(s => ({ ...s, ...current.restore }));
      scheduleStudioTransaction(60);
      setExportMessage('Library additions removed. Original Stage object restored; library saves kept.');
    } else {
      const group = { ...current, items };
      const recipe = publishWorkshopMesh(composeLibraryStage(group));
      libraryStages.current.set(recipe, group);
    }
  };

  async function handleStageObjectSet(selection: StagedPolyhedron[], mode: ObjectSetStageMode): Promise<void> {
    if (!selection.length) throw new Error('Choose at least one shape before placing the object set.');
    const current = settingsRef.current;
    const existingGroup = libraryStages.current.get(current.polyhedronRecipe);
    const currentPolyhedron = polyhedronDataRef.current;
    if (mode === 'add' && !existingGroup &&
        (current.geometryMode !== 'polyhedron' || !currentPolyhedron || currentPolyhedron.recipe !== current.polyhedronRecipe)) {
      throw new Error('Add to Stage needs a polyhedron already on Stage. Choose Replace Stage to start a new object set instead.');
    }

    const { buildPolyhedronRenderData } = await import('./polyhedronAdapter');
    const meshCache = new Map<string, WorkshopMesh>();
    const newItems: LibraryStageGroup['items'] = [];
    const stretch = [current.stretchX, current.stretchY, current.stretchZ];
    for (const item of selection) {
      const count = Math.max(1, Math.min(200, Math.round(item.count)));
      let mesh = meshCache.get(item.recipe);
      if (!mesh) {
        const source = resolveGeneratedPackingSource(item.recipe) ?? buildPolyhedronRenderData(item.recipe);
        mesh = currentStageMesh(source, stretch);
        meshCache.set(item.recipe, mesh);
      }
      for (let index = 0; index < count; index += 1) {
        newItems.push({ id: crypto.randomUUID(), name: item.label, mesh });
      }
    }

    const restore: LibraryStageGroup['restore'] = {
      geometryMode: current.geometryMode,
      polyhedronRecipe: current.polyhedronRecipe,
      stretchX: current.stretchX,
      stretchY: current.stretchY,
      stretchZ: current.stretchZ,
      tilingEnabled: current.tilingEnabled,
      netView: current.netView,
    };
    const group: LibraryStageGroup = mode === 'add'
      ? existingGroup
        ? { ...existingGroup, items: [...existingGroup.items, ...newItems] }
        : {
          base: currentStageMesh(currentPolyhedron!, stretch),
          restore,
          items: newItems,
        }
      : {
        base: null,
        restore,
        items: newItems,
      };
    const recipe = publishWorkshopMesh(composeLibraryStage(group));
    libraryStages.current.set(recipe, group);
  }

  const stagedBodyCount = stagedSelection.reduce((sum, item) => sum + item.count, 0);
  const flatNetUnavailable = !settings.netView && (
    settings.tilingEnabled
    || Boolean(polyhedronData?.isCellAssembly)
    || stagedBodyCount > 1
    || scatterAttractActive
    || scatterAttractFrozen
    || scatterAttractLoading
    || physicsActive
    || physicsLoading
  );

  return (
    <main className={`surface-editor-page${cubeFspOpen ? ' surface-editor-page-cube-fsp' : ''}`}>
      <style>{`
        .surface-editor-page {
          --surface-ink: #e5eee9;
          --surface-muted: #8da39b;
          height: 100dvh;
          min-height: 0;
          box-sizing: border-box;
          padding: 14px clamp(12px, 2vw, 28px);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          color: var(--surface-ink);
          background:
            radial-gradient(ellipse at 22% 30%, rgba(18, 89, 85, .22), transparent 45%),
            radial-gradient(ellipse at 70% 88%, rgba(117, 71, 46, .14), transparent 45%),
            #0a1114;
          font-family: Inter, ui-sans-serif, system-ui, sans-serif;
        }
        .surface-editor-page-cube-fsp {
          background: #d97835;
        }
        .surface-editor-page-cube-fsp .surface-preview-stage {
          background: #d97835;
        }
        .surface-editor-page-cube-fsp .toroidal-controls {
          background: linear-gradient(145deg, #f2bd88, #e9a164);
          border-color: #f8c89d;
        }
        .surface-editor-page * { box-sizing: border-box; }
        .surface-editor-topbar {
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          min-height: 48px; flex: 0 0 auto; padding: 0 2px 11px;
        }
        .surface-editor-home {
          display: inline-flex; align-items: center; gap: 8px;
          color: #bed0c9; text-decoration: none; font-size: 12px;
        }
        .surface-editor-home:hover { color: white; }
        .surface-editor-main-workspace {
          grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1fr) minmax(310px, 370px);
          align-items: stretch; gap: clamp(14px, 2vw, 26px); min-height: 0; overflow: hidden;
        }
        .surface-editor-wordmark {
          color: #8ea59d; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
          letter-spacing: .12em; text-transform: uppercase;
        }
        .surface-editor-workspace {
          display: grid; grid-template-columns: minmax(0, 1fr) minmax(310px, 370px);
          align-items: stretch; gap: clamp(14px, 2vw, 26px); width: 100%; max-width: 1680px;
          min-height: 0; flex: 1 1 auto; margin: 0 auto; overflow: hidden;
        }
        .surface-preview-column {
          min-width: 0; min-height: 0; height: 100%; display: grid;
          grid-template-rows: auto auto minmax(0, 1fr) auto auto; gap: 10px;
        }
        .surface-preview-column.surface-preview-full-view {
          position: fixed; inset: 12px; z-index: 1000; width: auto; height: auto;
          padding: clamp(8px, 1.2vw, 18px); border: 1px solid rgba(110, 241, 211, .45);
          border-radius: 16px; background: #071117;
          box-shadow: 0 0 24px rgba(35,220,182,.16);
          grid-template-rows: auto auto minmax(0, 1fr) auto auto;
        }
        .surface-preview-full-view .surface-preview-heading { display: none; }
        .surface-preview-column.surface-preview-full-view { display: flex; flex-direction: column; gap: 0; }
        .surface-preview-full-view .surface-preview-tools {
          position: absolute; right: 12px; bottom: 12px; top: auto; z-index: 2; border: 0; padding: 0;
        }
        .surface-preview-full-view .surface-preview-tools > :not(.surface-large-view-toggle) { display: none !important; }
        .surface-preview-full-view .surface-preview-stage { flex: 1; padding: 0; border: 0; border-radius: 8px; }
        .surface-preview-full-view .surface-preview-caption { display: none; }
        .surface-preview-full-view .surface-large-view-toggle {
          min-width: 34px; width: 34px; height: 34px; min-height: 34px; padding: 0;
          border-color: rgba(159,199,181,.25); border-radius: 50%;
          background: rgba(7,17,23,.82); color: #b5c8bf; font-size: 16px;
        }
        .surface-preview-heading {
          display: flex; justify-content: space-between; align-items: end; gap: 12px;
          color: var(--surface-muted); font-size: 11px; letter-spacing: .05em;
        }
        .surface-preview-heading strong {
          display: block; color: #e5eee9; font: 500 clamp(18px, 2.4vw, 26px) Georgia, serif;
          letter-spacing: -.03em; margin-bottom: 4px;
        }
        .surface-preview-chip {
          border: 1px solid rgba(159, 199, 181, .28); color: #a8c9bc;
          border-radius: 999px; padding: 6px 10px; white-space: nowrap;
          font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .surface-preview-tools {
          display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
          padding: 8px 10px; border: 1px solid rgba(153,184,171,.18); border-radius: 12px;
          background: rgba(3,10,12,.48); color: #a9beb6;
        }
        .surface-tool-color { display: inline-flex; align-items: center; gap: 6px; font-size: 10px; white-space: nowrap; }
        .surface-tool-color input { width: 34px; height: 29px; padding: 2px; border: 1px solid rgba(168,201,188,.3); border-radius: 6px; background: #102024; }
        .surface-tool-width { display: inline-flex; align-items: center; gap: 6px; font-size: 10px; white-space: nowrap; }
        .surface-tool-width input { width: clamp(72px, 9vw, 120px); accent-color: #55b8a3; }
        .surface-tool-select {
          min-width: 108px; max-width: 160px; height: 30px; padding: 0 6px;
          border: 1px solid rgba(168,201,188,.24); border-radius: 6px;
          background: #102024; color: #d4e3dc; font-size: 10px;
        }
        .surface-tool-toggle {
          display: inline-flex; align-items: center; gap: 5px; min-height: 30px; padding: 0 8px;
          border: 1px solid rgba(168,201,188,.24); border-radius: 6px; background: #102024;
          color: #c3d8cf; font-size: 10px; white-space: nowrap; cursor: pointer;
        }
        .surface-tool-toggle:has(input:checked) { color: #f4fff9; border-color: rgba(95,205,177,.42); background: rgba(35,127,107,.42); }
        .surface-tool-toggle input { margin: 0; accent-color: #5fcdb1; }
        .surface-tool-toggle:has(input:disabled) { opacity: .55; cursor: default; }
        .surface-tool-group { display: inline-flex; gap: 3px; padding: 3px; border-radius: 8px; background: rgba(255,255,255,.055); }
        .surface-tool-button {
          display: inline-flex; align-items: center; justify-content: center; gap: 4px;
          min-height: 30px; min-width: 54px; padding: 0 8px; border: 1px solid transparent; border-radius: 6px;
          background: transparent; color: #a9beb6; font-size: 10px; cursor: pointer; touch-action: manipulation;
        }
        .surface-tool-button:disabled { color: #62746d; cursor: default; opacity: .7; }
        .surface-tool-button[aria-pressed="true"] { color: #f4fff9; border-color: rgba(95,205,177,.42); background: rgba(35,127,107,.42); }
        .surface-rotate-button {
          gap: 7px; border-color: rgba(255,104,112,.52); background: rgba(116,26,34,.58);
          color: #ffe3e4; box-shadow: inset 0 1px rgba(255,255,255,.08), 0 0 9px rgba(150,22,35,.16);
        }
        .surface-rotate-button::before {
          content: ''; width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%;
          border: 1px solid #a43e45; background: #571d22;
          box-shadow: inset 0 1px 2px rgba(0,0,0,.7);
        }
        .surface-rotate-button[aria-pressed="true"] {
          color: #fff; border-color: #ff747a; background: #a6222b;
          box-shadow: inset 0 1px rgba(255,255,255,.2), 0 0 12px rgba(242,53,65,.38);
        }
        .surface-rotate-button[aria-pressed="true"]::before {
          border-color: #ffd2d3; background: #ff5962;
          box-shadow: 0 0 7px 2px rgba(255,69,79,.78), inset 0 1px rgba(255,255,255,.65);
        }
        .surface-gesture-hint { color: #d99da0; font-size: 9px; white-space: nowrap; }
        .surface-preview-stage {
          min-height: 0; height: 100%; display: flex; align-items: center; justify-content: center;
          container-type: size;
          touch-action: none;
          padding: clamp(10px, 2vw, 22px); border: 1px solid rgba(153, 184, 171, .16);
          border-radius: 18px; background:
            linear-gradient(135deg, rgba(255,255,255,.025), transparent 52%),
            rgba(3, 10, 12, .54);
          box-shadow: inset 0 1px rgba(255,255,255,.035), 0 22px 60px rgba(0,0,0,.24);
          overflow: hidden;
        }
        .surface-preview-stage-theater {
          padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none;
        }
        .surface-preview-stage-theater .surface-canvas-frame,
        .surface-preview-stage-theater .surface-preview-canvas {
          border-radius: 0; box-shadow: none;
        }
        .surface-preview-canvas {
          display: block; width: 100%; height: 100%; margin: 0; object-fit: fill;
          border-radius: 0; cursor: grab; touch-action: none;
          box-shadow: 0 0 0 1px rgba(168, 201, 188, .18), 0 12px 40px rgba(0,0,0,.28);
        }
        .surface-canvas-frame {
          position: relative; flex: 0 1 auto; width: 100%; max-height: 100%;
          aspect-ratio: 16 / 9; overflow: hidden; border-radius: 8px;
          box-shadow: 0 0 0 1px rgba(168, 201, 188, .18), 0 12px 40px rgba(0,0,0,.28);
        }
        .surface-preview-canvas:active { cursor: grabbing; }
        .surface-net-view { position: relative; width: 100%; height: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; }
        .surface-preview-caption {
          display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap;
          color: #80968e; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .surface-error, .surface-export-status {
          color: #ffbca7; font-size: 12px; line-height: 1.5;
        }
        .surface-export-status { color: #9edac4; }
        .surface-texture-input { display: none; }
        @media (max-width: 860px) {
          .surface-editor-workspace {
            grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(180px, 36%) minmax(0, 1fr);
          }
          .surface-editor-main-workspace {
            grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(180px, 36%) minmax(0, 1fr);
          }
          .surface-editor-page-cube-fsp .surface-editor-workspace { grid-template-rows: minmax(0, 1fr); }
          .surface-editor-page { padding: 10px 12px; }
          .surface-preview-stage { min-height: 0; }
          .toroidal-controls { width: 100% !important; height: 100% !important; max-height: 100% !important; }
        }
        @media (max-width: 860px) and (max-height: 520px) {
          .surface-editor-workspace { grid-template-columns: minmax(0, 1fr) minmax(280px, 44%); grid-template-rows: minmax(0, 1fr); }
          .surface-editor-main-workspace { grid-template-columns: minmax(0, 1fr) minmax(280px, 44%); grid-template-rows: minmax(0, 1fr); }
          .surface-editor-page { padding: 7px 10px; }
        }
        @media (max-width: 520px) {
          .surface-editor-wordmark { display: none; }
          .surface-preview-heading { align-items: start; }
          .surface-preview-chip { font-size: 9px; }
          .surface-preview-tools { gap: 6px; padding: 6px; }
          .surface-tool-button { padding: 0 6px; }
          .surface-editor-page-cube-fsp .surface-editor-workspace {
            grid-template-rows: minmax(0, 1fr);
          }
          .surface-editor-page-cube-fsp .surface-editor-main-workspace {
            grid-template-rows: minmax(340px, 52%) minmax(0, 1fr);
          }
          .surface-editor-page-cube-fsp .surface-preview-tools {
            max-height: 100px; overflow-y: auto; flex-shrink: 0;
          }
          .surface-editor-page-cube-fsp .surface-preview-heading h1 { font-size: 20px; }
        }
      `}</style>

      <header className="surface-editor-topbar">
        <Link href="/" className="surface-editor-home" aria-label="Return to AWL Creative Suite home">
          <ArrowLeft size={15} /> AWL Home
        </Link>
        <span className="surface-editor-wordmark">Graham Bell</span>
        <button type="button" className="surface-editor-home" onClick={() => {
          setLibraryOpenRequest(n => n + 1); setSdfWorkshopOpen(true);
        }}>Object Library</button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <SourceDownloads />
          <Link href="/flying-world" className="surface-editor-home surface-editor-flight-link" aria-label="Open Flying World">
            <Wind size={15} /> Flying World
          </Link>
        </div>
      </header>

      <StageObjectControls items={libraryStages.current.get(settings.polyhedronRecipe)?.items ?? []}
        stageMesh={settings.geometryMode === 'polyhedron' && polyhedronData && polyhedronData.recipe === settings.polyhedronRecipe
          ? currentStageMesh(polyhedronData, [settings.stretchX, settings.stretchY, settings.stretchZ]) : null}
        stageRecipe={settings.polyhedronRecipe}
        stageGroup={libraryStages.current.get(settings.polyhedronRecipe) ?? null}
        onRemove={removeLibraryStageObject} onClear={() => removeLibraryStageObject()} />

      <div
        className="surface-editor-workspace"
        onPointerDownCapture={event => {
          if (!ignoreHistoryTarget(event.target)) beginStudioTransaction();
        }}
        onPointerUpCapture={event => {
          if (!ignoreHistoryTarget(event.target)) scheduleStudioTransaction(60);
        }}
        onKeyDownCapture={event => {
          if (!event.repeat && !ignoreHistoryTarget(event.target)) beginStudioTransaction();
        }}
        onKeyUpCapture={event => {
          if (!ignoreHistoryTarget(event.target)) {
            scheduleStudioTransaction(isContinuousEditTarget(event.target) ? 350 : 60);
          }
        }}
        onClickCapture={event => {
          if (!ignoreHistoryTarget(event.target)) scheduleStudioTransaction(60);
        }}
        onChangeCapture={event => {
          if (!ignoreHistoryTarget(event.target)) {
            scheduleStudioTransaction(isContinuousEditTarget(event.target) ? 350 : 60);
          }
        }}
        onWheelCapture={event => {
          if (!ignoreHistoryTarget(event.target)) scheduleStudioTransaction(180);
        }}
      >
        <div className="surface-editor-main-workspace">
        <section className={`surface-preview-column${fullView ? ' surface-preview-full-view' : ''}`} aria-label="Surface artwork preview">
          <div className="surface-preview-heading">
            <div>
              <strong>
                {cubeFspOpen
                  ? 'Cube fuzzy shape packing'
                  : settings.geometryMode === 'polyhedron'
                  ? polyhedronSummary?.name ?? 'Polyhedron'
                  : settings.surface === 'dini'
                    ? 'Dini surface'
                    : settings.surface === 'pseudosphere'
                      ? 'Pseudosphere'
                      : 'Klein bottle immersion'}
              </strong>
              <span>
                {settings.geometryMode === 'polyhedron'
                  ? 'Solid mode · shared camera, material, tile, and export tools'
                  : 'One projected artwork tile · use Pan or Rotate mode'}
              </span>
            </div>
            <span className="surface-preview-chip">
              {cubeFspOpen ? 'SQUARE SEARCH · HDTV LATER' : settings.tileShape === 'square' ? '1:1 TILE' : '16:9 TILE'}
            </span>
          </div>
          <div className="surface-preview-tools" aria-label="Preview appearance and gestures">
            <div className="surface-tool-group" role="group" aria-label="Graham Bell history">
              <button
                className="surface-tool-button"
                type="button"
                aria-label="Undo studio change"
                title="Undo the last studio change"
                disabled={!canUndoStudio}
                onClick={handleUndo}
                data-studio-history-action="undo"
                data-testid="surface-studio-undo"
              >
                <Undo2 size={13} /> Undo
              </button>
              <button
                className="surface-tool-button"
                type="button"
                aria-label="Redo studio change"
                title="Redo the last undone studio change"
                disabled={!canRedoStudio}
                onClick={handleRedo}
                data-studio-history-action="redo"
                data-testid="surface-studio-redo"
              >
                <Redo2 size={13} /> Redo
              </button>
            </div>
            <button
              className="surface-tool-button"
              type="button"
              onClick={handleFitView}
              title="Recenter and fit the preview"
              data-testid="surface-fit-view"
            >
              Fit view
            </button>
            <select
              className="surface-tool-select"
              aria-label="Background source"
              value={settings.backgroundMode}
              onChange={event => handleBackgroundModeChange(event.currentTarget.value as SurfaceRenderSettings['backgroundMode'])}
              data-testid="surface-background-source"
            >
              <option value="checker">Background: checkerboard</option>
              <option value="image">Background: camera roll</option>
              <option value="solid">Background: surface color</option>
            </select>
            {settings.backgroundMode === 'solid' && (
              <label className="surface-tool-color">
                Background
                <input
                  type="color"
                  aria-label="Background surface color"
                  value={settings.backgroundColor}
                  onChange={event => setField('backgroundColor', event.currentTarget.value)}
                />
              </label>
            )}
            {settings.backgroundMode === 'image' && (
              <div className="surface-tool-group" role="group" aria-label="Background image">
                <button className="surface-tool-button" type="button" onClick={handleUploadBackground}>
                  {hasBackgroundImage ? 'Replace background image' : 'Choose background image'}
                </button>
                {hasBackgroundImage && (
                  <button className="surface-tool-button" type="button" onClick={handleClearBackground}>
                    Clear
                  </button>
                )}
              </div>
            )}
            <button
              className="surface-tool-button"
              type="button"
              onClick={() => setBackgroundSettingsOpen(true)}
              data-testid="surface-background-settings"
            >
              Background settings
            </button>
            <button
              className="surface-tool-button"
              type="button"
              aria-label={selectionHighlightsVisible ? 'Hide selection circles' : 'Show selection circles'}
              aria-pressed={selectionHighlightsVisible}
              onClick={() => setSelectionHighlightsVisible(visible => !visible)}
              data-testid="surface-selection-highlights"
            >
              {selectionHighlightsVisible ? 'Hide selection circles' : 'Show selection circles'}
            </button>
            <select
              className="surface-tool-select"
              aria-label="Object fill source"
              value={settings.material}
              onChange={event => handleObjectFillChange(event.currentTarget.value as 'checker' | 'image' | 'solid')}
              data-testid="surface-object-source"
            >
              <option value="checker">Object: checkerboard</option>
              <option value="image">Object: camera roll</option>
              <option value="solid">Object: solid color</option>
            </select>
            {settings.material === 'image' && (
              <button
                className="surface-tool-button"
                type="button"
                onClick={handleUploadTexture}
                data-testid="surface-object-upload"
              >
                {hasTexture ? 'Replace object image' : 'Upload object image'}
              </button>
            )}
            {(cubeFspOpen || settings.geometryMode === 'polyhedron') && (
              <>
                <label className="surface-tool-color">
                  Object
                  <input
                    type="color"
                    aria-label="Object color"
                    title={settings.polyhedronColorMode === 'source'
                      ? 'Used for solid fill when Color by is set to fill source'
                      : 'Tints the selected face palette when Base tint is on'}
                    disabled={settings.polyhedronColorMode !== 'source' && !settings.polyhedronPaletteTintEnabled}
                    value={settings.solidColor}
                    onChange={event => setField('solidColor', event.currentTarget.value)}
                  />
                </label>
                {settings.polyhedronColorMode !== 'source' && (
                  <button
                    className="surface-tool-button"
                    type="button"
                    aria-label="Toggle palette base tint"
                    aria-pressed={settings.polyhedronPaletteTintEnabled}
                    onClick={() => setField('polyhedronPaletteTintEnabled', !settings.polyhedronPaletteTintEnabled)}
                  >
                    Base tint {settings.polyhedronPaletteTintEnabled ? 'on' : 'off'}
                  </button>
                )}
                <select
                  className="surface-tool-select"
                  aria-label="Face coloring mode"
                  title="Conway generation and face-size colors also appear in the flat net"
                  value={settings.polyhedronColorMode}
                  onChange={event => setField('polyhedronColorMode', event.currentTarget.value as SurfaceRenderSettings['polyhedronColorMode'])}
                >
                  <option value="source">Color by: fill source</option>
                  <option value="conway">Color by: Conway generations</option>
                  <option value="size">Color by: face size</option>
                  <option value="adjacency">Color by: adjacent faces</option>
                </select>
                <select
                  className="surface-tool-select"
                  aria-label="Face color palette"
                  value={settings.polyhedronPalette}
                  onChange={event => setField('polyhedronPalette', event.currentTarget.value as PolyhedronPaletteMode)}
                >
                  <option value="primaries">Palette: primaries</option>
                  <option value="black-white">Palette: black &amp; white</option>
                  <option value="organic">Palette: organic</option>
                  <option value="tibetan">Palette: Tibetan tapestry</option>
                  <option value="four-color">Palette: four-color map</option>
                </select>
                <label
                  className="surface-tool-toggle"
                  title="Boost palette saturation and contrast while keeping the scene lighting"
                >
                  <input
                    type="checkbox"
                    aria-label="Vivid palette colors"
                    checked={settings.vividPalette}
                    disabled={settings.polyhedronColorMode === 'source'}
                    onChange={event => setField('vividPalette', event.currentTarget.checked)}
                    data-testid="surface-vivid-palette"
                  />
                  Vivid
                </label>
                <button
                  className="surface-tool-button"
                  type="button"
                  aria-label="Edit palette colors"
                  title="Edit individual colors or shift the whole palette"
                  onClick={() => setPaletteEditorOpen(true)}
                >
                  <Palette size={13} /> Edit colors
                </button>
                {settings.polyhedronColorMode === 'conway' && polyhedronData && (
                  <div style={{ flexBasis: '100%', padding: '6px 0' }}>
                    <ConwayColorLegend data={polyhedronData} colors={palettePreviewColors} />
                  </div>
                )}
              </>
            )}
            <MeshAppearanceControls color={settings.meshColor} width={settings.meshLineWidth}
              onColorChange={(color) => setField('meshColor', color)}
              onWidthChange={(width) => setField('meshLineWidth', width)} />
            <div className="surface-tool-group" role="group" aria-label="Surface display mode">
              {([
                ['surface', 'Surface'],
                ['mesh', 'Mesh'],
                ['overlay', 'Overlay'],
              ] as Array<[SurfaceDisplayMode, string]>).map(([mode, label]) => (
                <button
                  key={mode}
                  className="surface-tool-button"
                  type="button"
                  aria-pressed={settings.displayMode === mode}
                  onClick={() => handleDisplayModeChange(mode)}
                  data-testid={`surface-display-${mode}`}
                >
                  {label}
                </button>
              ))}
              {!cubeFspOpen && settings.geometryMode === 'polyhedron' && (
                <button
                  className="surface-tool-button"
                  type="button"
                  aria-pressed={settings.netView}
                  onClick={handleNetViewToggle}
                  data-testid="surface-net-toggle"
                  disabled={flatNetUnavailable}
                  title={flatNetUnavailable
                    ? 'Flat net is unavailable for a multi-object set or live physics scene.'
                    : 'Show the unfolded net for this solid'}
                >
                  Flat net
                </button>
              )}
              <div className="surface-tool-group" role="group" aria-label="Artwork boundary mode" data-testid="surface-scene-boundary">
                <button
                  className="surface-tool-button"
                  type="button"
                  aria-label="Toroidal wrapping"
                  aria-pressed={settings.toroidalWrap}
                  title="Repeat the artwork or physics volume across its edges"
                  onClick={() => setSettings(current => ({
                    ...current,
                    toroidalWrap: true,
                    theaterRoomEnabled: false,
                  }))}
                  data-testid="surface-toroidal-toggle"
                >
                  Toroidal
                </button>
                <button
                  className="surface-tool-button"
                  type="button"
                  aria-label="Non-toroidal flat background"
                  aria-pressed={!settings.toroidalWrap && !settings.theaterRoomEnabled}
                  title="Use finite boundaries with a flat background and no Theater room"
                  onClick={() => setSettings(current => ({
                    ...current,
                    toroidalWrap: false,
                    theaterRoomEnabled: false,
                  }))}
                  data-testid="scene-boundary-nontoroidal"
                >
                  Non-toroidal
                </button>
                <button
                  className="surface-tool-button"
                  type="button"
                  aria-label="Theater boundary"
                  aria-pressed={!settings.toroidalWrap && settings.theaterRoomEnabled}
                  title="Show the locked Theater frame around the active artwork"
                  onClick={() => setSettings(current => ({
                    ...current,
                    toroidalWrap: false,
                    theaterRoomEnabled: true,
                  }))}
                  data-testid="scene-boundary-theater"
                >
                  Theater
                </button>
              </div>
            </div>
            <div className="surface-tool-group" role="group" aria-label="Drag interaction mode">
              <button
                className="surface-tool-button"
                type="button"
                aria-pressed={interactionMode === 'pan'}
                onClick={() => handleInteractionModeChange('pan')}
                title={scatterAttractActive || scatterAttractFrozen
                  ? 'Drag to move the selected object or collection; the Theater and camera remain fixed'
                  : 'Drag to pan the artwork'}
              >
                Pan
              </button>
              <button
                className="surface-tool-button surface-rotate-button"
                type="button"
                aria-pressed={interactionMode === 'rotate'}
                onClick={() => handleInteractionModeChange('rotate')}
                title={scatterAttractActive || scatterAttractFrozen
                  ? 'Drag to rotate the selected object or collection; the Theater and camera remain fixed'
                  : 'One finger rotates; two-finger drag pans; pinch zooms'}
                aria-label={interactionMode === 'rotate'
                  ? 'Rotate mode on. One finger rotates; two fingers pan and pinch to zoom.'
                  : 'Switch to Rotate mode. One finger rotates; two fingers pan and pinch to zoom.'}
                data-testid="surface-interaction-rotate"
              >
                Rotate
              </button>
              <span className="surface-gesture-hint">2 fingers pan</span>
            </div>
            <label className="surface-tool-color">
              Camera view
              <select
                className="surface-tool-select"
                aria-label="Scene camera view"
                value={settings.sceneCameraMode ?? 'auto'}
                onChange={event => setField('sceneCameraMode', event.currentTarget.value as SurfaceRenderSettings['sceneCameraMode'])}
                data-testid="surface-scene-camera"
              >
                <option value="auto">Auto view</option>
                <option value="perspective">Perspective</option>
                <option value="oblique">Oblique</option>
                <option value="isometric">Isometric</option>
              </select>
            </label>
            <button
              className="surface-tool-button surface-large-view-toggle"
              type="button"
              onClick={() => setFullView(value => !value)}
              aria-label={fullView ? 'Return to smaller view' : 'Open large recording view'}
              title={fullView ? 'Return to the normal editing view (Escape)' : 'Enlarge the preview for viewing or recording'}
              data-testid="surface-large-view"
            >
              {fullView ? '×' : 'Large view'}
            </button>
            <span id="cube-fsp-photo-slot" style={{ display: 'contents' }} />
            <button
              className="surface-tool-button"
              type="button"
              onClick={handleExport}
              disabled={exporting}
              title={settings.geometryMode === 'polyhedron' && settings.netView
                ? 'Export the current flat net as a JPEG'
                : 'Export the current artwork as a JPEG'}
              aria-label={settings.geometryMode === 'polyhedron' && settings.netView
                ? 'Export flat net image'
                : 'Export image'}
              data-testid="surface-preview-export"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Download size={13} />
              {exporting ? 'Saving…' : 'Export image'}
            </button>
          </div>
          <div
            ref={stageRef}
            className={`surface-preview-stage${settings.theaterRoomEnabled ? ' surface-preview-stage-theater' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <CubeFspWorkspace
              open={cubeFspOpen}
              onOpenChange={setCubeFspOpen}
              onFaceOnReset={handleFaceOnReset}
              onLayerChange={handleCubeFspLayerChange}
            />
            {(cubeFspOpen || !(settings.geometryMode === 'polyhedron' && settings.netView)) && (
              <div
                className="surface-canvas-frame"
                data-testid="surface-canvas-frame"
                style={{
                  width: cubeFspOpen || settings.tileShape === 'square'
                    ? 'min(100%, 100cqh)'
                    : 'min(100%, calc(100cqh * 16 / 9))',
                  maxWidth: !settings.toroidalWrap
                    ? '100%'
                     : cubeFspOpen || settings.tileShape === 'square'
                      ? 'min(100%, 76vh, 56.25cqw)'
                      : 'min(100%, calc(76vh * 16 / 9))',
                  maxHeight: '100%',
                  aspectRatio: cubeFspOpen || settings.tileShape === 'square' ? '1 / 1' : '16 / 9',
                  backgroundColor: settings.backgroundColor,
                }}
              >
                <canvas
                  ref={outputRef}
                  data-testid="canvas-surface-preview"
                  className="surface-preview-canvas"
                  style={{ backgroundColor: settings.backgroundColor }}
                  aria-label={scatterAttractActive || scatterAttractFrozen
                    ? 'Tap a solid to select it; drag to move it; pinch to resize; twist to rotate'
                    : interactionMode === 'rotate'
                      ? 'Drag to rotate the artwork; pinch to zoom'
                      : 'Drag to pan the artwork; pinch to zoom'}
                />
              </div>
            )}
            {!cubeFspOpen && settings.geometryMode === 'polyhedron' && settings.netView && (
              <PolyhedronNetCanvas
                data={polyhedronData}
                settings={settings}
                imageTexture={imageTileRef.current}
                backgroundImage={backgroundImageRef.current}
                onLayout={handleNetLayoutChange}
              />
            )}
          </div>
          <div className="surface-preview-caption">
            {settings.geometryMode === 'polyhedron' && settings.netView ? (
              <>
                <span>
                  FLAT NET · {netLayout
                    ? `${netLayout.faces.length} faces · ${netLayout.overlappingPairs === 0 ? 'no face overlaps' : `${netLayout.overlappingPairs} overlaps`}`
                    : 'preparing layout'}
                </span>
                <span>
                  Solid edges are cuts · dashed are folds · toroidal repeat {settings.toroidalWrap ? 'on' : 'off'}
                </span>
              </>
            ) : (
              <>
                <span>{settings.toroidalWrap ? 'EDGE WRAPPING ON' : 'EDGE WRAPPING OFF'}</span>
                <span>3D view · 2D tile composition</span>
              </>
            )}
          </div>
          {renderError && <div className="surface-error" role="alert">{renderError}</div>}
          {polyhedronError && settings.geometryMode === 'polyhedron' && (
            <div className="surface-error" role="alert">{polyhedronError}</div>
          )}
          {netError && settings.geometryMode === 'polyhedron' && settings.netView && (
            <div className="surface-error" role="alert">{netError}</div>
          )}
          {textureError && <div className="surface-error" role="alert">{textureError}</div>}
          {backgroundError && <div className="surface-error" role="alert">{backgroundError}</div>}
          {exportMessage && <div className="surface-export-status" role="status">{exportMessage}</div>}
          {exporting && <div className="surface-export-status" role="status">Preparing full-resolution tile…</div>}
        </section>

        <SurfaceEditorControls {...controlProps} />
        </div>
      </div>

      {sdfWorkshopOpen && (
        <SdfWorkshop
          fallbackRecipe={sdfLastRecipe.current}
          stretch={[settings.stretchX, settings.stretchY, settings.stretchZ]}
          onClose={() => setSdfWorkshopOpen(false)}
          onSend={publishWorkshopMesh}
          libraryOpenRequest={libraryOpenRequest}
          stageItems={libraryStages.current.get(settings.polyhedronRecipe)?.items ?? []}
          onAddStage={addLibraryStageObject}
          onRemoveStage={removeLibraryStageObject}
          onClearStage={() => removeLibraryStageObject()}
          paletteSnapshot={{
            polyhedronPalette: settings.polyhedronPalette,
            vividPalette: settings.vividPalette,
            polyhedronPaletteOverrides: settings.polyhedronPaletteOverrides,
            polyhedronPaletteHueShifts: settings.polyhedronPaletteHueShifts,
          }}
          onRestorePalettes={palettes => {
            beginStudioTransaction();
            setSettings(current => ({
              ...current,
              polyhedronPalette: palettes.polyhedronPalette,
              vividPalette: palettes.vividPalette,
              polyhedronPaletteOverrides: { ...palettes.polyhedronPaletteOverrides },
              polyhedronPaletteHueShifts: { ...palettes.polyhedronPaletteHueShifts },
            }));
            scheduleStudioTransaction(60);
          }}
        />
      )}

      <input
        ref={fileInputRef}
        className="surface-texture-input"
        data-testid="surface-tile-image-input"
        type="file"
        accept="image/*"
        aria-label="Choose an image texture from Photos or Files"
        onChange={handleFileChange}
      />
      <input
        ref={backgroundFileInputRef}
        className="surface-texture-input"
        data-testid="surface-background-image-input"
        type="file"
        accept="image/*"
        aria-label="Choose a background image"
        onChange={handleBackgroundFileChange}
      />
      <Dialog open={backgroundSettingsOpen} onOpenChange={setBackgroundSettingsOpen}>
        <DialogContent className="max-w-lg border-slate-700 bg-slate-950 text-slate-100">
          <DialogHeader>
            <DialogTitle>Background appearance</DialogTitle>
            <DialogDescription className="text-slate-400">
              These background controls are independent of the object’s material and texture.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm">
            <span>Surface color</span>
            <input
              type="color"
              aria-label="Background surface color"
              value={settings.backgroundColor}
              onChange={event => setField('backgroundColor', event.currentTarget.value)}
              style={{ width: 42, height: 30, border: 0, background: 'transparent', padding: 0 }}
            />
          </label>
          {settings.backgroundMode === 'checker' && (
            <>
              <label className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm">
                <span>Checker light</span>
                <input type="color" aria-label="Background checker light color"
                  value={settings.backgroundCheckerLight}
                  onChange={event => setField('backgroundCheckerLight', event.currentTarget.value)}
                  style={{ width: 42, height: 30, border: 0, background: 'transparent', padding: 0 }} />
              </label>
              <label className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm">
                <span>Checker dark</span>
                <input type="color" aria-label="Background checker dark color"
                  value={settings.backgroundCheckerDark}
                  onChange={event => setField('backgroundCheckerDark', event.currentTarget.value)}
                  style={{ width: 42, height: 30, border: 0, background: 'transparent', padding: 0 }} />
              </label>
              <label className="grid gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm">
                <span className="flex items-center justify-between">
                  <span>Checker size</span>
                  <output>{settings.backgroundCheckerSize} squares across</output>
                </span>
                <input type="range" aria-label="Background checker size" min="1" max="64" step="1"
                  value={settings.backgroundCheckerSize}
                  onChange={event => setField('backgroundCheckerSize', Number(event.currentTarget.value))}
                  className="w-full accent-teal-400" />
              </label>
            </>
          )}
          {settings.backgroundMode === 'image' && (
            <div className="grid gap-3 rounded-lg border border-slate-700 bg-slate-900 p-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>{hasBackgroundImage ? 'Background image loaded' : 'Choose an image from your camera roll'}</span>
                <button className="surface-tool-button" type="button" onClick={handleUploadBackground}>
                  {hasBackgroundImage ? 'Replace image' : 'Choose image'}
                </button>
              </div>
              <label className="grid gap-2 text-sm">
                <span className="flex items-center justify-between">
                  <span>Image size</span>
                  <output>{settings.backgroundImageScale}%</output>
                </span>
                <input type="range" aria-label="Background image size" min="25" max="300" step="1"
                  value={settings.backgroundImageScale}
                  onChange={event => setField('backgroundImageScale', Number(event.currentTarget.value))}
                  className="w-full accent-teal-400" />
                <span className="text-xs text-slate-400">100% fills the tile; larger values zoom and crop.</span>
              </label>
            </div>
          )}
          <DialogFooter>
            <button className="surface-tool-button" type="button" onClick={() => setBackgroundSettingsOpen(false)}>
              Done
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={paletteEditorOpen} onOpenChange={setPaletteEditorOpen}>
        <DialogContent className="max-w-xl border-slate-700 bg-slate-950 text-slate-100">
          <DialogHeader>
            <DialogTitle>Edit {PALETTE_LABELS[settings.polyhedronPalette]} palette</DialogTitle>
            <DialogDescription className="text-slate-400">
              Change a swatch, or shift every swatch together. Edits update the 3D faces and flat net.
            </DialogDescription>
          </DialogHeader>
          <div
            aria-label="Palette color swatches"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: 8,
              maxHeight: '42vh',
              overflowY: 'auto',
              padding: 2,
            }}
          >
            {paletteBaseColors.map((color, index) => (
              <label
                key={`${settings.polyhedronPalette}-${index}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto',
                  alignItems: 'center',
                  gap: 8,
                  border: '1px solid rgba(148,163,184,.2)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  background: '#0b171b',
                  fontSize: 12,
                }}
              >
                <span>Color {index + 1}</span>
                <input
                  type="color"
                  aria-label={`Palette color ${index + 1}`}
                  value={color}
                  onChange={event => updatePaletteSwatch(index, event.currentTarget.value)}
                  style={{ width: 38, height: 28, border: 0, background: 'transparent', padding: 0 }}
                />
                <span
                  aria-live="polite"
                  style={{
                    gridColumn: '1 / -1',
                    borderRadius: 4,
                    padding: '3px 6px',
                    background: palettePreviewColors[index],
                    color: paletteTextColor(palettePreviewColors[index]),
                    fontSize: 10,
                    fontFamily: 'monospace',
                  }}
                >
                  {palettePreviewColors[index]}
                </span>
              </label>
            ))}
          </div>
          {settings.polyhedronColorMode === 'conway' && polyhedronData && (
            <ConwayColorLegend data={polyhedronData} colors={palettePreviewColors} />
          )}
          {settings.polyhedronColorMode === 'size' && (
            <div className="flex flex-wrap items-center gap-1 text-xs text-slate-400" aria-label="Face size color range">
              <span>Small</span>
              {palettePreviewColors.map((color, index) => (
                <span
                  key={`${color}-${index}`}
                  aria-hidden="true"
                  style={{ width: 20, height: 10, borderRadius: 3, background: color }}
                />
              ))}
              <span>Large</span>
            </div>
          )}
          <label className="block space-y-2">
            <span className="flex items-center justify-between text-sm">
              <span>Shift hue for all colors</span>
              <output aria-live="polite">{paletteHueShift > 0 ? '+' : ''}{paletteHueShift}°</output>
            </span>
            <input
              type="range"
              aria-label="Shift all palette hues"
              min="-180"
              max="180"
              step="1"
              value={paletteHueShift}
              onChange={event => updatePaletteHueShift(Number(event.currentTarget.value))}
              className="w-full accent-teal-400"
            />
          </label>
          <DialogFooter className="flex-row justify-between">
            <button
              className="surface-tool-button"
              type="button"
              onClick={resetCurrentPalette}
            >
              Reset palette colors
            </button>
            <button
              className="surface-tool-button"
              type="button"
              onClick={() => setPaletteEditorOpen(false)}
            >
              Done
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
