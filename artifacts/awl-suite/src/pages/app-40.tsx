import React, { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "wouter";
import { Home, Play, Download, Image as ImageIcon, Lock, Unlock } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// ============================================================================
// HUE PHASE TRANSITION ENGINE
// WebGL2 Ginzburg-Landau tonal transformation for photographs.
//
// SECOND-FIELD MODULAR SEAM:
//   loadPhotoToGPU() accepts any HTMLImageElement or HTMLCanvasElement.
//   photoTextureBRef is reserved for a second input source (generated pattern,
//   second photo, etc.). To activate: load into photoTextureBRef, add
//   u_photoTextureB uniform to shaders, blend inside SIMULATION_FRAG.
//   Nothing downstream (physics loop, FBOs, UI sliders) changes.
// ============================================================================

// ── SHADERS ──────────────────────────────────────────────────────────────────

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_uv;
void main() {
    v_uv = (a_position + 1.0) * 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const SIMULATION_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_phiTexture;
uniform sampler2D u_photoTexture;
// SECOND FIELD SLOT: uniform sampler2D u_photoTextureB;
// SECOND FIELD SLOT: uniform float u_blendAB; // 0=A only, 1=B only

uniform vec2 u_resolution;
uniform float u_T1;
uniform float u_T2;
uniform float u_w;
uniform float u_chaos;
uniform float u_coherence;
uniform float u_dt;
uniform float u_seed;
uniform float u_lockS;
uniform float u_lockM;
uniform float u_lockH;
uniform float u_init;
uniform float u_photoInfluence;
uniform float u_spatialScale; // 1=pixel-grain, 10=medium, 25+=macro blobs

float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031 + u_seed);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z) * 2.0 - 1.0;
}

