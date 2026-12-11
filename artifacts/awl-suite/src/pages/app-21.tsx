import { useRef, useState, useEffect, useCallback } from "react";
import { drawWatermark } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Home, Video, Square, Upload, RefreshCw, ChevronUp, ChevronDown, Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { Slider } from "@/components/ui/slider";

const LOOP_DURATION = 7.0;
const TILE_SIZE = 400;

export default function App21() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [tileReady, setTileReady] = useState(false);
  const [tilingPreview, setTilingPreview] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  
  const [waveSize, setWaveSize] = useState(0.09);
  const [speed, setSpeed] = useState(1);
  const [variation, setVariation] = useState(0.6);
  const [amplitude, setAmplitude] = useState(22);
  const [choppiness, setChoppiness] = useState(0.3);
  const [direction, setDirection] = useState(45);
  const [colorMode, setColorMode] = useState<"none" | "deepwater" | "sunset" | "neon">("none");
  
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [status, setStatus] = useState("");
  const [videoReady, setVideoReady] = useState<File | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [imageReady, setImageReady] = useState<File | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number>(0);
  const recordingStartRef = useRef<number>(0);
  const isFrozenRef = useRef(false);
  const frozenTimeRef = useRef<number>(0);
  
  useEffect(() => {
    const tileCanvas = document.createElement("canvas");
    tileCanvas.width = TILE_SIZE;
    tileCanvas.height = TILE_SIZE;
    tileCanvasRef.current = tileCanvas;
    
    const ctx = tileCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#1a1a2e";
      ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      for (let i = 0; i < 20; i++) {
        ctx.fillStyle = `hsl(${Math.random() * 360}, 60%, 50%)`;
        ctx.fillRect(
          Math.random() * TILE_SIZE,
          Math.random() * TILE_SIZE,
          30 + Math.random() * 50,
          30 + Math.random() * 50
        );
      }
    }
    setTileReady(true);
  }, []);
  
  const handleFile = useCallback((file: File | null) => {
    if (!file || !tileCanvasRef.current) return;
    
    const img = new Image();
    img.onload = () => {
      const ctx = tileCanvasRef.current?.getContext("2d");
      if (ctx && tileCanvasRef.current) {
        ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
        ctx.drawImage(img, 0, 0, TILE_SIZE, TILE_SIZE);
        setTileReady(true);
        setStatus("Tile loaded!");
        setTimeout(() => setStatus(""), 2000);
      }
    };
    img.src = URL.createObjectURL(file);
  }, []);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
      handleFile(file);
    }
  }, [handleFile]);
  
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);
  
  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);
  
  const blendedSin = (spatialPhase: number, loopPhase: number, targetCycles: number): number => {
    const TWO_PI = Math.PI * 2;
    const kLow = Math.floor(targetCycles);
    const kHigh = kLow + 1;
    const blend = targetCycles - kLow;
    
    const sinLow = Math.sin(spatialPhase + loopPhase * TWO_PI * kLow);
    const sinHigh = Math.sin(spatialPhase + loopPhase * TWO_PI * kHigh);
    
    return sinLow * (1 - blend) + sinHigh * blend;
  };
  
  const pseudoNoise = (nx: number, ny: number, loopPhase: number, v: number): number => {
    const TWO_PI = Math.PI * 2;
    let n = 0;
    n += Math.sin(nx * TWO_PI + loopPhase * TWO_PI * 1) * (1 + v * 0.3);
    n += Math.sin(ny * TWO_PI * 1.3 + loopPhase * TWO_PI * 2) * (1 + v * 0.4);
    n += Math.sin((nx + ny) * TWO_PI * 0.7 + loopPhase * TWO_PI * 1) * (1 + v * 0.2);
    return n / 3;
  };
  
  const warpCoords = (nx: number, ny: number, loopPhase: number, v: number): [number, number] => {
    if (v <= 0.001) return [nx, ny];
    
    const strength = 0.03 * v;
    const n1 = pseudoNoise(nx * 1.5, ny * 1.5, loopPhase, v);
    const n2 = pseudoNoise(nx * 2.0 + 10.0, ny * 2.0 - 7.0, loopPhase, v);
    
    const wx = ((nx + n1 * strength) % 1 + 1) % 1;
    const wy = ((ny + n2 * strength) % 1 + 1) % 1;
    
    return [wx, wy];
  };
  
  const shimmerField = useCallback((x: number, y: number, t: number): number => {
    let nx = x / TILE_SIZE;
    let ny = y / TILE_SIZE;
    
    const loopPhase = (t % LOOP_DURATION) / LOOP_DURATION;
    const loopT = (Math.sin(loopPhase * Math.PI * 2) + 1) / 2;
    
    [nx, ny] = warpCoords(nx, ny, loopPhase, variation);
    
    const baseDir = direction * Math.PI / 180;
    const dirs = [baseDir, baseDir + Math.PI * 0.33, baseDir - Math.PI * 0.27];
    
    let h = 0;
    for (let i = 0; i < dirs.length; i++) {
      const theta = dirs[i];
      const proj = nx * Math.cos(theta) + ny * Math.sin(theta);
      const freq = 1 / waveSize;
      const spatialPhase = proj * Math.PI * 2 * freq;
      
      h += blendedSin(spatialPhase, loopPhase, speed * (i + 1)) * (1 + variation * 0.1 * i);
    }
    h /= dirs.length;
    
    if (choppiness > 0.001) {
      const sign = h >= 0 ? 1 : -1;
      h = sign * Math.pow(Math.abs(h), 1 - choppiness * 0.7);
    }
    
    return h * amplitude * loopT;
  }, [waveSize, speed, variation, amplitude, choppiness, direction]);
  
  const tintColor = useCallback((base: number[], value: number): number[] => {
    if (colorMode === "none") return base;
    
    let v = (value + 50) / 100;
    v = Math.max(0, Math.min(1, v));
    
    if (colorMode === "deepwater") {
      return [
        Math.min(255, base[0] * 0.5 + v * 40),
        Math.min(255, base[1] * 0.5 + v * 130),
        Math.min(255, base[2] * 0.7 + v * 180),
        base[3]
      ];
    } else if (colorMode === "sunset") {
      return [
        Math.min(255, base[0] * 0.7 + v * 200),
        Math.min(255, base[1] * 0.5 + v * 80),
        Math.min(255, base[2] * 0.4 + v * 60),
        base[3]
      ];
    } else if (colorMode === "neon") {
      return [
        Math.min(255, base[0] * 0.3 + v * 255),
        Math.min(255, base[1] * 0.5 + (1 - v) * 200),
        Math.min(255, base[2] * 0.8 + v * 255),
        base[3]
      ];
    }
    return base;
  }, [colorMode]);
  
  useEffect(() => {
    const canvas = canvasRef.current;
    const tileCanvas = tileCanvasRef.current;
    if (!canvas || !tileCanvas || !tileReady) return;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    const displaySize = tilingPreview ? TILE_SIZE * 3 : TILE_SIZE;
    canvas.width = displaySize;
    canvas.height = displaySize;
    
    const tileCtx = tileCanvas.getContext("2d");
    if (!tileCtx) return;
    
    let tileImageData: ImageData;
    try {
      tileImageData = tileCtx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
    } catch {
      return;
    }
    
    startTimeRef.current = performance.now() / 1000;
    
    const render = () => {
      if (isFrozenRef.current) {
        animationRef.current = requestAnimationFrame(render);
        return;
      }
      const t = performance.now() / 1000 - startTimeRef.current;
      
      const outImageData = ctx.createImageData(displaySize, displaySize);
      const outData = outImageData.data;
      const tileData = tileImageData.data;
      
      const tiles = tilingPreview ? 3 : 1;
      
      for (let ty = 0; ty < tiles; ty++) {
        for (let tx = 0; tx < tiles; tx++) {
          for (let py = 0; py < TILE_SIZE; py++) {
            for (let px = 0; px < TILE_SIZE; px++) {
              const h = shimmerField(px, py, t);
              
              let srcX = Math.floor(((px + h) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
              let srcY = Math.floor(((py + h * 0.7) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
              
              const srcIdx = (srcY * TILE_SIZE + srcX) * 4;
              const dstX = tx * TILE_SIZE + px;
              const dstY = ty * TILE_SIZE + py;
              const dstIdx = (dstY * displaySize + dstX) * 4;
              
              const baseColor = [
                tileData[srcIdx],
                tileData[srcIdx + 1],
                tileData[srcIdx + 2],
                tileData[srcIdx + 3]
              ];
              
              const tinted = tintColor(baseColor, h);
              
              outData[dstIdx] = tinted[0];
              outData[dstIdx + 1] = tinted[1];
              outData[dstIdx + 2] = tinted[2];
              outData[dstIdx + 3] = 255;
            }
          }
        }
      }
      
      ctx.putImageData(outImageData, 0, 0);
      animationRef.current = requestAnimationFrame(render);
    };
    
    render();
    
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [tileReady, tilingPreview, shimmerField, tintColor]);
  
  const startRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;
    
    try {
      const stream = canvas.captureStream(30);
      
      let mimeType = '';
      if (MediaRecorder.isTypeSupported('video/mp4')) {
        mimeType = 'video/mp4';
      } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
        mimeType = 'video/webm;codecs=vp9';
      } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
        mimeType = 'video/webm;codecs=vp8';
      } else if (MediaRecorder.isTypeSupported('video/webm')) {
        mimeType = 'video/webm';
      }
      
      const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond: 8000000 };
      if (mimeType) recorderOptions.mimeType = mimeType;
      
      const mediaRecorder = new MediaRecorder(stream, recorderOptions);
      const actualFormat = mediaRecorder.mimeType || mimeType || 'unknown';
      console.log('Recording format:', actualFormat);
      
      recordedChunksRef.current = [];
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      
      mediaRecorder.onstop = async () => {
        const actualMime = mediaRecorder.mimeType || mimeType || 'video/mp4';
        const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: actualMime });
        const fileName = `ripple_loop_${Date.now()}.${ext}`;
        const file = new File([blob], fileName, { type: actualMime });
        
        setVideoReady(file);
        setStatus("Tap 'Save to Camera Roll' button!");
      };
      
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(100);
      
      recordingStartRef.current = Date.now();
      setIsRecording(true);
      setRecordingTime(0);
      setStatus("Recording 7s loop...");
      
      recordingTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartRef.current) / 1000);
        setRecordingTime(Math.min(elapsed, 7));
      }, 100);
      
      setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
          mediaRecorderRef.current.stop();
          setIsRecording(false);
          setStatus("Processing video...");
          if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = 0;
          }
        }
      }, LOOP_DURATION * 1000);
      
    } catch (err) {
      console.error("Failed to start recording:", err);
      setStatus("Recording not supported on this device");
    }
  }, [isRecording]);
  
  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setStatus("Processing video...");
      
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = 0;
      }
    }
  }, [isRecording]);
  
  const saveToCamera = useCallback(async () => {
    if (!videoReady) return;
    
    const canShareFiles = navigator.canShare && navigator.canShare({ files: [videoReady] });
    
    if (!canShareFiles) {
      const url = URL.createObjectURL(videoReady);
      const link = document.createElement("a");
      link.download = videoReady.name;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      setStatus("Downloaded to Files");
      setVideoReady(null);
      return;
    }
    
    try {
      await navigator.share({ files: [videoReady], title: "Ripple Loop Video" });
      setStatus("Saved!");
      setVideoReady(null);
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === 'AbortError') {
        setStatus("Cancelled");
      } else {
        setStatus(`Error: ${error.message}`);
      }
    }
  }, [videoReady]);
  
  const renderFrameAtTime = useCallback((t: number) => {
    const canvas = canvasRef.current;
    const tileCanvas = tileCanvasRef.current;
    if (!canvas || !tileCanvas) return;
    
    const ctx = canvas.getContext("2d");
    const tileCtx = tileCanvas.getContext("2d");
    if (!ctx || !tileCtx) return;
    
    let tileImageData: ImageData;
    try {
      tileImageData = tileCtx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
    } catch {
      return;
    }
    
    const displaySize = tilingPreview ? TILE_SIZE * 3 : TILE_SIZE;
    const outImageData = ctx.createImageData(displaySize, displaySize);
    const outData = outImageData.data;
    const tileData = tileImageData.data;
    
    const tiles = tilingPreview ? 3 : 1;
    
    for (let ty = 0; ty < tiles; ty++) {
      for (let tx = 0; tx < tiles; tx++) {
        for (let py = 0; py < TILE_SIZE; py++) {
          for (let px = 0; px < TILE_SIZE; px++) {
            const h = shimmerField(px, py, t);
            
            let srcX = Math.floor(((px + h) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
            let srcY = Math.floor(((py + h * 0.7) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
            
            const srcIdx = (srcY * TILE_SIZE + srcX) * 4;
            const dstX = tx * TILE_SIZE + px;
            const dstY = ty * TILE_SIZE + py;
            const dstIdx = (dstY * displaySize + dstX) * 4;
            
            const baseColor = [
              tileData[srcIdx],
              tileData[srcIdx + 1],
              tileData[srcIdx + 2],
              tileData[srcIdx + 3]
            ];
            
            const tinted = tintColor(baseColor, h);
            
            outData[dstIdx] = tinted[0];
            outData[dstIdx + 1] = tinted[1];
            outData[dstIdx + 2] = tinted[2];
            outData[dstIdx + 3] = 255;
          }
        }
      }
    }
    
    ctx.putImageData(outImageData, 0, 0);
  }, [shimmerField, tintColor, tilingPreview]);
  
  const freezeCamera = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    frozenTimeRef.current = performance.now() / 1000 - startTimeRef.current;
    isFrozenRef.current = true;
    setIsFrozen(true);
    setStatus("Use arrows to step frames");
  }, []);
  
  const stepFrame = useCallback((direction: number) => {
    if (!isFrozenRef.current) return;
    
    const frameTime = 1 / 30;
    frozenTimeRef.current += direction * frameTime;
    
    renderFrameAtTime(frozenTimeRef.current);
    setStatus(`Time: ${frozenTimeRef.current.toFixed(3)}s`);
  }, [renderFrameAtTime]);
  
  const captureCurrentFrame = useCallback(() => {
    const tileCanvas = tileCanvasRef.current;
    if (!tileCanvas) return;
    
    setStatus("Rendering high-res...");
    
    const HI_RES = 1024;
    const t = frozenTimeRef.current;
    
    const tileCtx = tileCanvas.getContext("2d");
    if (!tileCtx) return;
    
    let tileImageData: ImageData;
    try {
      tileImageData = tileCtx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
    } catch {
      setStatus("Failed to read tile");
      return;
    }
    
    const hiResCanvas = document.createElement("canvas");
    hiResCanvas.width = HI_RES;
    hiResCanvas.height = HI_RES;
    const hiCtx = hiResCanvas.getContext("2d");
    if (!hiCtx) return;
    
    const outImageData = hiCtx.createImageData(HI_RES, HI_RES);
    const outData = outImageData.data;
    const tileData = tileImageData.data;
    const scale = HI_RES / TILE_SIZE;
    
    for (let py = 0; py < HI_RES; py++) {
      for (let px = 0; px < HI_RES; px++) {
        const tileX = px / scale;
        const tileY = py / scale;
        const h = shimmerField(tileX, tileY, t);
        
        let srcX = Math.floor(((tileX + h) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
        let srcY = Math.floor(((tileY + h * 0.7) % TILE_SIZE + TILE_SIZE) % TILE_SIZE);
        
        const srcIdx = (srcY * TILE_SIZE + srcX) * 4;
        const dstIdx = (py * HI_RES + px) * 4;
        
        const baseColor = [
          tileData[srcIdx],
          tileData[srcIdx + 1],
          tileData[srcIdx + 2],
          tileData[srcIdx + 3]
        ];
        
        const tinted = tintColor(baseColor, h);
        
        outData[dstIdx] = tinted[0];
        outData[dstIdx + 1] = tinted[1];
        outData[dstIdx + 2] = tinted[2];
        outData[dstIdx + 3] = 255;
      }
    }
    
    hiCtx.putImageData(outImageData, 0, 0);
    if (localStorage.getItem('awl_insider') !== '1') drawWatermark(hiCtx, HI_RES, HI_RES);
    
    hiResCanvas.toBlob((blob) => {
      if (!blob) {
        setStatus("Failed to capture");
        return;
      }
      const fileName = `ripple_hires_${Date.now()}.png`;
      const file = new File([blob], fileName, { type: "image/png" });
      setImageReady(file);
      setStatus("1024px ready! Tap 'Save Image'");
    }, "image/png");
  }, [shimmerField, tintColor]);
  
  const saveImage = useCallback(async () => {
    if (!imageReady) return;
    
    const canShareFiles = navigator.canShare && navigator.canShare({ files: [imageReady] });
    
    if (!canShareFiles) {
      const url = URL.createObjectURL(imageReady);
      const link = document.createElement("a");
      link.download = imageReady.name;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
      setStatus("Downloaded!");
      setImageReady(null);
      isFrozenRef.current = false;
      setIsFrozen(false);
      return;
    }
    
    try {
      await navigator.share({ files: [imageReady], title: "Ripple Freeze" });
      setStatus("Saved!");
      setImageReady(null);
      isFrozenRef.current = false;
      setIsFrozen(false);
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === 'AbortError') {
        setStatus("Cancelled");
      } else {
        setStatus(`Error: ${error.message}`);
      }
    }
  }, [imageReady]);
  
  const unfreezeCamera = useCallback(() => {
    isFrozenRef.current = false;
    setIsFrozen(false);
    setImageReady(null);
    setStatus("");
  }, []);
  
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, []);
  
  const sliderStyle = "flex-1";
  
  return (
    <div className="min-h-screen flex flex-col items-center p-4" style={{ backgroundColor: "#050608", color: "#f5f5f5" }}>
      <div className="flex items-center gap-4 mb-4">
        <Link href="/">
          <Button size="icon" className="bg-orange-500 hover:bg-orange-600 text-white" data-testid="button-back">
            <Home className="w-5 h-5" />
          </Button>
        </Link>
        <h2 className="text-lg font-medium tracking-wide uppercase">Mosaic Under Clear Water</h2>
        <Button 
          size="icon" 
          variant="ghost" 
          className="text-gray-400 hover:text-white hover:bg-white/20" 
          onClick={() => {
            setTileReady(false);
            setTimeout(() => setTileReady(true), 50);
            setStatus("Refreshed!");
            setTimeout(() => setStatus(""), 1500);
          }}
          data-testid="button-reload"
        >
          <RefreshCw className="w-5 h-5" />
        </Button>
      </div>
      
      <div
        className={`w-full max-w-md p-5 rounded-lg border text-center mb-4 cursor-pointer transition-colors ${isDragOver ? "border-blue-400 bg-blue-900/20" : "border-dashed border-gray-600"}`}
        onClick={() => fileInputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        data-testid="dropzone"
      >
        <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
        <strong>Drag & Drop Your Tile Here</strong>
        <br />
        <span className="text-sm text-gray-400">or tap to choose an image</span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleFile(e.target.files?.[0] || null)}
          className="hidden"
          data-testid="input-file"
        />
      </div>
      
      <div 
        className="w-full max-w-lg p-4 rounded-lg border space-y-4"
        style={{ backgroundColor: "#151821", borderColor: "#2b2f3a" }}
      >
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Wave Size</span>
            <Slider
              value={[Math.max(0.01, Math.min(200, waveSize))]}
              onValueChange={(v) => setWaveSize(v[0])}
              min={0.01}
              max={200}
              step={0.01}
              className={sliderStyle}
              data-testid="slider-wave-size"
            />
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={waveSize}
                onChange={(e) => setWaveSize(parseFloat(e.target.value) || 0)}
                step={0.01}
                className="w-16 text-right text-xs font-mono bg-transparent border border-gray-600 rounded px-1 py-0.5"
                data-testid="input-wave-size"
              />
              <div className="flex flex-col">
                <button
                  onClick={() => setWaveSize(prev => Math.round((prev + 0.01) * 100) / 100)}
                  className="p-0.5 hover:bg-white/20 rounded"
                  data-testid="button-wave-up"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setWaveSize(prev => Math.round((prev - 0.01) * 100) / 100)}
                  className="p-0.5 hover:bg-white/20 rounded"
                  data-testid="button-wave-down"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Speed</span>
            <Slider
              value={[speed]}
              onValueChange={(v) => setSpeed(v[0])}
              min={0.1}
              max={3}
              step={0.01}
              className={sliderStyle}
              data-testid="slider-speed"
            />
            <span className="w-10 text-right text-xs font-mono">{speed.toFixed(2)}</span>
          </div>
          
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Variation</span>
            <Slider
              value={[variation]}
              onValueChange={(v) => setVariation(v[0])}
              min={0}
              max={2}
              step={0.01}
              className={sliderStyle}
              data-testid="slider-variation"
            />
            <span className="w-10 text-right text-xs font-mono">{variation.toFixed(2)}</span>
          </div>
          
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Amplitude</span>
            <Slider
              value={[amplitude]}
              onValueChange={(v) => setAmplitude(v[0])}
              min={1}
              max={50}
              step={1}
              className={sliderStyle}
              data-testid="slider-amplitude"
            />
            <span className="w-10 text-right text-xs font-mono">{amplitude}</span>
          </div>
          
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Choppiness</span>
            <Slider
              value={[choppiness]}
              onValueChange={(v) => setChoppiness(v[0])}
              min={0}
              max={1}
              step={0.01}
              className={sliderStyle}
              data-testid="slider-choppiness"
            />
            <span className="w-10 text-right text-xs font-mono">{choppiness.toFixed(2)}</span>
          </div>
          
          <div className="flex items-center gap-3">
            <span className="w-28 text-xs">Wind Direction</span>
            <Slider
              value={[direction]}
              onValueChange={(v) => setDirection(v[0])}
              min={0}
              max={360}
              step={1}
              className={sliderStyle}
              data-testid="slider-direction"
            />
            <span className="w-10 text-right text-xs font-mono">{direction}°</span>
          </div>
        </div>
        
        <div className="flex flex-wrap gap-4 pt-2 border-t border-gray-700">
          <div className="flex items-center gap-2">
            <span className="text-xs">Color mode</span>
            <select
              value={colorMode}
              onChange={(e) => setColorMode(e.target.value as typeof colorMode)}
              className="px-2 py-1 text-xs rounded border"
              style={{ backgroundColor: "#202431", borderColor: "#333845", color: "#f5f5f5" }}
              data-testid="select-color-mode"
            >
              <option value="none">Use tile colors</option>
              <option value="deepwater">Deep water tint</option>
              <option value="sunset">Sunset tint</option>
              <option value="neon">Neon tint</option>
            </select>
          </div>
          
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={tilingPreview}
              onChange={(e) => setTilingPreview(e.target.checked)}
              data-testid="checkbox-tiling"
            />
            Tiling preview (3×3)
          </label>
        </div>
        
        <div className="flex gap-2 pt-2">
          {isRecording ? (
            <Button
              size="sm"
              variant="destructive"
              className="flex-1 animate-pulse"
              onClick={stopRecording}
              data-testid="button-stop-recording"
            >
              <Square className="w-4 h-4 mr-1" /> Stop ({recordingTime}s/7s)
            </Button>
          ) : videoReady ? (
            <Button
              size="sm"
              className="flex-1 bg-green-600 hover:bg-green-700 text-white"
              onClick={saveToCamera}
              data-testid="button-save-camera"
            >
              Save to Camera Roll
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={startRecording}
              data-testid="button-start-recording"
            >
              <Video className="w-4 h-4 mr-1" /> Start 7s Loop Recording
            </Button>
          )}
        </div>
        
        <div className="flex gap-2 pt-2">
          {imageReady ? (
            <>
              <Button
                size="sm"
                className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                onClick={saveImage}
                data-testid="button-save-image"
              >
                Save Image
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={unfreezeCamera}
                data-testid="button-unfreeze"
              >
                Resume
              </Button>
            </>
          ) : isFrozen ? (
            <>
              <Button
                size="icon"
                variant="outline"
                onClick={() => stepFrame(-1)}
                data-testid="button-step-back"
              >
                <ChevronLeft className="w-5 h-5" />
              </Button>
              <Button
                size="sm"
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                onClick={captureCurrentFrame}
                data-testid="button-capture"
              >
                <Camera className="w-4 h-4 mr-1" /> Capture
              </Button>
              <Button
                size="icon"
                variant="outline"
                onClick={() => stepFrame(1)}
                data-testid="button-step-forward"
              >
                <ChevronRight className="w-5 h-5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={unfreezeCamera}
                data-testid="button-resume"
              >
                Resume
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={freezeCamera}
              disabled={isRecording}
              data-testid="button-freeze"
            >
              <Camera className="w-4 h-4 mr-1" /> Freeze Camera
            </Button>
          )}
        </div>
        
        {status && (
          <div className="text-xs text-center" style={{ color: "#a9b1ff" }} data-testid="status-message">
            {status}
          </div>
        )}
      </div>
      
      <div className="mt-4">
        <canvas
          ref={canvasRef}
          className="border-2 max-w-full"
          style={{ borderColor: "#333845", imageRendering: "auto" }}
          data-testid="canvas-ripple"
        />
      </div>
    </div>
  );
}
