import { normalizeExportColor } from '../heisenberg-export';
import { defaultDrawingSettings, type DrawingDocument, type DrawingPoint, type DrawingSettings, type RecordedStroke } from './types';

const MAX_POINTS = 250_000;
const MAX_FILE_BYTES = 40_000_000;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const pointCount = (doc: DrawingDocument) => doc.strokes.reduce((n, s) =>
  n + Math.max(s.points.length, s.masterPoints?.length ?? 0), 0);

/** Conservatively bounded history; immutable points can be shared between entries. */
export class DocumentHistory<T> {
  private entries: { value: T; bytes: number }[];
  private cursor = 0;
  constructor(initial: T, private budget = 64_000_000, private maxEntries = 300) {
    this.entries = [{ value: initial, bytes: this.measure(initial) }];
  }
  private measure(v: T) { return JSON.stringify(v).length * 2; }
  get value() { return this.entries[this.cursor].value; }
  get canUndo() { return this.cursor > 0; }
  get canRedo() { return this.cursor < this.entries.length - 1; }
  commit(value: T) {
    const bytes = this.measure(value);
    if (bytes > this.budget) throw new Error('This document exceeds the history memory budget. Save it before continuing.');
    this.entries = this.entries.slice(0, this.cursor + 1);
    this.entries.push({ value, bytes });
    let total = this.entries.reduce((n, e) => n + e.bytes, 0);
    while (this.entries.length > 1 && (this.entries.length > this.maxEntries || total > this.budget)) {
      total -= this.entries.shift()!.bytes;
    }
    this.cursor = this.entries.length - 1;
  }
  undo() { if (!this.canUndo) return false; this.cursor--; return true; }
  redo() { if (!this.canRedo) return false; this.cursor++; return true; }
}

export function parseDrawingDocument(text: string): DrawingDocument {
  if (text.length > MAX_FILE_BYTES) throw new Error('Drawing file exceeds 40 MB; the current drawing was kept.');
  const doc = JSON.parse(text);
  if (doc?.format !== 'awl-drawing' || doc.version !== 1) throw new Error('Expected an AWL drawing document, version 1.');
  if (![doc.width, doc.height].every(n => finite(n) && n > 0 && n <= 100_000) ||
    !finite(doc.seed) || !Array.isArray(doc.strokes) || doc.strokes.length > 50_000)
    throw new Error('Invalid drawing dimensions, seed, or stroke collection.');
  const ids = new Set<string>();
  let count = 0;
  for (const stroke of doc.strokes) {
    if (!stroke || typeof stroke.id !== 'string' || stroke.id.length > 150 || ids.has(stroke.id) ||
      typeof stroke.source !== 'string' || stroke.source.length > 100 ||
      !finite(stroke.width) || stroke.width <= 0 || stroke.width > 100_000 ||
      !finite(stroke.opacity) || stroke.opacity < 0 || stroke.opacity > 1 ||
      !finite(stroke.seed) || !Array.isArray(stroke.points) || stroke.points.length < 2 ||
      (stroke.masterPoints !== undefined &&
        (!Array.isArray(stroke.masterPoints) || stroke.masterPoints.length < stroke.points.length ||
          stroke.masterPoints.length > MAX_POINTS)) ||
      (stroke.closed !== undefined && typeof stroke.closed !== 'boolean') ||
      (stroke.blendMode !== undefined && !BLENDS.has(stroke.blendMode)))
      throw new Error('A recorded stroke has invalid metadata.');
    ids.add(stroke.id);
    stroke.color = normalizeExportColor(stroke.color);
    for (const p of [...stroke.points, ...(stroke.masterPoints ?? [])]) {
      if (!p || ![p.x, p.y].every(n => finite(n) && Math.abs(n) < 1e9) ||
        ['time', 'speed', 'width'].some(k => p[k] !== undefined && (!finite(p[k]) || p[k] < 0)))
        throw new Error('A recorded path contains invalid coordinates or motion data.');
      if (p.color !== undefined) p.color = normalizeExportColor(p.color);
      if (p.opacity !== undefined && (!finite(p.opacity) || p.opacity < 0 || p.opacity > 1)) throw new Error('Invalid recorded sample opacity.');
    }
    count += Math.max(stroke.points.length, stroke.masterPoints?.length ?? 0);
    if (count > MAX_POINTS) throw new Error('Drawing exceeds the retained-source limit of 250,000 points. No paths were discarded.');
  }
  return { format: 'awl-drawing', version: 1, width: doc.width, height: doc.height,
    seed: doc.seed, strokes: doc.strokes,
    ...(typeof doc.rasterNotice === 'string' ? { rasterNotice: doc.rasterNotice.slice(0, 1000) } : {}) };
}

