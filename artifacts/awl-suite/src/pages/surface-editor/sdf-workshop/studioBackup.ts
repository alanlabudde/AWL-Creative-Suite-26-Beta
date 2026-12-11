// MIT License — scoped Graham Bell Backup/Restore and storage-persistence request.
import {
  importObjectSetFromJson,
  listObjectSet,
  parseObjectSetJson,
  serializeObjectSet,
  type SavedObjectRecord,
} from './objectSetStore';
import { readSavedPackings, writeSavedPackings, type SavedPacking } from '../packing/saved';
import { readSavedMixedPackings, writeSavedMixedPackings, type SavedMixedPacking } from '../packing/multiSaved';
import { MAX_PACKING_BODIES } from '../packing/limits';
import { POLYHEDRON_PALETTES, type PolyhedronPaletteMode } from '../polyhedron-palette';

export const STUDIO_BACKUP_FORMAT = 'AWL_GRAHAM_BELL_STUDIO_V1';
const MAX_SINGLE_PACKINGS = 50;
const MAX_MIXED_PACKINGS = 30;
const VALID_PALETTES = new Set<string>(Object.keys(POLYHEDRON_PALETTES));
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface GrahamBellPaletteSnapshot {
  polyhedronPalette: PolyhedronPaletteMode;
  vividPalette: boolean;
  polyhedronPaletteOverrides: Partial<Record<PolyhedronPaletteMode, string[]>>;
  polyhedronPaletteHueShifts: Partial<Record<PolyhedronPaletteMode, number>>;
}

export interface PersistenceStatus { supported: boolean; persisted: boolean }

export interface StudioImportReport {
  objectsImported: number;
  singlePackingsAdded: number;
  singlePackingsSkipped: number;
  mixedPackingsAdded: number;
  mixedPackingsSkipped: number;
  palettesRestored: boolean;
  warnings: string[];
}

/** Browser persistence is a request, not a guarantee; downloaded backups remain necessary. */
export async function requestPersistentStorage(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const alreadyPersisted = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : false;
    return { supported: true, persisted: alreadyPersisted || Boolean(await navigator.storage.persist()) };
  } catch {
    return { supported: true, persisted: false };
  }
}

function finiteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length
    && value.every(entry => typeof entry === 'number' && Number.isFinite(entry));
}

function validatePaletteSnapshot(value: unknown): GrahamBellPaletteSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Malformed palette data in backup.');
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.polyhedronPalette !== 'string' || !VALID_PALETTES.has(raw.polyhedronPalette)) {
    throw new Error('Invalid palette mode in backup.');
  }
  if (typeof raw.vividPalette !== 'boolean') throw new Error('Invalid vivid-palette setting in backup.');
  const overrides: Partial<Record<PolyhedronPaletteMode, string[]>> = {};
  if (raw.polyhedronPaletteOverrides !== undefined) {
    if (!raw.polyhedronPaletteOverrides || typeof raw.polyhedronPaletteOverrides !== 'object'
        || Array.isArray(raw.polyhedronPaletteOverrides)) {
      throw new Error('Malformed palette overrides in backup.');
    }
    for (const [key, colors] of Object.entries(raw.polyhedronPaletteOverrides as Record<string, unknown>)) {
      if (!VALID_PALETTES.has(key) || !Array.isArray(colors)
          || !colors.every(color => typeof color === 'string' && HEX_COLOR_RE.test(color))) {
        throw new Error(`Invalid color override for palette "${key}".`);
      }
      overrides[key as PolyhedronPaletteMode] = colors.slice() as string[];
    }
  }
  const hueShifts: Partial<Record<PolyhedronPaletteMode, number>> = {};
  if (raw.polyhedronPaletteHueShifts !== undefined) {
    if (!raw.polyhedronPaletteHueShifts || typeof raw.polyhedronPaletteHueShifts !== 'object'
        || Array.isArray(raw.polyhedronPaletteHueShifts)) {
      throw new Error('Malformed palette hue shifts in backup.');
    }
    for (const [key, shift] of Object.entries(raw.polyhedronPaletteHueShifts as Record<string, unknown>)) {
      if (!VALID_PALETTES.has(key) || typeof shift !== 'number' || !Number.isFinite(shift)) {
        throw new Error(`Invalid hue shift for palette "${key}".`);
      }
      hueShifts[key as PolyhedronPaletteMode] = shift;
    }
  }
  return {
    polyhedronPalette: raw.polyhedronPalette as PolyhedronPaletteMode,
    vividPalette: raw.vividPalette,
    polyhedronPaletteOverrides: overrides,
    polyhedronPaletteHueShifts: hueShifts,
  };
}

