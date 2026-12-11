import { Link } from "wouter";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Home, RotateCcw, RotateCw, Download, ChevronUp, ChevronDown, Droplet, X, Check, Trash2 } from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { HomeButton } from "@/components/home-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { generateTruchetTiles } from "@/lib/generateTruchetTiles";
import { calculateGlobalStorageUsage, getStorageColorClass } from "@/lib/globalStorageMonitor";
import { clearHeavyCache, formatBytes } from "@/lib/utils";

type PatternType =
  | "custom3"
  | "custom4!!!"
  | "classic-curves"
  | "straight-lines"
  | "parallel-grid"
  | "spirals"
  | "checkerboard"
  | "branching"
  | "triangular"
  | "four-arc"
  | "bezier"
  | "custom"
  | "custom2";

export default function App11() {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tileSize, setTileSize] = useState(65);
  const [debouncedTileSize, setDebouncedTileSize] = useState(65);
  const tileSizeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === "undefined") return false;
    return /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent);
  });
  const [seed, setSeed] = useState(0);
  const [noRotation, setNoRotation] = useState(false);
  const [lineColor, setLineColor] = useState("#FFA500");
  const [lineWidth, setLineWidth] = useState(200);
  const [lineOpacity, setLineOpacity] = useState(0.9);
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [bgOpacity, setBgOpacity] = useState(0.5);
  const [patternType, setPatternType] = useState<PatternType>("custom4!!!");
  const [squareSize, setSquareSize] = useState(0);
  const [panelMinimized, setPanelMinimized] = useState(false);
  const [isPickingColor, setIsPickingColor] = useState(false);
  const [brightnessThreshold, setBrightnessThreshold] = useState(0.5);
  const [replaceLightestColor, setReplaceLightestColor] = useState("#FF0000");
  const [isReplacingLightest, setIsReplacingLightest] = useState(false);
  const [applyReplacementNow, setApplyReplacementNow] = useState(false);
  const [replaceShadowColor, setReplaceShadowColor] = useState("#0000FF");
  const [isReplacingShadow, setIsReplacingShadow] = useState(false);
  const [applyReplacementShadowNow, setApplyReplacementShadowNow] = useState(false);
  const [replaceNeutralColor, setReplaceNeutralColor] = useState("#808080");
  const [isReplacingNeutral, setIsReplacingNeutral] = useState(false);
  const [applyReplacementNeutralNow, setApplyReplacementNeutralNow] = useState(false);
  const [isFrozen, setIsFrozen] = useState(false);
  const [saveFormat, setSaveFormat] = useState<"png" | "jpeg">("jpeg");
  const [jpegQuality, setJpegQuality] = useState(1);
  const [hiResView, setHiResView] = useState(1);
  const [showResolutionDialog, setShowResolutionDialog] = useState(false);
  const [pendingResolution, setPendingResolution] = useState<number | null>(null);
  const [globalStorageUsagePercent, setGlobalStorageUsagePercent] = useState(0);
  const [showQuotaExceededDialog, setShowQuotaExceededDialog] = useState(false);
  const [quotaCacheResult, setQuotaCacheResult] = useState<{ keysCleared: number; bytesFreed: number } | null>(null);
  
  // Removed mobile cap - user can now use 4x on iPad
  const [showGrid, setShowGrid] = useState(false);
  const gridCanvasRef = useRef<HTMLCanvasElement>(null);

  // Background image state for tile editor
  const [tileBackgroundImages, setTileBackgroundImages] = useState<(string | null)[]>(() => 
    Array(9).fill(null)
  );
  const [tileBackgroundOpacities, setTileBackgroundOpacities] = useState<number[]>(() => 
    Array(9).fill(0.9)
  );
  // Cache preloaded images for synchronous drawing
  const bgImageCacheRef = useRef<Map<number, HTMLImageElement>>(new Map());
  
  // Merge layers dialog
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  
  // Undo/Redo system for tile editing - max 10 undo states
  interface UndoFrame {
    tileIndex: number;
    strokes: Stroke[];
    fill: TileFill;
    lineWidth: number;
    lineOpacity: number;
    penColor1: string;
  }
  // Use refs for synchronous undo tracking
  const undoHistoryRef = useRef<UndoFrame[]>([]);
  const undoIndexRef = useRef<number>(0);
  const [, forceUpdate] = useState(0);
  
  // For display purposes
  const [undoHistory, setUndoHistory] = useState<UndoFrame[]>([]);
  const [undoIndex, setUndoIndex] = useState(0);
  
  // Pre-generated tiles state - initialize with fresh generated tiles
  const [tiles, setTiles] = useState<ImageData[]>(() => 
    generateTruchetTiles(lineColor, bgColor, lineWidth, lineOpacity, bgOpacity)
  );
  const tilesLoadedRef = useRef(false);

  // Monitor global storage usage across all AWL apps
  useEffect(() => {
    const updateStorageUsage = () => {
      setGlobalStorageUsagePercent(calculateGlobalStorageUsage());
    };
    updateStorageUsage();
    // Update every 500ms when actively editing
    const interval = setInterval(updateStorageUsage, 500);
    return () => clearInterval(interval);
  }, []);
  
  // Dynamic tile resolution metadata (stores resolution for each of 9 tiles)
  const [tileResolutions, setTileResolutions] = useState<number[]>(() => 
    Array(9).fill(512) // Default to 512 for backward compatibility
  );
  
  const [activeTiles, setActiveTiles] = useState<Set<number>>(() => {
    const active = new Set<number>();
    active.add(0);
    active.add(1);
    return active;
  });

  // Load saved custom tiles from localStorage AFTER component mounts
  // ONLY for custom2 pattern - custom3 starts fresh each time
  useEffect(() => {
    if (tilesLoadedRef.current || patternType !== "custom2") return;
    tilesLoadedRef.current = true;

    const saved = localStorage.getItem("custom2_9t_tiles");
    if (!saved) return;

    try {
      const tileDataUrls = JSON.parse(saved) as (string | null)[];
      
      // Load all tiles synchronously using Image and requestAnimationFrame
      let loadedTiles: ImageData[] = [];
      let loadedCount = 0;

      const tryUpdate = () => {
        if (loadedCount === tileDataUrls.length && loadedTiles.length === 9) {
          setTiles(loadedTiles);
        }
      };

      tileDataUrls.forEach((dataUrl, index) => {
        if (!dataUrl) {
          loadedCount++;
          tryUpdate();
          return;
        }

        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = 512;
            canvas.height = 512;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0);
              const imageData = ctx.getImageData(0, 0, 512, 512);
              loadedTiles[index] = imageData;
            }
          } catch (e) {
            console.log(`Failed to load tile ${index}:`, e);
          }
          loadedCount++;
          tryUpdate();
        };
        img.onerror = () => {
          console.log(`Failed to load tile image ${index}`);
          loadedCount++;
          tryUpdate();
        };
        img.src = dataUrl;
      });
    } catch (e) {
      console.log("Could not load saved tiles:", e);
    }
  }, [patternType]);

  // Tile editor state
  const drawingCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedTileIndex, setSelectedTileIndex] = useState<number | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editorCanvasSize, setEditorCanvasSize] = useState(512);
  const [displayCanvasSize, setDisplayCanvasSize] = useState(600); // Capped display size based on performance
  
  // Stroke recording for vector-like editing
  interface Stroke {
    points: { x: number; y: number }[];
    width: number;
    opacity: number;
    color: string;
    isErasing: boolean;
  }
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const [simplificationLevel, setSimplificationLevel] = useState(33); // 0-100, higher = more detail
  const rawPointsRef = useRef<{ x: number; y: number }[]>([]);
  const [usePenGradient, setUsePenGradient] = useState(false);
  const [penGradientAngle, setPenGradientAngle] = useState(0);
  const [penColor1, setPenColor1] = useState("#000000");
  const [penColor1Opacity, setPenColor1Opacity] = useState(1);
  const [penColor2, setPenColor2] = useState("#FFFFFF");
  const [penColor2Opacity, setPenColor2Opacity] = useState(1);
  
  // Substitution tiling state
  const [substitutionEnabled, setSubstitutionEnabled] = useState(false);
  const [recursionDepth, setRecursionDepth] = useState(1); // 1 or 2 only
  const [groupStrokesEnabled, setGroupStrokesEnabled] = useState(true); // True = group all together, False = simplify each separately
  
  // Helper: Calculate max points based on depth
  const getMaxPoints = (depth: number) => {
    return depth === 1 ? 200 : 80;
  };
  
  // Helper: Count total points in all strokes
  const countTotalPoints = (strokesData: Stroke[]): number => {
    return strokesData.reduce((sum, stroke) => sum + stroke.points.length, 0);
  };
  
  // Helper: Simplify all strokes to fit within point budget
  const simplifyStrokesToBudget = (strokesData: Stroke[], maxPoints: number): Stroke[] => {
    if (groupStrokesEnabled) {
      // GROUP MODE: All strokes simplified together as one unit
      const totalPoints = countTotalPoints(strokesData);
      if (totalPoints <= maxPoints) return strokesData;
      
      const scaleFactor = totalPoints / maxPoints;
      const baseTolerance = calculateTolerance(simplificationLevel);
      const adjustedTolerance = baseTolerance * scaleFactor;
      
      return strokesData.map(stroke => ({
        ...stroke,
        points: simplifyPath(stroke.points, adjustedTolerance)
      }));
    } else {
      // SEPARATE MODE: Each stroke simplified independently to fit budget
      return strokesData.map(stroke => {
        if (stroke.points.length <= maxPoints) return stroke;
        
        const scaleFactor = stroke.points.length / maxPoints;
        const baseTolerance = calculateTolerance(simplificationLevel);
        const adjustedTolerance = baseTolerance * scaleFactor;
        
        return {
          ...stroke,
          points: simplifyPath(stroke.points, adjustedTolerance)
        };
      });
    }
  };
  
  // Tile fill layers (drawn BEFORE strokes)
  interface TileFill {
    type: "none" | "solid" | "gradient";
    solidColor?: string;
    gradientColor1?: string;
    gradientColor2?: string;
    gradientAngle?: number;
  }
  const [tileFill, setTileFill] = useState<TileFill>({ type: "none" });
  const [showGradientFillControls, setShowGradientFillControls] = useState(false);
  const [gradientFillAngle, setGradientFillAngle] = useState(0);
  const [gradientFillColor1, setGradientFillColor1] = useState("#000000");
  const [gradientFillColor2, setGradientFillColor2] = useState("#FFFFFF");

  // Douglas-Peucker path simplification algorithm
  const simplifyPath = (points: { x: number; y: number }[], tolerance: number): { x: number; y: number }[] => {
    if (points.length < 3) return points;

    const dmax = (p1: { x: number; y: number }, p2: { x: number; y: number }, line: { x: number; y: number }[]) => {
      if (line.length < 2) return 0;
      const x0 = line[0].x, y0 = line[0].y;
      const x1 = line[1].x, y1 = line[1].y;
      const dx = x1 - x0, dy = y1 - y0;
      let maxDist = 0, maxIdx = 0;
      
      for (let i = 1; i < line.length - 1; i++) {
        let dist = Math.abs(dy * p1.x - dx * p1.y + x1 * y0 - y1 * x0) / Math.sqrt(dy * dy + dx * dx);
        if (dist > maxDist) {
          maxDist = dist;
          maxIdx = i;
        }
      }
      return maxIdx;
    };

    const rdp = (pts: { x: number; y: number }[], tol: number): { x: number; y: number }[] => {
      if (pts.length < 3) return pts;
      
      let maxDist = 0, idx = 0;
      const start = pts[0], end = pts[pts.length - 1];
      
      for (let i = 1; i < pts.length - 1; i++) {
        const dist = Math.abs((end.y - start.y) * pts[i].x - (end.x - start.x) * pts[i].y + end.x * start.y - end.y * start.x) / 
                     Math.sqrt((end.y - start.y) ** 2 + (end.x - start.x) ** 2);
        if (dist > maxDist) {
          maxDist = dist;
          idx = i;
        }
      }
      
      if (maxDist > tol) {
        return [...rdp(pts.slice(0, idx + 1), tol).slice(0, -1), ...rdp(pts.slice(idx), tol)];
      } else {
        return [start, end];
      }
    };
    
    return rdp(points, tolerance);
  };

  // Calculate tolerance based on simplification slider (inverse: 0 = high tolerance/simple, 100 = low tolerance/detailed)
  const calculateTolerance = (level: number) => {
    // At level 100, tolerance is 0.1 (very detailed)
    // At level 0, tolerance is 10 (very simplified)
    return Math.max(0.1, 10 - (level / 10));
  };

  // Helper to get storage prefix based on pattern type
  const getStoragePrefix = (pattern: string) => {
    return (pattern === "custom3" || pattern === "custom4!!!") ? pattern : "custom3";
  };

  // Load strokes from localStorage
  const loadStrokesForTile = (tileIdx: number) => {
    try {
      const saved = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_strokes`);
      if (saved) {
        const loaded = JSON.parse(saved) as Stroke[];
        setStrokes(loaded);
      } else {
        setStrokes([]);
      }
    } catch (e) {
      console.log(`Could not load strokes for tile ${tileIdx}:`, e);
      setStrokes([]);
    }
  };

  // Save strokes to localStorage
  const saveStrokesForTile = (tileIdx: number, strokesData: Stroke[]) => {
    try {
      if (strokesData.length > 0) {
        localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_strokes`, JSON.stringify(strokesData));
      } else {
        localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_strokes`);
      }
    } catch (e) {
      console.log(`Could not save strokes for tile ${tileIdx}:`, e);
    }
  };

  // Load pen color settings for a tile
  const loadGradientForTile = (tileIdx: number) => {
    try {
      const saved = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_gradient`);
      if (saved) {
        const gradient = JSON.parse(saved);
        setUsePenGradient(gradient.usePenGradient);
        setPenGradientAngle(gradient.penGradientAngle);
        setPenColor1(gradient.penColor1);
        setPenColor1Opacity(gradient.penColor1Opacity);
        setPenColor2(gradient.penColor2);
        setPenColor2Opacity(gradient.penColor2Opacity);
      } else {
        // Reset to defaults if no saved pen colors for this tile
        setUsePenGradient(false);
        setPenGradientAngle(0);
        setPenColor1("#000000");
        setPenColor1Opacity(1);
        setPenColor2("#FFFFFF");
        setPenColor2Opacity(1);
      }
    } catch (e) {
      console.log(`Could not load pen colors for tile ${tileIdx}:`, e);
      // Reset to defaults on error
      setUsePenGradient(false);
      setPenGradientAngle(0);
      setPenColor1("#000000");
      setPenColor1Opacity(1);
      setPenColor2("#FFFFFF");
      setPenColor2Opacity(1);
    }
  };

  // Save pen color settings for a tile
  const saveGradientForTile = (tileIdx: number) => {
    try {
      const gradient = {
        usePenGradient,
        penGradientAngle,
        penColor1,
        penColor1Opacity,
        penColor2,
        penColor2Opacity,
      };
      localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_gradient`, JSON.stringify(gradient));
    } catch (e) {
      console.log(`Could not save pen colors for tile ${tileIdx}:`, e);
    }
  };

  // Load tile fill from localStorage
  const loadTileFillForTile = (tileIdx: number) => {
    try {
      const saved = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_fill`);
      if (saved) {
        const fill = JSON.parse(saved) as TileFill;
        setTileFill(fill);
      } else {
        setTileFill({ type: "none" });
      }
    } catch (e) {
      console.log(`Could not load fill for tile ${tileIdx}:`, e);
      setTileFill({ type: "none" });
    }
  };

  // Save tile fill to localStorage
  const saveTileFillForTile = (tileIdx: number, fill: TileFill) => {
    try {
      localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_fill`, JSON.stringify(fill));
    } catch (e) {
      console.log(`Could not save fill for tile ${tileIdx}:`, e);
    }
  };

  // Import and resize background image to editor canvas size
  const importBackgroundImage = (tileIdx: number) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) return;

      // Check file size - show compression message if > 5MB, allow up to 10MB
      const fileSizeMB = file.size / (1024 * 1024);
      if (fileSizeMB > 10) {
        toast({
          title: "File too large",
          description: "Maximum 10MB allowed. Please choose a smaller image.",
          variant: "destructive",
        });
        return;
      }

      if (fileSizeMB > 5) {
        toast({
          title: "Compressing image",
          description: "Your file is a little large. We are going to compress it.",
        });
      }

      try {
        // CLEAR OLD CACHE FIRST if replacing
        bgImageCacheRef.current?.delete(tileIdx);
        
        const reader = new FileReader();
        reader.onload = (evt: any) => {
          const img = new Image();
          img.onload = () => {
            // Use CURRENT editorCanvasSize (not stale closure value)
            const currentSize = editorCanvasSize;
            
            // Create canvas at editor size and resize image to fit
            const canvas = document.createElement("canvas");
            canvas.width = currentSize;
            canvas.height = currentSize;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;

            // Draw resized image to fill tile square
            ctx.drawImage(img, 0, 0, currentSize, currentSize);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.9); // JPEG for compression
            
            // Store tile resolution metadata
            const newResolutions = [...tileResolutions];
            newResolutions[tileIdx] = currentSize;
            setTileResolutions(newResolutions);
            localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_resolution`, currentSize.toString());
            
            // Preload image into cache for synchronous drawing
            const cachedImg = new Image();
            cachedImg.onload = () => {
              // Set the new cached image (old one already deleted)
              bgImageCacheRef.current?.set(tileIdx, cachedImg);
              
              // Update state and save (default to 90% opacity)
              const newBgImages = [...tileBackgroundImages];
              newBgImages[tileIdx] = dataUrl;
              setTileBackgroundImages(newBgImages);
              
              const newOpacities = [...tileBackgroundOpacities];
              newOpacities[tileIdx] = 0.9;
              setTileBackgroundOpacities(newOpacities);
              
              localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_image`, dataUrl);
              localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_opacity`, "0.9");
              
              toast({
                title: "✓ Image imported",
                description: `Tile ${tileIdx + 1} set to ${currentSize}×${currentSize}px`,
              });
              
              // Redraw canvas to show new background with strokes on top
              redrawFromStrokes(false);
            };
            cachedImg.src = dataUrl;
          };
          img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
      } catch (e) {
        console.log("Failed to import background image:", e);
        toast({
          title: "Error",
          description: "Failed to import background image",
          variant: "destructive",
        });
      }
    };
    input.click();
  };

  // Load background images from localStorage
  const loadBackgroundImagesForTile = (tileIdx: number) => {
    try {
      const saved = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_image`);
      const savedOpacity = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_opacity`);
      
      const newBgImages = [...tileBackgroundImages];
      const newOpacities = [...tileBackgroundOpacities];
      
      // Set opacity first (outside cache loading)
      if (savedOpacity) {
        newOpacities[tileIdx] = parseFloat(savedOpacity);
      } else {
        newOpacities[tileIdx] = 0.9; // Default to 90% opacity
      }
      setTileBackgroundOpacities(newOpacities);
      
      if (saved) {
        // Preload image into cache FIRST before updating state
        const cachedImg = new Image();
        cachedImg.onload = () => {
          // Cache is populated - now update state and redraw
          bgImageCacheRef.current?.set(tileIdx, cachedImg);
          newBgImages[tileIdx] = saved;
          setTileBackgroundImages(newBgImages);
          redrawFromStrokes(false);
        };
        cachedImg.src = saved;
      } else {
        // No image, just update state
        newBgImages[tileIdx] = null;
        setTileBackgroundImages(newBgImages);
      }
    } catch (e) {
      console.log(`Could not load background image for tile ${tileIdx}:`, e);
    }
  };

  // Save background image and opacity to localStorage
  const saveBackgroundImageForTile = (tileIdx: number) => {
    try {
      if (tileBackgroundImages[tileIdx]) {
        localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_image`, tileBackgroundImages[tileIdx]!);
      }
      localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_opacity`, tileBackgroundOpacities[tileIdx].toString());
    } catch (e) {
      console.log(`Could not save background image for tile ${tileIdx}:`, e);
    }
  };

  // Clear background image for tile
  const clearBackgroundImage = (tileIdx: number) => {
    bgImageCacheRef.current?.delete(tileIdx);
    const newBgImages = [...tileBackgroundImages];
    newBgImages[tileIdx] = null;
    setTileBackgroundImages(newBgImages);
    localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_image`);
    localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileIdx}_bg_opacity`);
    redrawFromStrokes(false);
  };

  // Draw tile fill layer (solid or gradient) - called BEFORE strokes
  const drawTileFill = (ctx: CanvasRenderingContext2D) => {
    if (tileFill.type === "solid" && tileFill.solidColor) {
      ctx.fillStyle = tileFill.solidColor;
      ctx.fillRect(0, 0, editorCanvasSize, editorCanvasSize);
    } else if (tileFill.type === "gradient" && tileFill.gradientColor1 && tileFill.gradientColor2 && tileFill.gradientAngle !== undefined) {
      const angleRad = (tileFill.gradientAngle * Math.PI) / 180;
      const centerX = editorCanvasSize / 2;
      const radius = editorCanvasSize / 2;
      const x1 = centerX + radius * Math.cos(angleRad);
      const y1 = centerX + radius * Math.sin(angleRad);
      const x2 = centerX - radius * Math.cos(angleRad);
      const y2 = centerX - radius * Math.sin(angleRad);
      
      const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
      gradient.addColorStop(0, tileFill.gradientColor1);
      gradient.addColorStop(1, tileFill.gradientColor2);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, editorCanvasSize, editorCanvasSize);
    }
  };

  // Draw background image if available (uses cached preloaded image)
  const drawBackgroundImage = (ctx: CanvasRenderingContext2D, tileIdx: number) => {
    const cachedImg = bgImageCacheRef.current?.get(tileIdx);
    if (!cachedImg) return;

    try {
      // Ensure composite mode is normal before drawing background
      ctx.globalCompositeOperation = "source-over";
      const opacity = tileBackgroundOpacities[tileIdx];
      ctx.globalAlpha = opacity;
      ctx.drawImage(cachedImg, 0, 0, editorCanvasSize, editorCanvasSize);
      ctx.globalAlpha = 1;
    } catch (e) {
      console.log("Failed to draw background image:", e);
    }
  };

  // Redraw canvas from strokes (uses global lineWidth/lineOpacity for live artistic control)
  const redrawFromStrokes = (fillBg: boolean = false) => {
    const canvas = drawingCanvasRef.current;
    if (!canvas || selectedTileIndex === null) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    // Completely clear canvas first to remove any old drawings
    ctx.clearRect(0, 0, editorCanvasSize, editorCanvasSize);
    
    // Draw background image first (bottom layer)
    drawBackgroundImage(ctx, selectedTileIndex);
    
    // Draw tile fill second (fill layer)
    drawTileFill(ctx);
    
    // Only fill background if explicitly requested (not during tile editing)
    if (fillBg) {
      fillBackground(ctx, editorCanvasSize, editorCanvasSize);
    }
    
    // Redraw all strokes using GLOBAL slider values for real-time artistic adjustment (on top of fills)
    strokes.forEach(stroke => {
      if (stroke.points.length === 0) return;
      
      // Use CURRENT slider values - allows live tweaking
      const effectiveWidth = lineWidth * 2;
      
      if (stroke.isErasing) {
        // Redraw erasing strokes
        stroke.points.forEach((pt, i) => {
          if (i === 0) return;
          const prev = stroke.points[i - 1];
          // Draw line from prev to pt with eraser
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.lineWidth = effectiveWidth;
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        });
      } else {
        // Redraw pen strokes with CURRENT slider values for real-time adjustment
        const r = parseInt(stroke.color.slice(1, 3), 16);
        const g = parseInt(stroke.color.slice(3, 5), 16);
        const b = parseInt(stroke.color.slice(5, 7), 16);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
        ctx.lineWidth = effectiveWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        stroke.points.slice(1).forEach(pt => {
          ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }
    });
  };

  // Redraw whenever lineWidth, lineOpacity, gradient, tile fill, or background changes
  useEffect(() => {
    if (selectedTileIndex === null) return;
    redrawFromStrokes();
  }, [lineWidth, lineOpacity, selectedTileIndex, usePenGradient, penGradientAngle, penColor1, penColor1Opacity, penColor2, penColor2Opacity, tileFill, tileBackgroundImages, tileBackgroundOpacities]);

  // Load background image when tile is selected
  useEffect(() => {
    if (selectedTileIndex === null) return;
    loadBackgroundImagesForTile(selectedTileIndex);
  }, [selectedTileIndex]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isPickingColor) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Get click position relative to canvas
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width));
    const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height));

    // Sample pixel color
    const imageData = ctx.getImageData(x, y, 1, 1);
    const r = imageData.data[0];
    const g = imageData.data[1];
    const b = imageData.data[2];

    // Convert RGB to hex
    const hex = "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    
    setLineColor(hex);
    setIsPickingColor(false);
    
    toast({
      title: "Color sampled",
      description: `Line color set to ${hex}`,
    });
  };

  const applyReplaceLightest = () => {
    setApplyReplacementNow(true);
    toast({
      title: "Applying color replacement...",
      description: `Light colors (above ${Math.round(brightnessThreshold * 100)}%) will be replaced`,
    });
  };

  const applyReplaceShadow = () => {
    setApplyReplacementShadowNow(true);
    toast({
      title: "Applying shadow replacement...",
      description: `Darkest colors will be replaced`,
    });
  };

  const applyReplaceNeutral = () => {
    setApplyReplacementNeutralNow(true);
    toast({
      title: "Applying neutral replacement...",
      description: `Most neutral colors will be replaced`,
    });
  };

  // Calculate estimated file size for resolution change
  const estimateFileSize = (multiplier: number) => {
    if (!canvasRef.current) return "unknown";
    const pixels = (squareSize || 1000) * (squareSize || 1000) * multiplier * multiplier;
    const estimatedBytes = pixels * 4 * 0.7; // Rough estimate accounting for compression
    const mb = estimatedBytes / (1024 * 1024);
    return mb.toFixed(2);
  };

  // Handle resolution change with confirmation dialog
  const handleResolutionChange = (multiplier: number) => {
    if (multiplier === hiResView) {
      // Same resolution, show dialog to confirm re-render
      setPendingResolution(multiplier);
      setShowResolutionDialog(true);
    } else {
      // Different resolution, show dialog to confirm change and re-render
      setPendingResolution(multiplier);
      setShowResolutionDialog(true);
    }
  };

  const confirmResolutionChange = () => {
    if (pendingResolution) {
      setHiResView(pendingResolution);
      setSeed(seed + 1);
    }
    setShowResolutionDialog(false);
    setPendingResolution(null);
  };

  // Debounce tile size adjustments - 300ms for 1x/2x, 800ms for 3x/4x to prevent crashes
  useEffect(() => {
    if (tileSizeTimeoutRef.current) {
      clearTimeout(tileSizeTimeoutRef.current);
    }
    const delayMs = hiResView >= 3 ? 800 : 300;
    tileSizeTimeoutRef.current = setTimeout(() => {
      setDebouncedTileSize(tileSize);
    }, delayMs);
    
    return () => {
      if (tileSizeTimeoutRef.current) {
        clearTimeout(tileSizeTimeoutRef.current);
      }
    };
  }, [tileSize, hiResView]);

  const handleSaveImage = async () => {
    const sourceCanvas = canvasRef.current;
    if (!sourceCanvas) return;

    // For 4x resolution, wait longer to ensure rendering is complete
    if (hiResView === 4) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    try {
      const mimeType = saveFormat === "png" ? "image/png" : "image/jpeg";
      const fileExt = saveFormat === "png" ? "png" : "jpg";
      const fileName = `truchet-tile-${Date.now()}.${fileExt}`;
      
      // For 4x, use the already-rendered canvas directly with toBlob
      if (hiResView === 4) {
        await saveCanvasAs(
          sourceCanvas,
          "Truchet Tiles Pattern",
          fileName,
          mimeType as 'image/jpeg' | 'image/png',
          saveFormat === "jpeg" ? jpegQuality : undefined,
        );
        toast({ title: "Saved to camera roll", description: `4x resolution ${saveFormat.toUpperCase()} saved` });
      } else {
        // For 1x/2x/3x, create intermediate canvas at desired multiplier
        const hiResCanvas = document.createElement("canvas");
        const multiplier = hiResView;
        hiResCanvas.width = sourceCanvas.width * multiplier;
        hiResCanvas.height = sourceCanvas.height * multiplier;
        
        const hiResCtx = hiResCanvas.getContext("2d", { willReadFrequently: true });
        if (!hiResCtx) {
          toast({
            title: "Error",
            description: "Failed to create rendering context",
            variant: "destructive",
          });
          return;
        }

        // Scale and render the canvas content at high resolution
        hiResCtx.scale(multiplier, multiplier);
        hiResCtx.drawImage(sourceCanvas, 0, 0);
        
        await saveCanvasAs(
          hiResCanvas,
          "Truchet Tiles Pattern",
          fileName,
          mimeType as 'image/jpeg' | 'image/png',
          saveFormat === "jpeg" ? jpegQuality : undefined,
        );
        toast({ title: "Saved", description: `${multiplier}x resolution ${saveFormat.toUpperCase()} saved` });
      }
    } catch (err) {
      console.error("Save error:", err);
      toast({
        title: "Error saving pattern",
        description: "Failed to save the pattern",
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Skip redrawing if frozen (after color replacement)
    if (isFrozen) return;

    // Calculate square canvas size based on viewport (leave room for UI and buttons)
    const padding = 20;
    const maxSize = Math.min(window.innerWidth, window.innerHeight) - padding * 2;
    // Cap canvas to 700px to keep buttons accessible below
    const displaySize = Math.min(maxSize, 700);
    const hiResMultiplier = hiResView;
    const canvasSize = displaySize * hiResMultiplier;
    
    setSquareSize(displaySize);
    
    // Set canvas to high-resolution dimensions
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    
    // Scale context for high-res rendering
    if (hiResMultiplier > 1) {
      ctx.scale(hiResMultiplier, hiResMultiplier);
    }

    // Fill background with opacity
    const bgR = parseInt(bgColor.slice(1, 3), 16);
    const bgG = parseInt(bgColor.slice(3, 5), 16);
    const bgB = parseInt(bgColor.slice(5, 7), 16);
    ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
    ctx.fillRect(0, 0, displaySize, displaySize);

    // Seeded random number generator for reproducible patterns
    const seededRandom = (() => {
      let currentSeed = seed + 12345;
      return () => {
        currentSeed = (currentSeed * 9301 + 49297) % 233280;
        return currentSeed / 233280;
      };
    })();

    // Draw multiple tiles across canvas - tile size is adjustable
    // At higher resolutions, reduce tile size to fit more tiles (4x view = 1/4 tile size)
    // This creates finer detail at higher resolutions
    const effectiveTileSize = debouncedTileSize / hiResMultiplier;
    
    // Calculate extra padding for lineWidth overflow (torus wrapping)
    const linePadding = Math.ceil((lineWidth / 2) / effectiveTileSize);
    const tilesX = Math.ceil(displaySize / effectiveTileSize) + 1 + linePadding * 2;
    const tilesY = Math.ceil(displaySize / effectiveTileSize) + 1 + linePadding * 2;
    const tileOffsetX = -linePadding;
    const tileOffsetY = -linePadding;

    // Convert hex color to rgba with opacity
    const r = parseInt(lineColor.slice(1, 3), 16);
    const g = parseInt(lineColor.slice(3, 5), 16);
    const b = parseInt(lineColor.slice(5, 7), 16);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
    ctx.lineWidth = lineWidth;

    const drawClassicCurves = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const tileX = (x + tileOffsetX + tilesX) % tilesX;
          const tileY = (y + tileOffsetY + tilesY) % tilesY;
          const x0 = (x + tileOffsetX) * effectiveTileSize;
          const y0 = (y + tileOffsetY) * effectiveTileSize;
          // Reset seed for wrapped tiles to match seeded random
          let wrappedSeed = seed + 12345;
          for (let i = 0; i < tileY * tilesX + tileX; i++) {
            wrappedSeed = (wrappedSeed * 9301 + 49297) % 233280;
          }
          const rotation = Math.floor((wrappedSeed / 233280) * 4);

          ctx.beginPath();
          if (rotation === 0) {
            ctx.arc(x0, y0, effectiveTileSize, 0, Math.PI / 2);
          } else if (rotation === 1) {
            ctx.arc(x0 + effectiveTileSize, y0, effectiveTileSize, Math.PI, (3 * Math.PI) / 2);
          } else if (rotation === 2) {
            ctx.arc(x0 + effectiveTileSize, y0 + effectiveTileSize, effectiveTileSize, Math.PI / 2, Math.PI);
          } else {
            ctx.arc(
              x0,
              y0 + effectiveTileSize,
              effectiveTileSize,
              (3 * Math.PI) / 2,
              2 * Math.PI
            );
          }
          ctx.stroke();
        }
      }
    };

    const drawStraightLines = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * effectiveTileSize;
          const y0 = y * effectiveTileSize;
          const orientation = Math.floor(seededRandom() * 2); // 0 = horizontal, 1 = vertical

          ctx.beginPath();
          if (orientation === 0) {
            ctx.moveTo(x0, y0 + effectiveTileSize / 2);
            ctx.lineTo(x0 + effectiveTileSize, y0 + effectiveTileSize / 2);
          } else {
            ctx.moveTo(x0 + effectiveTileSize / 2, y0);
            ctx.lineTo(x0 + effectiveTileSize / 2, y0 + effectiveTileSize);
          }
          ctx.stroke();
        }
      }
    };

    const drawParallelGrid = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;

          ctx.beginPath();
          ctx.moveTo(x0, y0 + tileSize / 2);
          ctx.lineTo(x0 + tileSize, y0 + tileSize / 2);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(x0 + tileSize / 2, y0);
          ctx.lineTo(x0 + tileSize / 2, y0 + tileSize);
          ctx.stroke();
        }
      }
    };

    const drawSpirals = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize + tileSize / 2;
          const y0 = y * tileSize + tileSize / 2;
          const rotation = Math.floor(seededRandom() * 4);

          ctx.beginPath();
          const radius = tileSize / 2.5;
          const startAngle = (rotation * Math.PI) / 2;
          ctx.arc(x0, y0, radius, startAngle, startAngle + Math.PI * 1.5);
          ctx.stroke();
        }
      }
    };

    const drawCheckerboard = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const isEven = (x + y) % 2 === 0;

          ctx.beginPath();
          if (isEven) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + tileSize, y0 + tileSize);
          } else {
            ctx.moveTo(x0 + tileSize, y0);
            ctx.lineTo(x0, y0 + tileSize);
          }
          ctx.stroke();
        }
      }
    };

    const drawBranching = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const rotation = Math.floor(seededRandom() * 4);
          const midX = x0 + tileSize / 2;
          const midY = y0 + tileSize / 2;

          ctx.beginPath();
          if (rotation === 0) {
            ctx.moveTo(midX, y0);
            ctx.lineTo(midX, midY);
            ctx.moveTo(x0, midY);
            ctx.lineTo(midX, midY);
          } else if (rotation === 1) {
            ctx.moveTo(midX, y0);
            ctx.lineTo(midX, midY);
            ctx.moveTo(midX, midY);
            ctx.lineTo(x0 + tileSize, midY);
          } else if (rotation === 2) {
            ctx.moveTo(midX, midY);
            ctx.lineTo(midX, y0 + tileSize);
            ctx.moveTo(x0, midY);
            ctx.lineTo(midX, midY);
          } else {
            ctx.moveTo(midX, midY);
            ctx.lineTo(midX, y0 + tileSize);
            ctx.moveTo(midX, midY);
            ctx.lineTo(x0 + tileSize, midY);
          }
          ctx.stroke();
        }
      }
    };

    const drawTriangular = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const diagonal = Math.floor(seededRandom() * 2);

          ctx.beginPath();
          if (diagonal === 0) {
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + tileSize, y0 + tileSize);
          } else {
            ctx.moveTo(x0 + tileSize, y0);
            ctx.lineTo(x0, y0 + tileSize);
          }
          ctx.stroke();
        }
      }
    };

    const drawFourArc = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const variation = Math.floor(seededRandom() * 4);
          const mid = tileSize / 2;

          ctx.beginPath();
          if (variation === 0) {
            ctx.arc(x0, y0, mid, 0, Math.PI / 2);
            ctx.arc(x0 + tileSize, y0 + tileSize, mid, Math.PI, (3 * Math.PI) / 2);
          } else if (variation === 1) {
            ctx.arc(x0 + tileSize, y0, mid, Math.PI, (3 * Math.PI) / 2);
            ctx.arc(x0, y0 + tileSize, mid, (3 * Math.PI) / 2, 2 * Math.PI);
          } else if (variation === 2) {
            ctx.arc(x0, y0 + tileSize, mid, (3 * Math.PI) / 2, 2 * Math.PI);
            ctx.arc(x0 + tileSize, y0, mid, Math.PI, (3 * Math.PI) / 2);
          } else {
            ctx.arc(x0 + tileSize, y0 + tileSize, mid, Math.PI, (3 * Math.PI) / 2);
            ctx.arc(x0, y0, mid, 0, Math.PI / 2);
          }
          ctx.stroke();
        }
      }
    };

    const drawBezier = () => {
      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const curve = Math.floor(seededRandom() * 4);
          const mid = tileSize / 2;

          ctx.beginPath();
          if (curve === 0) {
            ctx.moveTo(x0, y0);
            ctx.bezierCurveTo(x0 + mid, y0, x0 + mid, y0 + tileSize, x0 + tileSize, y0 + tileSize);
          } else if (curve === 1) {
            ctx.moveTo(x0 + tileSize, y0);
            ctx.bezierCurveTo(x0 + tileSize, y0 + mid, x0, y0 + mid, x0, y0 + tileSize);
          } else if (curve === 2) {
            ctx.moveTo(x0 + tileSize, y0 + tileSize);
            ctx.bezierCurveTo(x0 + mid, y0 + tileSize, x0 + mid, y0, x0, y0);
          } else {
            ctx.moveTo(x0, y0 + tileSize);
            ctx.bezierCurveTo(x0, y0 + mid, x0 + tileSize, y0 + mid, x0 + tileSize, y0);
          }
          ctx.stroke();
        }
      }
    };

    const drawCustom = () => {
      // Create array of active tile INDICES so we can look up strokes
      const activeTileIndices = Array.from(activeTiles).filter(index => tiles[index] !== undefined);
      if (activeTileIndices.length === 0) return; // No active tiles to draw

      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;

          // Randomly select a tile index from active tiles
          const selectedTileIndex = activeTileIndices[Math.floor(seededRandom() * activeTileIndices.length)];
          const tileImageData = tiles[selectedTileIndex];
          
          // Get tile resolution from metadata (default 512 for backward compatibility)
          const tileResolution = tileResolutions[selectedTileIndex] || 512;

          // Convert ImageData to canvas for drawing at the tile's stored resolution
          const tileCanvas = document.createElement("canvas");
          tileCanvas.width = tileResolution;
          tileCanvas.height = tileResolution;
          const tileCtx = tileCanvas.getContext("2d");
          if (!tileCtx) continue;
          
          // If this tile has strokes, redraw from strokes with current lineWidth/opacity
          try {
            const storedStrokes = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${selectedTileIndex}_strokes`);
            const storedFill = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${selectedTileIndex}_fill`);
            
            if (storedStrokes) {
              const strokesData = JSON.parse(storedStrokes) as Stroke[];
              
              // LAYER 1: Draw tile fill first (solid or gradient) - or transparent if none
              if (storedFill) {
                try {
                  const fill = JSON.parse(storedFill) as TileFill;
                  if (fill.type === "solid" && fill.solidColor) {
                    tileCtx.fillStyle = fill.solidColor;
                    tileCtx.fillRect(0, 0, tileResolution, tileResolution);
                  } else if (fill.type === "gradient" && fill.gradientColor1 && fill.gradientColor2 && fill.gradientAngle !== undefined) {
                    const angleRad = (fill.gradientAngle * Math.PI) / 180;
                    const centerX = tileResolution / 2;
                    const radius = tileResolution / 2;
                    const x1 = centerX + radius * Math.cos(angleRad);
                    const y1 = centerX + radius * Math.sin(angleRad);
                    const x2 = centerX - radius * Math.cos(angleRad);
                    const y2 = centerX - radius * Math.sin(angleRad);
                    const gradient = tileCtx.createLinearGradient(x1, y1, x2, y2);
                    gradient.addColorStop(0, fill.gradientColor1);
                    gradient.addColorStop(1, fill.gradientColor2);
                    tileCtx.fillStyle = gradient;
                    tileCtx.fillRect(0, 0, tileResolution, tileResolution);
                  }
                } catch (e) {
                  // If fill parsing fails, just leave transparent
                }
              }
              
              // LAYER 1.5: Draw background image if it exists
              const bgImg = bgImageCacheRef.current?.get(selectedTileIndex);
              if (bgImg) {
                try {
                  tileCtx.globalCompositeOperation = "source-over";
                  const opacity = tileBackgroundOpacities[selectedTileIndex] ?? 0.9;
                  tileCtx.globalAlpha = opacity;
                  tileCtx.drawImage(bgImg, 0, 0, tileResolution, tileResolution);
                  tileCtx.globalAlpha = 1;
                } catch (e) {
                  console.log("Failed to draw background image on tile:", e);
                }
              }
              
              // LAYER 2: Redraw strokes on top of fill
              strokesData.forEach(stroke => {
                if (stroke.points.length === 0) return;
                const effectiveWidth = lineWidth * 2;
                
                if (stroke.isErasing) {
                  stroke.points.forEach((pt, i) => {
                    if (i === 0) return;
                    const prev = stroke.points[i - 1];
                    tileCtx.globalCompositeOperation = "destination-out";
                    tileCtx.beginPath();
                    tileCtx.moveTo(prev.x, prev.y);
                    tileCtx.lineTo(pt.x, pt.y);
                    tileCtx.lineWidth = effectiveWidth;
                    tileCtx.lineCap = "round";
                    tileCtx.stroke();
                    tileCtx.globalCompositeOperation = "source-over";
                  });
                } else {
                  const r = parseInt(stroke.color.slice(1, 3), 16);
                  const g = parseInt(stroke.color.slice(3, 5), 16);
                  const b = parseInt(stroke.color.slice(5, 7), 16);
                  tileCtx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
                  tileCtx.lineWidth = effectiveWidth;
                  tileCtx.lineCap = "round";
                  tileCtx.lineJoin = "round";
                  
                  tileCtx.beginPath();
                  tileCtx.moveTo(stroke.points[0].x, stroke.points[0].y);
                  stroke.points.slice(1).forEach(pt => {
                    tileCtx.lineTo(pt.x, pt.y);
                  });
                  tileCtx.stroke();
                }
              });
            } else {
              // No strokes - draw background image first, then pre-rendered tile
              const bgImg = bgImageCacheRef.current?.get(selectedTileIndex);
              if (bgImg) {
                try {
                  tileCtx.globalCompositeOperation = "source-over";
                  const opacity = tileBackgroundOpacities[selectedTileIndex] ?? 0.9;
                  tileCtx.globalAlpha = opacity;
                  tileCtx.drawImage(bgImg, 0, 0, editorCanvasSize, editorCanvasSize);
                  tileCtx.globalAlpha = 1;
                } catch (e) {
                  console.log("Failed to draw background image on tile:", e);
                }
              }
              tileCtx.putImageData(tileImageData, 0, 0);
            }
          } catch (e) {
            // If anything fails, fall back to pre-rendered tile
            tileCtx.putImageData(tileImageData, 0, 0);
          }

          // Random rotation (skip if noRotation is enabled)
          const rotation = noRotation ? 0 : Math.floor(seededRandom() * 4);

          ctx.save();
          ctx.translate(x0 + tileSize / 2, y0 + tileSize / 2);
          if (!noRotation) {
            ctx.rotate((rotation * Math.PI) / 2);
          }
          
          // Apply lineOpacity to tiles (opacity slider from control panel)
          const prevAlpha = ctx.globalAlpha;
          ctx.globalAlpha = lineOpacity;
          
          ctx.drawImage(
            tileCanvas,
            -tileSize / 2,
            -tileSize / 2,
            tileSize,
            tileSize
          );
          
          // Restore alpha
          ctx.globalAlpha = prevAlpha;
          ctx.restore();
        }
      }
    };

    // Draw selected pattern
    if (patternType === "classic-curves") {
      drawClassicCurves();
    } else if (patternType === "straight-lines") {
      drawStraightLines();
    } else if (patternType === "parallel-grid") {
      drawParallelGrid();
    } else if (patternType === "spirals") {
      drawSpirals();
    } else if (patternType === "checkerboard") {
      drawCheckerboard();
    } else if (patternType === "branching") {
      drawBranching();
    } else if (patternType === "triangular") {
      drawTriangular();
    } else if (patternType === "four-arc") {
      drawFourArc();
    } else if (patternType === "bezier") {
      drawBezier();
    } else if (patternType === "custom" || patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") {
      drawCustom();
    }
  }, [tileSize, seed, lineColor, lineWidth, lineOpacity, bgColor, bgOpacity, patternType, tiles, activeTiles, noRotation]);

  // Separate effect for applying color replacement - doesn't trigger pattern redraw
  useEffect(() => {
    if (!applyReplacementNow) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const width = canvas.width;
    const height = canvas.height;

    // Parse replacement color
    const replR = parseInt(replaceLightestColor.slice(1, 3), 16);
    const replG = parseInt(replaceLightestColor.slice(3, 5), 16);
    const replB = parseInt(replaceLightestColor.slice(5, 7), 16);

    // First pass: find the lightest color (highest brightness)
    let maxBrightness = -1;
    let targetR = 0, targetG = 0, targetB = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      
      const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (brightness > maxBrightness) {
        maxBrightness = brightness;
        targetR = r;
        targetG = g;
        targetB = b;
      }
    }

    // Flood fill: replace only pixels matching the lightest color (exact or near-exact match)
    const visited = new Uint8Array(width * height);
    let replacedCount = 0;
    const tolerance = 5; // Per-channel tolerance (0-255 scale)

    const floodFill = (startX: number, startY: number) => {
      const queue: Array<[number, number]> = [[startX, startY]];
      
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (visited[y * width + x]) continue;
        
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];

        if (a === 0) continue;

        // Check if pixel matches target color (within tolerance)
        if (Math.abs(r - targetR) <= tolerance && 
            Math.abs(g - targetG) <= tolerance && 
            Math.abs(b - targetB) <= tolerance) {
          
          visited[y * width + x] = 1;
          data[idx] = replR;
          data[idx + 1] = replG;
          data[idx + 2] = replB;
          replacedCount++;

          // Add neighbors to queue
          queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        } else {
          visited[y * width + x] = 1;
        }
      }
    };

    // Find ALL instances of the lightest color and flood fill each one
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const pixelIndex = i / 4;
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      
      if (!visited[y * width + x] && 
          Math.abs(r - targetR) <= tolerance && 
          Math.abs(g - targetG) <= tolerance && 
          Math.abs(b - targetB) <= tolerance) {
        floodFill(x, y);
      }
    }

    ctx.putImageData(imageData, 0, 0);
    
    toast({
      title: "✓ Highlights replaced!",
      description: `Replaced ${Math.round(replacedCount)} highlight pixels. Click Unfreeze to edit or Save to download.`,
    });

    setApplyReplacementNow(false);
    setIsFrozen(true);
  }, [applyReplacementNow, replaceLightestColor]);

  // Separate effect for shadow color replacement
  useEffect(() => {
    if (!applyReplacementShadowNow) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const width = canvas.width;
    const height = canvas.height;

    // Parse replacement color
    const replR = parseInt(replaceShadowColor.slice(1, 3), 16);
    const replG = parseInt(replaceShadowColor.slice(3, 5), 16);
    const replB = parseInt(replaceShadowColor.slice(5, 7), 16);

    // First pass: find the darkest color (lowest brightness)
    let minBrightness = Infinity;
    let targetR = 0, targetG = 0, targetB = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      
      const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      if (brightness < minBrightness) {
        minBrightness = brightness;
        targetR = r;
        targetG = g;
        targetB = b;
      }
    }

    // Flood fill: replace only pixels matching the darkest color (exact or near-exact match)
    const visited = new Uint8Array(width * height);
    let replacedCount = 0;
    const tolerance = 5; // Per-channel tolerance (0-255 scale)

    const floodFill = (startX: number, startY: number) => {
      const queue: Array<[number, number]> = [[startX, startY]];
      
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (visited[y * width + x]) continue;
        
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];

        if (a === 0) continue;

        // Check if pixel matches target color (within tolerance)
        if (Math.abs(r - targetR) <= tolerance && 
            Math.abs(g - targetG) <= tolerance && 
            Math.abs(b - targetB) <= tolerance) {
          
          visited[y * width + x] = 1;
          data[idx] = replR;
          data[idx + 1] = replG;
          data[idx + 2] = replB;
          replacedCount++;

          // Add neighbors to queue
          queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        } else {
          visited[y * width + x] = 1;
        }
      }
    };

    // Find ALL instances of the darkest color and flood fill each one
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const pixelIndex = i / 4;
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      
      if (!visited[y * width + x] && 
          Math.abs(r - targetR) <= tolerance && 
          Math.abs(g - targetG) <= tolerance && 
          Math.abs(b - targetB) <= tolerance) {
        floodFill(x, y);
      }
    }

    ctx.putImageData(imageData, 0, 0);
    
    toast({
      title: "✓ Shadows replaced!",
      description: `Replaced ${Math.round(replacedCount)} shadow pixels. Click Unfreeze to edit or Save to download.`,
    });

    setApplyReplacementShadowNow(false);
    setIsFrozen(true);
  }, [applyReplacementShadowNow, replaceShadowColor]);

  // Helper function to convert RGB to HSL
  const rgbToHsl = (r: number, g: number, b: number): [number, number, number] => {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0, s = 0;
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
    return [h, s, l];
  };

  // Effect for neutral color replacement
  useEffect(() => {
    if (!applyReplacementNeutralNow) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const width = canvas.width;
    const height = canvas.height;

    // Parse replacement color
    const replR = parseInt(replaceNeutralColor.slice(1, 3), 16);
    const replG = parseInt(replaceNeutralColor.slice(3, 5), 16);
    const replB = parseInt(replaceNeutralColor.slice(5, 7), 16);

    // First pass: find the most neutral color (lowest saturation)
    let minSaturation = Infinity;
    let targetR = 0, targetG = 0, targetB = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      
      const [h, s, l] = rgbToHsl(r, g, b);
      if (s < minSaturation) {
        minSaturation = s;
        targetR = r;
        targetG = g;
        targetB = b;
      }
    }

    // Flood fill: replace only pixels matching the most neutral color
    const visited = new Uint8Array(width * height);
    let replacedCount = 0;
    const tolerance = 5;

    const floodFill = (startX: number, startY: number) => {
      const queue: Array<[number, number]> = [[startX, startY]];
      
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        
        if (x < 0 || x >= width || y < 0 || y >= height) continue;
        if (visited[y * width + x]) continue;
        
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];

        if (a === 0) continue;

        if (Math.abs(r - targetR) <= tolerance && 
            Math.abs(g - targetG) <= tolerance && 
            Math.abs(b - targetB) <= tolerance) {
          
          visited[y * width + x] = 1;
          data[idx] = replR;
          data[idx + 1] = replG;
          data[idx + 2] = replB;
          replacedCount++;

          queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        } else {
          visited[y * width + x] = 1;
        }
      }
    };

    // Find ALL instances of the most neutral color and flood fill each one
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const pixelIndex = i / 4;
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      
      if (!visited[y * width + x] && 
          Math.abs(r - targetR) <= tolerance && 
          Math.abs(g - targetG) <= tolerance && 
          Math.abs(b - targetB) <= tolerance) {
        floodFill(x, y);
      }
    }

    ctx.putImageData(imageData, 0, 0);
    
    toast({
      title: "✓ Neutral replaced!",
      description: `Replaced ${Math.round(replacedCount)} neutral pixels. Click Unfreeze to edit or Save to download.`,
    });

    setApplyReplacementNeutralNow(false);
    setIsFrozen(true);
  }, [applyReplacementNeutralNow, replaceNeutralColor]);

  const handleResize = () => {
    const padding = 20;
    const maxSize = Math.min(window.innerWidth, window.innerHeight) - padding * 2;
    setSquareSize(maxSize);
  };

  useEffect(() => {
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Toggle tile active state
  const toggleTileActive = (tileIndex: number) => {
    const newActive = new Set(activeTiles);
    if (newActive.has(tileIndex)) {
      newActive.delete(tileIndex);
    } else {
      newActive.add(tileIndex);
    }
    setActiveTiles(newActive);
  };

  // Regenerate pre-generated tiles when colors/settings change (only for non-custom patterns)
  useEffect(() => {
    if (patternType === "custom" || patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") return;
    setTiles(generateTruchetTiles(lineColor, bgColor, lineWidth, lineOpacity, bgOpacity));
  }, [lineColor, bgColor, lineWidth, lineOpacity, bgOpacity, patternType]);

  // Draw grid overlay (non-destructive, doesn't affect saved image)
  const drawGrid = () => {
    const canvas = gridCanvasRef.current;
    if (!canvas || !showGrid) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const majorInterval = 64;
    const minorInterval = 16;
    
    // Draw minor grid lines (lighter)
    ctx.strokeStyle = "rgba(59, 130, 246, 0.2)"; // light blue with opacity
    ctx.lineWidth = 1;
    
    for (let x = 0; x <= canvas.width; x += minorInterval) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    
    for (let y = 0; y <= canvas.height; y += minorInterval) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
    
    // Draw major grid lines (darker, thicker)
    ctx.strokeStyle = "rgba(59, 130, 246, 0.5)"; // darker blue
    ctx.lineWidth = 2;
    
    for (let x = 0; x <= canvas.width; x += majorInterval) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    
    for (let y = 0; y <= canvas.height; y += majorInterval) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  };
  
  // Redraw grid when visibility or canvas size changes
  useEffect(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas) return;
    
    // Match the grid canvas size to the main canvas
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
    
    drawGrid();
  }, [showGrid, squareSize]);

  // Helper to fill background with solid or gradient
  const fillBackground = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    // Safety check: ensure colors are defined, use defaults if not
    const color1 = penColor1 || "#000000";
    const color2 = penColor2 || "#FFFFFF";
    
    if (usePenGradient) {
      const angleRad = (penGradientAngle * Math.PI) / 180;
      const x1 = width / 2 + (width / 2) * Math.cos(angleRad);
      const y1 = height / 2 + (height / 2) * Math.sin(angleRad);
      const x2 = width / 2 - (width / 2) * Math.cos(angleRad);
      const y2 = height / 2 - (height / 2) * Math.sin(angleRad);
      
      const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
      
      const r1 = parseInt(color1.slice(1, 3), 16) || 0;
      const g1 = parseInt(color1.slice(3, 5), 16) || 0;
      const b1 = parseInt(color1.slice(5, 7), 16) || 0;
      
      const r2 = parseInt(color2.slice(1, 3), 16) || 255;
      const g2 = parseInt(color2.slice(3, 5), 16) || 255;
      const b2 = parseInt(color2.slice(5, 7), 16) || 255;
      
      gradient.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, ${penColor1Opacity})`);
      gradient.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, ${penColor2Opacity})`);
      ctx.fillStyle = gradient;
    } else {
      const r = parseInt(color1.slice(1, 3), 16) || 0;
      const g = parseInt(color1.slice(3, 5), 16) || 0;
      const b = parseInt(color1.slice(5, 7), 16) || 0;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${penColor1Opacity})`;
    }
    ctx.fillRect(0, 0, width, height);
  };

  // Performance test to determine display cap
  const performanceTest = () => {
    const testCanvas = document.createElement("canvas");
    testCanvas.width = editorCanvasSize;
    testCanvas.height = editorCanvasSize;
    const testCtx = testCanvas.getContext("2d");
    if (!testCtx) return 600;

    const startTime = performance.now();
    // Simulate drawing at full resolution
    for (let i = 0; i < 5; i++) {
      testCtx.fillStyle = "#000000";
      testCtx.fillRect(0, 0, editorCanvasSize, editorCanvasSize);
    }
    const endTime = performance.now();
    const timeMs = endTime - startTime;

    // If test takes > 100ms, device is struggling - cap at 400px
    // Otherwise allow 600px display
    return timeMs > 100 ? 400 : 600;
  };

  // Load tile into drawing canvas and load strokes - ONLY when tile selection changes
  // Do NOT include tiles in dependencies - we don't want to reload when tiles array changes
  useEffect(() => {
    if (selectedTileIndex === null) return;
    
    // Run performance test to set display cap
    const cap = performanceTest();
    setDisplayCanvasSize(cap);

    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Reset canvas completely to editor size
    canvas.width = editorCanvasSize;
    canvas.height = editorCanvasSize;
    ctx.clearRect(0, 0, editorCanvasSize, editorCanvasSize);
    
    // ONLY load strokes if they actually exist in localStorage
    // This prevents old strokes from being reloaded on subsequent tile opens
    const saved = localStorage.getItem(`${getStoragePrefix(patternType)}_tile_${selectedTileIndex}_strokes`);
    let loadedStrokes: Stroke[] = [];
    if (saved) {
      try {
        const loaded = JSON.parse(saved) as Stroke[];
        if (loaded && loaded.length > 0) {
          loadedStrokes = loaded;
          setStrokes(loaded);
        } else {
          setStrokes([]);
        }
      } catch (e) {
        setStrokes([]);
      }
    } else {
      setStrokes([]);
    }
    
    // Load tile fill
    loadTileFillForTile(selectedTileIndex);
    
    // Load existing tile pixel data if it exists
    const tileData = tiles[selectedTileIndex];
    const isEmpty = tileData && tileData.data && tileData.data.every(byte => byte === 0);
    
    if (tileData && !isEmpty) {
      ctx.putImageData(tileData, 0, 0);
    }
    
    // Initialize undo history with the current state (loaded tile state as frame 0)
    const initialFrame: UndoFrame = {
      tileIndex: selectedTileIndex,
      strokes: loadedStrokes,
      fill: tileFill,
      lineWidth: lineWidth,
      lineOpacity: lineOpacity,
      penColor1: penColor1,
    };
    undoHistoryRef.current = [initialFrame];
    undoIndexRef.current = 0;
    setUndoHistory([initialFrame]);
    setUndoIndex(0);
  }, [selectedTileIndex]);

  // Redraw canvas when fill or strokes change - this preserves fill when drawing
  useEffect(() => {
    if (selectedTileIndex === null) return;
    // Force a complete redraw by clearing canvas first (needed for undo/redo)
    if (isUndoRedoRef.current) {
      const canvas = drawingCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, editorCanvasSize, editorCanvasSize);
        }
      }
      isUndoRedoRef.current = false;
    }
    redrawFromStrokes();
  }, [strokes, tileFill, selectedTileIndex, lineWidth, lineOpacity, editorCanvasSize]);

  // Note: Tiles are stored in React state (memory) only - not persisted to localStorage
  // Strokes and gradient settings are small enough for localStorage
  // Tile PNG data URLs would exceed localStorage quota (5-10MB limit)

  // Helper to get coordinates from mouse or touch event
  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = drawingCanvasRef.current;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    let clientX = 0;
    let clientY = 0;

    if ("touches" in e) {
      if (e.touches.length === 0) return null;
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  // Drawing functions with stroke recording
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    
    const coords = getCoordinates(e);
    if (!coords) return;
    
    // Reset raw points for new stroke
    rawPointsRef.current = [coords];
    
    // Start new stroke with current pen color
    currentStrokeRef.current = {
      points: [coords],
      width: lineWidth,
      opacity: lineOpacity,
      color: penColor1,
      isErasing: false,
    };
  };

  const drawStroke = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!currentStrokeRef.current) return;
    
    const coords = getCoordinates(e);
    if (!coords) return;
    
    // Store raw point
    rawPointsRef.current.push(coords);
    
    // Add simplified point to current stroke based on simplification level
    const tolerance = calculateTolerance(simplificationLevel);
    const simplified = simplifyPath(rawPointsRef.current, tolerance);
    currentStrokeRef.current.points = simplified;
    
    // Only draw if we have at least 2 points after simplification
    if (currentStrokeRef.current.points.length < 2) return;
    
    // Only draw the new line segment (incremental, not full redraw - faster!)
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const effectiveWidth = lineWidth * 2;
    const prev = currentStrokeRef.current.points[currentStrokeRef.current.points.length - 2];
    const curr = currentStrokeRef.current.points[currentStrokeRef.current.points.length - 1];
    
    const r = parseInt(penColor1.slice(1, 3), 16);
    const g = parseInt(penColor1.slice(3, 5), 16);
    const b = parseInt(penColor1.slice(5, 7), 16);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${lineOpacity})`;
    ctx.lineWidth = effectiveWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(curr.x, curr.y);
    ctx.stroke();
  };

  const stopDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    
    // Finalize current stroke with simplification
    if (currentStrokeRef.current && currentStrokeRef.current.points.length > 1) {
      // Apply final simplification
      const tolerance = calculateTolerance(simplificationLevel);
      currentStrokeRef.current.points = simplifyPath(rawPointsRef.current, tolerance);
      
      const newStrokes = [...strokes, currentStrokeRef.current];
      setStrokes(newStrokes);
      // Save strokes immediately
      if (selectedTileIndex !== null) {
        saveStrokesForTile(selectedTileIndex, newStrokes);
        
        // Record undo frame SYNCHRONOUSLY using refs
        const newFrame: UndoFrame = {
          tileIndex: selectedTileIndex,
          strokes: newStrokes,
          fill: tileFill,
          lineWidth: lineWidth,
          lineOpacity: lineOpacity,
          penColor1: penColor1,
        };
        
        // Remove any redo history if we're making a new action
        const newHistory = undoHistoryRef.current.slice(0, undoIndexRef.current + 1);
        newHistory.push(newFrame);
        
        // Keep only last 10 undo frames
        if (newHistory.length > 10) {
          newHistory.shift();
        } else {
          undoIndexRef.current = undoIndexRef.current + 1;
        }
        
        undoHistoryRef.current = newHistory;
        
        // Update state for display
        setUndoHistory(newHistory);
        setUndoIndex(undoIndexRef.current);
      }
    }
    currentStrokeRef.current = null;
    rawPointsRef.current = [];
  };
  
  // Helper to record undo frame for any change
  const recordUndoFrame = (newStrokes: Stroke[], newFill: TileFill) => {
    if (selectedTileIndex === null) return;
    
    const newFrame: UndoFrame = {
      tileIndex: selectedTileIndex,
      strokes: newStrokes,
      fill: newFill,
      lineWidth: lineWidth,
      lineOpacity: lineOpacity,
      penColor1: penColor1,
    };
    
    // Remove any redo history if we're making a new action
    const newHistory = undoHistoryRef.current.slice(0, undoIndexRef.current + 1);
    newHistory.push(newFrame);
    
    // Keep only last 10 undo frames
    if (newHistory.length > 10) {
      newHistory.shift();
    } else {
      undoIndexRef.current = undoIndexRef.current + 1;
    }
    
    undoHistoryRef.current = newHistory;
    setUndoHistory(newHistory);
    setUndoIndex(undoIndexRef.current);
  };
  
  // Track when undo/redo is happening to force redraw
  const isUndoRedoRef = useRef(false);
  
  const undo = () => {
    if (undoIndexRef.current <= 0) return;
    const newIndex = undoIndexRef.current - 1;
    const frame = undoHistoryRef.current[newIndex];
    if (!frame) return;
    
    isUndoRedoRef.current = true;
    setStrokes(frame.strokes);
    setTileFill(frame.fill);
    setLineWidth(frame.lineWidth);
    setLineOpacity(frame.lineOpacity);
    setPenColor1(frame.penColor1);
    undoIndexRef.current = newIndex;
    setUndoIndex(newIndex);
  };
  
  const redo = () => {
    if (undoIndexRef.current >= undoHistoryRef.current.length - 1) return;
    const newIndex = undoIndexRef.current + 1;
    const frame = undoHistoryRef.current[newIndex];
    if (!frame) return;
    
    isUndoRedoRef.current = true;
    setStrokes(frame.strokes);
    setTileFill(frame.fill);
    setLineWidth(frame.lineWidth);
    setLineOpacity(frame.lineOpacity);
    setPenColor1(frame.penColor1);
    undoIndexRef.current = newIndex;
    setUndoIndex(newIndex);
  };

  // Handle simplification level changes - redraw preview with new simplification and record undo
  useEffect(() => {
    if (selectedTileIndex === null || strokes.length === 0) return;
    redrawFromStrokes();
    // Record undo when simplification changes (it affects how strokes are rendered)
    recordUndoFrame(strokes, tileFill);
  }, [simplificationLevel, selectedTileIndex]);
  
  // Record undo when pen width changes
  useEffect(() => {
    if (selectedTileIndex === null) return;
    recordUndoFrame(strokes, tileFill);
  }, [lineWidth]);
  
  // Record undo when pen opacity changes
  useEffect(() => {
    if (selectedTileIndex === null) return;
    recordUndoFrame(strokes, tileFill);
  }, [lineOpacity]);
  
  // Record undo when pen color changes
  useEffect(() => {
    if (selectedTileIndex === null) return;
    recordUndoFrame(strokes, tileFill);
  }, [penColor1]);

  const applySolidFill = (color: string) => {
    const newFill: TileFill = { type: "solid", solidColor: color };
    setTileFill(newFill);
    recordUndoFrame(strokes, newFill);
  };

  const applyGradientFill = () => {
    const newFill: TileFill = {
      type: "gradient",
      gradientColor1: gradientFillColor1,
      gradientColor2: gradientFillColor2,
      gradientAngle: gradientFillAngle,
    };
    setTileFill(newFill);
    recordUndoFrame(strokes, newFill);
    setShowGradientFillControls(false);
  };

  // Serialize all 9 tiles to JPEG data URLs @ 100% quality and save to localStorage
  const saveTilesToJpegPersistence = (tilesToSave: ImageData[]) => {
    try {
      const dataUrls: (string | null)[] = [];
      let completedCount = 0;

      const checkIfAllDone = () => {
        if (completedCount === 9) {
          try {
            localStorage.setItem("custom2_9t_tiles", JSON.stringify(dataUrls));
          } catch (e) {
            if (e instanceof Error && e.name === "QuotaExceededError") {
              setQuotaCacheResult(null);
              setShowQuotaExceededDialog(true);
            }
            console.log("Could not save tiles to localStorage:", e);
          }
        }
      };

      tilesToSave.forEach((imageData, index) => {
        if (!imageData) {
          dataUrls[index] = null;
          completedCount++;
          checkIfAllDone();
          return;
        }

        // Create canvas from ImageData and convert to JPEG data URL @ 100% quality
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.putImageData(imageData, 0, 0);
          // toDataURL with JPEG at 1.0 quality = 100% quality
          dataUrls[index] = canvas.toDataURL("image/jpeg", 1.0);
        } else {
          dataUrls[index] = null;
        }
        completedCount++;
        checkIfAllDone();
      });
    } catch (e) {
      console.log("Error serializing tiles to JPEG:", e);
    }
  };

  const saveTile = () => {
    if (selectedTileIndex === null) return;
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imageData = ctx.getImageData(0, 0, editorCanvasSize, editorCanvasSize);
    const newTiles = [...tiles];
    newTiles[selectedTileIndex] = imageData;
    setTiles(newTiles);
    
    // Save tile resolution metadata
    const newResolutions = [...tileResolutions];
    newResolutions[selectedTileIndex] = editorCanvasSize;
    setTileResolutions(newResolutions);
    localStorage.setItem(`${getStoragePrefix(patternType)}_tile_${selectedTileIndex}_resolution`, editorCanvasSize.toString());
    
    // Save gradient settings, strokes, tile fill, and background image
    saveGradientForTile(selectedTileIndex);
    saveStrokesForTile(selectedTileIndex, strokes);
    saveTileFillForTile(selectedTileIndex, tileFill);
    saveBackgroundImageForTile(selectedTileIndex);
    
    // Save all 9 tiles to localStorage as JPEG @ 100% quality (survives browser clear + republish)
    saveTilesToJpegPersistence(newTiles);
    
    toast({
      title: "✓ Tile saved!",
      description: `Tile ${selectedTileIndex + 1} has been saved (${editorCanvasSize}x${editorCanvasSize})`,
    });
  };

  const mergeLayers = () => {
    if (selectedTileIndex === null) return;
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Capture the complete rendered canvas (all layers merged)
    const mergedImageData = ctx.getImageData(0, 0, editorCanvasSize, editorCanvasSize);
    const newTiles = [...tiles];
    newTiles[selectedTileIndex] = mergedImageData;
    setTiles(newTiles);
    
    // DELETE all layer data - strokes, fill, background image, gradient settings
    const tileNum = selectedTileIndex;
    for (let i = 0; i < 3; i++) {
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_strokes`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_gradient`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_fill`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_bg_image`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_bg_opacity`);
    }
    
    // Clear layer data from memory
    setStrokes([]);
    setTileFill({ type: "none" });
    bgImageCacheRef.current?.delete(tileNum);
    
    const newBgImages = [...tileBackgroundImages];
    newBgImages[tileNum] = null;
    setTileBackgroundImages(newBgImages);
    
    // Redraw the merged result onto the canvas so user can see it
    ctx.putImageData(mergedImageData, 0, 0);
    
    // Save all 9 tiles to localStorage as JPEG @ 100% quality (survives browser clear + republish)
    saveTilesToJpegPersistence(newTiles);
    
    setShowMergeDialog(false);
    
    toast({
      title: "✓ Layers merged!",
      description: `Tile ${selectedTileIndex + 1} has been permanently merged. You can now close the editor.`,
    });
  };

  const clearTile = () => {
    if (selectedTileIndex === null) return;
    
    const tileNum = selectedTileIndex;
    
    // ABSOLUTE NUCLEAR WIPE - DELETE EVERYTHING FOR THIS TILE
    // 1. Destroy ALL localStorage for this tile (multiple times to be certain)
    for (let i = 0; i < 5; i++) {
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_strokes`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_gradient`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_fill`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_bg_image`);
      localStorage.removeItem(`${getStoragePrefix(patternType)}_tile_${tileNum}_bg_opacity`);
    }
    
    // 2. Clear strokes from memory
    setStrokes([]);
    
    // 3. Clear background image from state
    const newBgImages = [...tileBackgroundImages];
    newBgImages[tileNum] = null;
    setTileBackgroundImages(newBgImages);
    
    // 4. Reset all pen colors to factory defaults
    setUsePenGradient(false);
    setPenGradientAngle(0);
    setPenColor1("#000000");
    setPenColor1Opacity(1);
    setPenColor2("#FFFFFF");
    setPenColor2Opacity(1);
    
    // 5. WIPE tile ImageData from React state completely
    const newTiles = [...tiles];
    const emptyTile = new ImageData(editorCanvasSize, editorCanvasSize);
    // Make absolutely sure it's all zeros
    for (let i = 0; i < emptyTile.data.length; i++) {
      emptyTile.data[i] = 0;
    }
    newTiles[tileNum] = emptyTile;
    setTiles(newTiles);
    
    // 6. Obliterate the editor canvas
    const canvas = drawingCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, editorCanvasSize, editorCanvasSize);
      }
    }
    
    // 7. Close the editor completely to reset state
    setSelectedTileIndex(null);
    
    toast({
      title: "✓ TILE ANNIHILATED",
      description: "EVERYTHING deleted. Editor closed. Tile is now blank.",
    });
  };

  // Helper: Draw strokes onto a canvas at given scale and offset (uses tile resolution metadata)
  const drawStrokesOntoCanvas = (ctx: CanvasRenderingContext2D, strokesData: Stroke[], canvasWidth: number, canvasHeight: number, scaleX: number = 1, offsetX: number = 0, offsetY: number = 0, tileIdx: number = 0) => {
    strokesData.forEach(stroke => {
      if (stroke.points.length === 0) return;
      
      if (stroke.isErasing) {
        stroke.points.forEach((pt, i) => {
          if (i === 0) return;
          const prev = stroke.points[i - 1];
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          ctx.moveTo(prev.x * scaleX + offsetX, prev.y * scaleX + offsetY);
          ctx.lineTo(pt.x * scaleX + offsetX, pt.y * scaleX + offsetY);
          ctx.lineWidth = stroke.width * scaleX;
          ctx.lineCap = "round";
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        });
      } else {
        const r = parseInt(stroke.color.slice(1, 3), 16);
        const g = parseInt(stroke.color.slice(3, 5), 16);
        const b = parseInt(stroke.color.slice(5, 7), 16);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${stroke.opacity})`;
        ctx.lineWidth = stroke.width * scaleX;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x * scaleX + offsetX, stroke.points[0].y * scaleX + offsetY);
        stroke.points.slice(1).forEach(pt => {
          ctx.lineTo(pt.x * scaleX + offsetX, pt.y * scaleX + offsetY);
        });
        ctx.stroke();
      }
    });
  };

  // Apply substitution tiling to a target canvas
  const applySubstitutionTiling = (targetCanvas: HTMLCanvasElement, simplifiedStrokes: Stroke[], depth: number, gridSize: number = 512) => {
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) return;
    
    ctx.clearRect(0, 0, gridSize, gridSize);
    
    const gridCount = depth === 1 ? 2 : 4; // 2x2 or 4x4
    const tileSize = gridSize / gridCount;
    
    // Get resolution of current tile being edited (use for scaling strokes)
    const tileResolution = selectedTileIndex !== null ? tileResolutions[selectedTileIndex] || 512 : 512;
    
    // Draw each tile in the grid with the strokes
    for (let row = 0; row < gridCount; row++) {
      for (let col = 0; col < gridCount; col++) {
        const offsetX = col * tileSize;
        const offsetY = row * tileSize;
        
        drawStrokesOntoCanvas(ctx, simplifiedStrokes, tileSize, tileSize, tileSize / tileResolution, offsetX, offsetY, selectedTileIndex || 0);
      }
    }
  };

  const closeTileEditor = () => {
    // Apply substitution tiling to main canvas if enabled
    if (substitutionEnabled && strokes.length > 0) {
      const maxPts = getMaxPoints(recursionDepth);
      const simplified = simplifyStrokesToBudget(strokes, maxPts);
      
      const canvas = canvasRef.current;
      if (canvas) {
        applySubstitutionTiling(canvas, simplified, recursionDepth, canvas.width);
        toast({
          title: "✓ Substitution Applied",
          description: `Depth ${recursionDepth} tiling rendered to canvas`,
        });
      }
    }
    
    // Save all 9 tiles to localStorage as JPEG @ 100% quality before closing (survives browser clear + republish)
    saveTilesToJpegPersistence(tiles);
    setSelectedTileIndex(null);
  };

  const revertTile = () => {
    if (selectedTileIndex === null) return;
    // Reload strokes from localStorage to revert to last saved state
    loadStrokesForTile(selectedTileIndex);
    redrawFromStrokes(false);
    toast({
      title: "✓ Reverted",
      description: `Tile ${selectedTileIndex + 1} reverted to last saved state`,
    });
  };



  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden flex items-center justify-center">
      {/* Home Button */}
      <HomeButton />

      {/* Top Controls - Undo/Redo on left, Format/Save/Home centered */}
      <div className="absolute top-6 left-6 z-20 flex gap-2 items-center">
        {/* Small Undo/Redo Buttons - LEFT SIDE */}
        <div className="flex gap-1 bg-slate-700 p-1 rounded border border-slate-600 items-center">
          <Button
            onClick={undo}
            disabled={undoIndex <= 0}
            size="icon"
            className="h-8 w-8 bg-slate-600 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white"
            data-testid="button-undo"
            title="Undo (10 max)"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
          
          {/* Counter - click to reset to beginning */}
          <button
            onClick={() => {
              setUndoIndex(0);
              if (undoHistory.length > 0) {
                const frame = undoHistory[0];
                setStrokes(frame.strokes);
                setTileFill(frame.fill);
                redrawFromStrokes(false);
              }
            }}
            className="h-8 w-12 bg-slate-600 hover:bg-slate-500 text-white text-xs font-mono px-1 rounded cursor-pointer transition-colors"
            data-testid="button-undo-counter"
            title="Click to reset to beginning"
          >
            {undoIndex}/{undoHistory.length}
          </button>
          
          <Button
            onClick={redo}
            disabled={undoIndex >= undoHistory.length - 1}
            size="icon"
            className="h-8 w-8 bg-slate-600 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white"
            data-testid="button-redo"
            title="Redo"
          >
            <RotateCw className="w-4 h-4" />
          </Button>
        </div>
      </div>
      
      {/* Top Center Buttons - Format/Save/Home */}
      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-20 flex flex-col gap-2 items-center">
        {/* Top Row: Format Selector + Save/Home */}
        <div className="flex gap-2 items-center">
          {/* Save Format Selector */}
          <div className="flex gap-1 bg-slate-700 p-1 rounded border border-slate-600">
            <Button
              onClick={() => setSaveFormat("png")}
              size="sm"
              className={`text-xs h-7 px-2 ${saveFormat === "png" ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
              data-testid="button-format-png"
            >
              PNG
            </Button>
            <Button
              onClick={() => setSaveFormat("jpeg")}
              size="sm"
              className={`text-xs h-7 px-2 ${saveFormat === "jpeg" ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
              data-testid="button-format-jpeg"
            >
              JPEG
            </Button>
          </div>
          
          <Button
            onClick={handleSaveImage}
            className="bg-slate-500 hover:bg-slate-600 text-white gap-2 text-xs md:text-sm"
            data-testid="button-save-pattern"
          >
            <Download className="w-3 h-3 md:w-4 md:h-4" />
            <span className="hidden sm:inline">Save</span>
          </Button>
          <Link href="/">
            <Button
              className="bg-slate-500 hover:bg-slate-600 text-white gap-2 text-xs md:text-sm"
              data-testid="button-back-home"
            >
              <ArrowLeft className="w-3 h-3 md:w-4 md:h-4" />
              <Home className="w-3 h-3 md:w-4 md:h-4" />
            </Button>
          </Link>
        </div>
        
        {/* Hi-Res View Selector + JPEG Quality on same row */}
        <div className="flex items-center gap-2">
          {/* View Resolution Selector */}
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

          {/* JPEG Quality Slider - only show when JPEG selected */}
          {saveFormat === "jpeg" && (
            <div className="flex items-center gap-2 bg-slate-700 px-3 py-2 rounded border border-slate-600">
              <span className="text-xs text-slate-300 whitespace-nowrap">Quality:</span>
              <input
                type="range"
                min="0.5"
                max="1"
                step="0.05"
                value={jpegQuality}
                onChange={(e) => setJpegQuality(parseFloat(e.target.value))}
                className="w-24 h-2 accent-blue-500 cursor-pointer"
                data-testid="slider-jpeg-quality"
              />
              <span className="text-xs text-slate-300 font-mono w-10 text-right">{Math.round(jpegQuality * 100)}%</span>
            </div>
          )}
        </div>
      </div>


      {/* Canvas - Centered Square with Grid Overlay */}
      <div className="flex flex-col items-center gap-2">
        <div className="relative" style={{ width: squareSize, height: squareSize }}>
          {/* Main Truchet Canvas */}
          <canvas
            ref={canvasRef}
            className={`border-2 rounded transition-all absolute top-0 left-0 ${isPickingColor ? "cursor-crosshair border-amber-400 shadow-lg shadow-amber-400" : "cursor-crosshair border-slate-600"}`}
            style={{ width: squareSize, height: squareSize }}
            onClick={handleCanvasClick}
            data-testid="canvas-truchet"
          />
          
          {/* Grid Overlay Canvas (non-interactive) */}
          <canvas
            ref={gridCanvasRef}
            className="border-2 rounded absolute top-0 left-0 pointer-events-none"
            style={{ width: squareSize, height: squareSize }}
            data-testid="canvas-grid-overlay"
          />
        </div>
        
        {/* Fine-tune tile size arrows */}
        <div className="flex gap-2 items-center text-slate-300 text-xs">
          <Button
            size="icon"
            variant="outline"
            onClick={() => setTileSize(Math.max(1, tileSize - 1))}
            className="h-7 w-7"
            data-testid="button-tile-size-decrease"
            title="Decrease tile size by 1px"
          >
            <ChevronDown className="w-4 h-4" />
          </Button>
          <span className="font-mono bg-slate-800 px-2 py-1 rounded border border-slate-600">{tileSize}px</span>
          <Button
            size="icon"
            variant="outline"
            onClick={() => setTileSize(tileSize + 1)}
            className="h-7 w-7"
            data-testid="button-tile-size-increase"
            title="Increase tile size by 1px"
          >
            <ChevronUp className="w-4 h-4" />
          </Button>
        </div>
      </div>


      {/* Control Panel - Bottom Right, Mobile-Responsive, Collapsible */}
      <div className={`control-panel absolute bottom-2 right-3 md:bottom-6 md:right-6 bg-slate-800 bg-opacity-95 p-2 md:p-4 rounded-lg border border-slate-600 w-44 md:w-56 z-10 select-none transition-all ${panelMinimized ? "max-h-10" : "max-h-[calc(100vh-120px)] md:max-h-full space-y-2 md:space-y-4"} overflow-y-auto`}>
        <div className="flex items-center justify-between sticky top-0 bg-slate-800 pb-1 md:pb-2">
          <h3 className="text-slate-300 text-sm font-medium">Truchet Tiles</h3>
          <div className="flex gap-2">
            <button
              onClick={() => setSeed(seed + 1)}
              className="text-slate-400 hover:text-slate-200 transition-colors"
              data-testid="button-refresh-pattern"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => setPanelMinimized(!panelMinimized)}
              className="text-slate-400 hover:text-slate-200 transition-colors"
              data-testid="button-toggle-panel"
            >
              {panelMinimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!panelMinimized && (
        <>
        {/* Grid Toggle in Control Panel */}
        <Button
          onClick={() => setShowGrid(!showGrid)}
          className={`w-full text-xs h-7 ${showGrid ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white mb-2`}
          data-testid="button-toggle-grid-panel"
        >
          Grid: {showGrid ? "ON" : "OFF"}
        </Button>
        
        <Button
          onClick={() => { setNoRotation(false); setSeed(seed + 1); }}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs py-1 h-8 mb-1"
          data-testid="button-render-pattern"
        >
          Render Pattern
        </Button>
        
        <Button
          onClick={() => { setNoRotation(true); setSeed(seed + 1); }}
          className="w-full bg-purple-600 hover:bg-purple-700 text-white text-xs py-1 h-8 mb-2"
          data-testid="button-render-norot"
        >
          Render NoRot
        </Button>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Pattern Type
          </label>
          <Select value={patternType} onValueChange={(value) => setPatternType(value as PatternType)}>
            <SelectTrigger className="bg-slate-700 border-slate-500 text-white" data-testid="select-pattern-type">
              <SelectValue className="text-white" />
            </SelectTrigger>
            <SelectContent className="bg-slate-700 border-slate-500 text-slate-200">
              <SelectItem value="custom3">Custom3 9-T (Editable)</SelectItem>
              <SelectItem value="custom4!!!">Custom4!!! 9-T (Editable)</SelectItem>
              <SelectItem value="custom2">Custom2 9-T</SelectItem>
              <SelectItem value="custom">Custom (9-Tile)</SelectItem>
              <SelectItem value="classic-curves">Classic Curves</SelectItem>
              <SelectItem value="straight-lines">Straight Lines</SelectItem>
              <SelectItem value="parallel-grid">Parallel Grid</SelectItem>
              <SelectItem value="spirals">Spirals</SelectItem>
              <SelectItem value="checkerboard">Checkerboard</SelectItem>
              <SelectItem value="branching">Branching</SelectItem>
              <SelectItem value="triangular">Triangular</SelectItem>
              <SelectItem value="four-arc">Four-Arc</SelectItem>
              <SelectItem value="bezier">Bézier Curves</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {(patternType === "custom" || patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") && (
          <div>
            <div className="flex gap-1 mb-2">
              <Button
                onClick={() => setIsEditMode(false)}
                size="icon"
                className={`h-6 w-6 ${!isEditMode ? "bg-green-600 hover:bg-green-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
                data-testid="button-select-mode"
                title="Select mode"
              >
                <Check className="w-3 h-3" />
              </Button>
              {(patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") && (
                <Button
                  onClick={() => setIsEditMode(true)}
                  className={`flex-1 text-xs h-6 ${isEditMode ? "bg-blue-600 hover:bg-blue-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
                  data-testid="button-edit-mode"
                >
                  EDIT
                </Button>
              )}
              {(patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") && (
                <Button
                  onClick={() => setShowGrid(!showGrid)}
                  size="sm"
                  className={`text-xs h-6 px-2 ${showGrid ? "bg-cyan-600 hover:bg-cyan-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
                  data-testid="button-toggle-grid-editor"
                  title="Toggle grid overlay for alignment"
                >
                  Grid
                </Button>
              )}
            </div>
            <label className="text-slate-300 text-xs font-medium block mb-2">
              Active Tiles ({activeTiles.size})
            </label>
            <div className="grid grid-cols-3 gap-1 mb-2">
              {Array.from({ length: 9 }).map((_, index) => {
                const isActive = activeTiles.has(index);
                return (
                  <button
                    key={index}
                    onClick={() => {
                      if ((patternType === "custom2" || patternType === "custom3" || patternType === "custom4!!!") && isEditMode) {
                        setSelectedTileIndex(index);
                        loadGradientForTile(index);
                      } else {
                        toggleTileActive(index);
                      }
                    }}
                    className={`w-full aspect-square border-2 rounded text-xs font-bold transition-all ${
                      isActive
                        ? "border-green-500 bg-green-900 text-green-100 shadow-lg shadow-green-500"
                        : "border-slate-600 bg-slate-800 text-slate-400 hover:border-slate-500"
                    }`}
                    data-testid={`button-tile-${index}`}
                  >
                    {isActive ? "✓" : index + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Tile Size: {tileSize}px
          </label>
          <Slider
            min={10}
            max={512}
            step={5}
            value={[tileSize]}
            onValueChange={([value]) => setTileSize(value)}
            data-testid="slider-tile-size"
          />
        </div>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Line Color
          </label>
          <input
            type="color"
            value={lineColor}
            onChange={(e) => setLineColor(e.target.value)}
            className="w-full h-8 cursor-pointer rounded border border-slate-500"
            data-testid="input-line-color"
          />
        </div>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Line Width: {lineWidth}px
          </label>
          <Slider
            min={0.5}
            max={555}
            step={1}
            value={[lineWidth]}
            onValueChange={([value]) => setLineWidth(value)}
            data-testid="slider-line-width"
          />
        </div>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Line Opacity: {Math.round(lineOpacity * 100)}%
          </label>
          <Slider
            min={0}
            max={1}
            step={0.1}
            value={[lineOpacity]}
            onValueChange={([value]) => setLineOpacity(value)}
            data-testid="slider-line-opacity"
          />
        </div>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Background Color
          </label>
          <input
            type="color"
            value={bgColor}
            onChange={(e) => setBgColor(e.target.value)}
            className="w-full h-8 cursor-pointer rounded border border-slate-500"
            data-testid="input-bg-color"
          />
        </div>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Background Opacity: {Math.round(bgOpacity * 100)}%
          </label>
          <Slider
            min={0}
            max={1}
            step={0.1}
            value={[bgOpacity]}
            onValueChange={([value]) => setBgOpacity(value)}
            data-testid="slider-bg-opacity"
          />
        </div>

        <Button
          onClick={() => setIsPickingColor(!isPickingColor)}
          className={`w-full gap-2 transition-all ${isPickingColor ? "bg-amber-600 hover:bg-amber-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
          data-testid="button-highlight-color"
        >
          <Droplet className="w-4 h-4" />
          {isPickingColor ? "Pick from canvas..." : "Highlight Color"}
        </Button>

        {isReplacingLightest && (
          <>
            <div>
              <label className="text-slate-300 text-xs font-medium block mb-2">
                Replace With
              </label>
              <input
                type="color"
                value={replaceLightestColor}
                onChange={(e) => setReplaceLightestColor(e.target.value)}
                className="w-full h-8 cursor-pointer rounded border border-slate-500"
                data-testid="input-replace-color"
              />
            </div>

            <Button
              onClick={applyReplaceLightest}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white"
              data-testid="button-apply-replace"
            >
              Replace Lightest
            </Button>
          </>
        )}

        <Button
          onClick={() => setIsReplacingLightest(!isReplacingLightest)}
          className={`w-full transition-all ${isReplacingLightest ? "bg-purple-600 hover:bg-purple-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
          data-testid="button-replace-lightest"
        >
          {isReplacingLightest ? "Hide" : "Replace Lightest Color"}
        </Button>

        {isReplacingShadow && (
          <>
            <div>
              <label className="text-slate-300 text-xs font-medium block mb-2">
                Replace With
              </label>
              <input
                type="color"
                value={replaceShadowColor}
                onChange={(e) => setReplaceShadowColor(e.target.value)}
                className="w-full h-8 cursor-pointer rounded border border-slate-500"
                data-testid="input-replace-shadow-color"
              />
            </div>

            <Button
              onClick={applyReplaceShadow}
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
              data-testid="button-apply-replace-shadow"
            >
              Replace Darkest
            </Button>
          </>
        )}

        <Button
          onClick={() => setIsReplacingShadow(!isReplacingShadow)}
          className={`w-full transition-all ${isReplacingShadow ? "bg-indigo-600 hover:bg-indigo-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
          data-testid="button-replace-shadow"
        >
          {isReplacingShadow ? "Hide" : "Replace Shadow Color"}
        </Button>

        {isReplacingNeutral && (
          <>
            <div>
              <label className="text-slate-300 text-xs font-medium block mb-2">
                Replace With
              </label>
              <input
                type="color"
                value={replaceNeutralColor}
                onChange={(e) => setReplaceNeutralColor(e.target.value)}
                className="w-full h-8 cursor-pointer rounded border border-slate-500"
                data-testid="input-replace-neutral-color"
              />
            </div>

            <Button
              onClick={applyReplaceNeutral}
              className="w-full bg-cyan-600 hover:bg-cyan-700 text-white"
              data-testid="button-apply-replace-neutral"
            >
              Replace Neutral
            </Button>
          </>
        )}

        <Button
          onClick={() => setIsReplacingNeutral(!isReplacingNeutral)}
          className={`w-full transition-all ${isReplacingNeutral ? "bg-cyan-600 hover:bg-cyan-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
          data-testid="button-replace-neutral"
        >
          {isReplacingNeutral ? "Hide" : "Replace Neutral Color"}
        </Button>

        {isFrozen && (
          <Button
            onClick={() => setIsFrozen(false)}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-bold"
            data-testid="button-unfreeze"
          >
            Unfreeze Screen
          </Button>
        )}

        <Button
          onClick={() => {
            setSeed(seed + 1);
            setIsFrozen(false);
          }}
          className="w-full bg-slate-600 hover:bg-slate-700 text-white"
          data-testid="button-new-pattern"
        >
          New Pattern
        </Button>
        </>
        )}
      </div>

      {/* Tile Editor Modal */}
      {selectedTileIndex !== null && (
        <div className="fixed inset-0 bg-black bg-opacity-90 flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-slate-800 rounded-lg border border-slate-600 flex flex-col max-w-2xl w-full max-h-screen h-screen sm:h-auto sm:max-h-screen">
            {/* Header - Fixed */}
            <div className="flex items-center justify-between p-2 sm:p-3 border-b border-slate-600 flex-shrink-0 gap-2">
              <h2 className="text-white text-sm sm:text-lg font-bold">Edit Tile {selectedTileIndex + 1}</h2>
              
              {/* Undo/Redo Controls in Header */}
              <div className="flex gap-1 bg-slate-700 p-1 rounded border border-slate-600 items-center">
                <Button
                  onClick={undo}
                  disabled={undoIndex <= 0}
                  size="icon"
                  className="h-7 w-7 bg-slate-600 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white"
                  data-testid="button-undo-editor"
                  title="Undo (10 max)"
                >
                  <RotateCcw className="w-3 h-3" />
                </Button>
                
                <button
                  onClick={() => {
                    setUndoIndex(0);
                    if (undoHistory.length > 0) {
                      const frame = undoHistory[0];
                      setStrokes(frame.strokes);
                      setTileFill(frame.fill);
                      redrawFromStrokes(false);
                    }
                  }}
                  className="h-7 w-10 bg-slate-600 hover:bg-slate-500 text-white text-xs font-mono px-1 rounded cursor-pointer transition-colors"
                  data-testid="button-undo-counter-editor"
                  title="Click to reset to beginning"
                >
                  {undoIndex}/{undoHistory.length}
                </button>
                
                <Button
                  onClick={redo}
                  disabled={undoIndex >= undoHistory.length - 1}
                  size="icon"
                  className="h-7 w-7 bg-slate-600 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white"
                  data-testid="button-redo-editor"
                  title="Redo"
                >
                  <RotateCw className="w-3 h-3" />
                </Button>
              </div>
              
              <button onClick={closeTileEditor} className="text-slate-400 hover:text-white flex-shrink-0">
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto">
              <div className="p-2 sm:p-3">
                {/* Editor Canvas Size Slider */}
                <div className="mb-3">
                  <label className="text-slate-300 text-xs font-medium block mb-1">
                    Canvas Size: {editorCanvasSize}px
                  </label>
                  <Slider
                    min={300}
                    max={1000}
                    step={50}
                    value={[editorCanvasSize]}
                    onValueChange={([value]) => setEditorCanvasSize(value)}
                    data-testid="slider-editor-canvas-size"
                  />
                </div>

                {/* Drawing Canvas */}
                <div className="flex flex-col items-center gap-2 mb-2">
                  <canvas
                    ref={drawingCanvasRef}
                    width={editorCanvasSize}
                    height={editorCanvasSize}
                    onMouseDown={startDrawing}
                    onMouseMove={drawStroke}
                    onMouseUp={stopDrawing}
                    onMouseLeave={stopDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={drawStroke}
                    onTouchEnd={stopDrawing}
                    className="border-2 sm:border-4 border-slate-600 bg-gray-500 cursor-crosshair touch-none"
                    style={{ width: `min(100vw - 2rem, ${displayCanvasSize}px)`, height: `min(100vw - 2rem, ${displayCanvasSize}px)`, imageRendering: "pixelated" }}
                    data-testid="canvas-tile-editor"
                  />
                </div>

                {/* Drawing Controls */}
                <div className="grid grid-cols-2 gap-2 mb-2">
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Width: {Math.round(lineWidth * 2)}px
                </label>
                <Slider
                  min={1}
                  max={333}
                  step={1}
                  value={[lineWidth]}
                  onValueChange={([value]) => setLineWidth(value)}
                  data-testid="slider-line-width-draw"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Opacity: {Math.round(lineOpacity * 100)}%
                </label>
                <Slider
                  min={0}
                  max={1}
                  step={0.01}
                  value={[lineOpacity]}
                  onValueChange={([value]) => setLineOpacity(value)}
                  data-testid="slider-line-opacity-draw"
                />
              </div>

              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Color
                </label>
                <input
                  type="color"
                  value={penColor1}
                  onChange={(e) => setPenColor1(e.target.value)}
                  className="w-20 h-6 cursor-pointer rounded border border-slate-500"
                  data-testid="input-pen-color"
                />
              </div>

              <div className="col-span-2">
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Simplify: {simplificationLevel}% {simplificationLevel < 50 ? "(Polygon)" : simplificationLevel < 75 ? "(Med)" : "(Smooth)"}
                </label>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={[simplificationLevel]}
                  onValueChange={([value]) => setSimplificationLevel(value)}
                  data-testid="slider-simplification"
                />
              </div>

              {/* Substitution Tiling Controls */}
              <div className="col-span-2 space-y-2 pt-2 border-t border-slate-600">
                <label className="text-slate-300 text-xs font-medium block">Substitution Tiling</label>
                
                <Button
                  onClick={() => setSubstitutionEnabled(!substitutionEnabled)}
                  className={`w-full text-xs h-7 ${substitutionEnabled ? "bg-cyan-600 hover:bg-cyan-700" : "bg-slate-600 hover:bg-slate-700"} text-white`}
                  data-testid="button-substitution-toggle"
                >
                  {substitutionEnabled ? "ON" : "OFF"}
                </Button>

                {substitutionEnabled && (
                  <>
                    <div>
                      <label className="text-slate-300 text-xs font-medium block mb-1">
                        Recursion Depth: {recursionDepth}
                      </label>
                      <Slider
                        min={1}
                        max={2}
                        step={1}
                        value={[recursionDepth]}
                        onValueChange={([value]) => setRecursionDepth(value)}
                        data-testid="slider-recursion-depth"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="group-strokes"
                        checked={groupStrokesEnabled}
                        onChange={(e) => setGroupStrokesEnabled(e.target.checked)}
                        className="cursor-pointer"
                        data-testid="checkbox-group-strokes"
                      />
                      <label htmlFor="group-strokes" className="text-slate-300 text-xs font-medium cursor-pointer">
                        {groupStrokesEnabled ? "Group strokes" : "Separate strokes"}
                      </label>
                    </div>

                    {(() => {
                      const totalPts = countTotalPoints(strokes);
                      const maxPts = getMaxPoints(recursionDepth);
                      const simplified = simplifyStrokesToBudget(strokes, maxPts);
                      const simplifiedPts = countTotalPoints(simplified);
                      const withinBudget = simplifiedPts <= maxPts;
                      
                      // Update preview canvas
                      const previewCanvas = previewCanvasRef.current;
                      if (previewCanvas && strokes.length > 0) {
                        applySubstitutionTiling(previewCanvas, simplified, recursionDepth, 200);
                      }
                      
                      return (
                        <>
                          <div className={`p-2 rounded text-xs ${withinBudget ? "bg-green-900 border border-green-600 text-green-100" : "bg-red-900 border border-red-600 text-red-100"}`}>
                            <div className="font-mono">
                              Points: {simplifiedPts}/{maxPts}
                            </div>
                            {totalPts > maxPts && (
                              <div className="text-slate-200 mt-1">
                                Preview: {totalPts} → {simplifiedPts} pts {groupStrokesEnabled ? "(grouped)" : "(separate)"}
                              </div>
                            )}
                          </div>
                          
                          {strokes.length > 0 && (
                            <div className="text-center">
                              <label className="text-slate-300 text-xs font-medium block mb-1">
                                Preview ({recursionDepth === 1 ? "2×2" : "4×4"} grid)
                              </label>
                              <canvas
                                ref={previewCanvasRef}
                                width={200}
                                height={200}
                                className="w-full border border-slate-600 rounded bg-gray-500"
                                style={{ imageRendering: "pixelated" }}
                                data-testid="canvas-substitution-preview"
                              />
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </>
                )}
              </div>

              {/* Background Image Controls */}
              <div className="col-span-2 space-y-2 pt-2 border-t border-slate-600">
                <label className="text-slate-300 text-xs font-medium block">Background Image</label>
                <div className="flex gap-1">
                  <Button
                    onClick={() => selectedTileIndex !== null && importBackgroundImage(selectedTileIndex)}
                    className="flex-1 text-xs bg-purple-600 hover:bg-purple-700 text-white py-1 px-2 h-6"
                    data-testid="button-import-bg-image"
                  >
                    Import
                  </Button>
                  <Button
                    onClick={() => selectedTileIndex !== null && clearBackgroundImage(selectedTileIndex)}
                    className="flex-1 text-xs bg-slate-600 hover:bg-slate-700 text-white py-1 px-2 h-6"
                    disabled={selectedTileIndex === null || !tileBackgroundImages[selectedTileIndex]}
                    data-testid="button-clear-bg-image"
                  >
                    Clear
                  </Button>
                </div>
                {selectedTileIndex !== null && (
                  <div className="space-y-1">
                    <label className="text-slate-300 text-xs font-medium block">
                      Opacity: {tileBackgroundImages[selectedTileIndex] ? Math.round((tileBackgroundOpacities[selectedTileIndex] ?? 1) * 100) + '%' : 'Import image first'}
                    </label>
                    <Slider
                      min={0}
                      max={1}
                      step={0.05}
                      value={[tileBackgroundOpacities[selectedTileIndex] ?? 1]}
                      onValueChange={([value]) => {
                        if (selectedTileIndex !== null) {
                          const newOpacities = [...tileBackgroundOpacities];
                          newOpacities[selectedTileIndex] = value;
                          setTileBackgroundOpacities(newOpacities);
                          redrawFromStrokes(false);
                        }
                      }}
                      disabled={!tileBackgroundImages[selectedTileIndex]}
                      data-testid="slider-bg-opacity"
                    />
                  </div>
                )}
              </div>

              {/* Fill Controls */}
              <div className="col-span-2 space-y-2 pt-2 border-t border-slate-600">
                <div className="flex gap-1">
                  <label className="text-slate-300 text-xs font-medium flex items-center flex-1">
                    Solid Fill
                  </label>
                  <input
                    type="color"
                    value={tileFill.type === "solid" ? tileFill.solidColor || "#000000" : "#000000"}
                    onChange={(e) => applySolidFill(e.target.value)}
                    className="w-20 h-6 cursor-pointer rounded border border-slate-500"
                    data-testid="input-solid-fill-color"
                  />
                </div>

                <div className="space-y-2">
                  <button
                    onClick={() => setShowGradientFillControls(!showGradientFillControls)}
                    className="w-full text-xs bg-slate-700 hover:bg-slate-600 text-white py-1 px-2 rounded"
                    data-testid="button-toggle-gradient-fill"
                  >
                    {showGradientFillControls ? "Hide" : "Gradient Fill"}
                  </button>
                  
                  {showGradientFillControls && (
                    <div className="space-y-1 bg-slate-700 p-2 rounded">
                      <div>
                        <label className="text-slate-300 text-xs font-medium block mb-1">
                          Angle: {gradientFillAngle}°
                        </label>
                        <Slider
                          min={0}
                          max={360}
                          step={5}
                          value={[gradientFillAngle]}
                          onValueChange={([value]) => setGradientFillAngle(value)}
                          data-testid="slider-gradient-fill-angle"
                        />
                      </div>
                      <div className="flex gap-1 items-center">
                        <label className="text-slate-300 text-xs font-medium">Color 1</label>
                        <input
                          type="color"
                          value={gradientFillColor1}
                          onChange={(e) => setGradientFillColor1(e.target.value)}
                          className="w-12 h-5 cursor-pointer rounded border border-slate-500"
                          data-testid="input-gradient-fill-color1"
                        />
                      </div>
                      <div className="flex gap-1 items-center">
                        <label className="text-slate-300 text-xs font-medium">Color 2</label>
                        <input
                          type="color"
                          value={gradientFillColor2}
                          onChange={(e) => setGradientFillColor2(e.target.value)}
                          className="w-12 h-5 cursor-pointer rounded border border-slate-500"
                          data-testid="input-gradient-fill-color2"
                        />
                      </div>
                      <button
                        onClick={applyGradientFill}
                        className="w-full text-xs bg-blue-600 hover:bg-blue-700 text-white py-1 px-2 rounded"
                        data-testid="button-apply-gradient-fill"
                      >
                        Apply Gradient
                      </button>
                    </div>
                  )}
                </div>
              </div>

              </div>
            </div>
            </div>

            {/* Action Buttons - Fixed at Bottom */}
            <div className="flex gap-1 flex-wrap p-2 sm:p-3 border-t border-slate-600 flex-shrink-0 bg-slate-800">
              <Button
                onClick={clearTile}
                className="flex-1 min-w-14 bg-slate-600 hover:bg-slate-700 text-white text-xs h-7"
                data-testid="button-clear-tile"
              >
                Clear
              </Button>
              <Button
                onClick={revertTile}
                className="flex-1 min-w-14 bg-yellow-600 hover:bg-yellow-700 text-white text-xs h-7"
                data-testid="button-revert-tile"
              >
                Revert
              </Button>
              <Button
                onClick={() => setShowMergeDialog(true)}
                className="flex-1 min-w-14 bg-green-600 hover:bg-green-700 text-white text-xs h-7"
                data-testid="button-merge-layers"
              >
                Merge
              </Button>
              <Button
                onClick={saveTile}
                className="flex-1 min-w-14 bg-blue-600 hover:bg-blue-700 text-white text-xs h-7"
                data-testid="button-save-tile"
              >
                Save
              </Button>
              <Button
                onClick={closeTileEditor}
                className="flex-1 min-w-14 bg-slate-600 hover:bg-slate-700 text-white text-xs h-7"
                data-testid="button-close-editor"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Global Storage Quota Exceeded Dialog */}
      <AlertDialog open={showQuotaExceededDialog} onOpenChange={(open) => {
        setShowQuotaExceededDialog(open);
        if (!open) setQuotaCacheResult(null);
      }}>
        <AlertDialogContent className="bg-slate-800 border border-orange-500 text-slate-100">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-orange-300 text-lg">
              {quotaCacheResult ? "Cache Cleared!" : "Can't Save - Storage Full"}
            </AlertDialogTitle>
            {!quotaCacheResult && (
              <AlertDialogDescription className="text-slate-300 text-sm mt-2">
                Your work is safe in memory, but you'll need to free up space before saving.
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          {!quotaCacheResult ? (
            <>
              <div className="bg-slate-700 p-3 rounded border border-slate-600 text-xs text-slate-200 mt-2">
                <p>You can delete unused tiles manually to make room, or clear all app data.</p>
              </div>
              <div className="flex gap-2 mt-4">
                <Button 
                  className="flex-1 bg-slate-600 hover:bg-slate-500 text-white"
                  onClick={() => {
                    setShowQuotaExceededDialog(false);
                    toast({
                      title: "Storage Full",
                      description: "Delete unused tiles to free up space.",
                      duration: 5000,
                    });
                  }}
                  data-testid="button-quota-cancel"
                >
                  OK, I'll Handle It
                </Button>
                <Button 
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold"
                  onClick={() => {
                    const result = clearHeavyCache();
                    setQuotaCacheResult(result);
                    setGlobalStorageUsagePercent(calculateGlobalStorageUsage());
                  }}
                  data-testid="button-quota-clear-cache"
                >
                  <Trash2 className="w-4 h-4 mr-1" />
                  Clear All
                </Button>
              </div>
            </>
          ) : (
            <>
              {quotaCacheResult.keysCleared > 0 ? (
                <>
                  <p className="text-green-300 text-lg mt-2">
                    Freed ~{formatBytes(quotaCacheResult.bytesFreed)} ({quotaCacheResult.keysCleared} items)
                  </p>
                  <p className="text-slate-300 text-sm mt-2">
                    Click reload to apply changes.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-yellow-300 text-lg mt-2">
                    No cache data found
                  </p>
                  <p className="text-slate-300 text-sm mt-2">
                    Storage may still be full from other sources.
                  </p>
                </>
              )}
              <Button 
                className={`${quotaCacheResult.keysCleared > 0 ? 'bg-green-600 hover:bg-green-700' : 'bg-slate-600 hover:bg-slate-700'} text-white font-bold mt-4 w-full`}
                onClick={() => {
                  if (quotaCacheResult.keysCleared > 0) {
                    window.location.reload();
                  } else {
                    setShowQuotaExceededDialog(false);
                    setQuotaCacheResult(null);
                  }
                }}
              >
                {quotaCacheResult.keysCleared > 0 ? "Reload" : "Done"}
              </Button>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>

      {/* Global Storage Usage Meter - Top Right Corner */}
      <div className="fixed top-3 right-3 z-[9998] flex items-center gap-2 bg-slate-800 px-3 py-2 rounded border border-slate-600">
        <div className="w-32 h-4 bg-slate-700 rounded border border-slate-600 overflow-hidden">
          <div
            className={`h-full transition-all ${getStorageColorClass(globalStorageUsagePercent)}`}
            style={{ width: `${Math.min(100, globalStorageUsagePercent)}%` }}
          />
        </div>
        <span className="text-xs text-slate-300 font-mono w-10 text-right">{Math.round(globalStorageUsagePercent)}%</span>
      </div>

      {/* Merge Layers Confirmation Dialog */}
      <AlertDialog open={showMergeDialog} onOpenChange={setShowMergeDialog}>
        <AlertDialogContent className="bg-slate-800 border-slate-600 text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-white">Permanently Merge Layers?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-300">
              This will combine the background image, fill, and strokes into a single permanent image. All layer data will be deleted and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-slate-700 hover:bg-slate-600 text-white border-slate-600">
              No
            </AlertDialogCancel>
            <AlertDialogAction 
              className="bg-green-600 hover:bg-green-700 text-white"
              onClick={mergeLayers}
            >
              Yes, Merge
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Resolution Change Confirmation Dialog */}
      <AlertDialog open={showResolutionDialog} onOpenChange={setShowResolutionDialog}>
        <AlertDialogContent className="bg-slate-800 border-slate-600 text-slate-200">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-white">Change Rendering Resolution?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-300">
              {pendingResolution && (
                <>
                  <div className="mt-4 space-y-2">
                    <p>Switching from <span className="font-bold">{hiResView}x</span> to <span className="font-bold">{pendingResolution}x</span> resolution</p>
                    <p>Estimated file size: <span className="font-bold text-blue-400">{estimateFileSize(pendingResolution)} MB</span></p>
                    <p className="text-xs text-slate-400 mt-2">This will re-render the canvas with finer detail. Processing may take a moment on mobile devices.</p>
                    {pendingResolution === 4 && (
                      <div className="mt-3 p-2 bg-red-900 border border-red-700 rounded text-red-200 text-xs">
                        <span className="font-bold">⚠️ Memory Warning:</span> 4x resolution may crash at extreme settings. Use with caution.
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
              data-testid="button-confirm-resolution"
            >
              Re-render
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
