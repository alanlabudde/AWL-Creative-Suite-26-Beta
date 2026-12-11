import { useState, useRef, useEffect, useCallback } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { createPortal } from "react-dom";
import { Link } from "wouter";
import { RaindropCanvas, type RaindropCanvasHandle } from "@/components/raindrop-canvas";
import { ControlPanel } from "@/components/control-panel";
import { HomeButton } from "@/components/home-button";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { ThermalIndicator } from "@/components/thermal-indicator";
import { ThermalModal } from "@/components/thermal-modal";
import { ExportPreviewOverlay } from "@/components/export-preview-overlay";
import { HeatWarning } from "@/components/heat-warning";
import { AudioWarning } from "@/components/audio-warning";
import { PerformanceWarning } from "@/components/performance-warning";
import { defaultConfig, raindropConfigSchema, type RaindropConfig, type Preset } from "@shared/schema";
import { thermalMonitor } from "@/lib/thermalMonitor";
import { nanoid } from "nanoid";
import { stopAllAudio } from "@/lib/separateAudioModule";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Utility to generate random number in range
const randomInRange = (min: number, max: number, step: number = 0.1): number => {
  const steps = Math.floor((max - min) / step);
  return min + Math.floor(Math.random() * (steps + 1)) * step;
};

// Utility to generate random hex color
const randomColor = (): string => {
  const hue = Math.floor(Math.random() * 360);
  const saturation = randomInRange(40, 90, 1);
  const lightness = randomInRange(30, 70, 1);
  
  // Convert HSL to hex
  const h = hue / 360;
  const s = saturation / 100;
  const l = lightness / 100;
  
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  
  const r = Math.round(hue2rgb(p, q, h + 1/3) * 255);
  const g = Math.round(hue2rgb(p, q, h) * 255);
  const b = Math.round(hue2rgb(p, q, h - 1/3) * 255);
  
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

// Utility to generate random black and white color (grayscale)
const randomBWColor = (): string => {
  const lightness = randomInRange(10, 90, 1);
  const value = Math.round(lightness * 2.55); // Convert 0-100 to 0-255
  return `#${value.toString(16).padStart(2, '0')}${value.toString(16).padStart(2, '0')}${value.toString(16).padStart(2, '0')}`;
};

// Utility to get complementary color (opposite on color wheel = hue + 180°)
const getComplementaryColor = (hexColor: string): string => {
  // Remove # if present
  const hex = hexColor.replace('#', '');
  
  // Parse hex to RGB
  const r = parseInt(hex.substring(0, 2), 16) / 255;
  const g = parseInt(hex.substring(2, 4), 16) / 255;
  const b = parseInt(hex.substring(4, 6), 16) / 255;
  
  // RGB to HSL
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  
  // Rotate hue by 180 degrees (add 0.5 to hue value)
  h = (h + 0.5) % 1;
  
  // HSL to RGB
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1/6) return p + (q - p) * 6 * t;
    if (t < 1/2) return q;
    if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  };
  
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  
  const rr = Math.round(hue2rgb(p, q, h + 1/3) * 255);
  const gg = Math.round(hue2rgb(p, q, h) * 255);
  const bb = Math.round(hue2rgb(p, q, h - 1/3) * 255);
  
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`.toUpperCase();
};

const PRESETS_KEY = "raindrop-presets";
const CONFIG_BACKUP_KEY = "raindrop-config-backup";

// Built-in presets - permanently embedded in the software
const BUILT_IN_PRESETS: Preset[] = [];

// Validate and normalize a preset
const validatePreset = (preset: any): Preset | null => {
  const normalizedPreset = {
    ...preset,
    createdAt: preset.createdAt ?? (preset as any).timestamp ?? 0,
    timestamp: undefined,
  };
  
  try {
    if (!normalizedPreset.config || !normalizedPreset.name || typeof normalizedPreset.createdAt !== 'number') {
      return null;
    }
    
    const mergedConfig = {
      ...defaultConfig,
      ...normalizedPreset.config,
    };
    
    const result = raindropConfigSchema.safeParse(mergedConfig);
    if (!result.success) {
      console.warn("Preset validation failed for:", normalizedPreset.name, "errors:", result.error.issues);
      // Still allow the preset if it has the core fields, just use merged config
      return {
        ...normalizedPreset,
        config: mergedConfig,
      };
    }
    
    return {
      ...normalizedPreset,
      config: result.data,
    };
  } catch (e) {
    console.warn("Preset parse error for:", preset?.name, e);
    return null;
  }
};

// LocalStorage helpers - FAST sync-only load (includes built-in presets)
const loadPresetsSync = (): Preset[] => {
  try {
    const stored = localStorage.getItem(PRESETS_KEY);
    const userPresets: Preset[] = [];
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const validated = parsed
          .map(validatePreset)
          .filter((preset): preset is Preset => preset !== null);
        userPresets.push(...validated);
      }
    }
    
    // Merge built-in presets with user presets (user presets take precedence)
    const merged = [...BUILT_IN_PRESETS];
    for (const userPreset of userPresets) {
      const existingIndex = merged.findIndex(p => p.id === userPreset.id);
      if (existingIndex >= 0) {
        merged[existingIndex] = userPreset;
      } else {
        merged.push(userPreset);
      }
    }
    
    return merged.sort((a: Preset, b: Preset) => b.createdAt - a.createdAt);
  } catch {
    localStorage.removeItem(PRESETS_KEY);
    return BUILT_IN_PRESETS;
  }
};

// Async load bundled presets (non-blocking)
const loadBundledPresetsAsync = async (bustCache = false): Promise<Preset[]> => {
  try {
    const url = bustCache ? `/default-presets.json?t=${Date.now()}` : '/default-presets.json';
    const response = await fetch(url);
    const bundledPresets = await response.json();
    if (Array.isArray(bundledPresets)) {
      return bundledPresets
        .map(validatePreset)
        .filter((preset): preset is Preset => preset !== null);
    }
  } catch {
    // Bundled presets not available
  }
  return [];
};

const savePresets = (presets: Preset[]) => {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch (error) {
    console.error("Failed to save presets:", error);
  }
};

// Auto-save backup helpers - crash recovery
const saveConfigBackup = (config: RaindropConfig) => {
  try {
    localStorage.setItem(CONFIG_BACKUP_KEY, JSON.stringify(config));
  } catch (error) {
    // Silently fail on quota errors, don't disrupt user experience
  }
};

const loadConfigBackup = (): RaindropConfig | null => {
  try {
    const stored = localStorage.getItem(CONFIG_BACKUP_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      const result = raindropConfigSchema.safeParse(parsed);
      if (result.success) {
        return result.data;
      }
    }
  } catch {
    // Ignore corrupted backups
  }
  return null;
};

// Check if config has significantly reverted to default (crash detection)
const hasConfigReverted = (current: RaindropConfig, backup: RaindropConfig | null): boolean => {
  if (!backup) return false;
  
  // If current matches exactly with defaultConfig but backup doesn't, likely a revert
  const currentMatchesDefault = 
    current.density === defaultConfig.density &&
    current.raindropColor === defaultConfig.raindropColor &&
    current.backgroundColor === defaultConfig.backgroundColor;
  
  const backupDoesNotMatchDefault = 
    backup.density !== defaultConfig.density ||
    backup.raindropColor !== defaultConfig.raindropColor ||
    backup.backgroundColor !== defaultConfig.backgroundColor;
  
  return currentMatchesDefault && backupDoesNotMatchDefault;
};

// Helper to check if AWL - coffee? preset is loaded
const isAwlCoffeeLoaded = (): boolean => {
  const presets = loadPresetsSync();
  const awlCoffeePreset = presets.find(p => p.name.toLowerCase().trim() === "awl - coffee?");
  return !!awlCoffeePreset;
};

// Helper to get initial config - uses localStorage only (instant)
// With crash recovery: detects if settings reverted and restores backup
const getInitialConfig = (): RaindropConfig => {
  const presets = loadPresetsSync();
  const awlCoffeePreset = presets.find(p => p.name.toLowerCase().trim() === "awl - coffee?");
  
  const initial = awlCoffeePreset ? awlCoffeePreset.config : defaultConfig;
  
  // Check for crash/revert and restore backup if detected
  const backup = loadConfigBackup();
  if (backup && hasConfigReverted(initial, backup)) {
    console.log("Detected settings revert - restoring from backup");
    return backup;
  }
  
  return initial;
};

// Helper to get default config - uses localStorage only (instant)
const getDefaultConfig = (): RaindropConfig => {
  const presets = loadPresetsSync();
  const defaultPreset = presets.find(p => p.name.toLowerCase().trim() === "default");
  return defaultPreset ? defaultPreset.config : defaultConfig;
};

// Draw fast particle shapes (stroke-based, single color)
const drawFastParticle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, shape: string, customChars?: string) => {
  const half = size / 2;
  const radius = size / 2;
  switch (shape) {
    case "custom":
      if (customChars && customChars.length > 0) {
        ctx.font = `${Math.floor(size * 1.2)}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const charIndex = Math.floor((x + y) / size) % customChars.length;
        ctx.fillText(customChars[charIndex], x, y);
      }
      break;
    case "cross":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "line":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.stroke();
      break;
    case "circle-outline":
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "plus":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "x":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x + half, y + half);
      ctx.moveTo(x + half, y - half);
      ctx.lineTo(x - half, y + half);
      ctx.stroke();
      break;
    case "asterisk":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.moveTo(x - half * 0.7, y - half * 0.7);
      ctx.lineTo(x + half * 0.7, y + half * 0.7);
      ctx.moveTo(x + half * 0.7, y - half * 0.7);
      ctx.lineTo(x - half * 0.7, y + half * 0.7);
      ctx.stroke();
      break;
    case "hash":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half * 0.5);
      ctx.lineTo(x + half, y - half * 0.5);
      ctx.moveTo(x - half, y + half * 0.5);
      ctx.lineTo(x + half, y + half * 0.5);
      ctx.moveTo(x - half * 0.5, y - half);
      ctx.lineTo(x - half * 0.5, y + half);
      ctx.moveTo(x + half * 0.5, y - half);
      ctx.lineTo(x + half * 0.5, y + half);
      ctx.stroke();
      break;
    case "semicolon":
      ctx.beginPath();
      ctx.moveTo(x - half * 0.3, y - half * 0.5);
      ctx.lineTo(x + half * 0.3, y - half * 0.5);
      ctx.moveTo(x - half * 0.3, y + half * 0.3);
      ctx.lineTo(x + half * 0.3, y + half * 0.3);
      ctx.lineTo(x - half * 0.3, y + half);
      ctx.stroke();
      break;
    case "slash":
      ctx.beginPath();
      ctx.moveTo(x - half, y + half);
      ctx.lineTo(x + half, y - half);
      ctx.stroke();
      break;
    case "y-shape":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x, y);
      ctx.lineTo(x + half, y - half);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "v-shape":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x, y + half);
      ctx.lineTo(x + half, y - half);
      ctx.stroke();
      break;
  }
};

