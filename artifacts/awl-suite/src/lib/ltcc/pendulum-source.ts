import type { DrawingDocument, DrawingSettings } from '../conway-way/drawing/types';
import { resolveSimplificationTolerance } from './drawing-simplification';

export const PENDULUM_SOURCE_SESSION_KEY = 'awl-ltcc-pendulum-source-v1';
export const PENDULUM_FRAME_SESSION_KEY = 'awl-ltcc-pendulum-frame-v1';

export type PendulumFrame = { width: number; height: number };

export type PendulumSourceHandoff = {
  format: 'awl-ltcc-pendulum-source';
  version: 1;
  document: DrawingDocument;
  settings: DrawingSettings;
  reduction: number;
};

export function clampPendulumReduction(value: number): number {
  return Math.max(0, Math.min(1000, Number.isFinite(value) ? value : 0));
}

export function pendulumReductionFromTolerance(tolerance: number): number {
  return clampPendulumReduction(tolerance / 20 * 1000);
}

/** The shared slider's normalized 0–20 setting, not its final pixel tolerance. */
export function pendulumToleranceFromReduction(reduction: number): number {
  return 20 * clampPendulumReduction(reduction) / 1000;
}

export function pendulumPixelToleranceFromReduction(reduction: number): number {
  return resolveSimplificationTolerance(pendulumToleranceFromReduction(reduction));
}

export function pendulumDetailFromReduction(reduction: number): number {
  return 100 - clampPendulumReduction(reduction) / 10;
}

export function pendulumReductionFromDetail(detail: number): number {
  const boundedDetail = Math.max(0, Math.min(100, Number.isFinite(detail) ? detail : 100));
  return clampPendulumReduction((100 - boundedDetail) * 10);
}

export function parsePendulumFrame(value: unknown): PendulumFrame | null {
  if (!value || typeof value !== 'object') return null;
  const frame = value as Record<string, unknown>;
  if (typeof frame.width !== 'number' || typeof frame.height !== 'number' ||
      !Number.isFinite(frame.width) || !Number.isFinite(frame.height) ||
      frame.width <= 0 || frame.height <= 0 || frame.width > 100_000 || frame.height > 100_000) return null;
  return { width: frame.width, height: frame.height };
}

export function parsePendulumSourceHandoff(value: unknown): PendulumSourceHandoff {
  if (!value || typeof value !== 'object') throw new Error('The retained Chaotic Pendulums source is missing.');
  const handoff = value as Record<string, unknown>;
  if (handoff.format !== 'awl-ltcc-pendulum-source' || handoff.version !== 1 ||
      !handoff.document || typeof handoff.document !== 'object' ||
      !handoff.settings || typeof handoff.settings !== 'object' ||
      typeof handoff.reduction !== 'number' || !Number.isFinite(handoff.reduction)) {
    throw new Error('The retained Chaotic Pendulums source has an unsupported format.');
  }
  return {
    format: 'awl-ltcc-pendulum-source',
    version: 1,
    document: handoff.document as DrawingDocument,
    settings: handoff.settings as DrawingSettings,
    reduction: clampPendulumReduction(handoff.reduction),
  };
}
