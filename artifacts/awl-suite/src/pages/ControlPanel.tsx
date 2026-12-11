import React from 'react';
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Home, Download, Plus, Minus, Eye, EyeOff, Video, Square, Settings, Paintbrush, Tornado, Contrast, AlignJustify, GripHorizontal, ArrowLeftRight, Undo2, Redo2, Pipette } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import type { BrushShape } from "./app6/stampUtils";
import type { PendulumState, GravNode, MoonObject } from "./app6/types";
import { GravityPenPanel } from './app6/panels/GravityPenPanel';
import { EffectsPanel } from './app6/panels/EffectsPanel';
import { PendulumPanel } from './app6/panels/PendulumPanel';
import { ExportPanel } from './app6/panels/ExportPanel';
import { PanelChrome } from './app6/ui/PanelChrome';
import { DrawModePanel } from './app6/panels/DrawModePanel';
import type { EnsoPalette } from './app6/ensoStyle';
import type { RecursiveEnsoSlot } from './app6/recursiveEnsoLibrary';

interface ControlPanelProps {
  kolamActive?: boolean;
  simplify?: import('./app6/panels/ExportPanel').SimplifyControls;
  // Constants
  TORUS_SIZE: number;
  TORUS_HEIGHT?: number;
  frameFormat?: 'square' | 'hdtv';
  onFrameFormat?: (format: 'square' | 'hdtv') => void;
  GOLDEN_ANGLES: number[];
  // Physics state
  gravity: number; setGravity: React.Dispatch<React.SetStateAction<number>>;
  coupledPhysics: boolean; setCoupledPhysics: React.Dispatch<React.SetStateAction<boolean>>;
  pendulums: PendulumState[];
  addPendulum: () => void;
  removePendulum: () => void;
  updatePendulum: (i: number, updates: Partial<PendulumState>) => void;
  isFrozen: boolean; setIsFrozen: React.Dispatch<React.SetStateAction<boolean>>;
  speed: number; setSpeed: React.Dispatch<React.SetStateAction<number>>;
  speedRangeRef: React.MutableRefObject<{ min: number; max: number; decay: number }>;
  step: (dt: number) => void;
  draw: () => void;
  // Canvas draw state
  drawMode: boolean; setDrawMode: React.Dispatch<React.SetStateAction<boolean>>;
  drawOnTop: boolean; toggleDrawOnTop: () => void;
  drawingPaused: boolean; setDrawingPaused: React.Dispatch<React.SetStateAction<boolean>>;
  lineWidth: number; setLineWidth: React.Dispatch<React.SetStateAction<number>>;
  lineWidthText: string; setLineWidthText: React.Dispatch<React.SetStateAction<string>>;
  lineCap: "round" | "square" | "butt"; setLineCap: React.Dispatch<React.SetStateAction<"round" | "square" | "butt">>;
  lineOpacity: number; setLineOpacity: React.Dispatch<React.SetStateAction<number>>;
  fineOpacity: number; setFineOpacity: React.Dispatch<React.SetStateAction<number>>;
  fineOpacityDelayRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  fineOpacityIntervalRef: React.MutableRefObject<ReturnType<typeof setInterval> | null>;
  blendMode: GlobalCompositeOperation | "invert"; setBlendMode: React.Dispatch<React.SetStateAction<GlobalCompositeOperation | "invert">>;
  brushShape: BrushShape; setBrushShape: React.Dispatch<React.SetStateAction<BrushShape>>;
  ensoBrushEnabled: boolean; setEnsoBrushEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  recursiveEnsoEnabled: boolean; setRecursiveEnsoEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  recursiveEnsoRenderMode: "line" | "enso"; setRecursiveEnsoRenderMode: React.Dispatch<React.SetStateAction<"line" | "enso">>;
  recursiveEnsoBatch: import("./app6/recursiveEnsoBatch").RecursiveBatchControls;
  recursiveEnsoStatus: string; recursiveEnsoIsCapturing: boolean; recursiveEnsoTarget: "self" | "guide"; setRecursiveEnsoTarget: React.Dispatch<React.SetStateAction<"self" | "guide">>;
  recursiveEnsoUseRememberedSequence: boolean; setRecursiveEnsoUseRememberedSequence: React.Dispatch<React.SetStateAction<boolean>>;
  recursiveEnsoLevel: number; recursiveEnsoError: string;
  recursiveEnsoAnchors: { a: { x: number; y: number } | null; b: { x: number; y: number } | null };
  recursiveEnsoMotifCount: number; recursiveEnsoGuideCount: number;
  recursiveEnsoSlots: Array<RecursiveEnsoSlot | null>; recursiveEnsoSelectedSlot: number;
  recursiveEnsoBasisSlots: Array<RecursiveEnsoSlot | null>; recursiveEnsoSelectedBasis: number;
  recursiveEnsoEditor: "motif" | "basis";
  selectRecursiveBasisSlot: (id: number) => void; deleteRecursiveBasisSlot: () => void;
  selectRecursiveSlot: (id: number) => void; deleteRecursiveSlot: () => void;
  recursiveEnsoSequenceDraft: string; setRecursiveEnsoSequenceDraft: React.Dispatch<React.SetStateAction<string>>;
  rememberRecursiveSequence: () => void; clearRecursiveSequence: () => void;
  recursiveEnsoVisibleLevels: boolean[]; setRecursiveEnsoVisibleLevels: React.Dispatch<React.SetStateAction<boolean[]>>;
  recursiveEnsoLevelTints: string[]; setRecursiveEnsoLevelTints: React.Dispatch<React.SetStateAction<string[]>>;
  recursiveEnsoLevelMix: number[]; setRecursiveEnsoLevelMix: React.Dispatch<React.SetStateAction<number[]>>;
  startRecursiveMotif: () => void; stopRecursiveCapture: () => void; startRecursiveGuide: () => void;
  clearRecursiveMotif: () => void; pickRecursiveAnchor: (which: "a" | "b") => void; generateRecursiveEnsoLevel: () => void;
  ensoTrailBrushEnabled: boolean; setEnsoTrailBrushEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  ensoGravityBrushEnabled: boolean; setEnsoGravityBrushEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  ensoVelocitySensitive: boolean; setEnsoVelocitySensitive: React.Dispatch<React.SetStateAction<boolean>>;
  ensoVelocityResponse: number; setEnsoVelocityResponse: React.Dispatch<React.SetStateAction<number>>;
  ensoDryBrush: number; setEnsoDryBrush: React.Dispatch<React.SetStateAction<number>>;
  ensoBristleSpread: number; setEnsoBristleSpread: React.Dispatch<React.SetStateAction<number>>;
  ensoBristleDiameter: number; setEnsoBristleDiameter: React.Dispatch<React.SetStateAction<number>>;
  ensoOuterBristlesThin: boolean; setEnsoOuterBristlesThin: React.Dispatch<React.SetStateAction<boolean>>;
  ensoBristleCount: number; setEnsoBristleCount: React.Dispatch<React.SetStateAction<number>>;
  ensoBristleOpacityVariation: number; setEnsoBristleOpacityVariation: React.Dispatch<React.SetStateAction<number>>;
  ensoPalette: EnsoPalette; setEnsoPalette: React.Dispatch<React.SetStateAction<EnsoPalette>>;
  ensoSecondaryColor: string; setEnsoSecondaryColor: React.Dispatch<React.SetStateAction<string>>;
  ensoInkDepletion: boolean; setEnsoInkDepletion: React.Dispatch<React.SetStateAction<boolean>>;
  ensoOpacityFade: number; setEnsoOpacityFade: React.Dispatch<React.SetStateAction<number>>;
  stampSpacing: number; setStampSpacing: React.Dispatch<React.SetStateAction<number>>;
  stampSpacingText: string; setStampSpacingText: React.Dispatch<React.SetStateAction<string>>;
  stampButtonRef: React.MutableRefObject<HTMLButtonElement | null>;
  rotateToPath: boolean; setRotateToPath: React.Dispatch<React.SetStateAction<boolean>>;
  imageStampEnabled: boolean; setImageStampEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  imageStampSrc: string | null;
  importResMult: number; setImportResMult: React.Dispatch<React.SetStateAction<number>>;
  initAndImport: (mult: number) => void;
  pathSmoothing: number; setPathSmoothing: React.Dispatch<React.SetStateAction<number>>;
  perpendicular: boolean; setPerpendicular: React.Dispatch<React.SetStateAction<boolean>>;
  perpendicular2: boolean; setPerpendicular2: React.Dispatch<React.SetStateAction<boolean>>;
  // Rake
  rakeEnabled: boolean; setRakeEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  rakeEnabledRef: React.MutableRefObject<boolean>;
  rakeNodes: number; setRakeNodes: React.Dispatch<React.SetStateAction<number>>;
  rakeNodesRef: React.MutableRefObject<number>;
  rakeSpacing: number; setRakeSpacing: React.Dispatch<React.SetStateAction<number>>;
  rakeSpacingRef: React.MutableRefObject<number>;
  // Smear
  smearMode: boolean; setSmearMode: (v: boolean) => void;
  smearBgMix: number; setSmearBgMix: (n: number) => void;
  smearWiggle: number; setSmearWiggle: (n: number) => void;
  smearLength: number; setSmearLength: (n: number) => void;
  // Jitter
  jitterSize: boolean; setJitterSize: React.Dispatch<React.SetStateAction<boolean>>;
  jitterSizeMin: number; setJitterSizeMin: React.Dispatch<React.SetStateAction<number>>;
  jitterSizeMinText: string; setJitterSizeMinText: React.Dispatch<React.SetStateAction<string>>;
  jitterSizeMax: number; setJitterSizeMax: React.Dispatch<React.SetStateAction<number>>;
  jitterSizeMaxText: string; setJitterSizeMaxText: React.Dispatch<React.SetStateAction<string>>;
  jitterDistance: boolean; setJitterDistance: React.Dispatch<React.SetStateAction<boolean>>;
  jitterDistanceMin: number; setJitterDistanceMin: React.Dispatch<React.SetStateAction<number>>;
  jitterDistanceMinText: string; setJitterDistanceMinText: React.Dispatch<React.SetStateAction<string>>;
  jitterDistanceMax: number; setJitterDistanceMax: React.Dispatch<React.SetStateAction<number>>;
  jitterDistanceMaxText: string; setJitterDistanceMaxText: React.Dispatch<React.SetStateAction<string>>;
  // Arrow drawing
  showArrows: boolean; setShowArrows: React.Dispatch<React.SetStateAction<boolean>>;
  arrowSize: number; setArrowSize: React.Dispatch<React.SetStateAction<number>>;
  arrowSizeText: string; setArrowSizeText: React.Dispatch<React.SetStateAction<string>>;
  arrowSpacing: number; setArrowSpacing: React.Dispatch<React.SetStateAction<number>>;
  arrowSpacingText: string; setArrowSpacingText: React.Dispatch<React.SetStateAction<string>>;
  // Color
  globalColor: string; setGlobalColor: React.Dispatch<React.SetStateAction<string>>;
  globalColorActive: boolean; setGlobalColorActive: React.Dispatch<React.SetStateAction<boolean>>;
  globalColorActiveRef: React.MutableRefObject<boolean>;
  globalColorRef: React.MutableRefObject<string>;
  edgePowderEnabled: boolean; setEdgePowderEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  edgePowderWidth: number; setEdgePowderWidth: React.Dispatch<React.SetStateAction<number>>;
  edgePowderDensity: number; setEdgePowderDensity: React.Dispatch<React.SetStateAction<number>>;
  edgePowderScatter: number; setEdgePowderScatter: React.Dispatch<React.SetStateAction<number>>;
  edgePowderSoftness: number; setEdgePowderSoftness: React.Dispatch<React.SetStateAction<number>>;
  edgePowderOrganic: boolean; setEdgePowderOrganic: React.Dispatch<React.SetStateAction<boolean>>;
  reapplyEdgePowder: () => void;
  randomTrailColor: boolean; setRandomTrailColor: React.Dispatch<React.SetStateAction<boolean>>;
  alternatingColors: boolean; setAlternatingColors: React.Dispatch<React.SetStateAction<boolean>>;
  tertiaryColors: boolean; setTertiaryColors: React.Dispatch<React.SetStateAction<boolean>>;
  tertiaryDegrees: number; setTertiaryDegrees: React.Dispatch<React.SetStateAction<number>>;
  tertiaryDegreesText: string; setTertiaryDegreesText: React.Dispatch<React.SetStateAction<string>>;
  colorGradation: boolean; setColorGradation: React.Dispatch<React.SetStateAction<boolean>>;
  gradationColorA: string; setGradationColorA: React.Dispatch<React.SetStateAction<string>>;
  gradationColorB: string; setGradationColorB: React.Dispatch<React.SetStateAction<string>>;
  gradationDistance: number; setGradationDistance: React.Dispatch<React.SetStateAction<number>>;
  gradationDistanceText: string; setGradationDistanceText: React.Dispatch<React.SetStateAction<string>>;
  grColorEnabled: boolean; setGrColorEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  grColorScale: number; setGrColorScale: React.Dispatch<React.SetStateAction<number>>;
  grColorScaleText: string; setGrColorScaleText: React.Dispatch<React.SetStateAction<string>>;
  grColorSpread: number; setGrColorSpread: React.Dispatch<React.SetStateAction<number>>;
  speedBrightness: boolean; setSpeedBrightness: React.Dispatch<React.SetStateAction<boolean>>;
  brightnessOffset: number; setBrightnessOffset: React.Dispatch<React.SetStateAction<number>>;
  // Line segment / Bézier
  lineSegMode: boolean; setLineSegMode: React.Dispatch<React.SetStateAction<boolean>>;
  lineSegLastPointRef: React.MutableRefObject<{ x: number; y: number } | null>;
  bezierMode: boolean; setBezierMode: React.Dispatch<React.SetStateAction<boolean>>;
  bezierDownPosRef: React.MutableRefObject<{ x: number; y: number } | null>;
  bezierLastAnchorRef: React.MutableRefObject<{ x: number; y: number; cpOut: { x: number; y: number } } | null>;
  minSegmentLength: number; setMinSegmentLength: React.Dispatch<React.SetStateAction<number>>;
  maxSegmentLength: number; setMaxSegmentLength: React.Dispatch<React.SetStateAction<number>>;
  connectTrails: boolean; setConnectTrails: React.Dispatch<React.SetStateAction<boolean>>;
  permanentTrail: boolean; setPermanentTrail: React.Dispatch<React.SetStateAction<boolean>>;
  // Auto-draw
  isAutoDrawing: boolean;
  startAutoDrawing: () => void;
  stopAutoDrawing: () => void;
  // Golden branch
  goldenBranchEnabled: boolean; setGoldenBranchEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  goldenBranchAngle: number; setGoldenBranchAngle: React.Dispatch<React.SetStateAction<number>>;
  goldenBranchAngleText: string; setGoldenBranchAngleText: React.Dispatch<React.SetStateAction<string>>;
  goldenBranchAngleVariance: number; setGoldenBranchAngleVariance: React.Dispatch<React.SetStateAction<number>>;
  goldenBranchLengthMode: "shrink" | "random"; setGoldenBranchLengthMode: React.Dispatch<React.SetStateAction<"shrink" | "random">>;
  goldenBranchPlacement: "single" | "multiple"; setGoldenBranchPlacement: React.Dispatch<React.SetStateAction<"single" | "multiple">>;
  runGoldenBranch: () => void;
  // Arc mode
  arcMode: boolean; setArcMode: React.Dispatch<React.SetStateAction<boolean>>;
  arcStartDeg: number; setArcStartDeg: React.Dispatch<React.SetStateAction<number>>;
  arcStartText: string; setArcStartText: React.Dispatch<React.SetStateAction<string>>;
  arcEndDeg: number; setArcEndDeg: React.Dispatch<React.SetStateAction<number>>;
  arcEndText: string; setArcEndText: React.Dispatch<React.SetStateAction<string>>;
  // Custom angles
  enabledAngles: { [key: number]: boolean }; setEnabledAngles: React.Dispatch<React.SetStateAction<{ [key: number]: boolean }>>;
  customAngle1: number | null; setCustomAngle1: React.Dispatch<React.SetStateAction<number | null>>;
  customAngle1Enabled: boolean; setCustomAngle1Enabled: React.Dispatch<React.SetStateAction<boolean>>;
  customAngle1Text: string; setCustomAngle1Text: React.Dispatch<React.SetStateAction<string>>;
  customAngle2: number | null; setCustomAngle2: React.Dispatch<React.SetStateAction<number | null>>;
  customAngle2Enabled: boolean; setCustomAngle2Enabled: React.Dispatch<React.SetStateAction<boolean>>;
  customAngle2Text: string; setCustomAngle2Text: React.Dispatch<React.SetStateAction<string>>;
  customAngle3: number | null; setCustomAngle3: React.Dispatch<React.SetStateAction<number | null>>;
  customAngle3Enabled: boolean; setCustomAngle3Enabled: React.Dispatch<React.SetStateAction<boolean>>;
  customAngle3Text: string; setCustomAngle3Text: React.Dispatch<React.SetStateAction<string>>;
  // Dash mode
  dashEnabled: boolean; setDashEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  dashGREnabled: boolean; setDashGREnabled: React.Dispatch<React.SetStateAction<boolean>>;
  dashOnLength: number; setDashOnLength: React.Dispatch<React.SetStateAction<number>>;
  dashOnLengthText: string; setDashOnLengthText: React.Dispatch<React.SetStateAction<string>>;
  dashOffLength: number; setDashOffLength: React.Dispatch<React.SetStateAction<number>>;
  dashOffLengthText: string; setDashOffLengthText: React.Dispatch<React.SetStateAction<string>>;
  // Velocity width
  velocityWidth: boolean; setVelocityWidth: React.Dispatch<React.SetStateAction<boolean>>;
  velocityWidthMin: number; setVelocityWidthMin: React.Dispatch<React.SetStateAction<number>>;
  velocityWidthMinText: string; setVelocityWidthMinText: React.Dispatch<React.SetStateAction<string>>;
  velocityWidthMax: number; setVelocityWidthMax: React.Dispatch<React.SetStateAction<number>>;
  velocityWidthMaxText: string; setVelocityWidthMaxText: React.Dispatch<React.SetStateAction<string>>;
  velocityWidthReverse: boolean; setVelocityWidthReverse: React.Dispatch<React.SetStateAction<boolean>>;
  velocityWidthRangeRef: React.MutableRefObject<{ min: number; max: number; decay: number; totalDistance: number }>;
  // Alternate pixels
  alternatePixels: number; setAlternatePixels: React.Dispatch<React.SetStateAction<number>>;
  alternatePixelsText: string; setAlternatePixelsText: React.Dispatch<React.SetStateAction<string>>;
  // Background
  bgColor: string; setBgColor: React.Dispatch<React.SetStateAction<string>>;
  bgTransparent: boolean; setBgTransparent: React.Dispatch<React.SetStateAction<boolean>>;
  fadeFactor: number; setFadeFactor: React.Dispatch<React.SetStateAction<number>>;
  // Effects
  antiAliasing: boolean; setAntiAliasing: React.Dispatch<React.SetStateAction<boolean>>;
  applyNoiseFilter: () => void;
  noisePercentage: number; setNoisePercentage: React.Dispatch<React.SetStateAction<number>>;
  noisePixelSize: number; setNoisePixelSize: React.Dispatch<React.SetStateAction<number>>;
  noiseOpacity: number; setNoiseOpacity: React.Dispatch<React.SetStateAction<number>>;
  noiseClumping: number; setNoiseClumping: React.Dispatch<React.SetStateAction<number>>;
  noiseFrequencyVariation: number; setNoiseFrequencyVariation: React.Dispatch<React.SetStateAction<number>>;
  noiseZPrahaEnabled: boolean; setNoiseZPrahaEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  noiseZPrahaTrigger: number; setNoiseZPrahaTrigger: React.Dispatch<React.SetStateAction<number>>;
  applyBlurFilter: () => void;
  applyInvertFilter: () => void;
  applyContrastFilter: (strength: number, midpoint: number) => void;
  contrastStrength: number; setContrastStrength: React.Dispatch<React.SetStateAction<number>>;
  contrastMidpoint: number; setContrastMidpoint: React.Dispatch<React.SetStateAction<number>>;
  showContrastControls: boolean; setShowContrastControls: React.Dispatch<React.SetStateAction<boolean>>;
  applySelectiveBlur: (tolerance: number, shadowStr: number, midStr: number, highlightStr: number, radius: number, sharp: boolean, glow: boolean) => void;
  selectBlurRadius: number; setSelectBlurRadius: React.Dispatch<React.SetStateAction<number>>;
  selectBlurSharp: boolean; setSelectBlurSharp: React.Dispatch<React.SetStateAction<boolean>>;
  selectBlurShadows: number; setSelectBlurShadows: React.Dispatch<React.SetStateAction<number>>;
  selectBlurMids: number; setSelectBlurMids: React.Dispatch<React.SetStateAction<number>>;
  selectBlurHighlights: number; setSelectBlurHighlights: React.Dispatch<React.SetStateAction<number>>;
  selectBlurTolerance: number; setSelectBlurTolerance: React.Dispatch<React.SetStateAction<number>>;
  selectBlurGlow: boolean; setSelectBlurGlow: React.Dispatch<React.SetStateAction<boolean>>;
  applyBloom: (color: string, tol: number, str: number, radius: number) => void;
  bloomColor: string; setBloomColor: React.Dispatch<React.SetStateAction<string>>;
  bloomEyedropper: boolean; setBloomEyedropper: React.Dispatch<React.SetStateAction<boolean>>;
  bloomEyedropperRef: React.MutableRefObject<boolean>;
  bloomTol: number; setBloomTol: React.Dispatch<React.SetStateAction<number>>;
  bloomStr: number; setBloomStr: React.Dispatch<React.SetStateAction<number>>;
  // Penumbra
  penumbraSourceSize: number; setPenumbraSourceSize: React.Dispatch<React.SetStateAction<number>>;
  penumbraDistance: number; setPenumbraDistance: React.Dispatch<React.SetStateAction<number>>;
  applyPenumbraFilter: (sourceSize: number, distance: number) => void;
  // Canvas Texture
  canvasTexWaveShape: 'sine'|'square'|'zigzag'; setCanvasTexWaveShape: React.Dispatch<React.SetStateAction<'sine'|'square'|'zigzag'>>;
  canvasTexStripeWidth: number; setCanvasTexStripeWidth: React.Dispatch<React.SetStateAction<number>>;
  canvasTexWaveFreq: number; setCanvasTexWaveFreq: React.Dispatch<React.SetStateAction<number>>;
  canvasTexWaveAmplitude: number; setCanvasTexWaveAmplitude: React.Dispatch<React.SetStateAction<number>>;
  canvasTexAngle: number; setCanvasTexAngle: React.Dispatch<React.SetStateAction<number>>;
  canvasTexFiberFreq: number; setCanvasTexFiberFreq: React.Dispatch<React.SetStateAction<number>>;
  canvasTexFiberStrength: number; setCanvasTexFiberStrength: React.Dispatch<React.SetStateAction<number>>;
  canvasTexPhiScale: number; setCanvasTexPhiScale: React.Dispatch<React.SetStateAction<number>>;
  canvasTexPhiDensity: number; setCanvasTexPhiDensity: React.Dispatch<React.SetStateAction<number>>;
  canvasTexWhiteSpeckles: number; setCanvasTexWhiteSpeckles: React.Dispatch<React.SetStateAction<number>>;
  canvasTexBlackSpeckles: number; setCanvasTexBlackSpeckles: React.Dispatch<React.SetStateAction<number>>;
  canvasTexSpeckleSize: number; setCanvasTexSpeckleSize: React.Dispatch<React.SetStateAction<number>>;
  canvasTexBandContrast: number; setCanvasTexBandContrast: React.Dispatch<React.SetStateAction<number>>;
  canvasTexOpacity: number; setCanvasTexOpacity: React.Dispatch<React.SetStateAction<number>>;
  applyCanvasTexture: (waveShape: 'sine'|'square'|'zigzag', stripeWidthPx: number, waveFreq: number, waveAmplitude: number, angle: number, fiberFreq: number, fiberStrength: number, phiScale: number, phiDensity: number, whiteSpeckles: number, blackSpeckles: number, speckleSize: number, bandContrast: number, opacity: number) => void;
  // Distort
  distortMode: boolean; toggleDistortMode: () => void;
  distortOpacity: number; setDistortOpacity: React.Dispatch<React.SetStateAction<number>>;
  distortOpacityRef: React.MutableRefObject<number>;
  distortSpeed: number; setDistortSpeed: React.Dispatch<React.SetStateAction<number>>;
  distortSpeedRef: React.MutableRefObject<number>;
  distortDecay: number; setDistortDecay: React.Dispatch<React.SetStateAction<number>>;
  distortDecayRef: React.MutableRefObject<number>;
  distortMethod: 'smear' | 'pinch' | 'bloat' | 'twirl';
  setDistortMethod: (m: 'smear' | 'pinch' | 'bloat' | 'twirl') => void;
  distortGridSize: number; setDistortGridSize: (n: number) => void;
  distortRadius: number; setDistortRadius: (n: number) => void;
  distortDrawMode: boolean; setDistortDrawMode: (v: boolean) => void;
  distortDrawInk: boolean; setDistortDrawInk: (v: boolean) => void;
  distortLockAlpha: boolean; setDistortLockAlpha: (v: boolean) => void;
  distortVortex: number; setDistortVortex: React.Dispatch<React.SetStateAction<number>>;
  distortVortexRef: React.MutableRefObject<number>;
  showDistortHint: (label: string) => void;
  // Collision
  useCollision: boolean; setUseCollision: React.Dispatch<React.SetStateAction<boolean>>;
  collisionDistance: number; setCollisionDistance: React.Dispatch<React.SetStateAction<number>>;
  collisionDistanceText: string; setCollisionDistanceText: React.Dispatch<React.SetStateAction<string>>;
  collisionLayerMode: boolean; toggleCollisionLayer: () => void;
  // Bucket fill
  bucketMode: boolean; setBucketMode: React.Dispatch<React.SetStateAction<boolean>>;
  bucketFillColor: string; setBucketFillColor: React.Dispatch<React.SetStateAction<string>>;
  bucketFillMode: "flood" | "global"; setBucketFillMode: React.Dispatch<React.SetStateAction<"flood" | "global">>;
  bucketTolerance: number; setBucketTolerance: React.Dispatch<React.SetStateAction<number>>;
  // Grid / overlay
  showGrid: boolean; setShowGrid: React.Dispatch<React.SetStateAction<boolean>>;
  showPin: boolean; setShowPin: React.Dispatch<React.SetStateAction<boolean>>;
  showPendulumOverlay: boolean; setShowPendulumOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  // Export / record
  exportMultiplier: number; setExportMultiplier: React.Dispatch<React.SetStateAction<number>>;
  exportTexture: () => void;
  exportJpeg95?: () => void;
  railroad?: import('./app6/panels/ExportPanel').RailroadControls;
  pendingShareFile: File | null;
  exportShareStatus: string;
  retryExportShare: () => void;
  saveSnapshot: () => void;
  isRecording: boolean;
  startVideoRecording: () => void;
  stopVideoRecording: () => void;
  recordingTime: number;
  // Undo/redo
  canUndo: boolean; performUndo: () => void;
  canRedo: boolean; performRedo: () => void;
  clearCanvas: () => void;
  // Luminance
  commitLuminance: () => void;
  resetLuminance: () => void;
  handleLumSliderChange: (setter: (v: number) => void, value: number) => void;
  handleLumCheckboxChange: (setter: (v: boolean) => void, value: boolean) => void;
  lumBase: number; setLumBase: React.Dispatch<React.SetStateAction<number>>;
  lumAmplitude: number; setLumAmplitude: React.Dispatch<React.SetStateAction<number>>;
  lumFrequency: number; setLumFrequency: React.Dispatch<React.SetStateAction<number>>;
  lumPhase: number; setLumPhase: React.Dispatch<React.SetStateAction<number>>;
  lumKernelSize: number; setLumKernelSize: React.Dispatch<React.SetStateAction<number>>;
  lumUseConvolution: boolean; setLumUseConvolution: React.Dispatch<React.SetStateAction<boolean>>;
  lumPreviewActive: boolean;
  // HSL
  commitHsl: () => void;
  resetHsl: () => void;
  handleHslSliderChange: (setter: (v: number) => void, value: number) => void;
  hslHue: number; setHslHue: React.Dispatch<React.SetStateAction<number>>;
  hslSaturation: number; setHslSaturation: React.Dispatch<React.SetStateAction<number>>;
  hslLightness: number; setHslLightness: React.Dispatch<React.SetStateAction<number>>;
  hslPreviewActive: boolean;
  // Gravity pen
  gravityPenMode: boolean; setGravityPenMode: React.Dispatch<React.SetStateAction<boolean>>;
  gravNodes: GravNode[]; setGravNodes: React.Dispatch<React.SetStateAction<GravNode[]>>;
  gravNodesRef: React.MutableRefObject<GravNode[]>;
  selectedNodeIdx: number | null; setSelectedNodeIdx: React.Dispatch<React.SetStateAction<number | null>>;
  selectedNodeIdxRef: React.MutableRefObject<number | null>;
  selectedNodeMassText: string; setSelectedNodeMassText: React.Dispatch<React.SetStateAction<string>>;
  nextNodeIdRef: React.MutableRefObject<number>;
  moonsRef: React.MutableRefObject<MoonObject[]>;
  moonCount: number; setMoonCount: React.Dispatch<React.SetStateAction<number>>;
  selectedMoonIdx: number | null; setSelectedMoonIdx: React.Dispatch<React.SetStateAction<number | null>>;
  selectedMoonMass: number; setSelectedMoonMass: React.Dispatch<React.SetStateAction<number>>;
  selectedMoonMassText: string; setSelectedMoonMassText: React.Dispatch<React.SetStateAction<string>>;
  globalMoonMassActive: boolean; setGlobalMoonMassActive: React.Dispatch<React.SetStateAction<boolean>>;
  globalMoonMassActiveRef: React.MutableRefObject<boolean>;
  globalMoonMassValue: number; setGlobalMoonMassValue: React.Dispatch<React.SetStateAction<number>>;
  globalMoonMassValueRef: React.MutableRefObject<number>;
  globalMoonMassText: string; setGlobalMoonMassText: React.Dispatch<React.SetStateAction<string>>;
  gravG: number; setGravG: React.Dispatch<React.SetStateAction<number>>;
  gravEccentricity: number; setGravEccentricity: React.Dispatch<React.SetStateAction<number>>;
  gravMoonMassLog: number; setGravMoonMassLog: React.Dispatch<React.SetStateAction<number>>;
  gravMoonMassLogRef: React.MutableRefObject<number>;
  gravMaxSpeed: number; setGravMaxSpeed: React.Dispatch<React.SetStateAction<number>>;
  gravMinDist: number; setGravMinDist: React.Dispatch<React.SetStateAction<number>>;
  // Anchor
  anchorOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  // Show controls
  showControls: boolean;
  showImageStampPanel?: boolean; setShowImageStampPanel: React.Dispatch<React.SetStateAction<boolean>>;
}