/** Strictly validates the same fields accepted by the existing packing reader. */
function validateSinglePackings(value: unknown): SavedPacking[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Malformed single-shape packing list in backup.');
  const seen = new Set<string>();
  const out: SavedPacking[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid single-shape packing entry.');
    const item = raw as Partial<SavedPacking>;
    const count = item.count;
    if (
      typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)
      || typeof item.name !== 'string' || typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)
      || typeof item.recipe !== 'string' || typeof item.sourceName !== 'string'
      || typeof count !== 'number' || !Number.isInteger(count) || count < 2 || count > MAX_PACKING_BODIES
      || (item.scaffold !== 'cubic' && item.scaffold !== 'fcc')
      || typeof item.magnetism !== 'boolean' || typeof item.signedPenetrationPercent !== 'number'
      || !Number.isFinite(item.signedPenetrationPercent) || typeof item.requireFullFaces !== 'boolean'
    ) throw new Error('Invalid or duplicate single-shape packing metadata. Nothing was imported.');

    const snapshot = item.snapshot;
    const stats = snapshot?.stats as unknown as Record<string, unknown> | undefined;
    const validStats = Boolean(stats
      && ['placed', 'total', 'bonds', 'tried', 'rejected'].every(key =>
        typeof stats[key] === 'number' && Number.isFinite(stats[key]))
      && typeof stats.status === 'string');
    if (
      !snapshot || !Array.isArray(snapshot.poses) || snapshot.poses.length !== count
      || !Array.isArray(snapshot.bonds) || !validStats
      || typeof snapshot.viewRadius !== 'number' || !Number.isFinite(snapshot.viewRadius)
      || !snapshot.poses.every(pose => pose
        && finiteTuple((pose as { position?: unknown }).position, 3)
        && finiteTuple((pose as { rotation?: unknown }).rotation, 4))
      || !snapshot.bonds.every(bond => bond
        && Number.isInteger(bond.a) && Number.isInteger(bond.b)
        && bond.a >= 0 && bond.a < count && bond.b >= 0 && bond.b < count
        && Number.isInteger(bond.faceA) && bond.faceA >= 0
        && Number.isInteger(bond.faceB) && bond.faceB >= 0
        && (bond.fullFace === undefined || typeof bond.fullFace === 'boolean')
        && (bond.nearbyContact === undefined || typeof bond.nearbyContact === 'boolean'))
    ) throw new Error(`Invalid snapshot geometry in single-shape packing "${item.name}". Nothing was imported.`);
    seen.add(item.id);
    out.push(item as SavedPacking);
  }
  return out;
}

