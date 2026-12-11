/**
 * App 35 — Recursive CMYK Halftone Fractal Gallery
 *
 * Classic mode  — original Droste snap, auto-zoom, scroll, click-to-pan (untouched)
 * Directed mode — continuous UV zoom (dots physically grow), click-to-zoom-toward-point,
 *                 direction toggle (In/Out), step buttons, ease-in-out tweens
 *
 * Precision fix (both modes): state indices computed in JS, passed as int uniforms.
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { Link } from 'wouter';
import { Home } from 'lucide-react';

// ─── State registry ───────────────────────────────────────────────────────────

interface HalftoneState { name: string; glsl: string; }

export const STATES: HalftoneState[] = [
  {
    name: 'Halftone Base',
    glsl: `return clamp(0.5 + 0.25 * sin(p.x * 2.0) * sin(p.y * 2.0), 0.0, 1.0);`,
  },
  {
    name: 'Aizawa Attractor',
    glsl: `
      float x = p.x * 2.0, y = p.y * 2.0, z = 1.0;
      for (int i = 0; i < 10; i++) {
        float dx = (z - 0.7) * x - 3.5 * y;
        float dy = 3.5 * x + (z - 0.7) * y;
        float dz = 0.6 + 0.95 * z - (z*z*z)/3.0 - (x*x + y*y)*(1.0 + 0.25*z);
        x += dx*0.05; y += dy*0.05; z += dz*0.05;
      }
      return clamp(length(vec2(x,y))*0.2, 0.0, 1.0);`,
  },
  {
    name: 'Sierpinski Inversion',
    glsl: `
      vec2 q = p;
      for (int i = 0; i < 4; i++) q = abs(q)/dot(q,q) - 0.5;
      return clamp(length(q)*0.5, 0.0, 1.0);`,
  },
  {
    name: 'Voronoi Foam',
    glsl: `
      vec2 g = floor(p*3.0), f = fract(p*3.0)-0.5;
      float d = 1.0;
      for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
        vec2 n = vec2(float(i),float(j));
        d = min(d, length(hash2(g+n)+n-f));
      }
      return clamp(d, 0.0, 1.0);`,
  },
];

// State N midpoint zoom = 2^(N+0.5)
function stateMidZoom(n: number) { return Math.pow(2, n + 0.5); }

// ─── Shaders ──────────────────────────────────────────────────────────────────

const VERT_SRC = `
precision highp float;
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position,0.0,1.0); }
`;

function buildFragSrc(states: HalftoneState[]): string {
  const fns = states.map((s,i) => `float state_${i}(vec2 p){${s.glsl.trim()}}`).join('\n');
  const dispatch = states.map((_,i) => `  if(s==${i}) return state_${i}(p);`).join('\n');
  return `
precision highp float;
uniform vec2  u_resolution;
uniform float u_time;
uniform float u_zoom;
uniform vec2  u_center;
uniform float u_dot_scale;
uniform int   u_state_a;
uniform int   u_state_b;
uniform float u_blend;
uniform float u_directed; // 1.0 = directed mode (continuous UV); 0.0 = classic (Droste snap)

vec2 rotate(vec2 p,float a){float s=sin(a),c=cos(a);return mat2(c,-s,s,c)*p;}
vec2 hash2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}

float getDot(vec2 uv,float density,float angle){
  vec2 p=rotate(uv,angle)*u_dot_scale;
  float d=length(fract(p)-0.5);
  return smoothstep(density,density-0.05,d);
}
${fns}
float evalState(int s,vec2 p){
${dispatch}
  return 0.5;
}

void main(){
  vec2 uv=(gl_FragCoord.xy - 0.5*u_resolution.xy)/u_resolution.y;
  uv -= u_center;

  // Classic: Droste snap keeps dots same size at all zooms (self-similar illusion)
  // Directed: continuous scale so dots physically grow as you zoom in
  float scale = u_directed > 0.5
    ? u_zoom
    : exp2(floor(log2(max(u_zoom,1.0))));
  uv *= scale;

  float density = mix(evalState(u_state_a,uv), evalState(u_state_b,uv), u_blend);

  float C=getDot(uv,density,0.26);
  float M=getDot(uv,density,1.31);
  float Y=getDot(uv,density,0.00);
  float K=getDot(uv,density,0.78);
  vec3 rgb=vec3(1.0-C,1.0-M,1.0-Y)*(1.0-0.7*K);
  gl_FragColor=vec4(rgb,1.0);
}`;
}

// ─── WebGL helpers ────────────────────────────────────────────────────────────

function compileShader(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(sh)); gl.deleteShader(sh); return null;
  }
  return sh;
}

function buildProgram(gl: WebGLRenderingContext) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, buildFragSrc(STATES));
  if (!vs || !fs) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p)); gl.deleteProgram(p); return null;
  }
  gl.deleteShader(vs); gl.deleteShader(fs);
  return p;
}

// ─── Math helpers ─────────────────────────────────────────────────────────────

const lerp = (a: number, b: number, t: number) => a + (b-a)*t;
const smoothstepJS = (x: number) => { const t = Math.max(0,Math.min(1,x)); return t*t*(3-2*t); };
const easeInOutCubic = (t: number) => t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2;

// Continuous zoom: doubles every ~8 s at 60 fps  →  factor = 2^(1/480) ≈ 1.00144
const ZOOM_SPEED = Math.pow(2, 1/480);

// ─── Component ────────────────────────────────────────────────────────────────

type Mode    = 'classic' | 'directed';
type ZoomDir = 'in' | 'out';

interface Tween { logStart:number; logEnd:number; startTime:number; duration:number; }

export default function App35() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef     = useRef<WebGLRenderingContext|null>(null);
  const progRef   = useRef<WebGLProgram|null>(null);
  const rafRef    = useRef(0);
  const startRef  = useRef(performance.now());

  // Zoom / pan
  const zoomRef         = useRef(1.0);
  const targetZoomRef   = useRef(1.0);
  const centerRef       = useRef({x:0,y:0});
  const targetCenterRef = useRef({x:0,y:0});
  const lastTapRef      = useRef(0);

  // Tween (step buttons / state jumps)
  const tweenRef = useRef<Tween|null>(null);

  // Continuous zoom (directed mode click-to-zoom)
  const contZoomRef    = useRef(false);   // is running?
  const zoomDirRef     = useRef<ZoomDir>('in');

  // Settings refs (synced with React state)
  const autoZoomRef  = useRef(false);
  const zoomSpeedRef = useRef(1.0);
  const dotScaleRef  = useRef(60);
  const modeRef      = useRef<Mode>('classic');

  // React state (panel + UI)
  const [mode,            setMode]            = useState<Mode>('classic');
  const [panelOpen,       setPanelOpen]       = useState(false);
  const [autoZoom,        setAutoZoom]        = useState(false);
  const [zoomSpeed,       setZoomSpeed]       = useState(1.0);
  const [dotScale,        setDotScale]        = useState(60);
  const [currentStateIdx, setCurrentStateIdx] = useState(0);
  const [directedStep,    setDirectedStep]    = useState(0);
  const [isTweening,      setIsTweening]      = useState(false);
  const [contZoom,        setContZoom]        = useState(false);
  const [zoomDir,         setZoomDir]         = useState<ZoomDir>('in');
  const [webglError,      setWebglError]      = useState<string|null>(null);

  // ── WebGL init + render loop ──────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext|null;
    if (!gl) { setWebglError('WebGL is not supported in this browser.'); return; }
    glRef.current = gl;

    const prog = buildProgram(gl);
    if (!prog) return;
    progRef.current = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes      = gl.getUniformLocation(prog, 'u_resolution');
    const uTime     = gl.getUniformLocation(prog, 'u_time');
    const uZoom     = gl.getUniformLocation(prog, 'u_zoom');
    const uCenter   = gl.getUniformLocation(prog, 'u_center');
    const uDot      = gl.getUniformLocation(prog, 'u_dot_scale');
    const uStateA   = gl.getUniformLocation(prog, 'u_state_a');
    const uStateB   = gl.getUniformLocation(prog, 'u_state_b');
    const uBlend    = gl.getUniformLocation(prog, 'u_blend');
    const uDirected = gl.getUniformLocation(prog, 'u_directed');

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width  = Math.floor(window.innerWidth  * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    window.addEventListener('resize', resize);
    resize();

    const N = STATES.length;

    const loop = (now: number) => {
      const elapsed = (now - startRef.current) * 0.001;

      // ── 1. Advance zoom ─────────────────────────────────────────────────
      if (tweenRef.current) {
        // Step tween — overrides everything
        const { logStart, logEnd, startTime, duration } = tweenRef.current;
        const progress = Math.min(1, (now - startTime) / duration);
        zoomRef.current = Math.pow(2, logStart + (logEnd - logStart) * easeInOutCubic(progress));
        targetZoomRef.current = zoomRef.current;
        if (progress >= 1) { tweenRef.current = null; setIsTweening(false); }

      } else if (contZoomRef.current && modeRef.current === 'directed') {
        // Continuous click-zoom (directed mode)
        if (zoomDirRef.current === 'in') {
          zoomRef.current *= ZOOM_SPEED;
          targetZoomRef.current = zoomRef.current;
        } else {
          zoomRef.current = Math.max(1, zoomRef.current / ZOOM_SPEED);
          targetZoomRef.current = zoomRef.current;
          if (zoomRef.current <= 1.001) {
            zoomRef.current = 1; targetZoomRef.current = 1;
            contZoomRef.current = false; setContZoom(false);
            // Gently re-center
            targetCenterRef.current = {x:0,y:0};
          }
        }

      } else if (modeRef.current === 'classic' && autoZoomRef.current) {
        // Classic auto-zoom
        targetZoomRef.current *= (1 + 0.003 * zoomSpeedRef.current);
        zoomRef.current = lerp(zoomRef.current, targetZoomRef.current, 0.1);

      } else {
        // Passive lerp (scroll wheel target)
        zoomRef.current = lerp(zoomRef.current, targetZoomRef.current, 0.1);
      }

      // ── 2. Lerp center ──────────────────────────────────────────────────
      centerRef.current.x = lerp(centerRef.current.x, targetCenterRef.current.x, 0.08);
      centerRef.current.y = lerp(centerRef.current.y, targetCenterRef.current.y, 0.08);

      // ── 3. State indices (JS precision-safe) ────────────────────────────
      const zoom  = zoomRef.current;
      const L     = Math.log2(Math.max(zoom, 1));
      const band  = Math.floor(L);
      const stateA = ((band   % N) + N) % N;
      const stateB = (((band+1) % N) + N) % N;
      const blend  = smoothstepJS(L - band);

      // ── 4. Render ────────────────────────────────────────────────────────
      gl.uniform2f(uRes,    canvas.width, canvas.height);
      gl.uniform1f(uTime,   elapsed);
      gl.uniform1f(uZoom,   zoom);
      gl.uniform2f(uCenter, centerRef.current.x, centerRef.current.y);
      gl.uniform1f(uDot,    dotScaleRef.current);
      gl.uniform1i(uStateA, stateA);
      gl.uniform1i(uStateB, stateB);
      gl.uniform1f(uBlend,  blend);
      gl.uniform1f(uDirected, modeRef.current === 'directed' ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      setCurrentStateIdx(stateA);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      glRef.current = null; progRef.current = null;
    };
  }, []);

  // ── Scroll zoom ────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      tweenRef.current = null; // interrupt tween
      const factor = Math.exp(-e.deltaY * 0.001 * zoomSpeedRef.current);
      targetZoomRef.current = Math.max(1, targetZoomRef.current * factor);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // ── Directed mode: step tween ──────────────────────────────────────────────
  const goToStep = useCallback((targetStep: number) => {
    const N    = STATES.length;
    const step = ((targetStep % N) + N) % N;
    const logEnd   = Math.log2(stateMidZoom(step));
    const logStart = Math.log2(Math.max(zoomRef.current, 1));
    const dist     = Math.abs(step - directedStep);
    const duration = Math.min(1400, 700 + Math.max(0, dist-1)*300);
    contZoomRef.current = false; setContZoom(false); // stop continuous zoom
    tweenRef.current = { logStart, logEnd, startTime: performance.now(), duration };
    setDirectedStep(step);
    setIsTweening(true);
  }, [directedStep]);

  const handleStepForward  = useCallback(() => goToStep(directedStep + 1), [directedStep, goToStep]);
  const handleStepBackward = useCallback(() => goToStep(directedStep - 1), [directedStep, goToStep]);

  // ── Pointer handler ────────────────────────────────────────────────────────
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const now = Date.now();
    // Double-tap: toggle panel (both modes)
    if (now - lastTapRef.current < 300) {
      setPanelOpen(p => !p);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    if (modeRef.current === 'directed') {
      if (contZoomRef.current) {
        // Stop
        contZoomRef.current = false; setContZoom(false);
      } else {
        // Cancel any tween and start continuous zoom
        tweenRef.current = null; setIsTweening(false);
        // For zoom-in: target clicked point
        if (zoomDirRef.current === 'in') {
          const canvas = canvasRef.current;
          if (canvas) {
            const rect = canvas.getBoundingClientRect();
            const dpr  = window.devicePixelRatio || 1;
            const px   = (e.clientX - rect.left) * dpr;
            const py   = (e.clientY - rect.top)  * dpr;
            const uvx  = (px - 0.5 * canvas.width)  / canvas.height;
            const uvy  = (py - 0.5 * canvas.height) / canvas.height;
            targetCenterRef.current.x = uvx / zoomRef.current + centerRef.current.x;
            targetCenterRef.current.y = uvy / zoomRef.current + centerRef.current.y;
          }
        }
        contZoomRef.current = true; setContZoom(true);
      }
    } else {
      // Classic: click to pan
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr  = window.devicePixelRatio || 1;
      const px   = (e.clientX - rect.left) * dpr;
      const py   = (e.clientY - rect.top)  * dpr;
      const uvx  = (px - 0.5 * canvas.width)  / canvas.height;
      const uvy  = (py - 0.5 * canvas.height) / canvas.height;
      targetCenterRef.current.x = uvx / zoomRef.current + centerRef.current.x;
      targetCenterRef.current.y = uvy / zoomRef.current + centerRef.current.y;
    }
  }, []);

  const handleToggleDir = () => {
    const next: ZoomDir = zoomDir === 'in' ? 'out' : 'in';
    zoomDirRef.current = next; setZoomDir(next);
    // If currently zooming, just reverse — don't stop
  };

  const handleReset = () => {
    tweenRef.current = null; contZoomRef.current = false;
    setContZoom(false); setIsTweening(false);
    zoomRef.current = 1; targetZoomRef.current = 1;
    centerRef.current = {x:0,y:0}; targetCenterRef.current = {x:0,y:0};
    if (mode === 'directed') setDirectedStep(0);
  };

  const toggleMode = () => {
    const next: Mode = mode === 'classic' ? 'directed' : 'classic';
    modeRef.current = next; setMode(next);
    contZoomRef.current = false; setContZoom(false);
    tweenRef.current = null; setIsTweening(false);
    if (next === 'directed') {
      const L    = Math.log2(Math.max(zoomRef.current, 1));
      const step = ((Math.round(L) % STATES.length) + STATES.length) % STATES.length;
      setDirectedStep(step);
    }
  };

  // ── Shared styles ─────────────────────────────────────────────────────────
  const btn: React.CSSProperties = {
    border: 'none', cursor: 'pointer', borderRadius: 6,
    fontSize: 12, fontFamily: 'Inter, sans-serif',
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ position:'fixed', inset:0, background:'#000', overflow:'hidden' }}>

      {webglError && (
        <div style={{
          position:'absolute', inset:0, display:'flex', flexDirection:'column',
          alignItems:'center', justifyContent:'center', gap:16,
          fontFamily:'Inter,sans-serif', color:'#888', textAlign:'center', padding:32,
        }}>
          <div style={{fontSize:32}}>⚠</div>
          <div style={{fontSize:14, color:'#f0c'}}>WebGL unavailable</div>
          <div style={{fontSize:12, maxWidth:320}}>{webglError}</div>
          <Link href="/"><button style={{...btn, marginTop:8, padding:'8px 20px',
            background:'rgba(255,0,204,0.12)', border:'1px solid rgba(255,0,204,0.3)',
            color:'#f0c'}}>← Home</button></Link>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        style={{
          display:'block', width:'100vw', height:'100vh',
          cursor: mode === 'directed'
            ? (contZoom ? 'zoom-out' : 'zoom-in')
            : 'crosshair',
        }}
      />

      {/* Home */}
      <Link href="/">
        <button data-testid="button-home" style={{
          ...btn, position:'fixed', top:12, left:12, zIndex:50,
          background:'rgba(0,0,0,0.5)', border:'1px solid rgba(255,255,255,0.15)',
          padding:'6px 12px', color:'#ccc', display:'flex', alignItems:'center', gap:6,
        }}>
          <Home size={14}/> Home
        </button>
      </Link>

      {/* Mode toggle */}
      <button data-testid="button-mode-toggle" onClick={toggleMode} style={{
        ...btn,
        position:'fixed', top:12, right: panelOpen ? 336 : 12, zIndex:60,
        padding:'6px 14px', transition:'right 0.3s ease',
        background: mode==='directed' ? 'rgba(255,0,204,0.18)' : 'rgba(0,0,0,0.55)',
        border: `1px solid ${mode==='directed' ? 'rgba(255,0,204,0.5)' : 'rgba(255,255,255,0.15)'}`,
        color: mode==='directed' ? '#f9a' : '#aaa',
        fontWeight: mode==='directed' ? 600 : 400, letterSpacing:0.3,
      }}>
        {mode==='classic' ? '✦ New & Improved' : '← Classic'}
      </button>

      {/* Directed mode: zoom direction toggle */}
      {mode === 'directed' && (
        <button
          data-testid="button-zoom-dir"
          onClick={handleToggleDir}
          style={{
            ...btn,
            position:'fixed', top:50, right: panelOpen ? 336 : 12, zIndex:60,
            padding:'6px 14px', transition:'right 0.3s ease',
            background: contZoom
              ? (zoomDir==='in' ? 'rgba(0,204,255,0.2)' : 'rgba(255,160,0,0.2)')
              : 'rgba(0,0,0,0.5)',
            border: contZoom
              ? `1px solid ${zoomDir==='in' ? 'rgba(0,204,255,0.5)' : 'rgba(255,160,0,0.5)'}`
              : '1px solid rgba(255,255,255,0.12)',
            color: contZoom
              ? (zoomDir==='in' ? '#8ef' : '#fc8')
              : '#888',
          }}
        >
          {zoomDir==='in' ? '⬆ Zoom In' : '⬇ Zoom Out'}
        </button>
      )}

      {/* State badge */}
      <div style={{
        position:'fixed', bottom:14, left:14, zIndex:50,
        background:'rgba(0,0,0,0.5)', border:'1px solid rgba(255,0,204,0.2)',
        borderRadius:6, padding:'4px 10px', fontSize:11,
        fontFamily:'Roboto Mono,monospace', color:'rgba(255,0,204,0.8)',
        pointerEvents:'none',
      }}>
        {contZoom ? (zoomDir==='in' ? '→ ' : '← ') : isTweening ? '⤳ ' : ''}{STATES[currentStateIdx]?.name}
      </div>

      {/* Directed: click hint */}
      {mode === 'directed' && !contZoom && !panelOpen && (
        <div style={{
          position:'fixed', bottom:14, right:14, zIndex:50,
          fontSize:10, color:'rgba(255,255,255,0.2)',
          fontFamily:'Inter,sans-serif', pointerEvents:'none',
        }}>
          {zoomDir==='in' ? 'Click anywhere to zoom in' : 'Click anywhere to zoom out'}
        </div>
      )}

      {/* Slide-in panel */}
      <div style={{
        position:'fixed', top:0, right: panelOpen ? 0 : -340,
        width:320, height:'100dvh',
        background:'rgba(5,0,15,0.93)', backdropFilter:'blur(14px)',
        borderLeft:'1px solid rgba(255,0,204,0.15)',
        transition:'right 0.3s ease', zIndex:55,
        padding:'18px 16px', overflowY:'auto', boxSizing:'border-box',
        display:'flex', flexDirection:'column', gap:20,
        fontFamily:'Inter,sans-serif', color:'#e2e8f0',
      }}>

        <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:8}}>
          <span style={{fontWeight:700, fontSize:14, color:'#f0c', letterSpacing:0.5}}>
            {mode==='classic' ? 'CMYK Halftone · Classic' : 'CMYK Halftone · Directed'}
          </span>
          <button data-testid="button-close-panel"
            onClick={() => setPanelOpen(false)}
            style={{...btn, background:'none', color:'#666', fontSize:18, padding:0}}>✕</button>
        </div>

        {/* ── DIRECTED ── */}
        {mode === 'directed' && (<>

          {/* State jump buttons */}
          <div>
            <div style={{fontSize:10, color:'#555', marginBottom:8, textTransform:'uppercase', letterSpacing:1.2}}>
              Jump to State
            </div>
            {STATES.map((s,i) => {
              const isTarget  = i === directedStep;
              const isCurrent = i === currentStateIdx;
              return (
                <button key={i} data-testid={`button-state-${i}`}
                  onClick={() => goToStep(i)}
                  style={{
                    ...btn,
                    display:'flex', alignItems:'center', gap:10,
                    width:'100%', padding:'9px 12px', marginBottom:5,
                    background: isTarget ? 'rgba(255,0,204,0.18)' : 'rgba(255,255,255,0.04)',
                    border:`1px solid ${isTarget ? 'rgba(255,0,204,0.5)' : 'rgba(255,255,255,0.08)'}`,
                    color: isTarget ? '#f9a' : isCurrent ? '#ccc' : '#666',
                    textAlign:'left', transition:'all 0.2s',
                  }}>
                  <span style={{fontSize:10, opacity: isTarget ? 1 : 0.25}}>▶</span>
                  <span style={{flex:1}}>{i+1}. {s.name}</span>
                  <span style={{fontSize:10, fontFamily:'Roboto Mono,monospace', opacity:0.35, color:'#aaa'}}>
                    {stateMidZoom(i).toFixed(1)}×
                  </span>
                </button>
              );
            })}
          </div>

          {/* Step buttons */}
          <div>
            <div style={{fontSize:10, color:'#555', marginBottom:8, textTransform:'uppercase', letterSpacing:1.2}}>
              Step Through
            </div>
            <div style={{display:'flex', gap:8}}>
              <button data-testid="button-step-back" onClick={handleStepBackward}
                disabled={isTweening}
                style={{...btn, flex:1, padding:'14px 0', fontSize:20,
                  background:'rgba(255,255,255,0.06)',
                  border:'1px solid rgba(255,255,255,0.12)',
                  color: isTweening ? '#444' : '#aaa',
                  cursor: isTweening ? 'default' : 'pointer'}}>◀</button>
              <button data-testid="button-step-forward" onClick={handleStepForward}
                disabled={isTweening}
                style={{...btn, flex:1, padding:'14px 0', fontSize:20,
                  background: isTweening ? 'rgba(255,0,204,0.06)' : 'rgba(255,0,204,0.15)',
                  border:`1px solid ${isTweening ? 'rgba(255,0,204,0.15)' : 'rgba(255,0,204,0.4)'}`,
                  color: isTweening ? '#664' : '#f9a',
                  cursor: isTweening ? 'default' : 'pointer'}}>▶</button>
            </div>
            <div style={{fontSize:10, color:'#3a3a3a', marginTop:6, textAlign:'center'}}>
              700 ms ease-in-out · 8 s per octave free-zoom
            </div>
          </div>

        </>)}

        {/* ── CLASSIC ── */}
        {mode === 'classic' && (<>

          <div>
            <div style={{fontSize:10, color:'#555', marginBottom:8, textTransform:'uppercase', letterSpacing:1.2}}>
              Zoom States
            </div>
            {STATES.map((s,i) => {
              const active = i === currentStateIdx;
              return (
                <div key={i} style={{
                  padding:'7px 10px', marginBottom:4, borderRadius:6, fontSize:12,
                  background: active ? 'rgba(255,0,204,0.12)' : 'rgba(255,255,255,0.03)',
                  border:`1px solid ${active ? 'rgba(255,0,204,0.4)' : 'rgba(255,255,255,0.07)'}`,
                  color: active ? '#f0c' : '#666', transition:'all 0.25s',
                  display:'flex', alignItems:'center', gap:8,
                }}>
                  <span style={{opacity: active ? 1 : 0.3, fontSize:8}}>▶</span>
                  <span style={{opacity: active ? 1 : 0.5}}>{i+1}. {s.name}</span>
                </div>
              );
            })}
          </div>

          <div>
            <div style={{fontSize:10, color:'#555', marginBottom:8, textTransform:'uppercase', letterSpacing:1.2}}>
              Auto Zoom
            </div>
            <button data-testid="button-auto-zoom"
              onClick={() => setAutoZoom(v => { autoZoomRef.current = !v; return !v; })}
              style={{...btn, width:'100%', padding:'9px',
                border:`1px solid ${autoZoom ? 'rgba(255,0,204,0.45)' : 'rgba(255,255,255,0.1)'}`,
                background: autoZoom ? 'rgba(255,0,204,0.12)' : 'rgba(255,255,255,0.05)',
                color: autoZoom ? '#f0c' : '#888'}}>
              {autoZoom ? '⏸  Stop' : '▶  Start auto-zoom'}
            </button>
          </div>

          <div>
            <div style={{display:'flex', justifyContent:'space-between', marginBottom:6}}>
              <span style={{fontSize:10, color:'#555', textTransform:'uppercase', letterSpacing:1.2}}>Zoom Speed</span>
              <span style={{fontSize:11, fontFamily:'Roboto Mono,monospace', color:'#aaa'}}>{zoomSpeed.toFixed(2)}×</span>
            </div>
            <input data-testid="slider-zoom-speed" type="range" min={0.1} max={5} step={0.05}
              value={zoomSpeed}
              onChange={e => { const v=parseFloat(e.target.value); setZoomSpeed(v); zoomSpeedRef.current=v; }}
              style={{width:'100%', accentColor:'#f0c'}}/>
          </div>

        </>)}

        {/* ── SHARED ── */}
        <div>
          <div style={{display:'flex', justifyContent:'space-between', marginBottom:6}}>
            <span style={{fontSize:10, color:'#555', textTransform:'uppercase', letterSpacing:1.2}}>Dot Density</span>
            <span style={{fontSize:11, fontFamily:'Roboto Mono,monospace', color:'#aaa'}}>{dotScale}</span>
          </div>
          <input data-testid="slider-dot-density" type="range" min={20} max={120} step={1}
            value={dotScale}
            onChange={e => { const v=parseInt(e.target.value); setDotScale(v); dotScaleRef.current=v; }}
            style={{width:'100%', accentColor:'#f0c'}}/>
          <div style={{fontSize:10, color:'#444', marginTop:4}}>Lower = coarser dots</div>
        </div>

        <button data-testid="button-reset" onClick={handleReset} style={{
          ...btn, padding:'9px',
          border:'1px solid rgba(255,255,255,0.1)',
          background:'rgba(255,255,255,0.04)', color:'#888',
        }}>Reset Zoom &amp; Pan</button>

        <div style={{marginTop:'auto', fontSize:10, color:'#3a3a3a', lineHeight:1.8}}>
          {mode === 'classic' ? <>
            Scroll — zoom · Click — pan to point<br/>Double-tap — toggle panel
          </> : <>
            Click — start / stop zoom<br/>
            ⬆/⬇ button — reverse direction<br/>
            Double-tap — toggle panel · Scroll — free zoom
          </>}
        </div>
      </div>
    </div>
  );
}
