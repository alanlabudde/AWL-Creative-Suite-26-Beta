import { Link } from "wouter";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Home, RotateCcw, Download, ChevronUp, ChevronDown, Droplet, Clock } from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { generateTruchetTiles } from "@/lib/generateTruchetTiles";
import { SweepsGrid } from "@/components/sweeps-grid";

type PatternType =
  | "classic-curves"
  | "straight-lines"
  | "parallel-grid"
  | "spirals"
  | "checkerboard"
  | "branching"
  | "triangular"
  | "four-arc"
  | "bezier"
  | "custom";

export default function App10() {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tileSize, setTileSize] = useState(50);
  const [seed, setSeed] = useState(0);
  const [lineColor, setLineColor] = useState("#FFA500");
  const [lineWidth, setLineWidth] = useState(2);
  const [lineOpacity, setLineOpacity] = useState(0.5);
  const [bgColor, setBgColor] = useState("#808080");
  const [bgOpacity, setBgOpacity] = useState(0.5);
  const [patternType, setPatternType] = useState<PatternType>("custom");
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
  const [showSweepsGrid, setShowSweepsGrid] = useState(false);
  
  // Pre-generated tiles state
  const [tiles, setTiles] = useState<ImageData[]>(() => generateTruchetTiles(lineColor, bgColor, lineWidth, lineOpacity, bgOpacity));
  const [activeTiles, setActiveTiles] = useState<Set<number>>(() => {
    const active = new Set<number>();
    active.add(0);
    active.add(1);
    return active;
  });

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
    const [r, g, b] = imageData.data;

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

  const handleSavePNG = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      await saveCanvasAs(canvas, "Truchet Tiles Pattern", `truchet-tile-${Date.now()}.png`, "image/png");
      toast({ title: "Pattern saved", description: "Your Truchet tile has been saved" });
    } catch (err) {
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

    // Calculate square canvas size based on viewport (leave room for UI)
    const padding = 20;
    const maxSize = Math.min(window.innerWidth, window.innerHeight) - padding * 2;
    setSquareSize(maxSize);
    
    // Set canvas to square dimensions
    canvas.width = maxSize;
    canvas.height = maxSize;

    // Fill background with opacity
    const bgR = parseInt(bgColor.slice(1, 3), 16);
    const bgG = parseInt(bgColor.slice(3, 5), 16);
    const bgB = parseInt(bgColor.slice(5, 7), 16);
    ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Seeded random number generator for reproducible patterns
    const seededRandom = (() => {
      let currentSeed = seed + 12345;
      return () => {
        currentSeed = (currentSeed * 9301 + 49297) % 233280;
        return currentSeed / 233280;
      };
    })();

    // Draw multiple tiles across canvas - tile size is adjustable
    // Tileable because seeded random ensures consistent edge patterns
    // Calculate extra padding for lineWidth overflow (torus wrapping)
    const linePadding = Math.ceil((lineWidth / 2) / tileSize);
    const tilesX = Math.ceil(canvas.width / tileSize) + 1 + linePadding * 2;
    const tilesY = Math.ceil(canvas.height / tileSize) + 1 + linePadding * 2;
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
          const x0 = (x + tileOffsetX) * tileSize;
          const y0 = (y + tileOffsetY) * tileSize;
          // Reset seed for wrapped tiles to match seeded random
          let wrappedSeed = seed + 12345;
          for (let i = 0; i < tileY * tilesX + tileX; i++) {
            wrappedSeed = (wrappedSeed * 9301 + 49297) % 233280;
          }
          const rotation = Math.floor((wrappedSeed / 233280) * 4);

          ctx.beginPath();
          if (rotation === 0) {
            ctx.arc(x0, y0, tileSize, 0, Math.PI / 2);
          } else if (rotation === 1) {
            ctx.arc(x0 + tileSize, y0, tileSize, Math.PI, (3 * Math.PI) / 2);
          } else if (rotation === 2) {
            ctx.arc(x0 + tileSize, y0 + tileSize, tileSize, Math.PI / 2, Math.PI);
          } else {
            ctx.arc(
              x0,
              y0 + tileSize,
              tileSize,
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
          const x0 = x * tileSize;
          const y0 = y * tileSize;
          const orientation = Math.floor(seededRandom() * 2); // 0 = horizontal, 1 = vertical

          ctx.beginPath();
          if (orientation === 0) {
            ctx.moveTo(x0, y0 + tileSize / 2);
            ctx.lineTo(x0 + tileSize, y0 + tileSize / 2);
          } else {
            ctx.moveTo(x0 + tileSize / 2, y0);
            ctx.lineTo(x0 + tileSize / 2, y0 + tileSize);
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
      // Create array of active tiles
      const activeTilesArray = Array.from(activeTiles).map(index => tiles[index]).filter(t => t !== undefined);
      if (activeTilesArray.length === 0) return; // No active tiles to draw

      for (let y = 0; y < tilesY; y++) {
        for (let x = 0; x < tilesX; x++) {
          const x0 = x * tileSize;
          const y0 = y * tileSize;

          // Randomly select a tile from active tiles
          const randomIndex = Math.floor(seededRandom() * activeTilesArray.length);
          const tileImageData = activeTilesArray[randomIndex];

          // Convert ImageData to canvas for drawing
          const tileCanvas = document.createElement("canvas");
          tileCanvas.width = 100;
          tileCanvas.height = 100;
          const tileCtx = tileCanvas.getContext("2d");
          if (!tileCtx) continue;
          tileCtx.putImageData(tileImageData, 0, 0);

          // Random rotation
          const rotation = Math.floor(seededRandom() * 4);

          ctx.save();
          ctx.translate(x0 + tileSize / 2, y0 + tileSize / 2);
          ctx.rotate((rotation * Math.PI) / 2);
          ctx.drawImage(
            tileCanvas,
            -tileSize / 2,
            -tileSize / 2,
            tileSize,
            tileSize
          );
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
    } else if (patternType === "custom") {
      drawCustom();
    }
  }, [tileSize, seed, lineColor, lineWidth, lineOpacity, bgColor, bgOpacity, patternType, tiles, activeTiles]);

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

  // Regenerate tiles when colors change
  useEffect(() => {
    setTiles(generateTruchetTiles(lineColor, bgColor, lineWidth, lineOpacity, bgOpacity));
  }, [lineColor, bgColor, lineWidth, lineOpacity, bgOpacity]);

  return (
    <div className="relative w-full h-screen bg-slate-900 overflow-hidden flex items-center justify-center">
      {/* Top Center Buttons - Home & Save */}
      <div className="absolute top-6 left-1/2 transform -translate-x-1/2 z-20 flex gap-2 md:gap-3">
        <Button
          onClick={() => setShowSweepsGrid(true)}
          className="bg-orange-500 hover:bg-orange-600 text-white gap-2 text-xs md:text-sm"
          data-testid="button-sweeps-4x4"
        >
          <Clock className="w-3 h-3 md:w-4 md:h-4" />
          <span className="hidden sm:inline">Sweeps 4×4</span>
        </Button>
        <Button
          onClick={handleSavePNG}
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


      {/* Canvas - Centered Square */}
      <canvas
        ref={canvasRef}
        className={`border-2 rounded transition-all ${isPickingColor ? "cursor-crosshair border-amber-400 shadow-lg shadow-amber-400" : "cursor-crosshair border-slate-600"}`}
        style={{ width: squareSize, height: squareSize }}
        onClick={handleCanvasClick}
        data-testid="canvas-truchet"
      />


      {/* Control Panel - Bottom Right, Mobile-Responsive, Collapsible */}
      <div className={`absolute bottom-2 right-3 md:bottom-6 md:right-6 bg-slate-800 bg-opacity-95 p-2 md:p-4 rounded-lg border border-slate-600 w-44 md:w-56 z-10 select-none transition-all ${panelMinimized ? "max-h-10" : "max-h-[calc(100vh-120px)] md:max-h-full space-y-2 md:space-y-4"} overflow-y-auto`}>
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
        <Button
          onClick={() => setSeed(seed + 1)}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs py-1 h-8 mb-2"
          data-testid="button-render-pattern"
        >
          Render Pattern
        </Button>

        <div>
          <label className="text-slate-300 text-xs font-medium block mb-2">
            Pattern Type
          </label>
          <Select value={patternType} onValueChange={(value) => setPatternType(value as PatternType)}>
            <SelectTrigger className="bg-slate-700 border-slate-500" data-testid="select-pattern-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-700 border-slate-500">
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

        {patternType === "custom" && (
          <div>
            <label className="text-slate-300 text-xs font-medium block mb-2">
              Active Tiles ({activeTiles.size})
            </label>
            <div className="grid grid-cols-3 gap-1 mb-2">
              {Array.from({ length: 9 }).map((_, index) => {
                const isActive = activeTiles.has(index);
                return (
                  <button
                    key={index}
                    onClick={() => toggleTileActive(index)}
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
            max={120}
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

      {/* Sweeps 4x4 Grid Overlay */}
      {showSweepsGrid && (
        <SweepsGrid onClose={() => setShowSweepsGrid(false)} />
      )}
    </div>
  );
}
