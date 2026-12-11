import { CROSS, kolamLoopSections, kolamLoopSvgPath, type KolamModel, type KolamPathSection, type KolamVertex } from "./engine";

export interface KolamOverpass {
  sectionIndex: number;
  x: number;
  y: number;
  length: number;
}

/**
 * Bain's mirror-curve rule: "\" is over on vertical cell sides (even X),
 * "/" on horizontal sides. Grid periods are even, so this survives torus wrapping.
 * Use original lattice coordinates for topology, rendered sections for placement.
 */
export function kolamOverpasses(
  loop: KolamVertex[],
  sections: KolamPathSection[],
  swapped = false,
): KolamOverpass[] {
  const result: KolamOverpass[] = [];
  for (let i = 0; i < sections.length; i++) {
    const q = loop[i];
    if (q.state !== CROSS) continue;
    const next = loop[i + 1];
    const backslash = (next.x - q.x) * (next.y - q.y) > 0;
    if (backslash !== ((Math.round(q.x) % 2 === 0) !== swapped)) continue;
    const section = sections[i];
    result.push({
      sectionIndex: i,
      x: section.midX,
      y: section.midY,
      length: section.length,
    });
  }
  return result;
}

export interface KolamWeaveFragment {
  path: Path2D;
  d: string;
  sectionIndex: number;
  widthPx: number;
  color: string;
  drawSection: boolean;
}

/** Join compatible paint fragments, preserving actual dash gaps. */
function strokeKolamRuns(
  ctx: CanvasRenderingContext2D,
  fragments: KolamWeaveFragment[],
  unit: number,
  outlinePx: number,
  outlineColor?: string,
) {
  let run = "";
  let prior: KolamWeaveFragment | undefined;
  const flush = () => {
    if (!prior || !run) return;
    ctx.strokeStyle = outlineColor ?? prior.color;
    ctx.lineWidth = (Math.max(0.07, prior.widthPx) + outlinePx * 2) / unit;
    ctx.stroke(new Path2D(run));
  };
  for (const fragment of fragments) {
    if (!fragment.drawSection) {
      flush();
      prior = undefined;
      run = "";
      continue;
    }
    if (prior && prior.widthPx === fragment.widthPx &&
        (outlineColor !== undefined || prior.color === fragment.color)) {
      run += fragment.d.slice(fragment.d.search(/[LC]/));
    } else {
      flush();
      run = fragment.d;
    }
    prior = fragment;
  }
  flush();
}

/** Continuous strand edges, painted before the colored cores, not crossing patches. */
export function drawKolamOutline(
  ctx: CanvasRenderingContext2D,
  fragments: KolamWeaveFragment[],
  unit: number,
  outlinePx: number,
  outlineColor: string,
) {
  if (outlinePx <= 0) return;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.setLineDash([]);
  strokeKolamRuns(ctx, fragments, unit, outlinePx, outlineColor);
  ctx.restore();
}

/** Replay the already-styled upper strand; never advance colors or dash clocks. */
export function drawKolamOverpasses(
  ctx: CanvasRenderingContext2D,
  bridges: KolamOverpass[],
  fragments: KolamWeaveFragment[],
  unit: number,
  outlinePx: number,
  outlineColor: string,
  maxWidthPx: number,
  textureStrength = 0,
) {
  const bySection = new Map<number, KolamWeaveFragment[]>();
  for (const fragment of fragments) {
    const group = bySection.get(fragment.sectionIndex) ?? [];
    group.push(fragment);
    bySection.set(fragment.sectionIndex, group);
  }
  ctx.save();
  // Crossings are opaque occlusions, not another application of the blend effect.
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";
  ctx.setLineDash([]);
  for (const bridge of bridges) {
    const group = bySection.get(bridge.sectionIndex);
    if (!group?.length) continue;
    ctx.save();
    ctx.beginPath();
    const radius = Math.min(bridge.length * 0.48, maxWidthPx * 0.85 + outlinePx * 2 + 2) / unit;
    ctx.arc(bridge.x, bridge.y, radius, 0, Math.PI * 2);
    ctx.clip();
    // All outlines before any colored cores: neighboring tiny fragments cannot
    // paint their dark edges over the preceding fragment's color.
    if (outlinePx > 0) strokeKolamRuns(ctx, group, unit, outlinePx, outlineColor);
    strokeKolamRuns(ctx, group, unit, 0);
    if (textureStrength > 0) {
      ctx.globalAlpha = Math.min(0.7, textureStrength / 100 * 0.7);
      ctx.setLineDash([0.5 / unit, 1.2 / unit]);
      for (const fragment of group) {
        if (!fragment.drawSection) continue;
        ctx.strokeStyle = fragment.color;
        ctx.lineWidth = Math.max(0.4, fragment.widthPx * 0.62) / unit;
        ctx.stroke(fragment.path);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Basic geometry SVG export/thumbnail, independent of the canvas painting pipeline. */
export function kolamWeaveSvg(
  model: KolamModel,
  roundness: number,
  width: number,
  outline: number,
  outlineColor: string,
  swapped: boolean,
  prefix: string,
) {
  const paths = model.loops.map((loop) =>
    `<path d="${kolamLoopSvgPath(loop, roundness, model.grid.boundary === "toroidal", model.grid.W, model.grid.H)}"/>`,
  ).join("");
  const base = `<g fill="none" stroke-linejoin="round" stroke-linecap="round"><g data-kolam-outline="continuous" stroke="${outlineColor}" stroke-width="${width + outline * 2}">${paths}</g><g stroke="#172033" stroke-width="${width}">${paths}</g></g>`;
  return base + model.loops.map((loop, loopIndex) => {
    const sections = kolamLoopSections(loop, roundness, model.grid.boundary === "toroidal", model.grid.W, model.grid.H);
    return kolamOverpasses(loop, sections, swapped).map((bridge) => {
      const id = `${prefix}-${loopIndex}-${bridge.sectionIndex}`;
      const radius = Math.min(bridge.length * 0.48, width * 0.85 + outline * 2 + 0.025);
      return `<g><defs><clipPath id="${id}"><circle cx="${bridge.x}" cy="${bridge.y}" r="${radius}"/></clipPath></defs><g clip-path="url(#${id})" fill="none" stroke-linecap="butt"><path d="${sections[bridge.sectionIndex].d}" stroke="${outlineColor}" stroke-width="${width + outline * 2}"/><path d="${sections[bridge.sectionIndex].d}" stroke="#172033" stroke-width="${width}"/></g></g>`;
    }).join("");
  }).join("");
}