void main() {
    vec4 photo = texture(u_photoTexture, v_uv);
    float L = dot(photo.rgb, vec3(0.299, 0.587, 0.114));

    // Init pass: seed phi from photo luminance on GPU — no CPU roundtrip needed
    if (u_init > 0.5) {
        outColor = vec4(clamp(L * 2.0 - 1.0, -1.0, 1.0), 0.0, 0.0, 1.0);
        return;
    }

    vec2 texel = (1.0 / u_resolution) * u_spatialScale;
    float c  = texture(u_phiTexture, v_uv).r;
    float n  = texture(u_phiTexture, v_uv + vec2(0.0,   texel.y)).r;
    float s  = texture(u_phiTexture, v_uv + vec2(0.0,  -texel.y)).r;
    float e  = texture(u_phiTexture, v_uv + vec2( texel.x, 0.0)).r;
    float ww = texture(u_phiTexture, v_uv + vec2(-texel.x, 0.0)).r;
    float nw = texture(u_phiTexture, v_uv + vec2(-texel.x,  texel.y)).r;
    float ne = texture(u_phiTexture, v_uv + vec2( texel.x,  texel.y)).r;
    float sw = texture(u_phiTexture, v_uv + vec2(-texel.x, -texel.y)).r;
    float se = texture(u_phiTexture, v_uv + vec2( texel.x, -texel.y)).r;

    float laplacian = 0.5*(n+s+e+ww) + 0.25*(nw+ne+sw+se) - 3.0*c;

    float Ws = 1.0 - smoothstep(u_T1 - u_w, u_T1 + u_w, L);
    float Wh = smoothstep(u_T2 - u_w, u_T2 + u_w, L);
    float Wm = smoothstep(u_T1 - u_w, u_T1 + u_w, L) * (1.0 - smoothstep(u_T2 - u_w, u_T2 + u_w, L));

    float B_sm = Ws * Wm * 4.0;
    float B_mh = Wm * Wh * 4.0;
    float M = (1.0-u_lockS)*Ws + (1.0-u_lockM)*Wm + (1.0-u_lockH)*Wh + (B_sm+B_mh)*1.5;

    float eta = hash(gl_FragCoord.xy);
    float Mg   = mix(1.0, M, u_photoInfluence);
    float dPhi = Mg * (u_coherence * laplacian - (c*c*c - c) + u_chaos * eta);

    outColor = vec4(clamp(c + dPhi * u_dt, -1.5, 1.5), 0.0, 0.0, 1.0);
}`;

const DISPLAY_FRAG = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_phiTexture;
uniform sampler2D u_photoTexture;
uniform float u_T1;
uniform float u_T2;
uniform float u_w;
uniform int u_displayMode; // 0=composite 1=phi field 2=original

vec3 rgb2hsl(vec3 c) {
    float cMin = min(min(c.r,c.g),c.b);
    float cMax = max(max(c.r,c.g),c.b);
    float delta = cMax - cMin;
    float h = 0.0, s = 0.0;
    float l = (cMax + cMin) * 0.5;
    if (delta > 0.0001) {
        s = l < 0.5 ? delta/(cMax+cMin) : delta/(2.0-cMax-cMin);
        if      (c.r >= cMax) h = (c.g-c.b)/delta + (c.g < c.b ? 6.0 : 0.0);
        else if (c.g >= cMax) h = (c.b-c.r)/delta + 2.0;
        else                  h = (c.r-c.g)/delta + 4.0;
        h /= 6.0;
    }
    return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t) {
    if (t < 0.0) t += 1.0;
    if (t > 1.0) t -= 1.0;
    if (t < 1.0/6.0) return p + (q-p)*6.0*t;
    if (t < 1.0/2.0) return q;
    if (t < 2.0/3.0) return p + (q-p)*(2.0/3.0-t)*6.0;
    return p;
}
vec3 hsl2rgb(vec3 c) {
    if (c.y == 0.0) return vec3(c.z);
    float q = c.z < 0.5 ? c.z*(1.0+c.y) : c.z+c.y-c.z*c.y;
    float p = 2.0*c.z - q;
    return vec3(hue2rgb(p,q,c.x+1.0/3.0), hue2rgb(p,q,c.x), hue2rgb(p,q,c.x-1.0/3.0));
}

void main() {
    vec4 photo = texture(u_photoTexture, v_uv);
    float phi  = texture(u_phiTexture, v_uv).r;

    if (u_displayMode == 2) { outColor = photo; return; }
    if (u_displayMode == 1) {
        vec3 col = phi < 0.0
            ? mix(vec3(0.0), vec3(0.0, 0.8, 1.0), -phi)
            : mix(vec3(0.0), vec3(1.0, 0.5, 0.0),  phi);
        outColor = vec4(col, 1.0);
        return;
    }

    float L  = dot(photo.rgb, vec3(0.299, 0.587, 0.114));
    float Ws = 1.0 - smoothstep(u_T1-u_w, u_T1+u_w, L);
    float Wh = smoothstep(u_T2-u_w, u_T2+u_w, L);
    float Wm = smoothstep(u_T1-u_w, u_T1+u_w, L) * (1.0 - smoothstep(u_T2-u_w, u_T2+u_w, L));
    float bridge = (Ws*Wm + Wm*Wh) * 4.0;

    vec3 hsl = rgb2hsl(photo.rgb);
    hsl.x = fract(hsl.x + phi * 0.25 * bridge);
    hsl.y = clamp(hsl.y + phi * 0.3  * bridge, 0.0, 1.0);
    hsl.z = clamp(hsl.z + phi * 0.1  * (1.0 + bridge), 0.0, 1.0);

    outColor = vec4(hsl2rgb(hsl), 1.0);
}`;

// ── COMPONENT ─────────────────────────────────────────────────────────────────

