import { contourLevels } from "../field-playground/field-lines";
import { aspectScale, samplePotential, type FieldAspect, type FieldBoundary, type FieldSource } from "../field-playground/field-model";
import { composeWaveField, sampleWaveBasisAt } from "./wave-field";
import { sampleQuadraticSmoothMinDistance, sampleSoftMinDistance, softMinContourLevels } from "./soft-min";
import { fitContourSegmentsToArcSpline } from "./arc-spline";
import { fitCleanContours } from "./clean-biarc";
import { buildTriangleArcGuides } from "./triangle-arc-guides";
import type { TriangleArcGuide } from "./triangle-arc-guides";

type Settings = {
  sources: FieldSource[];
  boundary: FieldBoundary;
  aspect: FieldAspect;
  model: "potential" | "waves" | "soft-min";
  waveView: "instantaneous" | "amplitude";
  waveLength: number;
  wavePhase: number;
  falloff: number;
  sensitivity: number;
  universalStrength: number;
  count: number;
  steps: number;
  cluster: boolean;
  clusterDistance: number;
  preserveStrength: boolean;
  softMinBlendRadius: number;
  softMinSpacing: number;
  softMinArcFit: boolean;
  softMinQuadratic: boolean;
  softMinThirdArc: boolean;
  softMinFourthArc: boolean;
  arcSimplification: number;
  arcMinimumRadius: number;
  triangleArcMaximumRadiusScale: number;
  triangleGuides?: TriangleArcGuide[];
};

type Request = { revision: number; settings: Settings };
type WaveFrameRequest = { type: "wave-frame"; revision: number; frameId: number; phase: number };
type CancelRequest = { type: "cancel"; revision: number };
type WorkerRequest = Request | WaveFrameRequest | CancelRequest;
type WaveCache = {
  revision: number;
  real: Float32Array;
  imaginary: Float32Array;
  steps: number;
  requestedSteps: number;
  count: number;
  sensitivity: number;
  sourceCount: number;
  fieldSourceCount: number;
};
const cancelled = new Set<number>();
const active = new Set<number>();
let waveCache: WaveCache | null = null;

function clusteredSources(sources: FieldSource[], enabled: boolean, distance: number, preserveStrength: boolean) {
  if (!enabled || sources.length < 2 || distance <= 0) return sources.map(source => ({ ...source }));
  const ordered = sources.slice().sort((a, b) => a.id - b.id);
  const assigned = new Set<number>();
  const buckets = new Map<string, FieldSource[]>();
  const key = (x: number, y: number) => `${x},${y}`;
  for (const source of ordered) {
    const bx = Math.floor(source.x / distance), by = Math.floor(source.y / distance);
    const cell = key(bx, by);
    const bucket = buckets.get(cell) ?? [];
    bucket.push(source);
    buckets.set(cell, bucket);
  }
  const result: FieldSource[] = [];
  for (const seed of ordered) {
    if (assigned.has(seed.id)) continue;
    const bx = Math.floor(seed.x / distance), by = Math.floor(seed.y / distance);
    const group: FieldSource[] = [];
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      for (const candidate of buckets.get(key(bx + ox, by + oy)) ?? []) {
        if (!assigned.has(candidate.id) && Math.hypot(candidate.x - seed.x, candidate.y - seed.y) <= distance) {
          group.push(candidate);
        }
      }
    }
    group.sort((a, b) => a.id - b.id);
    group.forEach(candidate => assigned.add(candidate.id));
    const weight = group.reduce((sum, source) => sum + Math.max(0.01, Math.abs(source.strength)), 0);
    const x = group.reduce((sum, source) => sum + source.x * Math.max(0.01, Math.abs(source.strength)), 0) / weight;
    const y = group.reduce((sum, source) => sum + source.y * Math.max(0.01, Math.abs(source.strength)), 0) / weight;
    const positive = group.filter(source => source.strength >= 0);
    const negative = group.filter(source => source.strength < 0);
    const net = group.reduce((sum, source) => sum + source.strength, 0);
    const kindGroup = Math.abs(net) > 0.015 ? (net >= 0 ? positive : negative) : group;
    if (!kindGroup.length) continue;
    const strength = preserveStrength ? net : net < 0 ? -0.65 : 0.65;
    if (Math.abs(strength) < 0.015) continue;
    result.push({
      ...seed,
      x,
      y,
      strength,
      radius: kindGroup.reduce((sum, source) => sum + source.radius, 0) / kindGroup.length,
    });
  }
  return result;
}

function fieldValue(x: number, y: number, sources: FieldSource[], settings: Settings) {
  return samplePotential(x, y, sources, settings.boundary, settings.aspect, settings.sensitivity, sources.length);
}

