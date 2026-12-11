import React from 'react';
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Eye, EyeOff, Settings, Plus, Minus, AlignJustify, ArrowLeftRight, GripHorizontal, Redo2, Undo2, Pipette, Contrast, Tornado } from "lucide-react";
import type { BrushShape } from "../stampUtils";
import type { PendulumState, GravNode, MoonObject } from "../types";
import { GravityPenPanel } from "./GravityPenPanel";
import { ENSO_PALETTES, type EnsoPalette } from "../ensoStyle";
import type { RecursiveEnsoSlot } from "../recursiveEnsoLibrary";

function updateNumericDraft(
  raw: string,
  min: number,
  max: number,
  setText: (value: string) => void,
  setValue: (value: number) => void,
) {
  setText(raw);
  if (!raw.trim()) return;
  const value = Number(raw);
  if (Number.isFinite(value) && value >= min && value <= max) setValue(value);
}

export interface DrawModePanelProps {
  kolamActive?: boolean;
  simplify?: import("./ExportPanel").SimplifyControls;
  // Constants
  TORUS_SIZE: number;
  GOLDEN_ANGLES: number[];
  // Physics
  gravity: number; setGravity: React.Dispatch<React.SetStateAction<number>>;
  coupledPhysics: boolean; setCoupledPhysics: React.Dispatch<React.SetStateAction<boolean>>;
  isFrozen: boolean; setIsFrozen: React.Dispatch<React.SetStateAction<boolean>>;
  ensoTrailBrushEnabled: boolean; setEnsoTrailBrushEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  ensoGravityBrushEnabled: boolean; setEnsoGravityBrushEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  speed: number; setSpeed: React.Dispatch<React.SetStateAction<number>>;
  speedRangeRef: React.MutableRefObject<{ min: number; max: number; decay: number }>;
  step: (dt: number) => void;
  draw: () => void;
  // Canvas draw
  drawMode: boolean; setDrawMode: React.Dispatch<React.SetStateAction<boolean>>;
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
  recursiveEnsoBatch: import("../recursiveEnsoBatch").RecursiveBatchControls;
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
  showImageStampPanel?: boolean; setShowImageStampPanel: React.Dispatch<React.SetStateAction<boolean>>;
  // Show
  showControls: boolean;
  showPendulumOverlay: boolean; setShowPendulumOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  // Pendulums
  pendulums: PendulumState[];
  addPendulum: () => void;
  removePendulum: () => void;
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
  // Arrow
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
  // Line segments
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
  // Dash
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
  // Collision
  useCollision: boolean; setUseCollision: React.Dispatch<React.SetStateAction<boolean>>;
  collisionDistance: number; setCollisionDistance: React.Dispatch<React.SetStateAction<number>>;
  collisionDistanceText: string; setCollisionDistanceText: React.Dispatch<React.SetStateAction<string>>;
  collisionLayerMode: boolean; toggleCollisionLayer: () => void;
  // Effects quick-access
  anchorOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  clearCanvas: () => void;
  saveSnapshot: () => void;
  applyNoiseFilter: () => void;
  applyBlurFilter: () => void;
  applyInvertFilter: () => void;
  applyContrastFilter: (strength: number, midpoint: number) => void;
  applySelectiveBlur: (tolerance: number, shadowStr: number, midStr: number, highlightStr: number, radius: number, sharp: boolean, glow: boolean) => void;
  applyBloom: (color: string, tol: number, str: number, radius: number) => void;
  toggleDrawOnTop: () => void;
  drawOnTop: boolean;
  showGrid: boolean; setShowGrid: React.Dispatch<React.SetStateAction<boolean>>;
  canUndo: boolean; performUndo: () => void;
  canRedo: boolean; performRedo: () => void;
  undoFlash?: boolean;
  // Contrast
  showContrastControls: boolean; setShowContrastControls: React.Dispatch<React.SetStateAction<boolean>>;
  contrastStrength: number; setContrastStrength: React.Dispatch<React.SetStateAction<number>>;
  contrastMidpoint: number; setContrastMidpoint: React.Dispatch<React.SetStateAction<number>>;
  // SelectBlur
  selectBlurTolerance: number; setSelectBlurTolerance: React.Dispatch<React.SetStateAction<number>>;
  selectBlurShadows: number; setSelectBlurShadows: React.Dispatch<React.SetStateAction<number>>;
  selectBlurMids: number; setSelectBlurMids: React.Dispatch<React.SetStateAction<number>>;
  selectBlurHighlights: number; setSelectBlurHighlights: React.Dispatch<React.SetStateAction<number>>;
  selectBlurRadius: number; setSelectBlurRadius: React.Dispatch<React.SetStateAction<number>>;
  selectBlurSharp: boolean; setSelectBlurSharp: React.Dispatch<React.SetStateAction<boolean>>;
  selectBlurGlow: boolean; setSelectBlurGlow: React.Dispatch<React.SetStateAction<boolean>>;
  // Bloom
  bloomEyedropper: boolean; setBloomEyedropper: React.Dispatch<React.SetStateAction<boolean>>;
  bloomEyedropperRef: React.MutableRefObject<boolean>;
  bloomColor: string; setBloomColor: React.Dispatch<React.SetStateAction<string>>;
  bloomTol: number; setBloomTol: React.Dispatch<React.SetStateAction<number>>;
  bloomStr: number; setBloomStr: React.Dispatch<React.SetStateAction<number>>;
  // Distort
  distortMode: boolean; toggleDistortMode: () => void;
  showDistortHint: (label: string) => void;
  distortMethod: 'smear' | 'pinch' | 'bloat' | 'twirl';
  setDistortMethod: (m: 'smear' | 'pinch' | 'bloat' | 'twirl') => void;
  distortGridSize: number; setDistortGridSize: (n: number) => void;
  distortRadius: number; setDistortRadius: (n: number) => void;
  distortDrawMode: boolean; setDistortDrawMode: (v: boolean) => void;
  distortDrawInk: boolean; setDistortDrawInk: (v: boolean) => void;
  distortLockAlpha: boolean; setDistortLockAlpha: (v: boolean) => void;
  distortSpeed: number; setDistortSpeed: React.Dispatch<React.SetStateAction<number>>;
  distortSpeedRef: React.MutableRefObject<number>;
  distortOpacity: number; setDistortOpacity: React.Dispatch<React.SetStateAction<number>>;
  distortOpacityRef: React.MutableRefObject<number>;
  distortDecay: number; setDistortDecay: React.Dispatch<React.SetStateAction<number>>;
  distortDecayRef: React.MutableRefObject<number>;
  distortVortex: number; setDistortVortex: React.Dispatch<React.SetStateAction<number>>;
  distortVortexRef: React.MutableRefObject<number>;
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
  // Bucket
  bucketMode: boolean; setBucketMode: React.Dispatch<React.SetStateAction<boolean>>;
  bucketFillMode: "flood" | "global"; setBucketFillMode: React.Dispatch<React.SetStateAction<"flood" | "global">>;
  bucketFillColor: string; setBucketFillColor: React.Dispatch<React.SetStateAction<string>>;
  bucketTolerance: number; setBucketTolerance: React.Dispatch<React.SetStateAction<number>>;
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
}

function RecursiveSlotThumbnail({ slot }: { slot: RecursiveEnsoSlot }) {
  const points = slot.strokes.flatMap(stroke => stroke.points);
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const width = Math.max(1, maxX - minX), height = Math.max(1, maxY - minY);
  return <svg viewBox="0 0 54 34" className="h-8 w-full rounded bg-gray-950" aria-hidden="true">
    {slot.strokes.map((stroke, index) => (
      <polyline key={index} fill="none" stroke={stroke.color} strokeWidth="1.5" strokeLinecap="round"
        points={stroke.points.map(point => `${3 + ((point.x - minX) / width) * 48},${3 + ((point.y - minY) / height) * 28}`).join(" ")} />
    ))}
  </svg>;
}

