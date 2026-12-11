import { useRef, useEffect, forwardRef, useImperativeHandle, useState } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import type { RaindropConfig } from "@shared/schema";
// import { thermalMonitor, type ThermalMetrics } from "@/lib/thermalMonitor"; // DISABLED FOR DEBUGGING

interface Raindrop {
  x: number;
  y: number;
  speedMultiplier: number;
  widthRatio: number; // 0 to 1, used to interpolate between min and max width
  heightRatio: number; // 0 to 1, used to interpolate between min and max height
  opacityMultiplier: number; // 0.5 to 1.0, used to multiply with config opacity
  hueOffset: number; // -180 to 180, random hue variation
  saturationOffset: number; // -50 to 50, random saturation variation
  lightnessOffset: number; // -50 to 50, random lightness variation
  sinePhase: number; // Random phase offset for sine wave (0 to 2PI)
  randomRotation?: number; // Random rotation offset (0 to 360) for each raindrop
  isHighlight?: boolean; // If true, uses highlightsSize constraint instead of minWidth/maxWidth
  _polygonVertices?: Array<{ px: number; py: number }>; // For hexagon vertex dots
}

interface RaindropCanvasProps {
  config: RaindropConfig;
  onClick: () => void;
  onMouseDown?: () => void;
  isPaused: boolean;
  isControlPanelVisible?: boolean;
  isAudioActive?: boolean;
  onPerformanceWarning?: (isWarning: boolean, fps: number) => void;
  isAdjustingPostEffects?: boolean;
  fastParticleShape?: string;
  customCharacters?: string;
  enableFastParticleFill?: boolean;
  hideRain?: boolean;
}

export interface RaindropCanvasHandle {
  exportAsPNG: () => void;
  exportLightMode: () => void;
  rerandomizePositions: () => void;
  applyClumping: () => void;
  getCanvas: () => HTMLCanvasElement | null;
  redrawSeed?: () => void;
  setBackgroundImage: (img: HTMLImageElement | null) => void;
}

