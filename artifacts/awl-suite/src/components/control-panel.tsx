import { useState, useEffect, useRef } from "react";
import { Link } from "wouter";
import { X, Shuffle, Save, Trash2, Download, Pause, Play, Square, Circle, Triangle, Hexagon, Wind, Zap, Heart, Waves, PenTool, GitBranch, Dna, Radio, Type, Thermometer, Search, Plus, Home as HomeIcon, RotateCw, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { TipModal } from "@/components/tip-modal";
import { ThermalModal } from "@/components/thermal-modal";
import { TimeClockMini } from "@/components/time-clock-mini";
import { thermalMonitor } from "@/lib/thermalMonitor";
import { initAudioModule, playClick, playBeep, playToneSweep, isPlaying as isAudioPlaying, setStereoMode, getStereoMode, playRandomBeep, startDrone, stopDrone, isDronePlaying, playMorse, playPulsingTone, playChirp, playBinauralBeats, playStatic, playShortStatic, playSnare, setBeepSongActive, setDroneActive, startTanbura, stopTanbura, isTanburaPlaying, pauseTanbura, resumeTanbura, setTanburaActive, playEDMBass, playKalimba, getBeepSongAbort, setBeepSongAbort } from "@/lib/separateAudioModule";
import { setActiveConstant, type ConstantType } from "@/lib/constantRandom";
import { stopAllAudio } from "@/lib/separateAudioModule";
import type { RaindropConfig, Preset } from "@shared/schema";

interface ControlPanelProps {
  config: RaindropConfig;
  isVisible: boolean;
  onConfigChange: (updates: Partial<RaindropConfig>) => void;
  onReset: () => void;
  onRandomize: () => void;
  onRandomizeMax: () => void;
  onRandomizeRaindropColor: () => void;
  onRandomizeBackgroundColor: () => void;
  onRandomizeBW: () => void;
  onRandomizeDotColor: () => void;
  onRandomizeDensity: () => void;
  onRerandomizePositions: () => void;
  onApplyClumping: () => void;
  onRedrawSeed: () => void;
  onClose: () => void;
  onExport: () => void;
  onExportLightMode: () => void;
  isPaused: boolean;
  onTogglePause: () => void;
  presets: Preset[];
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: Preset) => void;
  onDeletePreset: (id: string) => void;
  isButtonHidden: boolean;
  onToggleButtonHidden: () => void;
  isAudioActive: boolean;
  onAudioActiveChange: (active: boolean) => void;
  thermalWarningsDisabled: boolean;
  onThermalWarningsDisabledChange: (disabled: boolean) => void;
  beepSongEndTimeRef: React.MutableRefObject<number | null>;
  onReloadFromBackup: () => void;
  onMasterPresetSaved?: () => void;
  onConstantFlash?: (name: string, desc: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  snapshotFrequencyMinutes?: number; // 0 = every change, 1-10 = minutes
  onSnapshotFrequencyChange?: (minutes: number) => void;
  snapshotMemoryHours?: number;
  onSnapshotMemoryChange?: (hours: number) => void;
  snapshotStorageWarning?: string;
  onAdjustingPostEffectsChange?: (isAdjusting: boolean) => void;
  fastParticleShape?: string;
  onFastParticleShapeChange?: (shape: string) => void;
  customCharacters?: string;
  onCustomCharactersChange?: (chars: string) => void;
  onShowCustomCharModal?: () => void;
  enableFastParticleFill?: boolean;
  onEnableFastParticleFillChange?: (enabled: boolean) => void;
  onRedrawCanvas?: () => void;
  onImportImage?: () => void;
  showRain?: boolean;
  onToggleRain?: () => void;
}

export function ControlPanel({
  config,
  isVisible,
  onConfigChange,
  onReset,
  onRandomize,
  onRandomizeMax,
  onRandomizeRaindropColor,
  onRandomizeBackgroundColor,
  onRandomizeBW,
  onRandomizeDotColor,
  onRandomizeDensity,
  onRerandomizePositions,
  onApplyClumping,
  onRedrawSeed,
  onClose,
  onExport,
  onExportLightMode,
  isPaused,
  onTogglePause,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  isButtonHidden,
  onToggleButtonHidden,
  isAudioActive,
  onAudioActiveChange,
  onReloadFromBackup,
  thermalWarningsDisabled,
  onThermalWarningsDisabledChange,
  beepSongEndTimeRef,
  onMasterPresetSaved,
  onConstantFlash,
  onUndo,
  onRedo,
  snapshotFrequencyMinutes = 0, // 0 = every change (default)
  onSnapshotFrequencyChange,
  snapshotMemoryHours = 24,
  onSnapshotMemoryChange,
  snapshotStorageWarning,
  onAdjustingPostEffectsChange,
  fastParticleShape,
  onFastParticleShapeChange,
  customCharacters,
  onCustomCharactersChange,
  onShowCustomCharModal,
  enableFastParticleFill,
  onEnableFastParticleFillChange,
  onRedrawCanvas,
  onImportImage,
  showRain,
  onToggleRain,
}: ControlPanelProps) {
  // Load audio settings from localStorage or use defaults
  const loadAudioSettings = () => {
    const saved = localStorage.getItem('audioSettings');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  };

  const savedSettings = loadAudioSettings();

  const [presetName, setPresetName] = useState("");
  const [showTipModal, setShowTipModal] = useState(false);
  const [showStorageWarning, setShowStorageWarning] = useState(!!snapshotStorageWarning);
  const [showThermalModal, setShowThermalModal] = useState(false);
  const [showThrottleScreen, setShowThrottleScreen] = useState(false);
  const [showMasterPresetModal, setShowMasterPresetModal] = useState(false);
  const [masterPresetName, setMasterPresetName] = useState("");
  const [showSnapshotWarning, setShowSnapshotWarning] = useState(false);
  const [snapshotWarningType, setSnapshotWarningType] = useState<'frequency' | 'memory'>('frequency');
  const [pendingSnapshotValue, setPendingSnapshotValue] = useState(0);
  const [densityInputValue, setDensityInputValue] = useState(config.density.toString());
  const [outlineWidthInputValue, setOutlineWidthInputValue] = useState(config.outlineWidth.toString());
  const [rotationInputValue, setRotationInputValue] = useState(config.rotation.toString());
  const [thermalLevel, setThermalLevel] = useState<'cool' | 'warm' | 'hot'>('cool');
  const [hotDuration, setHotDuration] = useState(0);
  const [stereoEnabled, setStereoEnabled] = useState(savedSettings?.stereoEnabled ?? true);
  const [octaveRange, setOctaveRange] = useState(savedSettings?.octaveRange ?? 3.14);
  const [octaveInputDisplay, setOctaveInputDisplay] = useState((savedSettings?.octaveRange ?? 3.14).toString());
  const [randomVolume, setRandomVolume] = useState(savedSettings?.randomVolume ?? 100);
  const ditherDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const noiseDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const [isAdjustingPostEffects, setIsAdjustingPostEffects] = useState(false);
  const [stereoVolume, setStereoVolume] = useState(savedSettings?.stereoVolume ?? 100);
  const [stereoPlacement, setStereoPlacement] = useState(savedSettings?.stereoPlacement ?? 50);
  const [randomStereoPlacement, setRandomStereoPlacement] = useState(savedSettings?.randomStereoPlacement ?? 50);
  const [wideStereo, setWideStereo] = useState(savedSettings?.wideStereo ?? 100);
  const [minBeepLength, setMinBeepLength] = useState(savedSettings?.minBeepLength ?? 0.01);
  const [maxBeepLength, setMaxBeepLength] = useState(savedSettings?.maxBeepLength ?? 3);
  const [maxBeepLengthInput, setMaxBeepLengthInput] = useState((savedSettings?.maxBeepLength ?? 3).toString());
  const [beepSongLength, setBeepSongLength] = useState(savedSettings?.beepSongLength ?? 180);
  const [beepSongPlaying, setBeepSongPlaying] = useState(false);
  const [dronePlaying, setDronePlaying] = useState(false);
  const [droneFrequency, setDroneFrequency] = useState(savedSettings?.droneFrequency ?? 208);
  const [tanburaPlaying, setTanburaPlaying] = useState(false);
  const [tanburaFrequency, setTanburaFrequency] = useState(savedSettings?.tanburaFrequency ?? 82);
  const [restOnSabbath, setRestOnSabbath] = useState(savedSettings?.restOnSabbath ?? 1);
  const [intervalsBetweenRests, setIntervalsBetweenRests] = useState(savedSettings?.intervalsBetweenRests ?? 30);
  const [soundTypes, setSoundTypes] = useState(savedSettings?.soundTypes ?? {
    beeps: true,
    clicks: false,
    morse: false,
    sweeps: false,
    binauralBeats: false,
    pulsingTones: false,
    chirps: false,
    static: false,
    shortStatic: false,
    snare: false,
    edmBass: false,
    kalimba: false,
  });
  const [constantMode, setConstantMode] = useState<ConstantType | 'random'>(savedSettings?.constantMode ?? 'random');
  const [constantMode2, setConstantMode2] = useState<ConstantType | 'random'>(savedSettings?.constantMode2 ?? 'random');
  const [constantMode3, setConstantMode3] = useState<ConstantType | 'random'>(savedSettings?.constantMode3 ?? 'random');
  const [constantVolume1, setConstantVolume1] = useState(savedSettings?.constantVolume1 ?? 50);
  const [constantVolume2, setConstantVolume2] = useState(savedSettings?.constantVolume2 ?? 50);
  const [constantVolume3, setConstantVolume3] = useState(savedSettings?.constantVolume3 ?? 50);
  const [octaveRange1, setOctaveRange1] = useState(savedSettings?.octaveRange1 ?? 2);
  const [octaveRange2, setOctaveRange2] = useState(savedSettings?.octaveRange2 ?? 3);
  const [octaveRange3, setOctaveRange3] = useState(savedSettings?.octaveRange3 ?? 1.5);
  const [layer1StereoPosition, setLayer1StereoPosition] = useState(savedSettings?.layer1StereoPosition ?? 30);
  const [layer2StereoPosition, setLayer2StereoPosition] = useState(savedSettings?.layer2StereoPosition ?? 70);
  const [layer3StereoPosition, setLayer3StereoPosition] = useState(savedSettings?.layer3StereoPosition ?? 50);
  const beepSongAbortRef = useRef(false);
  const nextRestTimeRef = useRef(0);
  const throttledRef = useRef(false);
  const tanburaVolumeRef = useRef(0.3);
  const panelCloseTimeRef = useRef<number | null>(null);
  const { toast } = useToast();

  // Save audio settings to localStorage whenever they change
  useEffect(() => {
    const audioSettings = {
      stereoEnabled,
      octaveRange,
      randomVolume,
      stereoVolume,
      stereoPlacement,
      randomStereoPlacement,
      wideStereo,
      minBeepLength,
      maxBeepLength,
      beepSongLength,
      droneFrequency,
      tanburaFrequency,
      restOnSabbath,
      intervalsBetweenRests,
      soundTypes,
      constantMode,
      constantMode2,
      constantMode3,
      constantVolume1,
      constantVolume2,
      constantVolume3,
      octaveRange1,
      octaveRange2,
      octaveRange3,
      layer1StereoPosition,
      layer2StereoPosition,
      layer3StereoPosition,
    };
    localStorage.setItem('audioSettings', JSON.stringify(audioSettings));
  }, [stereoEnabled, octaveRange, randomVolume, stereoVolume, stereoPlacement, randomStereoPlacement, wideStereo, minBeepLength, maxBeepLength, beepSongLength, droneFrequency, tanburaFrequency, restOnSabbath, intervalsBetweenRests, soundTypes, constantMode, constantMode2, constantMode3, constantVolume1, constantVolume2, constantVolume3, octaveRange1, octaveRange2, octaveRange3, layer1StereoPosition, layer2StereoPosition, layer3StereoPosition]);

  // Update active constant when mode changes (uses constantMode for primary)
  useEffect(() => {
    if (constantMode === 'random') {
      setActiveConstant(null);
    } else {
      setActiveConstant(constantMode);
    }
  }, [constantMode]);

  const playBeepSong = async () => {
    if (beepSongPlaying) {
      beepSongAbortRef.current = true;
      setBeepSongPlaying(false);
      setBeepSongActive(false);
      return;
    }

    // Ensure stereo is enabled for proper layer positioning
    if (!stereoEnabled) {
      setStereoEnabled(true);
      setStereoMode(true);
    }

    setBeepSongPlaying(true);
    setBeepSongActive(true);
    beepSongAbortRef.current = false;
    const startTime = Date.now();
    const endTime = startTime + (beepSongLength * 1000);
    beepSongEndTimeRef.current = endTime;
    
    // Initialize next rest time - random interval between 1s and intervalsBetweenRests
    const minRestInterval = 1000; // 1 second in ms
    const maxRestInterval = intervalsBetweenRests * 1000; // in ms
    nextRestTimeRef.current = startTime + minRestInterval + Math.random() * (maxRestInterval - minRestInterval);

    const playNextBeep = async () => {
      if (beepSongAbortRef.current || getBeepSongAbort() || Date.now() >= endTime) {
        setBeepSongPlaying(false);
        setBeepSongActive(false);
        setBeepSongAbort(false); // Reset global abort flag
        // Stop Tanbura when beep song ends
        if (tanburaPlaying) {
          stopTanbura();
          setTanburaPlaying(false);
          setTanburaActive(false);
        }
        return;
      }

      const currentTime = Date.now();
      
      // Check if it's time for a rest
      if (currentTime >= nextRestTimeRef.current) {
        // Calculate rest duration - random between 0.1 and restOnSabbath
        const restDuration = 0.1 + Math.random() * (restOnSabbath - 0.1);
        const restDurationMs = restDuration * 1000;
        
        // Pause Tanbura during rest if it's playing
        if (tanburaPlaying) {
          pauseTanbura();
        }
        
        // Schedule next beep after the rest
        const nextRestInterval = minRestInterval + Math.random() * (maxRestInterval - minRestInterval);
        nextRestTimeRef.current = currentTime + restDurationMs + nextRestInterval;
        
        // Wait for the rest to complete, then resume Tanbura
        setTimeout(() => {
          if (tanburaPlaying) {
            resumeTanbura(0.3);
          }
          playNextBeep();
        }, restDurationMs);
        return;
      }

      const placement = 50 + (Math.random() - 0.5) * stereoVolume;
      const beepLen = minBeepLength + Math.random() * (maxBeepLength - minBeepLength);
      
      // Pick random sound type from enabled types
      const enabledSounds = Object.keys(soundTypes).filter(key => soundTypes[key as keyof typeof soundTypes]);
      if (enabledSounds.length > 0) {
        const randomSound = enabledSounds[Math.floor(Math.random() * enabledSounds.length)];
        
        switch (randomSound) {
          case 'beeps': {
            // Skip if all layers are muted
            if (constantVolume1 === 0 && constantVolume2 === 0 && constantVolume3 === 0) {
              break;
            }
            
            // Play primary constant
            if (constantVolume1 > 0) {
              const vol1 = (constantVolume1 / 100) * randomVolume;
              setActiveConstant(constantMode === 'random' ? null : constantMode);
              await playRandomBeep(0.5, octaveRange1, vol1, layer1StereoPosition, beepLen, wideStereo);
            }
            
            // Play secondary constant (if enabled) in different octave
            if (constantVolume2 > 0 && constantMode2 !== 'random') {
              const vol2 = (constantVolume2 / 100) * randomVolume;
              setActiveConstant(constantMode2);
              await playRandomBeep(0.5, octaveRange2, vol2, layer2StereoPosition, beepLen, wideStereo);
            }
            
            // Play tertiary constant (if enabled) in different octave
            if (constantVolume3 > 0 && constantMode3 !== 'random') {
              const vol3 = (constantVolume3 / 100) * randomVolume;
              setActiveConstant(constantMode3);
              await playRandomBeep(0.5, octaveRange3, vol3, layer3StereoPosition, beepLen, wideStereo);
            }
            break;
          }
          case 'clicks':
            playClick(randomVolume / 100, octaveRange);
            break;
          case 'morse':
            await playMorse(randomVolume / 100, beepLen, octaveRange);
            break;
          case 'sweeps':
            playToneSweep(220, 880, beepLen, randomVolume / 100);
            break;
          case 'binauralBeats':
            await playBinauralBeats(randomVolume / 100, beepLen, octaveRange);
            break;
          case 'pulsingTones':
            await playPulsingTone(randomVolume / 100, beepLen, octaveRange);
            break;
          case 'chirps':
            playChirp(randomVolume / 100, octaveRange);
            break;
          case 'static':
            await playStatic(randomVolume / 100, beepLen);
            break;
          case 'shortStatic':
            await playShortStatic(randomVolume / 100, placement, octaveRange);
            break;
          case 'snare':
            await playSnare(randomVolume / 100, beepLen, placement, octaveRange);
            break;
          case 'edmBass':
            await playEDMBass(randomVolume / 100, beepLen);
            break;
          case 'kalimba':
            await playKalimba(randomVolume / 100, beepLen, octaveRange);
            break;
        }
      }
      
      const nextDelay = beepLen * 500 + 50;
      setTimeout(playNextBeep, nextDelay);
    };

    playNextBeep();
  };

  // DISABLED: Play system beep - was triggering thermal death spiral
  // const playBeep = () => {
  //   try {
  //     const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  //     const oscillator = audioContext.createOscillator();
  //     const gainNode = audioContext.createGain();
  //     oscillator.connect(gainNode);
  //     gainNode.connect(audioContext.destination);
  //     oscillator.frequency.value = 800;
  //     oscillator.type = 'sine';
  //     gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
  //     gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
  //     oscillator.start(audioContext.currentTime);
  //     oscillator.stop(audioContext.currentTime + 0.2);
  //   } catch (e) {
  //     // Fallback if audio fails
  //   }
  // };

  // Auto-close throttle screen after 1 second
  useEffect(() => {
    if (!showThrottleScreen) return;
    const timer = setTimeout(() => setShowThrottleScreen(false), 1000);
    return () => clearTimeout(timer);
  }, [showThrottleScreen]);

  // THERMAL SYSTEM COMPLETELY DISABLED FOR DEBUGGING
  // useEffect(() => {
  //   const interval = setInterval(() => {
  //     const metrics = thermalMonitor.update();
  //     setThermalLevel(metrics.thermalLevel);
  //     // ... rest of thermal monitoring disabled
  //   }, 500);
  //   return () => clearInterval(interval);
  // }, [onConfigChange, toast, config.thermalThrottleDuration]);

  // Sync density input when config changes
  useEffect(() => {
    setDensityInputValue(config.density.toString());
  }, [config.density]);

  // Sync outline width input when config changes
  useEffect(() => {
    setOutlineWidthInputValue(config.outlineWidth.toString());
  }, [config.outlineWidth]);

  // Sync rotation input when config changes
  useEffect(() => {
    setRotationInputValue(config.rotation.toString());
  }, [config.rotation]);

  // Initialize audio module on mount
  useEffect(() => {
    initAudioModule();
    setStereoMode(true);
  }, []);

  // Auto-close panel DISABLED - panel now stays open until manually closed
  // useEffect(() => {
  //   if (!isVisible) {
  //     // Panel closed, clear the close time
  //     panelCloseTimeRef.current = null;
  //     return;
  //   }
  //   
  //   // Panel just opened - set the close time based on current beepSongLength
  //   if (panelCloseTimeRef.current === null) {
  //     panelCloseTimeRef.current = Date.now() + (beepSongLength * 1000);
  //   }
  //   
  //   const checkCloseTime = setInterval(() => {
  //     if (panelCloseTimeRef.current && Date.now() >= panelCloseTimeRef.current) {
  //       onClose();
  //       panelCloseTimeRef.current = null;
  //     }
  //   }, 100);
  //   
  //   return () => clearInterval(checkCloseTime);
  // }, [isVisible, onClose, beepSongLength]);

  const handleTipClick = () => {
    setShowTipModal(true);
    toast({
      title: "Paypal alabudde@gmail.com",
      description: "gracias",
      duration: 3000,
    });
  };

  const handleSaveAsDefault = () => {
    onSavePreset("Default");
    toast({
      title: "Settings Saved!",
      description: "Your current settings are now the app default.",
      duration: 3000,
    });
  };

  // Check if gradients are available (disabled for very dense scenes to prevent crashes)
  const isGradientAvailable = config.density <= 2000;
  const gradientDisabledReason = !isGradientAvailable 
    ? `Gradient disabled: too many objects (${config.density}) can cause performance issues. Try lowering density below 2000.`
    : null;

  const handleOpenMasterPresetModal = () => {
    setMasterPresetName("");
    setShowMasterPresetModal(true);
  };

  const handleSaveMasterPreset = () => {
    const trimmedName = masterPresetName.trim();
    
    if (!trimmedName) {
      toast({
        title: "Error",
        description: "Please enter a preset name",
        duration: 2000,
      });
      return;
    }
    
    setShowMasterPresetModal(false);
    
    const preset: Preset = {
      id: `preset-master-${Date.now()}`,
      name: trimmedName,
      config,
      createdAt: Date.now(),
    };
    
    fetch("/api/save-master-preset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preset),
    })
      .then((response) => {
        if (response.ok) {
          toast({
            title: "Master Preset Saved!",
            description: `"${trimmedName}" will be bundled when you publish.`,
            duration: 3000,
          });
          if (onMasterPresetSaved) {
            onMasterPresetSaved();
          }
        } else {
          toast({
            title: "Error",
            description: "Failed to save preset",
            duration: 3000,
          });
        }
      })
      .catch((err) => {
        toast({
          title: "Error",
          description: `Error: ${err.message}`,
          duration: 3000,
        });
      });
  };

  const handleSaveClick = () => {
    if (presetName.trim()) {
      onSavePreset(presetName.trim());
      setPresetName("");
    }
  };

  const constantDescriptions: Record<string, { name: string; desc: string }> = {
    random: { name: 'Random', desc: 'Chaotic variation' },
    PI: { name: 'Pi (π)', desc: 'Circular ratio' },
    E: { name: 'Euler (e)', desc: 'Exponential growth' },
    GOLDEN_RATIO: { name: 'Golden (φ)', desc: 'Harmonic proportion' },
    GLAISHER_KINKELIN: { name: 'Glaisher (G)', desc: 'Hypergamma constant' },
    FEIGENBAUM: { name: 'Feigenbaum (δ)', desc: 'Bifurcation cascade' },
    EULER_MASCHERONI: { name: 'Euler-γ', desc: 'Harmonic limit' },
    CATALAN: { name: 'Catalan (C)', desc: 'Combinatorial constant' },
    TAU: { name: 'Tau (τ)', desc: 'Complete cycle' },
    SQRT_2: { name: 'Sqrt(2)', desc: 'Octave ratio' },
    TRIBONACCI: { name: 'Tribonacci', desc: 'Polyrhythmic pattern' },
  };

  const showConstantFlash = (mode: string) => {
    const desc = constantDescriptions[mode as keyof typeof constantDescriptions];
    if (desc && onConstantFlash) {
      onConstantFlash(desc.name, desc.desc);
    }
  };
  return (
    <div
      className={`fixed top-0 right-0 h-screen bg-pink-500 border-l border-pink-600 shadow-2xl transition-transform duration-300 ease-in-out z-50 overflow-hidden select-none ${
        isVisible ? "translate-x-0" : "translate-x-full"
      }`}
      style={{ width: "min(340px, 90vw)" }}
      data-testid="control-panel"
    >
      <div className="h-full flex flex-col p-1 overflow-y-auto pb-4 select-none">
        {/* Compact Header with All Controls */}
        <div className="flex items-center justify-between mb-1 flex-shrink-0 gap-0.5">
          <Link href="/" onClick={stopAllAudio}>
            <Button
              size="icon"
              variant="ghost"
              className="h-5 w-5 flex-shrink-0"
              data-testid="button-home-panel"
              title="Return home & stop all audio (panic button)"
            >
              <HomeIcon className="h-3 w-3" />
            </Button>
          </Link>

          <Button
            size="icon"
            variant="ghost"
            onClick={onClose}
            className="h-5 w-5 flex-shrink-0"
            data-testid="button-close-panel"
          >
            <X className="h-3 w-3" />
          </Button>

          <Button
            onClick={() => setShowThermalModal(true)}
            variant="outline"
            size="icon"
            className={`h-5 w-5 bg-orange-500 text-white border-orange-600 hover:bg-orange-600 flex-shrink-0 ${thermalLevel === 'hot' ? 'animate-pulse-thermal' : ''}`}
            data-testid="button-thermal-readings"
          >
            <Thermometer className="h-3 w-3" />
          </Button>

          <Button
            onClick={() => onThermalWarningsDisabledChange(!thermalWarningsDisabled)}
            variant={thermalWarningsDisabled ? "default" : "outline"}
            size="icon"
            className="h-5 w-5 flex-shrink-0"
            data-testid="button-thermal-warning-off"
          >
            <Zap className="h-3 w-3" />
          </Button>

          <div className="flex-shrink-0 bg-slate-500 rounded p-0.5 scale-75 origin-center" style={{ opacity: 0.7 }}>
            <TimeClockMini isPanelOpen={isAudioActive} panelOpenTimeRef={useRef(null)} />
          </div>

          <Button
            onClick={async () => {
              if (isAudioActive) {
                onAudioActiveChange(false);
              } else {
                await initAudioModule();
                onAudioActiveChange(true);
              }
            }}
            variant={isAudioActive ? "default" : "outline"}
            size="sm"
            className="flex-shrink-0 flex items-center gap-1 px-2 h-6 text-xs"
            data-testid="button-audio-on"
            title="Enable/Disable Audio"
          >
            <Waves className="h-4 w-4" />
            <span className="font-semibold">AUDIO</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={handleTipClick}
            className="h-5 px-1 text-2xs bg-slate-600 text-white hover:bg-slate-500 opacity-90 flex-shrink-0"
            data-testid="button-tip"
          >
            <Heart className="h-2 w-2" />
          </Button>
        </div>

        {/* Snapshot Controls */}
        <div className="flex gap-1 mb-1 flex-shrink-0">
          <Button
            size="sm"
            className="flex-1 text-xs h-6 bg-slate-700 hover:bg-slate-600 text-white font-bold"
            onClick={onUndo}
            data-testid="button-undo"
            title="Undo to previous snapshot"
          >
            ↶ Undo
          </Button>
          <Button
            size="sm"
            className="flex-1 text-xs h-6 bg-slate-700 hover:bg-slate-600 text-white font-bold"
            onClick={onRedo}
            data-testid="button-redo"
            title="Redo to next snapshot"
          >
            ↷ Redo
          </Button>
          <span className="text-xs font-medium text-muted-foreground self-center px-1 whitespace-nowrap">un-re-do 🎵</span>
        </div>

        <div className="flex gap-1 mb-1 flex-shrink-0 text-2xs leading-none">
          <div className="flex-1 cursor-pointer" onClick={() => {
            setSnapshotWarningType('frequency');
            setPendingSnapshotValue(snapshotFrequencyMinutes);
            setShowSnapshotWarning(true);
          }}>
            <Label htmlFor="snapshot-freq" className="text-2xs font-medium block leading-none mb-0 py-0">Frequency</Label>
            <Slider
              id="snapshot-freq"
              min={0}
              max={10}
              step={1}
              value={[snapshotFrequencyMinutes]}
              onValueChange={([v]) => {
                setSnapshotWarningType('frequency');
                setPendingSnapshotValue(v);
                setShowSnapshotWarning(true);
              }}
              className="h-2 my-0"
              data-testid="slider-snapshot-frequency"
            />
            <span className="text-2xs font-mono text-muted-foreground leading-none block py-0">{snapshotFrequencyMinutes === 0 ? 'every change' : `${snapshotFrequencyMinutes}min`}</span>
          </div>
          <div className="flex-1 cursor-pointer" onClick={() => {
            setSnapshotWarningType('memory');
            setPendingSnapshotValue(snapshotMemoryHours);
            setShowSnapshotWarning(true);
          }}>
            <Label htmlFor="snapshot-mem" className="text-2xs font-medium block leading-none mb-0 py-0">Memory</Label>
            <Slider
              id="snapshot-mem"
              min={1}
              max={24}
              step={1}
              value={[snapshotMemoryHours]}
              onValueChange={([v]) => {
                setSnapshotWarningType('memory');
                setPendingSnapshotValue(v);
                setShowSnapshotWarning(true);
              }}
              className="h-2 my-0"
              data-testid="slider-snapshot-memory"
            />
            <span className="text-2xs font-mono text-muted-foreground leading-none block py-0">{snapshotMemoryHours}h</span>
          </div>
        </div>

        {snapshotStorageWarning && (
          <div className="text-2xs bg-destructive/20 border border-destructive/40 rounded p-1 mb-1 text-destructive font-medium">
            ⚠️ {snapshotStorageWarning}
          </div>
        )}

        {/* Snapshot Settings Warning Dialog */}
        <Dialog open={showSnapshotWarning} onOpenChange={setShowSnapshotWarning}>
          <DialogContent className="bg-yellow-300 border-yellow-400 text-black">
            <DialogHeader>
              <DialogTitle className="text-black">⚠️ Are you sure?</DialogTitle>
              <DialogDescription className="text-base font-semibold text-black mt-2">
                The programmer thinks you might lose all your undos if you change the settings? Doo Douh do dlumh....???
              </DialogDescription>
            </DialogHeader>
            <div className="text-sm text-black py-2">
              {snapshotWarningType === 'frequency' ? (
                <>Changing snapshot frequency from <strong>{snapshotFrequencyMinutes === 0 ? 'every change' : `${snapshotFrequencyMinutes}min`}</strong> to <strong>{pendingSnapshotValue === 0 ? 'every change' : `${pendingSnapshotValue}min`}</strong></>
              ) : (
                <>Changing memory retention from <strong>{snapshotMemoryHours}h</strong> to <strong>{pendingSnapshotValue}h</strong></>
              )}
            </div>
            <div className="text-xs text-black py-3 bg-orange-400 p-2 rounded border border-orange-500 max-h-64 overflow-y-auto font-medium">
              <p>No, says the AI, but it's been wrong before—it even crashed me so bad I barely got out of it. Anyways, you'd be surprised at how little space it takes to remember slider settings, maybe 5 MB? Until you get the boot and go back to 50 undos, you'd have to be pretty compulsive. Ha ha, not that there's anything wrong with that!...uh I'm tired, I need more coffee, and money for coffee. Wink wink—you found an Easter egg. It's my email: alabudde@gmail.com in case your client gave you a Cadillac for artwork you generated (the most, mostly here). Yeah, now I'll let you get back to cooking with gas. And this is experimental KLUDGE—SO LISTEN TO THOSE PROCESSOR WARNINGS!</p>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setShowSnapshotWarning(false)}
                data-testid="button-snapshot-warning-cancel"
              >
                Never mind
              </Button>
              <Button
                onClick={() => {
                  if (snapshotWarningType === 'frequency') {
                    onSnapshotFrequencyChange?.(pendingSnapshotValue);
                  } else {
                    onSnapshotMemoryChange?.(pendingSnapshotValue);
                  }
                  setShowSnapshotWarning(false);
                }}
                data-testid="button-snapshot-warning-confirm"
              >
                Change it anyway
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Audio Module Controls */}
        {isAudioActive && (
            <div className="space-y-1 bg-pink-500/50 p-1 rounded border border-pink-600/50 text-2xs">
              <div className="flex gap-2">
                <Button
                  onClick={async () => {
                    const placement = 50 + (Math.random() - 0.5) * stereoVolume;
                    const beepLength = minBeepLength + Math.random() * (maxBeepLength - minBeepLength);
                    await playBeep(0.5, wideStereo, placement, beepLength);
                  }}
                  className="flex-1"
                  data-testid="button-beep"
                >
                  Beep
                </Button>
                <Button
                  onClick={() => {
                    const newState = !stereoEnabled;
                    setStereoEnabled(newState);
                    setStereoMode(newState);
                  }}
                  variant={stereoEnabled ? "default" : "secondary"}
                  className="flex-1 text-xs"
                  data-testid="button-stereo"
                >
                  {stereoEnabled ? "<-STEREO ON->" : "stereo"}
                </Button>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={async () => {
                    const placement = 50 + (Math.random() - 0.5) * stereoVolume;
                    const beepLength = minBeepLength + Math.random() * (maxBeepLength - minBeepLength);
                    setRandomStereoPlacement(placement);
                    await playRandomBeep(0.5, octaveRange, randomVolume, placement, beepLength, wideStereo);
                  }}
                  className="flex-1 text-xs"
                  data-testid="button-random-beep"
                >
                  Random Beep
                </Button>
                <div className="flex-1">
                  <Label htmlFor="octaves-input" className="text-xs font-medium block mb-1">Octaves</Label>
                  <Input
                    id="octaves-input"
                    type="text"
                    value={octaveInputDisplay}
                    onChange={(e) => {
                      const inputValue = e.target.value;
                      setOctaveInputDisplay(inputValue);
                      if (inputValue === '') {
                        setOctaveRange(1);
                      } else {
                        const num = parseInt(inputValue);
                        if (!isNaN(num)) {
                          const clamped = Math.max(1, Math.min(4, num));
                          setOctaveRange(clamped);
                        }
                      }
                    }}
                    className="h-7 text-xs text-center select-text"
                    data-testid="input-octaves"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={playBeepSong}
                  variant={beepSongPlaying ? "default" : "secondary"}
                  className="flex-1 text-xs"
                  data-testid="button-rand-beep-song"
                >
                  {beepSongPlaying ? "Stop Song" : "RAND Song"}
                </Button>
                <Button
                  onClick={async () => {
                    if (dronePlaying) {
                      stopDrone();
                      setDronePlaying(false);
                    } else {
                      await startDrone(droneFrequency, 0.3, 10);
                      setDronePlaying(true);
                    }
                  }}
                  variant={dronePlaying ? "default" : "secondary"}
                  className="flex-1 text-xs"
                  data-testid="button-drone"
                >
                  {dronePlaying ? "Drone On" : "Drone"}
                </Button>
                <Button
                  onClick={async () => {
                    if (tanburaPlaying) {
                      stopTanbura();
                      setTanburaPlaying(false);
                      setTanburaActive(false);
                    } else {
                      await startTanbura(tanburaFrequency, 0.3);
                      setTanburaPlaying(true);
                      setTanburaActive(true);
                    }
                  }}
                  variant={tanburaPlaying ? "default" : "secondary"}
                  className="flex-1 text-xs"
                  data-testid="button-tanbura"
                >
                  {tanburaPlaying ? "Tanbura On" : "Tanbura"}
                </Button>
              </div>

              {/* Audio Basis - Dual Constant Mode with Volume Sliders */}
              <div className="space-y-2 border-t border-pink-600/50 pt-1 mt-1">
                <Label className="text-xs font-medium">Audio Basis Layer</Label>
                
                {/* Primary Constant Layer */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-medium">Layer 1</span>
                    <span className="text-2xs font-mono text-muted-foreground">{constantVolume1}% • Oct {octaveRange1.toFixed(1)}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <Button variant={constantMode === 'random' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('random'); showConstantFlash('random'); }} data-testid="button-constant-random">Rand</Button>
                    <Button variant={constantMode === 'PI' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('PI'); showConstantFlash('PI'); }} data-testid="button-constant-pi">π</Button>
                    <Button variant={constantMode === 'E' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('E'); showConstantFlash('E'); }} data-testid="button-constant-e">e</Button>
                    <Button variant={constantMode === 'GOLDEN_RATIO' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('GOLDEN_RATIO'); showConstantFlash('GOLDEN_RATIO'); }} data-testid="button-constant-golden">φ</Button>
                    <Button variant={constantMode === 'GLAISHER_KINKELIN' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('GLAISHER_KINKELIN'); showConstantFlash('GLAISHER_KINKELIN'); }} data-testid="button-constant-glaisher">G</Button>
                    <Button variant={constantMode === 'FEIGENBAUM' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('FEIGENBAUM'); showConstantFlash('FEIGENBAUM'); }} data-testid="button-constant-feigenbaum">δ</Button>
                    <Button variant={constantMode === 'EULER_MASCHERONI' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('EULER_MASCHERONI'); showConstantFlash('EULER_MASCHERONI'); }} data-testid="button-constant-euler">γ</Button>
                    <Button variant={constantMode === 'CATALAN' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode('CATALAN'); showConstantFlash('CATALAN'); }} data-testid="button-constant-catalan">C</Button>
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Vol</span>
                    <Slider value={[constantVolume1]} onValueChange={([v]) => setConstantVolume1(v)} min={0} max={100} step={5} className="flex-1" data-testid="slider-constant-volume-1" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Oct</span>
                    <Slider value={[octaveRange1]} onValueChange={([v]) => setOctaveRange1(v)} min={1} max={4} step={0.5} className="flex-1" data-testid="slider-octave-range-1" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-8">Pos</span>
                    <Slider value={[layer1StereoPosition]} onValueChange={([v]) => setLayer1StereoPosition(v)} min={0} max={100} step={1} className="flex-1" data-testid="slider-layer1-stereo-position" />
                    <span className="font-mono w-6 text-right">{layer1StereoPosition}</span>
                  </div>
                </div>

                {/* Secondary Constant Layer */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-medium">Layer 2</span>
                    <span className="text-2xs font-mono text-muted-foreground">{constantVolume2}% • Oct {octaveRange2.toFixed(1)}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <Button variant={constantMode2 === 'random' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('random'); showConstantFlash('random'); }} data-testid="button-constant-random-2">Rand</Button>
                    <Button variant={constantMode2 === 'PI' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('PI'); showConstantFlash('PI'); }} data-testid="button-constant-pi-2">π</Button>
                    <Button variant={constantMode2 === 'E' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('E'); showConstantFlash('E'); }} data-testid="button-constant-e-2">e</Button>
                    <Button variant={constantMode2 === 'GOLDEN_RATIO' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('GOLDEN_RATIO'); showConstantFlash('GOLDEN_RATIO'); }} data-testid="button-constant-golden-2">φ</Button>
                    <Button variant={constantMode2 === 'GLAISHER_KINKELIN' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('GLAISHER_KINKELIN'); showConstantFlash('GLAISHER_KINKELIN'); }} data-testid="button-constant-glaisher-2">G</Button>
                    <Button variant={constantMode2 === 'FEIGENBAUM' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('FEIGENBAUM'); showConstantFlash('FEIGENBAUM'); }} data-testid="button-constant-feigenbaum-2">δ</Button>
                    <Button variant={constantMode2 === 'EULER_MASCHERONI' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('EULER_MASCHERONI'); showConstantFlash('EULER_MASCHERONI'); }} data-testid="button-constant-euler-2">γ</Button>
                    <Button variant={constantMode2 === 'CATALAN' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode2('CATALAN'); showConstantFlash('CATALAN'); }} data-testid="button-constant-catalan-2">C</Button>
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Vol</span>
                    <Slider value={[constantVolume2]} onValueChange={([v]) => setConstantVolume2(v)} min={0} max={100} step={5} className="flex-1" data-testid="slider-constant-volume-2" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Oct</span>
                    <Slider value={[octaveRange2]} onValueChange={([v]) => setOctaveRange2(v)} min={1} max={4} step={0.5} className="flex-1" data-testid="slider-octave-range-2" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-8">Pos</span>
                    <Slider value={[layer2StereoPosition]} onValueChange={([v]) => setLayer2StereoPosition(v)} min={0} max={100} step={1} className="flex-1" data-testid="slider-layer2-stereo-position" />
                    <span className="font-mono w-6 text-right">{layer2StereoPosition}</span>
                  </div>
                </div>

                {/* Tertiary Constant Layer */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-2xs font-medium">Layer 3</span>
                    <span className="text-2xs font-mono text-muted-foreground">{constantVolume3}% • Oct {octaveRange3.toFixed(1)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <Button variant={constantMode3 === 'TAU' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode3('TAU'); showConstantFlash('TAU'); }} data-testid="button-constant-tau">τ</Button>
                    <Button variant={constantMode3 === 'SQRT_2' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode3('SQRT_2'); showConstantFlash('SQRT_2'); }} data-testid="button-constant-sqrt2">√2</Button>
                    <Button variant={constantMode3 === 'TRIBONACCI' ? 'default' : 'secondary'} size="sm" className="text-2xs py-1 h-5" onClick={() => { setConstantMode3('TRIBONACCI'); showConstantFlash('TRIBONACCI'); }} data-testid="button-constant-tribonacci">Tri</Button>
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Vol</span>
                    <Slider value={[constantVolume3]} onValueChange={([v]) => setConstantVolume3(v)} min={0} max={100} step={5} className="flex-1" data-testid="slider-constant-volume-3" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-6">Oct</span>
                    <Slider value={[octaveRange3]} onValueChange={([v]) => setOctaveRange3(v)} min={1} max={4} step={0.5} className="flex-1" data-testid="slider-octave-range-3" />
                  </div>
                  <div className="flex items-center gap-2 text-2xs text-muted-foreground" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
                    <span className="w-8">Pos</span>
                    <Slider value={[layer3StereoPosition]} onValueChange={([v]) => setLayer3StereoPosition(v)} min={0} max={100} step={1} className="flex-1" data-testid="slider-layer3-stereo-position" />
                    <span className="font-mono w-6 text-right">{layer3StereoPosition}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Drone frequency</Label>
                  <span className={`text-xs font-mono ${droneFrequency > 0 ? 'text-blue-400' : 'text-muted-foreground'}`}>{droneFrequency.toFixed(0)} Hz</span>
                </div>
                <Slider
                  value={[droneFrequency]}
                  onValueChange={(value) => {
                    setDroneFrequency(value[0]);
                    if (dronePlaying) {
                      stopDrone();
                      startDrone(value[0], 0.3, 10).then(() => {
                        setDronePlaying(true);
                      });
                    }
                  }}
                  min={20}
                  max={880}
                  step={1}
                  className="w-full"
                  data-testid="slider-drone-frequency"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Tanbura frequency</Label>
                  <span className={`text-xs font-mono ${tanburaFrequency > 0 ? 'text-purple-400' : 'text-muted-foreground'}`}>{tanburaFrequency.toFixed(0)} Hz</span>
                </div>
                <Slider
                  value={[tanburaFrequency]}
                  onValueChange={(value) => {
                    setTanburaFrequency(value[0]);
                    if (tanburaPlaying) {
                      stopTanbura();
                      startTanbura(value[0], 0.3).then(() => {
                        setTanburaPlaying(true);
                      });
                    }
                  }}
                  min={20}
                  max={880}
                  step={1}
                  className="w-full"
                  data-testid="slider-tanbura-frequency"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Rest on the Sabbath</Label>
                  <span className={`text-xs font-mono ${restOnSabbath > 0 ? 'text-green-400' : 'text-muted-foreground'}`}>{restOnSabbath.toFixed(2)}s</span>
                </div>
                <Slider
                  value={[restOnSabbath]}
                  onValueChange={(value) => setRestOnSabbath(value[0])}
                  min={0.1}
                  max={4}
                  step={0.1}
                  className="w-full"
                  data-testid="slider-rest-on-sabbath"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Intervals between rests</Label>
                  <span className={`text-xs font-mono ${intervalsBetweenRests > 0 ? 'text-purple-400' : 'text-muted-foreground'}`}>
                    {intervalsBetweenRests >= 60 ? `${(intervalsBetweenRests / 60).toFixed(1)}m` : `${intervalsBetweenRests.toFixed(0)}s`}
                  </span>
                </div>
                <Slider
                  value={[intervalsBetweenRests]}
                  onValueChange={(value) => setIntervalsBetweenRests(value[0])}
                  min={1}
                  max={180}
                  step={1}
                  className="w-full"
                  data-testid="slider-intervals-between-rests"
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-medium">Extra sounds</Label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-beeps"
                      checked={soundTypes.beeps}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, beeps: checked as boolean})}
                      data-testid="checkbox-sound-beeps"
                    />
                    <Label htmlFor="sound-beeps" className="text-xs cursor-pointer">Beeps</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-static"
                      checked={soundTypes.static}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, static: checked as boolean})}
                      data-testid="checkbox-sound-static"
                    />
                    <Label htmlFor="sound-static" className="text-xs cursor-pointer">Static</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-clicks"
                      checked={soundTypes.clicks}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, clicks: checked as boolean})}
                      data-testid="checkbox-sound-clicks"
                    />
                    <Label htmlFor="sound-clicks" className="text-xs cursor-pointer">Clicks</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-morse"
                      checked={soundTypes.morse}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, morse: checked as boolean})}
                      data-testid="checkbox-sound-morse"
                    />
                    <Label htmlFor="sound-morse" className="text-xs cursor-pointer">Morse</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-sweeps"
                      checked={soundTypes.sweeps}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, sweeps: checked as boolean})}
                      data-testid="checkbox-sound-sweeps"
                    />
                    <Label htmlFor="sound-sweeps" className="text-xs cursor-pointer">Sweeps</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-binaural"
                      checked={soundTypes.binauralBeats}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, binauralBeats: checked as boolean})}
                      data-testid="checkbox-sound-binaural"
                    />
                    <Label htmlFor="sound-binaural" className="text-xs cursor-pointer">Binaural</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-pulsing"
                      checked={soundTypes.pulsingTones}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, pulsingTones: checked as boolean})}
                      data-testid="checkbox-sound-pulsing"
                    />
                    <Label htmlFor="sound-pulsing" className="text-xs cursor-pointer">Pulsing</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-chirps"
                      checked={soundTypes.chirps}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, chirps: checked as boolean})}
                      data-testid="checkbox-sound-chirps"
                    />
                    <Label htmlFor="sound-chirps" className="text-xs cursor-pointer">Chirps</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-short-static"
                      checked={soundTypes.shortStatic}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, shortStatic: checked as boolean})}
                      data-testid="checkbox-sound-short-static"
                    />
                    <Label htmlFor="sound-short-static" className="text-xs cursor-pointer">Short Static</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-snare"
                      checked={soundTypes.snare}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, snare: checked as boolean})}
                      data-testid="checkbox-sound-snare"
                    />
                    <Label htmlFor="sound-snare" className="text-xs cursor-pointer">Snare Drum</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-edm-bass"
                      checked={soundTypes.edmBass}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, edmBass: checked as boolean})}
                      data-testid="checkbox-sound-edm-bass"
                    />
                    <Label htmlFor="sound-edm-bass" className="text-xs cursor-pointer">EDM Bass</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="sound-kalimba"
                      checked={soundTypes.kalimba}
                      onCheckedChange={(checked) => setSoundTypes({...soundTypes, kalimba: checked as boolean})}
                      data-testid="checkbox-sound-kalimba"
                    />
                    <Label htmlFor="sound-kalimba" className="text-xs cursor-pointer">Kalimba</Label>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Random volume</Label>
                  <span className={`text-xs font-mono ${randomVolume > 0 ? 'text-yellow-400' : 'text-muted-foreground'}`}>{randomVolume}%</span>
                </div>
                <Slider
                  value={[randomVolume]}
                  onValueChange={(value) => setRandomVolume(value[0])}
                  min={0}
                  max={100}
                  step={1}
                  className="w-full"
                  data-testid="slider-random-volume"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Stereo position</Label>
                  <span className={`text-xs font-mono ${stereoVolume > 0 ? 'text-violet-400' : 'text-muted-foreground'}`}>{stereoVolume}%</span>
                </div>
                <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                  <span>Left</span>
                  <Slider
                    value={[stereoVolume]}
                    onValueChange={(value) => setStereoVolume(value[0])}
                    min={0}
                    max={100}
                    step={1}
                    className="flex-1"
                    data-testid="slider-stereo-position"
                  />
                  <span>Right</span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Wide stereo</Label>
                  <span className={`text-xs font-mono ${wideStereo > 100 ? 'text-fuchsia-400' : 'text-muted-foreground'}`}>{wideStereo}%</span>
                </div>
                <Slider
                  value={[wideStereo]}
                  onValueChange={(value) => setWideStereo(value[0])}
                  min={0}
                  max={300}
                  step={5}
                  className="w-full"
                  data-testid="slider-wide-stereo"
                />
                <p className="text-2xs text-muted-foreground">0 = mono, 100 = normal, 300 = very very wide!</p>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Beep length (seconds)</Label>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-2xs text-muted-foreground w-8">min</span>
                    <Slider
                      value={[minBeepLength]}
                      onValueChange={(value) => {
                        const newMin = Math.max(0.01, value[0]);
                        if (newMin <= maxBeepLength) {
                          setMinBeepLength(newMin);
                        }
                      }}
                      min={0.01}
                      max={1}
                      step={0.01}
                      className="flex-1"
                      data-testid="slider-beep-min-length"
                    />
                    <span className="text-2xs font-mono text-muted-foreground w-12 text-right">{minBeepLength.toFixed(2)}s</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-2xs text-muted-foreground w-8">max</span>
                    <Slider
                      value={[maxBeepLength]}
                      onValueChange={(value) => {
                        const newMax = Math.min(3, value[0]);
                        if (newMax >= minBeepLength) {
                          setMaxBeepLength(newMax);
                          setMaxBeepLengthInput(newMax.toFixed(2));
                        }
                      }}
                      min={0.01}
                      max={3}
                      step={0.01}
                      className="flex-1"
                      data-testid="slider-beep-max-length"
                    />
                    <input
                      type="number"
                      min={0.01}
                      max={3}
                      step={0.01}
                      value={maxBeepLengthInput}
                      onChange={(e) => {
                        setMaxBeepLengthInput(e.target.value);
                      }}
                      onBlur={(e) => {
                        const val = parseFloat(e.target.value);
                        if (isNaN(val) || val < 0.01) {
                          setMaxBeepLength(1);
                          setMaxBeepLengthInput("1.00");
                        } else {
                          const clamped = Math.max(minBeepLength, Math.min(3, val));
                          setMaxBeepLength(clamped);
                          setMaxBeepLengthInput(clamped.toFixed(2));
                        }
                      }}
                      className="w-10 h-7 px-1 text-xs font-mono text-foreground bg-background border border-input rounded-md select-text"
                      data-testid="input-max-beep-length"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">Master Audio Shut Down Length</Label>
                  <span className={`text-xs font-mono ${beepSongLength > 0 ? 'text-cyan-400' : 'text-muted-foreground'}`}>
                    {`${String(Math.floor(beepSongLength / 60)).padStart(2, '0')}:${String(beepSongLength % 60).padStart(2, '0')}`}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-2xs text-muted-foreground">
                  <span>1s</span>
                  <Slider
                    value={[beepSongLength]}
                    onValueChange={(value) => setBeepSongLength(value[0])}
                    min={1}
                    max={180}
                    step={1}
                    className="flex-1"
                    data-testid="slider-beep-song-length"
                  />
                  <span>3m</span>
                </div>
              </div>


              <Button
                size="sm"
                variant="secondary"
                onClick={() => onAudioActiveChange(false)}
                className="w-full text-xs"
                data-testid="button-audio-off"
              >
                Close Audio
              </Button>
            </div>
        )}


        {/* Thermal Throttle Duration Slider - COMMENTED OUT (auto-set to 10s)
        <div className="space-y-2 mb-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="thermal-throttle-duration" className="text-xs font-medium text-foreground">
              Throttle Delay
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-thermal-throttle-duration-value">
              {config.thermalThrottleDuration}s
            </span>
          </div>
          <Slider
            id="thermal-throttle-duration"
            min={10}
            max={300}
            step={10}
            value={[config.thermalThrottleDuration]}
            onValueChange={(value) => onConfigChange({ thermalThrottleDuration: value[0] })}
            data-testid="slider-thermal-throttle-duration"
          />
          <p className="text-xs text-muted-foreground">10s to 5m before auto-throttle</p>
        </div>
        */}

        <Separator className="mb-2" />

        {/* Audio Controls - Hidden when audio is OFF */}
        {config.audioEnabled && (
          <>
        {/* Audio Volume Slider */}
        <div className="space-y-2 mb-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="audio-volume" className="text-xs font-medium text-foreground">
              Volume
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-audio-volume-value">
              {(config.audioVolume * 100).toFixed(0)}%
            </span>
          </div>
          <Slider
            id="audio-volume"
            min={0}
            max={1}
            step={0.05}
            value={[config.audioVolume]}
            onValueChange={([value]) => onConfigChange({ audioVolume: value })}
            data-testid="slider-audio-volume"
          />
        </div>

        {/* Audio Sound Duration Slider */}
        <div className="space-y-2 mb-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="audio-sound-duration" className="text-xs font-medium text-foreground">
              Sound Duration
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-audio-sound-duration-value">
              {config.audioSoundDuration < 60 ? `${config.audioSoundDuration.toFixed(2)}s` : `${(config.audioSoundDuration / 60).toFixed(2)}min`}
            </span>
          </div>
          <Slider
            id="audio-sound-duration"
            min={0.1}
            max={3.14}
            step={0.01}
            value={[config.audioSoundDuration]}
            onValueChange={([value]) => onConfigChange({ audioSoundDuration: value })}
            data-testid="slider-audio-sound-duration"
          />
        </div>

        {/* Audio Sound Generation Slider */}
        <div className="space-y-2 mb-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="audio-sound-generation" className="text-xs font-medium text-foreground">
              Sound Generation
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-audio-sound-generation-value">
              {config.audioSoundGeneration.toFixed(1)}s
            </span>
          </div>
          <Slider
            id="audio-sound-generation"
            min={0.07}
            max={5}
            step={0.01}
            value={[config.audioSoundGeneration]}
            onValueChange={([value]) => onConfigChange({ audioSoundGeneration: value })}
            data-testid="slider-audio-sound-generation"
          />
        </div>

        {/* Audio Morse Clumping Slider */}
        <div className="space-y-2 mb-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="audio-morse-clumping" className="text-xs font-medium text-foreground">
              Clumping
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-audio-morse-clumping-value">
              {config.audioMorseClumping.toFixed(0)}
            </span>
          </div>
          <Slider
            id="audio-morse-clumping"
            min={0}
            max={100}
            step={1}
            value={[config.audioMorseClumping]}
            onValueChange={([value]) => onConfigChange({ audioMorseClumping: value })}
            data-testid="slider-audio-morse-clumping"
          />
        </div>

        {/* Audio Sound Type Selection */}
        <div className="space-y-2 mb-2">
          <Label className="text-xs font-medium text-foreground">Sound Type</Label>
          <div className="flex gap-2">
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-morse"
                checked={config.audioMorseEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioMorseEnabled: checked as boolean })}
                data-testid="checkbox-audio-morse"
              />
              <Label
                htmlFor="audio-morse"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                M
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-click"
                checked={config.audioClickEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioClickEnabled: checked as boolean })}
                data-testid="checkbox-audio-click"
              />
              <Label
                htmlFor="audio-click"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                C
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-beep"
                checked={config.audioBeepEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioBeepEnabled: checked as boolean })}
                data-testid="checkbox-audio-beep"
              />
              <Label
                htmlFor="audio-beep"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                B
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-static"
                checked={config.audioStaticEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioStaticEnabled: checked as boolean })}
                data-testid="checkbox-audio-static"
              />
              <Label
                htmlFor="audio-static"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                S
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-drone"
                checked={config.audioDroneEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioDroneEnabled: checked as boolean })}
                data-testid="checkbox-audio-drone"
              />
              <Label
                htmlFor="audio-drone"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                D
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-rand-volume"
                checked={config.audioRandomVolumeEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioRandomVolumeEnabled: checked as boolean })}
                data-testid="checkbox-audio-rand-volume"
              />
              <Label
                htmlFor="audio-rand-volume"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                RV
              </Label>
            </div>
            <div className="flex items-center space-x-1">
              <Checkbox
                id="audio-rand-stereo"
                checked={config.audioRandomStereoEnabled}
                onCheckedChange={(checked) => onConfigChange({ audioRandomStereoEnabled: checked as boolean })}
                data-testid="checkbox-audio-rand-stereo"
              />
              <Label
                htmlFor="audio-rand-stereo"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                RS
              </Label>
            </div>
          </div>
        </div>

        <Separator className="mb-2" />

        {/* Drone Frequency Control */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="drone-freq" className="text-xs font-medium text-foreground">
              Drone Freq
            </Label>
            <span className="text-xs font-mono text-muted-foreground" data-testid="text-drone-freq-value">
              {config.audioDroneFrequency.toFixed(0)} Hz
            </span>
          </div>
          <Slider
            id="drone-freq"
            min={55}
            max={440}
            step={5}
            value={[config.audioDroneFrequency]}
            onValueChange={([value]) => onConfigChange({ audioDroneFrequency: value })}
            data-testid="slider-drone-freq"
          />
        </div>

        <Separator className="mb-2" />
          </>
        )}

        {/* Scrollable Controls */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {/* Dimension Controls */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-foreground">Dimensions</h2>
              <div className="flex items-center space-x-1">
                <Checkbox
                  id="constrain-dimensions"
                  checked={config.constrainDimensions}
                  onCheckedChange={(checked) => onConfigChange({ constrainDimensions: checked === true })}
                  data-testid="checkbox-constrain-dimensions"
                />
                <Label
                  htmlFor="constrain-dimensions"
                  className="text-xs font-medium text-foreground cursor-pointer"
                >
                  Lock
                </Label>
              </div>
            </div>
            
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="density" className="text-xs font-medium text-foreground">
                  Density
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-density-value">
                  {config.density.toFixed(0)}
                </span>
              </div>
              <Slider
                id="density"
                min={0}
                max={1000}
                step={1}
                value={[config.density]}
                onValueChange={([value]) => onConfigChange({ density: value })}
                data-testid="slider-density"
              />
            </div>
            
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="opacity-random" className="text-xs font-medium text-foreground">
                  % opass ♾️ R
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-opacity-random-value">
                  {(config.opacityRandomVariation ?? 0).toFixed(0)}%
                </span>
              </div>
              <Slider
                id="opacity-random"
                min={0}
                max={100}
                step={1}
                value={[config.opacityRandomVariation ?? 0]}
                onValueChange={([value]) => {
                  const variation = value / 100;
                  if (variation === 0) {
                    // Set all opacity settings to maximum
                    onConfigChange({
                      opacityRandomVariation: value,
                      opacity: 1,
                      outlineOpacity: 1,
                      highlightOpacity: 1,
                      polygonVertexDotOpacity: 1,
                      flatColorOpacity: 1,
                      gridOpacity: 1,
                      mezzotintIntensity: 100,
                    });
                  } else if (variation === 1) {
                    // At maximum capacity: set outline opacity to zero
                    onConfigChange({
                      opacityRandomVariation: value,
                      opacity: 1,
                      outlineOpacity: 0,
                      highlightOpacity: 1,
                      polygonVertexDotOpacity: 1,
                      flatColorOpacity: 1,
                      gridOpacity: 1,
                      mezzotintIntensity: 100,
                    });
                  } else {
                    // Apply randomization to all opacity settings
                    const randomize = (min: number, max: number) => {
                      const range = max - min;
                      const randomOffset = (Math.random() - 0.5) * range * variation;
                      return Math.max(min, Math.min(max, 0.5 + randomOffset));
                    };
                    onConfigChange({
                      opacityRandomVariation: value,
                      opacity: randomize(0.1, 1),
                      outlineOpacity: randomize(0, 1),
                      highlightOpacity: randomize(0, 1),
                      polygonVertexDotOpacity: randomize(0, 1),
                      flatColorOpacity: randomize(0, 1),
                      gridOpacity: randomize(0, 1),
                      mezzotintIntensity: randomize(0, 100),
                    });
                  }
                }}
                data-testid="slider-opacity-random"
              />
            </div>
            
            <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="minWidth" className="text-xs font-medium text-foreground">
                  Min W
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-minwidth-value">
                  {config.minWidth.toFixed(0)}
                </span>
              </div>
              <Slider
                id="minWidth"
                min={1}
                max={2000}
                step={5}
                value={[config.minWidth]}
                onValueChange={([value]) => {
                  if (config.constrainDimensions) {
                    onConfigChange({ minWidth: value, minHeight: value });
                  } else {
                    onConfigChange({ minWidth: value });
                  }
                }}
                data-testid="slider-minwidth"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="maxWidth" className="text-sm font-medium text-foreground">
                  Max Width
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-maxwidth-value">
                  {config.maxWidth.toFixed(0)}
                </span>
              </div>
              <Slider
                id="maxWidth"
                min={1}
                max={2000}
                step={5}
                value={[config.maxWidth]}
                onValueChange={([value]) => {
                  if (config.constrainDimensions) {
                    onConfigChange({ maxWidth: value, maxHeight: value });
                  } else {
                    onConfigChange({ maxWidth: value });
                  }
                }}
                data-testid="slider-maxwidth"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="minHeight" className="text-sm font-medium text-foreground">
                  Min Height
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-minheight-value">
                  {config.minHeight.toFixed(0)}
                </span>
              </div>
              <Slider
                id="minHeight"
                min={1}
                max={2000}
                step={5}
                value={[config.minHeight]}
                onValueChange={([value]) => {
                  if (config.constrainDimensions) {
                    onConfigChange({ minHeight: value, minWidth: value });
                  } else {
                    onConfigChange({ minHeight: value });
                  }
                }}
                data-testid="slider-minheight"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="maxHeight" className="text-sm font-medium text-foreground">
                  Max Height
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-maxheight-value">
                  {config.maxHeight.toFixed(0)}
                </span>
              </div>
              <Slider
                id="maxHeight"
                min={1}
                max={2000}
                step={5}
                value={[config.maxHeight]}
                onValueChange={([value]) => {
                  if (config.constrainDimensions) {
                    onConfigChange({ maxHeight: value, maxWidth: value });
                  } else {
                    onConfigChange({ maxHeight: value });
                  }
                }}
                data-testid="slider-maxheight"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="highlights-size" className="text-xs font-medium text-foreground">
                  Highlights Size
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-highlights-size-value">
                  {config.highlightsSize.toFixed(0)}
                </span>
              </div>
              <Slider
                id="highlights-size"
                min={1}
                max={2000}
                step={5}
                value={[config.highlightsSize]}
                onValueChange={([value]) => onConfigChange({ highlightsSize: value })}
                data-testid="slider-highlights-size"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="percentage-of-highlight" className="text-xs font-medium text-foreground">
                  % of Highlight
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-percentage-of-highlight-value">
                  {config.percentageOfHighlight.toFixed(0)}%
                </span>
              </div>
              <Slider
                id="percentage-of-highlight"
                min={0}
                max={100}
                step={1}
                value={[config.percentageOfHighlight]}
                onValueChange={([value]) => onConfigChange({ percentageOfHighlight: value })}
                data-testid="slider-percentage-of-highlight"
              />
            </div>

            <div className="space-y-1">
              <div className="flex gap-2 items-end">
                <div>
                  <Label htmlFor="highlight-outline-color" className="text-xs font-medium text-foreground">
                    HiClr
                  </Label>
                  <Input
                    id="highlight-outline-color"
                    type="color"
                    value={config.highlightOutlineColor}
                    onChange={(e) => onConfigChange({ highlightOutlineColor: e.target.value })}
                    data-testid="input-highlight-outline-color"
                    className="h-8 w-8 cursor-pointer"
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onConfigChange({
                    highlightsSize: Math.max(1, config.highlightsSize - 1),
                  })}
                  data-testid="button-decrease-highlights-size"
                  title="Decrease highlights size by 1"
                >
                  neg
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onConfigChange({
                    minWidth: config.minWidth + 1,
                    maxWidth: config.maxWidth + 1,
                    minHeight: config.minHeight + 1,
                    maxHeight: config.maxHeight + 1,
                  })}
                  data-testid="button-increase-size"
                  title="Increase width and height by 1"
                >
                  +1
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="highlight-fill-transparent"
                  checked={config.highlightFillTransparent}
                  onCheckedChange={(checked) => onConfigChange({ highlightFillTransparent: checked as boolean })}
                  data-testid="checkbox-highlight-fill-transparent"
                />
                <Label htmlFor="highlight-fill-transparent" className="text-xs font-medium text-foreground cursor-pointer">
                  Transparent highlight fill
                </Label>
              </div>
              {!config.highlightFillTransparent && (
                <div className="ml-6">
                  <Label htmlFor="highlight-fill-color" className="text-xs font-medium text-foreground">
                    Highlight fill color
                  </Label>
                  <Input
                    id="highlight-fill-color"
                    type="color"
                    value={config.highlightFillColor}
                    onChange={(e) => onConfigChange({ highlightFillColor: e.target.value })}
                    data-testid="input-highlight-fill-color"
                    className="h-8 cursor-pointer"
                  />
                </div>
              )}
            </div>
            </div>
          </div>

          <Separator />

          {/* Shape & Fill Controls */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Shape & Fill</h2>
            
            <div className="space-y-3">
              {/* Shape Selection */}
              <div className="space-y-2">
                <Label className="text-sm font-medium text-foreground">Shape</Label>
                <div className="grid grid-cols-4 gap-1">
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'square') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'square' })}
                    data-testid="button-shape-square"
                    title="Square"
                  >
                    <Square className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'circle') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'circle' })}
                    data-testid="button-shape-circle"
                    title="Circle"
                  >
                    <Circle className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'triangle') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'triangle' })}
                    data-testid="button-shape-triangle"
                    title="Triangle"
                  >
                    <Triangle className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'hexagon') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'hexagon' })}
                    data-testid="button-shape-hexagon"
                    title="Hexagon"
                  >
                    <Hexagon className="h-3 w-3" />
                  </Button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'spiral') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'spiral' })}
                    data-testid="button-shape-spiral"
                    title="Spiral"
                  >
                    <Wind className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'random-line') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'random-line' })}
                    data-testid="button-shape-randomline"
                    title="Random Line"
                  >
                    <Zap className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'random-zigzag') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'random-zigzag' })}
                    data-testid="button-shape-randomzigzag"
                    title="Random Zigzag"
                  >
                    <Waves className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'recursive-spiral') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'recursive-spiral' })}
                    data-testid="button-shape-recursivespiral"
                    title="Recursive Spiral"
                  >
                    <Wind className="h-3 w-3" />
                  </Button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'scribble') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'scribble' })}
                    data-testid="button-shape-scribble"
                    title="Scribble"
                  >
                    <PenTool className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'sine-waves') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'sine-waves' })}
                    data-testid="button-shape-sinewaves"
                    title="Sine Waves"
                  >
                    <Waves className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'tree-branches') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'tree-branches' })}
                    data-testid="button-shape-treebranches"
                    title="Tree Branches"
                  >
                    <GitBranch className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'dna-helix') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'dna-helix' })}
                    data-testid="button-shape-dnahelix"
                    title="DNA Helix"
                  >
                    <Dna className="h-3 w-3" />
                  </Button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'concentric-circles') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'concentric-circles' })}
                    data-testid="button-shape-concentriccircles"
                    title="Concentric Circles"
                  >
                    <Radio className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'swiss-cross') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'swiss-cross' })}
                    data-testid="button-shape-swisscross"
                    title="Swiss Cross"
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'swiss-cross-brackets') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full text-lg"
                    onClick={() => onConfigChange({ shape: 'swiss-cross-brackets' })}
                    data-testid="button-shape-swisscrossbrackets"
                    title="Space Invader"
                  >
                    👾
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'text') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'text', fillType: 'flat', minWidth: 333, maxWidth: 333, minHeight: 333, maxHeight: 333 })}
                    data-testid="button-shape-text"
                    title="Text"
                  >
                    <Type className="h-3 w-3" />
                  </Button>
                  <Button
                    variant={(fastParticleShape === 'none' && config.shape === 'oracle-bone') ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'oracle-bone' })}
                    data-testid="button-shape-oraclebone"
                    title="Oracle Bone Script"
                  >
                    骨
                  </Button>
                  <Button
                    variant={config.shape === 'oracle-bone-simple' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'oracle-bone-simple' })}
                    data-testid="button-shape-oraclebonesimple"
                    title="Oracle Bone Script (Simple)"
                  >
                    卜
                  </Button>
                  <Button
                    variant={config.shape === 'oracle-bone-hanyi' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'oracle-bone-hanyi' })}
                    data-testid="button-shape-oraclebonehanyi"
                    title="Oracle Bone Script (Hanyi)"
                  >
                    甲
                  </Button>
                  <Button
                    variant={config.shape === 'oracle-bone-official' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'oracle-bone-official' })}
                    data-testid="button-shape-oracleboneofficial"
                    title="Oracle Bone Script (Official HD)"
                  >
                    骨³
                  </Button>
                  <Button
                    variant={config.shape === 'hobo-signs' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'hobo-signs' })}
                    data-testid="button-shape-hobosigns"
                    title="Hobo Signs (Depression-Era Road Codes)"
                  >
                    ⊕
                  </Button>
                  <Button
                    variant={config.shape === 'baskerville-ornaments' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'baskerville-ornaments' })}
                    data-testid="button-shape-baskerville"
                    title="Baskerville Ornaments (18th Century Decorative Symbols)"
                  >
                    ✦
                  </Button>
                  <Button
                    variant={config.shape === 'phoenician' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'phoenician' })}
                    data-testid="button-shape-phoenician"
                    title="Phoenician (~1200 BCE)"
                  >
                    𐤀
                  </Button>
                  <Button
                    variant={config.shape === 'linear-b' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'linear-b' })}
                    data-testid="button-shape-linear-b"
                    title="Linear B (~1450 BCE)"
                  >
                    𐀀
                  </Button>
                  <Button
                    variant={config.shape === 'egyptian-hieroglyphs' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'egyptian-hieroglyphs' })}
                    data-testid="button-shape-egyptian"
                    title="Egyptian Hieroglyphs (~3300 BCE)"
                  >
                    𓀀
                  </Button>
                  <Button
                    variant={config.shape === 'cuneiform' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => onConfigChange({ shape: 'cuneiform' })}
                    data-testid="button-shape-cuneiform"
                    title="Cuneiform (~3500 BCE, Earth's Oldest Writing)"
                  >
                    𒀀
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={onReloadFromBackup}
                    data-testid="button-reload-backup"
                    title="Reload last remembered settings"
                  >
                    reload
                  </Button>
                  <Button
                    variant={fastParticleShape && fastParticleShape !== 'none' ? 'default' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      if (fastParticleShape === 'none') {
                        // Enable fast particles with cross shape as default
                        onFastParticleShapeChange?.('cross');
                      } else {
                        // Turn off fast particles
                        onFastParticleShapeChange?.('none');
                      }
                    }}
                    data-testid="button-particle-indicator"
                    title="Toggle Fast Particles"
                  >
                    🐰
                  </Button>
                </div>

                {/* Text Input for Text Shape */}
                {config.shape === 'text' && (
                  <div className="space-y-2 pt-2 border-t border-border">
                    <Label htmlFor="custom-text" className="text-sm font-medium text-foreground">
                      Custom Text
                    </Label>
                    <Input
                      id="custom-text"
                      type="text"
                      value={config.customText}
                      onChange={(e) => onConfigChange({ customText: e.target.value })}
                      placeholder="Enter your text..."
                      maxLength={50}
                      data-testid="input-custom-text"
                      className="text-sm select-text"
                    />
                  </div>
                )}
              </div>

              {/* Fast Particle Overlay Selection */}
              <div className="space-y-2 pt-2 border-t border-border">
                  <Label className="text-sm font-medium text-foreground">Fast Particle Overlay</Label>
                  <div className="grid grid-cols-6 gap-1">
                    <Button
                      variant={fastParticleShape === 'none' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full text-xs"
                      onClick={() => onFastParticleShapeChange?.('none')}
                      data-testid="button-particle-off"
                      title="Off"
                    >
                      Off
                    </Button>
                    <Button
                      variant={fastParticleShape === 'cross' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('cross')}
                      data-testid="button-particle-cross"
                      title="Cross"
                    >
                      +
                    </Button>
                    <Button
                      variant={fastParticleShape === 'line' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('line')}
                      data-testid="button-particle-line"
                      title="Line"
                    >
                      —
                    </Button>
                    <Button
                      variant={fastParticleShape === 'circle-outline' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('circle-outline')}
                      data-testid="button-particle-circle"
                      title="Circle"
                    >
                      ◯
                    </Button>
                    <Button
                      variant={fastParticleShape === 'plus' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('plus')}
                      data-testid="button-particle-plus"
                      title="Plus"
                    >
                      ✚
                    </Button>
                    <Button
                      variant={fastParticleShape === 'x' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('x')}
                      data-testid="button-particle-x"
                      title="X"
                    >
                      ✕
                    </Button>
                    <Button
                      variant={fastParticleShape === 'asterisk' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('asterisk')}
                      data-testid="button-particle-asterisk"
                      title="Asterisk"
                    >
                      ✱
                    </Button>
                    <Button
                      variant={fastParticleShape === 'hash' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('hash')}
                      data-testid="button-particle-hash"
                      title="Hash"
                    >
                      #
                    </Button>
                    <Button
                      variant={fastParticleShape === 'semicolon' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('semicolon')}
                      data-testid="button-particle-semicolon"
                      title="Semicolon"
                    >
                      :
                    </Button>
                    <Button
                      variant={fastParticleShape === 'slash' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('slash')}
                      data-testid="button-particle-slash"
                      title="Slash"
                    >
                      /
                    </Button>
                    <Button
                      variant={fastParticleShape === 'y-shape' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('y-shape')}
                      data-testid="button-particle-y"
                      title="Y Shape"
                    >
                      ⅄
                    </Button>
                    <Button
                      variant={fastParticleShape === 'v-shape' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('v-shape')}
                      data-testid="button-particle-v"
                      title="V Shape"
                    >
                      ∨
                    </Button>
                    <Button
                      variant={fastParticleShape === 'custom' ? 'default' : 'outline'}
                      size="sm"
                      className="w-full"
                      onClick={() => onFastParticleShapeChange?.('custom')}
                      data-testid="button-particle-custom"
                      title="Custom Character"
                    >
                      A
                    </Button>
                    {fastParticleShape === 'custom' && (
                      <Button
                        size="sm"
                        variant="default"
                        className="col-span-5"
                        onClick={onShowCustomCharModal}
                        data-testid="button-edit-custom"
                      >
                        Edit Custom Chars
                      </Button>
                    )}
                  </div>
                  
                {/* Fast Particle Fill Toggle */}
                <div className="flex items-center gap-2 pt-2">
                  <Button
                    size="sm"
                    variant={enableFastParticleFill ? 'default' : 'outline'}
                    onClick={() => {
                      const newState = !enableFastParticleFill;
                      onEnableFastParticleFillChange?.(newState);
                      // Auto-redraw after toggle
                      setTimeout(() => onRedrawCanvas?.(), 50);
                    }}
                    data-testid="button-particle-fill-toggle"
                    title="Toggle Fill Particles"
                  >
                    Fill {enableFastParticleFill ? 'ON' : 'OFF'}
                  </Button>
                  <div className="flex items-center gap-1">
                    <Label htmlFor="line-color" className="text-xs text-foreground">Line:</Label>
                    <input
                      id="line-color"
                      type="color"
                      value={config.raindropColor}
                      onChange={(e) => {
                        onConfigChange({ raindropColor: e.target.value });
                      }}
                      className="w-8 h-8 rounded cursor-pointer border border-input"
                      data-testid="input-line-color"
                      title="Line Color"
                    />
                  </div>
                </div>
                
                {/* Line Width Slider */}
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="line-width" className="text-sm font-medium text-foreground">Line Width</Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-line-width-value">{config.outlineWidth}</span>
                  </div>
                  <Slider
                    id="line-width"
                    min={0}
                    max={333}
                    step={0.5}
                    value={[config.outlineWidth]}
                    onValueChange={(value) => {
                      onConfigChange({ outlineWidth: value[0] });
                    }}
                    data-testid="slider-line-width"
                  />
                </div>
              </div>

              {/* Fill Type Selection */}
              <div className="space-y-2">
                <Label className="text-sm font-medium text-foreground">Fill Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant={config.fillType === 'flat' ? 'default' : 'outline'}
                    className="w-full"
                    onClick={() => onConfigChange({ fillType: 'flat' })}
                    data-testid="button-fill-flat"
                  >
                    Flat Color
                  </Button>
                  <Button
                    variant={config.fillType === 'gradient' ? 'default' : 'outline'}
                    className="w-full"
                    onClick={() => {
                      if (isGradientAvailable) {
                        onConfigChange({ fillType: 'gradient' });
                      } else {
                        toast({
                          title: "Gradient Unavailable",
                          description: `Too many objects (${config.density}) can cause crashes. Lower density below 2000.`,
                          duration: 3000,
                        });
                      }
                    }}
                    disabled={!isGradientAvailable}
                    data-testid="button-fill-gradient"
                    title={gradientDisabledReason || undefined}
                  >
                    {isGradientAvailable ? 'Gradient' : 'Gradient (Too Dense)'}
                  </Button>
                </div>
              </div>

              {/* Density Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="density" className="text-sm font-medium text-foreground">
                    Density
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-density-value">
                    {config.density}
                  </span>
                </div>
                <Slider
                  id="density"
                  min={0}
                  max={1000}
                  step={1}
                  value={[config.density]}
                  onValueChange={([value]) => onConfigChange({ density: value })}
                  data-testid="slider-density"
                />
              </div>

              {/* Polygon Sides Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="polygon-sides" className="text-sm font-medium text-foreground">
                    Polygon Sides
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-polygon-sides-value">
                    {config.polygonSides}
                  </span>
                </div>
                <Slider
                  id="polygon-sides"
                  min={3}
                  max={22}
                  step={1}
                  value={[config.polygonSides]}
                  onValueChange={([value]) => onConfigChange({ polygonSides: value })}
                  data-testid="slider-polygon-sides"
                />
              </div>

              {/* Flat Color Opacity Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="flat-color-opacity" className="text-sm font-medium text-foreground">
                    Flat Color Opacity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-flat-color-opacity-value">
                    {Math.round(config.flatColorOpacity * 100)}%
                  </span>
                </div>
                <Slider
                  id="flat-color-opacity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={[config.flatColorOpacity]}
                  onValueChange={([value]) => onConfigChange({ flatColorOpacity: value })}
                  data-testid="slider-flat-color-opacity"
                />
              </div>

              {/* Outline Only Checkbox */}
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="outline-only"
                  checked={config.outlineOnly}
                  onCheckedChange={(checked) => onConfigChange({ outlineOnly: checked === true })}
                  data-testid="checkbox-outline-only"
                />
                <Label
                  htmlFor="outline-only"
                  className="text-sm font-medium text-foreground cursor-pointer"
                >
                  Outline Only
                </Label>
              </div>

              {/* Randomize Color Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRandomizeRaindropColor}
                  data-testid="button-randomize-raindrop-color"
                >
                  rand rc
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRandomizeBackgroundColor}
                  data-testid="button-randomize-background-color"
                >
                  rand bc
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRandomizeBW}
                  data-testid="button-randomize-bw"
                >
                  rand b&w
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRandomizeDotColor}
                  data-testid="button-randomize-dot-color"
                >
                  rand dot clr
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRerandomizePositions}
                  data-testid="button-rerandomize-positions"
                >
                  rand pos
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onApplyClumping}
                  data-testid="button-apply-clumping"
                >
                  clumping
                </Button>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={onRandomizeDensity}
                    data-testid="button-randomize-density"
                  >
                    rand density
                  </Button>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-density-value">
                    {config.density}
                  </span>
                </div>
              </div>

              {/* Clumping Intensity Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="clumping-intensity" className="text-sm font-medium text-foreground">
                    Clump Intensity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-clumping-intensity-value">
                    {Math.round(config.clumpingIntensity)}%
                  </span>
                </div>
                <Slider
                  id="clumping-intensity"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.clumpingIntensity]}
                  onValueChange={([value]) => onConfigChange({ clumpingIntensity: value })}
                  data-testid="slider-clumping-intensity"
                />
              </div>

              {/* Outline Width Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="outline-width" className="text-sm font-medium text-foreground">
                    Outline Width
                  </Label>
                  <input
                    type="number"
                    min={0}
                    max={333}
                    value={outlineWidthInputValue}
                    onChange={(e) => {
                      setOutlineWidthInputValue(e.target.value);
                    }}
                    onBlur={(e) => {
                      const val = parseInt(e.target.value);
                      if (isNaN(val)) {
                        setOutlineWidthInputValue(config.outlineWidth.toString());
                      } else {
                        const clamped = Math.max(0, Math.min(333, val));
                        onConfigChange({ outlineWidth: clamped });
                        setOutlineWidthInputValue(clamped.toString());
                      }
                    }}
                    className="w-12 h-7 px-2 text-xs font-mono text-foreground bg-background border border-input rounded-md select-text"
                    data-testid="input-outline-width"
                  />
                </div>
                <Slider
                  id="outline-width"
                  min={0}
                  max={333}
                  step={1}
                  value={[config.outlineWidth]}
                  onValueChange={([value]) => onConfigChange({ outlineWidth: value })}
                  data-testid="slider-outline-width"
                />
              </div>

              {/* Outline Opacity Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="outline-opacity" className="text-sm font-medium text-foreground">
                    Outline Opacity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-outline-opacity-value">
                    {Math.round(config.outlineOpacity * 100)}%
                  </span>
                </div>
                <Slider
                  id="outline-opacity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={[config.outlineOpacity ?? 1]}
                  onValueChange={([value]) => onConfigChange({ outlineOpacity: value })}
                  data-testid="slider-outline-opacity"
                />
              </div>

              {/* Highlight Color Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="highlightColor" className="text-sm font-medium text-foreground">
                    Highlight Color
                  </Label>
                  <input
                    id="highlightColor"
                    type="color"
                    value={config.highlightColor || '#FF6B35'}
                    onChange={(e) => onConfigChange({ highlightColor: e.target.value })}
                    className="h-7 w-12 rounded-md border border-input bg-background cursor-pointer"
                    data-testid="input-highlight-color"
                  />
                </div>
                <p className="text-xs font-mono text-muted-foreground" data-testid="text-highlight-color-hex">
                  {(config.highlightColor || '#FF6B35').toUpperCase()}
                </p>
              </div>

              {/* Highlight Opacity Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="highlight-opacity" className="text-sm font-medium text-foreground">
                    Highlight Opacity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-highlight-opacity-value">
                    {Math.round(config.highlightOpacity * 100)}%
                  </span>
                </div>
                <Slider
                  id="highlight-opacity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={[config.highlightOpacity ?? 1]}
                  onValueChange={([value]) => onConfigChange({ highlightOpacity: value })}
                  data-testid="slider-highlight-opacity"
                />
              </div>

              {/* Outline Highlight Probability Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="outline-highlight-prob" className="text-sm font-medium text-foreground">
                    Highlight Probability
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-outline-highlight-prob-value">
                    {Math.round(config.outlineHighlightProbability * 100)}%
                  </span>
                </div>
                <Slider
                  id="outline-highlight-prob"
                  min={0}
                  max={1}
                  step={0.05}
                  value={[config.outlineHighlightProbability ?? 0]}
                  onValueChange={([value]) => onConfigChange({ outlineHighlightProbability: value })}
                  data-testid="slider-outline-highlight-prob"
                />
              </div>

              {/* Rotation Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="rotation" className="text-sm font-medium text-foreground">
                    Rotation
                  </Label>
                  <input
                    type="number"
                    min={0}
                    max={360}
                    value={rotationInputValue}
                    onChange={(e) => {
                      setRotationInputValue(e.target.value);
                    }}
                    onBlur={(e) => {
                      const val = parseInt(e.target.value);
                      if (isNaN(val)) {
                        setRotationInputValue(config.rotation.toString());
                      } else {
                        const clamped = Math.max(0, Math.min(360, val % 360));
                        onConfigChange({ rotation: clamped });
                        setRotationInputValue(clamped.toString());
                      }
                    }}
                    className="w-12 h-7 px-2 text-xs font-mono text-foreground bg-background border border-input rounded-md select-text"
                    data-testid="input-rotation"
                  />
                </div>
                <Slider
                  id="rotation"
                  min={0}
                  max={360}
                  step={1}
                  value={[config.rotation]}
                  onValueChange={([value]) => onConfigChange({ rotation: value })}
                  data-testid="slider-rotation"
                />
              </div>

              {/* Randomize Rotation Checkbox */}
              <div className="flex items-center space-x-2 px-1">
                <Checkbox
                  id="randomize-rotation"
                  checked={config.randomizeRotation}
                  onCheckedChange={(checked) => onConfigChange({ randomizeRotation: checked as boolean })}
                  data-testid="checkbox-randomize-rotation"
                />
                <Label
                  htmlFor="randomize-rotation"
                  className="text-xs font-medium text-foreground cursor-pointer"
                >
                  randomize rotation when animating
                </Label>
              </div>

              {/* Random Rotation Variation Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="random-rotation-variation" className="text-sm font-medium text-foreground">
                    Rotation Variation
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-random-rotation-variation-value">
                    {Math.round(config.randomRotationVariation)}%
                  </span>
                </div>
                <Slider
                  id="random-rotation-variation"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.randomRotationVariation]}
                  onValueChange={([value]) => onConfigChange({ randomRotationVariation: value })}
                  data-testid="slider-random-rotation-variation"
                />
              </div>

              {/* Spiral Segments Slider (Only for spiral shape) */}
              {config.shape === 'spiral' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="spiral-segments" className="text-sm font-medium text-foreground">
                      Spiral Detail
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-spiral-segments-value">
                      {config.spiralSegments}
                    </span>
                  </div>
                  <Slider
                    id="spiral-segments"
                    min={1}
                    max={100}
                    step={1}
                    value={[config.spiralSegments]}
                    onValueChange={([value]) => onConfigChange({ spiralSegments: value })}
                    data-testid="slider-spiral-segments"
                  />
                </div>
              )}

              {/* Polygon Sides Slider (Only for hexagon shape) */}
              {config.shape === 'hexagon' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="polygon-sides" className="text-sm font-medium text-foreground">
                          Polygon Sides
                        </Label>
                        <input
                          type="number"
                          min={3}
                          max={22}
                          value={config.polygonSides}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) {
                              const clamped = Math.max(3, Math.min(22, val));
                              onConfigChange({ polygonSides: clamped });
                            }
                          }}
                          className="w-16 h-7 px-2 text-xs font-mono text-foreground bg-background border border-input rounded-md"
                          data-testid="input-polygon-sides"
                        />
                      </div>
                      <Slider
                        id="polygon-sides"
                        min={3}
                        max={22}
                        step={1}
                        value={[config.polygonSides]}
                        onValueChange={([value]) => onConfigChange({ polygonSides: value })}
                        data-testid="slider-polygon-sides"
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="polygon-rotation" className="text-sm font-medium text-foreground">
                          Rotation Degrees
                        </Label>
                        <input
                          type="number"
                          min={0}
                          max={360}
                          value={config.rotation}
                          onChange={(e) => {
                            const val = parseInt(e.target.value);
                            if (!isNaN(val)) {
                              const clamped = Math.max(0, Math.min(360, val));
                              onConfigChange({ rotation: clamped });
                            }
                          }}
                          className="w-16 h-7 px-2 text-xs font-mono text-foreground bg-background border border-input rounded-md"
                          data-testid="input-polygon-rotation"
                        />
                      </div>
                      <Slider
                        id="polygon-rotation"
                        min={0}
                        max={360}
                        step={1}
                        value={[config.rotation]}
                        onValueChange={([value]) => onConfigChange({ rotation: value })}
                        data-testid="slider-polygon-rotation"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="repeat-polygon" className="text-sm font-medium text-foreground">
                        Repeat Polygon
                      </Label>
                      <span className="text-xs font-mono text-muted-foreground" data-testid="text-repeat-polygon-value">
                        {config.repeatPolygon}
                      </span>
                    </div>
                    <Slider
                      id="repeat-polygon"
                      min={1}
                      max={3}
                      step={1}
                      value={[config.repeatPolygon]}
                      onValueChange={([value]) => onConfigChange({ repeatPolygon: value })}
                      data-testid="slider-repeat-polygon"
                    />
                  </div>

                  {/* Polygon Vertex Dots Toggle */}
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="enable-polygon-vertex-dots"
                      checked={config.enablePolygonVertexDots}
                      onCheckedChange={(checked) => onConfigChange({ enablePolygonVertexDots: checked === true })}
                      data-testid="checkbox-enable-polygon-vertex-dots"
                    />
                    <Label
                      htmlFor="enable-polygon-vertex-dots"
                      className="text-sm font-medium text-foreground cursor-pointer"
                    >
                      Vertex Dots
                    </Label>
                  </div>

                  {/* Polygon Vertex Dots Controls (Only when enabled) */}
                  {config.enablePolygonVertexDots && (
                    <>
                      {/* Constrain Dots Checkbox */}
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="constrain-polygon-vertex-dots"
                          checked={config.constrainPolygonVertexDots}
                          onCheckedChange={(checked) => onConfigChange({ constrainPolygonVertexDots: checked === true })}
                          data-testid="checkbox-constrain-polygon-vertex-dots"
                        />
                        <Label
                          htmlFor="constrain-polygon-vertex-dots"
                          className="text-sm font-medium text-foreground cursor-pointer"
                        >
                          Constrain Dimensions
                        </Label>
                      </div>

                      {/* Vertex Dot Width Slider */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="polygon-vertex-dot-width" className="text-sm font-medium text-foreground">
                            Dot Width
                          </Label>
                          <span className="text-xs font-mono text-muted-foreground" data-testid="text-polygon-vertex-dot-width-value">
                            {config.polygonVertexDotWidth}
                          </span>
                        </div>
                        <Slider
                          id="polygon-vertex-dot-width"
                          min={2}
                          max={100}
                          step={1}
                          value={[config.polygonVertexDotWidth]}
                          onValueChange={([value]) => {
                            if (config.constrainPolygonVertexDots) {
                              onConfigChange({ polygonVertexDotWidth: value, polygonVertexDotHeight: value });
                            } else {
                              onConfigChange({ polygonVertexDotWidth: value });
                            }
                          }}
                          data-testid="slider-polygon-vertex-dot-width"
                        />
                      </div>

                      {/* Vertex Dot Height Slider */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="polygon-vertex-dot-height" className="text-sm font-medium text-foreground">
                            Dot Height
                          </Label>
                          <span className="text-xs font-mono text-muted-foreground" data-testid="text-polygon-vertex-dot-height-value">
                            {config.polygonVertexDotHeight}
                          </span>
                        </div>
                        <Slider
                          id="polygon-vertex-dot-height"
                          min={2}
                          max={100}
                          step={1}
                          value={[config.polygonVertexDotHeight]}
                          onValueChange={([value]) => {
                            if (config.constrainPolygonVertexDots) {
                              onConfigChange({ polygonVertexDotHeight: value, polygonVertexDotWidth: value });
                            } else {
                              onConfigChange({ polygonVertexDotHeight: value });
                            }
                          }}
                          data-testid="slider-polygon-vertex-dot-height"
                        />
                      </div>

                      {/* Vertex Dot Opacity Slider */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label htmlFor="polygon-vertex-dot-opacity" className="text-sm font-medium text-foreground">
                            Dot Opacity
                          </Label>
                          <span className="text-xs font-mono text-muted-foreground" data-testid="text-polygon-vertex-dot-opacity-value">
                            {(config.polygonVertexDotOpacity * 100).toFixed(0)}%
                          </span>
                        </div>
                        <Slider
                          id="polygon-vertex-dot-opacity"
                          min={0}
                          max={1}
                          step={0.01}
                          value={[config.polygonVertexDotOpacity]}
                          onValueChange={([value]) => onConfigChange({ polygonVertexDotOpacity: value })}
                          data-testid="slider-polygon-vertex-dot-opacity"
                        />
                      </div>

                      {/* Vertex Dot Color Picker */}
                      <div className="space-y-2">
                        <Label htmlFor="polygon-vertex-dot-color" className="text-sm font-medium text-foreground">
                          Dot Color
                        </Label>
                        <input
                          id="polygon-vertex-dot-color"
                          type="color"
                          value={config.polygonVertexDotColor}
                          onChange={(e) => onConfigChange({ polygonVertexDotColor: e.target.value })}
                          className="w-full h-8 rounded-md border border-card-border shadow-sm cursor-pointer"
                          data-testid="input-polygon-vertex-dot-color"
                        />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <Separator />

          {/* Grid Overlay */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="enable-grid"
                checked={config.enableGrid}
                onCheckedChange={(checked) => onConfigChange({ enableGrid: checked === true, ...(checked === false && { gridSnapMode: 'none' }) })}
                data-testid="checkbox-enable-grid"
              />
              <Label
                htmlFor="enable-grid"
                className="text-sm font-medium text-foreground cursor-pointer"
              >
                Grid Overlay
              </Label>
            </div>

            {config.enableGrid && (
              <>
                {/* Grid Spacing Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="grid-spacing" className="text-sm font-medium text-foreground">
                      Grid Spacing
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-grid-spacing-value">
                      {config.gridSpacing}px
                    </span>
                  </div>
                  <Slider
                    id="grid-spacing"
                    min={5}
                    max={1000}
                    step={1}
                    value={[config.gridSpacing]}
                    onValueChange={([value]) => onConfigChange({ gridSpacing: value })}
                    data-testid="slider-grid-spacing"
                  />
                </div>

                {/* Grid Line Width Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="grid-line-width" className="text-sm font-medium text-foreground">
                      Grid Line Width
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-grid-line-width-value">
                      {config.gridLineWidth}px
                    </span>
                  </div>
                  <Slider
                    id="grid-line-width"
                    min={1}
                    max={50}
                    step={1}
                    value={[config.gridLineWidth]}
                    onValueChange={([value]) => onConfigChange({ gridLineWidth: value })}
                    data-testid="slider-grid-line-width"
                  />
                </div>

                {/* Grid Colors */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="grid-vertical-color" className="text-sm font-medium text-foreground">
                      Vertical Lines
                    </Label>
                    <input
                      id="grid-vertical-color"
                      type="color"
                      value={config.gridVerticalColor}
                      onChange={(e) => onConfigChange({ gridVerticalColor: e.target.value })}
                      className="w-full h-8 rounded-md border border-card-border shadow-sm cursor-pointer"
                      data-testid="input-grid-vertical-color"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="grid-horizontal-color" className="text-sm font-medium text-foreground">
                      Horizontal Lines
                    </Label>
                    <input
                      id="grid-horizontal-color"
                      type="color"
                      value={config.gridHorizontalColor}
                      onChange={(e) => onConfigChange({ gridHorizontalColor: e.target.value })}
                      className="w-full h-8 rounded-md border border-card-border shadow-sm cursor-pointer"
                      data-testid="input-grid-horizontal-color"
                    />
                  </div>
                </div>

                {/* Grid Opacity Slider */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="grid-opacity" className="text-sm font-medium text-foreground">
                      Grid Opacity
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-grid-opacity-value">
                      {Math.round(config.gridOpacity * 100)}%
                    </span>
                  </div>
                  <Slider
                    id="grid-opacity"
                    min={0}
                    max={1}
                    step={0.05}
                    value={[config.gridOpacity]}
                    onValueChange={([value]) => onConfigChange({ gridOpacity: value })}
                    data-testid="slider-grid-opacity"
                  />
                </div>

                {/* Grid Snap Mode */}
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-foreground">Snap to Grid</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant={config.gridSnapMode === 'none' ? 'default' : 'outline'}
                      onClick={() => {
                        onConfigChange({ gridSnapMode: 'none' });
                        onRerandomizePositions();
                      }}
                      data-testid="button-grid-snap-none"
                    >
                      none
                    </Button>
                    <Button
                      size="sm"
                      variant={config.gridSnapMode === 'intersections' ? 'default' : 'outline'}
                      onClick={() => {
                        onConfigChange({ gridSnapMode: 'intersections' });
                        onRerandomizePositions();
                      }}
                      data-testid="button-grid-snap-intersections"
                    >
                      intersect
                    </Button>
                    <Button
                      size="sm"
                      variant={config.gridSnapMode === 'squares' ? 'default' : 'outline'}
                      onClick={() => {
                        onConfigChange({ gridSnapMode: 'squares' });
                        onRerandomizePositions();
                      }}
                      data-testid="button-grid-snap-squares"
                    >
                      squares
                    </Button>
                    <Button
                      size="sm"
                      variant={config.gridSnapMode === 'center-intersections' ? 'default' : 'outline'}
                      onClick={() => {
                        onConfigChange({ gridSnapMode: 'center-intersections' });
                        onRerandomizePositions();
                      }}
                      data-testid="button-grid-snap-center"
                    >
                      center
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          <Separator />

          {/* Symmetry Controls */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Symmetry</h2>
            
            <div className="space-y-2">
              <Label className="text-sm font-medium text-foreground">Pattern Type</Label>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  variant={config.symmetry === 'none' ? 'default' : 'outline'}
                  className="w-full"
                  onClick={() => onConfigChange({ symmetry: 'none' })}
                  data-testid="button-symmetry-none"
                >
                  Random
                </Button>
                <Button
                  variant={config.symmetry === 'p3' ? 'default' : 'outline'}
                  className="w-full"
                  onClick={() => onConfigChange({ symmetry: 'p3' })}
                  data-testid="button-symmetry-p3"
                >
                  3-Way
                </Button>
                <Button
                  variant={config.symmetry === 'p4m' ? 'default' : 'outline'}
                  className="w-full"
                  onClick={() => onConfigChange({ symmetry: 'p4m' })}
                  data-testid="button-symmetry-p4m"
                >
                  4-Way Mirror
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {config.symmetry === 'none' 
                  ? 'Random organic placement' 
                  : config.symmetry === 'p3'
                  ? 'Triangular symmetry with 3-fold rotation'
                  : 'Kaleidoscope symmetry with 4-fold rotation and mirrors'}
              </p>
            </div>
          </div>

          <Separator />

          {/* Color Controls */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Colors</h2>
            
            <div className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="color-variation" className="text-sm font-medium text-foreground">
                  Color Variation
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-color-variation-value">
                  {(config.colorVariation * 100).toFixed(0)}%
                </span>
              </div>
              <Slider
                id="color-variation"
                min={0}
                max={1}
                step={0.01}
                value={[config.colorVariation]}
                onValueChange={([value]) => onConfigChange({ colorVariation: value })}
                data-testid="slider-color-variation"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="outline-color-variation" className="text-sm font-medium text-foreground">
                  Outline Color Variation
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-outline-color-variation-value">
                  {(config.outlineColorVariation * 100).toFixed(0)}%
                </span>
              </div>
              <Slider
                id="outline-color-variation"
                min={0}
                max={1}
                step={0.01}
                value={[config.outlineColorVariation]}
                onValueChange={([value]) => onConfigChange({ outlineColorVariation: value })}
                data-testid="slider-outline-color-variation"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="raindropColor" className="text-sm font-medium text-foreground">
                Raindrop Color
              </Label>
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-md border border-card-border shadow-sm"
                  style={{ backgroundColor: config.raindropColor }}
                  data-testid="swatch-raindrop"
                />
                <input
                  id="raindropColor"
                  type="color"
                  value={config.raindropColor}
                  onChange={(e) => onConfigChange({ raindropColor: e.target.value })}
                  className="h-10 flex-1 rounded-md border border-input bg-background cursor-pointer"
                  data-testid="input-raindrop-color"
                />
              </div>
              <p className="text-xs font-mono text-muted-foreground" data-testid="text-raindrop-hex">
                {config.raindropColor.toUpperCase()}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="alternativeFillColor" className="text-sm font-medium text-foreground">
                Alternative Fill Color
              </Label>
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-md border border-card-border shadow-sm"
                  style={{ backgroundColor: config.alternativeFillColor || '#FF6B35' }}
                  data-testid="swatch-alternative-fill"
                />
                <input
                  id="alternativeFillColor"
                  type="color"
                  value={config.alternativeFillColor || '#FF6B35'}
                  onChange={(e) => onConfigChange({ alternativeFillColor: e.target.value })}
                  className="h-10 flex-1 rounded-md border border-input bg-background cursor-pointer"
                  data-testid="input-alternative-fill-color"
                />
              </div>
              <p className="text-xs font-mono text-muted-foreground" data-testid="text-alternative-fill-hex">
                {(config.alternativeFillColor || '#FF6B35').toUpperCase()}
              </p>
            </div>
            </div>

            {/* Fill Color Alternate Probability Slider */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="fill-color-alt-prob" className="text-sm font-medium text-foreground">
                  Fill Color Alternate Probability
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-fill-color-alt-prob-value">
                  {Math.round((config.fillColorAlternateProbability ?? 0) * 100)}%
                </span>
              </div>
              <Slider
                id="fill-color-alt-prob"
                min={0}
                max={1}
                step={0.05}
                value={[config.fillColorAlternateProbability ?? 0]}
                onValueChange={([value]) => onConfigChange({ fillColorAlternateProbability: value })}
                data-testid="slider-fill-color-alt-prob"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="backgroundColor" className="text-xs font-medium text-foreground">
                  Background
                </Label>
                <div className="flex items-center gap-1.5">
                  <div
                    className="w-6 h-6 rounded-md border border-card-border shadow-sm"
                    style={{ backgroundColor: config.backgroundColor }}
                    data-testid="swatch-background"
                  />
                  <input
                    id="backgroundColor"
                    type="color"
                    value={config.backgroundColor}
                    onChange={(e) => onConfigChange({ backgroundColor: e.target.value })}
                    className="h-6 flex-1 rounded-md border border-input bg-background cursor-pointer"
                    data-testid="input-background-color"
                  />
                </div>
                <p className="text-xs font-mono text-muted-foreground" data-testid="text-background-hex">
                  {config.backgroundColor.toUpperCase()}
                </p>
              </div>

              <div className="space-y-1">
                <Label htmlFor="outlineColor" className="text-xs font-medium text-foreground">
                  Outline
                </Label>
                <div className="flex items-center gap-1.5">
                  <div
                    className="w-6 h-6 rounded-md border border-card-border shadow-sm"
                    style={{ backgroundColor: config.outlineColor }}
                    data-testid="swatch-outline"
                  />
                  <input
                    id="outlineColor"
                    type="color"
                    value={config.outlineColor}
                    onChange={(e) => onConfigChange({ outlineColor: e.target.value })}
                    className="h-6 flex-1 rounded-md border border-input bg-background cursor-pointer"
                    data-testid="input-outline-color"
                  />
                </div>
                <p className="text-xs font-mono text-muted-foreground" data-testid="text-outline-color-hex">
                  {config.outlineColor.toUpperCase()}
                </p>
              </div>

              <div className="space-y-1">
                <Label htmlFor="polygonVertexDotColor" className="text-xs font-medium text-foreground">
                  Vertex
                </Label>
                <div className="flex items-center gap-1.5">
                  <div
                    className="w-6 h-6 rounded-md border border-card-border shadow-sm"
                    style={{ backgroundColor: config.polygonVertexDotColor }}
                    data-testid="swatch-vertex"
                  />
                  <input
                    id="polygonVertexDotColor"
                    type="color"
                    value={config.polygonVertexDotColor}
                    onChange={(e) => onConfigChange({ polygonVertexDotColor: e.target.value })}
                    className="h-6 flex-1 rounded-md border border-input bg-background cursor-pointer"
                    data-testid="input-vertex-color"
                  />
                </div>
                <p className="text-xs font-mono text-muted-foreground" data-testid="text-vertex-hex">
                  {config.polygonVertexDotColor.toUpperCase()}
                </p>
              </div>
            </div>
            </div>
          </div>

          <Separator />

          {/* Animation Controls */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Animation</h2>
            
            <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="density" className="text-sm font-medium text-foreground">
                  Density
                </Label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={densityInputValue}
                  onChange={(e) => {
                    setDensityInputValue(e.target.value);
                  }}
                  onBlur={(e) => {
                    const val = parseInt(e.target.value);
                    if (isNaN(val)) {
                      setDensityInputValue(config.density.toString());
                    } else {
                      const clamped = Math.max(1, Math.min(500, val));
                      onConfigChange({ density: clamped });
                      setDensityInputValue(clamped.toString());
                    }
                  }}
                  className="w-16 h-7 px-2 text-xs font-mono text-foreground bg-background border border-input rounded-md"
                  data-testid="input-density"
                />
              </div>
              <Slider
                id="density"
                min={1}
                max={500}
                step={10}
                value={[config.density]}
                onValueChange={([value]) => onConfigChange({ density: value })}
                data-testid="slider-density"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="speed" className="text-sm font-medium text-foreground">
                  Speed
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-speed-value">
                  {config.speed.toFixed(1)}
                </span>
              </div>
              <Slider
                id="speed"
                min={0.1}
                max={10}
                step={0.1}
                value={[config.speed]}
                onValueChange={([value]) => onConfigChange({ speed: value })}
                data-testid="slider-speed"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="opacity" className="text-sm font-medium text-foreground">
                  Opacity
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-opacity-value">
                  {config.opacity.toFixed(2)}
                </span>
              </div>
              <Slider
                id="opacity"
                min={0.1}
                max={1}
                step={0.01}
                value={[config.opacity]}
                onValueChange={([value]) => onConfigChange({ opacity: value })}
                data-testid="slider-opacity"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="wind-speed" className="text-sm font-medium text-foreground">
                  Wind Speed
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-wind-speed-value">
                  {config.windSpeed.toFixed(1)}
                </span>
              </div>
              <Slider
                id="wind-speed"
                min={-5}
                max={5}
                step={0.1}
                value={[config.windSpeed]}
                onValueChange={([value]) => onConfigChange({ windSpeed: value })}
                data-testid="slider-wind-speed"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sine-wave-amplitude" className="text-sm font-medium text-foreground">
                  Sine Wave Amplitude
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-sine-wave-amplitude-value">
                  {config.sineWaveAmplitude.toFixed(0)}px
                </span>
              </div>
              <Slider
                id="sine-wave-amplitude"
                min={0}
                max={200}
                step={1}
                value={[config.sineWaveAmplitude]}
                onValueChange={([value]) => onConfigChange({ sineWaveAmplitude: value })}
                data-testid="slider-sine-wave-amplitude"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sine-wave-frequency" className="text-sm font-medium text-foreground">
                  Sine Wave Frequency
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-sine-wave-frequency-value">
                  {config.sineWaveFrequency.toFixed(1)}
                </span>
              </div>
              <Slider
                id="sine-wave-frequency"
                min={0}
                max={10}
                step={0.1}
                value={[config.sineWaveFrequency]}
                onValueChange={([value]) => onConfigChange({ sineWaveFrequency: value })}
                data-testid="slider-sine-wave-frequency"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sine-wave-angle" className="text-sm font-medium text-foreground">
                  Sine Wave Angle
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-sine-wave-angle-value">
                  {config.sineWaveAngle.toFixed(0)}°
                </span>
              </div>
              <Slider
                id="sine-wave-angle"
                min={0}
                max={360}
                step={1}
                value={[config.sineWaveAngle]}
                onValueChange={([value]) => onConfigChange({ sineWaveAngle: value })}
                data-testid="slider-sine-wave-angle"
              />
            </div>

            {/* Spacing Control (Static Non-Overlap Mode Only) */}
            {config.mode === 'static-non-overlap' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="spacing-multiplier" className="text-sm font-medium text-foreground">
                    Shape Spacing
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-spacing-multiplier-value">
                    {config.spacingMultiplier.toFixed(2)}x
                  </span>
                </div>
                <Slider
                  id="spacing-multiplier"
                  min={0.1}
                  max={3}
                  step={0.1}
                  value={[config.spacingMultiplier]}
                  onValueChange={([value]) => onConfigChange({ spacingMultiplier: value })}
                  data-testid="slider-spacing-multiplier"
                />
                <p className="text-xs text-muted-foreground">
                  {config.spacingMultiplier < 0.5 ? 'Very close together' : config.spacingMultiplier < 1 ? 'Close together' : config.spacingMultiplier < 1.5 ? 'Normal spacing' : config.spacingMultiplier < 2.5 ? 'Far apart' : 'Very far apart'}
                </p>
              </div>
            )}
            </div>
          </div>

          <Separator />


          {/* Mezzotint Overlay */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Mezzotint Overlay</h2>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="enable-mezzotint"
                  checked={config.enableMezzotint}
                  onCheckedChange={(checked) => onConfigChange({ enableMezzotint: checked === true })}
                  data-testid="checkbox-enable-mezzotint"
                />
                <Label
                  htmlFor="enable-mezzotint"
                  className="text-xs font-medium text-foreground cursor-pointer"
                >
                  Enable
                </Label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="mezzotint-color" className="text-sm font-medium text-foreground">
                  Mezzotint Color
                </Label>
                <Input
                  id="mezzotint-color"
                  type="color"
                  value={config.mezzotintColor}
                  onChange={(e) => onConfigChange({ mezzotintColor: e.target.value })}
                  className="h-9"
                  disabled={!config.enableMezzotint}
                  data-testid="input-mezzotint-color"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="mezzotint-intensity" className="text-sm font-medium text-foreground">
                    Intensity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-mezzotint-intensity-value">
                    {config.mezzotintIntensity.toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="mezzotint-intensity"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.mezzotintIntensity]}
                  onValueChange={([value]) => onConfigChange({ mezzotintIntensity: value })}
                  disabled={!config.enableMezzotint}
                  data-testid="slider-mezzotint-intensity"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="mezzotint-dot-size" className="text-sm font-medium text-foreground">
                    Dot Size
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-mezzotint-dot-size-value">
                    {config.mezzotintDotSize.toFixed(1)}px
                  </span>
                </div>
                <Slider
                  id="mezzotint-dot-size"
                  min={1}
                  max={10}
                  step={0.5}
                  value={[config.mezzotintDotSize]}
                  onValueChange={([value]) => onConfigChange({ mezzotintDotSize: value })}
                  disabled={!config.enableMezzotint}
                  data-testid="slider-mezzotint-dot-size"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="mezzotint-clumping" className="text-sm font-medium text-foreground">
                    Clumping
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-mezzotint-clumping-value">
                    {config.mezzotintClumping.toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="mezzotint-clumping"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.mezzotintClumping]}
                  onValueChange={([value]) => onConfigChange({ mezzotintClumping: value })}
                  disabled={!config.enableMezzotint}
                  data-testid="slider-mezzotint-clumping"
                />
              </div>
            </div>
          </div>

          <Separator />

          {/* Noise Filter (Pause Only) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Noise Filter</h2>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="enable-noise-filter"
                  checked={config.enableNoiseFilter}
                  onCheckedChange={(checked) => {
                    if (checked === true) {
                      // Auto-set noise values to 90% when enabling
                      onConfigChange({ 
                        enableNoiseFilter: true,
                        noisePercentage: 90,
                        noiseOpacity: 0.9
                      });
                    } else {
                      onConfigChange({ enableNoiseFilter: false });
                    }
                  }}
                  data-testid="checkbox-enable-noise-filter"
                />
                <Label
                  htmlFor="enable-noise-filter"
                  className="text-xs font-medium text-foreground cursor-pointer"
                >
                  Enable (pause only)
                </Label>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="noise-pixel-size" className="text-sm font-medium text-foreground">
                    Pixel Size
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-noise-pixel-size-value">
                    {config.noisePixelSize.toFixed(0)}px
                  </span>
                </div>
                <Slider
                  id="noise-pixel-size"
                  min={1}
                  max={50}
                  step={1}
                  value={[config.noisePixelSize]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    if (noiseDebounceRef.current) clearTimeout(noiseDebounceRef.current);
                    noiseDebounceRef.current = setTimeout(() => {
                      onConfigChange({ noisePixelSize: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 500);
                  }}
                  disabled={!config.enableNoiseFilter}
                  data-testid="slider-noise-pixel-size"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="noise-percentage" className="text-sm font-medium text-foreground">
                    Noise %
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-noise-percentage-value">
                    {config.noisePercentage.toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="noise-percentage"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.noisePercentage]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    if (noiseDebounceRef.current) clearTimeout(noiseDebounceRef.current);
                    noiseDebounceRef.current = setTimeout(() => {
                      onConfigChange({ noisePercentage: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableNoiseFilter}
                  data-testid="slider-noise-percentage"
                />
              </div>

              <div className="space-y-2 col-span-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="noise-opacity" className="text-sm font-medium text-foreground">
                    Noise Opacity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-noise-opacity-value">
                    {(config.noiseOpacity * 100).toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="noise-opacity"
                  min={0}
                  max={1}
                  step={0.05}
                  value={[config.noiseOpacity]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    if (noiseDebounceRef.current) clearTimeout(noiseDebounceRef.current);
                    noiseDebounceRef.current = setTimeout(() => {
                      onConfigChange({ noiseOpacity: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableNoiseFilter}
                  data-testid="slider-noise-opacity"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="noise-frequency-variation" className="text-sm font-medium text-foreground">
                    Frequency Variation
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-noise-frequency-variation-value">
                    {config.noiseFrequencyVariation.toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="noise-frequency-variation"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.noiseFrequencyVariation]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    if (noiseDebounceRef.current) clearTimeout(noiseDebounceRef.current);
                    noiseDebounceRef.current = setTimeout(() => {
                      onConfigChange({ noiseFrequencyVariation: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableNoiseFilter}
                  data-testid="slider-noise-frequency-variation"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="noise-clumping" className="text-sm font-medium text-foreground">
                    Clumping
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-noise-clumping-value">
                    {config.noiseClumping.toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="noise-clumping"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.noiseClumping]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    if (noiseDebounceRef.current) clearTimeout(noiseDebounceRef.current);
                    noiseDebounceRef.current = setTimeout(() => {
                      onConfigChange({ noiseClumping: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableNoiseFilter}
                  data-testid="slider-noise-clumping"
                />
              </div>

            </div>
          </div>

          <Separator />

          {/* Dithering (Independent) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Dithering</h2>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="enable-dithering"
                  checked={config.enableDithering}
                  onCheckedChange={(checked) => {
                    if (checked === true) {
                      // Auto-set both sliders to 90% when enabling
                      onConfigChange({ 
                        enableDithering: true,
                        ditherIntensity: 90,
                        ditherDotSize: 50
                      });
                    } else {
                      onConfigChange({ enableDithering: false });
                    }
                  }}
                  data-testid="checkbox-enable-dithering"
                />
                <Label
                  htmlFor="enable-dithering"
                  className="text-xs font-medium text-foreground cursor-pointer"
                >
                  Enable
                </Label>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="dither-dot-size" className="text-sm font-medium text-foreground">
                    Dot Size
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-dither-dot-size-value">
                    {(config.ditherDotSize ?? 2)}px
                  </span>
                </div>
                <Slider
                  id="dither-dot-size"
                  min={0}
                  max={1000}
                  step={1}
                  value={[config.ditherDotSize ?? 50]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    // Clear previous timeout
                    if (ditherDebounceRef.current) {
                      clearTimeout(ditherDebounceRef.current);
                    }
                    // Set new timeout - only update config after 11ms of no movement
                    ditherDebounceRef.current = setTimeout(() => {
                      onConfigChange({ ditherDotSize: Math.max(0, Math.round(value)) });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableDithering}
                  data-testid="slider-dither-dot-size"
                />
                <Input
                  type="number"
                  min={0}
                  max={1000}
                  value={config.ditherDotSize ?? 2}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    if (!isNaN(val) && val >= 0 && val <= 1000) {
                      onConfigChange({ ditherDotSize: val });
                    }
                  }}
                  disabled={!config.enableDithering}
                  className="w-20"
                  data-testid="input-dither-dot-size"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="dither-intensity" className="text-sm font-medium text-foreground">
                    Intensity
                  </Label>
                  <span className="text-xs font-mono text-muted-foreground" data-testid="text-dither-intensity-value">
                    {(config.ditherIntensity ?? 0).toFixed(0)}%
                  </span>
                </div>
                <Slider
                  id="dither-intensity"
                  min={0}
                  max={100}
                  step={1}
                  value={[config.ditherIntensity ?? 0]}
                  onValueChange={([value]) => {
                    setIsAdjustingPostEffects(true);
                    onAdjustingPostEffectsChange?.(true);
                    // Clear previous timeout
                    if (ditherDebounceRef.current) {
                      clearTimeout(ditherDebounceRef.current);
                    }
                    // Set new timeout - only update config after 500ms of no movement
                    ditherDebounceRef.current = setTimeout(() => {
                      onConfigChange({ ditherIntensity: value });
                      setIsAdjustingPostEffects(false);
                      onAdjustingPostEffectsChange?.(false);
                    }, 11);
                  }}
                  disabled={!config.enableDithering}
                  data-testid="slider-dither-intensity"
                />
              </div>
            </div>
          </div>

          <Separator />

          {/* Graphic Effects */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Graphic Effects</h2>
            
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-silhouette" className="text-sm font-medium text-foreground">
                  Silhouette
                </Label>
                <Checkbox
                  id="enable-silhouette"
                  checked={config.enableSilhouette}
                  onCheckedChange={(checked) => onConfigChange({ enableSilhouette: checked === true })}
                  data-testid="checkbox-enable-silhouette"
                />
              </div>
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-glow" className="text-sm font-medium text-foreground">
                  Glow
                </Label>
                <Checkbox
                  id="enable-glow"
                  checked={config.enableGlow}
                  onCheckedChange={(checked) => onConfigChange({ enableGlow: checked === true })}
                  data-testid="checkbox-enable-glow"
                />
              </div>

              {config.enableGlow && (
                <div className="space-y-2 pl-4 border-l-2 border-slate-600">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="glow-intensity" className="text-sm font-medium text-foreground">
                      Halo Intensity
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-glow-intensity-value">
                      {(config.glowIntensity ?? 30).toFixed(0)}%
                    </span>
                  </div>
                  <Slider
                    id="glow-intensity"
                    min={0}
                    max={100}
                    step={1}
                    value={[config.glowIntensity ?? 30]}
                    onValueChange={([value]) => onConfigChange({ glowIntensity: value })}
                    data-testid="slider-glow-intensity"
                  />
                </div>
              )}
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-inversion" className="text-sm font-medium text-foreground">
                  Inversion
                </Label>
                <Checkbox
                  id="enable-inversion"
                  checked={config.enableInversion}
                  onCheckedChange={(checked) => onConfigChange({ enableInversion: checked === true })}
                  data-testid="checkbox-enable-inversion"
                />
              </div>
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-scratches" className="text-sm font-medium text-foreground">
                  Scratches
                </Label>
                <Checkbox
                  id="enable-scratches"
                  checked={config.enableScratch}
                  onCheckedChange={(checked) => onConfigChange({ enableScratch: checked === true })}
                  data-testid="checkbox-enable-scratches"
                />
              </div>
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-dust" className="text-sm font-medium text-foreground">
                  Dust & Debris
                </Label>
                <Checkbox
                  id="enable-dust"
                  checked={config.enableDust}
                  onCheckedChange={(checked) => onConfigChange({ enableDust: checked === true })}
                  data-testid="checkbox-enable-dust"
                />
              </div>
              
              {config.enableDust && (
                <div className="space-y-2 pl-4 border-l-2 border-slate-600">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="dust-intensity" className="text-sm font-medium text-foreground">
                      Dust Amount
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-dust-intensity-value">
                      {config.dustIntensity.toFixed(0)}%
                    </span>
                  </div>
                  <Slider
                    id="dust-intensity"
                    min={0}
                    max={100}
                    step={1}
                    value={[config.dustIntensity]}
                    onValueChange={([value]) => onConfigChange({ dustIntensity: value })}
                    data-testid="slider-dust-intensity"
                  />
                  
                  <div className="flex items-center justify-between">
                    <Label htmlFor="dust-size" className="text-sm font-medium text-foreground">
                      Dust Size
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-dust-size-value">
                      {config.dustSize.toFixed(0)}%
                    </span>
                  </div>
                  <Slider
                    id="dust-size"
                    min={0}
                    max={100}
                    step={1}
                    value={[config.dustSize]}
                    onValueChange={([value]) => onConfigChange({ dustSize: value })}
                    data-testid="slider-dust-size"
                  />
                </div>
              )}
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-solarization" className="text-sm font-medium text-foreground">
                  Solarization (Man Ray)
                </Label>
                <Checkbox
                  id="enable-solarization"
                  checked={config.enableSolarization}
                  onCheckedChange={(checked) => onConfigChange({ enableSolarization: checked === true })}
                  data-testid="checkbox-enable-solarization"
                />
              </div>
              
              <div className="flex items-center justify-between">
                <Label htmlFor="enable-hsl-shift" className="text-sm font-medium text-foreground">
                  HSL Shift
                </Label>
                <Checkbox
                  id="enable-hsl-shift"
                  checked={config.enableHSLShift}
                  onCheckedChange={(checked) => onConfigChange({ enableHSLShift: checked === true })}
                  data-testid="checkbox-enable-hsl-shift"
                />
              </div>
              
              {config.enableHSLShift && (
                <div className="space-y-2 pl-4 border-l-2 border-slate-600">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="hue-shift" className="text-sm font-medium text-foreground">
                      Hue
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-hue-value">
                      {config.hueShift.toFixed(0)}°
                    </span>
                  </div>
                  <Slider
                    id="hue-shift"
                    min={-180}
                    max={180}
                    step={1}
                    value={[config.hueShift]}
                    onValueChange={([value]) => onConfigChange({ hueShift: value })}
                    data-testid="slider-hue-shift"
                  />
                  
                  <div className="flex items-center justify-between">
                    <Label htmlFor="saturation-shift" className="text-sm font-medium text-foreground">
                      Saturation
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-saturation-value">
                      {config.saturationShift.toFixed(0)}%
                    </span>
                  </div>
                  <Slider
                    id="saturation-shift"
                    min={-100}
                    max={100}
                    step={1}
                    value={[config.saturationShift]}
                    onValueChange={([value]) => onConfigChange({ saturationShift: value })}
                    data-testid="slider-saturation-shift"
                  />
                  
                  <div className="flex items-center justify-between">
                    <Label htmlFor="lightness-shift" className="text-sm font-medium text-foreground">
                      Lightness
                    </Label>
                    <span className="text-xs font-mono text-muted-foreground" data-testid="text-lightness-value">
                      {config.lightnessShift.toFixed(0)}%
                    </span>
                  </div>
                  <Slider
                    id="lightness-shift"
                    min={-100}
                    max={100}
                    step={1}
                    value={[config.lightnessShift]}
                    onValueChange={([value]) => onConfigChange({ lightnessShift: value })}
                    data-testid="slider-lightness-shift"
                  />
                </div>
              )}
              
              <div className="space-y-2">
                <Label htmlFor="channel-remap" className="text-sm font-medium text-foreground">
                  Channel Remap
                </Label>
                <Select value={config.channelRemap} onValueChange={(value) => onConfigChange({ channelRemap: value as any })}>
                  <SelectTrigger id="channel-remap" data-testid="select-channel-remap">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="swap-rb">Swap R/B</SelectItem>
                    <SelectItem value="swap-gr">Swap G/R</SelectItem>
                    <SelectItem value="grayscale-lum">Grayscale (Luminosity)</SelectItem>
                    <SelectItem value="grayscale-avg">Grayscale (Average)</SelectItem>
                    <SelectItem value="invert-channels">Invert Channels</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sharpening" className="text-sm font-medium text-foreground">
                  Sharpening
                </Label>
                <span className="text-xs font-mono text-muted-foreground" data-testid="text-sharpening-value">
                  {config.sharpening.toFixed(0)}%
                </span>
              </div>
              <Slider
                id="sharpening"
                min={0}
                max={100}
                step={1}
                value={[config.sharpening]}
                onValueChange={([value]) => onConfigChange({ sharpening: value })}
                data-testid="slider-sharpening"
              />
            </div>
          </div>

          <Separator />

          {/* Presets */}
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Presets</h2>
            
            {/* Save Preset */}
            <div className="space-y-2">
              <Label htmlFor="preset-name" className="text-sm font-medium text-foreground">
                Save Current Pattern
              </Label>
              <div className="flex gap-2">
                <Input
                  id="preset-name"
                  placeholder="Preset name..."
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveClick()}
                  className="flex-1"
                  data-testid="input-preset-name"
                />
                <Button
                  size="icon"
                  onClick={handleSaveClick}
                  disabled={!presetName.trim()}
                  data-testid="button-save-preset"
                >
                  <Save className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Make Master Preset Button */}
            <Button
              disabled
              className="w-full bg-blue-900 text-slate-400 cursor-not-allowed flex items-center justify-center gap-2"
              data-testid="button-make-master-preset"
            >
              <Lock className="w-4 h-4" />
              Make Master Preset
            </Button>

            {/* Saved Presets - Horizontal Rectangle Buttons */}
            {presets.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">
                  Presets ({presets.length})
                </Label>
                <div className="grid grid-cols-3 gap-0.5">
                  {presets.map((preset) => (
                    <div key={preset.id} className="flex items-center bg-slate-600 rounded overflow-hidden group">
                      <button
                        onClick={() => onLoadPreset(preset)}
                        data-testid={`button-load-preset-${preset.id}`}
                        className="flex-1 bg-slate-600 hover:bg-slate-500 active:scale-95 rounded-l text-xs text-center flex items-center justify-center font-medium transition-all px-1 py-1 text-slate-100 leading-tight"
                        title={preset.name}
                      >
                        {preset.name.substring(0, 6)}
                      </button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 p-0 rounded-none hover:bg-red-600/50 active:bg-red-700/50 flex-shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Are you sure buddy?\n\nDelete "${preset.name}"?`)) {
                            onDeletePreset(preset.id);
                          }
                        }}
                        data-testid={`button-delete-preset-${preset.id}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

        {/* Action Buttons */}
        <div className="mt-6 pt-6 border-t border-card-border space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={() => onConfigChange({ 
                mode: config.mode === 'animated' ? 'static-non-overlap' : 'animated' 
              })}
              variant={config.mode === 'static-non-overlap' ? 'default' : 'outline'}
              className="w-full"
              data-testid="button-toggle-mode"
            >
              {config.mode === 'static-non-overlap' ? (
                <>
                  <Square className="h-4 w-4 mr-1" />
                  Static
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-1" />
                  Animated
                </>
              )}
            </Button>
            <Button
              onClick={() => onConfigChange({ allowOverlap: !config.allowOverlap })}
              variant={config.allowOverlap ? 'default' : 'outline'}
              className="w-full"
              data-testid="button-toggle-overlap"
              disabled={config.mode === 'static-non-overlap'}
              title={config.mode === 'static-non-overlap' ? 'Only available in animated mode' : 'Toggle shape overlapping'}
            >
              {config.allowOverlap ? 'Overlap On' : 'Overlap Off'}
            </Button>
          </div>
          <Button
            onClick={onTogglePause}
            variant="default"
            className="w-full"
            data-testid="button-toggle-pause"
            disabled={config.mode === 'static-non-overlap'}
          >
            {isPaused ? (
              <>
                <Play className="h-4 w-4 mr-2" />
                Resume Animation
              </>
            ) : (
              <>
                <Pause className="h-4 w-4 mr-2" />
                Freeze Animation
              </>
            )}
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={onRandomize}
              variant="default"
              className="w-full"
              data-testid="button-randomize"
            >
              <Shuffle className="h-4 w-4 mr-1" />
              Randomize
            </Button>
            <Button
              onClick={onRandomizeMax}
              variant="default"
              className="w-full"
              data-testid="button-randomize-max"
              title="Randomize all sliders with extreme values (never enables mezzotint)"
            >
              <Shuffle className="h-4 w-4 mr-1" />
              Max Random
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              onClick={onExport}
              variant="default"
              className="w-full"
              data-testid="button-export"
            >
              <Download className="h-4 w-4 mr-1" />
              Export
            </Button>
            <Button
              onClick={onExportLightMode}
              variant="outline"
              className="w-full"
              data-testid="button-export-light"
              title="Export with lighter appearance (or quadruple-click canvas)"
            >
              <Download className="h-4 w-4 mr-1" />
              Light
            </Button>
          </div>
          {onToggleRain !== undefined && (
            <Button
              onClick={onToggleRain}
              variant="outline"
              className="w-full"
              data-testid="button-toggle-rain"
            >
              {showRain ? "Hide Rain" : "Show Rain"}
            </Button>
          )}
          {onImportImage && (
            <Button
              onClick={onImportImage}
              variant="outline"
              className="w-full"
              data-testid="button-import-image-raindrop"
            >
              Import Image
            </Button>
          )}
          <Button
            onClick={onReset}
            variant="outline"
            className="w-full"
            data-testid="button-reset"
          >
            Reset to Defaults
          </Button>
          <Button
            onClick={handleSaveAsDefault}
            variant="outline"
            className="w-full"
            data-testid="button-save-as-default"
            title="Copy current settings to use as app default"
          >
            <Heart className="h-4 w-4 mr-2" />
            Save as Default
          </Button>
        </div>

        <Separator className="my-4" />
        
        <div className="px-4 py-3 bg-muted/50 rounded-md text-xs text-muted-foreground space-y-2">
          <p className="font-semibold text-foreground">⚠️ If App Freezes:</p>
          <p>If the control panel or canvas crashes, quickly look for the <span className="font-mono">Start application</span> runner icon at the top of the window and hit the <span className="font-mono">X</span> button to stop it before the app fully crashes.</p>
          <p>If that doesn't work, reach out on Discord for tech support.</p>
        </div>
      </div>
    </div>
    
    {/* Master Preset Modal */}
    {showMasterPresetModal && (
      <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-lg shadow-lg p-6 max-w-sm w-full space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Save as Master Preset</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Enter a name for this preset (max 8 characters)
          </p>
          <Input
            placeholder="Preset name..."
            value={masterPresetName}
            onChange={(e) => setMasterPresetName(e.target.value.slice(0, 8))}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSaveMasterPreset();
              if (e.key === "Escape") setShowMasterPresetModal(false);
            }}
            autoFocus
            maxLength={8}
            className="dark:bg-slate-800 dark:border-slate-700 dark:text-white"
            data-testid="input-master-preset-name"
          />
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setShowMasterPresetModal(false)}
              data-testid="button-cancel-master-preset"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveMasterPreset}
              disabled={!masterPresetName.trim()}
              data-testid="button-confirm-master-preset"
            >
              Save
            </Button>
          </div>
        </div>
      </div>
    )}
    
    <TipModal isOpen={showTipModal} onClose={() => setShowTipModal(false)} />
    {/* Thermal modal for processor monitoring - shows detailed stats when thermometer button clicked */}
    <ThermalModal isOpen={showThermalModal} onClose={() => setShowThermalModal(false)} hotDuration={hotDuration} />
    </div>
  );
}
