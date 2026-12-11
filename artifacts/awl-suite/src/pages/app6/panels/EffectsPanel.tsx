import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Plus, Minus, AlignJustify, GripHorizontal, ArrowLeftRight, Tornado, Contrast, Undo2, Redo2, Pipette } from "lucide-react";
import type { PendulumState } from "../types";

export interface EffectsPanelProps {
  TORUS_SIZE: number;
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
  // Noise
  noiseZPrahaEnabled: boolean; setNoiseZPrahaEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  noiseZPrahaTrigger: number; setNoiseZPrahaTrigger: React.Dispatch<React.SetStateAction<number>>;
  noisePercentage: number; setNoisePercentage: React.Dispatch<React.SetStateAction<number>>;
  noisePixelSize: number; setNoisePixelSize: React.Dispatch<React.SetStateAction<number>>;
  noiseOpacity: number; setNoiseOpacity: React.Dispatch<React.SetStateAction<number>>;
  noiseFrequencyVariation: number; setNoiseFrequencyVariation: React.Dispatch<React.SetStateAction<number>>;
  noiseClumping: number; setNoiseClumping: React.Dispatch<React.SetStateAction<number>>;
  // Action buttons
  showPin: boolean; setShowPin: React.Dispatch<React.SetStateAction<boolean>>;
  antiAliasing: boolean; setAntiAliasing: React.Dispatch<React.SetStateAction<boolean>>;
  pendulums: PendulumState[];
  addPendulum: () => void;
  removePendulum: () => void;
  drawingPaused: boolean; setDrawingPaused: React.Dispatch<React.SetStateAction<boolean>>;
  anchorOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  clearCanvas: () => void;
  saveSnapshot: () => void;
  applyNoiseFilter: () => void;
  applyBlurFilter: () => void;
  applyInvertFilter: () => void;
  // Contrast
  showContrastControls: boolean; setShowContrastControls: React.Dispatch<React.SetStateAction<boolean>>;
  contrastStrength: number; setContrastStrength: React.Dispatch<React.SetStateAction<number>>;
  contrastMidpoint: number; setContrastMidpoint: React.Dispatch<React.SetStateAction<number>>;
  applyContrastFilter: (strength: number, midpoint: number) => void;
  // SelBlur
  selectBlurTolerance: number; setSelectBlurTolerance: React.Dispatch<React.SetStateAction<number>>;
  selectBlurShadows: number; setSelectBlurShadows: React.Dispatch<React.SetStateAction<number>>;
  selectBlurMids: number; setSelectBlurMids: React.Dispatch<React.SetStateAction<number>>;
  selectBlurHighlights: number; setSelectBlurHighlights: React.Dispatch<React.SetStateAction<number>>;
  selectBlurRadius: number; setSelectBlurRadius: React.Dispatch<React.SetStateAction<number>>;
  selectBlurSharp: boolean; setSelectBlurSharp: React.Dispatch<React.SetStateAction<boolean>>;
  selectBlurGlow: boolean; setSelectBlurGlow: React.Dispatch<React.SetStateAction<boolean>>;
  applySelectiveBlur: (tolerance: number, shadowStr: number, midStr: number, highlightStr: number, radius: number, sharp: boolean, glow: boolean) => void;
  // Bloom
  bloomEyedropper: boolean; setBloomEyedropper: React.Dispatch<React.SetStateAction<boolean>>;
  bloomEyedropperRef: React.MutableRefObject<boolean>;
  bloomColor: string; setBloomColor: React.Dispatch<React.SetStateAction<string>>;
  bloomTol: number; setBloomTol: React.Dispatch<React.SetStateAction<number>>;
  bloomStr: number; setBloomStr: React.Dispatch<React.SetStateAction<number>>;
  applyBloom: (color: string, tol: number, str: number, radius: number) => void;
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
  // Undo/redo
  canUndo: boolean; performUndo: () => void;
  canRedo: boolean; performRedo: () => void;
  // Grid
  showGrid: boolean; setShowGrid: React.Dispatch<React.SetStateAction<boolean>>;
  // Bucket
  bucketMode: boolean; setBucketMode: React.Dispatch<React.SetStateAction<boolean>>;
  bucketFillColor: string; setBucketFillColor: React.Dispatch<React.SetStateAction<string>>;
  bucketFillMode: "flood" | "global"; setBucketFillMode: React.Dispatch<React.SetStateAction<"flood" | "global">>;
  bucketTolerance: number; setBucketTolerance: React.Dispatch<React.SetStateAction<number>>;
  // Import
  importResMult: number; setImportResMult: React.Dispatch<React.SetStateAction<number>>;
  initAndImport: (mult: number) => void;
  // Draw on top
  drawOnTop: boolean; toggleDrawOnTop: () => void;
  // Distort
  distortMode: boolean; toggleDistortMode: () => void;
  distortMethod: 'smear' | 'pinch' | 'bloat' | 'twirl';
  setDistortMethod: (m: 'smear' | 'pinch' | 'bloat' | 'twirl') => void;
  distortGridSize: number; setDistortGridSize: (n: number) => void;
  distortRadius: number; setDistortRadius: (n: number) => void;
  distortDrawMode: boolean; setDistortDrawMode: (v: boolean) => void;
  distortDrawInk: boolean; setDistortDrawInk: (v: boolean) => void;
  distortLockAlpha: boolean; setDistortLockAlpha: (v: boolean) => void;
  distortOpacity: number; setDistortOpacity: React.Dispatch<React.SetStateAction<number>>;
  distortOpacityRef: React.MutableRefObject<number>;
  distortSpeed: number; setDistortSpeed: React.Dispatch<React.SetStateAction<number>>;
  distortSpeedRef: React.MutableRefObject<number>;
  distortDecay: number; setDistortDecay: React.Dispatch<React.SetStateAction<number>>;
  distortDecayRef: React.MutableRefObject<number>;
  distortVortex: number; setDistortVortex: React.Dispatch<React.SetStateAction<number>>;
  distortVortexRef: React.MutableRefObject<number>;
  showDistortHint: (label: string) => void;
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
}

