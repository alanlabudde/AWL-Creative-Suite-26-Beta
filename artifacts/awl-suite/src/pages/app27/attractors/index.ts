export interface ParamMeta {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

export interface AttractorDef {
  id: string;
  name: string;
  discoverer: string;
  year: number;
  colorHint: [number, number, number];
  desc: string;
  paramDesc: string;
  params: ParamMeta[];
  defaults: Record<string, number>;
  equations: (s: [number, number, number], p: Record<string, number>) => [number, number, number];
  initState: () => [number, number, number];
  displayScale: number;
  warmup: number;
  stub?: boolean;
}

export const ATTRACTORS: AttractorDef[] = [
  // ── original 10 ─────────────────────────────────────────────────────────────
  {
    id: 'lorenz',
    name: 'Lorenz',
    discoverer: 'Edward N. Lorenz',
    year: 1963,
    colorHint: [255, 120, 40],
    desc: 'The most famous strange attractor, discovered while modeling atmospheric convection. Lorenz found that tiny differences in initial conditions — the "butterfly effect" — led to wildly diverging outcomes. The trajectory weaves endlessly between two lobes, never crossing itself, never repeating.',
    paramDesc: 'σ (sigma) governs the convection rate. ρ (rho) is the temperature difference driving the system. β (beta) relates to the physical geometry of the convection rolls. Chaos lives at σ=10, ρ=28, β=8/3.',
    params: [
      { key: 'sigma', label: 'σ sigma', min: 1, max: 30, step: 0.1 },
      { key: 'rho',   label: 'ρ rho',   min: 1, max: 60, step: 0.5 },
      { key: 'beta',  label: 'β beta',  min: 0.1, max: 8, step: 0.05 },
    ],
    defaults: { sigma: 10, rho: 28, beta: 2.667 },
    equations([x, y, z], { sigma, rho, beta }) {
      return [sigma * (y - x), x * (rho - z) - y, x * y - beta * z];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 10,
    warmup: 8000,
  },
  {
    id: 'rossler',
    name: 'Rössler',
    discoverer: 'Otto Rössler',
    year: 1976,
    colorHint: [60, 220, 180],
    desc: 'Designed to be the simplest possible chaotic system. Rössler, a biochemist, was studying chemical oscillators when he found this elegant three-equation system. The trajectory spirals outward on a flat sheet, then folds back — a process called "stretching and folding" that is the geometric heart of chaos.',
    paramDesc: 'Parameters a and b control the folding and return of the spiral. Parameter c sets how large the attractor grows before folding. Raise c above ~5.7 for classic chaos.',
    params: [
      { key: 'a', label: 'a', min: 0.01, max: 0.5, step: 0.005 },
      { key: 'b', label: 'b', min: 0.01, max: 0.5, step: 0.005 },
      { key: 'c', label: 'c', min: 1,    max: 14,  step: 0.1 },
    ],
    defaults: { a: 0.2, b: 0.2, c: 5.7 },
    equations([x, y, z], { a, b, c }) {
      return [-y - z, x + a * y, b + z * (x - c)];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 18,
    warmup: 10000,
  },
  {
    id: 'halvorsen',
    name: 'Halvorsen',
    discoverer: 'A. Halvorsen',
    year: 1993,
    colorHint: [140, 80, 255],
    desc: 'A cyclically symmetric attractor where each equation is identical to the others up to a permutation of x, y, and z. This three-fold symmetry creates a beautiful trefoil-like structure. The system is dissipative — it contracts phase-space volume over time, producing the characteristic folded ribbon shape.',
    paramDesc: 'The single parameter a controls the damping. Increase a to widen the attractor; decrease it to tighten the spiral. Classical chaos at a ≈ 1.89.',
    params: [
      { key: 'a', label: 'a', min: 0.5, max: 3.5, step: 0.01 },
    ],
    defaults: { a: 1.89 },
    equations([x, y, z], { a }) {
      return [
        -a * x - 4 * y - 4 * z - y * y,
        -a * y - 4 * z - 4 * x - z * z,
        -a * z - 4 * x - 4 * y - x * x,
      ];
    },
    initState: () => [-5, -5, 4],
    displayScale: 55,
    warmup: 15000,
  },
  {
    id: 'dadras',
    name: 'Dadras',
    discoverer: 'Sara Dadras & Hamid Reza Momeni',
    year: 2009,
    colorHint: [255, 60, 130],
    desc: 'A relatively recent discovery, the Dadras attractor produces a surprisingly complex multi-wing structure from just five control parameters. It was found while studying chaotic behavior in electronic circuits, and is notable for how dramatically its topology changes as parameters are varied.',
    paramDesc: 'All five parameters (a–e) interact to shape the number and arrangement of lobes. Small changes can bifurcate the attractor from two wings to three or more. The default values produce a classic three-scroll structure.',
    params: [
      { key: 'a', label: 'a', min: 1, max: 5,  step: 0.05 },
      { key: 'b', label: 'b', min: 1, max: 5,  step: 0.05 },
      { key: 'c', label: 'c', min: 1, max: 4,  step: 0.05 },
      { key: 'd', label: 'd', min: 1, max: 4,  step: 0.05 },
      { key: 'e', label: 'e', min: 1, max: 15, step: 0.1  },
    ],
    defaults: { a: 3, b: 2.7, c: 1.7, d: 2, e: 9 },
    equations([x, y, z], { a, b, c, d, e }) {
      return [y - a * x + b * y * z, c * y - x * z + z, d * x * y - e * z];
    },
    initState: () => [3, -3, 3],
    displayScale: 12,
    warmup: 10000,
  },
  {
    id: 'aizawa',
    name: 'Aizawa',
    discoverer: 'Aizawa',
    year: 1994,
    colorHint: [50, 200, 255],
    desc: 'A compact, tightly coiled attractor that wraps around itself in a knot-like structure. The trajectory never escapes a small region of space, yet it visits every part of this region in an unpredictable order. The subtle asymmetry in its coils comes from the interaction between the cubic and quartic terms.',
    paramDesc: 'Parameters a–f shape the curvature and asymmetry of the coils. Parameter d controls the overall rotation rate. Parameter f introduces a subtle cubic twist. Small changes in any parameter produce dramatically different knot topologies.',
    params: [
      { key: 'a', label: 'a', min: 0.5, max: 1.5,  step: 0.01 },
      { key: 'b', label: 'b', min: 0.1, max: 1.5,  step: 0.01 },
      { key: 'c', label: 'c', min: 0.1, max: 1.5,  step: 0.01 },
      { key: 'd', label: 'd', min: 1,   max: 5,    step: 0.05 },
      { key: 'e', label: 'e', min: 0,   max: 1,    step: 0.01 },
      { key: 'f', label: 'f', min: 0,   max: 0.5,  step: 0.005},
    ],
    defaults: { a: 0.95, b: 0.7, c: 0.6, d: 3.5, e: 0.25, f: 0.1 },
    equations([x, y, z], { a, b, c, d, e, f }) {
      return [
        (z - b) * x - d * y,
        d * x + (z - b) * y,
        c + a * z - (z * z * z) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x,
      ];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 140,
    warmup: 10000,
  },
  {
    id: 'chen',
    name: 'Chen',
    discoverer: 'Guanrong Chen & Tetsushi Ueta',
    year: 1999,
    colorHint: [255, 200, 0],
    desc: 'Discovered while searching for a "dual" of the Lorenz attractor, the Chen system produces a distinctive butterfly-like topology but with tighter, more oval lobes. It was among the first attractors found by deliberately engineering chaotic systems rather than stumbling upon them, marking a shift in how researchers think about chaos.',
    paramDesc: 'Parameter a controls the coupling between x and y. Parameter b is a damping coefficient. Parameter c drives the nonlinear growth. Chaos lives near a=35, b=3, c=28.',
    params: [
      { key: 'a', label: 'a', min: 20, max: 50, step: 0.5 },
      { key: 'b', label: 'b', min: 1,  max: 8,  step: 0.1 },
      { key: 'c', label: 'c', min: 15, max: 45, step: 0.5 },
    ],
    defaults: { a: 35, b: 3, c: 28 },
    equations([x, y, z], { a, b, c }) {
      return [a * (y - x), (c - a) * x - x * z + c * y, x * y - b * z];
    },
    initState: () => [-0.1, 0.5, 0.6],
    displayScale: 8,
    warmup: 10000,
  },
  {
    id: 'thomas',
    name: 'Thomas Cyclically Symmetric',
    discoverer: 'René Thomas',
    year: 1999,
    colorHint: [0, 255, 100],
    desc: 'A beautifully symmetric system where x, y, and z play identical roles — each equation is just the previous one with variables shifted. At low values of b, the system wanders chaotically through a labyrinthine 3D maze, filling space like a dissipative random walk. The attractor exists near the boundary between order and chaos.',
    paramDesc: 'The single parameter b controls dissipation. At b=0.208, the system is barely chaotic — a hair above the threshold. Lower b makes it more chaotic; above ~0.33 it settles into a stable cycle.',
    params: [
      { key: 'b', label: 'b', min: 0.1, max: 0.4, step: 0.002 },
    ],
    defaults: { b: 0.208186 },
    equations([x, y, z], { b }) {
      return [-b * x + Math.sin(y), -b * y + Math.sin(z), -b * z + Math.sin(x)];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 75,
    warmup: 50000,
  },
  {
    id: 'burkeshaw',
    name: 'Burke–Shaw',
    discoverer: 'Bill Burke & Robert Shaw',
    year: 1981,
    colorHint: [255, 80, 80],
    desc: 'Part of a family of "simple" chaotic flows studied by Robert Shaw in his landmark 1981 work on information and chaos. The Burke–Shaw system is notable for producing a single dense scroll rather than the double-scroll typical of systems like Lorenz. Shaw used this system to argue that chaotic systems actively create information — they are not just unpredictable, they are information generators.',
    paramDesc: 'Parameter s controls the coupling between the three variables and sets the overall rotation rate. Parameter v shifts the equilibrium point and controls the size of the scroll. Classical chaos at s=10, v=4.272.',
    params: [
      { key: 's', label: 's', min: 5,   max: 15,  step: 0.1 },
      { key: 'v', label: 'v', min: 1,   max: 10,  step: 0.05 },
    ],
    defaults: { s: 10, v: 4.272 },
    equations([x, y, z], { s, v }) {
      return [-s * (x + y), -y - s * z * x, s * x * y + v];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 5,
    warmup: 10000,
  },
  {
    id: 'dequanli',
    name: 'Dequan Li',
    discoverer: 'Dequan Li',
    year: 2008,
    colorHint: [180, 100, 255],
    desc: 'A high-dimensional chaotic system discovered in 2008, producing an intricate multi-scroll topology with unusually large spatial extent. The Dequan Li attractor occupies a much larger volume than most strange attractors, and its structure at different scales reveals self-similar complexity characteristic of fractal geometry.',
    paramDesc: 'The six parameters interact nonlinearly. Parameters a and f primarily set the scale and coupling. Parameter b shifts the equilibrium. Parameters d and e control the shape of the nonlinear folding. Parameter c applies overall damping.',
    params: [
      { key: 'a', label: 'a', min: 20, max: 60,    step: 0.5  },
      { key: 'b', label: 'b', min: 10, max: 30,    step: 0.5  },
      { key: 'c', label: 'c', min: -3, max: -0.5,  step: 0.05 },
      { key: 'd', label: 'd', min: 0,  max: 0.5,   step: 0.005 },
      { key: 'e', label: 'e', min: 0,  max: 2,     step: 0.01 },
      { key: 'f', label: 'f', min: 30, max: 80,    step: 0.5  },
    ],
    defaults: { a: 40, b: 20, c: -1.833, d: 0.16, e: 0.65, f: 55 },
    equations([x, y, z], { a, b, c, d, e, f }) {
      return [
        a * (y - x) + d * x * z,
        b * x + f * y - x * z,
        c * z + x * y - e * x * x,
      ];
    },
    initState: () => [0.349, 0, -0.16],
    displayScale: 1.5,
    warmup: 5000,
  },
  {
    id: 'sprottb',
    name: 'Sprott B',
    discoverer: 'Julien Clinton Sprott',
    year: 1994,
    colorHint: [100, 200, 255],
    desc: 'One of 19 minimal chaotic systems discovered by Sprott using a computer search for the simplest possible chaotic flows. Sprott B uses only three terms per equation and has no free parameters — it is chaos in its most naked form. The resulting attractor is a dense, tangled torus that never quite repeats and never quite escapes its bounds.',
    paramDesc: 'Sprott B has no tunable parameters — it is a fixed, minimal chaotic system. This makes it unique in the collection: the chaos here is irreducible, baked into the simplest possible structure.',
    params: [],
    defaults: {},
    equations([x, y, z]) {
      return [y * z, x - y, 1 - x * y];
    },
    initState: () => [0.1, 0, 0],
    displayScale: 100,
    warmup: 20000,
  },

  // ── 10 new attractors ──────────────────────────────────────────────────────
  {
    id: 'rabinovichfabrikant',
    name: 'Rabinovich–Fabrikant',
    discoverer: 'Mikhail Rabinovich & Anatoly Fabrikant',
    year: 1979,
    colorHint: [255, 160, 30],
    desc: 'Originally derived from the equations of plasma wave interactions, this attractor was one of the first found in a physical context where the governing equations came first and the chaos was discovered afterward. Its trajectory visits a figure-eight-like arrangement of lobes that can multiply and fold as parameters change — a rare multi-wing structure with a rich bifurcation landscape.',
    paramDesc: 'α (alpha) controls the nonlinear coupling between the wave amplitudes and determines how many lobes the attractor visits. γ (gamma) provides linear damping; at very small γ the attractor grows wild, while larger γ collapses it to a limit cycle. Chaos lives near α=0.14, γ=0.10.',
    params: [
      { key: 'alpha', label: 'α alpha', min: 0.05, max: 0.4,  step: 0.005 },
      { key: 'gamma', label: 'γ gamma', min: 0.05, max: 0.3,  step: 0.005 },
    ],
    defaults: { alpha: 0.14, gamma: 0.10 },
    equations([x, y, z], { alpha, gamma }) {
      return [
        y * (z - 1 + x * x) + gamma * x,
        x * (3 * z + 1 - x * x) + gamma * y,
        -2 * z * (alpha + x * y),
      ];
    },
    initState: () => [-1, 0, 0.5],
    displayScale: 90,
    warmup: 15000,
  },
  {
    id: 'nosehoover',
    name: 'Nosé–Hoover',
    discoverer: 'Shuichi Nosé & William G. Hoover',
    year: 1985,
    colorHint: [0, 220, 200],
    desc: 'Born from molecular dynamics simulations, this thermostat oscillator was designed to maintain a constant-temperature ensemble of particles. The single parameter a acts as the target kinetic energy and drives the system between integrable quasi-periodic tori and true chaos — making it one of the few systems where you can watch the transition from order to chaos by turning a single dial. Unlike dissipative systems, it conserves a pseudo-Hamiltonian, producing smooth nested structures in phase space.',
    paramDesc: 'a is the target kinetic energy (temperature). At a=6 the trajectory is robustly chaotic, threading through a sea of broken tori. Lower a toward 1 to retreat into the integrable regime where the trajectory fills a smooth toroidal shell. The transition between these two worlds, visible as you slowly drag the slider, is one of the most striking features of Hamiltonian chaos.',
    params: [
      { key: 'a', label: 'a', min: 1, max: 12, step: 0.1 },
    ],
    defaults: { a: 6 },
    equations([x, y, z], { a }) {
      return [y, -x + y * z, a - y * y];
    },
    initState: () => [0, 2, 0],
    displayScale: 120,
    warmup: 20000,
  },
  {
    id: 'newtonleipnik',
    name: 'Newton–Leipnik',
    discoverer: 'T.S. Newton & L.P. Leipnik',
    year: 1981,
    colorHint: [220, 60, 200],
    desc: 'One of the earliest examples of a "double strange attractor" — a system where the trajectory alternates irregularly between two coexisting chaotic regions. Each region has its own tightly wound scroll, and the jumps between them are unpredictable. This was discovered in a simplified model of rigid body dynamics and surprised researchers who expected simpler behavior from such a mechanical system.',
    paramDesc: 'Parameter a provides linear damping (controls how quickly energy dissipates). Parameter b governs the nonlinear coupling between the scrolls. At a=0.4, b=0.175 the two-scroll structure is fully developed. Increasing a collapses the attractor; decreasing b merges the two regions.',
    params: [
      { key: 'a', label: 'a', min: 0.1, max: 0.8, step: 0.01 },
      { key: 'b', label: 'b', min: 0.05, max: 0.4, step: 0.005 },
    ],
    defaults: { a: 0.4, b: 0.175 },
    equations([x, y, z], { a, b }) {
      return [
        -a * x + y + 10 * y * z,
        -x - 0.4 * y + 5 * x * z,
        b * z - 5 * x * y,
      ];
    },
    initState: () => [0.349, 0, -0.16],
    displayScale: 180,
    warmup: 12000,
  },
  {
    id: 'shimizumorioka',
    name: 'Shimizu–Morioka',
    discoverer: 'T. Shimizu & N. Morioka',
    year: 1980,
    colorHint: [255, 90, 40],
    desc: 'Derived from a model of single-mode laser dynamics, this attractor was one of the first to reveal Lorenz-like chaos in a real engineering system. The trajectory wraps around two unstable foci — one at positive x and one at negative x — flipping between them in a pattern that mimics the Lorenz butterfly but with sharper, more angular wings. The connection to lasers means this attractor governs the light intensity fluctuations in certain unstable optical cavities.',
    paramDesc: 'Parameter a damps the y velocity (represents cavity losses). Parameter b controls how fast the inversion z decays toward zero. At a=0.85, b=0.5 the two-wing chaos is fully developed. Increase a toward 1 to watch the wings tighten; below 0.6 the trajectory escapes to a limit cycle.',
    params: [
      { key: 'a', label: 'a', min: 0.3, max: 1.2, step: 0.01 },
      { key: 'b', label: 'b', min: 0.1, max: 1.0, step: 0.01 },
    ],
    defaults: { a: 0.85, b: 0.5 },
    equations([x, y, z], { a, b }) {
      return [y, (1 - z) * x - a * y, x * x - b * z];
    },
    initState: () => [0.2, 0.2, 0],
    displayScale: 150,
    warmup: 10000,
  },
  {
    id: 'rucklidge',
    name: 'Rucklidge',
    discoverer: 'A.M. Rucklidge',
    year: 1992,
    colorHint: [100, 230, 60],
    desc: 'Discovered in a model of convection in a layer of magnetized fluid, this attractor has an unusual asymmetric figure-eight topology that distinguishes it from all the symmetric double-scroll systems. The magnetic field breaks the rotational symmetry that most fluid-convection attractors possess, producing a lopsided shape where one lobe is larger and more active than the other. It is a striking example of how symmetry-breaking in physical systems creates richer chaos.',
    paramDesc: 'κ (kappa) is the linear damping rate and determines how tightly the trajectory winds around each lobe. λ (lambda) drives the instability — think of it as the strength of the thermal forcing. At κ=2, λ=6.7 the asymmetric double-scroll is fully chaotic. Increase λ to grow the larger lobe; increase κ to suppress chaos.',
    params: [
      { key: 'kappa',  label: 'κ kappa',  min: 0.5, max: 4.0, step: 0.05 },
      { key: 'lambda', label: 'λ lambda', min: 3.0, max: 10.0, step: 0.1 },
    ],
    defaults: { kappa: 2, lambda: 6.7 },
    equations([x, y, z], { kappa, lambda }) {
      return [-kappa * x + lambda * y - y * z, x, -z + y * y];
    },
    initState: () => [1, 0, 4.5],
    displayScale: 20,
    warmup: 10000,
  },
  {
    id: 'lorenz84',
    name: 'Lorenz 1984',
    discoverer: 'Edward N. Lorenz',
    year: 1984,
    colorHint: [80, 180, 255],
    desc: 'Twenty-one years after his famous butterfly, Lorenz published this three-variable model of the large-scale circulation of Earth\'s atmosphere. Where the 1963 system models a tiny convection cell in a laboratory, this one describes the global interplay of jet streams, wave activity, and thermal forcing. The attractor has a completely different character — sprawling and multi-lobed — and remains one of the most scientifically relevant strange attractors, still used in climate research today.',
    paramDesc: 'Parameters a and b are dissipation and coupling constants for the atmospheric waves. F (forcing) represents the equator-to-pole temperature difference — the engine of the climate system. G (asymmetric forcing) introduces hemispheric asymmetry. Increase F to drive the atmosphere harder into chaos; at F<5 the system settles into a stable wave pattern.',
    params: [
      { key: 'a', label: 'a',       min: 0.1,  max: 0.5,  step: 0.01 },
      { key: 'b', label: 'b',       min: 1.0,  max: 8.0,  step: 0.1  },
      { key: 'F', label: 'F force', min: 2.0,  max: 16.0, step: 0.25 },
      { key: 'G', label: 'G asym',  min: -2.0, max: 4.0,  step: 0.1  },
    ],
    defaults: { a: 0.25, b: 4, F: 8, G: 1 },
    equations([x, y, z], { a, b, F, G }) {
      return [
        -y * y - z * z - a * x + a * F,
        x * y - b * x * z - y + G,
        b * x * y + x * z - z,
      ];
    },
    initState: () => [-0.2, -0.83, -1.04],
    displayScale: 55,
    warmup: 15000,
  },
  {
    id: 'fourwing',
    name: 'Four-Wing',
    discoverer: 'Guoyuan Qi, Shengzhi Du, Guanrong Chen et al.',
    year: 2005,
    colorHint: [255, 195, 0],
    desc: 'Most strange attractors have two wings — the Lorenz butterfly being the archetype. The Qi four-wing attractor was an early example of a system with four distinct wings arranged symmetrically in the x–y plane. The trajectory spirals through all four quadrants, weaving a pattern with two-fold rotational symmetry about both axes. Finding such a system required deliberately engineering the coupling terms to create four simultaneous unstable foci, a feat that was not straightforward and marked a milestone in the deliberate construction of multi-wing chaos.',
    paramDesc: 'Parameter a controls the cross-coupling between x and y. Parameter b is the linear drive term for y. Parameter c is a signed y-coupling whose sign determines whether the four wings open or close — the canonical four-wing topology requires c≈−2. Parameter d damps the z variable and controls the thickness of the wings. The default values a=14, b=43, c=−2, d=4 give the canonical four-wing shape.',
    params: [
      { key: 'a', label: 'a', min: 5,  max: 25,  step: 0.5 },
      { key: 'b', label: 'b', min: 20, max: 70,  step: 1.0 },
      { key: 'c', label: 'c', min: -8, max: 8,   step: 0.5 },
      { key: 'd', label: 'd', min: 1,  max: 12,  step: 0.5 },
    ],
    defaults: { a: 14, b: 43, c: -2, d: 4 },
    equations([x, y, z], { a, b, c, d }) {
      return [
        a * (y - x) + y * z,
        b * x - x * z + c * y,
        x * y - d * z,
      ];
    },
    initState: () => [0.2, 0, 0.2],
    displayScale: 5,
    warmup: 10000,
  },
  {
    id: 'finance',
    name: 'Finance',
    discoverer: 'Junhai Ma & Yushu Chen',
    year: 2001,
    colorHint: [0, 200, 120],
    desc: 'Derived from a nonlinear model of a financial system, where x represents the interest rate, y the investment demand, and z the price index. Ma and Chen showed that under realistic parameter values, an economy governed by these equations cannot reach a stable equilibrium — it is permanently chaotic. The attractor\'s shape encodes the long-run statistical behavior of the economy: how often interest rates are high, how volatile investment demand is, and how price indices fluctuate. It was one of the first demonstrations that chaos theory could apply directly to macroeconomics.',
    paramDesc: 'Parameter a is the savings rate (higher a → less price feedback). Parameter b is the cost-per-unit investment (higher b → stronger damping of demand). Parameter c is the elasticity of demand relative to the price index. At a=0.9, b=0.2, c=1.5 the economy is fully chaotic. Increase c to drive more dramatic price fluctuations.',
    params: [
      { key: 'a', label: 'a savings',    min: 0.1, max: 2.0, step: 0.05 },
      { key: 'b', label: 'b invest cost', min: 0.05, max: 0.5, step: 0.01 },
      { key: 'c', label: 'c elasticity', min: 0.5, max: 3.0, step: 0.05 },
    ],
    defaults: { a: 0.9, b: 0.2, c: 1.5 },
    equations([x, y, z], { a, b, c }) {
      return [z + (y - a) * x, 1 - b * y - x * x, -x - c * z];
    },
    initState: () => [0.2, -0.3, 0.5],
    displayScale: 100,
    warmup: 12000,
  },
  {
    id: 'lu',
    name: 'Lü',
    discoverer: 'Jinhu Lü & Guanrong Chen',
    year: 2002,
    colorHint: [255, 100, 200],
    desc: 'Discovered while studying the boundary between Lorenz and Chen attractors, the Lü system is the missing link in the unified Lorenz family — its parameters interpolate continuously between Lorenz (1963) at one extreme and Chen (1999) at the other, with Lü itself sitting precisely on the transition manifold. The result is a butterfly-like attractor whose two scrolls are more loosely coupled than Lorenz\'s and whose trajectories swing wider before reinjecting. Lü\'s system became a benchmark in chaos-based secure communication and synchronisation research.',
    paramDesc: 'Parameter a controls the linear coupling strength between x and y. Parameter b damps the z variable; smaller b creates thicker scrolls. Parameter c is the linear y-self-coupling — its sign and magnitude determine whether the system behaves Lorenz-like (small c) or Chen-like (large c). The canonical Lü values a=36, b=3, c=20 sit on the transition between the two regimes.',
    params: [
      { key: 'a', label: 'a', min: 20, max: 50, step: 0.5 },
      { key: 'b', label: 'b', min: 1,  max: 8,  step: 0.1 },
      { key: 'c', label: 'c', min: 10, max: 30, step: 0.5 },
    ],
    defaults: { a: 36, b: 3, c: 20 },
    equations([x, y, z], { a, b, c }) {
      return [a * (y - x), -x * z + c * y, x * y - b * z];
    },
    initState: () => [0.1, 0.2, 0.3],
    displayScale: 8,
    warmup: 12000,
  },
  {
    id: 'sprottd',
    name: 'Sprott D',
    discoverer: 'Julien Clinton Sprott',
    year: 1994,
    colorHint: [180, 240, 140],
    desc: 'Another of the 19 minimal chaotic systems uncovered in Sprott\'s 1994 computer search. Where most chaotic flows rely on a single multiplicative nonlinearity such as xy or xz, Sprott D uses a quadratic self-coupling 3y² combined with a single cross-product xz. The trajectory winds through a tightly folded asymmetric structure with no symmetry axis — a topology that is impossible to obtain from any of the more familiar Lorenz-derived families.',
    paramDesc: 'Sprott D has no tunable parameters — like the other Sprott cases, it is one of the simplest possible chaotic flows in three dimensions. The fixed coefficient 3 in front of y² is part of the irreducible specification: changing it destroys the chaos.',
    params: [],
    defaults: {},
    equations([x, y, z]) {
      return [-y, x + z, x * z + 3 * y * y];
    },
    initState: () => [0.1, 0.1, 0.1],
    displayScale: 60,
    warmup: 15000,
  },

  // ── torus family ─────────────────────────────────────────────────────────────
  {
    id: 'torus-nodal',
    name: '9-Basin Torus Flow',
    discoverer: 'Lü-type grid-scroll (Replit, 2026)',
    year: 2026,
    colorHint: [0, 220, 255],
    desc: 'A single chaotic orbit that spirals into one of nine unstable focus points, escapes, spirals into the next, and so on — the Lorenz butterfly scaled up from two wings to nine. The nine foci are arranged in a 3×3 grid in the x–y plane, created by a modified Lorenz system with a three-level saturated drive term in both x and y. The system has exactly nine unstable spiral equilibria; the trajectory visits all nine in an unpredictable order, tracing overlapping Lorenz-lobe figures across the whole grid. Watch the nine glowing basins emerge as the trail accumulates — the orbit is genuinely chaotic, never repeating its path between basins.',
    paramDesc: 'β (damping) controls how tightly the orbit spirals around each focus before escaping — lower β means more revolutions per visit, giving denser, more intricate lobe spirals. Drive sets the strength of the nine-basin potential: higher drive pulls the orbit more forcefully into each basin and speeds up inter-basin transitions. Spacing sets the physical distance between the nine foci in the x–y plane — wider spacing separates the lobes visually; narrower spacing blends them into a dense tangled structure.',
    params: [
      { key: 'b',       label: 'β damping',    min: 0.5,  max: 6.0,  step: 0.05 },
      { key: 'drive',   label: 'drive',         min: 10,   max: 60,   step: 0.5  },
      { key: 'spacing', label: 'spacing',       min: 3,    max: 16,   step: 0.25 },
    ],
    defaults: { b: 2.667, drive: 32, spacing: 8 },
    equations([x, y, z], { b, drive, spacing }) {
      const s = spacing;
      const k = 8; // sharpness of the scroll-level transitions
      // Three-level smooth staircase: saturates to ±s with a zero plateau near 0
      // f(u) ≈ -s for u << -s/2,  ≈ 0 for |u| < s/2,  ≈ +s for u >> s/2
      const f = (u: number): number =>
        s * (Math.tanh(k * (u / s - 0.5)) + Math.tanh(k * (u / s + 0.5))) * 0.5;
      const sigma = 10;
      const c = drive * 0.48; // weaker y-scroll drive for grid asymmetry
      return [
        sigma * (y - x),
        drive * f(x) - x * z + c * f(y),
        x * y - b * z,
      ];
    },
    initState: () => [5, 0, 0],
    displayScale: 14,
    warmup: 8000,
  },
  {
    id: 'toroidal',
    name: 'Flat-Torus Nodal',
    discoverer: 'Boris Chirikov (standard map, 1969)',
    year: 1969,
    colorHint: [255, 165, 0],
    desc: 'A strange attractor living on a flat square torus — the coordinate space wraps at every edge, so a trajectory leaving the right side reappears from the left, and one leaving the top reappears from the bottom. This is the world of Asteroids, or Pac-Man, rendered as a long-exposure photograph of chaos. The underlying mathematics is the Chirikov Standard Map, one of the most studied systems in nonlinear dynamics. The "freq" parameter sets how many resonant nodal basins appear: at freq=9 you see nine bright concentrations separated by chaotic threads. Low K keeps the nodes tightly organised; high K dissolves them into a uniform chaotic sea.',
    paramDesc: 'K is the chaos strength — the kick applied to the momentum each step. Below K≈0.97 the nodal islands are stable and the sea is thin. Above K≈1 the last regular barriers break and chaos floods the space. At K≈2 the islands are small remnants. freq sets the number of resonant nodal basins (1–12). Raising freq packs more nodes into the same space; lowering it gives fewer, larger basins.',
    params: [
      { key: 'K',    label: 'K chaos strength', min: 0.01, max: 8.0, step: 0.01 },
      { key: 'freq', label: 'freq nodal count',  min: 1,    max: 12,  step: 1    },
    ],
    defaults: { K: 1.0, freq: 9 },
    equations() { return [0, 0, 0]; }, // rendering handled specially in app-27
    initState: () => [0, 0, 0],        // placeholder; real state lives in toroidalPtsRef
    displayScale: 1,
    warmup: 0,
  },
];

export function getAttractor(id: string): AttractorDef | undefined {
  return ATTRACTORS.find(a => a.id === id);
}
