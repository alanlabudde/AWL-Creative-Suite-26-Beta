import { useRef, useEffect, useState, useCallback } from "react";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { X, ChevronUp, ChevronDown, Save, Trash2, Shuffle, RotateCcw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { 
  initAudioModule, 
  playMetronomeSound, 
  MetronomeSoundType, 
  METRONOME_SOUND_LABELS,
  startPendulumTone,
  stopPendulumTone,
  updatePendulumTone,
  setPendulumWaveform,
  isPendulumToneActive,
  PendulumWaveform,
  PENDULUM_WAVEFORM_LABELS,
  EchoSettings,
  setEchoEnabled,
  getEchoEnabled,
  setEchoSettings,
  getEchoSettings,
  NoiseFilterSettings,
  FILTER_TYPE_LABELS,
  setNoiseFilterEnabled,
  getNoiseFilterEnabled,
  setNoiseFilterSettings,
  getNoiseFilterSettings,
  setGrainEnabled,
  getGrainEnabled,
  setGrainAmount,
  getGrainAmount
} from "@/lib/separateAudioModule";
import {
  getAllPresets,
  savePreset,
  deletePreset,
  getPresetById,
  SweepsPreset,
  CellMode,
} from "@/lib/sweeps-presets";

interface CellState {
  period: number;
  mode: "sweep" | "metronome" | "pendulum";
  metronomeSound: MetronomeSoundType;
  tripletMode: boolean;
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
}

interface SweepsGridProps {
  onClose: () => void;
}

const MIN_PERIOD = 0.01;
const MAX_PERIOD = 660;
const DEFAULT_PERIOD = 3.14;

export function SweepsGrid({ onClose }: SweepsGridProps) {
  const [sweepColor, setSweepColor] = useState("#ff6a00");
  const [bgColor, setBgColor] = useState("#0b0b0b");
  const [uiColor, setUiColor] = useState("#eaeaea");
  const [masterMode, setMasterMode] = useState<"sweep" | "metronome" | "pendulum">("sweep");
  
  const [cellStates, setCellStates] = useState<CellState[]>(() => 
    Array.from({ length: 16 }, () => ({
      period: DEFAULT_PERIOD,
      mode: "sweep" as const,
      metronomeSound: "click" as MetronomeSoundType,
      tripletMode: false,
      canvas: null,
      ctx: null,
    }))
  );

  // Local input values for text editing (only syncs on blur/enter)
  const [inputValues, setInputValues] = useState<string[]>(() => 
    Array.from({ length: 16 }, () => DEFAULT_PERIOD.toFixed(2))
  );

  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>(Array(16).fill(null));
  const animationRef = useRef<number>();
  const audioInitRef = useRef(false);
  // Track metronome direction: true = going toward 3 o'clock, false = going toward 9 o'clock
  const metronomeDirectionRef = useRef<boolean[]>(Array(16).fill(true));
  // Track if we've crossed center this half-cycle (for triplet mode)
  const centerCrossedRef = useRef<boolean[]>(Array(16).fill(false));
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [soundType, setSoundType] = useState<MetronomeSoundType>('click');
  
  // Echo effect state
  const [echoOn, setEchoOn] = useState(false);
  const [echoDelayTime, setEchoDelayTime] = useState(0.3);
  const [echoFeedback, setEchoFeedback] = useState(0.4);
  const [echoWetDry, setEchoWetDry] = useState(0.5);
  
  // Noise filter state
  const [noiseOn, setNoiseOn] = useState(false);
  const [noiseFilterType, setNoiseFilterType] = useState<BiquadFilterType>('lowpass');
  const [noiseFrequency, setNoiseFrequency] = useState(1000);
  const [noiseQ, setNoiseQ] = useState(1.0);
  const [noiseLevel, setNoiseLevel] = useState(0.3);
  
  // Grain (bit crusher) state
  const [grainOn, setGrainOn] = useState(false);
  const [grainValue, setGrainValue] = useState(0.5);
  const [pendulumLeftFreq, setPendulumLeftFreq] = useState(220);
  const [pendulumRightFreq, setPendulumRightFreq] = useState(440);
  const [pendulumLeftInput, setPendulumLeftInput] = useState("220");
  const [pendulumRightInput, setPendulumRightInput] = useState("440");
  const [pendulumWaveform, setPendulumWaveformState] = useState<PendulumWaveform>('sine');

  // Preset management state
  const [presets, setPresets] = useState<SweepsPreset[]>(() => getAllPresets());
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [presetName, setPresetName] = useState("");
  const [randMin, setRandMin] = useState(0.01);
  const [randMax, setRandMax] = useState(1.5);
  const { toast } = useToast();

  // Animation math functions
  const angleSweep = (t: number, period: number): number => {
    const phase = (t % period) / period;
    return phase * 2 * Math.PI;
  };

  const angleMetronome = (t: number, period: number): number => {
    // Swings from 9 o'clock → 12 o'clock → 3 o'clock (through top)
    const half = period / 2;
    const ph = t % period;
    const dir = ph < half ? ph / half : 1 - (ph - half) / half;
    // dir 0 = 9 o'clock (π), dir 1 = 3 o'clock (2π)
    return Math.PI * (1 + dir);
  };

  // Returns true if metronome is in first half (going toward 3 o'clock)
  const getMetronomeGoingRight = (t: number, period: number): boolean => {
    const half = period / 2;
    const ph = t % period;
    return ph < half;
  };

  const anglePendulum = (t: number, period: number): number => {
    // Swings from 9 o'clock → 6 o'clock → 3 o'clock (through bottom)
    const omega = (2 * Math.PI) / period;
    const sinVal = Math.sin(omega * t);
    // sinVal -1 = 9 o'clock (π), sinVal 0 = 6 o'clock (π/2), sinVal 1 = 3 o'clock (0)
    return (Math.PI / 2) * (1 - sinVal);
  };

  // Draw a single cell
  const drawCell = useCallback((canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, period: number, mode: "sweep" | "metronome" | "pendulum", t: number) => {
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const centerX = cssW / 2;
    const centerY = cssH / 2;
    const radius = Math.min(cssW, cssH) / 2 - 8;

    // Backdrop ring
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.strokeStyle = "#00000033";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Hand
    ctx.save();
    ctx.translate(centerX, centerY);

    let ang = 0;
    const per = Math.max(period, MIN_PERIOD);
    switch (mode) {
      case "sweep":
        ang = angleSweep(t, per);
        break;
      case "metronome":
        ang = angleMetronome(t, per);
        break;
      case "pendulum":
        ang = anglePendulum(t, per);
        break;
    }

    const handLength = radius - 4;
    const x2 = Math.cos(ang) * handLength;
    const y2 = Math.sin(ang) * handLength;

    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = sweepColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Center dot
    ctx.fillStyle = "#00000088";
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }, [sweepColor]);

  // Resize canvases for DPR and start animation loop
  useEffect(() => {
    const resizeCanvases = () => {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      canvasRefs.current.forEach((canvas) => {
        if (canvas) {
          const cssW = canvas.clientWidth;
          const cssH = canvas.clientHeight;
          canvas.width = Math.floor(cssW * dpr);
          canvas.height = Math.floor(cssH * dpr);
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }
        }
      });
    };

    const drawAll = () => {
      const t = performance.now() / 1000;
      let hasPendulum = false;
      let pendulumAngleSum = 0;
      let pendulumCount = 0;
      
      cellStates.forEach((state, i) => {
        const canvas = canvasRefs.current[i];
        if (canvas) {
          const ctx = canvas.getContext("2d");
          if (ctx) {
            drawCell(canvas, ctx, state.period, state.mode, t);
          }
        }
        
        // Metronome audio: detect direction changes and center crossings
        if (state.mode === "metronome" && audioEnabled) {
          const goingRight = getMetronomeGoingRight(t, state.period);
          const wasGoingRight = metronomeDirectionRef.current[i];
          
          if (goingRight !== wasGoingRight) {
            // Direction changed - use per-cell sound type
            if (goingRight) {
              // Just started going right = hit 9 o'clock (left)
              playMetronomeSound('left', 0.6, state.metronomeSound);
            } else {
              // Just started going left = hit 3 o'clock (right)
              playMetronomeSound('right', 0.6, state.metronomeSound);
            }
            metronomeDirectionRef.current[i] = goingRight;
            // Reset center crossing flag when direction changes
            centerCrossedRef.current[i] = false;
          }
          
          // Triplet mode: detect center crossing (12 o'clock position)
          // Center occurs at phase 0.25 (going right) and 0.75 (going left)
          if (state.tripletMode && !centerCrossedRef.current[i]) {
            const phase = (t % state.period) / state.period;
            const centerPhase = goingRight ? 0.25 : 0.75;
            const threshold = 0.02;
            if (Math.abs(phase - centerPhase) < threshold) {
              playMetronomeSound('center', 0.5, state.metronomeSound);
              centerCrossedRef.current[i] = true;
            }
          }
        }
        
        // Pendulum audio: collect angles for continuous tone
        if (state.mode === "pendulum" && audioEnabled) {
          hasPendulum = true;
          pendulumAngleSum += anglePendulum(t, state.period);
          pendulumCount++;
        }
      });
      
      // Update pendulum tone based on average angle of all pendulum cells
      if (hasPendulum && audioEnabled) {
        const avgAngle = pendulumAngleSum / pendulumCount;
        updatePendulumTone(avgAngle, 0.5, pendulumLeftFreq, pendulumRightFreq);
      }
    };

    const loop = () => {
      drawAll();
      animationRef.current = requestAnimationFrame(loop);
    };
    
    // Resize first, then draw immediately
    resizeCanvases();
    drawAll();
    animationRef.current = requestAnimationFrame(loop);
    
    window.addEventListener("resize", resizeCanvases);
    return () => {
      window.removeEventListener("resize", resizeCanvases);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [cellStates, drawCell, audioEnabled, pendulumLeftFreq, pendulumRightFreq]);

  // Manage pendulum tone lifecycle
  useEffect(() => {
    const hasPendulum = cellStates.some(s => s.mode === "pendulum");
    
    if (audioEnabled && hasPendulum) {
      // Start pendulum tone if not already running
      if (!isPendulumToneActive()) {
        // Start with center frequency (geometric mean of left and right)
        const centerFreq = Math.sqrt(pendulumLeftFreq * pendulumRightFreq);
        startPendulumTone(centerFreq, pendulumWaveform);
      }
    } else {
      // Stop pendulum tone
      if (isPendulumToneActive()) {
        stopPendulumTone();
      }
    }
    
    return () => {
      // Cleanup on unmount
      if (isPendulumToneActive()) {
        stopPendulumTone();
      }
    };
  }, [audioEnabled, cellStates, pendulumLeftFreq, pendulumRightFreq, pendulumWaveform]);

  // Update pendulum waveform when changed
  useEffect(() => {
    if (isPendulumToneActive()) {
      setPendulumWaveform(pendulumWaveform);
    }
  }, [pendulumWaveform]);

  const handleEnableAudio = async () => {
    if (!audioInitRef.current) {
      await initAudioModule();
      audioInitRef.current = true;
    }
    setAudioEnabled(!audioEnabled);
  };

  // Echo effect handlers
  const handleEchoToggle = () => {
    const newState = !echoOn;
    setEchoOn(newState);
    setEchoEnabled(newState);
  };

  const handleEchoDelayChange = (value: number[]) => {
    const val = value[0];
    setEchoDelayTime(val);
    setEchoSettings({ delayTime: val });
  };

  const handleEchoFeedbackChange = (value: number[]) => {
    const val = value[0];
    setEchoFeedback(val);
    setEchoSettings({ feedback: val });
  };

  const handleEchoWetDryChange = (value: number[]) => {
    const val = value[0];
    setEchoWetDry(val);
    setEchoSettings({ wetDryMix: val });
  };

  // Noise filter handlers
  const handleNoiseToggle = async () => {
    const newState = !noiseOn;
    setNoiseOn(newState);
    await setNoiseFilterEnabled(newState);
  };

  const handleNoiseFilterTypeChange = (value: string) => {
    const filterType = value as BiquadFilterType;
    setNoiseFilterType(filterType);
    setNoiseFilterSettings({ filterType });
  };

  const handleNoiseFrequencyChange = (value: number[]) => {
    const val = value[0];
    setNoiseFrequency(val);
    setNoiseFilterSettings({ frequency: val });
  };

  const handleNoiseQChange = (value: number[]) => {
    const val = value[0];
    setNoiseQ(val);
    setNoiseFilterSettings({ q: val });
  };

  const handleNoiseLevelChange = (value: number[]) => {
    const val = value[0];
    setNoiseLevel(val);
    setNoiseFilterSettings({ noiseLevel: val });
  };

  // Grain handlers
  const handleGrainToggle = async () => {
    const newState = !grainOn;
    setGrainOn(newState);
    await setGrainEnabled(newState);
  };

  const handleGrainAmountChange = async (value: number[]) => {
    const val = value[0];
    setGrainValue(val);
    await setGrainAmount(val);
  };

  const handleLeftFreqCommit = () => {
    const val = parseFloat(pendulumLeftInput);
    if (!isNaN(val) && val >= 20 && val <= 20000) {
      setPendulumLeftFreq(val);
    } else {
      setPendulumLeftInput(pendulumLeftFreq.toString());
    }
  };

  const handleRightFreqCommit = () => {
    const val = parseFloat(pendulumRightInput);
    if (!isNaN(val) && val >= 20 && val <= 20000) {
      setPendulumRightFreq(val);
    } else {
      setPendulumRightInput(pendulumRightFreq.toString());
    }
  };

  const updateCellPeriod = (index: number, value: number, updateInput = true) => {
    const clampedValue = Math.max(MIN_PERIOD, Math.min(MAX_PERIOD, value));
    setCellStates(prev => {
      const next = [...prev];
      next[index] = { ...next[index], period: clampedValue };
      return next;
    });
    if (updateInput) {
      setInputValues(prev => {
        const next = [...prev];
        next[index] = clampedValue.toFixed(2);
        return next;
      });
    }
  };

  const handleInputChange = (index: number, value: string) => {
    setInputValues(prev => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const handleInputCommit = (index: number) => {
    const v = sanitizePeriod(inputValues[index]);
    if (v !== null) {
      updateCellPeriod(index, v);
    } else {
      // Reset to current period if invalid
      setInputValues(prev => {
        const next = [...prev];
        next[index] = cellStates[index].period.toFixed(2);
        return next;
      });
    }
  };

  const sanitizePeriod = (s: string): number | null => {
    const str = s.trim().toLowerCase();
    if (!str) return null;
    
    let val: number | null = null;
    if (/^\d+(\.\d+)?\s*(s|sec)?$/.test(str)) {
      val = parseFloat(str);
    } else if (/^\d+(\.\d+)?\s*(m|min)$/.test(str)) {
      val = parseFloat(str) * 60;
    } else if (/^\d+(\.\d+)?$/.test(str)) {
      val = parseFloat(str);
    }
    
    if (val === null) return null;
    return Math.max(MIN_PERIOD, Math.min(MAX_PERIOD, val));
  };

  const setAllToDefault = () => {
    setCellStates(prev => prev.map(cell => ({ ...cell, period: DEFAULT_PERIOD })));
    setInputValues(Array.from({ length: 16 }, () => DEFAULT_PERIOD.toFixed(2)));
  };

  const updateCellMode = (index: number, mode: "sweep" | "metronome" | "pendulum") => {
    setCellStates(prev => {
      const next = [...prev];
      next[index] = { ...next[index], mode };
      return next;
    });
  };

  const setAllModes = (mode: "sweep" | "metronome" | "pendulum") => {
    setMasterMode(mode);
    setCellStates(prev => prev.map(cell => ({ ...cell, mode })));
  };

  const updateCellMetronomeSound = (index: number, sound: MetronomeSoundType) => {
    setCellStates(prev => {
      const next = [...prev];
      next[index] = { ...next[index], metronomeSound: sound };
      return next;
    });
  };

  const updateCellTripletMode = (index: number, enabled: boolean) => {
    setCellStates(prev => {
      const next = [...prev];
      next[index] = { ...next[index], tripletMode: enabled };
      return next;
    });
  };

  const setAllMetronomeSounds = (sound: MetronomeSoundType) => {
    setSoundType(sound);
    setCellStates(prev => prev.map(cell => ({ ...cell, metronomeSound: sound })));
  };

  // Preset functions
  const loadPreset = (presetId: string) => {
    const preset = getPresetById(presetId);
    if (!preset) return;

    // Apply all settings from preset
    setCellStates(prev => prev.map((cell, i) => ({
      ...cell,
      period: preset.cells[i]?.period ?? DEFAULT_PERIOD,
      mode: (preset.cells[i]?.mode ?? "sweep") as CellMode,
      metronomeSound: (preset.cells[i]?.metronomeSound ?? "click") as MetronomeSoundType,
      tripletMode: preset.cells[i]?.tripletMode ?? false,
    })));
    setInputValues(preset.cells.map(c => c.period.toFixed(2)));
    setSweepColor(preset.sweepColor || "#ff6a00");
    setBgColor(preset.bgColor);
    setUiColor(preset.uiColor);
    setPendulumLeftFreq(preset.pendulumLeftFreq);
    setPendulumRightFreq(preset.pendulumRightFreq);
    setPendulumLeftInput(preset.pendulumLeftFreq.toString());
    setPendulumRightInput(preset.pendulumRightFreq.toString());
    setPendulumWaveformState(preset.pendulumWaveform as PendulumWaveform);
    setPendulumWaveform(preset.pendulumWaveform as PendulumWaveform);
    
    // Auto-enable audio if preset has metronome or pendulum cells
    const hasAudioMode = preset.cells.some(c => c.mode === "metronome" || c.mode === "pendulum");
    if (hasAudioMode || preset.audioEnabled) {
      setAudioEnabled(true);
      if (!audioInitRef.current) {
        initAudioModule();
        audioInitRef.current = true;
      }
    }
    
    setSelectedPresetId(presetId);
    setPresetName(preset.name);
    toast({ title: `Loaded "${preset.name}"` });
  };

  const handleSavePreset = () => {
    if (!presetName.trim()) {
      toast({ title: "Enter a preset name", variant: "destructive" });
      return;
    }

    const presetData = {
      name: presetName.trim(),
      cells: cellStates.map(c => ({
        period: c.period,
        mode: c.mode as CellMode,
        metronomeSound: c.metronomeSound,
        tripletMode: c.tripletMode,
      })),
      sweepColor,
      bgColor,
      uiColor,
      pendulumLeftFreq,
      pendulumRightFreq,
      pendulumWaveform,
      audioEnabled,
    };

    const result = savePreset(presetData);
    if (result.success && result.preset) {
      setPresets(getAllPresets());
      setSelectedPresetId(result.preset.id);
      toast({ title: `Saved "${presetName}"` });
    } else {
      toast({ title: result.error || "Failed to save", variant: "destructive" });
    }
  };

  const handleDeletePreset = () => {
    if (!selectedPresetId) return;
    
    const preset = getPresetById(selectedPresetId);
    if (!preset) return;
    
    if (selectedPresetId.startsWith("default-")) {
      toast({ title: "Cannot delete default presets", variant: "destructive" });
      return;
    }

    const result = deletePreset(selectedPresetId);
    if (result.success) {
      setPresets(getAllPresets());
      setSelectedPresetId("");
      setPresetName("");
      toast({ title: `Deleted "${preset.name}"` });
    } else {
      toast({ title: result.error || "Failed to delete", variant: "destructive" });
    }
  };

  const handleRandomize = () => {
    const min = Math.max(MIN_PERIOD, randMin);
    const max = Math.max(min, Math.min(MAX_PERIOD, randMax));
    const randomPeriods = Array.from({ length: 16 }, () => 
      Math.round((Math.random() * (max - min) + min) * 100) / 100
    );
    setCellStates(prev => prev.map((cell, i) => ({
      ...cell,
      period: randomPeriods[i],
    })));
    setInputValues(randomPeriods.map(p => p.toFixed(2)));
    setSelectedPresetId("");
    toast({ title: `Randomized all periods (${min}–${max}s)` });
  };

  const handleRandomizeCycle = () => {
    // Cycles between three distinct random ranges:
    // 1. Current user range
    // 2. Ultra-fast (0.01-0.2)
    // 3. Slow (2.0-10.0)
    
    let min, max, label;
    if (randMin === 0.01 && randMax === 0.2) {
      // Move to Slow
      min = 2.0; max = 10.0; label = "Slow";
    } else if (randMin === 2.0 && randMax === 10.0) {
      // Move to Default/User
      min = 0.01; max = 1.5; label = "Default";
    } else {
      // Move to Ultra-fast
      min = 0.01; max = 0.2; label = "Ultra-fast";
    }
    
    setRandMin(min);
    setRandMax(max);
    
    const randomPeriods = Array.from({ length: 16 }, () => 
      Math.round((Math.random() * (max - min) + min) * 100) / 100
    );
    setCellStates(prev => prev.map((cell, i) => ({
      ...cell,
      period: randomPeriods[i],
    })));
    setInputValues(randomPeriods.map(p => p.toFixed(2)));
    setSelectedPresetId("");
    toast({ title: `Randomized (${label}: ${min}–${max}s)` });
  };

  return (
    <div 
      className="fixed inset-0 z-50 overflow-auto"
      style={{ backgroundColor: bgColor, color: uiColor }}
    >
      <div className="max-w-[1100px] mx-auto p-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-lg font-semibold tracking-wide">4×4 Sweep Grid</h1>
          <Button
            size="icon"
            variant="ghost"
            onClick={onClose}
            data-testid="button-close-sweeps"
            style={{ color: uiColor }}
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
        <p className="text-xs mb-3" style={{ color: "#9aa" }}>
          Per-cell period and mode with global colors and master mode override. Neon orange by default.
        </p>

        {/* Preset Toolbar */}
        <section 
          className="flex flex-wrap gap-2 items-center border rounded-lg p-2 mb-3"
          style={{ borderColor: "#333", backgroundColor: "#121212" }}
        >
          <span className="text-xs font-medium" style={{ color: "#888" }}>Presets:</span>
          <select
            value={selectedPresetId}
            onChange={(e) => {
              const id = e.target.value;
              if (id) loadPreset(id);
            }}
            className="px-2 py-1 rounded text-xs border bg-transparent cursor-pointer"
            style={{ 
              borderColor: "#444", 
              backgroundColor: "#222",
              color: uiColor,
              minWidth: "120px"
            }}
            data-testid="select-preset"
          >
            <option value="" style={{ backgroundColor: "#222", color: uiColor }}>
              -- Select --
            </option>
            {presets.map((p) => (
              <option key={p.id} value={p.id} style={{ backgroundColor: "#222", color: uiColor }}>
                {p.id.startsWith("default-") ? `⭐ ${p.name}` : p.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name..."
            className="px-2 py-1 rounded text-xs border bg-transparent"
            style={{ 
              borderColor: "#444", 
              backgroundColor: "#222",
              color: uiColor,
              width: "120px"
            }}
            data-testid="input-preset-name"
          />
          <button
            onClick={handleSavePreset}
            className="px-2 py-1 rounded text-xs font-medium border flex items-center gap-1"
            style={{ 
              borderColor: "#4a4", 
              backgroundColor: "#1a3a1a",
              color: uiColor 
            }}
            title="Save current settings as preset"
            data-testid="button-save-preset"
          >
            <Save className="w-3 h-3" />
            Save
          </button>
          <button
            onClick={handleDeletePreset}
            disabled={!selectedPresetId || selectedPresetId.startsWith("default-")}
            className="px-2 py-1 rounded text-xs font-medium border flex items-center gap-1 disabled:opacity-40"
            style={{ 
              borderColor: "#a44", 
              backgroundColor: "#3a1a1a",
              color: uiColor 
            }}
            title="Delete selected preset"
            data-testid="button-delete-preset"
          >
            <Trash2 className="w-3 h-3" />
            Delete
          </button>
          <button
            onClick={handleRandomize}
            className="px-2 py-1 rounded text-xs font-medium border flex items-center gap-1"
            style={{ 
              borderColor: "#a4a", 
              backgroundColor: "#2a1a2a",
              color: uiColor 
            }}
            title="Randomize with Custom Range"
            data-testid="button-randomize"
          >
            <Shuffle className="w-3 h-3" />
            Rand
          </button>
          <button
            onClick={handleRandomizeCycle}
            className="px-2 py-1 rounded text-xs font-medium border flex items-center gap-1"
            style={{ 
              borderColor: "#a4a", 
              backgroundColor: "#2a1a2a",
              color: uiColor 
            }}
            title="Cycle between Preset Random Ranges"
            data-testid="button-randomize-cycle"
          >
            <RotateCcw className="w-3 h-3" />
            Rand+
          </button>
          <div className="flex items-center gap-1 border-l pl-2 ml-1" style={{ borderColor: "#333" }}>
            <span className="text-[10px] text-[#666] uppercase">Range:</span>
            <input 
              type="number" 
              value={randMin}
              onChange={(e) => setRandMin(parseFloat(e.target.value) || 0.01)}
              className="w-10 bg-[#000] border border-[#333] rounded px-1 py-0.5 text-[10px]"
              step="0.01"
              style={{ color: uiColor }}
            />
            <span className="text-[10px] text-[#666]">-</span>
            <input 
              type="number" 
              value={randMax}
              onChange={(e) => setRandMax(parseFloat(e.target.value) || 1.5)}
              className="w-10 bg-[#000] border border-[#333] rounded px-1 py-0.5 text-[10px]"
              step="0.01"
              style={{ color: uiColor }}
            />
          </div>
        </section>

        {/* Global Controls */}
        <section 
          className="grid grid-cols-1 md:grid-cols-2 gap-3 border rounded-lg p-3 mb-4"
          style={{ borderColor: "#333", backgroundColor: "#121212" }}
        >
          <div className="flex flex-wrap gap-3 items-center">
            <label className="flex gap-2 items-center text-sm">
              <span>Sweep color</span>
              <input
                type="color"
                value={sweepColor}
                onChange={(e) => setSweepColor(e.target.value)}
                className="w-10 h-6 border-none bg-transparent cursor-pointer"
                data-testid="input-sweep-color"
              />
            </label>
            <label className="flex gap-2 items-center text-sm">
              <span>Background</span>
              <input
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-10 h-6 border-none bg-transparent cursor-pointer"
                data-testid="input-bg-color"
              />
            </label>
            <label className="flex gap-2 items-center text-sm">
              <span>All else (UI)</span>
              <input
                type="color"
                value={uiColor}
                onChange={(e) => setUiColor(e.target.value)}
                className="w-10 h-6 border-none bg-transparent cursor-pointer"
                data-testid="input-ui-color"
              />
            </label>
            <button
              onClick={setAllToDefault}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border"
              style={{ 
                borderColor: "#444", 
                backgroundColor: "#222",
                color: uiColor 
              }}
              data-testid="button-set-all-default"
            >
              Set All to {DEFAULT_PERIOD}s
            </button>
            <button
              onClick={handleEnableAudio}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border"
              style={{ 
                borderColor: audioEnabled ? "#4a4" : "#444", 
                backgroundColor: audioEnabled ? "#1a3a1a" : "#222",
                color: uiColor 
              }}
              data-testid="button-toggle-audio"
            >
              {audioEnabled ? "🔊 Audio ON" : "🔇 Audio OFF"}
            </button>
            <select
              value={soundType}
              onChange={(e) => setAllMetronomeSounds(e.target.value as MetronomeSoundType)}
              className="px-2 py-1.5 rounded-lg text-xs font-medium border bg-transparent cursor-pointer"
              style={{ 
                borderColor: "#444", 
                backgroundColor: "#222",
                color: uiColor 
              }}
              title="Set all cells to this sound"
              data-testid="select-sound-type"
            >
              {(Object.keys(METRONOME_SOUND_LABELS) as MetronomeSoundType[]).map((key) => (
                <option key={key} value={key} style={{ backgroundColor: "#222", color: uiColor }}>
                  {METRONOME_SOUND_LABELS[key]}
                </option>
              ))}
            </select>
            <label className="flex gap-1 items-center text-sm">
              <span>L Hz:</span>
              <input
                type="text"
                inputMode="decimal"
                value={pendulumLeftInput}
                onChange={(e) => setPendulumLeftInput(e.target.value)}
                onBlur={handleLeftFreqCommit}
                onKeyDown={(e) => e.key === "Enter" && handleLeftFreqCommit()}
                className="w-14 px-1 py-1 rounded border text-center text-sm font-mono"
                style={{ 
                  borderColor: "#444", 
                  backgroundColor: "#222",
                  color: uiColor 
                }}
                data-testid="input-pendulum-left-freq"
              />
            </label>
            <label className="flex gap-1 items-center text-sm">
              <span>R Hz:</span>
              <input
                type="text"
                inputMode="decimal"
                value={pendulumRightInput}
                onChange={(e) => setPendulumRightInput(e.target.value)}
                onBlur={handleRightFreqCommit}
                onKeyDown={(e) => e.key === "Enter" && handleRightFreqCommit()}
                className="w-14 px-1 py-1 rounded border text-center text-sm font-mono"
                style={{ 
                  borderColor: "#444", 
                  backgroundColor: "#222",
                  color: uiColor 
                }}
                data-testid="input-pendulum-right-freq"
              />
            </label>
            <select
              value={pendulumWaveform}
              onChange={(e) => setPendulumWaveformState(e.target.value as PendulumWaveform)}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border bg-transparent cursor-pointer"
              style={{ 
                borderColor: "#444", 
                backgroundColor: "#222",
                color: uiColor 
              }}
              data-testid="select-pendulum-waveform"
            >
              {(Object.keys(PENDULUM_WAVEFORM_LABELS) as PendulumWaveform[]).map((key) => (
                <option key={key} value={key} style={{ backgroundColor: "#222", color: uiColor }}>
                  {PENDULUM_WAVEFORM_LABELS[key]}
                </option>
              ))}
            </select>
          </div>
          
          {/* Echo Effect Controls */}
          <div className="flex gap-3 items-center flex-wrap border-t border-gray-700 pt-3">
            <button
              onClick={handleEchoToggle}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border"
              style={{ 
                borderColor: echoOn ? "#48f" : "#444", 
                backgroundColor: echoOn ? "#1a2a4a" : "#222",
                color: uiColor 
              }}
              data-testid="button-toggle-echo"
            >
              {echoOn ? "🔉 Echo ON" : "🔇 Echo OFF"}
            </button>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: echoOn ? 1 : 0.5 }}>
              <span>Delay:</span>
              <Slider
                value={[echoDelayTime]}
                onValueChange={handleEchoDelayChange}
                min={0.05}
                max={1.0}
                step={0.01}
                disabled={!echoOn}
                className="w-20"
                data-testid="slider-echo-delay"
              />
              <span className="font-mono text-xs w-10">{echoDelayTime.toFixed(2)}s</span>
            </label>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: echoOn ? 1 : 0.5 }}>
              <span>Feedback:</span>
              <Slider
                value={[echoFeedback]}
                onValueChange={handleEchoFeedbackChange}
                min={0}
                max={0.9}
                step={0.01}
                disabled={!echoOn}
                className="w-20"
                data-testid="slider-echo-feedback"
              />
              <span className="font-mono text-xs w-8">{Math.round(echoFeedback * 100)}%</span>
            </label>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: echoOn ? 1 : 0.5 }}>
              <span>Wet/Dry:</span>
              <Slider
                value={[echoWetDry]}
                onValueChange={handleEchoWetDryChange}
                min={0}
                max={1}
                step={0.01}
                disabled={!echoOn}
                className="w-20"
                data-testid="slider-echo-wetdry"
              />
              <span className="font-mono text-xs w-8">{Math.round(echoWetDry * 100)}%</span>
            </label>
          </div>
          
          {/* Noise Filter Controls */}
          <div className="flex gap-3 items-center flex-wrap">
            <button
              onClick={handleNoiseToggle}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border"
              style={{ 
                borderColor: noiseOn ? "#a4f" : "#444", 
                backgroundColor: noiseOn ? "#2a1a4a" : "#222",
                color: uiColor 
              }}
              data-testid="button-toggle-noise"
            >
              {noiseOn ? "📻 Noise ON" : "🔇 Noise OFF"}
            </button>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: noiseOn ? 1 : 0.5 }}>
              <span>Filter:</span>
              <select
                value={noiseFilterType}
                onChange={(e) => handleNoiseFilterTypeChange(e.target.value)}
                disabled={!noiseOn}
                className="px-2 py-1 rounded border text-xs bg-transparent cursor-pointer"
                style={{ 
                  borderColor: "#444", 
                  backgroundColor: "#222",
                  color: uiColor 
                }}
                data-testid="select-noise-filter-type"
              >
                {Object.entries(FILTER_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key} style={{ backgroundColor: "#222", color: uiColor }}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: noiseOn ? 1 : 0.5 }}>
              <span>Freq:</span>
              <Slider
                value={[noiseFrequency]}
                onValueChange={handleNoiseFrequencyChange}
                min={20}
                max={20000}
                step={10}
                disabled={!noiseOn}
                className="w-20"
                data-testid="slider-noise-frequency"
              />
              <span className="font-mono text-xs w-14">{noiseFrequency}Hz</span>
            </label>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: noiseOn ? 1 : 0.5 }}>
              <span>Q:</span>
              <Slider
                value={[noiseQ]}
                onValueChange={handleNoiseQChange}
                min={0.1}
                max={20}
                step={0.1}
                disabled={!noiseOn}
                className="w-16"
                data-testid="slider-noise-q"
              />
              <span className="font-mono text-xs w-8">{noiseQ.toFixed(1)}</span>
            </label>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: noiseOn ? 1 : 0.5 }}>
              <span>Level:</span>
              <Slider
                value={[noiseLevel]}
                onValueChange={handleNoiseLevelChange}
                min={0}
                max={1}
                step={0.01}
                disabled={!noiseOn}
                className="w-16"
                data-testid="slider-noise-level"
              />
              <span className="font-mono text-xs w-8">{Math.round(noiseLevel * 100)}%</span>
            </label>
          </div>
          
          {/* Grain (Bit Crusher) Controls */}
          <div className="flex gap-3 items-center flex-wrap">
            <button
              onClick={handleGrainToggle}
              className="px-3 py-1.5 rounded-lg text-sm font-medium border"
              style={{ 
                borderColor: grainOn ? "#f84" : "#444", 
                backgroundColor: grainOn ? "#3a2a1a" : "#222",
                color: uiColor 
              }}
              data-testid="button-toggle-grain"
            >
              {grainOn ? "🎮 Grain ON" : "🔊 Grain OFF"}
            </button>
            <label className="flex gap-2 items-center text-sm" style={{ opacity: grainOn ? 1 : 0.5 }}>
              <span>Amount:</span>
              <Slider
                value={[grainValue]}
                onValueChange={handleGrainAmountChange}
                min={0}
                max={1}
                step={0.01}
                disabled={!grainOn}
                className="w-24"
                data-testid="slider-grain-amount"
              />
              <span className="font-mono text-xs w-8">{Math.round(grainValue * 100)}%</span>
            </label>
            <span className="text-xs" style={{ color: "#888" }}>
              (Lo-fi bit crusher - affects all sounds)
            </span>
          </div>
          
          <div>
            <div className="flex gap-3 items-center flex-wrap">
              <strong className="text-sm">Set all:</strong>
              {([["sweep", "sweep"], ["metronome", "metro"], ["pendulum", "pend"]] as const).map(([mode, label]) => (
                <label key={mode} className="flex gap-1 items-center text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="masterMode"
                    value={mode}
                    checked={masterMode === mode}
                    onChange={() => setAllModes(mode)}
                    data-testid={`radio-master-${mode}`}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="text-xs mt-1" style={{ color: "#a8a" }}>
              Sets all cells to the chosen mode. Each cell can be changed individually below.
            </p>
          </div>
        </section>

        {/* Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {cellStates.map((state, i) => (
            <div
              key={i}
              className="border rounded-lg p-3 flex flex-col gap-2"
              style={{ borderColor: "#333", backgroundColor: "#121212" }}
              data-testid={`cell-${i}`}
            >
              <div className="flex justify-center items-center">
                <canvas
                  ref={(el) => { canvasRefs.current[i] = el; }}
                  className="w-[150px] h-[150px]"
                  style={{ background: "transparent" }}
                />
              </div>
              <div className="flex flex-col gap-2 w-full">
                <div className="flex items-center gap-1">
                  <div className="flex flex-col">
                    <button
                      onClick={() => updateCellPeriod(i, state.period + 0.1)}
                      className="px-1 py-0.5 rounded border text-xs"
                      style={{ borderColor: "#444", backgroundColor: "#222", color: uiColor }}
                      data-testid={`button-period-up-${i}`}
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => updateCellPeriod(i, state.period - 0.1)}
                      className="px-1 py-0.5 rounded border text-xs"
                      style={{ borderColor: "#444", backgroundColor: "#222", color: uiColor }}
                      data-testid={`button-period-down-${i}`}
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="seconds"
                    value={inputValues[i]}
                    onChange={(e) => handleInputChange(i, e.target.value)}
                    onBlur={() => handleInputCommit(i)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleInputCommit(i);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="flex-1 px-2 py-1.5 rounded-lg border text-sm text-center"
                    style={{ 
                      borderColor: "#333", 
                      backgroundColor: "#151515", 
                      color: uiColor 
                    }}
                    data-testid={`input-period-${i}`}
                  />
                  <div className="flex flex-col">
                    <button
                      onClick={() => updateCellPeriod(i, state.period + 0.1)}
                      className="px-1 py-0.5 rounded border text-xs"
                      style={{ borderColor: "#444", backgroundColor: "#222", color: uiColor }}
                      data-testid={`button-period-up2-${i}`}
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => updateCellPeriod(i, state.period - 0.1)}
                      className="px-1 py-0.5 rounded border text-xs"
                      style={{ borderColor: "#444", backgroundColor: "#222", color: uiColor }}
                      data-testid={`button-period-down2-${i}`}
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <Slider
                  value={[state.period]}
                  min={MIN_PERIOD}
                  max={MAX_PERIOD}
                  step={0.01}
                  onValueChange={([v]) => updateCellPeriod(i, v, false)}
                  onValueCommit={([v]) => updateCellPeriod(i, v, true)}
                  className="w-full"
                  data-testid={`slider-period-${i}`}
                />
                <div className="flex gap-2 justify-center items-center flex-wrap">
                  {([["sweep", "sweep"], ["metronome", "metro"], ["pendulum", "pend"]] as const).map(([m, label]) => (
                    <label 
                      key={m} 
                      className="flex gap-1 items-center text-xs cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={`mode${i}`}
                        value={m}
                        checked={state.mode === m}
                        onChange={() => updateCellMode(i, m)}
                        data-testid={`radio-cell-${i}-${m}`}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                  <select
                    value={state.metronomeSound}
                    onChange={(e) => updateCellMetronomeSound(i, e.target.value as MetronomeSoundType)}
                    className="px-1 py-0.5 rounded text-xs border bg-transparent cursor-pointer"
                    style={{ 
                      borderColor: "#444", 
                      backgroundColor: "#222",
                      color: uiColor,
                      maxWidth: "70px"
                    }}
                    title="Metronome sound for this cell"
                    data-testid={`select-sound-${i}`}
                  >
                    {(Object.keys(METRONOME_SOUND_LABELS) as MetronomeSoundType[]).map((key) => (
                      <option key={key} value={key} style={{ backgroundColor: "#222", color: uiColor }}>
                        {METRONOME_SOUND_LABELS[key]}
                      </option>
                    ))}
                  </select>
                  <label 
                    className="flex gap-1 items-center text-xs cursor-pointer"
                    style={{ 
                      opacity: state.mode === "metronome" ? 1 : 0.4
                    }}
                    title="Add center beat (3 beats per cycle instead of 2)"
                  >
                    <input
                      type="checkbox"
                      checked={state.tripletMode}
                      onChange={(e) => updateCellTripletMode(i, e.target.checked)}
                      disabled={state.mode !== "metronome"}
                      data-testid={`checkbox-triplet-${i}`}
                    />
                    <span>3RD</span>
                  </label>
                </div>
              </div>
            </div>
          ))}
        </section>

        <footer className="mt-3 text-xs" style={{ color: "#8a8a8a" }}>
          Tip: slider range is 0.01 seconds to 11 minutes (660 seconds) per full cycle. Text and slider stay in sync.
        </footer>
      </div>
    </div>
  );
}
