// biomorphicWarp.ts
// 17-Pedal Stackable SDF Biomorphic Warp Pipeline ("Fuzzy Helper" Cockpit)

export type FunkMode = 'standard' | 'recursive' | 'branching';
export type SymmetryMode = 'mirrorX' | 'mirrorXY' | 'mirrorXYZ' | 'kaleidoscope';

export interface BiomorphicConfig {
  // #1 Master Preamp (Open by default, neutral start)
  funkWarp: {
    enabled: boolean;
    mode: FunkMode;
    amount: number;      // 0..1.5
    waveScale: number;   // 0.5..6.0
    fullness: number;    // -0.85..0.65
    stretchX: number;    // 0.4..2.2
    stretchY: number;    // 0.4..2.2
    stretchZ: number;    // 0.4..2.2
    seed: number;        // integer seed
  };
  // #2 Space & Posture
  angelSymmetry: {
    enabled: boolean;
    mode: SymmetryMode;
    foldOffset: number;  // -0.6..0.6
  };
  twistSag: {
    enabled: boolean;
    twist: number;       // -4.0..4.0
    sag: number;         // -0.8..0.8
  };
  nautilusCoil: {
    enabled: boolean;
    tightness: number;   // 0..2.5
    taper: number;       // 0..0.6
  };
  bioMagnetic: {
    enabled: boolean;
    strength: number;    // 0..0.6
    scale: number;       // 1.0..5.0
  };
  // #3 Surface & Resonance
  helicalFluting: {
    enabled: boolean;
    ribCount: number;    // 3..20
    grooveDepth: number; // 0..0.22
    spiralTwist: number; // -4.0..4.0
  };
  cymaticHarmonics: {
    enabled: boolean;
    harmonicMode: number; // 1..8
    amplitude: number;    // 0..0.25
  };
  strataTerraces: {
    enabled: boolean;
    stepCount: number;   // 3..24
    crispness: number;   // 0..1.0
  };
  // #4 Carve & Hollow
  onionShells: {
    enabled: boolean;
    thickness: number;   // 0.03..0.22
    layers: number;      // 1..4
  };
  gyroidLattice: {
    enabled: boolean;
    scale: number;       // 2.0..12.0
    thickness: number;   // 0.05..0.55
  };
  cathedralSponge: {
    enabled: boolean;
    depth: number;       // 1..3
    corridorWidth: number; // 0.15..0.65
  };
  stalactiteDrip: {
    enabled: boolean;
    length: number;      // 0..0.8
    density: number;     // 2.0..10.0
  };
  // #5 Shatter, Foam & Dissolve
  tectonicShatter: {
    enabled: boolean;
    scale: number;       // 1.5..7.0
    crackWidth: number;  // 0.01..0.14
  };
  bubbleFoam: {
    enabled: boolean;
    poreSize: number;    // 0.08..0.42
    density: number;     // 2.0..8.0
  };
  dropletCloud: {
    enabled: boolean;
    dropletSize: number; // 0.05..0.32
    spacing: number;     // 0.18..0.65
    jitter: number;      // 0..0.8
  };
  crystalCleave: {
    enabled: boolean;
    strength: number;    // 0..1.0
    facetCount: number;  // 6..24 (step 2)
  };
  portalPunch: {
    enabled: boolean;
    radius: number;      // 0.1..0.65
    axis: 'z' | 'x' | 'y' | 'all';
  };
}

export const DEFAULT_BIOMORPHIC_CONFIG: BiomorphicConfig = {
  funkWarp: {
    enabled: true,
    mode: 'standard',
    amount: 0,
    waveScale: 2.2,
    fullness: 0,
    stretchX: 1.0,
    stretchY: 1.0,
    stretchZ: 1.0,
    seed: 101,
  },
  angelSymmetry: { enabled: false, mode: 'mirrorX', foldOffset: 0 },
  twistSag: { enabled: false, twist: 1.2, sag: 0.2 },
  nautilusCoil: { enabled: false, tightness: 0.8, taper: 0.2 },
  bioMagnetic: { enabled: false, strength: 0.22, scale: 2.5 },
  helicalFluting: { enabled: false, ribCount: 8, grooveDepth: 0.08, spiralTwist: 1.5 },
  cymaticHarmonics: { enabled: false, harmonicMode: 4, amplitude: 0.1 },
  strataTerraces: { enabled: false, stepCount: 10, crispness: 0.65 },
  onionShells: { enabled: false, thickness: 0.08, layers: 2 },
  gyroidLattice: { enabled: false, scale: 5.5, thickness: 0.28 },
  cathedralSponge: { enabled: false, depth: 2, corridorWidth: 0.34 },
  stalactiteDrip: { enabled: false, length: 0.35, density: 5.0 },
  tectonicShatter: { enabled: false, scale: 3.2, crackWidth: 0.05 },
  bubbleFoam: { enabled: false, poreSize: 0.22, density: 4.5 },
  dropletCloud: { enabled: false, dropletSize: 0.14, spacing: 0.34, jitter: 0.45 },
  crystalCleave: { enabled: false, strength: 0.45, facetCount: 12 },
  portalPunch: { enabled: false, radius: 0.28, axis: 'z' },
};