async function makeSegments(
  values: Float32Array,
  steps: number,
  count: number,
  sensitivity: number,
  revision: number,
  reportProgress = true,
  fixedSpacing?: number,
) {
  const levels = fixedSpacing === undefined
    ? contourLevels(values, count, sensitivity)
    : softMinContourLevels(values, fixedSpacing);
  const segments: number[] = [];
  const corners = new Float64Array(4);
  const hits = new Float64Array(8);
  const stride = steps + 1;
  for (let y = 0; y < steps; y++) {
    if (cancelled.has(revision)) return null;
    for (let x = 0; x < steps; x++) {
      const i = y * stride + x;
      corners[0] = values[i];
      corners[1] = values[i + 1];
      corners[2] = values[i + stride + 1];
      corners[3] = values[i + stride];
      const low = Math.min(corners[0], corners[1], corners[2], corners[3]);
      const high = Math.max(corners[0], corners[1], corners[2], corners[3]);
      let left = 0, right = levels.length;
      while (left < right) {
        const mid = (left + right) >>> 1;
        if (levels[mid] <= low) left = mid + 1;
        else right = mid;
      }
      for (let li = left; li < levels.length && levels[li] <= high; li++) {
        const level = levels[li];
        let n = 0;
        for (let edge = 0; edge < 4; edge++) {
          const a = corners[edge], b = corners[(edge + 1) % 4];
          if ((a < level && b >= level) || (b < level && a >= level)) {
            const t = (level - a) / (b - a);
            hits[n++] = (x + (edge === 0 ? t : edge === 1 ? 1 : edge === 2 ? 1 - t : 0)) / steps;
            hits[n++] = (y + (edge === 0 ? 0 : edge === 1 ? t : edge === 2 ? 1 : 1 - t)) / steps;
          }
        }
        for (let j = 0; j + 3 < n; j += 4) {
          segments.push(hits[j], hits[j + 1], hits[j + 2], hits[j + 3], li / Math.max(1, levels.length - 1));
        }
      }
    }
    if (reportProgress && y % 8 === 0) {
      self.postMessage({ type: "progress", revision, progress: .82 + y / Math.max(1, steps) * .18 });
      await new Promise(resolve => setTimeout(resolve, 0));
    } else if (!reportProgress && y % 12 === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  return { levels, segments: new Float32Array(segments) };
}

async function calculate(request: Request) {
  const { revision, settings } = request;
  active.add(revision);
  waveCache = null;
  try {
  const scaledSources = settings.sources.map(source => ({
    ...source,
    strength: source.strength * settings.universalStrength / 100,
  }));
  const softMinSources = settings.model === "soft-min"
    ? settings.sources.map(source => ({ ...source, strength: 1 }))
    : scaledSources;
  const sources = clusteredSources(
    softMinSources,
    settings.cluster,
    settings.clusterDistance,
    settings.model === "soft-min" ? false : settings.preserveStrength,
  );
  // Adapt preview resolution before discarding any geometry. Even dense source
  // sets are fully included; only the field sampling grid becomes coarser.
  const requestedSteps = settings.model === "soft-min" ? 900 : Math.round(settings.steps);
  const maxSteps = settings.model === "soft-min" ? 1000 : 280;
  const workBudget = settings.model === "soft-min" ? 24_000_000 : 5_000_000;
  const workloadSteps = Math.floor(Math.sqrt(workBudget / Math.max(1, sources.length)));
  const steps = Math.max(24, Math.min(maxSteps, requestedSteps, workloadSteps));
  const values = new Float32Array((steps + 1) * (steps + 1));
  const real = settings.model === "waves" ? new Float32Array(values.length) : null;
  const imaginary = settings.model === "waves" ? new Float32Array(values.length) : null;
  for (let y = 0; y <= steps; y++) {
    if (cancelled.has(revision)) return;
    for (let x = 0; x <= steps; x++) {
      const index = y * (steps + 1) + x;
      if (settings.model === "soft-min") {
        const softMinSettings = {
          blendRadius: settings.softMinBlendRadius,
          boundary: settings.boundary,
          aspect: settings.aspect,
        };
        values[index] = settings.softMinQuadratic
          ? sampleQuadraticSmoothMinDistance(x / steps, y / steps, sources, softMinSettings)
          : sampleSoftMinDistance(x / steps, y / steps, sources, softMinSettings);
      } else if (real && imaginary) {
        const basis = sampleWaveBasisAt(
          x / steps, y / steps, sources, settings.boundary, settings.aspect, settings.waveLength, settings.falloff,
        );
        real[index] = basis[0];
        imaginary[index] = basis[1];
      } else {
        values[index] = fieldValue(x / steps, y / steps, sources, settings);
      }
    }
    if (y % 6 === 0) {
      self.postMessage({ type: "progress", revision, progress: y / (steps + 1) * 0.78 });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  if (cancelled.has(revision)) return;
  if (real && imaginary) {
    const composed = composeWaveField(real, imaginary, settings.wavePhase, settings.waveView);
    values.set(composed);
    waveCache = {
      revision,
      real,
      imaginary,
      steps,
      requestedSteps: settings.steps,
      count: Math.max(2, Math.min(444, settings.count)),
      sensitivity: settings.sensitivity,
      sourceCount: settings.sources.length,
      fieldSourceCount: sources.length,
    };
  }
  const output = await makeSegments(
    values,
    steps,
    Math.max(2, Math.min(444, settings.count)),
    settings.sensitivity,
    revision,
    true,
    settings.model === "soft-min" ? settings.softMinSpacing : undefined,
  );
  if (!output || cancelled.has(revision)) return;
  const { levels, segments } = output;
  const cleanFit = settings.model === "soft-min" && settings.softMinThirdArc
    ? fitCleanContours(segments, levels.length, settings.aspect, settings.boundary === "toroidal", {
      tolerance: settings.arcSimplification, minimumRadius: settings.arcMinimumRadius,
    }) : undefined;
  const triangleGuides = settings.model === "soft-min" && settings.softMinFourthArc
    ? settings.triangleGuides?.length
      ? settings.triangleGuides
      : buildTriangleArcGuides(
      sources.map(source => ({ x: source.x * aspectScale(settings.aspect) * 700, y: source.y * 700 })),
      settings.boundary === "toroidal",
      aspectScale(settings.aspect) * 700,
      700,
    )
    : undefined;
  const triangleFit = triangleGuides
    ? fitCleanContours(segments, levels.length, settings.aspect, settings.boundary === "toroidal", {
      tolerance: settings.arcSimplification,
      minimumRadius: settings.arcMinimumRadius,
      triangleGuides,
      maximumRadiusScale: settings.triangleArcMaximumRadiusScale,
    })
    : undefined;
  const selectedFit = triangleFit ?? cleanFit;
  const arcCommands = selectedFit?.commands ?? (settings.model === "soft-min" && settings.softMinArcFit
    ? fitContourSegmentsToArcSpline(segments, levels.length, settings.aspect, settings.boundary === "toroidal")
    : undefined);
  const transferables: Transferable[] = [values.buffer as ArrayBuffer, segments.buffer as ArrayBuffer];
  if (arcCommands) transferables.push(arcCommands.buffer as ArrayBuffer);
  self.postMessage({
    type: "result", revision, model: settings.model, phase: settings.wavePhase, values, levels, segments, arcCommands,
    steps, requestedSteps, sourceCount: settings.sources.length, fieldSourceCount: sources.length,
    cleanFitStats: selectedFit ? {
      fittedPaths: selectedFit.fittedPaths, omittedPaths: selectedFit.omittedPaths,
      arcCount: selectedFit.arcCount, unfitPaths: selectedFit.unfitPaths,
      conflictPaths: selectedFit.conflictPaths, triangleGuideCount: selectedFit.triangleGuideCount,
    } : undefined,
  }, { transfer: transferables });
  } finally {
    cancelled.delete(revision);
    active.delete(revision);
  }
}

async function calculateWaveFrame(request: WaveFrameRequest) {
  const cache = waveCache;
  if (!cache || cache.revision !== request.revision) return;
  active.add(request.revision);
  try {
    const values = composeWaveField(cache.real, cache.imaginary, request.phase, "instantaneous");
    const output = await makeSegments(values, cache.steps, cache.count, cache.sensitivity, request.revision, false);
    if (!output || cancelled.has(request.revision) || waveCache?.revision !== request.revision) return;
    const { levels, segments } = output;
    self.postMessage({
      type: "wave-frame",
      revision: request.revision,
      frameId: request.frameId,
      phase: request.phase,
      values,
      levels,
      segments,
      steps: cache.steps,
      requestedSteps: cache.requestedSteps,
      sourceCount: cache.sourceCount,
      fieldSourceCount: cache.fieldSourceCount,
    }, { transfer: [values.buffer as ArrayBuffer, segments.buffer as ArrayBuffer] });
  } finally {
    cancelled.delete(request.revision);
    active.delete(request.revision);
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;
  if ("type" in data) {
    if (data.type === "cancel") {
      if (active.has(data.revision)) cancelled.add(data.revision);
      if (waveCache?.revision === data.revision) waveCache = null;
      return;
    }
    void calculateWaveFrame(data).catch(error => {
      self.postMessage({ type: "error", revision: data.revision, message: error instanceof Error ? error.message : String(error) });
    });
  } else {
    void calculate(data).catch(error => {
      self.postMessage({ type: "error", revision: data.revision, message: error instanceof Error ? error.message : String(error) });
    });
  }
};