const BLENDS = new Set(['source-over', 'source-in', 'source-out', 'source-atop', 'destination-over',
  'destination-in', 'destination-out', 'destination-atop', 'lighter', 'copy', 'xor', 'multiply',
  'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light',
  'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'invert']);

export function validateDrawingSettings(value: unknown): DrawingSettings {
  const v = value as DrawingSettings;
  if (!v || !['lines', 'ribbons'].includes(v.interpretation) ||
      !finite(v.tolerance) || v.tolerance < 0 || v.tolerance > 100 ||
      !finite(v.minimumFeature) || v.minimumFeature < 0 || v.minimumFeature > 10_000 ||
      typeof v.removeTinyLoops !== 'boolean' ||
      (v.sealNearbyEndpoints !== undefined && typeof v.sealNearbyEndpoints !== 'boolean') ||
      (v.endpointJoinPercent !== undefined &&
        (!finite(v.endpointJoinPercent) || v.endpointJoinPercent < 0 || v.endpointJoinPercent > 5)) ||
      !v.ribbon) throw new Error('Invalid drawing preparation settings.');
  const r = v.ribbon;
  if (!['constant', 'velocity', 'curvature'].includes(r.widthMode) ||
      !['regular', 'golden'].includes(r.spacingMode) || !['butt', 'square'].includes(r.cap) ||
      typeof r.reverse !== 'boolean' || typeof r.taperTips !== 'boolean' ||
      ![r.width, r.minWidth, r.maxWidth, r.spacing, r.minGap, r.maxGap].every(n => finite(n) && n > 0 && n <= 10_000) ||
      r.minWidth > r.maxWidth || r.minGap > r.maxGap ||
      !finite(r.smoothing) || r.smoothing < 0 || r.smoothing > 1 ||
      !finite(r.goldenSpread) || !Number.isInteger(r.goldenSpread) || r.goldenSpread < 0 || r.goldenSpread > 10 ||
      !finite(r.seed)) throw new Error('Invalid ribbon widths, spacing, or response settings.');
  return {
    ...v,
    sealNearbyEndpoints: v.sealNearbyEndpoints ?? true,
    endpointJoinPercent: v.endpointJoinPercent ?? defaultDrawingSettings.endpointJoinPercent,
    ribbon: { ...r },
  };
}

export function freshDrawingSettings(): DrawingSettings {
  return { ...defaultDrawingSettings, ribbon: { ...defaultDrawingSettings.ribbon } };
}

type StrokeInput = Omit<RecordedStroke, 'id' | 'seed'> & { id?: string; seed?: number };
export class DrawingRecorder {
  private history: DocumentHistory<DrawingDocument>;
  private active = new Map<string, RecordedStroke>();
  private listeners = new Set<() => void>();
  private sequence = 0;
  private points = 0;
  revision = 0;
  status = 'Recording structural paths; painted pixels and older raster-only marks are not vector geometry.';
  constructor(width = 600, height = 600) {
    this.history = new DocumentHistory({ format: 'awl-drawing', version: 1, width, height, seed: 12345, strokes: [] });
  }
  get document(): DrawingDocument {
    return { ...this.history.value, strokes: [...this.history.value.strokes,
      ...[...this.active.values()].map(s => ({ ...s, points: s.points.slice() }))] };
  }
  get canUndo() { return !!this.active.size || this.history.canUndo; }
  get canRedo() { return !this.active.size && this.history.canRedo; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit() { this.revision++; this.listeners.forEach(l => l()); }
  private guard(extra: number) {
    if (this.points + extra > MAX_POINTS) {
      this.status = 'Recording limit reached (250,000 source points). Pause drawing and save the master; no existing source detail was removed.';
      this.emit(); throw new Error(this.status);
    }
  }
  recordStroke(input: StrokeInput) {
    this.finishStroke();
    this.guard(Math.max(input.points.length, input.masterPoints?.length ?? 0));
    const stroke = { ...input, id: `stroke-${++this.sequence}`, seed: input.seed ?? this.sequence,
      color: normalizeExportColor(input.color), points: input.points.map(p => ({ ...p })),
      ...(input.masterPoints ? { masterPoints: input.masterPoints.map(p => ({ ...p })) } : {}) };
    const next = { ...this.history.value, strokes: [...this.history.value.strokes, stroke] };
    // Validate before accepting arbitrary generated or restored geometry.
    parseDrawingDocument(JSON.stringify(next));
    this.history.commit(next);
    this.points += Math.max(stroke.points.length, stroke.masterPoints?.length ?? 0);
    this.emit();
  }
  /** Whole generated drawings are accepted atomically, never partial recursion. */
  replaceStrokes(inputs: StrokeInput[]) {
    let sequence = this.sequence;
    const strokes = inputs.map(s => ({ ...s, id: `stroke-${++sequence}`, seed: s.seed ?? sequence,
      points: s.points.map(p => ({ ...p })),
      ...(s.masterPoints ? { masterPoints: s.masterPoints.map(p => ({ ...p })) } : {}) }));
    const next = parseDrawingDocument(JSON.stringify({ ...this.history.value, strokes }));
    this.history.commit(next);
    this.active.clear(); this.sequence = sequence; this.points = pointCount(next); this.emit();
  }
  recordLine(source: string, a: DrawingPoint, b: DrawingPoint, style: {
    color: string; width: number; opacity: number; speed?: number; blendMode?: GlobalCompositeOperation | 'invert';
  }) {
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) return;
    if (![a.x, a.y, b.x, b.y, style.width, style.opacity].every(finite)) throw new Error('Cannot record a non-finite drawing segment.');
    const color = normalizeExportColor(style.color);
    let stroke = this.active.get(source);
    const previous = stroke?.points[stroke.points.length - 1];
    if (previous) {
      const { width, height } = this.history.value;
      const sx = Math.round((previous.x - a.x) / width) * width;
      const sy = Math.round((previous.y - a.y) / height) * height;
      if (Math.hypot(previous.x - a.x - sx, previous.y - a.y - sy) < 1e-5) {
        a = { ...a, x: a.x + sx, y: a.y + sy };
        b = { ...b, x: b.x + sx, y: b.y + sy };
      }
    }
    if (!stroke || !previous || Math.hypot(previous.x - a.x, previous.y - a.y) > 1e-5 ||
      stroke.blendMode !== style.blendMode) {
      this.finishStroke(source);
      this.guard(2);
      stroke = { id: `stroke-${++this.sequence}`, source, color, width: Math.max(.001, style.width),
        opacity: Math.max(0, Math.min(1, style.opacity)), blendMode: style.blendMode,
        seed: this.sequence, points: [{ ...a, color, opacity: style.opacity, width: style.width,
          ...(style.speed !== undefined ? { speed: style.speed } : {}) }] };
      this.active.set(source, stroke); this.points++;
    } else this.guard(1);
    // Replace, never mutate: older snapshots may share this endpoint object.
    stroke.points[stroke.points.length - 1] = { ...stroke.points.at(-1)!, color, width: style.width, opacity: style.opacity };
    stroke.points.push({ ...b, color, width: style.width, opacity: style.opacity, ...(style.speed !== undefined ? { speed: style.speed } : {}) });
    this.points++; this.emit();
  }
  finishStroke(source?: string) {
    const keys = source === undefined ? [...this.active.keys()] : [source];
    const strokes = keys.flatMap(key => this.active.has(key) ? [this.active.get(key)!] : []);
    if (!strokes.length) return;
    const next = { ...this.history.value, strokes: [...this.history.value.strokes,
      ...strokes.map(s => ({ ...s, points: s.points.slice() }))] };
    this.history.commit(next);
    keys.forEach(key => this.active.delete(key)); this.emit();
  }
  setFrame(width: number, height: number, placement: 'center' | 'keep') {
    this.finishStroke();
    if (![width, height].every(n => finite(n) && n > 0 && n <= 100_000)) throw new Error('Invalid drawing frame.');
    const old = this.history.value, dx = placement === 'center' ? (width - old.width) / 2 : 0;
    const dy = placement === 'center' ? (height - old.height) / 2 : 0;
    this.history.commit({ ...old, width, height, strokes: old.strokes.map(s => ({ ...s,
      points: s.points.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })),
      ...(s.masterPoints ? { masterPoints: s.masterPoints.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) } : {}),
    })) }); this.emit();
  }
  clear() { this.active.clear(); this.history.commit({ ...this.history.value, strokes: [] }); this.points = 0; this.emit(); }
  markRaster(message: string) {
    this.finishStroke();
    this.history.commit({ ...this.history.value, rasterNotice: message.slice(0, 1000) }); this.emit();
  }
  undo() { this.finishStroke(); const ok = this.history.undo(); this.points = pointCount(this.history.value); this.emit(); return ok; }
  redo() { const ok = this.history.redo(); this.points = pointCount(this.history.value); this.emit(); return ok; }
  load(doc: DrawingDocument) {
    const validated = parseDrawingDocument(JSON.stringify(doc));
    this.finishStroke(); this.history.commit(validated); this.active.clear();
    this.points = pointCount(validated);
    this.sequence = validated.strokes.reduce((n, s) => Math.max(n, Number(s.id.split('-').pop()) || 0), this.sequence);
    this.status = 'Restored retained source paths. Raster-only effects are separate.'; this.emit();
  }
  exportText() { this.finishStroke(); return JSON.stringify(this.history.value); }
}