export function hasActiveBiomorphicEffects(c: BiomorphicConfig): boolean {
  const f = c.funkWarp;
  const funkActive =
    f.enabled &&
    (Math.abs(f.amount) > 1e-4 ||
      Math.abs(f.fullness) > 1e-4 ||
      Math.abs(f.stretchX - 1) > 1e-4 ||
      Math.abs(f.stretchY - 1) > 1e-4 ||
      Math.abs(f.stretchZ - 1) > 1e-4);

  return (
    funkActive ||
    c.angelSymmetry.enabled ||
    c.twistSag.enabled ||
    c.nautilusCoil.enabled ||
    c.bioMagnetic.enabled ||
    c.helicalFluting.enabled ||
    c.cymaticHarmonics.enabled ||
    c.strataTerraces.enabled ||
    c.onionShells.enabled ||
    c.gyroidLattice.enabled ||
    c.cathedralSponge.enabled ||
    c.stalactiteDrip.enabled ||
    c.tectonicShatter.enabled ||
    c.bubbleFoam.enabled ||
    c.dropletCloud.enabled ||
    c.crystalCleave.enabled ||
    c.portalPunch.enabled
  );
}

// --- Deterministic Fast Math Helpers ---

function fract(x: number): number {
  return x - Math.floor(x);
}

function hash3(ix: number, iy: number, iz: number, seed: number): [number, number, number] {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7 + seed * 19.19) * 43758.5453;
  const hx = fract(n);
  const hy = fract(Math.sin(ix * 269.5 + iy * 183.3 + iz * 246.1 + seed * 37.7) * 43758.5453);
  const hz = fract(Math.sin(ix * 113.5 + iy * 271.9 + iz * 124.6 + seed * 53.3) * 43758.5453);
  return [hx, hy, hz];
}

function waveField3(x: number, y: number, z: number, seed: number): [number, number, number] {
  const s1 = seed * 0.73;
  const s2 = seed * 1.37;
  const s3 = seed * 2.11;
  const dx =
    Math.sin(y * 1.3 + z * 0.9 + s1) * 0.55 +
    Math.cos(z * 2.1 - x * 1.1 + s2) * 0.35 +
    Math.sin((x + y - z) * 1.7 + s3) * 0.2;
  const dy =
    Math.sin(z * 1.4 + x * 0.8 + s2) * 0.55 +
    Math.cos(x * 1.9 - y * 1.2 + s3) * 0.35 +
    Math.sin((y + z - x) * 1.6 + s1) * 0.2;
  const dz =
    Math.sin(x * 1.2 + y * 1.1 + s3) * 0.55 +
    Math.cos(y * 2.0 - z * 1.3 + s1) * 0.35 +
    Math.sin((z + x - y) * 1.8 + s2) * 0.2;
  return [dx, dy, dz];
}

function ridgedBranchField3(x: number, y: number, z: number, seed: number): [number, number, number] {
  const [wx, wy, wz] = waveField3(x, y, z, seed);
  // Sharp ridged creases for coral ribs / branching tendrils
  const rx = 1.0 - Math.abs(wx) * 1.6;
  const ry = 1.0 - Math.abs(wy) * 1.6;
  const rz = 1.0 - Math.abs(wz) * 1.6;
  return [rx * 0.65, ry * 0.65, rz * 0.65];
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

// 3D Voronoi F1 and F2 distances for Tectonic Shatter
function voronoiEdgeDist(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  let d1 = 1e9;
  let d2 = 1e9;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let oz = -1; oz <= 1; oz++) {
        const [rx, ry, rz] = hash3(ix + ox, iy + oy, iz + oz, seed);
        const dx = ox + rx - fx;
        const dy = oy + ry - fy;
        const dz = oz + rz - fz;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
  }
  return d2 - d1;
}