export default function HuePhaseTransition() {

    // ── UI STATE (drives React renders) ───────────────────────────────────────
    const [T1, setT1]               = useState(0.33);
    const [T2, setT2]               = useState(0.66);
    const [bridgeWidth, setBW]      = useState(0.08);
    const [chaos, setChaos]         = useState(0.05);
    const [coherence, setCoherence] = useState(0.35);
    const [iterations, setIter]     = useState(10);
    const [spatialScale, setScale]  = useState(10);
    const [photoInfluence, setInfl] = useState(1.0);
    const [lockS, setLockS]         = useState(false);
    const [lockM, setLockM]         = useState(false);
    const [lockH, setLockH]         = useState(false);
    const [displayMode, setDM]      = useState(0);
    const [isProcessing, setProc]   = useState(false);
    const [imageLoaded, setLoaded]  = useState(false);
    const [exportStatus, setExportStatus] = useState<"idle" | "running" | "done" | "error">("idle");

    // ── GL PARAM REFS (stale-closure-safe — always current in GL callbacks) ──
    const T1Ref     = useRef(0.33);
    const T2Ref     = useRef(0.66);
    const bwRef     = useRef(0.08);
    const chaosRef  = useRef(0.05);
    const cohRef    = useRef(0.35);
    const iterRef   = useRef(10);
    const scaleRef  = useRef(10);
    const inflRef   = useRef(1.0);
    const lockSRef  = useRef(false);
    const lockMRef  = useRef(false);
    const lockHRef  = useRef(false);
    const dmRef     = useRef(0);

    // ── WEBGL REFS ────────────────────────────────────────────────────────────
    const canvasRef        = useRef<HTMLCanvasElement>(null);
    const glRef            = useRef<WebGL2RenderingContext | null>(null);
    const simProgRef       = useRef<WebGLProgram | null>(null);
    const dispProgRef      = useRef<WebGLProgram | null>(null);
    const photoTexRef      = useRef<WebGLTexture | null>(null);
    // SECOND FIELD SLOT: photoTexBRef reserved for future second-field input
    const photoTexBRef     = useRef<WebGLTexture | null>(null); // unused until second field
    const texRef           = useRef<[WebGLTexture|null,WebGLTexture|null]>([null,null]);
    const fboRef           = useRef<[WebGLFramebuffer|null,WebGLFramebuffer|null]>([null,null]);
    const curFboRef        = useRef(0);
    const dimsRef          = useRef({ w: 512, h: 512 });

    // Cached uniform locations — avoids getUniformLocation inside hot loops
    const simUni  = useRef<Record<string,WebGLUniformLocation|null>>({});
    const dispUni = useRef<Record<string,WebGLUniformLocation|null>>({});

    // ── SHADER HELPERS ────────────────────────────────────────────────────────
    const compileShader = (gl: WebGL2RenderingContext, type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
            console.error("Shader error:", gl.getShaderInfoLog(s));
            return null;
        }
        return s;
    };

    const createProgram = (gl: WebGL2RenderingContext, vs: string, fs: string) => {
        const v = compileShader(gl, gl.VERTEX_SHADER, vs);
        const f = compileShader(gl, gl.FRAGMENT_SHADER, fs);
        if (!v || !f) return null;
        const p = gl.createProgram()!;
        gl.attachShader(p, v); gl.attachShader(p, f);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            console.error("Link error:", gl.getProgramInfoLog(p));
            return null;
        }
        return p;
    };

    const cacheUniforms = (
        gl: WebGL2RenderingContext,
        prog: WebGLProgram,
        names: string[],
        store: React.MutableRefObject<Record<string, WebGLUniformLocation|null>>
    ) => {
        names.forEach(n => { store.current[n] = gl.getUniformLocation(prog, n); });
    };

    // ── PING-PONG FBO SETUP ───────────────────────────────────────────────────
    const setupFBOs = useCallback((gl: WebGL2RenderingContext, w: number, h: number) => {
        dimsRef.current = { w, h };
        gl.getExtension("EXT_color_buffer_float");
        for (let i = 0; i < 2; i++) {
            if (texRef.current[i]) gl.deleteTexture(texRef.current[i]);
            if (fboRef.current[i]) gl.deleteFramebuffer(fboRef.current[i]);
            const tex = gl.createTexture()!;
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            texRef.current[i] = tex;
            const fbo = gl.createFramebuffer()!;
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            fboRef.current[i] = fbo;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }, []);

    // ── DISPLAY RENDER (reads refs — never stale) ─────────────────────────────
    const renderDisplay = useCallback((gl: WebGL2RenderingContext) => {
        if (!dispProgRef.current) return;
        const { w, h } = dimsRef.current;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(dispProgRef.current);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texRef.current[curFboRef.current]);
        gl.uniform1i(dispUni.current["u_phiTexture"], 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, photoTexRef.current);
        gl.uniform1i(dispUni.current["u_photoTexture"], 1);
        gl.uniform1f(dispUni.current["u_T1"], T1Ref.current);
        gl.uniform1f(dispUni.current["u_T2"], T2Ref.current);
        gl.uniform1f(dispUni.current["u_w"],  bwRef.current);
        gl.uniform1i(dispUni.current["u_displayMode"], dmRef.current);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
    }, []);

    // ── SIMULATION RUN (reads refs — never stale) ─────────────────────────────
    const runSimulation = useCallback((gl: WebGL2RenderingContext, steps: number) => {
        if (!simProgRef.current) return;
        setProc(true);
        const { w, h } = dimsRef.current;
        gl.viewport(0, 0, w, h);
        gl.useProgram(simProgRef.current);

        // Static uniforms for this run
        gl.uniform2f(simUni.current["u_resolution"], w, h);
        gl.uniform1f(simUni.current["u_T1"],        T1Ref.current);
        gl.uniform1f(simUni.current["u_T2"],        T2Ref.current);
        gl.uniform1f(simUni.current["u_w"],         bwRef.current);
        gl.uniform1f(simUni.current["u_chaos"],     chaosRef.current);
        gl.uniform1f(simUni.current["u_coherence"], cohRef.current);
        gl.uniform1f(simUni.current["u_dt"],        0.15);
        gl.uniform1f(simUni.current["u_lockS"],       lockSRef.current ? 1.0 : 0.0);
        gl.uniform1f(simUni.current["u_lockM"],       lockMRef.current ? 1.0 : 0.0);
        gl.uniform1f(simUni.current["u_lockH"],       lockHRef.current ? 1.0 : 0.0);
        gl.uniform1f(simUni.current["u_spatialScale"],   scaleRef.current);
        gl.uniform1f(simUni.current["u_photoInfluence"], inflRef.current);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, photoTexRef.current);
        gl.uniform1i(simUni.current["u_photoTexture"], 1);

        // GPU init pass — seeds phi from photo luminance
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboRef.current[0]);
        gl.uniform1f(simUni.current["u_init"], 1.0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.uniform1f(simUni.current["u_init"], 0.0);
        curFboRef.current = 0;

        // Synchronous ping-pong physics passes
        let src = 0;
        for (let i = 0; i < steps; i++) {
            const dst = 1 - src;
            gl.bindFramebuffer(gl.FRAMEBUFFER, fboRef.current[dst]);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texRef.current[src]);
            gl.uniform1i(simUni.current["u_phiTexture"], 0);
            gl.uniform1f(simUni.current["u_seed"], Math.random() * 100.0);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            src = dst;
        }
        curFboRef.current = src;
        renderDisplay(gl);
        setProc(false);
    }, [renderDisplay]);

    // ── LOAD PHOTO → GPU ──────────────────────────────────────────────────────
    const loadPhotoToGPU = useCallback((gl: WebGL2RenderingContext, src: HTMLImageElement | HTMLCanvasElement) => {
        const w = src.width, h = src.height;
        if (photoTexRef.current) gl.deleteTexture(photoTexRef.current);
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);   // correct photo orientation
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        photoTexRef.current = tex;
        const canvas = canvasRef.current!;
        canvas.width = w; canvas.height = h;
        setupFBOs(gl, w, h);
        setLoaded(true);
        // Seed phi and render display only — no physics passes on load
        curFboRef.current = 0;
        renderDisplay(gl);
    }, [setupFBOs, runSimulation]);

    // ── GL INIT ───────────────────────────────────────────────────────────────
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
        if (!gl) { console.error("WebGL2 not available"); return; }
        glRef.current = gl;

        // Quad geometry + VAO
        const vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);

        simProgRef.current  = createProgram(gl, VERTEX_SHADER, SIMULATION_FRAG);
        dispProgRef.current = createProgram(gl, VERTEX_SHADER, DISPLAY_FRAG);

        [simProgRef.current, dispProgRef.current].forEach(p => {
            if (!p) return;
            const loc = gl.getAttribLocation(p, "a_position");
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        });

        // Cache all uniform locations once
        if (simProgRef.current) cacheUniforms(gl, simProgRef.current, [
            "u_phiTexture","u_photoTexture","u_resolution",
            "u_T1","u_T2","u_w","u_chaos","u_coherence","u_dt","u_seed",
            "u_lockS","u_lockM","u_lockH","u_init","u_spatialScale","u_photoInfluence"
        ], simUni);
        if (dispProgRef.current) cacheUniforms(gl, dispProgRef.current, [
            "u_phiTexture","u_photoTexture","u_T1","u_T2","u_w","u_displayMode"
        ], dispUni);

        // Default gradient placeholder
        const tmp = document.createElement("canvas");
        tmp.width = tmp.height = 1024;
        const tc = tmp.getContext("2d")!;
        const gr = tc.createLinearGradient(0, 0, 1024, 1024);
        gr.addColorStop(0,   "#081b26");
        gr.addColorStop(0.5, "#8a4f20");
        gr.addColorStop(1,   "#f4ecc2");
        tc.fillStyle = gr; tc.fillRect(0, 0, 1024, 1024);
        tc.strokeStyle = "#fff"; tc.lineWidth = 8;
        tc.beginPath(); tc.arc(512, 512, 300, 0, Math.PI*2); tc.stroke();
        loadPhotoToGPU(gl, tmp);
    }, [loadPhotoToGPU]);

    // ── FILE UPLOAD ───────────────────────────────────────────────────────────
    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !glRef.current) return;
        const reader = new FileReader();
        reader.onload = ev => {
            const img = new Image();
            img.onload = () => loadPhotoToGPU(glRef.current!, img);
            img.src = ev.target?.result as string;
        };
        reader.readAsDataURL(file);
    };

    // ── SETTER HELPERS (keep ref + state in sync) ─────────────────────────────
    const setT1Safe = (v: number) => {
        const safe = Math.min(v, T2Ref.current - 0.05);
        T1Ref.current = safe; setT1(safe);
        if (glRef.current) renderDisplay(glRef.current);
    };
    const setT2Safe = (v: number) => {
        const safe = Math.max(v, T1Ref.current + 0.05);
        T2Ref.current = safe; setT2(safe);
        if (glRef.current) renderDisplay(glRef.current);
    };
    const setBWSafe = (v: number) => { bwRef.current = v;  setBW(v);  if (glRef.current) renderDisplay(glRef.current); };
    const setChaosSafe  = (v: number) => { chaosRef.current  = v; setChaos(v); };
    const setCohSafe    = (v: number) => { cohRef.current    = v; setCoherence(v); };
    const setIterSafe   = (v: number) => { iterRef.current  = v; setIter(v); };
    const setScaleSafe  = (v: number) => { scaleRef.current = v; setScale(v); };
    const setInflSafe   = (v: number) => { inflRef.current  = v; setInfl(v); };
    const setLockSSafe  = (v: boolean) => { lockSRef.current = v; setLockS(v); };
    const setLockMSafe  = (v: boolean) => { lockMRef.current = v; setLockM(v); };
    const setLockHSafe  = (v: boolean) => { lockHRef.current = v; setLockH(v); };
    const setDMSafe     = (v: number)  => { dmRef.current    = v; setDM(v); if (glRef.current) renderDisplay(glRef.current); };

    // ── EXPORT ────────────────────────────────────────────────────────────────
    const DEFAULTS = {
        t1: 0.33, t2: 0.66, bw: 0.08, chaos: 0.05,
        coh: 0.35, iter: 10, scale: 10, infl: 1.0,
    };

    const handleReset = useCallback(() => {
        const gl = glRef.current;
        if (!gl || !photoTexRef.current) return;
        // Reset all sliders to defaults
        setT1Safe(DEFAULTS.t1); setT2Safe(DEFAULTS.t2); setBWSafe(DEFAULTS.bw);
        setChaosSafe(DEFAULTS.chaos); setCohSafe(DEFAULTS.coh);
        setIterSafe(DEFAULTS.iter); setScaleSafe(DEFAULTS.scale); setInflSafe(DEFAULTS.infl);
        setLockS(false); setLockM(false); setLockH(false);
        lockSRef.current = false; lockMRef.current = false; lockHRef.current = false;
        // Clear both phi FBOs to zero — phi=0 means composite shows original photo
        const { w, h } = dimsRef.current;
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboRef.current[0]);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboRef.current[1]);
        gl.clear(gl.COLOR_BUFFER_BIT);
        curFboRef.current = 0;
        renderDisplay(gl);
    }, [renderDisplay]);

    const handleExport = () => {
        const canvas = canvasRef.current;
        const gl = glRef.current;
        if (!canvas || !gl) return;
        setExportStatus("running");
        try {
            // Match the working reference app: capture the visible WebGL frame,
            // convert it through a regular 2D canvas, then share its JPEG file.
            renderDisplay(gl);
            gl.finish();
            const width = canvas.width;
            const height = canvas.height;
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            const pixels = new Uint8Array(width * height * 4);
            gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

            const row = new Uint8Array(width * 4);
            for (let y = 0; y < Math.floor(height / 2); y++) {
                const top = y * width * 4;
                const bottom = (height - 1 - y) * width * 4;
                row.set(pixels.subarray(top, top + width * 4));
                pixels.copyWithin(top, bottom, bottom + width * 4);
                pixels.set(row, bottom);
            }

            const saveCanvas = document.createElement("canvas");
            saveCanvas.width = width;
            saveCanvas.height = height;
            const ctx = saveCanvas.getContext("2d")!;
            const imageData = ctx.createImageData(width, height);
            imageData.data.set(pixels);
            ctx.putImageData(imageData, 0, 0);
            const filename = `HOUGH-Transform-${Date.now()}.jpg`;

            saveCanvas.toBlob(async (blob) => {
                if (!blob) {
                    setExportStatus("error");
                    setTimeout(() => setExportStatus("idle"), 3000);
                    return;
                }
                try {
                    const file = new File([blob], filename, { type: "image/jpeg" });
                    if (navigator.share && navigator.canShare?.({ files: [file] })) {
                        await navigator.share({ files: [file], title: "HOUGH Transform Photo" });
                    } else {
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = filename;
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 2000);
                    }
                    setExportStatus("done");
                } catch {
                    setExportStatus("error");
                }
                setTimeout(() => setExportStatus("idle"), 3000);
            }, "image/jpeg", 0.95);
        } catch {
            setExportStatus("error");
            setTimeout(() => setExportStatus("idle"), 3000);
        }
    };

    // ── RENDER ────────────────────────────────────────────────────────────────
    return (
        <div className="flex h-screen w-full bg-[#0d1117] text-[#c9d1d9] overflow-hidden font-sans select-none">

            {/* Canvas area */}
            <div className="flex-1 flex flex-col relative h-full min-w-0">
                <div className="h-14 border-b border-white/10 px-4 flex items-center justify-between bg-[#161b22]/90 backdrop-blur z-10 shrink-0">
                    <div className="flex items-center gap-3">
                        <Link href="/">
                            <Button size="icon" className="bg-[#f97316] hover:bg-[#fb923c] text-white w-9 h-9 shrink-0">
                                <Home className="w-4 h-4" />
                            </Button>
                        </Link>
                        <h1 className="font-semibold text-white tracking-wide text-sm md:text-base truncate">
                            HOUGH TRANSFORM PHOTO EXP
                        </h1>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            onClick={handleReset}
                            disabled={!imageLoaded}
                            variant="outline"
                            className="border-yellow-500/60 text-yellow-400 hover:bg-yellow-500/10 gap-2 text-sm"
                        >
                            ↺ Reset
                        </Button>
                        <Button
                            onClick={() => glRef.current && runSimulation(glRef.current, iterRef.current)}
                            disabled={isProcessing || !imageLoaded}
                            className="bg-blue-600 hover:bg-blue-500 text-white gap-2 font-medium text-sm"
                        >
                            <Play className="w-4 h-4 fill-white" />
                            Run {iterations}
                        </Button>
                        <Button
                            onClick={handleExport}
                            disabled={!imageLoaded || exportStatus === "running"}
                            variant="outline"
                            className={
                                exportStatus === "done"
                                    ? "border-green-500/70 text-green-300 hover:bg-green-500/10 gap-2 text-sm"
                                    : exportStatus === "error"
                                        ? "border-red-500/70 text-red-300 hover:bg-red-500/10 gap-2 text-sm"
                                        : "border-white/20 text-white hover:bg-white/10 gap-2 text-sm"
                            }
                        >
                            <Download className="w-4 h-4" />
                            {exportStatus === "running" ? "Exporting…" : exportStatus === "done" ? "✓ Saved" : exportStatus === "error" ? "✗ Failed" : "Export JPEG"}
                        </Button>
                    </div>
                </div>

                <div className="flex-1 flex items-center justify-center bg-black overflow-hidden">
                    <canvas ref={canvasRef} className="max-w-full max-h-full object-contain shadow-2xl" />
                </div>
            </div>

            {/* Controls sidebar */}
            <div className="w-72 md:w-80 border-l border-white/10 bg-[#161b22]/95 p-4 flex flex-col gap-4 overflow-y-auto shrink-0">

                {/* Photo load */}
                <Card className="bg-white/5 border-white/10 p-3">
                    <p className="text-xs font-semibold uppercase text-gray-400 mb-2">Photo</p>
                    <label className="flex items-center justify-center gap-2 w-full p-2 bg-white/10 hover:bg-white/15 rounded cursor-pointer border border-white/10 text-sm font-medium text-white transition">
                        <ImageIcon className="w-4 h-4" /> Load Photo
                        <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                    </label>
                </Card>

                {/* Tonal zones */}
                <div className="flex flex-col gap-3">
                    <p className="text-xs font-semibold uppercase text-gray-400">Tonal Zones</p>
                    {[
                        { label: "T1 — Shadow / Midtone", val: T1, set: setT1Safe, min: 0.05, max: 0.88 },
                        { label: "T2 — Midtone / Highlight", val: T2, set: setT2Safe, min: 0.12, max: 0.95 },
                        { label: "Bridge Width", val: bridgeWidth, set: setBWSafe, min: 0.01, max: 0.25 },
                    ].map(({ label, val, set, min, max }) => (
                        <div key={label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                                <span className="text-gray-300">{label}</span>
                                <span className="text-blue-400 font-mono">{val.toFixed(2)}</span>
                            </div>
                            <Slider value={[val]} min={min} max={max} step={0.01} onValueChange={([v]) => set(v)} />
                        </div>
                    ))}
                </div>

                {/* Zone locks */}
                <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                    <p className="text-xs font-semibold uppercase text-gray-400">Zone Locks</p>
                    <div className="grid grid-cols-3 gap-2">
                        {([
                            ["Shadow", lockS, setLockSSafe],
                            ["Mid",    lockM, setLockMSafe],
                            ["High",   lockH, setLockHSafe],
                        ] as [string, boolean, (v: boolean) => void][]).map(([label, locked, toggle]) => (
                            <Button
                                key={label}
                                variant={locked ? "destructive" : "secondary"}
                                size="sm"
                                onClick={() => toggle(!locked)}
                                className="text-xs gap-1"
                            >
                                {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                {label}
                            </Button>
                        ))}
                    </div>
                </div>

                {/* Physics */}
                <div className="flex flex-col gap-3 pt-2 border-t border-white/10">
                    <p className="text-xs font-semibold uppercase text-gray-400">Ginzburg-Landau Physics</p>
                    {[
                        { label: "Photo Influence", val: photoInfluence, set: setInflSafe,  min: 0,    max: 1.0,  step: 0.05 },
                        { label: "Macro Scale",     val: spatialScale,   set: setScaleSafe, min: 1,    max: 80,   step: 1    },
                        { label: "Chaos σ",         val: chaos,          set: setChaosSafe, min: 0,    max: 3.0,  step: 0.05 },
                        { label: "Coherence D",     val: coherence,      set: setCohSafe,   min: 0.01, max: 2.0,  step: 0.01 },
                        { label: "Passes N",        val: iterations,     set: setIterSafe,  min: 1,    max: 300,  step: 1    },
                    ].map(({ label, val, set, min, max, step }) => (
                        <div key={label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                                <span className="text-gray-300">{label}</span>
                                <span className="text-blue-400 font-mono">{typeof val === 'number' && val < 10 && step < 1 ? val.toFixed(2) : val}</span>
                            </div>
                            <Slider
                                value={[val]} min={min} max={max} step={step}
                                onValueChange={([v]) => set(v)}
                                onValueCommit={([v]) => {
                                    set(v);
                                    if (glRef.current && imageLoaded) runSimulation(glRef.current, iterRef.current);
                                }}
                            />
                        </div>
                    ))}
                </div>

                {/* Presets */}
                <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                    <p className="text-xs font-semibold uppercase text-gray-400">Presets</p>
                    <p className="text-xs text-gray-400 font-medium">— Macro (Chaos=0) —</p>
                    <div className="grid grid-cols-2 gap-2">
                        {([
                            { name: "⬛ Macro",   t1:0.33, t2:0.66, bw:0.30, ch:0.0,  co:0.8,  n:200, sc:40, infl:0.1  },
                            { name: "🌊 Blobs",   t1:0.30, t2:0.70, bw:0.25, ch:0.0,  co:0.5,  n:150, sc:25, infl:0.2  },
                            { name: "⚡ Border",  t1:0.25, t2:0.75, bw:0.35, ch:0.05, co:1.0,  n:250, sc:50, infl:0.05 },
                            { name: "🔵 Domain",  t1:0.20, t2:0.80, bw:0.40, ch:0.0,  co:1.2,  n:300, sc:60, infl:0.0  },
                        ] as const).map(p => (
                            <Button key={p.name} variant="outline" size="sm"
                                className="text-xs border-blue-500/40 text-blue-300 hover:bg-blue-500/10"
                                onClick={() => { setT1Safe(p.t1); setT2Safe(p.t2); setBWSafe(p.bw);
                                    setChaosSafe(p.ch); setCohSafe(p.co); setIterSafe(p.n); setScaleSafe(p.sc); setInflSafe(p.infl); }}>
                                {p.name}
                            </Button>
                        ))}
                    </div>
                    <p className="text-xs text-gray-400 font-medium mt-1">— Noise Texture —</p>
                    <div className="grid grid-cols-2 gap-2">
                        {([
                            { name: "💎 Crystal",    t1:0.25, t2:0.75, bw:0.25, ch:1.3,  co:0.06, n:100, sc:18, infl:1.0 },
                            { name: "🛢 Oil/Water",  t1:0.30, t2:0.70, bw:0.22, ch:0.9,  co:0.20, n:80,  sc:25, infl:1.0 },
                            { name: "🌫 Grain",      t1:0.33, t2:0.66, bw:0.15, ch:0.65, co:0.04, n:60,  sc:3,  infl:1.0 },
                            { name: "⬜ Hi-Con",     t1:0.05, t2:0.95, bw:0.40, ch:1.1,  co:0.12, n:120, sc:22, infl:1.0 },
                        ] as const).map(p => (
                            <Button key={p.name} variant="outline" size="sm"
                                className="text-xs border-white/20 text-gray-300 hover:bg-white/10"
                                onClick={() => { setT1Safe(p.t1); setT2Safe(p.t2); setBWSafe(p.bw);
                                    setChaosSafe(p.ch); setCohSafe(p.co); setIterSafe(p.n); setScaleSafe(p.sc); setInflSafe(p.infl); }}>
                                {p.name}
                            </Button>
                        ))}
                    </div>
                    <p className="text-xs text-gray-500 leading-tight">↺ Reset first, then Run. Blue = macro domains. Gray = noise texture.</p>
                </div>

                {/* Display mode */}
                <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                    <p className="text-xs font-semibold uppercase text-gray-400">Display</p>
                    <div className="grid grid-cols-3 gap-1">
                        {(["Photo","Phi","Original"] as const).map((label, i) => (
                            <Button
                                key={label}
                                variant={displayMode === i ? "default" : "outline"}
                                size="sm"
                                className="text-xs"
                                onClick={() => setDMSafe(i)}
                            >
                                {label}
                            </Button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