export const RaindropCanvas = forwardRef<RaindropCanvasHandle, RaindropCanvasProps>(
  ({ config, onClick, onMouseDown, isPaused, isControlPanelVisible, isAudioActive, onPerformanceWarning, isAdjustingPostEffects, fastParticleShape, customCharacters, enableFastParticleFill, hideRain }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const raindropsRef = useRef<Raindrop[]>([]);
    const animationFrameRef = useRef<number>();
    const animatedSpacingRef = useRef<number>(config.spacingMultiplier);
    const prevAnimatedSpacingRef = useRef<number>(config.spacingMultiplier);
    const mezzotintCacheRef = useRef<HTMLCanvasElement | null>(null);
    const mezzotintCacheSettingsRef = useRef<string>('');
    const backgroundImageRef = useRef<HTMLImageElement | null>(null);
    const hideRainRef = useRef<boolean>(hideRain ?? false);
    const lastFrameTimeRef = useRef<number>(0);
    const fpsRef = useRef<number>(60);
    const densityMultiplierRef = useRef<number>(1);
    const performanceCheckRef = useRef<number>(0);
    const frameTimesRef = useRef<number[]>([]);
    // const [thermalMetrics, setThermalMetrics] = useState<ThermalMetrics | null>(null); // THERMAL DISABLED FOR AUDIO DEBUG
    const [redrawTrigger, setRedrawTrigger] = useState(0);

    // Trigger redraw when fastParticleShape changes or fill setting changes
    useEffect(() => {
      setRedrawTrigger(prev => prev + 1);
    }, [fastParticleShape, customCharacters, enableFastParticleFill]);

    // Sync hideRain prop to ref; restart loop when rain is shown again
    useEffect(() => {
      const wasHidden = hideRainRef.current;
      hideRainRef.current = hideRain ?? false;
      if (wasHidden && !hideRain) {
        // Rain just turned back on — kick the loop
        setRedrawTrigger(prev => prev + 1);
      }
    }, [hideRain]);

    // Simple noise function using sine waves (efficient, no library needed)
    const simplexNoise = (x: number, y: number): number => {
      const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      return n - Math.floor(n);
    };

    // Create raindrops using noise-based clumping
    const createClumpedRaindrops = (canvasWidth: number, canvasHeight: number, count: number): Raindrop[] => {
      const raindrops: Raindrop[] = [];
      const intensity = config.clumpingIntensity / 100; // 0-1 scale
      const scale = 0.005 + intensity * 0.015; // Noise scale - higher intensity = tighter clusters
      const threshold = 0.3 + intensity * 0.4; // Placement threshold - higher = sparser placement in low-noise areas
      
      let attempts = 0;
      const maxAttempts = count * 10; // Prevent infinite loops
      
      while (raindrops.length < count && attempts < maxAttempts) {
        const x = Math.random() * canvasWidth;
        const y = Math.random() * canvasHeight;
        
        // Sample noise at this position
        const noiseValue = simplexNoise(x * scale, y * scale);
        
        // Higher noise = more likely to place raindrop (clumped areas)
        // Lower threshold at high intensities = more aggressive clumping
        if (noiseValue > threshold) {
          const sizeRatio = Math.random();
          const raindrop: Raindrop = {
            x,
            y,
            speedMultiplier: 0.5 + Math.random() * 1.5,
            widthRatio: config.constrainDimensions ? sizeRatio : Math.random(),
            heightRatio: config.constrainDimensions ? sizeRatio : Math.random(),
            opacityMultiplier: 0.5 + Math.random() * 0.5,
            hueOffset: (Math.random() - 0.5) * 360,
            saturationOffset: (Math.random() - 0.5) * 100,
            lightnessOffset: (Math.random() - 0.5) * 100,
            sinePhase: Math.random() * Math.PI * 2,
            randomRotation: Math.random() * 360,
          };
          
          // Apply grid snapping if enabled
          const snapped = applyGridSnap(raindrop.x, raindrop.y, raindrop);
          raindrop.x = snapped.x;
          raindrop.y = snapped.y;
          
          raindrops.push(raindrop);
        }
        
        attempts++;
      }
      
      return raindrops;
    };

    // Expose export and rerandomize methods to parent via ref
    useImperativeHandle(ref, () => ({
      getCanvas: () => canvasRef.current,
      setBackgroundImage: (img: HTMLImageElement | null) => {
        backgroundImageRef.current = img;
      },
      exportLightMode: async () => {
        // Temporarily render at 15 FPS to get the "light" effect, then export
        const originalConfig = { ...config };
        const tempFrameSkip = 4; // Render every 4 frames = ~15 FPS
        let frameCount = 0;
        let shouldExport = false;
        
        // Render one frame at low FPS
        const lowFpsFrame = () => {
          frameCount++;
          if (frameCount % tempFrameSkip === 0) {
            shouldExport = true;
            // Trigger export on next frame
            setTimeout(() => {
              if (canvasRef.current) {
                const canvas = canvasRef.current;
                const link = document.createElement('a');
                link.href = canvas.toDataURL('image/png');
                link.download = `raindrop-light-${Date.now()}.png`;
                link.click();
              }
            }, 50);
          }
        };
        
        lowFpsFrame();
      },
      exportAsPNG: async () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        await saveCanvasAs(canvas, "RainTile AWL25 Pattern", `raindrop-pattern-${Date.now()}.png`, "image/png");
      },
      rerandomizePositions: () => {
        const canvas = canvasRef.current;
        if (!canvas || canvas.width === 0 || canvas.height === 0) return;
        
        const displayWidth = window.innerWidth;
        const displayHeight = window.innerHeight;
        
        // Regenerate all raindrop positions while keeping all other properties
        if (config.mode === 'static-non-overlap') {
          raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
        } else if (!config.allowOverlap) {
          raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
        } else {
          // For each raindrop, only randomize position, keep all other properties
          raindropsRef.current = raindropsRef.current.map(drop => ({
            ...drop,
            x: Math.random() * displayWidth,
            y: Math.random() * displayHeight,
          }));
        }
      },
      applyClumping: () => {
        const canvas = canvasRef.current;
        if (!canvas || canvas.width === 0 || canvas.height === 0) return;
        
        const displayWidth = window.innerWidth;
        const displayHeight = window.innerHeight;
        
        // Generate clumped raindrops while preserving all other properties
        const raindrops = createClumpedRaindrops(displayWidth, displayHeight, config.density);
        applyHighlightStatus(raindrops);
        raindropsRef.current = raindrops;
      },
      // TODO: Redraw Seed button
      // redrawSeed: () => {
      //   // Regenerate all raindrops with new random seed
      // },
    }));

    // Initialize or update raindrops based on density
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;

      const displayWidth = window.innerWidth;
      const displayHeight = window.innerHeight;
      const currentCount = raindropsRef.current.length;
      const targetCount = config.density;

      if (currentCount < targetCount) {
        // Add new raindrops - respecting mode and overlap setting
        if (config.mode === 'static-non-overlap') {
          // Regenerate all to maintain non-overlap guarantee
          raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, targetCount);
        } else if (!config.allowOverlap) {
          // Animated mode with overlap disabled: use collision detection
          raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, targetCount);
        } else {
          // Animated mode with overlap enabled: allow any placement
          for (let i = currentCount; i < targetCount; i++) {
            raindropsRef.current.push(createRandomRaindrop(displayWidth, displayHeight));
          }
          // Re-apply highlights after adding new raindrops
          applyHighlightStatus(raindropsRef.current);
        }
      } else if (currentCount > targetCount) {
        // Remove excess raindrops
        raindropsRef.current = raindropsRef.current.slice(0, targetCount);
      }
      
      // Re-apply highlights if percentage changed
      applyHighlightStatus(raindropsRef.current);
    }, [config.density, config.mode, config.allowOverlap, config.percentageOfHighlight]);

    // Regenerate all raindrops when aspect ratio constraint, size dimensions, or shape changes
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;

      const displayWidth = window.innerWidth;
      const displayHeight = window.innerHeight;

      // Regenerate all raindrops - respecting mode and overlap setting
      if (config.mode === 'static-non-overlap') {
        raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
      } else if (!config.allowOverlap) {
        // Animated mode with overlap disabled: use collision detection
        raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
      } else {
        // Animated mode with overlap enabled: allow any placement
        raindropsRef.current = [];
        for (let i = 0; i < config.density; i++) {
          raindropsRef.current.push(createRandomRaindrop(displayWidth, displayHeight));
        }
        // Apply highlights to newly created raindrops
        applyHighlightStatus(raindropsRef.current);
      }
    }, [config.constrainDimensions, config.minWidth, config.maxWidth, config.minHeight, config.maxHeight, config.shape, config.rotation, config.mode, config.spacingMultiplier, config.allowOverlap, config.percentageOfHighlight]);

    // Force full raindrop regeneration when overlap setting changes (animated mode only)
    useEffect(() => {
      if (config.mode === 'static-non-overlap') return; // Skip for static mode
      
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;

      const displayWidth = window.innerWidth;
      const displayHeight = window.innerHeight;

      // Only regenerate if overlap setting actually changed and we're in animated mode
      if (!config.allowOverlap) {
        // Animated mode with overlap disabled: use collision detection
        raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
      } else {
        // Animated mode with overlap enabled: create truly random placement (no grid snapping, no collision)
        raindropsRef.current = [];
        for (let i = 0; i < config.density; i++) {
          const sizeRatio = Math.random();
          const raindrop: Raindrop = {
            x: Math.random() * displayWidth,
            y: Math.random() * displayHeight,
            speedMultiplier: 0.5 + Math.random() * 1.5,
            widthRatio: config.constrainDimensions ? sizeRatio : Math.random(),
            heightRatio: config.constrainDimensions ? sizeRatio : Math.random(),
            opacityMultiplier: 0.5 + Math.random() * 0.5,
            hueOffset: (Math.random() - 0.5) * 360,
            saturationOffset: (Math.random() - 0.5) * 100,
            lightnessOffset: (Math.random() - 0.5) * 100,
            sinePhase: Math.random() * Math.PI * 2,
            randomRotation: Math.random() * 360,
          };
          raindropsRef.current.push(raindrop);
        }
        applyHighlightStatus(raindropsRef.current);
      }
    }, [config.allowOverlap, config.mode, config.density]);

    // Regenerate raindrops when mode or allowOverlap changes
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return;

      const displayWidth = window.innerWidth;
      const displayHeight = window.innerHeight;

      if (config.mode === 'static-non-overlap') {
        raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
      } else if (!config.allowOverlap) {
        // Animated mode with overlap disabled: use collision detection
        raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
      } else {
        // Animated mode with overlap enabled: allow any placement
        raindropsRef.current = [];
        for (let i = 0; i < config.density; i++) {
          raindropsRef.current.push(createRandomRaindrop(displayWidth, displayHeight));
        }
        // Apply highlights to newly created raindrops
        applyHighlightStatus(raindropsRef.current);
      }
    }, [config.mode, config.allowOverlap, config.percentageOfHighlight]);

    // Generate and cache mezzotint overlay (static, not animated)
    useEffect(() => {
      if (!config.enableMezzotint) {
        mezzotintCacheRef.current = null;
        return;
      }

      // Create cache key from mezzotint settings
      const settingsKey = JSON.stringify({
        enableMezzotint: config.enableMezzotint,
        mezzotintColor: config.mezzotintColor,
        mezzotintIntensity: config.mezzotintIntensity,
        mezzotintClumping: config.mezzotintClumping,
        mezzotintDotSize: config.mezzotintDotSize,
      });

      // Skip if settings haven't changed
      if (settingsKey === mezzotintCacheSettingsRef.current && mezzotintCacheRef.current) {
        return;
      }

      // Update cache settings
      mezzotintCacheSettingsRef.current = settingsKey;

      // Create offscreen canvas for mezzotint
      const displayWidth = window.innerWidth;
      const displayHeight = window.innerHeight;
      
      const cacheCanvas = document.createElement('canvas');
      cacheCanvas.width = displayWidth;
      cacheCanvas.height = displayHeight;
      const cacheCtx = cacheCanvas.getContext('2d');
      if (!cacheCtx) return;

      // Generate mezzotint dots once
      const hexToRgb = (hex: string) => {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result
          ? {
              r: parseInt(result[1], 16),
              g: parseInt(result[2], 16),
              b: parseInt(result[3], 16),
            }
          : { r: 0, g: 0, b: 0 };
      };

      const rgb = hexToRgb(config.mezzotintColor);
      const dotsPerArea = (config.mezzotintIntensity / 100) * 20;
      const totalArea = displayWidth * displayHeight;
      const numDots = Math.floor((totalArea / 10000) * dotsPerArea);
      const clumpingFactor = config.mezzotintClumping / 100;
      const numClusters = Math.max(1, Math.floor(50 * (1 - clumpingFactor * 0.9)));
      
      const clusterCenters: { x: number; y: number }[] = [];
      for (let i = 0; i < numClusters; i++) {
        clusterCenters.push({
          x: Math.random() * displayWidth,
          y: Math.random() * displayHeight,
        });
      }

      // Draw all dots to cache
      for (let i = 0; i < numDots; i++) {
        let x: number, y: number;
        
        if (clumpingFactor > 0 && clusterCenters.length > 0) {
          const cluster = clusterCenters[Math.floor(Math.random() * clusterCenters.length)];
          const spread = (1 - clumpingFactor) * 200 + 20;
          const angle = Math.random() * Math.PI * 2;
          const distance = (Math.random() + Math.random()) * spread / 2;
          
          x = cluster.x + Math.cos(angle) * distance;
          y = cluster.y + Math.sin(angle) * distance;
          x = ((x % displayWidth) + displayWidth) % displayWidth;
          y = ((y % displayHeight) + displayHeight) % displayHeight;
        } else {
          x = Math.random() * displayWidth;
          y = Math.random() * displayHeight;
        }
        
        const opacityVariation = 0.3 + Math.random() * 0.7;
        const opacity = 0.6 * opacityVariation;
        const sizeVariation = 0.7 + Math.random() * 0.6;
        const dotSize = config.mezzotintDotSize * sizeVariation;
        
        cacheCtx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`;
        cacheCtx.beginPath();
        cacheCtx.arc(x, y, dotSize / 2, 0, Math.PI * 2);
        cacheCtx.fill();
      }

      mezzotintCacheRef.current = cacheCanvas;
    }, [config.enableMezzotint, config.mezzotintColor, config.mezzotintIntensity, config.mezzotintClumping, config.mezzotintDotSize]);

    // Apply grid snapping to a position
    const applyGridSnap = (x: number, y: number, drop?: Raindrop): { x: number; y: number } => {
      if (config.gridSnapMode === 'intersections') {
        // Snap to grid line intersections (snap top-left corner)
        x = Math.round(x / config.gridSpacing) * config.gridSpacing;
        y = Math.round(y / config.gridSpacing) * config.gridSpacing;
      } else if (config.gridSnapMode === 'squares') {
        // Snap to center of grid squares
        x = Math.floor(x / config.gridSpacing) * config.gridSpacing + config.gridSpacing / 2;
        y = Math.floor(y / config.gridSpacing) * config.gridSpacing + config.gridSpacing / 2;
      } else if (config.gridSnapMode === 'center-intersections' && drop) {
        // Snap object center to grid intersection points
        // Calculate actual object dimensions based on raindrop ratios (use normal size, not highlight size)
        const w = Math.max(1, config.minWidth + (config.maxWidth - config.minWidth) * drop.widthRatio);
        const h = Math.max(1, config.minHeight + (config.maxHeight - config.minHeight) * drop.heightRatio);
        
        // Find nearest grid intersection
        const centerX = x + w / 2;
        const centerY = y + h / 2;
        
        const snappedCenterX = Math.round(centerX / config.gridSpacing) * config.gridSpacing;
        const snappedCenterY = Math.round(centerY / config.gridSpacing) * config.gridSpacing;
        
        // Offset position so center aligns with grid intersection
        x = snappedCenterX - w / 2;
        y = snappedCenterY - h / 2;
      }
      return { x, y };
    };

    // Create a random raindrop with ratio-based parameters
    const createRandomRaindrop = (canvasWidth: number, canvasHeight: number): Raindrop => {
      // If aspect ratio is locked, use the same ratio for both width and height
      const sizeRatio = Math.random();
      
      let x = Math.random() * canvasWidth;
      let y = Math.random() * canvasHeight;
      
      const raindrop = {
        x,
        y,
        speedMultiplier: 0.5 + Math.random() * 1.5,
        widthRatio: config.constrainDimensions ? sizeRatio : Math.random(),
        heightRatio: config.constrainDimensions ? sizeRatio : Math.random(),
        opacityMultiplier: 0.5 + Math.random() * 0.5,
        hueOffset: (Math.random() - 0.5) * 360,
        saturationOffset: (Math.random() - 0.5) * 100,
        lightnessOffset: (Math.random() - 0.5) * 100,
        sinePhase: Math.random() * Math.PI * 2,
        randomRotation: Math.random() * 360,
      };
      
      // Apply grid snapping if enabled
      const snapped = applyGridSnap(x, y, raindrop);
      x = snapped.x;
      y = snapped.y;
      
      return {
        ...raindrop,
        x,
        y,
      };
    };

    // Apply highlight status to a percentage of raindrops AFTER placement
    const applyHighlightStatus = (raindrops: Raindrop[]): void => {
      const highlightCount = Math.round(raindrops.length * (config.percentageOfHighlight / 100));
      const indices = new Set<number>();
      
      // Randomly select indices to mark as highlights
      while (indices.size < highlightCount) {
        indices.add(Math.floor(Math.random() * raindrops.length));
      }
      
      indices.forEach(idx => {
        raindrops[idx].isHighlight = true;
      });
    };

    // Torus-aware collision detection for static non-overlap mode
    // Checks collision between drop1 and drop2 across all 9 tiled positions
    const checkCollision = (drop1: Raindrop, drop2: Raindrop, canvasWidth: number, canvasHeight: number, useSpacingSlider: boolean = true): boolean => {
      const w1 = Math.max(1, config.minWidth + (config.maxWidth - config.minWidth) * drop1.widthRatio);
      const h1 = Math.max(1, config.minHeight + (config.maxHeight - config.minHeight) * drop1.heightRatio);
      const w2 = Math.max(1, config.minWidth + (config.maxWidth - config.minWidth) * drop2.widthRatio);
      const h2 = Math.max(1, config.minHeight + (config.maxHeight - config.minHeight) * drop2.heightRatio);

      // Calculate margin based on context:
      // - Static mode: use spacing slider value for variable packing
      // - Animated mode with overlap off: use tight fixed spacing for dense packing
      let margin: number;
      if (useSpacingSlider && config.mode === 'static-non-overlap') {
        // Static mode: use spacing slider with aggressive scaling (0.1x to 3x)
        margin = (config.spacingMultiplier - 0.15) * 300;
      } else {
        // Animated mode with overlap off: use very tight spacing (allow slight touching)
        margin = -2;
      }

      // Torus wrap offsets: check all 9 positions (primary + 8 neighbors)
      const wrapOffsets = [
        { dx: -canvasWidth, dy: -canvasHeight },  // top-left
        { dx: 0, dy: -canvasHeight },             // top
        { dx: canvasWidth, dy: -canvasHeight },   // top-right
        { dx: -canvasWidth, dy: 0 },              // left
        { dx: 0, dy: 0 },                         // primary (center)
        { dx: canvasWidth, dy: 0 },               // right
        { dx: -canvasWidth, dy: canvasHeight },   // bottom-left
        { dx: 0, dy: canvasHeight },              // bottom
        { dx: canvasWidth, dy: canvasHeight },    // bottom-right
      ];

      // Check collision at each wrapped position
      for (const offset of wrapOffsets) {
        const wrappedX2 = drop2.x + offset.dx;
        const wrappedY2 = drop2.y + offset.dy;

        if (config.shape === 'circle') {
          // Circle-circle collision: distance between centers vs sum of radii
          const r1 = (Math.max(w1, h1) / 2) + margin;
          const r2 = (Math.max(w2, h2) / 2) + margin;
          const cx1 = drop1.x + w1 / 2;
          const cy1 = drop1.y + h1 / 2;
          const cx2 = wrappedX2 + w2 / 2;
          const cy2 = wrappedY2 + h2 / 2;
          const dx = cx1 - cx2;
          const dy = cy1 - cy2;
          const distanceSq = dx * dx + dy * dy;
          const radiusSumSq = (r1 + r2) * (r1 + r2);
          if (distanceSq < radiusSumSq) return true;
        } else if (config.shape === 'square') {
          // Square collision: axis-aligned bounding box with rotation compensation
          const diagonal1 = Math.sqrt(w1 * w1 + h1 * h1);
          const diagonal2 = Math.sqrt(w2 * w2 + h2 * h2);
          const expandedW1 = diagonal1;
          const expandedH1 = diagonal1;
          const expandedW2 = diagonal2;
          const expandedH2 = diagonal2;
          
          const cx1 = drop1.x + w1 / 2;
          const cy1 = drop1.y + h1 / 2;
          const cx2 = wrappedX2 + w2 / 2;
          const cy2 = wrappedY2 + h2 / 2;
          
          const collides = !(cx1 + expandedW1/2 + margin < cx2 - expandedW2/2 ||
                   cx2 + expandedW2/2 + margin < cx1 - expandedW1/2 ||
                   cy1 + expandedH1/2 + margin < cy2 - expandedH2/2 ||
                   cy2 + expandedH2/2 + margin < cy1 - expandedH1/2);
          if (collides) return true;
        } else {
          // Triangle collision: conservative bounding box with rotation
          const diagonal1 = Math.sqrt(w1 * w1 + h1 * h1);
          const diagonal2 = Math.sqrt(w2 * w2 + h2 * h2);
          const expandedW1 = diagonal1;
          const expandedH1 = diagonal1;
          const expandedW2 = diagonal2;
          const expandedH2 = diagonal2;
          
          const cx1 = drop1.x + w1 / 2;
          const cy1 = drop1.y + h1 / 2;
          const cx2 = wrappedX2 + w2 / 2;
          const cy2 = wrappedY2 + h2 / 2;
          
          const collides = !(cx1 + expandedW1/2 + margin < cx2 - expandedW2/2 ||
                   cx2 + expandedW2/2 + margin < cx1 - expandedW1/2 ||
                   cy1 + expandedH1/2 + margin < cy2 - expandedH2/2 ||
                   cy2 + expandedH2/2 + margin < cy1 - expandedH1/2);
          if (collides) return true;
        }
      }

      // No collision at any wrapped position
      return false;
    };

    // Create raindrops without overlap for static mode with torus wrapping
    const createNonOverlappingRaindrops = (canvasWidth: number, canvasHeight: number, count: number, spacingMultiplier: number = config.spacingMultiplier): Raindrop[] => {
      const raindrops: Raindrop[] = [];
      const maxAttempts = 100;

      for (let i = 0; i < count; i++) {
        let placed = false;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const candidate = createRandomRaindrop(canvasWidth, canvasHeight);
          
          // Check collision with all existing raindrops (torus-aware)
          const hasCollision = raindrops.some(existing => 
            checkCollision(candidate, existing, canvasWidth, canvasHeight, config.mode === 'static-non-overlap')
          );
          
          if (!hasCollision) {
            raindrops.push(candidate);
            placed = true;
            break;
          }
        }
        
        // If we couldn't place after max attempts, stop trying (density too high)
        if (!placed) {
          console.log(`Could only place ${raindrops.length} of ${count} raindrops without overlap (torus wrapping enabled)`);
          break;
        }
      }
      
      // Apply highlight status AFTER all objects are placed
      applyHighlightStatus(raindrops);
      
      return raindrops;
    };

    // Animation loop
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Set canvas size with device pixel ratio for crisp rendering on high-DPI displays
      const resizeCanvas = () => {
        const dpr = window.devicePixelRatio || 1;
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;
        
        // Make canvas square for proper p4m tiling symmetry
        const size = Math.min(screenWidth, screenHeight);
        const displayWidth = size;
        const displayHeight = size;
        
        const prevWidth = canvas.width / dpr;
        const prevHeight = canvas.height / dpr;
        
        // Set canvas backing store size (physical pixels)
        canvas.width = displayWidth * dpr;
        canvas.height = displayHeight * dpr;
        
        // Set canvas display size (CSS pixels) - center the square
        canvas.style.width = `${displayWidth}px`;
        canvas.style.height = `${displayHeight}px`;
        canvas.style.position = 'absolute';
        canvas.style.top = '50%';
        canvas.style.left = '50%';
        canvas.style.transform = 'translate(-50%, -50%)';
        
        // Scale context to match device pixel ratio
        ctx.scale(dpr, dpr);

        // Initialize raindrops if canvas was just sized (use logical dimensions)
        if (prevWidth === 0 || prevHeight === 0) {
          if (config.mode === 'static-non-overlap') {
            raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density);
          } else {
            raindropsRef.current = [];
            for (let i = 0; i < config.density; i++) {
              raindropsRef.current.push(createRandomRaindrop(displayWidth, displayHeight));
            }
            // Apply highlights to initial animated raindrops
            applyHighlightStatus(raindropsRef.current);
          }
        } else if (prevWidth > 0 && prevHeight > 0) {
          // Adjust raindrop positions proportionally when resizing (use logical dimensions)
          raindropsRef.current.forEach((drop) => {
            drop.x = (drop.x / prevWidth) * displayWidth;
            drop.y = (drop.y / prevHeight) * displayHeight;
          });
        }
      };
      resizeCanvas();
      window.addEventListener("resize", resizeCanvas);

      // Mezzotint overlay rendering function
      const drawMezzotintOverlay = () => {
        // Use the actual canvas size (square) not window size
        const size = Math.min(window.innerWidth, window.innerHeight);
        const displayWidth = size;
        const displayHeight = size;
        
        // Parse mezzotint color
        const hexToRgb = (hex: string) => {
          const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
          return result
            ? {
                r: parseInt(result[1], 16),
                g: parseInt(result[2], 16),
                b: parseInt(result[3], 16),
              }
            : { r: 0, g: 0, b: 0 };
        };
        
        const rgb = hexToRgb(config.mezzotintColor);
        
        // Calculate number of dots based on intensity
        // Higher intensity = more dots per 10000 square pixels
        const dotsPerArea = (config.mezzotintIntensity / 100) * 20; // 0-20 dots per 10k pixels
        const totalArea = displayWidth * displayHeight;
        const numDots = Math.floor((totalArea / 10000) * dotsPerArea);
        
        // Clumping factor: 0 = uniform random, 100 = highly clustered
        const clumpingFactor = config.mezzotintClumping / 100;
        
        // Seed points for clustering (more clumping = fewer seed points)
        const numClusters = Math.max(1, Math.floor(50 * (1 - clumpingFactor * 0.9)));
        const clusterCenters: { x: number; y: number }[] = [];
        
        for (let i = 0; i < numClusters; i++) {
          clusterCenters.push({
            x: Math.random() * displayWidth,
            y: Math.random() * displayHeight,
          });
        }
        
        // Draw dots
        for (let i = 0; i < numDots; i++) {
          let x: number, y: number;
          
          if (clumpingFactor > 0 && clusterCenters.length > 0) {
            // Pick a random cluster center
            const cluster = clusterCenters[Math.floor(Math.random() * clusterCenters.length)];
            
            // Add Gaussian noise around the cluster center
            // Higher clumping = tighter spread
            const spread = (1 - clumpingFactor) * 200 + 20; // 20-220 pixel spread
            const angle = Math.random() * Math.PI * 2;
            const distance = (Math.random() + Math.random()) * spread / 2; // Approximation of Gaussian
            
            x = cluster.x + Math.cos(angle) * distance;
            y = cluster.y + Math.sin(angle) * distance;
            
            // Wrap to canvas bounds
            x = ((x % displayWidth) + displayWidth) % displayWidth;
            y = ((y % displayHeight) + displayHeight) % displayHeight;
          } else {
            // Uniform random distribution
            x = Math.random() * displayWidth;
            y = Math.random() * displayHeight;
          }
          
          // Vary opacity slightly for more organic look
          const opacityVariation = 0.3 + Math.random() * 0.7; // 0.3-1.0
          const opacity = 0.6 * opacityVariation;
          
          // Vary size slightly
          const sizeVariation = 0.7 + Math.random() * 0.6; // 0.7-1.3
          const dotSize = config.mezzotintDotSize * sizeVariation;
          
          // Draw dot
          ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`;
          ctx.beginPath();
          ctx.arc(x, y, dotSize / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const animate = () => {
        // Skip rendering entirely if audio is active - freeze everything
        if (isAudioActive) {
          animationFrameRef.current = requestAnimationFrame(animate);
          return;
        }

        // THERMAL SYSTEM COMPLETELY DISABLED FOR AUDIO DEBUGGING
        // Thermal monitoring - only update when animating (not paused) to save CPU
        // let metrics = { thermalLevel: 'cool', cpuPressure: 0 } as ThermalMetrics;
        // if (!isPaused) {
        //   metrics = thermalMonitor.update();
        //   setThermalMetrics(metrics);
        // }

        // Performance monitoring for adaptive quality (only when animating)
        if (!isPaused) {
          const now = performance.now();
          if (lastFrameTimeRef.current > 0) {
            const deltaMs = now - lastFrameTimeRef.current;
            fpsRef.current = Math.round(1000 / deltaMs);
            
            // Adaptive quality: reduce density if FPS drops, increase if stable
            if (config.enableAdaptiveQuality && config.mode === 'animated') {
              if (fpsRef.current < 40) {
                // Low FPS: reduce density to ease load
                densityMultiplierRef.current = Math.max(0.4, densityMultiplierRef.current - 0.05);
              } else if (fpsRef.current > 55) {
                // High FPS: gradually increase density back up
                densityMultiplierRef.current = Math.min(1, densityMultiplierRef.current + 0.02);
              }
            }

            // THERMAL PROTECTION DISABLED - will reinstate after audio debugging
            // if (metrics.thermalLevel === 'hot' && metrics.cpuPressure > 0.8) {
            //   // Critical heat: aggressively reduce quality
            //   densityMultiplierRef.current = Math.max(0.2, densityMultiplierRef.current - 0.1);
            // }
          }
          lastFrameTimeRef.current = now;
        }
        
        // Preview mode: low-res while animating, high-res when paused
        const previewQuality = isPaused ? 1.0 : 0.4;
        
        // Use the actual canvas size (square) not window size
        const size = Math.min(window.innerWidth, window.innerHeight);
        const displayWidth = size;
        const displayHeight = size;
        
        // Skip if canvas not ready
        if (canvas.width === 0 || canvas.height === 0) {
          animationFrameRef.current = requestAnimationFrame(animate);
          return;
        }

        // Animate spacing multiplier transition (for static non-overlap mode)
        if (config.mode === 'static-non-overlap') {
          const targetSpacing = config.spacingMultiplier;
          const currentSpacing = animatedSpacingRef.current;
          
          if (Math.abs(currentSpacing - targetSpacing) > 0.01) {
            // Lerp toward target spacing (smooth animation)
            const lerpSpeed = 0.1;
            animatedSpacingRef.current = currentSpacing + (targetSpacing - currentSpacing) * lerpSpeed;
          } else {
            // Snap to target when close enough
            animatedSpacingRef.current = targetSpacing;
          }
          
          // Regenerate raindrops if spacing changed significantly
          if (Math.abs(animatedSpacingRef.current - prevAnimatedSpacingRef.current) > 0.01) {
            prevAnimatedSpacingRef.current = animatedSpacingRef.current;
            raindropsRef.current = createNonOverlappingRaindrops(displayWidth, displayHeight, config.density, animatedSpacingRef.current);
          }
        }

        // Clear canvas with background color (use logical dimensions) - skip if audio active to preserve frozen frame
        if (!isAudioActive) {
          ctx.fillStyle = config.backgroundColor;
          ctx.fillRect(0, 0, displayWidth, displayHeight);
          // Draw imported background image if present
          if (backgroundImageRef.current) {
            ctx.drawImage(backgroundImageRef.current, 0, 0, displayWidth, displayHeight);
          }
        }

        // Parse raindrop color to apply opacity
        const hexToRgb = (hex: string) => {
          const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
          return result
            ? {
                r: parseInt(result[1], 16),
                g: parseInt(result[2], 16),
                b: parseInt(result[3], 16),
              }
            : { r: 74, g: 158, b: 255 };
        };

        // Convert RGB to HSL
        const rgbToHsl = (r: number, g: number, b: number) => {
          r /= 255;
          g /= 255;
          b /= 255;
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          let h = 0, s = 0, l = (max + min) / 2;

          if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
              case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
              case g: h = ((b - r) / d + 2) / 6; break;
              case b: h = ((r - g) / d + 4) / 6; break;
            }
          }
          return { h: h * 360, s: s * 100, l: l * 100 };
        };

        // Convert HSL to RGB
        const hslToRgb = (h: number, s: number, l: number) => {
          h = h / 360;
          s = s / 100;
          l = l / 100;
          let r, g, b;

          if (s === 0) {
            r = g = b = l;
          } else {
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
            r = hue2rgb(p, q, h + 1/3);
            g = hue2rgb(p, q, h);
            b = hue2rgb(p, q, h - 1/3);
          }
          return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
        };

        // Draw fast particle shapes (stroke-based, single color)
        const drawFastParticle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, shape: string, customChars?: string, enableFill?: boolean) => {
          const half = size / 2;
          const radius = size / 2;
          switch (shape) {
            case "custom":
              if (customChars && customChars.length > 0) {
                ctx.font = `${Math.floor(size * 1.2)}px monospace`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                const charIndex = Math.floor((x + y) / size) % customChars.length;
                if (enableFill) {
                  ctx.fillText(customChars[charIndex], x, y);
                  ctx.strokeText(customChars[charIndex], x, y);
                } else {
                  ctx.strokeText(customChars[charIndex], x, y);
                }
              }
              break;
            case "none":
              // No particle - do nothing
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

        const baseRgb = hexToRgb(config.raindropColor);
        const alternativeRgb = hexToRgb(config.alternativeFillColor || '#FF6B35');
        const outlineRgb = hexToRgb(config.outlineColor);
        const highlightRgb = hexToRgb(config.highlightColor);
        const highlightOutlineRgb = hexToRgb(config.highlightOutlineColor || '#FFFFF0');
        const highlightFillRgb = hexToRgb(config.highlightFillColor || '#4A9EFF');

        // Helper function to draw a raindrop at given position
        const drawRaindrop = (x: number, y: number, drop: Raindrop) => {
          // Calculate dimensions from width/height sliders (or highlights size if highlight)
          // Highlights use uniform size (no per-raindrop variation)
          const width = drop.isHighlight
            ? config.highlightsSize
            : Math.max(1, config.minWidth + (config.maxWidth - config.minWidth) * drop.widthRatio);
          const height = drop.isHighlight
            ? config.highlightsSize
            : Math.max(1, config.minHeight + (config.maxHeight - config.minHeight) * drop.heightRatio);
          const opacity = Math.max(0.1, Math.min(1, config.opacity * drop.opacityMultiplier));

          // Validate values to prevent non-finite errors
          if (!isFinite(x) || !isFinite(y) || !isFinite(width) || !isFinite(height)) {
            return;
          }

          // Determine if this is a transparent highlight
          const isTransparentHighlight = drop.isHighlight && config.highlightFillTransparent;
          
          // Randomly choose between primary and alternative fill color based on probability
          const altProb = config.fillColorAlternateProbability ?? 0;
          const useAlternative = Math.random() < altProb;
          
          // Use highlight fill color if it's a highlight with non-transparent fill
          let primaryRgb = baseRgb;
          if (drop.isHighlight && !config.highlightFillTransparent) {
            primaryRgb = highlightFillRgb;
          } else if (!drop.isHighlight) {
            primaryRgb = useAlternative ? alternativeRgb : baseRgb;
          }
          
          // Apply color variation
          let rgb = primaryRgb;
          if (config.colorVariation > 0) {
            const hsl = rgbToHsl(primaryRgb.r, primaryRgb.g, primaryRgb.b);
            const variedH = (hsl.h + drop.hueOffset * config.colorVariation + 360) % 360;
            const variedS = Math.max(0, Math.min(100, hsl.s + drop.saturationOffset * config.colorVariation));
            const variedL = Math.max(0, Math.min(100, hsl.l + drop.lightnessOffset * config.colorVariation));
            rgb = hslToRgb(variedH, variedS, variedL);
          }

          // Prepare fill/stroke styles
          // Global fill OFF: override to outline-only mode
          const useFill = enableFastParticleFill !== false;
          let fillStyle: string | CanvasGradient;
          if (isTransparentHighlight) {
            fillStyle = 'rgba(0, 0, 0, 0)'; // Transparent for highlighted objects when enabled
          } else if (useFill && config.fillType === 'gradient') {
            const gradient = ctx.createLinearGradient(x, y, x, y + height);
            gradient.addColorStop(0, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * 0.3})`);
            gradient.addColorStop(0.5, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`);
            gradient.addColorStop(1, `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * 0.5})`);
            fillStyle = gradient;
          } else if (useFill) {
            const flatOpacity = opacity * config.flatColorOpacity;
            fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${flatOpacity})`;
          } else {
            fillStyle = 'rgba(0, 0, 0, 0)'; // No fill when disabled
          }

          // Use highlight outline color for marked highlights, otherwise use regular outline logic
          let finalOutlineRgb: typeof outlineRgb;
          let finalOutlineOpacity: number;
          
          if (drop.isHighlight) {
            // Use highlight outline color for objects marked as highlights
            finalOutlineRgb = highlightOutlineRgb;
            finalOutlineOpacity = config.outlineOpacity ?? 1;
          } else {
            // Randomly choose between outline and highlight color based on probability
            const highlightProb = config.outlineHighlightProbability ?? 0;
            const useHighlight = Math.random() < highlightProb;
            finalOutlineRgb = useHighlight ? highlightRgb : outlineRgb;
            finalOutlineOpacity = useHighlight ? (config.highlightOpacity ?? 1) : (config.outlineOpacity ?? 1);
          }
          
          // Apply outline color variation if enabled
          if (config.outlineColorVariation > 0) {
            const hsl = rgbToHsl(finalOutlineRgb.r, finalOutlineRgb.g, finalOutlineRgb.b);
            const variedH = (hsl.h + drop.hueOffset * config.outlineColorVariation + 360) % 360;
            const variedS = Math.max(0, Math.min(100, hsl.s + drop.saturationOffset * config.outlineColorVariation));
            const variedL = Math.max(0, Math.min(100, hsl.l + drop.lightnessOffset * config.outlineColorVariation));
            finalOutlineRgb = hslToRgb(variedH, variedS, variedL);
          }
          
          const strokeStyle = `rgba(${finalOutlineRgb.r}, ${finalOutlineRgb.g}, ${finalOutlineRgb.b}, ${opacity * finalOutlineOpacity})`;

          // Apply rotation if specified
          const centerX = x + width / 2;
          const centerY = y + height / 2;
          let rotationDegrees = config.rotation;
          
          // Add random rotation variation per frame if enabled
          if (config.randomRotationVariation > 0) {
            const variationAmount = (config.randomRotationVariation / 100) * 360;
            const randomVar = (Math.random() - 0.5) * 2 * variationAmount;
            rotationDegrees += randomVar;
          }
          
          // Add per-raindrop random rotation if enabled (persists when paused)
          if (config.randomizeRotation && drop.randomRotation !== undefined) {
            rotationDegrees = (rotationDegrees + drop.randomRotation) % 360;
          }
          
          const rotationRadians = (rotationDegrees * Math.PI) / 180;

          ctx.save();
          ctx.translate(centerX, centerY);
          ctx.rotate(rotationRadians);
          ctx.translate(-centerX, -centerY);

          // Draw shape based on config
          ctx.beginPath();
          
          if (config.shape === 'square') {
            // Rounded rectangle
            const radius = Math.min(width / 2, 2);
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + width - radius, y);
            ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
            ctx.lineTo(x + width, y + height - radius);
            ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
            ctx.lineTo(x + radius, y + height);
            ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
          } else if (config.shape === 'circle') {
            // Circle/ellipse
            const radiusX = width / 2;
            const radiusY = height / 2;
            ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
          } else if (config.shape === 'triangle') {
            // Triangle pointing down
            ctx.moveTo(x + width / 2, y + height); // Bottom point
            ctx.lineTo(x, y); // Top left
            ctx.lineTo(x + width, y); // Top right
          } else if (config.shape === 'hexagon') {
            // Regular polygon with variable sides (3-12)
            const radius = Math.min(width, height) / 2;
            const sides = config.polygonSides;
            const vertexPositions = [];
            for (let i = 0; i < sides; i++) {
              const angle = (i * Math.PI * 2) / sides;
              const px = centerX + radius * Math.cos(angle);
              const py = centerY + radius * Math.sin(angle);
              vertexPositions.push({ px, py });
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            // Store vertices for dot rendering after stroke
            drop._polygonVertices = vertexPositions;
          } else if (config.shape === 'oracle-bone') {
            // Oracle bone script character - render as text
            // Random unicode range that maps to oracle bone glyphs in Jingyuan font
            const charCode = 0x4E00 + Math.floor(Math.random() * 20992); // CJK Unified Ideographs range
            const char = String.fromCharCode(charCode);
            
            ctx.restore(); // Restore before text rendering to handle font properly
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(rotationRadians);
            ctx.translate(-centerX, -centerY);
            
            ctx.font = `${Math.max(width, height) * 0.8}px 'Jingyuan Oracle Bone', serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * (config.flatColorOpacity ?? 1)})`;
            ctx.fillText(char, centerX, centerY);
            
            if (config.outlineWidth > 0) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(char, centerX, centerY);
            }
          } else if (config.shape === 'oracle-bone-simple') {
            // Oracle bone script - simplified characters (Kangxi radicals and basic strokes)
            const simpleChars = [
              '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
              '口', '日', '月', '木', '火', '水', '土', '金', '石', '丝',
              '山', '云', '风', '雨', '人', '大', '女', '子', '手', '足',
              '心', '目', '耳', '口', '鼻', '舌', '齿', '骨', '肉', '皮',
              '头', '眼', '鼻', '耳', '嘴', '舌', '牙', '须', '髯', '发',
              '卜', '龟', '贝', '象', '虎', '鹿', '鸡', '鱼', '鸟', '兔',
              '牛', '羊', '马', '猪', '狗', '猫', '鼠', '蛇', '鹰', '鸦'
            ];
            const char = simpleChars[Math.floor(Math.random() * simpleChars.length)];
            ctx.restore();
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(rotationRadians);
            ctx.translate(-centerX, -centerY);
            ctx.font = `${Math.max(width, height) * 0.8}px 'Jingyuan Oracle Bone', serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * (config.flatColorOpacity ?? 1)})`;
            ctx.fillText(char, centerX, centerY);
            if (config.outlineWidth > 0) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(char, centerX, centerY);
            }
          } else if (config.shape === 'oracle-bone-hanyi') {
            // Oracle bone script - Hanyi Chen version (20 years of study)
            const charCode = 0x4E00 + Math.floor(Math.random() * 20992);
            const char = String.fromCharCode(charCode);
            ctx.restore();
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(rotationRadians);
            ctx.translate(-centerX, -centerY);
            ctx.font = `${Math.max(width, height) * 0.8}px 'Hanyi Oracle Bone', serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * (config.flatColorOpacity ?? 1)})`;
            ctx.fillText(char, centerX, centerY);
            if (config.outlineWidth > 0) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(char, centerX, centerY);
            }
          } else if (config.shape === 'oracle-bone-official') {
            // Oracle bone script - Official Jingyuan HD (50K+ glyphs, vector-based)
            const charCode = 0x4E00 + Math.floor(Math.random() * 20992);
            const char = String.fromCharCode(charCode);
            ctx.restore();
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(rotationRadians);
            ctx.translate(-centerX, -centerY);
            ctx.font = `${Math.max(width, height) * 0.8}px 'Jingyuan Official', serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * (config.flatColorOpacity ?? 1)})`;
            ctx.fillText(char, centerX, centerY);
            if (config.outlineWidth > 0) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(char, centerX, centerY);
            }
          } else if (config.shape === 'hobo-signs') {
            // Hobo Signs - Depression-era road codes (1930s-40s)
            // Authentic symbols from SSoIH database (380+ symbols documented)
            const hoboSymbols = [
              '•', '◦', '◎', '⊕', '⊗', '✕', '✘', '❌',
              '△', '▲', '▼', '▽', '◇', '◆', '□', '■',
              '◊', '❖', '✚', '✛', '✜', '✝', '✞', '✟',
              '⊙', '⊚', '⊛', '⊜', '⊝', '⊞', '⊟', '⊠',
              '⋄', '⋆', '⋇', '⋈', '⋉', '⋊', '⋋', '⋌'
            ];
            const symbol = hoboSymbols[Math.floor(Math.random() * hoboSymbols.length)];
            ctx.restore();
            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.rotate(rotationRadians);
            ctx.translate(-centerX, -centerY);
            ctx.font = `${Math.max(width, height) * 0.8}px 'Hobo Signs', monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity * (config.flatColorOpacity ?? 1)})`;
            ctx.fillText(symbol, centerX, centerY);
            if (config.outlineWidth > 0) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(symbol, centerX, centerY);
            }
          } else if (config.shape === 'spiral') {
            // Logarithmic spiral - smooth continuous line with fade-out at outer end
            const maxRadius = Math.min(width, height) / 2;
            const a = 0.1; // Starting radius factor
            const b = 0.2; // Tightness of spiral
            const turns = 3;
            const segments = config.spiralSegments;
            
            ctx.save();
            ctx.lineWidth = config.outlineWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            
            // Create gradient for smooth fade-out from start to end
            const t0 = 0;
            const tEnd = turns * Math.PI * 2;
            const r0 = a * maxRadius;
            const rEnd = a * Math.exp(b * tEnd) * maxRadius;
            
            const px0 = centerX + r0 * Math.cos(t0);
            const py0 = centerY + r0 * Math.sin(t0);
            const pxEnd = centerX + rEnd * Math.cos(tEnd);
            const pyEnd = centerY + rEnd * Math.sin(tEnd);
            
            const gradient = ctx.createLinearGradient(px0, py0, pxEnd, pyEnd);
            gradient.addColorStop(0, `rgba(${finalOutlineRgb.r}, ${finalOutlineRgb.g}, ${finalOutlineRgb.b}, ${opacity * finalOutlineOpacity})`);
            gradient.addColorStop(0.7, `rgba(${finalOutlineRgb.r}, ${finalOutlineRgb.g}, ${finalOutlineRgb.b}, ${opacity * finalOutlineOpacity})`);
            gradient.addColorStop(1, `rgba(${finalOutlineRgb.r}, ${finalOutlineRgb.g}, ${finalOutlineRgb.b}, 0)`);
            
            ctx.strokeStyle = gradient;
            ctx.beginPath();
            
            // Draw smooth spiral as single continuous path
            for (let i = 0; i <= segments; i++) {
              const t = (i / segments) * turns * Math.PI * 2;
              const r = a * Math.exp(b * t) * maxRadius;
              const px = centerX + r * Math.cos(t);
              const py = centerY + r * Math.sin(t);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            
            if (config.outlineWidth > 0) ctx.stroke();
            ctx.restore();
          } else if (config.shape === 'random-line') {
            // Archimedean spiral: r = a + b*θ (linear growth)
            const maxRadius = Math.min(width, height) / 2;
            const a = 0.05 * maxRadius;
            const b = 0.15 * maxRadius / (Math.PI * 2);
            const turns = 4;
            const segments = Math.max(100, Math.round(width + height));
            for (let i = 0; i <= segments; i++) {
              const t = (i / segments) * turns * Math.PI * 2;
              const r = a + b * t;
              const px = centerX + r * Math.cos(t);
              const py = centerY + r * Math.sin(t);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = config.outlineWidth;
            if (config.outlineWidth > 0) ctx.stroke();
          } else if (config.shape === 'random-zigzag') {
            // Random zigzag lines
            const numSegments = 8;
            let currentX = x + width / 2;
            let currentY = y + height / 2;
            ctx.moveTo(currentX, currentY);
            for (let i = 0; i < numSegments; i++) {
              const angle = Math.random() * Math.PI * 2;
              const distance = (Math.random() * 0.4 + 0.3) * Math.min(width, height) / 2;
              const nextX = currentX + Math.cos(angle) * distance;
              const nextY = currentY + Math.sin(angle) * distance;
              ctx.lineTo(nextX, nextY);
              currentX = nextX;
              currentY = nextY;
            }
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = config.outlineWidth;
            if (config.outlineWidth > 0) ctx.stroke();
          } else if (config.shape === 'recursive-spiral') {
            // Recursive spiral - spirals within spirals
            const maxRadius = Math.min(width, height) / 2;
            const levels = 3;
            const a = 0.1, b = 0.2;
            for (let level = 0; level < levels; level++) {
              const turns = 2 + level * 0.5;
              const levelRadius = maxRadius * (1 - level / levels);
              for (let i = 0; i <= 60; i++) {
                const t = (i / 60) * turns * Math.PI * 2;
                const r = a * Math.exp(b * t) * levelRadius;
                const px = centerX + r * Math.cos(t);
                const py = centerY + r * Math.sin(t);
                if (level === 0 && i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
            }
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = config.outlineWidth;
            if (config.outlineWidth > 0) ctx.stroke();
          } else if (config.shape === 'scribble') {
            // Crosshatch scribble
            const numLines = 6;
            for (let i = 0; i < numLines; i++) {
              const startX = x + Math.random() * width;
              const startY = y + Math.random() * height;
              const endX = x + Math.random() * width;
              const endY = y + Math.random() * height;
              ctx.beginPath();
              ctx.moveTo(startX, startY);
              ctx.lineTo(endX, endY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth * 0.7;
              ctx.stroke();
            }
          } else if (config.shape === 'sine-waves') {
            // Wavy sine curves
            const numWaves = 3;
            const frequency = 5;
            for (let wave = 0; wave < numWaves; wave++) {
              ctx.beginPath();
              const offset = (wave / numWaves) * height;
              for (let i = 0; i <= 100; i++) {
                const px = x + (i / 100) * width;
                const py = y + offset + Math.sin((i / 100) * frequency * Math.PI * 2) * (height / numWaves / 2);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.stroke();
            }
          } else if (config.shape === 'tree-branches') {
            // Fractal tree branches
            const drawBranch = (px: number, py: number, angle: number, depth: number) => {
              if (depth === 0) return;
              const branchLength = (Math.min(width, height) / 2) * (depth / 3);
              const nextX = px + Math.cos(angle) * branchLength;
              const nextY = py + Math.sin(angle) * branchLength;
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(nextX, nextY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth * (depth / 3);
              ctx.stroke();
              drawBranch(nextX, nextY, angle - 0.4, depth - 1);
              drawBranch(nextX, nextY, angle + 0.4, depth - 1);
            };
            drawBranch(centerX, centerY + Math.min(width, height) / 3, -Math.PI / 2, 3);
          } else if (config.shape === 'dna-helix') {
            // DNA helix double spiral
            const turns = 5;
            const segments = 150;
            for (let strand = 0; strand < 2; strand++) {
              ctx.beginPath();
              for (let i = 0; i <= segments; i++) {
                const t = (i / segments) * turns * Math.PI * 2;
                const phase = strand * Math.PI;
                const r = Math.min(width, height) / 3;
                const px = centerX + r * Math.cos(t + phase);
                const py = y + (i / segments) * height;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.stroke();
            }
          } else if (config.shape === 'concentric-circles') {
            // Concentric circles (no radial lines)
            const numCircles = 5;
            const maxRadius = Math.min(width, height) / 2;
            for (let i = 1; i <= numCircles; i++) {
              const r = (i / numCircles) * maxRadius;
              ctx.beginPath();
              ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.stroke();
            }
          } else if (config.shape === 'swiss-cross') {
            // Swiss cross - two perpendicular rectangles
            const barWidth = Math.min(width, height) * 0.3; // Width of each bar
            const barHeight = Math.max(width, height) * 0.6; // Length of each bar
            
            // Vertical bar
            ctx.beginPath();
            ctx.moveTo(centerX - barWidth / 2, y);
            ctx.lineTo(centerX + barWidth / 2, y);
            ctx.lineTo(centerX + barWidth / 2, y + height);
            ctx.lineTo(centerX - barWidth / 2, y + height);
            
            // Horizontal bar
            ctx.moveTo(x, centerY - barWidth / 2);
            ctx.lineTo(x + width, centerY - barWidth / 2);
            ctx.lineTo(x + width, centerY + barWidth / 2);
            ctx.lineTo(x, centerY + barWidth / 2);
          } else if (config.shape === 'swiss-cross-brackets') {
            // Swiss flag inspired - central square with U-shaped brackets on all 4 sides
            const squareSize = Math.min(width, height) * 0.4;
            const squareX = centerX - squareSize / 2;
            const squareY = centerY - squareSize / 2;
            const bracketThickness = Math.min(width, height) * 0.08;
            const bracketLength = Math.min(width, height) * 0.25;
            
            // Central square (no fill, just used for reference)
            ctx.beginPath();
            ctx.rect(squareX, squareY, squareSize, squareSize);
            
            // Top U (pointing up)
            const topUX = squareX + squareSize / 2;
            const topUY = squareY - bracketLength;
            ctx.moveTo(topUX - squareSize / 2, topUY);
            ctx.lineTo(topUX - squareSize / 2, topUY + bracketLength - bracketThickness);
            ctx.lineTo(topUX + squareSize / 2, topUY + bracketLength - bracketThickness);
            ctx.lineTo(topUX + squareSize / 2, topUY);
            
            // Right U (pointing left)
            const rightUX = squareX + squareSize + bracketLength;
            const rightUY = squareY + squareSize / 2;
            ctx.moveTo(rightUX, rightUY - squareSize / 2);
            ctx.lineTo(rightUX - bracketLength + bracketThickness, rightUY - squareSize / 2);
            ctx.lineTo(rightUX - bracketLength + bracketThickness, rightUY + squareSize / 2);
            ctx.lineTo(rightUX, rightUY + squareSize / 2);
            
            // Left U (pointing right)
            const leftUX = squareX - bracketLength;
            const leftUY = squareY + squareSize / 2;
            ctx.moveTo(leftUX, leftUY - squareSize / 2);
            ctx.lineTo(leftUX + bracketLength - bracketThickness, leftUY - squareSize / 2);
            ctx.lineTo(leftUX + bracketLength - bracketThickness, leftUY + squareSize / 2);
            ctx.lineTo(leftUX, leftUY + squareSize / 2);
            
            // Bottom U (pointing down)
            const bottomUX = squareX + squareSize / 2;
            const bottomUY = squareY + squareSize + bracketLength;
            ctx.moveTo(bottomUX - squareSize / 2, bottomUY);
            ctx.lineTo(bottomUX - squareSize / 2, bottomUY - bracketLength + bracketThickness);
            ctx.lineTo(bottomUX + squareSize / 2, bottomUY - bracketLength + bracketThickness);
            ctx.lineTo(bottomUX + squareSize / 2, bottomUY);
          } else if (config.shape === 'text') {
            // Text shape
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `bold ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(config.customText, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(config.customText, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(config.customText, centerX, centerY);
            }
          } else if (config.shape === 'baskerville-ornaments') {
            // Baskerville ornaments - 18th century decorative symbols
            const ornaments = ['❖', '✦', '✧', '✵', '✶', '✷', '✸', '✹', '✺', '✻', '✼', '✽', '✾', '✿', '❀', '❁', '⊕', '◆', '◇', '◉', '◊', '◈', '✜', '✝', '✞', '✟', '✠', '✢', '✣', '✤', '✥', '❋'];
            const randomOrnament = ornaments[Math.floor(Math.random() * ornaments.length)];
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `${fontSize}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomOrnament, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(randomOrnament, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomOrnament, centerX, centerY);
            }
          } else if (config.shape === 'phoenician') {
            // Phoenician - ancient alphabet (~1200 BCE)
            const phoenician = ['𐤀', '𐤁', '𐤂', '𐤃', '𐤄', '𐤅', '𐤆', '𐤇', '𐤈', '𐤉', '𐤊', '𐤋', '𐤌', '𐤍', '𐤎', '𐤏', '𐤐', '𐤑', '𐤒', '𐤓', '𐤔', '𐤕'];
            const randomChar = phoenician[Math.floor(Math.random() * phoenician.length)];
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `${fontSize}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(randomChar, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            }
          } else if (config.shape === 'linear-b') {
            // Linear B - Mycenaean Greek syllabary (~1450 BCE)
            const linearB = ['𐀀', '𐀁', '𐀂', '𐀃', '𐀄', '𐀅', '𐀆', '𐀇', '𐀈', '𐀉', '𐀊', '𐀋', '𐀍', '𐀎', '𐀏', '𐀐', '𐀑', '𐀒', '𐀓', '𐀔', '𐀕', '𐀖', '𐀗', '𐀘', '𐀙', '𐀚', '𐀛', '𐀜', '𐀝', '𐀞', '𐀟', '𐀠'];
            const randomChar = linearB[Math.floor(Math.random() * linearB.length)];
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `${fontSize}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(randomChar, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            }
          } else if (config.shape === 'egyptian-hieroglyphs') {
            // Egyptian Hieroglyphs (~3300 BCE)
            const hieroglyphs = ['𓀀', '𓀁', '𓀂', '𓀇', '𓀉', '𓀍', '𓀠', '𓁀', '𓁂', '𓁶', '𓂧', '𓃺', '𓄜', '𓅆', '𓅢', '𓆀', '𓆾', '𓈀', '𓉒', '𓊪', '𓋜', '𓋒', '𓍳', '𓎳', '𓏏', '𓏚', '𓐁', '𓐂', '𓐃', '𓐄', '𓐅'];
            const randomChar = hieroglyphs[Math.floor(Math.random() * hieroglyphs.length)];
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `${fontSize}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(randomChar, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            }
          } else if (config.shape === 'cuneiform') {
            // Cuneiform - Sumero-Akkadian (~3500 BCE, oldest writing)
            const cuneiform = ['𒀀', '𒀁', '𒀂', '𒀃', '𒀄', '𒀭', '𒀪', '𒀫', '𒀼', '𒀺', '𒀸', '𒀹', '𒁇', '𒁑', '𒀖', '𒁄', '𒁷', '𒁍', '𒁎', '𒁏', '𒁐', '𒁒', '𒁓', '𒁔', '𒁕', '𒁖', '𒁗', '𒁘', '𒁙', '𒁚', '𒁛', '𒁜'];
            const randomChar = cuneiform[Math.floor(Math.random() * cuneiform.length)];
            const fontSize = Math.min(width, height) * 0.6;
            ctx.font = `${fontSize}px serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fillText(randomChar, centerX, centerY);
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              ctx.strokeText(randomChar, centerX, centerY);
            }
          }
          
          // Draw fast particles on top if enabled
          if (fastParticleShape && fastParticleShape !== 'none') {
            const particleSize = Math.max(2, Math.min(width, height) * 0.3);
            if (enableFastParticleFill) {
              ctx.fillStyle = fillStyle;
            } else {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth || 1;
            }
            drawFastParticle(ctx, x + width / 2, y + height / 2, particleSize, fastParticleShape, customCharacters, enableFastParticleFill);
          }
          
          // Don't close path for spirals, line-based shapes, or text (let them be open strokes or text)
          if (config.shape !== 'spiral' && config.shape !== 'random-line' && config.shape !== 'random-zigzag' && config.shape !== 'recursive-spiral' && config.shape !== 'scribble' && config.shape !== 'sine-waves' && config.shape !== 'tree-branches' && config.shape !== 'dna-helix' && config.shape !== 'concentric-circles' && config.shape !== 'text' && config.shape !== 'baskerville-ornaments' && config.shape !== 'phoenician' && config.shape !== 'linear-b' && config.shape !== 'egyptian-hieroglyphs' && config.shape !== 'cuneiform') {
            ctx.closePath();
            
            if (config.outlineOnly) {
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              if (config.outlineWidth > 0) ctx.stroke();
            } else {
              ctx.fillStyle = fillStyle;
              ctx.fill();
              ctx.strokeStyle = strokeStyle;
              ctx.lineWidth = config.outlineWidth;
              if (config.outlineWidth > 0) ctx.stroke();
            }
          }

          // Draw polygon vertex dots if enabled
          if (config.shape === 'hexagon' && config.enablePolygonVertexDots && drop._polygonVertices) {
            const vertexRGB = hexToRgb(config.polygonVertexDotColor);
            const dotOpacity = opacity * config.polygonVertexDotOpacity;
            ctx.fillStyle = `rgba(${vertexRGB.r}, ${vertexRGB.g}, ${vertexRGB.b}, ${dotOpacity})`;
            drop._polygonVertices.forEach((vertex: { px: number; py: number }) => {
              ctx.beginPath();
              ctx.ellipse(vertex.px, vertex.py, config.polygonVertexDotWidth / 2, config.polygonVertexDotHeight / 2, 0, 0, Math.PI * 2);
              ctx.fill();
            });
          }

          ctx.restore();
        };

        // Apply p3 wallpaper group symmetry with 3-fold rotation (333 orbifold)
        const applyP3Symmetry = (x: number, y: number): Array<{x: number, y: number}> => {
          const positions = [];
          const centerX = displayWidth / 2;
          const centerY = displayHeight / 2;
          
          // Translate to center
          let dx = x - centerX;
          let dy = y - centerY;
          
          // Generate 3 rotations (0°, 120°, 240°)
          for (let i = 0; i < 3; i++) {
            positions.push({
              x: centerX + dx,
              y: centerY + dy
            });
            
            // Rotate 120° counter-clockwise: multiply by rotation matrix
            // cos(120°) = -0.5, sin(120°) = √3/2 ≈ 0.866
            const cos120 = -0.5;
            const sin120 = 0.866;
            const newDx = cos120 * dx - sin120 * dy;
            const newDy = sin120 * dx + cos120 * dy;
            dx = newDx;
            dy = newDy;
          }
          
          return positions;
        };

        // Apply p4m wallpaper group symmetry with 4-fold rotation for proper tiling
        const applyP4MSymmetry = (x: number, y: number): Array<{x: number, y: number}> => {
          const size = displayWidth;
          const positions = [];
          
          // 4-fold rotational symmetry around center for p4m tiling
          const centerX = size / 2;
          const centerY = size / 2;
          
          // Translate to center
          let dx = x - centerX;
          let dy = y - centerY;
          
          // Generate 4 rotations (0°, 90°, 180°, 270°)
          for (let i = 0; i < 4; i++) {
            positions.push({
              x: centerX + dx,
              y: centerY + dy
            });
            
            // Rotate 90° counter-clockwise: (x, y) -> (-y, x)
            const newDx = -dy;
            const newDy = dx;
            dx = newDx;
            dy = newDy;
          }
          
          return positions;
        };

        // Update and draw raindrops (adaptive quality: skip rendering in preview mode)
        if (!hideRain) raindropsRef.current.forEach((drop) => {
          // Skip rendering some raindrops during animation for performance
          if (previewQuality < 1.0 && Math.random() > previewQuality) {
            // Still update position even if not rendering
            if (!isPaused && config.mode === 'animated') {
              const newY = drop.y + drop.speedMultiplier * config.speed;
              const newX = drop.x + config.windSpeed;
              if (config.allowOverlap) {
                // Overlap allowed: move freely
                drop.y = newY;
                drop.x = newX;
              } else {
                // Overlap disabled: check collisions
                const testDrop = { ...drop, x: newX, y: newY };
                const wouldCollide = raindropsRef.current.some((other) => {
                  if (other === drop) return false;
                  return checkCollision(testDrop, other, displayWidth, displayHeight, false);
                });
                if (!wouldCollide) {
                  drop.y = newY;
                  drop.x = newX;
                }
              }
            }
            return;
          }
          
          // Calculate actual dimensions for this frame to check boundaries
          const width = drop.isHighlight
            ? Math.max(1, 1 + (config.highlightsSize - 1) * drop.widthRatio)
            : Math.max(1, config.minWidth + (config.maxWidth - config.minWidth) * drop.widthRatio);
          const height = drop.isHighlight
            ? Math.max(1, 1 + (config.highlightsSize - 1) * drop.heightRatio)
            : Math.max(1, config.minHeight + (config.maxHeight - config.minHeight) * drop.heightRatio);

          // Calculate sine wave offset if amplitude > 0
          let sineOffsetX = 0;
          let sineOffsetY = 0;
          
          if (config.sineWaveAmplitude > 0) {
            // Calculate sine wave based on drop's Y position and unique phase
            const waveInput = (drop.y * config.sineWaveFrequency * 0.01) + drop.sinePhase;
            const sineValue = Math.sin(waveInput) * config.sineWaveAmplitude;
            
            // Convert angle to radians and apply to sine offset
            const angleRad = (config.sineWaveAngle * Math.PI) / 180;
            sineOffsetX = Math.cos(angleRad) * sineValue;
            sineOffsetY = Math.sin(angleRad) * sineValue;
          }

          // Update position based on current speed and wind (only if not paused and in animated mode)
          // NOTE: animation continues even if control panel is visible!
          if (!isPaused && config.mode === 'animated') {
            // Calculate new position
            const newY = drop.y + drop.speedMultiplier * config.speed;
            const newX = drop.x + config.windSpeed;
            
            // When overlap is allowed, move freely without any collision checking
            if (config.allowOverlap) {
              drop.y = newY;
              drop.x = newX;
            } else {
              // Overlap is disabled: check for collisions before moving
              const testDrop = { ...drop, x: newX, y: newY };
              const wouldCollide = raindropsRef.current.some((other) => {
                if (other === drop) return false;
                return checkCollision(testDrop, other, displayWidth, displayHeight, false);
              });
              
              if (!wouldCollide) {
                drop.y = newY;
                drop.x = newX;
              }
            }
          }

          // Calculate render position with sine wave offset (only in animated mode)
          let renderX = config.mode === 'animated' ? drop.x + sineOffsetX : drop.x;
          let renderY = config.mode === 'animated' ? drop.y + sineOffsetY : drop.y;
          
          // Re-apply grid snapping to render position to ensure alignment
          if (config.gridSnapMode !== 'none') {
            const snappedRender = applyGridSnap(renderX, renderY, drop);
            renderX = snappedRender.x;
            renderY = snappedRender.y;
          }

          // Apply P3 3-fold rotational symmetry
          if (config.symmetry === 'p3') {
            const positions = [
              { x: renderX, y: renderY },
              { x: renderX, y: renderY }, // Placeholders - will be computed
              { x: renderX, y: renderY }
            ];
            
            // Generate 3 rotated positions
            const centerX = displayWidth / 2;
            const centerY = displayHeight / 2;
            let dx = renderX - centerX;
            let dy = renderY - centerY;
            
            for (let i = 0; i < 3; i++) {
              positions[i] = {
                x: centerX + dx,
                y: centerY + dy
              };
              
              // Rotate 120° counter-clockwise
              const cos120 = -0.5;
              const sin120 = 0.866;
              const newDx = cos120 * dx - sin120 * dy;
              const newDy = sin120 * dx + cos120 * dy;
              dx = newDx;
              dy = newDy;
            }
            
            // Draw each rotated position with all 8 wrapped copies for seamless tiling
            positions.forEach(pos => {
              // Draw primary position and all 8 wrapped positions for seamless tiling
              drawRaindrop(pos.x, pos.y, drop);                                     // primary
              drawRaindrop(pos.x - displayWidth, pos.y - displayHeight, drop);    // top-left
              drawRaindrop(pos.x, pos.y - displayHeight, drop);                     // top
              drawRaindrop(pos.x + displayWidth, pos.y - displayHeight, drop);    // top-right
              drawRaindrop(pos.x - displayWidth, pos.y, drop);                      // left
              drawRaindrop(pos.x + displayWidth, pos.y, drop);                      // right
              drawRaindrop(pos.x - displayWidth, pos.y + displayHeight, drop);    // bottom-left
              drawRaindrop(pos.x, pos.y + displayHeight, drop);                     // bottom
              drawRaindrop(pos.x + displayWidth, pos.y + displayHeight, drop);    // bottom-right
            });
            
            // Apply torus wrapping to keep raindrops cycling in animated mode
            if (config.mode === 'animated' && !isPaused) {
              if (drop.y >= displayHeight) {
                drop.y = drop.y % displayHeight;
              }
              if (drop.y < 0) {
                drop.y = displayHeight + (drop.y % displayHeight);
              }
              if (drop.x >= displayWidth) {
                drop.x = drop.x % displayWidth;
              }
              if (drop.x < 0) {
                drop.x = displayWidth + (drop.x % displayWidth);
              }
            }
          }
          // Apply 4-Way Mirror with proper torus wrapping
          else if (config.symmetry === 'p4m') {
            // Create 4 mirrored copies across center axes
            const centerX = displayWidth / 2;
            const centerY = displayHeight / 2;
            
            // Mirror positions: original, mirror-x, mirror-y, mirror-xy
            const positions = [
              { x: renderX, y: renderY },
              { x: 2 * centerX - renderX, y: renderY },           // mirror across vertical center
              { x: renderX, y: 2 * centerY - renderY },           // mirror across horizontal center
              { x: 2 * centerX - renderX, y: 2 * centerY - renderY } // both mirrors
            ];
            
            // Draw each mirrored position with all 8 wrapped copies for seamless tiling
            positions.forEach(pos => {
              // Draw primary position and all 8 wrapped positions for seamless tiling
              drawRaindrop(pos.x, pos.y, drop);                                     // primary
              drawRaindrop(pos.x - displayWidth, pos.y - displayHeight, drop);    // top-left
              drawRaindrop(pos.x, pos.y - displayHeight, drop);                     // top
              drawRaindrop(pos.x + displayWidth, pos.y - displayHeight, drop);    // top-right
              drawRaindrop(pos.x - displayWidth, pos.y, drop);                      // left
              drawRaindrop(pos.x + displayWidth, pos.y, drop);                      // right
              drawRaindrop(pos.x - displayWidth, pos.y + displayHeight, drop);    // bottom-left
              drawRaindrop(pos.x, pos.y + displayHeight, drop);                     // bottom
              drawRaindrop(pos.x + displayWidth, pos.y + displayHeight, drop);    // bottom-right
            });
            
            // Apply torus wrapping to keep raindrops cycling in animated mode
            if (config.mode === 'animated' && !isPaused) {
              if (drop.y >= displayHeight) {
                drop.y = drop.y % displayHeight;
              }
              if (drop.y < 0) {
                drop.y = displayHeight + (drop.y % displayHeight);
              }
              if (drop.x >= displayWidth) {
                drop.x = drop.x % displayWidth;
              }
              if (drop.x < 0) {
                drop.x = displayWidth + (drop.x % displayWidth);
              }
            }
          }
          // For static mode without symmetry, draw at primary position AND wrapped positions for tiling
          else if (config.mode === 'static-non-overlap') {
            // Draw primary position
            drawRaindrop(renderX, renderY, drop);
            
            // Draw all 8 wrapped positions for seamless tiling
            drawRaindrop(renderX - displayWidth, renderY - displayHeight, drop); // top-left
            drawRaindrop(renderX, renderY - displayHeight, drop);                 // top
            drawRaindrop(renderX + displayWidth, renderY - displayHeight, drop); // top-right
            drawRaindrop(renderX - displayWidth, renderY, drop);                  // left
            drawRaindrop(renderX + displayWidth, renderY, drop);                  // right
            drawRaindrop(renderX - displayWidth, renderY + displayHeight, drop); // bottom-left
            drawRaindrop(renderX, renderY + displayHeight, drop);                 // bottom
            drawRaindrop(renderX + displayWidth, renderY + displayHeight, drop); // bottom-right
          } else {
            // Animated mode: draw all 8 wrapped positions for seamless tiling
            // This ensures large shapes tile perfectly from right to left
            drawRaindrop(renderX, renderY, drop);                                     // primary
            drawRaindrop(renderX - displayWidth, renderY - displayHeight, drop);    // top-left
            drawRaindrop(renderX, renderY - displayHeight, drop);                     // top
            drawRaindrop(renderX + displayWidth, renderY - displayHeight, drop);    // top-right
            drawRaindrop(renderX - displayWidth, renderY, drop);                      // left
            drawRaindrop(renderX + displayWidth, renderY, drop);                      // right
            drawRaindrop(renderX - displayWidth, renderY + displayHeight, drop);    // bottom-left
            drawRaindrop(renderX, renderY + displayHeight, drop);                     // bottom
            drawRaindrop(renderX + displayWidth, renderY + displayHeight, drop);    // bottom-right

            // Apply torus wrapping with modulo to keep position in bounds
            if (!isPaused) {
              if (drop.y >= displayHeight) {
                drop.y = drop.y % displayHeight;
              }
              if (drop.y < 0) {
                drop.y = displayHeight + (drop.y % displayHeight);
              }
              if (drop.x >= displayWidth) {
                drop.x = drop.x % displayWidth;
              }
              if (drop.x < 0) {
                drop.x = displayWidth + (drop.x % displayWidth);
              }
            }
          }
        });

        // Draw cached mezzotint overlay (static, never animated)
        if (config.enableMezzotint && mezzotintCacheRef.current) {
          ctx.drawImage(mezzotintCacheRef.current, 0, 0);
        }

        // Apply noise filter when paused (low CPU impact since not animating) - skip while adjusting sliders
        if (isPaused && config.enableNoiseFilter && canvas && !isAdjustingPostEffects) {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imageData.data;
          const basePixelSize = Math.max(1, Math.round(config.noisePixelSize));
          const noiseThreshold = config.noisePercentage / 100; // 0-1
          const clumpingIntensity = config.noiseClumping / 100; // 0-1
          
          // Apply pixelated noise with frequency variation and clumping
          for (let i = 0; i < data.length; i += 4) {
            const pixelIdx = i / 4;
            const pixelX = pixelIdx % canvas.width;
            const pixelY = Math.floor(pixelIdx / canvas.width);
            
            // Calculate clumped distribution (0 = uniform, 100 = clustered)
            let shouldApplyNoise = Math.random() < noiseThreshold;
            if (clumpingIntensity > 0 && config.noiseClumping > 0) {
              // Use simplex noise for clumping effect
              const clumpNoise = simplexNoise(pixelX * 0.01 * (1 + clumpingIntensity), pixelY * 0.01 * (1 + clumpingIntensity));
              const clumpThreshold = clumpingIntensity * 0.5 + 0.25; // 0.25 to 0.75
              shouldApplyNoise = clumpNoise > (1 - noiseThreshold) && clumpNoise > clumpThreshold;
            }
            
            if (shouldApplyNoise) {
              // Generate random noise color
              const noise = Math.random() > 0.5 ? 255 : 0;
              
              // Apply with opacity control
              data[i] = Math.round(data[i] + (noise - 128) * config.noiseOpacity);     // R
              data[i + 1] = Math.round(data[i + 1] + (noise - 128) * config.noiseOpacity); // G
              data[i + 2] = Math.round(data[i + 2] + (noise - 128) * config.noiseOpacity); // B
              // A stays the same
            }
          }
          
          // Apply pixelation effect with frequency variation
          const pixelData = imageData.data;
          const tempData = new Uint8ClampedArray(pixelData);
          const freqVar = config.noiseFrequencyVariation / 100; // 0-1
          
          for (let y = 0; y < canvas.height; y += basePixelSize) {
            for (let x = 0; x < canvas.width; x += basePixelSize) {
              // Vary pixel size based on frequency variation
              let pixelSize = basePixelSize;
              if (freqVar > 0) {
                // Use noise to vary pixel size slightly
                const varNoise = simplexNoise(x * 0.02, y * 0.02);
                const sizeMultiplier = 1 + (varNoise - 0.5) * freqVar;
                pixelSize = Math.max(1, Math.round(basePixelSize * sizeMultiplier));
              }
              
              let r = 0, g = 0, b = 0, a = 0, count = 0;
              
              // Average pixels in the block
              for (let py = 0; py < pixelSize && y + py < canvas.height; py++) {
                for (let px = 0; px < pixelSize && x + px < canvas.width; px++) {
                  const idx = ((y + py) * canvas.width + (x + px)) * 4;
                  r += tempData[idx];
                  g += tempData[idx + 1];
                  b += tempData[idx + 2];
                  a += tempData[idx + 3];
                  count++;
                }
              }
              
              // Write averaged color back to block
              if (count > 0) {
                r = Math.round(r / count);
                g = Math.round(g / count);
                b = Math.round(b / count);
                a = Math.round(a / count);
                
                for (let py = 0; py < pixelSize && y + py < canvas.height; py++) {
                  for (let px = 0; px < pixelSize && x + px < canvas.width; px++) {
                    const idx = ((y + py) * canvas.width + (x + px)) * 4;
                    pixelData[idx] = r;
                    pixelData[idx + 1] = g;
                    pixelData[idx + 2] = b;
                    pixelData[idx + 3] = a;
                  }
                }
              }
            }
          }
          
          ctx.putImageData(imageData, 0, 0);
        }

        // Apply dithering as independent post-processing effect when paused - skip while adjusting sliders
        if (isPaused && config.enableDithering && config.ditherIntensity > 0 && canvas && !isAdjustingPostEffects) {
          const ditherImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const ditherData = ditherImageData.data;
          const dotSize = Math.max(1, Math.round(config.ditherDotSize));
          
          // 2x2 Bayer pattern for scaling
          const bayerPattern = [
            [0, 128],
            [192, 64]
          ];
          
          const ditherIntensityScale = config.ditherIntensity / 100;
          
          // Apply dithering to entire canvas with scalable dot size
          for (let i = 0; i < ditherData.length; i += 4) {
            const pixelIdx = i / 4;
            const pixelX = pixelIdx % canvas.width;
            const pixelY = Math.floor(pixelIdx / canvas.width);
            
            // Scale grid by dotSize - this makes the dither pattern repeat every dotSize pixels
            const bx = Math.floor((pixelX / dotSize) % 2);
            const by = Math.floor((pixelY / dotSize) % 2);
            const ditherValue = ((bayerPattern[by][bx] / 255) - 0.5) * ditherIntensityScale;
            
            ditherData[i] = Math.max(0, Math.min(255, Math.round(ditherData[i] + ditherValue * 127)));     // R
            ditherData[i + 1] = Math.max(0, Math.min(255, Math.round(ditherData[i + 1] + ditherValue * 127))); // G
            ditherData[i + 2] = Math.max(0, Math.min(255, Math.round(ditherData[i + 2] + ditherValue * 127))); // B
            // A stays the same
          }
          
          ctx.putImageData(ditherImageData, 0, 0);
        }

        // Apply graphical effects
        const effectsImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const effectsData = effectsImageData.data;

        // Silhouette effect
        if (config.enableSilhouette) {
          for (let i = 0; i < effectsData.length; i += 4) {
            const r = effectsData[i];
            const g = effectsData[i + 1];
            const b = effectsData[i + 2];
            const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
            const bw = brightness > 127 ? 255 : 0;
            effectsData[i] = bw;
            effectsData[i + 1] = bw;
            effectsData[i + 2] = bw;
          }
        }

        // Glow effect (halo around bright areas) - optimized for performance
        if (config.enableGlow && config.glowIntensity > 0) {
          const glowRadius = Math.max(1, Math.round((config.glowIntensity / 100) * 20));
          const glowStrength = config.glowIntensity * 1.2;
          const brightThreshold = 200;
          
          // Create a bloom buffer
          const bloomData = new Uint8ClampedArray(effectsData.length);
          bloomData.set(effectsData);
          
          // Sample every other pixel to reduce computation (~75% faster)
          const sampleStep = config.glowIntensity > 50 ? 1 : 2;
          
          for (let i = 0; i < effectsData.length; i += 4 * sampleStep) {
            const r = effectsData[i];
            const g = effectsData[i + 1];
            const b = effectsData[i + 2];
            const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
            
            if (brightness > brightThreshold) {
              const pixelIdx = i / 4;
              const pixelX = pixelIdx % canvas.width;
              const pixelY = Math.floor(pixelIdx / canvas.width);
              
              // Simplified halo - only cardinal and diagonal directions
              const directions = [
                [0, -glowRadius], [0, glowRadius],
                [-glowRadius, 0], [glowRadius, 0],
                [-glowRadius, -glowRadius], [glowRadius, -glowRadius],
                [-glowRadius, glowRadius], [glowRadius, glowRadius]
              ];
              
              directions.forEach(([dx, dy]) => {
                const nx = (pixelX + dx + canvas.width) % canvas.width;
                const ny = (pixelY + dy + canvas.height) % canvas.height;
                const nIdx = (ny * canvas.width + nx) * 4;
                const glowAmount = glowStrength * 0.5;
                
                bloomData[nIdx] = Math.min(255, bloomData[nIdx] + glowAmount);
                bloomData[nIdx + 1] = Math.min(255, bloomData[nIdx + 1] + glowAmount);
                bloomData[nIdx + 2] = Math.min(255, bloomData[nIdx + 2] + glowAmount);
              });
            }
          }
          
          // Apply bloom back to effects
          for (let i = 0; i < effectsData.length; i += 4) {
            effectsData[i] = bloomData[i];
            effectsData[i + 1] = bloomData[i + 1];
            effectsData[i + 2] = bloomData[i + 2];
          }
        }

        // Inversion effect
        if (config.enableInversion) {
          for (let i = 0; i < effectsData.length; i += 4) {
            effectsData[i] = 255 - effectsData[i];
            effectsData[i + 1] = 255 - effectsData[i + 1];
            effectsData[i + 2] = 255 - effectsData[i + 2];
          }
        }

        // Solarization effect (Man Ray technique)
        if (config.enableSolarization) {
          for (let i = 0; i < effectsData.length; i += 4) {
            const r = effectsData[i];
            const g = effectsData[i + 1];
            const b = effectsData[i + 2];
            const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
            if (brightness < 128) {
              effectsData[i] = 255 - r;
              effectsData[i + 1] = 255 - g;
              effectsData[i + 2] = 255 - b;
            }
          }
        }

        // Sharpening effect (fast edge enhancement)
        if (config.sharpening > 0) {
          const sharpenAmount = config.sharpening / 100;
          const tempImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const tempData = tempImageData.data;
          
          for (let i = 0; i < effectsData.length; i += 4) {
            const pixelIdx = i / 4;
            const pixelX = pixelIdx % canvas.width;
            const pixelY = Math.floor(pixelIdx / canvas.width);
            
            // Fast 4-neighbor kernel (horizontal & vertical only - 2x faster than 9-neighbor)
            const rightIdx = ((pixelY * canvas.width + ((pixelX + 1) % canvas.width)) * 4);
            const leftIdx = ((pixelY * canvas.width + ((pixelX - 1 + canvas.width) % canvas.width)) * 4);
            const downIdx = ((((pixelY + 1) % canvas.height) * canvas.width + pixelX) * 4);
            const upIdx = ((((pixelY - 1 + canvas.height) % canvas.height) * canvas.width + pixelX) * 4);
            
            const avgR = (tempData[rightIdx] + tempData[leftIdx] + tempData[downIdx] + tempData[upIdx]) / 4;
            const avgG = (tempData[rightIdx + 1] + tempData[leftIdx + 1] + tempData[downIdx + 1] + tempData[upIdx + 1]) / 4;
            const avgB = (tempData[rightIdx + 2] + tempData[leftIdx + 2] + tempData[downIdx + 2] + tempData[upIdx + 2]) / 4;
            
            effectsData[i] = Math.max(0, Math.min(255, Math.round(effectsData[i] + (effectsData[i] - avgR) * sharpenAmount * 0.5)));
            effectsData[i + 1] = Math.max(0, Math.min(255, Math.round(effectsData[i + 1] + (effectsData[i + 1] - avgG) * sharpenAmount * 0.5)));
            effectsData[i + 2] = Math.max(0, Math.min(255, Math.round(effectsData[i + 2] + (effectsData[i + 2] - avgB) * sharpenAmount * 0.5)));
          }
        }

        // Dust/Debris overlay
        if (config.enableDust && config.dustIntensity > 0) {
          const dustDensity = (config.dustIntensity / 100) * 0.05; // 0 to 5% of pixels affected
          const dustRadius = Math.max(1, Math.round((config.dustSize / 100) * 5)); // 1 to 5 pixel radius
          for (let i = 0; i < effectsData.length; i += 4) {
            const random = Math.random();
            if (random < dustDensity) {
              const pixelIdx = i / 4;
              const pixelX = pixelIdx % canvas.width;
              const pixelY = Math.floor(pixelIdx / canvas.width);
              const dustOpacity = Math.random() * 0.4;
              const dustColor = Math.random() > 0.5 ? 255 : 0; // 50/50 black or white
              
              // Apply dust to center pixel
              effectsData[i] = Math.round(effectsData[i] * (1 - dustOpacity) + dustColor * dustOpacity);
              effectsData[i + 1] = Math.round(effectsData[i + 1] * (1 - dustOpacity) + dustColor * dustOpacity);
              effectsData[i + 2] = Math.round(effectsData[i + 2] * (1 - dustOpacity) + dustColor * dustOpacity);
              
              // Apply dust to surrounding area based on dustSize
              for (let dy = -dustRadius; dy <= dustRadius; dy++) {
                for (let dx = -dustRadius; dx <= dustRadius; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  const nx = (pixelX + dx + canvas.width) % canvas.width;
                  const ny = (pixelY + dy + canvas.height) % canvas.height;
                  const nIdx = (ny * canvas.width + nx) * 4;
                  const fadedOpacity = dustOpacity * (1 - Math.sqrt(dx * dx + dy * dy) / (dustRadius * 1.5));
                  if (fadedOpacity > 0.01) {
                    effectsData[nIdx] = Math.round(effectsData[nIdx] * (1 - fadedOpacity) + dustColor * fadedOpacity);
                    effectsData[nIdx + 1] = Math.round(effectsData[nIdx + 1] * (1 - fadedOpacity) + dustColor * fadedOpacity);
                    effectsData[nIdx + 2] = Math.round(effectsData[nIdx + 2] * (1 - fadedOpacity) + dustColor * fadedOpacity);
                  }
                }
              }
            }
          }
        }

        // Scratches effect
        if (config.enableScratch) {
          const numScratches = Math.floor(Math.random() * 3) + 1;
          for (let s = 0; s < numScratches; s++) {
            const startX = Math.random() * canvas.width;
            const startY = Math.random() * canvas.height;
            const length = Math.random() * 200 + 50;
            const angle = Math.random() * Math.PI * 2;
            
            for (let step = 0; step < length; step++) {
              const x = Math.round(startX + Math.cos(angle) * step);
              const y = Math.round(startY + Math.sin(angle) * step);
              if (x >= 0 && x < canvas.width && y >= 0 && y < canvas.height) {
                const idx = (y * canvas.width + x) * 4;
                const scratchColor = 200 + Math.random() * 55;
                effectsData[idx] = Math.max(0, Math.min(255, Math.round(effectsData[idx] * 0.6 + scratchColor * 0.4)));
                effectsData[idx + 1] = Math.max(0, Math.min(255, Math.round(effectsData[idx + 1] * 0.6 + scratchColor * 0.4)));
                effectsData[idx + 2] = Math.max(0, Math.min(255, Math.round(effectsData[idx + 2] * 0.6 + scratchColor * 0.4)));
              }
            }
          }
        }

        // HSL shift
        if (config.enableHSLShift) {
          for (let i = 0; i < effectsData.length; i += 4) {
            const r = effectsData[i];
            const g = effectsData[i + 1];
            const b = effectsData[i + 2];
            
            // RGB to HSL
            const max = Math.max(r, g, b) / 255;
            const min = Math.min(r, g, b) / 255;
            const l = (max + min) / 2;
            let h = 0, s = 0;
            if (max !== min) {
              const d = max - min;
              s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
              switch (max) {
                case r / 255: h = (g / 255 - b / 255) / d + (g < b ? 6 : 0); break;
                case g / 255: h = (b / 255 - r / 255) / d + 2; break;
                case b / 255: h = (r / 255 - g / 255) / d + 4; break;
              }
              h /= 6;
            }
            
            // Apply shifts
            h = (h * 360 + config.hueShift + 360) % 360;
            s = Math.max(0, Math.min(1, s + config.saturationShift / 100));
            const lShift = Math.max(-1, Math.min(1, config.lightnessShift / 100));
            const newL = l + (lShift > 0 ? (1 - l) * lShift : l * lShift);
            
            // HSL to RGB
            const c = (1 - Math.abs(2 * newL - 1)) * s;
            const hp = h / 60;
            const x = c * (1 - Math.abs(hp % 2 - 1));
            let r2 = 0, g2 = 0, b2 = 0;
            if (hp < 1) { r2 = c; g2 = x; }
            else if (hp < 2) { r2 = x; g2 = c; }
            else if (hp < 3) { g2 = c; b2 = x; }
            else if (hp < 4) { g2 = x; b2 = c; }
            else if (hp < 5) { r2 = x; b2 = c; }
            else { r2 = c; b2 = x; }
            const m = newL - c / 2;
            effectsData[i] = Math.round((r2 + m) * 255);
            effectsData[i + 1] = Math.round((g2 + m) * 255);
            effectsData[i + 2] = Math.round((b2 + m) * 255);
          }
        }
        
        // Channel remapping
        if (config.channelRemap !== 'normal') {
          for (let i = 0; i < effectsData.length; i += 4) {
            const r = effectsData[i];
            const g = effectsData[i + 1];
            const b = effectsData[i + 2];
            let nr = r, ng = g, nb = b;
            
            switch (config.channelRemap) {
              case 'swap-rb':
                nr = b; nb = r;
                break;
              case 'swap-gr':
                ng = r; nr = g;
                break;
              case 'grayscale-lum':
                const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
                nr = lum; ng = lum; nb = lum;
                break;
              case 'grayscale-avg':
                const avg = Math.round((r + g + b) / 3);
                nr = avg; ng = avg; nb = avg;
                break;
              case 'invert-channels':
                nr = 255 - b; ng = 255 - r; nb = 255 - g;
                break;
            }
            
            effectsData[i] = nr;
            effectsData[i + 1] = ng;
            effectsData[i + 2] = nb;
          }
        }

        ctx.putImageData(effectsImageData, 0, 0);

        // Draw grid overlay if enabled
        if (config.enableGrid) {
          ctx.lineWidth = config.gridLineWidth;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";

          // Draw vertical lines with opacity control
          const verticalRgb = hexToRgb(config.gridVerticalColor);
          ctx.strokeStyle = `rgba(${verticalRgb.r}, ${verticalRgb.g}, ${verticalRgb.b}, ${config.gridOpacity})`;
          for (let x = 0; x < size; x += config.gridSpacing) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, size);
            ctx.stroke();
          }

          // Draw horizontal lines with opacity control
          const horizontalRgb = hexToRgb(config.gridHorizontalColor);
          ctx.strokeStyle = `rgba(${horizontalRgb.r}, ${horizontalRgb.g}, ${horizontalRgb.b}, ${config.gridOpacity})`;
          for (let y = 0; y < size; y += config.gridSpacing) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(size, y);
            ctx.stroke();
          }
        }

        // Track frame time for performance monitoring
        const currentTime = performance.now();
        const frameTime = currentTime - lastFrameTimeRef.current;
        lastFrameTimeRef.current = currentTime;

        // Keep last 30 frames for FPS calculation
        frameTimesRef.current.push(frameTime);
        if (frameTimesRef.current.length > 30) {
          frameTimesRef.current.shift();
        }

        // Check performance every 30 frames (~1 second at 30 FPS)
        performanceCheckRef.current++;
        if (performanceCheckRef.current >= 30 && onPerformanceWarning && frameTimesRef.current.length >= 10) {
          performanceCheckRef.current = 0;
          const avgFrameTime = frameTimesRef.current.reduce((a, b) => a + b, 0) / frameTimesRef.current.length;
          const currentFPS = 1000 / avgFrameTime;
          
          // Warn if FPS drops below 30
          const isLowPerformance = currentFPS < 30;
          onPerformanceWarning(isLowPerformance, Math.max(0, currentFPS));
        }

        // Continue animation loop only when playing (not paused) and rain is visible
        // Renders one final frame when paused or rain hidden, then stops
        if (config.mode === 'animated' && !isPaused && !hideRainRef.current) {
          animationFrameRef.current = requestAnimationFrame(animate);
        }
      };

      animate();

      return () => {
        window.removeEventListener("resize", resizeCanvas);
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
      };
    }, [config, isPaused, redrawTrigger, fastParticleShape, enableFastParticleFill, customCharacters, isAudioActive]);

    // Quadruple-click detection for light mode export
    const clicksRef = useRef<number[]>([]);
    const handleCanvasClick = (e: React.MouseEvent) => {
      const now = Date.now();
      clicksRef.current.push(now);
      clicksRef.current = clicksRef.current.filter(t => now - t < 500); // 500ms window
      
      if (clicksRef.current.length === 4) {
        // Quadruple click detected - export light mode
        canvasRef.current?.parentElement?.parentElement?.dispatchEvent(new CustomEvent('exportLightMode'));
        clicksRef.current = [];
      }
      
      onClick();
    };

    return (
      <div
        className="w-full h-full cursor-pointer"
        onClick={handleCanvasClick}
        onMouseDown={onMouseDown}
        data-testid="canvas-container"
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          data-testid="raindrop-canvas"
        />
      </div>
    );
  }
);

RaindropCanvas.displayName = "RaindropCanvas";
