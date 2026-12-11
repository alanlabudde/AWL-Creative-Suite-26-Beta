import { Quaternion, Vector3 } from 'three';
import type { PackingBond, Pose } from './geometry';
import type { PackingSnapshot, PackingStats } from './search';
import { MAX_PACKING_BODIES } from './limits';

const STORAGE_KEY = 'surface-studio-saved-packings-v1';
const MAX_SAVED_PACKINGS = 50;

export interface SavedPacking {
  id: string;
  name: string;
  createdAt: number;
  recipe: string;
  sourceName: string;
  count: number;
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent: number;
  requireFullFaces: boolean;
  snapshot: {
    poses: Array<{
      position: [number, number, number];
      rotation: [number, number, number, number];
    }>;
    bonds: PackingBond[];
    stats: PackingStats;
    viewRadius: number;
  };
}

function finiteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length
    && value.every(entry => typeof entry === 'number' && Number.isFinite(entry));
}

function validStats(value: unknown): value is PackingStats {
  if (!value || typeof value !== 'object') return false;
  const stats = value as Partial<PackingStats>;
  return ['placed', 'total', 'bonds', 'tried', 'rejected'].every(key =>
    typeof stats[key as keyof PackingStats] === 'number'
      && Number.isFinite(stats[key as keyof PackingStats]))
    && typeof stats.status === 'string';
}

function validSavedPacking(value: unknown): value is SavedPacking {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<SavedPacking>;
  if (
    typeof item.id !== 'string' || typeof item.name !== 'string'
    || typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)
    || typeof item.recipe !== 'string' || typeof item.sourceName !== 'string'
    || typeof item.count !== 'number' || !Number.isInteger(item.count)
    || item.count < 2 || item.count > MAX_PACKING_BODIES
    || (item.scaffold !== 'cubic' && item.scaffold !== 'fcc')
    || typeof item.magnetism !== 'boolean'
    || typeof item.signedPenetrationPercent !== 'number'
    || !Number.isFinite(item.signedPenetrationPercent)
    || typeof item.requireFullFaces !== 'boolean'
  ) return false;

  const snapshot = item.snapshot as Partial<PackingSnapshot> | undefined;
  if (
    !snapshot || !Array.isArray(snapshot.poses) || snapshot.poses.length !== item.count
    || !Array.isArray(snapshot.bonds) || !validStats(snapshot.stats)
    || typeof snapshot.viewRadius !== 'number' || !Number.isFinite(snapshot.viewRadius)
  ) return false;
  if (!snapshot.poses.every(pose =>
    pose && finiteTuple((pose as { position?: unknown }).position, 3)
    && finiteTuple((pose as { rotation?: unknown }).rotation, 4))) return false;
  return snapshot.bonds.every(bond => {
    const candidate = bond as PackingBond;
    return Number.isInteger(candidate.a) && Number.isInteger(candidate.b)
      && candidate.a >= 0 && candidate.a < item.count!
      && candidate.b >= 0 && candidate.b < item.count!
      && Number.isInteger(candidate.faceA) && Number.isInteger(candidate.faceB)
      && candidate.faceA >= 0 && candidate.faceB >= 0
      && (candidate.fullFace === undefined || typeof candidate.fullFace === 'boolean')
      && (candidate.nearbyContact === undefined || typeof candidate.nearbyContact === 'boolean');
  });
}

export function readSavedPackings(): SavedPacking[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(validSavedPacking).slice(0, MAX_SAVED_PACKINGS)
      : [];
  } catch {
    return [];
  }
}

export function writeSavedPackings(packings: SavedPacking[]): void {
  if (typeof window === 'undefined') throw new Error('Saved packings are only available in a browser.');
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(packings.slice(0, MAX_SAVED_PACKINGS)));
}

function serializePose(pose: Pose): { position: [number, number, number]; rotation: [number, number, number, number] } {
  return {
    position: [pose.position.x, pose.position.y, pose.position.z],
    rotation: [pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w],
  };
}

export function serializePackingSnapshot(snapshot: PackingSnapshot): SavedPacking['snapshot'] {
  return {
    poses: snapshot.poses.map(serializePose),
    bonds: snapshot.bonds.map(bond => ({ ...bond })),
    stats: { ...snapshot.stats },
    viewRadius: snapshot.viewRadius,
  };
}

export function restorePackingSnapshot(snapshot: SavedPacking['snapshot']): PackingSnapshot {
  return {
    ...snapshot,
    poses: snapshot.poses.map(pose => ({
      position: new Vector3(...pose.position),
      rotation: new Quaternion(...pose.rotation).normalize(),
    })),
    bonds: snapshot.bonds.map(bond => ({ ...bond })),
    stats: { ...snapshot.stats },
  };
}
