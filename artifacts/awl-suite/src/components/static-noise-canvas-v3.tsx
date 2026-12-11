import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";

export function StaticNoiseCanvasV3() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number>();
  const timeRef = useRef(0);

  const [pixelSize, setPixelSize] = useState(2);
  const [noiseAmount, setNoiseAmount] = useState(50);
  const [intensity, setIntensity] = useState(0.8);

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
      timeRef.current += 0.016;

      // Create base black canvas
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Generate noise effect like rain tile app noise filter
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      const basePixelSize = Math.max(1, Math.round(pixelSize));
      const noiseThreshold = noiseAmount / 100;

      // Apply random noise at pixel level
      for (let i = 0; i < data.length; i += 4) {
        if (Math.random() < noiseThreshold) {
          const noiseValue = Math.random() > 0.5 ? 255 : 0;
          data[i] = Math.round(noiseValue * intensity);
          data[i + 1] = Math.round(noiseValue * intensity);
          data[i + 2] = Math.round(noiseValue * intensity);
          data[i + 3] = 255;
        }
      }

      // Apply pixelation effect
      const tempData = new Uint8ClampedArray(data);
      for (let y = 0; y < canvas.height; y += basePixelSize) {
        for (let x = 0; x < canvas.width; x += basePixelSize) {
          let r = 0,
            g = 0,
            b = 0,
            count = 0;

          // Average pixels in the block
          for (let py = 0; py < basePixelSize && y + py < canvas.height; py++) {
            for (let px = 0; px < basePixelSize && x + px < canvas.width; px++) {
              const idx = ((y + py) * canvas.width + (x + px)) * 4;
              r += tempData[idx];
              g += tempData[idx + 1];
              b += tempData[idx + 2];
              count++;
            }
          }

          // Write averaged color back
          if (count > 0) {
            r = Math.round(r / count);
            g = Math.round(g / count);
            b = Math.round(b / count);

            for (let py = 0; py < basePixelSize && y + py < canvas.height; py++) {
              for (let px = 0; px < basePixelSize && x + px < canvas.width; px++) {
                const idx = ((y + py) * canvas.width + (x + px)) * 4;
                data[idx] = r;
                data[idx + 1] = g;
                data[idx + 2] = b;
              }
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
  }, [pixelSize, noiseAmount, intensity]);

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
            min={1}
            max={10}
            step={1}
            className="w-full max-w-md"
          />
        </div>

        {/* Noise Amount */}
        <div className="space-y-2">
          <label className="text-2xl font-bold text-white block">
            Noise Amount: {noiseAmount.toFixed(0)}%
          </label>
          <Slider
            value={[noiseAmount]}
            onValueChange={(value) => setNoiseAmount(value[0])}
            min={0}
            max={100}
            step={1}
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
            max={1}
            step={0.05}
            className="w-full max-w-md"
          />
        </div>
      </div>
    </div>
  );
}
