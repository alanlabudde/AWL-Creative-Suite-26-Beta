/**
 * App 36 — Semi Custom Fractal
 *
 * WebGL fractal engine with:
 *  - Formula slots: Slot A (operation on z), Slot B (c combination), Slot C (extra ingredient)
 *  - 6 behaviour toggles (fold, log-polar, alternating, distance blend, zoom-jump, escape-hybrid)
 *  - Click-to-zoom with journey history + back navigation
 *  - Pinch / scroll zoom
 *  - Journey playback (cinematic replay of all zoom steps)
 *  - High-res video export via MediaRecorder
 *  - Square tessellation mosaic mode
 *  - Julia / Mandelbrot toggle with adjustable c
 *  - Save / load formula preset to localStorage
 *  - Natural organic colour palette
 */

import { useEffect, useRef, useState, useCallback, useMemo, useContext } from 'react';
import { initIsing, seedRandom as iSeedRandom, seedUniform, seedStripes as iSeedStripes, seedFromPhotoRGB, seedPhotoColour, seedFromFractal, seedFractalColour, stepIsing, resetFlowMap, IsingSetup } from '../ising';
import { FineSlider } from '../ising-ui';
import { BehToggle, FractalButton, FractalSessionClock } from '../components/fractal-controls';
import { createFractalFrameScheduler, createRenderSignal, type FractalFrameScheduler } from '../lib/fractal-render-runtime';
import { DETAIL_REVEAL_GLSL } from '../lib/fractal-detail-reveal';
import { createDefaultSplice, normalizeSplice, compileSpliceSteps, resolveSpliceStep, SPLICE_GLSL, type SpliceSettings } from '../lib/fractal-splice';
import { collatzCosineExtension } from '../lib/collatz-cosine-map';
import { FractalSpliceEditor } from '../components/fractal-splice-editor';

// ── ISING presets — phase-transition zone parameter snapshots ─────────────────
// Each preset sets mode explicitly. noiseOnly=true seeds from random noise instead
// of the last photo — required for natural fractal domain formation.
const ISING_PRESETS = [
  // Heisenberg KT zone — vortex flow, photo blobs morph like lava
  { label: 'Flow',    mode:'heisenberg' as const, tX:0.80, tY:0.80, tZ:0.80, pin:0.25, bl:1.0, ct:1.0, ps:8,  rng:2,  flowDt:0.003, noiseOnly:false },
  { label: 'Vortex',  mode:'heisenberg' as const, tX:1.20, tY:1.20, tZ:1.20, pin:0.10, bl:1.0, ct:0.9, ps:8,  rng:4,  flowDt:0.004, noiseOnly:false },
  { label: 'Lace',    mode:'ising'      as const, tX:2.27, tY:2.27, tZ:2.27, pin:0.15, bl:1.0, ct:1.0, ps:8,  rng:8,  flowDt:0.003, noiseOnly:false },
  { label: 'Bubbles', mode:'ising'      as const, tX:2.70, tY:2.70, tZ:2.70, pin:0.30, bl:1.0, ct:1.0, ps:8,  rng:16, flowDt:0.004, noiseOnly:false },
  { label: 'Storm',   mode:'heisenberg' as const, tX:1.20, tY:0.80, tZ:2.20, pin:0.20, bl:1.0, ct:1.0, ps:8,  rng:8,  flowDt:0.005, noiseOnly:false },
  // Fractal: near-critical Ising, large range for big domains, near-zero pin so
  // domains form freely, seeded from stripes so a domain wall exists from frame 1.
  { label: 'Zones',   mode:'ising'      as const, tX:1.80, tY:1.80, tZ:1.80, pin:0.35, bl:1.0, ct:1.0, ps:6,  rng:32, flowDt:0.010, noiseOnly:false },
  { label: 'Fractal', mode:'ising'      as const, tX:2.20, tY:2.20, tZ:2.20, pin:0.03, bl:1.0, ct:1.0, ps:4,  rng:32, flowDt:0.008, noiseOnly:false },
];
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { Link } from 'wouter';
import { useInsider } from '@/hooks/useInsider';
import { DelaywareContext } from '@/contexts/delayware-context';
import { Home, ChevronLeft, Video, Square, Play, StopCircle, Save, Camera, Trash2, Grid2x2, ImageIcon, FileCode } from 'lucide-react';

// ─── Constants ────────────────────────────────────────────────────────────────

// frontier color key:
//   #d4a030 amber  — transcendental functions (sin/cos/tan/exp/log families)
//   #38c8e0 cyan   — structural orbit variations (unusual powers, inversions, branch root)
//   #b060d0 purple — conformal maps (Möbius, Joukowski)
const SLOT_A_OPTIONS = [
  { label: 'z²',            value: 0  },
  { label: 'z³',            value: 1  },
  { label: 'z⁴',            value: 2  },
  { label: 'z⁵',            value: 3  },
  { label: 'sin(z)',        value: 4,  color: '#d4a030' },
  { label: 'cos(z)',        value: 5,  color: '#d4a030' },
  { label: 'tan(z)',        value: 6,  color: '#d4a030' },
  { label: 'sinh(z)',       value: 7,  color: '#d4a030' },
  { label: 'cosh(z)',       value: 8,  color: '#d4a030' },
  { label: 'tanh(z)',       value: 9,  color: '#d4a030' },
  { label: 'exp(z)',        value: 10, color: '#d4a030' },
  { label: 'log(z)',        value: 11, color: '#d4a030' },
  { label: 'z^φ',           value: 12, color: '#38c8e0' },
  { label: 'z^z',           value: 13, color: '#38c8e0' },
  { label: '1/z',           value: 14, color: '#38c8e0' },
  { label: 'z·|z|',         value: 15, color: '#38c8e0' },
  { label: 'fract(z)',      value: 16, color: '#38c8e0' },
  { label: 'Möbius',        value: 17, color: '#b060d0' },
  { label: 'cot(z)',        value: 18, color: '#d4a030' },
  { label: 'sec(z)',        value: 19, color: '#d4a030' },
  { label: 'csc(z)',        value: 20, color: '#d4a030' },
  { label: 'arctan(z)',     value: 21, color: '#d4a030' },
  { label: 'Joukowski',     value: 22, color: '#b060d0' },
  { label: 'sin(z²)',       value: 23, color: '#d4a030' },
  { label: 'z·sin(z)',      value: 24, color: '#d4a030' },
  { label: 'z^½',           value: 25, color: '#38c8e0' },
  { label: 'z^p',           value: 26, color: '#38c8e0' },  // continuous power — slider sets p
  { label: 'z·tan(z)',      value: 27, color: '#d4a030' },
  { label: 'tan(z²)',       value: 28, color: '#d4a030' },
  { label: 'z·cot(z)',      value: 29, color: '#d4a030' },
  { label: 'z·tanh(z)',     value: 30, color: '#d4a030' },
  { label: 'arcsinh(z)',    value: 31, color: '#d4a030' },
  { label: 'arctanh(z)',    value: 32, color: '#d4a030' },
  { label: 'tan+cot',       value: 33, color: '#d4a030' },  // 2/sin(2z)
  { label: 'z²·tan(z)',     value: 34, color: '#d4a030' },
  { label: 'Jacobi sn (≈)', value: 38, color: '#d4a030' },
  { label: 'Mink Lp',       value: 39, color: '#d4a030' },
  { label: 'Collatz cosine (accelerated)', value: 40, color: '#d4a030' },
];

const SLOT_B_OPTIONS = [
  { label: '+ c',        value: 0 },
  { label: '− c',        value: 1,  color: '#38c8e0' },
  { label: '× c',        value: 2,  color: '#38c8e0' },
  { label: '+ c²',       value: 3,  color: '#38c8e0' },
  { label: '+ sin(c)',   value: 4,  color: '#d4a030' },
  { label: '× c² loop',  value: 5,  color: '#38c8e0' },
  { label: '÷ c',        value: 6,  color: '#38c8e0' },
  { label: '× exp(c)',   value: 7,  color: '#d4a030' },
  { label: '+ c·z',      value: 8,  color: '#38c8e0' },
  { label: '+ tan(c)',   value: 9,  color: '#d4a030' },
  { label: '+ cot(c)',   value: 10, color: '#d4a030' },
  { label: '× log(c)',   value: 11, color: '#d4a030' },
  { label: '+ c³',       value: 12, color: '#38c8e0' },
  { label: '÷ (zn+c)',   value: 13, color: '#38c8e0' },
  { label: '× cosh(c)',  value: 14, color: '#d4a030' },
];

const SLOT_C_OPTIONS = [
  { label: 'none',            value: 0 },
  { label: '+ z_prev',        value: 1,  color: '#38c8e0' },
  { label: '+ |Re(z)|',       value: 2,  color: '#38c8e0' },
  { label: '× conj(z)',       value: 3,  color: '#38c8e0' },
  { label: 'gravity pole',    value: 4,  color: '#50c870' },
  { label: 'cell repeat',     value: 5,  color: '#50c870' },
  { label: 'rotate φ',        value: 6,  color: '#50c870' },
  { label: '+ sine noise',    value: 7,  color: '#38c8e0' },
  { label: '4-fold mirror',   value: 8,  color: '#50c870' },
  { label: '8-fold mirror',   value: 9,  color: '#50c870' },
  { label: 'circle inversion',value: 10, color: '#50c870' },
  { label: 'spiral N-fold',   value: 11, color: '#50c870' },
  { label: 'tricorn',         value: 12, color: '#38c8e0' },
  { label: 'Re↔Im swap',      value: 13, color: '#38c8e0' },
  { label: 'box fold',        value: 14, color: '#50c870' },
  { label: 'Manhattan fold',  value: 15, color: '#50c870' },
  { label: 'log-radial snap', value: 16, color: '#50c870' },
  { label: 'Gaussian snap',   value: 17, color: '#50c870' },
  { label: 'axis fold ±1',    value: 18, color: '#50c870' },
  { label: 'Sierpiński',      value: 19, color: '#50c870' },
  { label: 'grid snap',       value: 20, color: '#50c870' },
  { label: 'N-fold mirror',   value: 21, color: '#50c870' },
  { label: 'angle snap',      value: 22, color: '#50c870' },
];

const SLOT_D_OPTIONS = [
  { label: 'none',            value: 0 },
  { label: 'phase twist',     value: 1, color: '#38c8e0' },  // z·e^(i|z|)
  { label: 'conj·z²/|z|',    value: 2, color: '#38c8e0' },  // conjugate-square over magnitude
  { label: 'Newton ±1',       value: 3, color: '#d4a030' },  // (z²+1)/(2z) — root finding
  { label: 'radial pulse',    value: 4, color: '#38c8e0' },  // z·sin(|z|π)
  { label: '|Re| fold',       value: 5, color: '#50c870' },  // fold real axis only
  { label: 'conj mix',        value: 6, color: '#38c8e0' },  // z + 0.3·conj(z)
  { label: 'Phase Echo',      value: 7, color: '#b060d0' },  // carrier sync feedback
  { label: 'Menger',          value: 8, color: '#50c870' },
];

// ── Equation export — math notation strings ───────────────────────────────────
const SLOT_A_MATH: string[] = [
  'z²', 'z³', 'z⁴', 'z⁵',
  'sin(z)', 'cos(z)', 'tan(z)', 'sinh(z)', 'cosh(z)', 'tanh(z)',
  'eᶻ', 'ln(z)',
  'z^φ  (φ ≈ 1.618)', 'z^z', '1/z', 'z·|z|',
  '{Re(z)} + i{Im(z)}  (fract)',
  '(z + 1)/(z − 1)  (Möbius)',
  'cot(z)', 'sec(z)', 'csc(z)', 'arctan(z)',
  'z + 1/z  (Joukowski)',
  'sin(z²)', 'z·sin(z)', '√z',
  'z^p',   // index 26 — p filled in at runtime
  'z·tan(z)', 'tan(z²)', 'z·cot(z)', 'z·tanh(z)',
  'arcsinh(z)', 'arctanh(z)',
  'tan(z) + cot(z)  =  2/sin(2z)',
  'z²·tan(z)',
];
SLOT_A_MATH[40] = '(1 + 4z − (1 + 2z)cos(πz)) / 4';
const SLOT_B_MATH: string[] = [
  '+ c', '− c', '× c', '+ c²', '+ sin(c)',
  '× c²  (loop)', '÷ c', '× eᶜ', '+ c·z', '+ tan(c)',
  '+ cot(c)', '× ln(c)', '+ c³', '÷ (zₙ + c)', '× cosh(c)',
];
// WA-safe Slot B strings — ASCII operators, no Unicode, Wolfram function names
const SLOT_B_WA: string[] = [
  '+ c', '- c', '* c', '+ c^2', '+ sin(c)',
  '* c^2', '/ c', '* exp(c)', '+ c*z', '+ tan(c)',
  '+ cot(c)', '* log(c)', '+ c^3', '/ (z + c)', '* cosh(c)',
];
const SLOT_C_DESC: string[] = [
  '',
  'Pre-transform: add previous z  (Pickover memory term)',
  'Pre-transform: add |Re(z)|  (fold real axis)',
  'Pre-transform: multiply by conj(z)  →  maps z to |z|²',
  'Pre-transform: gravity pole attraction',
  'Pre-transform: cell-repeat modular wrap',
  'Pre-transform: rotate z by golden angle φ',
  'Pre-transform: add sine-noise displacement',
  'Pre-transform: 4-fold mirror symmetry',
  'Pre-transform: 8-fold mirror symmetry',
  'Pre-transform: circle inversion  →  z = 1/z̄',
  'Pre-transform: spiral N-fold rotational snap',
  'Pre-transform: tricorn conjugate  →  z = z̄',
  'Pre-transform: swap Re and Im  →  z = Im + i·Re',
  'Pre-transform: box fold  (Mandelbox-style)',
  'Pre-transform: Manhattan distance fold',
  'Pre-transform: log-radial lattice snap',
  'Pre-transform: Gaussian integer snap',
  'Pre-transform: axis fold ±1  (|z| fold at 1)',
  'Pre-transform: Sierpiński gasket fold  —  IFS triangle attractor (sort axes, ×2 toward corner)',
  'Pre-transform: grid snap  —  fold z into nearest cell of width s, creating corridor walls at cell edges',
  'Pre-transform: N-fold dihedral mirror  —  folds the plane into one wedge of 2π/N then mirrors across the bisector, producing Islamic-style rotational + reflective symmetry',
];
const SLOT_D_DESC: string[] = [
  '',
  'Post-transform: phase twist  →  z · e^(i|z|)',
  'Post-transform: conjugate-square  →  z̄²/|z|',
  'Post-transform: Newton step toward ±i  →  (z² + 1)/(2z)',
  'Post-transform: radial pulse  →  z · sin(π|z|)',
  'Post-transform: real-axis fold  →  |Re(z)| + i·Im(z)',
  'Post-transform: conjugate mix  →  z + 0.3·z̄',
  'Post-transform: Phase Echo  →  rotate z by carrier·dot product',
  'Post-transform: Menger sponge cross-section  →  3-periodic box fold, center-cell removed  (Sierpiński carpet in 2D)',
];

// ── Equation export — Python code strings ─────────────────────────────────────
const SLOT_A_PYTHON: string[] = [
  'z**2', 'z**3', 'z**4', 'z**5',
  'cmath.sin(z)', 'cmath.cos(z)', 'cmath.tan(z)',
  'cmath.sinh(z)', 'cmath.cosh(z)', 'cmath.tanh(z)',
  'cmath.exp(z)', 'cmath.log(z)',
  'z**PHI', 'z**z', '1/z', 'z * abs(z)',
  'complex(z.real % 1, z.imag % 1)',
  '(z + 1) / (z - 1)',
  'cmath.cos(z)/cmath.sin(z)',
  '1/cmath.cos(z)',
  '1/cmath.sin(z)',
  'cmath.atan(z)',
  'z + 1/z',
  'cmath.sin(z**2)',
  'z * cmath.sin(z)',
  'cmath.sqrt(z)',
  'z**P',   // index 26 — P filled in at runtime
  'z * cmath.tan(z)',
  'cmath.tan(z**2)',
  'z * (cmath.cos(z)/cmath.sin(z))',
  'z * cmath.tanh(z)',
  'cmath.asinh(z)',
  'cmath.atanh(z)',
  'cmath.tan(z) + cmath.cos(z)/cmath.sin(z)',
  'z**2 * cmath.tan(z)',
];
SLOT_A_PYTHON[40] = '(1 + 4*z - (1 + 2*z)*cmath.cos(cmath.pi*z)) / 4';
const SLOT_B_PYTHON: string[] = [
  '+ c', '- c', '* c', '+ c**2', '+ cmath.sin(c)',
  '* c**2', '/ c', '* cmath.exp(c)', '+ c*z', '+ cmath.tan(c)',
  '+ cmath.cos(c)/cmath.sin(c)', '* cmath.log(c)', '+ c**3',
  '/ (z + c)', '* cmath.cosh(c)',
];

// ── Build equation export strings ─────────────────────────────────────────────
interface EqExport { math: string; wolfram: string; python: string; geogebra: string }

function buildEquationExport(params: {
  splice?: SpliceSettings;
  slotA: number; slotB: number; slotC: number; slotD: number;
  mode: 'mandelbrot' | 'julia' | 'custom';
  juliaCx: number; juliaCy: number;
  maxIter: number; power: number;
  behPerturb: boolean; perturbLambdaR: number; perturbLambdaI: number; perturbPower: number;
  behBiomorph: boolean; biomorphER: number; biomorphMode: number;
}): EqExport {
  if (params.splice?.enabled) {
    const recipe = params.splice;
    const operation = (value: number) => value === 26
      ? `z^${params.power.toFixed(3)}`
      : SLOT_A_MATH[value] ?? `operation ${value}`;
    const summary = [
      'SPLICE — repeating base-operation sequence',
      `F(z) = ${operation(recipe.formulaF)}`,
      `G(z) = ${operation(recipe.formulaG)}`,
      `Sequence: ${recipe.steps.map(step => typeof step === 'number' ? operation(step) : step).join(' → ')} → repeat`,
      '',
      'At step n, select sequence[n mod sequence length].',
      `Then apply Slot B: ${SLOT_B_MATH[params.slotB] ?? 'combine with c'}`,
      'Continue through C/C2, state mixing, perturbation, metric warps, D, Branch Root, and escape test.',
      'Existing base alternation, zoom switching, and Slot A blending are bypassed while SPLICE is on.',
      '',
      'This is an equation-order schematic, not a complete executable reproduction.',
      'Save a preset to retain the exact app settings.',
    ].join('\n');
    const unsupported = 'Paste-ready SPLICE export is not available in this format yet. The ordinary single-formula export would not reproduce this sequence.\\n\\n' + summary;
    return { math: summary, wolfram: unsupported, python: unsupported, geogebra: unsupported };
  }
  const { slotA, slotB, slotC, slotD, mode, juliaCx, juliaCy, maxIter, power,
          behPerturb, perturbLambdaR, perturbLambdaI, perturbPower,
          behBiomorph, biomorphER, biomorphMode } = params;

  const mathA = slotA === 26
    ? `z^${power.toFixed(3)}`
    : (SLOT_A_MATH[slotA] ?? `f${slotA}(z)`);
  const mathB = SLOT_B_MATH[slotB] ?? '+ c';
  const cStr  = mode === 'julia'
    ? `${juliaCx >= 0 ? '' : ''}${juliaCx.toFixed(4)} ${juliaCy >= 0 ? '+' : '−'} ${Math.abs(juliaCy).toFixed(4)}i`
    : 'pixel position';

  // ── Math tab ──
  const mathLines: string[] = [];
  mathLines.push(`f(z)  =  ${mathA}  ${mathB}`);
  mathLines.push('');
  mathLines.push(`Iterate:  zₙ₊₁  =  f(zₙ)`);
  mathLines.push(`          z₀  =  0  (standard seed)`);
  mathLines.push(`Escape:   |z| > 2.0  →  colour by iteration count n`);
  mathLines.push(`Max iter: ${maxIter}`);
  mathLines.push('');
  if (mode === 'julia') {
    mathLines.push(`Mode: Julia set  —  c fixed at  ${cStr}`);
  } else if (mode === 'mandelbrot') {
    mathLines.push(`Mode: Mandelbrot  —  c = pixel coordinate,  z₀ = 0`);
  } else {
    mathLines.push(`Mode: Custom  —  z₀ = 0,  c fixed at  ${cStr}`);
  }
  if (slotC > 0 && SLOT_C_DESC[slotC]) {
    mathLines.push('');
    mathLines.push(SLOT_C_DESC[slotC]);
  }
  if (slotD > 0 && SLOT_D_DESC[slotD]) {
    mathLines.push(SLOT_D_DESC[slotD]);
  }
  if (behPerturb) {
    const lStr = `${perturbLambdaR.toFixed(3)} ${perturbLambdaI >= 0 ? '+' : '−'} ${Math.abs(perturbLambdaI).toFixed(3)}i`;
    mathLines.push('');
    mathLines.push(`Singular perturbation (Milnor/McMullen):`);
    mathLines.push(`  After f(z), inject  +  λ/z^${perturbPower}   where  λ = ${lStr}`);
  }
  if (behBiomorph) {
    const axisStr = biomorphMode === 0 ? 'Re or Im' : biomorphMode === 1 ? 'Re only' : 'Im only';
    mathLines.push('');
    mathLines.push(`Biomorph escape (Pickover 1986):`);
    mathLines.push(`  Also escape when |${axisStr}(z)| < ${biomorphER.toFixed(2)}  →  vivid organic boundary colouring`);
  }

  // ── Wolfram Alpha tab — single paste-ready query ──
  const waA = slotA === 26
    ? `z^${power.toFixed(3)}`
    : slotA === 40
    ? `(1 + 4*z - (1 + 2*z)*cos(pi*z))/4`
    : (SLOT_A_MATH[slotA]
        ?.replace('eᶻ','e^z').replace('ln(z)','log(z)')
        .replace('·','*').replace('arctan','atan')
        .replace('√z','sqrt(z)').replace('φ','1.618034')
        ?? `z^2`);
  const waB = SLOT_B_WA[slotB] ?? '+ c';
  const wolfram = mode === 'julia'
    ? `iterate z = ${waA} ${waB} starting from z = 0, ${Math.min(maxIter, 30)} times, where c = ${juliaCx.toFixed(4)} + ${juliaCy.toFixed(4)}*i`
    : `complex dynamics: iterate z = ${waA} ${waB}, z_0 = 0, escape radius 2`;

  // ── Python tab ──
  const pyA = slotA === 26
    ? `z**${power.toFixed(4)}`
    : (SLOT_A_PYTHON[slotA] ?? 'z**2');
  const pyB = SLOT_B_PYTHON[slotB] ?? '+ c';
  const pyLines: string[] = [];
  pyLines.push(`import cmath`);
  pyLines.push(`import numpy as np`);
  pyLines.push(`import matplotlib.pyplot as plt`);
  pyLines.push('');
  pyLines.push(`# AWL Creative Suite — fractal: ${SLOT_A_MATH[slotA] ?? 'z²'} ${mathB}`);
  if (slotA === 26) pyLines.push(`P   = ${power.toFixed(6)}    # custom power`);
  if (slotA === 12) pyLines.push(`PHI = 1.6180339887    # golden ratio`);
  if (mode === 'julia') {
    pyLines.push(`C_JULIA  = complex(${juliaCx.toFixed(6)}, ${juliaCy.toFixed(6)})`);
  }
  if (behPerturb) {
    pyLines.push(`LAM = complex(${perturbLambdaR.toFixed(6)}, ${perturbLambdaI.toFixed(6)})  # perturbation λ`);
    pyLines.push(`PERTURB_N = ${perturbPower}`);
  }
  pyLines.push(`MAX_ITER = ${maxIter}`);
  pyLines.push(`ESCAPE   = 2.0`);
  pyLines.push('');
  pyLines.push(`def iterate(c, z0=0+0j):`);
  pyLines.push(`    z = z0`);
  pyLines.push(`    for n in range(MAX_ITER):`);
  if (behPerturb) {
    pyLines.push(`        z_p = z**PERTURB_N`);
    pyLines.push(`        if abs(z_p) > 1e-12: z += LAM / z_p  # singular perturbation`);
  }
  const iterLine = mode === 'julia'
    ? `        z = ${pyA} ${pyB.replace(/\bc\b/g, 'C_JULIA')}`
    : `        z = ${pyA} ${pyB}`;
  pyLines.push(iterLine);
  if (behBiomorph) {
    const bmCheck = biomorphMode === 0
      ? `abs(z.real) < ${biomorphER} or abs(z.imag) < ${biomorphER}`
      : biomorphMode === 1 ? `abs(z.real) < ${biomorphER}` : `abs(z.imag) < ${biomorphER}`;
    pyLines.push(`        if ${bmCheck}: return n  # biomorph escape`);
  }
  pyLines.push(`        if abs(z) > ESCAPE: return n`);
  pyLines.push(`    return MAX_ITER`);
  pyLines.push('');
  pyLines.push(`# --- Render 600×600 ---`);
  pyLines.push(`size = 600; img = np.zeros((size, size), int)`);
  pyLines.push(`for row in range(size):`);
  pyLines.push(`    for col in range(size):`);
  pyLines.push(`        x = (col/size - 0.5) * 4.0`);
  pyLines.push(`        y = (row/size - 0.5) * 4.0`);
  if (mode === 'julia') {
    pyLines.push(`        img[row, col] = iterate(C_JULIA, complex(x, y))`);
  } else {
    pyLines.push(`        img[row, col] = iterate(complex(x, y))`);
  }
  pyLines.push('');
  pyLines.push(`plt.imshow(img, cmap='inferno', origin='lower')`);
  const titleStr = mode === 'julia'
    ? `${SLOT_A_MATH[slotA] ?? 'f(z)'} — Julia c=${juliaCx.toFixed(3)}+${juliaCy.toFixed(3)}i`
    : `${SLOT_A_MATH[slotA] ?? 'f(z)'} — Mandelbrot variant`;
  pyLines.push(`plt.title('${titleStr}')`);
  pyLines.push(`plt.axis('off'); plt.tight_layout(); plt.show()`);

  // ── GeoGebra CAS tab ──
  const ggA = slotA === 26
    ? `z^${power.toFixed(3)}`
    : slotA === 40
    ? `(1 + 4*z - (1 + 2*z)*cos(pi*z))/4`
    : (SLOT_A_PYTHON[slotA] ?? 'z^2')
        .replace(/cmath\.\w+\(/g, m => m.replace('cmath.', ''))
        .replace(/\*\*(\d+(\.\d+)?)/g, (_, e) => `^${e}`)
        .replace(/\*\*/g, '^')
        .replace('z^PHI', 'z^1.618034')
        .replace('z^P', `z^${power.toFixed(4)}`)
        .replace('complex(z.real % 1, z.imag % 1)', 'fractional part of z (manual)')
        .replace(/\*/g, ' * ');
  const ggB = (SLOT_B_PYTHON[slotB] ?? '+ c')
    .replace(/cmath\.\w+\(/g, m => m.replace('cmath.', ''))
    .replace(/\*\*/g, '^')
    .replace(/\*/g, ' * ');
  const ggLines: string[] = [];
  ggLines.push(`# GeoGebra — paste into CAS View`);
  ggLines.push(`# (Menu › View › CAS, or press Ctrl+Shift+K)`);
  ggLines.push('');
  if (slotA === 26) ggLines.push(`P := ${power.toFixed(6)}    # custom power`);
  if (mode === 'julia') {
    const cImagStr = juliaCy >= 0 ? `+ ${juliaCy.toFixed(6)}` : `- ${Math.abs(juliaCy).toFixed(6)}`;
    ggLines.push(`c := ${juliaCx.toFixed(6)} ${cImagStr} * ί`);
    ggLines.push(`# Tip: type ί using Alt+i in GeoGebra (complex imaginary unit)`);
  }
  if (behPerturb) {
    const lImagStr = perturbLambdaI >= 0 ? `+ ${perturbLambdaI.toFixed(6)}` : `- ${Math.abs(perturbLambdaI).toFixed(6)}`;
    ggLines.push(`λ := ${perturbLambdaR.toFixed(6)} ${lImagStr} * ί`);
  }
  ggLines.push(`f(z) := ${ggA} ${ggB}`);
  ggLines.push('');
  if (mode === 'julia') {
    ggLines.push(`# Orbit trace starting from z₀ = 0:`);
    ggLines.push(`IterationList(f, 0, ${Math.min(maxIter, 50)})`);
    ggLines.push('');
    ggLines.push(`# Test any starting point:`);
    ggLines.push(`IterationList(f, 0.1 + 0.1 * ί, 30)`);
  } else {
    ggLines.push(`# Test a specific c value (Mandelbrot — c = pixel):`);
    ggLines.push(`c := -0.7 + 0.27 * ί`);
    ggLines.push(`IterationList(z -> ${ggA} + c, 0, 30)`);
  }
  ggLines.push('');
  ggLines.push(`# ── GeoGebra Fractal Explorer (no coding needed) ────────────`);
  ggLines.push(`# geogebra.org › Apps › Geometry, then search "Fractal Explorer"`);
  if (mode === 'julia') {
    ggLines.push(`# Choose "Julia Set", enter  c = ${juliaCx.toFixed(4)} + ${juliaCy.toFixed(4)}i`);
  } else {
    ggLines.push(`# Choose "Mandelbrot Set" for the standard view`);
  }
  if (behBiomorph) {
    ggLines.push('');
    ggLines.push(`# Note: Biomorph escape (Pickover, threshold=${biomorphER.toFixed(2)}) needs`);
    ggLines.push(`# custom GeoGebra scripting — not available in Fractal Explorer.`);
  }

  return {
    math:     mathLines.join('\n'),
    wolfram,
    python:   pyLines.join('\n'),
    geogebra: ggLines.join('\n'),
  };
}

const GRID_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: '8 px', value: 8 },
  { label: '16 px', value: 16 },
  { label: '32 px', value: 32 },
  { label: '64 px', value: 64 },
];

// ─── Shader sources ───────────────────────────────────────────────────────────

const VERT_SRC = `
precision highp float;
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAG_SRC = `
#extension GL_OES_standard_derivatives : enable
precision highp float;

uniform vec2  u_res;
uniform vec2  u_center;
uniform float u_zoom;
uniform int   u_max_iter;

uniform int   u_slot_a;
uniform int   u_slot_b;
uniform int   u_slot_c;
uniform int   u_slot_d;
uniform int   u_slot_c2;           // 0=off — same options as Slot C
uniform float u_box_fold_r2;       // box fold radius for Slot C2 (option 14)

uniform float u_beh_dist;
uniform float u_beh_alt;
uniform float u_beh_fold;
uniform float u_beh_logpolar;
uniform float u_beh_zoomjump;
uniform float u_beh_escape;
uniform float u_beh_manhattan;
uniform float u_beh_chebyshev;
uniform float u_beh_polygon;
uniform float u_poly_sides;
uniform float u_mn_warp;
uniform float u_ch_warp;
uniform float u_view_angle;   // view-plane rotation (radians)

uniform int   u_slot_a2;        // secondary formula target for Slot A
uniform int   u_slot_b2;        // secondary formula target for Slot B
uniform float u_formula_blend;  // 0=use A1/B1  1=use A2/B2  (interpolates)
uniform float u_fold_dyn;       // 0=static box-fold radius  1=orbit-trap driven
uniform float u_state_blend;    // 0=normal iteration  1=pull each step toward c (Julia constant)

uniform float u_domain_warp;   // 0=off  perturb coord before complex mapping (wavy-glass effect)
uniform float u_seed_noise;    // 0=off  perturb z₀ starting point (breaks symmetry artifacts)
uniform float u_escape_dither; // 0=off  jitter escape threshold per-pixel (furry/organic edges)
uniform float u_color_dither;  // 0=off  noise on smooth-iter before palette (kills color banding)
uniform float u_color_remap;   // power curve on t before palette (< 1 lifts blacks, > 1 crushes them)
uniform float u_oklab_hue;      // 0=HSV hue-rotation (legacy)  1=Oklab (perceptual, no brightness spikes)
uniform float u_color_warp_str; // 0=off  domain-warp t before palette lookup (organic colour variation)

uniform int   u_mode;   // 0=Mandelbrot 1=Julia 2=Custom(z=0,c=fixed)
uniform vec2  u_julia_c;
uniform float u_grid_px;
uniform vec2  u_pole;
uniform float u_pole_str;
uniform int   u_pole_repel;
uniform float u_rotate_a;
uniform int   u_rotate_acc;
uniform int   u_spiral_n;
uniform int   u_nfold;           // N-fold dihedral mirror (Slot C 21)
uniform int   u_angle_snap_mode; // 0=90° 1=45° 2=30° 3=golden (Slot C 22)
uniform float u_snap_strength;   // 0=off 1=full snap (Slot C 22)
uniform float u_zoom_level;
uniform float u_hue_shift;   // 0.0–1.0  hue rotation of final colour
uniform float u_stripe;      // 0=smooth  1=banded stripes
uniform float u_phi_stripe;  // 0=off     1=golden-ratio quasi-periodic bands
uniform int   u_palette;     // 0–11  colour palette selector
uniform float u_band_freq;   // band-density multiplier (default 1.0)
uniform float u_win_center;    // windowing: center in escape units (default 50)
uniform float u_win_width;     // windowing: width in escape units  (0 = off)
uniform float u_target_scale;  // convergence target 0=off, 1=max (default 0)
uniform float u_angle_blend;    // 0=off  1=pure final-angle coloring
uniform float u_ext_trap_blend; // 0=off  1=full exterior orbit-trap coloring
uniform float u_noise_bin;      // isocurve bin size applied to noisy pixels (1=off, 2-50)
uniform float u_noise_fade;     // gate: fade noisy pixels toward black (0=off, 1=full)
uniform float u_box_fold_r;  // box-fold radius for slot C 14
uniform float u_grid_snap_size; // cell width for slot C 20 (grid snap)
uniform float u_power;       // continuous exponent for slot A 26 (z^p)
uniform float u_jacobi_m;   // elliptic modulus for slot A 38 (Jacobi sn approx)
uniform float u_mink_p;     // Lp exponent for slot A 39 (Minkowski transform)
uniform float u_jm_blend;    // 0=Julia  1=Mandelbrot morphing blend
uniform float u_c_scale;     // scale factor applied to c before iteration
uniform int   u_warp_active; // 0=normal  1=warp-image mode
uniform int   u_warp_src;    // 0=fractal orbit  1=displacement image
uniform float u_warp_str;    // UV displacement strength  0–1
uniform float u_warp_blend;  // 0=fractal only  1=image only
uniform int   u_interior_mode;  // 0=black  1=orbit-trap  2=angle  3=blend  (4=TIA reserved)
uniform float u_interior_str;   // 0=fully black  1=full interior colour
uniform float u_interior_scale; // ring density for cyclic trap  (0.1=wide … 3=tight)
uniform sampler2D u_image_tex; // texture unit 0 — target (warped) image
uniform sampler2D u_disp_tex;  // texture unit 1 — displacement map image
uniform sampler2D u_holo_tex;  // texture unit 2 — previous rendered frame
uniform float u_holo_active;   // 0=off 1=on
uniform float u_holo_str;      // 0–1 feedback strength
uniform float u_phase_echo_str; // Slot D 7 — phase echo strength
uniform float u_holo_decay;    // 0–1  trail decay: how much prev frame lingers
uniform float u_holo_zoom;     // 0.9–1.1  feedback UV zoom (tunnel / expand)
uniform float u_holo_drift;    // 0–1  time-varying UV drift speed
uniform float u_holo_rot;      // 0–2π  feedback displacement rotation
uniform float u_holo_chroma;   // 0–0.05  chromatic split UV offset
uniform float u_gamut_compress; // 0=off 1=print-safe gamut compression
uniform float u_holo_contrast; // 0.5–4  displacement magnitude scale
uniform float u_time;          // elapsed seconds (for drift animation)
uniform sampler2D u_img_tex;   // texture unit 3 — imported holo source image
uniform float u_img_blend;     // 0–1  fractal ↔ imported image
uniform float u_img_active;    // 0=off 1=on
// Boxy Grid overlay
uniform float u_grid_active;  // 0=off 1=on
uniform float u_grid_wiggle;  // 0–1  warp: 0=straight grid, 1=fractal-warped by current formula
uniform float u_grid_scale;   // 0.02–1.0 base cell size in UV space
uniform int   u_grid_depth;   // 1–4 recursive levels
uniform float u_grid_line_w;  // 0–0.48 line width as fraction of cell
uniform float u_grid_opacity; // 0–1 overlay opacity
uniform float u_grid2_active;  // 0=off 1=on
uniform float u_grid2_wiggle;  // 0–1  jitter of boundary line positions
uniform float u_grid2_base;    // base cell size in UV space
uniform float u_grid2_thresh;  // detail threshold — cells above this subdivide
uniform int   u_grid2_depth;   // 1–6 max recursion depth
uniform float u_grid2_line_w;  // line width as fraction of cell
uniform float u_grid2_opacity; // overlay opacity

uniform float u_perturb;       // 0=off 1=on  singular perturbation λ/zⁿ
uniform vec2  u_lambda;        // complex lambda (real, imag)
uniform float u_perturb_power; // n in λ/zⁿ  (1–4, default 2 = McMullen domains)
uniform float u_biomorph;      // 0=off  >0 = biomorph escape radius (Pickover 1986)
uniform float u_biomorph_mode; // 0=both axes  1=Re only  2=Im only
uniform float u_branch_root;   // 0=off  1=on  — principal-value z^r after SlotD
uniform float u_branch_r;      // r ∈ (0.01, 0.99)  default 0.5 = square root

// ── Super Orbit Trap / TIA ─────────────────────────────────────────────────
uniform float u_trap_type;    // 0=off, 1=point, 2=box, 3=ring, 4=cross
uniform vec2  u_trap_pos;     // centre of trap geometry
uniform float u_trap_scale;   // size / radius of trap
uniform float u_trap_weight;  // pigment density weight (5–20)
uniform float u_tia_active;   // 0=off, 1=on (Triangle Inequality Average)
uniform float u_tia_freq;     // frequency multiplier before palette lookup
uniform float u_paper_str;    // 0–1 granulation intensity
uniform float u_paper_scale;  // paper texture scale
uniform float u_photo_mode;   // 0=off, 1=stencil, 2=modulate
uniform float u_orbit_blend;  // 0–1 mix with base fractal colour
uniform vec3  u_pal_a;        // cosine palette parameter a
uniform vec3  u_pal_b;        // cosine palette parameter b
uniform vec3  u_pal_c;        // cosine palette parameter c
uniform vec3  u_pal_d;        // cosine palette parameter d
uniform sampler2D u_photo_tex; // texture unit 4 — imported photo for orbit modes
// ── Phase 2 orbit controls ──────────────────────────────────────────────────
uniform float u_trap_active;  // 0=off, 1=on (separate from trap type)
uniform float u_trap_power;   // superellipse exponent for power trap
uniform vec2  u_julia_trap_c; // Julia blob trap c parameter
uniform float u_tia_lo;       // TIA contrast stretch low clip  (default 0.35)
uniform float u_tia_hi;       // TIA contrast stretch high clip (default 0.65)
uniform float u_tia_gamma;    // TIA power curve (< 1 expands mid-range)
uniform float u_tia_bands;    // N-band wrap (1=smooth, >1=rings)
uniform float u_paper_warp;   // domain warp intensity for paper noise
uniform float u_bleed_str;    // gradient-guided bleeding strength
uniform float u_trap_sharp;   // 0=soft/bleed  1=fwidth pixel-exact edges
uniform float u_trap_line_w;  // sharp mode line width multiplier (1=1px, higher=thicker)
uniform vec3  u_trap_line_rgb; // sharp mode: solid line colour (r,g,b 0–1)
uniform float u_blend_mode;   // 0=mix, 1=additive, 2=screen
uniform float u_additive_knee; // 0=hard clamp  >0=hue-preserving soft knee (glow)
uniform float u_bake_active;   // 0=off, 1=on — bake-in precursor
uniform float u_bake_str;      // 0–1 bake-in push strength
// ── Map Colors ──────────────────────────────────────────────────────────────
uniform float u_map_active;        // 0=off, 1=on
uniform float u_map_n;             // 2–11 distinct colors
uniform float u_map_angle_weight;  // 0=symmetric, 1=full angular asymmetry
uniform float u_map_sym;           // angular divisions: 2 4 6 8
uniform vec3  u_mc0;  uniform vec3  u_mc1;  uniform vec3  u_mc2;
uniform vec3  u_mc3;  uniform vec3  u_mc4;  uniform vec3  u_mc5;
uniform vec3  u_mc6;  uniform vec3  u_mc7;  uniform vec3  u_mc8;
uniform vec3  u_mc9;  uniform vec3  u_mc10;

// ── 4D Quaternion Explorer uniforms ──────────────────────────────────────
uniform int   u_quat_mode;     // 0=off  1=Julia  2=Mandelbrot
uniform int   u_quat_solid;    // 0=none  1=cube  2=tetra  3=ico  4=kelvin  5=SCD
uniform float u_quat_slice_z;  // fixed z-component of starting quaternion
uniform float u_quat_slice_w;  // fixed w-component of starting quaternion
uniform float u_quat_cz;       // Julia c z-component
uniform float u_quat_cw;       // Julia c w-component
uniform int   u_quat_depth;    // iteration depth 4–256

// ── HSV helpers ──────────────────────────────────────────────────────
vec3 rgb2hsv(vec3 c) {
  float cmax = max(c.r, max(c.g, c.b));
  float cmin = min(c.r, min(c.g, c.b));
  float d = cmax - cmin;
  float h = 0.0;
  if (d > 1e-6) {
    if      (cmax == c.r) h = mod((c.g - c.b) / d,       6.0) / 6.0;
    else if (cmax == c.g) h = ((c.b - c.r) / d + 2.0)  / 6.0;
    else                  h = ((c.r - c.g) / d + 4.0)  / 6.0;
  }
  float s = cmax < 1e-6 ? 0.0 : d / cmax;
  return vec3(h, s, cmax);
}
vec3 hsv2rgb(vec3 c) {
  float h6 = fract(c.x) * 6.0;
  float f  = fract(h6);
  float p  = c.z * (1.0 - c.y);
  float q  = c.z * (1.0 - c.y * f);
  float t  = c.z * (1.0 - c.y * (1.0 - f));
  int   i  = int(h6);
  if (i == 0) return vec3(c.z, t,   p  );
  if (i == 1) return vec3(q,   c.z, p  );
  if (i == 2) return vec3(p,   c.z, t  );
  if (i == 3) return vec3(p,   q,   c.z);
  if (i == 4) return vec3(t,   p,   c.z);
              return vec3(c.z, p,   q  );
}

// ── Oklab perceptual colour space (Björn Ottosson, 2020) ─────────────────
// Converts linear sRGB → Oklab (L, a, b). No gamma — inputs assumed linear.
vec3 rgb_to_oklab(vec3 c) {
  float l = 0.4122214708*c.r + 0.5363325363*c.g + 0.0514459929*c.b;
  float m = 0.2119034982*c.r + 0.6806995451*c.g + 0.1073969566*c.b;
  float s = 0.0883024619*c.r + 0.2817188376*c.g + 0.6299787005*c.b;
  l = pow(max(l,0.0), 0.33333); m = pow(max(m,0.0), 0.33333); s = pow(max(s,0.0), 0.33333);
  return vec3(0.2104542553*l+0.7936177850*m-0.0040720468*s,
              1.9779984951*l-2.4285922050*m+0.4505937099*s,
              0.0259040371*l+0.7827717662*m-0.8086757660*s);
}
vec3 oklab_to_rgb(vec3 c) {
  float l=c.x+0.3963377774*c.y+0.2158037573*c.z;
  float m=c.x-0.1055613458*c.y-0.0638541728*c.z;
  float s=c.x-0.0894841775*c.y-1.2914855480*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  return clamp(vec3( 4.0767416621*l-3.3077115913*m+0.2309699292*s,
                    -1.2684380046*l+2.6097574011*m-0.3413193965*s,
                    -0.0041960863*l-0.7034186147*m+1.7076147010*s), 0.0, 1.0);
}
// ── Catmull-Rom spline helper (4-point, output clamped 0–1) ──────────────
vec3 cr4(vec3 p0,vec3 p1,vec3 p2,vec3 p3,float f){
  float f2=f*f,f3=f2*f;
  return clamp(0.5*((2.0*p1)+(-p0+p2)*f+(2.0*p0-5.0*p1+4.0*p2-p3)*f2+(-p0+3.0*p1-3.0*p2+p3)*f3),0.0,1.0);
}

// ── Complex helpers ──────────────────────────────────────────────────
vec2 cmul(vec2 a, vec2 b) {
  return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x);
}
vec2 cdiv(vec2 a, vec2 b) {
  float d = max(dot(b,b), 1e-12);
  return vec2(dot(a,b), a.y*b.x - a.x*b.y) / d;
}
vec2 csqr(vec2 z) { return vec2(z.x*z.x - z.y*z.y, 2.0*z.x*z.y); }

vec2 cpow(vec2 z, float n) {
  float r = length(z);
  if (r < 1e-10) return vec2(0.0);
  float t = atan(z.y, z.x);
  return pow(r, n) * vec2(cos(t*n), sin(t*n));
}
vec2 cexp(vec2 z) {
  float ex = exp(clamp(z.x, -80.0, 80.0));
  return ex * vec2(cos(z.y), sin(z.y));
}
vec2 clog(vec2 z) {
  float r = length(z);
  if (r < 1e-10) return vec2(-10.0, 0.0);
  return vec2(log(r), atan(z.y, z.x));
}
float _cosh(float x) { float e = exp(clamp(abs(x), 0.0, 20.0)); return (e + 1.0/e)*0.5; }
float _sinh(float x) { float e = exp(clamp(abs(x), 0.0, 20.0)); return sign(x)*(e - 1.0/e)*0.5; }

vec2 csin(vec2 z) { return vec2(sin(z.x)*_cosh(z.y),  cos(z.x)*_sinh(z.y)); }
vec2 ccos(vec2 z) { return vec2(cos(z.x)*_cosh(z.y), -sin(z.x)*_sinh(z.y)); }
vec2 catan(vec2 z) {
  vec2 iz  = vec2(-z.y, z.x);
  vec2 num = vec2(1.0, 0.0) + iz;
  vec2 den = vec2(1.0, 0.0) - iz;
  vec2 lw  = clog(cdiv(num, den));
  return vec2(-lw.y * 0.5, lw.x * 0.5);
}
vec2 ctan(vec2 z) {
  float denom = cos(2.0*z.x) + _cosh(2.0*z.y);
  denom = sign(denom + 1e-20) * max(abs(denom), 1e-6);
  return vec2(sin(2.0*z.x)/denom, _sinh(2.0*z.y)/denom);
}
vec2 csinh(vec2 z) { return vec2(_sinh(z.x)*cos(z.y), _cosh(z.x)*sin(z.y)); }
vec2 ccosh(vec2 z) { return vec2(_cosh(z.x)*cos(z.y), _sinh(z.x)*sin(z.y)); }
vec2 ctanh(vec2 z) {
  float denom = _cosh(2.0*z.x) + cos(2.0*z.y);
  denom = max(abs(denom), 1e-6);
  return vec2(_sinh(2.0*z.x)/denom, sin(2.0*z.y)/denom);
}

const float PHI = 1.6180339887;

vec2 applySlotA(vec2 z, int s) {
  if (s == 0)  return csqr(z);
  if (s == 1)  return cmul(csqr(z), z);
  if (s == 2)  return cmul(csqr(z), csqr(z));
  if (s == 3)  return cmul(cmul(csqr(z), csqr(z)), z);
  if (s == 4)  return csin(z);
  if (s == 5)  return ccos(z);
  if (s == 6)  return ctan(z);
  if (s == 7)  return csinh(z);
  if (s == 8)  return ccosh(z);
  if (s == 9)  return ctanh(z);
  if (s == 10) return cexp(z);
  if (s == 11) return clog(z);
  if (s == 12) return cpow(z, PHI);
  if (s == 13) { vec2 lz = clog(z); return cexp(clamp(cmul(z, lz), -5.0, 5.0)); } // z^z
  if (s == 14) return cdiv(vec2(1.0, 0.0), z);
  if (s == 15) return cmul(z, vec2(length(z), 0.0));
  if (s == 16) return fract(z + vec2(0.5)) - vec2(0.5);
  if (s == 17) return cdiv(z + vec2(1.0, 0.0), z - vec2(1.0, 0.0));
  if (s == 18) return cdiv(ccos(z), csin(z));                           // cot
  if (s == 19) return cdiv(vec2(1.0, 0.0), ccos(z));                   // sec
  if (s == 20) return cdiv(vec2(1.0, 0.0), csin(z));                   // csc
  if (s == 21) return catan(z);                                         // arctan
  if (s == 22) return csqr(z) + cdiv(vec2(1.0, 0.0), z);              // Joukowski z²+1/z
  if (s == 23) return csin(csqr(z));                                    // sin(z²)
  if (s == 24) return cmul(z, csin(z));                                 // z·sin(z)
  if (s == 25) return cpow(z, 0.5);                                     // z^½
  if (s == 26) return cpow(z, u_power);                                 // z^p  continuous exponent
  if (s == 27) return cmul(z, ctan(z));                                // z·tan(z)
  if (s == 28) return ctan(csqr(z));                                   // tan(z²)
  if (s == 29) return cmul(z, cdiv(ccos(z), csin(z)));                // z·cot(z)
  if (s == 30) return cmul(z, ctanh(z));                              // z·tanh(z)
  if (s == 31) return clog(z + cpow(csqr(z) + vec2(1.0,0.0), 0.5)); // arcsinh(z)
  if (s == 32) { vec2 n=vec2(1.0,0.0)+z; vec2 d=vec2(1.0,0.0)-z; return 0.5*clog(cdiv(n,d)); } // arctanh(z)
  if (s == 33) return cdiv(vec2(2.0,0.0), csin(2.0*z));              // tan+cot = 2/sin(2z)
  if (s == 34) return cmul(csqr(z), ctan(z));                         // z²·tan(z)
  if (s == 35) { vec2 z2=csqr(z); vec2 z3=cmul(z2,z); return cdiv(2.0*z3+vec2(1.0,0.0), 3.0*z2); } // Newton z³-1
  if (s == 36) { vec2 z3=cmul(csqr(z),z); vec2 z4=cmul(z3,z); return cdiv(3.0*z4+vec2(1.0,0.0), 4.0*z3); } // Newton z⁴-1
  if (s == 37) return cmul(z, cexp(z));                               // z·eᶻ  Lambert W
  if (s == 38) {
    // Jacobi elliptic sn(z|m) — rectangular-lattice approximation
    // m→0: reduces to sin(z);  m→1: reduces to tanh(z)
    float k  = clamp(u_jacobi_m, 0.0001, 0.9999);
    float cx = cos(z.x);
    float sx = sin(z.x);
    float ch = _cosh(z.y);
    float sh = _sinh(z.y);
    float dn = max(ch*ch - k*k*sx*sx, 1e-5);
    return vec2(sx*ch/dn, cx*sh/dn);
  }
  if (s == 39) {
    // Minkowski Lp norm space warp
    // Reshapes escape contours: p=1 diamond, p=2 circle (identity), p=4-8 squircle, p→∞ square
    float p_safe = max(u_mink_p, 0.1);
    float ax = abs(z.x);
    float ay = abs(z.y);
    float r_lp = pow(pow(ax, p_safe) + pow(ay, p_safe), 1.0 / p_safe);
    float r_euclid = length(z);
    if (r_euclid < 0.0001) return z;
    return z * (r_lp / r_euclid);
  }
  if (s == 40) {
    // Accelerated Collatz cosine extension; c is still added separately by Slot B.
    vec2 collatzLinear = vec2(1.0 + 4.0 * z.x, 4.0 * z.y);
    vec2 collatzFactor = vec2(1.0 + 2.0 * z.x, 2.0 * z.y);
    vec2 collatzCosine = ccos(3.141592653589793 * z);
    return 0.25 * (collatzLinear - cmul(collatzFactor, collatzCosine));
  }
  return csqr(z);
}

vec2 applySlotB(vec2 zn, vec2 c, int s) {
  if (s == 0) return zn + c;
  if (s == 1) return zn - c;
  if (s == 2) return cmul(zn, c);
  if (s == 3) return zn + cmul(c, c);
  if (s == 4) return zn + csin(c);
  if (s == 5) return cmul(cmul(zn, c), c);        // × c² loop
  if (s == 6) return cdiv(zn, c);                  // ÷ c  (inversive)
  if (s == 7) return cmul(zn, cexp(c));            // × exp(c)  organic whorls
  if (s == 8)  return zn + cmul(c, zn);                          // + c·z  = zn*(1+c) membrane
  if (s == 9)  return zn + ctan(c);                              // + tan(c)  singularity rips
  if (s == 10) return zn + cdiv(ccos(c), csin(c));               // + cot(c)  complementary tears
  if (s == 11) return cmul(zn, clog(c));                         // × log(c)  spiral compression
  if (s == 12) return zn + cmul(c, csqr(c));                     // + c³  three-fold symmetry
  if (s == 13) return cdiv(zn, zn + c);                          // ÷ (zn+c)  Möbius-ish
  if (s == 14) return cmul(zn, ccosh(c));                        // × cosh(c)  smooth amplitude mod
  return zn + c;
}

vec2 applySlotC(vec2 zn, vec2 z, vec2 zp, vec2 c, int s, int i, float dyn_box_r) {
  if (s == 0) return zn;
  if (s == 1) return zn + 0.5 * zp;
  if (s == 2) return zn + vec2(abs(z.x) - z.x, 0.0);
  if (s == 3) return cmul(zn, vec2(z.x, -z.y));
  if (s == 4) {
    vec2 d = z - u_pole;
    float l = max(dot(d,d), 1e-6);
    float sgn = u_pole_repel == 1 ? -1.0 : 1.0;
    return zn + u_pole_str * sgn * vec2(d.x / l, -d.y / l);
  }
  if (s == 5) return mod(zn, 4.0) - vec2(2.0);
  if (s == 6) {
    float a = u_rotate_acc == 1
      ? u_rotate_a * sqrt(float(i) + 1.0)
      : u_rotate_a;
    return cmul(zn, vec2(cos(a), sin(a)));
  }
  if (s == 7) return zn + 0.1 * vec2(sin(z.y * 7.3 + 1.1), sin(z.x * 6.1 + 2.3));
  if (s == 8) return vec2(abs(zn.x), abs(zn.y));
  if (s == 9) { vec2 t = vec2(abs(zn.x), abs(zn.y)); return t.y > t.x ? vec2(t.y, t.x) : t; }
  if (s == 10) { float d = max(dot(zn, zn), 1e-12); return vec2(zn.x, -zn.y) / d; }
  if (s == 11) {
    float r = length(zn);
    if (r < 1e-10) return zn;
    float N = float(u_spiral_n < 2 ? 2 : u_spiral_n);
    float theta = atan(zn.y, zn.x);
    float step_a = 6.28318530718 / N;
    float snapped = floor(theta / step_a + 0.5) * step_a;
    return r * vec2(cos(snapped), sin(snapped));
  }
  if (s == 12) return vec2(zn.x, -zn.y);             // Tricorn: conjugate z each step
  if (s == 13) return vec2(zn.y, zn.x);              // Re↔Im swap: 45° rotational symmetry
  if (s == 14) {
    // Box fold: reflect axes at ±dyn_box_r (may be orbit-trap driven)
    float fr = dyn_box_r;
    vec2 f;
    f.x = zn.x > fr ? 2.0*fr - zn.x : (zn.x < -fr ? -2.0*fr - zn.x : zn.x);
    f.y = zn.y > fr ? 2.0*fr - zn.y : (zn.y < -fr ? -2.0*fr - zn.y : zn.y);
    // Sphere fold (min_r=0.5, fixed_r=1.0 scaled by fr)
    float l2 = dot(f, f);
    float min_r2 = fr * fr * 0.25;
    float fix_r2 = fr * fr;
    if      (l2 < min_r2) f *= fix_r2 / max(min_r2, 1e-10);
    else if (l2 < fix_r2) f *= fix_r2 / max(l2, 1e-10);
    return f;
  }
  if (s == 15) {
    // Manhattan fold — fold along ±45° diagonals, creates diamond/octagonal geometry
    float a = (zn.x + zn.y) * 0.7071067812;
    float b = (zn.x - zn.y) * 0.7071067812;
    return vec2((abs(a) + abs(b)) * 0.7071067812, (abs(a) - abs(b)) * 0.7071067812);
  }
  if (s == 16) {
    // Log-radial snap — quantize |z| to nearest e^k shell
    float rr = length(zn);
    if (rr < 1e-6) return zn;
    float snapped = exp(floor(log(rr) + 0.5));
    return zn * (snapped / rr);
  }
  if (s == 17) {
    // Gaussian fold — pull 40% toward nearest integer lattice point (city-grid corners)
    vec2 grid = floor(zn + vec2(0.5));
    return mix(zn, grid, 0.4);
  }
  if (s == 18) {
    // Axis fold at ±1 — fast box fold without sphere fold (creates sharp ±1 reflections)
    vec2 f2;
    f2.x = zn.x > 1.0 ? 2.0 - zn.x : (zn.x < -1.0 ? -2.0 - zn.x : zn.x);
    f2.y = zn.y > 1.0 ? 2.0 - zn.y : (zn.y < -1.0 ? -2.0 - zn.y : zn.y);
    return f2;
  }
  if (s == 19) {
    // Sierpiński gasket fold — IFS triangle attractor
    // Sort so x ≥ y (fold across diagonal), then scale ×2 toward corner vertex
    vec2 f3 = abs(zn);
    if (f3.x < f3.y) f3 = f3.yx;
    f3 = f3 * 2.0 - vec2(1.0, 0.0);
    return f3;
  }
  if (s == 20) {
    // Grid snap fold — cell-parity reflection.
    // Odd-indexed cells flip direction; even cells do not.
    // Magnitude is preserved → escape still fires; walls appear as
    // directional discontinuities at cell boundaries.
    float _s = max(u_grid_snap_size, 0.01);
    vec2 _ci = floor(zn / _s);
    vec2 _local = zn - _ci * _s;
    float fx = mod(abs(_ci.x), 2.0) < 1.0 ? 1.0 : -1.0;
    float fy = mod(abs(_ci.y), 2.0) < 1.0 ? 1.0 : -1.0;
    return _ci * _s + _local * vec2(fx, fy);
  }
  if (s == 21) {
    // N-fold dihedral mirror (Islamic geometry) — folds the plane into
    // one wedge of 2π/N then reflects across the wedge bisector.
    // N=6 → hexagonal  N=8 → octagonal  N=12 → 12-pointed star  etc.
    float _N   = float(u_nfold < 2 ? 2 : u_nfold);
    float _r   = length(zn);
    if (_r < 1e-10) return zn;
    float _ang = atan(zn.y, zn.x);
    float _w   = 6.28318530718 / _N;
    _ang = mod(_ang, _w);
    if (_ang > _w * 0.5) _ang = _w - _ang;
    return _r * vec2(cos(_ang), sin(_ang));
  }
  if (s == 22) {
    // Angle snap — quantizes the polar angle of zn to the nearest spoke,
    // then blends between original and fully-snapped via u_snap_strength.
    float _r2 = length(zn);
    if (_r2 < 1e-10) return zn;
    float _th = atan(zn.y, zn.x);
    float _step;
    if      (u_angle_snap_mode == 0) _step = 1.5707963; // 90° = π/2
    else if (u_angle_snap_mode == 1) _step = 0.7853982; // 45° = π/4
    else if (u_angle_snap_mode == 2) _step = 0.5235988; // 30° = π/6
    else                             _step = 2.3998110; // golden angle
    float _snapped = floor(_th / _step + 0.5) * _step;
    float _blended = mix(_th, _snapped, clamp(u_snap_strength, 0.0, 1.0));
    return _r2 * vec2(cos(_blended), sin(_blended));
  }
  return zn;
}

vec2 applySlotD(vec2 z, vec2 c, int s, int i) {
  if (s == 0) return z;
  float l = length(z);
  if (s == 1) return cmul(z, vec2(cos(l), sin(l)));                    // z·e^(i|z|) — phase twist
  if (s == 2) { float l2 = max(l, 1e-6); return vec2(csqr(z).x, -csqr(z).y) / l2; } // conj(z²)/|z|
  if (s == 3) { // (z²+1)/(2z) — Newton basin step, dual attractors at ±1
    vec2 denom = max(l*l, 1e-6) * 2.0 * vec2(1.0, 0.0);
    return cdiv(csqr(z) + vec2(1.0, 0.0), 2.0 * z);
  }
  if (s == 4) { float sl = sin(l * 3.14159265); return z * (sl * 0.5 + 0.5); } // z·sin(|z|π) radial pulse
  if (s == 5) return vec2(abs(z.x), z.y);                              // |Re(z)| fold — real axis only
  if (s == 6) return z + 0.3 * vec2(z.x, -z.y);                      // z + 0.3·conj(z) — conjugate mix
  if (s == 7) {
    // Phase Echo: view angle + zoom act as carrier frequencies.
    // Rotates z by an angle derived from dot(z, carrier), synchronising
    // local fractal oscillation with the global frame parameters.
    vec2 carrier = vec2(cos(u_view_angle), sin(u_view_angle)) * u_zoom_level * 0.1;
    float phase  = dot(z, carrier) * u_phase_echo_str;
    float cp = cos(phase); float sp = sin(phase);
    return vec2(z.x * cp - z.y * sp, z.x * sp + z.y * cp);
  }
  if (s == 8) {
    // Menger sponge 2D cross-section — direction-only fold.
    // Compute the Menger angular structure, then rescale back to the original
    // magnitude so the escape test can still fire.
    float pre = length(z);
    float mx = z.x - 3.0 * floor(z.x / 3.0);   // positive mod 3
    float my = z.y - 3.0 * floor(z.y / 3.0);
    if (mx > 1.5) mx = 3.0 - mx;                // mirror → [0, 1.5]
    if (my > 1.5) my = 3.0 - my;
    vec2 fm = vec2(mx, my);
    if (fm.x > 0.5 && fm.y > 0.5) fm *= 0.5;   // collapse center cell inward
    float post = length(fm);
    if (post > 1e-6) fm = fm * (pre / post);    // restore original magnitude
    return fm;
  }
  return z;
}

// ── Cosine palette helper (for quaternion mode) ───────────────────────────
vec3 cosine_palette(float t) {
  return clamp(u_pal_a + u_pal_b * cos(6.28318530718 * (u_pal_c * t + u_pal_d)), 0.0, 1.0);
}

// ── Quaternion helpers ────────────────────────────────────────────────────
vec4 qmul(vec4 q1, vec4 q2) {
  return vec4(
    q1.w*q2.w - dot(q1.xyz, q2.xyz),
    q1.w*q2.xyz + q2.w*q1.xyz + cross(q1.xyz, q2.xyz)
  );
}
vec4 qsqr(vec4 q) {
  return vec4(q.w*q.w - dot(q.xyz, q.xyz), 2.0*q.w*q.xyz);
}
float qmag2(vec4 q) { return dot(q, q); }

// ── Solid symmetry fold modules ───────────────────────────────────────────
vec4 foldCube(vec4 q) {
  vec3 p = abs(q.xyz);
  if (p.x < p.y) { float _t = p.x; p.x = p.y; p.y = _t; }
  if (p.x < p.z) { float _t = p.x; p.x = p.z; p.z = _t; }
  if (p.y < p.z) { float _t = p.y; p.y = p.z; p.z = _t; }
  return vec4(q.w, p);
}
vec4 foldTetra(vec4 q) {
  vec3 p = q.xyz;
  if (p.x + p.y < 0.0) p.xy = -p.yx;
  if (p.x + p.z < 0.0) p.xz = -p.zx;
  if (p.y + p.z < 0.0) p.yz = -p.zy;
  return vec4(q.w, p);
}
vec4 foldIco(vec4 q) {
  vec3 p = q.xyz;
  vec3 n0 = normalize(vec3(0.0,  1.0, PHI));
  vec3 n1 = normalize(vec3(0.0, -1.0, PHI));
  vec3 n2 = normalize(vec3(1.0,  PHI, 0.0));
  vec3 n3 = normalize(vec3(-1.0, PHI, 0.0));
  vec3 n4 = normalize(vec3(PHI,  0.0,  1.0));
  vec3 n5 = normalize(vec3(PHI,  0.0, -1.0));
  for (int _i = 0; _i < 3; _i++) {
    p -= 2.0 * min(0.0, dot(p, n0)) * n0;
    p -= 2.0 * min(0.0, dot(p, n1)) * n1;
    p -= 2.0 * min(0.0, dot(p, n2)) * n2;
    p -= 2.0 * min(0.0, dot(p, n3)) * n3;
    p -= 2.0 * min(0.0, dot(p, n4)) * n4;
    p -= 2.0 * min(0.0, dot(p, n5)) * n5;
  }
  return vec4(q.w, p);
}
vec4 foldKelvin(vec4 q) {
  vec3 p = abs(q.xyz);
  if (p.x < p.y) { float _t = p.x; p.x = p.y; p.y = _t; }
  if (p.x < p.z) { float _t = p.x; p.x = p.z; p.z = _t; }
  if (p.y < p.z) { float _t = p.y; p.y = p.z; p.z = _t; }
  float _s = p.x + p.y + p.z;
  if (_s > 1.41421356) p -= (_s - 1.41421356) / 3.0;
  return vec4(q.w, p);
}
vec4 foldSCD(vec4 q, float slice_w) {
  vec3 p = q.xyz;
  float zLayer = floor(p.z + 0.5);
  float theta  = (2.0 * 3.14159265 / 3.0) * zLayer * max(0.1, abs(slice_w));
  float c_th = cos(theta); float s_th = sin(theta);
  p.xy = vec2(c_th*p.x - s_th*p.y, s_th*p.x + c_th*p.y);
  p.x = abs(p.x); p.y = abs(p.y);
  if (p.x * 1.73205 + p.y > 1.0) {
    vec2 _n = normalize(vec2(1.73205, 1.0));
    p.xy -= 2.0 * dot(p.xy, _n) * _n;
  }
  p.z = fract(p.z) - 0.5;
  return vec4(q.w, p);
}
vec4 applySolidFold(vec4 q, int mode, float param) {
  if (mode == 1) return foldCube(q);
  if (mode == 2) return foldTetra(q);
  if (mode == 3) return foldIco(q);
  if (mode == 4) return foldKelvin(q);
  if (mode == 5) return foldSCD(q, param);
  return q;
}

// ── 4D Quaternion iterator ────────────────────────────────────────────────
float quatIterate(vec2 screen_xy, out float smooth_t) {
  vec4 q, qc;
  // Convention: scalar (real) part lives in q.w; imaginary i in q.x.
  // Screen x → scalar (q.w), screen y → first imaginary (q.x).
  // This ensures the Z=W=0 slice is identical to the standard 2D Mandelbrot/Julia.
  if (u_quat_mode == 1) {
    // Julia: screen pixel → starting q; Julia seed → c
    q  = vec4(screen_xy.y, u_quat_slice_z, u_quat_slice_w, screen_xy.x);
    qc = vec4(u_julia_c.y,  u_quat_cz,     u_quat_cw,     u_julia_c.x);
  } else {
    // Mandelbrot: q starts at 0; pixel position → c
    q  = vec4(0.0);
    qc = vec4(screen_xy.y, u_quat_slice_z, u_quat_slice_w, screen_xy.x);
  }
  const int MAX_Q_ITER = 256;
  for (int i = 0; i < MAX_Q_ITER; i++) {
    if (i >= u_quat_depth) break;
    q = qsqr(q) + qc;
    q = applySolidFold(q, u_quat_solid, u_quat_slice_w);
    float m2 = qmag2(q);
    if (m2 > 4.0) {
      smooth_t = float(i) - log2(max(log2(max(m2, 1.0001)), 1e-6)) + 4.0;
      smooth_t = clamp(smooth_t / max(float(u_quat_depth), 1.0), 0.0, 1.0);
      return float(i);
    }
  }
  smooth_t = 0.0;
  return -1.0;
}

// ── Colour palettes 0–11 ────────────────────────────────────────────
vec3 palette0(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.05, 0.02, 0.14);
  vec3 c1 = vec3(0.03, 0.16, 0.22);
  vec3 c2 = vec3(0.07, 0.24, 0.10);
  vec3 c3 = vec3(0.44, 0.16, 0.04);
  vec3 c4 = vec3(0.56, 0.42, 0.06);
  vec3 c5 = vec3(0.77, 0.64, 0.20);
  vec3 c6 = vec3(0.95, 0.91, 0.74);
  float s = t * 6.0;
  int seg = int(s);
  float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  if (seg == 4) return mix(c4, c5, f);
  return mix(c5, c6, f);
}
vec3 palette1(float t) {
  // Chromatic: violet → teal → cyan → mint → gold → sienna → magenta
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.06, 0.02, 0.14);
  vec3 c1 = vec3(0.04, 0.22, 0.38);
  vec3 c2 = vec3(0.08, 0.52, 0.72);
  vec3 c3 = vec3(0.35, 0.78, 0.68);
  vec3 c4 = vec3(0.82, 0.78, 0.25);
  vec3 c5 = vec3(0.72, 0.28, 0.08);
  vec3 c6 = vec3(0.42, 0.06, 0.28);
  float s = t * 6.0;
  int seg = int(s);
  float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  if (seg == 4) return mix(c4, c5, f);
  return mix(c5, c6, f);
}
vec3 palette2(float t) {
  // Aurora: midnight → indigo → vivid violet → electric green → chartreuse → gold → rose
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.01, 0.02, 0.08);
  vec3 c1 = vec3(0.12, 0.05, 0.35);
  vec3 c2 = vec3(0.48, 0.08, 0.65);
  vec3 c3 = vec3(0.12, 0.72, 0.42);
  vec3 c4 = vec3(0.68, 0.92, 0.28);
  vec3 c5 = vec3(0.92, 0.86, 0.52);
  vec3 c6 = vec3(0.85, 0.48, 0.52);
  float s = t * 6.0;
  int seg = int(s);
  float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  if (seg == 4) return mix(c4, c5, f);
  return mix(c5, c6, f);
}
vec3 palette3(float t) {
  // Alchemy: black → cinnabar → vermillion → gold → sulfur-green → viridian → ultramarine
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.04, 0.03, 0.05);
  vec3 c1 = vec3(0.45, 0.06, 0.04);
  vec3 c2 = vec3(0.88, 0.26, 0.04);
  vec3 c3 = vec3(0.96, 0.80, 0.10);
  vec3 c4 = vec3(0.62, 0.88, 0.32);
  vec3 c5 = vec3(0.06, 0.42, 0.38);
  vec3 c6 = vec3(0.06, 0.08, 0.42);
  float s = t * 6.0;
  int seg = int(s);
  float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  if (seg == 4) return mix(c4, c5, f);
  return mix(c5, c6, f);
}
vec3 palette4(float t) {
  // Arctic: polar night → glacier → aurora green → snow
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.01, 0.01, 0.06);
  vec3 c1 = vec3(0.04, 0.12, 0.28);
  vec3 c2 = vec3(0.06, 0.42, 0.50);
  vec3 c3 = vec3(0.18, 0.72, 0.48);
  vec3 c4 = vec3(0.72, 0.88, 0.96);
  vec3 c5 = vec3(0.96, 0.98, 1.00);
  float s = t * 5.0; int seg = int(s); float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  return mix(c4, c5, f);
}
vec3 palette5(float t) {
  // Volcanic: obsidian → ember → lava orange → hot ash
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.02, 0.01, 0.01);
  vec3 c1 = vec3(0.28, 0.04, 0.01);
  vec3 c2 = vec3(0.72, 0.16, 0.02);
  vec3 c3 = vec3(0.92, 0.52, 0.04);
  vec3 c4 = vec3(0.98, 0.88, 0.30);
  vec3 c5 = vec3(0.70, 0.68, 0.64);
  float s = t * 5.0; int seg = int(s); float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  return mix(c4, c5, f);
}
vec3 palette6(float t) {
  // Painter's RYB: yellow → red → blue (classical primaries cycle)
  t = fract(t);
  vec3 c0 = vec3(0.95, 0.88, 0.05);
  vec3 c1 = vec3(0.88, 0.08, 0.06);
  vec3 c2 = vec3(0.08, 0.16, 0.82);
  float s = t * 3.0; int seg = int(s); float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  return mix(c2, c0, f);
}
vec3 palette7(float t) {
  // Painter's Expanded: red → yellow → orange → green → blue
  t = fract(t);
  vec3 c0 = vec3(0.88, 0.08, 0.06);
  vec3 c1 = vec3(0.95, 0.88, 0.05);
  vec3 c2 = vec3(0.92, 0.50, 0.04);
  vec3 c3 = vec3(0.10, 0.68, 0.12);
  vec3 c4 = vec3(0.08, 0.16, 0.82);
  float s = t * 5.0; int seg = int(s); float f = fract(s);
  if (seg == 0) return mix(c0, c1, f);
  if (seg == 1) return mix(c1, c2, f);
  if (seg == 2) return mix(c2, c3, f);
  if (seg == 3) return mix(c3, c4, f);
  return mix(c4, c0, f);
}
vec3 palette8(float t) {
  // Complementary: alternating hue/complement pairs
  float flip = step(0.5, t);
  float baseH = t * 0.3;
  float h = fract(baseH + flip * 0.5);
  float val = flip > 0.5 ? 0.38 : 0.62;
  return hsv2rgb(vec3(h, 0.86, val));
}
vec3 palette9(float t) {
  // Golden Ratio cosine palette — phi = 0.6180339887
  float r = 0.5 + 0.5 * cos(6.28318530718 * (t + 0.0));
  float g = 0.5 + 0.5 * cos(6.28318530718 * (t + 0.6180339887));
  float b = 0.5 + 0.5 * cos(6.28318530718 * (t + 1.2360679774));
  return vec3(r, g, b);
}
vec3 palette10(float t) {
  // Deep Field: two-frequency cosine — indigo → purple → rose → gold
  float r1 = 0.45 + 0.45 * cos(6.28318530718 * (t        + 0.65));
  float g1 = 0.25 + 0.25 * cos(6.28318530718 * (t        + 0.90));
  float b1 = 0.60 + 0.40 * cos(6.28318530718 * (t        + 0.00));
  float r2 = 0.20 + 0.20 * cos(6.28318530718 * (t * 3.0  + 0.10));
  float g2 = 0.10 + 0.10 * cos(6.28318530718 * (t * 3.0  + 0.50));
  float b2 = 0.12 + 0.12 * cos(6.28318530718 * (t * 3.0  + 0.80));
  return clamp(vec3(r1 + r2, g1 + g2, b1 + b2), vec3(0.0), vec3(1.0));
}
vec3 palette11(float t) {
  // Op Art: near-black / near-white banding — both carry chroma so hue shift tints them
  // nearBlack S≈0.75 V=0.12 — dark indigo;  nearWhite S≈0.14 V=0.97 — pale lavender
  float light = step(0.5, fract(t));
  vec3 nearBlack = vec3(0.04, 0.03, 0.12);
  vec3 nearWhite = vec3(0.88, 0.84, 0.97);
  return mix(nearBlack, nearWhite, light);
}

// ── New organic palettes 12–16 ────────────────────────────────────────────
// Palette 12: Cosine IQ — fully parametric via u_pal_a/b/c/d (set from JS)
vec3 palette12(float t) {
  return clamp(u_pal_a + u_pal_b * cos(6.28318530718 * (u_pal_c * t + u_pal_d)), 0.0, 1.0);
}
// Palette 13: Umber — warm earthy darks → terracotta → ochre → cream (no pure blacks)
vec3 palette13(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.12, 0.07, 0.04); vec3 c1 = vec3(0.26, 0.12, 0.05);
  vec3 c2 = vec3(0.50, 0.20, 0.07); vec3 c3 = vec3(0.70, 0.44, 0.12);
  vec3 c4 = vec3(0.84, 0.68, 0.35); vec3 c5 = vec3(0.92, 0.86, 0.68);
  float s = t*5.0; int seg=int(s); float f=fract(s);
  if (seg==0) return cr4(2.0*c0-c1, c0, c1, c2, f);
  if (seg==1) return cr4(c0, c1, c2, c3, f);
  if (seg==2) return cr4(c1, c2, c3, c4, f);
  if (seg==3) return cr4(c2, c3, c4, c5, f);
  return cr4(c3, c4, c5, 2.0*c5-c4, f);
}
// Palette 14: Kelp — lifted deep teal → forest green → sage → warm cream
vec3 palette14(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.04, 0.12, 0.12); vec3 c1 = vec3(0.05, 0.24, 0.20);
  vec3 c2 = vec3(0.07, 0.40, 0.28); vec3 c3 = vec3(0.20, 0.56, 0.30);
  vec3 c4 = vec3(0.55, 0.70, 0.36); vec3 c5 = vec3(0.87, 0.83, 0.62);
  float s = t*5.0; int seg=int(s); float f=fract(s);
  if (seg==0) return cr4(2.0*c0-c1, c0, c1, c2, f);
  if (seg==1) return cr4(c0, c1, c2, c3, f);
  if (seg==2) return cr4(c1, c2, c3, c4, f);
  if (seg==3) return cr4(c2, c3, c4, c5, f);
  return cr4(c3, c4, c5, 2.0*c5-c4, f);
}
// Palette 15: Dusk — lifted plum → dusty rose → amber → soft gold
vec3 palette15(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.12, 0.06, 0.16); vec3 c1 = vec3(0.28, 0.10, 0.34);
  vec3 c2 = vec3(0.52, 0.24, 0.42); vec3 c3 = vec3(0.70, 0.42, 0.20);
  vec3 c4 = vec3(0.86, 0.70, 0.32); vec3 c5 = vec3(0.93, 0.88, 0.70);
  float s = t*5.0; int seg=int(s); float f=fract(s);
  if (seg==0) return cr4(2.0*c0-c1, c0, c1, c2, f);
  if (seg==1) return cr4(c0, c1, c2, c3, f);
  if (seg==2) return cr4(c1, c2, c3, c4, f);
  if (seg==3) return cr4(c2, c3, c4, c5, f);
  return cr4(c3, c4, c5, 2.0*c5-c4, f);
}
// Palette 16: Slate — lifted dark slate → steel blue → muted teal-grey → warm stone
vec3 palette16(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.06, 0.09, 0.16); vec3 c1 = vec3(0.12, 0.20, 0.34);
  vec3 c2 = vec3(0.26, 0.36, 0.50); vec3 c3 = vec3(0.42, 0.50, 0.46);
  vec3 c4 = vec3(0.65, 0.57, 0.43); vec3 c5 = vec3(0.88, 0.84, 0.76);
  float s = t*5.0; int seg=int(s); float f=fract(s);
  if (seg==0) return cr4(2.0*c0-c1, c0, c1, c2, f);
  if (seg==1) return cr4(c0, c1, c2, c3, f);
  if (seg==2) return cr4(c1, c2, c3, c4, f);
  if (seg==3) return cr4(c2, c3, c4, c5, f);
  return cr4(c3, c4, c5, 2.0*c5-c4, f);
}

vec3 applyPalette(float t, int id) {
  if (id ==  1) return palette1(t);
  if (id ==  2) return palette2(t);
  if (id ==  3) return palette3(t);
  if (id ==  4) return palette4(t);
  if (id ==  5) return palette5(t);
  if (id ==  6) return palette6(t);
  if (id ==  7) return palette7(t);
  if (id ==  8) return palette8(t);
  if (id ==  9) return palette9(t);
  if (id == 10) return palette10(t);
  if (id == 11) return palette11(t);
  if (id == 12) return palette12(t);
  if (id == 13) return palette13(t);
  if (id == 14) return palette14(t);
  if (id == 15) return palette15(t);
  if (id == 16) return palette16(t);
  return palette0(t);
}

// ── More Boxy Grid helpers ─────────────────────────────────────────────────
float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
// More Boxy Grid helpers removed — caused GPU context loss on Metal/Safari.

// ── Super Orbit Trap helpers ───────────────────────────────────────────────
float _pnHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
float _paperNoise(vec2 uv) {
  vec2 wuv = uv * u_paper_scale;
  if (u_paper_warp > 0.001) {
    vec2 off = vec2(_pnHash(wuv * 0.5 + vec2(1.7, 9.2)),
                    _pnHash(wuv * 0.5 + vec2(8.3, 2.8)));
    wuv += off * u_paper_warp;
  }
  float n = 0.0; float amp = 0.5;
  for (int _oi = 0; _oi < 4; _oi++) {
    n += amp * _pnHash(wuv);
    wuv *= 2.0; amp *= 0.5;
  }
  return n;
}
vec3 _orbitColor(float tia_avg, float trap_minDist, float trap_density, vec2 uv, vec3 base_col) {
  vec3 orbit_col = vec3(0.0);
  float total_alpha = 0.0;
  // TIA — contrast-stretched, gamma-curved, optionally N-banded
  if (u_tia_active > 0.5) {
    float tia_s = clamp((tia_avg - u_tia_lo) / max(u_tia_hi - u_tia_lo, 0.001), 0.0, 1.0);
    tia_s = pow(tia_s, u_tia_gamma);
    float tia_t = u_tia_bands > 1.5 ? fract(tia_s * u_tia_bands) : tia_s;
    orbit_col   = u_pal_a + u_pal_b * cos(6.28318 * (u_pal_c * tia_t + u_pal_d));
    total_alpha = tia_s;
  }
  // Orbit trap — iso-contour coloring along the geometry boundary
  if (u_trap_active > 0.5 && u_trap_type > 0.5) {
    float grain = 0.0;
    if (u_paper_str > 0.001) grain = _paperNoise(uv);
    // ── Cauliflower bleed: multi-octave screen-space noise makes the trap boundary
    // swell and pucker irregularly — ink soaking into rice paper fibers.
    // Each octave adds a different scale of lumpiness (large lobes → fine stipple).
    float bleed_mask = 0.0;
    if (u_bleed_str > 0.001) {
      float f1 = _pnHash(uv *  2.8 + vec2(1.7, 9.2));   // large blob lobes
      float f2 = _pnHash(uv *  8.3 + vec2(3.3, 2.8));   // medium bumps
      float f3 = _pnHash(uv * 24.1 + vec2(7.1, 5.6));   // small pits
      float f4 = _pnHash(uv * 71.5 + vec2(4.2, 1.3));   // fine stipple
      bleed_mask = f1*0.45 + f2*0.28 + f3*0.18 + f4*0.09;
      bleed_mask = pow(max(bleed_mask, 0.0), 0.6);       // bias toward spreading
    }
    // ── Iso-contour rings tracing the geometry shape
    float ring_t = fract(trap_minDist * u_trap_weight * 0.35);
    // ── Edge threshold swells with bleed — this is the cauliflower boundary
    float base_thresh = max(u_trap_scale * 0.08, 0.015);
    float edge_thresh = u_trap_sharp > 0.5
      ? fwidth(trap_minDist) * u_trap_line_w
      : base_thresh * (1.0 + bleed_mask * u_bleed_str * 12.0);
    float edge        = 1.0 - smoothstep(0.0, edge_thresh, trap_minDist);
    // ── Soft density glow fills interior; also blooms with bleed
    float glow_str = trap_density * 0.08 * (1.0 + grain * u_paper_str);
    float glow     = smoothstep(0.0, 1.0 + bleed_mask * u_bleed_str * 8.0, glow_str);
    float trap_alpha = u_trap_sharp > 0.5
      ? clamp(edge, 0.0, 1.0)                // sharp: lines only — no interior colour wash
      : clamp(max(glow, edge), 0.0, 1.0);   // soft: keep density glow
    vec3  trap_col   = u_trap_sharp > 0.5
      ? u_trap_line_rgb
      : u_pal_a + u_pal_b * cos(6.28318 * (u_pal_c * ring_t + u_pal_d));
    // White flash at the hard boundary edge (soft mode only)
    if (u_trap_sharp < 0.5) trap_col = mix(trap_col, vec3(1.0), edge * 0.35);
    orbit_col    = mix(orbit_col, trap_col, clamp(trap_alpha, 0.0, 1.0));
    total_alpha  = max(total_alpha, clamp(trap_alpha, 0.0, 1.0));
  }
  // Photo integration (Phase 3)
  if (u_photo_mode > 0.5 && total_alpha > 0.0) {
    vec3 photo = texture2D(u_photo_tex, uv).rgb;
    if (u_photo_mode < 1.5) orbit_col = mix(orbit_col, photo, total_alpha);
    else orbit_col *= (0.5 + photo * 0.5);
  }
  // Apply main Hue slider to orbit color — lets Mono/greyscale palette be tinted
  if (u_hue_shift != 0.0 && total_alpha > 0.001) {
    vec3 hsv_oc = rgb2hsv(orbit_col);
    hsv_oc.x   = fract(hsv_oc.x + u_hue_shift);
    orbit_col   = hsv2rgb(hsv_oc);
  }
  // Orbit trap = PURE replacement (fires at full trap_alpha, no blend-slider dilution)
  // TIA = gentle wash modulated by the blend slider
  float bf = (u_trap_active > 0.5 && u_trap_type > 0.5)
             ? total_alpha
             : (u_orbit_blend * total_alpha);
  if (u_blend_mode < 0.5) return mix(base_col, orbit_col, bf);
  if (u_blend_mode < 1.5) {
    vec3 _add = base_col + orbit_col * bf;
    if (u_additive_knee > 0.01) {
      // Hue-preserving glow knee: colors stay vivid instead of washing to white.
      // Values ≤ max-channel=1 pass through unchanged; overflow is redistributed
      // to preserve hue by scaling the whole triplet down to keep max ≤ 1.
      // Mix between hard-clamp and hue-scale by knee amount.
      float _mx = max(max(_add.r, _add.g), _add.b);
      if (_mx > 1.0) {
        vec3 _sc = _add / _mx;
        _add = mix(clamp(_add, 0.0, 1.0), _sc, u_additive_knee);
      }
      return _add;
    }
    return clamp(_add, 0.0, 1.0);
  }
  return 1.0 - (1.0 - base_col) * (1.0 - orbit_col * bf);
}

// Map Colors — select from up to 11 user colors by orbit+angle index
vec3 _mapCol(int i) {
  if (i<=0)  return u_mc0;   if (i==1)  return u_mc1;   if (i==2)  return u_mc2;
  if (i==3)  return u_mc3;   if (i==4)  return u_mc4;   if (i==5)  return u_mc5;
  if (i==6)  return u_mc6;   if (i==7)  return u_mc7;   if (i==8)  return u_mc8;
  if (i==9)  return u_mc9;   return u_mc10;
}

// Gamut compression — desaturate + soft-clip for CMYK print-safe output
vec3 _printSafe(vec3 c) {
  float Y    = dot(c, vec3(0.2126, 0.7152, 0.0722)); // perceptual luminance (Rec.709)
  vec3  d    = mix(c, vec3(Y), 0.30);                 // 30 pct pull toward neutral grey
  vec3  over = max(d - vec3(0.88), vec3(0.0));
  d = d - over * 0.85;                                // soft knee: compress above 0.88
  return clamp(d, vec3(0.04), vec3(0.94));            // lift inkable shadows, cap paper-white
}

${DETAIL_REVEAL_GLSL}
${SPLICE_GLSL}
void main() {
  // Tessellation snap
  vec2 fragPos = gl_FragCoord.xy;
  if (u_grid_px > 0.5) {
    fragPos = floor(fragPos / u_grid_px) * u_grid_px + u_grid_px * 0.5;
  }
  vec2 uv = (fragPos - 0.5 * u_res) / u_res.y;
  // View-plane rotation — rotate UV before mapping to complex plane
  float _cosV = cos(u_view_angle); float _sinV = sin(u_view_angle);
  uv = vec2(uv.x * _cosV - uv.y * _sinV, uv.x * _sinV + uv.y * _cosV);
  vec2 coord = u_center + uv / u_zoom;

  // Domain warp — bend the viewing coordinate before fractal mapping.
  // Creates a wavy-glass / liquid distortion of the whole geometry.
  if (u_domain_warp > 0.0) {
    vec2 dw = vec2(hash2(coord * 2.3 + vec2(1.7, 0.0)),
                   hash2(coord * 2.3 + vec2(0.0, 7.3))) - 0.5;
    coord += dw * u_domain_warp;
  }

  // ── 4D Quaternion Explorer early return ──────────────────────────────────
  if (u_quat_mode > 0) {
    vec3 dm_col = vec3(0.0);
    float qt_smooth = 0.0;
    float qt_esc = quatIterate(coord, qt_smooth);
    if (qt_esc >= 0.0) dm_col = cosine_palette(qt_smooth);
    if (u_hue_shift != 0.0) {
      vec3 hsv_dm = rgb2hsv(dm_col);
      hsv_dm.x = fract(hsv_dm.x + u_hue_shift);
      dm_col = hsv2rgb(hsv_dm);
    }
    gl_FragColor = vec4(_revealDetail(dm_col), 1.0);
    return;
  }

  vec2 z, c;
  if (u_mode == 0) {
    z = vec2(0.0); c = coord;        // Mandelbrot
  } else {
    // Julia / Custom — u_jm_blend morphs 0=pure Julia → 1=pure Mandelbrot
    z = mix(coord,     vec2(0.0), u_jm_blend);
    c = mix(u_julia_c, coord,     u_jm_blend);
  }
  // c-scale constant (applies in all modes)
  c = c * u_c_scale;

  // z₀ seed noise — tiny per-pixel perturbation to the orbit starting point.
  // Breaks periodic-orbit lock-in and softens fold/symmetry seam lines.
  if (u_seed_noise > 0.0) {
    z += (vec2(hash2(coord * 7.1), hash2(coord * 7.1 + vec2(3.7, 1.9))) - 0.5) * u_seed_noise;
  }

  // ── Bake-In Precursor ───────────────────────────────────────────────────────
  // Evaluate the orbit trap SDF gradient at c, then nudge c along that gradient
  // before the main iteration loop. The trap geometry becomes embedded into the
  // fractal's mathematical structure rather than applied as a post-process overlay.
  if (u_bake_active > 0.5 && u_trap_active > 0.5 && u_trap_type > 0.5) {
    vec2  bi_p   = c - u_trap_pos;
    float bi_r   = length(bi_p);
    float bi_ang = atan(bi_p.y, bi_p.x);
    float bi_d;  // signed SDF distance (+ = outside, - = inside)
    vec2  bi_g;  // outward gradient direction (will be normalised)
    float bi_ts  = max(u_trap_scale, 0.0001);
    if (u_trap_type < 1.5) {
      // Point
      bi_d = bi_r - bi_ts;
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    } else if (u_trap_type < 2.5) {
      // Box
      bi_d = max(abs(bi_p.x), abs(bi_p.y)) - bi_ts;
      bi_g = abs(bi_p.x) > abs(bi_p.y) ? vec2(sign(bi_p.x), 0.0) : vec2(0.0, sign(bi_p.y));
    } else if (u_trap_type < 3.5) {
      // Ring
      bi_d = bi_r - bi_ts;
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    } else if (u_trap_type < 4.5) {
      // Cross
      bi_d = min(abs(bi_p.x), abs(bi_p.y));
      bi_g = abs(bi_p.x) < abs(bi_p.y) ? vec2(sign(bi_p.x), 0.0) : vec2(0.0, sign(bi_p.y));
    } else if (u_trap_type < 5.5) {
      // Smooth Blob — two-lobe approximation
      vec2 bc1 = bi_p - vec2(bi_ts * 0.4, 0.0);
      float br1 = length(bc1) - bi_ts * 0.7;
      vec2 bc2 = bi_p + vec2(bi_ts * 0.3, bi_ts * 0.2);
      float br2 = length(bc2) - bi_ts * 0.55;
      if (br1 < br2) { bi_d = br1; bi_g = length(bc1) > 0.001 ? bc1 / length(bc1) : vec2(1.0,0.0); }
      else           { bi_d = br2; bi_g = length(bc2) > 0.001 ? bc2 / length(bc2) : vec2(1.0,0.0); }
    } else if (u_trap_type < 6.5) {
      // Superellipse |x|^n + |y|^n = scale^n
      float bi_n = max(u_trap_power, 0.1);
      bi_d = pow(pow(abs(bi_p.x)+1e-10, bi_n) + pow(abs(bi_p.y)+1e-10, bi_n), 1.0/bi_n) - bi_ts;
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    } else if (u_trap_type < 7.5) {
      // Cardioid r = scale*(1 - cos θ)
      bi_d = bi_r - bi_ts * (1.0 - cos(bi_ang));
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    } else if (u_trap_type < 8.5) {
      // Limaçon r = scale*(1 + 0.7*cos θ)
      bi_d = bi_r - bi_ts * (1.0 + 0.7 * cos(bi_ang));
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    } else {
      // Julia Blob — approximate as point
      bi_d = bi_r - bi_ts;
      bi_g = bi_r > 0.001 ? bi_p / bi_r : vec2(1.0, 0.0);
    }
    float bi_gl = length(bi_g);
    if (bi_gl > 0.001) bi_g /= bi_gl;
    // Push c along gradient by (distance × strength). Capped to 2×scale to stay finite.
    c += bi_g * clamp(bi_d, -bi_ts * 2.0, bi_ts * 2.0) * u_bake_str * 0.35;
  }

  // Holographic self-feedback — previous frame perturbs c; extended params add depth.
  vec4 holoSample = vec4(0.0); // full prev-frame sample, reused for trail decay below
  if (u_holo_active > 0.5) {
    vec2 screenUV = gl_FragCoord.xy / u_res;
    // Zoom: sample prev frame at slightly scaled UV (creates tunnel / expand effect)
    vec2 sampleUV = (screenUV - 0.5) * u_holo_zoom + 0.5;
    // Drift: slow circular offset so patterns flow rather than staying fixed
    sampleUV += vec2(cos(u_time * 1.3), sin(u_time)) * u_holo_drift * 0.008;
    // Chromatic split: R, G sampled from slightly offset UVs
    float hr = texture2D(u_holo_tex, sampleUV + vec2(u_holo_chroma, 0.0)).r;
    float hg = texture2D(u_holo_tex, sampleUV).g;
    holoSample = texture2D(u_holo_tex, sampleUV);  // full sample for trail decay
    vec2 disp = vec2(hr, hg) * 2.0 - 1.0;
    // Contrast: scale displacement magnitude
    disp = clamp(disp * u_holo_contrast, -1.0, 1.0);
    // Rotation: rotate displacement vector before adding to c
    float hcr = cos(u_holo_rot); float hsr = sin(u_holo_rot);
    disp = vec2(disp.x * hcr - disp.y * hsr, disp.x * hsr + disp.y * hcr);
    c += disp * u_holo_str * 0.15;
  }

  // Zoom-jump: override slot_a at high zoom
  int eff_a = u_slot_a;
  if (u_beh_zoomjump > 0.5) {
    float lz = log2(max(u_zoom_level, 1.0));
    if (lz > 8.0) eff_a = (u_slot_a + 4) - (((u_slot_a + 4) / 18) * 18);
    else if (lz > 4.0 && u_slot_a < 4) eff_a = u_slot_a + 1;
  }

  vec2 zp = z;
  float escape = -1.0;
  float orbit_trap = 100.0;

  // ── Orbit Trap / TIA accumulators ────────────────────────────────────────
  float ot_trap_minDist = 1e10;
  float ot_trap_density = 0.0;
  float ot_tia_sum      = 0.0;
  int   ot_escaped_iter = 0;

  const int MAX_ITER = 256;
  for (int i = 0; i < MAX_ITER; i++) {
    if (i >= u_max_iter) break;

    if (u_beh_fold > 0.5) z = vec2(abs(z.x), z.y);

    if (u_beh_logpolar > 0.5) {
      float rr = length(z);
      if (rr > 1e-6) {
        float th = atan(z.y, z.x);
        z = vec2(log(rr), th) * 0.25;
      }
    }

    vec2 zn;
    bool odd = mod(float(i), 2.0) > 0.5;
    if (u_splice_active > 0.5) {
      // One selected base operation per orbit step; no second orbit loop.
      // Preserve legacy settings, but bypass their base-operation choice here.
      zn = applySlotA(z, spliceFormula(i));
    } else if (u_beh_alt > 0.5 && odd) {
      zn = csqr(vec2(z.x, -z.y));
    } else {
      zn = applySlotA(z, eff_a);
      if (u_formula_blend > 0.001) {
        zn = mix(zn, applySlotA(z, u_slot_a2), u_formula_blend);
      }
    }
    // Slot B — optionally blend toward a second c-combination formula
    vec2 zb1 = applySlotB(zn, c, u_slot_b);
    if (u_formula_blend > 0.001) {
      zn = mix(zb1, applySlotB(zn, c, u_slot_b2), u_formula_blend);
    } else {
      zn = zb1;
    }
    // Dynamic box-fold radius driven by running orbit-trap magnitude
    // When the orbit dips close to origin (small orbit_trap), the radius contracts
    // creating tighter, history-aware folding — the "biological" feedback effect.
    float eff_box_r = u_box_fold_r;
    if (u_fold_dyn > 0.0) {
      float trap_mag = clamp(sqrt(orbit_trap) * 0.5, 0.0, 1.0);
      eff_box_r = u_box_fold_r * mix(1.0, max(0.1, trap_mag), u_fold_dyn);
    }
    zn = applySlotC(zn, z, zp, c, u_slot_c, i, eff_box_r);
    if (u_slot_c2 > 0) zn = applySlotC(zn, z, zp, c, u_slot_c2, i, u_box_fold_r2);

    // State-mixing: blend each iterated step back toward c (Julia constant).
    // 0 = pure recursion; at 1 = every step collapses to c.
    // Softens micro-structure organically; large-scale silhouette persists.
    if (u_state_blend > 0.001) zn = mix(zn, c, u_state_blend);

    zp = z;
    z  = zn;

    // Singular perturbation: z ← z + λ/zⁿ  (McMullen domain family)
    // Tiny λ carves Cantor-ring structures into Julia/Mandelbrot sets.
    // n=2 produces classic McMullen annular rings; n=1,3,4 give exotic variants.
    if (u_perturb > 0.5) {
      vec2 zpow = cpow(z, u_perturb_power);
      float rp2 = dot(zpow, zpow);
      if (rp2 > 1e-12) z += cdiv(u_lambda, zpow);
    }

    // In-iteration metric warp — reshapes the whole attractor geometry
    if (u_mn_warp > 0.0) {
      float eu_r = length(z);
      float mn_r = max((abs(z.x) + abs(z.y)) * 0.7071, 1e-10);
      z *= mix(1.0, eu_r / mn_r, u_mn_warp);
    }
    if (u_ch_warp > 0.0) {
      float eu_r = length(z);
      float ch_r = max(max(abs(z.x), abs(z.y)), 1e-10);
      z *= mix(1.0, eu_r / ch_r, u_ch_warp);
    }
    if (u_slot_d > 0) z = applySlotD(z, c, u_slot_d, i);

    // ── Orbit Trap accumulation (9 geometry types) ──────────────────────────
    if (u_trap_active > 0.5 && u_trap_type > 0.5) {
      vec2  ot_p    = z - u_trap_pos;
      float ot_dist = 1e10;
      if (u_trap_type < 1.5) {
        // Point
        ot_dist = length(ot_p) - u_trap_scale;
      } else if (u_trap_type < 2.5) {
        // Box
        ot_dist = max(abs(ot_p.x), abs(ot_p.y)) - u_trap_scale;
      } else if (u_trap_type < 3.5) {
        // Ring
        ot_dist = abs(length(ot_p) - u_trap_scale);
      } else if (u_trap_type < 4.5) {
        // Cross
        ot_dist = min(abs(ot_p.x), abs(ot_p.y));
      } else if (u_trap_type < 5.5) {
        // Smooth Blob — smin of two asymmetric offset circles
        float k  = u_trap_scale * 0.8;
        float d1 = length(ot_p - vec2(u_trap_scale * 0.4, 0.0)) - u_trap_scale * 0.7;
        float d2 = length(ot_p + vec2(u_trap_scale * 0.3, u_trap_scale * 0.2)) - u_trap_scale * 0.55;
        float h  = clamp(0.5 + 0.5*(d2-d1)/max(k,0.0001), 0.0, 1.0);
        ot_dist  = mix(d2, d1, h) - k*h*(1.0-h);
      } else if (u_trap_type < 6.5) {
        // Superellipse  |x|^n + |y|^n = scale^n
        float n   = max(u_trap_power, 0.1);
        float val = pow(abs(ot_p.x)+1e-10, n) + pow(abs(ot_p.y)+1e-10, n);
        ot_dist   = pow(val, 1.0/n) - u_trap_scale;
      } else if (u_trap_type < 7.5) {
        // Cardioid  r = scale*(1 - cos θ)
        float ang = atan(ot_p.y, ot_p.x);
        ot_dist   = abs(length(ot_p) - u_trap_scale*(1.0 - cos(ang)));
      } else if (u_trap_type < 8.5) {
        // Limaçon  r = scale*(1 + 0.7*cos θ)
        float ang = atan(ot_p.y, ot_p.x);
        ot_dist   = abs(length(ot_p) - u_trap_scale*(1.0 + 0.7*cos(ang)));
      } else {
        // Julia Blob — 2-iter Julia distance at u_julia_trap_c
        vec2 w = ot_p;
        w = cmul(w, w) + u_julia_trap_c;
        w = cmul(w, w) + u_julia_trap_c;
        ot_dist = length(w) - u_trap_scale * 2.0;
      }
      float ot_abs    = abs(ot_dist);
      ot_trap_minDist = min(ot_trap_minDist, ot_abs);
      ot_trap_density += exp(-u_trap_weight * ot_abs);
    }
    // ── TIA accumulation ────────────────────────────────────────────────────
    if (u_tia_active > 0.5) {
      float ot_lz    = length(z);
      float ot_lc    = length(c);
      float ot_lower = abs(ot_lz - ot_lc);
      float ot_upper = ot_lz + ot_lc;
      ot_tia_sum += (ot_lz - ot_lower) / (ot_upper - ot_lower + 1e-6);
    }
    ot_escaped_iter = i;

    // ── Branch Root — principal-value z^r ──────────────────────────────────
    // cpow(z, r) for r ∈ (0.01,0.99): branch cut on negative real axis.
    // r=0.5 → √  (2-armed),  r≈0.333 → ∛  (3-armed),  r=0.25 → ∜  (4-armed).
    // Non-rational r produces quasi-symmetric, non-closing arms.
    if (u_branch_root > 0.5) z = cpow(z, u_branch_r);

    // Escape check — composable distance norms
    float eu = length(z);
    float eff_r = eu;

    // Legacy toggle: fixed 50% Manhattan blend
    if (u_beh_dist > 0.5) {
      float mn_leg = (abs(z.x) + abs(z.y)) * 0.7071;
      eff_r = mix(eu, mn_leg, 0.5);
    }
    // Manhattan blend slider
    if (u_beh_manhattan > 0.0) {
      float mn = (abs(z.x) + abs(z.y)) * 0.7071;
      eff_r = mix(eff_r, mn, u_beh_manhattan);
    }
    // Chebyshev blend slider
    if (u_beh_chebyshev > 0.0) {
      float ch = max(abs(z.x), abs(z.y));
      eff_r = mix(eff_r, ch, u_beh_chebyshev);
    }
    // Polygon distance blend slider
    if (u_beh_polygon > 0.0) {
      float polyA    = atan(z.y, z.x);
      float polyStep = 6.28318530718 / u_poly_sides;
      float aligned  = mod(polyA + polyStep * 0.5, polyStep) - polyStep * 0.5;
      float poly     = max(eu * cos(aligned), 0.0);
      eff_r = mix(eff_r, poly, u_beh_polygon);
    }

    float r2 = eff_r * eff_r;
    orbit_trap = min(orbit_trap, r2);

    // Biomorph escape (Pickover 1986)
    // Escape when a component of z falls below the biomorph radius —
    // produces organic, cell-like structures unlike any standard fractal boundary.
    if (u_biomorph > 0.0) {
      bool bmEsc;
      if      (u_biomorph_mode < 0.5) bmEsc = (abs(z.x) < u_biomorph || abs(z.y) < u_biomorph);
      else if (u_biomorph_mode < 1.5) bmEsc = (abs(z.x) < u_biomorph);
      else                             bmEsc = (abs(z.y) < u_biomorph);
      if (bmEsc) { escape = float(i) + 1.0 - log2(log2(max(eff_r, 1.0001))); break; }
    }

    // Escape dither — per-pixel random jitter on the bailout threshold.
    // Makes the fractal edge organic/furry rather than knife-sharp.
    float _escThresh = 16.0 + u_escape_dither * hash2(coord) * 8.0;
    if (r2 > _escThresh) {
      float se = float(i) + 1.0 - log2(log2(max(eff_r, 1.0001)));
      escape = se;
      break;
    }
    if (r2 > 1e8) { escape = float(i); break; }
  }

  vec3 color;
  if (escape < 0.0) {
    vec3 blackCol = vec3(0.02, 0.01, 0.04);
    if (u_beh_escape > 0.5) {
      // Legacy escape-hybrid: dim orbit-trap colouring for interior
      float tt = 1.0 - clamp(orbit_trap * 0.05, 0.0, 1.0);
      color = applyPalette(tt, u_palette) * 0.25;
    } else if (u_interior_mode == 0) {
      // Default: near-black
      color = blackCol;
    } else {
      // Interior coloring — uses already-computed orbit data (zero extra loop cost)
      // mode 1: orbit-trap  (min distance to origin across all iterations)
      // mode 2: final-z angle  (attractor angle varies per bulb — natural period proxy)
      // mode 3: blend of both
      // mode 4: reserved for TIA (triangle inequality average) — accumulator added later
      // Cyclic log-trap: concentric colour rings inside each bulb.
      // fract(-log(r²)*scale) wraps continuously → visible structure at any zoom.
      float trapT  = fract(-log(max(orbit_trap, 1e-10)) * u_interior_scale);
      float angleT = fract((atan(z.y, z.x) + 3.14159265) / 6.28318530);
      float t;
      if      (u_interior_mode == 1) t = trapT;
      else if (u_interior_mode == 2) t = angleT;
      else                           t = mix(trapT, angleT, 0.5);
      color = mix(blackCol, applyPalette(t, u_palette), u_interior_str);
    }
  } else {
    // ── Scale Convergence + Windowing ────────────────────────────────────
    float _esc = escape;
    // Color dither — noise on smooth-iter before palette lookup.
    // Eliminates color banding and softens fold/seam-line color jumps.
    if (u_color_dither > 0.0) _esc += (hash2(coord * 3.1) - 0.5) * u_color_dither;
    if (u_win_width > 0.5) {
      float halfW = max(u_win_width * 0.5, 1e-5);
      float norm = (_esc - u_win_center) / halfW;
      float mapped = 0.5 * (norm / sqrt(1.0 + norm * norm)) + 0.5;
      _esc = mapped * u_win_width + (u_win_center - halfW);
    }
    float _freq = u_band_freq;
    if (u_target_scale > 0.01) {
      float logFw = log2(1.0 + fwidth(escape) * 10.0);
      float delta  = logFw - u_target_scale * 5.0;
      _freq = u_band_freq * clamp(exp(-delta * 0.8), 0.05, 20.0);
    }
    // ── Noise detection: fwidth → noisiness 0=quiet 1=chaotic ───────────
    float _fw    = fwidth(escape);
    float _noisy = smoothstep(1.0, 8.0, _fw);
    if (u_noise_bin > 1.5 && _noisy > 0.01) {
      float _binned = floor(_esc / u_noise_bin) * u_noise_bin;
      _esc = mix(_esc, _binned, _noisy);
    }
    // ─────────────────────────────────────────────────────────────────────
    float t;
    if (u_beh_escape > 0.5) {
      float ts = u_stripe > 0.5 ? fract(floor(_esc) * _freq * 0.17) : fract(_esc * _freq * 0.05);
      float tt2 = clamp(1.0 - orbit_trap * 0.1, 0.0, 1.0);
      t = mix(ts, tt2, 0.35);
    } else {
      t = u_stripe > 0.5 ? fract(floor(_esc) * _freq * 0.17) : fract(_esc * _freq * 0.05);
    }
    // ── φ-stripe: quasi-periodic golden-ratio banding ───────────────────
    // Two incommensurate frequencies (φ and φ²) interfere to produce bands
    // whose widths follow the L/S Fibonacci-word sequence — never periodic.
    if (u_phi_stripe > 0.5) {
      float _phi  = 1.6180339887;
      float _base = _esc * _freq * 0.05;
      float _a    = fract(_base * _phi);
      float _b    = fract(_base * _phi * _phi);
      t = fract(_a + _b * (1.0 - 1.0 / _phi));
    }
    // ── Final-angle blend ────────────────────────────────────────────────
    if (u_angle_blend > 0.01) {
      float angT = fract((atan(z.y, z.x) + 3.14159265) / 6.28318530);
      t = mix(t, angT, u_angle_blend);
    }
    // ── Color remap — power curve lifts/crushes blacks before palette ──
    t = pow(clamp(t, 0.0, 1.0), u_color_remap);
    if (u_map_active > 0.5) {
      // Map Colors mode: hard flat coloring by band×angle index
      float band     = floor(_esc * _freq * 0.17);
      float z_ang    = atan(z.y, z.x) + 3.14159265;        // 0 → 2π
      float ang_slot = floor(z_ang / (6.28318530 / u_map_sym));
      int   col_idx  = int(mod(band + ang_slot * u_map_angle_weight, u_map_n));
      color = _mapCol(col_idx);
    } else {
      // Domain-warp palette: perturb t with spatial hash noise before lookup
      // Breaks rigid mathematical banding → organic fluid-texture variation
      float _t = t;
      if (u_color_warp_str > 0.001) {
        vec2 _fc = gl_FragCoord.xy * 0.003;
        float _nx = fract(sin(dot(_fc,            vec2(127.1, 311.7))) * 43758.5453);
        float _ny = fract(sin(dot(_fc + vec2(1.0), vec2(269.5, 183.3))) * 71143.2953);
        _t = fract(t + u_color_warp_str * (_nx - 0.5) + u_color_warp_str * 0.5 * (_ny - 0.5));
      }
      color = applyPalette(_t, u_palette);
    }
    // ── Exterior orbit-trap blend ─────────────────────────────────────────
    if (u_ext_trap_blend > 0.01) {
      float extTrapT   = fract(-log(max(orbit_trap, 1e-10)) * max(u_interior_scale, 0.1));
      vec3  extTrapCol = applyPalette(extTrapT, u_palette);
      color = mix(color, extTrapCol, u_ext_trap_blend);
    }
    // ── Noise fade (gate: push chaotic pixels toward black) ───────────────
    if (u_noise_fade > 0.01 && _noisy > 0.01) {
      color = mix(color, vec3(0.0), _noisy * u_noise_fade);
    }
  }

  // Hue rotation — HSV (legacy) or Oklab OKLCh (perceptual, no brightness spikes)
  if (u_hue_shift > 0.001) {
    if (u_oklab_hue > 0.5) {
      // Rotate hue in OKLCh: convert to Oklab, rotate chroma angle, convert back
      vec3 lab = rgb_to_oklab(color);
      float angle = atan(lab.z, lab.y) + u_hue_shift * 6.28318530718;
      float chroma = length(lab.yz);
      lab.y = chroma * cos(angle);
      lab.z = chroma * sin(angle);
      color = oklab_to_rgb(lab);
    } else {
      vec3 hsv = rgb2hsv(color);
      hsv.x = fract(hsv.x + u_hue_shift);
      color = hsv2rgb(hsv);
    }
  }

  // ── Orbit Trap / TIA composite ────────────────────────────────────────────
  if (u_orbit_blend > 0.0 && (u_tia_active > 0.5 || (u_trap_active > 0.5 && u_trap_type > 0.5))) {
    vec2  ot_uv      = gl_FragCoord.xy / u_res;
    float ot_tia_avg = ot_tia_sum / max(float(ot_escaped_iter + 1), 1.0);
    // Gradient-guided bleeding — offset UV along TIA color-front direction × paper fiber
    vec2 bleed_uv = ot_uv;
    if (u_bleed_str > 0.001) {
      float tia_dx = dFdx(ot_tia_avg);
      float tia_dy = dFdy(ot_tia_avg);
      float tia_gl = length(vec2(tia_dx, tia_dy));
      if (tia_gl > 1e-6) {
        vec2  tia_dir = vec2(tia_dx, tia_dy) / tia_gl;
        float grain = 0.0;
        if (u_paper_str > 0.001) grain = _paperNoise(ot_uv);
        bleed_uv     += tia_dir * grain * u_bleed_str;
      }
    }
    color = _orbitColor(ot_tia_avg, ot_trap_minDist, ot_trap_density, bleed_uv, color);
  }

  // ── Warp-image mode ──────────────────────────────────────────────
  if (u_warp_active == 1) {
    vec2 screenUV = gl_FragCoord.xy / u_res;
    vec2 disp;
    if (u_warp_src == 1) {
      // Image-as-displacement-map: R→X, G→Y  (0.5 grey = no shift)
      vec4 dSample = texture2D(u_disp_tex, screenUV);
      disp = (dSample.rg - 0.5) * 2.0 * u_warp_str;
    } else {
      // Fractal-orbit path: direction of z at escape, bounded to 40% UV
      float zlen = length(z);
      vec2  zdir = zlen > 1e-6 ? z / zlen : vec2(0.0);
      float norm = min(zlen, 4.0) / 4.0;
      disp = zdir * norm * u_warp_str * 0.4;
    }
    vec2  wUV    = fract(screenUV + disp);
    vec4  imgCol = texture2D(u_image_tex, wUV);
    if (u_warp_src == 1) {
      // Mode B: blend displacement image (raw pixels) ↔ warped target — no fractal
      vec4 dispRaw = texture2D(u_disp_tex, screenUV);
      gl_FragColor = mix(dispRaw, imgCol, u_warp_blend);
    } else {
      // Mode A: blend fractal ↔ photo warped by fractal orbit
      gl_FragColor = mix(vec4(color, 1.0), imgCol, u_warp_blend);
    }
  } else {
    gl_FragColor = vec4(color, 1.0);
  }
  // Holo image import: blend imported photo into the output as holo base layer
  if (u_holo_active > 0.5 && u_img_active > 0.5) {
    vec2 iUV = gl_FragCoord.xy / u_res;
    gl_FragColor = mix(gl_FragColor, texture2D(u_img_tex, iUV), u_img_blend);
  }
  // Trail decay: blend current frame with accumulated prev frame (ghostly trails)
  if (u_holo_active > 0.5 && u_holo_decay > 0.0) {
    gl_FragColor = mix(gl_FragColor, holoSample, u_holo_decay);
  }
  // ── Boxy Grid overlay ────────────────────────────────────────────────────
  // Works with ALL formulas: warp = post-iteration z (formula-agnostic).
  // Cell colour = same formula re-run at cell centre (64-iter, Slot A+B).
  // Line region = raw per-pixel fractal colour (picks up neighbouring cell colours).
  if (u_grid_active > 0.5) {
    vec2 z_norm     = z / (1.0 + length(z));          // map any formula's z into ±1
    vec2 uv_linear  = (gl_FragCoord.xy / u_res - 0.5) / u_zoom_level;
    vec2 uv_fractal = uv_linear + z_norm * 0.4;
    vec2 uv_grid    = mix(uv_linear, uv_fractal, u_grid_wiggle);

    vec3 grid_result = gl_FragColor.rgb;
    for (int d = 0; d < 4; d++) {
      if (d >= u_grid_depth) break;
      float scale    = u_grid_scale * pow(0.25, float(d));
      vec2  local    = fract(uv_grid / scale);
      vec2  fw       = fwidth(uv_grid / scale);        // keeps edges crisp at any zoom
      float lx = smoothstep(u_grid_line_w - fw.x, u_grid_line_w + fw.x, local.x)
               * smoothstep(u_grid_line_w - fw.x, u_grid_line_w + fw.x, 1.0 - local.x);
      float ly = smoothstep(u_grid_line_w - fw.y, u_grid_line_w + fw.y, local.y)
               * smoothstep(u_grid_line_w - fw.y, u_grid_line_w + fw.y, 1.0 - local.y);
      float cell_mask   = lx * ly;                     // 1=inside cell, 0=on line
      vec2  cell_centre = (floor(uv_grid / scale) + 0.5) * scale;
      float cell_t   = fract(hash2(cell_centre * 137.5 + float(d) * 31.7));
      vec3  cell_col = applyPalette(cell_t, u_palette);
      // Lines show raw fractal colour; cells show palette colour keyed by cell hash
      grid_result = mix(grid_result, cell_col, cell_mask);
    }
    gl_FragColor = vec4(mix(gl_FragColor.rgb, grid_result, u_grid_opacity), 1.0);
  }
  // More Boxy Grid overlay temporarily disabled — caused GPU context loss on Metal/Safari.
  // Print-safe gamut compression (CMYK-friendly: desaturate + soft knee)
  if (u_gamut_compress > 0.5) {
    gl_FragColor = vec4(_printSafe(gl_FragColor.rgb), gl_FragColor.a);
  }
  gl_FragColor.rgb = _revealDetail(gl_FragColor.rgb);
}
`;

// ─── Holographic blit shaders ─────────────────────────────────────────────────

const BLIT_VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() { v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }
`;
const BLIT_FRAG_SRC = `
precision mediump float;
${DETAIL_REVEAL_GLSL}
varying vec2 v_uv;
uniform sampler2D u_blit_tex;
uniform float u_uvd_active;
uniform float u_uvd_str;
uniform float u_uvd_trap_type;
uniform vec2  u_uvd_trap_pos;
uniform float u_uvd_trap_scale;
uniform float u_uvd_trap_power;
uniform vec2  u_uvd_center;
uniform float u_uvd_zoom;
uniform vec2  u_uvd_res;
uniform float u_pc_active;
uniform float u_pc_magnitude;
uniform float u_pc_coarseness;
uniform float u_pc_fine;
uniform float u_pc_noise_thresh;
uniform float u_pc_flat_thresh;
uniform float u_pc_flat_str;
uniform float u_pc_blend;
uniform float u_pc_dpr;
uniform vec2  u_pc_res;
uniform float u_pc_debug;
uniform float u_pc_local_grad;
uniform float u_pc_border_gate;
uniform float u_pc_reflect_angle;

// UV Distortion Field — evaluate trap SDF gradient at complex-plane position
// and use it to displace the UV before sampling the fractal texture.
vec2 _uvdGrad(vec2 cp) {
  vec2  bp = cp - u_uvd_trap_pos;
  float br = length(bp);
  float ba = atan(bp.y, bp.x);
  float bd; vec2 bg;
  float ts = max(u_uvd_trap_scale, 0.0001);
  if (u_uvd_trap_type < 1.5) {
    // Point
    bd = br - ts;
    bg = br > 0.001 ? bp / br : vec2(1.0, 0.0);
  } else if (u_uvd_trap_type < 2.5) {
    // Box
    bd = max(abs(bp.x), abs(bp.y)) - ts;
    bg = abs(bp.x) > abs(bp.y) ? vec2(sign(bp.x), 0.0) : vec2(0.0, sign(bp.y));
  } else if (u_uvd_trap_type < 3.5) {
    // Ring
    bd = br - ts;
    bg = br > 0.001 ? bp / br : vec2(1.0, 0.0);
  } else if (u_uvd_trap_type < 4.5) {
    // Cross
    bd = min(abs(bp.x), abs(bp.y));
    bg = abs(bp.x) < abs(bp.y) ? vec2(sign(bp.x), 0.0) : vec2(0.0, sign(bp.y));
  } else if (u_uvd_trap_type < 5.5) {
    // Smooth Blob — two-lobe SDF approximation
    vec2 c1 = bp - vec2(ts * 0.4, 0.0);
    float r1 = length(c1) - ts * 0.7;
    vec2 c2 = bp + vec2(ts * 0.3, ts * 0.2);
    float r2 = length(c2) - ts * 0.55;
    if (r1 < r2) { bd = r1; bg = length(c1) > 0.001 ? c1 / length(c1) : vec2(1.0, 0.0); }
    else         { bd = r2; bg = length(c2) > 0.001 ? c2 / length(c2) : vec2(1.0, 0.0); }
  } else if (u_uvd_trap_type < 6.5) {
    // Superellipse — approximate as circle for gradient
    float bn = max(u_uvd_trap_power, 0.1);
    bd = pow(pow(abs(bp.x)+1e-10, bn) + pow(abs(bp.y)+1e-10, bn), 1.0/bn) - ts;
    bg = br > 0.001 ? bp / br : vec2(1.0, 0.0);
  } else if (u_uvd_trap_type < 7.5) {
    // Cardioid
    bd = br - ts * (1.0 - cos(ba));
    bg = br > 0.001 ? bp / br : vec2(1.0, 0.0);
  } else {
    // Limaçon (covers types 8-9)
    bd = br - ts * (1.0 + 0.7 * cos(ba));
    bg = br > 0.001 ? bp / br : vec2(1.0, 0.0);
  }
  float bgl = length(bg); if (bgl > 0.001) bg /= bgl;
  // Signed displacement capped to ±2×scale to avoid extreme warps at periphery
  float disp = clamp(bd, -ts * 2.0, ts * 2.0);
  return bg * disp;
}

void main() {
  vec2 uv = v_uv;
  if (u_uvd_active > 0.5) {
    float aspect = max(u_uvd_res.x / u_uvd_res.y, 0.001);
    float zm     = max(u_uvd_zoom, 0.0001);
    // Map blit UV → complex-plane coordinate (mirrors main shader mapping)
    vec2 cp       = u_uvd_center + (v_uv - 0.5) * vec2(aspect, 1.0) / zm;
    vec2 delta_cp = _uvdGrad(cp);
    // Convert complex-plane displacement to UV space
    vec2 delta_uv = vec2(delta_cp.x * zm / aspect, delta_cp.y * zm);
    // Cap at ±0.2 UV units then scale by strength
    float dulen = length(delta_uv);
    if (dulen > 0.001) delta_uv = (delta_uv / dulen) * min(dulen, 0.2) * u_uvd_str;
    uv = clamp(v_uv + delta_uv, 0.0, 1.0);
  }
  gl_FragColor = texture2D(u_blit_tex, uv);

  // ── Polar Chrome: two-scale variance — only true noise blobs qualify ──
  if (u_pc_active > 0.5) {
    vec2 texel = 1.0 / u_pc_res;
    float fineStep   = u_pc_fine       * u_pc_dpr;
    float coarseStep = u_pc_coarseness * u_pc_dpr;
    vec3 lum = vec3(0.299, 0.587, 0.114);

    float lC = dot(texture2D(u_blit_tex, uv).rgb, lum);

    // Fine taps (small kernel — detects pixel-level chaos)
    float fFL = dot(texture2D(u_blit_tex, clamp(uv + vec2(-fineStep,  0.0) * texel, 0.001, 0.999)).rgb, lum);
    float fFR = dot(texture2D(u_blit_tex, clamp(uv + vec2( fineStep,  0.0) * texel, 0.001, 0.999)).rgb, lum);
    float fFD = dot(texture2D(u_blit_tex, clamp(uv + vec2( 0.0, -fineStep)  * texel, 0.001, 0.999)).rgb, lum);
    float fFU = dot(texture2D(u_blit_tex, clamp(uv + vec2( 0.0,  fineStep)  * texel, 0.001, 0.999)).rgb, lum);
    float fineVar = abs(lC - (fFL + fFR + fFD + fFU) * 0.25);

    // Coarse taps (large kernel — detects broad blob vs clean shape)
    float lL = dot(texture2D(u_blit_tex, clamp(uv + vec2(-coarseStep,  0.0) * texel, 0.001, 0.999)).rgb, lum);
    float lR = dot(texture2D(u_blit_tex, clamp(uv + vec2( coarseStep,  0.0) * texel, 0.001, 0.999)).rgb, lum);
    float lD = dot(texture2D(u_blit_tex, clamp(uv + vec2( 0.0, -coarseStep) * texel, 0.001, 0.999)).rgb, lum);
    float lU = dot(texture2D(u_blit_tex, clamp(uv + vec2( 0.0,  coarseStep) * texel, 0.001, 0.999)).rgb, lum);
    float coarseVar = abs(lC - (lL + lR + lD + lU) * 0.25);

    // TRUE noise blob: chaotic at BOTH fine AND coarse scale.
    // Clean fractal edges: high fine variance but LOW coarse variance → excluded.
    // Flat interiors: low at both → excluded from noise, eligible for flat path.
    float twoScaleNoise = min(fineVar, coarseVar);
    float twoScaleFlat  = max(fineVar, coarseVar);

    float noisiness = smoothstep(u_pc_noise_thresh * 0.5, u_pc_noise_thresh, twoScaleNoise);
    float flatness  = smoothstep(u_pc_flat_thresh,  u_pc_flat_thresh * 0.5,  twoScaleFlat);

    // Debug mode: paint noisy pixels white so you can tune the mask shape.
    if (u_pc_debug > 0.5) {
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), noisiness);
    } else {
      // Gradient magnitude — high at flat/noisy boundary, low in blob interior.
      vec2 grad     = vec2(lR - lL, lU - lD);
      float gradMag = length(grad);
      float borderGate  = smoothstep(0.0, u_pc_border_gate, gradMag);
      float noiseBorder = noisiness * borderGate;
      float flatMask    = flatness  * u_pc_flat_str;

      // Reflection direction: LOCAL GRADIENT or CENTER DIR.
      vec2 rDir;
      if (u_pc_local_grad > 0.5) {
        // LOCAL GRAD: each pixel independently points toward nearest flat content.
        // Gradient points from dark→bright; negate to walk toward dark/flat.
        rDir = (gradMag > 0.001) ? -(grad / gradMag) : vec2(0.0, 1.0);
      } else {
        // CENTER DIR: all pixels share one direction (toward image center).
        vec2 toCenter = vec2(0.5) - uv;
        float dist    = length(toCenter);
        rDir = (dist > 0.001) ? toCenter / dist : vec2(0.0, 1.0);
      }

      // Rotate rDir by user angle (0 = no change, additive offset to any mode)
      float _cosA = cos(u_pc_reflect_angle);
      float _sinA = sin(u_pc_reflect_angle);
      rDir = vec2(_cosA * rDir.x - _sinA * rDir.y, _sinA * rDir.x + _cosA * rDir.y);

      vec2 noiseReflectUV = clamp(uv + rDir * u_pc_magnitude,                 0.001, 0.999);
      vec2 flatReflectUV  = clamp(uv - rDir * u_pc_magnitude * u_pc_flat_str, 0.001, 0.999);

      vec3 noiseChrome = texture2D(u_blit_tex, noiseReflectUV).rgb;
      vec3 flatChrome  = texture2D(u_blit_tex, flatReflectUV).rgb;

      float nBlend = clamp(u_pc_blend * noiseBorder, 0.0, 1.0);
      float fBlend = clamp(u_pc_blend * flatMask,    0.0, 1.0);

      gl_FragColor.rgb = mix(gl_FragColor.rgb, noiseChrome, nBlend);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, flatChrome,  fBlend);
    }
  }
  gl_FragColor.rgb = _revealDetail(gl_FragColor.rgb);
}
`;

// ─── Polar Chrome slider presets (module-level — no TDZ risk) ────────────────
const PC_PRESETS = [
  { label: 'NOISE',  mag: 0.30, fine: 4,  coarse: 20, nThresh: 0.08, fThresh: 0.04, fStr: 0.0, blend: 1.0 },
  { label: 'FLAT',   mag: 0.25, fine: 6,  coarse: 35, nThresh: 0.35, fThresh: 0.15, fStr: 0.9, blend: 0.80 },
  { label: 'CHROME', mag: 0.35, fine: 4,  coarse: 25, nThresh: 0.07, fThresh: 0.15, fStr: 0.8, blend: 1.0 },
  { label: 'GHOST',  mag: 0.08, fine: 3,  coarse: 15, nThresh: 0.06, fThresh: 0.04, fStr: 0.0, blend: 0.45 },
] as const;

// ─── Gray-Scott / Turing reaction-diffusion shaders ──────────────────────────

const GS_PALETTE_GLSL = `
vec3 _rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0,-1.0/3.0,2.0/3.0,-1.0);
  vec4 p = mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g));
  vec4 q = mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r));
  float d=q.x-min(q.w,q.y); float e=1.0e-10;
  return vec3(abs(q.z+(q.w-q.y)/(6.0*d+e)),d/(q.x+e),q.x);
}
vec3 _hsv2rgb(vec3 c) {
  float h6=fract(c.x)*6.0; float f=fract(h6);
  float p=c.z*(1.0-c.y); float q=c.z*(1.0-c.y*f); float t=c.z*(1.0-c.y*(1.0-f));
  int i=int(h6);
  if(i==0)return vec3(c.z,t,p); if(i==1)return vec3(q,c.z,p);
  if(i==2)return vec3(p,c.z,t); if(i==3)return vec3(p,q,c.z);
  if(i==4)return vec3(t,p,c.z); return vec3(c.z,p,q);
}
vec3 _p0(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.05,0.02,0.14),c1=vec3(0.03,0.16,0.22),c2=vec3(0.07,0.24,0.10),
       c3=vec3(0.44,0.16,0.04),c4=vec3(0.56,0.42,0.06),c5=vec3(0.77,0.64,0.20),c6=vec3(0.95,0.91,0.74);
  float s=t*6.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);if(seg==4)return mix(c4,c5,f);return mix(c5,c6,f);}
vec3 _p1(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.06,0.02,0.14),c1=vec3(0.04,0.22,0.38),c2=vec3(0.08,0.52,0.72),
       c3=vec3(0.35,0.78,0.68),c4=vec3(0.82,0.78,0.25),c5=vec3(0.72,0.28,0.08),c6=vec3(0.42,0.06,0.28);
  float s=t*6.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);if(seg==4)return mix(c4,c5,f);return mix(c5,c6,f);}
vec3 _p2(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.01,0.02,0.08),c1=vec3(0.12,0.05,0.35),c2=vec3(0.48,0.08,0.65),
       c3=vec3(0.12,0.72,0.42),c4=vec3(0.68,0.92,0.28),c5=vec3(0.92,0.86,0.52),c6=vec3(0.85,0.48,0.52);
  float s=t*6.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);if(seg==4)return mix(c4,c5,f);return mix(c5,c6,f);}
vec3 _p3(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.04,0.03,0.05),c1=vec3(0.45,0.06,0.04),c2=vec3(0.88,0.26,0.04),
       c3=vec3(0.96,0.80,0.10),c4=vec3(0.62,0.88,0.32),c5=vec3(0.06,0.42,0.38),c6=vec3(0.06,0.08,0.42);
  float s=t*6.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);if(seg==4)return mix(c4,c5,f);return mix(c5,c6,f);}
vec3 _p4(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.01,0.01,0.06),c1=vec3(0.04,0.12,0.28),c2=vec3(0.06,0.42,0.50),
       c3=vec3(0.18,0.72,0.48),c4=vec3(0.72,0.88,0.96),c5=vec3(0.96,0.98,1.00);
  float s=t*5.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);return mix(c4,c5,f);}
vec3 _p5(float t){t=clamp(t,0.0,1.0);
  vec3 c0=vec3(0.02,0.01,0.01),c1=vec3(0.28,0.04,0.01),c2=vec3(0.72,0.16,0.02),
       c3=vec3(0.92,0.52,0.04),c4=vec3(0.98,0.88,0.30),c5=vec3(0.70,0.68,0.64);
  float s=t*5.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);return mix(c4,c5,f);}
vec3 _p6(float t){t=fract(t);
  vec3 c0=vec3(0.95,0.88,0.05),c1=vec3(0.88,0.08,0.06),c2=vec3(0.08,0.16,0.82);
  float s=t*3.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);return mix(c2,c0,f);}
vec3 _p7(float t){t=fract(t);
  vec3 c0=vec3(0.88,0.08,0.06),c1=vec3(0.95,0.88,0.05),c2=vec3(0.92,0.50,0.04),
       c3=vec3(0.10,0.68,0.12),c4=vec3(0.08,0.16,0.82);
  float s=t*5.0;int seg=int(s);float f=fract(s);
  if(seg==0)return mix(c0,c1,f);if(seg==1)return mix(c1,c2,f);if(seg==2)return mix(c2,c3,f);
  if(seg==3)return mix(c3,c4,f);return mix(c4,c0,f);}
vec3 _p8(float t){float flip=step(0.5,t);float h=fract(t*0.3+flip*0.5);
  return _hsv2rgb(vec3(h,0.86,flip>0.5?0.38:0.62));}
vec3 _p9(float t){return vec3(
  0.5+0.5*cos(6.28318*(t+0.0)),0.5+0.5*cos(6.28318*(t+0.618)),0.5+0.5*cos(6.28318*(t+1.236)));}
vec3 _p10(float t){
  float r1=0.45+0.45*cos(6.28318*(t+0.65)),g1=0.25+0.25*cos(6.28318*(t+0.90)),
        b1=0.60+0.40*cos(6.28318*(t+0.00)),
        r2=0.20+0.20*cos(6.28318*(t*3.0+0.10)),g2=0.10+0.10*cos(6.28318*(t*3.0+0.50)),
        b2=0.12+0.12*cos(6.28318*(t*3.0+0.80));
  return clamp(vec3(r1+r2,g1+g2,b1+b2),vec3(0.0),vec3(1.0));}
vec3 _p11(float t){float l=step(0.5,fract(t));
  return mix(vec3(0.04,0.03,0.12),vec3(0.88,0.84,0.97),l);}
vec3 _pal(float t,int id){
  if(id==1)return _p1(t);if(id==2)return _p2(t);if(id==3)return _p3(t);
  if(id==4)return _p4(t);if(id==5)return _p5(t);if(id==6)return _p6(t);
  if(id==7)return _p7(t);if(id==8)return _p8(t);if(id==9)return _p9(t);
  if(id==10)return _p10(t);if(id==11)return _p11(t);return _p0(t);}
`;

const GS_SIM_FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_state;
uniform vec2 u_res;
uniform float u_feed;
uniform float u_kill;
uniform float u_du;
uniform float u_dv;
void main() {
  vec2 px = 1.0 / u_res;
  vec2 c = texture2D(u_state, v_uv).rg;
  vec2 n = texture2D(u_state, fract(v_uv + vec2(0.0,  px.y))).rg;
  vec2 s = texture2D(u_state, fract(v_uv - vec2(0.0,  px.y))).rg;
  vec2 e = texture2D(u_state, fract(v_uv + vec2( px.x, 0.0))).rg;
  vec2 w = texture2D(u_state, fract(v_uv - vec2( px.x, 0.0))).rg;
  vec2 lap = n + s + e + w - 4.0 * c;
  float A = c.r; float B = c.g;
  float rxn = A * B * B;
  float dA = u_du * lap.r - rxn + u_feed * (1.0 - A);
  float dB = u_dv * lap.g + rxn - (u_feed + u_kill) * B;
  gl_FragColor = vec4(clamp(A + dA, 0.0, 1.0), clamp(B + dB, 0.0, 1.0), 0.0, 1.0);
}
`;

const GS_DISPLAY_FRAG = `
precision mediump float;
${DETAIL_REVEAL_GLSL}
varying vec2 v_uv;
uniform sampler2D u_state;
uniform int u_palette;
uniform float u_hue_shift;
uniform float u_invert;
uniform float u_opacity;
${GS_PALETTE_GLSL}
void main() {
  float b = texture2D(u_state, v_uv).g;
  if (u_invert > 0.5) b = 1.0 - b;
  vec3 color = _pal(b, u_palette);
  if (u_hue_shift > 0.001) {
    vec3 hsv = _rgb2hsv(color);
    hsv.x = fract(hsv.x + u_hue_shift);
    color = _hsv2rgb(hsv);
  }
  gl_FragColor = vec4(_revealDetail(color), u_opacity);
}
`;

const GS_INIT_NOISE_FRAG = `
precision mediump float;
varying vec2 v_uv;
uniform float u_seed;
float _hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
void main() {
  float n = _hash(v_uv + vec2(u_seed * 127.1, u_seed * 311.7));
  float B = n > 0.975 ? 1.0 : 0.0;
  gl_FragColor = vec4(1.0, B, 0.0, 1.0);
}
`;

const GS_INIT_IMAGE_FRAG = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_image;
void main() {
  vec4 img = texture2D(u_image, v_uv);
  float lum = dot(img.rgb, vec3(0.299, 0.587, 0.114));
  float B = lum > 0.45 ? lum : 0.0;
  gl_FragColor = vec4(1.0, B, 0.0, 1.0);
}
`;

// ─── WebGL helpers ────────────────────────────────────────────────────────────

let _lastShaderLog = '';
function compileShader(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) { _lastShaderLog = 'createShader null — context lost'; return null; }
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    _lastShaderLog = gl.getShaderInfoLog(sh) ?? 'unknown';
    console.error('Shader error:', _lastShaderLog);
    gl.deleteShader(sh); return null;
  }
  return sh;
}
function buildProgram(gl: WebGLRenderingContext) {
  _lastShaderLog = '';
  const vs = compileShader(gl, gl.VERTEX_SHADER,   VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('Program link error:', gl.getProgramInfoLog(p)); return null;
  }
  gl.deleteShader(vs); gl.deleteShader(fs);
  return p;
}
function buildBlitProgram(gl: WebGLRenderingContext) {
  const vs = compileShader(gl, gl.VERTEX_SHADER,   BLIT_VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, BLIT_FRAG_SRC);
  if (!vs || !fs) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('Blit link error:', gl.getProgramInfoLog(p)); return null;
  }
  gl.deleteShader(vs); gl.deleteShader(fs);
  return p;
}
function makeFbo(gl: WebGLRenderingContext, w: number, h: number) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { fbo, tex, w, h };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ─── Colour picker helpers ────────────────────────────────────────────────────
function hexToRgb01(hex: string): [number, number, number] {
  const v = hex.replace('#','');
  return [parseInt(v.slice(0,2),16)/255, parseInt(v.slice(2,4),16)/255, parseInt(v.slice(4,6),16)/255];
}
function hexToHsl(hex: string): [number, number, number] {
  const [r,g,b] = hexToRgb01(hex);
  const max = Math.max(r,g,b), min = Math.min(r,g,b), l = (max+min)/2;
  if (max === min) return [0, 0, Math.round(l*100)];
  const d = max-min, s = l > 0.5 ? d/(2-max-min) : d/(max+min);
  const h = max===r ? (g-b)/d+(g<b?6:0) : max===g ? (b-r)/d+2 : (r-g)/d+4;
  return [Math.round(h/6*360), Math.round(s*100), Math.round(l*100)];
}
function hslToHex(h: number, s: number, l: number): string {
  const ss=s/100, ll=l/100, q=ll<0.5?ll*(1+ss):ll+ss-ll*ss, p=2*ll-q;
  const hr=(t:number)=>{if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<0.5)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p;};
  const hh=h/360;
  return '#'+[hh+1/3,hh,hh-1/3].map(t=>Math.round(hr(t)*255).toString(16).padStart(2,'0')).join('');
}
function rgbToHex(r:number,g:number,b:number):string{
  return '#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface JourneyStep { cx: number; cy: number; zoom: number; viewAngle: number; }

interface StateSnapshot {
  splice?: SpliceSettings;
  detailReveal?: boolean;
  formula: Formula;
  maxIter: number; hueShift: number; stripes: boolean; palette: number; bandFreq: number; colorRemap: number;
  boxFoldR: number; gridSnapSize?: number; power: number; jacobiM?: number; minkP?: number; jmBlend: number; cScale: number;
  poleC: { x: number; y: number }; poleStr: number; poleRepel: boolean;
  rotateAngle: number; rotateAcc: boolean; spiralN: number; nFold: number; angleSnapMode?: number; snapStrength?: number;
  viewAngle: number;
  slotA2: number; slotB2: number; formulaBlend: number; foldDyn: number; zoomStep: number; stateBlend: number;
  domainWarp: number; seedNoise: number; escapeDither: number; colorDither: number;
  gridPx: number; warpActive: boolean; warpSrc: number; warpStr: number; warpBlend: number;
  holoActive: boolean; holoStr: number; phaseEchoStr: number;
  holoDecay: number; holoZoom: number; holoDrift: number;
  holoRot: number; holoChroma: number; holoContrast: number;
  holoImgBlend: number;
  gridActive: boolean; gridWiggle: number; gridScale: number;
  gridDepth: number; gridLineW: number; gridOpacity: number;
  grid2Active: boolean; grid2Wiggle: number; grid2Base: number;
  grid2Thresh: number; grid2Depth: number; grid2LineW: number; grid2Opacity: number;
  interiorMode: number; interiorStr: number; interiorScale: number;
  gamutCompress: boolean; oklabHue: boolean; colorWarpStr: number;
  trapLineColor?: string;
  cx: number; cy: number; zoom: number;
}

interface SavedPreset {
  splice?: SpliceSettings;
  detailReveal?: boolean;
  name: string;
  formula: Formula;
  cx: number; cy: number; zoom: number;
  hueShift: number; stripes: boolean; boxFoldR: number; boxFoldR2?: number;
  gridSnapSize?: number;
  power: number; jacobiM?: number; minkP?: number; jmBlend: number; cScale: number;
  poleC: { x: number; y: number }; poleStr: number; poleRepel: boolean;
  rotateAngle: number; rotateAcc: boolean; spiralN: number; nFold?: number; angleSnapMode?: number; snapStrength?: number; maxIter: number;
  viewAngle?: number;
  slotA2?: number; slotB2?: number; formulaBlend?: number; foldDyn?: number; stateBlend?: number;
  domainWarp?: number; seedNoise?: number; escapeDither?: number; colorDither?: number;
  zoomStep?: number;
  interiorMode?: number; interiorStr?: number; interiorScale?: number;
  palette?: number; bandFreq?: number; colorRemap?: number; gamutCompress?: boolean;
  phiStripe?: boolean; oklabHue?: boolean; colorWarpStr?: number;
  mapActive?: boolean; mapN?: number; mapAngleWeight?: number; mapSym?: number; mapColors?: string[];
  uvdActive?: boolean; uvdStr?: number;
  orbitTrapActive?: boolean; extTrapBlend?: number; autoMorph?: boolean;
  juliaTrapCx?: number; juliaTrapCy?: number;
  winWidth?: number; targetScale?: number; angleBlend?: number;
  noiseBin?: number; noiseFade?: number;
  // Grid overlay 1
  gridActive?: boolean; gridWiggle?: number; gridScale?: number;
  gridDepth?: number; gridLineW?: number; gridOpacity?: number; gridPx?: number;
  // Grid overlay 2
  grid2Active?: boolean; grid2Wiggle?: number; grid2Base?: number;
  grid2Thresh?: number; grid2Depth?: number; grid2LineW?: number; grid2Opacity?: number;
  // Displacement warp
  warpActive?: boolean; warpSrc?: number; warpStr?: number; warpBlend?: number;
  // Holographic overlay
  holoActive?: boolean; holoStr?: number; phaseEchoStr?: number; holoDecay?: number;
  holoZoom?: number; holoDrift?: number; holoRot?: number; holoChroma?: number;
  holoContrast?: number; holoImgBlend?: number;
  // Gray-Scott / Turing
  gsActive?: boolean; gsFeed?: number; gsKill?: number; gsInvert?: boolean;
  gsOpacity?: number; gsBackground?: 'fractal'|'image'|'black';
  // Polar Chrome
  pcActive?: boolean; pcMagnitude?: number; pcFine?: number; pcCoarseness?: number;
  pcNoiseThresh?: number; pcFlatThresh?: number; pcFlatStr?: number; pcBlend?: number;
  pcLocalGrad?: boolean; pcBorderGate?: number; pcReflectAngle?: number;
  // Other
  paperWarp?: number;
  // 4D Quaternion Explorer
  quatMode?: number; quatSolid?: number;
  quatSliceZ?: number; quatSliceW?: number;
  quatCz?: number; quatCw?: number;
  quatDepth?: number;
}

interface Formula {
  slotA: number; slotB: number; slotC: number; slotC2: number; slotD: number;
  behDist: boolean; behAlt: boolean; behFold: boolean;
  behLogPolar: boolean; behZoomJump: boolean; behEscape: boolean;
  behManhattan: boolean; manhattanBlend: number; manhattanWarp: number;
  behChebyshev: boolean; chebyshevBlend: number; chebyshevWarp: number;
  behPolygon: boolean; polygonSides: number; polygonBlend: number;
  behPerturb: boolean; perturbLambdaR: number; perturbLambdaI: number; perturbPower: number;
  behBiomorph: boolean; biomorphER: number; biomorphMode: number;
  behBranchRoot: boolean; branchR: number;
  mode: 'mandelbrot' | 'julia' | 'custom';
  juliaCx: number; juliaCy: number;
}

const DEFAULT_FORMULA: Formula = {
  slotA: 0, slotB: 0, slotC: 0, slotC2: 0, slotD: 0,
  behDist: false, behAlt: false, behFold: false,
  behLogPolar: false, behZoomJump: false, behEscape: false,
  behManhattan: false, manhattanBlend: 0.5, manhattanWarp: 0,
  behChebyshev: false, chebyshevBlend: 0.5, chebyshevWarp: 0,
  behPolygon: false, polygonSides: 6, polygonBlend: 0.5,
  behPerturb: false, perturbLambdaR: 0.1, perturbLambdaI: 0.0, perturbPower: 2,
  behBiomorph: false, biomorphER: 2.0, biomorphMode: 0,
  behBranchRoot: false, branchR: 0.5,
  mode: 'julia', juliaCx: -0.7, juliaCy: 0.27,
};

// Curated interesting starting points — Julia mode with tuned c values
const QUICK_STARTS: { label: string; formula: Partial<Formula>; cx: number; cy: number; nFold?: number; gridSnapSize?: number; jacobiM?: number; minkP?: number; angleSnapMode?: number; snapStrength?: number; stripes?: boolean }[] = [
  { label: 'Spirals',    formula: { slotA: 0,  slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.7,   cy: 0.27  },
  { label: 'Snowflake',  formula: { slotA: 0,  slotB: 0, slotC: 0, mode: 'julia' }, cx: 0.355,  cy: 0.355 },
  { label: 'Seahorse',   formula: { slotA: 0,  slotB: 0, slotC: 1, mode: 'julia' }, cx: -0.75,  cy: 0.1   },
  { label: 'Rabbit',     formula: { slotA: 0,  slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.123, cy: 0.745 },
  { label: 'sin spiral', formula: { slotA: 4,  slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.4,   cy: 0.6   },
  { label: 'sin galaxy', formula: { slotA: 4,  slotB: 0, slotC: 1, mode: 'julia' }, cx: 1.0,    cy: 0.3   },
  { label: 'tan flame',  formula: { slotA: 6,  slotB: 0, slotC: 0, mode: 'julia' }, cx: 0.1,    cy: 0.5   },
  { label: 'log vortex', formula: { slotA: 11, slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.5,   cy: 0.4   },
  { label: 'exp burst',  formula: { slotA: 10, slotB: 1, slotC: 0, mode: 'julia' }, cx: 0.2,    cy: 0.4   },
  { label: 'golden',     formula: { slotA: 12, slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.5,   cy: 0.5   },
  { label: 'fold+fold',  formula: { slotA: 0,  slotB: 0, slotC: 0, mode: 'julia', behFold: true, behAlt: true }, cx: -0.7, cy: 0.27 },
  { label: 'Möbius',     formula: { slotA: 17, slotB: 0, slotC: 0, mode: 'julia' }, cx: -0.2,   cy: 0.8   },
  // ── fract(z) tiling recipes ──
  { label: 'fract +c²',  formula: { slotA: 16, slotB: 3,  slotC: 0, mode: 'julia' }, cx: 1.9,  cy: 0.3   },
  { label: 'fract +sin', formula: { slotA: 16, slotB: 4,  slotC: 0, mode: 'julia' }, cx: 0.5,  cy: 2.0   },
  { label: 'fract +c³',  formula: { slotA: 16, slotB: 12, slotC: 0, mode: 'julia' }, cx: 1.5,  cy: 0.2   },
  // ── Angle snap — crystalline ──
  { label: 'gem',        formula: { slotA: 39, slotB: 0, slotC: 22, mode: 'julia' }, cx: 0.355, cy: 0.355, minkP: 4.0, angleSnapMode: 1, snapStrength: 0.8 },
  // ── Minkowski Lp space warp ──
  { label: 'squircle',   formula: { slotA: 39, slotB: 0, slotC: 0,  mode: 'julia' }, cx: -0.7, cy: 0.27, minkP: 4.0 },
  // ── Jacobi sn — doubly-periodic interference ──
  { label: 'Jacobi×hex', formula: { slotA: 38, slotB: 0, slotC: 21, mode: 'julia' }, cx: -0.4, cy: 0.6, nFold: 6, jacobiM: 0.65 },
  // ── AWL original ──
  { label: "AWL. Orig. '26", formula: { slotA: 38, slotB: 7, slotC: 21, mode: 'julia' }, cx: 2.0, cy: 0.4430, nFold: 6, jacobiM: 0.5, stripes: true },
  // ── N-fold Islamic mirror (Julia mode) ──
  { label: '6-fold hex', formula: { slotA: 0,  slotB: 0, slotC: 21, mode: 'julia' }, cx: -0.5,  cy: 0.5,  nFold: 6  },
  { label: '5-fold quasi',formula: { slotA: 0, slotB: 0, slotC: 21, mode: 'julia' }, cx: -0.618,cy: 0.0,  nFold: 5  },
  { label: '12-point',   formula: { slotA: 4,  slotB: 0, slotC: 21, mode: 'julia' }, cx: -0.4,  cy: 0.6,  nFold: 12 },
];

// Randomize — picks interesting Julia mode combinations
function makeRandom(): { formula: Formula; cx: number; cy: number } {
  const safeA = [0,1,2,4,5,6,9,10,11,12,15,17,18,19,20,21,22,23,24,25,35,36,37,39]; // new: cot,sec,csc,arctan,Joukowski,sin(z²),z·sin(z),z^½,Newton z³,Newton z⁴,z·eᶻ,Mink Lp
  const slotA = safeA[Math.floor(Math.random() * safeA.length)];
  const slotB = Math.floor(Math.random() * 9);   // +c … + c·z (all 9 modes)
  const slotC = Math.floor(Math.random() * 4);   // none, phoenix, burning-ship, conj
  // Random c inside roughly unit circle but not centre
  const angle  = Math.random() * Math.PI * 2;
  const radius = 0.3 + Math.random() * 0.8;
  const cx     = Math.round(Math.cos(angle) * radius * 1000) / 1000;
  const cy     = Math.round(Math.sin(angle) * radius * 1000) / 1000;
  const behs   = ['behDist','behAlt','behFold','behLogPolar','behZoomJump','behEscape',
                   'behManhattan','behChebyshev','behPolygon','behPerturb','behBiomorph'] as const;
  const behMap: Record<string, boolean | number> = {};
  behs.forEach(b => { behMap[b] = Math.random() < 0.15; }); // 15% chance each
  behMap.manhattanBlend = Math.round(Math.random() * 100) / 100;
  behMap.chebyshevBlend = Math.round(Math.random() * 100) / 100;
  behMap.polygonSides   = 3 + Math.floor(Math.random() * 10);
  behMap.polygonBlend   = Math.round(Math.random() * 100) / 100;
  const slotD = Math.random() < 0.25 ? Math.floor(Math.random() * 6) + 1 : 0; // 25% chance of a D slot
  return {
    formula: { slotA, slotB, slotC, slotD, mode: 'julia' as const, juliaCx: cx, juliaCy: cy, ...behMap } as Formula,
    cx, cy,
  };
}

// ─── Colour palette constants ─────────────────────────────────────────────────
const PALETTE_NAMES = [
  'Organic', 'Chromatic', 'Aurora', 'Alchemy', 'Arctic', 'Volcanic',
  "Painter's RYB", "Painter's Expanded", 'Complementary', 'Golden Ratio',
  'Deep Field', 'Op Art',
  // Organic palette engine (12–16)
  'Cosine IQ', 'Umber', 'Kelp', 'Dusk', 'Slate',
] as const;

const PALETTE_SWATCHES = [
  'linear-gradient(to right,#0d053a,#082a38,#123d1a,#712808,#8f6b0f,#c4a433,#f2e8bc)',
  'linear-gradient(to right,#0f052a,#0a3861,#1485b8,#59c7ad,#d1c740,#b84714,#6b0f47)',
  'linear-gradient(to right,#030514,#1e0d59,#7a14a6,#1eb86b,#adeb47,#ebdb85,#d97a85)',
  'linear-gradient(to right,#0a080d,#730f0a,#e0420a,#f5cc1a,#9ee052,#0f6b61,#0f146b)',
  'linear-gradient(to right,#030318,#0a1f47,#0f6b80,#2eb87a,#b8e0f6,#f5fafe)',
  'linear-gradient(to right,#050303,#470805,#b72803,#eb8508,#fbdf4d,#b3ada3)',
  'linear-gradient(to right,#f3e108,#e01410,#1429d1,#f3e108)',
  'linear-gradient(to right,#e01410,#f3e108,#eb8008,#1aad1e,#1429d1,#e01410)',
  'linear-gradient(to right,#cc2020,#20cccc,#cc8820,#2020cc,#cc2090,#20cc50)',
  'linear-gradient(to right,#ff8080,#80ff80,#8080ff,#ffff80,#ff80ff,#80ffff)',
  'linear-gradient(to right,#1a0540,#5a1480,#a03060,#d4882a,#1a0540)',
  'repeating-linear-gradient(to right,#0a081f 0px,#0a081f 8px,#e0d6f7 8px,#e0d6f7 16px)',
  // Organic palettes 12–16
  'linear-gradient(to right,#ff6060,#60ff60,#6060ff,#ffff60,#ff60ff,#60ffff)',
  'linear-gradient(to right,#1f1209,#430d08,#803312,#b87a1e,#d8ac58,#edddb0)',
  'linear-gradient(to right,#0a1f1f,#0c3c36,#116748,#368551,#8cb55c,#ddd3a0)',
  'linear-gradient(to right,#1f1028,#461954,#844069,#b46b33,#dcb355,#eee1b2)',
  'linear-gradient(to right,#101728,#1f3357,#415c80,#6a8072,#a89473,#e0d8c5)',
];

// ─── Dialogue message library ─────────────────────────────────────────────────

type DialogueEntry = { text: string; bonusKey?: string; frontier?: boolean };

const SLOT_A_DIALOGUE: Record<number, DialogueEntry> = {
  0:  { text: 'z² — the original Mandelbrot map. Every fractal tradition traces back here.' },
  1:  { text: 'z³ iteration — three-fold symmetry emerges from the additional root.' },
  2:  { text: 'z⁴ — four basins of attraction at the cardinal points.' },
  3:  { text: 'z² + |z| — magnitude bleeds into the orbit. Soft distortion at every step.' },
  4:  { text: 'Complex sine — infinite half-planes fold into spiral arms. Transcendental territory.', bonusKey: 'transcendental', frontier: true },
  5:  { text: 'Complex cosine — the periodic plane unfolds into fractal spirals.', bonusKey: 'transcendental', frontier: true },
  6:  { text: 'Complex tangent — singular at π/2 + nπ. The poles carve rifts through the structure.', bonusKey: 'transcendental', frontier: true },
  7:  { text: 'Hyperbolic sine — the real axis bends into exponential growth. Transcendental.', bonusKey: 'transcendental', frontier: true },
  8:  { text: 'Hyperbolic cosine — even function, symmetrical explosions across the imaginary axis.', bonusKey: 'transcendental', frontier: true },
  9:  { text: 'Hyperbolic tangent — fixed points at ±i lurk within. Unit disk maps to itself.', bonusKey: 'transcendental', frontier: true },
  10: { text: 'Exponential iteration — e^z grows without bound rightward, oscillates left. Entire function.', bonusKey: 'transcendental', frontier: true },
  11: { text: 'Complex logarithm — multivalued, branching infinitely. Riemann sheets beneath the surface.', bonusKey: 'transcendental', frontier: true },
  12: { text: 'z^φ — the golden ratio as exponent. Incommensurable self-similarity at every scale.' },
  13: { text: 'z^z — self-exponentiation. The function consumes itself. Few ever explore here.', bonusKey: 'exotic', frontier: true },
  14: { text: 'z → 1/z — the origin becomes a singularity, infinity collapses to a point.' },
  17: { text: 'Möbius transform — maps circles to circles, lines to lines. The conformal bijection group.', bonusKey: 'exotic', frontier: true },
  18: { text: 'Complex cotangent — poles at every integer multiple of π. An infinite resonance lattice.', bonusKey: 'transcendental', frontier: true },
  19: { text: 'Complex secant — reciprocal of cosine. Singularities at ±π/2 tear the plane.', bonusKey: 'transcendental', frontier: true },
  20: { text: 'Complex cosecant — reciprocal of sine. Poles at every integer π.', bonusKey: 'transcendental', frontier: true },
  21: { text: 'Complex arctangent — multivalued, branch cuts along the imaginary axis at ±i.', bonusKey: 'transcendental', frontier: true },
  22: { text: 'Joukowski transform — z² + 1/z. Born in aerodynamics in 1910. Lifted into fractal space.', bonusKey: 'exotic', frontier: true },
  23: { text: 'sin(z²) — rapid oscillations compound with quadratic growth. Extraordinary spirals.', bonusKey: 'transcendental', frontier: true },
  24: { text: 'z·sin(z) — the origin is fixed, surrounding itself with transcendental petals.', bonusKey: 'transcendental', frontier: true },
  25: { text: 'Square root iteration — two-sheeted Riemann surface. Branch point at the origin.' },
  26: { text: 'Continuous power — sliding between integer and irrational exponents reshapes every boundary.' },
  27: { text: 'z·tan(z) — an infinite cascade of poles punctuated by quadratic growth.', bonusKey: 'transcendental', frontier: true },
  28: { text: 'tan(z²) — poles accelerate quadratically. Deep chaos arrives fast.', bonusKey: 'transcendental', frontier: true },
  29: { text: 'z·cot(z) — cotangent\'s poles modulated by linear growth.', bonusKey: 'transcendental', frontier: true },
  30: { text: 'z·tanh(z) — hyperbolic fixed points at ±1 pull orbits into their flow.', bonusKey: 'transcendental', frontier: true },
  31: { text: 'arcsinh(z) — branch cuts along the imaginary axis. Logarithmic at infinity.', bonusKey: 'transcendental', frontier: true },
  32: { text: 'arctanh(z) — maps to vertical strips. Branch points at ±1.', bonusKey: 'transcendental', frontier: true },
  33: { text: '2/sin(2z) — tangent and cotangent combined. Poles at every π/2. Dense singularity lattice.', bonusKey: 'transcendental', frontier: true },
  34: { text: 'z²·tan(z) — quadratic acceleration into transcendental poles. Genuinely exotic territory.', bonusKey: 'transcendental', frontier: true },
  35: { text: 'Newton z³−1 — iteration converges to the three cube roots of unity. Switch interior mode to Angle for basin coloring.', bonusKey: 'newton', frontier: true },
  36: { text: 'Newton z⁴−1 — four basins at the cardinal roots of unity. Switch interior mode to Angle for the classic quartic coloring.', bonusKey: 'newton', frontier: true },
  37: { text: 'z·eᶻ — Lambert W territory. The inverse of this map defines the Lambert function appearing in combinatorics and quantum field theory.', bonusKey: 'transcendental', frontier: true },
  39: { text: 'Minkowski Lp space warp — reshapes every escape contour from a circle into an Lp unit ball. At p=1 you get diamond-shaped Julia basins; p=4–8 gives the famous squircle; p→∞ converges to a Chebyshev box. Unlike the Manhattan/Chebyshev blend behaviors, this is a direct coordinate transform — the geometry of z itself changes. Start around p=4 for the squircle sweet spot, then try combining with N-fold mirror for tiled squircle interference.', bonusKey: 'minkowski', frontier: true },
  38: { text: 'Jacobi sn — the first doubly-periodic function in the app. Unlike sin or tanh, sn has two independent periods: one real, one imaginary. The complex plane tiles in a rectangle, not a square. Use the m slider (0→1) to morph the rectangle — at m=0 the tiles are square (classic sin); as m rises the tiles stretch, and the fractal repeats appear in elongated columns or rows. For interference patterns, combine with N-fold mirror in Slot C: the rectangular tiling fights the rotational symmetry and produces cross-hatching that neither structure creates alone.', bonusKey: 'elliptic', frontier: true },
};

const SLOT_D_DIALOGUE: Record<number, DialogueEntry> = {
  1: { text: 'Phase twist active — z·e^(i|z|) rotates each point by its own magnitude. Self-referential geometry.' },
  2: { text: 'Conjugate-square over magnitude — the iteration folds across the real axis with each step.' },
  3: { text: 'Newton\'s method for z²±1 — basins of √±1 fractalised. The boundary is nowhere differentiable.', bonusKey: 'newton' },
  4: { text: 'Radial pulse — z·sin(|z|π) creates concentric rings of alternating compression.' },
  5: { text: 'Real axis fold — every orbit is mirrored across the real line after each step.' },
  6: { text: 'Conjugate mix — the iteration carries memory of its reflection in the real axis.' },
  7: { text: 'Phase Echo — carrier-frequency synchronisation. Slot D breathes with the orbit.' },
};

const ANGLE_SNAP_DIALOGUE = 'Angle snap — at each iteration step, the polar angle of z is rounded to the nearest spoke direction, then blended back toward the original by the strength slider. At full strength (1.0) all trajectories collapse hard onto the spokes, producing sharp crystal facets. At 0.5 the pull is soft — escape bands elongate toward the spokes without hard creasing. 90° gives a 4-fold cubic crystal; 45° gives octahedral gem geometry; 30° gives 12-fold tourmaline. The golden angle (~137.5°) is irrational relative to 2π — the spokes never repeat, giving quasi-crystalline phyllotaxis structure. Combine with Mink Lp in Slot A for squircle gem cross-sections, or chain with N-fold mirror in Slot C2.';
const GRID_SNAP_DIALOGUE = 'Grid snap fold — before each iteration, z is pulled into the nearest cell of width s. The cell boundaries become walls; everything inside a cell is funnelled toward the same attractor. Tight cells (s≈0.1) produce a dense brick-like labyrinth. Open cells (s≈2–4) create wide corridors separated by sharp discontinuity lines. Combine with Box fold or Sierpiński in Slot C2, or with Menger in Slot D, for layered maze geometry at every scale.';

const PHI_STRIPE_DIALOGUE = 'φ bands — quasi-periodic golden-ratio banding. Two incommensurate frequencies (φ and φ²) interfere to produce stripes of two alternating widths (≈0.618 and ≈0.382 of the base period) in a sequence that never repeats at any scale — the Fibonacci word made visible. Works with any palette. Use Band Density to compress or open the intervals. Stacks freely with Hue shift and Angle blend.';

const BEH_DIALOGUE: Record<string, DialogueEntry> = {
  behBiomorph:  { text: 'Biomorph mode (Pickover 1986) — cells form where orbits grow thin rather than large. Pair with Branch Root at r=0.5 to get organic 2-armed tissue, or with Manhattan metric for angular cell walls.', bonusKey: 'biomorph', frontier: true },
  behPerturb:   { text: 'Singular perturbation — λ/zⁿ woven into every orbit. McMullen proved Cantor rings nest here. Combine with Branch Root at a non-rational r for rings that never close symmetrically.', bonusKey: 'perturb', frontier: true },
  behLogPolar:  { text: 'Log-polar warp — the fractal coils around the origin in exponential spirals. Add Branch Root (r=0.618) for incommensurable arms that never quite repeat.' },
  behFold:      { text: 'Plane fold — the complex plane is creased at the real axis before each iteration. Branch Root after the fold twists the creased geometry into branching tendrils.' },
  behAlt:       { text: 'Alternating forms — even and odd iterations apply different maps. Two attractors interleaved.' },
  behZoomJump:  { text: 'Zoom jumps active — deep magnification triggers a spontaneous formula shift.' },
  behEscape:    { text: 'Escape hybrid — interior points are coloured by orbit proximity. The inside speaks.' },
  behManhattan: { text: 'Manhattan metric — escape radii become diamonds. Try it with Branch Root at r=0.333 for three-armed diamond lattices.' },
  behChebyshev: { text: 'Chebyshev metric — escape radii become squares. Stack with Branch Root for squared symmetry that branches at each corner.' },
  behPolygon:   { text: 'Polygon metric — the circular escape boundary crystallises into a polygon. Sides and Branch Root r interact: r=1/sides aligns the arms with the polygon vertices.' },
  behBranchRoot: { text: 'Branch Root — applies z^r (principal branch) after all modifier slots, just before escape. r=0.5 → 2-armed √; r=0.333 → 3-armed ∛; r=0.25 → 4-armed ∜. Try r=0.618 (golden ratio −1) for unclosing quasi-symmetric spirals. The branch cut along the negative real axis tears filaments — approach it for frayed edges.' },
};

const BONUS_MESSAGES: Record<string, string> = {
  transcendental: 'Transcendental functions in fractal iteration. AWL grants you an extra hour to explore. Enjoy.',
  biomorph:       'Biomorphs unlocked. AWL grants an extra hour, gratis. Pickover would be pleased.',
  perturb:        'McMullen domain perturbation. AWL awards an extra hour. Enjoy the Cantor rings.',
  exotic:         'Genuinely exotic territory. An extra hour is yours, from AWL.',
  newton:         'Newton\'s fractal boundary — nowhere differentiable. AWL rewards the discovery with an extra hour.',
  elliptic:       'Jacobi elliptic functions — doubly-periodic territory. AWL awards an extra hour for venturing here.',
  minkowski:      'Minkowski Lp geometry — squircle fractal basins. AWL awards an extra hour for reshaping the metric.',
  crystal:        'Crystalline angle snap — fractal facets along preferred directions. AWL awards an extra hour. Gem-like.',
};

function fmtTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`;
}

// ─── SlotSelect — defined at module level so React never sees a new component
//     type on re-render (inner-component definition causes iOS picker to flash) ─
function SlotSelect({ label, options, value, onChange }: {
  label: string;
  options: { label: string; value: number; color?: string }[];
  value: number;
  onChange: (v: number) => void;
}) {
  const selected = options.find(o => o.value === value);
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 2 }}>{label}</div>
      <select
        data-testid={`select-${label.toLowerCase().replace(/\s+/g, '-')}`}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{
          width: '100%', padding: '4px 6px', fontSize: 12,
          background: '#1c1410',
          color: selected?.color ?? '#e8c880',
          border: `1px solid ${selected?.color ? selected.color + '55' : '#5a3a1a'}`,
          borderRadius: 4,
          fontFamily: 'Roboto Mono, monospace',
        }}
      >
        {options.map(o => (
          <option
            key={o.value}
            value={o.value}
            style={o.color ? { color: o.color, background: '#1c1410' } : { color: '#e8c880', background: '#1c1410' }}
          >
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─── Style constants (must be declared before App36 to avoid TDZ in prod) ─────

const navBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  padding: '6px', background: '#1a0e00cc', color: '#c09040',
  border: '1px solid #4a3010', borderRadius: 6, cursor: 'pointer', gap: 4,
};

const modeBtn: React.CSSProperties = {
  flex: 1, padding: '5px 4px', fontSize: 11, borderRadius: 4, cursor: 'pointer',
  fontFamily: 'Roboto Mono, monospace',
};

// ─── 4D Quaternion quick-start presets ───────────────────────────────────────
const QUAT_PRESETS = [
  { label: 'MB · Z=0',    desc: 'Quaternion Mandelbrot at Z=W=0 — identical to the standard 2D Mandelbrot. Use as a starting point, then sweep Z.',
    mode: 2, solid: 0, sliceZ: 0.0,  sliceW: 0.0,  jcx:  0.0,  jcy: 0.0,  cz: 0.0, cw: 0.0, depth: 64  },
  { label: 'JULIA · Z.2', desc: 'Classic lightning Julia set pulled 0.2 units into the 4th dimension — familiar shape with a subtle 4D thickening.',
    mode: 1, solid: 0, sliceZ: 0.2,  sliceW: 0.0,  jcx: -0.7,  jcy: 0.27, cz: 0.0, cw: 0.0, depth: 96  },
  { label: 'JULIA · Z.5', desc: 'Round Julia at a deep 4D slice — the set breaks into disconnected islands; sweep Z to watch them merge and split.',
    mode: 1, solid: 0, sliceZ: 0.5,  sliceW: 0.0,  jcx: -0.4,  jcy: 0.6,  cz: 0.0, cw: 0.0, depth: 96  },
  { label: 'ICO · JEWEL', desc: 'Icosahedral fold with golden-ratio symmetry — produces sharp jewel-like rings; the most intricate of the folds.',
    mode: 1, solid: 3, sliceZ: 0.3,  sliceW: 0.0,  jcx: -0.1,  jcy: 0.65, cz: 0.0, cw: 0.0, depth: 128 },
  { label: 'KELVIN · MB', desc: 'Mandelbrot through a BCC (Kelvin cell) lattice fold — cellular, honeycomb-like structure at the boundary.',
    mode: 2, solid: 4, sliceZ: 0.15, sliceW: 0.0,  jcx:  0.0,  jcy: 0.0,  cz: 0.0, cw: 0.0, depth: 64  },
  { label: 'SCD · SCREW', desc: 'Screw-axis aperiodic prism fold — the W slider controls the helical pitch; no two cross-sections are the same.',
    mode: 1, solid: 5, sliceZ: 0.4,  sliceW: 0.5,  jcx: -0.5,  jcy: 0.3,  cz: 0.0, cw: 0.0, depth: 96  },
];

// ─── Component ────────────────────────────────────────────────────────────────

const ORBIT_PALETTES = [
  { name: 'Amber',       a:[0.7,0.5,0.3],  b:[0.3,0.3,0.2],  c:[1.0,0.8,0.6], d:[0.0,0.1,0.2] },
  { name: 'Cyan/Mag',    a:[0.5,0.5,0.5],  b:[0.5,0.5,0.5],  c:[1.0,0.7,0.4], d:[0.0,0.15,0.5] },
  { name: 'Violet/Gold', a:[0.6,0.3,0.6],  b:[0.4,0.3,0.4],  c:[0.8,0.6,1.0], d:[0.2,0.0,0.5] },
  { name: 'Ink/Cream',   a:[0.15,0.1,0.05],b:[0.5,0.45,0.35],c:[1.0,1.0,0.8], d:[0.0,0.05,0.1] },
  { name: 'Fire',        a:[0.8,0.3,0.1],  b:[0.4,0.3,0.1],  c:[0.8,0.6,0.4], d:[0.0,0.1,0.2] },
  { name: 'Ice',         a:[0.1,0.3,0.6],  b:[0.3,0.3,0.4],  c:[0.8,0.9,1.0], d:[0.3,0.1,0.0] },
  // Mono: near-black ↔ near-white greyscale — hue slider tints the grey
  { name: 'Mono',        a:[0.5,0.5,0.5],  b:[0.47,0.47,0.47],c:[1.0,1.0,1.0],d:[0.0,0.0,0.0] },
];

// ── Map Colors palettes ──────────────────────────────────────────────────────
function hexToVec3(h: string): [number,number,number] {
  return [parseInt(h.slice(1,3),16)/255, parseInt(h.slice(3,5),16)/255, parseInt(h.slice(5,7),16)/255];
}
// Natural: cartographic, no flesh/skin tones
const MAP_NATURAL = ['#003D7A','#1B7340','#C8B400','#B01818','#5B2D8E',
                     '#0098A8','#7A3B0A','#003D5C','#9B4094','#4A7C59','#664400'];
// RYB Primary+: red-yellow-blue + orange, green, violet
const MAP_RYB     = ['#CC1A1A','#EFC000','#0F3DBF','#E07000','#1E8A22',
                     '#7B1FA2','#B22222','#00838F','#45AA50','#E65100','#1565C0'];

// ─── Zoom info display ───────────────────────────────────────────────────────
const ZOOM_ORIGIN_VAL    = 0.35;          // starting zoom — "human eye" anchor
const ZOOM_FLOAT32_LIMIT = 20_000_000;   // ratio above which float32 degrades

const MICRO_LABELS: Array<[number, string]> = [
  [2_000_000, 'DNA strand'],
  [  200_000, 'Large molecule'],
  [   20_000, 'Virus'],
  [    2_000, 'Bacterium'],
  [      200, 'Human cell · Amoeba'],
  [       20, 'Grain of sand'],
  [        2, 'Magnifying glass'],
  [        0, 'Human eye'],
];

const COSMIC_LABELS: Array<[number, string]> = [
  [2_000_000, 'Alpha Centauri'],
  [  200_000, 'Nearest stars'],
  [   20_000, 'Nebula'],
  [    2_000, 'Spiral arm'],
  [      200, 'Milky Way'],
  [       20, 'Galaxy cluster'],
  [        2, 'Supercluster'],
  [        0, 'Observable universe'],
];

const ZOOM_SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
function zoomSup(n: number): string {
  return String(Math.abs(n)).split('').map(c => ZOOM_SUP[+c] ?? c).join('');
}

function getZoomInfo(ratio: number, cosmic: boolean): { math: string; label: string; greyed: boolean } {
  const greyed = ratio >= ZOOM_FLOAT32_LIMIT;
  const labels = cosmic ? COSMIC_LABELS : MICRO_LABELS;
  const entry  = labels.find(([min]) => ratio >= min) ?? labels[labels.length - 1];

  const log10 = ratio <= 1 ? 0 : Math.log10(ratio);
  const math  = '10^' + log10.toFixed(1) + '\u00d7';

  const label = greyed ? '\u26a0 Precision limit' : entry[1];
  return { math, label, greyed };
}
// ─────────────────────────────────────────────────────────────────────────────

export default function App36() {
  const { isInsider, grantInsider, checkCode } = useInsider();
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const glRef      = useRef<WebGLRenderingContext | null>(null);
  const progRef    = useRef<WebGLProgram | null>(null);
  const renderSchedulerRef = useRef<FractalFrameScheduler | null>(null);
  const restartLoopRef = useRef<(preserveQuality?: boolean) => void>(() => {});

  // View state (refs for render loop)
  const centerRef      = useRef({ x: 0, y: 0 });
  const targetCenterRef = useRef({ x: 0, y: 0 });
  const zoomRef        = useRef(0.35);
  const targetZoomRef  = useRef(0.35);

  // Journey
  const journeyRef     = useRef<JourneyStep[]>([{ cx: 0, cy: 0, zoom: 0.35, viewAngle: 0 }]);
  const playbackRef    = useRef(false);
  const playProgressRef = useRef(0); // float index into journey
  const playSpeedRef   = useRef(1.5); // steps per second

  // Formula
  const formulaRef     = useRef<Formula>({ ...DEFAULT_FORMULA });
  const maxIterRef     = useRef(256);
  const gridPxRef      = useRef(0);
  const poleCxRef      = useRef(0.0);
  const poleCyRef      = useRef(0.0);
  const poleStrRef     = useRef(0.1);
  const poleRepelRef   = useRef(0);
  const rotateAngleRef = useRef(1.6180339887);
  const rotateAccRef   = useRef(0);
  const viewAngleRef       = useRef(0.0);   // view-plane rotation in radians
  const rotateDirectionRef = useRef(0);     // -1, 0, or +1 — set by hold buttons
  const spiralNRef     = useRef(5);
  const nFoldRef           = useRef(6);
  const angleSnapModeRef   = useRef(0);
  const snapStrengthRef    = useRef(0.8);
  const stateBlendRef      = useRef(0.0);
  const domainWarpRef      = useRef(0.0);
  const seedNoiseRef       = useRef(0.0);
  const escapeDitherRef    = useRef(0.0);
  const colorDitherRef     = useRef(0.0);
  const hueShiftRef    = useRef(0);
  const stripesRef     = useRef(false);
  const phiStripeRef   = useRef(false);
  const gamutRef       = useRef(false);
  const oklabHueRef    = useRef(false);
  const colorWarpStrRef = useRef(0.0);
  const detailRevealRef = useRef(false);
  const spliceRef = useRef<SpliceSettings>(createDefaultSplice());
  const spliceStepsRef = useRef(compileSpliceSteps(spliceRef.current));
  const isDraftRef       = useRef(false);
  const draftQualityRef  = useRef(0.25);
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelOpenRef     = useRef(false);
  const enterDraftRef    = useRef<() => void>(() => {});
  const pendingFinalizeRef = useRef(false);
  const zoomInfoMathRef    = useRef<HTMLSpanElement>(null);
  const zoomInfoLabelRef   = useRef<HTMLSpanElement>(null);
  const zoomInfoCosmicRef  = useRef(false);
  const resizeCanvasRef  = useRef<(scale: number) => void>(() => {});
  const paletteRef     = useRef(0);
  const bandFreqRef    = useRef(1.0);
  const colorRemapRef  = useRef(1.0);
  const winCenterRef    = useRef(50.0);
  const winWidthRef     = useRef(0.0);
  const targetScaleRef  = useRef(0.0);
  const angleBlendRef   = useRef(0.0);
  const extTrapBlendRef = useRef(0.0);
  const noiseBinRef     = useRef(1.0);
  const noiseFadeRef    = useRef(0.0);
  const boxFoldRRef    = useRef(1.0);
  const boxFoldR2Ref   = useRef(1.0);
  const gridSnapSizeRef = useRef(1.0);
  const powerRef       = useRef(2.0);
  const jacobiMRef     = useRef(0.5);
  const minkPRef       = useRef(4.0);
  const jmBlendRef     = useRef(0.0);
  const cScaleRef      = useRef(1.0);
  const warpActiveRef  = useRef(false);
  const warpSrcRef     = useRef(0);          // 0=fractal 1=disp-image
  const warpStrRef     = useRef(0.5);
  const warpBlendRef   = useRef(0.5);
  // Holographic feedback ping-pong
  const holoActiveRef   = useRef(false);
  const holoStrRef      = useRef(0.5);
  const phaseEchoStrRef = useRef(0.5);
  const holoDecayRef    = useRef(0.0);
  const holoZoomRef     = useRef(1.0);
  const holoDriftRef    = useRef(0.0);
  const holoRotRef      = useRef(0.0);
  const holoChromaRef   = useRef(0.0);
  const holoContrastRef = useRef(1.0);
  const holoImgActiveRef = useRef(false);
  const holoImgBlendRef  = useRef(0.5);
  const holoImgTexRef    = useRef<WebGLTexture | null>(null); // TEXTURE3 — holo source image
  // ── Orbit Trap / TIA refs ─────────────────────────────────────────────────
  const orbitTrapActiveRef = useRef(false);
  const orbitBlendRef      = useRef(0.5);
  const trapActiveRef      = useRef(false);
  const trapTypeRef        = useRef(1);
  const trapPosXRef        = useRef(0.0);
  const trapPosYRef        = useRef(0.0);
  const trapScaleRef       = useRef(0.5);
  const trapWeightRef      = useRef(8.0);
  const trapPowerRef       = useRef(2.0);
  const juliaTrapCxRef     = useRef(-0.7);
  const juliaTrapCyRef     = useRef(0.27);
  const tiaLoRef           = useRef(0.35);
  const tiaHiRef           = useRef(0.65);
  const tiaGammaRef        = useRef(0.4);
  const tiaBandsRef        = useRef(1.0);
  const paperOnRef         = useRef(false);
  const paperStrRef        = useRef(0.5);
  const paperScaleRef      = useRef(50.0);
  const paperWarpRef       = useRef(0.3);
  const bleedStrRef        = useRef(0.0);
  const trapSharpRef       = useRef(false);
  const trapLineWRef       = useRef(1.5);
  const trapLineColorRef   = useRef('#00ccff');
  const trapLineColorModeRef = useRef<'HSL'|'RGB'|'Hex'>('HSL');
  const blendModeRef       = useRef(0);
  const palPresetRef       = useRef(0);
  const additiveKneeRef    = useRef(0.0);
  const bakeActiveRef      = useRef(false);
  const bakeStrRef         = useRef(0.5);
  const uvdActiveRef       = useRef(false);
  const uvdStrRef          = useRef(0.3);
  // ── 4D Quaternion Explorer refs ───────────────────────────────────────────
  const quatModeRef        = useRef(0);
  const quatSolidRef       = useRef(0);
  const quatSliceZRef      = useRef(0.0);
  const quatSliceWRef      = useRef(0.0);
  const quatCzRef          = useRef(0.0);
  const quatCwRef          = useRef(0.0);
  const quatDepthRef       = useRef(64);
  // ── Polar Chrome refs ─────────────────────────────────────────────────────
  const pcActiveRef        = useRef(false);
  const pcMagnitudeRef     = useRef(PC_PRESETS[0].mag);
  const pcCoarsenessRef    = useRef(PC_PRESETS[0].coarse);
  const pcFineRef          = useRef(PC_PRESETS[0].fine);
  const pcNoiseThreshRef   = useRef(PC_PRESETS[0].nThresh);
  const pcFlatThreshRef    = useRef(PC_PRESETS[0].fThresh);
  const pcFlatStrRef       = useRef(PC_PRESETS[0].fStr);
  const pcBlendRef         = useRef(PC_PRESETS[0].blend);
  const pcDebugRef         = useRef(false);
  const pcLocalGradRef     = useRef(true);
  const pcBorderGateRef       = useRef(0.12);
  const pcReflectAngleRef     = useRef(0.0);
  // ── Map Colors refs ───────────────────────────────────────────────────────
  const mapActiveRef       = useRef(false);
  const mapNRef            = useRef(5);
  const mapAngleWeightRef  = useRef(0.0);
  const mapSymRef          = useRef(4.0);
  const mapColorsRef       = useRef<string[]>([...MAP_NATURAL]);
  const holoImgBlobRef   = useRef<HTMLImageElement | null>(null);
  // ── Gray-Scott / Turing reaction-diffusion ─────────────────────────────────
  const gsActiveRef        = useRef(false);
  const gsFeedRef          = useRef(0.055);
  const gsKillRef          = useRef(0.062);
  const gsInvertRef        = useRef(false);
  const gsOpacityRef       = useRef(1.0);
  const gsBackgroundRef    = useRef<'fractal'|'image'|'black'>('fractal');
  const gsSimWRef          = useRef(0);
  const gsSimHRef          = useRef(0);
  const gsReadFboRef       = useRef<{ fbo: WebGLFramebuffer; tex: WebGLTexture } | null>(null);
  const gsWriteFboRef      = useRef<{ fbo: WebGLFramebuffer; tex: WebGLTexture } | null>(null);
  const gsSimProgRef       = useRef<WebGLProgram | null>(null);
  const gsDisplayProgRef   = useRef<WebGLProgram | null>(null);
  const gsInitNoiseProgRef = useRef<WebGLProgram | null>(null);
  const gsInitImgProgRef   = useRef<WebGLProgram | null>(null);
  const gsSeedFnRef        = useRef<((fromImage: boolean) => void) | null>(null);
  const elapsedTimeRef   = useRef(0.0); // accumulated seconds for u_time
  const holoFileInputRef  = useRef<HTMLInputElement | null>(null);
  const gridActiveRef  = useRef(false);
  const gridWiggleRef  = useRef(0.0);
  const gridScaleRef   = useRef(0.25);
  const gridDepthRef   = useRef(1);
  const gridLineWRef   = useRef(0.05);
  const gridOpacityRef = useRef(1.0);
  const grid2ActiveRef  = useRef(false);
  const grid2WiggleRef  = useRef(0.0);
  const grid2BaseRef    = useRef(0.2);
  const grid2ThreshRef  = useRef(0.5);
  const grid2DepthRef   = useRef(4);
  const grid2LineWRef   = useRef(0.03);
  const grid2OpacityRef = useRef(1.0);
  const renderPausedRef  = useRef(false);   // set true during readPixels so holo doesn't write to framebuffer
  const readFboRef  = useRef<ReturnType<typeof makeFbo> | null>(null);
  const writeFboRef = useRef<ReturnType<typeof makeFbo> | null>(null);
  const blitProgRef = useRef<WebGLProgram | null>(null);
  // Formula evolution
  const slotA2Ref       = useRef(0);
  const slotB2Ref       = useRef(0);
  const formulaBlendRef = useRef(0.0);
  const foldDynRef      = useRef(0.0);
  const autoMorphRef    = useRef(false);
  const lastMorphSyncRef= useRef(0);        // throttle state sync during auto-morph
  const lastZoomSyncRef = useRef(0);        // throttle setCurrentZoom to ~100 ms
  const imageTexRef    = useRef<WebGLTexture | null>(null);  // TEXTURE0 — target
  const hasImageRef    = useRef(false);
  const dispTexRef     = useRef<WebGLTexture | null>(null);  // TEXTURE1 — disp map
  const hasDispRef     = useRef(false);
  const interiorModeRef  = useRef(0);    // 0=black 1=trap 2=angle 3=blend (4=TIA later)
  const interiorStrRef   = useRef(0.8);  // colour strength 0–1
  const interiorScaleRef = useRef(0.5);  // ring density for cyclic trap

  // Undo/Redo parameter history (max 30 states, 24h localStorage)
  const undoStackRef        = useRef<StateSnapshot[]>([]);
  const redoStackRef        = useRef<StateSnapshot[]>([]);
  const isApplyingUndoRef   = useRef(false);
  const undoTimerRef        = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousSnapshotRef = useRef<StateSnapshot | null>(null); // baseline for undo push
  const undoHasMountedRef   = useRef(false); // skip the phantom push on first render

  // Tap / drag detection
  const lastTapRef      = useRef(0);
  const tapCountRef     = useRef(0);          // 1=single 2=double 3=triple
  const singleClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoomStepRef     = useRef(3.0);   // configurable double-tap/click zoom factor
  const lastTouchRef    = useRef<{ x: number; y: number; t: number } | null>(null);
  const pinchRef        = useRef<number | null>(null);
  const pinchAngleRef   = useRef<number | null>(null); // angle between two fingers (radians)
  const mouseDragRef    = useRef<{ x: number; y: number } | null>(null);
  const mouseMovedRef   = useRef(false);
  const touchMovedRef   = useRef(false);
  const lastTouchTimeRef = useRef(0); // suppress ghost mouse events fired by iOS after touch

  // ── ISING · HEISENBERG refs ───────────────────────────────────────────────
  const isingSetupRef    = useRef<IsingSetup | null>(null);
  const isingPosLocRef   = useRef<number>(0);
  const isingQuadBufRef  = useRef<WebGLBuffer | null>(null);
  const isingActiveRef   = useRef(false);
  const isingPhotoRef    = useRef<HTMLInputElement | null>(null);
  const isingFrameRef    = useRef(0);          // cumulative frame counter → PRNG seed
  // Ising param refs (for rAF closure — avoid stale state)
  // Defaults must match the useState() defaults above or the first frame uses wrong values.
  const iTempXRef    = useRef(0.80);
  const iTempYRef    = useRef(0.80);
  const iTempZRef    = useRef(0.80);
  const iPinRef      = useRef(0.25);  // photo/fractal pinning strength
  const iBlendRef    = useRef(1.0);
  const iContrastRef = useRef(1.0);
  const iModeRef     = useRef<'heisenberg' | 'ising'>('heisenberg');
  const iPassesRef      = useRef(8);
  const isingPausedRef  = useRef(false);
  const isingLastImgRef = useRef<HTMLImageElement | null>(null);
  const iPhotoModeRef   = useRef(true);            // photo-through vs RYB field display
  const iRangeRef       = useRef(2);               // neighbour pixel step
  const iFlowDtRef = useRef(0.003);                 // flow map step size per frame
  const [isDragging,    setIsDragging]    = useState(false);
  const [zoomStep,      setZoomStep]      = useState(3.0);
  const [zoomInfoCosmic, setZoomInfoCosmic] = useState(false);

  // Video recording
  const mediaRecorderRef   = useRef<MediaRecorder | null>(null);
  const recordedChunksRef  = useRef<Blob[]>([]);
  const recordingTimerRef  = useRef(0);

  // React state
  const [panelOpen,    setPanelOpen]    = useState(false);
  const [formula,      setFormula]      = useState<Formula>({ ...DEFAULT_FORMULA });
  const [maxIter,      setMaxIter]      = useState(256);
  const [gridPx,       setGridPx]       = useState(0);
  const [juliaC,       setJuliaC]       = useState({ x: DEFAULT_FORMULA.juliaCx, y: DEFAULT_FORMULA.juliaCy });
  const [customPresets, setCustomPresets] = useState<SavedPreset[]>(() => {
    try { return JSON.parse(localStorage.getItem('scf-custom-presets') || '[]'); } catch { return []; }
  });
  const [selectedPreset, setSelectedPreset] = useState('');
  const [poleC,        setPoleC]        = useState({ x: 0.0, y: 0.0 });
  const [poleStr,      setPoleStr]      = useState(0.1);
  const [poleRepel,    setPoleRepel]    = useState(false);
  const [rotateAngle,  setRotateAngle]  = useState(1.6180339887);
  const [rotateAcc,    setRotateAcc]    = useState(false);
  const [spiralN,      setSpiralN]      = useState(5);
  const [nFold,        setNFold]        = useState(6);
  const [angleSnapMode, setAngleSnapMode] = useState(0);    // 0=90° 1=45° 2=30° 3=golden
  const [snapStrength, setSnapStrength]  = useState(0.8);  // 0=off 1=full
  const [stateBlend,   setStateBlend]    = useState(0.0);  // 0=normal 1=each step pulled to c
  const [domainWarp,   setDomainWarp]    = useState(0.0);
  const [seedNoise,    setSeedNoise]     = useState(0.0);
  const [escapeDither, setEscapeDither]  = useState(0.0);
  const [colorDither,  setColorDither]   = useState(0.0);
  const [selectedQuickStart, setSelectedQuickStart] = useState<string | null>(null);
  const [showSynopsis,      setShowSynopsis]      = useState(false);
  const [playSpeed,    setPlaySpeed]    = useState(1.5);
  const [isPlaying,    setIsPlaying]    = useState(false);
  const [isRecording,  setIsRecording]  = useState(false);
  const [videoReady,   setVideoReady]   = useState<File | null>(null);
  const [tileSrcUrl,   setTileSrcUrl]   = useState<string | null>(null);   // cropped-square data URL
  const [tileComposed, setTileComposed] = useState<string | null>(null);   // composed 2×2 blob URL
  const [hueShift,     setHueShift]     = useState(0);       // 0–1
  const [stripes,      setStripes]      = useState(false);
  const [phiStripe,    setPhiStripe]    = useState(false);
  const [gamutCompress, setGamutCompress] = useState(false); // print-safe gamut clamp
  const [oklabHue,      setOklabHue]     = useState(false);  // perceptual Oklab hue rotation
  const [colorWarpStr,  setColorWarpStr] = useState(0.0);    // domain-warp t before palette
  const [detailReveal, setDetailReveal] = useState(false);
  const [splice, setSplice] = useState<SpliceSettings>(createDefaultSplice);
  const [draftQuality, setDraftQuality] = useState(0.25);   // draft render scale (0.125/0.25/0.5)
  const [isDraft,      setIsDraft]      = useState(false);  // currently rendering in draft
  const [renderHint,   setRenderHint]   = useState('');     // "rendering…" indicator
  const [emailCopied,  setEmailCopied]  = useState(false);  // copy-email feedback
  const [unlockInput,  setUnlockInput]  = useState('');     // unlock code field
  const [unlockMsg,    setUnlockMsg]    = useState('');     // unlock status message
  const [palette,      setPalette]      = useState(0);       // 0–11
  const [bandFreq,     setBandFreq]     = useState(1.0);     // 0.2–8×
  const [colorRemap,   setColorRemap]   = useState(1.0);     // 0.1–2.0 power curve on t
  const [winCenter,     setWinCenter]     = useState(50.0);   // 0–200 escape units
  const [winWidth,      setWinWidth]      = useState(0.0);    // 0=off, 1–200
  const [targetScale,   setTargetScale]   = useState(0.0);   // 0=off, 1=max convergence
  const [angleBlend,    setAngleBlend]    = useState(0.0);   // 0=off, 1=pure angle
  const [extTrapBlend,  setExtTrapBlend]  = useState(0.0);   // 0=off, 1=pure ext trap
  const [noiseBin,      setNoiseBin]      = useState(1.0);   // 1=off, 2-50 coarser isocurves
  const [noiseFade,     setNoiseFade]     = useState(0.0);   // 0=off, 1=fully gate to black
  const [interiorMode,  setInteriorMode]  = useState(0);     // 0=black 1=trap 2=angle 3=blend
  const [interiorStr,   setInteriorStr]   = useState(0.8);   // colour strength 0–1
  const [interiorScale, setInteriorScale] = useState(0.5);   // ring density 0.1–3
  const [boxFoldR,     setBoxFoldR]     = useState(1.0);
  const [boxFoldR2,    setBoxFoldR2]    = useState(1.0);
  const [gridSnapSize, setGridSnapSize] = useState(1.0);
  const [power,        setPower]        = useState(2.0);     // exponent for z^p
  const [jacobiM,      setJacobiM]      = useState(0.5);     // elliptic modulus for Jacobi sn
  const [minkP,        setMinkP]        = useState(4.0);     // Lp exponent for Minkowski transform
  const [jmBlend,      setJmBlend]      = useState(0.0);     // Julia↔Mandel blend
  const [cScale,       setCScale]       = useState(1.0);     // c multiplier
  const [viewAngle,    setViewAngle]    = useState(0.0);   // view-plane rotation
  const [slotA2,       setSlotA2]       = useState(0);
  const [slotB2,       setSlotB2]       = useState(0);
  const [formulaBlend, setFormulaBlend] = useState(0.0);
  const [foldDyn,      setFoldDyn]      = useState(0.0);
  const [autoMorph,    setAutoMorph]    = useState(false);
  const [warpActive,   setWarpActive]   = useState(false);
  const [warpSrc,      setWarpSrc]      = useState(0);       // 0=fractal 1=disp-image
  const [warpStr,      setWarpStr]      = useState(0.5);     // 0–1 displacement strength
  const [warpBlend,    setWarpBlend]    = useState(0.5);     // 0=fractal 1=image
  const [warpImgName,  setWarpImgName]  = useState<string | null>(null);
  // Holographic feedback
  const [holoActive,   setHoloActive]   = useState(false);
  const [holoStr,      setHoloStr]      = useState(0.5);
  const [phaseEchoStr, setPhaseEchoStr] = useState(0.5);
  const [holoDecay,    setHoloDecay]    = useState(0.0);
  const [holoZoom,     setHoloZoom]     = useState(1.0);
  const [holoDrift,    setHoloDrift]    = useState(0.0);
  const [holoRot,      setHoloRot]      = useState(0.0);
  const [holoChroma,   setHoloChroma]   = useState(0.0);
  const [holoContrast, setHoloContrast] = useState(1.0);
  const [holoImgName,  setHoloImgName]  = useState<string | null>(null);
  const [holoImgBlend, setHoloImgBlend] = useState(0.5);
  const [gsActive,     setGsActive]     = useState(false);
  const [orbitTrapActive, setOrbitTrapActive] = useState(false);
  const [orbitBlend,      setOrbitBlend]      = useState(0.5);
  const [trapActive,    setTrapActive]    = useState(false);
  const [trapType,      setTrapType]      = useState(1);
  const [trapPosX,      setTrapPosX]      = useState(0.0);
  const [trapPosY,      setTrapPosY]      = useState(0.0);
  const [trapScale,     setTrapScale]     = useState(0.5);
  const [trapWeight,    setTrapWeight]    = useState(8.0);
  const [trapPower,     setTrapPower]     = useState(2.0);
  const [juliaTrapCx,   setJuliaTrapCx]   = useState(-0.7);
  const [juliaTrapCy,   setJuliaTrapCy]   = useState(0.27);
  const [tiaLo,         setTiaLo]         = useState(0.35);
  const [tiaHi,         setTiaHi]         = useState(0.65);
  const [tiaGamma,      setTiaGamma]      = useState(0.4);
  const [tiaBands,      setTiaBands]      = useState(1.0);
  const [paperOn,       setPaperOn]       = useState(false);
  const [paperStr,      setPaperStr]      = useState(0.5);
  const [paperScale,    setPaperScale]    = useState(50.0);
  const [paperWarp,     setPaperWarp]     = useState(0.3);
  const [bleedStr,      setBleedStr]      = useState(0.0);
  const [trapSharp,     setTrapSharp]     = useState(false);
  const [trapLineW,     setTrapLineW]     = useState(1.5);
  const [trapLineColor, setTrapLineColor] = useState('#00ccff');
  const [trapLineColorMode, setTrapLineColorMode] = useState<'HSL'|'RGB'|'Hex'>('HSL');
  const [blendMode,     setBlendMode]     = useState(0);
  const [palPreset,     setPalPreset]     = useState(0);
  const [additiveKnee,  setAdditiveKnee]  = useState(0.0);
  const [bakeActive,    setBakeActive]    = useState(false);
  const [bakeStr,       setBakeStr]       = useState(0.5);
  const [uvdActive,     setUvdActive]     = useState(false);
  const [uvdStr,        setUvdStr]        = useState(0.3);
  // ── 4D Quaternion Explorer state ──────────────────────────────────────────
  const [quatMode,      setQuatMode]      = useState(0);
  const [quatSolid,     setQuatSolid]     = useState(0);
  const [quatSliceZ,    setQuatSliceZ]    = useState(0.0);
  const [quatSliceW,    setQuatSliceW]    = useState(0.0);
  const [quatCz,        setQuatCz]        = useState(0.0);
  const [quatCw,        setQuatCw]        = useState(0.0);
  const [quatDepth,     setQuatDepth]     = useState(64);
  // ── Polar Chrome state ────────────────────────────────────────────────────
  const [pcActive,      setPcActive]      = useState(false);
  const [pcMagnitude,   setPcMagnitude]   = useState(PC_PRESETS[0].mag);
  const [pcFine,        setPcFine]        = useState(PC_PRESETS[0].fine);
  const [pcCoarseness,  setPcCoarseness]  = useState(PC_PRESETS[0].coarse);
  const [pcNoiseThresh, setPcNoiseThresh] = useState(PC_PRESETS[0].nThresh);
  const [pcFlatThresh,  setPcFlatThresh]  = useState(PC_PRESETS[0].fThresh);
  const [pcFlatStr,     setPcFlatStr]     = useState(PC_PRESETS[0].fStr);
  const [pcBlend,       setPcBlend]       = useState(PC_PRESETS[0].blend);
  const [pcDebugWhite,  setPcDebugWhite]  = useState(false);
  const [pcLocalGrad,   setPcLocalGrad]   = useState(true);
  const [pcBorderGate,     setPcBorderGate]     = useState(0.12);
  const [pcReflectAngle,   setPcReflectAngle]   = useState(0.0);
  // ── Map Colors state ──────────────────────────────────────────────────────
  const [mapActive,       setMapActive]       = useState(false);
  const [mapN,            setMapN]            = useState(5);
  const [mapAngleWeight,  setMapAngleWeight]  = useState(0.0);
  const [mapSym,          setMapSym]          = useState(4.0);
  const [mapPreset,       setMapPreset]       = useState<'natural'|'ryb'|'custom'>('natural');
  const [mapColors,       setMapColors]       = useState<string[]>([...MAP_NATURAL]);
  const [gsFeed,       setGsFeed]       = useState(0.055);
  const [gsKill,       setGsKill]       = useState(0.062);
  const [gsInvert,     setGsInvert]     = useState(false);
  const [gsOpacity,    setGsOpacity]    = useState(1.0);
  const [gsBackground, setGsBackground] = useState<'fractal'|'image'|'black'>('fractal');
  const [gridActive,   setGridActive]   = useState(false);
  const [gridWiggle,   setGridWiggle]   = useState(0.0);
  const [gridScale,    setGridScale]    = useState(0.25);
  const [gridDepth,    setGridDepth]    = useState(1);
  const [gridLineW,    setGridLineW]    = useState(0.05);
  const [gridOpacity,  setGridOpacity]  = useState(1.0);
  const [grid2Active,  setGrid2Active]  = useState(false);
  const [grid2Wiggle,  setGrid2Wiggle]  = useState(0.0);
  const [grid2Base,    setGrid2Base]    = useState(0.2);
  const [grid2Thresh,  setGrid2Thresh]  = useState(0.5);
  const [grid2Depth,   setGrid2Depth]   = useState(4);
  const [grid2LineW,   setGrid2LineW]   = useState(0.03);
  const [grid2Opacity, setGrid2Opacity] = useState(1.0);
  const [dispImgName,  setDispImgName]  = useState<string | null>(null);
  const [status,       setStatus]       = useState('');
  const [journeyLen,   setJourneyLen]   = useState(1);
  const [undoLen,      setUndoLen]      = useState(0);
  const [redoLen,      setRedoLen]      = useState(0);
  const [rescueUrl,    setRescueUrl]    = useState<string | null>(null);
  const [rescueOpen,   setRescueOpen]   = useState(false);
  const [rescueCrosshair, setRescueCrosshair] = useState<{x: number; y: number} | null>(null);
  const [helperOn,     setHelperOn]     = useState(() => localStorage.getItem('scf-helper-on') === 'true');
  const [webglError,   setWebglError]   = useState<string | null>(null);
  const [currentZoom,  setCurrentZoom]  = useState(0.35);
  const [currentCenter, setCurrentCenter] = useState({ x: 0, y: 0 });

  // Dialogue system
  const [dialogue,     setDialogue]     = useState<{ text: string; key: number; frontier?: boolean } | null>(null);
  const [showSaveModal,  setShowSaveModal]  = useState(false);
  const [saveModalName,  setSaveModalName]  = useState('');
  const [showEqModal,  setShowEqModal]  = useState(false);
  const [eqExport,     setEqExport]     = useState<EqExport | null>(null);
  const [eqTab,        setEqTab]        = useState<'math'|'wolfram'|'python'|'geogebra'>('math');
  const [eqCopied,     setEqCopied]     = useState(false);
  const [bonusSecs,    setBonusSecs]    = useState(0);
  const [capturing,    setCapturing]    = useState(false);
  const [savingPhoto,  setSavingPhoto]  = useState(false);
  const [photoInfo, setPhotoInfo] = useState('');

  // ── ISING · HEISENBERG state ──────────────────────────────────────────────
  const [isingActive, setIsingActive] = useState(false);
  const [isingRes,    setIsingRes]    = useState(256);
  const [iTempX,      setITempX]      = useState(0.80);
  const [iTempY,      setITempY]      = useState(0.80);
  const [iTempZ,      setITempZ]      = useState(0.80);
  const [iPin,        setIPin]        = useState(0.25);
  const [iBlend,      setIBlend]      = useState(1.0);
  const [iContrast,   setIContrast]   = useState(1.0);
  const [iMode,       setIMode]       = useState<'heisenberg' | 'ising'>('heisenberg');
  const [iPasses,     setIPasses]     = useState(8);
  const [isingPaused,       setIsingPaused]       = useState(false);
  const [isingFrameDisplay, setIsingFrameDisplay] = useState(0);
  const [iPhotoMode,    setIPhotoMode]    = useState(true);
  const [iRange,        setIRange]        = useState(2);
  const [iFlowDt, setIFlowDt] = useState(0.003);
  const [activeIPreset, setActiveIPreset] = useState<string | null>(null);
  const delayware = useContext(DelaywareContext);
  const dialogueTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bonusTimerRef     = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bonusSecsRef      = useRef(0);
  const bonusEarnedRef    = useRef<Set<string>>(new Set());
  const prevFormulaRef    = useRef<Formula>({ ...DEFAULT_FORMULA });
  const sessionStartRef   = useRef(Date.now());
  const sessionSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dirty flag — set true whenever a parameter changes to trigger a re-render
  const needsRenderRef = useMemo(() => createRenderSignal(preserveQuality => restartLoopRef.current(preserveQuality)), []);

  // Freeze — stops all GPU draws so the user can change settings without fighting redraws
  const frozenRef = useRef(false);
  const [frozen, setFrozen] = useState(false);
  const [freezeSecs, setFreezeSecs] = useState(0);          // elapsed seconds display while frozen
  const freezeTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const freezeAutoRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const AUTO_FREEZE_MS = 8000;                               // auto-resume after 8s
  // forceRenderRef: bypass frozen gate for explicit user warp actions
  const forceRenderRef = useRef(false);

  // The render signal wakes a single coalesced frame. Static formulas need no
  // GPU readback, convergence sampling, or polling to know when they are done.

  const toggleFreeze = () => {
    if (frozenRef.current) {
      // Already frozen — resume immediately (cancels auto-timer)
      if (freezeTickRef.current) { clearInterval(freezeTickRef.current); freezeTickRef.current = null; }
      if (freezeAutoRef.current) { clearTimeout(freezeAutoRef.current); freezeAutoRef.current = null; }
      frozenRef.current = false;
      setFrozen(false);
      setFreezeSecs(0);
      needsRenderRef.current = true;
      restartLoopRef.current();
    } else {
      // Freeze and auto-resume after AUTO_FREEZE_MS
      frozenRef.current = true;
      setFrozen(true);
      setFreezeSecs(0);
      let secs = 0;
      freezeTickRef.current = setInterval(() => { secs += 1; setFreezeSecs(secs); }, 1000);
      freezeAutoRef.current = setTimeout(() => {
        if (freezeTickRef.current) { clearInterval(freezeTickRef.current); freezeTickRef.current = null; }
        freezeAutoRef.current = null;
        frozenRef.current = false;
        setFrozen(false);
        setFreezeSecs(0);
        needsRenderRef.current = true;
        restartLoopRef.current();
      }, AUTO_FREEZE_MS);
    }
  };

  // Keep refs in sync and mark dirty on any change
  useEffect(() => { formulaRef.current = formula;  needsRenderRef.current = true; }, [formula]);
  useEffect(() => { maxIterRef.current = maxIter;  needsRenderRef.current = true; }, [maxIter]);
  useEffect(() => { gridPxRef.current = gridPx;    needsRenderRef.current = true; }, [gridPx]);
  useEffect(() => { poleCxRef.current = poleC.x; poleCyRef.current = poleC.y; needsRenderRef.current = true; }, [poleC]);
  useEffect(() => { poleStrRef.current = poleStr; needsRenderRef.current = true; }, [poleStr]);
  useEffect(() => { poleRepelRef.current = poleRepel ? 1 : 0; needsRenderRef.current = true; }, [poleRepel]);
  useEffect(() => { rotateAngleRef.current = rotateAngle; needsRenderRef.current = true; }, [rotateAngle]);
  useEffect(() => { rotateAccRef.current = rotateAcc ? 1 : 0; needsRenderRef.current = true; }, [rotateAcc]);
  useEffect(() => { spiralNRef.current = spiralN; needsRenderRef.current = true; }, [spiralN]);
  useEffect(() => { nFoldRef.current = nFold; needsRenderRef.current = true; }, [nFold]);
  useEffect(() => { angleSnapModeRef.current = angleSnapMode; needsRenderRef.current = true; }, [angleSnapMode]);
  useEffect(() => { snapStrengthRef.current  = snapStrength;  needsRenderRef.current = true; }, [snapStrength]);
  useEffect(() => { stateBlendRef.current    = stateBlend;    needsRenderRef.current = true; }, [stateBlend]);
  useEffect(() => { domainWarpRef.current    = domainWarp;    needsRenderRef.current = true; }, [domainWarp]);
  useEffect(() => { seedNoiseRef.current     = seedNoise;     needsRenderRef.current = true; }, [seedNoise]);
  useEffect(() => { escapeDitherRef.current  = escapeDither;  needsRenderRef.current = true; }, [escapeDither]);
  useEffect(() => { colorDitherRef.current   = colorDither;   needsRenderRef.current = true; }, [colorDither]);
  useEffect(() => { viewAngleRef.current = viewAngle; needsRenderRef.current = true; }, [viewAngle]);
  useEffect(() => { hueShiftRef.current = hueShift; needsRenderRef.current = true; }, [hueShift]);
  useEffect(() => { stripesRef.current = stripes;   needsRenderRef.current = true; }, [stripes]);
  useEffect(() => { gamutRef.current = gamutCompress; needsRenderRef.current = true; }, [gamutCompress]);
  useEffect(() => { oklabHueRef.current    = oklabHue;    needsRenderRef.current = true; }, [oklabHue]);
  useEffect(() => { colorWarpStrRef.current = colorWarpStr; needsRenderRef.current = true; }, [colorWarpStr]);
  useEffect(() => {
    detailRevealRef.current = detailReveal;
    // A display remedy should work while frozen and retain finalized quality.
    forceRenderRef.current = true;
    needsRenderRef.invalidate(true);
  }, [detailReveal]);
  useEffect(() => {
    const wasEnabled = spliceRef.current.enabled;
    spliceRef.current = splice;
    spliceStepsRef.current = compileSpliceSteps(splice);
    // An inactive recipe is only an editor change; it must not touch the image.
    if (wasEnabled || splice.enabled) {
      forceRenderRef.current = true;
      needsRenderRef.current = true;
    }
  }, [splice]);
  useEffect(() => { draftQualityRef.current = draftQuality; }, [draftQuality]);
  useEffect(() => { panelOpenRef.current = panelOpen; }, [panelOpen]);
  useEffect(() => { zoomInfoCosmicRef.current = zoomInfoCosmic; }, [zoomInfoCosmic]);
  useEffect(() => { paletteRef.current  = palette;  needsRenderRef.current = true; }, [palette]);
  useEffect(() => { bandFreqRef.current = bandFreq;       needsRenderRef.current = true; }, [bandFreq]);
  useEffect(() => { colorRemapRef.current = colorRemap;   needsRenderRef.current = true; }, [colorRemap]);
  useEffect(() => { winCenterRef.current = winCenter;         needsRenderRef.current = true; }, [winCenter]);
  useEffect(() => { winWidthRef.current = winWidth;           needsRenderRef.current = true; }, [winWidth]);
  useEffect(() => { targetScaleRef.current = targetScale;     needsRenderRef.current = true; }, [targetScale]);
  useEffect(() => { angleBlendRef.current = angleBlend;       needsRenderRef.current = true; }, [angleBlend]);
  useEffect(() => { extTrapBlendRef.current = extTrapBlend;   needsRenderRef.current = true; }, [extTrapBlend]);
  useEffect(() => { noiseBinRef.current = noiseBin;           needsRenderRef.current = true; }, [noiseBin]);
  useEffect(() => { noiseFadeRef.current = noiseFade;         needsRenderRef.current = true; }, [noiseFade]);
  useEffect(() => { boxFoldRRef.current = boxFoldR;  needsRenderRef.current = true; }, [boxFoldR]);
  useEffect(() => { boxFoldR2Ref.current = boxFoldR2; needsRenderRef.current = true; }, [boxFoldR2]);
  useEffect(() => { gridSnapSizeRef.current = gridSnapSize; needsRenderRef.current = true; }, [gridSnapSize]);
  useEffect(() => { powerRef.current   = power;      needsRenderRef.current = true; }, [power]);
  useEffect(() => { jacobiMRef.current = jacobiM;    needsRenderRef.current = true; }, [jacobiM]);
  useEffect(() => { minkPRef.current   = minkP;      needsRenderRef.current = true; }, [minkP]);
  useEffect(() => { jmBlendRef.current = jmBlend;    needsRenderRef.current = true; }, [jmBlend]);
  useEffect(() => { cScaleRef.current  = cScale;     needsRenderRef.current = true; }, [cScale]);
  useEffect(() => { warpActiveRef.current = warpActive; needsRenderRef.current = true; }, [warpActive]);
  useEffect(() => { warpSrcRef.current    = warpSrc;    needsRenderRef.current = true; }, [warpSrc]);
  useEffect(() => { warpStrRef.current    = warpStr;    needsRenderRef.current = true; }, [warpStr]);
  useEffect(() => { warpBlendRef.current  = warpBlend;  needsRenderRef.current = true; }, [warpBlend]);
  useEffect(() => { holoActiveRef.current = holoActive; needsRenderRef.current = true; }, [holoActive]);
  useEffect(() => { holoStrRef.current    = holoStr;    needsRenderRef.current = true; }, [holoStr]);
  useEffect(() => { phaseEchoStrRef.current = phaseEchoStr; needsRenderRef.current = true; }, [phaseEchoStr]);
  useEffect(() => { holoDecayRef.current    = holoDecay;    needsRenderRef.current = true; }, [holoDecay]);
  useEffect(() => { holoZoomRef.current     = holoZoom;     needsRenderRef.current = true; }, [holoZoom]);
  useEffect(() => { holoDriftRef.current    = holoDrift;    needsRenderRef.current = true; }, [holoDrift]);
  useEffect(() => { holoRotRef.current      = holoRot;      needsRenderRef.current = true; }, [holoRot]);
  useEffect(() => { holoChromaRef.current   = holoChroma;   needsRenderRef.current = true; }, [holoChroma]);
  useEffect(() => { holoContrastRef.current = holoContrast; needsRenderRef.current = true; }, [holoContrast]);
  useEffect(() => { localStorage.setItem('scf-helper-on', helperOn ? 'true' : 'false'); }, [helperOn]);
  useEffect(() => { holoImgBlendRef.current = holoImgBlend; needsRenderRef.current = true; }, [holoImgBlend]);
  useEffect(() => { gsActiveRef.current  = gsActive;  needsRenderRef.current = true; restartLoopRef.current(); }, [gsActive]);
  useEffect(() => { orbitTrapActiveRef.current = orbitTrapActive; needsRenderRef.current = true; }, [orbitTrapActive]);
  useEffect(() => { orbitBlendRef.current = orbitBlend; needsRenderRef.current = true; }, [orbitBlend]);
  useEffect(() => { trapActiveRef.current   = trapActive;   needsRenderRef.current = true; }, [trapActive]);
  useEffect(() => { trapTypeRef.current     = trapType;     needsRenderRef.current = true; }, [trapType]);
  useEffect(() => { trapPosXRef.current     = trapPosX;     needsRenderRef.current = true; }, [trapPosX]);
  useEffect(() => { trapPosYRef.current     = trapPosY;     needsRenderRef.current = true; }, [trapPosY]);
  useEffect(() => { trapScaleRef.current    = trapScale;    needsRenderRef.current = true; }, [trapScale]);
  useEffect(() => { trapWeightRef.current   = trapWeight;   needsRenderRef.current = true; }, [trapWeight]);
  useEffect(() => { trapPowerRef.current    = trapPower;    needsRenderRef.current = true; }, [trapPower]);
  useEffect(() => { juliaTrapCxRef.current  = juliaTrapCx;  needsRenderRef.current = true; }, [juliaTrapCx]);
  useEffect(() => { juliaTrapCyRef.current  = juliaTrapCy;  needsRenderRef.current = true; }, [juliaTrapCy]);
  useEffect(() => { tiaLoRef.current        = tiaLo;        needsRenderRef.current = true; }, [tiaLo]);
  useEffect(() => { tiaHiRef.current        = tiaHi;        needsRenderRef.current = true; }, [tiaHi]);
  useEffect(() => { tiaGammaRef.current     = tiaGamma;     needsRenderRef.current = true; }, [tiaGamma]);
  useEffect(() => { tiaBandsRef.current     = tiaBands;     needsRenderRef.current = true; }, [tiaBands]);
  useEffect(() => { paperOnRef.current      = paperOn;      needsRenderRef.current = true; }, [paperOn]);
  useEffect(() => { paperStrRef.current     = paperStr;     needsRenderRef.current = true; }, [paperStr]);
  useEffect(() => { paperScaleRef.current   = paperScale;   needsRenderRef.current = true; }, [paperScale]);
  useEffect(() => { paperWarpRef.current    = paperWarp;    needsRenderRef.current = true; }, [paperWarp]);
  useEffect(() => { bleedStrRef.current     = bleedStr;     needsRenderRef.current = true; }, [bleedStr]);
  useEffect(() => { trapSharpRef.current    = trapSharp;    needsRenderRef.current = true; }, [trapSharp]);
  useEffect(() => { trapLineWRef.current    = trapLineW;    needsRenderRef.current = true; }, [trapLineW]);
  useEffect(() => { trapLineColorRef.current = trapLineColor; needsRenderRef.current = true; }, [trapLineColor]);
  useEffect(() => { trapLineColorModeRef.current = trapLineColorMode; }, [trapLineColorMode]);
  useEffect(() => { blendModeRef.current    = blendMode;    needsRenderRef.current = true; }, [blendMode]);
  useEffect(() => { palPresetRef.current    = palPreset;    needsRenderRef.current = true; }, [palPreset]);
  // ── Map Colors sync ────────────────────────────────────────────────────────
  useEffect(() => { mapActiveRef.current      = mapActive;      needsRenderRef.current = true; }, [mapActive]);
  useEffect(() => { mapNRef.current           = mapN;           needsRenderRef.current = true; }, [mapN]);
  useEffect(() => { mapAngleWeightRef.current = mapAngleWeight; needsRenderRef.current = true; }, [mapAngleWeight]);
  useEffect(() => { mapSymRef.current         = mapSym;         needsRenderRef.current = true; }, [mapSym]);
  useEffect(() => { mapColorsRef.current      = mapColors;      needsRenderRef.current = true; }, [mapColors]);
  useEffect(() => { gsFeedRef.current    = gsFeed;    needsRenderRef.current = true; }, [gsFeed]);
  useEffect(() => { gsKillRef.current    = gsKill;    needsRenderRef.current = true; }, [gsKill]);
  useEffect(() => { gsInvertRef.current  = gsInvert;  needsRenderRef.current = true; }, [gsInvert]);
  useEffect(() => { gsOpacityRef.current    = gsOpacity;    needsRenderRef.current = true; }, [gsOpacity]);
  useEffect(() => { gsBackgroundRef.current = gsBackground; needsRenderRef.current = true; }, [gsBackground]);
  useEffect(() => { gridActiveRef.current  = gridActive;  needsRenderRef.current = true; }, [gridActive]);
  useEffect(() => { gridWiggleRef.current  = gridWiggle;  needsRenderRef.current = true; }, [gridWiggle]);
  useEffect(() => { gridScaleRef.current   = gridScale;   needsRenderRef.current = true; }, [gridScale]);
  useEffect(() => { gridDepthRef.current   = gridDepth;   needsRenderRef.current = true; }, [gridDepth]);
  useEffect(() => { gridLineWRef.current   = gridLineW;   needsRenderRef.current = true; }, [gridLineW]);
  useEffect(() => { gridOpacityRef.current = gridOpacity; needsRenderRef.current = true; }, [gridOpacity]);
  useEffect(() => { grid2ActiveRef.current  = grid2Active;  needsRenderRef.current = true; }, [grid2Active]);
  useEffect(() => { grid2WiggleRef.current  = grid2Wiggle;  needsRenderRef.current = true; }, [grid2Wiggle]);
  useEffect(() => { grid2BaseRef.current    = grid2Base;    needsRenderRef.current = true; }, [grid2Base]);
  useEffect(() => { grid2ThreshRef.current  = grid2Thresh;  needsRenderRef.current = true; }, [grid2Thresh]);
  useEffect(() => { grid2DepthRef.current   = grid2Depth;   needsRenderRef.current = true; }, [grid2Depth]);
  useEffect(() => { grid2LineWRef.current   = grid2LineW;   needsRenderRef.current = true; }, [grid2LineW]);
  useEffect(() => { grid2OpacityRef.current = grid2Opacity; needsRenderRef.current = true; }, [grid2Opacity]);
  useEffect(() => { slotA2Ref.current = slotA2;           needsRenderRef.current = true; }, [slotA2]);
  useEffect(() => { slotB2Ref.current = slotB2;           needsRenderRef.current = true; }, [slotB2]);
  useEffect(() => { formulaBlendRef.current = formulaBlend; needsRenderRef.current = true; }, [formulaBlend]);
  useEffect(() => { foldDynRef.current = foldDyn;         needsRenderRef.current = true; }, [foldDyn]);
  // ── 4D Quaternion Explorer syncs ─────────────────────────────────────────
  useEffect(() => { quatModeRef.current   = quatMode;   needsRenderRef.current = true; }, [quatMode]);
  useEffect(() => { quatSolidRef.current  = quatSolid;  needsRenderRef.current = true; }, [quatSolid]);
  useEffect(() => { quatSliceZRef.current = quatSliceZ; needsRenderRef.current = true; }, [quatSliceZ]);
  useEffect(() => { quatSliceWRef.current = quatSliceW; needsRenderRef.current = true; }, [quatSliceW]);
  useEffect(() => { quatCzRef.current     = quatCz;     needsRenderRef.current = true; }, [quatCz]);
  useEffect(() => { quatCwRef.current     = quatCw;     needsRenderRef.current = true; }, [quatCw]);
  useEffect(() => { quatDepthRef.current  = quatDepth;  needsRenderRef.current = true; }, [quatDepth]);
  useEffect(() => { autoMorphRef.current = autoMorph; needsRenderRef.current = true; }, [autoMorph]);
  useEffect(() => { zoomStepRef.current = zoomStep; }, [zoomStep]);
  useEffect(() => { playSpeedRef.current = playSpeed; }, [playSpeed]);

  // ── Panel open → draft mode; panel close → finalize ──────────────────────
  // Opening the panel enters draft mode (fast quarter-res renders) so slider
  // ── Undo / Redo ─────────────────────────────────────────────────────────────

  const buildSnapshot = useCallback((): StateSnapshot => ({
    splice: { ...spliceRef.current, steps: [...spliceRef.current.steps] },
    detailReveal: detailRevealRef.current,
    formula: { ...formulaRef.current },
    maxIter: maxIterRef.current,
    hueShift: hueShiftRef.current,
    stripes: stripesRef.current,
    palette: paletteRef.current,
    bandFreq: bandFreqRef.current,
    colorRemap: colorRemapRef.current,
    boxFoldR: boxFoldRRef.current,
    boxFoldR2: boxFoldR2Ref.current,
    gridSnapSize: gridSnapSizeRef.current,
    interiorMode:  interiorModeRef.current,
    interiorStr:   interiorStrRef.current,
    interiorScale: interiorScaleRef.current,
    gamutCompress:  gamutRef.current,
    oklabHue:       oklabHueRef.current,
    colorWarpStr:   colorWarpStrRef.current,
    power: powerRef.current,
    jacobiM: jacobiMRef.current,
    minkP:   minkPRef.current,
    jmBlend: jmBlendRef.current,
    cScale: cScaleRef.current,
    poleC: { x: poleCxRef.current, y: poleCyRef.current },
    poleStr: poleStrRef.current,
    poleRepel: poleRepelRef.current !== 0,
    rotateAngle: rotateAngleRef.current,
    rotateAcc: rotateAccRef.current !== 0,
    spiralN: spiralNRef.current,
    nFold: nFoldRef.current,
    angleSnapMode: angleSnapModeRef.current,
    snapStrength:  snapStrengthRef.current,
    stateBlend:    stateBlendRef.current,
    domainWarp:    domainWarpRef.current,
    seedNoise:     seedNoiseRef.current,
    escapeDither:  escapeDitherRef.current,
    colorDither:   colorDitherRef.current,
    viewAngle: viewAngleRef.current,
    slotA2: slotA2Ref.current,
    slotB2: slotB2Ref.current,
    formulaBlend: formulaBlendRef.current,
    foldDyn: foldDynRef.current,
    zoomStep: zoomStepRef.current,
    gridPx: gridPxRef.current,
    warpActive: warpActiveRef.current,
    warpSrc: warpSrcRef.current,
    warpStr: warpStrRef.current,
    warpBlend: warpBlendRef.current,
    holoActive: holoActiveRef.current,
    holoStr: holoStrRef.current,
    phaseEchoStr: phaseEchoStrRef.current,
    holoDecay: holoDecayRef.current,
    holoZoom: holoZoomRef.current,
    holoDrift: holoDriftRef.current,
    holoRot: holoRotRef.current,
    holoChroma: holoChromaRef.current,
    holoContrast: holoContrastRef.current,
    holoImgBlend: holoImgBlendRef.current,
    gridActive: gridActiveRef.current,
    gridWiggle: gridWiggleRef.current,
    gridScale:  gridScaleRef.current,
    gridDepth:  gridDepthRef.current,
    gridLineW:  gridLineWRef.current,
    gridOpacity: gridOpacityRef.current,
    grid2Active: grid2ActiveRef.current,
    grid2Wiggle: grid2WiggleRef.current,
    grid2Base:   grid2BaseRef.current,
    grid2Thresh: grid2ThreshRef.current,
    grid2Depth:  grid2DepthRef.current,
    grid2LineW:  grid2LineWRef.current,
    grid2Opacity: grid2OpacityRef.current,
    trapLineColor: trapLineColorRef.current,
    cx: centerRef.current.x,
    cy: centerRef.current.y,
    zoom: zoomRef.current,
  }), []);

  const applySnapshot = useCallback((snap: StateSnapshot) => {
    const restoredSplice = normalizeSplice(snap.splice, SLOT_A_OPTIONS.map(option => option.value));
    if (spliceRef.current.enabled || restoredSplice.enabled) forceRenderRef.current = true;
    spliceRef.current = restoredSplice;
    spliceStepsRef.current = compileSpliceSteps(restoredSplice);
    setSplice(restoredSplice);
    detailRevealRef.current = snap.detailReveal ?? false;
    setDetailReveal(snap.detailReveal ?? false);
    isApplyingUndoRef.current = true;
    // Set refs directly so next rAF frame picks them up immediately
    formulaRef.current = { ...snap.formula };
    maxIterRef.current = snap.maxIter;
    hueShiftRef.current = snap.hueShift;
    stripesRef.current = snap.stripes;
    paletteRef.current  = snap.palette;
    bandFreqRef.current  = snap.bandFreq;
    colorRemapRef.current = snap.colorRemap ?? 1.0;
    boxFoldRRef.current = snap.boxFoldR;
    boxFoldR2Ref.current = snap.boxFoldR2 ?? 1.0;
    gridSnapSizeRef.current = snap.gridSnapSize ?? 1.0;
    interiorModeRef.current  = snap.interiorMode  ?? 0;
    interiorStrRef.current   = snap.interiorStr   ?? 0.8;
    interiorScaleRef.current = snap.interiorScale ?? 0.5;
    gamutRef.current      = snap.gamutCompress ?? false;
    oklabHueRef.current   = snap.oklabHue      ?? false;
    colorWarpStrRef.current = snap.colorWarpStr ?? 0.0;
    powerRef.current = snap.power;
    jacobiMRef.current = snap.jacobiM ?? 0.5;
    minkPRef.current   = snap.minkP   ?? 4.0;
    jmBlendRef.current = snap.jmBlend;
    cScaleRef.current = snap.cScale;
    poleCxRef.current = snap.poleC.x; poleCyRef.current = snap.poleC.y;
    poleStrRef.current = snap.poleStr;
    poleRepelRef.current = snap.poleRepel ? 1 : 0;
    rotateAngleRef.current = snap.rotateAngle;
    rotateAccRef.current = snap.rotateAcc ? 1 : 0;
    spiralNRef.current = snap.spiralN;
    nFoldRef.current = snap.nFold ?? 6;
    angleSnapModeRef.current = snap.angleSnapMode ?? 0;
    snapStrengthRef.current  = snap.snapStrength  ?? 0.8;
    stateBlendRef.current    = snap.stateBlend    ?? 0.0;
    domainWarpRef.current    = snap.domainWarp    ?? 0.0;
    seedNoiseRef.current     = snap.seedNoise     ?? 0.0;
    escapeDitherRef.current  = snap.escapeDither  ?? 0.0;
    colorDitherRef.current   = snap.colorDither   ?? 0.0;
    viewAngleRef.current = snap.viewAngle;
    slotA2Ref.current = snap.slotA2;
    slotB2Ref.current = snap.slotB2;
    formulaBlendRef.current = snap.formulaBlend;
    foldDynRef.current = snap.foldDyn;
    zoomStepRef.current = snap.zoomStep;
    targetCenterRef.current = { x: snap.cx, y: snap.cy };
    targetZoomRef.current = snap.zoom;
    needsRenderRef.current = true;
    // Sync React state (drives UI)
    setFormula({ ...snap.formula });
    setMaxIter(snap.maxIter);
    setHueShift(snap.hueShift);
    setStripes(snap.stripes);
    setPalette(snap.palette);
    setBandFreq(snap.bandFreq);
    setColorRemap(snap.colorRemap ?? 1.0);
    setBoxFoldR(snap.boxFoldR);
    setBoxFoldR2(snap.boxFoldR2 ?? 1.0);
    setGridSnapSize(snap.gridSnapSize ?? 1.0);
    setInteriorMode(snap.interiorMode   ?? 0);
    setInteriorStr(snap.interiorStr    ?? 0.8);
    setInteriorScale(snap.interiorScale ?? 0.5);
    setGamutCompress(snap.gamutCompress ?? false);
    setOklabHue(snap.oklabHue      ?? false);
    setColorWarpStr(snap.colorWarpStr ?? 0.0);
    setPower(snap.power);
    setJacobiM(snap.jacobiM ?? 0.5);
    setMinkP(snap.minkP ?? 4.0);
    setJmBlend(snap.jmBlend);
    setCScale(snap.cScale);
    setPoleC({ x: snap.poleC.x, y: snap.poleC.y });
    setPoleStr(snap.poleStr);
    setPoleRepel(snap.poleRepel);
    setRotateAngle(snap.rotateAngle);
    setRotateAcc(snap.rotateAcc);
    setSpiralN(snap.spiralN);
    setNFold(snap.nFold ?? 6);
    setAngleSnapMode(snap.angleSnapMode ?? 0);
    setSnapStrength(snap.snapStrength   ?? 0.8);
    setStateBlend(snap.stateBlend ?? 0.0);
    setDomainWarp(snap.domainWarp ?? 0.0);
    setSeedNoise(snap.seedNoise ?? 0.0);
    setEscapeDither(snap.escapeDither ?? 0.0);
    setColorDither(snap.colorDither ?? 0.0);
    setViewAngle(snap.viewAngle);
    setSlotA2(snap.slotA2);
    setSlotB2(snap.slotB2);
    setFormulaBlend(snap.formulaBlend);
    setFoldDyn(snap.foldDyn);
    setZoomStep(snap.zoomStep);
    gridPxRef.current = snap.gridPx;          setGridPx(snap.gridPx);
    warpActiveRef.current = snap.warpActive;  setWarpActive(snap.warpActive);
    warpSrcRef.current    = snap.warpSrc;     setWarpSrc(snap.warpSrc);
    warpStrRef.current    = snap.warpStr;     setWarpStr(snap.warpStr);
    warpBlendRef.current  = snap.warpBlend;   setWarpBlend(snap.warpBlend);
    holoActiveRef.current   = snap.holoActive;   setHoloActive(snap.holoActive);
    holoStrRef.current      = snap.holoStr;      setHoloStr(snap.holoStr);
    phaseEchoStrRef.current = snap.phaseEchoStr; setPhaseEchoStr(snap.phaseEchoStr);
    holoDecayRef.current    = snap.holoDecay    ?? 0;   setHoloDecay(snap.holoDecay    ?? 0);
    holoZoomRef.current     = snap.holoZoom     ?? 1.0; setHoloZoom(snap.holoZoom     ?? 1.0);
    holoDriftRef.current    = snap.holoDrift    ?? 0;   setHoloDrift(snap.holoDrift    ?? 0);
    holoRotRef.current      = snap.holoRot      ?? 0;   setHoloRot(snap.holoRot      ?? 0);
    holoChromaRef.current   = snap.holoChroma   ?? 0;   setHoloChroma(snap.holoChroma   ?? 0);
    holoContrastRef.current = snap.holoContrast ?? 1.0; setHoloContrast(snap.holoContrast ?? 1.0);
    holoImgBlendRef.current = snap.holoImgBlend ?? 0.5; setHoloImgBlend(snap.holoImgBlend ?? 0.5);
    gridActiveRef.current   = snap.gridActive  ?? false; setGridActive(snap.gridActive   ?? false);
    gridWiggleRef.current   = snap.gridWiggle  ?? 0;     setGridWiggle(snap.gridWiggle   ?? 0);
    gridScaleRef.current    = snap.gridScale   ?? 0.25;  setGridScale(snap.gridScale     ?? 0.25);
    gridDepthRef.current    = snap.gridDepth   ?? 1;     setGridDepth(snap.gridDepth     ?? 1);
    gridLineWRef.current    = snap.gridLineW   ?? 0.05;  setGridLineW(snap.gridLineW     ?? 0.05);
    gridOpacityRef.current  = snap.gridOpacity ?? 1.0;   setGridOpacity(snap.gridOpacity ?? 1.0);
    grid2ActiveRef.current  = snap.grid2Active  ?? false; setGrid2Active(snap.grid2Active  ?? false);
    grid2WiggleRef.current  = snap.grid2Wiggle  ?? 0;     setGrid2Wiggle(snap.grid2Wiggle  ?? 0);
    grid2BaseRef.current    = snap.grid2Base    ?? 0.2;   setGrid2Base(snap.grid2Base      ?? 0.2);
    grid2ThreshRef.current  = snap.grid2Thresh  ?? 0.5;   setGrid2Thresh(snap.grid2Thresh  ?? 0.5);
    grid2DepthRef.current   = snap.grid2Depth   ?? 4;     setGrid2Depth(snap.grid2Depth    ?? 4);
    grid2LineWRef.current   = snap.grid2LineW   ?? 0.03;  setGrid2LineW(snap.grid2LineW    ?? 0.03);
    grid2OpacityRef.current = snap.grid2Opacity ?? 1.0;   setGrid2Opacity(snap.grid2Opacity ?? 1.0);
    if (snap.trapLineColor) { trapLineColorRef.current = snap.trapLineColor; setTrapLineColor(snap.trapLineColor); }
    // Clear applying flag after React flush
    setTimeout(() => { isApplyingUndoRef.current = false; }, 200);
  }, []);

  const persistUndoStack = useCallback(() => {
    try {
      localStorage.setItem('scf-undo-stack', JSON.stringify({
        expires: Date.now() + 24 * 3600 * 1000,
        stack: undoStackRef.current,
      }));
    } catch { /* storage full */ }
  }, []);

  // handleUndo: pop the pre-change baseline, push current to redo, restore baseline
  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const snap = undoStackRef.current[0];   // pre-change state to restore
    const cur  = buildSnapshot();           // current (post-change) → redo
    undoStackRef.current = undoStackRef.current.slice(1);
    redoStackRef.current = [cur, ...redoStackRef.current].slice(0, 30);
    previousSnapshotRef.current = snap;     // restored state becomes new baseline
    setUndoLen(undoStackRef.current.length);
    setRedoLen(redoStackRef.current.length);
    persistUndoStack();
    applySnapshot(snap);
  }, [buildSnapshot, applySnapshot, persistUndoStack]);

  // handleRedo: pop forward state, push current to undo, restore forward state
  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const snap = redoStackRef.current[0];   // forward state to restore
    const cur  = buildSnapshot();           // current state → back to undo
    redoStackRef.current = redoStackRef.current.slice(1);
    undoStackRef.current = [cur, ...undoStackRef.current].slice(0, 30);
    previousSnapshotRef.current = snap;     // restored state becomes new baseline
    setUndoLen(undoStackRef.current.length);
    setRedoLen(redoStackRef.current.length);
    persistUndoStack();
    applySnapshot(snap);
  }, [buildSnapshot, applySnapshot, persistUndoStack]);

  // Debounced undo push — fires 1 second after last parameter change.
  // Pushes the PRE-change baseline (previousSnapshotRef) so undo restores the
  // state before this batch of changes started.  viewAngle is excluded because
  // it is continuously driven by the rotation animation and would flood the stack.
  // undoHasMountedRef prevents a phantom push on the initial render.
  useEffect(() => {
    if (!undoHasMountedRef.current) { undoHasMountedRef.current = true; return; }
    if (isApplyingUndoRef.current) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => {
      const rawPrev = previousSnapshotRef.current;
      const cur  = buildSnapshot();
      if (rawPrev !== null) {
        // Refresh position in prev to current — handles pan-only navigation between
        // param changes (currentZoom effect only catches zoom, not pure pan)
        const prev = {
          ...rawPrev,
          cx:   centerRef.current.x,
          cy:   centerRef.current.y,
          zoom: zoomRef.current,
        };
        undoStackRef.current = [prev, ...undoStackRef.current].slice(0, 30);
        redoStackRef.current = [];
        setUndoLen(undoStackRef.current.length);
        setRedoLen(0);
        persistUndoStack();
      }
      previousSnapshotRef.current = cur;  // update baseline to post-change state
      undoTimerRef.current = null;
    }, 1000);
    return () => { if (undoTimerRef.current) clearTimeout(undoTimerRef.current); };
  }, [
    formula, maxIter, hueShift, stripes, palette, bandFreq, boxFoldR, power, detailReveal, splice,
    jmBlend, cScale, poleC, poleStr, poleRepel,
    rotateAngle, rotateAcc, spiralN,
    slotA2, slotB2, formulaBlend, foldDyn, zoomStep,
    warpActive, warpSrc, warpStr, warpBlend, gridPx,
    holoActive, holoStr, phaseEchoStr,
    buildSnapshot, persistUndoStack,
  ]);

  // When user navigates (zoom/pan), refresh the position in the undo baseline so
  // a subsequent parameter change captures the correct pre-change position.
  useEffect(() => {
    if (previousSnapshotRef.current !== null) {
      previousSnapshotRef.current = {
        ...previousSnapshotRef.current,
        cx:   centerRef.current.x,
        cy:   centerRef.current.y,
        zoom: zoomRef.current,
      };
    }
  }, [currentZoom]);

  // Load undo stack on mount — intentionally does NOT restore last view position.
  // App 36 always cold-starts at conservative defaults (zoom 1, centre out, low iter).
  // Only an explicit preset load can put you into a deep / heavy configuration.
  useEffect(() => {
    previousSnapshotRef.current = buildSnapshot();
    try {
      const raw = localStorage.getItem('scf-undo-stack');
      if (!raw) return;
      const stored = JSON.parse(raw);
      if (stored && Date.now() < stored.expires && Array.isArray(stored.stack) && stored.stack.length > 0) {
        undoStackRef.current = stored.stack.slice(0, 30);
        setUndoLen(stored.stack.length);
      }
    } catch { /* corrupt data — ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Rescue snapshot ─────────────────────────────────────────────────────────
  const captureRescueSnapshot = useCallback(() => {
    const gl     = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas) return;
    // Stash current view
    const savedC  = { ...centerRef.current };
    const savedZ  = zoomRef.current;
    const savedTC = { ...targetCenterRef.current };
    const savedTZ = targetZoomRef.current;
    // Temporarily disable holo so the home-view render is clean (no feedback
    // accumulation from the user's zoomed-in view bleeds into the thumbnail).
    const savedHolo = holoActiveRef.current;
    holoActiveRef.current = false;
    // Teleport to home view, force render
    centerRef.current       = { x: 0, y: 0 };
    zoomRef.current         = 0.35;
    targetCenterRef.current = { x: 0, y: 0 };
    targetZoomRef.current   = 0.35;
    forceRenderRef.current  = true;
    needsRenderRef.current  = true;
    // Wake the render loop so it draws the home view before we capture.
    restartLoopRef.current();
    setCapturing(true);
    // 450 ms gives even complex fractals time to complete at least one GPU frame.
    setTimeout(() => {
      // Pause loop during pixel read so no new holo frame overwrites the buffer
      renderPausedRef.current = true;
      const w = canvas.width;
      const h = canvas.height;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // Full-size canvas with Y-flip (WebGL reads bottom-to-top)
      const full = document.createElement('canvas');
      full.width = w; full.height = h;
      const fctx = full.getContext('2d')!;
      const imgData = new ImageData(new Uint8ClampedArray(px.buffer), w, h);
      fctx.putImageData(imgData, 0, 0);
      // Thumbnail 240×180, correct Y-flip
      const TW = 240, TH = 180;
      const thumb = document.createElement('canvas');
      thumb.width = TW; thumb.height = TH;
      const tctx = thumb.getContext('2d')!;
      tctx.save();
      tctx.translate(0, TH);
      tctx.scale(1, -1);
      tctx.drawImage(full, 0, 0, TW, TH);
      tctx.restore();
      setRescueUrl(thumb.toDataURL('image/jpeg', 0.85));
      setRescueOpen(true);
      setCapturing(false);
      // Restore view, re-enable holo, unpause loop
      centerRef.current       = savedC;
      zoomRef.current         = savedZ;
      targetCenterRef.current = savedTC;
      targetZoomRef.current   = savedTZ;
      holoActiveRef.current   = savedHolo;
      forceRenderRef.current  = true;
      needsRenderRef.current  = true;
      renderPausedRef.current = false;
      restartLoopRef.current();
    }, 450);
  }, []);

  // Shared rescue navigation — works for both mouse click and touch drag.
  // The snapshot is always rendered at center=(0,0), zoom=0.35, so we map
  // the normalised tap position back through that fixed reference frame.
  const navigateToRescuePoint = useCallback((normX: number, normY: number) => {
    const THUMB_ZOOM   = 0.35;
    const canvasAspect = (canvasRef.current?.width ?? 1600) / (canvasRef.current?.height ?? 1200);
    const uvX =  (normX - 0.5) * canvasAspect;
    const uvY = -(normY - 0.5);
    const cx  = uvX / THUMB_ZOOM;
    const cy  = uvY / THUMB_ZOOM;
    centerRef.current       = { x: cx, y: cy };
    zoomRef.current         = THUMB_ZOOM;
    targetCenterRef.current = { x: cx, y: cy };
    targetZoomRef.current   = THUMB_ZOOM;
    needsRenderRef.current  = true;
    restartLoopRef.current();
    setRescueCrosshair({ x: normX, y: normY });
    setCurrentCenter({ x: cx, y: cy });
  }, []);

  const handleRescueClick = useCallback((e: React.MouseEvent<HTMLImageElement>) => {
    const rect  = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width;
    const normY = (e.clientY - rect.top)  / rect.height;
    navigateToRescuePoint(normX, normY);
  }, [navigateToRescuePoint]);

  // Touch drag on the rescue thumbnail — finger drag = live pan through minimap
  const handleRescueTouchMove = useCallback((e: React.TouchEvent<HTMLImageElement>) => {
    e.stopPropagation();   // don't let the canvas pan handler steal it
    if (e.touches.length === 0) return;
    const rect  = e.currentTarget.getBoundingClientRect();
    const t     = e.touches[0];
    const normX = Math.max(0, Math.min(1, (t.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (t.clientY - rect.top)  / rect.height));
    navigateToRescuePoint(normX, normY);
  }, [navigateToRescuePoint]);

  const handleRescueTouchEnd = useCallback((e: React.TouchEvent<HTMLImageElement>) => {
    e.stopPropagation();
    if (e.changedTouches.length === 0) return;
    const rect  = e.currentTarget.getBoundingClientRect();
    const t     = e.changedTouches[0];
    const normX = Math.max(0, Math.min(1, (t.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (t.clientY - rect.top)  / rect.height));
    navigateToRescuePoint(normX, normY);
  }, [navigateToRescuePoint]);

  // ── WebGL init + render loop ────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = (canvas.getContext('webgl', { preserveDrawingBuffer: true }) ?? canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true })) as WebGLRenderingContext | null;
    if (!gl) { setWebglError('WebGL not supported in this browser.'); return; }

    // Attach context-loss handler BEFORE any shader compilation.
    const onContextLostEarly = (e: Event) => {
      e.preventDefault();
      renderSchedulerRef.current?.dispose();
      setWebglError('WebGL context lost. Tap ↺ Reload to recover.');
    };
    canvas.addEventListener('webglcontextlost', onContextLostEarly);

    gl.getExtension('OES_standard_derivatives'); // required for fwidth() in grid overlay
    glRef.current = gl;
    const prog = buildProgram(gl);
    if (!prog) { setWebglError('Shader compilation failed: ' + _lastShaderLog); return; }
    progRef.current = prog;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    // Uniform locations
    const uRes      = gl.getUniformLocation(prog, 'u_res');
    const uCenter   = gl.getUniformLocation(prog, 'u_center');
    const uZoom     = gl.getUniformLocation(prog, 'u_zoom');
    const uMaxIter  = gl.getUniformLocation(prog, 'u_max_iter');
    const uSlotA    = gl.getUniformLocation(prog, 'u_slot_a');
    const uSlotB    = gl.getUniformLocation(prog, 'u_slot_b');
    const uSlotC    = gl.getUniformLocation(prog, 'u_slot_c');
    const uSlotD    = gl.getUniformLocation(prog, 'u_slot_d');
    const uBehDist  = gl.getUniformLocation(prog, 'u_beh_dist');
    const uBehAlt   = gl.getUniformLocation(prog, 'u_beh_alt');
    const uBehFold  = gl.getUniformLocation(prog, 'u_beh_fold');
    const uBehLP    = gl.getUniformLocation(prog, 'u_beh_logpolar');
    const uBehZJ    = gl.getUniformLocation(prog, 'u_beh_zoomjump');
    const uBehEsc   = gl.getUniformLocation(prog, 'u_beh_escape');
    const uBehMN    = gl.getUniformLocation(prog, 'u_beh_manhattan');
    const uBehCH    = gl.getUniformLocation(prog, 'u_beh_chebyshev');
    const uBehPoly  = gl.getUniformLocation(prog, 'u_beh_polygon');
    const uPolySides= gl.getUniformLocation(prog, 'u_poly_sides');
    const uMnWarp   = gl.getUniformLocation(prog, 'u_mn_warp');
    const uChWarp   = gl.getUniformLocation(prog, 'u_ch_warp');
    const uMode     = gl.getUniformLocation(prog, 'u_mode');
    const uJuliaC   = gl.getUniformLocation(prog, 'u_julia_c');
    const uGridPx   = gl.getUniformLocation(prog, 'u_grid_px');
    const uPole     = gl.getUniformLocation(prog, 'u_pole');
    const uPoleStr  = gl.getUniformLocation(prog, 'u_pole_str');
    const uPoleRepel= gl.getUniformLocation(prog, 'u_pole_repel');
    const uRotateA  = gl.getUniformLocation(prog, 'u_rotate_a');
    const uRotateAcc= gl.getUniformLocation(prog, 'u_rotate_acc');
    const uSpiralN  = gl.getUniformLocation(prog, 'u_spiral_n');
    const uNFold         = gl.getUniformLocation(prog, 'u_nfold');
    const uAngleSnapMode = gl.getUniformLocation(prog, 'u_angle_snap_mode');
    const uSnapStrength  = gl.getUniformLocation(prog, 'u_snap_strength');
    const uZoomLvl  = gl.getUniformLocation(prog, 'u_zoom_level');
    const uHueShift  = gl.getUniformLocation(prog, 'u_hue_shift');
    const uGamut     = gl.getUniformLocation(prog, 'u_gamut_compress');
    const uStripe    = gl.getUniformLocation(prog, 'u_stripe');
    const uPhiStripe    = gl.getUniformLocation(prog, 'u_phi_stripe');
    const uOklabHue     = gl.getUniformLocation(prog, 'u_oklab_hue');
    const uColorWarpStr = gl.getUniformLocation(prog, 'u_color_warp_str');
    const uDetailReveal = gl.getUniformLocation(prog, 'u_detail_reveal');
    const uSpliceActive = gl.getUniformLocation(prog, 'u_splice_active');
    const uSpliceLength = gl.getUniformLocation(prog, 'u_splice_length');
    const uSpliceSteps = gl.getUniformLocation(prog, 'u_splice_steps[0]');
    const uPalette   = gl.getUniformLocation(prog, 'u_palette');
    const uBandFreq    = gl.getUniformLocation(prog, 'u_band_freq');
    const uColorRemap  = gl.getUniformLocation(prog, 'u_color_remap');
    const uWinCenter    = gl.getUniformLocation(prog, 'u_win_center');
    const uWinWidth     = gl.getUniformLocation(prog, 'u_win_width');
    const uTargetScale  = gl.getUniformLocation(prog, 'u_target_scale');
    const uAngleBlend   = gl.getUniformLocation(prog, 'u_angle_blend');
    const uExtTrapBlend = gl.getUniformLocation(prog, 'u_ext_trap_blend');
    const uNoiseBin     = gl.getUniformLocation(prog, 'u_noise_bin');
    const uNoiseFade    = gl.getUniformLocation(prog, 'u_noise_fade');
    const uBoxFoldR  = gl.getUniformLocation(prog, 'u_box_fold_r');
    const uGridSnapSize = gl.getUniformLocation(prog, 'u_grid_snap_size');
    const uSlotC2    = gl.getUniformLocation(prog, 'u_slot_c2');
    const uBoxFoldR2 = gl.getUniformLocation(prog, 'u_box_fold_r2');
    const uPower     = gl.getUniformLocation(prog, 'u_power');
    const uJacobiM   = gl.getUniformLocation(prog, 'u_jacobi_m');
    const uMinkP     = gl.getUniformLocation(prog, 'u_mink_p');
    const uJmBlend    = gl.getUniformLocation(prog, 'u_jm_blend');
    const uStateBlend   = gl.getUniformLocation(prog, 'u_state_blend');
    const uDomainWarp   = gl.getUniformLocation(prog, 'u_domain_warp');
    const uSeedNoise    = gl.getUniformLocation(prog, 'u_seed_noise');
    const uEscapeDither = gl.getUniformLocation(prog, 'u_escape_dither');
    const uColorDither  = gl.getUniformLocation(prog, 'u_color_dither');
    const uCScale    = gl.getUniformLocation(prog, 'u_c_scale');
    const uViewAngle = gl.getUniformLocation(prog, 'u_view_angle');
    const uSlotA2    = gl.getUniformLocation(prog, 'u_slot_a2');
    const uSlotB2    = gl.getUniformLocation(prog, 'u_slot_b2');
    const uFormBlend = gl.getUniformLocation(prog, 'u_formula_blend');
    const uFoldDyn   = gl.getUniformLocation(prog, 'u_fold_dyn');
    const uWarpActive= gl.getUniformLocation(prog, 'u_warp_active');
    const uWarpStr   = gl.getUniformLocation(prog, 'u_warp_str');
    const uWarpBlend = gl.getUniformLocation(prog, 'u_warp_blend');
    const uImageTex  = gl.getUniformLocation(prog, 'u_image_tex');
    const uDispTex   = gl.getUniformLocation(prog, 'u_disp_tex');
    const uWarpSrc      = gl.getUniformLocation(prog, 'u_warp_src');
    const uInteriorMode  = gl.getUniformLocation(prog, 'u_interior_mode');
    const uInteriorStr   = gl.getUniformLocation(prog, 'u_interior_str');
    const uInteriorScale = gl.getUniformLocation(prog, 'u_interior_scale');
    // Pin samplers to their texture units once at init — never needs to change.
    gl.uniform1i(uImageTex, 0);  // target image  → TEXTURE0
    gl.uniform1i(uDispTex,  1);  // disp map image → TEXTURE1

    // ── Holographic ping-pong setup ──────────────────────────────────────────
    const blitProg = buildBlitProgram(gl);
    blitProgRef.current = blitProg;
    let uBlitTex:      WebGLUniformLocation | null = null;
    let uBlitDetailReveal: WebGLUniformLocation | null = null;
    let uUvdActive:    WebGLUniformLocation | null = null;
    let uUvdStr:       WebGLUniformLocation | null = null;
    let uUvdTrapType:  WebGLUniformLocation | null = null;
    let uUvdTrapPos:   WebGLUniformLocation | null = null;
    let uUvdTrapScale: WebGLUniformLocation | null = null;
    let uUvdTrapPower: WebGLUniformLocation | null = null;
    let uUvdCenter:    WebGLUniformLocation | null = null;
    let uUvdZoom:      WebGLUniformLocation | null = null;
    let uUvdRes:       WebGLUniformLocation | null = null;
    let uPcActive:     WebGLUniformLocation | null = null;
    let uPcDebug:      WebGLUniformLocation | null = null;
    let uPcLocalGrad:  WebGLUniformLocation | null = null;
    let uPcBorderGate:    WebGLUniformLocation | null = null;
    let uPcReflectAngle:  WebGLUniformLocation | null = null;
    let uPcMagnitude:  WebGLUniformLocation | null = null;
    let uPcCoarseness: WebGLUniformLocation | null = null;
    let uPcFine:       WebGLUniformLocation | null = null;
    let uPcNoiseThresh:WebGLUniformLocation | null = null;
    let uPcFlatThresh: WebGLUniformLocation | null = null;
    let uPcFlatStr:    WebGLUniformLocation | null = null;
    let uPcBlend:      WebGLUniformLocation | null = null;
    let uPcDpr:        WebGLUniformLocation | null = null;
    let uPcRes:        WebGLUniformLocation | null = null;
    if (blitProg) {
      gl.useProgram(blitProg);
      const blitPosLoc = gl.getAttribLocation(blitProg, 'a_pos');
      gl.enableVertexAttribArray(blitPosLoc);
      gl.vertexAttribPointer(blitPosLoc, 2, gl.FLOAT, false, 0, 0);
      uBlitTex     = gl.getUniformLocation(blitProg, 'u_blit_tex');
      uBlitDetailReveal = gl.getUniformLocation(blitProg, 'u_detail_reveal');
      gl.uniform1i(uBlitTex, 0);  // TEXTURE0 for blit pass
      uUvdActive   = gl.getUniformLocation(blitProg, 'u_uvd_active');
      uUvdStr      = gl.getUniformLocation(blitProg, 'u_uvd_str');
      uUvdTrapType = gl.getUniformLocation(blitProg, 'u_uvd_trap_type');
      uUvdTrapPos  = gl.getUniformLocation(blitProg, 'u_uvd_trap_pos');
      uUvdTrapScale= gl.getUniformLocation(blitProg, 'u_uvd_trap_scale');
      uUvdTrapPower= gl.getUniformLocation(blitProg, 'u_uvd_trap_power');
      uUvdCenter   = gl.getUniformLocation(blitProg, 'u_uvd_center');
      uUvdZoom     = gl.getUniformLocation(blitProg, 'u_uvd_zoom');
      uUvdRes      = gl.getUniformLocation(blitProg, 'u_uvd_res');
      uPcActive      = gl.getUniformLocation(blitProg, 'u_pc_active');
      uPcMagnitude   = gl.getUniformLocation(blitProg, 'u_pc_magnitude');
      uPcCoarseness  = gl.getUniformLocation(blitProg, 'u_pc_coarseness');
      uPcFine        = gl.getUniformLocation(blitProg, 'u_pc_fine');
      uPcNoiseThresh = gl.getUniformLocation(blitProg, 'u_pc_noise_thresh');
      uPcFlatThresh  = gl.getUniformLocation(blitProg, 'u_pc_flat_thresh');
      uPcFlatStr     = gl.getUniformLocation(blitProg, 'u_pc_flat_str');
      uPcBlend       = gl.getUniformLocation(blitProg, 'u_pc_blend');
      uPcDpr         = gl.getUniformLocation(blitProg, 'u_pc_dpr');
      uPcRes         = gl.getUniformLocation(blitProg, 'u_pc_res');
      uPcDebug       = gl.getUniformLocation(blitProg, 'u_pc_debug');
      uPcLocalGrad   = gl.getUniformLocation(blitProg, 'u_pc_local_grad');
      uPcBorderGate   = gl.getUniformLocation(blitProg, 'u_pc_border_gate');
      uPcReflectAngle = gl.getUniformLocation(blitProg, 'u_pc_reflect_angle');
      gl.useProgram(prog);
    }
    const uHoloActive   = gl.getUniformLocation(prog, 'u_holo_active');
    const uHoloStr      = gl.getUniformLocation(prog, 'u_holo_str');
    const uPhaseEchoStr = gl.getUniformLocation(prog, 'u_phase_echo_str');
    const uHoloTex      = gl.getUniformLocation(prog, 'u_holo_tex');
    gl.uniform1i(uHoloTex, 2);  // previous-frame texture → TEXTURE2
    const uHoloDecay    = gl.getUniformLocation(prog, 'u_holo_decay');
    const uHoloZoom     = gl.getUniformLocation(prog, 'u_holo_zoom');
    const uHoloDrift    = gl.getUniformLocation(prog, 'u_holo_drift');
    const uHoloRot      = gl.getUniformLocation(prog, 'u_holo_rot');
    const uHoloChroma   = gl.getUniformLocation(prog, 'u_holo_chroma');
    const uHoloContrast = gl.getUniformLocation(prog, 'u_holo_contrast');
    const uTime         = gl.getUniformLocation(prog, 'u_time');
    const uImgTex       = gl.getUniformLocation(prog, 'u_img_tex');
    const uImgBlend     = gl.getUniformLocation(prog, 'u_img_blend');
    const uImgActive    = gl.getUniformLocation(prog, 'u_img_active');
    gl.uniform1i(uImgTex, 3);   // holo source image → TEXTURE3

    // ── Gray-Scott / Turing shader programs ──────────────────────────────────
    const buildGsProg = (fragSrc: string) => {
      const vs = compileShader(gl, gl.VERTEX_SHADER,   BLIT_VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
      if (!vs || !fs) return null;
      const p = gl.createProgram()!;
      gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('GS link error:', gl.getProgramInfoLog(p)); return null;
      }
      gl.deleteShader(vs); gl.deleteShader(fs);
      gl.useProgram(p);
      const posLoc = gl.getAttribLocation(p, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.useProgram(prog);
      return p;
    };
    const gsSimProg       = buildGsProg(GS_SIM_FRAG);
    const gsDisplayProg   = buildGsProg(GS_DISPLAY_FRAG);
    const gsInitNoiseProg = buildGsProg(GS_INIT_NOISE_FRAG);
    const gsInitImgProg   = buildGsProg(GS_INIT_IMAGE_FRAG);
    gsSimProgRef.current       = gsSimProg;
    gsDisplayProgRef.current   = gsDisplayProg;
    gsInitNoiseProgRef.current = gsInitNoiseProg;
    gsInitImgProgRef.current   = gsInitImgProg;

    // Cache GS simulation uniform locations
    let uGsSim_res:  WebGLUniformLocation | null = null;
    let uGsSim_feed: WebGLUniformLocation | null = null;
    let uGsSim_kill: WebGLUniformLocation | null = null;
    let uGsSim_du:   WebGLUniformLocation | null = null;
    let uGsSim_dv:   WebGLUniformLocation | null = null;
    if (gsSimProg) {
      gl.useProgram(gsSimProg);
      gl.uniform1i(gl.getUniformLocation(gsSimProg, 'u_state'), 0);
      uGsSim_res  = gl.getUniformLocation(gsSimProg, 'u_res');
      uGsSim_feed = gl.getUniformLocation(gsSimProg, 'u_feed');
      uGsSim_kill = gl.getUniformLocation(gsSimProg, 'u_kill');
      uGsSim_du   = gl.getUniformLocation(gsSimProg, 'u_du');
      uGsSim_dv   = gl.getUniformLocation(gsSimProg, 'u_dv');
      gl.useProgram(prog);
    }
    // Cache GS display uniform locations
    let uGsDisplay_palette: WebGLUniformLocation | null = null;
    let uGsDisplay_hue:     WebGLUniformLocation | null = null;
    let uGsDisplay_invert:  WebGLUniformLocation | null = null;
    let uGsDisplay_opacity: WebGLUniformLocation | null = null;
    let uGsDisplay_detailReveal: WebGLUniformLocation | null = null;
    if (gsDisplayProg) {
      gl.useProgram(gsDisplayProg);
      gl.uniform1i(gl.getUniformLocation(gsDisplayProg, 'u_state'), 0);
      uGsDisplay_palette = gl.getUniformLocation(gsDisplayProg, 'u_palette');
      uGsDisplay_hue     = gl.getUniformLocation(gsDisplayProg, 'u_hue_shift');
      uGsDisplay_invert  = gl.getUniformLocation(gsDisplayProg, 'u_invert');
      uGsDisplay_opacity = gl.getUniformLocation(gsDisplayProg, 'u_opacity');
      uGsDisplay_detailReveal = gl.getUniformLocation(gsDisplayProg, 'u_detail_reveal');
      gl.useProgram(prog);
    }

    // GS seed function: create FBOs at canvas size and seed state
    const seedGS = (fromImage: boolean) => {
      const w = canvas.width, h = canvas.height;
      if (gsReadFboRef.current)  { gl.deleteFramebuffer(gsReadFboRef.current.fbo);  gl.deleteTexture(gsReadFboRef.current.tex); }
      if (gsWriteFboRef.current) { gl.deleteFramebuffer(gsWriteFboRef.current.fbo); gl.deleteTexture(gsWriteFboRef.current.tex); }
      gsReadFboRef.current  = makeFbo(gl, w, h);
      gsWriteFboRef.current = makeFbo(gl, w, h);
      gsSimWRef.current = w; gsSimHRef.current = h;
      const initProg = (fromImage && holoImgTexRef.current && gsInitImgProg)
        ? gsInitImgProg : gsInitNoiseProg;
      if (!initProg) return;
      gl.useProgram(initProg);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gsReadFboRef.current.fbo);
      gl.viewport(0, 0, w, h);
      if (fromImage && holoImgTexRef.current) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, holoImgTexRef.current);
        gl.uniform1i(gl.getUniformLocation(initProg, 'u_image'), 0);
      } else {
        gl.uniform1f(gl.getUniformLocation(initProg, 'u_seed'), Math.random());
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(prog);
      needsRenderRef.current = true;
      restartLoopRef.current();
    };
    gsSeedFnRef.current = seedGS;

    const uGridActive  = gl.getUniformLocation(prog, 'u_grid_active');
    const uGridWiggle  = gl.getUniformLocation(prog, 'u_grid_wiggle');
    const uGridScale   = gl.getUniformLocation(prog, 'u_grid_scale');
    const uGridDepth   = gl.getUniformLocation(prog, 'u_grid_depth');
    const uGridLineW   = gl.getUniformLocation(prog, 'u_grid_line_w');
    const uGridOpacity  = gl.getUniformLocation(prog, 'u_grid_opacity');
    const uGrid2Active  = gl.getUniformLocation(prog, 'u_grid2_active');
    const uGrid2Wiggle  = gl.getUniformLocation(prog, 'u_grid2_wiggle');
    const uGrid2Base    = gl.getUniformLocation(prog, 'u_grid2_base');
    const uGrid2Thresh  = gl.getUniformLocation(prog, 'u_grid2_thresh');
    const uGrid2Depth   = gl.getUniformLocation(prog, 'u_grid2_depth');
    const uGrid2LineW   = gl.getUniformLocation(prog, 'u_grid2_line_w');
    const uGrid2Opacity = gl.getUniformLocation(prog, 'u_grid2_opacity');
    const uPerturb      = gl.getUniformLocation(prog, 'u_perturb');
    const uLambda       = gl.getUniformLocation(prog, 'u_lambda');
    const uPerturbPow   = gl.getUniformLocation(prog, 'u_perturb_power');
    const uBiomorph     = gl.getUniformLocation(prog, 'u_biomorph');
    const uBiomorphMode = gl.getUniformLocation(prog, 'u_biomorph_mode');
    const uBranchRoot   = gl.getUniformLocation(prog, 'u_branch_root');
    const uBranchR      = gl.getUniformLocation(prog, 'u_branch_r');
    // ── Super Orbit Trap / TIA uniform locations ───────────────────────────
    const uTrapType     = gl.getUniformLocation(prog, 'u_trap_type');
    const uTrapPos      = gl.getUniformLocation(prog, 'u_trap_pos');
    const uTrapScale    = gl.getUniformLocation(prog, 'u_trap_scale');
    const uTrapWeight   = gl.getUniformLocation(prog, 'u_trap_weight');
    const uTiaActive    = gl.getUniformLocation(prog, 'u_tia_active');
    const uTiaFreq      = gl.getUniformLocation(prog, 'u_tia_freq');
    const uPaperStr     = gl.getUniformLocation(prog, 'u_paper_str');
    const uPaperScale   = gl.getUniformLocation(prog, 'u_paper_scale');
    const uPhotoMode    = gl.getUniformLocation(prog, 'u_photo_mode');
    const uOrbitBlend   = gl.getUniformLocation(prog, 'u_orbit_blend');
    const uPalA         = gl.getUniformLocation(prog, 'u_pal_a');
    const uPalB         = gl.getUniformLocation(prog, 'u_pal_b');
    const uPalC         = gl.getUniformLocation(prog, 'u_pal_c');
    const uPalD         = gl.getUniformLocation(prog, 'u_pal_d');
    const uPhotoTex     = gl.getUniformLocation(prog, 'u_photo_tex');
    // ── Phase 2 orbit controls ────────────────────────────────────────────
    const uTrapActive    = gl.getUniformLocation(prog, 'u_trap_active');
    const uTrapPower     = gl.getUniformLocation(prog, 'u_trap_power');
    const uJuliaTrapC    = gl.getUniformLocation(prog, 'u_julia_trap_c');
    const uTiaLo         = gl.getUniformLocation(prog, 'u_tia_lo');
    const uTiaHi         = gl.getUniformLocation(prog, 'u_tia_hi');
    const uTiaGamma      = gl.getUniformLocation(prog, 'u_tia_gamma');
    const uTiaBands      = gl.getUniformLocation(prog, 'u_tia_bands');
    const uPaperWarp     = gl.getUniformLocation(prog, 'u_paper_warp');
    const uBleedStr      = gl.getUniformLocation(prog, 'u_bleed_str');
    const uTrapSharp     = gl.getUniformLocation(prog, 'u_trap_sharp');
    const uTrapLineW     = gl.getUniformLocation(prog, 'u_trap_line_w');
    const uTrapLineRgb   = gl.getUniformLocation(prog, 'u_trap_line_rgb');
    const uBlendMode     = gl.getUniformLocation(prog, 'u_blend_mode');
    // ── Map Colors uniform locations ─────────────────────────────────────
    const uMapActive     = gl.getUniformLocation(prog, 'u_map_active');
    const uMapN          = gl.getUniformLocation(prog, 'u_map_n');
    const uMapAngleWt    = gl.getUniformLocation(prog, 'u_map_angle_weight');
    const uMapSym        = gl.getUniformLocation(prog, 'u_map_sym');
    const uMC = Array.from({length:11}, (_,i) => gl.getUniformLocation(prog, `u_mc${i}`));
    // ── New: additive knee + bake-in uniforms ─────────────────────────────
    const uAdditiveKnee = gl.getUniformLocation(prog, 'u_additive_knee');
    const uBakeActive   = gl.getUniformLocation(prog, 'u_bake_active');
    const uBakeStr      = gl.getUniformLocation(prog, 'u_bake_str');
    // ── 4D Quaternion Explorer uniform locations ──────────────────────────
    const uQuatMode   = gl.getUniformLocation(prog, 'u_quat_mode');
    const uQuatSolid  = gl.getUniformLocation(prog, 'u_quat_solid');
    const uQuatSliceZ = gl.getUniformLocation(prog, 'u_quat_slice_z');
    const uQuatSliceW = gl.getUniformLocation(prog, 'u_quat_slice_w');
    const uQuatCz     = gl.getUniformLocation(prog, 'u_quat_cz');
    const uQuatCw     = gl.getUniformLocation(prog, 'u_quat_cw');
    const uQuatDepth  = gl.getUniformLocation(prog, 'u_quat_depth');
    // Pin u_photo_tex to TEXTURE4 once
    gl.useProgram(prog);
    gl.uniform1i(uPhotoTex, 4);

    // ── ISING · HEISENBERG — capture posLoc + quad buffer for Ising programs ──
    // Ising programs are compiled on first activation (see isingActive useEffect).
    // We only capture these two values here so the useEffect can reach them.
    isingPosLocRef.current  = posLoc;
    isingQuadBufRef.current = buf;

    const resizeAt = (scale: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.floor(window.innerWidth * dpr * scale));
      const height = Math.max(1, Math.floor(window.innerHeight * dpr * scale));
      const changed = canvas.width !== width || canvas.height !== height;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      canvas.style.imageRendering = scale < 1 ? 'pixelated' : '';
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (scale >= 1 && (readFboRef.current?.w !== width || readFboRef.current?.h !== height ||
                         writeFboRef.current?.w !== width || writeFboRef.current?.h !== height)) {
        // Allocate only when the full-resolution dimensions actually change.
        // Draft/Finalize cycles reuse textures (important for iOS/Metal).
        if (readFboRef.current)  { gl.deleteFramebuffer(readFboRef.current.fbo);  gl.deleteTexture(readFboRef.current.tex); }
        if (writeFboRef.current) { gl.deleteFramebuffer(writeFboRef.current.fbo); gl.deleteTexture(writeFboRef.current.tex); }
        readFboRef.current  = makeFbo(gl, canvas.width, canvas.height);
        writeFboRef.current = makeFbo(gl, canvas.width, canvas.height);
      } else if (scale >= 1 && changed) {
        // Match the former fresh-buffer feedback state without reallocating.
        for (const target of [readFboRef.current, writeFboRef.current]) {
          if (!target) continue;
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      needsRenderRef.invalidate(true);
    };
    resizeCanvasRef.current = resizeAt;
    const resize = () => {
      // If the panel is open (draft mode), keep the canvas at draft scale so
      // an iOS viewport shift (address bar, safe-area inset change) doesn't
      // silently exit draft and kick off a slow full-res render mid-interaction.
      if (isDraftRef.current) {
        resizeAt(draftQualityRef.current);
      } else {
        resizeAt(1);
        isDraftRef.current = false;
        setIsDraft(false);
      }
    };
    window.addEventListener('resize', resize);
    resize();

    let prevTime = performance.now();

    const loop = (now: number) => {
      // ── Save-op pause ─────────────────────────────────────────────────────
      // Set renderPausedRef=true before gl.readPixels() in save functions so the
      // holo loop doesn't write new frames during the GPU pixel read.
      // Saves explicitly resume this short scheduling pause after pixel capture.
      if (renderPausedRef.current) {
        renderSchedulerRef.current?.request();
        return;
      }
      if (frozenRef.current && !forceRenderRef.current) return;
      if (pendingFinalizeRef.current) {
        // Defer GPU work until after the touch handler has acknowledged the tap.
        pendingFinalizeRef.current = false;
        resizeCanvasRef.current(1);
      }
      const dt = Math.min((now - prevTime) * 0.001, 0.1);
      prevTime = now;
      elapsedTimeRef.current += dt;
      const f = formulaRef.current;

      // Playback advance (always marks dirty)
      if (playbackRef.current) {
        const journey = journeyRef.current;
        const len = journey.length;
        playProgressRef.current += playSpeedRef.current * dt;
        if (playProgressRef.current >= len - 1) {
          playProgressRef.current = len - 1;
          playbackRef.current = false;
          setIsPlaying(false);
        }
        const idx = Math.min(Math.floor(playProgressRef.current), len - 2);
        const t   = playProgressRef.current - idx;
        const a   = journey[idx];
        const b   = journey[idx + 1];
        const ease = t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2,2)/2;
        targetCenterRef.current = { x: lerp(a.cx, b.cx, ease), y: lerp(a.cy, b.cy, ease) };
        targetZoomRef.current   = Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), ease));
        viewAngleRef.current    = lerp(a.viewAngle ?? 0, b.viewAngle ?? 0, ease);
        needsRenderRef.current  = true;
      }

      // Smooth lerp toward target
      const smoothK = 0.12;
      const prevZoom = zoomRef.current;
      const prevCx   = centerRef.current.x;
      const prevCy   = centerRef.current.y;

      zoomRef.current     = lerp(zoomRef.current,     targetZoomRef.current,   smoothK);
      centerRef.current.x = lerp(centerRef.current.x, targetCenterRef.current.x, smoothK);
      centerRef.current.y = lerp(centerRef.current.y, targetCenterRef.current.y, smoothK);

      // Snap when within 0.1% — prevents endless tiny re-renders at high zoom
      const relZoomDiff = Math.abs(zoomRef.current / targetZoomRef.current - 1);
      const pixelDrift  = Math.hypot(
        centerRef.current.x - targetCenterRef.current.x,
        centerRef.current.y - targetCenterRef.current.y
      ) * zoomRef.current;
      if (relZoomDiff < 0.001 && pixelDrift < 0.0005) {
        zoomRef.current     = targetZoomRef.current;
        centerRef.current.x = targetCenterRef.current.x;
        centerRef.current.y = targetCenterRef.current.y;
      }

      // Mark dirty if view actually moved
      if (zoomRef.current !== prevZoom || centerRef.current.x !== prevCx || centerRef.current.y !== prevCy) {
        needsRenderRef.current = true;
      }

      // Update zoom info display via direct DOM write — no React re-render overhead
      if (zoomInfoMathRef.current && zoomInfoLabelRef.current) {
        const ratio = zoomRef.current / ZOOM_ORIGIN_VAL;
        const info  = getZoomInfo(ratio, zoomInfoCosmicRef.current);
        zoomInfoMathRef.current.textContent  = info.math;
        zoomInfoLabelRef.current.textContent = info.label;
        // Interpolate text colour: white at low zoom → dark brown at precision limit
        const t  = Math.min(1, Math.log10(Math.max(1, ratio)) / 7.3);
        const rv = Math.round(255 - t * 220);
        const gv = Math.round(255 - t * 245);
        const bv = Math.round(255 - t * 255);
        const col = `rgb(${rv},${gv},${bv})`;
        zoomInfoMathRef.current.style.color  = col;
        zoomInfoLabelRef.current.style.color = col;
        zoomInfoLabelRef.current.style.opacity = info.greyed ? '0.55' : '1';
      }

      // Hold-to-rotate: apply rotation direction from overlay buttons each frame
      if (rotateDirectionRef.current !== 0) {
        viewAngleRef.current += rotateDirectionRef.current * 0.015;
        needsRenderRef.current = true;
      }

      // Auto-morph: sweep formulaBlend 0→1→0 at ~0.25 Hz (4-second full cycle)
      if (autoMorphRef.current) {
        const morphPhase = (now / 1000 * 0.25) % 2.0;
        formulaBlendRef.current = morphPhase < 1.0 ? morphPhase : 2.0 - morphPhase;
        needsRenderRef.current = true;
        if (now - lastMorphSyncRef.current > 100) {
          setFormulaBlend(formulaBlendRef.current);
          lastMorphSyncRef.current = now;
        }
      }

      if (now - lastZoomSyncRef.current > 100) {
        lastZoomSyncRef.current = now;
        setCurrentZoom(zoomRef.current);
      }

      // ── Skip draw if nothing changed or frozen ────────────────────────────
      const forceThisFrame = forceRenderRef.current;
      forceRenderRef.current = false;
      if (!needsRenderRef.current && !forceThisFrame) return;
      needsRenderRef.current = false;
      // ── Debounced session autosave (2 s after last change) ────────────────
      if (sessionSaveTimerRef.current) clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = setTimeout(() => {
        try { localStorage.setItem('scf-session', JSON.stringify({ expires: Date.now() + 7*24*3600*1000, snap: buildSnapshot() })); } catch { /* storage full */ }
      }, 2000);

      const adaptIter = maxIterRef.current;

      // Upload uniforms and draw
      gl.uniform2f(uRes,    canvas.width, canvas.height);
      gl.uniform2f(uCenter, centerRef.current.x, centerRef.current.y);
      gl.uniform1f(uZoom,   zoomRef.current);
      gl.uniform1i(uMaxIter, adaptIter);
      gl.uniform1i(uSlotA,  f.slotA);
      gl.uniform1i(uSlotB,  f.slotB);
      gl.uniform1i(uSlotC,  f.slotC);
      gl.uniform1i(uSlotC2, f.slotC2 ?? 0);
      gl.uniform1i(uSlotD,  f.slotD ?? 0);
      gl.uniform1f(uBehDist, f.behDist  ? 1.0 : 0.0);
      gl.uniform1f(uBehAlt,  f.behAlt   ? 1.0 : 0.0);
      gl.uniform1f(uSpliceActive, spliceRef.current.enabled ? 1 : 0);
      if (spliceRef.current.enabled) {
        gl.uniform1i(uSpliceLength, spliceRef.current.steps.length);
        gl.uniform1iv(uSpliceSteps, spliceStepsRef.current);
      }
      gl.uniform1f(uBehFold, f.behFold  ? 1.0 : 0.0);
      gl.uniform1f(uBehLP,   f.behLogPolar ? 1.0 : 0.0);
      gl.uniform1f(uBehZJ,   f.behZoomJump ? 1.0 : 0.0);
      gl.uniform1f(uBehEsc,  f.behEscape ? 1.0 : 0.0);
      gl.uniform1f(uBehMN,   f.behManhattan ? (f.manhattanBlend ?? 0.5) : 0.0);
      gl.uniform1f(uBehCH,   f.behChebyshev ? (f.chebyshevBlend ?? 0.5) : 0.0);
      gl.uniform1f(uBehPoly, f.behPolygon   ? (f.polygonBlend   ?? 0.5) : 0.0);
      gl.uniform1f(uPolySides, Math.max(3, f.polygonSides ?? 6));
      gl.uniform1f(uMnWarp,  f.behManhattan ? (f.manhattanWarp ?? 0) : 0.0);
      gl.uniform1f(uChWarp,  f.behChebyshev ? (f.chebyshevWarp ?? 0) : 0.0);
      gl.uniform1i(uMode,    f.mode === 'julia' ? 1 : f.mode === 'custom' ? 2 : 0);
      gl.uniform2f(uJuliaC,  f.juliaCx, f.juliaCy);
      gl.uniform1f(uGridPx,  gridPxRef.current);
      gl.uniform2f(uPole,    poleCxRef.current, poleCyRef.current);
      gl.uniform1f(uPoleStr, poleStrRef.current);
      gl.uniform1i(uPoleRepel, poleRepelRef.current);
      gl.uniform1f(uRotateA, rotateAngleRef.current);
      gl.uniform1i(uRotateAcc, rotateAccRef.current);
      gl.uniform1i(uSpiralN,   spiralNRef.current);
      gl.uniform1i(uNFold,         nFoldRef.current);
      gl.uniform1i(uAngleSnapMode, angleSnapModeRef.current);
      gl.uniform1f(uSnapStrength,  snapStrengthRef.current);
      gl.uniform1f(uZoomLvl, zoomRef.current);
      gl.uniform1f(uHueShift,  hueShiftRef.current);
      gl.uniform1f(uGamut,      gamutRef.current ? 1.0 : 0.0);
      gl.uniform1f(uStripe,     stripesRef.current   ? 1.0 : 0.0);
      gl.uniform1f(uPhiStripe,  phiStripeRef.current ? 1.0 : 0.0);
      gl.uniform1f(uOklabHue,   oklabHueRef.current    ? 1.0 : 0.0);
      gl.uniform1f(uColorWarpStr, colorWarpStrRef.current);
      gl.uniform1i(uPalette,   paletteRef.current);
      gl.uniform1f(uBandFreq,    bandFreqRef.current);
      gl.uniform1f(uColorRemap,  colorRemapRef.current);
      gl.uniform1f(uWinCenter,    winCenterRef.current);
      gl.uniform1f(uWinWidth,     winWidthRef.current);
      gl.uniform1f(uTargetScale,  targetScaleRef.current);
      gl.uniform1f(uAngleBlend,   angleBlendRef.current);
      gl.uniform1f(uExtTrapBlend, extTrapBlendRef.current);
      gl.uniform1f(uNoiseBin,     noiseBinRef.current);
      gl.uniform1f(uNoiseFade,    noiseFadeRef.current);
      gl.uniform1f(uBoxFoldR,  boxFoldRRef.current);
      gl.uniform1f(uGridSnapSize, gridSnapSizeRef.current);
      gl.uniform1f(uBoxFoldR2, boxFoldR2Ref.current);
      gl.uniform1f(uPower,     powerRef.current);
      gl.uniform1f(uJacobiM,   jacobiMRef.current);
      gl.uniform1f(uMinkP,     minkPRef.current);
      gl.uniform1f(uJmBlend,    jmBlendRef.current);
      gl.uniform1f(uStateBlend,   stateBlendRef.current);
      gl.uniform1f(uDomainWarp,   domainWarpRef.current);
      gl.uniform1f(uSeedNoise,    seedNoiseRef.current);
      gl.uniform1f(uEscapeDither, escapeDitherRef.current);
      gl.uniform1f(uColorDither,  colorDitherRef.current);
      gl.uniform1f(uCScale,    cScaleRef.current);
      gl.uniform1f(uViewAngle, viewAngleRef.current);
      gl.uniform1i(uSlotA2,    slotA2Ref.current);
      gl.uniform1i(uSlotB2,    slotB2Ref.current);
      gl.uniform1f(uFormBlend, formulaBlendRef.current);
      gl.uniform1f(uFoldDyn,   foldDynRef.current);
      gl.uniform1f(uPerturb,      f.behPerturb ? 1.0 : 0.0);
      gl.uniform2f(uLambda,       f.perturbLambdaR ?? 0.1, f.perturbLambdaI ?? 0.0);
      gl.uniform1f(uPerturbPow,   f.perturbPower ?? 2);
      gl.uniform1f(uBiomorph,     f.behBiomorph ? (f.biomorphER ?? 2.0) : 0.0);
      gl.uniform1f(uBiomorphMode, f.biomorphMode ?? 0);
      gl.uniform1f(uBranchRoot,   f.behBranchRoot ? 1.0 : 0.0);
      gl.uniform1f(uBranchR,      f.branchR ?? 0.5);
      // ── Orbit Trap / TIA uniforms (Phase 2) ─────────────────────────────
      gl.uniform1f(uTrapActive,  trapActiveRef.current   ? 1.0 : 0.0);
      gl.uniform1f(uTrapType,    trapActiveRef.current   ? trapTypeRef.current : 0.0);
      gl.uniform2f(uTrapPos,     trapPosXRef.current,    trapPosYRef.current);
      gl.uniform1f(uTrapScale,   trapScaleRef.current);
      gl.uniform1f(uTrapWeight,  trapWeightRef.current);
      gl.uniform1f(uTrapPower,   trapPowerRef.current);
      gl.uniform2f(uJuliaTrapC,  juliaTrapCxRef.current, juliaTrapCyRef.current);
      gl.uniform1f(uTiaActive,   orbitTrapActiveRef.current ? 1.0 : 0.0);
      gl.uniform1f(uTiaFreq,     1.0);
      gl.uniform1f(uTiaLo,       tiaLoRef.current);
      gl.uniform1f(uTiaHi,       tiaHiRef.current);
      gl.uniform1f(uTiaGamma,    tiaGammaRef.current);
      gl.uniform1f(uTiaBands,    tiaBandsRef.current);
      gl.uniform1f(uPaperStr,    paperOnRef.current ? paperStrRef.current : 0.0);
      gl.uniform1f(uPaperScale,  paperScaleRef.current);
      gl.uniform1f(uPaperWarp,   paperOnRef.current ? paperWarpRef.current : 0.0);
      gl.uniform1f(uBleedStr,    bleedStrRef.current);
      gl.uniform1f(uTrapSharp,   trapSharpRef.current ? 1.0 : 0.0);
      gl.uniform1f(uTrapLineW,   trapLineWRef.current);
      { const [tlr,tlg,tlb] = hexToRgb01(trapLineColorRef.current); gl.uniform3f(uTrapLineRgb, tlr, tlg, tlb); }
      gl.uniform1f(uPhotoMode,   0.0);
      gl.uniform1f(uOrbitBlend,  orbitBlendRef.current);
      gl.uniform1f(uBlendMode,   blendModeRef.current);
      gl.uniform1f(uAdditiveKnee, additiveKneeRef.current);
      gl.uniform1f(uBakeActive,   bakeActiveRef.current ? 1.0 : 0.0);
      gl.uniform1f(uBakeStr,      bakeStrRef.current);
      // ── Map Colors uniforms ──────────────────────────────────────────────
      gl.uniform1f(uMapActive,  mapActiveRef.current ? 1.0 : 0.0);
      gl.uniform1f(uMapN,       mapNRef.current);
      gl.uniform1f(uMapAngleWt, mapAngleWeightRef.current);
      gl.uniform1f(uMapSym,     mapSymRef.current);
      { const cols = mapColorsRef.current;
        for (let _mi = 0; _mi < 11; _mi++) {
          const [r,g,b] = hexToVec3(cols[_mi] ?? cols[cols.length-1]);
          gl.uniform3f(uMC[_mi], r, g, b);
        }
      }
      // ── 4D Quaternion Explorer uniforms ─────────────────────────────────
      gl.uniform1i(uQuatMode,   quatModeRef.current);
      gl.uniform1i(uQuatSolid,  quatSolidRef.current);
      gl.uniform1f(uQuatSliceZ, quatSliceZRef.current);
      gl.uniform1f(uQuatSliceW, quatSliceWRef.current);
      gl.uniform1f(uQuatCz,     quatCzRef.current);
      gl.uniform1f(uQuatCw,     quatCwRef.current);
      gl.uniform1i(uQuatDepth,  quatDepthRef.current);
      { const _p = ORBIT_PALETTES[palPresetRef.current] ?? ORBIT_PALETTES[0];
        gl.uniform3f(uPalA, _p.a[0], _p.a[1], _p.a[2]);
        gl.uniform3f(uPalB, _p.b[0], _p.b[1], _p.b[2]);
        gl.uniform3f(uPalC, _p.c[0], _p.c[1], _p.c[2]);
        gl.uniform3f(uPalD, _p.d[0], _p.d[1], _p.d[2]); }
      // Warp image uniforms
      const warpOn = warpActiveRef.current && hasImageRef.current;
      gl.uniform1i(uWarpActive, warpOn ? 1 : 0);
      gl.uniform1i(uWarpSrc,    warpSrcRef.current);
      gl.uniform1f(uWarpStr,    warpStrRef.current);
      gl.uniform1f(uWarpBlend,  warpBlendRef.current);
      gl.uniform1i(uInteriorMode,  interiorModeRef.current);
      gl.uniform1f(uInteriorStr,   interiorStrRef.current);
      gl.uniform1f(uInteriorScale, interiorScaleRef.current);
      if (warpOn) {
        // Always bind target image to TEXTURE0
        if (imageTexRef.current) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, imageTexRef.current);
        }
        // Bind displacement map to TEXTURE1 (only used when warpSrc==1)
        if (dispTexRef.current) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, dispTexRef.current);
        }
      }
      // Upload holographic uniforms (base + extended params)
      gl.uniform1f(uHoloActive,   holoActiveRef.current ? 1.0 : 0.0);
      gl.uniform1f(uHoloStr,      holoStrRef.current);
      gl.uniform1f(uPhaseEchoStr, phaseEchoStrRef.current);
      gl.uniform1f(uHoloDecay,    holoDecayRef.current);
      gl.uniform1f(uHoloZoom,     holoZoomRef.current);
      gl.uniform1f(uHoloDrift,    holoDriftRef.current);
      gl.uniform1f(uHoloRot,      holoRotRef.current);
      gl.uniform1f(uHoloChroma,   holoChromaRef.current);
      gl.uniform1f(uHoloContrast, holoContrastRef.current);
      gl.uniform1f(uTime,         elapsedTimeRef.current);
      gl.uniform1f(uImgActive,    holoImgActiveRef.current ? 1.0 : 0.0);
      gl.uniform1f(uImgBlend,     holoImgBlendRef.current);
      gl.uniform1f(uGridActive,  gridActiveRef.current  ? 1.0 : 0.0);
      gl.uniform1f(uGridWiggle,  gridWiggleRef.current);
      gl.uniform1f(uGridScale,   gridScaleRef.current);
      gl.uniform1i(uGridDepth,   gridDepthRef.current);
      gl.uniform1f(uGridLineW,   gridLineWRef.current);
      gl.uniform1f(uGridOpacity,  gridOpacityRef.current);
      gl.uniform1f(uGrid2Active,  grid2ActiveRef.current  ? 1.0 : 0.0);
      gl.uniform1f(uGrid2Wiggle,  grid2WiggleRef.current);
      gl.uniform1f(uGrid2Base,    grid2BaseRef.current);
      gl.uniform1f(uGrid2Thresh,  grid2ThreshRef.current);
      gl.uniform1i(uGrid2Depth,   grid2DepthRef.current);
      gl.uniform1f(uGrid2LineW,   grid2LineWRef.current);
      gl.uniform1f(uGrid2Opacity, grid2OpacityRef.current);
      // Bind holo source image to TEXTURE3 when loaded
      if (holoImgTexRef.current) {
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, holoImgTexRef.current);
      }

      const gsOn  = gsActiveRef.current
                  && !!gsSimProgRef.current && !!gsDisplayProgRef.current
                  && !!gsReadFboRef.current && !!gsWriteFboRef.current;
      const holoOn = !gsOn && holoActiveRef.current && !isDraftRef.current
                   && !!readFboRef.current && !!writeFboRef.current && !!blitProg;
      // UV Distortion uses the FBO path even without holo feedback
      const uvdOn  = !gsOn && uvdActiveRef.current
                   && !!readFboRef.current && !!writeFboRef.current && !!blitProg;
      // Polar Chrome also uses the FBO path
      const pcOn   = !gsOn && pcActiveRef.current
                   && !!readFboRef.current && !!writeFboRef.current && !!blitProg;
      // Offscreen history stays unmodified: apply reveal once in the display
      // blit, not inside the feedback textures or the iteration formula.
      gl.uniform1f(uDetailReveal, detailRevealRef.current && !holoOn && !uvdOn && !pcOn ? 1 : 0);

      if (gsOn) {
        // ── Gray-Scott: 5 simulation steps per frame ─────────────────────────
        for (let _s = 0; _s < 5; _s++) {
          gl.useProgram(gsSimProgRef.current!);
          gl.bindFramebuffer(gl.FRAMEBUFFER, gsWriteFboRef.current!.fbo);
          gl.viewport(0, 0, gsSimWRef.current, gsSimHRef.current);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, gsReadFboRef.current!.tex);
          gl.uniform2f(uGsSim_res,  gsSimWRef.current, gsSimHRef.current);
          gl.uniform1f(uGsSim_feed, gsFeedRef.current);
          gl.uniform1f(uGsSim_kill, gsKillRef.current);
          gl.uniform1f(uGsSim_du,   0.2097);
          gl.uniform1f(uGsSim_dv,   0.1049);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          const _t = gsReadFboRef.current!;
          gsReadFboRef.current  = gsWriteFboRef.current!;
          gsWriteFboRef.current = _t;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        // ── Step 1: render background ─────────────────────────────────────────
        const gsBg = gsBackgroundRef.current;
        gl.disable(gl.BLEND);
        if (gsBg === 'fractal') {
          gl.useProgram(prog);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        } else if (gsBg === 'image' && holoImgTexRef.current && blitProg) {
          gl.useProgram(blitProg);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, holoImgTexRef.current);
          gl.uniform1i(uBlitTex, 0);
          gl.uniform1f(uBlitDetailReveal, detailRevealRef.current ? 1 : 0);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        } else {
          // black — clear canvas
          gl.clearColor(0, 0, 0, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        // ── Step 2: blend GS on top ───────────────────────────────────────────
        gl.useProgram(gsDisplayProgRef.current!);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, gsReadFboRef.current!.tex);
        gl.uniform1i(uGsDisplay_palette, paletteRef.current);
        gl.uniform1f(uGsDisplay_hue,     hueShiftRef.current);
        gl.uniform1f(uGsDisplay_invert,  gsInvertRef.current ? 1.0 : 0.0);
        gl.uniform1f(uGsDisplay_opacity, gsOpacityRef.current);
        gl.uniform1f(uGsDisplay_detailReveal, detailRevealRef.current ? 1 : 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.disable(gl.BLEND);
        gl.useProgram(prog);
        needsRenderRef.current = true; // always animate
      } else if (holoOn || uvdOn || pcOn) {
        // Pass 1: Render fractal into writeFbo (off-screen)
        if (holoOn) {
          // Bind previous frame to TEXTURE2 so main shader can inject it into c
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, readFboRef.current!.tex);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, writeFboRef.current!.fbo);
        gl.viewport(0, 0, writeFboRef.current!.w, writeFboRef.current!.h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        // Pass 2: Blit writeFbo.tex → canvas (with optional UV distortion)
        gl.useProgram(blitProg!);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, writeFboRef.current!.tex);
        gl.uniform1i(uBlitTex, 0);
        gl.uniform1f(uBlitDetailReveal, detailRevealRef.current ? 1 : 0);
        // Upload UV distortion uniforms every frame (harmless when uvd is off)
        gl.uniform1f(uUvdActive,    uvdActiveRef.current ? 1.0 : 0.0);
        gl.uniform1f(uUvdStr,       uvdStrRef.current);
        gl.uniform1f(uUvdTrapType,  trapActiveRef.current ? trapTypeRef.current : 0.0);
        gl.uniform2f(uUvdTrapPos,   trapPosXRef.current, trapPosYRef.current);
        gl.uniform1f(uUvdTrapScale, trapScaleRef.current);
        gl.uniform1f(uUvdTrapPower, trapPowerRef.current);
        gl.uniform2f(uUvdCenter,    centerRef.current.x, centerRef.current.y);
        gl.uniform1f(uUvdZoom,      zoomRef.current);
        gl.uniform2f(uUvdRes,       canvas.width, canvas.height);
        // Upload Polar Chrome uniforms (harmless when pc is off)
        gl.uniform1f(uPcActive,      pcActiveRef.current ? 1.0 : 0.0);
        gl.uniform1f(uPcMagnitude,   pcMagnitudeRef.current);
        gl.uniform1f(uPcCoarseness,  pcCoarsenessRef.current);
        gl.uniform1f(uPcFine,        pcFineRef.current);
        gl.uniform1f(uPcNoiseThresh, pcNoiseThreshRef.current);
        gl.uniform1f(uPcFlatThresh,  pcFlatThreshRef.current);
        gl.uniform1f(uPcFlatStr,     pcFlatStrRef.current);
        gl.uniform1f(uPcBlend,       pcBlendRef.current);
        gl.uniform1f(uPcDpr,         window.devicePixelRatio || 1.0);
        gl.uniform2f(uPcRes,         canvas.width, canvas.height);
        gl.uniform1f(uPcDebug,       pcDebugRef.current     ? 1.0 : 0.0);
        gl.uniform1f(uPcLocalGrad,   pcLocalGradRef.current ? 1.0 : 0.0);
        gl.uniform1f(uPcBorderGate,   pcBorderGateRef.current);
        gl.uniform1f(uPcReflectAngle, pcReflectAngleRef.current * Math.PI / 180);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.useProgram(prog);  // restore main program
        if (holoOn) {
          // Swap FBOs: writeFbo becomes readFbo for next frame
          const tmp = readFboRef.current!;
          readFboRef.current  = writeFboRef.current!;
          writeFboRef.current = tmp;
          // Force next rAF to render so feedback accumulates
          needsRenderRef.current = true;
        }
      } else {
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      // gl.flush() removed — iOS Metal submits at rAF yield automatically

      // A deterministic shader is complete after this draw. There is no
      // progressive refinement to detect by synchronously reading GPU pixels.
      setRenderHint('');

      // ── ISING · HEISENBERG render passes ──────────────────────────────────
      // Runs after the fractal has drawn to the canvas so the display pass
      // alpha-blends the spin field on top. Sets needsRenderRef each frame to
      // prevent the convergence-idle from killing the rAF loop while active.
      if (isingActiveRef.current && isingSetupRef.current && isingQuadBufRef.current) {
        const paused = isingPausedRef.current;
        if (!paused) needsRenderRef.current = true;
        const _iFrame = isingFrameRef.current;
        if (!paused) {
          isingFrameRef.current += iPassesRef.current;
          // Update frame display every 20 frames so counter ticks visibly
          if (isingFrameRef.current % 20 < iPassesRef.current) {
            setIsingFrameDisplay(isingFrameRef.current);
          }
        }
        stepIsing(
          gl,
          isingSetupRef.current,
          isingQuadBufRef.current as WebGLBuffer,
          isingPosLocRef.current,
          {
            tempX:        iTempXRef.current,
            tempY:        iTempYRef.current,
            tempZ:        iTempZRef.current,
            pin:          iPinRef.current,
            blend:        iBlendRef.current,
            contrast:     iContrastRef.current,
            flowDt:    iFlowDtRef.current,
            isingMode: iModeRef.current,
            frame:     _iFrame,
            passes:       paused ? 0 : iPassesRef.current,
            photoMode:    iPhotoModeRef.current,
            range:        iRangeRef.current,
          }
        );
        // Restore App 36's main program so subsequent App 36 state (saves, etc.) work
        if (progRef.current) gl.useProgram(progRef.current);
      }
    };
    const scheduler = createFractalFrameScheduler(loop);
    renderSchedulerRef.current = scheduler;
    restartLoopRef.current = (preserveQuality = false) => {
      const wasIdle = !scheduler.active;
      scheduler.request();
      if (wasIdle && !preserveQuality && !frozenRef.current && !pendingFinalizeRef.current && panelOpenRef.current) {
        enterDraftRef.current();
      }
    };
    const visibilityChanged = () => {
      scheduler.setSuspended(document.hidden);
      if (!document.hidden) {
        prevTime = performance.now();
        needsRenderRef.invalidate(true);
      }
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    visibilityChanged();

    return () => {
      scheduler.dispose();
      renderSchedulerRef.current = null;
      restartLoopRef.current = () => {};
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLostEarly);
    };
  }, []);

  // ── ISING · HEISENBERG — state → ref sync ────────────────────────────────
  useEffect(() => { iTempXRef.current    = iTempX;    }, [iTempX]);
  useEffect(() => { iTempYRef.current    = iTempY;    }, [iTempY]);
  useEffect(() => { iTempZRef.current    = iTempZ;    }, [iTempZ]);
  useEffect(() => { iPinRef.current      = iPin;      }, [iPin]);
  useEffect(() => { iBlendRef.current    = iBlend;    }, [iBlend]);
  useEffect(() => { iContrastRef.current = iContrast; }, [iContrast]);
  useEffect(() => { iModeRef.current     = iMode;     }, [iMode]);
  useEffect(() => { iPassesRef.current   = iPasses;   }, [iPasses]);
  useEffect(() => { iPhotoModeRef.current    = iPhotoMode;    }, [iPhotoMode]);
  useEffect(() => { iRangeRef.current        = iRange;        }, [iRange]);
  useEffect(() => { iFlowDtRef.current = iFlowDt; }, [iFlowDt]);
  useEffect(() => {
    isingPausedRef.current = isingPaused;
    needsRenderRef.current = true;
  }, [isingPaused, iTempX, iTempY, iTempZ, iPin, iBlend, iContrast, iMode, iPasses,
      iPhotoMode, iRange, iFlowDt]);

  // Activate / deactivate: init programs on first activation
  useEffect(() => {
    isingActiveRef.current = isingActive;
    if (isingActive) {
      if (!isingSetupRef.current && glRef.current) {
        const setup = initIsing(glRef.current, isingPosLocRef.current, isingRes);
        if (setup) {
          isingSetupRef.current = setup;
          iSeedRandom(glRef.current, setup.read);
          iSeedRandom(glRef.current, setup.seed);
        }
      }
    }
    needsRenderRef.current = true;
  }, [isingActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Resolution change while active: tear down and re-init
  useEffect(() => {
    if (isingActive && glRef.current) {
      const setup = initIsing(glRef.current, isingPosLocRef.current, isingRes);
      if (setup) {
        isingSetupRef.current = setup;
        iSeedRandom(glRef.current, setup.read);
        iSeedRandom(glRef.current, setup.seed);
      }
    }
  }, [isingRes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-reseed from photo (or noise) — called on temperature slider release
  // so every slider position shows a fresh evolution from the current seed.
  const handleIsingReseed = useCallback(() => {
    const s = isingSetupRef.current;
    const g = glRef.current;
    if (!s || !g) return;
    isingFrameRef.current = 0;
    const img = isingLastImgRef.current;
    if (img) {
      seedFromPhotoRGB(g, s.read, img);
      seedFromPhotoRGB(g, s.seed, img);
      seedPhotoColour(g, s.photoClr, img);
    } else {
      iSeedRandom(g, s.read);
      iSeedRandom(g, s.seed);
    }
    resetFlowMap(g, s.flowRead);
    resetFlowMap(g, s.flowWrite);
    isingPausedRef.current = false;
    setIsingPaused(false);
  }, []);

  const handleBake = useCallback(() => {
    const s   = isingSetupRef.current;
    const g   = glRef.current;
    const buf = isingQuadBufRef.current;
    if (!s || !g || !buf) return;
    const base = isingFrameRef.current;
    const n    = 200;
    for (let i = 0; i < n; i++) {
      stepIsing(g, s, buf as WebGLBuffer, isingPosLocRef.current, {
        tempX:        iTempXRef.current,
        tempY:        iTempYRef.current,
        tempZ:        iTempZRef.current,
        pin:          iPinRef.current,
        blend:        iBlendRef.current,
        contrast:     iContrastRef.current,
        flowDt:    iFlowDtRef.current,
        isingMode: iModeRef.current,
        frame:     base + i * iPassesRef.current,
        passes:       iPassesRef.current,
        photoMode:    iPhotoModeRef.current,
        range:        iRangeRef.current,
      });
    }
    isingFrameRef.current = base + n * iPassesRef.current;
    // keep running after bake — sliders stay live
  }, []);

  const handleIsingPhoto = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isingSetupRef.current || !glRef.current) return;
    isingFrameRef.current = 0;
    setIBlend(1.0); iBlendRef.current = 1.0;
    const reader = new FileReader();
    reader.onload = evt => {
      const img = new Image();
      img.onload = () => {
        const s = isingSetupRef.current;
        const g = glRef.current;
        if (s && g) {
          seedFromPhotoRGB(g, s.read, img);
          seedFromPhotoRGB(g, s.seed, img);
          seedPhotoColour(g, s.photoClr, img);   // store original RGB for photo-through display
          isingLastImgRef.current = img;
        }
      };
      img.src = evt.target?.result as string;
    };
    reader.readAsDataURL(file);
    // Reset so the same file can be re-selected
    e.target.value = '';
  }, []);

  // ── Session restore on mount ─────────────────────────────────────────────────
  // Uses applySnapshot for state/ref wiring but immediately overrides the two
  // undo-specific side-effects: the render-blackout flag and the smooth-animation
  // target refs (we want instant position, not a drift toward saved coords).
  useEffect(() => {
    try {
      const raw = localStorage.getItem('scf-session');
      if (!raw) return;
      const { expires, snap } = JSON.parse(raw);
      if (!snap || Date.now() > expires) return;
      applySnapshot(snap);
      // Kill the 200 ms render blackout applySnapshot sets for undo cascade prevention
      isApplyingUndoRef.current = false;
      // Set position directly — no smooth animation drift
      centerRef.current        = { x: snap.cx, y: snap.cy };
      zoomRef.current          = snap.zoom;
      targetCenterRef.current  = { x: snap.cx, y: snap.cy };
      targetZoomRef.current    = snap.zoom;
      needsRenderRef.current   = true;
    } catch { /* corrupt / missing */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Coordinate helpers ──────────────────────────────────────────────────────
  const screenToComplex = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect   = canvas.getBoundingClientRect();
    const aspect = rect.width / rect.height;
    // Raw UV — matches shader's (fragPos - 0.5*res) / res.y normalisation
    const uvX    = (clientX / rect.width  - 0.5) * aspect;
    const uvY    = -(clientY / rect.height - 0.5);
    // Apply the same view-rotation the shader applies before mapping to complex plane
    const θ    = viewAngleRef.current;
    const cosθ = Math.cos(θ);
    const sinθ = Math.sin(θ);
    const rotX = uvX * cosθ - uvY * sinθ;
    const rotY = uvX * sinθ + uvY * cosθ;
    return {
      x: centerRef.current.x + rotX / zoomRef.current,
      y: centerRef.current.y + rotY / zoomRef.current,
    };
  }, []);

  const zoomToPoint = useCallback((cx: number, cy: number, factor: number) => {
    const newZoom = zoomRef.current * factor;
    // Snap both current and target so the view jumps instantly (no lerp drift)
    centerRef.current       = { x: cx, y: cy };
    zoomRef.current         = newZoom;
    targetCenterRef.current = { x: cx, y: cy };
    targetZoomRef.current   = newZoom;
    const newStep: JourneyStep = { cx, cy, zoom: newZoom, viewAngle: viewAngleRef.current };
    journeyRef.current.push(newStep);
    setJourneyLen(journeyRef.current.length);
    needsRenderRef.current = true;
    restartLoopRef.current();
  }, []);

  // ── Shared pan helper ───────────────────────────────────────────────────────
  const panBy = useCallback((dxPx: number, dyPx: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect  = canvas.getBoundingClientRect();
    // One screen-pixel in complex-plane units (shader divides by u_res.y so height is the scale)
    const scale = 1 / (rect.height * zoomRef.current);
    // The shader rotates UV by viewAngle before mapping to the complex plane,
    // so the pan delta must be rotated by the same angle to track the finger correctly.
    const θ    = viewAngleRef.current;
    const cosθ = Math.cos(θ);
    const sinθ = Math.sin(θ);
    const dx = -(dxPx * cosθ + dyPx * sinθ) * scale;
    const dy =  (-dxPx * sinθ + dyPx * cosθ) * scale;
    // Update BOTH current and target so rendering is instant — no lerp lag during drag
    centerRef.current       = { x: centerRef.current.x       + dx, y: centerRef.current.y       + dy };
    targetCenterRef.current = { x: targetCenterRef.current.x + dx, y: targetCenterRef.current.y + dy };
    needsRenderRef.current = true;
    restartLoopRef.current();
  }, []);

  // ── Mouse handlers ───────────────────────────────────────────────────────────
  const attemptUnlock = useCallback(() => {
    if (checkCode(unlockInput)) {
      grantInsider();
      setUnlockMsg('✓ Unlocked — watermark off & unlimited time!');
      setUnlockInput('');
    } else {
      setUnlockMsg('✗ Wrong code — email alabudde@gmail.com for yours.');
      setTimeout(() => setUnlockMsg(''), 4000);
    }
  }, [unlockInput, checkCode, grantInsider]);

  const enterDraft = useCallback(() => {
    // Always cancel any pending finalize timer — panel may have been reopened
    // before the previous close-timer fired.
    if (finalizeTimerRef.current) { clearTimeout(finalizeTimerRef.current); finalizeTimerRef.current = null; }
    if (isDraftRef.current) return;
    isDraftRef.current = true;
    setIsDraft(true);
    // Clear any "device best" / computing indicator — we're starting fresh in draft
    setRenderHint('');
    resizeCanvasRef.current(draftQualityRef.current);
  }, []);
  // Keep ref in sync so restartLoopRef / poll can call enterDraft without
  // a stale-closure problem (enterDraft has [] deps so this only runs once).
  useEffect(() => { enterDraftRef.current = enterDraft; }, [enterDraft]);

  const scheduleFinalize = useCallback(() => {
    // No-op when already at full resolution — avoids spurious canvas resizes
    // that make the Finalize button blink after ordinary button taps.
    if (!isDraftRef.current) return;
    if (finalizeTimerRef.current) clearTimeout(finalizeTimerRef.current);
    finalizeTimerRef.current = setTimeout(() => {
      // Bail if the panel was reopened before the timer fired.
      if (panelOpenRef.current) { finalizeTimerRef.current = null; return; }
      isDraftRef.current = false;
      setIsDraft(false);
      resizeCanvasRef.current(1.0);
      finalizeTimerRef.current = null;
    }, 600);
  }, []);

  // Panel open → draft mode; panel close → finalize.
  // Placed HERE (after enterDraft + scheduleFinalize) so the production
  // bundle never hits a temporal dead zone on these deps.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (panelOpen) {
      enterDraft();
    } else {
      needsRenderRef.current = true;
      restartLoopRef.current();
      scheduleFinalize();
    }
  }, [panelOpen, enterDraft, scheduleFinalize]);

  // Auto-enter draft mode when Turing is active (GS sim is expensive).
  // Also placed AFTER enterDraft to avoid TDZ in production bundle.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (gsActive) enterDraft();
  }, [gsActive, enterDraft]);

  const finalize = useCallback(() => {
    if (finalizeTimerRef.current) { clearTimeout(finalizeTimerRef.current); finalizeTimerRef.current = null; }
    pendingFinalizeRef.current = true;
    isDraftRef.current = false;
    setIsDraft(false);
    setRenderHint('rendering…');
    forceRenderRef.current = true;
    needsRenderRef.current = true;
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (performance.now() - lastTouchTimeRef.current < 600) return; // ignore iOS ghost
    if (panelOpen) return;
    mouseDragRef.current  = { x: e.clientX, y: e.clientY };
    mouseMovedRef.current = false;
    setIsDragging(true);
  }, [panelOpen]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!mouseDragRef.current) return;
    const dx = e.clientX - mouseDragRef.current.x;
    const dy = e.clientY - mouseDragRef.current.y;
    if (Math.hypot(dx, dy) > 4) mouseMovedRef.current = true;
    if (mouseMovedRef.current) { enterDraft(); panBy(dx, dy); }
    mouseDragRef.current = { x: e.clientX, y: e.clientY };
  }, [panBy, enterDraft]);

  const handleMouseUp = useCallback((e: React.MouseEvent) => {
    if (performance.now() - lastTouchTimeRef.current < 600) return; // ignore iOS ghost
    setIsDragging(false);
    if (!mouseDragRef.current) return;
    mouseDragRef.current = null;
    if (!mouseMovedRef.current) {
      const now = performance.now();
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (now - lastTapRef.current < 320) {
        tapCountRef.current += 1;
        if (tapCountRef.current === 3) {
          // Triple-click → net zoom OUT one step.
          // Double-click already zoomed in ×step, so we must undo that AND
          // go one step further out: factor = 1 / step² gives net = 1/step.
          if (singleClickTimerRef.current) { clearTimeout(singleClickTimerRef.current); singleClickTimerRef.current = null; }
          tapCountRef.current = 0; lastTapRef.current = 0;
          const cplx = screenToComplex(clientX, clientY);
          const step = zoomStepRef.current;
          zoomToPoint(cplx.x, cplx.y, 1 / (step * step));
        } else {
          // Double-click → zoom in toward click point (brings it to screen center)
          if (singleClickTimerRef.current) { clearTimeout(singleClickTimerRef.current); singleClickTimerRef.current = null; }
          lastTapRef.current = now;
          const cplx = screenToComplex(clientX, clientY);
          zoomToPoint(cplx.x, cplx.y, zoomStepRef.current);
        }
      } else {
        // First click — wait to see if a second click comes before acting
        tapCountRef.current = 1;
        lastTapRef.current = now;
        if (singleClickTimerRef.current) clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = setTimeout(() => {
          singleClickTimerRef.current = null;
          tapCountRef.current = 0;
          setPanelOpen(p => !p);
        }, 280);
      }
    }
  }, [screenToComplex, zoomToPoint]);

  const handleMouseLeave = useCallback(() => {
    mouseDragRef.current = null;
    setIsDragging(false);
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (panelOpen) return;  // don't zoom while panel is open
    enterDraft();
    const factor  = e.deltaY < 0 ? 1.25 : 0.8;
    const cplx    = screenToComplex(e.clientX, e.clientY);
    // Accumulate from the current *target* so each burst step adds on top of the
    // previous one (gives smooth multi-step zoom). Then clamp the accumulated
    // target so it can never exceed MAX_RATIO× the *rendered* zoom — this is what
    // actually stops iOS/macOS momentum ticks from coasting indefinitely, because
    // the rendered zoom (zoomRef) lags behind and the clamp gates further queuing.
    const MAX_RATIO = 4;
    const candidate = targetZoomRef.current * factor;
    const clampedZoom = Math.max(zoomRef.current / MAX_RATIO, Math.min(zoomRef.current * MAX_RATIO, candidate));
    targetCenterRef.current = {
      x: cplx.x - (cplx.x - targetCenterRef.current.x) * (clampedZoom / targetZoomRef.current),
      y: cplx.y - (cplx.y - targetCenterRef.current.y) * (clampedZoom / targetZoomRef.current),
    };
    targetZoomRef.current = clampedZoom;
  }, [screenToComplex, enterDraft, panelOpen]);

  // ── Touch handlers ───────────────────────────────────────────────────────────
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    lastTouchTimeRef.current = performance.now(); // mark so mouse ghosts are ignored
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current      = Math.hypot(dx, dy);
      pinchAngleRef.current = Math.atan2(dy, dx);
      lastTouchRef.current  = null; // suppress single-finger tracking during pinch
    } else if (e.touches.length === 1) {
      lastTouchRef.current  = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
      touchMovedRef.current = false;
    }
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    e.preventDefault(); // prevent page scroll during pan
    if (e.touches.length === 2 && pinchRef.current !== null) {
      // Two-finger pinch-zoom + twist-rotate — always real movement, enter draft immediately
      enterDraft();
      const dx     = e.touches[0].clientX - e.touches[1].clientX;
      const dy     = e.touches[0].clientY - e.touches[1].clientY;
      const d      = Math.hypot(dx, dy);
      // Zoom from scale change
      const factor = d / pinchRef.current;
      pinchRef.current = d;
      targetZoomRef.current = Math.max(0.01, targetZoomRef.current * factor);
      needsRenderRef.current = true;
      restartLoopRef.current();
      // Rotation from angle change — wrap delta to [-π, π] to handle 180° crossings
      if (pinchAngleRef.current !== null) {
        const newAngle = Math.atan2(dy, dx);
        let dAngle = newAngle - pinchAngleRef.current;
        if (dAngle >  Math.PI) dAngle -= 2 * Math.PI;
        if (dAngle < -Math.PI) dAngle += 2 * Math.PI;
        viewAngleRef.current += dAngle;
        pinchAngleRef.current = newAngle;
        needsRenderRef.current = true;
      }
      // Pan to the midpoint of the two fingers
      if (lastTouchRef.current) {
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        panBy(midX - lastTouchRef.current.x, midY - lastTouchRef.current.y);
        lastTouchRef.current = { x: midX, y: midY, t: lastTouchRef.current.t };
      }
    } else if (e.touches.length === 1 && lastTouchRef.current) {
      // One-finger drag-to-pan — only enter draft once movement exceeds jitter threshold
      const touch = e.touches[0];
      const dx    = touch.clientX - lastTouchRef.current.x;
      const dy    = touch.clientY - lastTouchRef.current.y;
      if (Math.hypot(dx, dy) > 4) { touchMovedRef.current = true; enterDraft(); }
      if (touchMovedRef.current) panBy(dx, dy);
      lastTouchRef.current = { x: touch.clientX, y: touch.clientY, t: lastTouchRef.current.t };
    }
  }, [panBy, enterDraft]);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.changedTouches.length === 1 && lastTouchRef.current && !touchMovedRef.current) {
      // No significant drag → treat as tap
      const now = performance.now();
      const dt  = now - lastTouchRef.current.t;
      if (dt < 400) {
        const touchX = e.changedTouches[0].clientX;
        const touchY = e.changedTouches[0].clientY;
        if (now - lastTapRef.current < 370) {
          tapCountRef.current += 1;
          if (tapCountRef.current === 3) {
            // Triple-tap → zoom out, centered on current view center
            if (singleClickTimerRef.current) { clearTimeout(singleClickTimerRef.current); singleClickTimerRef.current = null; }
            tapCountRef.current = 0; lastTapRef.current = 0;
            const { x: cx, y: cy } = centerRef.current;
            zoomToPoint(cx, cy, 1 / zoomStepRef.current);
          } else {
            // Double-tap → zoom in toward tap point (brings it to screen center)
            if (singleClickTimerRef.current) { clearTimeout(singleClickTimerRef.current); singleClickTimerRef.current = null; }
            lastTapRef.current = now;
            const cplx = screenToComplex(touchX, touchY);
            zoomToPoint(cplx.x, cplx.y, zoomStepRef.current);
          }
        } else {
          // First tap — defer panel toggle so double-tap can intercept it
          tapCountRef.current = 1;
          lastTapRef.current = now;
          if (singleClickTimerRef.current) clearTimeout(singleClickTimerRef.current);
          // Show instant acknowledgement so user knows the tap registered
          // (panel opens after 320 ms once double-tap window expires)
          setStatus('· · ·');
          singleClickTimerRef.current = setTimeout(() => {
            singleClickTimerRef.current = null;
            tapCountRef.current = 0;
            setStatus('');
            setPanelOpen(p => !p);
          }, 320);
        }
      }
    }
    if (e.touches.length < 2) {
      pinchRef.current      = null;
      pinchAngleRef.current = null;
      // Keep pan stable after lift so the image doesn't drift sideways.
      // Do NOT snap targetZoom back to rendered zoom — that would cancel the
      // intended pinch zoom before the lerp completes (especially bad with holo
      // running, where the rendered zoom lags far behind the target).
      targetCenterRef.current = { x: centerRef.current.x, y: centerRef.current.y };
    }
    if (e.touches.length === 0) { lastTouchRef.current = null; touchMovedRef.current = false; }
  }, [panelOpen, screenToComplex, zoomToPoint]);

  // ── Back / forward ─────────────────────────────────────────────────────────
  const goBack = useCallback(() => {
    if (journeyRef.current.length <= 1) return;
    journeyRef.current.pop();
    setJourneyLen(journeyRef.current.length);
    const prev = journeyRef.current[journeyRef.current.length - 1];
    targetCenterRef.current = { x: prev.cx, y: prev.cy };
    targetZoomRef.current   = prev.zoom;
    viewAngleRef.current    = prev.viewAngle ?? 0;
  }, []);

  const goHome = useCallback(() => {
    journeyRef.current = [{ cx: 0, cy: 0, zoom: 0.35, viewAngle: 0 }];
    setJourneyLen(1);
    targetCenterRef.current = { x: 0, y: 0 };
    targetZoomRef.current   = 0.35;
    viewAngleRef.current    = 0;
    setViewAngle(0);
  }, []);

  // ── Playback ───────────────────────────────────────────────────────────────
  const startPlayback = useCallback(() => {
    if (journeyRef.current.length < 2) {
      setStatus('Zoom into at least 2 points first.');
      setTimeout(() => setStatus(''), 2000);
      return;
    }
    playProgressRef.current = 0;
    targetCenterRef.current = { x: journeyRef.current[0].cx, y: journeyRef.current[0].cy };
    targetZoomRef.current   = journeyRef.current[0].zoom;
    playbackRef.current     = true;
    setIsPlaying(true);
    needsRenderRef.current = true;
  }, []);

  const stopPlayback = useCallback(() => {
    playbackRef.current = false;
    setIsPlaying(false);
  }, []);

  // ── Video recording ────────────────────────────────────────────────────────
  const startRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;
    try {
      const stream = canvas.captureStream(30);
      let mimeType = '';
      if      (MediaRecorder.isTypeSupported('video/mp4'))              mimeType = 'video/mp4';
      else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) mimeType = 'video/webm;codecs=vp9';
      else if (MediaRecorder.isTypeSupported('video/webm'))            mimeType = 'video/webm';
      const opts: MediaRecorderOptions = { videoBitsPerSecond: 10_000_000 };
      if (mimeType) opts.mimeType = mimeType;
      const mr = new MediaRecorder(stream, opts);
      recordedChunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      mr.onstop = async () => {
        const mime = mr.mimeType || mimeType || 'video/mp4';
        const ext  = mime.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        const file = new File([blob], `fractal_${Date.now()}.${ext}`, { type: mime });
        setIsRecording(false);
        setStatus('Saving video…');
        // Auto-save immediately — no second tap needed
        if (navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: 'Semi Custom Fractal' });
            setStatus('Video saved.');
          } catch {
            // User dismissed share sheet — keep file available for manual save
            setVideoReady(file);
            setStatus('Video ready — tap Save to camera roll');
          }
        } else {
          // Desktop fallback
          const url = URL.createObjectURL(file);
          const a   = document.createElement('a');
          a.href = url; a.download = file.name; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          setStatus('Video downloaded.');
        }
        setTimeout(() => setStatus(''), 3000);
      };
      mediaRecorderRef.current = mr;
      mr.start(100);
      setIsRecording(true);
      setStatus('Recording…');
      recordingTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
      }, 30_000); // auto-stop at 30s
    } catch {
      setStatus('Recording not supported on this device.');
    }
  }, [isRecording]);

  const stopRecording = useCallback(() => {
    clearTimeout(recordingTimerRef.current);
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    setIsRecording(false);
  }, []);

  const saveVideo = useCallback(() => {
    if (!videoReady) return;
    const url = URL.createObjectURL(videoReady);
    const a   = document.createElement('a');
    a.href = url; a.download = videoReady.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setVideoReady(null);
    setStatus('');
  }, [videoReady]);

  // ── Seamless mirror-tile ─────────────────────────────────────────────────────
  // Step 1: capture a square crop — identical async path to the Photo button.
  // canvas.toBlob() is the proven way to read a WebGL canvas; orientation is
  // always correct.  We then crop into a plain 2-D canvas and store the data URL.
  const openTilePreview = useCallback(() => {
    const src = canvasRef.current;
    if (!src) return;

    setStatus('Preparing tile…');
    setTileSrcUrl('loading');   // show overlay immediately with a spinner
    setTileComposed(null);

    src.toBlob(blob => {
      if (!blob) { setStatus('Capture failed.'); setTileSrcUrl(null); return; }

      const blobUrl  = URL.createObjectURL(blob);
      const fullImg  = new Image();
      fullImg.onload = () => {
        const W    = fullImg.width;
        const H    = fullImg.height;
        const S    = Math.min(W, H);
        const ox   = Math.floor((W - S) / 2);
        const oy   = Math.floor((H - S) / 2);
        const cell = Math.min(S, 600);

        const tmp = document.createElement('canvas');
        tmp.width = cell; tmp.height = cell;
        tmp.getContext('2d')!.drawImage(fullImg, ox, oy, S, S, 0, 0, cell, cell);
        URL.revokeObjectURL(blobUrl);
        setTileSrcUrl(tmp.toDataURL('image/jpeg', 0.92));
        setStatus('');
      };
      fullImg.onerror = () => {
        setStatus('Image load failed.'); setTileSrcUrl(null);
        URL.revokeObjectURL(blobUrl);
      };
      fullImg.src = blobUrl;
    }, 'image/jpeg', 0.9);
  }, []);

  // Step 2: user confirmed — compose the 4 quadrants using a loaded Image
  // (loaded Image has a clean top-down pixel buffer, no WebGL orientation quirks)
  // and share/download.
  const confirmSaveTile = useCallback(async () => {
    if (!tileSrcUrl) return;

    // Load the source data URL into a regular Image
    const img = await new Promise<HTMLImageElement>(resolve => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.src = tileSrcUrl;
    });

    const cell = img.width;   // square, so width == height

    // Helper — create a fresh cell×cell canvas
    const mk = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      c.width = cell; c.height = cell;
      return [c, c.getContext('2d')!];
    };

    // Each flipped variant in its own isolated canvas context
    const [orig, oCtx] = mk();
    oCtx.drawImage(img, 0, 0);                          // TL: unchanged

    const [flipH, fhCtx] = mk();
    fhCtx.translate(cell, 0); fhCtx.scale(-1, 1);       // TR: left↔right
    fhCtx.drawImage(img, 0, 0);

    const [flipV, fvCtx] = mk();
    fvCtx.translate(0, cell); fvCtx.scale(1, -1);       // BL: top↔bottom
    fvCtx.drawImage(img, 0, 0);

    const [flipB, fbCtx] = mk();
    fbCtx.translate(cell, cell); fbCtx.scale(-1, -1);   // BR: both
    fbCtx.drawImage(img, 0, 0);

    // Compose:  [TL | TR]
    //           [BL | BR]
    const out = document.createElement('canvas');
    out.width = cell * 2; out.height = cell * 2;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(orig,  0,    0);
    ctx.drawImage(flipH, cell, 0);
    ctx.drawImage(flipV, 0,    cell);
    ctx.drawImage(flipB, cell, cell);

    setTileSrcUrl(null);
    setTileComposed(null);

    await saveCanvasAs(out, 'Fractal Tile', `fractal-tile-${Date.now()}.png`, 'image/png');
    setStatus('Tile saved.');
    setTimeout(() => setStatus(''), 3000);
  }, [tileSrcUrl]);

  const closeTilePreview = useCallback(() => {
    setTileSrcUrl(null);
    setTileComposed(null);
  }, []);

  // ── Warp-image: load uploaded image into a WebGL texture ──────────────────
  const handleWarpImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const gl = glRef.current;
    if (!gl) return;
    const objUrl = URL.createObjectURL(file);
    const img    = new Image();
    img.onload = () => {
      let tex = imageTexRef.current;
      if (!tex) { tex = gl.createTexture()!; imageTexRef.current = tex; }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // CLAMP_TO_EDGE is required for non-power-of-2 images in WebGL1.
      // REPEAT on NPOT textures makes them "incomplete" → samples as black.
      // The shader already does fract() so tiling is handled in GLSL.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      URL.revokeObjectURL(objUrl);
      hasImageRef.current = true;
      warpActiveRef.current = true;   // set synchronously — don't wait for useEffect
      setWarpImgName(file.name);
      setWarpActive(true);
      needsRenderRef.current = true;
    };
    img.src = objUrl;
    // reset value so re-uploading same file works
    e.target.value = '';
  }, []);

  // ── Displacement-map image: load into TEXTURE1 ────────────────────────────
  const handleDispImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const gl = glRef.current;
    if (!gl) return;
    const objUrl = URL.createObjectURL(file);
    const img    = new Image();
    img.onload = () => {
      let tex = dispTexRef.current;
      if (!tex) { tex = gl.createTexture()!; dispTexRef.current = tex; }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      URL.revokeObjectURL(objUrl);
      hasDispRef.current = true;
      warpSrcRef.current = 1;           // switch to image-disp mode immediately
      setDispImgName(file.name);
      setWarpSrc(1);
      needsRenderRef.current = true;
    };
    img.src = objUrl;
    e.target.value = '';
  }, []);

  // ── Holo source image: load into TEXTURE3 ────────────────────────────────
  const handleHoloImage = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const gl = glRef.current;
    if (!gl) return;
    const objUrl = URL.createObjectURL(file);
    const img    = new Image();
    img.onload = () => {
      if (!holoImgTexRef.current) holoImgTexRef.current = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, holoImgTexRef.current);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      URL.revokeObjectURL(objUrl);
      holoImgBlobRef.current   = img;
      holoImgActiveRef.current = true;
      setHoloImgName(file.name);
      needsRenderRef.current = true;
    };
    img.src = objUrl;
    e.target.value = '';
  }, []);

  const clearHoloImage = useCallback(() => {
    holoImgActiveRef.current = false;
    holoImgBlobRef.current   = null;
    setHoloImgName(null);
    needsRenderRef.current = true;
  }, []);

  // ── Still-image JPEG export ────────────────────────────────────────────────
  // ── Tile PNG export — direct, no preview step ─────────────────────────────
  // Output size: 2 × min(viewport) × dpr, clamped to 4096.
  // Source: WebGL canvas read directly (preserveDrawingBuffer on).
  // No JPEG intermediate — pure 2D pixel copy → PNG.
  const saveTile = useCallback(async () => {
    const src = canvasRef.current;
    if (!src) return;

    const dpr  = window.devicePixelRatio || 1;
    // WebGL canvas is already in physical pixels (innerWidth*dpr × innerHeight*dpr)
    const srcS = Math.min(src.width, src.height);        // largest square that fits
    const cell = Math.min(srcS, 2048);                   // so 2*cell ≤ 4096
    const ox   = Math.floor((src.width  - srcS) / 2);
    const oy   = Math.floor((src.height - srcS) / 2);

    // Step 1 — crop centre square, scale to cell×cell, pure 2D blit (no JPEG)
    const tmp  = document.createElement('canvas');
    tmp.width  = cell; tmp.height = cell;
    tmp.getContext('2d')!.drawImage(src, ox, oy, srcS, srcS, 0, 0, cell, cell);

    // Step 2 — compose 2×2 four-quadrant mirror tile
    const out  = document.createElement('canvas');
    out.width  = cell * 2; out.height = cell * 2;
    const ctx  = out.getContext('2d')!;
    // TL — original
    ctx.drawImage(tmp, 0, 0);
    // TR — flip horizontal
    ctx.save(); ctx.translate(cell * 2, 0); ctx.scale(-1, 1); ctx.drawImage(tmp, 0, 0); ctx.restore();
    // BL — flip vertical
    ctx.save(); ctx.translate(0, cell * 2); ctx.scale(1, -1); ctx.drawImage(tmp, 0, 0); ctx.restore();
    // BR — flip both axes
    ctx.save(); ctx.translate(cell * 2, cell * 2); ctx.scale(-1, -1); ctx.drawImage(tmp, 0, 0); ctx.restore();

    await saveCanvasAs(out, 'Fractal Tile', `fractal-tile-${Date.now()}.png`, 'image/png');
    setStatus('Tile saved.');
    setTimeout(() => setStatus(''), 3000);
  }, []);

  const saveJpeg = useCallback(async () => {
    if (savingPhoto) return;
    const gl     = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas) return;
    setSavingPhoto(true);
    setPhotoInfo('Preparing full-resolution JPEG…');
    try {
      // Finish a queued Finalize before capture, including a quick Photo tap
      // immediately after Finalize. Photo from draft also prepares full quality.
      if (isDraftRef.current || pendingFinalizeRef.current) {
        finalize();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      if (gl.isContextLost()) throw new Error('The graphics context was lost.');
      // Pause only after the full-resolution frame has been submitted.
      renderPausedRef.current = true;
      // Read raw pixels from WebGL — canvas.toBlob() on a WebGL canvas returns
      // a black image on iOS Safari even with preserveDrawingBuffer:true.
      // gl.readPixels() is the only reliable path on iOS.
      const w  = canvas.width;
      const h  = canvas.height;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // WebGL reads bottom-to-top; flip to a normal 2D canvas
      const c2d  = document.createElement('canvas');
      c2d.width  = w; c2d.height = h;
      const ctx  = c2d.getContext('2d')!;
      const img  = new ImageData(new Uint8ClampedArray(px.buffer), w, h);
      ctx.putImageData(img, 0, 0);
      // Flip vertically
      const flipped = document.createElement('canvas');
      flipped.width = w; flipped.height = h;
      const fc = flipped.getContext('2d')!;
      fc.save(); fc.translate(0, h); fc.scale(1, -1);
      fc.drawImage(c2d, 0, 0); fc.restore();
      // Watermark — lower-right signature, skipped for insiders
      if (!isInsider) {
        const margin = Math.max(10, Math.floor(w * 0.015));
        const fontSize = Math.max(14, Math.floor(w * 0.02));
        fc.save();
        fc.font = `${fontSize}px Inter, Arial, sans-serif`;
        fc.textAlign = 'right';
        fc.textBaseline = 'bottom';
        fc.shadowColor = 'rgba(0,0,0,0.85)';
        fc.shadowBlur = 10;
        fc.shadowOffsetX = 1;
        fc.shadowOffsetY = 1;
        fc.fillStyle = 'rgba(255,255,255,0.60)';
        fc.fillText("AWL Creative Suite / Alan LaBudde '26", w - margin, h - margin);
        fc.restore();
      }
      // Export as JPEG blob from the 2D canvas (safe on iOS)
      const blob = await new Promise<Blob | null>(res => flipped.toBlob(res, 'image/jpeg', 1.0));
      if (!blob) throw new Error('JPEG encoding failed.');
      const size = `${w} × ${h} px`;
      const file = new File([blob], `fractal-${w}x${h}-${Date.now()}.jpg`, { type: 'image/jpeg' });
      setPhotoInfo(`JPEG prepared · ${size}`);
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Semi Custom Fractal' });
          setPhotoInfo(`Photo shared · ${size}`);
          setStatus(`Photo shared · ${size}`);
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') {
            setPhotoInfo(`Save cancelled · ${size} image retained`);
            setStatus('Save cancelled. Full-resolution image retained.');
          } else {
            throw error;
          }
        }
      } else {
        const url = URL.createObjectURL(file);
        const a   = document.createElement('a');
        a.href = url; a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        setPhotoInfo(`JPEG downloaded · ${size}`);
        setStatus(`JPEG downloaded · ${size}`);
      }
    } catch (error) {
      console.error('Fractal photo save failed:', error);
      setPhotoInfo('Save failed · image retained');
      setStatus(`Photo save failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      // Capture completion is not an edit. Keep the finalized canvas at full
      // quality, including when returning from the native iPad share sheet.
      renderPausedRef.current = false;
      restartLoopRef.current(true);
      setSavingPhoto(false);
      setTimeout(() => setStatus(''), 3000);
    }
  }, [savingPhoto, finalize, isInsider]);

  // ── Custom preset management ───────────────────────────────────────────────
  // ── SINGLE SOURCE OF TRUTH for preset fields ──────────────────────────────
  // To add a new field: add it here AND in loadCustomPreset below (with ?? default).
  const buildPresetSnapshot = useCallback((): Omit<SavedPreset, 'name'> => ({
    splice: { ...splice, steps: [...splice.steps] },
    detailReveal,
    formula,
    cx: centerRef.current.x, cy: centerRef.current.y, zoom: zoomRef.current,
    viewAngle: viewAngleRef.current, zoomStep,
    // Fractal core
    hueShift, stripes, boxFoldR, boxFoldR2, power, jmBlend, cScale,
    poleC, poleStr, poleRepel, rotateAngle, rotateAcc, spiralN, maxIter,
    nFold, jacobiM, minkP, angleSnapMode, snapStrength, gridSnapSize,
    slotA2, slotB2, formulaBlend, foldDyn, stateBlend,
    domainWarp, seedNoise, escapeDither, colorDither,
    // Color
    palette, bandFreq, colorRemap, gamutCompress, phiStripe, oklabHue, colorWarpStr,
    mapActive, mapN, mapAngleWeight, mapSym, mapColors: [...mapColors],
    uvdActive, uvdStr,
    interiorMode, interiorStr, interiorScale,
    // Orbit traps
    orbitTrapActive, extTrapBlend, juliaTrapCx, juliaTrapCy,
    winWidth, targetScale, angleBlend, noiseBin, noiseFade,
    autoMorph,
    // Grid overlay 1
    gridActive, gridWiggle, gridScale, gridDepth, gridLineW, gridOpacity, gridPx,
    // Grid overlay 2
    grid2Active, grid2Wiggle, grid2Base, grid2Thresh, grid2Depth, grid2LineW, grid2Opacity,
    // Displacement warp
    warpActive, warpSrc, warpStr, warpBlend,
    // Holographic overlay
    holoActive, holoStr, phaseEchoStr, holoDecay, holoZoom, holoDrift,
    holoRot, holoChroma, holoContrast, holoImgBlend,
    // Gray-Scott / Turing
    gsActive, gsFeed, gsKill, gsInvert, gsOpacity, gsBackground,
    // Polar Chrome
    pcActive, pcMagnitude, pcFine, pcCoarseness, pcNoiseThresh, pcFlatThresh,
    pcFlatStr, pcBlend, pcLocalGrad, pcBorderGate, pcReflectAngle,
    // Other
    paperWarp,
    // 4D Quaternion Explorer
    quatMode, quatSolid, quatSliceZ, quatSliceW, quatCz, quatCw, quatDepth,
  }), [formula, zoomStep, hueShift, stripes, boxFoldR, boxFoldR2, power, jmBlend, cScale,
      poleC, poleStr, poleRepel, rotateAngle, rotateAcc, spiralN, maxIter,
      nFold, jacobiM, minkP, angleSnapMode, snapStrength, gridSnapSize,
      slotA2, slotB2, formulaBlend, foldDyn, stateBlend,
      domainWarp, seedNoise, escapeDither, colorDither,
       palette, bandFreq, colorRemap, gamutCompress, phiStripe, oklabHue, colorWarpStr, detailReveal, splice,
       mapActive, mapN, mapAngleWeight, mapSym, mapColors, uvdActive, uvdStr,
      interiorMode, interiorStr, interiorScale,
      orbitTrapActive, extTrapBlend, juliaTrapCx, juliaTrapCy,
      winWidth, targetScale, angleBlend, noiseBin, noiseFade, autoMorph,
      gridActive, gridWiggle, gridScale, gridDepth, gridLineW, gridOpacity, gridPx,
      grid2Active, grid2Wiggle, grid2Base, grid2Thresh, grid2Depth, grid2LineW, grid2Opacity,
      warpActive, warpSrc, warpStr, warpBlend,
      holoActive, holoStr, phaseEchoStr, holoDecay, holoZoom, holoDrift,
      holoRot, holoChroma, holoContrast, holoImgBlend,
      gsActive, gsFeed, gsKill, gsInvert, gsOpacity, gsBackground,
      pcActive, pcMagnitude, pcFine, pcCoarseness, pcNoiseThresh, pcFlatThresh,
      pcFlatStr, pcBlend, pcLocalGrad, pcBorderGate, pcReflectAngle, paperWarp,
      quatMode, quatSolid, quatSliceZ, quatSliceW, quatCz, quatCw, quatDepth]);

  // Capture factory settings before the session-restore effects run. Missing
  // fields in older presets must not inherit the currently active experiment.
  const presetDefaultsRef = useRef<Omit<SavedPreset, 'name'> | null>(null);
  if (presetDefaultsRef.current === null) presetDefaultsRef.current = buildPresetSnapshot();

  const saveCustomPreset = useCallback(() => {
    setSaveModalName('');
    setShowSaveModal(true);
  }, []);

  const confirmSavePreset = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const preset: SavedPreset = { name: trimmed, ...buildPresetSnapshot() };
    const updated = [...customPresets.filter(p => p.name !== trimmed), preset];
    setCustomPresets(updated);
    localStorage.setItem('scf-custom-presets', JSON.stringify(updated));
    setSelectedPreset(trimmed);
    setShowSaveModal(false);
    setStatus(`Saved "${trimmed}".`);
    setTimeout(() => setStatus(''), 2000);
  }, [buildPresetSnapshot, customPresets]);

  const restorePreset = useCallback((preset: SavedPreset) => {
    const p = { ...presetDefaultsRef.current!, ...preset };
    playbackRef.current = false;
    setIsPlaying(false);
    rotateDirectionRef.current = 0;
    const restoredFormula = { ...DEFAULT_FORMULA, ...p.formula };
    formulaRef.current = restoredFormula;
    setFormula(restoredFormula);
    setJuliaC({ x: restoredFormula.juliaCx, y: restoredFormula.juliaCy });
    // Restore view position
    const cx = p.cx ?? 0; const cy = p.cy ?? 0; const zoom = p.zoom ?? 0.35;
    centerRef.current = { x: cx, y: cy }; targetCenterRef.current = { x: cx, y: cy };
    zoomRef.current = zoom; targetZoomRef.current = zoom; needsRenderRef.current = true;
    // ── PRESET LOAD: add new fields here with ?? default fallback ─────────────
    if (p.hueShift    !== undefined) setHueShift(p.hueShift);
    if (p.stripes     !== undefined) setStripes(p.stripes);
    if (p.palette     !== undefined) { setPalette(p.palette);         paletteRef.current        = p.palette; }
    if (p.bandFreq    !== undefined) { setBandFreq(p.bandFreq);       bandFreqRef.current       = p.bandFreq; }
    if (p.colorRemap  !== undefined) { setColorRemap(p.colorRemap);   colorRemapRef.current     = p.colorRemap; }
    if (p.phiStripe   !== undefined) { setPhiStripe(p.phiStripe);     phiStripeRef.current      = p.phiStripe; }
    if (p.boxFoldR    !== undefined) setBoxFoldR(p.boxFoldR);
    if (p.boxFoldR2   !== undefined) setBoxFoldR2(p.boxFoldR2);
    if (p.gridSnapSize !== undefined) { setGridSnapSize(p.gridSnapSize); gridSnapSizeRef.current = p.gridSnapSize; }
    if (p.power       !== undefined) setPower(p.power);
    if (p.jmBlend     !== undefined) setJmBlend(p.jmBlend);
    if (p.cScale      !== undefined) setCScale(p.cScale);
    if (p.poleC       !== undefined) setPoleC(p.poleC);
    if (p.poleStr     !== undefined) setPoleStr(p.poleStr);
    if (p.poleRepel   !== undefined) setPoleRepel(p.poleRepel);
    if (p.rotateAngle !== undefined) setRotateAngle(p.rotateAngle);
    if (p.rotateAcc   !== undefined) setRotateAcc(p.rotateAcc);
    if (p.spiralN     !== undefined) setSpiralN(p.spiralN);
    if (p.nFold         !== undefined) { setNFold(p.nFold);               nFoldRef.current          = p.nFold; }
    if (p.angleSnapMode !== undefined) { setAngleSnapMode(p.angleSnapMode); angleSnapModeRef.current = p.angleSnapMode; }
    if (p.snapStrength  !== undefined) { setSnapStrength(p.snapStrength);  snapStrengthRef.current   = p.snapStrength; }
    if (p.jacobiM       !== undefined) { setJacobiM(p.jacobiM);            jacobiMRef.current        = p.jacobiM; }
    if (p.minkP         !== undefined) { setMinkP(p.minkP);                minkPRef.current          = p.minkP; }
    if (p.gamutCompress    !== undefined) { setGamutCompress(p.gamutCompress);       gamutRef.current           = p.gamutCompress; }
    if (p.oklabHue         !== undefined) { setOklabHue(p.oklabHue);                oklabHueRef.current        = p.oklabHue; }
    if (p.colorWarpStr     !== undefined) { setColorWarpStr(p.colorWarpStr);        colorWarpStrRef.current    = p.colorWarpStr; }
    mapActiveRef.current = p.mapActive ?? false; setMapActive(mapActiveRef.current);
    mapNRef.current = p.mapN ?? 5; setMapN(mapNRef.current);
    mapAngleWeightRef.current = p.mapAngleWeight ?? 0; setMapAngleWeight(mapAngleWeightRef.current);
    mapSymRef.current = p.mapSym ?? 4; setMapSym(mapSymRef.current);
    mapColorsRef.current = [...(p.mapColors ?? MAP_NATURAL)]; setMapColors(mapColorsRef.current);
    uvdActiveRef.current = p.uvdActive ?? false; setUvdActive(uvdActiveRef.current);
    uvdStrRef.current = p.uvdStr ?? 0.3; setUvdStr(uvdStrRef.current);
    const restoredSplice = normalizeSplice(p.splice, SLOT_A_OPTIONS.map(option => option.value));
    if (spliceRef.current.enabled || restoredSplice.enabled) forceRenderRef.current = true;
    spliceRef.current = restoredSplice;
    spliceStepsRef.current = compileSpliceSteps(restoredSplice);
    setSplice(restoredSplice);
    setDetailReveal(p.detailReveal ?? false);
    detailRevealRef.current = p.detailReveal ?? false;
    if (p.orbitTrapActive  !== undefined) { setOrbitTrapActive(p.orbitTrapActive);  orbitTrapActiveRef.current = p.orbitTrapActive; }
    if (p.extTrapBlend     !== undefined) { setExtTrapBlend(p.extTrapBlend);        extTrapBlendRef.current    = p.extTrapBlend; }
    if (p.autoMorph        !== undefined) { setAutoMorph(p.autoMorph);              autoMorphRef.current       = p.autoMorph; }
    if (p.stateBlend       !== undefined) { setStateBlend(p.stateBlend);            stateBlendRef.current      = p.stateBlend; }
    if (p.domainWarp       !== undefined) { setDomainWarp(p.domainWarp);            domainWarpRef.current      = p.domainWarp; }
    if (p.seedNoise        !== undefined) { setSeedNoise(p.seedNoise);              seedNoiseRef.current       = p.seedNoise; }
    if (p.escapeDither     !== undefined) { setEscapeDither(p.escapeDither);        escapeDitherRef.current    = p.escapeDither; }
    if (p.colorDither      !== undefined) { setColorDither(p.colorDither);          colorDitherRef.current     = p.colorDither; }
    if (p.maxIter          !== undefined) { setMaxIter(p.maxIter);                  maxIterRef.current         = p.maxIter; }
    // Orbit trap extras
    if (p.juliaTrapCx   !== undefined) { setJuliaTrapCx(p.juliaTrapCx);   juliaTrapCxRef.current   = p.juliaTrapCx; }
    if (p.juliaTrapCy   !== undefined) { setJuliaTrapCy(p.juliaTrapCy);   juliaTrapCyRef.current   = p.juliaTrapCy; }
    if (p.winWidth      !== undefined) { setWinWidth(p.winWidth);         winWidthRef.current       = p.winWidth; }
    if (p.targetScale   !== undefined) { setTargetScale(p.targetScale);   targetScaleRef.current    = p.targetScale; }
    if (p.angleBlend    !== undefined) { setAngleBlend(p.angleBlend);     angleBlendRef.current     = p.angleBlend; }
    if (p.noiseBin      !== undefined) { setNoiseBin(p.noiseBin);         noiseBinRef.current       = p.noiseBin; }
    if (p.noiseFade     !== undefined) { setNoiseFade(p.noiseFade);       noiseFadeRef.current      = p.noiseFade; }
    // Grid overlay 1
    if (p.gridActive  !== undefined) { setGridActive(p.gridActive);     gridActiveRef.current   = p.gridActive; }
    if (p.gridWiggle  !== undefined) { setGridWiggle(p.gridWiggle);     gridWiggleRef.current   = p.gridWiggle; }
    if (p.gridScale   !== undefined) { setGridScale(p.gridScale);       gridScaleRef.current    = p.gridScale; }
    if (p.gridDepth   !== undefined) { setGridDepth(p.gridDepth);       gridDepthRef.current    = p.gridDepth; }
    if (p.gridLineW   !== undefined) { setGridLineW(p.gridLineW);       gridLineWRef.current    = p.gridLineW; }
    if (p.gridOpacity !== undefined) { setGridOpacity(p.gridOpacity);   gridOpacityRef.current  = p.gridOpacity; }
    if (p.gridPx      !== undefined) { setGridPx(p.gridPx);             gridPxRef.current       = p.gridPx; }
    // Grid overlay 2
    if (p.grid2Active  !== undefined) { setGrid2Active(p.grid2Active);   grid2ActiveRef.current  = p.grid2Active; }
    if (p.grid2Wiggle  !== undefined) { setGrid2Wiggle(p.grid2Wiggle);   grid2WiggleRef.current  = p.grid2Wiggle; }
    if (p.grid2Base    !== undefined) { setGrid2Base(p.grid2Base);       grid2BaseRef.current    = p.grid2Base; }
    if (p.grid2Thresh  !== undefined) { setGrid2Thresh(p.grid2Thresh);   grid2ThreshRef.current  = p.grid2Thresh; }
    if (p.grid2Depth   !== undefined) { setGrid2Depth(p.grid2Depth);     grid2DepthRef.current   = p.grid2Depth; }
    if (p.grid2LineW   !== undefined) { setGrid2LineW(p.grid2LineW);     grid2LineWRef.current   = p.grid2LineW; }
    if (p.grid2Opacity !== undefined) { setGrid2Opacity(p.grid2Opacity); grid2OpacityRef.current = p.grid2Opacity; }
    // Displacement warp
    if (p.warpActive !== undefined) { setWarpActive(p.warpActive); warpActiveRef.current = p.warpActive; }
    if (p.warpSrc    !== undefined) { setWarpSrc(p.warpSrc);       warpSrcRef.current    = p.warpSrc; }
    if (p.warpStr    !== undefined) { setWarpStr(p.warpStr);       warpStrRef.current    = p.warpStr; }
    if (p.warpBlend  !== undefined) { setWarpBlend(p.warpBlend);   warpBlendRef.current  = p.warpBlend; }
    // Holographic overlay
    if (p.holoActive   !== undefined) { setHoloActive(p.holoActive);     holoActiveRef.current   = p.holoActive; }
    if (p.holoStr      !== undefined) { setHoloStr(p.holoStr);           holoStrRef.current      = p.holoStr; }
    if (p.phaseEchoStr !== undefined) { setPhaseEchoStr(p.phaseEchoStr); phaseEchoStrRef.current = p.phaseEchoStr; }
    if (p.holoDecay    !== undefined) { setHoloDecay(p.holoDecay);       holoDecayRef.current    = p.holoDecay; }
    if (p.holoZoom     !== undefined) { setHoloZoom(p.holoZoom);         holoZoomRef.current     = p.holoZoom; }
    if (p.holoDrift    !== undefined) { setHoloDrift(p.holoDrift);       holoDriftRef.current    = p.holoDrift; }
    if (p.holoRot      !== undefined) { setHoloRot(p.holoRot);           holoRotRef.current      = p.holoRot; }
    if (p.holoChroma   !== undefined) { setHoloChroma(p.holoChroma);     holoChromaRef.current   = p.holoChroma; }
    if (p.holoContrast !== undefined) { setHoloContrast(p.holoContrast); holoContrastRef.current = p.holoContrast; }
    if (p.holoImgBlend !== undefined) { setHoloImgBlend(p.holoImgBlend); holoImgBlendRef.current = p.holoImgBlend; }
    // Gray-Scott / Turing
    if (p.gsActive     !== undefined) { setGsActive(p.gsActive);         gsActiveRef.current     = p.gsActive; }
    if (p.gsFeed       !== undefined) { setGsFeed(p.gsFeed);             gsFeedRef.current       = p.gsFeed; }
    if (p.gsKill       !== undefined) { setGsKill(p.gsKill);             gsKillRef.current       = p.gsKill; }
    if (p.gsInvert     !== undefined) { setGsInvert(p.gsInvert);         gsInvertRef.current     = p.gsInvert; }
    if (p.gsOpacity    !== undefined) { setGsOpacity(p.gsOpacity);       gsOpacityRef.current    = p.gsOpacity; }
    if (p.gsBackground !== undefined) { setGsBackground(p.gsBackground); gsBackgroundRef.current = p.gsBackground; }
    // Polar Chrome
    if (p.pcActive       !== undefined) { setPcActive(p.pcActive);           pcActiveRef.current       = p.pcActive; }
    if (p.pcMagnitude    !== undefined) { setPcMagnitude(p.pcMagnitude);     pcMagnitudeRef.current    = p.pcMagnitude; }
    if (p.pcFine         !== undefined) { setPcFine(p.pcFine);               pcFineRef.current         = p.pcFine; }
    if (p.pcCoarseness   !== undefined) { setPcCoarseness(p.pcCoarseness);   pcCoarsenessRef.current   = p.pcCoarseness; }
    if (p.pcNoiseThresh  !== undefined) { setPcNoiseThresh(p.pcNoiseThresh); pcNoiseThreshRef.current  = p.pcNoiseThresh; }
    if (p.pcFlatThresh   !== undefined) { setPcFlatThresh(p.pcFlatThresh);   pcFlatThreshRef.current   = p.pcFlatThresh; }
    if (p.pcFlatStr      !== undefined) { setPcFlatStr(p.pcFlatStr);         pcFlatStrRef.current      = p.pcFlatStr; }
    if (p.pcBlend        !== undefined) { setPcBlend(p.pcBlend);             pcBlendRef.current        = p.pcBlend; }
    if (p.pcLocalGrad    !== undefined) { setPcLocalGrad(p.pcLocalGrad);     pcLocalGradRef.current    = p.pcLocalGrad; }
    if (p.pcBorderGate   !== undefined) { setPcBorderGate(p.pcBorderGate);   pcBorderGateRef.current   = p.pcBorderGate; }
    if (p.pcReflectAngle !== undefined) { setPcReflectAngle(p.pcReflectAngle); pcReflectAngleRef.current = p.pcReflectAngle; }
    // Other
    if (p.paperWarp !== undefined) { setPaperWarp(p.paperWarp); paperWarpRef.current = p.paperWarp; }
    // 4D Quaternion Explorer
    if (p.quatMode   !== undefined) { setQuatMode(p.quatMode);     quatModeRef.current   = p.quatMode; }
    if (p.quatSolid  !== undefined) { setQuatSolid(p.quatSolid);   quatSolidRef.current  = p.quatSolid; }
    if (p.quatSliceZ !== undefined) { setQuatSliceZ(p.quatSliceZ); quatSliceZRef.current = p.quatSliceZ; }
    if (p.quatSliceW !== undefined) { setQuatSliceW(p.quatSliceW); quatSliceWRef.current = p.quatSliceW; }
    if (p.quatCz     !== undefined) { setQuatCz(p.quatCz);         quatCzRef.current     = p.quatCz; }
    if (p.quatCw     !== undefined) { setQuatCw(p.quatCw);         quatCwRef.current     = p.quatCw; }
    if (p.quatDepth  !== undefined) { setQuatDepth(p.quatDepth);   quatDepthRef.current  = p.quatDepth; }
    // Always apply (default for old presets that lack these fields)
    const nextAngle = p.viewAngle ?? 0;
    viewAngleRef.current = nextAngle; setViewAngle(nextAngle);
    setSlotA2(p.slotA2 ?? 0); setSlotB2(p.slotB2 ?? 0);
    const nextFB = p.formulaBlend ?? 0;
    formulaBlendRef.current = nextFB; setFormulaBlend(nextFB);
    setFoldDyn(p.foldDyn ?? 0);
    const nextZS = p.zoomStep ?? 3.0;
    setZoomStep(nextZS); zoomStepRef.current = nextZS;
    const nextIM = p.interiorMode ?? 0;
    interiorModeRef.current = nextIM; setInteriorMode(nextIM);
    const nextIS = p.interiorStr ?? 0.8;
    interiorStrRef.current = nextIS; setInteriorStr(nextIS);
    const nextISc = p.interiorScale ?? 0.5;
    interiorScaleRef.current = nextISc; setInteriorScale(nextISc);
    setSelectedPreset(p.name);
    forceRenderRef.current = true;
    needsRenderRef.current = true;
  }, []);

  const restoreOrdinaryPreset = useCallback((overrides: Partial<SavedPreset> = {}) => {
    // Quick Starts and Reset are complete starting points, not just Slot A edits.
    // Retain the user's SPLICE recipe for later, but don't run it over the preset.
    restorePreset({
      ...presetDefaultsRef.current!,
      ...overrides,
      name: '',
      formula: overrides.formula ?? { ...DEFAULT_FORMULA },
      splice: { ...spliceRef.current, enabled: false },
    });
    isingActiveRef.current = false;
    setIsingActive(false);
    pcDebugRef.current = false;
    setPcDebugWhite(false);
  }, [restorePreset]);

  const loadCustomPreset = useCallback((name: string) => {
    const preset = customPresets.find(p => p.name === name);
    if (preset) restorePreset(preset);
  }, [customPresets, restorePreset]);

  const deleteCustomPreset = useCallback(() => {
    if (!selectedPreset) return;
    const updated = customPresets.filter(p => p.name !== selectedPreset);
    setCustomPresets(updated);
    localStorage.setItem('scf-custom-presets', JSON.stringify(updated));
    setSelectedPreset('');
    setStatus(`Deleted "${selectedPreset}".`);
    setTimeout(() => setStatus(''), 2000);
  }, [selectedPreset, customPresets]);

  // ── Formula string for display ─────────────────────────────────────────────
  const spliceFormulaLabel = (value: number) => SLOT_A_OPTIONS.find(option => option.value === value)?.label ?? String(value);
  const spliceSummary = `SPLICE ${splice.steps.map(step => typeof step === 'number' ? spliceFormulaLabel(step) : step).join('→')} (F=${spliceFormulaLabel(splice.formulaF)}, G=${spliceFormulaLabel(splice.formulaG)})`;
  const spliceUsedFormulas = splice.steps.map(step => resolveSpliceStep(splice, step));
  const formulaStr = `${splice.enabled && quatMode === 0 ? spliceSummary : (SLOT_A_OPTIONS.find(o => o.value === formula.slotA)?.label ?? formula.slotA)} ${SLOT_B_OPTIONS[formula.slotB].label}${formula.slotC > 0 ? ' ' + SLOT_C_OPTIONS[formula.slotC].label : ''}${(formula.slotC2 ?? 0) > 0 ? '›' + SLOT_C_OPTIONS[formula.slotC2!].label : ''}${(formula.slotD ?? 0) > 0 ? ' D:' + SLOT_D_OPTIONS[formula.slotD].label : ''}`;

  // ── Cleanup ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      renderSchedulerRef.current?.dispose();
      clearTimeout(recordingTimerRef.current);
      for (const timer of [finalizeTimerRef.current, singleClickTimerRef.current,
        sessionSaveTimerRef.current, undoTimerRef.current, dialogueTimerRef.current,
        bonusTimerRef.current, freezeAutoRef.current]) {
        if (timer) clearTimeout(timer);
      }
      if (freezeTickRef.current) clearInterval(freezeTickRef.current);
    };
  }, []);

  // ── Render ──────────────────────────────────────────────────────────────────
  const zoomLabel = currentZoom < 10 ? currentZoom.toFixed(2) : currentZoom < 10000 ? Math.round(currentZoom).toLocaleString() : currentZoom.toExponential(2);


  const helperLines = useMemo(() => {
    const lines: string[] = [];
    if (formula.slotA !== 0)           lines.push(`Slot A: ${SLOT_A_OPTIONS.find(o => o.value === formula.slotA)?.label ?? formula.slotA}`);
    if (formula.slotB !== 0)           lines.push(`Slot B: ${SLOT_B_OPTIONS[formula.slotB]?.label ?? formula.slotB}`);
    if (formula.slotC !== 0)           lines.push(`Slot C: ${SLOT_C_OPTIONS[formula.slotC]?.label ?? formula.slotC}`);
    if ((formula.slotC2 ?? 0) !== 0)   lines.push(`Slot C2: ${SLOT_C_OPTIONS[formula.slotC2 ?? 0]?.label ?? formula.slotC2}`);
    if ((formula.slotD ?? 0) !== 0)    lines.push(`Slot D: ${SLOT_D_OPTIONS[formula.slotD ?? 0]?.label ?? formula.slotD}`);
    if (formula.mode !== 'mandelbrot') lines.push(`Mode: ${formula.mode} · c (${formula.juliaCx.toFixed(3)}, ${formula.juliaCy.toFixed(3)})`);
    if (formula.behDist)      lines.push('Behavior: distance blend');
    if (formula.behAlt)       lines.push('Behavior: alternating');
    if (formula.behFold)      lines.push('Behavior: fold |Re|');
    if (formula.behLogPolar)  lines.push('Behavior: log-polar');
    if (formula.behZoomJump)  lines.push('Behavior: zoom jump');
    if (formula.behEscape)    lines.push('Behavior: escape hybrid');
    if (formula.behManhattan) lines.push(`Behavior: Manhattan ${(formula.manhattanBlend * 100).toFixed(0)}%`);
    if (formula.behChebyshev) lines.push(`Behavior: Chebyshev ${(formula.chebyshevBlend * 100).toFixed(0)}%`);
    if (formula.behPolygon)   lines.push(`Behavior: polygon (${formula.polygonSides} sides)`);
    if (palette !== 0)        lines.push(`Palette: ${PALETTE_NAMES[palette]}`);
    if ((stripes || phiStripe || palette === 11) && Math.abs(bandFreq - 1.0) > 0.1) lines.push(`Band density: ${bandFreq < 10 ? bandFreq.toFixed(1) : Math.round(bandFreq)}×`);
    if (hueShift > 0.02)      lines.push(`Hue shift: ${(hueShift * 360).toFixed(0)}°`);
    if (stripes)              lines.push('Stripes: on');
    if (phiStripe)            lines.push('φ bands: on — quasi-periodic golden-ratio stripe spacing (Fibonacci word sequence, never repeats)');
    if (Math.abs(boxFoldR - 1.0) > 0.05 && formula.slotC === 14) lines.push(`Box-fold radius: ${boxFoldR.toFixed(2)}`);
    if (Math.abs(boxFoldR2 - 1.0) > 0.05 && (formula.slotC2 ?? 0) === 14) lines.push(`C2 box-fold r: ${boxFoldR2.toFixed(2)}`);
    if (Math.abs(power - 2.0) > 0.05 && formula.slotA === 26)   lines.push(`Power: ${power.toFixed(2)}`);
    if (jmBlend > 0.02) lines.push(`Julia↔Mandel blend: ${(jmBlend * 100).toFixed(0)}%`);
    if (Math.abs(cScale - 1.0) > 0.02) lines.push(`c-scale: ×${cScale.toFixed(2)}`);
    if (formula.slotC === 4 && poleStr > 0.01) lines.push(`Gravity strength: ${poleStr.toFixed(2)}`);
    if (slotA2 !== 0 || slotB2 !== 0)  lines.push(`Evolution: A₂=${SLOT_A_OPTIONS.find(o => o.value === slotA2)?.label} / B₂=${SLOT_B_OPTIONS[slotB2]?.label}`);
    if (formulaBlend > 0.02) lines.push(`Formula blend: ${(formulaBlend * 100).toFixed(0)}%`);
    if (foldDyn > 0.02 && formula.slotC === 14) lines.push(`Fold dynamics: ${(foldDyn * 100).toFixed(0)}%`);
    if (maxIter > 200)        lines.push(`Iterations: ${maxIter}`);
    if (holoActive)           lines.push(`Holographic feedback ON — previous frame folds into c each iteration${warpActive ? '; Warp Image absorbed into the loop' : ''}.`);
    if ((formula.slotD ?? 0) === 7) lines.push(`Phase Echo active — view angle & zoom act as carrier frequencies, rotating local iterations in sync with the global frame.`);
    if (splice.enabled) lines.push(`${spliceSummary} — repeating base-operation sequence; legacy base alternation/blending bypassed.`);
    if (lines.length === 0)   lines.push('Default settings — try changing Slot A or B');
    return lines;
  }, [formula, hueShift, stripes, palette, bandFreq, boxFoldR, power, jmBlend, cScale, poleStr, slotA2, slotB2, formulaBlend, foldDyn, maxIter, holoActive, warpActive, splice]);

  // ── Synopsis: all parameters changed from defaults ──────────────────────────
  const synopsisGroups = useMemo(() => {
    type Group = { group: string; lines: string[] };
    const out: Group[] = [];
    const slotALabel = (v: number) => SLOT_A_OPTIONS.find(o => o.value === v)?.label ?? `A${v}`;
    const slotBLabel = (v: number) => SLOT_B_OPTIONS[v]?.label ?? `B${v}`;
    const slotCLabel = (v: number) => SLOT_C_OPTIONS[v]?.label ?? `C${v}`;
    const ANGLE_NAMES = ['90°','45°','30°','φ°'];
    const INT_NAMES   = ['black (default)','orbit trap','angle','blend'];

    // Mode & seed
    const modeLines: string[] = [];
    modeLines.push(`Mode: ${formula.mode === 'julia' ? 'Julia' : 'Mandelbrot'}`);
    if (formula.mode === 'julia')
      modeLines.push(`c = ${formula.juliaCx.toFixed(6)} + ${formula.juliaCy.toFixed(6)}i`);
    if (jmBlend > 0.01) modeLines.push(`Julia↔Mandel blend: ${(jmBlend*100).toFixed(0)}%`);
    if (Math.abs(cScale - 1.0) > 0.01) modeLines.push(`c-scale: ×${cScale.toFixed(3)}`);
    out.push({ group: 'MODE', lines: modeLines });

    // Formula slots
    const slotLines: string[] = [];
    if (splice.enabled) slotLines.push(`${spliceSummary}; repeating one base operation per iteration.`);
    slotLines.push(`A: ${slotALabel(formula.slotA)}`);
    slotLines.push(`B: ${slotBLabel(formula.slotB)}`);
    if ((formula.slotC  ?? 0) > 0) slotLines.push(`C:  ${slotCLabel(formula.slotC ?? 0)}`);
    if ((formula.slotC2 ?? 0) > 0) slotLines.push(`C2: ${slotCLabel(formula.slotC2 ?? 0)}`);
    if ((formula.slotD  ?? 0) > 0) slotLines.push(`D:  ${SLOT_D_OPTIONS[formula.slotD ?? 0]?.label ?? formula.slotD}`);
    out.push({ group: 'FORMULA SLOTS', lines: slotLines });

    // Slot-specific params (only when the slot is active)
    const sp: string[] = [];
    if (formula.slotA === 26 && Math.abs(power - 2.0) > 0.01) sp.push(`Power: ${power.toFixed(3)}`);
    if (formula.slotA === 38)  sp.push(`Jacobi m: ${jacobiM.toFixed(3)}`);
    if (formula.slotA === 39)  sp.push(`Mink p: ${minkP.toFixed(2)}`);
    if (formula.slotC === 21 || (formula.slotC2 ?? 0) === 21) sp.push(`N-fold: ${nFold}`);
    if (formula.slotC === 22 || (formula.slotC2 ?? 0) === 22)
      sp.push(`Angle snap: ${ANGLE_NAMES[angleSnapMode] ?? angleSnapMode}  str ${snapStrength.toFixed(2)}`);
    if (formula.slotC === 17 || formula.slotC === 18) sp.push(`Grid snap: ${gridSnapSize.toFixed(2)}`);
    if (formula.slotC === 4 && poleStr > 0.01) sp.push(`Pole str: ${poleStr.toFixed(3)}`);
    if (formula.slotC === 13) sp.push(`Spiral N: ${spiralN}`);
    if (formulaBlend > 0.01) sp.push(`Formula blend: ${(formulaBlend*100).toFixed(0)}%`);
    if (foldDyn > 0.01 && formula.slotC === 14) sp.push(`Fold dynamics: ${(foldDyn*100).toFixed(0)}%`);
    if (sp.length > 0) out.push({ group: 'SLOT PARAMS', lines: sp });

    // Behaviors
    const beh: string[] = [];
    if (formula.behDist)      beh.push('Distance estimator ON');
    if (formula.behAlt)       beh.push('Alternating fold ON');
    if (formula.behFold)      beh.push('Box fold ON');
    if (formula.behLogPolar)  beh.push('Log-polar ON');
    if (formula.behZoomJump)  beh.push('Zoom jump ON');
    if (formula.behEscape)    beh.push('Escape modifier ON');
    if (formula.behManhattan) beh.push(`Manhattan blend: ${(formula.manhattanBlend ?? 0.5).toFixed(2)}`);
    if (formula.behChebyshev) beh.push(`Chebyshev blend: ${(formula.chebyshevBlend ?? 0.5).toFixed(2)}`);
    if (formula.behPolygon)   beh.push(`Polygon (${formula.polygonSides ?? 6}-gon): ${(formula.polygonBlend ?? 0.5).toFixed(2)}`);
    if (formula.behPerturb)   beh.push(`Perturb λ=(${(formula.perturbLambdaR ?? 0.1).toFixed(2)},${(formula.perturbLambdaI ?? 0).toFixed(2)}) p=${formula.perturbPower ?? 2}`);
    if (formula.behBiomorph)  beh.push(`Biomorph er=${(formula.biomorphER ?? 2).toFixed(2)} m=${formula.biomorphMode ?? 0}`);
    if (formula.behBranchRoot) beh.push(`Branch root r=${(formula.branchR ?? 0.5).toFixed(2)}`);
    if (beh.length > 0) out.push({ group: 'BEHAVIORS', lines: beh });

    // Evolution
    if (slotA2 !== 0 || slotB2 !== 0)
      out.push({ group: 'EVOLUTION', lines: [`A₂: ${slotALabel(slotA2)}`, `B₂: ${slotBLabel(slotB2)}`] });

    // Iteration
    if (maxIter !== 200) out.push({ group: 'ITERATION', lines: [`Max iter: ${maxIter}`] });

    // Colour
    const col: string[] = [];
    if (palette !== 0)                     col.push(`Palette: ${PALETTE_NAMES[palette]}`);
    if (Math.abs(hueShift) > 0.005)        col.push(`Hue shift: ${(hueShift*360).toFixed(1)}°`);
    if (stripes)                           col.push('Stripes: ON');
    if (Math.abs(bandFreq - 1.0) > 0.02)  col.push(`Band freq: ${bandFreq.toFixed(2)}×`);
    if (gamutCompress)                     col.push('Gamut compress: ON');
    if (col.length > 0) out.push({ group: 'COLOUR', lines: col });

    // Interior / orbit traps
    const orb: string[] = [];
    if (interiorMode !== 0) {
      orb.push(`Interior: ${INT_NAMES[interiorMode] ?? interiorMode}`);
      orb.push(`  str ${interiorStr.toFixed(2)}  scale ${interiorScale.toFixed(2)}`);
    }
    if (orbitTrapActive)     orb.push('Orbit trap: ACTIVE');
    if (extTrapBlend > 0.01) orb.push(`Ext trap blend: ${(extTrapBlend*100).toFixed(0)}%`);
    if (orb.length > 0) out.push({ group: 'INTERIOR / ORBIT TRAPS', lines: orb });

    // Effects
    const fx: string[] = [];
    if (autoMorph)          fx.push('Auto-morph: ON');
    if (rotateAcc)          fx.push('Rotate accumulate: ON');
    if (warpActive)         fx.push(`Image warp  str=${warpStr.toFixed(2)}  blend=${warpBlend.toFixed(2)}`);
    if (holoActive)         fx.push(`Holo feedback  str=${holoStr.toFixed(2)}`);
    if (phaseEchoStr > 0.01) fx.push(`Phase echo: ${phaseEchoStr.toFixed(2)}`);
    if (fx.length > 0) out.push({ group: 'EFFECTS', lines: fx });

    return out;
  }, [formula, splice, jmBlend, cScale, power, jacobiM, minkP, nFold, angleSnapMode, snapStrength,
      gridSnapSize, poleStr, spiralN, formulaBlend, foldDyn, slotA2, slotB2,
      maxIter, palette, hueShift, stripes, bandFreq, gamutCompress,
      interiorMode, interiorStr, interiorScale, orbitTrapActive, extTrapBlend,
      autoMorph, rotateAcc, warpActive, warpStr, warpBlend, holoActive, holoStr, phaseEchoStr]);

  // ── Dialogue: show a message, optionally award bonus time ──────────────────
  const showDialogue = useCallback((text: string, bonusKey?: string, frontier?: boolean) => {
    if (dialogueTimerRef.current)  clearTimeout(dialogueTimerRef.current);
    if (bonusTimerRef.current)     clearTimeout(bonusTimerRef.current);
    setDialogue({ text, key: Date.now(), frontier });
    // Insiders get persistent dialogue — no auto-dismiss
    if (!isInsider) {
      dialogueTimerRef.current = setTimeout(() => setDialogue(null), 7000);
    }

    if (bonusKey && !bonusEarnedRef.current.has(bonusKey)) {
      bonusEarnedRef.current.add(bonusKey);
      bonusSecsRef.current += 3600;
      setBonusSecs(bonusSecsRef.current);
      const bonusMsg = BONUS_MESSAGES[bonusKey] ?? 'AWL grants you an extra hour. Enjoy.';
      bonusTimerRef.current = setTimeout(() => {
        if (dialogueTimerRef.current) clearTimeout(dialogueTimerRef.current);
        setDialogue({ text: bonusMsg, key: Date.now() });
        if (!isInsider) {
          dialogueTimerRef.current = setTimeout(() => setDialogue(null), 9000);
        }
      }, 5000);
    }
  }, [isInsider]);

  // ── Insider → unlock delayware permanently ────────────────────────────────────
  const unlockDelayware = delayware?.unlockPermanently;
  useEffect(() => {
    if (isInsider) unlockDelayware?.();
  }, [isInsider, unlockDelayware]);

  // ── Dialogue trigger: grid snap (Slot C 20) ───────────────────────────────────
  useEffect(() => {
    if (formula.slotC === 22) showDialogue(ANGLE_SNAP_DIALOGUE);
    if (formula.slotC === 20) showDialogue(GRID_SNAP_DIALOGUE);
  }, [formula.slotC, showDialogue]);

  // ── Dialogue trigger: φ bands toggle ─────────────────────────────────────────
  useEffect(() => {
    if (phiStripe) showDialogue(PHI_STRIPE_DIALOGUE);
  }, [phiStripe, showDialogue]);

  // ── Dialogue trigger: watch formula changes ───────────────────────────────────
  useEffect(() => {
    const prev = prevFormulaRef.current;
    const f    = formula;

    // Slot A change
    if (f.slotA !== prev.slotA) {
      const entry = SLOT_A_DIALOGUE[f.slotA];
      if (entry) showDialogue(entry.text, entry.bonusKey, entry.frontier);
    }
    // Slot D change (enabled or changed)
    if (f.slotD !== prev.slotD && f.slotD > 0) {
      const entry = SLOT_D_DIALOGUE[f.slotD];
      if (entry) showDialogue(entry.text, entry.bonusKey, entry.frontier);
    }
    // Behaviour toggles turning ON
    const behKeys: (keyof typeof BEH_DIALOGUE)[] = [
      'behBranchRoot','behBiomorph','behPerturb','behLogPolar','behFold',
      'behAlt','behZoomJump','behEscape','behManhattan','behChebyshev','behPolygon',
    ];
    for (const k of behKeys) {
      if ((f as Record<string,unknown>)[k] && !(prev as Record<string,unknown>)[k]) {
        const entry = BEH_DIALOGUE[k];
        if (entry) { showDialogue(entry.text, entry.bonusKey, entry.frontier); break; }
      }
    }

    prevFormulaRef.current = { ...f };
  }, [formula, showDialogue]);

  if (webglError) {
    return (
      <div style={{ position: 'fixed', inset: 0, background: '#100808', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, fontFamily: 'Inter, sans-serif', padding: 24 }}>
        <div style={{ color: '#e2c0a0', fontSize: 15, maxWidth: 560, textAlign: 'center', wordBreak: 'break-word' }}>{webglError}</div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => window.location.reload()} style={{ padding: '8px 20px', background: '#0a3a1a', color: '#44ff88', border: '1px solid #208040', borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>↺ Reload</button>
          <Link href="/"><button style={{ padding: '8px 20px', background: '#5a2a0a', color: '#f0c060', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 14 }}>← Home</button></Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden', touchAction: 'manipulation' }}>
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%',
          touchAction: 'none', cursor: panelOpen ? 'default' : isDragging ? 'grabbing' : 'grab' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        data-testid="canvas-fractal"
      />

      {/* Top-left: home + back */}
      <div style={{ position: 'absolute', top: 12, left: 12, display: 'flex', gap: 8, zIndex: 10 }}>
        <Link href="/">
          <button data-testid="button-home" style={navBtn}>
            <Home size={16} />
          </button>
        </Link>
        <button
          data-testid="button-freeze"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); toggleFreeze(); }}
          title={frozen ? `Auto-resumes after ${AUTO_FREEZE_MS/1000}s — tap to resume now` : 'Freeze rendering for a moment'}
          style={{ ...navBtn, fontSize: 10, padding: '4px 10px', minWidth: 88,
            background: frozen ? '#5a2800' : '#1a0e00cc',
            color: frozen ? '#ffb060' : '#c09040',
            border: frozen ? '1px solid #c07030' : '1px solid #4a3010',
          }}
        >
          {frozen ? `■ Frozen ${freezeSecs}s` : '■ Freeze'}
        </button>
        <button
          data-testid="button-back"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); if (journeyLen > 1) goBack(); }}
          disabled={journeyLen <= 1}
          style={{ ...navBtn, opacity: journeyLen <= 1 ? 0.6 : 1 }}
          title="Step back"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          data-testid="button-home-fractal"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); if (journeyLen > 1) goHome(); }}
          disabled={journeyLen <= 1}
          style={{ ...navBtn, fontSize: 10, padding: '4px 8px', opacity: journeyLen <= 1 ? 0.6 : 1 }}
          title="Reset view"
        >
          ⌂ reset
        </button>
        <button
          data-testid="button-undo"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); if (undoLen > 0) handleUndo(); }}
          disabled={undoLen === 0}
          title={undoLen === 0 ? 'Undo (nothing to undo)' : `Undo last parameter change (${undoLen} steps)`}
          style={{ ...navBtn, fontSize: 15, padding: '3px 8px',
            opacity: undoLen === 0 ? 0.6 : 1,
            ...(undoLen > 0 ? {
              background: '#2a0000cc', color: '#ff4040',
              border: '1px solid #cc2020',
              boxShadow: '0 0 6px #ff404055',
            } : {})
          }}
        >
          ⟲
        </button>
        <button
          data-testid="button-redo"
          onPointerDown={e => { e.preventDefault(); e.stopPropagation(); if (redoLen > 0) handleRedo(); }}
          disabled={redoLen === 0}
          title={redoLen === 0 ? 'Redo (nothing to redo)' : `Redo (${redoLen} steps)`}
          style={{ ...navBtn, fontSize: 15, padding: '3px 8px', opacity: redoLen === 0 ? 0.6 : 1 }}
        >
          ⟳
        </button>
        {/* Restart / unstick — forces the render loop back to life with current settings */}
        <button
          data-testid="button-restart-loop"
          onPointerDown={e => {
            e.preventDefault();
            renderPausedRef.current = false;
            renderSchedulerRef.current?.cancel();
            needsRenderRef.current = true;
            forceRenderRef.current = true;
            restartLoopRef.current();
          }}
          title="Restart render (unstick)"
          style={{ ...navBtn, fontSize: 15, fontWeight: 700, padding: '2px 9px',
            background: '#1a0a2acc', color: '#cc88ff',
            border: '1px solid #8844bb',
            boxShadow: '0 0 7px #cc88ff55',
          }}
        >
          ↺
        </button>
        {/* Neon zoom out — onPointerDown fires instantly on iOS, no 300ms click delay */}
        <button
          data-testid="button-zoom-out"
          onPointerDown={e => { e.preventDefault(); zoomToPoint(centerRef.current.x, centerRef.current.y, 1 / zoomStepRef.current); }}
          title="Zoom out"
          style={{ ...navBtn, fontSize: 17, fontWeight: 700, padding: '2px 10px',
            background: '#001a2acc', color: '#00ccff',
            border: '1px solid #0088cc',
            boxShadow: '0 0 7px #00ccff55',
          }}
        >
          −
        </button>
        {/* Neon zoom in */}
        <button
          data-testid="button-zoom-in"
          onPointerDown={e => { e.preventDefault(); zoomToPoint(centerRef.current.x, centerRef.current.y, zoomStepRef.current); }}
          title="Zoom in"
          style={{ ...navBtn, fontSize: 17, fontWeight: 700, padding: '2px 10px',
            background: '#001a00cc', color: '#00ff88',
            border: '1px solid #00aa44',
            boxShadow: '0 0 7px #00ff8855',
          }}
        >
          +
        </button>
        {/* Zoom info display — Tibetan orange box, live DOM updates via ref */}
        <div style={{
          display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          background: 'rgba(196, 98, 14, 0.92)',
          border: '1px solid rgba(255,160,60,0.55)',
          borderRadius: 6,
          backdropFilter: 'blur(6px)',
          padding: '3px 8px 3px 8px',
          minWidth: 128,
          height: 52,
          gap: 0,
          boxShadow: '0 0 10px rgba(196,98,14,0.45)',
        }}>
          {/* Row 1: math notation + mode toggle */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 4 }}>
            <span
              ref={zoomInfoMathRef}
              data-testid="text-zoom-math"
              style={{ fontFamily: 'Roboto Mono, monospace', fontSize: 13, fontWeight: 700,
                color: '#fff', letterSpacing: '-0.02em',
                textShadow: '0 1px 4px rgba(0,0,0,0.5)' }}
            >
              1.0×
            </span>
            <button
              data-testid="button-zoom-mode"
              onPointerDown={e => { e.preventDefault(); e.stopPropagation(); setZoomInfoCosmic(v => !v); }}
              title={zoomInfoCosmic ? 'Switch to microscope scale' : 'Switch to cosmic scale'}
              style={{ fontSize: 9, fontFamily: 'Inter, sans-serif', fontWeight: 700,
                letterSpacing: '0.06em', textTransform: 'uppercase',
                background: 'rgba(0,0,0,0.28)', color: '#ffe0b0',
                border: '1px solid rgba(255,200,100,0.35)', borderRadius: 3,
                padding: '1px 5px', cursor: 'pointer', lineHeight: 1.4,
                flexShrink: 0,
              }}
            >
              {zoomInfoCosmic ? 'SPACE' : 'MICRO'}
            </button>
          </div>
          {/* Row 2: human scale label */}
          <span
            ref={zoomInfoLabelRef}
            data-testid="text-zoom-label"
            style={{ fontFamily: 'Inter, sans-serif', fontSize: 11, fontWeight: 500,
              color: '#fff', lineHeight: 1.25,
              textShadow: '0 1px 3px rgba(0,0,0,0.45)',
              overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis',
            }}
          >
            Human eye
          </span>
          {/* Row 3: scale name */}
          <span style={{ fontFamily: 'Inter, sans-serif', fontSize: 9, fontWeight: 400,
            color: 'rgba(255,220,160,0.7)', lineHeight: 1,
            textShadow: '0 1px 2px rgba(0,0,0,0.4)',
          }}>
            {zoomInfoCosmic ? 'inward from deep space' : 'inward from human scale'}
          </span>
        </div>
      </div>

      {/* Top-right: snapshot + recording controls — pushed below status bar with safe-area inset */}
      <div style={{ position: 'absolute', top: 'max(12px, calc(env(safe-area-inset-top, 0px) + 4px))', right: panelOpen ? 344 : 12, display: 'flex', gap: 6, alignItems: 'center', zIndex: 10, transition: 'right 0.3s', flexWrap: 'nowrap' }}>
        {/* Draft quality presets */}
        {(['Tiny', 'Fast', 'Crisp'] as const).map((label, i) => {
          const q = [0.125, 0.25, 0.5][i];
          return (
            <FractalButton
              key={label}
              data-testid={`button-draft-${label.toLowerCase()}`}
              onClick={() => { setDraftQuality(q); draftQualityRef.current = q; if (isDraftRef.current) resizeCanvasRef.current(q); }}
              style={{ ...navBtn, fontSize: 9, padding: '3px 6px', minWidth: 0,
                background: draftQuality === q ? '#1a0a2acc' : '#0a0a14aa',
                color: draftQuality === q ? '#cc88ff' : '#505068',
                border: `1px solid ${draftQuality === q ? '#8844bb' : '#252535'}`,
                boxShadow: draftQuality === q ? '0 0 5px #cc88ff44' : undefined }}
            >{label}</FractalButton>
          );
        })}
        {/* Keep the tap target fixed while a render is queued. */}
        <style>{`@keyframes de-pulse{0%,100%{opacity:1}50%{opacity:0.45}}`}</style>
        <FractalButton
          data-testid="button-finalize"
          onClick={finalize}
          aria-busy={renderHint === 'rendering…'}
          style={{ ...navBtn, fontWeight: 700,
            width: 88, minWidth: 88, fontSize: 10,
            background: isDraft               ? '#003a20'
              : renderHint === 'rendering…'   ? '#2a1a00'
              : renderHint === 'best'         ? '#002a14'
              : '#0a140fee',
            color: isDraft                    ? '#00ff88'
              : renderHint === 'rendering…'   ? '#ffaa33'
              : renderHint === 'best'         ? '#88ffcc'
              : '#30483a',
            border: `1px solid ${isDraft     ? '#00cc66'
              : renderHint === 'rendering…'   ? '#cc7700'
              : renderHint === 'best'         ? '#00aa55'
              : '#1a2a20'}`,
            boxShadow: isDraft               ? '0 0 10px #00ff8877'
              : renderHint === 'rendering…'   ? '0 0 10px #ffaa3366'
              : renderHint === 'best'         ? '0 0 8px #00ff8844'
              : undefined,
            opacity: (isDraft || renderHint)  ? 1 : 0.45,
            animation: renderHint === 'rendering…' ? 'de-pulse 1.2s ease-in-out infinite' : undefined,
            cursor: renderHint === 'rendering…' ? 'default' : 'pointer' }}
        >{renderHint === 'rendering…' ? 'Rendering…' : '▲ Finalize'}</FractalButton>
        <FractalButton
          data-testid="button-save-jpeg"
          onClick={saveJpeg}
          disabled={savingPhoto}
          style={{ ...navBtn, background: '#1a1a2a', color: savingPhoto ? '#6070a0' : '#a0c0ff', opacity: savingPhoto ? 0.7 : 1, minWidth: 64 }}
          title="Save full-res JPEG to camera roll"
        >
          {savingPhoto
            ? <span style={{ fontSize: 9, letterSpacing: '0.04em' }}>saving…</span>
            : <><Camera size={15} /><span style={{ fontSize: 10, marginLeft: 4 }}>Photo</span></>
          }
        </FractalButton>
        <button
          data-testid="button-save-tile"
          onClick={saveTile}
          style={{ ...navBtn, background: '#1a2a1a', color: '#80d0a0' }}
          title="Save seamless 2×2 mirror-tile PNG"
        >
          <Grid2x2 size={15} /><span style={{ fontSize: 10, marginLeft: 4 }}>Tile</span>
        </button>
        {isRecording ? (
          <button data-testid="button-stop-recording" onClick={stopRecording} style={{ ...navBtn, background: '#6b0000', color: '#ff8888' }}>
            <StopCircle size={15} /><span style={{ fontSize: 10, marginLeft: 4 }}>STOP</span>
          </button>
        ) : (
          <button data-testid="button-start-recording" onClick={startRecording} style={navBtn} title="Record video (30s max)">
            <Video size={15} />
          </button>
        )}
        {videoReady && (
          <button data-testid="button-save-video" onClick={saveVideo} style={{ ...navBtn, background: '#1a4a1a', color: '#80ff80' }}>
            <Camera size={15} /><span style={{ fontSize: 10, marginLeft: 4 }}>Save video</span>
          </button>
        )}
        {photoInfo && <div data-testid="text-photo-result" role="status" aria-live="polite" style={{
          position: 'absolute', top: 'calc(100% + 6px)', right: 0,
          padding: '4px 7px', background: '#10101eee', color: '#b8c8df',
          borderRadius: 4, fontSize: 10, whiteSpace: 'nowrap', pointerEvents: 'none',
        }}>{photoInfo}</div>}
      </div>

      {/* Hold-to-rotate buttons — always visible, greyed when panel open */}
      <div style={{
        position: 'absolute', bottom: 60, left: '50%', transform: 'translateX(-50%)',
        display: 'flex', gap: 8, zIndex: 10,
        opacity: panelOpen ? 0.6 : 1,
        pointerEvents: panelOpen ? 'none' : 'auto',
        transition: 'opacity 0.2s',
      }}>
        <button
          data-testid="button-rotate-left"
          title="Hold to rotate counter-clockwise"
          onPointerDown={() => { rotateDirectionRef.current = -1; needsRenderRef.current = true; }}
          onPointerUp={() => { rotateDirectionRef.current = 0; }}
          onPointerLeave={() => { rotateDirectionRef.current = 0; }}
          onPointerCancel={() => { rotateDirectionRef.current = 0; }}
          style={{ ...navBtn, fontSize: 16, padding: '5px 13px', userSelect: 'none', touchAction: 'none' }}
        >
          ↺
        </button>
        <button
          data-testid="button-rotate-right"
          title="Hold to rotate clockwise"
          onPointerDown={() => { rotateDirectionRef.current = 1; needsRenderRef.current = true; }}
          onPointerUp={() => { rotateDirectionRef.current = 0; }}
          onPointerLeave={() => { rotateDirectionRef.current = 0; }}
          onPointerCancel={() => { rotateDirectionRef.current = 0; }}
          style={{ ...navBtn, fontSize: 16, padding: '5px 13px', userSelect: 'none', touchAction: 'none' }}
        >
          ↻
        </button>
      </div>

      {/* Bottom: zoom level + formula + status */}
      <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, zIndex: 10, pointerEvents: 'none' }}>
        {status && <div style={{ color: '#f0c060', fontSize: 11, fontFamily: 'Roboto Mono, monospace', background: '#1a0e00cc', padding: '3px 10px', borderRadius: 4 }}>{status}</div>}
        {!status && renderHint && <div style={{ color: '#806030', fontSize: 10, fontFamily: 'Roboto Mono, monospace', background: '#0e0800cc', padding: '2px 8px', borderRadius: 4 }}>{renderHint}</div>}
        <div style={{ color: '#a08040', fontSize: 10, fontFamily: 'Roboto Mono, monospace', opacity: 0.8, display: 'flex', alignItems: 'center', gap: 6 }}>
          {currentZoom > 50 && (
            <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#f0c060', animation: 'scf-pulse 1.2s ease-in-out infinite' }} />
          )}
          z → {formulaStr} &nbsp;|&nbsp; zoom × {zoomLabel} &nbsp;|&nbsp; iter {Math.min(256, Math.max(maxIter, Math.floor(80 + Math.log2(Math.max(currentZoom, 1)) * 16)))} &nbsp;|&nbsp; {journeyLen} step{journeyLen !== 1 ? 's' : ''}
        </div>
        <div style={{ color: '#604020', fontSize: 9, fontFamily: 'Roboto Mono, monospace', opacity: 0.6 }}>
          drag = pan &nbsp;·&nbsp; click = open controls &nbsp;·&nbsp; double-click = zoom in &nbsp;·&nbsp; triple-click = zoom out &nbsp;·&nbsp; scroll / pinch = zoom
        </div>
        {/* Session clock */}
        <div style={{ color: '#3a2208', fontSize: 8, fontFamily: 'Roboto Mono, monospace', opacity: 0.55, letterSpacing: '0.05em' }}>
          <FractalSessionClock startedAt={sessionStartRef.current} bonus={bonusSecs} insider={isInsider || Boolean(delayware?.isTimeUnlimited)} />
        </div>
      </div>

      {/* Bottom-left: rescue snapshot + helper toggle */}
      <div style={{ position: 'absolute', bottom: 14, left: 12, zIndex: 10, display: 'flex', gap: 6 }}>
        <button
          data-testid="button-rescue-snapshot"
          onClick={captureRescueSnapshot}
          disabled={capturing}
          title="Rescue snapshot — renders from home view so you can find your fractal and tap to navigate"
          style={{
            ...navBtn, fontSize: capturing ? 9 : 14,
            opacity: capturing ? 0.6 : 1,
            letterSpacing: capturing ? '0.04em' : undefined,
          }}
        >
          {capturing ? 'capturing…' : '⊙'}
        </button>
        <button
          data-testid="button-helper-toggle"
          onClick={() => setHelperOn(h => !h)}
          title="Toggle parameter helper — shows all active settings"
          style={{
            ...navBtn, fontSize: 13,
            background: helperOn ? '#2a1a00cc' : '#1a0e00cc',
            color: helperOn ? '#f0c060' : '#c09040',
            border: helperOn ? '1px solid #c09040' : '1px solid #4a3010',
          }}
        >
          ?
        </button>
      </div>

      {/* Helper overlay — engine synopsis + active non-default parameters */}
      {helperOn && (
        <div style={{
          position: 'absolute', bottom: 58, left: 12, zIndex: 11,
          background: '#110c06f0', border: '1px solid #4a3010',
          borderRadius: 6, padding: '8px 12px', maxWidth: 310,
          maxHeight: 'calc(100vh - 100px)', overflowY: 'auto',
          fontFamily: 'Roboto Mono, monospace', fontSize: 10,
          display: 'flex', flexDirection: 'column', gap: 3,
          pointerEvents: 'none',
        }}>
          {/* ── Engine synopsis ── */}
          <div style={{ color: '#c08030', fontSize: 9, letterSpacing: '0.12em', marginBottom: 1 }}>SEMI-CUSTOM FRACTAL ENGINE</div>
          <div style={{ color: '#7a5820', fontSize: 9, marginBottom: 2 }}>z<sub>n+1</sub> = SlotA(z) · SlotB(c) · until escape</div>
          <div style={{ color: '#8a6030', marginBottom: 1 }}>
            <span style={{ color: '#c09040' }}>A(35)</span> z^n · sin cos tan sinh cosh tanh · e^z ln · z^p · 1/z · fract · Möbius · Joukowski · cot sec csc · arctan arcsinh arctanh · sin(z²) z·sin z·tan tan(z²) z·cot z·tanh · 2/sin2z · z²tan
          </div>
          <div style={{ color: '#8a6030', marginBottom: 1 }}>
            <span style={{ color: '#c09040' }}>B(15)</span> +c −c ×c +c² +sin(c) ×c²loop ÷c ×e^c +c·z +tan(c) +cot(c) ×ln(c) +c³ ÷(z+c) ×cosh(c)
          </div>
          <div style={{ color: '#8a6030', marginBottom: 1 }}>
            <span style={{ color: '#c09040' }}>C(21)</span> 4-fold · 8-fold · N-fold dihedral · circle inversion · spiral N · tricorn z̄ · Re↔Im · box fold · sphere fold · Manhattan · Sierpiński · grid snap · Gaussian snap · log-radial · axis fold · cell repeat · gravity pole · rotate φ · sine noise · +z_prev
          </div>
          <div style={{ color: '#8a6030', marginBottom: 3 }}>
            <span style={{ color: '#c09040' }}>D(8)</span> z·e^i|z| · z̄²/|z| · Newton · z·sin(π|z|) · |Re| fold · conj mix · Phase Echo · Menger
          </div>
          <div style={{ color: '#7a5020', fontSize: 9, letterSpacing: '0.1em', marginBottom: 1 }}>FRONTIER</div>
          <div style={{ color: '#8a6030', marginBottom: 1 }}>singular perturbation +λ/z^n · biomorph secondary escape · branch root z^p continuous · holographic FBO feedback · Gray-Scott reaction-diffusion overlay · orbit trap / TIA recolouring · interior period/angle coloring · auto-morph formula blend · journey cinematic replay</div>
          <div style={{ color: '#6a4820', fontSize: 9, marginBottom: 1 }}>Mode: Mandelbrot · Julia · Custom</div>
          <div style={{ color: '#6a4820', fontSize: 9, marginBottom: 4 }}>Escape: Euclidean · Manhattan · Chebyshev · Polygon · Log-polar</div>
          {/* ── Active parameters ── */}
          <div style={{ color: '#7a5020', marginBottom: 2, letterSpacing: '0.1em', fontSize: 9, borderTop: '1px solid #3a2010', paddingTop: 4 }}>ACTIVE PARAMETERS</div>
          {helperLines.map((line, i) => (
            <div key={i} style={{ color: '#e0a060' }}>· {line}</div>
          ))}
        </div>
      )}

      {/* Rescue snapshot dialog — click thumbnail to navigate there */}
      {rescueOpen && rescueUrl && (
        <div style={{
          position: 'absolute', bottom: 58, left: 12, zIndex: 20,
          background: '#110c06f4', border: '1px solid #5a3010',
          borderRadius: 8, padding: 10,
          display: 'flex', flexDirection: 'column', gap: 6,
          fontFamily: 'Roboto Mono, monospace',
          boxShadow: '0 4px 24px #00000088',
        }}>
          <div style={{ color: '#7a5020', fontSize: 9, letterSpacing: '0.1em' }}>
            RESCUE VIEW — tap image to navigate there
          </div>
          <div style={{ position: 'relative', width: 240, height: 180 }}>
            <img
              src={rescueUrl}
              alt="Rescue snapshot — tap or drag to navigate to that location"
              data-testid="rescue-thumbnail"
              onClick={handleRescueClick}
              onTouchMove={handleRescueTouchMove}
              onTouchEnd={handleRescueTouchEnd}
              style={{
                width: 240, height: 180, display: 'block',
                borderRadius: 4, cursor: 'crosshair', border: '1px solid #4a3010',
                touchAction: 'none',
              }}
            />
            {rescueCrosshair && (
              <svg
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 4, overflow: 'hidden' }}
                width={240} height={180}
              >
                {/* horizontal line */}
                <line
                  x1={0} y1={rescueCrosshair.y * 180}
                  x2={240} y2={rescueCrosshair.y * 180}
                  stroke="#ffffff" strokeWidth={1} strokeDasharray="3 3" opacity={0.75}
                />
                {/* vertical line */}
                <line
                  x1={rescueCrosshair.x * 240} y1={0}
                  x2={rescueCrosshair.x * 240} y2={180}
                  stroke="#ffffff" strokeWidth={1} strokeDasharray="3 3" opacity={0.75}
                />
                {/* centre dot */}
                <circle
                  cx={rescueCrosshair.x * 240} cy={rescueCrosshair.y * 180}
                  r={3} fill="none" stroke="#ffcc66" strokeWidth={1.5}
                />
              </svg>
            )}
          </div>
          <div style={{ color: '#7a5020', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
            current pos: ({currentCenter.x.toFixed(4)}, {currentCenter.y.toFixed(4)}) · ×{currentZoom.toFixed(2)}
          </div>
          <button
            data-testid="button-rescue-close"
            onClick={() => { setRescueOpen(false); setRescueCrosshair(null); }}
            style={{ ...navBtn, fontSize: 10, padding: '3px 10px', alignSelf: 'flex-end' }}
          >
            close
          </button>
        </div>
      )}

      {/* Playback controls (bottom-right) */}
      <div style={{ position: 'absolute', bottom: 48, right: panelOpen ? 344 : 12, zIndex: 10, transition: 'right 0.3s', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
        {isPlaying ? (
          <button data-testid="button-stop-playback" onClick={stopPlayback} style={navBtn}>
            <StopCircle size={15} />
          </button>
        ) : (
          <button
            data-testid="button-start-playback"
            onClick={startPlayback}
            disabled={journeyLen < 2}
            style={{ ...navBtn, opacity: journeyLen < 2 ? 0.6 : 1 }}
            title="Play back zoom journey"
          >
            <Play size={15} />
          </button>
        )}
      </div>

      {/* ── Dialogue bubble ─────────────────────────────────────────────────── */}
      {dialogue && (
        <div
          key={dialogue.key}
          style={{
            position: 'absolute', top: 60, left: 12, zIndex: 15,
            maxWidth: 300, pointerEvents: 'none',
            animation: 'scf-dialogue-in 0.4s ease-out',
          }}
        >
          <div style={{
            background: dialogue.frontier ? '#0a001aee' : '#110c06ee',
            border: `1px solid ${dialogue.frontier ? '#cc00ff' : '#4a3010'}`,
            borderRadius: 6,
            padding: '10px 15px',
            fontFamily: 'Roboto Mono, monospace',
            fontSize: 12,
            color: dialogue.frontier ? '#e8b0ff' : '#f0ece0',
            lineHeight: 1.6,
            letterSpacing: '0.01em',
            boxShadow: dialogue.frontier ? '0 0 12px #cc00ff66, inset 0 0 8px #cc00ff18' : undefined,
          }}>
            {dialogue.frontier && (
              <div style={{
                fontSize: 8,
                fontWeight: 900,
                letterSpacing: '0.2em',
                color: '#ff00ff',
                textShadow: '0 0 6px #ff00ff, 0 0 12px #cc00ff',
                marginBottom: 5,
              }}>
                ◈ FRONTIER
              </div>
            )}
            {dialogue.text}
          </div>
          {bonusSecs > 0 && (
            <div style={{
              marginTop: 4,
              fontFamily: 'Roboto Mono, monospace',
              fontSize: 8,
              color: '#7a5020',
              paddingLeft: 2,
              opacity: 0.7,
            }}>
              session · <FractalSessionClock startedAt={sessionStartRef.current} bonus={bonusSecs} insider={isInsider || Boolean(delayware?.isTimeUnlimited)} />
            </div>
          )}
        </div>
      )}

      {/* ── Save Preset Modal ───────────────────────────────────────────────── */}
      {showSaveModal && (() => {
        const snap = buildPresetSnapshot();
        const fmt = (v: unknown) => typeof v === 'number' ? (Number.isInteger(v) ? v : +v.toFixed(3)) : String(v);
        const sections: Array<{ title: string; rows: Array<[string, unknown]> }> = [
          { title: 'Position', rows: [
            ['cx', snap.cx], ['cy', snap.cy], ['zoom', snap.zoom], ['viewAngle', snap.viewAngle], ['zoomStep', snap.zoomStep],
          ]},
          { title: 'Fractal Core', rows: [
            ['mode', snap.formula.mode], ['slotA', snap.formula.slotA], ['slotB', snap.formula.slotB],
            ['slotC', snap.formula.slotC], ['slotC2', snap.formula.slotC2], ['slotD', snap.formula.slotD],
            ['power', snap.power], ['maxIter', snap.maxIter], ['jmBlend', snap.jmBlend], ['cScale', snap.cScale],
            ['jacobiM', snap.jacobiM], ['minkP', snap.minkP], ['nFold', snap.nFold],
            ['boxFoldR', snap.boxFoldR], ['boxFoldR2', snap.boxFoldR2],
            ['spiralN', snap.spiralN], ['rotateAngle', snap.rotateAngle], ['rotateAcc', snap.rotateAcc],
            ['poleStr', snap.poleStr], ['poleRepel', snap.poleRepel],
            ['angleSnapMode', snap.angleSnapMode], ['snapStrength', snap.snapStrength], ['gridSnapSize', snap.gridSnapSize],
            ['slotA2', snap.slotA2], ['slotB2', snap.slotB2], ['formulaBlend', snap.formulaBlend],
            ['foldDyn', snap.foldDyn], ['stateBlend', snap.stateBlend],
            ['domainWarp', snap.domainWarp], ['seedNoise', snap.seedNoise],
            ['escapeDither', snap.escapeDither], ['colorDither', snap.colorDither],
          ]},
          { title: 'Color', rows: [
            ['palette', snap.palette], ['bandFreq', snap.bandFreq], ['hueShift', snap.hueShift],
            ['colorRemap', snap.colorRemap], ['stripes', snap.stripes], ['phiStripe', snap.phiStripe],
            ['gamutCompress', snap.gamutCompress], ['oklabHue', snap.oklabHue], ['colorWarpStr', snap.colorWarpStr],
            ['detailReveal', snap.detailReveal],
            ['SPLICE enabled', snap.splice?.enabled],
            ['SPLICE F', snap.splice && spliceFormulaLabel(snap.splice.formulaF)],
            ['SPLICE G', snap.splice && spliceFormulaLabel(snap.splice.formulaG)],
            ['SPLICE sequence', snap.splice?.steps.map(step => typeof step === 'number' ? spliceFormulaLabel(step) : step).join(' → ')],
            ['interiorMode', snap.interiorMode], ['interiorStr', snap.interiorStr], ['interiorScale', snap.interiorScale],
            ['winWidth', snap.winWidth], ['targetScale', snap.targetScale], ['angleBlend', snap.angleBlend],
            ['noiseBin', snap.noiseBin], ['noiseFade', snap.noiseFade],
          ]},
          { title: 'Orbit Traps', rows: [
            ['orbitTrapActive', snap.orbitTrapActive], ['extTrapBlend', snap.extTrapBlend],
            ['juliaTrapCx', snap.juliaTrapCx], ['juliaTrapCy', snap.juliaTrapCy],
            ['autoMorph', snap.autoMorph],
          ]},
          { title: 'Grid Overlay 1', rows: [
            ['gridActive', snap.gridActive], ['gridWiggle', snap.gridWiggle], ['gridScale', snap.gridScale],
            ['gridDepth', snap.gridDepth], ['gridLineW', snap.gridLineW], ['gridOpacity', snap.gridOpacity], ['gridPx', snap.gridPx],
          ]},
          { title: 'Grid Overlay 2', rows: [
            ['grid2Active', snap.grid2Active], ['grid2Wiggle', snap.grid2Wiggle], ['grid2Base', snap.grid2Base],
            ['grid2Thresh', snap.grid2Thresh], ['grid2Depth', snap.grid2Depth], ['grid2LineW', snap.grid2LineW], ['grid2Opacity', snap.grid2Opacity],
          ]},
          { title: 'Displacement Warp', rows: [
            ['warpActive', snap.warpActive], ['warpSrc', snap.warpSrc], ['warpStr', snap.warpStr], ['warpBlend', snap.warpBlend],
          ]},
          { title: 'Holographic', rows: [
            ['holoActive', snap.holoActive], ['holoStr', snap.holoStr], ['phaseEchoStr', snap.phaseEchoStr],
            ['holoDecay', snap.holoDecay], ['holoZoom', snap.holoZoom], ['holoDrift', snap.holoDrift],
            ['holoRot', snap.holoRot], ['holoChroma', snap.holoChroma], ['holoContrast', snap.holoContrast],
            ['holoImgBlend', snap.holoImgBlend],
          ]},
          { title: 'Gray-Scott / Turing', rows: [
            ['gsActive', snap.gsActive], ['gsFeed', snap.gsFeed], ['gsKill', snap.gsKill],
            ['gsInvert', snap.gsInvert], ['gsOpacity', snap.gsOpacity], ['gsBackground', snap.gsBackground],
          ]},
          { title: 'Polar Chrome', rows: [
            ['pcActive', snap.pcActive], ['pcMagnitude', snap.pcMagnitude], ['pcFine', snap.pcFine],
            ['pcCoarseness', snap.pcCoarseness], ['pcNoiseThresh', snap.pcNoiseThresh],
            ['pcFlatThresh', snap.pcFlatThresh], ['pcFlatStr', snap.pcFlatStr], ['pcBlend', snap.pcBlend],
            ['pcLocalGrad', snap.pcLocalGrad], ['pcBorderGate', snap.pcBorderGate], ['pcReflectAngle', snap.pcReflectAngle],
          ]},
          { title: 'Other', rows: [['paperWarp', snap.paperWarp]] },
        ];
        return (
          <div
            data-testid="modal-save-preset"
            style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(0,0,0,0.75)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={e => { if (e.target === e.currentTarget) setShowSaveModal(false); }}
          >
            <div style={{ background: '#1a1208', border: '1px solid #5a3a10', borderRadius: 10,
              width: 'min(520px,92vw)', maxHeight: '85vh', display: 'flex', flexDirection: 'column',
              boxShadow: '0 8px 40px rgba(0,0,0,0.7)' }}>
              {/* Header */}
              <div style={{ padding: '14px 18px 10px', borderBottom: '1px solid #3a2510', flexShrink: 0 }}>
                <div style={{ fontSize: 13, fontFamily: 'Roboto Mono, monospace', color: '#ffaa44', marginBottom: 10, letterSpacing: 1 }}>
                  SAVE PRESET
                </div>
                <input
                  autoFocus
                  placeholder="Preset name…"
                  value={saveModalName}
                  onChange={e => setSaveModalName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') confirmSavePreset(saveModalName); if (e.key === 'Escape') setShowSaveModal(false); }}
                  style={{ width: '100%', boxSizing: 'border-box', background: '#0e0a04', border: '1px solid #5a3a10',
                    borderRadius: 5, color: '#fff', padding: '7px 10px', fontSize: 13,
                    fontFamily: 'Roboto Mono, monospace', outline: 'none' }}
                />
              </div>
              {/* Scrollable params */}
              <div style={{ overflowY: 'auto', flex: 1, padding: '10px 18px' }}>
                {sections.map(sec => (
                  <div key={sec.title} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 10, letterSpacing: 1.5, color: '#886633', fontFamily: 'Roboto Mono, monospace',
                      marginBottom: 4, textTransform: 'uppercase' }}>{sec.title}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 12px' }}>
                      {sec.rows.map(([k, v]) => (
                        <div key={k} style={{ display: 'flex', justifyContent: 'space-between',
                          fontSize: 11, fontFamily: 'Roboto Mono, monospace', padding: '1px 0' }}>
                          <span style={{ color: '#887766' }}>{k}</span>
                          <span style={{ color: v === false || v === 0 ? '#555' : '#ffcc88' }}>{fmt(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {/* Footer buttons */}
              <div style={{ padding: '10px 18px', borderTop: '1px solid #3a2510', display: 'flex', gap: 8, justifyContent: 'flex-end', flexShrink: 0 }}>
                <button onClick={() => setShowSaveModal(false)}
                  style={{ padding: '6px 16px', background: '#2a1a08', border: '1px solid #4a2a08',
                    color: '#999', borderRadius: 5, cursor: 'pointer', fontSize: 12, fontFamily: 'Roboto Mono, monospace' }}>
                  Cancel
                </button>
                <button onClick={() => confirmSavePreset(saveModalName)}
                  disabled={!saveModalName.trim()}
                  style={{ padding: '6px 16px', background: saveModalName.trim() ? '#7a4a10' : '#3a2508',
                    border: '1px solid #aa6a20', color: saveModalName.trim() ? '#fff' : '#666',
                    borderRadius: 5, cursor: saveModalName.trim() ? 'pointer' : 'default',
                    fontSize: 12, fontFamily: 'Roboto Mono, monospace' }}>
                  Save
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Equation Export Modal ───────────────────────────────────────────── */}
      {showEqModal && eqExport && (
        <div
          data-testid="modal-equation"
          style={{
            position: 'fixed', inset: 0, zIndex: 120,
            background: 'rgba(0,0,0,0.75)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          onClick={e => { if (e.target === e.currentTarget) setShowEqModal(false); }}
        >
          <div style={{
            background: '#0e0900',
            border: '1px solid #4a3010',
            borderRadius: 8,
            width: 'min(660px, 94vw)',
            maxHeight: '82vh',
            display: 'flex',
            flexDirection: 'column',
            fontFamily: 'Roboto Mono, monospace',
            boxShadow: '0 8px 40px rgba(0,0,0,0.8)',
          }}>
            {/* Header */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px',
              borderBottom: '1px solid #2a1a00',
            }}>
              <div style={{ fontSize: 12, color: '#c09040', fontWeight: 700, letterSpacing: '0.1em' }}>
                Your equation
              </div>
              <button
                data-testid="button-close-equation-modal"
                onClick={() => setShowEqModal(false)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: '#6a4820', fontSize: 16, lineHeight: 1,
                }}
              >✕</button>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', borderBottom: '1px solid #2a1a00', padding: '0 8px', flexWrap: 'wrap' }}>
              {(['math','wolfram','python','geogebra'] as const).map(tab => (
                <button
                  key={tab}
                  data-testid={`tab-eq-${tab}`}
                  onClick={() => { setEqTab(tab); setEqCopied(false); }}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    padding: '8px 12px',
                    fontSize: 10, letterSpacing: '0.06em', fontFamily: 'Roboto Mono, monospace',
                    fontWeight: eqTab === tab ? 700 : 400,
                    color: eqTab === tab ? '#e0a050' : '#5a3820',
                    borderBottom: eqTab === tab ? '2px solid #c07030' : '2px solid transparent',
                    marginBottom: -1,
                  }}
                >
                  {tab === 'math' ? 'MATH' : tab === 'wolfram' ? 'WOLFRAM' : tab === 'python' ? 'PYTHON' : 'GEOGEBRA'}
                </button>
              ))}
            </div>

            {/* Tab hint */}
            <div style={{ padding: '8px 16px 0', fontSize: 9, color: '#4a2e10' }}>
              {eqTab === 'math'     && 'Unicode math notation — paste into notes, papers, or documentation.'}
              {eqTab === 'wolfram'  && 'Paste directly into wolframalpha.com — explore dynamics and orbit diagrams.'}
              {eqTab === 'python'   && 'Runnable Python 3 + matplotlib snippet — renders the fractal locally.'}
              {eqTab === 'geogebra' && 'Paste into GeoGebra CAS View (Ctrl+Shift+K) — or use the built-in Fractal Explorer at geogebra.org.'}
            </div>

            {/* Content */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '10px 16px 0' }}>
              <pre style={{
                margin: 0,
                fontSize: 10, lineHeight: 1.7, color: '#c0a070',
                whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                background: '#07050200',
              }}>
                {eqTab === 'math'     ? eqExport.math     :
                 eqTab === 'wolfram'  ? eqExport.wolfram  :
                 eqTab === 'python'   ? eqExport.python   :
                                        eqExport.geogebra}
              </pre>
            </div>

            {/* Footer */}
            <div style={{
              display: 'flex', justifyContent: 'flex-end', gap: 8,
              padding: '12px 16px',
              borderTop: '1px solid #1a0e00',
            }}>
              <button
                data-testid="button-equation-copy"
                onClick={() => {
                  const txt = eqTab === 'math'     ? eqExport.math     :
                              eqTab === 'wolfram'  ? eqExport.wolfram  :
                              eqTab === 'python'   ? eqExport.python   :
                                                     eqExport.geogebra;
                  navigator.clipboard.writeText(txt).then(() => {
                    setEqCopied(true);
                    setTimeout(() => setEqCopied(false), 2000);
                  });
                }}
                style={{
                  padding: '5px 18px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                  fontFamily: 'Roboto Mono, monospace', fontWeight: 600,
                  background: eqCopied ? '#1a3010' : '#1e1200',
                  color: eqCopied ? '#60c040' : '#c09040',
                  border: `1px solid ${eqCopied ? '#40a020' : '#4a3010'}`,
                  transition: 'all 0.2s',
                  minWidth: 90,
                }}
              >{eqCopied ? '✓ Copied!' : 'Copy'}</button>
              <button
                data-testid="button-equation-close"
                onClick={() => setShowEqModal(false)}
                style={{
                  padding: '5px 18px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                  fontFamily: 'Roboto Mono, monospace',
                  background: '#100800', color: '#5a3820',
                  border: '1px solid #2a1a00',
                }}
              >Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Panel toggle — always visible on the right edge, flips direction */}
      <FractalButton
        data-testid="button-toggle-panel"
        onClick={() => setPanelOpen(o => !o)}
        style={{
          position: 'absolute',
          right: panelOpen ? 320 : 0,
          top: '50%', transform: 'translateY(-50%)',
          zIndex: 25, ...navBtn,
          borderRadius: '6px 0 0 6px',
          padding: '16px 6px',
          transition: 'right 0.3s',
        }}
        title={panelOpen ? 'Close controls' : 'Open controls'}
      >
        {panelOpen ? '›' : '‹'}
      </FractalButton>

      {/* Control panel */}
      <div
        data-testid="panel-controls"
        style={{
          position: 'absolute', top: 0, right: 0, bottom: 0, width: 320,
          background: '#110c06',
          borderLeft: '1px solid #3a2a10',
          transform: panelOpen ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 0.3s ease',
          overflowY: 'auto', zIndex: 20,
          touchAction: 'pan-y',
          padding: 'max(12px, calc(env(safe-area-inset-top, 0px) + 8px)) 14px 14px 14px',
          fontFamily: 'Inter, sans-serif',
          display: 'flex', flexDirection: 'column', gap: 14,
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ color: '#f0c060', fontSize: 14, fontWeight: 600 }}>Semi Custom Fractal</span>
            <button
              onClick={() => setShowSynopsis(true)}
              title="Show all changed parameters for screenshotting"
              style={{ fontSize: 10, padding: '3px 8px', borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono, monospace', background: '#1c1c10', color: '#c0c040',
                border: '1px solid #5a5a20', letterSpacing: '0.05em' }}
            >
              RECIPE
            </button>
          </div>
          <div style={{ fontSize: 10, color: '#806890', fontFamily: 'Roboto Mono, monospace', lineHeight: 1.6 }}>
            AWL Creative Suite
            {' · '}
            <span
              data-testid="email-copy"
              onClick={() => {
                navigator.clipboard.writeText('alabudde@gmail.com');
                setEmailCopied(true);
                setTimeout(() => setEmailCopied(false), 2500);
              }}
              title="Click to copy email address"
              style={{ color: emailCopied ? '#70e890' : '#a880d8', cursor: 'pointer',
                       textDecoration: 'underline dotted', textUnderlineOffset: 3 }}
            >
              {emailCopied ? '✓ copied!' : 'alabudde@gmail.com'}
            </span>
            <br />
            <span style={{ color: '#605870' }}>
              beta feedback → unlimited time + no watermark!
            </span>
          </div>
        </div>

        {/* ── Quick Starts ───────────────────────────────────────── */}

        <Section title="QUICK START">
          <div style={{ fontSize: 10, color: '#7a6040', marginBottom: 6, fontFamily: 'Roboto Mono, monospace' }}>
            Quick Starts restore a clean view and default settings. Saved presets are unchanged.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
            {QUICK_STARTS.map(qs => {
              const isSelected = selectedQuickStart === qs.label;
              return (
                <button
                  key={qs.label}
                  onClick={() => {
                    const next = { ...DEFAULT_FORMULA, ...qs.formula, juliaCx: qs.cx, juliaCy: qs.cy } as Formula;
                    const defaults = presetDefaultsRef.current!;
                    restoreOrdinaryPreset({
                      formula: next,
                      nFold: qs.nFold ?? defaults.nFold,
                      gridSnapSize: qs.gridSnapSize ?? defaults.gridSnapSize,
                      jacobiM: qs.jacobiM ?? defaults.jacobiM,
                      minkP: qs.minkP ?? defaults.minkP,
                      angleSnapMode: qs.angleSnapMode ?? defaults.angleSnapMode,
                      snapStrength: qs.snapStrength ?? defaults.snapStrength,
                      stripes: qs.stripes ?? defaults.stripes,
                    });
                    setSelectedQuickStart(qs.label);
                    needsRenderRef.current = true;
                  }}
                  style={{
                    padding: '5px 2px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                    fontFamily: 'Roboto Mono, monospace', textAlign: 'center',
                    background: isSelected ? '#3a2200' : '#1c1410',
                    color:      isSelected ? '#f0c060' : '#c09040',
                    border:     isSelected ? '1px solid #f0c060' : '1px solid #3a2a10',
                    fontWeight: isSelected ? 700 : 400,
                  }}
                >
                  {qs.label}
                </button>
              );
            })}
          </div>
          <button
            data-testid="button-randomize-formula"
            onClick={() => {
              const { formula: r, cx, cy } = makeRandom();
              restoreOrdinaryPreset({ formula: { ...r, juliaCx: cx, juliaCy: cy } });
              setSelectedQuickStart(null);
            }}
            style={{ marginTop: 8, width: '100%', padding: '7px 0', fontSize: 12, fontWeight: 600, background: '#2a1a00', color: '#f0c060', border: '1px solid #a06020', borderRadius: 4, cursor: 'pointer', letterSpacing: '0.05em' }}
          >
            ★ Randomize
          </button>
          <FractalButton
            data-testid="button-reveal-detail"
            aria-pressed={detailReveal}
            onClick={() => setDetailReveal(value => !value)}
            title="Lift dark colors without changing the formula or view. Tap again to restore."
            style={{
              marginTop: 6, width: '100%', padding: '8px 0', fontSize: 12,
              fontWeight: 600, borderRadius: 4, cursor: 'pointer',
              background: detailReveal ? '#163a2c' : '#13202a',
              color: detailReveal ? '#a5f3cc' : '#a4cfed',
              border: `1px solid ${detailReveal ? '#4dbb82' : '#416781'}`,
            }}
          >
            {detailReveal ? 'Reveal detail · ON' : 'Reveal detail'}
          </FractalButton>
          <div style={{ marginTop: 4, fontSize: 10, color: '#8d9aab', lineHeight: 1.4 }}>
            Lifts dark shades; tap again to restore the original colors.
          </div>
        </Section>

        <Section title="SPLICE — FORMULA SEQUENCE">
          <FractalSpliceEditor
            value={splice}
            onChange={setSplice}
            options={SLOT_A_OPTIONS}
            unavailableReason={quatMode > 0
              ? '4D Quaternion uses a separate equation. SPLICE is bypassed here; your sequence is retained for the 2D fractal.'
              : undefined}
          />
          {gsActive && <div style={{ fontSize: 10, color: '#95856e', marginTop: 6 }}>
            SPLICE changes the fractal background only, not the Gray–Scott simulation.
          </div>}
          {splice.enabled && spliceUsedFormulas.includes(26) && (
            <LabelSlider label={`SPLICE shared power: ${power.toFixed(2)}`} min={0.1} max={10} step={0.01} value={power} onChange={setPower} />
          )}
          {splice.enabled && spliceUsedFormulas.includes(38) && (
            <LabelSlider label={`SPLICE shared Jacobi m: ${jacobiM.toFixed(3)}`} min={0.01} max={0.99} step={0.001} value={jacobiM} onChange={setJacobiM} />
          )}
          {splice.enabled && spliceUsedFormulas.includes(39) && (
            <LabelSlider label={`SPLICE shared Lp exponent: ${minkP.toFixed(2)}`} min={0.5} max={16} step={0.05} value={minkP} onChange={setMinkP} />
          )}
        </Section>

        {/* ── Formula ────────────────────────────────────────────── */}
        <Section title="FORMULA" headerExtra={
          <button
            data-testid="button-copy-equation"
            onClick={() => {
              const eq = buildEquationExport({
                splice,
                slotA: formula.slotA, slotB: formula.slotB,
                slotC: formula.slotC, slotD: formula.slotD ?? 0,
                mode: formula.mode, juliaCx: formula.juliaCx, juliaCy: formula.juliaCy,
                maxIter, power,
                behPerturb: formula.behPerturb ?? false,
                perturbLambdaR: formula.perturbLambdaR ?? 0.1,
                perturbLambdaI: formula.perturbLambdaI ?? 0,
                perturbPower: formula.perturbPower ?? 2,
                behBiomorph: formula.behBiomorph ?? false,
                biomorphER: formula.biomorphER ?? 2.0,
                biomorphMode: formula.biomorphMode ?? 0,
              });
              setEqExport(eq);
              setEqTab('math');
              setEqCopied(false);
              setShowEqModal(true);
            }}
            title="Copy equation — export this fractal's formula"
            style={{
              padding: '2px 8px', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono, monospace', fontWeight: 700,
              background: '#1e1200', color: '#c09040',
              border: '1px solid #4a3010',
            }}
          >Σ</button>
        }>
          <SlotSelect
            label="Slot A — operation on z"
            options={SLOT_A_OPTIONS}
            value={formula.slotA}
            onChange={v => setFormula(f => ({ ...f, slotA: v }))}
          />
          {formula.slotA === 39 && (
            <div style={{ marginTop: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <LabelSlider label={`p (Lp exponent): ${minkP.toFixed(2)}`} min={0.5} max={16} step={0.05} value={minkP}
                onChange={v => setMinkP(v)} />
              <div style={{ fontSize: 11, color: '#d4a030', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
                1 = diamond · 2 = circle (identity) · 4–8 = squircle · 16 = box
              </div>
            </div>
          )}
          {formula.slotA === 38 && (
            <div style={{ marginTop: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <LabelSlider label={`m (elliptic modulus): ${jacobiM.toFixed(3)}`} min={0.01} max={0.99} step={0.001} value={jacobiM}
                onChange={v => setJacobiM(v)} />
              <div style={{ fontSize: 11, color: '#d4a030', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
                0 = sin(z)-like · 0.5 = rectangular tiling · 0.99 = tanh(z)-like
              </div>
            </div>
          )}
          {formula.slotA === 26 && (
            <div style={{ marginTop: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <LabelSlider label={`Power p: ${power.toFixed(3)}`} min={0.25} max={8} step={0.001} value={power}
                onChange={v => setPower(v)} />
              <div style={{ display: 'flex', gap: 4, paddingLeft: 2 }}>
                {([['φ', 1.6180339887], ['e', 2.718281828], ['π', 3.14159265], ['√2', 1.41421356], ['½', 0.5], ['¾', 0.75]] as [string, number][]).map(([lbl, val]) => (
                  <button key={lbl} data-testid={`button-power-${lbl}`} onClick={() => setPower(val)}
                    style={{ padding: '2px 6px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                      background: Math.abs(power - val) < 0.001 ? '#3a2000' : '#1a0e00cc',
                      color: Math.abs(power - val) < 0.001 ? '#ffb060' : '#806040',
                      border: Math.abs(power - val) < 0.001 ? '1px solid #c07030' : '1px solid #4a3010' }}
                  >{lbl}</button>
                ))}
              </div>
            </div>
          )}
          <SlotSelect
            label="Slot B — c combination"
            options={SLOT_B_OPTIONS}
            value={formula.slotB}
            onChange={v => setFormula(f => ({ ...f, slotB: v }))}
          />
          <SlotSelect
            label="Slot C — extra ingredient"
            options={SLOT_C_OPTIONS}
            value={formula.slotC}
            onChange={v => setFormula(f => ({ ...f, slotC: v }))}
          />
          {/* N-fold mirror slider — always visible, greyed when Slot C ≠ 21 */}
          <div style={{ opacity: Number(formula.slotC) === 21 ? 1 : 0.35,
            pointerEvents: Number(formula.slotC) === 21 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`N (folds): ${nFold}`}
              min={2} max={24} step={1}
              value={nFold}
              onChange={v => {
                const n = Math.round(v);
                setNFold(n);
                nFoldRef.current = n;
                needsRenderRef.current = true;
              }}
            />
            <div style={{ fontSize: 11, color: '#50c870', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
              5 = quasicrystal · 6 = hex · 8 = octagon · 12 = star
            </div>
          </div>
          {/* Grid snap cell size — always visible, greyed when Slot C ≠ 20 */}
          <div style={{ opacity: formula.slotC === 20 ? 1 : 0.35,
            pointerEvents: formula.slotC === 20 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`Cell size: ${gridSnapSize.toFixed(2)}`}
              min={0.05} max={4} step={0.01}
              value={gridSnapSize}
              onChange={v => { setGridSnapSize(v); gridSnapSizeRef.current = v; needsRenderRef.current = true; }}
            />
            <div style={{ fontSize: 11, color: '#50c870', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
              0.05 = tight · 4.0 = open labyrinth
            </div>
          </div>
          {/* Angle snap controls — always visible, greyed when Slot C ≠ 22 */}
          <div style={{ opacity: formula.slotC === 22 ? 1 : 0.35,
            pointerEvents: formula.slotC === 22 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
              {(['90°', '45°', '30°', 'φ°'] as const).map((lbl, i) => (
                <button key={i} onClick={() => { setAngleSnapMode(i); angleSnapModeRef.current = i; needsRenderRef.current = true; }}
                  style={{ flex: 1, padding: '3px 0', fontSize: 9, fontFamily: 'Roboto Mono, monospace', cursor: 'pointer', borderRadius: 3,
                    background: angleSnapMode === i ? '#a06020' : '#1c1410',
                    color: angleSnapMode === i ? '#fff8e0' : '#c09040',
                    border: angleSnapMode === i ? '1px solid #f0c060' : '1px solid #3a2a10' }}>
                  {lbl}
                </button>
              ))}
            </div>
            <LabelSlider label={`Snap strength: ${snapStrength.toFixed(2)}`} min={0} max={1} step={0.01} value={snapStrength}
              onChange={v => { setSnapStrength(v); snapStrengthRef.current = v; needsRenderRef.current = true; }} />
            <div style={{ fontSize: 11, color: '#50c870', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
              0 = off · 0.5 = soft pull · 1 = hard crystal facets
            </div>
          </div>
          <SlotSelect
            label="Slot C2 — chained modifier"
            options={SLOT_C_OPTIONS}
            value={formula.slotC2 ?? 0}
            onChange={v => setFormula(f => ({ ...f, slotC2: v }))}
          />
          {/* C2 N-fold mirror slider — always visible, greyed when C2 ≠ 21 */}
          <div style={{ opacity: Number(formula.slotC2 ?? 0) === 21 ? 1 : 0.35,
            pointerEvents: Number(formula.slotC2 ?? 0) === 21 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`C2 N (folds): ${nFold}`}
              min={2} max={24} step={1}
              value={nFold}
              onChange={v => {
                const n = Math.round(v);
                setNFold(n);
                nFoldRef.current = n;
                needsRenderRef.current = true;
              }}
            />
            <div style={{ fontSize: 11, color: '#50c870', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
              5 = quasicrystal · 6 = hex · 8 = octagon · 12 = star
            </div>
          </div>
          {/* C2 grid snap cell size — always visible, greyed when C2 ≠ 20 */}
          <div style={{ opacity: (formula.slotC2 ?? 0) === 20 ? 1 : 0.35,
            pointerEvents: (formula.slotC2 ?? 0) === 20 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`C2 Cell size: ${gridSnapSize.toFixed(2)}`}
              min={0.05} max={4} step={0.01}
              value={gridSnapSize}
              onChange={v => { setGridSnapSize(v); gridSnapSizeRef.current = v; needsRenderRef.current = true; }}
            />
          </div>
          {/* C2 Angle snap controls — always visible, greyed when C2 ≠ 22 */}
          <div style={{ opacity: (formula.slotC2 ?? 0) === 22 ? 1 : 0.35,
            pointerEvents: (formula.slotC2 ?? 0) === 22 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
              {(['90°', '45°', '30°', 'φ°'] as const).map((lbl, i) => (
                <button key={i} onClick={() => { setAngleSnapMode(i); angleSnapModeRef.current = i; needsRenderRef.current = true; }}
                  style={{ flex: 1, padding: '3px 0', fontSize: 9, fontFamily: 'Roboto Mono, monospace', cursor: 'pointer', borderRadius: 3,
                    background: angleSnapMode === i ? '#a06020' : '#1c1410',
                    color: angleSnapMode === i ? '#fff8e0' : '#c09040',
                    border: angleSnapMode === i ? '1px solid #f0c060' : '1px solid #3a2a10' }}>
                  {lbl}
                </button>
              ))}
            </div>
            <LabelSlider label={`C2 Snap strength: ${snapStrength.toFixed(2)}`} min={0} max={1} step={0.01} value={snapStrength}
              onChange={v => { setSnapStrength(v); snapStrengthRef.current = v; needsRenderRef.current = true; }} />
            <div style={{ fontSize: 11, color: '#50c870', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
              0 = off · 0.5 = soft pull · 1 = hard crystal facets
            </div>
          </div>
          {/* C2 box fold radius — always visible, greyed when C2 ≠ 14 */}
          <div style={{ opacity: (formula.slotC2 ?? 0) === 14 ? 1 : 0.55,
            pointerEvents: (formula.slotC2 ?? 0) === 14 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`C2 Box fold r: ${boxFoldR2.toFixed(2)}`}
              min={0.1} max={3} step={0.01}
              value={boxFoldR2}
              onChange={v => { setBoxFoldR2(v); boxFoldR2Ref.current = v; needsRenderRef.current = true; }}
            />
          </div>
          <SlotSelect
            label="Slot D — post modifier"
            options={SLOT_D_OPTIONS}
            value={formula.slotD ?? 0}
            onChange={v => setFormula(f => ({ ...f, slotD: v }))}
          />
          {/* Phase Echo strength — always visible, greyed when Slot D ≠ 7 */}
          <div style={{ opacity: (formula.slotD ?? 0) === 7 ? 1 : 0.35,
            pointerEvents: (formula.slotD ?? 0) === 7 ? 'auto' : 'none',
            paddingLeft: 6, marginTop: 2 }}>
            <LabelSlider
              label={`Phase echo strength: ${(phaseEchoStr * 100).toFixed(0)}%`}
              min={0} max={3} step={0.01}
              value={phaseEchoStr}
              onChange={v => { setPhaseEchoStr(v); phaseEchoStrRef.current = v; needsRenderRef.current = true; }}
            />
          </div>

          {/* ── Formula Evolution ─────────────────────────────── */}
          <div style={{ marginTop: 8, padding: '8px 10px', background: '#140f04', border: '1px solid #3a2800', borderRadius: 4 }}>
            <div style={{ fontSize: 10, color: '#c09040', fontFamily: 'Roboto Mono, monospace', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>
              ◈ FORMULA EVOLUTION
            </div>
            <div style={{ fontSize: 11, color: '#e09030', fontFamily: 'Roboto Mono, monospace', marginBottom: 8 }}>
              Morphs A and B toward a second formula as blend→1. Auto-morph sweeps continuously.
            </div>
            <SlotSelect
              label="A₂ — target for Slot A"
              options={SLOT_A_OPTIONS}
              value={slotA2}
              onChange={v => setSlotA2(v)}
            />
            <SlotSelect
              label="B₂ — target for Slot B"
              options={SLOT_B_OPTIONS}
              value={slotB2}
              onChange={v => setSlotB2(v)}
            />
            <LabelSlider
              label={`Formula blend: ${(formulaBlend * 100).toFixed(0)}%`}
              min={0} max={1} step={0.01}
              value={formulaBlend}
              onChange={v => { setFormulaBlend(v); formulaBlendRef.current = v; autoMorphRef.current = false; setAutoMorph(false); }}
            />
            <button
              data-testid="button-auto-morph"
              onClick={() => { const next = !autoMorph; setAutoMorph(next); autoMorphRef.current = next; }}
              style={{ marginTop: 4, width: '100%', padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono, monospace', fontWeight: 600,
                background: autoMorph ? '#3a2800' : '#1c1410',
                color:      autoMorph ? '#f0c060' : '#7a6040',
                border: `1px solid ${autoMorph ? '#a06020' : '#3a2a10'}` }}
            >
              {autoMorph ? '◉ Auto-morph ON' : '○ Auto-morph'}
            </button>
          </div>

          {/* Mode: Mandel / Julia / Custom + ⌂ Home */}
          <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
            {(['mandelbrot', 'julia', 'custom'] as const).map(m => (
              <button
                key={m}
                data-testid={`button-mode-${m}`}
                onClick={() => setFormula(f => ({ ...f, mode: m }))}
                style={{ ...modeBtn, flex: 1,
                  background: formula.mode === m ? '#5a3a1a' : '#1c1410',
                  color:      formula.mode === m ? '#f0c060' : '#7a6040',
                  border: `1px solid ${formula.mode === m ? '#a06020' : '#3a2a10'}` }}
              >{m === 'mandelbrot' ? 'Mandel' : m === 'julia' ? 'Julia' : 'Custom'}</button>
            ))}
            {/* Home — instant snap to default view + c-scale=1, formula slots unchanged */}
            <button
              data-testid="button-home-view"
              title="Snap to default view (center 0,0 · zoom 0.35 · c-scale 1)"
              onClick={() => {
                centerRef.current       = { x: 0, y: 0 };
                targetCenterRef.current = { x: 0, y: 0 };
                zoomRef.current         = 0.35;
                targetZoomRef.current   = 0.35;
                setCScale(1);          // useEffect handles ref + redraw
                needsRenderRef.current  = true;
              }}
              style={{ ...modeBtn, flexShrink: 0,
                background: '#1a1a0e', color: '#c0b060',
                border: '1px solid #605030' }}
            >⌂</button>
          </div>
          {(formula.mode === 'julia' || formula.mode === 'custom') && (
            <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace' }}>
                {formula.mode === 'julia' ? 'Julia: z₀=pixel, c=fixed' : 'Custom: z₀=pixel, c=fixed — save your own presets'}
              </div>
              <div style={{ padding: '8px 8px 6px', borderRadius: 5,
                border: '1.5px solid #ffd700',
                background: '#1a1400cc',
                boxShadow: '0 0 10px #ffd70055, inset 0 0 6px #ffd70011' }}>
                <div style={{ fontSize: 9, color: '#ffd700', fontFamily: 'Roboto Mono, monospace', fontWeight: 700,
                  letterSpacing: '0.12em', marginBottom: 5, textShadow: '0 0 8px #ffd700' }}>✦ JULIA SEED</div>
                <LabelSlider label={`c Re: ${juliaC.x.toFixed(3)}`} min={-2} max={2} step={0.001} value={juliaC.x}
                  onChange={v => { setJuliaC(j => ({ ...j, x: v })); setFormula(f => ({ ...f, juliaCx: v })); }} />
                <LabelSlider label={`c Im: ${juliaC.y.toFixed(3)}`} min={-2} max={2} step={0.001} value={juliaC.y}
                  onChange={v => { setJuliaC(j => ({ ...j, y: v })); setFormula(f => ({ ...f, juliaCy: v })); }} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                <LabelSlider label={`Julia→Mandel: ${(jmBlend * 100).toFixed(0)}%`} min={0} max={1} step={0.01} value={jmBlend}
                  onChange={v => setJmBlend(v)} />
                <span style={{ fontSize: 9, fontWeight: 700, color: '#f0c060', background: '#5a2a00', border: '1px solid #c07030',
                  borderRadius: 3, padding: '1px 4px', whiteSpace: 'nowrap', flexShrink: 0 }}>NEW</span>
              </div>
            </div>
          )}
          {/* State-mixing blend — visible in all modes */}
          <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {(() => {
              // Log-mapped slider: raw 0=OFF, raw (0,1] → actual = 10^(3·raw−3)
              // Covers 0.001 → 1.0 (3 decades, ~333 steps per decade). Hard OFF at raw=0.
              const sbRaw = stateBlend <= 0 ? 0 : (Math.log10(stateBlend) + 3) / 3;
              const sbLabel = stateBlend <= 0
                ? 'State blend → c: OFF'
                : stateBlend < 0.01
                  ? `State blend → c: ${(stateBlend * 100).toFixed(3)}%`
                  : stateBlend < 0.1
                    ? `State blend → c: ${(stateBlend * 100).toFixed(2)}%`
                    : `State blend → c: ${(stateBlend * 100).toFixed(1)}%`;
              return (
                <LabelSlider label={sbLabel} min={0} max={1} step={0.001} value={sbRaw}
                  onChange={raw => {
                    const actual = raw <= 0 ? 0 : Math.pow(10, 3 * raw - 3);
                    setStateBlend(actual);
                  }} />
              );
            })()}
            <div style={{ fontSize: 11, color: '#38c8e0', fontFamily: 'Roboto Mono, monospace', paddingLeft: 2 }}>
              each step: mix(f(z), c, w) — OFF / 0.001→1.0 log scale
            </div>
          </div>
          {/* ── Noise ─────────────────────────────────────────────────── */}
          <div style={{ marginTop: 8, borderTop: '1px solid #2a2010', paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: '#7a6040', letterSpacing: '0.08em', fontFamily: 'Roboto Mono, monospace' }}>NOISE</div>
            <LabelSlider label={`Domain warp: ${domainWarp.toFixed(4)}`} min={0} max={0.1} step={0.0001} value={domainWarp}
              onChange={v => setDomainWarp(v)} />
            <div style={{ fontSize: 11, color: '#38c8e0', fontFamily: 'Roboto Mono, monospace', paddingLeft: 2 }}>
              bends the view coord — wavy-glass / liquid geometry
            </div>
            <LabelSlider label={`Seed noise z₀: ${seedNoise.toFixed(5)}`} min={0} max={0.005} step={0.00001} value={seedNoise}
              onChange={v => setSeedNoise(v)} />
            <div style={{ fontSize: 11, color: '#38c8e0', fontFamily: 'Roboto Mono, monospace', paddingLeft: 2 }}>
              perturbs orbit start — softens fold/symmetry seams
            </div>
            <LabelSlider label={`Escape dither: ${escapeDither.toFixed(3)}`} min={0} max={1} step={0.001} value={escapeDither}
              onChange={v => setEscapeDither(v)} />
            <div style={{ fontSize: 11, color: '#38c8e0', fontFamily: 'Roboto Mono, monospace', paddingLeft: 2 }}>
              jitters bailout threshold — organic furry edges
            </div>
            <LabelSlider label={`Color dither: ${colorDither.toFixed(3)}`} min={0} max={2} step={0.01} value={colorDither}
              onChange={v => setColorDither(v)} />
            <div style={{ fontSize: 11, color: '#38c8e0', fontFamily: 'Roboto Mono, monospace', paddingLeft: 2 }}>
              noise on smooth-iter — kills banding &amp; seam color jumps
            </div>
          </div>
          {/* c-scale — useful in all modes */}
          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
            <LabelSlider label={`c scale k: ${cScale.toFixed(4)}`} min={-4} max={4} step={0.001} value={cScale}
              onChange={v => setCScale(v)} />
            <div style={{ display: 'flex', gap: 4, paddingLeft: 2 }}>
              {([['1', 1], ['φ', 1.6180339887], ['e', 2.718281828], ['π', 3.14159265], ['√2', 1.41421356], ['−1', -1]] as [string, number][]).map(([lbl, val]) => (
                <button key={lbl} data-testid={`button-cscale-${lbl}`} onClick={() => setCScale(val)}
                  style={{ padding: '2px 6px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                    background: Math.abs(cScale - val) < 0.001 ? '#3a2000' : '#1a0e00cc',
                    color: Math.abs(cScale - val) < 0.001 ? '#ffb060' : '#806040',
                    border: Math.abs(cScale - val) < 0.001 ? '1px solid #c07030' : '1px solid #4a3010' }}
                >{lbl}</button>
              ))}
            </div>
          </div>
        </Section>

        {/* ── 4D Quaternion Explorer ────────────────────────────── */}
        <Section title="4D QUATERNION EXPLORER">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

            {/* Intro blurb */}
            <div style={{ fontSize: 10, color: '#7850b8', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace' }}>
              Renders a 4D fractal by fixing two extra dimensions (Z and W sliders) and showing the 2D cross-section — like a CT scan of a 4D solid. All colour, palette and hue controls still apply.
            </div>

            {/* Quick-start presets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>QUICK START — tap to load a known view</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {QUAT_PRESETS.map((p, i) => (
                  <button key={i} onClick={() => {
                    setQuatMode(p.mode);
                    setQuatSolid(p.solid);
                    setQuatSliceZ(p.sliceZ);   quatSliceZRef.current = p.sliceZ;
                    setQuatSliceW(p.sliceW);   quatSliceWRef.current = p.sliceW;
                    setQuatCz(p.cz);           quatCzRef.current     = p.cz;
                    setQuatCw(p.cw);           quatCwRef.current     = p.cw;
                    setQuatDepth(p.depth);     quatDepthRef.current  = p.depth;
                    if (p.mode === 1) {
                      setJuliaC({ x: p.jcx, y: p.jcy });
                      formulaRef.current = { ...formulaRef.current, juliaCx: p.jcx, juliaCy: p.jcy };
                    }
                    const cx = p.mode === 2 ? -0.5 : 0.0;
                    centerRef.current = { x: cx, y: 0 }; targetCenterRef.current = { x: cx, y: 0 };
                    zoomRef.current = 0.38; targetZoomRef.current = 0.38;
                    needsRenderRef.current = true;
                  }}
                    style={{ padding: '3px 7px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                      fontFamily: 'Roboto Mono, monospace',
                      background: '#160830cc', color: '#9060d0',
                      border: '1px solid #3a1870' }}
                  >{p.label}</button>
                ))}
              </div>
              {/* Contextual description of hovered/active preset — show desc of current config */}
              {(() => {
                const active = QUAT_PRESETS.find(p =>
                  p.mode === quatMode && p.solid === quatSolid &&
                  Math.abs(p.sliceZ - quatSliceZ) < 0.01 &&
                  Math.abs(p.sliceW - quatSliceW) < 0.01);
                return active ? (
                  <div style={{ fontSize: 10, color: '#604898', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace', paddingTop: 2 }}>
                    {active.desc}
                  </div>
                ) : null;
              })()}
            </div>

            {/* Mode */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>MODE</div>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['OFF', 'JULIA', 'MANDELBROT'] as const).map((lbl, val) => (
                  <button key={val} onClick={() => setQuatMode(val)}
                    style={{ flex: 1, padding: '4px 0', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                      fontFamily: 'Roboto Mono, monospace', fontWeight: quatMode === val ? 700 : 400,
                      background: quatMode === val ? '#2a0a4e' : '#160830cc',
                      color: quatMode === val ? '#c080ff' : '#5530a0',
                      border: `1px solid ${quatMode === val ? '#9040e0' : '#3a1870'}` }}
                  >{lbl}</button>
                ))}
              </div>
              <div style={{ fontSize: 10, color: '#604898', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace' }}>
                {quatMode === 0 && 'Off — normal fractal engine active.'}
                {quatMode === 1 && 'Julia — every pixel is a starting point; the seed (XY draggable + CZ/CW sliders) stays fixed.'}
                {quatMode === 2 && 'Mandelbrot — every pixel is a different seed value; starting point is always zero.'}
              </div>
            </div>

            {/* Solid fold */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>SOLID FOLD — symmetry pressed into each iteration</div>
              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                {(['NONE', 'CUBE', 'TETRA', 'ICO', 'KELVIN', 'SCD'] as const).map((lbl, val) => (
                  <button key={val} onClick={() => setQuatSolid(val)}
                    style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                      fontFamily: 'Roboto Mono, monospace', fontWeight: quatSolid === val ? 700 : 400,
                      background: quatSolid === val ? '#2a0a4e' : '#160830cc',
                      color: quatSolid === val ? '#c080ff' : '#5530a0',
                      border: `1px solid ${quatSolid === val ? '#9040e0' : '#3a1870'}` }}
                  >{lbl}</button>
                ))}
              </div>
              <div style={{ fontSize: 10, color: '#604898', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace' }}>
                {quatSolid === 0 && 'None — pure quaternion z²+c, no extra folding.'}
                {quatSolid === 1 && 'Cube / Octahedron — sorts axes by size each step, enforcing 6-fold cubic symmetry.'}
                {quatSolid === 2 && 'Tetrahedron — reflects across the three tetrahedral mirror planes each step.'}
                {quatSolid === 3 && 'Icosahedron — 5-fold golden-ratio symmetry; produces the most intricate, jewel-like shapes.'}
                {quatSolid === 4 && 'Kelvin cell — BCC lattice truncation; honeycomb-like 3D tiling symmetry.'}
                {quatSolid === 5 && 'SCD biprism — screw-axis aperiodic prism; the only known convex solid that forces aperiodic tiling. W slider controls screw pitch.'}
              </div>
            </div>

            {/* CT-scan sliders */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>4D CROSS-SECTION — drag to fly through the solid</div>
              <div style={{ fontSize: 10, color: '#604898', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace' }}>
                The fractal lives in 4D. These sliders fix the two extra axes (Z and W) so you see a flat 2D slice of it — like moving a knife through a 4D crystal.
              </div>

              {/* Slice Z */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
                  <span style={{ color: '#9060d0', letterSpacing: '0.08em' }}>SLICE  Z  — 3rd axis</span>
                  <span style={{ color: '#c080ff' }}>{quatSliceZ.toFixed(3)}</span>
                </div>
                <input type="range" min="-2" max="2" step="0.001" value={quatSliceZ}
                  onChange={e => setQuatSliceZ(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: '#9040e0' }} />
              </div>

              {/* Slice W */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
                  <span style={{ color: '#9060d0', letterSpacing: '0.08em' }}>SLICE  W  — 4th axis</span>
                  <span style={{ color: '#c080ff' }}>{quatSliceW.toFixed(3)}</span>
                </div>
                <input type="range" min="-2" max="2" step="0.001" value={quatSliceW}
                  onChange={e => setQuatSliceW(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: '#9040e0' }} />
              </div>
            </div>

            {/* Julia C-z / C-w — only in Julia mode */}
            {quatMode === 1 && <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, borderTop: '1px solid #2a1050', paddingTop: 8 }}>
                <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>JULIA SEED — the fixed constant c</div>
                <div style={{ fontSize: 10, color: '#604898', lineHeight: 1.5, fontFamily: 'Roboto Mono, monospace' }}>
                  The XY components come from the draggable seed dot on the canvas. These sliders set its Z and W components in 4D — together they define the shape of the Julia set.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
                    <span style={{ color: '#9060d0', letterSpacing: '0.08em' }}>JULIA C·Z</span>
                    <span style={{ color: '#c080ff' }}>{quatCz.toFixed(3)}</span>
                  </div>
                  <input type="range" min="-2" max="2" step="0.001" value={quatCz}
                    onChange={e => setQuatCz(parseFloat(e.target.value))}
                    style={{ width: '100%', accentColor: '#9040e0' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
                    <span style={{ color: '#9060d0', letterSpacing: '0.08em' }}>JULIA C·W</span>
                    <span style={{ color: '#c080ff' }}>{quatCw.toFixed(3)}</span>
                  </div>
                  <input type="range" min="-2" max="2" step="0.001" value={quatCw}
                    onChange={e => setQuatCw(parseFloat(e.target.value))}
                    style={{ width: '100%', accentColor: '#9040e0' }} />
                </div>
              </div>
            </>}

            {/* Depth */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 9, color: '#9060d0', letterSpacing: '0.1em', fontFamily: 'Roboto Mono, monospace' }}>ITERATION DEPTH</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, fontFamily: 'Roboto Mono, monospace' }}>
                  <span style={{ color: '#9060d0' }}>DEPTH — higher = more detail, slower</span>
                  <span style={{ color: '#c080ff' }}>{quatDepth}</span>
                </div>
                <input type="range" min="4" max="256" step="1" value={quatDepth}
                  onChange={e => setQuatDepth(parseInt(e.target.value))}
                  style={{ width: '100%', accentColor: '#9040e0' }} />
              </div>
            </div>

          </div>
        </Section>

        {/* ── Behaviours ─────────────────────────────────────────── */}
        <Section title="BEHAVIOURS">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <BehToggle label="Distance blend"    on={formula.behDist}     onChange={() => setFormula(f => ({ ...f, behDist: !f.behDist }))} />
            <BehToggle label="Alternating forms" on={formula.behAlt}      onChange={() => setFormula(f => ({ ...f, behAlt: !f.behAlt }))} />
            <BehToggle label="Plane fold"        on={formula.behFold}     onChange={() => setFormula(f => ({ ...f, behFold: !f.behFold }))} />
            <BehToggle label="Log-polar warp"    on={formula.behLogPolar} onChange={() => setFormula(f => ({ ...f, behLogPolar: !f.behLogPolar }))} />
            <BehToggle label="Zoom jumps"        on={formula.behZoomJump} onChange={() => setFormula(f => ({ ...f, behZoomJump: !f.behZoomJump }))} />
            <BehToggle label="Escape hybrid"     on={formula.behEscape}   onChange={() => setFormula(f => ({ ...f, behEscape: !f.behEscape }))} />

            {/* Manhattan blend */}
            <BehToggle label="Manhattan blend"   on={formula.behManhattan} onChange={() => setFormula(f => ({ ...f, behManhattan: !f.behManhattan }))} />
            <div style={{ opacity: formula.behManhattan ? 1 : 0.35, pointerEvents: formula.behManhattan ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  Edge blend: ${((formula.manhattanBlend ?? 0.5) * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={formula.manhattanBlend ?? 0.5}
                onChange={v => setFormula(f => ({ ...f, manhattanBlend: v }))}
              />
              <LabelSlider
                label={`  Inner warp: ${((formula.manhattanWarp ?? 0) * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={formula.manhattanWarp ?? 0}
                onChange={v => setFormula(f => ({ ...f, manhattanWarp: v }))}
              />
            </div>

            {/* Chebyshev blend */}
            <BehToggle label="Chebyshev blend"   on={formula.behChebyshev} onChange={() => setFormula(f => ({ ...f, behChebyshev: !f.behChebyshev }))} />
            <div style={{ opacity: formula.behChebyshev ? 1 : 0.35, pointerEvents: formula.behChebyshev ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  Edge blend: ${((formula.chebyshevBlend ?? 0.5) * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={formula.chebyshevBlend ?? 0.5}
                onChange={v => setFormula(f => ({ ...f, chebyshevBlend: v }))}
              />
              <LabelSlider
                label={`  Inner warp: ${((formula.chebyshevWarp ?? 0) * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={formula.chebyshevWarp ?? 0}
                onChange={v => setFormula(f => ({ ...f, chebyshevWarp: v }))}
              />
            </div>

            {/* Polygon distance */}
            <BehToggle label="Polygon shape"     on={formula.behPolygon}   onChange={() => setFormula(f => ({ ...f, behPolygon: !f.behPolygon }))} />
            <div style={{ opacity: formula.behPolygon ? 1 : 0.35, pointerEvents: formula.behPolygon ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  Sides: ${formula.polygonSides ?? 6}`}
                min={3} max={12} step={1}
                value={formula.polygonSides ?? 6}
                onChange={v => setFormula(f => ({ ...f, polygonSides: v }))}
              />
              <LabelSlider
                label={`  Blend: ${((formula.polygonBlend ?? 0.5) * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={formula.polygonBlend ?? 0.5}
                onChange={v => setFormula(f => ({ ...f, polygonBlend: v }))}
              />
            </div>

            {/* Singular perturbation λ/zⁿ */}
            <BehToggle label="Perturbation λ/zⁿ" on={formula.behPerturb} onChange={() => setFormula(f => ({ ...f, behPerturb: !f.behPerturb }))} />
            <div style={{ opacity: formula.behPerturb ? 1 : 0.35, pointerEvents: formula.behPerturb ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  λ real: ${(formula.perturbLambdaR ?? 0.1).toFixed(3)}`}
                min={-1} max={1} step={0.001}
                value={formula.perturbLambdaR ?? 0.1}
                onChange={v => setFormula(f => ({ ...f, perturbLambdaR: v }))}
              />
              <LabelSlider
                label={`  λ imag: ${(formula.perturbLambdaI ?? 0).toFixed(3)}`}
                min={-1} max={1} step={0.001}
                value={formula.perturbLambdaI ?? 0}
                onChange={v => setFormula(f => ({ ...f, perturbLambdaI: v }))}
              />
              <LabelSlider
                label={`  Power n: ${formula.perturbPower ?? 2}`}
                min={1} max={4} step={1}
                value={formula.perturbPower ?? 2}
                onChange={v => setFormula(f => ({ ...f, perturbPower: v }))}
              />
            </div>

            {/* Biomorphs (Pickover 1986) */}
            <BehToggle label="Biomorph (Pickover)" on={formula.behBiomorph} onChange={() => setFormula(f => ({ ...f, behBiomorph: !f.behBiomorph }))} />
            <div style={{ opacity: formula.behBiomorph ? 1 : 0.35, pointerEvents: formula.behBiomorph ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  Threshold: ${(formula.biomorphER ?? 2.0).toFixed(2)}`}
                min={-2} max={10} step={0.01}
                value={formula.biomorphER ?? 2.0}
                onChange={v => setFormula(f => ({ ...f, biomorphER: v }))}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginTop: 2 }}>
                <span style={{ minWidth: 32 }}>Axis:</span>
                {([['Both', 0], ['Re', 1], ['Im', 2]] as [string, number][]).map(([l, v]) => (
                  <button key={v}
                    onClick={() => setFormula(f => ({ ...f, biomorphMode: v }))}
                    style={{ padding: '2px 7px', fontSize: 9, borderRadius: 3, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                      background: (formula.biomorphMode ?? 0) === v ? '#3a2000' : '#1a0e00cc',
                      color:      (formula.biomorphMode ?? 0) === v ? '#ffb060' : '#806040',
                      border:     (formula.biomorphMode ?? 0) === v ? '1px solid #c07030' : '1px solid #4a3010' }}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            {/* Branch Root — fractional power z^r */}
            <BehToggle
              label="Branch Root  z^r"
              on={formula.behBranchRoot}
              onChange={() => setFormula(f => ({ ...f, behBranchRoot: !f.behBranchRoot }))}
            />
            <div style={{ opacity: formula.behBranchRoot ? 1 : 0.35, pointerEvents: formula.behBranchRoot ? 'auto' : 'none', paddingLeft: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <LabelSlider
                label={`  r = ${(formula.branchR ?? 0.5).toFixed(3)}  ${(() => { const inv = 1/(formula.branchR ?? 0.5); const n = Math.round(inv); return Math.abs(inv - n) < 0.04 ? `(≈ ${n === 2 ? '√' : n === 3 ? '∛' : n === 4 ? '∜' : `${n}th root`})` : ''; })()}`}
                min={0.01} max={0.99} step={0.001}
                value={formula.branchR ?? 0.5}
                onChange={v => setFormula(f => ({ ...f, branchR: v }))}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, paddingLeft: 2, marginTop: 2 }}>
                {([
                  { label: '√ ½',       r: 0.5   },
                  { label: '∛ ⅓',       r: 0.333 },
                  { label: '∜ ¼',       r: 0.25  },
                  { label: '⅕ 5th',     r: 0.2   },
                  { label: 'φ−1 golden',r: 0.618 },
                  { label: '½√2 ≈0.707',r: 0.707 },
                ] as { label: string; r: number }[]).map(({ label, r }) => {
                  const active = Math.abs((formula.branchR ?? 0.5) - r) < 0.002;
                  return (
                    <button
                      key={r}
                      data-testid={`branch-root-preset-${r}`}
                      onClick={() => setFormula(f => ({ ...f, branchR: r }))}
                      style={{
                        padding: '3px 7px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                        fontFamily: 'Roboto Mono, monospace',
                        background: active ? '#3a2800' : '#1a1008cc',
                        color:      active ? '#ffd080' : '#9090a0',
                        border:     active ? '1px solid #c07830' : '1px solid #3a3020',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Section>

        {/* ── Colour ──────────────────────────────────────────────── */}
        <Section title="COLOUR">
          {/* Swatch bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginBottom: 6 }}>
            {PALETTE_SWATCHES.map((grad, i) => (
              <div
                key={i}
                data-testid={`swatch-palette-${i}`}
                title={PALETTE_NAMES[i]}
                onClick={() => { setPalette(i); paletteRef.current = i; needsRenderRef.current = true; }}
                style={{
                  width: 42, height: 26, borderRadius: 3, cursor: 'pointer',
                  background: grad,
                  outline: palette === i ? '2px solid #c09040' : i === 12 ? '1px solid #c09040' : '1px solid #3a2a10',
                  outlineOffset: palette === i ? '1px' : '0px',
                  flexShrink: 0,
                  boxShadow: i === 12 ? '0 0 4px #c0904066' : undefined,
                }}
              />
            ))}
          </div>
          {/* Palette name */}
          <div style={{ fontSize: 10, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            {PALETTE_NAMES[palette]}
          </div>
          <LabelSlider label={`Max iterations: ${maxIter}${maxIter > 256 ? ' · intensive' : ''}`} min={1} max={512} step={1} value={maxIter}
            onChange={v => setMaxIter(v)} />

          {/* ── Cosine IQ shape — contextual, only when palette 12 is active ── */}
          {palette === 12 && (
            <div style={{ marginBottom: 10, padding: '8px 8px 6px', borderRadius: 4,
              border: '1px solid #4a3820', background: '#1a1004' }}>
              <div style={{ fontSize: 9, color: '#c09040', fontFamily: 'Roboto Mono', fontWeight: 700,
                letterSpacing: 1, marginBottom: 6 }}>COSINE IQ SHAPE</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 3 }}>
                {ORBIT_PALETTES.map((pal, i) => {
                  const mid = pal.a.map((v, j) => Math.round((v + pal.b[j]) * 255));
                  const swatch = `rgb(${mid[0]},${mid[1]},${mid[2]})`;
                  return (
                    <button key={pal.name}
                      onClick={() => { setPalPreset(i); palPresetRef.current = i; needsRenderRef.current = true; }}
                      style={{ padding: '5px 3px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                        fontFamily: 'Roboto Mono', fontWeight: palPreset===i ? 700 : 400,
                        background: palPreset===i ? swatch : '#241808',
                        color:      palPreset===i ? '#000' : '#9a7a50',
                        border: `1px solid ${palPreset===i ? swatch : '#4a3820'}` }}>
                      {pal.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Hue shift — greyed for Op Art */}
          <div style={{ opacity: palette === 11 ? 0.6 : 1, pointerEvents: palette === 11 ? 'none' : 'auto' }}>
            <LabelSlider
              label={`Hue shift: ${Math.round(hueShift * 360)}°`}
              min={0} max={1} step={0.002}
              value={hueShift}
              onChange={v => setHueShift(v)}
            />
          </div>
          {/* Oklab hue toggle — only shown when hue shift is non-zero */}
          {hueShift > 0.005 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <button
                data-testid="button-oklab-hue"
                title="Oklab: perceptual hue rotation — preserves perceived brightness. HSV: legacy mode, can create brightness spikes."
                onClick={() => { const n = !oklabHue; setOklabHue(n); oklabHueRef.current = n; needsRenderRef.current = true; }}
                style={{ padding: '3px 10px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                  background: oklabHue ? '#001a2a' : '#0a0f14cc',
                  color:      oklabHue ? '#40c0ff' : '#4a6a80',
                  border: `1px solid ${oklabHue ? '#40c0ff' : '#2a4050'}`,
                  boxShadow: oklabHue ? '0 0 5px #40c0ff55' : 'none' }}>
                {oklabHue ? '◉ OKLAB HUE' : '○ OKLAB HUE'}
              </button>
              <span style={{ fontSize: 9, color: '#4a6070', fontFamily: 'Roboto Mono, monospace' }}>
                {oklabHue ? 'perceptual — no brightness spikes' : 'HSV legacy'}
              </span>
            </div>
          )}
          {/* Colour domain warp — smears t before palette lookup */}
          <LabelSlider
            label={`Colour warp: ${colorWarpStr.toFixed(3)}`}
            min={0} max={0.3} step={0.001}
            value={colorWarpStr}
            onChange={v => setColorWarpStr(v)}
          />
          {/* Stripes + φ-bands toggles */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace' }}>
            <span>Stripes:</span>
            <button
              data-testid="button-stripes-off"
              onClick={() => setStripes(false)}
              style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                background: !stripes ? '#3a2000' : '#1a0e00cc', color: !stripes ? '#ffb060' : '#806040',
                border: !stripes ? '1px solid #c07030' : '1px solid #4a3010' }}
            >Smooth</button>
            <button
              data-testid="button-stripes-on"
              onClick={() => setStripes(true)}
              style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                background: stripes ? '#3a2000' : '#1a0e00cc', color: stripes ? '#ffb060' : '#806040',
                border: stripes ? '1px solid #c07030' : '1px solid #4a3010' }}
            >Stripes</button>
            <button
              data-testid="button-phi-stripe"
              onClick={() => { const v = !phiStripe; setPhiStripe(v); phiStripeRef.current = v; needsRenderRef.current = true; }}
              style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                background: phiStripe ? '#1a2e00' : '#0e1a00cc', color: phiStripe ? '#90d040' : '#506030',
                border: phiStripe ? '1px solid #70b020' : '1px solid #304010' }}
            >φ bands</button>
          </div>
          {/* Band density — log scale 0.2×–500×, slider position 0–1000 */}
          {(() => {
            const _bfLogMin = Math.log(0.2);
            const _bfLogMax = Math.log(500);
            const _bfToPos  = (f: number) => Math.round(((Math.log(Math.max(f, 0.2)) - _bfLogMin) / (_bfLogMax - _bfLogMin)) * 1000);
            const _bfFromPos = (p: number) => Math.exp(_bfLogMin + (p / 1000) * (_bfLogMax - _bfLogMin));
            const _bfLabel  = bandFreq < 10 ? bandFreq.toFixed(1) : Math.round(bandFreq).toString();
            return (
              <div style={{ marginTop: 6, opacity: (stripes || phiStripe || palette === 11) ? 1 : 0.35, pointerEvents: (stripes || phiStripe || palette === 11) ? 'auto' : 'none' }}>
                <LabelSlider
                  label={`Band density: ${_bfLabel}×`}
                  min={0} max={1000} step={1}
                  value={_bfToPos(bandFreq)}
                  onChange={p => { const v = _bfFromPos(p); setBandFreq(v); bandFreqRef.current = v; needsRenderRef.current = true; }}
                />
              </div>
            );
          })()}

          {/* Color remap — power curve lifts/crushes blacks */}
          <LabelSlider
            label={`Color remap: ${colorRemap === 1.0 ? 'flat' : colorRemap < 1 ? `lift ${colorRemap.toFixed(2)}` : `crush ${colorRemap.toFixed(2)}`}`}
            min={0.1} max={2.0} step={0.01}
            value={colorRemap}
            onChange={v => { setColorRemap(v); colorRemapRef.current = v; needsRenderRef.current = true; }}
          />
          <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            {'< 1 opens black detail · > 1 deepens contrast'}
          </div>

          {/* ── Map Colors ─────────────────────────────────────────── */}
          <div style={{ marginTop: 10, marginBottom: 4, fontSize: 9, color: '#5a7aaa', fontFamily: 'Roboto Mono',
            fontWeight: 700, letterSpacing: 1 }}>MAP COLORS</div>
          <button
            data-testid="button-map-active-toggle-colour"
            onClick={() => { const n = !mapActive; setMapActive(n); mapActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 8,
              background: mapActive ? '#001428' : '#1a1208',
              color:      mapActive ? '#44aaff' : '#7a5030',
              border: `1px solid ${mapActive ? '#1855aa' : '#3a2a10'}` }}>
            {mapActive ? '◉ Map Colors ON' : '○ Map Colors'}
          </button>
          <div style={{ opacity: mapActive ? 1 : 0.38, pointerEvents: mapActive ? 'auto' : 'none' }}>
            <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
              {(['Natural','RYB+','Custom'] as const).map((label) => {
                const key = label === 'Natural' ? 'natural' : label === 'RYB+' ? 'ryb' : 'custom';
                const active = mapPreset === key;
                return (
                  <button key={label}
                    onClick={() => {
                      setMapPreset(key as 'natural'|'ryb'|'custom');
                      if (key === 'natural') { const c = [...MAP_NATURAL]; setMapColors(c); mapColorsRef.current = c; }
                      else if (key === 'ryb')  { const c = [...MAP_RYB];     setMapColors(c); mapColorsRef.current = c; }
                      needsRenderRef.current = true;
                    }}
                    style={{ flex: 1, padding: '5px 0', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                      fontFamily: 'Roboto Mono', fontWeight: active ? 700 : 400,
                      background: active ? '#001428' : '#1a1208',
                      color:      active ? '#44aaff' : '#7a5030',
                      border: `1px solid ${active ? '#1855aa' : '#3a2a10'}` }}>
                    {label}
                  </button>
                );
              })}
            </div>
            <LabelSlider label={`Colors: ${mapN}`} min={2} max={11} step={1} value={mapN}
              onChange={v => { const n = Math.round(v); setMapN(n); mapNRef.current = n; needsRenderRef.current = true; }} />
            <LabelSlider label={`Asymmetry: ${mapAngleWeight.toFixed(2)}`} min={0} max={1} step={0.01} value={mapAngleWeight}
              onChange={v => setMapAngleWeight(v)} />
            <div style={{ display: 'flex', gap: 3, marginBottom: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 9, color: '#7a5030', fontFamily: 'Roboto Mono', marginRight: 4 }}>Sectors:</span>
              {[2,4,6,8].map(s => (
                <button key={s}
                  onClick={() => { setMapSym(s); mapSymRef.current = s; needsRenderRef.current = true; }}
                  style={{ flex: 1, padding: '4px 0', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                    fontFamily: 'Roboto Mono', fontWeight: mapSym===s ? 700 : 400,
                    background: mapSym===s ? '#001428' : '#1a1208',
                    color:      mapSym===s ? '#44aaff' : '#7a5030',
                    border: `1px solid ${mapSym===s ? '#1855aa' : '#3a2a10'}` }}>
                  {s}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 3, marginTop: 4 }}>
              {mapColors.slice(0, mapN).map((hex, i) => (
                <label key={i} style={{ position: 'relative', cursor: 'pointer' }} title={`Color ${i+1}: ${hex}`}>
                  <div style={{ width: '100%', paddingBottom: '100%', borderRadius: 3,
                    background: hex, border: '2px solid #3a2a10' }} />
                  <input type="color" value={hex}
                    onChange={e => {
                      const nc = [...mapColors]; nc[i] = e.target.value;
                      setMapColors(nc); mapColorsRef.current = nc;
                      setMapPreset('custom'); needsRenderRef.current = true;
                    }}
                    style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
                </label>
              ))}
              {Array.from({length: 11 - mapN}).map((_, i) => (
                <div key={`empty-${i}`} style={{ width: '100%', paddingBottom: '100%', borderRadius: 3,
                  background: '#1a1208', border: '1px dashed #3a2a10', opacity: 0.3 }} />
              ))}
            </div>
          </div>

          {/* ── Angle Blend + Ext Orbit Trap ──────────────────────── */}
          <div style={{ marginTop: 10, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Exterior Structure:
          </div>
          <LabelSlider
            label={`Angle blend: ${angleBlend === 0 ? 'off' : angleBlend.toFixed(2)}`}
            min={0} max={1} step={0.01}
            value={angleBlend}
            onChange={v => { setAngleBlend(v); angleBlendRef.current = v; needsRenderRef.current = true; }}
          />
          <LabelSlider
            label={`Orbit trap ext: ${extTrapBlend === 0 ? 'off' : extTrapBlend.toFixed(2)}`}
            min={0} max={1} step={0.01}
            value={extTrapBlend}
            onChange={v => { setExtTrapBlend(v); extTrapBlendRef.current = v; needsRenderRef.current = true; }}
          />

          {/* ── Noise Isocurve + Gate ─────────────────────────────── */}
          <div style={{ marginTop: 10, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Noise:
          </div>
          <LabelSlider
            label={`Isocurve bin: ${noiseBin <= 1.5 ? 'off' : noiseBin.toFixed(0)}`}
            min={1} max={50} step={1}
            value={noiseBin}
            onChange={v => { setNoiseBin(v); noiseBinRef.current = v; needsRenderRef.current = true; }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ flex: 1 }}>
              <LabelSlider
                label={`Noise fade: ${noiseFade === 0 ? 'off' : noiseFade >= 1 ? noiseFade.toFixed(1) + '×' : noiseFade.toFixed(2)}`}
                min={0} max={500} step={0.1}
                value={Math.min(noiseFade, 500)}
                onChange={v => { setNoiseFade(v); noiseFadeRef.current = v; needsRenderRef.current = true; }}
              />
            </div>
            <input
              type="number"
              min={0}
              step={0.1}
              value={noiseFade === 0 ? '' : noiseFade}
              placeholder="0"
              onChange={e => {
                const v = parseFloat(e.target.value);
                const clamped = isNaN(v) ? 0 : Math.max(0, v);
                setNoiseFade(clamped); noiseFadeRef.current = clamped; needsRenderRef.current = true;
              }}
              style={{ width: 58, background: '#111', border: '1px solid #333', borderRadius: 3,
                color: '#c8a84a', fontFamily: 'Roboto Mono, monospace', fontSize: 11,
                padding: '2px 4px', textAlign: 'right' }}
            />
          </div>

          {/* ── Scale Convergence + Windowing ─────────────────────── */}
          <div style={{ marginTop: 10, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Scale Convergence:
          </div>
          <LabelSlider
            label={`Convergence: ${targetScale === 0 ? 'off' : targetScale.toFixed(2)}`}
            min={0} max={1} step={0.01}
            value={targetScale}
            onChange={v => { setTargetScale(v); targetScaleRef.current = v; needsRenderRef.current = true; }}
          />
          <div style={{ marginTop: 6, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Window:
          </div>
          <LabelSlider
            label={`Center: ${winCenter.toFixed(0)}`}
            min={0} max={200} step={1}
            value={winCenter}
            onChange={v => { setWinCenter(v); winCenterRef.current = v; needsRenderRef.current = true; }}
          />
          <LabelSlider
            label={`Width: ${winWidth === 0 ? 'off' : winWidth.toFixed(0)}`}
            min={0} max={200} step={1}
            value={winWidth}
            onChange={v => { setWinWidth(v); winWidthRef.current = v; needsRenderRef.current = true; }}
          />

          {/* ── Interior Colouring ────────────────────────────────── */}
          <div style={{ marginTop: 10, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Interior:
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {(['Off', 'Trap', 'Angle', 'Blend'] as const).map((label, i) => (
              <button
                key={i}
                data-testid={`button-interior-mode-${i}`}
                onClick={() => { setInteriorMode(i); interiorModeRef.current = i; needsRenderRef.current = true; }}
                style={{
                  padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                  fontFamily: 'Roboto Mono, monospace',
                  background: interiorMode === i ? '#3a2000' : '#1a0e00cc',
                  color: interiorMode === i ? '#ffb060' : '#806040',
                  border: interiorMode === i ? '1px solid #c07030' : '1px solid #4a3010',
                }}
              >{label}</button>
            ))}
          </div>
          {/* Strength + Ring scale sliders — always visible, greyed when mode is Off */}
          <div style={{ opacity: interiorMode === 0 ? 0.6 : 1, pointerEvents: interiorMode === 0 ? 'none' : 'auto' }}>
            <div style={{ marginTop: 6 }}>
              <LabelSlider
                label={`Strength: ${Math.round(interiorStr * 100)}%`}
                min={0} max={1} step={0.01}
                value={interiorStr}
                onChange={v => { setInteriorStr(v); interiorStrRef.current = v; needsRenderRef.current = true; }}
              />
            </div>
            {/* Ring scale — only meaningful for Trap and Blend modes */}
            <div style={{ marginTop: 4, opacity: interiorMode === 2 ? 0.6 : 1, pointerEvents: interiorMode === 2 ? 'none' : 'auto' }}>
              <LabelSlider
                label={`Ring scale: ${interiorScale.toFixed(2)}`}
                min={0.05} max={3} step={0.05}
                value={interiorScale}
                onChange={v => { setInteriorScale(v); interiorScaleRef.current = v; needsRenderRef.current = true; }}
              />
            </div>
          </div>
          {/* ── Print safe gamut clamp ─────────────────────────────── */}
          <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace' }}>Print safe:</span>
            <button
              data-testid="button-gamut-compress-off"
              onClick={() => setGamutCompress(false)}
              style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono, monospace',
                background: !gamutCompress ? '#3a2000' : '#1a0e00cc',
                color: !gamutCompress ? '#ffb060' : '#806040',
                border: !gamutCompress ? '1px solid #c07030' : '1px solid #4a3010' }}
            >Off</button>
            <button
              data-testid="button-gamut-compress-on"
              onClick={() => setGamutCompress(true)}
              style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono, monospace',
                background: gamutCompress ? '#003a20' : '#1a0e00cc',
                color: gamutCompress ? '#00ff88' : '#806040',
                border: gamutCompress ? '1px solid #00cc66' : '1px solid #4a3010',
                boxShadow: gamutCompress ? '0 0 6px #00ff8866' : undefined }}
            >CMYK safe</button>
          </div>
        </Section>

        {/* ── View ───────────────────────────────────────────────── */}
        <Section title="VIEW">
          <LabelSlider label={`Double-tap zoom factor: ${zoomStep.toFixed(1)}×`} min={1.5} max={10} step={0.5} value={zoomStep}
            onChange={v => setZoomStep(v)} />
          <div style={{ fontSize: 9, color: '#4a3818', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
            Single tap = open/close panel · Double-tap = zoom in · Pinch = free zoom
          </div>
          <SlotSelect
            label="Tessellation grid"
            options={GRID_OPTIONS}
            value={gridPx}
            onChange={v => setGridPx(v)}
          />
          {formula.slotC === 4 && (
            <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <LabelSlider label={`Pole Re: ${poleC.x.toFixed(2)}`} min={-2} max={2} step={0.01} value={poleC.x}
                onChange={v => setPoleC(p => ({ ...p, x: v }))} />
              <LabelSlider label={`Pole Im: ${poleC.y.toFixed(2)}`} min={-2} max={2} step={0.01} value={poleC.y}
                onChange={v => setPoleC(p => ({ ...p, y: v }))} />
              <LabelSlider label={`Strength: ${poleStr.toFixed(2)}`} min={0.02} max={2} step={0.01} value={poleStr}
                onChange={v => setPoleStr(v)} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace' }}>
                <span>Mode:</span>
                <button
                  data-testid="button-pole-attract"
                  onClick={() => setPoleRepel(false)}
                  style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                    background: !poleRepel ? '#3a2000' : '#1a0e00cc', color: !poleRepel ? '#ffb060' : '#806040',
                    border: !poleRepel ? '1px solid #c07030' : '1px solid #4a3010' }}
                >Attract</button>
                <button
                  data-testid="button-pole-repel"
                  onClick={() => setPoleRepel(true)}
                  style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                    background: poleRepel ? '#3a2000' : '#1a0e00cc', color: poleRepel ? '#ffb060' : '#806040',
                    border: poleRepel ? '1px solid #c07030' : '1px solid #4a3010' }}
                >Repel</button>
              </div>
            </div>
          )}
          {formula.slotC === 11 && (
            <div style={{ marginTop: 4 }}>
              <LabelSlider label={`Arms: ${spiralN}`} min={3} max={12} step={1} value={spiralN}
                onChange={v => setSpiralN(Math.round(v))} />
            </div>
          )}
          {formula.slotC === 6 && (
            <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <LabelSlider label={`Angle: ${rotateAngle.toFixed(3)} rad`} min={0} max={6.283} step={0.001} value={rotateAngle}
                onChange={v => setRotateAngle(v)} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#c09040', fontFamily: 'Roboto Mono, monospace' }}>
                <span>Accumulate:</span>
                <button
                  data-testid="button-rotate-acc-off"
                  onClick={() => setRotateAcc(false)}
                  style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                    background: !rotateAcc ? '#3a2000' : '#1a0e00cc', color: !rotateAcc ? '#ffb060' : '#806040',
                    border: !rotateAcc ? '1px solid #c07030' : '1px solid #4a3010' }}
                >Fixed</button>
                <button
                  data-testid="button-rotate-acc-on"
                  onClick={() => setRotateAcc(true)}
                  style={{ padding: '3px 8px', fontSize: 10, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                    background: rotateAcc ? '#3a2000' : '#1a0e00cc', color: rotateAcc ? '#ffb060' : '#806040',
                    border: rotateAcc ? '1px solid #c07030' : '1px solid #4a3010' }}
                >a·√i</button>
              </div>
            </div>
          )}
          {formula.slotC === 14 && (
            <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <LabelSlider label={`Box fold r: ${boxFoldR.toFixed(2)}`} min={0.1} max={3} step={0.01} value={boxFoldR}
                onChange={v => setBoxFoldR(v)} />
              <LabelSlider
                label={`Fold dynamics: ${(foldDyn * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01}
                value={foldDyn}
                onChange={v => setFoldDyn(v)}
              />
              <div style={{ fontSize: 9, color: '#4a3818', fontFamily: 'Roboto Mono, monospace' }}>
                0% = static radius · 100% = orbit-trap driven (biological feedback)
              </div>
            </div>
          )}
        </Section>

        {/* ── Warp Image ─────────────────────────────────────────── */}
        <Section title="WARP IMAGE">

          {/* ── Mode A: Fractal orbit warps your photo ── */}
          <div style={{ fontSize: 9, color: '#5a7050', fontFamily: 'Roboto Mono, monospace', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>
            Mode A — Fractal warps your photo
          </div>
          <label data-testid="label-warp-image-pick" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
            padding: '6px 10px', background: '#0e1a0e', border: '1px solid #2a4a2a', borderRadius: 4, marginBottom: 4 }}>
            <ImageIcon size={13} color="#80d0a0" />
            <span style={{ fontSize: 11, color: '#80d0a0', fontFamily: 'Roboto Mono, monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {warpImgName ?? 'Load photo to warp…'}
            </span>
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleWarpImage} data-testid="input-warp-image" />
          </label>
          {/* Fractal-orbit activate button */}
          <button data-testid="button-fractal-orbit-warp"
            disabled={!warpImgName}
            onClick={() => { setWarpSrc(0); setWarpActive(true); warpSrcRef.current = 0; warpActiveRef.current = true; forceRenderRef.current = true; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4, cursor: warpImgName ? 'pointer' : 'default',
              opacity: warpImgName ? 1 : 0.55, fontFamily: 'Roboto Mono, monospace', marginBottom: 12,
              background: (warpActive && warpSrc === 0) ? '#0e2a1a' : '#111',
              color: (warpActive && warpSrc === 0) ? '#80d0a0' : '#556655',
              border: (warpActive && warpSrc === 0) ? '1px solid #3a8a5a' : '1px solid #222' }}>
            {(warpActive && warpSrc === 0) ? '✦ Fractal orbit warping ON' : 'Warp photo with fractal orbit'}
          </button>

          {/* ── Mode B: Your second image warps your first image ── */}
          <div style={{ fontSize: 9, color: '#7a6a30', fontFamily: 'Roboto Mono, monospace', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 1 }}>
            Mode B — Second image displaces first
          </div>
          <label data-testid="label-disp-image-pick" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
            padding: '6px 10px', background: '#1a1a0e', border: '1px solid #4a4a2a', borderRadius: 4, marginBottom: 4 }}>
            <ImageIcon size={13} color="#d0c880" />
            <span style={{ fontSize: 11, color: '#d0c880', fontFamily: 'Roboto Mono, monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {dispImgName ?? 'Load displacement image…'}
            </span>
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleDispImage} data-testid="input-disp-image" />
          </label>
          {/* Image-to-image activate button — needs both images */}
          <button data-testid="button-image-image-warp"
            disabled={!warpImgName || !dispImgName}
            onClick={() => {
              // If already in Mode B → toggle back to Mode A (fractal orbit)
              const goingToModeA = warpActive && warpSrc === 1;
              const nextSrc = goingToModeA ? 0 : 1;
              setWarpSrc(nextSrc); setWarpActive(true);
              warpSrcRef.current = nextSrc; warpActiveRef.current = true;
              forceRenderRef.current = true; needsRenderRef.current = true;
            }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4,
              cursor: (warpImgName && dispImgName) ? 'pointer' : 'default',
              opacity: (warpImgName && dispImgName) ? 1 : 0.55, fontFamily: 'Roboto Mono, monospace', marginBottom: 4,
              background: (warpActive && warpSrc === 1) ? '#2a1a0e' : '#111',
              color: (warpActive && warpSrc === 1) ? '#d0c880' : '#665530',
              border: (warpActive && warpSrc === 1) ? '1px solid #8a6a2a' : '1px solid #222' }}>
            {(warpActive && warpSrc === 1) ? '✦ Image→Image ON — tap to switch to fractal orbit' : 'Displace image with second image'}
          </button>
          <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 10, lineHeight: 1.4 }}>
            Pixel colours of the displacement image shift the UV coordinates used to sample your first photo. No fractal involved.
          </div>

          {/* ── Warp toggle button ── */}
          <button data-testid="button-warp-toggle"
            disabled={!warpImgName}
            onClick={() => {
              const next = !warpActive;
              setWarpActive(next); warpActiveRef.current = next;
              forceRenderRef.current = true; needsRenderRef.current = true;
            }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4,
              cursor: warpImgName ? 'pointer' : 'default',
              opacity: warpImgName ? 1 : 0.55,
              fontFamily: 'Roboto Mono, monospace', marginBottom: 6,
              background: warpActive ? '#0e1a2a' : '#2a0a0a',
              color: warpActive ? '#80b0e0' : '#d08080',
              border: warpActive ? '1px solid #3a6a9a' : '1px solid #8a3a3a' }}>
            {warpActive
              ? `✦ Warp ON — click to suspend (show fractal)`
              : `Warp suspended — click to resume ${warpSrc === 0 ? 'fractal orbit' : 'image→image'}`}
          </button>

          {/* ── Hide / Show fractal toggle ── */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 10, opacity: warpActive ? 1 : 0.55, pointerEvents: warpActive ? 'auto' : 'none' }}>
            <button data-testid="button-hide-fractal"
              onClick={() => { setWarpBlend(1.0); warpBlendRef.current = 1.0; forceRenderRef.current = true; needsRenderRef.current = true; }}
              style={{ flex: 1, padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                background: warpBlend > 0.99 ? '#1a0e2a' : '#111', color: warpBlend > 0.99 ? '#c0a0f0' : '#554466',
                border: warpBlend > 0.99 ? '1px solid #7a4aaa' : '1px solid #222' }}>
              Hide fractal
            </button>
            <button data-testid="button-show-fractal"
              onClick={() => { setWarpBlend(0.5); warpBlendRef.current = 0.5; forceRenderRef.current = true; needsRenderRef.current = true; }}
              style={{ flex: 1, padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer', fontFamily: 'Roboto Mono, monospace',
                background: warpBlend <= 0.99 ? '#111' : '#111', color: warpBlend <= 0.99 ? '#887799' : '#554466',
                border: '1px solid #332244' }}>
              Mix fractal 50%
            </button>
          </div>

          {/* ── Status readout ── */}
          <div style={{ fontSize: 9, fontFamily: 'Roboto Mono, monospace', marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ color: warpImgName ? '#60a070' : '#5a4040' }}>
              Target photo: {warpImgName ? `✓ ${warpImgName}` : '✗ not loaded'}
            </div>
            <div style={{ color: dispImgName ? '#a09040' : '#4a4a30' }}>
              Displacement: {dispImgName ? `✓ ${dispImgName}` : '✗ not loaded (Mode B only)'}
            </div>
            <div style={{ color: warpActive && warpImgName ? '#80c080' : '#604040' }}>
              Warp engine: {warpActive && warpImgName ? `✓ ON — ${warpSrc === 0 ? 'fractal orbit' : 'image map'}` : '✗ OFF'}
            </div>
            <div style={{ color: '#4a6a4a' }}>
              Fractal in output: {warpBlend > 0.99 ? 'hidden' : `${Math.round((1 - warpBlend) * 100)}% visible`}
            </div>
          </div>

          {/* ── Shared sliders ── */}
          <div style={{ opacity: warpImgName ? 1 : 0.55, pointerEvents: warpImgName ? 'auto' : 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <LabelSlider
              label={`Distortion: ${Math.round(warpStr * 100)}%`}
              min={0} max={1} step={0.01} value={warpStr}
              onChange={v => setWarpStr(v)}
            />
            <LabelSlider
              label={warpSrc === 1
                ? `Disp img ↔ Warped photo: ${Math.round(warpBlend * 100)}%`
                : `Fractal ↔ Photo: ${Math.round(warpBlend * 100)}%`}
              min={0} max={1} step={0.01} value={warpBlend}
              onChange={v => { setWarpBlend(v); forceRenderRef.current = true; }}
            />
          </div>
        </Section>

        {/* ── Holographic ─────────────────────────────────────────── */}
        <Section title="HOLOGRAPHIC">
          <div style={{ fontSize: 11, color: '#b060d0', fontFamily: 'Roboto Mono, monospace', marginBottom: 8, lineHeight: 1.5 }}>
            Previous frame feeds back into c each iteration — the global image bleeds into local subsets, forming recursive self-copies.
          </div>
          <button
            data-testid="button-holo-toggle"
            onClick={() => { const n = !holoActive; setHoloActive(n); holoActiveRef.current = n; if (n) { setGsActive(false); gsActiveRef.current = false; } needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '7px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono, monospace', fontWeight: 600, marginBottom: 8,
              background: holoActive ? '#140a22' : '#1a1208',
              color:      holoActive ? '#c080ff' : '#7a6040',
              border: `1px solid ${holoActive ? '#7040b0' : '#3a2a10'}` }}>
            {holoActive ? '◉ Holographic feedback ON' : '○ Holographic feedback'}
          </button>
          <div style={{ opacity: holoActive ? 1 : 0.35, pointerEvents: holoActive ? 'auto' : 'none' }}>
            <LabelSlider
              label={`Feedback strength: ${(holoStr * 100).toFixed(0)}%`}
              min={0} max={1} step={0.01} value={holoStr}
              onChange={v => { setHoloStr(v); holoStrRef.current = v; needsRenderRef.current = true; }}
            />

            {/* ── Image import ─────────────────────────────────────── */}
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #3a2010' }}>
              <div style={{ fontSize: 11, color: '#b060d0', fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>
                Import a photo to use as the holo base layer (blended with the fractal):
              </div>
              <input
                ref={holoFileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleHoloImage}
              />
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
                <button
                  data-testid="button-holo-import-image"
                  onClick={() => holoFileInputRef.current?.click()}
                  style={{ padding: '4px 10px', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                    background: '#1a0a2a', color: '#cc88ff', border: '1px solid #7040b0',
                    fontFamily: 'Roboto Mono, monospace' }}>
                  Import image
                </button>
                {holoImgName && (
                  <>
                    <span style={{ fontSize: 9, color: '#9060d0', fontFamily: 'Roboto Mono, monospace',
                      flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {holoImgName}
                    </span>
                    <button
                      data-testid="button-holo-clear-image"
                      onClick={clearHoloImage}
                      style={{ padding: '3px 7px', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                        background: '#1a0808', color: '#cc4444', border: '1px solid #6a2020',
                        fontFamily: 'Roboto Mono, monospace' }}>
                      ✕ Clear
                    </button>
                  </>
                )}
              </div>
              <div style={{ opacity: holoImgName ? 1 : 0.35, pointerEvents: holoImgName ? 'auto' : 'none' }}>
                <LabelSlider
                  label={`Photo blend: ${(holoImgBlend * 100).toFixed(0)}% image`}
                  min={0} max={1} step={0.01} value={holoImgBlend}
                  onChange={v => { setHoloImgBlend(v); holoImgBlendRef.current = v; needsRenderRef.current = true; }}
                />
              </div>
            </div>

            {/* ── Extended parameters ──────────────────────────────── */}
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #3a2010' }}>
              <LabelSlider
                label={`Trail decay: ${(holoDecay * 100).toFixed(0)}%`}
                min={0} max={0.95} step={0.01} value={holoDecay}
                onChange={v => { setHoloDecay(v); holoDecayRef.current = v; needsRenderRef.current = true; }}
              />
              <LabelSlider
                label={`Feedback zoom: ${holoZoom.toFixed(3)}×`}
                min={0.9} max={1.1} step={0.001} value={holoZoom}
                onChange={v => { setHoloZoom(v); holoZoomRef.current = v; needsRenderRef.current = true; }}
              />
              <LabelSlider
                label={`Drift speed: ${(holoDrift * 100).toFixed(0)}%`}
                min={0} max={1} step={0.01} value={holoDrift}
                onChange={v => { setHoloDrift(v); holoDriftRef.current = v; needsRenderRef.current = true; }}
              />
              <LabelSlider
                label={`Rotation: ${(holoRot * 180 / Math.PI).toFixed(1)}°`}
                min={0} max={Math.PI * 2} step={0.01} value={holoRot}
                onChange={v => { setHoloRot(v); holoRotRef.current = v; needsRenderRef.current = true; }}
              />
              <LabelSlider
                label={`Chromatic split: ${(holoChroma * 1000).toFixed(1)} px`}
                min={0} max={0.05} step={0.001} value={holoChroma}
                onChange={v => { setHoloChroma(v); holoChromaRef.current = v; needsRenderRef.current = true; }}
              />
              <LabelSlider
                label={`Feedback contrast: ${holoContrast.toFixed(2)}×`}
                min={0.5} max={4} step={0.05} value={holoContrast}
                onChange={v => { setHoloContrast(v); holoContrastRef.current = v; needsRenderRef.current = true; }}
              />
            </div>
          </div>
          <div style={{ fontSize: 11, color: '#b060d0', fontFamily: 'Roboto Mono, monospace',
            marginTop: 8, padding: '5px 8px', background: '#1a1208',
            border: '1px solid #3a2a10', borderRadius: 3, lineHeight: 1.5 }}>
            ⚠ Takes 5–10 frames to develop after each zoom or parameter change. When Warp Image is also active, the photo is absorbed into the feedback loop.
          </div>
        </Section>

        {/* ── Turing / Reaction-Diffusion ──────────────────────────── */}
        <Section title="TURING / REACTION-DIFFUSION">
          <div style={{ fontSize: 11, color: '#30d890', fontFamily: 'Roboto Mono, monospace', marginBottom: 8, lineHeight: 1.6 }}>
            Alan Turing — <em>The Chemical Basis of Morphogenesis</em> (1952)<br />
            Gray-Scott model: two chemicals react and diffuse, self-organizing into living-like patterns.
          </div>
          <button
            data-testid="button-gs-toggle"
            onClick={() => {
              const n = !gsActive;
              setGsActive(n); gsActiveRef.current = n;
              if (n) {
                setHoloActive(false); holoActiveRef.current = false;
                if (!gsReadFboRef.current && gsSeedFnRef.current) gsSeedFnRef.current(false);
              }
              needsRenderRef.current = true; restartLoopRef.current();
            }}
            style={{ width: '100%', padding: '7px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono, monospace', fontWeight: 600, marginBottom: 8,
              background: gsActive ? '#061a0a' : '#0c140c',
              color:      gsActive ? '#44ff88' : '#2a5a2a',
              border: `1px solid ${gsActive ? '#22aa44' : '#1a3a1a'}` }}>
            {gsActive ? '◉ Turing mode ON' : '○ Turing mode'}
          </button>

          {/* Background selector */}
          <div style={{ marginBottom: 8, opacity: gsActive ? 1 : 0.35, pointerEvents: gsActive ? 'auto' : 'none' }}>
            <div style={{ fontSize: 11, color: '#30d890', fontFamily: 'Roboto Mono, monospace', marginBottom: 5 }}>Background:</div>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['fractal', 'image', 'black'] as const).map(bg => {
                const active = gsBackground === bg;
                const imgNeeded = bg === 'image' && !holoImgName;
                return (
                  <button
                    key={bg}
                    data-testid={`button-gs-bg-${bg}`}
                    disabled={imgNeeded}
                    onClick={() => { setGsBackground(bg); gsBackgroundRef.current = bg; needsRenderRef.current = true; }}
                    style={{ flex: 1, padding: '4px 0', fontSize: 9, borderRadius: 3,
                      cursor: imgNeeded ? 'not-allowed' : 'pointer',
                      fontFamily: 'Roboto Mono, monospace',
                      opacity: imgNeeded ? 0.35 : 1,
                      background: active ? '#0a2a12' : '#0c140c',
                      color: active ? '#44ff88' : '#2a5a2a',
                      border: `1px solid ${active ? '#22aa44' : '#1a3a1a'}` }}>
                    {bg === 'fractal' ? '◈ Fractal' : bg === 'image' ? '⬚ Image' : '■ Black'}
                  </button>
                );
              })}
            </div>
            {gsBackground === 'image' && !holoImgName && (
              <div style={{ fontSize: 8, color: '#1a3a1a', fontFamily: 'Roboto Mono, monospace', marginTop: 4 }}>
                Import a photo in HOLOGRAPHIC ↑ to use as background.
              </div>
            )}
          </div>

          <div style={{ opacity: gsActive ? 1 : 0.35, pointerEvents: gsActive ? 'auto' : 'none' }}>
            {/* Presets */}
            <div style={{ fontSize: 11, color: '#30d890', fontFamily: 'Roboto Mono, monospace', marginBottom: 5 }}>Presets (all produce interesting patterns):</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
              {([
                { name: 'Mitosis',   f: 0.028, k: 0.062 },
                { name: 'Coral',     f: 0.055, k: 0.062 },
                { name: 'Spots',     f: 0.035, k: 0.065 },
                { name: 'Labyrinth', f: 0.025, k: 0.060 },
                { name: 'Worms',     f: 0.078, k: 0.061 },
                { name: 'Uskate',    f: 0.062, k: 0.061 },
              ] as const).map(p => (
                <button
                  key={p.name}
                  data-testid={`button-gs-preset-${p.name.toLowerCase()}`}
                  onClick={() => { setGsFeed(p.f); gsFeedRef.current = p.f; setGsKill(p.k); gsKillRef.current = p.k; needsRenderRef.current = true; gsSeedFnRef.current?.(false); }}
                  style={{ padding: '3px 8px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                    background: (Math.abs(gsFeed - p.f) < 0.0005 && Math.abs(gsKill - p.k) < 0.0005) ? '#0a2a12' : '#0c140c',
                    color: '#44cc66', border: '1px solid #1a4a22',
                    fontFamily: 'Roboto Mono, monospace' }}>
                  {p.name}
                </button>
              ))}
            </div>

            <LabelSlider
              label={`Feed (F): ${gsFeed.toFixed(4)}`}
              min={0.010} max={0.090} step={0.001} value={gsFeed}
              onChange={v => { setGsFeed(v); gsFeedRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Kill (k): ${gsKill.toFixed(4)}`}
              min={0.040} max={0.072} step={0.001} value={gsKill}
              onChange={v => { setGsKill(v); gsKillRef.current = v; needsRenderRef.current = true; }}
            />

            <LabelSlider
              label={`Opacity: ${Math.round(gsOpacity * 100)}%`}
              min={0} max={1} step={0.01} value={gsOpacity}
              onChange={v => { setGsOpacity(v); gsOpacityRef.current = v; needsRenderRef.current = true; }}
            />

            <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                data-testid="button-gs-invert"
                onClick={() => { const n = !gsInvert; setGsInvert(n); gsInvertRef.current = n; needsRenderRef.current = true; }}
                style={{ padding: '4px 10px', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                  background: gsInvert ? '#061a0a' : '#0c140c', color: gsInvert ? '#44ff88' : '#2a5a2a',
                  border: `1px solid ${gsInvert ? '#22aa44' : '#1a3a1a'}`, fontFamily: 'Roboto Mono, monospace' }}>
                {gsInvert ? '◉ Invert ON' : '○ Invert'}
              </button>
            </div>

            <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #1a3a1a' }}>
              <div style={{ fontSize: 11, color: '#30d890', fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>
                Seed the simulation:
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  data-testid="button-gs-seed-noise"
                  onClick={() => gsSeedFnRef.current?.(false)}
                  style={{ padding: '4px 10px', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                    background: '#061a0a', color: '#44cc66', border: '1px solid #1a4a22',
                    fontFamily: 'Roboto Mono, monospace' }}>
                  ↺ Seed noise
                </button>
                <button
                  data-testid="button-gs-seed-image"
                  onClick={() => { if (holoImgTexRef.current) gsSeedFnRef.current?.(true); }}
                  disabled={!holoImgName}
                  style={{ padding: '4px 10px', fontSize: 10, borderRadius: 3,
                    cursor: holoImgName ? 'pointer' : 'not-allowed',
                    background: holoImgName ? '#061a0a' : '#0c0f0c',
                    color: holoImgName ? '#44cc66' : '#1a3a1a',
                    border: `1px solid ${holoImgName ? '#1a4a22' : '#121e12'}`,
                    fontFamily: 'Roboto Mono, monospace',
                    opacity: holoImgName ? 1 : 0.45 }}>
                  ↺ Seed from image
                </button>
              </div>
              {!holoImgName && (
                <div style={{ fontSize: 10, color: '#30d890', fontFamily: 'Roboto Mono, monospace', marginTop: 5, lineHeight: 1.4 }}>
                  Import a photo in HOLOGRAPHIC ↑ to seed RD from its luminance.
                </div>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11, color: '#30d890', fontFamily: 'Roboto Mono, monospace',
            marginTop: 8, padding: '5px 8px', background: '#080f08',
            border: '1px solid #1a3a1a', borderRadius: 3, lineHeight: 1.5 }}>
            Palette and Hue shift apply. ~100 frames to develop. Turing and Holographic are mutually exclusive.
          </div>
        </Section>

        {/* ── Boxy Grid ───────────────────────────────────────────── */}
        <Section title="BOXY GRID">
          <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 8, lineHeight: 1.5 }}>
            Overlays a rectilinear grid driven by the active formula. At zero line width each cell fills with the fractal colour at its centre (pixelation). Wider lines reveal the raw gradient so lines pick up colour from their neighbours.
          </div>
          <button
            data-testid="button-grid-toggle"
            onClick={() => { const n = !gridActive; setGridActive(n); gridActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '7px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono, monospace', fontWeight: 600, marginBottom: 8,
              background: gridActive ? '#1a1200' : '#1a1208',
              color:      gridActive ? '#ffcc44' : '#7a6040',
              border: `1px solid ${gridActive ? '#907020' : '#3a2a10'}` }}>
            {gridActive ? '◉ Boxy Grid ON' : '○ Boxy Grid'}
          </button>
          <div style={{ opacity: gridActive ? 1 : 0.35, pointerEvents: gridActive ? 'auto' : 'none' }}>
            <LabelSlider
              label={`Wiggle: ${(gridWiggle * 100).toFixed(0)}%  ${gridWiggle === 0 ? '(strict 90°)' : gridWiggle === 1 ? '(full fractal)' : ''}`}
              min={0} max={1} step={0.01} value={gridWiggle}
              onChange={v => { setGridWiggle(v); gridWiggleRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Cell size: ${gridScale.toFixed(3)} UV`}
              min={0.01} max={1.0} step={0.005} value={gridScale}
              onChange={v => { setGridScale(v); gridScaleRef.current = v; needsRenderRef.current = true; }}
            />
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
                Recursive depth:
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {[1, 2, 3, 4].map(d => (
                  <button
                    key={d}
                    data-testid={`button-grid-depth-${d}`}
                    onClick={() => { setGridDepth(d); gridDepthRef.current = d; needsRenderRef.current = true; }}
                    style={{ flex: 1, padding: '4px 0', fontSize: 11, borderRadius: 3, cursor: 'pointer',
                      fontFamily: 'Roboto Mono, monospace', fontWeight: 600,
                      background: gridDepth === d ? '#1a1200' : '#120e04',
                      color:      gridDepth === d ? '#ffcc44' : '#5a4020',
                      border: `1px solid ${gridDepth === d ? '#907020' : '#3a2a10'}` }}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <LabelSlider
              label={`Line width: ${(gridLineW * 100 / 0.48).toFixed(0)}%  ${gridLineW < 0.01 ? '(pixelation)' : ''}`}
              min={0} max={0.48} step={0.005} value={gridLineW}
              onChange={v => { setGridLineW(v); gridLineWRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Grid opacity: ${(gridOpacity * 100).toFixed(0)}%`}
              min={0} max={1} step={0.01} value={gridOpacity}
              onChange={v => { setGridOpacity(v); gridOpacityRef.current = v; needsRenderRef.current = true; }}
            />
          </div>
        </Section>

        {/* ── More Boxy Grid ──────────────────────────────────────── */}
        <Section title="MORE BOXY GRID">
          <div style={{ fontSize: 11, color: '#9a8866', fontFamily: 'Roboto Mono, monospace', marginBottom: 8, lineHeight: 1.5 }}>
            Adaptive quad-tree: all lines strictly 0°/90°. Cells subdivide where the fractal is complex and stay coarse where it's simple. Wiggle shifts line positions without changing their angle — irregular rectangles, zero curves.
          </div>
          <button
            data-testid="button-grid2-toggle"
            onClick={() => { const n = !grid2Active; setGrid2Active(n); grid2ActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '7px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono, monospace', fontWeight: 600, marginBottom: 8,
              background: grid2Active ? '#001a00' : '#0a120a',
              color:      grid2Active ? '#44ff88' : '#407a50',
              border: `1px solid ${grid2Active ? '#208040' : '#103020'}` }}>
            {grid2Active ? '◉ More Boxy Grid ON' : '○ More Boxy Grid'}
          </button>
          <div style={{ opacity: grid2Active ? 1 : 0.35, pointerEvents: grid2Active ? 'auto' : 'none' }}>
            <LabelSlider
              label={`Wiggle: ${(grid2Wiggle * 100).toFixed(0)}%  ${grid2Wiggle === 0 ? '(perfect grid)' : grid2Wiggle > 0.7 ? '(irregular)' : ''}`}
              min={0} max={1} step={0.01} value={grid2Wiggle}
              onChange={v => { setGrid2Wiggle(v); grid2WiggleRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Base cell size: ${grid2Base.toFixed(3)} UV`}
              min={0.02} max={0.8} step={0.005} value={grid2Base}
              onChange={v => { setGrid2Base(v); grid2BaseRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Subdivide threshold: ${(grid2Thresh * 100).toFixed(0)}%  ${grid2Thresh < 0.15 ? '(aggressive)' : grid2Thresh > 0.75 ? '(minimal)' : ''}`}
              min={0} max={1} step={0.01} value={grid2Thresh}
              onChange={v => { setGrid2Thresh(v); grid2ThreshRef.current = v; needsRenderRef.current = true; }}
            />
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, color: '#5aaa60', fontFamily: 'Roboto Mono, monospace', marginBottom: 4 }}>
                Max recursion depth:
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {[1, 2, 3, 4, 5, 6].map(d => (
                  <button
                    key={d}
                    data-testid={`button-grid2-depth-${d}`}
                    onClick={() => { setGrid2Depth(d); grid2DepthRef.current = d; needsRenderRef.current = true; }}
                    style={{ flex: 1, padding: '4px 0', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                      fontFamily: 'Roboto Mono, monospace', fontWeight: 600,
                      background: grid2Depth === d ? '#001a00' : '#040c04',
                      color:      grid2Depth === d ? '#44ff88' : '#307040',
                      border: `1px solid ${grid2Depth === d ? '#208040' : '#103020'}` }}>
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <LabelSlider
              label={`Line width: ${(grid2LineW * 100).toFixed(1)}%  ${grid2LineW < 0.005 ? '(solid fill)' : ''}`}
              min={0} max={0.48} step={0.002} value={grid2LineW}
              onChange={v => { setGrid2LineW(v); grid2LineWRef.current = v; needsRenderRef.current = true; }}
            />
            <LabelSlider
              label={`Opacity: ${(grid2Opacity * 100).toFixed(0)}%`}
              min={0} max={1} step={0.01} value={grid2Opacity}
              onChange={v => { setGrid2Opacity(v); grid2OpacityRef.current = v; needsRenderRef.current = true; }}
            />
          </div>
        </Section>

        {/* ── Journey ────────────────────────────────────────────── */}
        <Section title="JOURNEY">
          <div style={{ fontSize: 11, color: '#7a6040', fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>
            {journeyLen} step{journeyLen !== 1 ? 's' : ''} recorded
          </div>
          <LabelSlider label={`Play speed: ${playSpeed.toFixed(1)}× / s`} min={0.2} max={5} step={0.1} value={playSpeed}
            onChange={v => setPlaySpeed(v)} />
          <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
            {isPlaying
              ? <PanelBtn icon={<StopCircle size={13} />} label="Stop" onClick={stopPlayback} />
              : <PanelBtn icon={<Play size={13} />} label="Play journey" onClick={startPlayback} disabled={journeyLen < 2} />
            }
            <PanelBtn icon={<Square size={13} />} label="Reset" onClick={goHome} />
          </div>
        </Section>

        {/* ── Record ─────────────────────────────────────────────── */}
        <Section title="RECORD VIDEO">
          <div style={{ fontSize: 10, color: '#7a6040', marginBottom: 6 }}>
            10 Mbps · full device resolution · 30 s max
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {isRecording
              ? <PanelBtn icon={<StopCircle size={13} />} label="Stop recording" onClick={stopRecording} accent />
              : <PanelBtn icon={<Video size={13} />} label="Record" onClick={startRecording} />
            }
            {videoReady && <PanelBtn icon={<Camera size={13} />} label="Save file" onClick={saveVideo} />}
          </div>
        </Section>

        {/* ── Super Orbit Trap Phase 2 ─────────────────────────── */}
        <Section title="ORBIT COLOR">
          {/* Master blend always visible */}
          <LabelSlider
            label={`Blend: ${(orbitBlend * 100).toFixed(0)}%`}
            min={0} max={1} step={0.01} value={orbitBlend}
            onChange={v => { setOrbitBlend(v); orbitBlendRef.current = v; needsRenderRef.current = true; }}
          />

          {/* ── TIA sub-section ── */}
          <div style={{ marginTop: 10, marginBottom: 2, fontSize: 9, color: '#5a3a1a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>TIA WASH</div>
          <button
            data-testid="button-orbit-trap-toggle"
            onClick={() => { const n = !orbitTrapActive; setOrbitTrapActive(n); orbitTrapActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 6,
              background: orbitTrapActive ? '#1a0e00' : '#1a1208',
              color:      orbitTrapActive ? '#ff9944' : '#7a5030',
              border: `1px solid ${orbitTrapActive ? '#904820' : '#3a2a10'}` }}>
            {orbitTrapActive ? '◉ TIA Wash ON' : '○ TIA Wash'}
          </button>
          <div style={{ opacity: orbitTrapActive ? 1 : 0.38, pointerEvents: orbitTrapActive ? 'auto' : 'none' }}>
            <LabelSlider label={`Lo clip: ${tiaLo.toFixed(2)}`}   min={0} max={0.9}  step={0.01} value={tiaLo}    onChange={v => setTiaLo(v)} />
            <LabelSlider label={`Hi clip: ${tiaHi.toFixed(2)}`}   min={0.1} max={1}  step={0.01} value={tiaHi}    onChange={v => setTiaHi(v)} />
            <LabelSlider label={`Gamma: ${tiaGamma.toFixed(2)}`}  min={0.1} max={3}  step={0.05} value={tiaGamma} onChange={v => setTiaGamma(v)} />
            <LabelSlider label={`Bands: ${tiaBands.toFixed(1)}`}  min={1}   max={12} step={0.5}  value={tiaBands} onChange={v => setTiaBands(v)} />
          </div>

          {/* ── Orbit trap geometry sub-section ── */}
          <div onClick={() => { if (!trapActive) { setTrapActive(true); trapActiveRef.current = true; needsRenderRef.current = true; } }}
            style={{ marginTop: 10, padding: '8px 8px 6px', borderRadius: 5, cursor: trapActive ? 'default' : 'pointer',
              border: `2px dotted ${trapActive ? '#00aaff' : '#0055aa'}`,
              background: 'transparent',
              boxShadow: trapActive ? '0 0 14px #00aaff66, inset 0 0 10px #0066ff18' : 'none',
              transition: 'box-shadow 0.25s, border-color 0.25s' }}>
            <div style={{ marginBottom: 6, fontSize: 9, color: trapActive ? '#00aaff' : '#0055aa', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1,
              textShadow: trapActive ? '0 0 8px #00aaff' : 'none', transition: 'color 0.25s, text-shadow 0.25s' }}>ORBIT TRAP</div>
          <button
            data-testid="button-trap-active-toggle"
            onClick={e => { e.stopPropagation(); const n = !trapActive; setTrapActive(n); trapActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 6,
              background: trapActive ? '#001a0a' : '#1a1208',
              color:      trapActive ? '#44dd88' : '#7a5030',
              border: `1px solid ${trapActive ? '#207040' : '#3a2a10'}` }}>
            {trapActive ? '◉ Trap Geometry ON' : '○ Trap Geometry'}
          </button>
          <div style={{ opacity: trapActive ? 1 : 0.38, pointerEvents: trapActive ? 'auto' : 'none' }}>
            {/* Trap type selector */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 3, marginBottom: 6 }}>
              {(['Point','Box','Ring','Cross','Blob','Super-ell','Cardioid','Limaçon','Julia'].map((name, i) => (
                <button key={name}
                  data-testid={`button-trap-type-${i+1}`}
                  onClick={() => { setTrapType(i+1); trapTypeRef.current = i+1; needsRenderRef.current = true; }}
                  style={{ padding: '4px 2px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                    fontFamily: 'Roboto Mono', fontWeight: trapType===i+1 ? 700 : 400,
                    background: trapType===i+1 ? '#0d2010' : '#1a1208',
                    color:      trapType===i+1 ? '#44dd88' : '#7a5030',
                    border: `1px solid ${trapType===i+1 ? '#207040' : '#3a2a10'}` }}>
                  {name}
                </button>
              )))}
            </div>
            <LabelSlider label={`Pos X: ${trapPosX.toFixed(2)}`}    min={-2} max={2}  step={0.01} value={trapPosX}  onChange={v => setTrapPosX(v)} />
            <LabelSlider label={`Pos Y: ${trapPosY.toFixed(2)}`}    min={-2} max={2}  step={0.01} value={trapPosY}  onChange={v => setTrapPosY(v)} />
            <LabelSlider label={`Scale: ${trapScale.toFixed(2)}`}   min={0.01} max={3} step={0.01} value={trapScale} onChange={v => setTrapScale(v)} />
            <LabelSlider label={`Weight: ${trapWeight.toFixed(1)}`} min={0.5} max={30} step={0.5}  value={trapWeight} onChange={v => setTrapWeight(v)} />
            {/* Super-ellipse exponent — only relevant for trap type 6 */}
            <div style={{ opacity: trapType===6 ? 1 : 0.38, pointerEvents: trapType===6 ? 'auto' : 'none' }}>
              <LabelSlider label={`S-ell n: ${trapPower.toFixed(2)}`} min={0.2} max={8} step={0.1} value={trapPower} onChange={v => setTrapPower(v)} />
            </div>
            {/* Julia blob c — only relevant for trap type 9 */}
            <div style={{ opacity: trapType===9 ? 1 : 0.38, pointerEvents: trapType===9 ? 'auto' : 'none' }}>
              <LabelSlider label={`Julia cx: ${juliaTrapCx.toFixed(3)}`} min={-1.5} max={1.5} step={0.005} value={juliaTrapCx} onChange={v => setJuliaTrapCx(v)} />
              <LabelSlider label={`Julia cy: ${juliaTrapCy.toFixed(3)}`} min={-1.5} max={1.5} step={0.005} value={juliaTrapCy} onChange={v => setJuliaTrapCy(v)} />
            </div>
            {/* ── Bake-In Precursor ── */}
            <div style={{ marginTop: 8, marginBottom: 2, fontSize: 9, color: '#3a5a2a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>BAKE IN</div>
            <button
              data-testid="button-bake-active-toggle"
              onClick={() => { const n = !bakeActive; setBakeActive(n); bakeActiveRef.current = n; needsRenderRef.current = true; }}
              style={{ width: '100%', padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 4,
                background: bakeActive ? '#001a04' : '#1a1208',
                color:      bakeActive ? '#66ee88' : '#4a6a30',
                border: `1px solid ${bakeActive ? '#20703a' : '#2a3a1a'}` }}>
              {bakeActive ? '◉ Bake-In ON' : '○ Bake-In'}
            </button>
            <div style={{ opacity: bakeActive ? 1 : 0.38, pointerEvents: bakeActive ? 'auto' : 'none' }}>
              <LabelSlider label={`Str: ${bakeStr.toFixed(2)}`} min={0} max={1} step={0.01} value={bakeStr}
                onChange={v => { setBakeStr(v); bakeStrRef.current = v; needsRenderRef.current = true; }} />
            </div>
          </div>
          </div>{/* end orbit trap wrapper */}

          {/* ── UV Distortion Field — standalone, no trap gate ── */}
          <div style={{ marginTop: 10, marginBottom: 2, fontSize: 9, color: '#aaccff', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>UV DISTORT</div>
          <button
            data-testid="button-uvd-active-toggle"
            onClick={() => { const n = !uvdActive; setUvdActive(n); uvdActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 4,
              background: uvdActive ? '#001830' : '#111820',
              color:      uvdActive ? '#ffffff' : '#8899aa',
              border: `1px solid ${uvdActive ? '#2277cc' : '#223344'}` }}>
            {uvdActive ? '◉ UV Distort ON' : '○ UV Distort'}
          </button>
          <div style={{ opacity: uvdActive ? 1 : 0.38, pointerEvents: uvdActive ? 'auto' : 'none' }}>
            <LabelSlider label={`Str: ${uvdStr.toFixed(2)}`} min={0} max={1} step={0.01} value={uvdStr}
              onChange={v => { setUvdStr(v); uvdStrRef.current = v; needsRenderRef.current = true; }} />
          </div>

          {/* ── Polar Chrome — standalone, neon ── */}
          <div style={{ marginTop: 10, marginBottom: 2, fontSize: 9, color: '#00ffcc', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>POLAR CHROME</div>
          <button
            data-testid="button-pc-active-toggle"
            onClick={() => { const n = !pcActive; setPcActive(n); pcActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 12, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 700, marginBottom: 4,
              background: pcActive ? '#001a14' : '#0a1410',
              color:      pcActive ? '#00ffcc' : '#ffffff',
              border: `2px solid ${pcActive ? '#00ffcc' : '#336655'}`,
              boxShadow: pcActive ? '0 0 8px #00ffcc88' : 'none' }}>
            {pcActive ? '◉ POLAR CHROME ON' : '○ POLAR CHROME'}
          </button>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginBottom: 4,
            opacity: pcActive ? 1 : 0.38, pointerEvents: pcActive ? 'auto' : 'none' }}>
            <button
              data-testid="button-pc-center-dir"
              onClick={() => { setPcLocalGrad(false); pcLocalGradRef.current = false; needsRenderRef.current = true; }}
              style={{ padding: '5px 0', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono', fontWeight: 700,
                background: !pcLocalGrad ? '#001a14' : '#0a1410',
                color:      !pcLocalGrad ? '#00ffcc' : '#aaaaaa',
                border: `1px solid ${!pcLocalGrad ? '#00ffcc' : '#336655'}` }}>
              {!pcLocalGrad ? '◉ CENTER DIR' : '○ CENTER DIR'}
            </button>
            <button
              data-testid="button-pc-local-grad"
              onClick={() => { setPcLocalGrad(true); pcLocalGradRef.current = true; needsRenderRef.current = true; }}
              style={{ padding: '5px 0', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono', fontWeight: 700,
                background: pcLocalGrad ? '#001a14' : '#0a1410',
                color:      pcLocalGrad ? '#00ffcc' : '#aaaaaa',
                border: `1px solid ${pcLocalGrad ? '#00ffcc' : '#336655'}` }}>
              {pcLocalGrad ? '◉ LOCAL GRAD' : '○ LOCAL GRAD'}
            </button>
          </div>
          <button
            data-testid="button-pc-debug-white"
            onClick={() => { const n = !pcDebugWhite; setPcDebugWhite(n); pcDebugRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 700, marginBottom: 4,
              background: pcDebugWhite ? '#1a1400' : '#0d0d0d',
              color:      pcDebugWhite ? '#ffee00' : '#666666',
              border: `1px solid ${pcDebugWhite ? '#ffee00' : '#333333'}`,
              boxShadow: pcDebugWhite ? '0 0 6px #ffee0066' : 'none',
              opacity: pcActive ? 1 : 0.38, pointerEvents: pcActive ? 'auto' : 'none' }}>
            {pcDebugWhite ? '◉ NOISE→WHITE (debug on)' : '○ NOISE→WHITE'}
          </button>
          <div style={{ opacity: pcActive ? 1 : 0.38, pointerEvents: pcActive ? 'auto' : 'none' }}>
            {/* ── Presets ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 3, marginBottom: 8 }}>
              {PC_PRESETS.map(p => {
                const isActive =
                  Math.abs(pcMagnitude   - p.mag)    < 0.001 &&
                  Math.abs(pcFine        - p.fine)   < 0.5   &&
                  Math.abs(pcCoarseness  - p.coarse) < 0.5   &&
                  Math.abs(pcNoiseThresh - p.nThresh)< 0.001 &&
                  Math.abs(pcFlatThresh  - p.fThresh)< 0.001 &&
                  Math.abs(pcFlatStr     - p.fStr)   < 0.001 &&
                  Math.abs(pcBlend       - p.blend)  < 0.001;
                return (
                  <button key={p.label}
                    onClick={() => {
                      setPcMagnitude(p.mag);   pcMagnitudeRef.current   = p.mag;
                      setPcFine(p.fine);       pcFineRef.current        = p.fine;
                      setPcCoarseness(p.coarse);pcCoarsenessRef.current = p.coarse;
                      setPcNoiseThresh(p.nThresh);pcNoiseThreshRef.current = p.nThresh;
                      setPcFlatThresh(p.fThresh); pcFlatThreshRef.current  = p.fThresh;
                      setPcFlatStr(p.fStr);    pcFlatStrRef.current     = p.fStr;
                      setPcBlend(p.blend);     pcBlendRef.current       = p.blend;
                      needsRenderRef.current = true;
                    }}
                    style={{ padding: '5px 2px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                      fontFamily: 'Roboto Mono', fontWeight: isActive ? 700 : 400,
                      background: isActive ? '#002a1e' : '#0a1410',
                      color:      isActive ? '#00ffcc' : '#aabbaa',
                      border: `1px solid ${isActive ? '#00ffcc' : '#336655'}` }}>
                    {p.label}
                  </button>
                );
              })}
            </div>
            <LabelSlider label={`Magnitude: ${pcMagnitude.toFixed(2)}`} min={0} max={1} step={0.01} value={pcMagnitude}
              onChange={v => { setPcMagnitude(v); pcMagnitudeRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Coarseness: ${pcCoarseness.toFixed(0)}px`} min={4} max={80} step={2} value={pcCoarseness}
              onChange={v => { setPcCoarseness(v); pcCoarsenessRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Fine kernel: ${pcFine.toFixed(0)}px`} min={2} max={20} step={1} value={pcFine}
              onChange={v => { setPcFine(v); pcFineRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Noise thresh: ${pcNoiseThresh.toFixed(3)}`} min={0.01} max={0.5} step={0.005} value={pcNoiseThresh}
              onChange={v => { setPcNoiseThresh(v); pcNoiseThreshRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Flat thresh: ${pcFlatThresh.toFixed(3)}`} min={0.005} max={0.2} step={0.005} value={pcFlatThresh}
              onChange={v => { setPcFlatThresh(v); pcFlatThreshRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Flat str: ${pcFlatStr.toFixed(2)}`} min={0} max={1} step={0.01} value={pcFlatStr}
              onChange={v => { setPcFlatStr(v); pcFlatStrRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Blend: ${pcBlend.toFixed(2)}`} min={0} max={1} step={0.01} value={pcBlend}
              onChange={v => { setPcBlend(v); pcBlendRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Border gate: ${pcBorderGate.toFixed(3)}`} min={0.01} max={0.5} step={0.005} value={pcBorderGate}
              onChange={v => { setPcBorderGate(v); pcBorderGateRef.current = v; needsRenderRef.current = true; }} />
            <LabelSlider label={`Reflect angle: ${pcReflectAngle.toFixed(0)}°`} min={-180} max={180} step={1} value={pcReflectAngle}
              onChange={v => { setPcReflectAngle(v); pcReflectAngleRef.current = v; needsRenderRef.current = true; }} />
          </div>

          {/* ── Paper texture ── */}
          <div style={{ marginTop: 10, marginBottom: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 9, color: '#5a3a1a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>PAPER TEXTURE</div>
            <button
              onClick={() => { setPaperOn(v => !v); paperOnRef.current = !paperOnRef.current; needsRenderRef.current = true; }}
              style={{ fontSize: 9, fontFamily: 'Roboto Mono', padding: '1px 6px', borderRadius: 3, cursor: 'pointer',
                background: paperOn ? '#4a2a0a' : '#1a1a1a', color: paperOn ? '#c8a84a' : '#555',
                border: `1px solid ${paperOn ? '#6a4a1a' : '#333'}` }}>
              {paperOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div style={{ opacity: paperOn ? 1 : 0.35, pointerEvents: paperOn ? 'auto' : 'none' }}>
            <LabelSlider label={`Strength: ${paperStr.toFixed(2)}`}  min={0} max={2}   step={0.05} value={paperStr}   onChange={v => setPaperStr(v)} />
            <LabelSlider label={`Scale: ${paperScale.toFixed(0)}`}   min={5} max={200} step={5}    value={paperScale}  onChange={v => setPaperScale(v)} />
            <LabelSlider label={`Warp: ${paperWarp.toFixed(2)}`}     min={0} max={3}   step={0.05} value={paperWarp}   onChange={v => setPaperWarp(v)} />
          </div>
          <button
            onClick={() => { const n = !trapSharp; setTrapSharp(n); trapSharpRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '5px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer', marginBottom: 6,
              fontFamily: 'Roboto Mono', fontWeight: 600,
              background: trapSharp ? '#000814' : '#1a1208',
              color:      trapSharp ? '#00ccff' : '#7a5030',
              border: `1px solid ${trapSharp ? '#0066aa' : '#3a2a10'}` }}>
            {trapSharp ? '◉ Sharp edges' : '○ Sharp edges'}
          </button>
          {trapSharp && (() => {
            const [tlH, tlS, tlL] = hexToHsl(trapLineColor);
            const [tlR, tlG, tlB] = hexToRgb01(trapLineColor);
            const tlRr = Math.round(tlR*255), tlGg = Math.round(tlG*255), tlBb = Math.round(tlB*255);
            const updColor = (hex: string) => { setTrapLineColor(hex); trapLineColorRef.current = hex; needsRenderRef.current = true; };
            return (
              <>
                <LabelSlider label={`Line width: ${trapLineW.toFixed(1)}px`} min={0.5} max={12} step={0.5} value={trapLineW}
                  onChange={v => { setTrapLineW(v); trapLineWRef.current = v; needsRenderRef.current = true; }} />
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 5 }}>
                    {(['HSL','RGB','Hex'] as const).map(m => (
                      <button key={m} onClick={() => setTrapLineColorMode(m)} style={{
                        flex: 1, padding: '3px 0', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                        fontFamily: 'Roboto Mono', fontWeight: trapLineColorMode===m ? 700 : 400,
                        background: trapLineColorMode===m ? '#000814' : '#1a1208',
                        color: trapLineColorMode===m ? '#00ccff' : '#7a5030',
                        border: `1px solid ${trapLineColorMode===m ? '#0066aa' : '#3a2a10'}`,
                      }}>{m}</button>
                    ))}
                    <div style={{ width: 26, height: 20, borderRadius: 3, background: trapLineColor, border: '1px solid #5a4020', flexShrink: 0 }} />
                  </div>
                  {trapLineColorMode === 'HSL' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <LabelSlider label={`H: ${tlH}°`} min={0} max={360} step={1} value={tlH}
                        onChange={v => updColor(hslToHex(v, tlS, tlL))} />
                      <LabelSlider label={`S: ${tlS}%`} min={0} max={100} step={1} value={tlS}
                        onChange={v => updColor(hslToHex(tlH, v, tlL))} />
                      <LabelSlider label={`L: ${tlL}%`} min={0} max={100} step={1} value={tlL}
                        onChange={v => updColor(hslToHex(tlH, tlS, v))} />
                    </div>
                  )}
                  {trapLineColorMode === 'RGB' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <LabelSlider label={`R: ${tlRr}`} min={0} max={255} step={1} value={tlRr}
                        onChange={v => updColor(rgbToHex(v, tlGg, tlBb))} />
                      <LabelSlider label={`G: ${tlGg}`} min={0} max={255} step={1} value={tlGg}
                        onChange={v => updColor(rgbToHex(tlRr, v, tlBb))} />
                      <LabelSlider label={`B: ${tlBb}`} min={0} max={255} step={1} value={tlBb}
                        onChange={v => updColor(rgbToHex(tlRr, tlGg, v))} />
                    </div>
                  )}
                  {trapLineColorMode === 'Hex' && (
                    <input value={trapLineColor}
                      onChange={e => { if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) updColor(e.target.value); else setTrapLineColor(e.target.value); }}
                      style={{ width: '100%', padding: '5px 8px', fontSize: 12, fontFamily: 'Roboto Mono',
                        background: '#0a0804', color: '#e8c880', border: '1px solid #4a3010', borderRadius: 4, boxSizing: 'border-box' as const }} />
                  )}
                </div>
              </>
            );
          })()}
          <LabelSlider label={`Bleed: ${bleedStr.toFixed(2)}`}      min={0} max={1.0}  step={0.01}  value={bleedStr} onChange={v => setBleedStr(v)} />

          {/* ── Blend mode ── */}
          <div style={{ marginTop: 10, marginBottom: 4, fontSize: 9, color: '#5a3a1a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>BLEND MODE</div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            {(['Mix','Additive','Screen'] as const).map((label, i) => (
              <button key={label}
                data-testid={`button-blend-mode-${i}`}
                onClick={() => { setBlendMode(i); blendModeRef.current = i; needsRenderRef.current = true; }}
                style={{ flex: 1, padding: '5px 0', fontSize: 10, borderRadius: 3, cursor: 'pointer',
                  fontFamily: 'Roboto Mono', fontWeight: blendMode===i ? 700 : 400,
                  background: blendMode===i ? '#1a0e00' : '#1a1208',
                  color:      blendMode===i ? '#ff9944' : '#7a5030',
                  border: `1px solid ${blendMode===i ? '#904820' : '#3a2a10'}` }}>
                {label}
              </button>
            ))}
          </div>
          {/* Additive glow knee — visible always, grey when not in additive mode */}
          <div style={{ opacity: blendMode===1 ? 1 : 0.38, pointerEvents: blendMode===1 ? 'auto' : 'none', marginBottom: 8 }}>
            <LabelSlider label={`Glow knee: ${additiveKnee.toFixed(2)}`} min={0} max={1} step={0.01} value={additiveKnee}
              onChange={v => { setAdditiveKnee(v); additiveKneeRef.current = v; needsRenderRef.current = true; }} />
          </div>

          {/* ── Palette presets ── */}
          <div style={{ marginBottom: 4, fontSize: 9, color: '#5a3a1a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>PALETTE</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 4 }}>
            {ORBIT_PALETTES.map((pal, i) => {
              const mid = pal.a.map((v,j) => Math.round((v + pal.b[j]) * 255));
              const swatch = `rgb(${mid[0]},${mid[1]},${mid[2]})`;
              return (
                <button key={pal.name}
                  data-testid={`button-palette-${i}`}
                  onClick={() => { setPalPreset(i); palPresetRef.current = i; needsRenderRef.current = true; }}
                  style={{ padding: '6px 4px', fontSize: 9, borderRadius: 3, cursor: 'pointer',
                    fontFamily: 'Roboto Mono', fontWeight: palPreset===i ? 700 : 400,
                    background: palPreset===i ? swatch : '#1a1208',
                    color:      palPreset===i ? '#000' : '#7a5030',
                    border: `2px solid ${palPreset===i ? swatch : '#3a2a10'}` }}>
                  {pal.name}
                </button>
              );
            })}
          </div>

          {/* ── Map Colors — toggle here; full controls in COLOUR section ── */}
          <div style={{ marginTop: 14, marginBottom: 2, fontSize: 9, color: '#5a3a1a', fontFamily: 'Roboto Mono', fontWeight: 700, letterSpacing: 1 }}>MAP COLORS</div>
          <button
            data-testid="button-map-active-toggle"
            onClick={() => { const n = !mapActive; setMapActive(n); mapActiveRef.current = n; needsRenderRef.current = true; }}
            style={{ width: '100%', padding: '6px 0', fontSize: 11, borderRadius: 4, cursor: 'pointer',
              fontFamily: 'Roboto Mono', fontWeight: 600, marginBottom: 6,
              background: mapActive ? '#001428' : '#1a1208',
              color:      mapActive ? '#44aaff' : '#7a5030',
              border: `1px solid ${mapActive ? '#1855aa' : '#3a2a10'}` }}>
            {mapActive ? '◉ Map Colors ON' : '○ Map Colors'}
          </button>
          <div style={{ fontSize: 9, color: '#3a4a60', fontFamily: 'Roboto Mono', marginBottom: 4 }}>
            Full controls in COLOUR section ↑
          </div>
        </Section>

        {/* ── Custom presets ──────────────────────────────────────── */}
        <Section title="MY PRESETS">
          <div style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>
            Saves formula, view position, zoom, colours &amp; all modifiers — restores exact picture
          </div>
          {customPresets.length > 0 && (
            <select
              data-testid="select-custom-preset"
              value={selectedPreset}
              onChange={e => loadCustomPreset(e.target.value)}
              style={{ width: '100%', padding: '5px 6px', fontSize: 11, background: '#1c1410', color: '#e8c880', border: '1px solid #5a3a1a', borderRadius: 4, marginBottom: 6, fontFamily: 'Roboto Mono, monospace' }}
            >
              <option value="">— pick a preset —</option>
              {customPresets.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          )}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <PanelBtn icon={<Save size={13} />} label="Save current" onClick={saveCustomPreset} neon />
            <PanelBtn icon={<FileCode size={13} />} label="Copy equation" onClick={() => {
              const eq = buildEquationExport({
                splice,
                slotA: formula.slotA, slotB: formula.slotB,
                slotC: formula.slotC, slotD: formula.slotD ?? 0,
                mode: formula.mode, juliaCx: formula.juliaCx, juliaCy: formula.juliaCy,
                maxIter, power,
                behPerturb: formula.behPerturb ?? false,
                perturbLambdaR: formula.perturbLambdaR ?? 0.1,
                perturbLambdaI: formula.perturbLambdaI ?? 0,
                perturbPower: formula.perturbPower ?? 2,
                behBiomorph: formula.behBiomorph ?? false,
                biomorphER: formula.biomorphER ?? 2.0,
                biomorphMode: formula.biomorphMode ?? 0,
              });
              setEqExport(eq); setEqTab('math'); setEqCopied(false); setShowEqModal(true);
            }} neon />
            <PanelBtn icon={<Trash2 size={13} />} label="Delete" onClick={deleteCustomPreset} disabled={!selectedPreset} />
          </div>
          <button
            data-testid="button-reset-formula"
            onClick={() => {
              restoreOrdinaryPreset();
            }}
            style={{ marginTop: 6, padding: '4px 10px', fontSize: 11, background: '#1c1410', color: '#7a6040', border: '1px solid #3a2a10', borderRadius: 4, cursor: 'pointer', width: '100%' }}
          >
            Reset to defaults
          </button>
        </Section>

        {/* ── ISING · HEISENBERG ──────────────────────────────────────── */}
        <Section title="ISING · HEISENBERG">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace' }}>Spin field simulation</span>
            <button
              onClick={() => setIsingActive(a => !a)}
              style={{ padding: '4px 10px', fontSize: 10, borderRadius: 4, cursor: 'pointer',
                fontFamily: 'Roboto Mono', fontWeight: 600,
                background: isingActive ? '#001428' : '#1a1208',
                color:      isingActive ? '#44aaff' : '#7a5030',
                border:     `1px solid ${isingActive ? '#1855aa' : '#3a2a10'}` }}>
              {isingActive ? '◉ ON' : '○ OFF'}
            </button>
          </div>

          {isingActive && (<>
            {/* Active mode banner */}
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center',
              background: iMode === 'ising' ? '#0a1a06' : '#0a0618',
              border: `1px solid ${iMode === 'ising' ? '#2a6010' : '#40186a'}`,
              borderRadius:4, padding:'5px 8px', marginBottom:4 }}>
              <span style={{ fontSize:12, fontWeight:700, letterSpacing:'0.1em',
                fontFamily:'Roboto Mono, monospace',
                color: iMode === 'ising' ? '#88ee44' : '#cc88ff' }}>
                {iMode === 'ising' ? '◈ ISING  BINARY' : '◈ HEISENBERG  3D'}
              </span>
              <span style={{ fontSize:9, fontFamily:'Roboto Mono, monospace', fontWeight:700,
                color: isingPaused ? '#dd8844' : '#44cc88' }}>
                {isingPaused ? '⏸ PAUSED' : '● RUNNING'}
              </span>
            </div>

            {/* Flow-map progress bar */}
            {(() => {
              const f    = isingFrameDisplay;
              const pct  = Math.min(100, (f / 125) * 100);
              const done    = f >= 125;
              const secsLeft = done ? 0 : Math.max(1, Math.ceil((125 - f) / (60 * iPassesRef.current)));
              const stage   = done ? 'SHAPES READY' : f < 60 ? 'BUILDING…' : f < 90 ? 'ALMOST…' : 'NEARLY…';
              const barClr  = done ? '#30cc44' : f < 60 ? '#c05510' : f < 90 ? '#c0a010' : '#80c820';
              const rightLabel = done
                ? '✓ done'
                : isingPaused
                  ? 'paused'
                  : `~${secsLeft}s left`;
              return (
                <div style={{ marginBottom:6 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:3 }}>
                    <span style={{ fontSize:11, fontFamily:'Roboto Mono, monospace',
                      fontWeight:700, letterSpacing:'0.06em', color:barClr }}>
                      {stage}
                    </span>
                    <span style={{ fontSize:11, fontFamily:'Roboto Mono, monospace',
                      fontWeight:700, color: done ? '#44cc66' : '#ccaa55' }}>
                      {rightLabel}
                    </span>
                  </div>
                  <div style={{ width:'100%', height:12, background:'#18120a',
                    borderRadius:4, overflow:'hidden', border:'1px solid #3a2510' }}>
                    <div style={{ height:'100%', width:`${pct}%`,
                      background:`linear-gradient(90deg, #7a2a04, ${barClr})`,
                      borderRadius:4, transition:'width 0.25s ease' }} />
                  </div>
                </div>
              );
            })()}

            {/* Resolution + Model */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace' }}>Grid</span>
              <select value={isingRes} onChange={e => setIsingRes(parseInt(e.target.value))}
                style={{ background: '#1c1410', color: '#e8c880', border: '1px solid #5a3a1a',
                  borderRadius: 3, fontSize: 10, fontFamily: 'Roboto Mono, monospace', padding: '2px 4px' }}>
                <option value={128}>128 × 128  (fast)</option>
                <option value={256}>256 × 256  (balanced)</option>
                <option value={512}>512 × 512  (HQ)</option>
                <option value={1024}>1024 × 1024  (Ultra)</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace' }}>Model</span>
              <select value={iMode} onChange={e => { setIMode(e.target.value as 'heisenberg' | 'ising'); setActiveIPreset(null); }}
                style={{ background: '#1c1410', color: '#e8c880', border: '1px solid #5a3a1a',
                  borderRadius: 3, fontSize: 10, fontFamily: 'Roboto Mono, monospace', padding: '2px 4px' }}>
                <option value="heisenberg">Heisenberg 3D</option>
                <option value="ising">Ising Binary</option>
              </select>
            </div>

            {/* Presets — phase-diagram snapshots */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 3, marginBottom: 8 }}>
              {ISING_PRESETS.map(p => {
                const active = activeIPreset === p.label;
                return (
                <button key={p.label}
                  onClick={() => {
                    // Apply all preset params
                    setIMode(p.mode); iModeRef.current = p.mode;
                    setITempX(p.tX); setITempY(p.tY); setITempZ(p.tZ);
                    setIPin(p.pin);
                    setIBlend(p.bl); setIContrast(p.ct);
                    setIPasses(p.ps);
                    setIFlowDt(p.flowDt); iFlowDtRef.current = p.flowDt;
                    iTempXRef.current=p.tX; iTempYRef.current=p.tY; iTempZRef.current=p.tZ;
                    iRangeRef.current=p.rng; setIRange(p.rng);
                    iPinRef.current=p.pin;
                    iBlendRef.current=p.bl; iContrastRef.current=p.ct;
                    iPassesRef.current=p.ps;
                    setActiveIPreset(p.label);
                    // Fractal: seed from stripes so domain wall exists from frame 1.
                    // All other presets reseed from last photo if available.
                    if (p.noiseOnly) {
                      const s = isingSetupRef.current; const g = glRef.current;
                      if (s && g) {
                        isingFrameRef.current = 0;
                        iSeedStripes(g, s.read); iSeedStripes(g, s.seed);
                        resetFlowMap(g, s.flowRead); resetFlowMap(g, s.flowWrite);
                      }
                      isingPausedRef.current=false; setIsingPaused(false);
                    } else {
                      handleIsingReseed();
                    }
                  }}
                  style={{ background: active ? '#1a2a06' : '#120e06',
                    color:  active ? '#aaee44' : '#d4a060',
                    border: `1px solid ${active ? '#558820' : '#3a2510'}`,
                    borderRadius:3, padding:'4px 2px', fontSize:9, cursor:'pointer',
                    fontFamily:'Roboto Mono, monospace', textAlign:'center', lineHeight:1.3,
                    fontWeight: active ? 700 : 400 }}>
                  {active ? '▸ ' : ''}{p.label}
                </button>
                );
              })}
            </div>

            {/* Temperature sliders — onRelease auto-reseeds from photo so every
                slider position shows a fresh evolution from that temperature */}
            <FineSlider label="Temp X (L/R)" value={iTempX} min={0.01} max={4} step={0.01} fineStep={0.01} onChange={v => { setITempX(v); iTempXRef.current=v; }} />
            <FineSlider label="Temp Y (U/D)" value={iTempY} min={0.01} max={4} step={0.01} fineStep={0.01} onChange={v => { setITempY(v); iTempYRef.current=v; }} />
            <FineSlider label="Temp Z (F/B)" value={iTempZ} min={0.01} max={4} step={0.01} fineStep={0.01} onChange={v => { setITempZ(v); iTempZRef.current=v; }} />

            <div style={{ marginTop: 6 }}>
              <FineSlider label="Photo Pin" value={iPin} min={0} max={1} step={0.01} fineStep={0.005} onChange={v => { setIPin(v); iPinRef.current=v; }} />
              <FineSlider label="Flow Speed" value={iFlowDt} min={0.0005} max={0.015} step={0.0005} fineStep={0.0005} decimals={4}
                onChange={v => { setIFlowDt(v); iFlowDtRef.current=v; }} />
              <FineSlider label={`Range  ${iRange < 1 ? iRange.toFixed(2) : Math.round(iRange)}px`}
                value={iRange} min={0.1} max={200} step={0.1} fineStep={0.1}
                onChange={v => { setIRange(v); iRangeRef.current = v; }} />
              <FineSlider label="Field Opacity"   value={iBlend}   min={0} max={1} step={0.01} fineStep={0.005} onChange={setIBlend} />
              <FineSlider label="Domain Contrast" value={iContrast} min={0.5} max={3} step={0.01} fineStep={0.005} onChange={setIContrast} />
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:4 }}>
                <span style={{ fontSize:10, color:'#7a6040', fontFamily:'Roboto Mono, monospace' }}>Sweeps/frame</span>
                <div style={{ display:'flex', gap:3 }}>
                  {[1,2,4,8,16].map(n => (
                    <button key={n} onClick={() => { setIPasses(n); iPassesRef.current=n; }}
                      style={{ background: iPasses===n ? '#1a2a0a' : '#1a1208',
                        color: iPasses===n ? '#88dd44' : '#7a5030',
                        border: `1px solid ${iPasses===n ? '#447720' : '#3a2a10'}`,
                        borderRadius:3, padding:'2px 5px', fontSize:9, cursor:'pointer',
                        fontFamily:'Roboto Mono, monospace' }}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Photo-through / RYB field toggle */}
            <button onClick={() => { const n = !iPhotoMode; setIPhotoMode(n); iPhotoModeRef.current = n; }}
              style={{ width:'100%', marginTop:8, marginBottom:4, padding:'6px 4px',
                background: iPhotoMode ? '#0a1810' : '#100a18',
                color: iPhotoMode ? '#44cc88' : '#aa66ee',
                border:`1px solid ${iPhotoMode ? '#226644' : '#663388'}`,
                borderRadius:4, fontSize:11, cursor:'pointer',
                fontFamily:'Roboto Mono, monospace', fontWeight:700, letterSpacing:'0.06em' }}>
              {iPhotoMode ? '📷 PHOTO THROUGH' : '🎨 RYB FIELD'}
            </button>

            {/* Bake + Pause row */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:4, marginTop:10 }}>
              <button onClick={handleBake}
                style={{ padding:'7px 4px', background:'#0a1020', color:'#60a8ff',
                  border:'1px solid #2a4070', borderRadius:4, fontSize:11, cursor:'pointer',
                  fontFamily:'Roboto Mono, monospace', fontWeight:700, letterSpacing:'0.06em' }}>
                ⚡ BAKE
              </button>
              <button onClick={() => {
                  const next = !isingPaused;
                  setIsingPaused(next);
                  isingPausedRef.current = next;
                }}
                style={{ padding:'7px 4px',
                  background: isingPaused ? '#0e1a06' : '#1a1208',
                  color: isingPaused ? '#88dd44' : '#dd8844',
                  border: `1px solid ${isingPaused ? '#447720' : '#6a3510'}`,
                  borderRadius:4, fontSize:11, cursor:'pointer',
                  fontFamily:'Roboto Mono, monospace', fontWeight:700, letterSpacing:'0.08em' }}>
                {isingPaused ? '▶ RESUME' : '⏸ PAUSE'}
              </button>
            </div>

            {/* Seed buttons 2×2 */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 8 }}>
              {([
                ['Seed Noise',    () => { const s = isingSetupRef.current; const g = glRef.current; if (s && g) { isingFrameRef.current=0; iSeedRandom(g, s.read); iSeedRandom(g, s.seed); } }],
                ['Seed Uniform',  () => { const s = isingSetupRef.current; const g = glRef.current; if (s && g) { isingFrameRef.current=0; seedUniform(g, s.read); seedUniform(g, s.seed); } }],
                ['Seed Fractal',  () => {
                    const s = isingSetupRef.current; const g = glRef.current; const w = writeFboRef.current;
                    if (s && g && w) {
                      isingFrameRef.current=0;
                      seedFromFractal(g, s.read, w.fbo, g.canvas.width, g.canvas.height);
                      seedFromFractal(g, s.seed, w.fbo, g.canvas.width, g.canvas.height);
                      seedFractalColour(g, s.photoClr, w.fbo, g.canvas.width, g.canvas.height);
                      setIBlend(1.0); iBlendRef.current=1.0;
                    }
                  }],
                ['📷 Load Photo',  () => { isingPhotoRef.current?.click(); }],
              ] as [string, () => void][]).map(([label, onClick]) => (
                <button key={label} onClick={onClick}
                  style={{ background: '#1a1208', color: '#c89850', border: '1px solid #3a2a10',
                    borderRadius: 3, padding: '5px 4px', fontSize: 10, cursor: 'pointer',
                    fontFamily: 'Roboto Mono, monospace' }}>
                  {label}
                </button>
              ))}
            </div>
            {/* Re-seed from last photo — only shown once a photo has been loaded */}
            <button onClick={() => {
                const s = isingSetupRef.current; const g = glRef.current;
                const img = isingLastImgRef.current;
                if (s && g && img) { isingFrameRef.current=0; seedFromPhotoRGB(g, s.read, img); seedFromPhotoRGB(g, s.seed, img); seedPhotoColour(g, s.photoClr, img); }
              }}
              style={{ width: '100%', marginTop: 4, padding: '5px 4px',
                background: '#100a14', color: isingLastImgRef.current ? '#b888e0' : '#5a4060',
                border: `1px solid ${isingLastImgRef.current ? '#6a3a90' : '#3a2a40'}`,
                borderRadius: 3, fontSize: 10, cursor: isingLastImgRef.current ? 'pointer' : 'default',
                fontFamily: 'Roboto Mono, monospace', opacity: isingLastImgRef.current ? 1 : 0.45 }}>
              ↺ Restart from last photo
            </button>
            <input ref={isingPhotoRef} type="file" accept="image/*"
              style={{ display: 'none' }} onChange={handleIsingPhoto} />
          </>)}
        </Section>

        {/* Unlock code */}
        {isInsider ? (
          <div style={{ fontSize: 10, color: '#50c870', fontFamily: 'Roboto Mono, monospace',
                        textAlign: 'center', padding: '6px 0', opacity: 0.8 }}>
            ✓ Insider — watermark off · unlimited time
          </div>
        ) : (
          <Section title="UNLOCK">
            <div style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>
              Enter your code to remove the watermark &amp; unlock unlimited time
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                data-testid="input-unlock-code"
                type="text"
                value={unlockInput}
                onChange={e => setUnlockInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') attemptUnlock(); }}
                placeholder="enter code…"
                style={{ flex: 1, padding: '5px 8px', fontSize: 11,
                         background: '#1c1410', color: '#e8c880',
                         border: '1px solid #5a3a1a', borderRadius: 4,
                         fontFamily: 'Roboto Mono, monospace', outline: 'none' }}
              />
              <button
                data-testid="button-apply-unlock"
                onClick={attemptUnlock}
                style={{ padding: '5px 12px', fontSize: 11, background: '#2a1a00',
                         color: '#f0c060', border: '1px solid #a06020',
                         borderRadius: 4, cursor: 'pointer', whiteSpace: 'nowrap' }}
              >Apply</button>
            </div>
            {unlockMsg && (
              <div style={{ fontSize: 10, marginTop: 5, fontFamily: 'Roboto Mono, monospace',
                            color: unlockMsg.startsWith('✓') ? '#70e890' : '#ff7060' }}>
                {unlockMsg}
              </div>
            )}
          </Section>
        )}

        {/* Hint */}
        <div style={{ fontSize: 10, color: '#707080', fontFamily: 'Roboto Mono, monospace', textAlign: 'center', paddingBottom: 8 }}>
          drag = pan · tap = open controls · double-tap = zoom in · triple-tap = zoom out · pinch or scroll = zoom
        </div>
      </div>

      {/* ── Tile preview overlay ─────────────────────────────────────────── */}
      {tileSrcUrl && (() => {
        const isLoading = tileSrcUrl === 'loading';
        const src       = isLoading ? '' : tileSrcUrl;
        // 2×2 mirror tile assembled from 4 CSS-transformed copies of the source
        const MirrorTile = () => (
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gridTemplateRows:    '1fr 1fr',
            width: '100%', height: '100%',
          }}>
            <img src={src} alt="" draggable={false}
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'fill' }} />
            <img src={src} alt="" draggable={false}
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'fill',
                       transform: 'scaleX(-1)' }} />
            <img src={src} alt="" draggable={false}
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'fill',
                       transform: 'scaleY(-1)' }} />
            <img src={src} alt="" draggable={false}
              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'fill',
                       transform: 'scale(-1,-1)' }} />
          </div>
        );
        return (
          <div
            data-testid="overlay-tile-preview"
            style={{
              position: 'fixed', inset: 0, zIndex: 100,
              background: '#000000dd',
              display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              gap: 16, padding: 20,
            }}
          >
            <div style={{ color: '#f0c060', fontSize: 13, fontFamily: 'Inter, sans-serif', fontWeight: 600 }}>
              {isLoading ? 'Building tile…' : 'Tile Preview — 3 × 3 repetitions'}
            </div>

            {/* Preview area */}
            <div style={{
              width:  'min(72vw, 64vh)',
              height: 'min(72vw, 64vh)',
              flexShrink: 0,
              border: '1px solid #4a3010',
              borderRadius: 4,
              overflow: 'hidden',
              background: '#111',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {isLoading ? (
                <div style={{ color: '#7a5020', fontFamily: 'Roboto Mono, monospace', fontSize: 12 }}>
                  Loading…
                </div>
              ) : (
                /* 3×3 outer grid; each cell = one complete 2×2 mirror tile */
                <div style={{
                  width: '100%', height: '100%',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gridTemplateRows:    'repeat(3, 1fr)',
                  gap: 0,
                }}>
                  {Array.from({ length: 9 }).map((_, i) => (
                    <div key={i} style={{ overflow: 'hidden' }}>
                      <MirrorTile />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 12 }}>
              <button
                data-testid="button-tile-confirm-save"
                onClick={confirmSaveTile}
                disabled={isLoading}
                style={{
                  padding: '10px 28px', fontSize: 13, borderRadius: 6,
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                  background: '#1a3a1a', color: isLoading ? '#3a6040' : '#80d0a0',
                  border: '1px solid #3a6a3a', fontFamily: 'Inter, sans-serif', fontWeight: 600,
                  opacity: isLoading ? 0.5 : 1,
                }}
              >
                Save to camera roll
              </button>
              <button
                data-testid="button-tile-discard"
                onClick={closeTilePreview}
                style={{
                  padding: '10px 28px', fontSize: 13, borderRadius: 6, cursor: 'pointer',
                  background: '#2a1a10', color: '#a07050',
                  border: '1px solid #4a3020', fontFamily: 'Inter, sans-serif',
                }}
              >
                Discard
              </button>
            </div>
          </div>
        );
      })()}

      {/* ── Recipe / Synopsis overlay ─────────────────────────────────── */}
      {showSynopsis && panelOpen && (
        <div style={{
          position: 'fixed', top: 0, right: 0, bottom: 0, width: 320,
          background: '#ffffff', zIndex: 50,
          overflowY: 'auto', padding: '16px 18px',
          fontFamily: 'Roboto Mono, monospace',
          display: 'flex', flexDirection: 'column', gap: 0,
        }}>
          {/* Close */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#000', letterSpacing: '0.08em' }}>
              RECIPE — changed from default
            </span>
            <button
              onClick={() => setShowSynopsis(false)}
              style={{ fontSize: 11, padding: '2px 8px', borderRadius: 3, cursor: 'pointer',
                background: '#000', color: '#fff', border: 'none', fontFamily: 'Roboto Mono, monospace' }}
            >
              ✕ close
            </button>
          </div>

          {/* Parameter groups */}
          {synopsisGroups.map(({ group, lines }) => (
            <div key={group} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: '#555', letterSpacing: '0.14em',
                borderBottom: '1px solid #ccc', paddingBottom: 2, marginBottom: 4 }}>
                {group}
              </div>
              {lines.map((line, i) => (
                <div key={i} style={{ fontSize: 11, color: '#000', lineHeight: 1.55,
                  whiteSpace: 'pre', fontFamily: 'Roboto Mono, monospace' }}>
                  {line}
                </div>
              ))}
            </div>
          ))}

          {/* Footer watermark */}
          <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid #ccc',
            fontSize: 9, color: '#888', letterSpacing: '0.08em', lineHeight: 1.7 }}>
            AWL Creative Suite — Semi Custom Fractal{'\n'}
            app-36 · awlcreative.replit.app
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Small UI helpers ─────────────────────────────────────────────────────────

function Section({ title, children, headerExtra }: { title: string; children: React.ReactNode; headerExtra?: React.ReactNode }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontSize: 9, letterSpacing: '0.12em', color: '#9090a0', fontFamily: 'Roboto Mono, monospace' }}>{title}</div>
        {headerExtra}
      </div>
      {children}
    </div>
  );
}

// Sliders remain module-level so status updates never replace a held control.
function LabelSlider({ label, min, max, step, value, onChange }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void;
}) {
  // Keep a ref so the recursive hold-timer always reads the latest value without
  // stale-closure issues.
  const valRef   = useRef(value);
  valRef.current = value;

  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStart = useRef(0);

  const clearTimer = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  };

  // Clean up on unmount so no ghost timers run after the panel closes.
  useEffect(() => clearTimer, []);

  const clamp = (v: number) =>
    Math.max(min, Math.min(max, parseFloat(v.toFixed(10))));

  const startHold = (dir: 1 | -1) => {
    holdStart.current = Date.now();

    const tick = () => {
      onChange(clamp(valRef.current + dir * step));
      const elapsed = Date.now() - holdStart.current;
      // Accelerate by hold duration only. Sampling the WebGL canvas here stalls
      // the GPU on every repeat and competes with the slider being adjusted.
      const delay = Math.max(55, 240 - elapsed * 0.06);
      timerRef.current = setTimeout(tick, delay);
    };

    // Wait 340 ms before starting auto-repeat, so a quick tap is still a single nudge.
    timerRef.current = setTimeout(tick, 340);
  };

  const nudgeDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId); // follow finger even if it drifts
    onChange(clamp(valRef.current - step));
    startHold(-1);
  };
  const nudgeUp = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onChange(clamp(valRef.current + step));
    startHold(1);
  };

  const btnStyle: React.CSSProperties = {
    width: 36, height: 36, fontSize: 17, lineHeight: 1,
    background: '#221408', color: '#d0d0d0',
    border: '1px solid #4a3010', borderRadius: 4,
    cursor: 'pointer', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    touchAction: 'none',
    WebkitUserSelect: 'none', userSelect: 'none',
  };

  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ fontSize: 10, color: '#e0e0e0', fontFamily: 'Roboto Mono, monospace', marginBottom: 3 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <button
          style={btnStyle}
          onPointerDown={nudgeDown}
          onPointerUp={clearTimer}
          onPointerCancel={clearTimer}
          data-testid={`slider-dec-${label.split(':')[0].toLowerCase().replace(/\s+/g, '-')}`}
        >‹</button>
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
          data-testid={`slider-${label.split(':')[0].toLowerCase().replace(/\s+/g, '-')}`}
          style={{ flex: 1, minWidth: 0, accentColor: '#a06020' }}
        />
        <button
          style={btnStyle}
          onPointerDown={nudgeUp}
          onPointerUp={clearTimer}
          onPointerCancel={clearTimer}
          data-testid={`slider-inc-${label.split(':')[0].toLowerCase().replace(/\s+/g, '-')}`}
        >›</button>
      </div>
    </div>
  );
}

function PanelBtn({ icon, label, onClick, disabled, accent, neon }: {
  icon: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; accent?: boolean; neon?: boolean;
}) {
  return (
    <FractalButton
      data-testid={`button-panel-${label.toLowerCase().replace(/\s+/g, '-')}`}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '5px 10px', fontSize: 11, borderRadius: 4, cursor: disabled ? 'not-allowed' : 'pointer',
        fontFamily: 'Roboto Mono, monospace',
        background: neon ? '#0a2a14' : accent ? '#4a1010' : '#1c1410',
        color: disabled ? '#4a3a20' : neon ? '#00ff88' : accent ? '#ff9090' : '#c09040',
        border: `1px solid ${disabled ? '#2a1a08' : neon ? '#00cc66' : accent ? '#8a2020' : '#5a3a1a'}`,
        boxShadow: neon && !disabled ? '0 0 6px #00ff8866, inset 0 0 4px #00ff8822' : undefined,
        opacity: disabled ? 0.5 : 1,
        fontWeight: neon ? 700 : undefined,
      }}
    >
      {icon}{label}
    </FractalButton>
  );
}
