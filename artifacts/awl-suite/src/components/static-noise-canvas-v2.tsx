import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";

export function StaticNoiseCanvasV2() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number>();
  const timeRef = useRef(0);

  const [pixelSize, setPixelSize] = useState(200);
  const [speed, setSpeed] = useState(1.5);
  const [intensity, setIntensity] = useState(1);

  // Simple seeded random for consistent noise
  const seededRandom = (seed: number): number => {
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  };

  // Perlin-like noise using simplex approach
  const noise = (x: number, y: number, t: number): number => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(t);
    
    const f = (a: number) => {
      const fa = a - Math.floor(a);
      return fa * fa * (3 - 2 * fa);
    };
    
    const fx = f(x - i);
    const fy = f(y - j);
    const ft = f(t - k);
    
    const n00 = seededRandom(i + j * 73 + k * 9871);
    const n10 = seededRandom(i + 1 + j * 73 + k * 9871);
    const n01 = seededRandom(i + (j + 1) * 73 + k * 9871);
    const n11 = seededRandom(i + 1 + (j + 1) * 73 + k * 9871);
    
    const nx0 = n00 * (1 - fx) + n10 * fx;
    const nx1 = n01 * (1 - fx) + n11 * fx;
    const nxy = nx0 * (1 - fy) + nx1 * fy;
    
    const n00_next = seededRandom(i + j * 73 + (k + 1) * 9871);
    const n10_next = seededRandom(i + 1 + j * 73 + (k + 1) * 9871);
    const n01_next = seededRandom(i + (j + 1) * 73 + (k + 1) * 9871);
    const n11_next = seededRandom(i + 1 + (j + 1) * 73 + (k + 1) * 9871);
    
    const nx0_next = n00_next * (1 - fx) + n10_next * fx;
    const nx1_next = n01_next * (1 - fx) + n11_next * fx;
    const nxy_next = nx0_next * (1 - fy) + nx1_next * fy;
    
    return nxy * (1 - ft) + nxy_next * ft;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const render = () => {
      timeRef.current += 0.016 * speed;

      const imageData = ctx.createImageData(canvas.width, canvas.height);
      const data = imageData.data;

      const blockSize = pixelSize;
      const blocksX = Math.ceil(canvas.width / blockSize);
      const blocksY = Math.ceil(canvas.height / blockSize);

      // Generate noise at block resolution
      for (let blockY = 0; blockY < blocksY; blockY++) {
        for (let blockX = 0; blockX < blocksX; blockX++) {
          const n = noise(blockX * 0.5, blockY * 0.5, timeRef.current * 0.3);
          const value = Math.floor(n * 255 * intensity);
          
          const startX = blockX * blockSize;
          const startY = blockY * blockSize;
          const endX = Math.min(startX + blockSize, canvas.width);
          const endY = Math.min(startY + blockSize, canvas.height);

          for (let y = startY; y < endY; y++) {
            for (let x = startX; x < endX; x++) {
              const idx = (y * canvas.width + x) * 4;
              data[idx] = value;
              data[idx + 1] = value;
              data[idx + 2] = value;
              data[idx + 3] = 255;
            }
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);
      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [pixelSize, speed, intensity]);

  return (
    <div className="relative w-full h-screen bg-black">
      {/* Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Controls at Bottom */}
      <div className="absolute bottom-0 left-0 right-0 bg-black/80 backdrop-blur-sm p-6 space-y-6">
        {/* Pixel Size */}
        <div className="space-y-2">
          <label className="text-2xl font-bold text-white block">
            Pixel Size: {pixelSize.toFixed(0)}
          </label>
          <Slider
            value={[pixelSize]}
            onValueChange={(value) => setPixelSize(value[0])}
            min={5}
            max={200}
            step={1}
            className="w-full max-w-md"
          />
        </div>

        {/* Speed */}
        <div className="space-y-2">
          <label className="text-2xl font-bold text-white block">
            Speed: {speed.toFixed(2)}
          </label>
          <Slider
            value={[speed]}
            onValueChange={(value) => setSpeed(value[0])}
            min={0}
            max={3}
            step={0.05}
            className="w-full max-w-md"
          />
        </div>

        {/* Intensity */}
        <div className="space-y-2">
          <label className="text-2xl font-bold text-white block">
            Intensity: {intensity.toFixed(2)}
          </label>
          <Slider
            value={[intensity]}
            onValueChange={(value) => setIntensity(value[0])}
            min={0}
            max={2}
            step={0.05}
            className="w-full max-w-md"
          />
        </div>
      </div>
    </div>
  );
}
