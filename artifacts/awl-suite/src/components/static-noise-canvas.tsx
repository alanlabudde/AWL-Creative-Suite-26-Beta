import { useEffect, useRef, useState } from "react";
import { Slider } from "@/components/ui/slider";

interface NoiseParams {
  scale: number;
  speed: number;
  intensity: number;
}

export function StaticNoiseCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const timeRef = useRef(0);

  const [scale, setScale] = useState(200);
  const [speed, setSpeed] = useState(2);
  const [intensity, setIntensity] = useState(1);

  const params: NoiseParams = {
    scale,
    speed,
    intensity,
  };

  // Initialize WebGL
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl");
    if (!gl) return;

    glRef.current = gl;

    // Resize canvas to fill screen
    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    // Vertex shader
    const vertexShader = `
      attribute vec2 position;
      void main() {
        gl_Position = vec4(position, 0.0, 1.0);
      }
    `;

    // Fragment shader with Perlin-like noise
    const fragmentShader = `
      precision highp float;
      uniform float time;
      uniform float scale;
      uniform float speed;
      uniform float intensity;
      uniform vec2 resolution;

      // Simple noise function
      float random(vec2 st) {
        return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
      }

      float noise(vec2 st) {
        vec2 i = floor(st);
        vec2 f = fract(st);
        f = f * f * (3.0 - 2.0 * f);
        
        float a = random(i);
        float b = random(i + vec2(1.0, 0.0));
        float c = random(i + vec2(0.0, 1.0));
        float d = random(i + vec2(1.0, 1.0));
        
        float ab = mix(a, b, f.x);
        float cd = mix(c, d, f.x);
        return mix(ab, cd, f.y);
      }

      void main() {
        vec2 st = gl_FragCoord.xy / resolution.xy;
        
        // Animated noise
        float n = noise(st * scale + time * speed);
        
        // Add some variation with multiple octaves
        n += 0.5 * noise(st * scale * 2.0 + time * speed * 0.7);
        n += 0.25 * noise(st * scale * 4.0 + time * speed * 0.5);
        
        n = n / 1.75;
        
        // Apply intensity
        n = n * intensity;
        
        // Create static look
        gl_FragColor = vec4(vec3(n), 1.0);
      }
    `;

    // Compile shaders
    const vs = gl.createShader(gl.VERTEX_SHADER);
    if (!vs) return;
    gl.shaderSource(vs, vertexShader);
    gl.compileShader(vs);

    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!fs) return;
    gl.shaderSource(fs, fragmentShader);
    gl.compileShader(fs);

    // Link program
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    programRef.current = program;

    // Setup geometry
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const positionLocation = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    // Render loop
    let frameId: number;
    const render = () => {
      timeRef.current += 0.016 * params.speed;

      const timeLocation = gl.getUniformLocation(program, "time");
      const scaleLocation = gl.getUniformLocation(program, "scale");
      const speedLocation = gl.getUniformLocation(program, "speed");
      const intensityLocation = gl.getUniformLocation(program, "intensity");
      const resolutionLocation = gl.getUniformLocation(program, "resolution");

      gl.uniform1f(timeLocation, timeRef.current);
      gl.uniform1f(scaleLocation, params.scale);
      gl.uniform1f(speedLocation, params.speed);
      gl.uniform1f(intensityLocation, params.intensity);
      gl.uniform2f(resolutionLocation, canvas.width, canvas.height);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      frameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(frameId);
    };
  }, [params]);

  return (
    <div className="relative w-full h-screen bg-black">
      {/* WebGL Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Controls at Bottom */}
      <div className="absolute bottom-0 left-0 right-0 bg-black/80 backdrop-blur-sm p-6 space-y-6">
        {/* Pixel Size / Scale */}
        <div className="space-y-2">
          <label className="text-2xl font-bold text-white block">
            Pixel Size: {scale.toFixed(0)}
          </label>
          <Slider
            value={[scale]}
            onValueChange={(value) => setScale(value[0])}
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
            max={2}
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