export function DrawModePanel(p: DrawModePanelProps) {
  const {
    TORUS_SIZE, GOLDEN_ANGLES,
    gravity, setGravity, coupledPhysics, setCoupledPhysics,
    isFrozen, setIsFrozen, ensoTrailBrushEnabled, setEnsoTrailBrushEnabled,
    ensoGravityBrushEnabled, setEnsoGravityBrushEnabled,
    speed, setSpeed, speedRangeRef, step, draw,
    drawMode, setDrawMode, drawingPaused, setDrawingPaused,
    lineWidth, lineWidthText, setLineWidth, setLineWidthText,
    lineCap, setLineCap, lineOpacity, setLineOpacity,
    fineOpacity, setFineOpacity, fineOpacityDelayRef, fineOpacityIntervalRef,
    blendMode, setBlendMode, brushShape, setBrushShape, ensoBrushEnabled, setEnsoBrushEnabled,
    recursiveEnsoEnabled, setRecursiveEnsoEnabled,
    recursiveEnsoRenderMode, setRecursiveEnsoRenderMode,
    recursiveEnsoBatch,
    recursiveEnsoStatus, recursiveEnsoIsCapturing, recursiveEnsoTarget, setRecursiveEnsoTarget,
    recursiveEnsoUseRememberedSequence, setRecursiveEnsoUseRememberedSequence,
    recursiveEnsoLevel, recursiveEnsoError,
    recursiveEnsoAnchors, recursiveEnsoMotifCount, recursiveEnsoGuideCount,
    recursiveEnsoSlots, recursiveEnsoSelectedSlot, selectRecursiveSlot, deleteRecursiveSlot,
    recursiveEnsoBasisSlots, recursiveEnsoSelectedBasis, recursiveEnsoEditor,
    selectRecursiveBasisSlot, deleteRecursiveBasisSlot,
    recursiveEnsoSequenceDraft, setRecursiveEnsoSequenceDraft, rememberRecursiveSequence, clearRecursiveSequence,
    recursiveEnsoVisibleLevels, setRecursiveEnsoVisibleLevels,
    recursiveEnsoLevelTints, setRecursiveEnsoLevelTints,
    recursiveEnsoLevelMix, setRecursiveEnsoLevelMix,
    startRecursiveMotif, stopRecursiveCapture, startRecursiveGuide,
    clearRecursiveMotif, pickRecursiveAnchor, generateRecursiveEnsoLevel,
    ensoVelocitySensitive, setEnsoVelocitySensitive,
    ensoVelocityResponse, setEnsoVelocityResponse, ensoDryBrush, setEnsoDryBrush,
    ensoBristleSpread, setEnsoBristleSpread,
    ensoBristleDiameter, setEnsoBristleDiameter, ensoBristleCount, setEnsoBristleCount,
    ensoOuterBristlesThin, setEnsoOuterBristlesThin,
    ensoBristleOpacityVariation, setEnsoBristleOpacityVariation,
    ensoPalette, setEnsoPalette, ensoSecondaryColor, setEnsoSecondaryColor,
    ensoInkDepletion, setEnsoInkDepletion, ensoOpacityFade, setEnsoOpacityFade,
    stampSpacing, stampSpacingText, setStampSpacing, setStampSpacingText,
    stampButtonRef, rotateToPath, setRotateToPath,
    imageStampEnabled, setImageStampEnabled, imageStampSrc,
    importResMult, setImportResMult, initAndImport,
    pathSmoothing, setPathSmoothing,
    perpendicular, setPerpendicular, perpendicular2, setPerpendicular2,
    showImageStampPanel, setShowImageStampPanel,
    showControls, showPendulumOverlay, setShowPendulumOverlay,
    pendulums, addPendulum, removePendulum,
    jitterSize, setJitterSize, jitterSizeMin, setJitterSizeMin, jitterSizeMinText, setJitterSizeMinText,
    jitterSizeMax, setJitterSizeMax, jitterSizeMaxText, setJitterSizeMaxText,
    jitterDistance, setJitterDistance, jitterDistanceMin, setJitterDistanceMin, jitterDistanceMinText, setJitterDistanceMinText,
    jitterDistanceMax, setJitterDistanceMax, jitterDistanceMaxText, setJitterDistanceMaxText,
    showArrows, setShowArrows, arrowSize, setArrowSize, arrowSizeText, setArrowSizeText,
    arrowSpacing, setArrowSpacing, arrowSpacingText, setArrowSpacingText,
    globalColor, setGlobalColor, globalColorActive, setGlobalColorActive,
    globalColorActiveRef, globalColorRef, randomTrailColor, setRandomTrailColor,
    edgePowderEnabled, setEdgePowderEnabled, edgePowderWidth, setEdgePowderWidth,
    edgePowderDensity, setEdgePowderDensity, edgePowderScatter, setEdgePowderScatter,
    edgePowderSoftness, setEdgePowderSoftness, edgePowderOrganic, setEdgePowderOrganic,
    reapplyEdgePowder,
    alternatingColors, setAlternatingColors, tertiaryColors, setTertiaryColors,
    tertiaryDegrees, setTertiaryDegrees, tertiaryDegreesText, setTertiaryDegreesText,
    colorGradation, setColorGradation, gradationColorA, setGradationColorA,
    gradationColorB, setGradationColorB, gradationDistance, setGradationDistance,
    gradationDistanceText, setGradationDistanceText,
    grColorEnabled, setGrColorEnabled, grColorScale, setGrColorScale, grColorScaleText, setGrColorScaleText,
    grColorSpread, setGrColorSpread, speedBrightness, setSpeedBrightness, brightnessOffset, setBrightnessOffset,
    lineSegMode, setLineSegMode, lineSegLastPointRef, bezierMode, setBezierMode,
    bezierDownPosRef, bezierLastAnchorRef, minSegmentLength, setMinSegmentLength,
    maxSegmentLength, setMaxSegmentLength, connectTrails, setConnectTrails, permanentTrail, setPermanentTrail,
    isAutoDrawing, startAutoDrawing, stopAutoDrawing,
    goldenBranchEnabled, setGoldenBranchEnabled, goldenBranchAngle, setGoldenBranchAngle,
    goldenBranchAngleText, setGoldenBranchAngleText, goldenBranchAngleVariance, setGoldenBranchAngleVariance,
    goldenBranchLengthMode, setGoldenBranchLengthMode, goldenBranchPlacement, setGoldenBranchPlacement,
    runGoldenBranch,
    arcMode, setArcMode, arcStartDeg, setArcStartDeg, arcStartText, setArcStartText,
    arcEndDeg, setArcEndDeg, arcEndText, setArcEndText,
    enabledAngles, setEnabledAngles,
    customAngle1, setCustomAngle1, customAngle1Enabled, setCustomAngle1Enabled, customAngle1Text, setCustomAngle1Text,
    customAngle2, setCustomAngle2, customAngle2Enabled, setCustomAngle2Enabled, customAngle2Text, setCustomAngle2Text,
    customAngle3, setCustomAngle3, customAngle3Enabled, setCustomAngle3Enabled, customAngle3Text, setCustomAngle3Text,
    dashEnabled, setDashEnabled, dashGREnabled, setDashGREnabled,
    dashOnLength, setDashOnLength, dashOnLengthText, setDashOnLengthText,
    dashOffLength, setDashOffLength, dashOffLengthText, setDashOffLengthText,
    velocityWidth, setVelocityWidth, velocityWidthMin, setVelocityWidthMin, velocityWidthMinText, setVelocityWidthMinText,
    velocityWidthMax, setVelocityWidthMax, velocityWidthMaxText, setVelocityWidthMaxText,
    velocityWidthReverse, setVelocityWidthReverse, velocityWidthRangeRef,
    alternatePixels, setAlternatePixels, alternatePixelsText, setAlternatePixelsText,
    bgColor, setBgColor, bgTransparent, setBgTransparent, fadeFactor, setFadeFactor,
    useCollision, setUseCollision, collisionDistance, setCollisionDistance,
    collisionDistanceText, setCollisionDistanceText, collisionLayerMode, toggleCollisionLayer,
    gravityPenMode, setGravityPenMode,
    gravNodes, setGravNodes, gravNodesRef,
    selectedNodeIdx, setSelectedNodeIdx, selectedNodeIdxRef,
    selectedNodeMassText, setSelectedNodeMassText, nextNodeIdRef,
    moonsRef, moonCount, setMoonCount,
    selectedMoonIdx, setSelectedMoonIdx, selectedMoonMass, setSelectedMoonMass,
    selectedMoonMassText, setSelectedMoonMassText,
    globalMoonMassActive, setGlobalMoonMassActive, globalMoonMassActiveRef,
    globalMoonMassValue, setGlobalMoonMassValue, globalMoonMassValueRef,
    globalMoonMassText, setGlobalMoonMassText,
    gravG, setGravG, gravEccentricity, setGravEccentricity,
    gravMoonMassLog, setGravMoonMassLog, gravMoonMassLogRef,
    gravMaxSpeed, setGravMaxSpeed, gravMinDist, setGravMinDist,
    // Effects quick-access
    anchorOffsetRef, clearCanvas, saveSnapshot,
    applyNoiseFilter, applyBlurFilter, applyInvertFilter, applyContrastFilter, applySelectiveBlur, applyBloom,
    toggleDrawOnTop, drawOnTop, showGrid, setShowGrid, canUndo, performUndo, canRedo, performRedo, undoFlash,
    showContrastControls, setShowContrastControls, contrastStrength, setContrastStrength,
    contrastMidpoint, setContrastMidpoint,
    selectBlurTolerance, setSelectBlurTolerance,
    selectBlurShadows, setSelectBlurShadows,
    selectBlurMids, setSelectBlurMids,
    selectBlurHighlights, setSelectBlurHighlights,
    selectBlurRadius, setSelectBlurRadius,
    selectBlurSharp, setSelectBlurSharp,
    selectBlurGlow, setSelectBlurGlow,
    bloomEyedropper, setBloomEyedropper, bloomEyedropperRef,
    bloomColor, setBloomColor, bloomTol, setBloomTol, bloomStr, setBloomStr,
    distortMode, toggleDistortMode, showDistortHint,
    distortMethod, setDistortMethod,
    distortGridSize, setDistortGridSize,
    distortRadius, setDistortRadius,
    distortDrawMode, setDistortDrawMode,
    distortDrawInk, setDistortDrawInk,
    distortLockAlpha, setDistortLockAlpha,
    distortSpeed, setDistortSpeed, distortSpeedRef,
    distortOpacity, setDistortOpacity, distortOpacityRef,
    distortDecay, setDistortDecay, distortDecayRef,
    distortVortex, setDistortVortex, distortVortexRef,
    rakeEnabled, setRakeEnabled, rakeEnabledRef,
    rakeNodes, setRakeNodes, rakeNodesRef,
    rakeSpacing, setRakeSpacing, rakeSpacingRef,
    smearMode, setSmearMode, smearBgMix, setSmearBgMix, smearWiggle, setSmearWiggle, smearLength, setSmearLength,
    bucketMode, setBucketMode, bucketFillMode, setBucketFillMode,
    bucketFillColor, setBucketFillColor, bucketTolerance, setBucketTolerance,
  } = p;
  const liveDrawRef = React.useRef(draw);
  liveDrawRef.current = draw;
  React.useEffect(() => {
    if (!drawMode) return;
    const frame = window.requestAnimationFrame(() => liveDrawRef.current());
    return () => window.cancelAnimationFrame(frame);
  }, [drawMode, lineWidth, p.simplify?.tolerance]);

  const ensoBrushUsable = brushShape === "Line" && !imageStampEnabled && !distortDrawMode;
  const ensoSettingsUsable = (ensoBrushEnabled && ensoBrushUsable) ||
    ensoTrailBrushEnabled || ensoGravityBrushEnabled;

  return (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCoupledPhysics(v => !v)}
                    data-testid="button-coupled-physics"
                    style={{
                      padding: "4px 10px",
                      fontSize: "11px",
                      fontFamily: "monospace",
                      borderRadius: "4px",
                      border: coupledPhysics ? "1px solid #a78bfa" : "1px solid #555",
                      background: coupledPhysics ? "rgba(139,92,246,0.25)" : "rgba(80,80,80,0.3)",
                      color: coupledPhysics ? "#c4b5fd" : "#aaa",
                      cursor: "pointer",
                      letterSpacing: "0.02em",
                      boxShadow: coupledPhysics ? "0 0 8px rgba(139,92,246,0.5)" : "none",
                      transition: "all 0.2s",
                    }}
                  >
                    {coupledPhysics ? "★ New & Improved Physics" : "New & Improved Physics"}
                  </button>
                  {coupledPhysics && (
                    <span style={{ fontSize: "10px", color: "#a78bfa", fontFamily: "monospace" }}>
                      Lagrangian coupled
                    </span>
                  )}
                </div>
    
                <label className="flex items-center gap-2">
                  <span className="w-20">Gravity:</span>
                  <Slider 
                    value={[gravity]} 
                    onValueChange={(v: number[]) => setGravity(v[0])} 
                    min={0} max={20} step={0.1} 
                    className="flex-1"
                    data-testid="slider-gravity"
                  />
                  <span className="w-10 text-right font-mono">{gravity.toFixed(1)}</span>
                </label>
                {(velocityWidth || jitterSize) && (
                  <div className="text-xs text-amber-200">
                    Active width source: {jitterSize ? "Size jitter" : p.kolamActive ? "curve / straight-run grading" : "Speed → Width"}; Base Line Width is currently overridden.
                    <button
                      type="button"
                      data-testid="button-uniform-linewidth"
                      onClick={() => { setVelocityWidth(false); setJitterSize(false); }}
                      className="ml-2 underline"
                    >
                      Use uniform Line Width
                    </button>
                  </div>
                )}

                {p.simplify && (
                  <div className="grid gap-1 rounded border border-amber-700/70 bg-gray-900/70 p-2" data-testid="panel-live-drawing-controls">
                    <label className="grid gap-1 text-xs">
                      <span className="flex justify-between gap-2">
                        <span>Live line simplification</span>
                        <b className="font-mono">{Math.round(p.simplify.tolerance / 20 * 1000)}%</b>
                      </span>
                      <Slider
                        value={[Math.round(p.simplify.tolerance / 20 * 1000)]}
                        onValueChange={([value]) => p.simplify?.setTolerance(value / 1000 * 20)}
                        min={0} max={1000} step={1} aria-label="Live line simplification"
                        data-testid="slider-live-simplification"
                      />
                      <span className="text-[10px] leading-tight text-gray-400">
                        Updates the translated vector overlay from the retained source points.
                      </span>
                    </label>
                    <label className="grid gap-1 text-xs">
                      <span className="flex justify-between gap-2">
                        <span>Cursor smoothing (not point reduction)</span><b className="font-mono">{pathSmoothing}%</b>
                      </span>
                      <Slider value={[pathSmoothing]} onValueChange={([value]) => setPathSmoothing(value)}
                        min={0} max={100} step={1} data-testid="slider-path-smoothing" />
                    </label>
                  </div>
                )}
    
                <label className="flex items-center gap-2">
                  <span className="w-28">Base Line Width:</span>
                  <Slider 
                    value={[Math.min(lineWidth, 333)]} 
                    onValueChange={(v: number[]) => {
                      setLineWidth(v[0]);
                      setLineWidthText(v[0].toString());
                    }} 
                    min={0.07} max={333} step={0.5} 
                    className="flex-1"
                    data-testid="slider-linewidth"
                  />
                  <input
                    type="text"
                    value={lineWidthText}
                    onChange={(e) => updateNumericDraft(e.target.value, 0.07, 777, setLineWidthText, setLineWidth)}
                    onBlur={() => {
                      const val = parseFloat(lineWidthText);
                      if (!isNaN(val) && val >= 0.07 && val <= 777) {
                        setLineWidth(val);
                      } else {
                        setLineWidthText(lineWidth.toString());
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const val = parseFloat(lineWidthText);
                        if (!isNaN(val) && val >= 0.07 && val <= 777) {
                          setLineWidth(val);
                        } else {
                          setLineWidthText(lineWidth.toString());
                        }
                      }
                    }}
                    className="w-16 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                    data-testid="input-linewidth"
                  />
                </label>
    
                <label className="flex items-center gap-2">
                  <span className="w-20">Opacity:</span>
                  <Slider 
                    value={[lineOpacity * 100]} 
                    onValueChange={(v: number[]) => setLineOpacity(v[0] / 100)} 
                    min={0} max={100} step={1} 
                    className="flex-1"
                    data-testid="slider-line-opacity"
                  />
                  <span className="w-10 text-right font-mono">{Math.round(lineOpacity * 100)}%</span>
                </label>
    
                {/* Fine Opacity — pre-multiplier for precise low-opacity control */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-sm">Fine Opac:</span>
                  {/* Decrement button with long-press repeat (two-ref: delay + interval) */}
                  <button
                    className="px-1.5 py-0.5 bg-gray-700 hover:bg-gray-600 rounded text-white text-xs select-none"
                    data-testid="button-fine-opacity-dec"
                    onPointerDown={() => {
                      const clamp = (v: number) => Math.max(0.01, Math.round((v - 0.01) * 100) / 100);
                      setFineOpacity(clamp);
                      fineOpacityDelayRef.current = setTimeout(() => {
                        fineOpacityIntervalRef.current = setInterval(() => setFineOpacity(clamp), 100);
                      }, 400);
                    }}
                    onPointerUp={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                    onPointerLeave={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                    onPointerCancel={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                  >▼</button>
                  <input
                    type="range"
                    min={0.01} max={1} step={0.01}
                    value={fineOpacity}
                    onChange={(e) => setFineOpacity(parseFloat(e.target.value))}
                    className="flex-1 accent-white"
                    data-testid="slider-fine-opacity"
                  />
                  {/* Increment button with long-press repeat (two-ref: delay + interval) */}
                  <button
                    className="px-1.5 py-0.5 bg-gray-700 hover:bg-gray-600 rounded text-white text-xs select-none"
                    data-testid="button-fine-opacity-inc"
                    onPointerDown={() => {
                      const clamp = (v: number) => Math.min(1, Math.round((v + 0.01) * 100) / 100);
                      setFineOpacity(clamp);
                      fineOpacityDelayRef.current = setTimeout(() => {
                        fineOpacityIntervalRef.current = setInterval(() => setFineOpacity(clamp), 100);
                      }, 400);
                    }}
                    onPointerUp={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                    onPointerLeave={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                    onPointerCancel={() => { clearTimeout(fineOpacityDelayRef.current!); clearInterval(fineOpacityIntervalRef.current!); fineOpacityDelayRef.current = null; fineOpacityIntervalRef.current = null; }}
                  >▲</button>
                  <span className="w-10 text-right font-mono text-xs">{fineOpacity.toFixed(2)}</span>
                </div>
    
                {/* Brush Shape selector */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-sm">Brush Shape:</span>
                  <select
                    value={brushShape}
                    onChange={(e) => setBrushShape(e.target.value as BrushShape)}
                    className="flex-1 px-2 py-0.5 bg-gray-800 border border-gray-600 rounded text-white text-xs"
                    data-testid="select-brush-shape"
                  >
                    <option value="Line">Line</option>
                    <option value="Circle">Circle</option>
                    <option value="Cross">Cross</option>
                    <option value="Square">Square</option>
                    <option value="Diamond">Diamond</option>
                    <option value="Triangle">Triangle</option>
                    <option value="Star">Star</option>
                    <option value="X">X</option>
                  </select>
                </div>
                <label className={`flex items-center gap-2 pl-4 text-xs ${ensoBrushUsable ? "cursor-pointer" : "cursor-not-allowed opacity-40"}`}>
                  <input
                    type="checkbox"
                    checked={ensoBrushEnabled}
                    onChange={(event) => {
                      if (event.target.checked) setPathSmoothing(0);
                      setEnsoBrushEnabled(event.target.checked);
                    }}
                    disabled={!ensoBrushUsable}
                    data-testid="checkbox-enso-brush"
                  />
                  <span>Enso Brush</span>
                  <span className="text-gray-500">manual freehand · guide then render on lift</span>
                </label>
                <section className="ml-4 space-y-2 rounded border border-violet-500/40 bg-violet-950/20 p-2" data-testid="recursive-enso-panel">
                  <label className="flex items-center gap-2 text-xs font-semibold text-violet-200">
                    <input
                      type="checkbox"
                      checked={recursiveEnsoEnabled}
                      onChange={event => setRecursiveEnsoEnabled(event.target.checked)}
                      data-testid="checkbox-recursive-enso"
                    />
                    Recursive Enso
                    <span className="font-normal text-gray-400">10 saved motifs · torus-aware recursion</span>
                  </label>
                  {recursiveEnsoEnabled && (
                    <div className="space-y-2 pl-1">
                      <label className="block rounded border border-violet-400/40 bg-gray-950/40 p-2 text-xs text-violet-100">
                        <span className="flex justify-between gap-2">
                          <span>Universal line width</span>
                          <span>{recursiveEnsoBatch.widthPercent}%</span>
                        </span>
                        <input type="range" min="0" max="400" step="1"
                          value={recursiveEnsoBatch.widthPercent}
                          onChange={event => recursiveEnsoBatch.setWidthPercent(Number(event.target.value))}
                          aria-label="Universal recursion line width"
                          data-testid="recursive-enso-width-percent"
                          className="block h-10 w-full touch-pan-y accent-violet-400" />
                        <span className="block text-[10px] text-gray-400">
                          0% hides strokes · 100% original · 400% four times wider.
                          Scales all visible levels and export; saved motifs stay unchanged.
                        </span>
                      </label>
                      <label className="flex items-center gap-2 text-xs text-violet-100">
                        <span>Universal opacity</span>
                        <span className="ml-auto">{recursiveEnsoBatch.opacityPercent}%</span>
                      </label>
                      <input type="range" min="0" max="100" step="1"
                        value={recursiveEnsoBatch.opacityPercent}
                        onChange={event => recursiveEnsoBatch.setOpacityPercent(Number(event.target.value))}
                        aria-label="Universal recursion opacity"
                        data-testid="recursive-enso-opacity-percent"
                        className="block h-10 w-full touch-pan-y accent-violet-400" />
                      <label className="block space-y-1 text-xs text-violet-100">
                        <span>Universal blend mode</span>
                        <select value={recursiveEnsoBatch.universalBlendMode}
                          onChange={event => recursiveEnsoBatch.setUniversalBlendMode(event.target.value as GlobalCompositeOperation)}
                          aria-label="Universal recursion blend mode"
                          data-testid="recursive-enso-blend-mode"
                          className="h-10 w-full rounded border border-violet-400 bg-gray-800 px-2">
                          {[
                            ["source-over", "Normal"], ["difference", "Difference"], ["exclusion", "Exclusion"],
                            ["multiply", "Multiply"], ["overlay", "Overlay"], ["screen", "Screen"],
                            ["darken", "Darken"], ["lighten", "Lighten"], ["color-dodge", "Color dodge"],
                            ["color-burn", "Color burn"], ["hard-light", "Hard light"], ["soft-light", "Soft light"],
                            ["lighter", "Add / lighter"], ["hue", "Hue"], ["saturation", "Saturation"],
                            ["color", "Color"], ["luminosity", "Luminosity"],
                          ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </label>
                      <p className="text-[10px] text-gray-400">Opacity scales the recorded ink opacity. Blend mode overrides all visible levels, including their overlaps and export. Tint sliders stay independent.</p>
                      <label className="flex items-center gap-2 text-xs text-violet-100">
                        <span>Record / show as:</span>
                        <select value={recursiveEnsoRenderMode} disabled={recursiveEnsoIsCapturing || recursiveEnsoBatch.busy}
                          onChange={event => setRecursiveEnsoRenderMode(event.target.value as "line" | "enso")}
                          data-testid="recursive-enso-render-mode"
                          className="min-w-0 flex-1 rounded border border-violet-400 bg-gray-800 px-2 py-1">
                          <option value="line">Regular line</option>
                          <option value="enso">Enso brush</option>
                        </select>
                      </label>
                      <p className="text-[10px] text-gray-400">
                        Both use the same motif shapes. Switch existing drawings without re-recording.
                        Regular line uses line color, width and shared painting controls, without bristle texture.
                        Recursive copies use compact geometry; saved originals keep their full detail.
                      </p>
                      <details className="rounded border border-violet-400/40 bg-gray-950/60 px-2 py-1.5 text-[10px] text-gray-300"
                        data-testid="recursive-enso-help">
                        <summary className="cursor-pointer select-none font-semibold text-violet-200">? Help · how to draw recursion</summary>
                        <ol className="ml-4 mt-1 list-decimal space-y-0.5 leading-snug">
                          <li>Record each drawing in a numbered slot. Tap a slot card to preview only that motif without changing the artwork; A/B anchors are set automatically and can be dragged.</li>
                          <li>Choose the slot in <strong>Motif to recurse</strong>. By default, that one motif is used. For a chain, enter a sequence with the separate keypad, tap Remember sequence, then enable Use remembered sequence.</li>
                          <li>Choose <strong>Use motif paths (itself)</strong> to recurse onto its own strokes. Or select a green drawing basis slot, record its drawing and stop.</li>
                          <li><strong>0 · Original</strong> is the starting drawing. Recursion 1 replaces its segments with motifs; 2 repeats that on the children; 3 repeats again. Check any combination to compare them. After Draw, these checkboxes update visibility immediately.</li>
                          <li><strong>Draw recursion</strong> replaces artwork in the tile while preserving saved motifs and the surrounding/background color.</li>
                        </ol>
                      </details>
                      <p className="text-xs font-semibold text-violet-200">Motifs · shapes to repeat</p>
                      <div className="grid grid-cols-5 gap-1">
                        {recursiveEnsoSlots.map((slot, index) => (
                          <button key={index} type="button"
                            onClick={() => selectRecursiveSlot(index + 1)}
                            disabled={recursiveEnsoIsCapturing}
                            aria-label={`Select motif slot ${index + 1}${slot ? ", occupied" : ", empty"}`}
                            aria-pressed={recursiveEnsoSelectedSlot === index + 1}
                            data-testid={`recursive-enso-slot-${index + 1}`}
                            className={`min-w-0 rounded border p-1 text-center text-[10px] ${recursiveEnsoSelectedSlot === index + 1 ? "border-violet-300 bg-violet-800/70" : "border-gray-700 bg-gray-900"}`}>
                            <span className="block font-semibold">{index + 1}</span>
                            {slot ? <RecursiveSlotThumbnail slot={slot} /> : <span className="block h-8 text-gray-600">empty</span>}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1 rounded border border-lime-400/70 bg-lime-950/30 p-2">
                        <p className="text-xs font-semibold text-lime-300">Drawing basis · paths to fill</p>
                        <div className="grid grid-cols-4 gap-1">
                          {recursiveEnsoBasisSlots.map((slot, index) => (
                            <button type="button" key={index} disabled={recursiveEnsoIsCapturing}
                              onClick={() => selectRecursiveBasisSlot(index + 1)}
                              aria-label={`Select drawing basis ${index + 1}${slot ? ", occupied" : ", empty"}`}
                              aria-pressed={recursiveEnsoEditor === "basis" && recursiveEnsoSelectedBasis === index + 1}
                              data-testid={`recursive-enso-basis-${index + 1}`}
                              className={`min-w-0 rounded border p-1 text-center text-[10px] text-lime-200 ${recursiveEnsoEditor === "basis" && recursiveEnsoSelectedBasis === index + 1 ? "border-lime-300 bg-lime-700/50" : "border-lime-500/50 bg-gray-950"}`}>
                              <span className="block font-semibold">Basis {index + 1}</span>
                              {slot ? <RecursiveSlotThumbnail slot={slot} /> : <span className="block h-8 text-lime-800">empty</span>}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <button type="button" disabled={recursiveEnsoIsCapturing} onClick={startRecursiveGuide}
                            data-testid="recursive-enso-record-basis"
                            className="rounded bg-lime-700 px-2 py-1 text-xs text-white disabled:opacity-40">
                            Draw freehand / replace basis {recursiveEnsoSelectedBasis}
                          </button>
                          <button type="button" disabled={recursiveEnsoIsCapturing || !recursiveEnsoBasisSlots[recursiveEnsoSelectedBasis - 1]}
                            onClick={deleteRecursiveBasisSlot} className="rounded bg-gray-700 px-2 py-1 text-xs disabled:opacity-40">Delete basis</button>
                        </div>
                        <p className="text-[10px] text-lime-200/70">Each basis saves a separate multi-stroke drawing. Recording opens a blank working area; it does not change your motifs.</p>
                      </div>
                       <p className="text-[10px] text-gray-500">Selecting a slot replaces this preview only. Artwork, exports, and Undo are unchanged.</p>
                       <div className="space-y-1 rounded border border-violet-400/40 bg-gray-950/40 p-2">
                         <label className="flex items-center gap-2 text-xs">
                           <span className="shrink-0">Draw onto:</span>
                           <select value={recursiveEnsoTarget}
                             onChange={event => setRecursiveEnsoTarget(event.target.value as "self" | "guide")}
                             className="min-w-0 flex-1 rounded border border-gray-600 bg-gray-800 px-2 py-1 text-white"
                             data-testid="recursive-enso-host-select">
                             <option value="self">Use motif paths (itself)</option>
                             <option value="guide">Use drawing basis / freehand</option>
                           </select>
                         </label>
                         <label className="flex items-center gap-2 text-xs">
                           <span className="shrink-0">Motif to recurse:</span>
                           <select value={recursiveEnsoSelectedSlot}
                             onChange={event => selectRecursiveSlot(Number(event.target.value))}
                             className="min-w-0 flex-1 rounded border border-gray-600 bg-gray-800 px-2 py-1 text-white"
                             data-testid="recursive-enso-source-slot">
                             {recursiveEnsoSlots.map((slot, index) => (
                               <option key={index} value={index + 1} disabled={!slot}>
                                 Slot {index + 1}{slot ? ` · ${slot.strokes.length} stroke${slot.strokes.length === 1 ? "" : "s"}` : " · empty"}
                               </option>
                             ))}
                           </select>
                         </label>
                         <label className="flex items-center gap-2 text-[11px] text-gray-300">
                           <input type="checkbox" checked={recursiveEnsoUseRememberedSequence}
                             onChange={event => setRecursiveEnsoUseRememberedSequence(event.target.checked)}
                             data-testid="recursive-enso-use-sequence" />
                           Use remembered sequence instead of repeating the selected motif
                         </label>
                         {recursiveEnsoTarget === "guide" && <label className="flex items-center gap-2 text-xs">
                           <span>Drawing basis:</span>
                           <select value={recursiveEnsoSelectedBasis} onChange={event => selectRecursiveBasisSlot(Number(event.target.value))}
                             data-testid="recursive-enso-basis-source" className="min-w-0 flex-1 rounded border border-lime-600 bg-gray-800 p-1">
                             {recursiveEnsoBasisSlots.map((slot, index) => <option key={index} value={index + 1}>
                               Basis {index + 1}{slot ? ` · ${slot.strokes.length} strokes` : " · empty — record first"}
                             </option>)}
                           </select>
                         </label>}
                       </div>
                      <div className="text-[11px] text-gray-300">
                        Editing {recursiveEnsoEditor === "basis" ? `drawing basis ${recursiveEnsoSelectedBasis}` : `motif ${recursiveEnsoSelectedSlot}`} · A {recursiveEnsoAnchors.a ? "set" : "—"} · B {recursiveEnsoAnchors.b ? "set" : "—"}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {recursiveEnsoIsCapturing ? (
                          <button type="button" onClick={stopRecursiveCapture}
                            className="rounded bg-amber-700 px-2 py-1 text-xs text-white">
                            {recursiveEnsoStatus.startsWith("Recording motif") ? "Stop motif" : "Stop basis"}
                          </button>
                        ) : (
                          <button type="button" onClick={startRecursiveMotif}
                            className="rounded bg-violet-700 px-2 py-1 text-xs text-white">Record / replace slot {recursiveEnsoSelectedSlot}</button>
                        )}
                        <button type="button" onClick={deleteRecursiveSlot} disabled={!recursiveEnsoSlots[recursiveEnsoSelectedSlot - 1]}
                          className="rounded bg-red-900 px-2 py-1 text-xs text-white disabled:opacity-40">Delete motif slot</button>
                        <button type="button" onClick={clearRecursiveMotif}
                          className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Clear capture / guide</button>
                      </div>
                      <div className="space-y-1 rounded border border-gray-700/70 p-2">
                        <label className="flex items-center gap-1 text-xs">
                          <span className="shrink-0">Motif sequence:</span>
                          <input value={recursiveEnsoSequenceDraft} onChange={event => setRecursiveEnsoSequenceDraft(event.target.value)}
                            placeholder={`${recursiveEnsoSelectedSlot}`} className="min-w-0 flex-1 rounded border border-gray-600 bg-gray-800 px-2 py-1 text-white"
                             aria-label="Comma or space separated occupied motif slot numbers."
                            data-testid="recursive-enso-sequence-input" />
                        </label>
                         <p className="text-[10px] text-gray-400">Use this separate keypad to build a repeated sequence. The motif cards above always select and preview a slot.</p>
                         <div className="grid grid-cols-5 gap-1">
                           {recursiveEnsoSlots.map((slot, index) => (
                             <button key={index} type="button" disabled={!slot}
                               onClick={() => p.setRecursiveEnsoSequenceDraft(previous => `${previous.trim()}${previous.trim() ? ", " : ""}${index + 1}`)}
                               aria-label={`Add slot ${index + 1} to motif sequence${slot ? "" : ", empty slot"}`}
                               data-testid={`recursive-enso-sequence-key-${index + 1}`}
                               className="rounded border border-gray-700 bg-gray-900 px-2 py-1 text-xs text-white disabled:opacity-30">
                               {index + 1}
                             </button>
                           ))}
                         </div>
                        <div className="flex flex-wrap gap-1">
                          <button type="button" onClick={rememberRecursiveSequence}
                            className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Remember sequence</button>
                          <button type="button" onClick={clearRecursiveSequence}
                            className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Clear sequence</button>
                          <button type="button"
                            onClick={() => p.setRecursiveEnsoSequenceDraft(previous => previous.trim().replace(/(?:,\s*)?[\d]+$/, "").replace(/[,\s]+$/, ""))}
                            aria-label="Remove last motif sequence ID"
                            data-testid="recursive-enso-sequence-backspace"
                            className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Backspace</button>
                        </div>
                         <p className="text-[10px] text-gray-400">Sequences repeat cyclically over target segments. Empty slots cannot be added.</p>
                      </div>
                      {!!recursiveEnsoSlots[recursiveEnsoSelectedSlot - 1] && !recursiveEnsoIsCapturing && (
                        <>
                          <div className="flex gap-1">
                            <button type="button" onClick={() => pickRecursiveAnchor("a")}
                              aria-label="Pick anchor A by tapping the canvas" data-testid="recursive-enso-pick-a"
                              className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Pick A</button>
                            <button type="button" onClick={() => pickRecursiveAnchor("b")}
                              aria-label="Pick anchor B by tapping the canvas" data-testid="recursive-enso-pick-b"
                              className="rounded bg-gray-700 px-2 py-1 text-xs text-white">Pick B</button>
                          </div>
                          <label className="block text-[11px] text-gray-400">Tap Pick A/B, then tap the canvas to reposition that anchor.</label>
                          {recursiveEnsoEditor === "motif" && recursiveEnsoAnchors.a && recursiveEnsoAnchors.b && (
                            <p data-testid="recursive-enso-baseline-length" className="text-[10px] text-sky-200">
                              A–B reference: {Math.hypot(recursiveEnsoAnchors.b.x - recursiveEnsoAnchors.a.x,
                                recursiveEnsoAnchors.b.y - recursiveEnsoAnchors.a.y).toFixed(1)} px.
                              {" "}Longer reference = smaller copies. The artwork still wraps; this reference line does not.
                            </p>
                          )}
                          <p className="text-[10px] leading-snug text-gray-400">
                             Use motif paths starts with the selected motif and substitutes it into its own segments. Drawing basis starts with the separate saved drawing and places motifs along its segments.
                          </p>
                          {recursiveEnsoTarget === "guide" && (
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-lime-300">Basis {recursiveEnsoSelectedBasis}: {recursiveEnsoBasisSlots[recursiveEnsoSelectedBasis - 1]?.strokes.length ?? 0} saved strokes</span>
                            </div>
                          )}
                          <label className="flex items-center gap-2 text-xs">
                            <span>Show recursion stages · last drawn through {recursiveEnsoLevel}</span>
                          </label>
                          {[0, 1, 2, 3].map((level, index) => (
                            <div key={level} className="space-y-1 rounded border border-violet-500/30 p-2 text-xs"
                              data-testid={`recursive-enso-stage-${level}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center gap-1">
                                <input type="checkbox" checked={recursiveEnsoVisibleLevels[index]}
                                  disabled={recursiveEnsoBatch.busy}
                                  data-testid={`recursive-enso-visible-${level}`}
                                  onChange={event => setRecursiveEnsoVisibleLevels(previous => previous.map((value, i) => i === index ? event.target.checked : value))} />
                                {level === 0 ? "0 · Original drawing" : `${level} · Recursion`}
                              </label>
                              <input type="color" value={recursiveEnsoLevelTints[index]} aria-label={`Level ${level} tint`}
                                disabled={recursiveEnsoBatch.busy}
                                className="h-9 w-10 shrink-0"
                                onChange={event => setRecursiveEnsoLevelTints(previous => previous.map((value, i) => i === index ? event.target.value : value))} />
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-gray-300">
                                <span>Tint mix</span>
                                <span>{recursiveEnsoLevelMix[index]}%</span>
                              </div>
                              <input type="range" min={0} max={100} step={1} value={recursiveEnsoLevelMix[index]}
                                disabled={recursiveEnsoBatch.busy}
                                aria-label={`Level ${level} tint mix`}
                                onChange={event => setRecursiveEnsoLevelMix(previous => previous.map((value, i) => i === index ? Number(event.target.value) : value))}
                                className="block h-10 w-full min-w-0 touch-pan-y accent-violet-400" />
                            </div>
                            </div>
                          ))}
                          <p className="text-[10px] text-gray-400">Tint mix 0% preserves each motif’s original colors. Tint is optional.</p>
                          <div className="space-y-2 rounded border border-sky-500/40 bg-sky-950/20 p-2">
                            <p className="text-xs font-medium text-sky-200">Complex drawings · batched processing</p>
                            <label className="block space-y-1 text-xs">
                              <span>Simplification</span>
                              <select value={recursiveEnsoBatch.detail} disabled={recursiveEnsoBatch.busy}
                                data-testid="recursive-enso-simplification" className="h-10 w-full rounded bg-gray-800 px-1"
                                onChange={event => recursiveEnsoBatch.setDetail(event.target.value as import("../recursiveEnsoBatch").RecursiveDetail)}>
                                <option value="detailed">Detailed · preserve most detail</option>
                                <option value="balanced">Balanced · lighter levels 2 and 3</option>
                                <option value="strong">Strong · fewer working points</option>
                                <option value="super">Super simple · coarser curves</option>
                              </select>
                            </label>
                            <label className="block space-y-1 text-xs">
                              <span>Drawing budget</span>
                              <select value={recursiveEnsoBatch.budget} disabled={recursiveEnsoBatch.busy}
                                data-testid="recursive-enso-budget" className="h-10 w-full rounded bg-gray-800 px-1"
                                onChange={event => recursiveEnsoBatch.setBudget(Number(event.target.value))}>
                                <option value={2400}>Standard · 2,400 strokes / 240k points</option>
                                <option value={12000}>Expanded · 12,000 strokes / 600k points</option>
                                <option value={30000}>Large · 30,000 strokes / 1.2m points</option>
                                <option value={60000}>Extra large · 60,000 strokes / 2.4m points</option>
                              </select>
                            </label>
                            <p className="text-[10px] leading-snug text-gray-300">
                              Higher budgets use more memory. Strong / Super simple may remove small details; saved motifs stay unchanged.
                              {recursiveEnsoRenderMode === "enso" && " Textured Enso jobs are limited to 6,000 strokes / 300k points; Regular line allows the larger budgets."}
                              {" "}Hidden earlier stages are still needed to build later ones.
                            </p>
                            <p className="text-[10px] text-gray-400">Extra large is best with Super simple and Regular line. It can still reach its limit or use substantial memory; Cancel remains available.</p>
                            <button type="button" onClick={recursiveEnsoBatch.attempt}
                              disabled={recursiveEnsoBatch.busy || !recursiveEnsoVisibleLevels.some(Boolean)}
                              data-testid="recursive-enso-attempt-complex"
                              className="min-h-10 w-full rounded bg-sky-800 px-2 text-xs text-white disabled:opacity-40">
                              Attempt complex drawing
                            </button>
                            <p className="text-[10px] text-sky-200">Uses Regular line + Strong simplification (or keeps Super simple), with at least the Expanded budget.</p>
                          </div>
                          <p data-testid="recursive-enso-draw-plan" className="rounded border border-violet-500/50 bg-violet-950/40 p-2 text-xs text-violet-100">
                            I am set to draw {recursiveEnsoUseRememberedSequence ? `motif sequence ${recursiveEnsoSequenceDraft || "(remember a sequence first)"}` : `motif number ${recursiveEnsoSelectedSlot}`} using {recursiveEnsoTarget === "self" ? "itself (its own paths)" : `drawing basis ${recursiveEnsoSelectedBasis}`} as {recursiveEnsoRenderMode === "line" ? "a regular line" : "an Enso brush"}.
                            {" "}Show: {[0, 1, 2, 3].filter(level => recursiveEnsoVisibleLevels[level]).map(level => level === 0 ? "original (0)" : `recursion ${level}`).join(", ") || "nothing"}.
                          </p>
                          <button type="button" onClick={generateRecursiveEnsoLevel}
                            disabled={recursiveEnsoBatch.busy || !recursiveEnsoVisibleLevels.some(Boolean)}
                            className="min-h-10 rounded bg-violet-700 px-2 py-1 text-xs text-white disabled:opacity-40">
                            Draw recursion (replace tile artwork)
                          </button>
                        </>
                      )}
                      {recursiveEnsoBatch.busy && (
                        <div role="status" data-testid="recursive-enso-batch-progress" className="space-y-2 rounded border border-sky-400 p-2 text-xs text-sky-100">
                          <p>{recursiveEnsoBatch.progress}</p>
                          <p className="text-[10px]">The previous artwork stays intact until both image resolutions finish.</p>
                          <button type="button" onClick={recursiveEnsoBatch.cancel} data-testid="recursive-enso-cancel"
                            className="min-h-10 w-full rounded bg-red-900 px-2 text-white">Cancel drawing</button>
                        </div>
                      )}
                      <p className="text-[11px] leading-snug text-gray-400">{recursiveEnsoStatus}</p>
                      {recursiveEnsoError && <p role="alert" className="text-[11px] text-red-300">{recursiveEnsoError}</p>}
                    </div>
                  )}
                </section>
                <div className="space-y-2 pl-4" data-testid="enso-quick-controls">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className="flex items-center gap-2 text-xs">
                    <span>Line Color:</span>
                    <input
                      type="color"
                      aria-label="Enso line color"
                      value={globalColorActive
                        ? globalColor
                        : pendulums[Math.min(2, pendulums.length - 1)]?.color || "#ffffff"}
                      onChange={(event) => {
                        const color = event.target.value;
                        setGlobalColor(color);
                        globalColorRef.current = color;
                        setGlobalColorActive(true);
                        globalColorActiveRef.current = true;
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-gray-600 bg-transparent p-0.5"
                      data-testid="input-enso-line-color"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <span>Background:</span>
                    <input
                      type="color"
                      aria-label="Enso background color"
                      value={bgColor}
                      onChange={(event) => setBgColor(event.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-gray-600 bg-transparent p-0.5"
                      data-testid="input-enso-background-color"
                    />
                  </label>
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-28">Bristle Palette:</span>
                    <select
                      value={ensoPalette}
                      onChange={(event) => {
                        const palette = event.target.value as EnsoPalette;
                        setEnsoPalette(palette);
                        if (palette === "solid") {
                          setEnsoInkDepletion(false);
                          setEnsoOpacityFade(0);
                        }
                      }}
                      className="h-7 flex-1 rounded border border-gray-600 bg-gray-800 px-2 text-xs text-white"
                      data-testid="select-enso-palette"
                    >
                      {ENSO_PALETTES.map((palette) => (
                        <option key={palette.value} value={palette.value}>{palette.label}</option>
                      ))}
                    </select>
                  </label>
                  {ensoPalette === "two-inks" && (
                    <label className="flex items-center gap-2 text-xs">
                      <span className="w-28">Second Ink:</span>
                      <input
                        type="color"
                        aria-label="Enso second ink color"
                        value={ensoSecondaryColor}
                        onChange={(event) => setEnsoSecondaryColor(event.target.value)}
                        className="h-7 w-9 cursor-pointer rounded border border-gray-600 bg-transparent p-0.5"
                        data-testid="input-enso-second-color"
                      />
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ensoInkDepletion}
                      onChange={(event) => setEnsoInkDepletion(event.target.checked)}
                      data-testid="checkbox-enso-ink-depletion"
                    />
                    <span>Ink Depletion</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={velocityWidth}
                      onChange={(event) => {
                        setVelocityWidth(event.target.checked);
                        if (event.target.checked) {
                          velocityWidthRangeRef.current = {
                            min: Infinity, max: 0, decay: 0.995, totalDistance: 0,
                          };
                        }
                      }}
                      data-testid="checkbox-enso-speed-width"
                    />
                    <span>Speed → Width</span>
                  </label>
                  <label className={`flex items-center gap-2 text-xs ${velocityWidth ? "" : "opacity-40"}`}>
                    <span className="w-28">Minimum Width:</span>
                    <Slider
                      value={[velocityWidthMin]}
                      min={0.5} max={100} step={0.5}
                      disabled={!velocityWidth}
                      onValueChange={([value]) => {
                        setVelocityWidthMin(value);
                        setVelocityWidthMinText(String(value));
                        if (value > velocityWidthMax) {
                          setVelocityWidthMax(value);
                          setVelocityWidthMaxText(String(value));
                        }
                      }}
                      className="flex-1"
                      data-testid="slider-enso-width-min"
                    />
                    <span className="w-12 text-right font-mono">{velocityWidthMin} px</span>
                  </label>
                  <label className={`flex items-center gap-2 text-xs ${velocityWidth ? "" : "opacity-40"}`}>
                    <span className="w-28">Maximum Width:</span>
                    <Slider
                      value={[velocityWidthMax]}
                      min={0.5} max={500} step={0.5}
                      disabled={!velocityWidth}
                      onValueChange={([value]) => {
                        setVelocityWidthMax(value);
                        setVelocityWidthMaxText(String(value));
                        if (value < velocityWidthMin) {
                          setVelocityWidthMin(value);
                          setVelocityWidthMinText(String(value));
                        }
                      }}
                      className="flex-1"
                      data-testid="slider-enso-width-max"
                    />
                    <span className="w-12 text-right font-mono">{velocityWidthMax} px</span>
                  </label>
                </div>
                <div className="pl-8 text-[10px] text-gray-500">
                  Shared painting controls apply to freehand on lift and to motion trails as they draw.
                </div>
                <div className={`space-y-2 pl-4 ${ensoSettingsUsable ? "" : "opacity-40"}`}>
                  <label className={`flex items-center gap-2 text-xs ${ensoSettingsUsable ? "cursor-pointer" : "cursor-not-allowed"}`}>
                    <input
                      type="checkbox"
                      checked={ensoVelocitySensitive}
                      onChange={(event) => setEnsoVelocitySensitive(event.target.checked)}
                      disabled={!ensoSettingsUsable}
                      data-testid="checkbox-enso-velocity-sensitive"
                    />
                    <span>Velocity Sensitive</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-28">Velocity Response:</span>
                    <Slider
                      value={[ensoVelocityResponse]}
                      onValueChange={(values: number[]) => setEnsoVelocityResponse(values[0])}
                      min={0} max={200} step={1}
                      disabled={!ensoSettingsUsable || !ensoVelocitySensitive}
                      className="flex-1"
                      data-testid="slider-enso-velocity-response"
                    />
                    <span className="w-12 text-right font-mono">{ensoVelocityResponse}%</span>
                  </label>
                  <div className="pl-28 text-[10px] text-gray-500">
                    With Speed → Width off, this sets Enso's native slow-wide / fast-thin response. When Speed → Width is on, its Min/Max and Fast=Thin/Thick setting control the width instead.
                  </div>
                  <label className="flex items-center gap-2 text-xs">
                    <span className="w-28">Dry Brush:</span>
                    <Slider
                      value={[ensoDryBrush]}
                      onValueChange={(values: number[]) => setEnsoDryBrush(values[0])}
                      min={0} max={100} step={1}
                      disabled={!ensoSettingsUsable}
                      className="flex-1"
                      data-testid="slider-enso-dry-brush"
                    />
                    <span className="w-12 text-right font-mono">{ensoDryBrush}%</span>
                  </label>
                  {ensoSettingsUsable && (
                    <>
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-28">Bristle Spread:</span>
                        <Slider
                          value={[ensoBristleSpread]}
                          onValueChange={(values: number[]) => setEnsoBristleSpread(values[0])}
                          min={0.5} max={3} step={0.1}
                          className="flex-1"
                          data-testid="slider-enso-bristle-spread"
                        />
                        <span className="w-12 text-right font-mono">{ensoBristleSpread.toFixed(1)}x</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-28">Bristle Diameter:</span>
                        <Slider
                          value={[ensoBristleDiameter]}
                          onValueChange={(values: number[]) => setEnsoBristleDiameter(values[0])}
                          min={0.1} max={111} step={0.1}
                          className="flex-1"
                          data-testid="slider-enso-bristle-diameter"
                        />
                        <span className="w-12 text-right font-mono">{ensoBristleDiameter.toFixed(1)} px</span>
                      </label>
                      <label className={`flex items-center gap-2 text-xs ${ensoSettingsUsable ? "cursor-pointer" : "cursor-not-allowed"}`}>
                        <span className="w-28">Outer Bristles Thin</span>
                        <input
                          type="checkbox"
                          checked={ensoOuterBristlesThin}
                          onChange={(event) => setEnsoOuterBristlesThin(event.target.checked)}
                          disabled={!ensoSettingsUsable}
                          data-testid="checkbox-enso-outer-bristles-thin"
                        />
                      </label>
                      <div className="pl-28 text-[10px] text-gray-500">
                        Smoothly thins the outer hairs by up to 70%.
                      </div>
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-28">Bristle Count:</span>
                        <Slider
                          value={[ensoBristleCount]}
                          onValueChange={(values: number[]) => setEnsoBristleCount(values[0])}
                          min={1} max={46} step={1}
                          className="flex-1"
                          data-testid="slider-enso-bristle-count"
                        />
                        <span className="w-12 text-right font-mono">{ensoBristleCount}</span>
                      </label>
                      <div className="pl-28 text-[11px] text-muted-foreground">
                        Count keeps the brush spacing. Large diameters can extend beyond it and merge.
                      </div>
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-28">Opacity Variation:</span>
                        <Slider
                          value={[ensoBristleOpacityVariation]}
                          onValueChange={(values: number[]) => setEnsoBristleOpacityVariation(values[0])}
                          min={0} max={100} step={1}
                          className="flex-1"
                          data-testid="slider-enso-bristle-opacity-variation"
                        />
                        <span className="w-12 text-right font-mono">{ensoBristleOpacityVariation}%</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs">
                        <span className="w-28">Opacity Fade:</span>
                        <Slider
                          value={[ensoOpacityFade]}
                          onValueChange={(values: number[]) => setEnsoOpacityFade(values[0])}
                          min={0} max={100} step={1}
                          className="flex-1"
                          data-testid="slider-enso-opacity-fade"
                        />
                        <span className="w-12 text-right font-mono">{ensoOpacityFade}%</span>
                      </label>
                      <div className="pl-28 flex justify-between text-[10px] text-gray-500">
                        <span>No fade</span>
                        <span>Full fade</span>
                      </div>
                    </>
                  )}
                </div>
    
                {/* Blend Mode selector */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-sm">Blend Mode:</span>
                  <select
                    value={blendMode}
                    onChange={(e) => setBlendMode(e.target.value as GlobalCompositeOperation | "invert")}
                    className="flex-1 px-2 py-0.5 bg-gray-800 border border-gray-600 rounded text-white text-xs"
                    data-testid="select-blend-mode"
                  >
                    <option value="source-over">Normal</option>
                    <optgroup label="─── Darken ───">
                      <option value="multiply">Multiply</option>
                      <option value="darken">Darken</option>
                      <option value="color-burn">Color Burn</option>
                    </optgroup>
                    <optgroup label="─── Lighten ───">
                      <option value="screen">Screen</option>
                      <option value="lighten">Lighten</option>
                      <option value="color-dodge">Color Dodge</option>
                    </optgroup>
                    <optgroup label="─── Contrast ───">
                      <option value="overlay">Overlay</option>
                      <option value="soft-light">Soft Light</option>
                      <option value="hard-light">Hard Light</option>
                    </optgroup>
                    <optgroup label="─── Difference ───">
                      <option value="difference">Difference</option>
                      <option value="invert">Invert</option>
                      <option value="exclusion">Exclusion</option>
                    </optgroup>
                    <optgroup label="─── Color ───">
                      <option value="hue">Hue</option>
                      <option value="saturation">Saturation</option>
                      <option value="color">Color</option>
                      <option value="luminosity">Luminosity</option>
                    </optgroup>
                    <optgroup label="─── Erase ───">
                      <option value="destination-out">Erase</option>
                      <option value="source-atop">Source Atop</option>
                    </optgroup>
                  </select>
                </div>

                {/* Permanent Undo / Redo buttons — fixed position, always visible */}
                <div className="flex items-center gap-2">
                  <button
                    data-testid="button-undo-fixed"
                    onClick={performUndo}
                    disabled={!canUndo}
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      padding: "5px 0",
                      background: undoFlash ? "#0e7490" : canUndo ? "#374151" : "#1f2937",
                      border: undoFlash ? "1px solid #22d3ee" : "1px solid #4b5563",
                      borderRadius: "6px",
                      color: undoFlash ? "#ffffff" : canUndo ? "#ffffff" : "#6b7280",
                      fontSize: "12px",
                      cursor: canUndo ? "pointer" : "default",
                      transition: "background 0.15s, border-color 0.15s",
                    }}
                  >
                    <Undo2 size={14} />
                    Undo
                  </button>
                  <button
                    data-testid="button-redo-fixed"
                    onClick={performRedo}
                    disabled={!canRedo}
                    style={{
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      padding: "5px 0",
                      background: canRedo ? "#374151" : "#1f2937",
                      border: "1px solid #4b5563",
                      borderRadius: "6px",
                      color: canRedo ? "#ffffff" : "#6b7280",
                      fontSize: "12px",
                      cursor: canRedo ? "pointer" : "default",
                    }}
                  >
                    <Redo2 size={14} />
                    Redo
                  </button>
                </div>

                {/* Image Stamp — glowing quick-access button */}
                <button
                  data-testid="checkbox-image-stamp-enabled-top"
                  onClick={() => {
                    setImageStampEnabled(v => !v);
                    setShowImageStampPanel(true);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    width: "100%",
                    padding: "7px 12px",
                    borderRadius: "6px",
                    border: imageStampEnabled
                      ? "1px solid rgba(255,60,60,0.9)"
                      : "1px solid rgba(255,60,60,0.35)",
                    background: imageStampEnabled
                      ? "rgba(220,30,30,0.25)"
                      : "rgba(160,20,20,0.12)",
                    boxShadow: imageStampEnabled
                      ? "0 0 12px rgba(255,50,50,0.55), inset 0 0 8px rgba(255,80,80,0.15)"
                      : "none",
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                >
                  {/* Glow dot */}
                  <span style={{
                    display: "inline-block",
                    width: "9px",
                    height: "9px",
                    borderRadius: "50%",
                    background: imageStampEnabled ? "#ff3a3a" : "#661111",
                    boxShadow: imageStampEnabled ? "0 0 8px 3px rgba(255,50,50,0.8)" : "none",
                    flexShrink: 0,
                    transition: "all 0.2s ease",
                  }} />
                  <span style={{
                    fontSize: "12px",
                    fontFamily: "monospace",
                    fontWeight: "bold",
                    color: imageStampEnabled ? "#ff6666" : "#883333",
                    letterSpacing: "0.05em",
                    transition: "color 0.2s ease",
                  }}>
                    IMAGE STAMP {imageStampEnabled ? "ON" : "OFF"}
                  </span>
                </button>
    
                {/* Stamp Spacing + Rotate to Path — shown when a stamp shape is active */}
                {brushShape !== "Line" && (
                  <div className="flex items-center gap-2">
                    <span className="w-20 text-sm">Stamp Spacing:</span>
                    <Slider
                      value={[stampSpacing]}
                      onValueChange={(v: number[]) => {
                        setStampSpacing(v[0]);
                        setStampSpacingText(v[0].toString());
                      }}
                      min={1} max={300} step={1}
                      className="flex-1"
                      data-testid="slider-stamp-spacing"
                    />
                    <input
                      type="text"
                      value={stampSpacingText}
                      onChange={(e) => {
                        setStampSpacingText(e.target.value);
                        const n = parseInt(e.target.value);
                        if (!isNaN(n) && n >= 1 && n <= 300) setStampSpacing(n);
                      }}
                      className="w-10 bg-gray-800 border border-gray-600 rounded px-1 text-white text-xs font-mono text-right"
                      data-testid="input-stamp-spacing"
                    />
                    <span className="text-xs text-gray-500">px</span>
                  </div>
                )}
    
                {brushShape !== "Line" && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rotateToPath}
                      onChange={(e) => setRotateToPath(e.target.checked)}
                      className="accent-green-500"
                      data-testid="checkbox-rotate-to-path"
                    />
                    <span className="text-sm">Rotate to Path</span>
                  </label>
                )}
    
                <label className="flex items-center gap-2">
                  <span className="w-20">Speed:</span>
                  <Slider 
                    value={[speed]} 
                    onValueChange={(v: number[]) => setSpeed(v[0])} 
                    min={0.1} max={10} step={0.1} 
                    className="flex-1"
                    data-testid="slider-speed"
                  />
                  <span className="w-10 text-right font-mono">{speed.toFixed(1)}x</span>
                </label>
    
                <label className="flex items-center gap-2">
                  <span className="w-20">Fade:</span>
                  <Slider 
                    value={[fadeFactor]} 
                    onValueChange={(v: number[]) => setFadeFactor(v[0])} 
                    min={0} max={0.2} step={0.01} 
                    className="flex-1"
                    disabled={permanentTrail}
                    data-testid="slider-fade"
                  />
                  <span className="w-10 text-right font-mono">{fadeFactor.toFixed(2)}</span>
                </label>
    
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={permanentTrail} 
                    onChange={(e) => setPermanentTrail(e.target.checked)}
                    data-testid="checkbox-permanent"
                  />
                  <span>Permanent Trail</span>
                </label>
    
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={connectTrails} 
                    onChange={(e) => setConnectTrails(e.target.checked)}
                    data-testid="checkbox-connect"
                  />
                  <span>Connect Lines</span>
                </label>
    
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" 
                    checked={showPendulumOverlay} 
                    onChange={(e) => setShowPendulumOverlay(e.target.checked)}
                    data-testid="checkbox-overlay"
                  />
                  <span>Show Pendulum Arms</span>
                </label>
    
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={globalColorActive}
                      onChange={(e) => { const v = e.target.checked; setGlobalColorActive(v); globalColorActiveRef.current = v; }}
                      data-testid="checkbox-global-color"
                    />
                    <span>Global Color</span>
                  </label>
                  {globalColorActive && (
                    <input
                      type="color"
                      value={globalColor}
                      onChange={(e) => { const v = e.target.value; setGlobalColor(v); globalColorRef.current = v; }}
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                      data-testid="input-global-color"
                      title="Override all trail and moon colours"
                    />
                  )}
                </div>

                <section className="space-y-2 rounded border border-slate-700 p-2" aria-label="Edge Powder controls">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={edgePowderEnabled}
                      onChange={(e) => setEdgePowderEnabled(e.target.checked)}
                      data-testid="checkbox-edge-powder" />
                    <span>Edge Powder</span>
                  </label>
                  {edgePowderEnabled && (
                    <>
                      {([
                        ["Edge width", edgePowderWidth, setEdgePowderWidth, 1, 16, "slider-edge-powder-width"],
                        ["Grain density", edgePowderDensity, setEdgePowderDensity, 0, 100, "slider-edge-powder-density"],
                        ["Scatter distance", edgePowderScatter, setEdgePowderScatter, 0, 24, "slider-edge-powder-scatter"],
                        ["Softness", edgePowderSoftness, setEdgePowderSoftness, 0, 100, "slider-edge-powder-softness"],
                      ] as const).map(([label, value, setter, min, max, testId]) => (
                        <label key={testId} className="flex flex-col gap-1 text-xs text-slate-300">
                          <span className="flex justify-between"><span>{label}</span><span>{value}</span></span>
                          <input type="range" min={min} max={max} value={value}
                            onChange={(e) => setter(Number(e.target.value))}
                            aria-label={label} data-testid={testId}
                            className="h-5 w-full accent-cyan-400" />
                        </label>
                      ))}
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={edgePowderOrganic}
                          onChange={(e) => setEdgePowderOrganic(e.target.checked)}
                          data-testid="checkbox-edge-powder-organic" />
                        Organic variation (stable)
                      </label>
                      <button type="button" onClick={reapplyEdgePowder}
                        className="rounded border border-slate-600 px-2 py-1 text-xs hover:bg-slate-800"
                        data-testid="button-reapply-edge-powder">
                        Reapply Edge Powder
                      </button>
                      <p className="text-[10px] text-slate-400">
                        Refreshes after drawing settles, imports, fills, and pixel filters. Use Reapply after other static tool changes.
                      </p>
                    </>
                  )}
                </section>
    
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    size="sm"
                    variant={isFrozen ? "secondary" : "outline"}
                    onClick={() => setIsFrozen(!isFrozen)}
                    className={isFrozen ? "bg-orange-500 hover:bg-orange-600 text-white" : ""}
                    data-testid="button-freeze"
                  >
                    {isFrozen ? "Frozen" : "Freeze"}
                  </Button>
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer" title="Uses real motion speed; affects new pendulum trails only.">
                    <input
                      type="checkbox"
                      checked={ensoTrailBrushEnabled}
                      onChange={(event) => setEnsoTrailBrushEnabled(event.target.checked)}
                      data-testid="checkbox-enso-trail-brush"
                    />
                    <span>Enso Pendulum Trails</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs cursor-pointer" title="Uses real moon velocity; affects new gravity-pen trails only.">
                    <input
                      type="checkbox"
                      checked={ensoGravityBrushEnabled}
                      onChange={(event) => setEnsoGravityBrushEnabled(event.target.checked)}
                      data-testid="checkbox-enso-gravity-brush"
                    />
                    <span>Enso Gravity Trails</span>
                  </label>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setDrawingPaused(v => !v)}
                    className={drawingPaused ? "bg-sky-600 hover:bg-sky-700 text-white" : ""}
                    data-testid="button-pen-pause"
                    title={drawingPaused ? "Pen is up — pendulum swings but makes no marks. Click to put pen down." : "Pen is down — pendulum draws as it moves. Click to lift pen without freezing."}
                  >
                    {drawingPaused ? "Pen Up" : "Pen Down"}
                  </Button>
                  <span className="basis-full pl-1 text-[10px] text-slate-400">
                    Independent of freehand and Kolam Enso. Uses shared bristle and painting settings. While enabled, Enso replaces dots and stamps for that motion source.
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { anchorOffsetRef.current = { x: 0, y: 0 }; }}
                    data-testid="button-anchor-center"
                    title="Reset the pendulum anchor back to the centre of the canvas"
                  >
                    Reset Anchor
                  </Button>
                  {/* ── Gravity Pen button ── */}
                  <Button
                    size="sm"
                    variant={gravityPenMode ? "secondary" : "outline"}
                    onClick={() => setGravityPenMode(prev => !prev)}
                    className={gravityPenMode ? "bg-amber-600 text-white" : ""}
                    data-testid="button-gravity-pen-top"
                    title="Gravity Pen — tap canvas to spawn orbiting moons around a draggable gravity node"
                  >
                    Gravity Pen
                  </Button>
                  {gravityPenMode && (
                    <GravityPenPanel
                      TORUS_SIZE={TORUS_SIZE}
                      gravG={gravG} setGravG={setGravG}
                      gravEccentricity={gravEccentricity} setGravEccentricity={setGravEccentricity}
                      gravMoonMassLog={gravMoonMassLog} setGravMoonMassLog={setGravMoonMassLog}
                      gravMoonMassLogRef={gravMoonMassLogRef}
                      globalMoonMassActive={globalMoonMassActive} setGlobalMoonMassActive={setGlobalMoonMassActive}
                      globalMoonMassActiveRef={globalMoonMassActiveRef}
                      globalMoonMassValue={globalMoonMassValue} setGlobalMoonMassValue={setGlobalMoonMassValue}
                      globalMoonMassValueRef={globalMoonMassValueRef}
                      globalMoonMassText={globalMoonMassText} setGlobalMoonMassText={setGlobalMoonMassText}
                      selectedMoonIdx={selectedMoonIdx} setSelectedMoonIdx={setSelectedMoonIdx}
                      selectedMoonMass={selectedMoonMass} setSelectedMoonMass={setSelectedMoonMass}
                      selectedMoonMassText={selectedMoonMassText} setSelectedMoonMassText={setSelectedMoonMassText}
                      moonsRef={moonsRef} moonCount={moonCount} setMoonCount={setMoonCount}
                      gravMaxSpeed={gravMaxSpeed} setGravMaxSpeed={setGravMaxSpeed}
                      gravMinDist={gravMinDist} setGravMinDist={setGravMinDist}
                      gravNodes={gravNodes} setGravNodes={setGravNodes} gravNodesRef={gravNodesRef}
                      selectedNodeIdx={selectedNodeIdx} setSelectedNodeIdx={setSelectedNodeIdx}
                      selectedNodeIdxRef={selectedNodeIdxRef}
                      selectedNodeMassText={selectedNodeMassText} setSelectedNodeMassText={setSelectedNodeMassText}
                      nextNodeIdRef={nextNodeIdRef}
                    />
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={clearCanvas}
                    data-testid="button-clear-top"
                  >
                    Clear
                  </Button>
                  <Button 
                    size="sm" 
                    variant="secondary" 
                    onClick={() => applyNoiseFilter()}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    data-testid="button-noise-once-top"
                  >
                    Noise
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => applyBlurFilter()}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    data-testid="button-blur-once-top"
                  >
                    Blur
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => applyInvertFilter()}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    data-testid="button-invert-top"
                  >
                    Inv
                  </Button>
                  <Button
                    size="sm"
                    variant={showContrastControls ? "secondary" : "outline"}
                    onClick={() => setShowContrastControls(v => !v)}
                    className={showContrastControls ? "bg-orange-600 text-white" : ""}
                    data-testid="button-hicon-toggle-top"
                    title="Sigmoid high-contrast — adjustable strength and midpoint"
                  >HiCon</Button>
                  {showContrastControls && (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Str</span>
                        <input
                          type="range" min={1} max={20} step={1}
                          value={contrastStrength}
                          onChange={e => setContrastStrength(Number(e.target.value))}
                          className="w-16 accent-orange-500"
                          data-testid="slider-contrast-strength-top"
                        />
                        <span className="text-xs font-mono text-slate-300 w-5">{contrastStrength}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Mid</span>
                        <input
                          type="range" min={0} max={255} step={1}
                          value={contrastMidpoint}
                          onChange={e => setContrastMidpoint(Number(e.target.value))}
                          className="w-16 accent-orange-500"
                          data-testid="slider-contrast-midpoint-top"
                        />
                        <span className="text-xs font-mono text-slate-300 w-7">{contrastMidpoint}</span>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => { saveSnapshot(); applyContrastFilter(contrastStrength, contrastMidpoint); }}
                        className="bg-orange-600 hover:bg-orange-700 text-white"
                        data-testid="button-contrast-apply-top"
                        title="Apply sigmoid contrast to canvas"
                      >Apply</Button>
                    </>
                  )}
                  <span className="text-xs text-slate-500 px-1 border-l border-slate-600 whitespace-nowrap select-none">SelBlur</span>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Tol</span>
                        <input
                          type="range" min={0} max={117} step={1}
                          value={selectBlurTolerance}
                          onChange={e => setSelectBlurTolerance(Number(e.target.value))}
                          className="w-14 accent-orange-500"
                          data-testid="slider-selblur-tolerance-top"
                          title="Tolerance: defines where shadow/highlight zones end (0=tight, 117=wide)"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{selectBlurTolerance}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Shd</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={selectBlurShadows}
                          onChange={e => setSelectBlurShadows(Number(e.target.value))}
                          className="w-14 accent-orange-500"
                          data-testid="slider-selblur-shadows-top"
                          title="Shadow blur strength (0 = keep blacks sharp)"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{selectBlurShadows}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Mid</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={selectBlurMids}
                          onChange={e => setSelectBlurMids(Number(e.target.value))}
                          className="w-14 accent-orange-500"
                          data-testid="slider-selblur-mids-top"
                          title="Midtone blur strength"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{selectBlurMids}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Hi</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={selectBlurHighlights}
                          onChange={e => setSelectBlurHighlights(Number(e.target.value))}
                          className="w-14 accent-orange-500"
                          data-testid="slider-selblur-highlights-top"
                          title="Highlight blur strength (0 = keep whites sharp)"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{selectBlurHighlights}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Rad</span>
                        <input
                          type="range" min={1} max={111} step={1}
                          value={selectBlurRadius}
                          onChange={e => setSelectBlurRadius(Number(e.target.value))}
                          className="w-14 accent-orange-500"
                          data-testid="slider-selblur-radius-top"
                          title="Blur kernel radius in pixels (1=2px soft, 111=223px wide — toroidally wrapped)"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{selectBlurRadius}</span>
                      </div>
                      <button
                        onClick={() => setSelectBlurSharp(v => !v)}
                        className={`text-xs px-2 py-1 rounded border transition-colors ${selectBlurSharp ? "bg-sky-600 border-sky-500 text-white" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                        data-testid="button-selblur-sharp-top"
                        title={selectBlurSharp ? "Sharp mode: unsharp-mask amplifies edges/texture in chosen zones" : "Blur mode: softens chosen zones toward neighbourhood average"}
                      >{selectBlurSharp ? "Sharp" : "Blur"}</button>
                      <button
                        onClick={() => setSelectBlurGlow(v => !v)}
                        className={`text-xs px-2 py-1 rounded border transition-colors ${selectBlurGlow ? "bg-yellow-500 border-yellow-400 text-black" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                        data-testid="button-selblur-glow-top"
                        title={selectBlurGlow ? "Glow ON — zone gate uses blurred luminance: bright/dark regions bloom outward into neighbours" : "Glow OFF — zone gate uses each pixel's own luminance: zones affect their own interior"}
                      >Glow</button>
                      <button
                        onClick={() => { bloomEyedropperRef.current = !bloomEyedropper; setBloomEyedropper(v => !v); }}
                        className={`p-1 rounded border transition-colors ${bloomEyedropper ? "bg-yellow-500 border-yellow-400 text-black" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                        data-testid="button-bloom-eyedropper-top"
                        title={bloomEyedropper ? "Eyedropper active — click canvas to sample bloom colour" : "Eyedropper — click canvas to pick bloom colour"}
                      ><Pipette className="w-3 h-3" /></button>
                      <input
                        type="color"
                        value={bloomColor}
                        onChange={e => setBloomColor(e.target.value)}
                        className="w-6 h-6 rounded border border-gray-600 cursor-pointer bg-transparent p-0"
                        data-testid="input-bloom-color-top"
                        title="Bloom colour — the colour that will spread outward as a halo"
                      />
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Tol</span>
                        <input
                          type="range" min={0} max={255} step={1}
                          value={bloomTol}
                          onChange={e => setBloomTol(Number(e.target.value))}
                          className="w-12 accent-purple-500"
                          data-testid="slider-bloom-tol-top"
                          title="Tolerance — how loosely the chosen colour is matched (0=exact colour only, 255=match everything)"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{bloomTol}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Amt</span>
                        <input
                          type="range" min={0} max={100} step={1}
                          value={bloomStr}
                          onChange={e => setBloomStr(Number(e.target.value))}
                          className="w-12 accent-purple-500"
                          data-testid="slider-bloom-str-top"
                          title="Amount — how strongly the halo pulls surrounding pixels toward the bloom colour"
                        />
                        <span className="text-xs font-mono text-slate-300 w-6">{bloomStr}</span>
                      </div>
                      <button
                        onClick={() => { saveSnapshot(); applyBloom(bloomColor, bloomTol, bloomStr, selectBlurRadius); }}
                        className="text-xs px-2 py-1 rounded border transition-colors bg-purple-700 border-purple-500 text-white hover:bg-purple-600"
                        data-testid="button-selblur-bloom-top"
                        title="Bloom — spreads the chosen colour outward as a halo into surrounding pixels"
                      >Bloom</button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => { saveSnapshot(); applySelectiveBlur(selectBlurTolerance, selectBlurShadows, selectBlurMids, selectBlurHighlights, selectBlurRadius, selectBlurSharp, selectBlurGlow); }}
                        className="bg-orange-600 hover:bg-orange-700 text-white"
                        data-testid="button-selblur-apply-top"
                        title="Apply selective blur / sharpen / glow to canvas"
                      >Apply</Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={performUndo}
                    disabled={!canUndo}
                    data-testid="button-undo-top"
                    title="Undo last draw / fill / distort"
                    style={undoFlash ? { background: "#0e7490", borderColor: "#22d3ee", color: "#ffffff", transition: "background 0.15s, border-color 0.15s" } : undefined}
                  ><Undo2 className="w-3.5 h-3.5" /></Button>
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={performRedo}
                    disabled={!canRedo}
                    data-testid="button-redo-top"
                    title="Redo"
                  ><Redo2 className="w-3.5 h-3.5" /></Button>
                  <Button
                    size="sm"
                    variant={showGrid ? "secondary" : "outline"}
                    onClick={() => setShowGrid(v => !v)}
                    className={showGrid ? "bg-cyan-700 text-white border-cyan-500" : ""}
                    data-testid="button-grid-top"
                    title="Toggle 6×6 draftsman grid (CSS overlay, not exported)"
                  >Grid</Button>
                  <Button
                    size="sm"
                    variant={bucketMode ? "secondary" : "outline"}
                    onClick={() => setBucketMode(v => !v)}
                    className={bucketMode ? "bg-orange-500 hover:bg-orange-600 text-white" : ""}
                    data-testid="button-bucket-top"
                    title="Paint bucket: click canvas to replace similar colours"
                  >
                    Fill
                  </Button>
                  {bucketMode && (
                    <>
                      <input
                        type="color"
                        value={bucketFillColor}
                        onChange={(e) => setBucketFillColor(e.target.value)}
                        className="w-7 h-7 cursor-pointer rounded border border-slate-600 bg-transparent p-0"
                        title="Fill colour"
                        data-testid="input-bucket-color-top"
                      />
                      <div className="flex items-center gap-0.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setBucketFillMode("flood")}
                          className={`px-1.5 text-xs ${bucketFillMode === "flood" ? "bg-orange-700 text-white border-orange-500" : ""}`}
                          data-testid="button-bucket-mode-flood-top"
                          title="Flood fill: spreads from click point, stops at colour edges"
                        >Flood</Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setBucketFillMode("global")}
                          className={`px-1.5 text-xs ${bucketFillMode === "global" ? "bg-orange-700 text-white border-orange-500" : ""}`}
                          data-testid="button-bucket-mode-global-top"
                          title="Global fill: replaces all matching pixels across entire canvas"
                        >Global</Button>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-slate-400 whitespace-nowrap">Tol</span>
                        <input
                          type="range"
                          min={0}
                          max={442}
                          value={bucketTolerance}
                          onChange={(e) => setBucketTolerance(Number(e.target.value))}
                          className="w-20 accent-orange-500"
                          data-testid="slider-bucket-tolerance-top"
                        />
                        <span className="text-xs font-mono text-slate-300 w-7">{bucketTolerance}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4].map(m => (
                      <button
                        key={m}
                        onClick={() => setImportResMult(m)}
                        className={`text-xs px-1.5 py-1 rounded border transition-colors ${importResMult === m ? "bg-sky-600 border-sky-500 text-white" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                        data-testid={`button-import-res-${m}x-top`}
                        title={`Import at ${m}× resolution (${TORUS_SIZE * m}×${TORUS_SIZE * m} px)`}
                      >{m}×</button>
                    ))}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => initAndImport(importResMult)}
                      className="ml-1 text-xs"
                      data-testid="button-import-image"
                      title={`Import photo at ${importResMult}× (${TORUS_SIZE * importResMult}px) — export canvas initialised before picker opens`}
                    >Import Photo</Button>
                  </div>
                  <Button
                    size="sm"
                    variant={drawOnTop ? "secondary" : "outline"}
                    onClick={toggleDrawOnTop}
                    className={drawOnTop ? "bg-violet-600 hover:bg-violet-700 text-white" : ""}
                    data-testid="button-draw-on-top"
                  >
                    Draw on Top
                  </Button>
                  <div className="flex flex-col items-center gap-0.5">
                    <Button
                      size="sm"
                      variant={distortMode ? "secondary" : "outline"}
                      onClick={toggleDistortMode}
                      className={distortMode ? "bg-orange-600 hover:bg-orange-700 text-white" : ""}
                      data-testid="button-distort-mode"
                    >
                      Distort
                    </Button>
                    <div className="flex gap-0.5 mt-0.5">
                      {(['smear','pinch','bloat','twirl'] as const).map(m => (
                        <button
                          key={m}
                          onClick={() => { setDistortMethod(m); showDistortHint(`Distort: ${m}`); }}
                          className={`text-[9px] px-1 py-0.5 rounded leading-none ${distortMethod === m ? 'bg-orange-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                          data-testid={`button-distort-method-${m}`}
                          title={m.charAt(0).toUpperCase() + m.slice(1)}
                        >{m.charAt(0).toUpperCase() + m.slice(1)}</button>
                      ))}
                    </div>
                  </div>
                  {/* Smear toggle button — amber to complement the orange Distort section */}
                  <Button
                    size="sm"
                    variant={smearMode ? "secondary" : "outline"}
                    onClick={() => setSmearMode(!smearMode)}
                    className={smearMode ? "bg-amber-500 hover:bg-amber-600 text-white" : ""}
                    data-testid="button-smear-mode"
                    title="Smear: drag pixels like wet paint. Wiggle adds wave / twirl distortion."
                  >
                    Smear
                  </Button>
                  {smearMode && (
                    <div className="flex flex-col gap-1 min-w-[90px]">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9px] text-gray-400">
                          <span>Bg Mix</span>
                          <span className="font-mono text-gray-300">{smearBgMix}</span>
                        </div>
                        <Slider
                          min={0} max={100} step={1}
                          value={[smearBgMix]}
                          onValueChange={([v]) => setSmearBgMix(v)}
                          data-testid="slider-smear-bg-mix"
                        />
                        <div className="flex justify-between text-[8px] text-gray-500 mt-0.5">
                          <span>Ignore bg</span>
                          <span>Blend</span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9px] text-gray-400">
                          <span>Wiggle</span>
                          <span className="font-mono text-gray-300">{smearWiggle}</span>
                        </div>
                        <Slider
                          min={0} max={100} step={1}
                          value={[smearWiggle]}
                          onValueChange={([v]) => setSmearWiggle(v)}
                          data-testid="slider-smear-wiggle"
                        />
                        <div className="flex justify-between text-[8px] text-gray-500 mt-0.5">
                          <span>Straight</span>
                          <span>Wave</span>
                          <span>Twirl</span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9px] text-gray-400">
                          <span>Length</span>
                          <span className="font-mono text-gray-300">{smearLength}</span>
                        </div>
                        <Slider
                          min={1} max={1024} step={1}
                          value={[smearLength]}
                          onValueChange={([v]) => setSmearLength(v)}
                          data-testid="slider-smear-length"
                        />
                        <div className="flex justify-between text-[8px] text-gray-500 mt-0.5">
                          <span>Short</span>
                          <span>Mid</span>
                          <span>Full</span>
                        </div>
                      </div>
                    </div>
                  )}
                  {distortMode && (
                    <div className="flex flex-col items-center gap-0.5">
                      <Button
                        size="sm"
                        variant={distortDrawMode ? "secondary" : "outline"}
                        onClick={() => setDistortDrawMode(!distortDrawMode)}
                        className={distortDrawMode ? "bg-amber-600 text-white" : ""}
                        data-testid="button-distort-draw-mode"
                        title="Distort Draw: brush strokes inject velocity into the distortion field"
                      >
                        Distort Draw
                      </Button>
                      {distortDrawMode && (
                        <button
                          onClick={() => setDistortDrawInk(!distortDrawInk)}
                          className={`text-[9px] px-1 py-0.5 rounded leading-none mt-0.5 ${distortDrawInk ? 'bg-amber-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                          data-testid="button-distort-draw-ink"
                          title={distortDrawInk ? "Ink On: stroke mark + distortion" : "Ink Off: distortion only"}
                        >
                          {distortDrawInk ? 'Ink On' : 'Ink Off'}
                        </button>
                      )}
                      <button
                        onClick={() => setDistortLockAlpha(!distortLockAlpha)}
                        className={`text-[9px] px-1 py-0.5 rounded leading-none mt-0.5 ${distortLockAlpha ? 'bg-orange-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                        data-testid="button-distort-lock-alpha"
                        title={distortLockAlpha ? "Lock α on: alpha preserved during warp (prevents darkening)" : "Lock α off: full RGBA advection"}
                      >
                        Lock α {distortLockAlpha ? 'On' : 'Off'}
                      </button>
                    </div>
                  )}
                  <div className={`flex flex-col items-center gap-0.5 ${distortMethod !== 'smear' ? 'opacity-30 pointer-events-none' : ''}`}>
                    <Tornado className="w-3 h-3 text-orange-300" />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={distortVortex}
                      onChange={(e) => {
                        const v = Math.max(0, Math.min(100, Number(e.target.value)));
                        setDistortVortex(v);
                        distortVortexRef.current = v;
                        showDistortHint(`Vortex: ${v}%`);
                      }}
                      onFocus={() => showDistortHint(`Vortex: ${distortVortex}%`)}
                      className="w-14 text-xs bg-gray-700 text-white rounded px-1 py-1 text-center"
                      title="Vortex spin % (Smear mode only)"
                      data-testid="input-distort-vortex"
                    />
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <Contrast className="w-3 h-3 text-orange-300" />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={distortOpacity}
                      onChange={(e) => {
                        const v = Math.max(0, Math.min(100, Number(e.target.value)));
                        setDistortOpacity(v);
                        distortOpacityRef.current = v;
                        showDistortHint(`Opacity: ${v}%`);
                      }}
                      onFocus={() => showDistortHint(`Opacity: ${distortOpacity}%`)}
                      className="w-14 text-xs bg-gray-700 text-white rounded px-1 py-1 text-center"
                      title="Distort opacity % (100 = full warp, 0 = original shows through)"
                      data-testid="input-distort-opacity"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant={rakeEnabled ? "secondary" : "outline"}
                    onClick={() => { const v = !rakeEnabled; setRakeEnabled(v); rakeEnabledRef.current = v; }}
                    className={rakeEnabled ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}
                    data-testid="button-rake-mode"
                  >
                    <AlignJustify className="w-3 h-3 mr-1" />Rake
                  </Button>
                  <div className="flex flex-col items-center gap-0.5">
                    <GripHorizontal className="w-3 h-3 text-amber-300" />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rakeNodes}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(20, Number(e.target.value)));
                        setRakeNodes(v);
                        rakeNodesRef.current = v;
                        showDistortHint(`Tines: ${v}`);
                      }}
                      onFocus={() => showDistortHint(`Tines: ${rakeNodes}`)}
                      className="w-10 text-xs bg-gray-700 text-white rounded px-1 py-1 text-center"
                      title="Rake tine count (1–20)"
                      data-testid="input-rake-nodes"
                    />
                  </div>
                  <div className="flex flex-col items-center gap-0.5">
                    <ArrowLeftRight className="w-3 h-3 text-amber-300" />
                    <input
                      type="number"
                      min={2}
                      max={200}
                      value={rakeSpacing}
                      onChange={(e) => {
                        const v = Math.max(2, Math.min(200, Number(e.target.value)));
                        setRakeSpacing(v);
                        rakeSpacingRef.current = v;
                        showDistortHint(`Gap: ${v}px`);
                      }}
                      onFocus={() => showDistortHint(`Gap: ${rakeSpacing}px`)}
                      className="w-10 text-xs bg-gray-700 text-white rounded px-1 py-1 text-center"
                      title="Rake spacing between tines (px)"
                      data-testid="input-rake-spacing"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-gray-400 w-12 shrink-0">Speed</span>
                  <input
                    type="range"
                    min={10}
                    max={300}
                    step={10}
                    value={distortSpeed}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setDistortSpeed(v);
                      distortSpeedRef.current = v / 100;
                      showDistortHint(`Speed: ${v}%`);
                    }}
                    onFocus={() => showDistortHint(`Speed: ${distortSpeed}%`)}
                    className="flex-1"
                    data-testid="slider-distort-speed"
                  />
                  <span className="text-xs text-gray-400 w-8 text-right">{distortSpeed}%</span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-gray-400 w-12 shrink-0">Tail</span>
                  <input
                    type="range"
                    min={0}
                    max={99}
                    step={1}
                    value={distortDecay}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setDistortDecay(v);
                      distortDecayRef.current = v / 100;
                      showDistortHint(v === 0 ? "Tail: Snap (instant stop)" : `Tail: ${v}%`);
                    }}
                    onFocus={() => showDistortHint(distortDecay === 0 ? "Tail: Snap (instant stop)" : `Tail: ${distortDecay}%`)}
                    className="flex-1"
                    data-testid="slider-distort-decay"
                    title="Velocity decay per frame — 0 = instant stop (snap), 99 = ultra-long floating tail. Controls how quickly pixels settle after you slow or release."
                  />
                  <span className="text-xs text-gray-400 w-8 text-right">
                    {distortDecay === 0 ? "Snap" : `${distortDecay}%`}
                  </span>
                </div>
                {distortMode && (
                  <div className="flex flex-col gap-0 mt-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Grid</span>
                      <input
                        type="range"
                        min={16} max={512} step={1}
                        value={distortGridSize}
                        onChange={(e) => setDistortGridSize(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-distort-grid"
                        title="Velocity grid resolution — finer = more marbling detail, coarser = faster"
                      />
                      <span className="text-xs text-orange-300 w-16 text-right shrink-0">{distortGridSize} cells</span>
                    </div>
                    <div className="flex justify-between pl-14 pr-0 mt-0.5">
                      {[16,32,64,128,256,512].map(v => (
                        <span key={v} className="text-[9px] leading-none text-gray-500">{v}</span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Rad</span>
                      <input
                        type="range"
                        min={1} max={60} step={1}
                        value={distortRadius}
                        onChange={(e) => setDistortRadius(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-distort-radius"
                        title="Warp footprint radius in pixels — independent of line width"
                      />
                      <span className="text-xs text-orange-300 w-16 text-right shrink-0">{distortRadius}px</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="bg-amber-900/40 border-amber-700 text-amber-300 text-xs"
                        data-testid="button-marble-preset"
                        title="Marble preset: grid=512, Rad=3px, Speed=220%, Tail=97, Rake on (7 tines, 25px gap)"
                        onClick={() => {
                          setDistortGridSize(512);
                          setDistortRadius(3);
                          setDistortSpeed(220);
                          distortSpeedRef.current = 2.2;
                          setDistortDecay(97);
                          distortDecayRef.current = 0.97;
                          setDistortMethod('smear');
                          setDistortVortex(0);
                          distortVortexRef.current = 0;
                          setRakeEnabled(true);
                          rakeEnabledRef.current = true;
                          setRakeNodes(7);
                          rakeNodesRef.current = 7;
                          setRakeSpacing(25);
                          rakeSpacingRef.current = 25;
                          showDistortHint('Marble preset applied');
                        }}
                      >
                        Marble
                      </Button>
                    </div>
                  </div>
                )}
    
                <label className={`flex items-center gap-2 cursor-pointer ${!isFrozen ? "opacity-40" : ""}`}>
                  <input 
                    type="checkbox" 
                    checked={drawMode} 
                    onChange={(e) => setDrawMode(e.target.checked)}
                    disabled={!isFrozen}
                    data-testid="checkbox-draw-mode"
                  />
                  <span>{drawMode && isFrozen ? "Draw Mode Active (uses P3 color)" : "Draw Mode"}</span>
                </label>
    
                {/* Line Cap / Stylus Shape selector — hidden when stamp shapes are active */}
                {drawMode && isFrozen && brushShape === "Line" && (
                  <div className="flex items-center gap-2 pl-4 border-l-2 border-green-600">
                    <span className="text-xs">Stylus:</span>
                    <select
                      value={lineCap}
                      onChange={(e) => setLineCap(e.target.value as "round" | "square" | "butt")}
                      className="px-2 py-0.5 bg-gray-800 border border-gray-600 rounded text-white text-xs"
                      data-testid="select-line-cap"
                    >
                      <option value="round">Round</option>
                      <option value="square">Square</option>
                      <option value="butt">Flat</option>
                    </select>
                  </div>
                )}
    
                {/* CLR Transparency slider */}
                <div className="flex items-center gap-2 pl-4 border-l-2 border-green-600">
                  <span className="text-xs text-gray-400">CLR Transparency:</span>
                  <Slider
                    value={[Math.round(lineOpacity * 100)]}
                    onValueChange={(v: number[]) => setLineOpacity(v[0] / 100)}
                    min={0} max={100} step={1}
                    className="w-32"
                    data-testid="slider-clr-transparency"
                  />
                  <span className="text-xs font-mono w-10 text-right">{Math.round(lineOpacity * 100)}%</span>
                </div>
    
                {drawMode && isFrozen && ensoBrushEnabled && ensoBrushUsable && (
                  <div className="pl-4 text-[10px] text-gray-500">
                    Enso starts with smoothing at 0%; you can adjust smoothing here at any time.
                  </div>
                )}
    
                {/* Image Stamp editor button */}
                {drawMode && isFrozen && (
                  <div className="flex items-center gap-2 pl-4 border-l-2 border-green-600">
                    <button
                      ref={stampButtonRef}
                      onClick={() => setShowImageStampPanel(v => !v)}
                      data-testid="button-image-stamp-panel"
                      style={{
                        padding: "3px 10px",
                        fontSize: "11px",
                        fontFamily: "monospace",
                        borderRadius: "4px",
                        border: "1px solid #ff2222",
                        background: imageStampEnabled ? "rgba(220,30,30,0.3)" : "rgba(180,0,0,0.2)",
                        color: "#ff6666",
                        cursor: "pointer",
                        boxShadow: "0 0 10px rgba(255,40,40,0.8), 0 0 20px rgba(255,0,0,0.4)",
                        transition: "all 0.2s",
                        fontWeight: "bold",
                      }}
                    >
                      {imageStampEnabled ? "Image Stamp ON" : "Image Stamp"}
                    </button>
                    {imageStampEnabled && imageStampSrc && (
                      <span style={{ fontSize: "10px", color: "#a78bfa", fontFamily: "monospace" }}>
                        overrides brush shape
                      </span>
                    )}
                  </div>
                )}
    
                {/* Line Segments + Bézier sub-modes */}
                {drawMode && isFrozen && (
                  <div className="flex items-center gap-2 pl-4 border-l-2 border-green-600 flex-wrap">
                    <button
                      onClick={() => {
                        lineSegLastPointRef.current = null;
                        setBezierMode(false);
                        bezierLastAnchorRef.current = null;
                        setLineSegMode(v => !v);
                      }}
                      data-testid="button-line-seg-mode"
                      style={{
                        padding: "3px 10px",
                        fontSize: "11px",
                        fontFamily: "monospace",
                        borderRadius: "4px",
                        border: lineSegMode ? "1px solid #60a5fa" : "1px solid #555",
                        background: lineSegMode ? "rgba(59,130,246,0.25)" : "rgba(80,80,80,0.3)",
                        color: lineSegMode ? "#93c5fd" : "#aaa",
                        cursor: "pointer",
                        boxShadow: lineSegMode ? "0 0 8px rgba(59,130,246,0.45)" : "none",
                        transition: "all 0.2s",
                      }}
                    >
                      Line Segments
                    </button>
                    <button
                      onClick={() => {
                        setLineSegMode(false);
                        lineSegLastPointRef.current = null;
                        if (bezierMode) {
                          bezierLastAnchorRef.current = null;
                          bezierDownPosRef.current = null;
                        }
                        setBezierMode(v => !v);
                      }}
                      data-testid="button-bezier-mode"
                      style={{
                        padding: "3px 10px",
                        fontSize: "11px",
                        fontFamily: "monospace",
                        borderRadius: "4px",
                        border: bezierMode ? "1px solid #a78bfa" : "1px solid #555",
                        background: bezierMode ? "rgba(139,92,246,0.25)" : "rgba(80,80,80,0.3)",
                        color: bezierMode ? "#c4b5fd" : "#aaa",
                        cursor: "pointer",
                        boxShadow: bezierMode ? "0 0 8px rgba(139,92,246,0.45)" : "none",
                        transition: "all 0.2s",
                      }}
                    >
                      Bézier
                    </button>
                    {lineSegMode && (
                      <span style={{ fontSize: "10px", color: "#60a5fa", fontFamily: "monospace" }}>
                        click to place points
                      </span>
                    )}
                    {bezierMode && (
                      <span style={{ fontSize: "10px", color: "#a78bfa", fontFamily: "monospace" }}>
                        tap to anchor · drag for curve · double-tap to end
                      </span>
                    )}
                  </div>
                )}
    
                {/* Draws Me auto-drawing controls */}
                {drawMode && isFrozen && (
                  <div className="flex flex-col gap-2 pl-4 border-l-2 border-green-600">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button 
                        size="sm" 
                        variant={isAutoDrawing ? "destructive" : "default"}
                        onClick={isAutoDrawing ? stopAutoDrawing : startAutoDrawing}
                        disabled={!Object.values(enabledAngles).some(v => v) && !(customAngle1Enabled && customAngle1 !== null) && !(customAngle2Enabled && customAngle2 !== null) && !(customAngle3Enabled && customAngle3 !== null)}
                        data-testid="button-draws-me"
                      >
                        {isAutoDrawing ? "Stop" : "Draws Me"}
                      </Button>
                      <div className="flex items-center gap-1">
                        <span className="text-xs">collision</span>
                        <input
                          type="text"
                          value={collisionDistanceText}
                          onChange={(e) => setCollisionDistanceText(e.target.value)}
                          onBlur={() => {
                            const val = parseInt(collisionDistanceText);
                            if (!isNaN(val) && val >= -600 && val <= 600) {
                              setCollisionDistance(val);
                            } else {
                              setCollisionDistanceText(collisionDistance.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseInt(collisionDistanceText);
                              if (!isNaN(val) && val >= -600 && val <= 600) {
                                setCollisionDistance(val);
                              } else {
                                setCollisionDistanceText(collisionDistance.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-collision-distance"
                        />
                        <span className="text-xs">px</span>
                      </div>
                      <Button 
                        size="sm" 
                        variant={perpendicular ? "default" : "outline"}
                        onClick={() => setPerpendicular(!perpendicular)}
                        className={perpendicular ? "bg-purple-600 hover:bg-purple-700" : ""}
                        data-testid="button-perpendicular"
                      >
                        Perpendicular
                      </Button>
                      <Button 
                        size="sm" 
                        variant={perpendicular2 ? "default" : "outline"}
                        onClick={() => setPerpendicular2(!perpendicular2)}
                        className={perpendicular2 ? "bg-pink-600 hover:bg-pink-700" : ""}
                        data-testid="button-perpendicular2"
                      >
                        2perpendicular+
                      </Button>
                      <Button 
                        size="sm" 
                        variant={goldenBranchEnabled ? "default" : "outline"}
                        onClick={() => setGoldenBranchEnabled(!goldenBranchEnabled)}
                        className={goldenBranchEnabled ? "bg-amber-600 hover:bg-amber-700" : ""}
                        data-testid="button-golden-branch"
                      >
                        Golden Branch
                      </Button>
                    </div>
                    
                    {/* Golden Branch Controls */}
                    {goldenBranchEnabled && (
                      <div className="flex flex-wrap gap-2 items-center border-t border-amber-600/30 pt-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-amber-400">Placement:</span>
                          <Button 
                            size="sm" 
                            variant={goldenBranchPlacement === "single" ? "default" : "outline"}
                            onClick={() => setGoldenBranchPlacement("single")}
                            className={goldenBranchPlacement === "single" ? "bg-amber-700" : ""}
                            data-testid="button-golden-placement-single"
                          >
                            Single
                          </Button>
                          <Button 
                            size="sm" 
                            variant={goldenBranchPlacement === "multiple" ? "default" : "outline"}
                            onClick={() => setGoldenBranchPlacement("multiple")}
                            className={goldenBranchPlacement === "multiple" ? "bg-amber-700" : ""}
                            data-testid="button-golden-placement-multiple"
                          >
                            Multiple
                          </Button>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-amber-400">Length:</span>
                          <Button 
                            size="sm" 
                            variant={goldenBranchLengthMode === "shrink" ? "default" : "outline"}
                            onClick={() => setGoldenBranchLengthMode("shrink")}
                            className={goldenBranchLengthMode === "shrink" ? "bg-amber-700" : ""}
                            data-testid="button-golden-length-shrink"
                          >
                            Shrink
                          </Button>
                          <Button 
                            size="sm" 
                            variant={goldenBranchLengthMode === "random" ? "default" : "outline"}
                            onClick={() => setGoldenBranchLengthMode("random")}
                            className={goldenBranchLengthMode === "random" ? "bg-amber-700" : ""}
                            data-testid="button-golden-length-random"
                          >
                            Random
                          </Button>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-amber-400">Angle:</span>
                          <input
                            type="text"
                            value={goldenBranchAngleText}
                            onChange={(e) => setGoldenBranchAngleText(e.target.value)}
                            onBlur={() => {
                              const val = parseFloat(goldenBranchAngleText);
                              if (!isNaN(val) && val >= 0 && val <= 360) {
                                setGoldenBranchAngle(val);
                              } else {
                                setGoldenBranchAngleText(goldenBranchAngle.toString());
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                const val = parseFloat(goldenBranchAngleText);
                                if (!isNaN(val) && val >= 0 && val <= 360) {
                                  setGoldenBranchAngle(val);
                                } else {
                                  setGoldenBranchAngleText(goldenBranchAngle.toString());
                                }
                              }
                            }}
                            className="w-14 px-1 py-0.5 bg-gray-800 border border-amber-600/50 rounded text-white font-mono text-xs text-right"
                            data-testid="input-golden-angle"
                          />
                          <span className="text-xs">°</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-amber-400">±</span>
                          <Slider 
                            value={[goldenBranchAngleVariance]} 
                            onValueChange={(v: number[]) => setGoldenBranchAngleVariance(v[0])} 
                            min={0} max={45} step={1} 
                            className="w-20"
                            data-testid="slider-golden-variance"
                          />
                          <span className="w-8 text-right font-mono text-xs text-amber-300">{goldenBranchAngleVariance}°</span>
                        </div>
                        <Button 
                          size="sm" 
                          variant="secondary"
                          onClick={() => {
                            setUseCollision(true);
                            setGoldenBranchPlacement("multiple");
                            setGoldenBranchLengthMode("random");
                            runGoldenBranch();
                          }}
                          className="bg-amber-600 hover:bg-amber-700"
                          data-testid="button-run-golden-branch"
                        >
                          Run
                        </Button>
                      </div>
                    )}
                    
                    {/* Arc Mode Controls */}
                    <div className="flex flex-wrap gap-2 items-center">
                      <Button 
                        size="sm" 
                        variant={arcMode ? "default" : "outline"}
                        onClick={() => setArcMode(!arcMode)}
                        className={arcMode ? "bg-cyan-600 hover:bg-cyan-700" : ""}
                        data-testid="button-arc-mode"
                      >
                        Arc
                      </Button>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">Start:</span>
                        <input
                          type="text"
                          value={arcStartText}
                          onChange={(e) => setArcStartText(e.target.value)}
                          onBlur={() => {
                            const val = parseFloat(arcStartText);
                            if (!isNaN(val)) {
                              setArcStartDeg(val);
                            } else {
                              setArcStartText(arcStartDeg.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(arcStartText);
                              if (!isNaN(val)) {
                                setArcStartDeg(val);
                              } else {
                                setArcStartText(arcStartDeg.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-arc-start"
                        />
                        <span className="text-xs">°</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">End:</span>
                        <input
                          type="text"
                          value={arcEndText}
                          onChange={(e) => setArcEndText(e.target.value)}
                          onBlur={() => {
                            const val = parseFloat(arcEndText);
                            if (!isNaN(val)) {
                              setArcEndDeg(val);
                            } else {
                              setArcEndText(arcEndDeg.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(arcEndText);
                              if (!isNaN(val)) {
                                setArcEndDeg(val);
                              } else {
                                setArcEndText(arcEndDeg.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-arc-end"
                        />
                        <span className="text-xs">°</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">Total:</span>
                        <input
                          type="text"
                          value={`${Math.abs(arcEndDeg - arcStartDeg)}°`}
                          readOnly
                          className="w-12 px-1 py-0.5 bg-gray-700 border border-gray-600 rounded text-gray-300 font-mono text-xs text-right cursor-not-allowed"
                          data-testid="input-arc-total"
                        />
                      </div>
                    </div>
    
                    {/* Min/Max Segment Length Sliders */}
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2">
                        <span className="text-xs text-gray-400 w-20">Min Segment:</span>
                        <Slider 
                          value={[minSegmentLength]} 
                          onValueChange={(v: number[]) => setMinSegmentLength(v[0])} 
                          min={5} max={500} step={1} 
                          className="flex-1"
                          data-testid="slider-min-segment"
                        />
                        <span className="text-xs font-mono w-8 text-right">{minSegmentLength}</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="text-xs text-gray-400 w-20">Max Segment:</span>
                        <Slider 
                          value={[maxSegmentLength]} 
                          onValueChange={(v: number[]) => setMaxSegmentLength(v[0])} 
                          min={5} max={500} step={1} 
                          className="flex-1"
                          data-testid="slider-max-segment"
                        />
                        <span className="text-xs font-mono w-8 text-right">{maxSegmentLength}</span>
                      </label>
                    </div>
                    
                    {/* Golden Angle checkboxes */}
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      <span className="text-xs text-gray-400 w-full">Angles:</span>
                      {GOLDEN_ANGLES.map((angle: number) => (
                        <label key={angle} className="flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={enabledAngles[angle]}
                            onChange={(e) => setEnabledAngles(prev => ({
                              ...prev,
                              [angle]: e.target.checked
                            }))}
                            className="w-3 h-3"
                            data-testid={`checkbox-angle-${angle}`}
                          />
                          <span className="text-xs font-mono">{angle}°</span>
                        </label>
                      ))}
                    </div>
                    
                    {/* Custom user-defined angles */}
                    <div className="flex flex-wrap gap-2 items-center">
                      <span className="text-xs text-gray-400">Custom:</span>
                      
                      {/* Custom Angle 1 */}
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={customAngle1Enabled}
                          onChange={(e) => setCustomAngle1Enabled(e.target.checked)}
                          className="w-3 h-3"
                          data-testid="checkbox-custom-angle-1"
                        />
                        <input
                          type="text"
                          value={customAngle1Text}
                          placeholder="--"
                          onChange={(e) => setCustomAngle1Text(e.target.value)}
                          onBlur={() => {
                            const val = parseFloat(customAngle1Text);
                            if (!isNaN(val)) {
                              setCustomAngle1(val % 360);
                            } else if (customAngle1Text === "") {
                              setCustomAngle1(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(customAngle1Text);
                              if (!isNaN(val)) {
                                setCustomAngle1(val % 360);
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-custom-angle-1"
                        />
                        <span className="text-xs">°</span>
                      </div>
                      
                      {/* Custom Angle 2 */}
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={customAngle2Enabled}
                          onChange={(e) => setCustomAngle2Enabled(e.target.checked)}
                          className="w-3 h-3"
                          data-testid="checkbox-custom-angle-2"
                        />
                        <input
                          type="text"
                          value={customAngle2Text}
                          placeholder="--"
                          onChange={(e) => setCustomAngle2Text(e.target.value)}
                          onBlur={() => {
                            const val = parseFloat(customAngle2Text);
                            if (!isNaN(val)) {
                              setCustomAngle2(val % 360);
                            } else if (customAngle2Text === "") {
                              setCustomAngle2(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(customAngle2Text);
                              if (!isNaN(val)) {
                                setCustomAngle2(val % 360);
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-custom-angle-2"
                        />
                        <span className="text-xs">°</span>
                      </div>
                      
                      {/* Custom Angle 3 */}
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={customAngle3Enabled}
                          onChange={(e) => setCustomAngle3Enabled(e.target.checked)}
                          className="w-3 h-3"
                          data-testid="checkbox-custom-angle-3"
                        />
                        <input
                          type="text"
                          value={customAngle3Text}
                          placeholder="--"
                          onChange={(e) => setCustomAngle3Text(e.target.value)}
                          onBlur={() => {
                            const val = parseFloat(customAngle3Text);
                            if (!isNaN(val)) {
                              setCustomAngle3(val % 360);
                            } else if (customAngle3Text === "") {
                              setCustomAngle3(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(customAngle3Text);
                              if (!isNaN(val)) {
                                setCustomAngle3(val % 360);
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-custom-angle-3"
                        />
                        <span className="text-xs">°</span>
                      </div>
                    </div>
                  </div>
                )}
    
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={drawMode} 
                        onChange={(e) => setDrawMode(e.target.checked)}
                        data-testid="checkbox-draw-mode"
                      />
                      <span>Manual Draw (Frozen)</span>
                    </label>
                    {drawMode && (
                      <label className="flex items-center gap-1 cursor-pointer ml-2">
                        <input 
                          type="checkbox" 
                          checked={randomTrailColor} 
                          onChange={(e) => setRandomTrailColor(e.target.checked)}
                          data-testid="checkbox-random-trail-color"
                        />
                        <span className="text-xs">Random Trail Color</span>
                      </label>
                    )}
                  </div>
    
                  {drawMode && isFrozen && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => {
                          lineSegLastPointRef.current = null;
                          setBezierMode(false);
                          bezierLastAnchorRef.current = null;
                          setLineSegMode(v => !v);
                        }}
                        data-testid="button-line-seg-mode-2"
                        style={{
                          padding: "3px 10px",
                          fontSize: "11px",
                          fontFamily: "monospace",
                          borderRadius: "4px",
                          border: lineSegMode ? "1px solid #60a5fa" : "1px solid #555",
                          background: lineSegMode ? "rgba(59,130,246,0.25)" : "rgba(80,80,80,0.3)",
                          color: lineSegMode ? "#93c5fd" : "#aaa",
                          cursor: "pointer",
                          boxShadow: lineSegMode ? "0 0 8px rgba(59,130,246,0.45)" : "none",
                          transition: "all 0.2s",
                        }}
                      >
                        Line Segments
                      </button>
                      <button
                        onClick={() => {
                          setLineSegMode(false);
                          lineSegLastPointRef.current = null;
                          if (bezierMode) {
                            bezierLastAnchorRef.current = null;
                            bezierDownPosRef.current = null;
                          }
                          setBezierMode(v => !v);
                        }}
                        data-testid="button-bezier-mode-2"
                        style={{
                          padding: "3px 10px",
                          fontSize: "11px",
                          fontFamily: "monospace",
                          borderRadius: "4px",
                          border: bezierMode ? "1px solid #a78bfa" : "1px solid #555",
                          background: bezierMode ? "rgba(139,92,246,0.25)" : "rgba(80,80,80,0.3)",
                          color: bezierMode ? "#c4b5fd" : "#aaa",
                          cursor: "pointer",
                          boxShadow: bezierMode ? "0 0 8px rgba(139,92,246,0.45)" : "none",
                          transition: "all 0.2s",
                        }}
                      >
                        Bézier
                      </button>
                      {lineSegMode && (
                        <span style={{ fontSize: "10px", color: "#60a5fa", fontFamily: "monospace" }}>
                          click to place points
                        </span>
                      )}
                      {bezierMode && (
                        <span style={{ fontSize: "10px", color: "#a78bfa", fontFamily: "monospace" }}>
                          tap · drag for curve · double-tap to end
                        </span>
                      )}
                    </div>
                  )}
    
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={alternatingColors} 
                        onChange={(e) => {
                          setAlternatingColors(e.target.checked);
                          if (e.target.checked) setTertiaryColors(false);
                        }}
                        data-testid="checkbox-alternate-colors"
                      />
                      <span>Alternating Colors (Comp)</span>
                    </label>
                    {(alternatingColors || tertiaryColors) && (
                      <div className="flex items-center gap-1">
                        <span className="text-xs">every</span>
                        <input
                          type="text"
                          value={alternatePixelsText}
                          onChange={(e) => updateNumericDraft(e.target.value, 1, 600, setAlternatePixelsText, setAlternatePixels)}
                          onBlur={() => {
                            const val = parseFloat(alternatePixelsText);
                            if (!isNaN(val) && val >= 1 && val <= 600) {
                              setAlternatePixels(val);
                            } else {
                              setAlternatePixelsText(alternatePixels.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(alternatePixelsText);
                              if (!isNaN(val) && val >= 1 && val <= 600) {
                                setAlternatePixels(val);
                              } else {
                                setAlternatePixelsText(alternatePixels.toString());
                              }
                            }
                          }}
                          className="w-14 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-alternate-pixels"
                        />
                        <span className="text-xs">px</span>
                      </div>
                    )}
                  </div>
    
                  {(alternatingColors || tertiaryColors) && (
                    <div className="flex flex-wrap items-center gap-2 ml-4">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={grColorEnabled}
                          onChange={(e) => setGrColorEnabled(e.target.checked)}
                          data-testid="checkbox-gr-color"
                        />
                        <span className="text-amber-400 font-mono text-sm">φ</span>
                        <span className="text-xs">Golden Ratio Mode</span>
                      </label>
                      {grColorEnabled && (
                        <>
                          <div className="flex items-center gap-1">
                            <span className="text-xs">Scale</span>
                            <input
                              type="text"
                              value={grColorScaleText}
                              onChange={(e) => updateNumericDraft(e.target.value, 1, 600, setGrColorScaleText, setGrColorScale)}
                              onBlur={() => {
                                const val = parseFloat(grColorScaleText);
                                if (!isNaN(val) && val >= 1 && val <= 600) {
                                  setGrColorScale(val);
                                } else {
                                  setGrColorScaleText(grColorScale.toString());
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  const val = parseFloat(grColorScaleText);
                                  if (!isNaN(val) && val >= 1 && val <= 600) {
                                    setGrColorScale(val);
                                  } else {
                                    setGrColorScaleText(grColorScale.toString());
                                  }
                                }
                              }}
                              className="w-14 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                              data-testid="input-gr-scale"
                            />
                            <span className="text-xs">px</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-xs">Spread</span>
                            <input
                              type="number"
                              min={1}
                              max={5}
                              value={grColorSpread}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                if (!isNaN(val) && val >= 1 && val <= 5) setGrColorSpread(val);
                              }}
                              className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                              data-testid="input-gr-spread"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
    
                  {/* Dash / Intermittent Drawing Mode */}
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dashEnabled}
                        onChange={(e) => setDashEnabled(e.target.checked)}
                        data-testid="checkbox-dash-mode"
                      />
                      <span>Dash Mode</span>
                    </label>
                  </div>
                  {dashEnabled && (
                    <div className="ml-4 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs w-6">On</span>
                        <input
                          type="range"
                          min={1}
                          max={200}
                          step={1}
                          value={dashOnLength}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setDashOnLength(val);
                            setDashOnLengthText(val.toString());
                          }}
                          className="flex-1"
                          data-testid="slider-dash-on"
                        />
                        <input
                          type="text"
                          value={dashOnLengthText}
                          onChange={(e) => updateNumericDraft(e.target.value, 1, 200, setDashOnLengthText, setDashOnLength)}
                          onBlur={() => {
                            const val = parseFloat(dashOnLengthText);
                            if (!isNaN(val) && val >= 1 && val <= 200) {
                              setDashOnLength(val);
                            } else {
                              setDashOnLengthText(dashOnLength.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(dashOnLengthText);
                              if (!isNaN(val) && val >= 1 && val <= 200) {
                                setDashOnLength(val);
                              } else {
                                setDashOnLengthText(dashOnLength.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-dash-on"
                        />
                        <span className="text-xs">px</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs w-6">Off</span>
                        <input
                          type="range"
                          min={1}
                          max={200}
                          step={1}
                          value={dashOffLength}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setDashOffLength(val);
                            setDashOffLengthText(val.toString());
                          }}
                          className="flex-1"
                          data-testid="slider-dash-off"
                        />
                        <input
                          type="text"
                          value={dashOffLengthText}
                          onChange={(e) => updateNumericDraft(e.target.value, 1, 200, setDashOffLengthText, setDashOffLength)}
                          onBlur={() => {
                            const val = parseFloat(dashOffLengthText);
                            if (!isNaN(val) && val >= 1 && val <= 200) {
                              setDashOffLength(val);
                            } else {
                              setDashOffLengthText(dashOffLength.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(dashOffLengthText);
                              if (!isNaN(val) && val >= 1 && val <= 200) {
                                setDashOffLength(val);
                              } else {
                                setDashOffLengthText(dashOffLength.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-dash-off"
                        />
                        <span className="text-xs">px</span>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={dashGREnabled}
                          onChange={(e) => setDashGREnabled(e.target.checked)}
                          data-testid="checkbox-dash-gr"
                        />
                        <span className="text-amber-400 font-mono text-sm">φ</span>
                        <span className="text-xs">Golden Ratio Rhythm</span>
                      </label>
                      {dashGREnabled && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <label className="flex items-center gap-1">
                            Rhythm scale
                            <input
                              type="text"
                              value={grColorScaleText}
                              onChange={(e) => updateNumericDraft(e.target.value, 1, 600, setGrColorScaleText, setGrColorScale)}
                              className="w-14 bg-gray-800 border border-gray-600 rounded px-1 text-white"
                              data-testid="input-dash-gr-scale"
                            />
                            px
                          </label>
                          <label className="flex items-center gap-1">
                            Spread
                            <input
                              type="number" min={1} max={5} value={grColorSpread}
                              onChange={(e) => {
                                const value = Number(e.target.value);
                                if (Number.isInteger(value) && value >= 1 && value <= 5) setGrColorSpread(value);
                              }}
                              className="w-10 bg-gray-800 border border-gray-600 rounded px-1 text-white"
                              data-testid="input-dash-gr-spread"
                            />
                          </label>
                          <span className="text-gray-400">Shared with color φ scale.</span>
                        </div>
                      )}
                    </div>
                  )}
    
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={tertiaryColors} 
                        onChange={(e) => {
                          setTertiaryColors(e.target.checked);
                          if (e.target.checked) setAlternatingColors(false);
                        }}
                        data-testid="checkbox-tertiary-colors"
                      />
                      <span>Alternating Colors (Custom)</span>
                    </label>
                    {tertiaryColors && (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={tertiaryDegreesText}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setTertiaryDegreesText(raw);
                            if (raw.trim() && Number.isFinite(Number(raw))) {
                              setTertiaryDegrees(Number(raw) % 360);
                            }
                          }}
                          onBlur={() => {
                            const val = parseFloat(tertiaryDegreesText);
                            if (!isNaN(val)) {
                              setTertiaryDegrees(val % 360);
                            } else {
                              setTertiaryDegreesText(tertiaryDegrees.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(tertiaryDegreesText);
                              if (!isNaN(val)) {
                                setTertiaryDegrees(val % 360);
                              } else {
                                setTertiaryDegreesText(tertiaryDegrees.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-tertiary-degrees"
                        />
                        <span className="text-xs">°</span>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={colorGradation} 
                        onChange={(e) => {
                          setColorGradation(e.target.checked);
                          if (e.target.checked) {
                            setTertiaryColors(false);
                          }
                        }}
                        data-testid="checkbox-color-gradation"
                      />
                      <span>Color Gradation</span>
                    </label>
                    {colorGradation && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="color"
                          value={gradationColorA}
                          onChange={(e) => setGradationColorA(e.target.value)}
                          className="w-6 h-5 cursor-pointer bg-transparent"
                          title="Color A"
                          data-testid="color-gradation-a"
                        />
                        <span className="text-xs">↔</span>
                        <input
                          type="color"
                          value={gradationColorB}
                          onChange={(e) => setGradationColorB(e.target.value)}
                          className="w-6 h-5 cursor-pointer bg-transparent"
                          title="Color B"
                          data-testid="color-gradation-b"
                        />
                        <span className="text-xs">over</span>
                        <input
                          type="text"
                          value={gradationDistanceText}
                          onChange={(e) => updateNumericDraft(e.target.value, 10, 2000, setGradationDistanceText, setGradationDistance)}
                          onBlur={() => {
                            const val = parseFloat(gradationDistanceText);
                            if (!isNaN(val) && val >= 10 && val <= 2000) {
                              setGradationDistance(val);
                            } else {
                              setGradationDistanceText(gradationDistance.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(gradationDistanceText);
                              if (!isNaN(val) && val >= 10 && val <= 2000) {
                                setGradationDistance(val);
                              } else {
                                setGradationDistanceText(gradationDistance.toString());
                              }
                            }
                          }}
                          className="w-14 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-gradation-distance"
                        />
                        <span className="text-xs">px</span>
                      </div>
                    )}
                  </div>
                </div>
    
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={speedBrightness} 
                      onChange={(e) => {
                        setSpeedBrightness(e.target.checked);
                        // Reset speed range when toggling
                        if (e.target.checked) {
                          speedRangeRef.current = { min: Infinity, max: 0, decay: 0.995 };
                        }
                      }}
                      data-testid="checkbox-speed-brightness"
                    />
                    <span>{p.kolamActive ? "Curve / straight run → Brightness" : "Speed → Brightness"}</span>
                  </label>
                  {speedBrightness && (
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-400">darker</span>
                      <input
                        type="range"
                        min="-50"
                        max="50"
                        value={brightnessOffset}
                        onChange={(e) => setBrightnessOffset(parseInt(e.target.value))}
                        className="w-20 h-1 accent-white"
                        data-testid="slider-brightness-offset"
                      />
                      <span className="text-xs text-gray-400">lighter</span>
                      <span className="text-xs font-mono w-8 text-right">{brightnessOffset > 0 ? `+${brightnessOffset}` : brightnessOffset}</span>
                    </div>
                  )}
                </div>
    
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={velocityWidth} 
                      onChange={(e) => {
                        setVelocityWidth(e.target.checked);
                        if (e.target.checked) {
                          velocityWidthRangeRef.current = { min: Infinity, max: 0, decay: 0.995, totalDistance: 0 };
                        }
                      }}
                      data-testid="checkbox-velocity-width"
                    />
                    <span>{p.kolamActive ? "Curve / straight run → Width" : "Speed → Width"}</span>
                  </label>
                  {velocityWidth && (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">min</span>
                        <input
                          type="text"
                          value={velocityWidthMinText}
                           onChange={(e) => updateNumericDraft(e.target.value, 0.5, 100, setVelocityWidthMinText, setVelocityWidthMin)}
                          onBlur={() => {
                            const val = parseFloat(velocityWidthMinText);
                            if (!isNaN(val) && val >= 0.5 && val <= 100) {
                              setVelocityWidthMin(val);
                            } else {
                              setVelocityWidthMinText(velocityWidthMin.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(velocityWidthMinText);
                              if (!isNaN(val) && val >= 0.5 && val <= 100) {
                                setVelocityWidthMin(val);
                              } else {
                                setVelocityWidthMinText(velocityWidthMin.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-velocity-width-min"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">max</span>
                        <input
                          type="text"
                          value={velocityWidthMaxText}
                           onChange={(e) => updateNumericDraft(e.target.value, 0.5, 500, setVelocityWidthMaxText, setVelocityWidthMax)}
                          onBlur={() => {
                            const val = parseFloat(velocityWidthMaxText);
                            if (!isNaN(val) && val >= 0.5 && val <= 500) {
                              setVelocityWidthMax(val);
                            } else {
                              setVelocityWidthMaxText(velocityWidthMax.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(velocityWidthMaxText);
                              if (!isNaN(val) && val >= 0.5 && val <= 500) {
                                setVelocityWidthMax(val);
                              } else {
                                setVelocityWidthMaxText(velocityWidthMax.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-velocity-width-max"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant={velocityWidthReverse ? "default" : "outline"}
                        onClick={() => setVelocityWidthReverse(!velocityWidthReverse)}
                        className={`text-xs h-6 px-2 ${velocityWidthReverse ? "bg-amber-600 hover:bg-amber-700" : ""}`}
                        data-testid="button-velocity-width-reverse"
                      >
                        {p.kolamActive
                          ? velocityWidthReverse ? "Straight=Thick" : "Curved=Thick"
                          : velocityWidthReverse ? "Fast=Thick" : "Fast=Thin"}
                      </Button>
                    </>
                  )}
                </div>
    
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={jitterSize} 
                      onChange={(e) => setJitterSize(e.target.checked)}
                      data-testid="checkbox-jitter-size"
                    />
                    <span>Jitter Size</span>
                  </label>
                  {jitterSize && (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">min</span>
                        <input
                          type="text"
                          value={jitterSizeMinText}
                          onChange={(e) => updateNumericDraft(e.target.value, 0.5, 100, setJitterSizeMinText, setJitterSizeMin)}
                          onBlur={() => {
                            const val = parseFloat(jitterSizeMinText);
                            if (!isNaN(val) && val >= 0.5 && val <= 100) {
                              setJitterSizeMin(val);
                            } else {
                              setJitterSizeMinText(jitterSizeMin.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(jitterSizeMinText);
                              if (!isNaN(val) && val >= 0.5 && val <= 100) {
                                setJitterSizeMin(val);
                              } else {
                                setJitterSizeMinText(jitterSizeMin.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-jitter-size-min"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">max</span>
                        <input
                          type="text"
                          value={jitterSizeMaxText}
                          onChange={(e) => updateNumericDraft(e.target.value, 0.5, 100, setJitterSizeMaxText, setJitterSizeMax)}
                          onBlur={() => {
                            const val = parseFloat(jitterSizeMaxText);
                            if (!isNaN(val) && val >= 0.5 && val <= 100) {
                              setJitterSizeMax(val);
                            } else {
                              setJitterSizeMaxText(jitterSizeMax.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(jitterSizeMaxText);
                              if (!isNaN(val) && val >= 0.5 && val <= 100) {
                                setJitterSizeMax(val);
                              } else {
                                setJitterSizeMaxText(jitterSizeMax.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-jitter-size-max"
                        />
                      </div>
                    </>
                  )}
                </div>
    
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={jitterDistance} 
                      onChange={(e) => setJitterDistance(e.target.checked)}
                      data-testid="checkbox-jitter-distance"
                    />
                    <span>Jitter Distance</span>
                  </label>
                  {jitterDistance && (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">min</span>
                        <input
                          type="text"
                          value={jitterDistanceMinText}
                          onChange={(e) => updateNumericDraft(e.target.value, 0, 100, setJitterDistanceMinText, setJitterDistanceMin)}
                          onBlur={() => {
                            const val = parseFloat(jitterDistanceMinText);
                            if (!isNaN(val) && val >= 0 && val <= 100) {
                              setJitterDistanceMin(val);
                            } else {
                              setJitterDistanceMinText(jitterDistanceMin.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(jitterDistanceMinText);
                              if (!isNaN(val) && val >= 0 && val <= 100) {
                                setJitterDistanceMin(val);
                              } else {
                                setJitterDistanceMinText(jitterDistanceMin.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-jitter-distance-min"
                        />
                        <span className="text-xs">px</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-gray-400">max</span>
                        <input
                          type="text"
                          value={jitterDistanceMaxText}
                          onChange={(e) => updateNumericDraft(e.target.value, 0, 100, setJitterDistanceMaxText, setJitterDistanceMax)}
                          onBlur={() => {
                            const val = parseFloat(jitterDistanceMaxText);
                            if (!isNaN(val) && val >= 0 && val <= 100) {
                              setJitterDistanceMax(val);
                            } else {
                              setJitterDistanceMaxText(jitterDistanceMax.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(jitterDistanceMaxText);
                              if (!isNaN(val) && val >= 0 && val <= 100) {
                                setJitterDistanceMax(val);
                              } else {
                                setJitterDistanceMaxText(jitterDistanceMax.toString());
                              }
                            }
                          }}
                          className="w-10 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-center"
                          data-testid="input-jitter-distance-max"
                        />
                        <span className="text-xs">px</span>
                      </div>
                    </>
                  )}
                </div>
    
                <div className="flex items-center gap-2 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={useCollision} 
                      onChange={(e) => setUseCollision(e.target.checked)}
                      data-testid="checkbox-use-collision"
                    />
                    <span>Use Collision</span>
                  </label>
                  {useCollision && (
                    <span className="text-xs text-gray-400">(uses collision distance: {collisionDistance}px)</span>
                  )}
                  <Button
                    size="sm"
                    variant={collisionLayerMode ? "secondary" : "outline"}
                    onClick={toggleCollisionLayer}
                    className={collisionLayerMode ? "bg-cyan-600 hover:bg-cyan-700 text-white" : ""}
                    data-testid="button-collision-layer"
                  >
                    Canvas {collisionLayerMode ? "Transparent" : "Solid"}
                  </Button>
                  {collisionLayerMode && (
                    <span className="text-xs text-cyan-400">New strokes collide with each other only</span>
                  )}
                </div>
    
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={showArrows} 
                      onChange={(e) => setShowArrows(e.target.checked)}
                      disabled={!connectTrails}
                      data-testid="checkbox-arrows"
                    />
                    <span className={!connectTrails ? "text-gray-500" : ""}>Direction Arrows</span>
                  </label>
                  {showArrows && connectTrails && (
                    <>
                      <div className="flex items-center gap-1">
                        <span className="text-xs">every</span>
                        <input
                          type="text"
                          value={arrowSpacingText}
                          onChange={(e) => updateNumericDraft(e.target.value, 10, 500, setArrowSpacingText, setArrowSpacing)}
                          onBlur={() => {
                            const val = parseFloat(arrowSpacingText);
                            if (!isNaN(val) && val >= 10 && val <= 500) {
                              setArrowSpacing(val);
                            } else {
                              setArrowSpacingText(arrowSpacing.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(arrowSpacingText);
                              if (!isNaN(val) && val >= 10 && val <= 500) {
                                setArrowSpacing(val);
                              } else {
                                setArrowSpacingText(arrowSpacing.toString());
                              }
                            }
                          }}
                          className="w-14 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-arrow-spacing"
                        />
                        <span className="text-xs">px</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs">size</span>
                        <input
                          type="text"
                          value={arrowSizeText}
                          onChange={(e) => updateNumericDraft(e.target.value, 1, 100, setArrowSizeText, setArrowSize)}
                          onBlur={() => {
                            const val = parseFloat(arrowSizeText);
                            if (!isNaN(val) && val >= 1 && val <= 100) {
                              setArrowSize(val);
                            } else {
                              setArrowSizeText(arrowSize.toString());
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              const val = parseFloat(arrowSizeText);
                              if (!isNaN(val) && val >= 1 && val <= 100) {
                                setArrowSize(val);
                              } else {
                                setArrowSizeText(arrowSize.toString());
                              }
                            }
                          }}
                          className="w-12 px-1 py-0.5 bg-gray-800 border border-gray-600 rounded text-white font-mono text-xs text-right"
                          data-testid="input-arrow-size"
                        />
                        <span className="text-xs">px</span>
                      </div>
                    </>
                  )}
                </div>
    
                <div className="flex items-center gap-2">
                  <span className="w-20">Background:</span>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={bgTransparent} 
                      onChange={(e) => setBgTransparent(e.target.checked)}
                      data-testid="checkbox-transparent"
                    />
                    <span className="text-xs">Transparent</span>
                  </label>
                  {!bgTransparent && (
                    <input 
                      type="color" 
                      value={bgColor} 
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-8 h-6 cursor-pointer"
                      data-testid="color-background"
                    />
                  )}
                </div>
          </div>
  );
}