export function EffectsPanel(p: EffectsPanelProps) {
  const {
    TORUS_SIZE,
    commitLuminance, resetLuminance, handleLumSliderChange, handleLumCheckboxChange,
    lumBase, setLumBase, lumAmplitude, setLumAmplitude,
    lumFrequency, setLumFrequency, lumPhase, setLumPhase,
    lumKernelSize, setLumKernelSize, lumUseConvolution, setLumUseConvolution,
    lumPreviewActive,
    commitHsl, resetHsl, handleHslSliderChange,
    hslHue, setHslHue, hslSaturation, setHslSaturation, hslLightness, setHslLightness,
    hslPreviewActive,
    noiseZPrahaEnabled, setNoiseZPrahaEnabled, noiseZPrahaTrigger, setNoiseZPrahaTrigger,
    noisePercentage, setNoisePercentage, noisePixelSize, setNoisePixelSize,
    noiseOpacity, setNoiseOpacity, noiseFrequencyVariation, setNoiseFrequencyVariation,
    noiseClumping, setNoiseClumping,
    showPin, setShowPin, antiAliasing, setAntiAliasing,
    pendulums, addPendulum, removePendulum,
    drawingPaused, setDrawingPaused, anchorOffsetRef,
    clearCanvas, saveSnapshot,
    applyNoiseFilter, applyBlurFilter, applyInvertFilter,
    showContrastControls, setShowContrastControls,
    contrastStrength, setContrastStrength, contrastMidpoint, setContrastMidpoint,
    applyContrastFilter,
    selectBlurTolerance, setSelectBlurTolerance,
    selectBlurShadows, setSelectBlurShadows,
    selectBlurMids, setSelectBlurMids,
    selectBlurHighlights, setSelectBlurHighlights,
    selectBlurRadius, setSelectBlurRadius,
    selectBlurSharp, setSelectBlurSharp,
    selectBlurGlow, setSelectBlurGlow,
    applySelectiveBlur,
    bloomEyedropper, setBloomEyedropper, bloomEyedropperRef,
    bloomColor, setBloomColor, bloomTol, setBloomTol, bloomStr, setBloomStr,
    applyBloom,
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
    canUndo, performUndo, canRedo, performRedo,
    showGrid, setShowGrid,
    bucketMode, setBucketMode, bucketFillColor, setBucketFillColor,
    bucketFillMode, setBucketFillMode, bucketTolerance, setBucketTolerance,
    importResMult, setImportResMult, initAndImport,
    drawOnTop, toggleDrawOnTop,
    distortMode, toggleDistortMode,
    distortMethod, setDistortMethod,
    distortGridSize, setDistortGridSize,
    distortRadius, setDistortRadius,
    distortDrawMode, setDistortDrawMode,
    distortDrawInk, setDistortDrawInk,
    distortLockAlpha, setDistortLockAlpha,
    distortOpacity, setDistortOpacity, distortOpacityRef,
    distortSpeed, setDistortSpeed, distortSpeedRef,
    distortDecay, setDistortDecay, distortDecayRef,
    distortVortex, setDistortVortex, distortVortexRef,
    showDistortHint,
    rakeEnabled, setRakeEnabled, rakeEnabledRef,
    rakeNodes, setRakeNodes, rakeNodesRef,
    rakeSpacing, setRakeSpacing, rakeSpacingRef,
    smearMode, setSmearMode, smearBgMix, setSmearBgMix, smearWiggle, setSmearWiggle, smearLength, setSmearLength,
  } = p;

  return (
    <>
                  {/* Cyclic Luminance Mapping */}
                  <div className="border-t border-gray-600 pt-3 mt-3 space-y-2">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-gray-400">Cyclic Luminance Mapping</span>
                      {lumPreviewActive && <span className="text-xs text-yellow-400">Preview</span>}
                    </div>
                    
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Phase:</span>
                      <Slider 
                        value={[lumPhase]} 
                        onValueChange={(v: number[]) => handleLumSliderChange(setLumPhase, v[0])} 
                        min={0} max={360} step={1} 
                        className="flex-1"
                        data-testid="slider-lum-phase"
                      />
                      <span className="w-10 text-right font-mono text-xs">{lumPhase}°</span>
                    </label>
      
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Frequency:</span>
                      <Slider 
                        value={[lumFrequency]} 
                        onValueChange={(v: number[]) => handleLumSliderChange(setLumFrequency, v[0])} 
                        min={0.25} max={8} step={0.25} 
                        className="flex-1"
                        data-testid="slider-lum-frequency"
                      />
                      <span className="w-10 text-right font-mono text-xs">{lumFrequency.toFixed(2)}</span>
                    </label>
      
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Amplitude:</span>
                      <Slider 
                        value={[lumAmplitude]} 
                        onValueChange={(v: number[]) => handleLumSliderChange(setLumAmplitude, v[0])} 
                        min={0} max={0.5} step={0.01} 
                        className="flex-1"
                        data-testid="slider-lum-amplitude"
                      />
                      <span className="w-10 text-right font-mono text-xs">{lumAmplitude.toFixed(2)}</span>
                    </label>
      
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Base:</span>
                      <Slider 
                        value={[lumBase]} 
                        onValueChange={(v: number[]) => handleLumSliderChange(setLumBase, v[0])} 
                        min={0} max={1} step={0.01} 
                        className="flex-1"
                        data-testid="slider-lum-base"
                      />
                      <span className="w-10 text-right font-mono text-xs">{lumBase.toFixed(2)}</span>
                    </label>
      
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input 
                          type="checkbox" 
                          checked={lumUseConvolution} 
                          onChange={(e) => handleLumCheckboxChange(setLumUseConvolution, e.target.checked)}
                          data-testid="checkbox-lum-convolution"
                        />
                        <span className="text-xs">Convolution</span>
                      </label>
                      {lumUseConvolution && (
                        <>
                          <span className="text-xs text-gray-400">Kernel:</span>
                          <Slider 
                            value={[lumKernelSize]} 
                            onValueChange={(v: number[]) => handleLumSliderChange(setLumKernelSize, v[0])} 
                            min={1} max={25} step={2} 
                            className="flex-1"
                            data-testid="slider-lum-kernel"
                          />
                          <span className="w-6 text-right font-mono text-xs">{lumKernelSize}</span>
                        </>
                      )}
                    </div>
      
                    <div className="flex gap-2 mt-2">
                      <Button 
                        size="sm" 
                        variant="secondary" 
                        onClick={commitLuminance}
                        className="flex-1"
                        disabled={!lumPreviewActive}
                        data-testid="button-apply-luminance"
                      >
                        Apply
                      </Button>
                      <Button 
                        size="sm" 
                        variant="outline" 
                        onClick={resetLuminance}
                        className="flex-1"
                        data-testid="button-default-luminance"
                      >
                        Default
                      </Button>
                    </div>
                  </div>
      
                  {/* HSL Filter Controls */}
                  <div className="border-t border-gray-600 pt-3 mt-3 space-y-2">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-gray-400">HSL Filters</span>
                      {hslPreviewActive && <span className="text-xs text-yellow-400">Preview</span>}
                    </div>
                    
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Hue:</span>
                      <Slider 
                        value={[hslHue]} 
                        onValueChange={(v: number[]) => handleHslSliderChange(setHslHue, v[0])} 
                        min={-180} max={180} step={1} 
                        className="flex-1"
                        data-testid="slider-hsl-hue"
                      />
                      <span className="w-10 text-right font-mono text-xs">{hslHue}°</span>
                    </label>
      
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Saturation:</span>
                      <Slider 
                        value={[hslSaturation]} 
                        onValueChange={(v: number[]) => handleHslSliderChange(setHslSaturation, v[0])} 
                        min={0} max={2} step={0.01} 
                        className="flex-1"
                        data-testid="slider-hsl-saturation"
                      />
                      <span className="w-10 text-right font-mono text-xs">{hslSaturation.toFixed(2)}</span>
                    </label>
      
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs">Lightness:</span>
                      <Slider 
                        value={[hslLightness]} 
                        onValueChange={(v: number[]) => handleHslSliderChange(setHslLightness, v[0])} 
                        min={-0.5} max={0.5} step={0.01} 
                        className="flex-1"
                        data-testid="slider-hsl-lightness"
                      />
                      <span className="w-10 text-right font-mono text-xs">{hslLightness >= 0 ? "+" : ""}{hslLightness.toFixed(2)}</span>
                    </label>
      
                    <div className="flex gap-2 mt-2">
                      <Button 
                        size="sm" 
                        variant="secondary" 
                        onClick={commitHsl}
                        className="flex-1"
                        disabled={!hslPreviewActive}
                        data-testid="button-apply-hsl"
                      >
                        Apply
                      </Button>
                      <Button 
                        size="sm" 
                        variant="outline" 
                        onClick={resetHsl}
                        className="flex-1"
                        data-testid="button-default-hsl"
                      >
                        Default
                      </Button>
                    </div>
                  </div>
      
                  {/* Noise zPraha Filter */}
                  <div className="border-t border-gray-600 pt-3 mt-3 space-y-2">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs text-gray-400">Noise zPraha Filter</span>
                    </div>
                    
                    <Button 
                      size="sm" 
                      variant={noiseZPrahaEnabled ? "secondary" : "outline"}
                      onClick={() => setNoiseZPrahaEnabled(!noiseZPrahaEnabled)}
                      className={noiseZPrahaEnabled ? "bg-orange-500 hover:bg-orange-600 text-white w-full" : "w-full"}
                      data-testid="button-noise-zpraha"
                    >
                      noise zPraha {noiseZPrahaEnabled ? "ON" : "OFF"}
                    </Button>
                    
                    <div className="space-y-2 pl-2 border-l-2 border-orange-500">
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Trigger:</span>
                        <Slider 
                          value={[noiseZPrahaTrigger]} 
                          onValueChange={(v: number[]) => setNoiseZPrahaTrigger(v[0])} 
                          min={0} max={100} step={1} 
                          className="flex-1"
                          data-testid="slider-noise-trigger"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noiseZPrahaTrigger}%</span>
                      </label>
                      
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Pixel Size:</span>
                        <Slider 
                          value={[noisePixelSize]} 
                          onValueChange={(v: number[]) => setNoisePixelSize(v[0])} 
                          min={1} max={20} step={1} 
                          className="flex-1"
                          data-testid="slider-noise-pixel"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noisePixelSize}</span>
                      </label>
                      
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Percentage:</span>
                        <Slider 
                          value={[noisePercentage]} 
                          onValueChange={(v: number[]) => setNoisePercentage(v[0])} 
                          min={0} max={100} step={1} 
                          className="flex-1"
                          data-testid="slider-noise-percentage"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noisePercentage}%</span>
                      </label>
                      
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Opacity:</span>
                        <Slider 
                          value={[noiseOpacity]} 
                          onValueChange={(v: number[]) => setNoiseOpacity(v[0])} 
                          min={0} max={1} step={0.01} 
                          className="flex-1"
                          data-testid="slider-noise-opacity"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noiseOpacity.toFixed(2)}</span>
                      </label>
                      
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Freq Var:</span>
                        <Slider 
                          value={[noiseFrequencyVariation]} 
                          onValueChange={(v: number[]) => setNoiseFrequencyVariation(v[0])} 
                          min={0} max={100} step={1} 
                          className="flex-1"
                          data-testid="slider-noise-freq"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noiseFrequencyVariation}%</span>
                      </label>
                      
                      <label className="flex items-center gap-2">
                        <span className="w-20 text-xs">Clumping:</span>
                        <Slider 
                          value={[noiseClumping]} 
                          onValueChange={(v: number[]) => setNoiseClumping(v[0])} 
                          min={0} max={100} step={1} 
                          className="flex-1"
                          data-testid="slider-noise-clumping"
                        />
                        <span className="w-10 text-right font-mono text-xs">{noiseClumping}%</span>
                      </label>
                    </div>
                  </div>
      
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" variant="secondary" onClick={() => setShowPin(!showPin)} data-testid="button-toggle-pin">
                      {showPin ? "Hide" : "Show"} Pin
                    </Button>
                    <Button 
                      size="sm" 
                      variant={antiAliasing ? "outline" : "secondary"}
                      onClick={() => setAntiAliasing(!antiAliasing)}
                      className={!antiAliasing ? "bg-orange-600 hover:bg-orange-700" : ""}
                      data-testid="button-toggle-aa"
                    >
                      AA {antiAliasing ? "On" : "Off"}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={addPendulum} data-testid="button-add-pendulum">
                      <Plus className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="secondary" onClick={removePendulum} disabled={pendulums.length <= 1} data-testid="button-remove-pendulum">
                      <Minus className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setDrawingPaused(v => !v)}
                      className={drawingPaused ? "bg-sky-600 hover:bg-sky-700 text-white" : ""}
                      data-testid="button-pen-pause-bottom"
                      title={drawingPaused ? "Pen Up — pendulum swings but makes no marks. Click to put pen down." : "Pen Down — pendulum draws as it moves. Click to lift pen without freezing."}
                    >
                      {drawingPaused ? "Pen Up" : "Pen Down"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { anchorOffsetRef.current = { x: 0, y: 0 }; }}
                      data-testid="button-anchor-center-bottom"
                      title="Reset the pendulum anchor back to the centre of the canvas"
                    >
                      Reset Anchor
                    </Button>
                    <Button size="sm" variant="destructive" onClick={clearCanvas} data-testid="button-clear">
                      Clear
                    </Button>
                    <Button 
                      size="sm" 
                      variant="secondary" 
                      onClick={() => applyNoiseFilter()}
                      className="bg-orange-600 hover:bg-orange-700 text-white"
                      data-testid="button-noise-once"
                    >
                      Noise
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => applyBlurFilter()}
                      className="bg-orange-600 hover:bg-orange-700 text-white"
                      data-testid="button-blur-once"
                    >
                      Blur
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => applyInvertFilter()}
                      className="bg-orange-600 hover:bg-orange-700 text-white"
                      data-testid="button-invert-bottom"
                    >
                      Inv
                    </Button>
                    <Button
                      size="sm"
                      variant={showContrastControls ? "secondary" : "outline"}
                      onClick={() => setShowContrastControls(v => !v)}
                      className={showContrastControls ? "bg-orange-600 text-white" : ""}
                      data-testid="button-hicon-toggle-bottom"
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
                            data-testid="slider-contrast-strength-bottom"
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
                            data-testid="slider-contrast-midpoint-bottom"
                          />
                          <span className="text-xs font-mono text-slate-300 w-7">{contrastMidpoint}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => { saveSnapshot(); applyContrastFilter(contrastStrength, contrastMidpoint); }}
                          className="bg-orange-600 hover:bg-orange-700 text-white"
                          data-testid="button-contrast-apply-bottom"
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
                            data-testid="slider-selblur-tolerance-bottom"
                            title="Tolerance: defines where shadow/highlight zones end"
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
                            data-testid="slider-selblur-shadows-bottom"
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
                            data-testid="slider-selblur-mids-bottom"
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
                            data-testid="slider-selblur-highlights-bottom"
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
                            data-testid="slider-selblur-radius-bottom"
                            title="Blur kernel radius in pixels (1=2px soft, 111=223px wide — toroidally wrapped)"
                          />
                          <span className="text-xs font-mono text-slate-300 w-6">{selectBlurRadius}</span>
                        </div>
                        <button
                          onClick={() => setSelectBlurSharp(v => !v)}
                          className={`text-xs px-2 py-1 rounded border transition-colors ${selectBlurSharp ? "bg-sky-600 border-sky-500 text-white" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                          data-testid="button-selblur-sharp-bottom"
                          title={selectBlurSharp ? "Sharp mode: unsharp-mask amplifies edges/texture in chosen zones" : "Blur mode: softens chosen zones toward neighbourhood average"}
                        >{selectBlurSharp ? "Sharp" : "Blur"}</button>
                        <button
                          onClick={() => setSelectBlurGlow(v => !v)}
                          className={`text-xs px-2 py-1 rounded border transition-colors ${selectBlurGlow ? "bg-yellow-500 border-yellow-400 text-black" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                          data-testid="button-selblur-glow-bottom"
                          title={selectBlurGlow ? "Glow ON — zone gate uses blurred luminance: bright/dark regions bloom outward into neighbours" : "Glow OFF — zone gate uses each pixel's own luminance: zones affect their own interior"}
                        >Glow</button>
                        <button
                          onClick={() => { bloomEyedropperRef.current = !bloomEyedropper; setBloomEyedropper(v => !v); }}
                          className={`p-1 rounded border transition-colors ${bloomEyedropper ? "bg-yellow-500 border-yellow-400 text-black" : "bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700"}`}
                          data-testid="button-bloom-eyedropper-bottom"
                          title={bloomEyedropper ? "Eyedropper active — click canvas to sample bloom colour" : "Eyedropper — click canvas to pick bloom colour"}
                        ><Pipette className="w-3 h-3" /></button>
                        <input
                          type="color"
                          value={bloomColor}
                          onChange={e => setBloomColor(e.target.value)}
                          className="w-6 h-6 rounded border border-gray-600 cursor-pointer bg-transparent p-0"
                          data-testid="input-bloom-color-bottom"
                          title="Bloom colour — the colour that will spread outward as a halo"
                        />
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-slate-400 whitespace-nowrap">Tol</span>
                          <input
                            type="range" min={0} max={255} step={1}
                            value={bloomTol}
                            onChange={e => setBloomTol(Number(e.target.value))}
                            className="w-12 accent-purple-500"
                            data-testid="slider-bloom-tol-bottom"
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
                            data-testid="slider-bloom-str-bottom"
                            title="Amount — how strongly the halo pulls surrounding pixels toward the bloom colour"
                          />
                          <span className="text-xs font-mono text-slate-300 w-6">{bloomStr}</span>
                        </div>
                        <button
                          onClick={() => { saveSnapshot(); applyBloom(bloomColor, bloomTol, bloomStr, selectBlurRadius); }}
                          className="text-xs px-2 py-1 rounded border transition-colors bg-purple-700 border-purple-500 text-white hover:bg-purple-600"
                          data-testid="button-selblur-bloom-bottom"
                          title="Bloom — spreads the chosen colour outward as a halo into surrounding pixels"
                        >Bloom</button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => { saveSnapshot(); applySelectiveBlur(selectBlurTolerance, selectBlurShadows, selectBlurMids, selectBlurHighlights, selectBlurRadius, selectBlurSharp, selectBlurGlow); }}
                          className="bg-orange-600 hover:bg-orange-700 text-white"
                          data-testid="button-selblur-apply-bottom"
                          title="Apply selective blur / sharpen / glow to canvas"
                        >Apply</Button>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={performUndo}
                      disabled={!canUndo}
                      data-testid="button-undo-bottom"
                      title="Undo last draw / fill / distort"
                    ><Undo2 className="w-3.5 h-3.5" /></Button>
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={performRedo}
                      disabled={!canRedo}
                      data-testid="button-redo-bottom"
                      title="Redo"
                    ><Redo2 className="w-3.5 h-3.5" /></Button>
                    <Button
                      size="sm"
                      variant={showGrid ? "secondary" : "outline"}
                      onClick={() => setShowGrid(v => !v)}
                      className={showGrid ? "bg-cyan-700 text-white border-cyan-500" : ""}
                      data-testid="button-grid-bottom"
                      title="Toggle 6×6 draftsman grid (CSS overlay, not exported)"
                    >Grid</Button>
                    <Button
                      size="sm"
                      variant={bucketMode ? "secondary" : "outline"}
                      onClick={() => setBucketMode(v => !v)}
                      className={bucketMode ? "bg-orange-500 hover:bg-orange-600 text-white" : ""}
                      data-testid="button-bucket-bottom"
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
                          data-testid="input-bucket-color-bottom"
                        />
                        <div className="flex items-center gap-0.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setBucketFillMode("flood")}
                            className={`px-1.5 text-xs ${bucketFillMode === "flood" ? "bg-orange-700 text-white border-orange-500" : ""}`}
                            data-testid="button-bucket-mode-flood-bottom"
                            title="Flood fill: spreads from click point, stops at colour edges"
                          >Flood</Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setBucketFillMode("global")}
                            className={`px-1.5 text-xs ${bucketFillMode === "global" ? "bg-orange-700 text-white border-orange-500" : ""}`}
                            data-testid="button-bucket-mode-global-bottom"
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
                            data-testid="slider-bucket-tolerance-bottom"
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
                          data-testid={`button-import-res-${m}x-bottom`}
                          title={`Import at ${m}× resolution (${TORUS_SIZE * m}×${TORUS_SIZE * m} px)`}
                        >{m}×</button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => initAndImport(importResMult)}
                        className="ml-1 text-xs"
                        data-testid="button-import-image-bottom"
                        title={`Import photo at ${importResMult}× (${TORUS_SIZE * importResMult}px) — export canvas initialised before picker opens`}
                      >Import Photo</Button>
                    </div>
                    <Button
                      size="sm"
                      variant={drawOnTop ? "secondary" : "outline"}
                      onClick={toggleDrawOnTop}
                      className={drawOnTop ? "bg-violet-600 hover:bg-violet-700 text-white" : ""}
                      data-testid="button-draw-on-top-bottom"
                    >
                      Draw on Top
                    </Button>
                    <div className="flex flex-col items-center gap-0.5">
                      <Button
                        size="sm"
                        variant={distortMode ? "secondary" : "outline"}
                        onClick={toggleDistortMode}
                        className={distortMode ? "bg-orange-600 hover:bg-orange-700 text-white" : ""}
                        data-testid="button-distort-mode-bottom"
                      >
                        Distort
                      </Button>
                      <div className="flex gap-0.5 mt-0.5">
                        {(['smear','pinch','bloat','twirl'] as const).map(m => (
                          <button
                            key={m}
                            onClick={() => { setDistortMethod(m); showDistortHint(`Distort: ${m}`); }}
                            className={`text-[9px] px-1 py-0.5 rounded leading-none ${distortMethod === m ? 'bg-orange-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                            data-testid={`button-distort-method-${m}-bottom`}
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
                      data-testid="button-smear-mode-bottom"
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
                            data-testid="slider-smear-bg-mix-bottom"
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
                            data-testid="slider-smear-wiggle-bottom"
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
                            data-testid="slider-smear-length-bottom"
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
                          data-testid="button-distort-draw-mode-bottom"
                          title="Distort Draw: brush strokes inject velocity into the distortion field"
                        >
                          Distort Draw
                        </Button>
                        {distortDrawMode && (
                          <button
                            onClick={() => setDistortDrawInk(!distortDrawInk)}
                            className={`text-[9px] px-1 py-0.5 rounded leading-none mt-0.5 ${distortDrawInk ? 'bg-amber-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                            data-testid="button-distort-draw-ink-bottom"
                            title={distortDrawInk ? "Ink On: stroke mark + distortion" : "Ink Off: distortion only"}
                          >
                            {distortDrawInk ? 'Ink On' : 'Ink Off'}
                          </button>
                        )}
                        <button
                          onClick={() => setDistortLockAlpha(!distortLockAlpha)}
                          className={`text-[9px] px-1 py-0.5 rounded leading-none mt-0.5 ${distortLockAlpha ? 'bg-orange-500 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}
                          data-testid="button-distort-lock-alpha-bottom"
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
                        data-testid="input-distort-vortex-bottom"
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
                        title="Distort opacity %"
                        data-testid="input-distort-opacity-bottom"
                      />
                    </div>
                    <Button
                      size="sm"
                      variant={rakeEnabled ? "secondary" : "outline"}
                      onClick={() => { const v = !rakeEnabled; setRakeEnabled(v); rakeEnabledRef.current = v; }}
                      className={rakeEnabled ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}
                      data-testid="button-rake-mode-bottom"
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
                        data-testid="input-rake-nodes-bottom"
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
                        data-testid="input-rake-spacing-bottom"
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
                      data-testid="slider-distort-speed-bottom"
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
                      data-testid="slider-distort-decay-bottom"
                      title="Velocity decay per frame — 0 = instant stop (snap), 99 = ultra-long floating tail. Controls how quickly pixels settle after you slow or release."
                    />
                    <span className="text-xs text-gray-400 w-8 text-right">
                      {distortDecay === 0 ? "Snap" : `${distortDecay}%`}
                    </span>
                  </div>

                  {/* ── Penumbra ── */}
                  <div className="border-t border-gray-600 pt-3 mt-3 space-y-2">
                    <span className="text-xs text-gray-400 block mb-2">Penumbra</span>
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs shrink-0">Source Size:</span>
                      <input
                        type="range" min={1} max={50} step={1}
                        value={penumbraSourceSize}
                        onChange={e => setPenumbraSourceSize(Number(e.target.value))}
                        className="flex-1 accent-orange-500"
                        data-testid="slider-penumbra-source"
                        title="Angular size of the light source — larger = softer shadow edges"
                      />
                      <span className="text-xs font-mono text-slate-300 w-6 text-right">{penumbraSourceSize}</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <span className="w-20 text-xs shrink-0">Distance:</span>
                      <input
                        type="range" min={1} max={100} step={1}
                        value={penumbraDistance}
                        onChange={e => setPenumbraDistance(Number(e.target.value))}
                        className="flex-1 accent-orange-500"
                        data-testid="slider-penumbra-distance"
                        title="Caster-to-surface distance — further = wider penumbra halo"
                      />
                      <span className="text-xs font-mono text-slate-300 w-6 text-right">{penumbraDistance}</span>
                    </label>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-xs text-slate-500">r = {Math.max(1, Math.round(penumbraSourceSize * penumbraDistance / 20))}px</span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => { saveSnapshot(); applyPenumbraFilter(penumbraSourceSize, penumbraDistance); }}
                        className="bg-orange-600 hover:bg-orange-700 text-white ml-auto"
                        data-testid="button-penumbra-apply"
                        title="Apply penumbra (disc blur) to canvas"
                      >
                        Penumbra
                      </Button>
                    </div>
                  </div>

                  {/* ── Canvas Texture ── */}
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="text-xs text-gray-400 block mb-1">Canvas Texture</span>

                    {/* Wave shape picker */}
                    <div className="flex items-center gap-1 mb-1">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Shape</span>
                      <div className="flex gap-1">
                        {(['sine', 'square', 'zigzag'] as const).map(shape => (
                          <button
                            key={shape}
                            data-testid={`button-canvastex-wave-${shape}`}
                            onClick={() => setCanvasTexWaveShape(shape)}
                            className={`px-2 py-0.5 text-xs rounded border transition-colors ${canvasTexWaveShape === shape ? 'border-orange-500 text-orange-300 bg-orange-950/50' : 'border-gray-600 text-gray-400 bg-transparent'}`}
                            title={`${shape} wave boundary`}
                          >
                            {shape === 'sine' ? '∿' : shape === 'square' ? '⊓' : '⋀'}
                            {' '}{shape}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Stripe Width */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Width</span>
                      <input type="range" min={1} max={200} step={1}
                        value={canvasTexStripeWidth}
                        onChange={e => setCanvasTexStripeWidth(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-stripewidth"
                        title="Stripe width in pixels — 1–4px = scanline interlace, 20–60px = wide bands"
                      />
                      <span className="text-xs text-orange-300 w-10 text-right shrink-0">{canvasTexStripeWidth}px</span>
                    </div>

                    {/* Wave Frequency */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Freq</span>
                      <input type="range" min={1} max={20} step={1}
                        value={Math.min(canvasTexWaveFreq, 20)}
                        onChange={e => setCanvasTexWaveFreq(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-wavefreq"
                        title="Boundary wave oscillations across canvas (slider 1–20, type up to 200)"
                      />
                      <input
                        type="number" min={1} max={200} step={1}
                        value={canvasTexWaveFreq}
                        onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setCanvasTexWaveFreq(v); }}
                        onBlur={() => setCanvasTexWaveFreq(v => Math.max(1, Math.min(200, v)))}
                        className="text-xs text-orange-300 w-12 text-right bg-transparent border-0 outline-none shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        data-testid="input-canvastex-wavefreq"
                        title="Type a value 1–200"
                      />
                    </div>

                    {/* Wave Amplitude */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Amp</span>
                      <input type="range" min={0} max={100} step={1}
                        value={Math.min(canvasTexWaveAmplitude, 100)}
                        onChange={e => setCanvasTexWaveAmplitude(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-waveamplitude"
                        title="Boundary deviation amount (slider 0–100, type up to 1000)"
                      />
                      <input
                        type="number" min={0} max={1000} step={1}
                        value={canvasTexWaveAmplitude}
                        onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setCanvasTexWaveAmplitude(v); }}
                        onBlur={() => setCanvasTexWaveAmplitude(v => Math.max(0, Math.min(1000, v)))}
                        className="text-xs text-orange-300 w-12 text-right bg-transparent border-0 outline-none shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        data-testid="input-canvastex-waveamplitude"
                        title="Type a value 0–1000"
                      />
                    </div>

                    {/* Angle */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Angle</span>
                      <input type="range" min={0} max={360} step={1}
                        value={canvasTexAngle}
                        onChange={e => setCanvasTexAngle(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-angle"
                        title="Stripe direction angle (0° = horizontal bands)"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexAngle}°</span>
                    </div>

                    {/* Fiber Frequency */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Fiber</span>
                      <input type="range" min={0} max={50} step={1}
                        value={Math.min(canvasTexFiberFreq, 50)}
                        onChange={e => setCanvasTexFiberFreq(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-fiberfreq"
                        title="Woven fiber density (slider 0–50, type up to 500)"
                      />
                      <input
                        type="number" min={0} max={500} step={1}
                        value={canvasTexFiberFreq}
                        onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setCanvasTexFiberFreq(v); }}
                        onBlur={() => setCanvasTexFiberFreq(v => Math.max(0, Math.min(500, v)))}
                        className="text-xs text-orange-300 w-12 text-right bg-transparent border-0 outline-none shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        data-testid="input-canvastex-fiberfreq"
                        title="Type a value 0–500"
                      />
                    </div>

                    {/* Fiber Strength */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">F.Str</span>
                      <input type="range" min={0} max={100} step={1}
                        value={Math.min(canvasTexFiberStrength, 100)}
                        onChange={e => setCanvasTexFiberStrength(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-fiberstrength"
                        title="Fiber contrast strength (slider 0–100, type up to 300)"
                      />
                      <input
                        type="number" min={0} max={300} step={1}
                        value={canvasTexFiberStrength}
                        onChange={e => { const v = parseInt(e.target.value, 10); if (!isNaN(v)) setCanvasTexFiberStrength(v); }}
                        onBlur={() => setCanvasTexFiberStrength(v => Math.max(0, Math.min(300, v)))}
                        className="text-xs text-orange-300 w-12 text-right bg-transparent border-0 outline-none shrink-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                        data-testid="input-canvastex-fiberstrength"
                        title="Type a value 0–300"
                      />
                    </div>

                    {/* φ Scale */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">φ Scale</span>
                      <input type="range" min={0.1} max={3.0} step={0.05}
                        value={canvasTexPhiScale}
                        onChange={e => setCanvasTexPhiScale(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-phiscale"
                        title="Golden ratio noise spatial scale"
                      />
                      <span className="text-xs text-orange-300 w-10 text-right shrink-0">{canvasTexPhiScale.toFixed(2)}</span>
                    </div>

                    {/* φ Density */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">φ Dens</span>
                      <input type="range" min={0} max={100} step={1}
                        value={canvasTexPhiDensity}
                        onChange={e => setCanvasTexPhiDensity(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-phidensity"
                        title="Golden ratio noise intensity"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexPhiDensity}</span>
                    </div>

                    {/* White Speckles */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">⬜ Spk</span>
                      <input type="range" min={0} max={100} step={1}
                        value={canvasTexWhiteSpeckles}
                        onChange={e => setCanvasTexWhiteSpeckles(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-whitespeckles"
                        title="φ-spaced white speckle density"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexWhiteSpeckles}</span>
                    </div>

                    {/* Black Speckles */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">⬛ Spk</span>
                      <input type="range" min={0} max={100} step={1}
                        value={canvasTexBlackSpeckles}
                        onChange={e => setCanvasTexBlackSpeckles(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-blackspeckles"
                        title="φ-spaced black speckle density"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexBlackSpeckles}</span>
                    </div>

                    {/* Speckle Size */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Spk Sz</span>
                      <input type="range" min={1} max={8} step={1}
                        value={canvasTexSpeckleSize}
                        onChange={e => setCanvasTexSpeckleSize(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-specklesize"
                        title="Speckle radius in pixels"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexSpeckleSize}px</span>
                    </div>

                    {/* Band Contrast */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Bands</span>
                      <input type="range" min={0} max={100} step={1}
                        value={canvasTexBandContrast}
                        onChange={e => setCanvasTexBandContrast(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-bandcontrast"
                        title="DC brightness offset between even and odd bands — makes stripes and wave-shape boundaries visible"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexBandContrast}%</span>
                    </div>

                    {/* Opacity */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400 w-12 shrink-0">Opacity</span>
                      <input type="range" min={0} max={100} step={1}
                        value={canvasTexOpacity}
                        onChange={e => setCanvasTexOpacity(Number(e.target.value))}
                        className="flex-1"
                        data-testid="slider-canvastex-opacity"
                        title="Blend strength of the entire texture effect"
                      />
                      <span className="text-xs text-orange-300 w-8 text-right shrink-0">{canvasTexOpacity}%</span>
                    </div>

                    {/* Apply */}
                    <div className="flex justify-end mt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          saveSnapshot();
                          applyCanvasTexture(
                            canvasTexWaveShape, canvasTexStripeWidth, canvasTexWaveFreq, canvasTexWaveAmplitude,
                            canvasTexAngle, canvasTexFiberFreq, canvasTexFiberStrength,
                            canvasTexPhiScale, canvasTexPhiDensity,
                            canvasTexWhiteSpeckles, canvasTexBlackSpeckles,
                            canvasTexSpeckleSize, canvasTexBandContrast, canvasTexOpacity
                          );
                        }}
                        className="bg-orange-600 hover:bg-orange-700 text-white"
                        data-testid="button-canvastex-apply"
                        title="Apply canvas texture to image"
                      >
                        Canvas Texture
                      </Button>
                    </div>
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
                          data-testid="slider-distort-grid-bottom"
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
                          data-testid="slider-distort-radius-bottom"
                          title="Warp footprint radius in pixels — independent of line width"
                        />
                        <span className="text-xs text-orange-300 w-16 text-right shrink-0">{distortRadius}px</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="bg-amber-900/40 border-amber-700 text-amber-300 text-xs"
                          data-testid="button-marble-preset-bottom"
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
    </>
  );
}