/** Strictly validates mixed-packing data and rejects duplicate IDs. */
function validateMixedPackings(value: unknown): SavedMixedPacking[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('Malformed mixed packing list in backup.');
  const seen = new Set<string>();
  const out: SavedMixedPacking[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid mixed packing entry.');
    const item = raw as Partial<SavedMixedPacking>;
    const snapshot = item.snapshot;
    const selection = item.selection;
    if (
      typeof item.id !== 'string' || !item.id.trim() || seen.has(item.id)
      || typeof item.name !== 'string' || typeof item.createdAt !== 'number' || !Number.isFinite(item.createdAt)
      || !Array.isArray(selection) || !selection.length
      || selection.some(entry => !entry || typeof entry.recipe !== 'string' || typeof entry.label !== 'string'
        || !Number.isInteger(entry.count) || entry.count < 1 || entry.count > 200)
      || !item.stretch
      || ![item.stretch.x, item.stretch.y, item.stretch.z].every(Number.isFinite)
      || (item.scaffold !== 'cubic' && item.scaffold !== 'fcc')
      || typeof item.magnetism !== 'boolean'
      || typeof item.signedPenetrationPercent !== 'number' || !Number.isFinite(item.signedPenetrationPercent)
      || item.signedPenetrationPercent < -400 || item.signedPenetrationPercent > 100
      || typeof item.requireFullFaces !== 'boolean'
      || !Array.isArray(item.bodyRecipes) || item.bodyRecipes.some(recipe => typeof recipe !== 'string')
      || !snapshot || !Array.isArray(snapshot.poses) || snapshot.poses.length < 2
      || snapshot.poses.length > MAX_PACKING_BODIES || snapshot.poses.length !== item.bodyRecipes.length
      || !Array.isArray(snapshot.bodyScales) || snapshot.bodyScales.length !== snapshot.poses.length
      || !snapshot.bodyScales.every(scale => typeof scale === 'number' && Number.isFinite(scale) && scale > 0)
      || !snapshot.stretch
      || ![snapshot.stretch.x, snapshot.stretch.y, snapshot.stretch.z].every(Number.isFinite)
      || selection.reduce((sum, entry) => sum + entry.count, 0) !== snapshot.poses.length
      || !Array.isArray(snapshot.bonds)
      || !snapshot.stats || !Number.isFinite(snapshot.stats.total) || typeof snapshot.stats.status !== 'string'
      || typeof snapshot.viewRadius !== 'number' || !Number.isFinite(snapshot.viewRadius)
      || !snapshot.poses.every(pose => pose
        && finiteTuple((pose as { position?: unknown }).position, 3)
        && finiteTuple((pose as { rotation?: unknown }).rotation, 4))
      || !snapshot.bonds.every(bond => bond
        && Number.isInteger(bond.a) && Number.isInteger(bond.b)
        && bond.a >= 0 && bond.a < snapshot.poses.length
        && bond.b >= 0 && bond.b < snapshot.poses.length
        && Number.isInteger(bond.faceA) && Number.isInteger(bond.faceB))
    ) throw new Error(`Invalid or duplicate mixed packing "${item.name ?? 'unknown'}". Nothing was imported.`);
    seen.add(item.id);
    out.push(item as SavedMixedPacking);
  }
  return out;
}

