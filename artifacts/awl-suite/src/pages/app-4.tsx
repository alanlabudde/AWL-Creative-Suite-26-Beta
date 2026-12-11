import { useRef, useState, useEffect, useCallback } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Home, Download, Upload, Eye, EyeOff, Sparkles, RotateCcw, Loader2, Play } from "lucide-react";

interface TraceEdgesOutputs {
  colorEdge?: ImageData;
  direction?: Float32Array;
  silhouette?: Float32Array;
  magnitude?: Float32Array;
  width: number;
  height: number;
}

export default function App4() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  
  const [showControls, setShowControls] = useState(true);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  
  const [edgeMode, setEdgeMode] = useState<"auto" | "grayscale" | "rgb">("auto");
  const [detectedMode, setDetectedMode] = useState<"grayscale" | "rgb">("rgb");
  
  const [enableSmoothingClumping, setEnableSmoothingClumping] = useState(true);
  const [smoothingClumping, setSmoothingClumping] = useState(0);
  
  const [enableValueSilhouette, setEnableValueSilhouette] = useState(true);
  const [enableSilhouetteCollapse, setEnableSilhouetteCollapse] = useState(true);
  const [silhouetteMidpoint, setSilhouetteMidpoint] = useState(0.5);
  const [silhouetteSharpness, setSilhouetteSharpness] = useState(5);
  
  const [showChromaticEdges, setShowChromaticEdges] = useState(true);
  const [showDirectionHue, setShowDirectionHue] = useState(false);
  const [showSilhouette, setShowSilhouette] = useState(false);
  const [overlaySilhouette, setOverlaySilhouette] = useState(false);
  const [showMagnitude, setShowMagnitude] = useState(false);
  const [magnitudeColor, setMagnitudeColor] = useState(false);
  const [processingStep, setProcessingStep] = useState("");
  const [processingSteps, setProcessingSteps] = useState<string[]>([]);
  const [doubleNegMode, setDoubleNegMode] = useState<"normal" | "lighten" | "darken" | "multiply">("normal");
  const [doubleNegAmount, setDoubleNegAmount] = useState(50);
  const [hasDoubleNegUndo, setHasDoubleNegUndo] = useState(false);
  const doubleNegUndoRef = useRef<ImageData | null>(null);
  
  const imageDataRef = useRef<ImageData | null>(null);
  const importedImageRef = useRef<ImageData | null>(null);
  const edgeDataRef = useRef<{
    magnitude: Float32Array;
    dirX: Float32Array;
    dirY: Float32Array;
    chromatic: Uint8ClampedArray;
    width: number;
    height: number;
  } | null>(null);
  const processTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  const DEFAULT_SIZE = 512;
  
  const loadDefaultImage = useCallback(() => {
    const canvas = originalCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    canvas.width = DEFAULT_SIZE;
    canvas.height = DEFAULT_SIZE;
    
    for (let y = 0; y < DEFAULT_SIZE; y++) {
      for (let x = 0; x < DEFAULT_SIZE; x++) {
        const nx = x / DEFAULT_SIZE;
        const ny = y / DEFAULT_SIZE;
        
        const r = Math.floor(128 + 127 * Math.sin(nx * 8 * Math.PI));
        const g = Math.floor(128 + 127 * Math.sin(ny * 6 * Math.PI + 1));
        const b = Math.floor(128 + 127 * Math.sin((nx + ny) * 4 * Math.PI + 2));
        
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    
    imageDataRef.current = ctx.getImageData(0, 0, DEFAULT_SIZE, DEFAULT_SIZE);
    importedImageRef.current = null;
    setImageLoaded(false);
    setTimeout(() => {
      setImageLoaded(true);
      setDetectedMode("rgb");
    }, 10);
  }, []);
  
  const showOriginalImage = useCallback(() => {
    const sourceData = importedImageRef.current || imageDataRef.current;
    if (!sourceData) return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    canvas.width = sourceData.width;
    canvas.height = sourceData.height;
    ctx.putImageData(sourceData, 0, 0);
    edgeDataRef.current = null;
  }, []);
  
  const resetToSource = useCallback(() => {
    if (importedImageRef.current) {
      const { width, height, data } = importedImageRef.current;
      imageDataRef.current = new ImageData(
        new Uint8ClampedArray(data),
        width,
        height
      );
      
      const canvas = originalCanvasRef.current;
      if (canvas) {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.putImageData(imageDataRef.current, 0, 0);
      }
      
      showOriginalImage();
    } else {
      loadDefaultImage();
    }
  }, [loadDefaultImage, showOriginalImage]);
  
  useEffect(() => {
    loadDefaultImage();
  }, [loadDefaultImage]);
  
  const detectGrayscale = useCallback((data: Uint8ClampedArray): boolean => {
    let chromaSum = 0;
    const samples = Math.min(data.length / 4, 1000);
    const step = Math.floor(data.length / 4 / samples);
    
    for (let i = 0; i < samples; i++) {
      const idx = i * step * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
      chromaSum += maxDiff;
    }
    
    return (chromaSum / samples) < 10;
  }, []);
  
  const computeSobelGrayscale = useCallback((data: Uint8ClampedArray, width: number, height: number) => {
    const gray = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
      const idx = i * 4;
      gray[i] = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
    }
    
    const magnitude = new Float32Array(width * height);
    const dirX = new Float32Array(width * height);
    const dirY = new Float32Array(width * height);
    const chromatic = new Uint8ClampedArray(width * height * 4);
    
    const getGray = (x: number, y: number) => {
      x = Math.max(0, Math.min(width - 1, x));
      y = Math.max(0, Math.min(height - 1, y));
      return gray[y * width + x];
    };
    
    let maxMag = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const gx = -getGray(x-1, y-1) + getGray(x+1, y-1)
                   -2*getGray(x-1, y) + 2*getGray(x+1, y)
                   -getGray(x-1, y+1) + getGray(x+1, y+1);
        
        const gy = -getGray(x-1, y-1) - 2*getGray(x, y-1) - getGray(x+1, y-1)
                   +getGray(x-1, y+1) + 2*getGray(x, y+1) + getGray(x+1, y+1);
        
        const mag = Math.sqrt(gx * gx + gy * gy);
        const idx = y * width + x;
        magnitude[idx] = mag;
        dirX[idx] = gx;
        dirY[idx] = gy;
        maxMag = Math.max(maxMag, mag);
      }
    }
    
    for (let i = 0; i < width * height; i++) {
      magnitude[i] /= maxMag || 1;
      const v = Math.floor(magnitude[i] * 255);
      chromatic[i * 4] = v;
      chromatic[i * 4 + 1] = v;
      chromatic[i * 4 + 2] = v;
      chromatic[i * 4 + 3] = 255;
    }
    
    return { magnitude, dirX, dirY, chromatic, width, height };
  }, []);
  
  const computeSobelRGBVector = useCallback((data: Uint8ClampedArray, width: number, height: number) => {
    const magnitude = new Float32Array(width * height);
    const dirX = new Float32Array(width * height);
    const dirY = new Float32Array(width * height);
    const chromatic = new Uint8ClampedArray(width * height * 4);
    
    const getPixel = (x: number, y: number, c: number) => {
      x = Math.max(0, Math.min(width - 1, x));
      y = Math.max(0, Math.min(height - 1, y));
      return data[(y * width + x) * 4 + c] / 255;
    };
    
    let maxMag = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let totalMagSq = 0;
        let totalGxR = 0, totalGyR = 0;
        let totalGxG = 0, totalGyG = 0;
        let totalGxB = 0, totalGyB = 0;
        
        for (let c = 0; c < 3; c++) {
          const gx = -getPixel(x-1, y-1, c) + getPixel(x+1, y-1, c)
                     -2*getPixel(x-1, y, c) + 2*getPixel(x+1, y, c)
                     -getPixel(x-1, y+1, c) + getPixel(x+1, y+1, c);
          
          const gy = -getPixel(x-1, y-1, c) - 2*getPixel(x, y-1, c) - getPixel(x+1, y-1, c)
                     +getPixel(x-1, y+1, c) + 2*getPixel(x, y+1, c) + getPixel(x+1, y+1, c);
          
          totalMagSq += gx * gx + gy * gy;
          
          if (c === 0) { totalGxR = gx; totalGyR = gy; }
          else if (c === 1) { totalGxG = gx; totalGyG = gy; }
          else { totalGxB = gx; totalGyB = gy; }
        }
        
        const mag = Math.sqrt(totalMagSq);
        const idx = y * width + x;
        magnitude[idx] = mag;
        
        const avgGx = (totalGxR + totalGxG + totalGxB) / 3;
        const avgGy = (totalGyR + totalGyG + totalGyB) / 3;
        dirX[idx] = avgGx;
        dirY[idx] = avgGy;
        
        chromatic[idx * 4] = Math.floor(Math.min(1, Math.abs(totalGxR) + Math.abs(totalGyR)) * 255);
        chromatic[idx * 4 + 1] = Math.floor(Math.min(1, Math.abs(totalGxG) + Math.abs(totalGyG)) * 255);
        chromatic[idx * 4 + 2] = Math.floor(Math.min(1, Math.abs(totalGxB) + Math.abs(totalGyB)) * 255);
        chromatic[idx * 4 + 3] = 255;
        
        maxMag = Math.max(maxMag, mag);
      }
    }
    
    for (let i = 0; i < width * height; i++) {
      magnitude[i] /= maxMag || 1;
    }
    
    return { magnitude, dirX, dirY, chromatic, width, height };
  }, []);
  
  const applySmoothingClumping = useCallback((
    magnitude: Float32Array,
    dirX: Float32Array,
    dirY: Float32Array,
    width: number,
    height: number,
    amount: number,
    onProgress?: (step: string) => void
  ) => {
    if (amount === 0) return { magnitude: new Float32Array(magnitude), dirX: new Float32Array(dirX), dirY: new Float32Array(dirY) };
    
    let currentMag = new Float32Array(magnitude);
    let currentDirX = new Float32Array(dirX);
    let currentDirY = new Float32Array(dirY);
    
    const MAX_RADIUS = 6;
    const strength = Math.abs(amount);
    const passes = Math.max(1, Math.ceil(strength));
    const perPassStrength = strength / passes;
    
    if (amount < 0) {
      for (let pass = 0; pass < passes; pass++) {
        onProgress?.(`Smoothing pass ${pass + 1}/${passes}...`);
        const radius = Math.min(MAX_RADIUS, Math.ceil(1 + perPassStrength * 4));
        
        const dilated = new Float32Array(width * height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            let maxVal = 0;
            for (let ky = -radius; ky <= radius; ky++) {
              for (let kx = -radius; kx <= radius; kx++) {
                if (kx * kx + ky * ky <= radius * radius) {
                  const nx = Math.max(0, Math.min(width - 1, x + kx));
                  const ny = Math.max(0, Math.min(height - 1, y + ky));
                  maxVal = Math.max(maxVal, currentMag[ny * width + nx]);
                }
              }
            }
            dilated[y * width + x] = maxVal;
          }
        }
        currentMag = dilated;
      }
      
      const levels = Math.max(2, Math.floor(4 + strength * 4));
      const newMag = new Float32Array(width * height);
      const newDirX = new Float32Array(width * height);
      const newDirY = new Float32Array(width * height);
      for (let i = 0; i < width * height; i++) {
        const v = currentMag[i];
        newMag[i] = Math.floor(v * levels) / levels;
        const blend = Math.min(1, perPassStrength);
        newDirX[i] = dirX[i] * (1 - blend * 0.5);
        newDirY[i] = dirY[i] * (1 - blend * 0.5);
      }
      return { magnitude: newMag, dirX: newDirX, dirY: newDirY };
    } else {
      for (let pass = 0; pass < passes; pass++) {
        onProgress?.(`Clumping pass ${pass + 1}/${passes}...`);
        const radius = Math.min(MAX_RADIUS, Math.ceil(1 + perPassStrength * 3));
        
        const eroded = new Float32Array(width * height);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            let minVal = 1;
            for (let ky = -radius; ky <= radius; ky++) {
              for (let kx = -radius; kx <= radius; kx++) {
                if (kx * kx + ky * ky <= radius * radius) {
                  const nx = Math.max(0, Math.min(width - 1, x + kx));
                  const ny = Math.max(0, Math.min(height - 1, y + ky));
                  minVal = Math.min(minVal, currentMag[ny * width + nx]);
                }
              }
            }
            eroded[y * width + x] = minVal;
          }
        }
        
        const threshold = 0.05 + perPassStrength * 0.15;
        const gamma = 0.5 + (1 - perPassStrength) * 0.5;
        const newMag = new Float32Array(width * height);
        const newDirX = new Float32Array(width * height);
        const newDirY = new Float32Array(width * height);
        
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            const diff = currentMag[idx] - eroded[idx];
            
            if (diff > threshold) {
              newMag[idx] = Math.min(1, Math.pow(currentMag[idx], gamma) * (1 + perPassStrength * 0.5));
            } else {
              newMag[idx] = currentMag[idx] * (1 - perPassStrength * 0.5);
            }
            
            let maxMag = 0;
            let domDirX = 0, domDirY = 0;
            for (let ky = -radius; ky <= radius; ky++) {
              for (let kx = -radius; kx <= radius; kx++) {
                const nx = Math.max(0, Math.min(width - 1, x + kx));
                const ny = Math.max(0, Math.min(height - 1, y + ky));
                const nidx = ny * width + nx;
                if (currentMag[nidx] > maxMag) {
                  maxMag = currentMag[nidx];
                  domDirX = currentDirX[nidx];
                  domDirY = currentDirY[nidx];
                }
              }
            }
            const t = perPassStrength;
            newDirX[idx] = currentDirX[idx] * (1 - t) + domDirX * t;
            newDirY[idx] = currentDirY[idx] * (1 - t) + domDirY * t;
          }
        }
        currentMag = newMag;
        currentDirX = newDirX;
        currentDirY = newDirY;
      }
      return { magnitude: currentMag, dirX: currentDirX, dirY: currentDirY };
    }
  }, []);
  
  const computeSilhouette = useCallback((
    magnitude: Float32Array,
    midpoint: number,
    sharpness: number
  ): Float32Array => {
    const result = new Float32Array(magnitude.length);
    for (let i = 0; i < magnitude.length; i++) {
      result[i] = 1.0 / (1.0 + Math.exp(-sharpness * (magnitude[i] - midpoint)));
    }
    return result;
  }, []);
  
  const hsvToRgb = useCallback((h: number, s: number, v: number): [number, number, number] => {
    const c = v * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    
    return [Math.floor((r + m) * 255), Math.floor((g + m) * 255), Math.floor((b + m) * 255)];
  }, []);
  
  const renderDirectionHueEdges = useCallback((
    dirX: Float32Array,
    dirY: Float32Array,
    magnitude: Float32Array,
    width: number,
    height: number
  ): Uint8ClampedArray => {
    const result = new Uint8ClampedArray(width * height * 4);
    
    for (let i = 0; i < width * height; i++) {
      const angle = Math.atan2(dirY[i], dirX[i]);
      const hue = ((angle + Math.PI) / (2 * Math.PI)) * 360;
      const [r, g, b] = hsvToRgb(hue, 1, magnitude[i]);
      result[i * 4] = r;
      result[i * 4 + 1] = g;
      result[i * 4 + 2] = b;
      result[i * 4 + 3] = 255;
    }
    
    return result;
  }, [hsvToRgb]);
  
  const processImageRef = useRef<() => void>(() => {});
  
  const renderOutput = useCallback(() => {
    const canvas = canvasRef.current;
    const edges = edgeDataRef.current;
    if (!canvas || !edges) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const { width, height, magnitude, dirX, dirY, chromatic } = edges;
    canvas.width = width;
    canvas.height = height;
    
    let silhouetteData: Float32Array | null = null;
    if (enableSilhouetteCollapse && enableValueSilhouette) {
      silhouetteData = computeSilhouette(magnitude, silhouetteMidpoint, silhouetteSharpness);
    }
    
    let outputData: Uint8ClampedArray;
    
    if (showMagnitude) {
      outputData = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const v = magnitude[i];
        if (magnitudeColor) {
          const hue = v * 270;
          const s = 1, l = v * 0.5;
          const c = (1 - Math.abs(2 * l - 1)) * s;
          const x = c * (1 - Math.abs((hue / 60) % 2 - 1));
          const m = l - c / 2;
          let r = 0, g = 0, b = 0;
          if (hue < 60) { r = c; g = x; }
          else if (hue < 120) { r = x; g = c; }
          else if (hue < 180) { g = c; b = x; }
          else if (hue < 240) { g = x; b = c; }
          else { r = x; b = c; }
          outputData[i * 4] = Math.floor((r + m) * 255);
          outputData[i * 4 + 1] = Math.floor((g + m) * 255);
          outputData[i * 4 + 2] = Math.floor((b + m) * 255);
        } else {
          const gray = Math.floor(v * 255);
          outputData[i * 4] = gray;
          outputData[i * 4 + 1] = gray;
          outputData[i * 4 + 2] = gray;
        }
        outputData[i * 4 + 3] = 255;
      }
    } else if (showDirectionHue) {
      outputData = renderDirectionHueEdges(dirX, dirY, magnitude, width, height);
    } else if (showSilhouette && silhouetteData) {
      outputData = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const v = Math.floor(silhouetteData[i] * 255);
        outputData[i * 4] = v;
        outputData[i * 4 + 1] = v;
        outputData[i * 4 + 2] = v;
        outputData[i * 4 + 3] = 255;
      }
    } else {
      outputData = new Uint8ClampedArray(chromatic);
    }
    
    if (overlaySilhouette && silhouetteData && !showSilhouette) {
      for (let i = 0; i < width * height; i++) {
        const s = silhouetteData[i];
        outputData[i * 4] = Math.floor(outputData[i * 4] * s);
        outputData[i * 4 + 1] = Math.floor(outputData[i * 4 + 1] * s);
        outputData[i * 4 + 2] = Math.floor(outputData[i * 4 + 2] * s);
      }
    }
    
    const imageData = new ImageData(outputData, width, height);
    ctx.putImageData(imageData, 0, 0);
  }, [showMagnitude, magnitudeColor, showDirectionHue, showSilhouette, showChromaticEdges, 
      overlaySilhouette, enableSilhouetteCollapse, enableValueSilhouette,
      silhouetteMidpoint, silhouetteSharpness, computeSilhouette, renderDirectionHueEdges]);
  
  const processImage = useCallback(() => {
    if (!imageDataRef.current) return;
    setIsProcessing(true);
    setProcessingSteps([]);
    setProcessingStep("Initializing...");
    
    const addStep = (step: string) => {
      setProcessingStep(step);
      setProcessingSteps(prev => [...prev, step]);
    };
    
    setTimeout(() => {
      addStep("Loading image data...");
      const { data, width, height } = imageDataRef.current!;
      
      setTimeout(() => {
        addStep("Detecting color mode...");
        const useGrayscale = edgeMode === "grayscale" || 
          (edgeMode === "auto" && detectGrayscale(data));
        setDetectedMode(useGrayscale ? "grayscale" : "rgb");
        
        setTimeout(() => {
          addStep(useGrayscale ? "Computing Sobel (Grayscale)..." : "Computing Sobel (RGB Vector)...");
          let edges = useGrayscale 
            ? computeSobelGrayscale(data, width, height)
            : computeSobelRGBVector(data, width, height);
          
          const finishProcessing = () => {
            addStep("Rendering output...");
            setTimeout(() => {
              edgeDataRef.current = edges;
              renderOutput();
              addStep("Complete!");
              setTimeout(() => {
                setIsProcessing(false);
                setProcessingStep("");
              }, 300);
            }, 50);
          };
          
          if (enableSmoothingClumping && smoothingClumping !== 0) {
            setTimeout(() => {
              const isSmoothing = smoothingClumping < 0;
              addStep(isSmoothing 
                ? `Applying smoothing (${Math.abs(smoothingClumping).toFixed(1)}x dilation + posterization)...`
                : `Applying clumping (${smoothingClumping.toFixed(1)}x erosion + thresholding)...`);
              
              setTimeout(() => {
                const processed = applySmoothingClumping(
                  edges.magnitude, edges.dirX, edges.dirY,
                  width, height, smoothingClumping
                );
                edges = { ...edges, ...processed };
                finishProcessing();
              }, 50);
            }, 50);
          } else {
            finishProcessing();
          }
        }, 50);
      }, 50);
    }, 50);
  }, [edgeMode, detectGrayscale, computeSobelGrayscale, computeSobelRGBVector, 
      applySmoothingClumping, enableSmoothingClumping, smoothingClumping, renderOutput]);
  
  processImageRef.current = processImage;
  
  const reprocessImage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const currentOutput = ctx.getImageData(0, 0, canvas.width, canvas.height);
    imageDataRef.current = currentOutput;
    
    setIsProcessing(true);
    setProcessingSteps([]);
    setProcessingStep("Re-processing current output...");
    
    const addStep = (step: string) => {
      setProcessingStep(step);
      setProcessingSteps(prev => [...prev, step]);
    };
    
    setTimeout(() => {
      addStep("Capturing current canvas...");
      const { data, width, height } = currentOutput;
      
      setTimeout(() => {
        addStep("Computing edges on transformed image...");
        const useGrayscale = edgeMode === "grayscale" || 
          (edgeMode === "auto" && detectGrayscale(data));
        
        let edges = useGrayscale 
          ? computeSobelGrayscale(data, width, height)
          : computeSobelRGBVector(data, width, height);
        
        const finishReprocess = () => {
          addStep("Rendering re-processed output...");
          setTimeout(() => {
            edgeDataRef.current = edges;
            renderOutput();
            addStep("Re-process complete!");
            setTimeout(() => {
              setIsProcessing(false);
              setProcessingStep("");
            }, 300);
          }, 50);
        };
        
        if (enableSmoothingClumping && smoothingClumping !== 0) {
          setTimeout(() => {
            addStep(`Applying ${smoothingClumping < 0 ? 'smoothing' : 'clumping'} to re-processed edges...`);
            setTimeout(() => {
              const processed = applySmoothingClumping(
                edges.magnitude, edges.dirX, edges.dirY,
                width, height, smoothingClumping,
                addStep
              );
              edges = { ...edges, ...processed };
              finishReprocess();
            }, 50);
          }, 50);
        } else {
          finishReprocess();
        }
      }, 50);
    }, 50);
  }, [edgeMode, detectGrayscale, computeSobelGrayscale, computeSobelRGBVector, 
      applySmoothingClumping, enableSmoothingClumping, smoothingClumping, renderOutput]);
  
  const invertImage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];       // R
      data[i + 1] = 255 - data[i + 1]; // G
      data[i + 2] = 255 - data[i + 2]; // B
      // Alpha unchanged
    }
    
    ctx.putImageData(imageData, 0, 0);
  }, []);
  
  const applyDoubleNeg = useCallback(() => {
    const canvas = canvasRef.current;
    const originalCanvas = originalCanvasRef.current;
    if (!canvas || !originalCanvas) return;
    
    const ctx = canvas.getContext("2d");
    const origCtx = originalCanvas.getContext("2d");
    if (!ctx || !origCtx) return;
    
    // Store current state for undo (just one level)
    const beforeData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    doubleNegUndoRef.current = new ImageData(
      new Uint8ClampedArray(beforeData.data),
      beforeData.width,
      beforeData.height
    );
    setHasDoubleNegUndo(true);
    
    const currentData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const originalData = origCtx.getImageData(0, 0, originalCanvas.width, originalCanvas.height);
    
    // Scale original to match current canvas size if needed
    let origPixels: Uint8ClampedArray;
    let origWidth = originalCanvas.width;
    let origHeight = originalCanvas.height;
    
    if (origWidth !== canvas.width || origHeight !== canvas.height) {
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) return;
      tempCtx.drawImage(originalCanvas, 0, 0, canvas.width, canvas.height);
      const scaled = tempCtx.getImageData(0, 0, canvas.width, canvas.height);
      origPixels = scaled.data;
    } else {
      origPixels = originalData.data;
    }
    
    const currPixels = currentData.data;
    const result = new Uint8ClampedArray(currPixels.length);
    const t = doubleNegAmount / 100;
    
    for (let i = 0; i < currPixels.length; i += 4) {
      const oR = origPixels[i], oG = origPixels[i + 1], oB = origPixels[i + 2];
      const cR = currPixels[i], cG = currPixels[i + 1], cB = currPixels[i + 2];
      
      let bR: number, bG: number, bB: number;
      
      switch (doubleNegMode) {
        case "lighten":
          bR = Math.max(oR, cR);
          bG = Math.max(oG, cG);
          bB = Math.max(oB, cB);
          break;
        case "darken":
          bR = Math.min(oR, cR);
          bG = Math.min(oG, cG);
          bB = Math.min(oB, cB);
          break;
        case "multiply":
          bR = (oR * cR) / 255;
          bG = (oG * cG) / 255;
          bB = (oB * cB) / 255;
          break;
        case "normal":
        default:
          bR = oR * t + cR * (1 - t);
          bG = oG * t + cG * (1 - t);
          bB = oB * t + cB * (1 - t);
          break;
      }
      
      // For non-normal modes, also apply amount blend
      if (doubleNegMode !== "normal") {
        bR = bR * t + cR * (1 - t);
        bG = bG * t + cG * (1 - t);
        bB = bB * t + cB * (1 - t);
      }
      
      result[i] = Math.round(bR);
      result[i + 1] = Math.round(bG);
      result[i + 2] = Math.round(bB);
      result[i + 3] = currPixels[i + 3];
    }
    
    const resultData = new ImageData(result, canvas.width, canvas.height);
    ctx.putImageData(resultData, 0, 0);
  }, [doubleNegMode, doubleNegAmount]);
  
  const undoDoubleNeg = useCallback(() => {
    if (!doubleNegUndoRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    ctx.putImageData(doubleNegUndoRef.current, 0, 0);
    doubleNegUndoRef.current = null;
    setHasDoubleNegUndo(false);
  }, []);
  
  useEffect(() => {
    if (imageLoaded) {
      processImageRef.current();
    }
  }, [imageLoaded]);
  
  
  useEffect(() => {
    if (edgeDataRef.current) {
      renderOutput();
    }
  }, [renderOutput]);
  
  const handleImageImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = originalCanvasRef.current;
        if (!canvas) return;
        
        const maxSize = 1024;
        let width = img.width;
        let height = img.height;
        if (width > maxSize || height > maxSize) {
          const scale = maxSize / Math.max(width, height);
          width = Math.floor(width * scale);
          height = Math.floor(height * scale);
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        
        ctx.drawImage(img, 0, 0, width, height);
        const importedData = ctx.getImageData(0, 0, width, height);
        imageDataRef.current = importedData;
        importedImageRef.current = new ImageData(
          new Uint8ClampedArray(importedData.data),
          width,
          height
        );
        
        const isGray = detectGrayscale(importedData.data);
        setDetectedMode(isGray ? "grayscale" : "rgb");
        setImageLoaded(false);
        setTimeout(() => setImageLoaded(true), 10);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }, [detectGrayscale]);
  
  const applyNoiseFilter = useCallback(() => {
    if (!imageDataRef.current) return;
    
    const { data, width, height } = imageDataRef.current;
    const newData = new Uint8ClampedArray(data);
    
    for (let i = 0; i < newData.length; i += 4) {
      if (Math.random() < 0.1) {
        const noise = (Math.random() - 0.5) * 50;
        newData[i] = Math.max(0, Math.min(255, newData[i] + noise));
        newData[i + 1] = Math.max(0, Math.min(255, newData[i + 1] + noise));
        newData[i + 2] = Math.max(0, Math.min(255, newData[i + 2] + noise));
      }
    }
    
    imageDataRef.current = new ImageData(newData, width, height);
    
    const canvas = originalCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.putImageData(imageDataRef.current, 0, 0);
      }
    }
    
    processImage();
  }, [processImage]);
  
  const exportTexture = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const fileName = `trace_edges_${canvas.width}x${canvas.height}.png`;
    
    await saveCanvasAs(canvas, "Trace Edges Deluxe", fileName, "image/png");
  }, []);
  
  const getTraceEdgesOutputs = useCallback((options: {
    colorEdge?: boolean;
    direction?: boolean;
    silhouette?: boolean;
    magnitude?: boolean;
  }): TraceEdgesOutputs | null => {
    const edges = edgeDataRef.current;
    if (!edges) return null;
    
    const { width, height, magnitude, dirX, dirY, chromatic } = edges;
    const result: TraceEdgesOutputs = { width, height };
    
    if (options.colorEdge) {
      result.colorEdge = new ImageData(new Uint8ClampedArray(chromatic), width, height);
    }
    
    if (options.direction) {
      const dirData = new Float32Array(width * height * 3);
      for (let i = 0; i < width * height; i++) {
        dirData[i * 3] = dirX[i];
        dirData[i * 3 + 1] = dirY[i];
        dirData[i * 3 + 2] = magnitude[i];
      }
      result.direction = dirData;
    }
    
    if (options.silhouette) {
      result.silhouette = computeSilhouette(magnitude, silhouetteMidpoint, silhouetteSharpness);
    }
    
    if (options.magnitude) {
      result.magnitude = new Float32Array(magnitude);
    }
    
    return result;
  }, [silhouetteMidpoint, silhouetteSharpness, computeSilhouette]);
  
  (window as any).getTraceEdgesOutputs = getTraceEdgesOutputs;

  return (
    <div className="h-screen w-screen bg-slate-950 overflow-hidden flex flex-col">
      <canvas ref={originalCanvasRef} className="hidden" />
      
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleImageImport}
        className="hidden"
        data-testid="input-image-import"
      />
      
      <div className="flex-1 flex items-center justify-center p-4 relative">
        <canvas 
          ref={canvasRef} 
          className="max-w-full max-h-full object-contain border border-slate-700 rounded"
          data-testid="canvas-output"
        />
        <Dialog open={isProcessing} modal>
          <DialogContent className="bg-slate-900 border-slate-700 text-white max-w-md" aria-describedby="processing-desc">
            <div className="flex flex-col items-center gap-4 p-4" id="processing-desc">
              <div className="flex items-center gap-3">
                <Loader2 className="w-8 h-8 text-orange-500 animate-spin" />
                <span className="text-lg font-medium text-orange-400">Processing...</span>
              </div>
              <div className="w-full bg-slate-800 rounded p-3 font-mono text-xs max-h-48 overflow-y-auto">
                {processingSteps.map((step, i) => (
                  <div key={i} className={`py-0.5 ${i === processingSteps.length - 1 ? 'text-cyan-400' : 'text-slate-500'}`}>
                    {step === "Complete!" ? "Complete!" : `> ${step}`}
                  </div>
                ))}
                {processingStep && processingStep !== "Complete!" && (
                  <div className="py-0.5 text-orange-400 animate-pulse">
                    {">"} {processingStep}
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-400">Dialog closes when complete</p>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      
      <Button
        size="icon"
        variant="ghost"
        className="fixed top-2 right-2 z-20 text-white hover:bg-white/20"
        onClick={() => setShowControls(!showControls)}
        data-testid="button-toggle-controls"
      >
        {showControls ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </Button>

      {showControls && (
        <div 
          className="fixed top-2 left-2 p-4 rounded-lg z-10 overflow-y-auto text-sm"
          style={{ 
            backgroundColor: "rgba(0,0,0,0.85)", 
            maxWidth: 340, 
            maxHeight: "90vh",
            color: "#eee"
          }}
        >
          <h2 className="text-lg font-bold text-cyan-400 mb-3">Trace Edges Deluxe</h2>
          
          <div className="flex gap-2 mb-4 flex-wrap">
            <Link href="/">
              <Button size="sm" variant="outline" className="text-xs" data-testid="button-home">
                <Home className="w-4 h-4 mr-1" /> Home
              </Button>
            </Link>
            <Button size="sm" variant="outline" className="text-xs" onClick={exportTexture} data-testid="button-export">
              <Download className="w-4 h-4 mr-1" /> Export
            </Button>
          </div>
          
          <div className="flex gap-2 mb-4 flex-wrap">
            <Button 
              size="sm" 
              variant="secondary" 
              onClick={() => imageInputRef.current?.click()}
              className="text-xs"
              data-testid="button-import-image"
            >
              <Upload className="w-4 h-4 mr-1" /> Import Image
            </Button>
            <Button 
              size="sm" 
              variant="secondary" 
              onClick={applyNoiseFilter}
              className="bg-orange-600 hover:bg-orange-700 text-white text-xs"
              data-testid="button-noise-once"
            >
              <Sparkles className="w-4 h-4 mr-1" /> Noise Once
            </Button>
            <Button 
              size="sm" 
              variant="outline" 
              onClick={resetToSource}
              className="text-xs"
              data-testid="button-reset-image"
            >
              <RotateCcw className="w-4 h-4 mr-1" /> Reset
            </Button>
            <Button 
              size="sm" 
              variant="default"
              onClick={() => processImageRef.current()}
              className={`text-xs ${isProcessing ? 'bg-orange-500 hover:bg-orange-600 animate-pulse' : 'bg-cyan-600 hover:bg-cyan-700'}`}
              data-testid="button-process"
              disabled={isProcessing}
            >
              {isProcessing ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Play className="w-4 h-4 mr-1" />}
              {isProcessing ? 'Processing...' : 'Process'}
            </Button>
            <Button 
              size="sm" 
              variant="default"
              onClick={reprocessImage}
              className={`text-xs ${isProcessing ? 'bg-orange-500 hover:bg-orange-600 animate-pulse' : 'bg-purple-600 hover:bg-purple-700'}`}
              data-testid="button-reprocess"
              disabled={isProcessing}
            >
              {isProcessing ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Play className="w-4 h-4 mr-1" />}
              Re-process
            </Button>
            <Button 
              size="sm" 
              variant="default"
              onClick={invertImage}
              className="text-xs bg-amber-600 hover:bg-amber-700"
              data-testid="button-invert"
              disabled={isProcessing}
            >
              Invert
            </Button>
          </div>

          <div className="border-t border-slate-700 pt-3 mb-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-slate-400 font-medium">Double Neg (Blend with Original)</p>
              <div className="flex gap-1">
                <Button 
                  size="sm" 
                  variant="default"
                  onClick={applyDoubleNeg}
                  className="text-xs bg-pink-600 hover:bg-pink-700"
                  data-testid="button-double-neg"
                  disabled={isProcessing}
                >
                  Apply
                </Button>
                <Button 
                  size="sm" 
                  variant="outline"
                  onClick={undoDoubleNeg}
                  className="text-xs"
                  data-testid="button-undo-double-neg"
                  disabled={isProcessing || !hasDoubleNegUndo}
                >
                  Undo Limited
                </Button>
              </div>
            </div>
            <div className="flex gap-2 flex-wrap mb-2">
              {(["normal", "lighten", "darken", "multiply"] as const).map(mode => (
                <label key={mode} className="flex items-center gap-1 text-xs cursor-pointer">
                  <input 
                    type="radio" 
                    checked={doubleNegMode === mode} 
                    onChange={() => setDoubleNegMode(mode)}
                    data-testid={`radio-blend-${mode}`}
                  />
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 w-20">Original:</span>
              <input 
                type="range" 
                min="0" 
                max="100" 
                value={doubleNegAmount} 
                onChange={(e) => setDoubleNegAmount(Number(e.target.value))}
                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                data-testid="slider-double-neg-amount"
              />
              <span className="text-xs text-slate-300 w-10 text-right">{doubleNegAmount}%</span>
            </div>
          </div>

          <div className="border-t border-slate-700 pt-3 mb-3">
            <p className="text-xs text-slate-400 mb-2 font-medium">Edge Detection Mode</p>
            <div className="flex gap-2 flex-wrap">
              <label className="flex items-center gap-1 text-xs cursor-pointer">
                <input 
                  type="radio" 
                  checked={edgeMode === "auto"} 
                  onChange={() => setEdgeMode("auto")}
                  data-testid="radio-edge-auto"
                />
                Auto {edgeMode === "auto" && `(${detectedMode})`}
              </label>
              <label className="flex items-center gap-1 text-xs cursor-pointer">
                <input 
                  type="radio" 
                  checked={edgeMode === "grayscale"} 
                  onChange={() => setEdgeMode("grayscale")}
                  data-testid="radio-edge-grayscale"
                />
                Grayscale
              </label>
              <label className="flex items-center gap-1 text-xs cursor-pointer">
                <input 
                  type="radio" 
                  checked={edgeMode === "rgb"} 
                  onChange={() => setEdgeMode("rgb")}
                  data-testid="radio-edge-rgb"
                />
                RGB-Vector
              </label>
            </div>
          </div>

          <div className="border-t border-slate-700 pt-3 mb-3">
            <p className="text-xs text-slate-400 mb-2 font-medium">Processing Toggles</p>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={enableSmoothingClumping} 
                  onChange={(e) => setEnableSmoothingClumping(e.target.checked)}
                  data-testid="checkbox-smoothing-clumping"
                />
                Enable Smoothing/Clumping
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={enableValueSilhouette} 
                  onChange={(e) => setEnableValueSilhouette(e.target.checked)}
                  data-testid="checkbox-value-silhouette"
                />
                Enable Value-Based Silhouette Logic
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={enableSilhouetteCollapse} 
                  onChange={(e) => setEnableSilhouetteCollapse(e.target.checked)}
                  data-testid="checkbox-silhouette-collapse"
                />
                Enable Silhouette Collapse
              </label>
            </div>
          </div>

          <div className="border-t border-slate-700 pt-3 mb-3">
            <p className="text-xs text-slate-400 mb-2 font-medium">Visualization Toggles</p>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={showChromaticEdges} 
                  onChange={(e) => { setShowChromaticEdges(e.target.checked); if (e.target.checked) { setShowDirectionHue(false); setShowMagnitude(false); setShowSilhouette(false); }}}
                  data-testid="checkbox-chromatic-edges"
                />
                Show Chromatic Gradient Edges
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={showDirectionHue} 
                  onChange={(e) => { setShowDirectionHue(e.target.checked); if (e.target.checked) { setShowChromaticEdges(false); setShowMagnitude(false); setShowSilhouette(false); }}}
                  data-testid="checkbox-direction-hue"
                />
                Show Direction-Hue Edges
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={showSilhouette} 
                  onChange={(e) => { setShowSilhouette(e.target.checked); if (e.target.checked) { setShowChromaticEdges(false); setShowDirectionHue(false); setShowMagnitude(false); }}}
                  data-testid="checkbox-show-silhouette"
                />
                Show Silhouette
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={overlaySilhouette} 
                  onChange={(e) => setOverlaySilhouette(e.target.checked)}
                  data-testid="checkbox-overlay-silhouette"
                />
                Overlay Silhouette on Color Edges
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={showMagnitude} 
                  onChange={(e) => { setShowMagnitude(e.target.checked); if (e.target.checked) { setShowChromaticEdges(false); setShowDirectionHue(false); setShowSilhouette(false); }}}
                  data-testid="checkbox-show-magnitude"
                />
                Show Magnitude
              </label>
              {showMagnitude && (
                <label className="flex items-center gap-2 text-xs cursor-pointer ml-4">
                  <input 
                    type="checkbox" 
                    checked={magnitudeColor} 
                    onChange={(e) => setMagnitudeColor(e.target.checked)}
                    data-testid="checkbox-magnitude-color"
                  />
                  Color Mode
                </label>
              )}
            </div>
          </div>

          <div className="border-t border-slate-700 pt-3 mb-3">
            <p className="text-xs text-slate-400 mb-2 font-medium">Sliders</p>
            
            <div className="mb-3">
              <div className="flex justify-between text-xs mb-1">
                <span>Smoothing / Clumping</span>
                <input
                  type="number"
                  value={smoothingClumping}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val)) setSmoothingClumping(val);
                  }}
                  step={0.1}
                  className="w-16 bg-slate-800 border border-slate-600 rounded px-1 py-0.5 text-xs font-mono text-right"
                  disabled={!enableSmoothingClumping}
                  data-testid="input-smoothing-clumping"
                />
              </div>
              <Slider
                value={[Math.max(-1, smoothingClumping)]}
                onValueChange={(v) => setSmoothingClumping(v[0])}
                min={-1}
                max={1}
                step={0.05}
                disabled={!enableSmoothingClumping}
                className={!enableSmoothingClumping ? "opacity-50" : ""}
                data-testid="slider-smoothing-clumping"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                {smoothingClumping < 0 ? `${Math.abs(smoothingClumping * 100).toFixed(0)}% smoothing (text box: -5 max)` : 
                 smoothingClumping > 0 ? `${(smoothingClumping * 100).toFixed(0)}% clumping` : "Neutral"}
              </p>
            </div>
            
            <div className="mb-3">
              <div className="flex justify-between text-xs mb-1">
                <span>Silhouette Midpoint</span>
                <span className="font-mono">{silhouetteMidpoint.toFixed(2)}</span>
              </div>
              <Slider
                value={[silhouetteMidpoint]}
                onValueChange={(v) => setSilhouetteMidpoint(v[0])}
                min={0}
                max={1}
                step={0.01}
                disabled={!enableSilhouetteCollapse}
                className={!enableSilhouetteCollapse ? "opacity-50" : ""}
                data-testid="slider-silhouette-midpoint"
              />
            </div>
            
            <div className="mb-3">
              <div className="flex justify-between text-xs mb-1">
                <span>Silhouette Sharpness</span>
                <span className="font-mono">{silhouetteSharpness.toFixed(1)}</span>
              </div>
              <Slider
                value={[silhouetteSharpness]}
                onValueChange={(v) => setSilhouetteSharpness(v[0])}
                min={0.1}
                max={10}
                step={0.1}
                disabled={!enableSilhouetteCollapse}
                className={!enableSilhouetteCollapse ? "opacity-50" : ""}
                data-testid="slider-silhouette-sharpness"
              />
            </div>
          </div>

          {isProcessing && (
            <div className="text-xs text-yellow-400 animate-pulse">Processing...</div>
          )}
        </div>
      )}
    </div>
  );
}