// --- Master Pipeline Evaluator ---

export function evaluateBiomorphicSDF(
  x: number,
  y: number,
  z: number,
  baseSdf: (px: number, py: number, pz: number) => number,
  cfg: BiomorphicConfig
): number {
  let px = x;
  let py = y;
  let pz = z;
  let scaleComp = 1.0;

  const seed = cfg.funkWarp.seed;

  // 0. Master XYZ Stretch (from ★ Funk Warp)
  if (cfg.funkWarp.enabled) {
    const sx = Math.max(0.25, cfg.funkWarp.stretchX);
    const sy = Math.max(0.25, cfg.funkWarp.stretchY);
    const sz = Math.max(0.25, cfg.funkWarp.stretchZ);
    px /= sx;
    py /= sy;
    pz /= sz;
    scaleComp = Math.min(sx, sy, sz);
  }

  // 1. Angel Symmetry (Space Folding)
  if (cfg.angelSymmetry.enabled) {
    const off = cfg.angelSymmetry.foldOffset;
    const mode = cfg.angelSymmetry.mode;
    if (mode === 'mirrorX') {
      px = Math.abs(px) + off;
    } else if (mode === 'mirrorXY') {
      px = Math.abs(px) + off;
      py = Math.abs(py) + off;
    } else if (mode === 'mirrorXYZ') {
      px = Math.abs(px) + off;
      py = Math.abs(py) + off;
      pz = Math.abs(pz) + off;
    } else {
      // Kaleidoscope 6-fold radial mirror around Y
      const angle = Math.atan2(pz, px);
      const r = Math.hypot(px, pz);
      const sector = Math.PI / 3;
      const folded = Math.abs((((angle % (sector * 2)) + sector * 2) % (sector * 2)) - sector);
      px = Math.cos(folded) * r + off;
      pz = Math.sin(folded) * r;
    }
  }

  // 2. Twist & Sag
  if (cfg.twistSag.enabled) {
    if (Math.abs(cfg.twistSag.twist) > 1e-4) {
      const a = cfg.twistSag.twist * py;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const nx = px * c - pz * s;
      const nz = px * s + pz * c;
      px = nx;
      pz = nz;
    }
    if (Math.abs(cfg.twistSag.sag) > 1e-4) {
      const r2 = px * px + pz * pz;
      py += cfg.twistSag.sag * (0.35 + r2 * 0.45);
    }
  }

  // 3. Nautilus Coil (Logarithmic Spiral)
  if (cfg.nautilusCoil.enabled && cfg.nautilusCoil.tightness > 1e-4) {
    const r = Math.hypot(px, py) + 1e-5;
    const theta = Math.atan2(py, px);
    const k = cfg.nautilusCoil.tightness;
    const newTheta = theta + k * Math.log(r + 0.35);
    const taperScale = 1.0 + cfg.nautilusCoil.taper * Math.max(0, theta / Math.PI);
    px = Math.cos(newTheta) * r * taperScale;
    py = Math.sin(newTheta) * r * taperScale;
  }

  // 4. Bio-Magnetic Growth (Tendril Creep)
  if (cfg.bioMagnetic.enabled && cfg.bioMagnetic.strength > 1e-4) {
    const sc = cfg.bioMagnetic.scale;
    const [bx, by, bz] = waveField3(px * sc, py * sc, pz * sc, seed + 41);
    const mag = Math.hypot(bx, by, bz) + 1e-4;
    const pull = cfg.bioMagnetic.strength * (0.4 + 0.6 * Math.abs(Math.sin(mag * 3.1)));
    px -= (bx / mag) * pull;
    py -= (by / mag) * pull;
    pz -= (bz / mag) * pull;
  }

  // 5. ★ Funk Warp (Standard / Recursive / Branching)
  if (cfg.funkWarp.enabled && cfg.funkWarp.amount > 1e-4) {
    const sc = cfg.funkWarp.waveScale;
    const amp = cfg.funkWarp.amount * 0.32;
    const mode = cfg.funkWarp.mode;

    if (mode === 'standard') {
      const [wx, wy, wz] = waveField3(px * sc, py * sc, pz * sc, seed);
      px += wx * amp;
      py += wy * amp;
      pz += wz * amp;
    } else if (mode === 'recursive') {
      // Domain warping: feed warped space back into itself
      const [wx1, wy1, wz1] = waveField3(px * sc, py * sc, pz * sc, seed);
      const [wx2, wy2, wz2] = waveField3(
        (px + wx1 * amp * 1.4) * sc,
        (py + wy1 * amp * 1.4) * sc,
        (pz + wz1 * amp * 1.4) * sc,
        seed + 17
      );
      px += wx2 * amp;
      py += wy2 * amp;
      pz += wz2 * amp;
    } else {
      // Branching (ridged cellular ribs)
      const [rx, ry, rz] = ridgedBranchField3(px * sc, py * sc, pz * sc, seed);
      px += rx * amp;
      py += ry * amp;
      pz += rz * amp;
    }
  }

  // Evaluate Base SDF
  let d = baseSdf(px, py, pz) * scaleComp;

  // 6. Helical Fluting (Seed-Pod Ribs)
  if (cfg.helicalFluting.enabled && cfg.helicalFluting.grooveDepth > 1e-4) {
    const theta = Math.atan2(pz, px);
    const flute = Math.sin(theta * cfg.helicalFluting.ribCount + py * cfg.helicalFluting.spiralTwist);
    d += flute * cfg.helicalFluting.grooveDepth;
  }

  // 7. Cymatic Harmonics (Frozen Sound Waves)
  if (cfg.cymaticHarmonics.enabled && cfg.cymaticHarmonics.amplitude > 1e-4) {
    const r = Math.hypot(px, py, pz) + 1e-5;
    const nx = px / r;
    const ny = py / r;
    const nz = pz / r;
    const m = Math.round(cfg.cymaticHarmonics.harmonicMode);
    const theta = Math.atan2(nz, nx);
    const phi = Math.acos(Math.max(-1, Math.min(1, ny)));
    const harmonic = Math.sin(m * phi) * Math.cos(m * theta) + 0.5 * Math.cos((m + 1) * phi);
    d += harmonic * cfg.cymaticHarmonics.amplitude * 0.6;
  }

  // 8. Strata / Terraces (Weathered Stone)
  if (cfg.strataTerraces.enabled && cfg.strataTerraces.crispness > 1e-4) {
    const steps = cfg.strataTerraces.stepCount;
    const wave = Math.sin(py * steps * Math.PI) / (steps * Math.PI);
    d += wave * cfg.strataTerraces.crispness * 0.45;
  }

  // 16. Crystal Cleave (Mineral Planes)
  if (cfg.crystalCleave.enabled && cfg.crystalCleave.strength > 1e-4) {
    const nPlanes = Math.max(6, Math.min(24, Math.round(cfg.crystalCleave.facetCount)));
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const planeOffset = 1.15 - cfg.crystalCleave.strength * 0.48;
    let cleaveDist = -1e9;

    for (let i = 0; i < nPlanes; i++) {
      const ny = 1 - (i / (nPlanes - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - ny * ny));
      const theta = goldenAngle * i + seed * 0.17;
      const nx = Math.cos(theta) * r;
      const nz = Math.sin(theta) * r;
      const pDist = x * nx + y * ny + z * nz - planeOffset;
      cleaveDist = i === 0 ? pDist : smax(cleaveDist, pDist, 0.035);
    }
    d = smax(d, cleaveDist, 0.04);
  }

  // Master Fullness (from ★ Funk Warp)
  if (cfg.funkWarp.enabled && Math.abs(cfg.funkWarp.fullness) > 1e-4) {
    d -= cfg.funkWarp.fullness;
  }

  // 17. Portal Punch (Centered Through-Holes)
  if (cfg.portalPunch.enabled && cfg.portalPunch.radius > 1e-4) {
    const r = cfg.portalPunch.radius;
    const ax = cfg.portalPunch.axis;
    if (ax === 'z' || ax === 'all') {
      d = smax(d, r - Math.hypot(x, y), 0.06);
    }
    if (ax === 'x' || ax === 'all') {
      d = smax(d, r - Math.hypot(y, z), 0.06);
    }
    if (ax === 'y' || ax === 'all') {
      d = smax(d, r - Math.hypot(x, z), 0.06);
    }
  }

  // 9. Onion Shells (Nested Hollows)
  if (cfg.onionShells.enabled) {
    const thick = cfg.onionShells.thickness;
    const layers = Math.max(1, Math.round(cfg.onionShells.layers));
    for (let i = 0; i < layers; i++) {
      d = Math.abs(d) - thick * (i === 0 ? 1.0 : 0.55);
    }
  }

  // 10. Gyroid Lattice (Bone / Coral Tunnels)
  if (cfg.gyroidLattice.enabled) {
    const sc = cfg.gyroidLattice.scale;
    const gx = x * sc;
    const gy = y * sc;
    const gz = z * sc;
    const g =
      Math.sin(gx) * Math.cos(gy) +
      Math.sin(gy) * Math.cos(gz) +
      Math.sin(gz) * Math.cos(gx);
    const gyroidDist = (Math.abs(g) - cfg.gyroidLattice.thickness) / sc;
    d = smax(d, gyroidDist, 0.04);
  }

  // 11. Cathedral Sponge (Menger Carving)
  if (cfg.cathedralSponge.enabled) {
    const depth = Math.max(1, Math.min(3, Math.round(cfg.cathedralSponge.depth)));
    const cw = cfg.cathedralSponge.corridorWidth;
    let s = 1.0;
    let mx = x;
    let my = y;
    let mz = z;
    for (let i = 0; i < depth; i++) {
      const ax = Math.abs(((mx * s + 1) % 2 + 2) % 2 - 1);
      const ay = Math.abs(((my * s + 1) % 2 + 2) % 2 - 1);
      const az = Math.abs(((mz * s + 1) % 2 + 2) % 2 - 1);
      const da = Math.max(ax, ay);
      const db = Math.max(ay, az);
      const dc = Math.max(az, ax);
      const cross = (cw - Math.min(da, Math.min(db, dc))) / s;
      d = Math.max(d, cross);
      s *= 3.0;
    }
  }

  // 12. Stalactite Drip (Gravity Beads)
  if (cfg.stalactiteDrip.enabled && cfg.stalactiteDrip.length > 1e-4) {
    const den = cfg.stalactiteDrip.density;
    const dripPattern =
      Math.max(0, Math.sin(x * den + seed) * Math.cos(z * den - seed * 0.5));
    const lowerMask = Math.max(0, Math.min(1, -y + 0.4));
    d -= dripPattern * lowerMask * cfg.stalactiteDrip.length * 0.35;
  }

  // 13. Tectonic Shatter (3D Voronoi Cracks)
  if (cfg.tectonicShatter.enabled) {
    const sc = cfg.tectonicShatter.scale;
    const edge = voronoiEdgeDist(x * sc, y * sc, z * sc, seed + 77);
    const crack = (cfg.tectonicShatter.crackWidth * sc - edge) / sc;
    d = Math.max(d, crack);
  }

  // 14. Bubble / Froth Foam (Internal Cavitation)
  if (cfg.bubbleFoam.enabled) {
    const den = cfg.bubbleFoam.density;
    const gx = x * den;
    const gy = y * den;
    const gz = z * den;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const iz = Math.floor(gz);
    const [rx, ry, rz] = hash3(ix, iy, iz, seed + 93);
    const dx = gx - (ix + 0.2 + rx * 0.6);
    const dy = gy - (iy + 0.2 + ry * 0.6);
    const dz = gz - (iz + 0.2 + rz * 0.6);
    const poreDist = (Math.hypot(dx, dy, dz) - cfg.bubbleFoam.poreSize * den) / den;
    d = smax(d, -poreDist, 0.03);
  }

  // 15. Droplet Cloud (Suspended Mist / Bubbles)
  if (cfg.dropletCloud.enabled) {
    const sp = Math.max(0.12, cfg.dropletCloud.spacing);
    const ix = Math.floor(x / sp);
    const iy = Math.floor(y / sp);
    const iz = Math.floor(z / sp);
    const [rx, ry, rz] = hash3(ix, iy, iz, seed + 131);
    const jit = cfg.dropletCloud.jitter * 0.42;
    const cx = (ix + 0.5 + (rx - 0.5) * jit) * sp;
    const cy = (iy + 0.5 + (ry - 0.5) * jit) * sp;
    const cz = (iz + 0.5 + (rz - 0.5) * jit) * sp;
    const sphereDist = Math.hypot(x - cx, y - cy, z - cz) - cfg.dropletCloud.dropletSize;
    d = Math.max(d, sphereDist);
  }

  return d;
}