export async function exportGrahamBellStudioBackup(
  palettes: GrahamBellPaletteSnapshot | undefined,
): Promise<{ filename: string; objectCount: number }> {
  const objects = await listObjectSet();
  const objectSet = objects.length
    ? JSON.parse(serializeObjectSet(objects, true))
    : { format: 'AWL_OBJECT_SET_V1', includeGeometry: true, items: [] };
  const text = JSON.stringify({
    format: STUDIO_BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    scope: {
      app: 'graham-bell',
      scopedBackup: true,
      includesObjects: true,
      includesGeometry: true,
      includesPackings: true,
      includesPalettes: Boolean(palettes),
      includesStageArrangements: false,
      includesTextures: false,
      includesHistory: false,
    },
    objectSet,
    packingSingle: readSavedPackings(),
    packingMixed: readSavedMixedPackings(),
    palettes: palettes ?? null,
  }, null, 2);
  if (new Blob([text]).size > MAX_BACKUP_BYTES) {
    throw new Error('Scoped backup exceeds 50 MB. Export individual .glb objects instead.');
  }
  const filename = `graham-bell-scoped-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { filename, objectCount: objects.length };
}

export async function importGrahamBellStudioBackup(
  text: string,
  rebuildObject: (record: SavedObjectRecord) => Promise<SavedObjectRecord>,
  onRestorePalettes?: (palettes: GrahamBellPaletteSnapshot) => void,
): Promise<StudioImportReport> {
  if (new Blob([text]).size > MAX_BACKUP_BYTES) throw new Error('Backup file is larger than 50 MB.');
  let parsed: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    parsed = value as Record<string, unknown>;
  } catch {
    throw new Error('The backup file is not valid JSON.');
  }
  if (parsed.format !== STUDIO_BACKUP_FORMAT) {
    throw new Error('Not a Graham Bell scoped backup (expected AWL_GRAHAM_BELL_STUDIO_V1).');
  }
  if (!parsed.objectSet || typeof parsed.objectSet !== 'object' || Array.isArray(parsed.objectSet)) {
    throw new Error('Malformed or missing objectSet section. Nothing was imported.');
  }
  const objectSet = parsed.objectSet as { format?: unknown; items?: unknown };
  if (objectSet.format !== 'AWL_OBJECT_SET_V1' || !Array.isArray(objectSet.items) || objectSet.items.length > 200) {
    throw new Error('Invalid objectSet format or item count. Nothing was imported.');
  }
  const objectSetJson = objectSet.items.length ? JSON.stringify(objectSet) : null;
  if (objectSetJson) parseObjectSetJson(objectSetJson);

  // Validate the complete payload and calculate append-only capacity before writing anything.
  const single = validateSinglePackings(parsed.packingSingle);
  const mixed = validateMixedPackings(parsed.packingMixed);
  const palettes = parsed.palettes == null ? null : validatePaletteSnapshot(parsed.palettes);
  const existingSingle = readSavedPackings();
  const existingSingleIds = new Set(existingSingle.map(item => item.id));
  const newSingle = single.filter(item => !existingSingleIds.has(item.id));
  const singleToAdd = newSingle.slice(0, Math.max(0, MAX_SINGLE_PACKINGS - existingSingle.length));
  const existingMixed = readSavedMixedPackings();
  const existingMixedIds = new Set(existingMixed.map(item => item.id));
  const newMixed = mixed.filter(item => !existingMixedIds.has(item.id));
  const mixedToAdd = newMixed.slice(0, Math.max(0, MAX_MIXED_PACKINGS - existingMixed.length));
  const warnings: string[] = [];

  // Imported object IDs are regenerated; existing local objects are never overwritten.
  const importedObjects = objectSetJson
    ? await importObjectSetFromJson(objectSetJson, rebuildObject)
    : [];
  let singleAdded = 0;
  if (singleToAdd.length) {
    try {
      writeSavedPackings([...existingSingle, ...singleToAdd]);
      singleAdded = singleToAdd.length;
    } catch {
      warnings.push('Single-shape packings could not be written to browser storage.');
    }
  }
  let mixedAdded = 0;
  if (mixedToAdd.length) {
    try {
      writeSavedMixedPackings([...existingMixed, ...mixedToAdd]);
      mixedAdded = mixedToAdd.length;
    } catch {
      warnings.push('Mixed packings could not be written to browser storage.');
    }
  }
  const singleSkipped = newSingle.length - singleToAdd.length;
  const mixedSkipped = newMixed.length - mixedToAdd.length;
  if (singleSkipped) warnings.push(`Skipped ${singleSkipped} single packing(s) to preserve existing saves.`);
  if (mixedSkipped) warnings.push(`Skipped ${mixedSkipped} mixed packing(s) to preserve existing saves.`);
  if (palettes && onRestorePalettes) onRestorePalettes(palettes);
  return {
    objectsImported: importedObjects.length,
    singlePackingsAdded: singleAdded,
    singlePackingsSkipped: singleSkipped,
    mixedPackingsAdded: mixedAdded,
    mixedPackingsSkipped: mixedSkipped,
    palettesRestored: Boolean(palettes && onRestorePalettes),
    warnings,
  };
}
