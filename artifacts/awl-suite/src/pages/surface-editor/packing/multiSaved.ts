import { Quaternion, Vector3 } from 'three';
import type { StagedPolyhedron } from '../objectSelection';
import type { PackingBond, Pose } from './geometry';
import type { PackingStats } from './search';
import type { MixedPackingSnapshot } from './multiSearch';
import type { ShapeStretch } from './multiGeometry';
import { MAX_PACKING_BODIES } from './limits';

const STORAGE_KEY = 'surface-studio-saved-mixed-packings-v1';
const MAX_SAVED = 30;

export interface SavedMixedPacking {
  id: string;
  name: string;
  createdAt: number;
  selection: StagedPolyhedron[];
  stretch: ShapeStretch;
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent: number;
  requireFullFaces: boolean;
  bodyRecipes: string[];
  snapshot: {
    poses: Array<{
      position: [number, number, number];
      rotation: [number, number, number, number];
    }>;
      bodyScales: number[];
      stretch: ShapeStretch;
    bonds: PackingBond[];
    stats: PackingStats;
    viewRadius: number;
  };
}

function isFiniteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length
    && value.every(item => typeof item === 'number' && Number.isFinite(item));
}

function isSavedMixedPacking(value: unknown): value is SavedMixedPacking {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<SavedMixedPacking>;
  const snapshot = item.snapshot;
  if (
    typeof item.id !== 'string' || typeof item.name !== 'string'
    || typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)
    || !Array.isArray(item.selection) || !item.selection.length
    || item.selection.some(entry => !entry || typeof entry.recipe !== 'string'
      || typeof entry.label !== 'string' || !Number.isInteger(entry.count) || entry.count < 1 || entry.count > 200)
    || !item.stretch
    || ![item.stretch.x, item.stretch.y, item.stretch.z].every(value => typeof value === 'number' && Number.isFinite(value))
    || (item.scaffold !== 'cubic' && item.scaffold !== 'fcc')
    || typeof item.magnetism !== 'boolean'
    || typeof item.signedPenetrationPercent !== 'number' || !Number.isFinite(item.signedPenetrationPercent)
    || item.signedPenetrationPercent < -400 || item.signedPenetrationPercent > 100
    || typeof item.requireFullFaces !== 'boolean'
    || !Array.isArray(item.bodyRecipes) || item.bodyRecipes.some(recipe => typeof recipe !== 'string') || !snapshot
    || !Array.isArray(snapshot.poses) || snapshot.poses.length < 2 || snapshot.poses.length > MAX_PACKING_BODIES
    || snapshot.poses.length !== item.bodyRecipes.length
    || !Array.isArray(snapshot.bodyScales) || snapshot.bodyScales.length !== snapshot.poses.length
    || !snapshot.bodyScales.every(scale => typeof scale === 'number' && Number.isFinite(scale) && scale > 0)
    || !snapshot.stretch
    || ![snapshot.stretch.x, snapshot.stretch.y, snapshot.stretch.z].every(value => typeof value === 'number' && Number.isFinite(value))
    || item.selection.reduce((sum, entry) => sum + entry.count, 0) !== snapshot.poses.length
    || !snapshot.bonds || !Array.isArray(snapshot.bonds)
    || !snapshot.stats || !Number.isFinite(snapshot.stats.total)
    || typeof snapshot.stats.status !== 'string'
    || typeof snapshot.viewRadius !== 'number' || !Number.isFinite(snapshot.viewRadius)
  ) return false;
  if (!snapshot.poses.every(pose => isFiniteTuple(pose.position, 3) && isFiniteTuple(pose.rotation, 4))) return false;
  return snapshot.bonds.every(bond => Number.isInteger(bond.a) && Number.isInteger(bond.b)
    && bond.a >= 0 && bond.a < snapshot.poses.length
    && bond.b >= 0 && bond.b < snapshot.poses.length
    && Number.isInteger(bond.faceA) && Number.isInteger(bond.faceB));
}

export function readSavedMixedPackings(): SavedMixedPacking[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const migrated = parsed.map(value => {
      if (!value || typeof value !== 'object') return value;
      const item = value as Partial<SavedMixedPacking>;
      const snapshot = item.snapshot as SavedMixedPacking['snapshot'] | undefined;
      if (!snapshot || !Array.isArray(snapshot.poses)) return value;
      if (!Array.isArray(snapshot.bodyScales)) snapshot.bodyScales = Array(snapshot.poses.length).fill(1);
      if (!snapshot.stretch && item.stretch) snapshot.stretch = { ...item.stretch };
      return value;
    });
    return migrated.filter(isSavedMixedPacking).slice(0, MAX_SAVED);
  } catch {
    return [];
  }
}

export function writeSavedMixedPackings(packings: SavedMixedPacking[]): void {
  if (typeof window === 'undefined') throw new Error('Mixed packings can only be saved in a browser.');
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(packings.slice(0, MAX_SAVED)));
}

export function serializeMixedSnapshot(snapshot: MixedPackingSnapshot): SavedMixedPacking['snapshot'] {
  return {
    poses: snapshot.poses.map(pose => ({
      position: [pose.position.x, pose.position.y, pose.position.z],
      rotation: [pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w],
    })),
    bodyScales: [...snapshot.bodyScales],
    stretch: { ...snapshot.stretch },
    bonds: snapshot.bonds.map(bond => ({ ...bond })),
    stats: { ...snapshot.stats },
    viewRadius: snapshot.viewRadius,
  };
}

export function restoreMixedSnapshot(
  bodyRecipes: string[],
  saved: SavedMixedPacking['snapshot'],
): MixedPackingSnapshot {
  const poses: Pose[] = saved.poses.map(pose => ({
    position: new Vector3(...pose.position),
    rotation: new Quaternion(...pose.rotation).normalize(),
  }));
  return {
    poses,
    bodyRecipes: [...bodyRecipes],
    bodyScales: [...saved.bodyScales],
    stretch: { ...saved.stretch },
    bonds: saved.bonds.map(bond => ({ ...bond })),
    stats: { ...saved.stats },
    viewRadius: saved.viewRadius,
  };
}