export function ControlPanel(p: ControlPanelProps) {
  const {
    TORUS_SIZE,
    GOLDEN_ANGLES,
    addPendulum,
    alternatePixels,
    alternatePixelsText,
    alternatingColors,
    anchorOffsetRef,
    antiAliasing,
    applyBloom,
    applyBlurFilter,
    applyContrastFilter,
    applyInvertFilter,
    applyNoiseFilter,
    applySelectiveBlur,
    penumbraSourceSize, setPenumbraSourceSize,
    penumbraDistance, setPenumbraDistance,
    applyPenumbraFilter,
    canvasTexWaveShape, setCanvasTexWaveShape,
    canvasTexStripeWidth, setCanvasTexStripeWidth,
    canvasTexWaveFreq, setCanvasTexWaveFreq,
    canvasTexWaveAmplitude, setCanvasTexWaveAmplitude,
    canvasTexAngle, setCanvasTexAngle,
    canvasTexFiberFreq, setCanvasTexFiberFreq,
    canvasTexFiberStrength, setCanvasTexFiberStrength,
    canvasTexPhiScale, setCanvasTexPhiScale,
    canvasTexPhiDensity, setCanvasTexPhiDensity,
    canvasTexWhiteSpeckles, setCanvasTexWhiteSpeckles,
    canvasTexBlackSpeckles, setCanvasTexBlackSpeckles,
    canvasTexSpeckleSize, setCanvasTexSpeckleSize,
    canvasTexBandContrast, setCanvasTexBandContrast,
    canvasTexOpacity, setCanvasTexOpacity,
    applyCanvasTexture,
    arcEndDeg,
    arcEndText,
    arcMode,
    arcStartDeg,
    arcStartText,
    arrowSize,
    arrowSizeText,
    arrowSpacing,
    arrowSpacingText,
    bezierDownPosRef,
    bezierLastAnchorRef,
    bezierMode,
    bgColor,
    bgTransparent,
    blendMode,
    bloomColor,
    bloomEyedropper,
    bloomEyedropperRef,
    bloomStr,
    bloomTol,
    brightnessOffset,
    brushShape,
    ensoBrushEnabled,
    ensoTrailBrushEnabled, setEnsoTrailBrushEnabled,
    ensoGravityBrushEnabled, setEnsoGravityBrushEnabled,
    setEnsoBrushEnabled,
    bucketFillColor,
    bucketFillMode,
    bucketMode,
    bucketTolerance,
    canRedo,
    canUndo,
    clearCanvas,
    collisionDistance,
    collisionDistanceText,
    collisionLayerMode,
    colorGradation,
    commitHsl,
    commitLuminance,
    connectTrails,
    contrastMidpoint,
    contrastStrength,
    coupledPhysics,
    customAngle1,
    customAngle1Enabled,
    customAngle1Text,
    customAngle2,
    customAngle2Enabled,
    customAngle2Text,
    customAngle3,
    customAngle3Enabled,
    customAngle3Text,
    dashEnabled,
    dashGREnabled,
    dashOffLength,
    dashOffLengthText,
    dashOnLength,
    dashOnLengthText,
    distortDecay,
    distortDecayRef,
    distortMethod,
    setDistortMethod,
    distortGridSize,
    setDistortGridSize,
    distortRadius,
    setDistortRadius,
    distortDrawMode,
    setDistortDrawMode,
    distortDrawInk,
    setDistortDrawInk,
    distortLockAlpha,
    setDistortLockAlpha,
    distortMode,
    distortOpacity,
    distortOpacityRef,
    distortSpeed,
    distortSpeedRef,
    distortVortex,
    distortVortexRef,
    draw,
    drawMode,
    drawOnTop,
    drawingPaused,
    enabledAngles,
    exportMultiplier,
    exportTexture,
    fadeFactor,
    fineOpacity,
    fineOpacityDelayRef,
    fineOpacityIntervalRef,
    globalColor,
    globalColorActive,
    globalColorActiveRef,
    globalColorRef,
    globalMoonMassActive,
    globalMoonMassActiveRef,
    globalMoonMassText,
    globalMoonMassValue,
    globalMoonMassValueRef,
    goldenBranchAngle,
    goldenBranchAngleText,
    goldenBranchAngleVariance,
    goldenBranchEnabled,
    goldenBranchLengthMode,
    goldenBranchPlacement,
    grColorEnabled,
    grColorScale,
    grColorScaleText,
    grColorSpread,
    gradationColorA,
    gradationColorB,
    gradationDistance,
    gradationDistanceText,
    gravEccentricity,
    gravG,
    gravMaxSpeed,
    gravMinDist,
    gravMoonMassLog,
    gravMoonMassLogRef,
    gravNodes,
    gravNodesRef,
    gravity,
    gravityPenMode,
    handleHslSliderChange,
    handleLumCheckboxChange,
    handleLumSliderChange,
    hslHue,
    hslLightness,
    hslPreviewActive,
    hslSaturation,
    imageStampEnabled,
    imageStampSrc,
    importResMult,
    initAndImport,
    isAutoDrawing,
    isFrozen,
    isRecording,
    jitterDistance,
    jitterDistanceMax,
    jitterDistanceMaxText,
    jitterDistanceMin,
    jitterDistanceMinText,
    jitterSize,
    jitterSizeMax,
    jitterSizeMaxText,
    jitterSizeMin,
    jitterSizeMinText,
    lineCap,
    lineOpacity,
    lineSegLastPointRef,
    lineSegMode,
    lineWidth,
    lineWidthText,
    lumAmplitude,
    lumBase,
    lumFrequency,
    lumKernelSize,
    lumPhase,
    lumPreviewActive,
    lumUseConvolution,
    maxSegmentLength,
    minSegmentLength,
    moonCount,
    moonsRef,
    nextNodeIdRef,
    noiseClumping,
    noiseFrequencyVariation,
    noiseOpacity,
    noisePercentage,
    noisePixelSize,
    noiseZPrahaEnabled,
    noiseZPrahaTrigger,
    pathSmoothing,
    pendulums,
    performRedo,
    performUndo,
    permanentTrail,
    perpendicular,
    perpendicular2,
    rakeEnabled,
    rakeEnabledRef,
    rakeNodes,
    rakeNodesRef,
    rakeSpacing,
    rakeSpacingRef,
    smearMode, setSmearMode, smearBgMix, setSmearBgMix, smearWiggle, setSmearWiggle, smearLength, setSmearLength,
    randomTrailColor,
    recordingTime,
    removePendulum,
    resetHsl,
    resetLuminance,
    rotateToPath,
    runGoldenBranch,
    saveSnapshot,
    selectBlurGlow,
    selectBlurHighlights,
    selectBlurMids,
    selectBlurRadius,
    selectBlurShadows,
    selectBlurSharp,
    selectBlurTolerance,
    selectedMoonIdx,
    selectedMoonMass,
    selectedMoonMassText,
    selectedNodeIdx,
    selectedNodeIdxRef,
    selectedNodeMassText,
    setAlternatePixels,
    setAlternatePixelsText,
    setAlternatingColors,
    setAntiAliasing,
    setArcEndDeg,
    setArcEndText,
    setArcMode,
    setArcStartDeg,
    setArcStartText,
    setArrowSize,
    setArrowSizeText,
    setArrowSpacing,
    setArrowSpacingText,
    setBezierMode,
    setBgColor,
    setBgTransparent,
    setBlendMode,
    setBloomColor,
    setBloomEyedropper,
    setBloomStr,
    setBloomTol,
    setBrightnessOffset,
    setBrushShape,
    setBucketFillColor,
    setBucketFillMode,
    setBucketMode,
    setBucketTolerance,
    setCollisionDistance,
    setCollisionDistanceText,
    setColorGradation,
    setConnectTrails,
    setContrastMidpoint,
    setContrastStrength,
    setCoupledPhysics,
    setCustomAngle1,
    setCustomAngle1Enabled,
    setCustomAngle1Text,
    setCustomAngle2,
    setCustomAngle2Enabled,
    setCustomAngle2Text,
    setCustomAngle3,
    setCustomAngle3Enabled,
    setCustomAngle3Text,
    setDashEnabled,
    setDashGREnabled,
    setDashOffLength,
    setDashOffLengthText,
    setDashOnLength,
    setDashOnLengthText,
    setDistortDecay,
    setDistortOpacity,
    setDistortSpeed,
    setDistortVortex,
    setDrawMode,
    setDrawingPaused,
    setEnabledAngles,
    setExportMultiplier,
    setFadeFactor,
    setFineOpacity,
    setGlobalColor,
    setGlobalColorActive,
    setGlobalMoonMassActive,
    setGlobalMoonMassText,
    setGlobalMoonMassValue,
    setGoldenBranchAngle,
    setGoldenBranchAngleText,
    setGoldenBranchAngleVariance,
    setGoldenBranchEnabled,
    setGoldenBranchLengthMode,
    setGoldenBranchPlacement,
    setGrColorEnabled,
    setGrColorScale,
    setGrColorScaleText,
    setGrColorSpread,
    setGradationColorA,
    setGradationColorB,
    setGradationDistance,
    setGradationDistanceText,
    setGravEccentricity,
    setGravG,
    setGravMaxSpeed,
    setGravMinDist,
    setGravMoonMassLog,
    setGravNodes,
    setGravity,
    setGravityPenMode,
    setHslHue,
    setHslLightness,
    setHslSaturation,
    setImageStampEnabled,
    setImportResMult,
    setIsFrozen,
    setJitterDistance,
    setJitterDistanceMax,
    setJitterDistanceMaxText,
    setJitterDistanceMin,
    setJitterDistanceMinText,
    setJitterSize,
    setJitterSizeMax,
    setJitterSizeMaxText,
    setJitterSizeMin,
    setJitterSizeMinText,
    setLineCap,
    setLineOpacity,
    setLineSegMode,
    setLineWidth,
    setLineWidthText,
    setLumAmplitude,
    setLumBase,
    setLumFrequency,
    setLumKernelSize,
    setLumPhase,
    setLumUseConvolution,
    setMaxSegmentLength,
    setMinSegmentLength,
    setMoonCount,
    setNoiseClumping,
    setNoiseFrequencyVariation,
    setNoiseOpacity,
    setNoisePercentage,
    setNoisePixelSize,
    setNoiseZPrahaEnabled,
    setNoiseZPrahaTrigger,
    setPathSmoothing,
    setPermanentTrail,
    setPerpendicular,
    setPerpendicular2,
    setRakeEnabled,
    setRakeNodes,
    setRakeSpacing,
    setRandomTrailColor,
    setRotateToPath,
    setSelectBlurGlow,
    setSelectBlurHighlights,
    setSelectBlurMids,
    setSelectBlurRadius,
    setSelectBlurShadows,
    setSelectBlurSharp,
    setSelectBlurTolerance,
    setSelectedMoonIdx,
    setSelectedMoonMass,
    setSelectedMoonMassText,
    setSelectedNodeIdx,
    setSelectedNodeMassText,
    setShowArrows,
    setShowContrastControls,
    setShowGrid,
    setShowImageStampPanel,
    setShowPendulumOverlay,
    setShowPin,
    setSpeed,
    setSpeedBrightness,
    setStampSpacing,
    setStampSpacingText,
    setTertiaryColors,
    setTertiaryDegrees,
    setTertiaryDegreesText,
    setUseCollision,
    setVelocityWidth,
    setVelocityWidthMax,
    setVelocityWidthMaxText,
    setVelocityWidthMin,
    setVelocityWidthMinText,
    setVelocityWidthReverse,
    showArrows,
    showContrastControls,
    showControls,
    showImageStampPanel,
    showDistortHint,
    showGrid,
    showPendulumOverlay,
    showPin,
    speed,
    speedBrightness,
    speedRangeRef,
    stampButtonRef,
    stampSpacing,
    stampSpacingText,
    startAutoDrawing,
    startVideoRecording,
    step,
    stopAutoDrawing,
    stopVideoRecording,
    tertiaryColors,
    tertiaryDegrees,
    tertiaryDegreesText,
    toggleCollisionLayer,
    toggleDistortMode,
    toggleDrawOnTop,
    updatePendulum,
    useCollision,
    velocityWidth,
    velocityWidthMax,
    velocityWidthMaxText,
    velocityWidthMin,
    velocityWidthMinText,
    velocityWidthRangeRef,
    velocityWidthReverse,
  } = p;


  return (
        <PanelChrome>
          <ExportPanel
            TORUS_SIZE={TORUS_SIZE} TORUS_HEIGHT={p.TORUS_HEIGHT}
            frameFormat={p.frameFormat} onFrameFormat={p.onFrameFormat}
            exportMultiplier={exportMultiplier} setExportMultiplier={setExportMultiplier}
            exportTexture={exportTexture}
            exportJpeg95={p.exportJpeg95}
            simplify={p.simplify}
            railroad={p.railroad}
            pendingShareFile={p.pendingShareFile}
            exportShareStatus={p.exportShareStatus}
            retryExportShare={p.retryExportShare}
            isRecording={isRecording}
            startVideoRecording={startVideoRecording} stopVideoRecording={stopVideoRecording}
            recordingTime={recordingTime}
          />

          <DrawModePanel
            kolamActive={p.kolamActive}
            edgePowderEnabled={p.edgePowderEnabled} setEdgePowderEnabled={p.setEdgePowderEnabled}
            edgePowderWidth={p.edgePowderWidth} setEdgePowderWidth={p.setEdgePowderWidth}
            edgePowderDensity={p.edgePowderDensity} setEdgePowderDensity={p.setEdgePowderDensity}
            edgePowderScatter={p.edgePowderScatter} setEdgePowderScatter={p.setEdgePowderScatter}
            edgePowderSoftness={p.edgePowderSoftness} setEdgePowderSoftness={p.setEdgePowderSoftness}
            edgePowderOrganic={p.edgePowderOrganic} setEdgePowderOrganic={p.setEdgePowderOrganic}
            reapplyEdgePowder={p.reapplyEdgePowder}
            TORUS_SIZE={TORUS_SIZE} GOLDEN_ANGLES={GOLDEN_ANGLES}
            gravity={gravity} setGravity={setGravity}
            coupledPhysics={coupledPhysics} setCoupledPhysics={setCoupledPhysics}
            isFrozen={isFrozen} setIsFrozen={setIsFrozen}
            speed={speed} setSpeed={setSpeed} speedRangeRef={speedRangeRef}
            step={step} draw={draw}
            drawMode={drawMode} setDrawMode={setDrawMode}
            drawingPaused={drawingPaused} setDrawingPaused={setDrawingPaused}
            lineWidth={lineWidth} lineWidthText={lineWidthText}
            setLineWidth={setLineWidth} setLineWidthText={setLineWidthText}
            lineCap={lineCap} setLineCap={setLineCap}
            lineOpacity={lineOpacity} setLineOpacity={setLineOpacity}
            fineOpacity={fineOpacity} setFineOpacity={setFineOpacity}
            fineOpacityDelayRef={fineOpacityDelayRef} fineOpacityIntervalRef={fineOpacityIntervalRef}
            blendMode={blendMode} setBlendMode={setBlendMode}
            brushShape={brushShape} setBrushShape={setBrushShape}
            ensoBrushEnabled={ensoBrushEnabled} setEnsoBrushEnabled={setEnsoBrushEnabled}
            recursiveEnsoEnabled={p.recursiveEnsoEnabled} setRecursiveEnsoEnabled={p.setRecursiveEnsoEnabled}
            recursiveEnsoRenderMode={p.recursiveEnsoRenderMode} setRecursiveEnsoRenderMode={p.setRecursiveEnsoRenderMode}
            recursiveEnsoBatch={p.recursiveEnsoBatch}
            recursiveEnsoStatus={p.recursiveEnsoStatus} recursiveEnsoIsCapturing={p.recursiveEnsoIsCapturing}
            recursiveEnsoTarget={p.recursiveEnsoTarget}
            recursiveEnsoUseRememberedSequence={p.recursiveEnsoUseRememberedSequence}
            setRecursiveEnsoUseRememberedSequence={p.setRecursiveEnsoUseRememberedSequence}
            setRecursiveEnsoTarget={p.setRecursiveEnsoTarget}
            recursiveEnsoLevel={p.recursiveEnsoLevel} recursiveEnsoError={p.recursiveEnsoError}
            recursiveEnsoAnchors={p.recursiveEnsoAnchors}
            recursiveEnsoMotifCount={p.recursiveEnsoMotifCount} recursiveEnsoGuideCount={p.recursiveEnsoGuideCount}
            recursiveEnsoSlots={p.recursiveEnsoSlots} recursiveEnsoSelectedSlot={p.recursiveEnsoSelectedSlot}
            recursiveEnsoBasisSlots={p.recursiveEnsoBasisSlots} recursiveEnsoSelectedBasis={p.recursiveEnsoSelectedBasis}
            recursiveEnsoEditor={p.recursiveEnsoEditor}
            selectRecursiveBasisSlot={p.selectRecursiveBasisSlot} deleteRecursiveBasisSlot={p.deleteRecursiveBasisSlot}
            selectRecursiveSlot={p.selectRecursiveSlot} deleteRecursiveSlot={p.deleteRecursiveSlot}
            recursiveEnsoSequenceDraft={p.recursiveEnsoSequenceDraft}
            setRecursiveEnsoSequenceDraft={p.setRecursiveEnsoSequenceDraft}
            rememberRecursiveSequence={p.rememberRecursiveSequence}
            clearRecursiveSequence={p.clearRecursiveSequence}
            recursiveEnsoVisibleLevels={p.recursiveEnsoVisibleLevels}
            setRecursiveEnsoVisibleLevels={p.setRecursiveEnsoVisibleLevels}
            recursiveEnsoLevelTints={p.recursiveEnsoLevelTints}
            setRecursiveEnsoLevelTints={p.setRecursiveEnsoLevelTints}
            recursiveEnsoLevelMix={p.recursiveEnsoLevelMix}
            setRecursiveEnsoLevelMix={p.setRecursiveEnsoLevelMix}
            startRecursiveMotif={p.startRecursiveMotif} stopRecursiveCapture={p.stopRecursiveCapture}
            startRecursiveGuide={p.startRecursiveGuide} clearRecursiveMotif={p.clearRecursiveMotif}
            pickRecursiveAnchor={p.pickRecursiveAnchor} generateRecursiveEnsoLevel={p.generateRecursiveEnsoLevel}
            ensoTrailBrushEnabled={ensoTrailBrushEnabled} setEnsoTrailBrushEnabled={setEnsoTrailBrushEnabled}
            ensoGravityBrushEnabled={ensoGravityBrushEnabled} setEnsoGravityBrushEnabled={setEnsoGravityBrushEnabled}
            ensoVelocitySensitive={p.ensoVelocitySensitive} setEnsoVelocitySensitive={p.setEnsoVelocitySensitive}
            ensoVelocityResponse={p.ensoVelocityResponse} setEnsoVelocityResponse={p.setEnsoVelocityResponse}
            ensoDryBrush={p.ensoDryBrush} setEnsoDryBrush={p.setEnsoDryBrush}
            ensoBristleSpread={p.ensoBristleSpread} setEnsoBristleSpread={p.setEnsoBristleSpread}
            ensoBristleDiameter={p.ensoBristleDiameter} setEnsoBristleDiameter={p.setEnsoBristleDiameter}
            ensoOuterBristlesThin={p.ensoOuterBristlesThin} setEnsoOuterBristlesThin={p.setEnsoOuterBristlesThin}
            ensoBristleCount={p.ensoBristleCount} setEnsoBristleCount={p.setEnsoBristleCount}
            ensoBristleOpacityVariation={p.ensoBristleOpacityVariation}
            setEnsoBristleOpacityVariation={p.setEnsoBristleOpacityVariation}
            ensoPalette={p.ensoPalette} setEnsoPalette={p.setEnsoPalette}
            ensoSecondaryColor={p.ensoSecondaryColor} setEnsoSecondaryColor={p.setEnsoSecondaryColor}
            ensoInkDepletion={p.ensoInkDepletion} setEnsoInkDepletion={p.setEnsoInkDepletion}
            ensoOpacityFade={p.ensoOpacityFade} setEnsoOpacityFade={p.setEnsoOpacityFade}
            stampSpacing={stampSpacing} stampSpacingText={stampSpacingText}
            setStampSpacing={setStampSpacing} setStampSpacingText={setStampSpacingText}
            stampButtonRef={stampButtonRef} rotateToPath={rotateToPath} setRotateToPath={setRotateToPath}
            imageStampEnabled={imageStampEnabled} setImageStampEnabled={setImageStampEnabled}
            imageStampSrc={imageStampSrc}
            simplify={p.simplify}
            importResMult={importResMult} setImportResMult={setImportResMult} initAndImport={initAndImport}
            pathSmoothing={pathSmoothing} setPathSmoothing={setPathSmoothing}
            perpendicular={perpendicular} setPerpendicular={setPerpendicular}
            perpendicular2={perpendicular2} setPerpendicular2={setPerpendicular2}
            showImageStampPanel={showImageStampPanel} setShowImageStampPanel={setShowImageStampPanel}
            showControls={showControls}
            showPendulumOverlay={showPendulumOverlay} setShowPendulumOverlay={setShowPendulumOverlay}
            pendulums={pendulums} addPendulum={addPendulum} removePendulum={removePendulum}
            jitterSize={jitterSize} setJitterSize={setJitterSize}
            jitterSizeMin={jitterSizeMin} setJitterSizeMin={setJitterSizeMin}
            jitterSizeMinText={jitterSizeMinText} setJitterSizeMinText={setJitterSizeMinText}
            jitterSizeMax={jitterSizeMax} setJitterSizeMax={setJitterSizeMax}
            jitterSizeMaxText={jitterSizeMaxText} setJitterSizeMaxText={setJitterSizeMaxText}
            jitterDistance={jitterDistance} setJitterDistance={setJitterDistance}
            jitterDistanceMin={jitterDistanceMin} setJitterDistanceMin={setJitterDistanceMin}
            jitterDistanceMinText={jitterDistanceMinText} setJitterDistanceMinText={setJitterDistanceMinText}
            jitterDistanceMax={jitterDistanceMax} setJitterDistanceMax={setJitterDistanceMax}
            jitterDistanceMaxText={jitterDistanceMaxText} setJitterDistanceMaxText={setJitterDistanceMaxText}
            showArrows={showArrows} setShowArrows={setShowArrows}
            arrowSize={arrowSize} setArrowSize={setArrowSize} arrowSizeText={arrowSizeText} setArrowSizeText={setArrowSizeText}
            arrowSpacing={arrowSpacing} setArrowSpacing={setArrowSpacing}
            arrowSpacingText={arrowSpacingText} setArrowSpacingText={setArrowSpacingText}
            globalColor={globalColor} setGlobalColor={setGlobalColor}
            globalColorActive={globalColorActive} setGlobalColorActive={setGlobalColorActive}
            globalColorActiveRef={globalColorActiveRef} globalColorRef={globalColorRef}
            randomTrailColor={randomTrailColor} setRandomTrailColor={setRandomTrailColor}
            alternatingColors={alternatingColors} setAlternatingColors={setAlternatingColors}
            tertiaryColors={tertiaryColors} setTertiaryColors={setTertiaryColors}
            tertiaryDegrees={tertiaryDegrees} setTertiaryDegrees={setTertiaryDegrees}
            tertiaryDegreesText={tertiaryDegreesText} setTertiaryDegreesText={setTertiaryDegreesText}
            colorGradation={colorGradation} setColorGradation={setColorGradation}
            gradationColorA={gradationColorA} setGradationColorA={setGradationColorA}
            gradationColorB={gradationColorB} setGradationColorB={setGradationColorB}
            gradationDistance={gradationDistance} setGradationDistance={setGradationDistance}
            gradationDistanceText={gradationDistanceText} setGradationDistanceText={setGradationDistanceText}
            grColorEnabled={grColorEnabled} setGrColorEnabled={setGrColorEnabled}
            grColorScale={grColorScale} setGrColorScale={setGrColorScale}
            grColorScaleText={grColorScaleText} setGrColorScaleText={setGrColorScaleText}
            grColorSpread={grColorSpread} setGrColorSpread={setGrColorSpread}
            speedBrightness={speedBrightness} setSpeedBrightness={setSpeedBrightness}
            brightnessOffset={brightnessOffset} setBrightnessOffset={setBrightnessOffset}
            lineSegMode={lineSegMode} setLineSegMode={setLineSegMode}
            lineSegLastPointRef={lineSegLastPointRef}
            bezierMode={bezierMode} setBezierMode={setBezierMode}
            bezierDownPosRef={bezierDownPosRef} bezierLastAnchorRef={bezierLastAnchorRef}
            minSegmentLength={minSegmentLength} setMinSegmentLength={setMinSegmentLength}
            maxSegmentLength={maxSegmentLength} setMaxSegmentLength={setMaxSegmentLength}
            connectTrails={connectTrails} setConnectTrails={setConnectTrails}
            permanentTrail={permanentTrail} setPermanentTrail={setPermanentTrail}
            isAutoDrawing={isAutoDrawing} startAutoDrawing={startAutoDrawing} stopAutoDrawing={stopAutoDrawing}
            goldenBranchEnabled={goldenBranchEnabled} setGoldenBranchEnabled={setGoldenBranchEnabled}
            goldenBranchAngle={goldenBranchAngle} setGoldenBranchAngle={setGoldenBranchAngle}
            goldenBranchAngleText={goldenBranchAngleText} setGoldenBranchAngleText={setGoldenBranchAngleText}
            goldenBranchAngleVariance={goldenBranchAngleVariance} setGoldenBranchAngleVariance={setGoldenBranchAngleVariance}
            goldenBranchLengthMode={goldenBranchLengthMode} setGoldenBranchLengthMode={setGoldenBranchLengthMode}
            goldenBranchPlacement={goldenBranchPlacement} setGoldenBranchPlacement={setGoldenBranchPlacement}
            runGoldenBranch={runGoldenBranch}
            arcMode={arcMode} setArcMode={setArcMode}
            arcStartDeg={arcStartDeg} setArcStartDeg={setArcStartDeg}
            arcStartText={arcStartText} setArcStartText={setArcStartText}
            arcEndDeg={arcEndDeg} setArcEndDeg={setArcEndDeg}
            arcEndText={arcEndText} setArcEndText={setArcEndText}
            enabledAngles={enabledAngles} setEnabledAngles={setEnabledAngles}
            customAngle1={customAngle1} setCustomAngle1={setCustomAngle1}
            customAngle1Enabled={customAngle1Enabled} setCustomAngle1Enabled={setCustomAngle1Enabled}
            customAngle1Text={customAngle1Text} setCustomAngle1Text={setCustomAngle1Text}
            customAngle2={customAngle2} setCustomAngle2={setCustomAngle2}
            customAngle2Enabled={customAngle2Enabled} setCustomAngle2Enabled={setCustomAngle2Enabled}
            customAngle2Text={customAngle2Text} setCustomAngle2Text={setCustomAngle2Text}
            customAngle3={customAngle3} setCustomAngle3={setCustomAngle3}
            customAngle3Enabled={customAngle3Enabled} setCustomAngle3Enabled={setCustomAngle3Enabled}
            customAngle3Text={customAngle3Text} setCustomAngle3Text={setCustomAngle3Text}
            dashEnabled={dashEnabled} setDashEnabled={setDashEnabled}
            dashGREnabled={dashGREnabled} setDashGREnabled={setDashGREnabled}
            dashOnLength={dashOnLength} setDashOnLength={setDashOnLength}
            dashOnLengthText={dashOnLengthText} setDashOnLengthText={setDashOnLengthText}
            dashOffLength={dashOffLength} setDashOffLength={setDashOffLength}
            dashOffLengthText={dashOffLengthText} setDashOffLengthText={setDashOffLengthText}
            velocityWidth={velocityWidth} setVelocityWidth={setVelocityWidth}
            velocityWidthMin={velocityWidthMin} setVelocityWidthMin={setVelocityWidthMin}
            velocityWidthMinText={velocityWidthMinText} setVelocityWidthMinText={setVelocityWidthMinText}
            velocityWidthMax={velocityWidthMax} setVelocityWidthMax={setVelocityWidthMax}
            velocityWidthMaxText={velocityWidthMaxText} setVelocityWidthMaxText={setVelocityWidthMaxText}
            velocityWidthReverse={velocityWidthReverse} setVelocityWidthReverse={setVelocityWidthReverse}
            velocityWidthRangeRef={velocityWidthRangeRef}
            alternatePixels={alternatePixels} setAlternatePixels={setAlternatePixels}
            alternatePixelsText={alternatePixelsText} setAlternatePixelsText={setAlternatePixelsText}
            bgColor={bgColor} setBgColor={setBgColor}
            bgTransparent={bgTransparent} setBgTransparent={setBgTransparent}
            fadeFactor={fadeFactor} setFadeFactor={setFadeFactor}
            useCollision={useCollision} setUseCollision={setUseCollision}
            collisionDistance={collisionDistance} setCollisionDistance={setCollisionDistance}
            collisionDistanceText={collisionDistanceText} setCollisionDistanceText={setCollisionDistanceText}
            collisionLayerMode={collisionLayerMode} toggleCollisionLayer={toggleCollisionLayer}
            gravityPenMode={gravityPenMode} setGravityPenMode={setGravityPenMode}
            gravNodes={gravNodes} setGravNodes={setGravNodes} gravNodesRef={gravNodesRef}
            selectedNodeIdx={selectedNodeIdx} setSelectedNodeIdx={setSelectedNodeIdx}
            selectedNodeIdxRef={selectedNodeIdxRef}
            selectedNodeMassText={selectedNodeMassText} setSelectedNodeMassText={setSelectedNodeMassText}
            nextNodeIdRef={nextNodeIdRef}
            moonsRef={moonsRef} moonCount={moonCount} setMoonCount={setMoonCount}
            selectedMoonIdx={selectedMoonIdx} setSelectedMoonIdx={setSelectedMoonIdx}
            selectedMoonMass={selectedMoonMass} setSelectedMoonMass={setSelectedMoonMass}
            selectedMoonMassText={selectedMoonMassText} setSelectedMoonMassText={setSelectedMoonMassText}
            globalMoonMassActive={globalMoonMassActive} setGlobalMoonMassActive={setGlobalMoonMassActive}
            globalMoonMassActiveRef={globalMoonMassActiveRef}
            globalMoonMassValue={globalMoonMassValue} setGlobalMoonMassValue={setGlobalMoonMassValue}
            globalMoonMassValueRef={globalMoonMassValueRef}
            globalMoonMassText={globalMoonMassText} setGlobalMoonMassText={setGlobalMoonMassText}
            gravG={gravG} setGravG={setGravG}
            gravEccentricity={gravEccentricity} setGravEccentricity={setGravEccentricity}
            gravMoonMassLog={gravMoonMassLog} setGravMoonMassLog={setGravMoonMassLog}
            gravMoonMassLogRef={gravMoonMassLogRef}
            gravMaxSpeed={gravMaxSpeed} setGravMaxSpeed={setGravMaxSpeed}
            gravMinDist={gravMinDist} setGravMinDist={setGravMinDist}
            anchorOffsetRef={anchorOffsetRef}
            clearCanvas={clearCanvas} saveSnapshot={saveSnapshot}
            applyNoiseFilter={applyNoiseFilter} applyBlurFilter={applyBlurFilter}
            applyInvertFilter={applyInvertFilter} applyContrastFilter={applyContrastFilter}
            applySelectiveBlur={applySelectiveBlur} applyBloom={applyBloom}
            toggleDrawOnTop={toggleDrawOnTop} drawOnTop={drawOnTop}
            showGrid={showGrid} setShowGrid={setShowGrid}
            canUndo={canUndo} performUndo={performUndo}
            canRedo={canRedo} performRedo={performRedo}
            showContrastControls={showContrastControls} setShowContrastControls={setShowContrastControls}
            contrastStrength={contrastStrength} setContrastStrength={setContrastStrength}
            contrastMidpoint={contrastMidpoint} setContrastMidpoint={setContrastMidpoint}
            selectBlurTolerance={selectBlurTolerance} setSelectBlurTolerance={setSelectBlurTolerance}
            selectBlurShadows={selectBlurShadows} setSelectBlurShadows={setSelectBlurShadows}
            selectBlurMids={selectBlurMids} setSelectBlurMids={setSelectBlurMids}
            selectBlurHighlights={selectBlurHighlights} setSelectBlurHighlights={setSelectBlurHighlights}
            selectBlurRadius={selectBlurRadius} setSelectBlurRadius={setSelectBlurRadius}
            selectBlurSharp={selectBlurSharp} setSelectBlurSharp={setSelectBlurSharp}
            selectBlurGlow={selectBlurGlow} setSelectBlurGlow={setSelectBlurGlow}
            bloomEyedropper={bloomEyedropper} setBloomEyedropper={setBloomEyedropper}
            bloomEyedropperRef={bloomEyedropperRef}
            bloomColor={bloomColor} setBloomColor={setBloomColor}
            bloomTol={bloomTol} setBloomTol={setBloomTol}
            bloomStr={bloomStr} setBloomStr={setBloomStr}
            distortMode={distortMode} toggleDistortMode={toggleDistortMode} showDistortHint={showDistortHint}
            distortMethod={distortMethod} setDistortMethod={setDistortMethod}
            distortGridSize={distortGridSize} setDistortGridSize={setDistortGridSize}
            distortRadius={distortRadius} setDistortRadius={setDistortRadius}
            distortDrawMode={distortDrawMode} setDistortDrawMode={setDistortDrawMode}
            distortDrawInk={distortDrawInk} setDistortDrawInk={setDistortDrawInk}
            distortLockAlpha={distortLockAlpha} setDistortLockAlpha={setDistortLockAlpha}
            distortSpeed={distortSpeed} setDistortSpeed={setDistortSpeed} distortSpeedRef={distortSpeedRef}
            distortOpacity={distortOpacity} setDistortOpacity={setDistortOpacity} distortOpacityRef={distortOpacityRef}
            distortDecay={distortDecay} setDistortDecay={setDistortDecay} distortDecayRef={distortDecayRef}
            distortVortex={distortVortex} setDistortVortex={setDistortVortex} distortVortexRef={distortVortexRef}
            rakeEnabled={rakeEnabled} setRakeEnabled={setRakeEnabled} rakeEnabledRef={rakeEnabledRef}
            rakeNodes={rakeNodes} setRakeNodes={setRakeNodes} rakeNodesRef={rakeNodesRef}
            rakeSpacing={rakeSpacing} setRakeSpacing={setRakeSpacing} rakeSpacingRef={rakeSpacingRef}
            smearMode={smearMode} setSmearMode={setSmearMode}
            smearBgMix={smearBgMix} setSmearBgMix={setSmearBgMix}
            smearWiggle={smearWiggle} setSmearWiggle={setSmearWiggle}
            smearLength={smearLength} setSmearLength={setSmearLength}
            bucketMode={bucketMode} setBucketMode={setBucketMode}
            bucketFillMode={bucketFillMode} setBucketFillMode={setBucketFillMode}
            bucketFillColor={bucketFillColor} setBucketFillColor={setBucketFillColor}
            bucketTolerance={bucketTolerance} setBucketTolerance={setBucketTolerance}
          />
          <EffectsPanel
              TORUS_SIZE={TORUS_SIZE}
              commitLuminance={commitLuminance} resetLuminance={resetLuminance}
              handleLumSliderChange={handleLumSliderChange} handleLumCheckboxChange={handleLumCheckboxChange}
              lumBase={lumBase} setLumBase={setLumBase}
              lumAmplitude={lumAmplitude} setLumAmplitude={setLumAmplitude}
              lumFrequency={lumFrequency} setLumFrequency={setLumFrequency}
              lumPhase={lumPhase} setLumPhase={setLumPhase}
              lumKernelSize={lumKernelSize} setLumKernelSize={setLumKernelSize}
              lumUseConvolution={lumUseConvolution} setLumUseConvolution={setLumUseConvolution}
              lumPreviewActive={lumPreviewActive}
              commitHsl={commitHsl} resetHsl={resetHsl} handleHslSliderChange={handleHslSliderChange}
              hslHue={hslHue} setHslHue={setHslHue}
              hslSaturation={hslSaturation} setHslSaturation={setHslSaturation}
              hslLightness={hslLightness} setHslLightness={setHslLightness}
              hslPreviewActive={hslPreviewActive}
              noiseZPrahaEnabled={noiseZPrahaEnabled} setNoiseZPrahaEnabled={setNoiseZPrahaEnabled}
              noiseZPrahaTrigger={noiseZPrahaTrigger} setNoiseZPrahaTrigger={setNoiseZPrahaTrigger}
              noisePercentage={noisePercentage} setNoisePercentage={setNoisePercentage}
              noisePixelSize={noisePixelSize} setNoisePixelSize={setNoisePixelSize}
              noiseOpacity={noiseOpacity} setNoiseOpacity={setNoiseOpacity}
              noiseFrequencyVariation={noiseFrequencyVariation} setNoiseFrequencyVariation={setNoiseFrequencyVariation}
              noiseClumping={noiseClumping} setNoiseClumping={setNoiseClumping}
              showPin={showPin} setShowPin={setShowPin}
              antiAliasing={antiAliasing} setAntiAliasing={setAntiAliasing}
              pendulums={pendulums} addPendulum={addPendulum} removePendulum={removePendulum}
              drawingPaused={drawingPaused} setDrawingPaused={setDrawingPaused}
              anchorOffsetRef={anchorOffsetRef}
              clearCanvas={clearCanvas} saveSnapshot={saveSnapshot}
              applyNoiseFilter={applyNoiseFilter} applyBlurFilter={applyBlurFilter} applyInvertFilter={applyInvertFilter}
              showContrastControls={showContrastControls} setShowContrastControls={setShowContrastControls}
              contrastStrength={contrastStrength} setContrastStrength={setContrastStrength}
              contrastMidpoint={contrastMidpoint} setContrastMidpoint={setContrastMidpoint}
              applyContrastFilter={applyContrastFilter}
              selectBlurTolerance={selectBlurTolerance} setSelectBlurTolerance={setSelectBlurTolerance}
              selectBlurShadows={selectBlurShadows} setSelectBlurShadows={setSelectBlurShadows}
              selectBlurMids={selectBlurMids} setSelectBlurMids={setSelectBlurMids}
              selectBlurHighlights={selectBlurHighlights} setSelectBlurHighlights={setSelectBlurHighlights}
              selectBlurRadius={selectBlurRadius} setSelectBlurRadius={setSelectBlurRadius}
              selectBlurSharp={selectBlurSharp} setSelectBlurSharp={setSelectBlurSharp}
              selectBlurGlow={selectBlurGlow} setSelectBlurGlow={setSelectBlurGlow}
              applySelectiveBlur={applySelectiveBlur}
              bloomEyedropper={bloomEyedropper} setBloomEyedropper={setBloomEyedropper}
              bloomEyedropperRef={bloomEyedropperRef}
              bloomColor={bloomColor} setBloomColor={setBloomColor}
              bloomTol={bloomTol} setBloomTol={setBloomTol}
              bloomStr={bloomStr} setBloomStr={setBloomStr}
              applyBloom={applyBloom}
              penumbraSourceSize={penumbraSourceSize} setPenumbraSourceSize={setPenumbraSourceSize}
              penumbraDistance={penumbraDistance} setPenumbraDistance={setPenumbraDistance}
              applyPenumbraFilter={applyPenumbraFilter}
              canvasTexWaveShape={canvasTexWaveShape} setCanvasTexWaveShape={setCanvasTexWaveShape}
              canvasTexStripeWidth={canvasTexStripeWidth} setCanvasTexStripeWidth={setCanvasTexStripeWidth}
              canvasTexWaveFreq={canvasTexWaveFreq} setCanvasTexWaveFreq={setCanvasTexWaveFreq}
              canvasTexWaveAmplitude={canvasTexWaveAmplitude} setCanvasTexWaveAmplitude={setCanvasTexWaveAmplitude}
              canvasTexAngle={canvasTexAngle} setCanvasTexAngle={setCanvasTexAngle}
              canvasTexFiberFreq={canvasTexFiberFreq} setCanvasTexFiberFreq={setCanvasTexFiberFreq}
              canvasTexFiberStrength={canvasTexFiberStrength} setCanvasTexFiberStrength={setCanvasTexFiberStrength}
              canvasTexPhiScale={canvasTexPhiScale} setCanvasTexPhiScale={setCanvasTexPhiScale}
              canvasTexPhiDensity={canvasTexPhiDensity} setCanvasTexPhiDensity={setCanvasTexPhiDensity}
              canvasTexWhiteSpeckles={canvasTexWhiteSpeckles} setCanvasTexWhiteSpeckles={setCanvasTexWhiteSpeckles}
              canvasTexBlackSpeckles={canvasTexBlackSpeckles} setCanvasTexBlackSpeckles={setCanvasTexBlackSpeckles}
              canvasTexSpeckleSize={canvasTexSpeckleSize} setCanvasTexSpeckleSize={setCanvasTexSpeckleSize}
              canvasTexBandContrast={canvasTexBandContrast} setCanvasTexBandContrast={setCanvasTexBandContrast}
              canvasTexOpacity={canvasTexOpacity} setCanvasTexOpacity={setCanvasTexOpacity}
              applyCanvasTexture={applyCanvasTexture}
              canUndo={canUndo} performUndo={performUndo}
              canRedo={canRedo} performRedo={performRedo}
              showGrid={showGrid} setShowGrid={setShowGrid}
              bucketMode={bucketMode} setBucketMode={setBucketMode}
              bucketFillColor={bucketFillColor} setBucketFillColor={setBucketFillColor}
              bucketFillMode={bucketFillMode} setBucketFillMode={setBucketFillMode}
              bucketTolerance={bucketTolerance} setBucketTolerance={setBucketTolerance}
              importResMult={importResMult} setImportResMult={setImportResMult}
              initAndImport={initAndImport}
              drawOnTop={drawOnTop} toggleDrawOnTop={toggleDrawOnTop}
              distortMode={distortMode} toggleDistortMode={toggleDistortMode}
              distortMethod={distortMethod} setDistortMethod={setDistortMethod}
              distortGridSize={distortGridSize} setDistortGridSize={setDistortGridSize}
              distortRadius={distortRadius} setDistortRadius={setDistortRadius}
              distortDrawMode={distortDrawMode} setDistortDrawMode={setDistortDrawMode}
              distortDrawInk={distortDrawInk} setDistortDrawInk={setDistortDrawInk}
              distortLockAlpha={distortLockAlpha} setDistortLockAlpha={setDistortLockAlpha}
              distortOpacity={distortOpacity} setDistortOpacity={setDistortOpacity}
              distortOpacityRef={distortOpacityRef}
              distortSpeed={distortSpeed} setDistortSpeed={setDistortSpeed}
              distortSpeedRef={distortSpeedRef}
              distortDecay={distortDecay} setDistortDecay={setDistortDecay}
              distortDecayRef={distortDecayRef}
              distortVortex={distortVortex} setDistortVortex={setDistortVortex}
              distortVortexRef={distortVortexRef}
              showDistortHint={showDistortHint}
              rakeEnabled={rakeEnabled} setRakeEnabled={setRakeEnabled}
              rakeEnabledRef={rakeEnabledRef}
              rakeNodes={rakeNodes} setRakeNodes={setRakeNodes}
              rakeNodesRef={rakeNodesRef}
              rakeSpacing={rakeSpacing} setRakeSpacing={setRakeSpacing}
              rakeSpacingRef={rakeSpacingRef}
              smearMode={smearMode} setSmearMode={setSmearMode}
              smearBgMix={smearBgMix} setSmearBgMix={setSmearBgMix}
              smearWiggle={smearWiggle} setSmearWiggle={setSmearWiggle}
              smearLength={smearLength} setSmearLength={setSmearLength}
            />

            <PendulumPanel
              pendulums={pendulums}
              updatePendulum={updatePendulum}
            />
        </PanelChrome>
  );
}
