/**
 * regionFill.ts
 * Post-process region flood filling, connected-component labeling, and graph coloring.
 *
 * Bugs fixed vs Gemini output:
 *  1. lcg() called as function (was bare reference)
 *  2. Random mode generates hex colors via hslToHex (avoids broken HSL parser)
 *  3. invertThreshold added for dark-bg/bright-line drawings (DEFAULT, SCREEN styles)
 *  4. Opacity applied at drawImage level in caller (putImageData ignores globalAlpha)
 */

export type RegionColorMode =
  | 'opArtBW'    // alternating black/white by flood-fill label parity
  | 'random'     // each enclosed region gets a unique random color
  | 'primary'    // regions cycle R → G → B by label index
  | 'fourColor'; // adjacent regions get different colors from a 4-color palette

export interface RegionFillConfig {
  mode: RegionColorMode;
  lineThreshold: number;     // pixel brightness threshold for line pixels (0–255, default 128)
  invertThreshold?: boolean; // if true, BRIGHT pixels are lines (dark-bg/bright-line drawings)
  sealGaps?: boolean;        // if true, dilate line mask by 1px before fill to close anti-alias gaps
  palette?: string[];        // optional 4-element CSS hex palette for fourColor mode
  opacity: number;           // applied at drawImage level in the caller
  seed?: number;             // optional LCG seed for reproducible random coloring
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** HSL (h: 0–360, s: 0–1, l: 0–1) → '#rrggbb' */
function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

function pixelBrightness(data: Uint8ClampedArray, idx: number): number {
  return data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
}

// ── estimateRegionCount ───────────────────────────────────────────────────────

/** Fast approximate region count by sampling 1000 random non-line pixels. */
export function estimateRegionCount(canvas: HTMLCanvasElement, lineThreshold: number, invertThreshold = false): number {
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const visited = new Uint8Array(width * height);
  let components = 0;

  for (let s = 0; s < 1000; s++) {
    const rx = Math.floor(Math.random() * width);
    const ry = Math.floor(Math.random() * height);
    const idx = ry * width + rx;
    const b = pixelBrightness(data, idx * 4);
    const isLine = invertThreshold ? b >= lineThreshold : b < lineThreshold;
    if (isLine || visited[idx]) continue;
    components++;
    const stack = [idx];
    visited[idx] = 1;
    let count = 0;
    while (stack.length > 0 && count < 50) {
      const curr = stack.pop()!;
      count++;
      const cx = curr % width, cy = Math.floor(curr / width);
      const estNeighbors = [
        cy * width + (cx - 1 + width) % width,
        cy * width + (cx + 1) % width,
        ((cy - 1 + height) % height) * width + cx,
        ((cy + 1) % height) * width + cx,
      ];
      for (const n of estNeighbors) {
        if (!visited[n]) {
          const nb = pixelBrightness(data, n * 4);
          const nIsLine = invertThreshold ? nb >= lineThreshold : nb < lineThreshold;
          if (!nIsLine) { visited[n] = 1; stack.push(n); }
        }
      }
    }
  }
  return Math.round((components / 1000) * (width * height * 0.1));
}

// ── fillRegions ───────────────────────────────────────────────────────────────

/**
 * Fills enclosed regions on sourceCanvas and writes the result to outputCtx.
 * Output: colored region pixels (alpha=255) + transparent at line positions.
 *
 * Usage in main component:
 *   fillRegions(torusCanvas, offCtx, config);
 *   mainCtx.globalAlpha = config.opacity;
 *   mainCtx.drawImage(offscreen, 0, 0);   // composites fills; lines unchanged
 *   mainCtx.globalAlpha = 1;
 */
export function fillRegions(
  sourceCanvas: HTMLCanvasElement,
  outputCtx: CanvasRenderingContext2D,
  config: RegionFillConfig
): void {
  const { width, height } = sourceCanvas;
  const srcCtx = sourceCanvas.getContext('2d');
  if (!srcCtx) return;

  const imgData = srcCtx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const threshold = config.lineThreshold;
  const invert = config.invertThreshold ?? false;

  const labels = new Int32Array(width * height);
  labels.fill(-1);
  let regionCount = 0;
  const regionSizes: number[] = [];

  // ── Step 0 (optional): dilate line mask by 1px to seal anti-alias gaps ────
  // Builds a separate boolean mask so the original pixel data is unchanged.
  let isLineMask: Uint8Array | null = null;
  if (config.sealGaps) {
    isLineMask = new Uint8Array(width * height);
    // First pass: mark raw line pixels
    for (let i = 0; i < width * height; i++) {
      const b = pixelBrightness(data, i * 4);
      if (invert ? b >= threshold : b < threshold) isLineMask[i] = 1;
    }
    // Second pass: dilate — any pixel adjacent (8-connected) to a line pixel becomes a line
    const dilated = new Uint8Array(isLineMask);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!isLineMask[y * width + x]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = (x + dx + width) % width;
            const ny = (y + dy + height) % height;
            dilated[ny * width + nx] = 1;
          }
        }
      }
    }
    isLineMask = dilated;
  }

  /** Returns true if pixel index i should be treated as a line. */
  const checkLine = (i: number): boolean => {
    if (isLineMask) return isLineMask[i] === 1;
    const b = pixelBrightness(data, i * 4);
    return invert ? b >= threshold : b < threshold;
  };

  // ── Step 1: connected-component labeling ──────────────────────────────────
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (labels[idx] !== -1) continue;
      if (checkLine(idx)) { labels[idx] = -2; continue; }
      if (regionCount >= 50000) return; // runaway guard

      const label = regionCount++;
      let size = 0;
      const stack = [idx];
      labels[idx] = label;

      while (stack.length > 0) {
        const curr = stack.pop()!;
        size++;
        const cx = curr % width, cy = Math.floor(curr / width);
        const fillNeighbors = [
          cy * width + (cx - 1 + width) % width,
          cy * width + (cx + 1) % width,
          ((cy - 1 + height) % height) * width + cx,
          ((cy + 1) % height) * width + cx,
        ];
        for (const n of fillNeighbors) {
          if (labels[n] === -1) {
            if (!checkLine(n)) { labels[n] = label; stack.push(n); }
            else                { labels[n] = -2; }
          }
        }
      }
      regionSizes.push(size);
    }
  }

  if (regionCount === 0 || regionCount > 50000) return;

  // ── Step 2: assign colors ─────────────────────────────────────────────────
  const regionColors: string[] = new Array(regionCount);
  let seed = config.seed !== undefined ? config.seed : 1337;
  const lcg = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  if (config.mode === 'opArtBW') {
    for (let i = 0; i < regionCount; i++)
      regionColors[i] = i % 2 === 0 ? '#ffffff' : '#000000';

  } else if (config.mode === 'primary') {
    // Traditional paint primaries: red, yellow, blue (RYB)
    const pal = ['#e8191a', '#ffe800', '#1a40e8'];
    for (let i = 0; i < regionCount; i++) regionColors[i] = pal[i % 3];

  } else if (config.mode === 'random') {
    for (let i = 0; i < regionCount; i++) {
      regionColors[i] = hslToHex(lcg() * 360, 0.6 + lcg() * 0.4, 0.4 + lcg() * 0.3);
    }

  } else if (config.mode === 'fourColor') {
    const adj: Set<number>[] = Array.from({ length: regionCount }, () => new Set());

    // ── Connected-component adjacency (handles any line thickness) ────────────
    // Step A: flood-fill the line pixels into connected blobs.
    //   lineBlob[i] = blob index for line pixel i, or -1 if unvisited / not a line.
    const lineBlob = new Int32Array(width * height).fill(-1);
    let blobCount = 0;
    // blobRegions[b] = set of non-line region labels touching blob b
    const blobRegions: Set<number>[] = [];

    for (let i = 0; i < width * height; i++) {
      if (labels[i] !== -2 || lineBlob[i] !== -1) continue;
      const blob = blobCount++;
      blobRegions.push(new Set<number>());
      const stack = [i];
      lineBlob[i] = blob;
      while (stack.length > 0) {
        const curr = stack.pop()!;
        const cx = curr % width, cy = Math.floor(curr / width);
        const ns = [
          cy * width + (cx - 1 + width) % width,
          cy * width + (cx + 1) % width,
          ((cy - 1 + height) % height) * width + cx,
          ((cy + 1) % height) * width + cx,
        ];
        for (const n of ns) {
          if (labels[n] === -2 && lineBlob[n] === -1) {
            lineBlob[n] = blob;
            stack.push(n);
          } else if (labels[n] >= 0) {
            blobRegions[blob].add(labels[n]);
          }
        }
      }
    }

    // Step B: for each blob, all touching regions are mutually adjacent.
    for (let b = 0; b < blobCount; b++) {
      const regs = Array.from(blobRegions[b]);
      for (let a = 0; a < regs.length; a++)
        for (let bb = a + 1; bb < regs.length; bb++) {
          adj[regs[a]].add(regs[bb]);
          adj[regs[bb]].add(regs[a]);
        }
    }
    const order = Array.from({ length: regionCount }, (_, i) => i)
      .sort((a, b) => regionSizes[b] - regionSizes[a]);
    const colorIdx = new Int32Array(regionCount).fill(-1);
    for (const reg of order) {
      const used = new Set<number>();
      for (const nb of adj[reg]) if (colorIdx[nb] !== -1) used.add(colorIdx[nb]);
      let c = 0; while (used.has(c)) c++;
      colorIdx[reg] = c % 4;
    }

    // ── Rebalancing pass: even out colour distribution ─────────────────────
    // Greedy coloring piles small regions onto colour 0. Iteratively flip
    // regions from the most-used colour to the least-used where safe (no
    // neighbour already uses the target colour). Cap iterations to stay fast.
    const target = Math.ceil(regionCount / 4);
    for (let pass = 0; pass < 8; pass++) {
      const counts = [0, 0, 0, 0];
      for (let i = 0; i < regionCount; i++) counts[colorIdx[i]]++;
      const most = counts.indexOf(Math.max(...counts));
      const least = counts.indexOf(Math.min(...counts));
      if (most === least || counts[most] - counts[least] <= target * 0.3) break;
      // Flip smallest regions of 'most' colour that have no neighbour using 'least'
      const candidates = Array.from({ length: regionCount }, (_, i) => i)
        .filter(i => colorIdx[i] === most)
        .sort((a, b) => regionSizes[a] - regionSizes[b]); // smallest first
      let flipped = 0;
      for (const reg of candidates) {
        const neighbourUsesLeast = Array.from(adj[reg]).some(nb => colorIdx[nb] === least);
        if (!neighbourUsesLeast) { colorIdx[reg] = least; flipped++; }
        if (flipped >= Math.ceil((counts[most] - counts[least]) / 2)) break;
      }
      if (flipped === 0) break; // no more safe flips
    }

    const pal = (config.palette?.length === 4) ? config.palette
      : ['#e63946', '#457b9d', '#2d6a4f', '#e9c46a'];
    for (let i = 0; i < regionCount; i++) regionColors[i] = pal[colorIdx[i]];
  }

  // ── Step 3: parse hex → RGBA, write ImageData ────────────────────────────
  const parsed = regionColors.map(hex => {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
    const n = parseInt(c, 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  });

  const outImg = outputCtx.createImageData(width, height);
  const outData = outImg.data;
  for (let i = 0; i < labels.length; i++) {
    const lbl = labels[i];
    if (lbl >= 0) {
      const p = i * 4, col = parsed[lbl];
      outData[p] = col.r; outData[p + 1] = col.g; outData[p + 2] = col.b; outData[p + 3] = 255;
    }
  }
  outputCtx.putImageData(outImg, 0, 0);
}