export default function RaindropGenerator() {
  const initialConfig = getInitialConfig();
  const [config, setConfig] = useState<RaindropConfig>({
    ...initialConfig,
    outlineColor: getComplementaryColor(initialConfig.raindropColor),
  });
  const [isPanelVisible, setIsPanelVisible] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isAudioActive, setIsAudioActive] = useState(false);
  const [showAudioWarning, setShowAudioWarning] = useState(false);
  const [audioEnabledPrev, setAudioEnabledPrev] = useState(false);
  const [isButtonHidden, setIsButtonHidden] = useState(false);
  const [presets, setPresets] = useState<Preset[]>(loadPresetsSync());
  const [showHeatWarning, setShowHeatWarning] = useState(() => isAwlCoffeeLoaded());
  const heatWarningShownRef = useRef(isAwlCoffeeLoaded());
  const [showPerformanceWarning, setShowPerformanceWarning] = useState(false);
  const [currentFps, setCurrentFps] = useState(60);
  const [thermalWarningsDisabled, setThermalWarningsDisabled] = useState(false);
  const [showThermalModal, setShowThermalModal] = useState(false);
  const [hotDuration, setHotDuration] = useState(0);
  const [flashConstant, setFlashConstant] = useState<{ name: string; desc: string } | null>(null);
  const beepSongEndTimeRef = useRef<number | null>(null);
  const [snapshotFrequency, setSnapshotFrequency] = useState(0); // 0 = every change (default)
  const [snapshotMemory, setSnapshotMemory] = useState(24);
  const [storageWarning, setStorageWarning] = useState<string>();
  const [hiResView, setHiResView] = useState(1);
  const [showResolutionDialog, setShowResolutionDialog] = useState(false);
  const [pendingResolution, setPendingResolution] = useState<number | null>(null);
  const [fastParticleShape, setFastParticleShape] = useState<"cross" | "line" | "circle-outline" | "plus" | "x" | "asterisk" | "hash" | "semicolon" | "slash" | "y-shape" | "v-shape" | "custom" | "none">(() => {
    const saved = localStorage.getItem("raindrop-fastParticleShape");
    return (saved as any) || "none";
  });
  const [customCharacters, setCustomCharacters] = useState(() => {
    const saved = localStorage.getItem("raindrop-customCharacters");
    return saved ? saved : "A";
  });
  const [showCustomCharModal, setShowCustomCharModal] = useState(false);
  const [tempCharInput, setTempCharInput] = useState("");
  const [enableFastParticleFill, setEnableFastParticleFill] = useState(false);
  const { toast } = useToast();
  const snapshotHistoryRef = useRef<Array<{ config: RaindropConfig; timestamp: number; actionType: string }>>([]);
  const snapshotIndexRef = useRef(0);
  const lastSnapshotTimeRef = useRef<number>(Date.now());
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastActionTypeRef = useRef<string>('');
  const isPlayingBackRef = useRef(false);
  const playbackDirectionRef = useRef<'left' | 'right' | null>(null);
  const playbackAnimationFrameRef = useRef<number | null>(null);
  const lastPlaybackTimeRef = useRef<number>(0);
  const [isPlayingBack, setIsPlayingBack] = useState(false);
  const fastSkipLeftRef = useRef(false);
  const fastSkipRightRef = useRef(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  const SNAPSHOTS_KEY = "raindrop-snapshots";
  
  // Determine action type from config changes (for smart grouping)
  const determineActionType = (prev: RaindropConfig, curr: RaindropConfig): string => {
    // Shape/fill changes
    if (prev.shape !== curr.shape || prev.fillType !== curr.fillType || prev.outlineOnly !== curr.outlineOnly) {
      return 'shape';
    }
    // Color changes
    if (prev.raindropColor !== curr.raindropColor || prev.backgroundColor !== curr.backgroundColor || prev.outlineColor !== curr.outlineColor) {
      return 'color';
    }
    // Size/density changes
    if (prev.density !== curr.density || prev.minWidth !== curr.minWidth || prev.maxWidth !== curr.maxWidth || 
        prev.minHeight !== curr.minHeight || prev.maxHeight !== curr.maxHeight) {
      return 'size';
    }
    // Animation parameter changes
    if (prev.speed !== curr.speed || prev.windSpeed !== curr.windSpeed || prev.sineWaveAmplitude !== curr.sineWaveAmplitude) {
      return 'animation';
    }
    // Symmetry changes
    if (prev.symmetry !== curr.symmetry) {
      return 'symmetry';
    }
    // Mezzotint/overlay changes
    if (prev.enableMezzotint !== curr.enableMezzotint || prev.mezzotintColor !== curr.mezzotintColor) {
      return 'mezzotint';
    }
    // Other tweaks
    return 'other';
  };
  
  // Load snapshots from localStorage
  const loadSnapshots = () => {
    try {
      const stored = localStorage.getItem(SNAPSHOTS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          snapshotHistoryRef.current = parsed;
          snapshotIndexRef.current = parsed.length - 1;
          if (parsed.length > 0) {
            lastActionTypeRef.current = parsed[parsed.length - 1].actionType || '';
          }
        }
      }
    } catch (e) {
      console.error("Failed to load snapshots:", e);
    }
  };
  
  // Save snapshots to localStorage
  const saveSnapshots = () => {
    try {
      const storageSizeKB = new Blob([JSON.stringify(snapshotHistoryRef.current)]).size / 1024;
      if (storageSizeKB > 5000) {
        setStorageWarning(`⚠️ Storage full (${storageSizeKB.toFixed(0)}KB)! Trimming to last 50 snapshots`);
        snapshotHistoryRef.current = snapshotHistoryRef.current.slice(-50);
      }
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snapshotHistoryRef.current));
    } catch (e) {
      setStorageWarning("Failed to save snapshot: " + (e as Error).message);
    }
  };
  
  // Smart snapshot creation with action grouping
  const createSnapshot = (prevConfig: RaindropConfig, currentConfig: RaindropConfig, actionType: string) => {
    const now = Date.now();
    const maxSnapshots = snapshotFrequency === 0 
      ? Math.ceil((snapshotMemory * 60) / 0.5)
      : Math.ceil((snapshotMemory * 60) / snapshotFrequency);
    
    // Check if config actually changed (avoid duplicate snapshots of same state)
    const currentSnapshot = snapshotHistoryRef.current[snapshotIndexRef.current];
    const configChanged = !currentSnapshot || JSON.stringify(currentSnapshot.config) !== JSON.stringify(currentConfig);
    
    if (!configChanged) {
      // Config hasn't changed, skip snapshot
      return;
    }
    
    // Smart grouping: if same action type as last snapshot within 500ms, replace it instead of adding new one
    // This groups continuous slider drags into one undo step
    const timeSinceLastSnapshot = now - lastSnapshotTimeRef.current;
    if (lastActionTypeRef.current === actionType && timeSinceLastSnapshot < 500 && snapshotHistoryRef.current.length > 1) {
      // Replace the last snapshot with current config (merges continuous actions of same type)
      snapshotHistoryRef.current[snapshotHistoryRef.current.length - 1] = { 
        config: currentConfig, 
        timestamp: now,
        actionType 
      };
    } else {
      // New action type or enough time passed, add new snapshot
      snapshotHistoryRef.current.push({ config: currentConfig, timestamp: now, actionType });
      if (snapshotHistoryRef.current.length > maxSnapshots) {
        snapshotHistoryRef.current = snapshotHistoryRef.current.slice(-maxSnapshots);
      }
    }
    
    lastActionTypeRef.current = actionType;
    snapshotIndexRef.current = snapshotHistoryRef.current.length - 1;
    lastSnapshotTimeRef.current = now;
    saveSnapshots();
  };
  
  const handleUndo = () => {
    if (snapshotIndexRef.current > 0) {
      snapshotIndexRef.current -= 1;
      setConfig(snapshotHistoryRef.current[snapshotIndexRef.current].config);
    }
  };
  
  const handleRedo = () => {
    if (snapshotIndexRef.current < snapshotHistoryRef.current.length - 1) {
      snapshotIndexRef.current += 1;
      setConfig(snapshotHistoryRef.current[snapshotIndexRef.current].config);
    }
  };

  // Playback handlers - hold arrow to play like a movie (synced to display refresh)
  const playbackLoop = useCallback((currentTime: number) => {
    if (!isPlayingBackRef.current) return;

    const timeSinceLastFrame = currentTime - lastPlaybackTimeRef.current;
    
    // Advance frame every ~30ms (33 fps playback for smoother feel)
    // Skip 10 frames if long-pressing, otherwise skip 1 frame
    const framesToSkip = (fastSkipLeftRef.current || fastSkipRightRef.current) ? 10 : 1;
    
    if (timeSinceLastFrame >= 30) {
      lastPlaybackTimeRef.current = currentTime;
      const direction = playbackDirectionRef.current;

      if (direction === 'left') {
        // Left arrow: go backwards
        if (snapshotIndexRef.current > 0) {
          snapshotIndexRef.current = Math.max(0, snapshotIndexRef.current - framesToSkip);
          // Merge with defaults to ensure all fields exist
          const snapshotConfig = snapshotHistoryRef.current[snapshotIndexRef.current].config;
          setConfig({
            ...defaultConfig,
            ...snapshotConfig,
          });
        } else {
          // Reached beginning, stop playback
          stopPlayback();
          return;
        }
      } else if (direction === 'right') {
        // Right arrow: go forwards
        if (snapshotIndexRef.current < snapshotHistoryRef.current.length - 1) {
          snapshotIndexRef.current = Math.min(snapshotHistoryRef.current.length - 1, snapshotIndexRef.current + framesToSkip);
          // Merge with defaults to ensure all fields exist
          const snapshotConfig = snapshotHistoryRef.current[snapshotIndexRef.current].config;
          setConfig({
            ...defaultConfig,
            ...snapshotConfig,
          });
        } else {
          // Reached end, stop playback
          stopPlayback();
          return;
        }
      }
    }

    // Schedule next frame
    playbackAnimationFrameRef.current = requestAnimationFrame(playbackLoop);
  }, []);

  const startPlayback = (direction: 'left' | 'right') => {
    isPlayingBackRef.current = true;
    playbackDirectionRef.current = direction;
    lastPlaybackTimeRef.current = performance.now();
    setIsPlayingBack(true);

    // Start with requestAnimationFrame for silky smooth playback
    playbackAnimationFrameRef.current = requestAnimationFrame(playbackLoop);
  };

  const stopPlayback = () => {
    if (playbackAnimationFrameRef.current !== null) {
      cancelAnimationFrame(playbackAnimationFrameRef.current);
      playbackAnimationFrameRef.current = null;
    }
    isPlayingBackRef.current = false;
    playbackDirectionRef.current = null;
    setIsPlayingBack(false);
  };

  const togglePlayback = (direction: 'left' | 'right') => {
    // If already playing in this direction, stop it
    if (isPlayingBackRef.current && playbackDirectionRef.current === direction) {
      stopPlayback();
    } else {
      // Stop any current playback and start new direction
      stopPlayback();
      startPlayback(direction);
    }
  };

  const jumpToLastSnapshot = () => {
    stopPlayback();
    snapshotIndexRef.current = snapshotHistoryRef.current.length - 1;
    const snapshotConfig = snapshotHistoryRef.current[snapshotIndexRef.current].config;
    setConfig({
      ...defaultConfig,
      ...snapshotConfig,
    });
  };

  const handlePlaybackButtonDown = (direction: 'left' | 'right') => {
    // Start playback immediately
    togglePlayback(direction);
    
    // Set up long-press timer (300ms to trigger fast skip)
    longPressTimerRef.current = setTimeout(() => {
      if (direction === 'left') {
        fastSkipLeftRef.current = true;
      } else {
        fastSkipRightRef.current = true;
      }
    }, 300);
  };

  const handlePlaybackButtonUp = () => {
    // Clear long-press timer
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    // Disable fast skip flags
    fastSkipLeftRef.current = false;
    fastSkipRightRef.current = false;
  };
  
  // Load snapshots on mount and initialize first snapshot if empty
  useEffect(() => {
    loadSnapshots();
    // If no snapshots yet, create initial snapshot from current config
    if (snapshotHistoryRef.current.length === 0) {
      createSnapshot(config, config, 'init');
    }
  }, []);

  // Load bundled master presets on startup
  useEffect(() => {
    const loadAndMergePresets = async () => {
      try {
        const bundled = await loadBundledPresetsAsync(true);
        const local = loadPresetsSync();
        // Combine - bundled first, then add any local that aren't duplicates
        const combined = [...bundled];
        for (const p of local) {
          if (!combined.some(bp => bp.id === p.id)) {
            combined.push(p);
          }
        }
        if (combined.length > 0) {
          const sorted = combined.sort((a, b) => b.createdAt - a.createdAt);
          setPresets(sorted);
        }
      } catch (e) {
        console.error("Error loading presets:", e);
      }
    };
    loadAndMergePresets();
  }, []);
  
  // Debounced snapshot creation with smart grouping
  useEffect(() => {
    // Clear existing debounce timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    
    // For "every change" mode (frequency = 0), debounce to 300ms pause
    if (snapshotFrequency === 0) {
      debounceTimerRef.current = setTimeout(() => {
        // Get the previous config from the current snapshot
        const prevConfig = snapshotHistoryRef.current.length > 0 
          ? snapshotHistoryRef.current[snapshotIndexRef.current]?.config || config
          : config;
        const actionType = determineActionType(prevConfig, config);
        createSnapshot(prevConfig, config, actionType);
      }, 300); // Wait 300ms after last change before snapshotting
    } else {
      // For time-based modes, use original logic
      const now = Date.now();
      if (now - lastSnapshotTimeRef.current >= snapshotFrequency * 60 * 1000) {
        const prevConfig = snapshotHistoryRef.current.length > 0 
          ? snapshotHistoryRef.current[snapshotIndexRef.current]?.config || config
          : config;
        const actionType = determineActionType(prevConfig, config);
        createSnapshot(prevConfig, config, actionType);
      }
    }
    
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [config, snapshotFrequency, snapshotMemory]);
  
  // Initialize audio on page load
  useEffect(() => {
    (async () => {
      try {
        const { initAudioModule } = await import("@/lib/separateAudioModule");
        await initAudioModule();
      } catch (e) {
        console.error("Failed to initialize audio on page load:", e);
      }
    })();
  }, []);

  // Load bundled presets in background (non-blocking)
  useEffect(() => {
    loadBundledPresetsAsync().then(bundledPresets => {
      if (bundledPresets.length > 0) {
        const merged = [...loadPresetsSync()];
        for (const bundled of bundledPresets) {
          const existingIndex = merged.findIndex(p => p.id === bundled.id);
          if (existingIndex < 0) {
            merged.push(bundled);
          }
        }
        setPresets(merged.sort((a, b) => b.createdAt - a.createdAt));
      } else {
        // If no bundled presets, make sure we still have the loaded ones
        setPresets(loadPresetsSync().sort((a, b) => b.createdAt - a.createdAt));
      }
    });
  }, []);

  // Auto-save config backup every 5 seconds for crash recovery
  useEffect(() => {
    const backupInterval = setInterval(() => {
      saveConfigBackup(config);
    }, 5000);

    return () => clearInterval(backupInterval);
  }, [config]);

  // Auto-disable audio when thermal throttling is critical
  // This allows the CPU to cool down by reducing workload
  useEffect(() => {
    const throttleCheckInterval = setInterval(() => {
      if (thermalMonitor.isCritical() && isAudioActive) {
        // Thermal emergency: disable audio to free up CPU
        setIsAudioActive(false);
      }
    }, 500); // Check every 500ms

    return () => clearInterval(throttleCheckInterval);
  }, [isAudioActive]);

  // Monitor beep song end time and auto-stop audio when it expires
  useEffect(() => {
    if (!isAudioActive) {
      beepSongEndTimeRef.current = null;
      return;
    }

    const monitorInterval = setInterval(() => {
      if (beepSongEndTimeRef.current && Date.now() >= beepSongEndTimeRef.current) {
        // Beep song time has expired - stop all audio
        stopAllAudio();
        setIsAudioActive(false);
        beepSongEndTimeRef.current = null;
      }
    }, 50); // Check every 50ms for accurate timing and Tanbura stop

    return () => clearInterval(monitorInterval);
  }, [isAudioActive]);

  const canvasRef = useRef<RaindropCanvasHandle>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [hideRain, setHideRain] = useState(false);
  const [isAdjustingPostEffects, setIsAdjustingPostEffects] = useState(false);
  
  // Debounce timers for checkbox updates (300ms debounce for boolean properties)
  const checkboxDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const pendingBooleanUpdatesRef = useRef<Partial<RaindropConfig>>({});

  const clickTimerRef = useRef<NodeJS.Timeout | null>(null);
  const clickCountRef = useRef(0);
  const mouseDownTimeRef = useRef<number>(0);
  const panelOpenTimeRef = useRef<number | null>(null);

  const handleRerandomizePositions = () => {
    canvasRef.current?.rerandomizePositions();
  };

  const handleImportImage = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      canvasRef.current?.setBackgroundImage(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  const handleCanvasDoubleClick = useCallback(() => {
    setIsPanelVisible((prev) => !prev);
  }, []);

  const handleCanvasMouseDown = () => {
    mouseDownTimeRef.current = Date.now();
  };

  const handlePerformanceWarning = useCallback((isWarning: boolean, fps: number) => {
    setCurrentFps(fps);
    setShowPerformanceWarning(isWarning);
  }, []);

  const handleCanvasClick = () => {
    const pressDuration = Date.now() - mouseDownTimeRef.current;
    
    // Ignore long presses (> 300ms)
    if (pressDuration > 300) {
      clickCountRef.current = 0;
      return;
    }

    // If panel is visible on any click, close it
    if (isPanelVisible) {
      setIsPanelVisible(false);
      clickCountRef.current = 0;
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
      return;
    }

    clickCountRef.current += 1;

    // Clear existing timer
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
    }

    // If this is the third click (triple click)
    if (clickCountRef.current === 3) {
      clickCountRef.current = 0;
      canvasRef.current?.exportAsPNG();
      return;
    }

    // If this is the second click (double click)
    if (clickCountRef.current === 2) {
      // Set timer to allow for triple-click
      clickTimerRef.current = setTimeout(() => {
        if (clickCountRef.current === 2) {
          // Only double-clicked, toggle panel
          setIsPanelVisible(!isPanelVisible);
          clickCountRef.current = 0;
        }
      }, 300);
      return;
    }

    // Start timer for single click action
    clickTimerRef.current = setTimeout(() => {
      if (clickCountRef.current === 1) {
        // Single click: freeze/resume animation (only in animated mode)
        if (config.mode === 'animated') {
          setIsPaused((prev) => !prev);
        }
        // Single click hides the button (only if it was a short click)
        setIsButtonHidden(true);
      }
      clickCountRef.current = 0;
    }, 500); // 500ms window for triple click detection
  };

  // Pause animation when control panel opens OR audio is active
  useEffect(() => {
    if ((isPanelVisible || isAudioActive) && config.mode === 'animated') {
      setIsPaused(true);
    }
  }, [isPanelVisible, isAudioActive, config.mode]);

  // Save fast particle shape and custom characters to localStorage
  useEffect(() => {
    localStorage.setItem("raindrop-fastParticleShape", fastParticleShape);
  }, [fastParticleShape]);

  useEffect(() => {
    localStorage.setItem("raindrop-customCharacters", customCharacters);
  }, [customCharacters]);

  // Show audio warning when audio is enabled
  useEffect(() => {
    if (config.audioEnabled && !audioEnabledPrev) {
      setShowAudioWarning(true);
    }
    setAudioEnabledPrev(config.audioEnabled);
  }, [config.audioEnabled, audioEnabledPrev]);


  const handleConfigChange = (updates: Partial<RaindropConfig>) => {
    // Turn off fill when any shape is selected
    if (updates.shape) {
      setEnableFastParticleFill(false);
    }
    
    // Check if this update contains any boolean properties (checkboxes)
    const isBooleanUpdate = Object.entries(updates).some(([key, value]) => 
      typeof value === 'boolean' && key in config
    );

    if (isBooleanUpdate) {
      // Debounce boolean (checkbox) updates for 300ms to smooth out rapid clicks
      pendingBooleanUpdatesRef.current = { ...pendingBooleanUpdatesRef.current, ...updates };
      
      if (checkboxDebounceRef.current) {
        clearTimeout(checkboxDebounceRef.current);
      }

      checkboxDebounceRef.current = setTimeout(() => {
        setConfig((prev) => {
          const updated = { ...prev, ...pendingBooleanUpdatesRef.current };
          // Auto-update outline color to complementary when raindrop color changes
          if (pendingBooleanUpdatesRef.current.raindropColor && !pendingBooleanUpdatesRef.current.outlineColor) {
            updated.outlineColor = getComplementaryColor(pendingBooleanUpdatesRef.current.raindropColor);
          }
          return updated;
        });
        pendingBooleanUpdatesRef.current = {};
      }, 300);
    } else {
      // Non-boolean updates apply immediately (sliders, numeric values, etc.)
      setConfig((prev) => {
        const updated = { ...prev, ...updates };
        // Auto-update outline color to complementary when raindrop color changes
        if (updates.raindropColor && !updates.outlineColor) {
          updated.outlineColor = getComplementaryColor(updates.raindropColor);
        }
        return updated;
      });
    }
  };

  const handleReset = () => {
    setConfig(getDefaultConfig());
  };

  const handleReloadFromBackup = () => {
    const backup = loadConfigBackup();
    if (backup) {
      setConfig(backup);
    }
  };

  const handleRandomize = useCallback(() => {
    const minWidth = randomInRange(2, 20, 1);
    const maxWidth = randomInRange(minWidth + 5, 50, 1);
    const minHeight = randomInRange(5, 40, 1);
    const maxHeight = randomInRange(minHeight + 10, 100, 1);
    
    const shapes: Array<'square' | 'circle' | 'triangle' | 'hexagon' | 'spiral' | 'random-line' | 'recursive-spiral'> = ['square', 'circle', 'triangle', 'hexagon', 'spiral', 'random-line', 'recursive-spiral'];
    const fillTypes: Array<'flat' | 'gradient'> = ['flat', 'gradient'];
    
    setConfig({
      ...config,
      minWidth,
      maxWidth,
      minHeight,
      maxHeight,
      raindropColor: randomColor(),
      backgroundColor: randomColor(),
      density: Math.floor(randomInRange(30, 300, 10)),
      speed: randomInRange(0.5, 8, 0.1),
      opacity: randomInRange(0.3, 1, 0.05),
      windSpeed: randomInRange(-4, 4, 0.5),
      colorVariation: randomInRange(0, 1, 0.05),
      shape: shapes[Math.floor(Math.random() * shapes.length)],
      outlineOnly: Math.random() < 0.3,
      outlineWidth: Math.floor(randomInRange(1, 20, 1)),
      fillType: fillTypes[Math.floor(Math.random() * fillTypes.length)],
      constrainDimensions: true,
      rotation: Math.floor(randomInRange(0, 360, 1)),
      sineWaveAmplitude: Math.floor(randomInRange(0, 100, 1)),
      sineWaveFrequency: randomInRange(0.5, 5, 0.1),
      sineWaveAngle: Math.floor(randomInRange(0, 360, 1)),
      symmetry: Math.random() < 0.5 ? 'none' : 'p4m',
    });
  }, [config]);

  const handleRandomizeMax = useCallback(() => {
    const sizeVariety = Math.random();
    
    let minWidth, maxWidth, minHeight, maxHeight;
    
    if (sizeVariety < 0.33) {
      minWidth = randomInRange(1, 15, 1);
      maxWidth = randomInRange(minWidth + 3, 80, 1);
      minHeight = randomInRange(1, 15, 1);
      maxHeight = randomInRange(minHeight + 3, 80, 1);
    } else if (sizeVariety < 0.66) {
      minWidth = randomInRange(20, 150, 1);
      maxWidth = randomInRange(minWidth + 50, 400, 1);
      minHeight = randomInRange(20, 150, 1);
      maxHeight = randomInRange(minHeight + 50, 400, 1);
    } else {
      minWidth = randomInRange(100, 600, 1);
      maxWidth = randomInRange(minWidth + 100, 2000, 1);
      minHeight = randomInRange(100, 600, 1);
      maxHeight = randomInRange(minHeight + 100, 2000, 1);
    }
    
    const shapes: Array<'square' | 'circle' | 'triangle' | 'hexagon' | 'spiral' | 'random-line' | 'recursive-spiral'> = ['square', 'circle', 'triangle', 'hexagon', 'spiral', 'random-line', 'recursive-spiral'];
    const fillTypes: Array<'flat' | 'gradient'> = ['flat', 'gradient'];
    
    setConfig({
      ...config,
      minWidth,
      maxWidth,
      minHeight,
      maxHeight,
      raindropColor: randomColor(),
      backgroundColor: randomColor(),
      density: Math.floor(randomInRange(10, 500, 10)),
      speed: randomInRange(0.1, 10, 0.1),
      opacity: randomInRange(0.1, 1, 0.05),
      windSpeed: randomInRange(-5, 5, 0.5),
      colorVariation: randomInRange(0, 1, 0.05),
      shape: shapes[Math.floor(Math.random() * shapes.length)],
      outlineOnly: Math.random() < 0.5,
      outlineWidth: Math.floor(randomInRange(1, 100, 1)),
      fillType: fillTypes[Math.floor(Math.random() * fillTypes.length)],
      constrainDimensions: Math.random() < 0.5,
      rotation: Math.floor(randomInRange(0, 360, 1)),
      sineWaveAmplitude: Math.floor(randomInRange(0, 200, 1)),
      sineWaveFrequency: randomInRange(0, 10, 0.1),
      sineWaveAngle: Math.floor(randomInRange(0, 360, 1)),
      symmetry: Math.random() < 0.5 ? 'none' : 'p4m',
      enableMezzotint: false,
    });
  }, [config]);

  const handleRandomizeRaindropColor = useCallback(() => {
    setConfig((prev) => {
      const newColor = randomColor();
      return {
        ...prev,
        raindropColor: newColor,
        outlineColor: getComplementaryColor(newColor),
      };
    });
  }, []);

  const handleRandomizeBackgroundColor = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      backgroundColor: randomColor(),
    }));
  }, []);

  const handleRandomizeBW = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      raindropColor: randomBWColor(),
      backgroundColor: randomBWColor(),
    }));
  }, []);

  const handleRandomizeDotColor = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      polygonVertexDotColor: randomColor(),
    }));
  }, []);

  const handleRandomizeDensity = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      density: Math.floor(Math.random() * 314) + 1, // Random between 1-314
    }));
  }, []);

  const estimateFileSize = (multiplier: number) => {
    const pixels = 1200 * 1200 * multiplier * multiplier;
    const estimatedBytes = pixels * 4 * 0.7;
    const mb = estimatedBytes / (1024 * 1024);
    return mb.toFixed(2);
  };

  const handleResolutionChange = (multiplier: number) => {
    setPendingResolution(multiplier);
    setShowResolutionDialog(true);
  };

  const confirmResolutionChange = () => {
    if (pendingResolution) {
      setHiResView(pendingResolution);
    }
    setShowResolutionDialog(false);
    setPendingResolution(null);
  };

  const handleSaveImage = async () => {
    const sourceCanvas = canvasRef.current?.getCanvas?.();
    if (!sourceCanvas) {
      toast({
        title: "Error",
        description: "Canvas not ready",
        variant: "destructive",
      });
      return;
    }

    try {
      const fileName = `raindrop-${hiResView}x-${Date.now()}.jpg`;
      const mimeType = "image/jpeg";
      
      // Export with watermark (insiders are exempt via localStorage check inside saveCanvasAs)
      await saveCanvasAs(sourceCanvas, "Rain Tile Meditation", fileName);
    } catch (err) {
      console.error("Save error:", err);
      toast({
        title: "Error",
        description: "Failed to save image",
        variant: "destructive",
      });
    }
  };

  const handleExport = useCallback(() => {
    handleSaveImage();
  }, [hiResView]);

  const handleExportLightMode = useCallback(() => {
    canvasRef.current?.exportLightMode();
  }, []);

  const handleSavePreset = useCallback((name: string) => {
    const newPreset: Preset = {
      id: nanoid(),
      name,
      config: { ...config },
      createdAt: Date.now(),
    };
    
    // Add new preset and sort by creation time (newest first)
    const updated = [...presets, newPreset].sort((a, b) => b.createdAt - a.createdAt);
    setPresets(updated);
    savePresets(updated);
  }, [config, presets]);

  const handleLoadPreset = useCallback((preset: Preset) => {
    // Migrate legacy presets that may be missing new fields
    const loadedConfig = {
      ...defaultConfig,
      ...preset.config,
    };
    setConfig(loadedConfig);
    
    // Restore fast particle settings from config
    setFastParticleShape(loadedConfig.fastParticleShape || 'none');
    setEnableFastParticleFill(loadedConfig.enableFastParticleFill || false);
    setCustomCharacters(loadedConfig.customCharacters || '');
    
    // Show heat warning if AWL - coffee? preset is selected
    if (preset.name.toLowerCase().trim() === "awl - coffee?") {
      setShowHeatWarning(true);
    }
  }, []);

  const handleDeletePreset = useCallback((id: string) => {
    const updated = presets.filter((p) => p.id !== id);
    setPresets(updated);
    savePresets(updated);
  }, [presets]);

  const handleMasterPresetSaved = useCallback(() => {
    // Fetch fresh bundled presets with cache busting
    loadBundledPresetsAsync(true).then(bundledPresets => {
      // Merge bundled presets with user presets (bundled takes precedence for duplicates)
      const userPresets = loadPresetsSync().filter(p => !p.name.startsWith('preset-master-'));
      const merged = [...bundledPresets];
      
      for (const userPreset of userPresets) {
        const existingIndex = merged.findIndex(p => p.id === userPreset.id);
        if (existingIndex < 0) {
          merged.push(userPreset);
        }
      }
      
      // Sort by creation time (newest first) and update state
      const sorted = merged.sort((a, b) => b.createdAt - a.createdAt);
      setPresets(sorted);
    });
  }, []);

  const handleApplyClumping = useCallback(() => {
    canvasRef.current?.applyClumping();
  }, []);

  const handleRedrawSeed = useCallback(() => {
    // Trigger re-render by toggling frozen state
    setIsPaused(prev => !prev);
  }, []);

  // Cleanup click timer on unmount
  useEffect(() => {
    return () => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  // Cleanup playback animation frame on unmount
  useEffect(() => {
    return () => {
      if (playbackAnimationFrameRef.current !== null) {
        cancelAnimationFrame(playbackAnimationFrameRef.current);
      }
    };
  }, []);

  // Track panel open time for clock
  useEffect(() => {
    if (isPanelVisible) {
      if (panelOpenTimeRef.current === null) {
        panelOpenTimeRef.current = Date.now();
      }
    } else {
      panelOpenTimeRef.current = null;
    }
  }, [isPanelVisible]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input field
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          setIsPanelVisible((prev) => !prev);
          break;
        case 'r':
          e.preventDefault();
          handleRandomize();
          break;
        case 'e':
          e.preventDefault();
          handleExport();
          break;
        case 'escape':
          if (isPanelVisible) {
            e.preventDefault();
            setIsPanelVisible(false);
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPanelVisible, handleRandomize, handleExport]);

  return (
    <div className="relative w-screen h-screen overflow-hidden flex items-center justify-center bg-slate-400">
      <div className="h-[90%] w-[90%]">
        <RaindropCanvas
          config={config}
          onClick={handleCanvasClick}
          onMouseDown={handleCanvasMouseDown}
          isPaused={isPaused}
          isControlPanelVisible={isPanelVisible}
          isAudioActive={isAudioActive}
          isAdjustingPostEffects={isAdjustingPostEffects}
          ref={canvasRef}
          onPerformanceWarning={handlePerformanceWarning}
          fastParticleShape={fastParticleShape}
          customCharacters={customCharacters}
          enableFastParticleFill={enableFastParticleFill}
          hideRain={hideRain}
        />
      </div>

      {/* Top Center: View Resolution Selector + Save Button - positioned below Undo/Redo bar */}
      <div className="fixed top-16 left-1/2 transform -translate-x-1/2 z-50 flex flex-row items-center gap-3">
        {/* View Resolution Selector - matching app-11 */}
        <div className="flex items-center gap-1 bg-slate-700 px-2 py-1 rounded border border-slate-600">
          <span className="text-xs text-slate-300 whitespace-nowrap">View:</span>
          <Button
            onClick={() => handleResolutionChange(1)}
            size="sm"
            className={`text-xs h-6 px-2 ${hiResView === 1 ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
            data-testid="button-hires-1x"
          >
            1x
          </Button>
          <Button
            onClick={() => handleResolutionChange(2)}
            size="sm"
            className={`text-xs h-6 px-2 ${hiResView === 2 ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
            data-testid="button-hires-2x"
          >
            2x
          </Button>
          <Button
            onClick={() => handleResolutionChange(3)}
            size="sm"
            className={`text-xs h-6 px-2 ${hiResView === 3 ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
            data-testid="button-hires-3x"
          >
            3x
          </Button>
          <Button
            onClick={() => handleResolutionChange(4)}
            size="sm"
            className={`text-xs h-6 px-2 ${hiResView === 4 ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
            data-testid="button-hires-4x"
          >
            4x
          </Button>
        </div>


        {/* Save Button - next to View selector */}
        <Button
          onClick={handleExport}
          className="bg-green-600 hover:bg-green-700 text-white gap-2 text-xs"
          data-testid="button-save-pattern"
        >
          <Download className="w-4 h-4" />
          <span>Save</span>
        </Button>

      </div>

      {/* Undo/Redo Bar - top center */}
      <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 flex items-center gap-1 bg-slate-700 px-3 py-2 rounded-lg shadow-lg">
        {/* Left arrow playback toggle - click to play/stop backwards, long-press to fast skip */}
        <Button
          size="sm"
          className={`text-white font-bold select-none transition-colors ${isPlayingBack && playbackDirectionRef.current === 'left' ? 'bg-cyan-500 hover:bg-cyan-600' : 'bg-slate-700 hover:bg-slate-600'}`}
          style={{ WebkitTouchCallout: 'none' } as React.CSSProperties}
          onMouseDown={() => handlePlaybackButtonDown('left')}
          onMouseUp={handlePlaybackButtonUp}
          onMouseLeave={handlePlaybackButtonUp}
          onTouchStart={() => handlePlaybackButtonDown('left')}
          onTouchEnd={handlePlaybackButtonUp}
          disabled={snapshotIndexRef.current <= 0}
          data-testid="button-playback-left"
          title="Click to play backwards, long-press to fast skip 10 frames"
        >
          ⏪
        </Button>

        <Button
          size="sm"
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold"
          onClick={handleUndo}
          disabled={snapshotIndexRef.current <= 0}
          data-testid="button-undo-floating"
          title="Undo (goes back to previous action)"
        >
          ↶ Undo
        </Button>

        {/* Center button - click to go back to previous snapshot */}
        <Button
          size="sm"
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs"
          onClick={() => {
            stopPlayback();
            handleUndo();
          }}
          disabled={snapshotIndexRef.current <= 0}
          data-testid="button-go-back"
          title="Go back one snapshot"
        >
          ⟨
        </Button>

        <button 
          className="text-xs font-mono text-slate-300 px-2 min-w-[60px] text-center hover:text-slate-100 cursor-pointer transition-colors"
          onClick={jumpToLastSnapshot}
          disabled={snapshotIndexRef.current >= snapshotHistoryRef.current.length - 1}
          title="Click to jump to last snapshot"
          data-testid="button-jump-to-last"
        >
          {snapshotIndexRef.current + 1}/{snapshotHistoryRef.current.length}
        </button>

        {/* Center button - click to go forward to next snapshot */}
        <Button
          size="sm"
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs"
          onClick={() => {
            stopPlayback();
            handleRedo();
          }}
          disabled={snapshotIndexRef.current >= snapshotHistoryRef.current.length - 1}
          data-testid="button-go-forward"
          title="Go forward one snapshot"
        >
          ⟩
        </Button>

        <Button
          size="sm"
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold"
          onClick={handleRedo}
          disabled={snapshotIndexRef.current >= snapshotHistoryRef.current.length - 1}
          data-testid="button-redo-floating"
          title="Redo (goes forward to next action)"
        >
          Redo ↷
        </Button>

        {/* Right arrow playback toggle - click to play/stop forwards, long-press to fast skip */}
        <Button
          size="sm"
          className={`text-white font-bold select-none transition-colors ${isPlayingBack && playbackDirectionRef.current === 'right' ? 'bg-cyan-500 hover:bg-cyan-600' : 'bg-slate-700 hover:bg-slate-600'}`}
          style={{ WebkitTouchCallout: 'none' } as React.CSSProperties}
          onMouseDown={() => handlePlaybackButtonDown('right')}
          onMouseUp={handlePlaybackButtonUp}
          onMouseLeave={handlePlaybackButtonUp}
          onTouchStart={() => handlePlaybackButtonDown('right')}
          onTouchEnd={handlePlaybackButtonUp}
          disabled={snapshotIndexRef.current >= snapshotHistoryRef.current.length - 1}
          data-testid="button-playback-right"
          title="Click to play forwards, long-press to fast skip 10 frames"
        >
          ⏩
        </Button>
      </div>

      {/* Home Button - Top Left */}
      <HomeButton />

      {/* Control Panel Button - centered, large, disappears when panel opens or when hidden */}
      {!isPanelVisible && !isButtonHidden && (
        <div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-50">
          <div className="relative">
            <button
              onClick={(e) => {
                e.stopPropagation();
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setIsPanelVisible(true);
              }}
              className="px-12 py-8 bg-slate-600 text-white text-4xl font-bold rounded-lg hover:bg-slate-500 active:scale-95 transition-all duration-200 shadow-lg opacity-75"
              data-testid="button-open-control-panel"
            >
              double click for controls-tipping aloud-clink!-awl=thanks
            </button>
            {/* X close button in top right corner */}
            <div
              onClick={(e) => {
                e.stopPropagation();
                setIsButtonHidden(true);
              }}
              className="absolute -top-2 -right-2 w-8 h-8 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center hover:bg-destructive/90 transition-colors font-bold text-lg cursor-pointer"
              data-testid="button-hide-button"
              role="button"
              tabIndex={0}
            >
              ×
            </div>
          </div>
        </div>
      )}
      
      {/* Backdrop - doesn't interfere with panel */}
      {isPanelVisible && (
        <div
          className="fixed inset-0 bg-black/20 z-40 pointer-events-none"
          data-testid="panel-backdrop"
        />
      )}
      
      <ControlPanel
        config={config}
        isVisible={isPanelVisible}
        onConfigChange={handleConfigChange}
        onAdjustingPostEffectsChange={setIsAdjustingPostEffects}
        onReset={handleReset}
        onUndo={handleUndo}
        onRedo={handleRedo}
        snapshotFrequencyMinutes={snapshotFrequency}
        onSnapshotFrequencyChange={setSnapshotFrequency}
        snapshotMemoryHours={snapshotMemory}
        onSnapshotMemoryChange={setSnapshotMemory}
        snapshotStorageWarning={storageWarning}
        onRandomize={handleRandomize}
        onRandomizeMax={handleRandomizeMax}
        onRandomizeRaindropColor={handleRandomizeRaindropColor}
        onRandomizeBackgroundColor={handleRandomizeBackgroundColor}
        onRandomizeBW={handleRandomizeBW}
        onRandomizeDotColor={handleRandomizeDotColor}
        onRandomizeDensity={handleRandomizeDensity}
        onRerandomizePositions={handleRerandomizePositions}
        onApplyClumping={handleApplyClumping}
        onRedrawSeed={handleRedrawSeed}
        onClose={() => {
          stopAllAudio();
          setIsAudioActive(false);
          setIsPanelVisible(false);
        }}
        onExport={handleExport}
        onExportLightMode={handleExportLightMode}
        isPaused={isPaused}
        onTogglePause={() => setIsPaused((prev) => !prev)}
        presets={presets}
        onSavePreset={handleSavePreset}
        beepSongEndTimeRef={beepSongEndTimeRef}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        isButtonHidden={isButtonHidden}
        onToggleButtonHidden={() => setIsButtonHidden((prev) => !prev)}
        isAudioActive={isAudioActive}
        onAudioActiveChange={setIsAudioActive}
        thermalWarningsDisabled={thermalWarningsDisabled}
        onThermalWarningsDisabledChange={setThermalWarningsDisabled}
        onReloadFromBackup={handleReloadFromBackup}
        onMasterPresetSaved={handleMasterPresetSaved}
        onConstantFlash={(name, desc) => {
          setFlashConstant({ name, desc });
          setTimeout(() => setFlashConstant(null), 1500);
        }}
        fastParticleShape={fastParticleShape}
        onFastParticleShapeChange={(shape) => {
          // Turn off fill when any fast particle is selected
          setEnableFastParticleFill(false);
          setFastParticleShape(shape);
          // Update config to persist in presets and hide main shapes
          setConfig(prev => ({
            ...prev,
            fastParticleShape: shape,
            enableFastParticleFill: false,
            shape: 'none',
          }));
        }}
        customCharacters={customCharacters}
        onShowCustomCharModal={() => {
          setTempCharInput(customCharacters);
          setShowCustomCharModal(true);
        }}
        enableFastParticleFill={enableFastParticleFill}
        onEnableFastParticleFillChange={(enabled) => {
          setEnableFastParticleFill(enabled);
          // Update config to persist in presets
          setConfig(prev => ({
            ...prev,
            enableFastParticleFill: enabled,
          }));
        }}
        onRedrawCanvas={() => {
          // Trigger redraw by forcing a config state update
          setConfig(prev => ({...prev}));
        }}
        onImportImage={() => imageInputRef.current?.click()}
        showRain={!hideRain}
        onToggleRain={() => setHideRain(p => !p)}
      />
      
      {/* Thermal Indicator - to the right of Home Button */}
      <div className="fixed top-2 left-16 z-40">
        <ThermalIndicator isPaused={isPaused} isExporting={false} onClick={() => setShowThermalModal(true)} positioning="inline" />
      </div>

      {/* THERMAL SYSTEM DISABLED FOR DEBUGGING */}
      {/* <HeatWarning isVisible={showHeatWarning && !thermalWarningsDisabled} onDismiss={() => setShowHeatWarning(false)} /> */}
      
      {/* Hidden file input for background image import */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportImage(file);
          e.target.value = "";
        }}
      />

      {/* Audio warning when audio is enabled */}
      <AudioWarning isVisible={showAudioWarning} onDismiss={() => setShowAudioWarning(false)} />
      
      {/* Performance warning when FPS drops below 30 */}
      {/* <PerformanceWarning isVisible={showPerformanceWarning} fps={currentFps} onDismiss={() => setShowPerformanceWarning(false)} /> */}
      
      {/* Thermal Modal - shows detailed stats when indicator is clicked */}
      <ThermalModal isOpen={showThermalModal} onClose={() => setShowThermalModal(false)} hotDuration={hotDuration} />
      
      {/* Flash notification for constant changes - positioned on left side, visible over menu */}
      {flashConstant && (
        <div className="fixed top-1/2 left-4 transform -translate-y-1/2 z-50 bg-slate-900 border border-slate-700 rounded-lg p-4 shadow-xl animate-pulse pointer-events-none">
          <div className="text-center">
            <p className="text-sm font-bold text-white">{flashConstant.name}</p>
            <p className="text-xs text-slate-300 mt-1">{flashConstant.desc}</p>
          </div>
        </div>
      )}

      {/* Resolution Change Confirmation Dialog */}
      <AlertDialog open={showResolutionDialog} onOpenChange={setShowResolutionDialog}>
        <AlertDialogContent className="bg-slate-800 border-slate-600 text-slate-200 z-[9999]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-white">Redraw at {pendingResolution}x Resolution?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-300">
              {pendingResolution && (
                <>
                  <div className="mt-4 space-y-2">
                    <p>Redrawing at <span className="font-bold">{pendingResolution}x</span> resolution</p>
                    <p>Estimated file size: <span className="font-bold text-blue-400">{estimateFileSize(pendingResolution)} MB</span></p>
                    <p className="text-xs text-slate-400 mt-2">The canvas will render at higher quality. Processing may take a moment on mobile devices.</p>
                    {pendingResolution === 4 && (
                      <div className="mt-3 p-2 bg-red-900 border border-red-700 rounded text-red-200 text-xs">
                        <span className="font-bold">⚠️ Memory Warning:</span> 4x resolution may be slow on iPad. Use with caution.
                      </div>
                    )}
                  </div>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex gap-2 justify-end">
            <AlertDialogCancel className="bg-slate-700 hover:bg-slate-600 text-white border-slate-600">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmResolutionChange}
              className="bg-blue-600 hover:bg-blue-700 text-white"
              data-testid="button-confirm-export"
            >
              Redraw
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Custom Character Modal - Rendered at ROOT level in absolute foreground */}
      {showCustomCharModal && createPortal(
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[9999]">
          <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-80 space-y-4">
            <h2 className="text-slate-300 font-semibold">Custom Fast Particle Character(s)</h2>
            <p className="text-slate-400 text-xs">Enter 1-3 characters (will cycle through them)</p>
            <input
              type="text"
              maxLength={3}
              value={tempCharInput}
              onChange={(e) => setTempCharInput(e.target.value.slice(0, 3))}
              placeholder="e.g., A or ABC"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
              data-testid="input-custom-chars"
              autoFocus
            />
            <div className="flex gap-2 pt-4">
              <button
                onClick={() => {
                  if (tempCharInput.trim()) {
                    setCustomCharacters(tempCharInput);
                    setConfig(prev => ({
                      ...prev,
                      customCharacters: tempCharInput,
                    }));
                    setTempCharInput("");
                    setShowCustomCharModal(false);
                  }
                }}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-xs font-medium"
                data-testid="button-confirm-chars"
              >
                Confirm
              </button>
              <button
                onClick={() => {
                  setTempCharInput("");
                  setShowCustomCharModal(false);
                }}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 px-4 py-2 rounded text-xs font-medium"
                data-testid="button-cancel-chars"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
