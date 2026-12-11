import { useEffect, useMemo, useRef, useState } from 'react';
import type { PolyhedronRenderData } from '../polyhedronAdapter';
import type { StagedPolyhedron } from '../objectSelection';
import { mixedPackingRenderData } from './mixedAssembly';
import { buildMixedPackingBodies, type ShapeStretch } from './multiGeometry';
import { readSavedMixedPackings, restoreMixedSnapshot, serializeMixedSnapshot, writeSavedMixedPackings, type SavedMixedPacking } from './multiSaved';
import { runMixedPacking, type MixedPackingSnapshot } from './multiSearch';

function selectionKey(selection: StagedPolyhedron[], stretch: ShapeStretch) {
  return JSON.stringify([selection.map(item => [item.recipe, item.count]), stretch.x, stretch.y, stretch.z]);
}

function sameSelection(a: StagedPolyhedron[], b: StagedPolyhedron[], stretchA: ShapeStretch, stretchB: ShapeStretch) {
  return selectionKey(a, stretchA) === selectionKey(b, stretchB);
}

export function useMultiPacking(
  selection: StagedPolyhedron[],
  baseSource: PolyhedronRenderData | null,
  stretch: ShapeStretch,
  bodyScales: number[],
  publish: (data: PolyhedronRenderData) => void,
) {
  const [scaffold, setScaffold] = useState<'cubic' | 'fcc'>('cubic');
  const [magnetism, setMagnetism] = useState(true);
  const [signedPenetrationPercent, setSignedPenetrationPercent] = useState(0);
  const [requireFullFaces, setRequireFullFaces] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasResult, setHasResult] = useState(false);
  const [stats, setStats] = useState<MixedPackingSnapshot['stats'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedPackings, setSavedPackings] = useState<SavedMixedPacking[]>(readSavedMixedPackings);
  const [selectedSavedPackingId, setSelectedSavedPackingId] = useState('');
  const currentSnapshot = useRef<MixedPackingSnapshot | null>(null);
  const currentSources = useRef<PolyhedronRenderData[]>([]);
  const hasPublishedResult = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const publishRef = useRef(publish);
  publishRef.current = publish;
  const currentSelection = useRef(selection);
  currentSelection.current = selection;
  const normalizedSelection = useMemo(() => selection.map(item => ({ ...item })), [selection]);
  const key = JSON.stringify([selectionKey(normalizedSelection, stretch), bodyScales]);
  const total = normalizedSelection.reduce((sum, item) => sum + item.count, 0);

  useEffect(() => {
    abort.current?.abort();
    abort.current = null;
    currentSnapshot.current = null;
    currentSources.current = [];
    setBusy(false);
    setHasResult(false);
    setStats(null);
    setError(null);
    if (hasPublishedResult.current && baseSource) publishRef.current(baseSource);
    hasPublishedResult.current = false;
    return () => {
      abort.current?.abort();
      abort.current = null;
    };
  }, [key, baseSource]);

  const publishSnapshot = (
    snapshot: MixedPackingSnapshot,
    sources: PolyhedronRenderData[],
    recipe: string,
  ) => {
    currentSnapshot.current = snapshot;
    currentSources.current = sources;
    hasPublishedResult.current = true;
    publishRef.current(mixedPackingRenderData(sources, snapshot, recipe));
    setStats(snapshot.stats);
    setHasResult(true);
  };

  const start = async () => {
    if (!baseSource || abort.current || total < 2) {
      if (total < 2) setError('Choose at least two objects in the object picker.');
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    try {
      const bodies = await buildMixedPackingBodies(normalizedSelection, stretch, bodyScales);
      if (abort.current !== controller || controller.signal.aborted) return;
      currentSources.current = bodies.sources;
      const result = await runMixedPacking(bodies.prototypes, {
        scaffold, magnetism, signedPenetrationPercent, requireFullFaces,
        stretch,
        signal: controller.signal,
        onUpdate: snapshot => {
          if (abort.current !== controller || controller.signal.aborted) return;
          publishSnapshot(snapshot, bodies.sources, baseSource.recipe);
        },
      });
      if (abort.current === controller) {
        publishSnapshot(result, bodies.sources, baseSource.recipe);
      }
    } catch (cause) {
      if (abort.current === controller) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setBusy(false);
      }
    }
  };

  const savePacking = (name: string) => {
    if (!currentSnapshot.current || !hasResult) return;
    const cleanName = name.trim().slice(0, 64);
    if (!cleanName) {
      setError('Enter a name before saving this mixed-shape packing.');
      return;
    }
    const snapshot = currentSnapshot.current;
    const entry: SavedMixedPacking = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `mixed-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
      name: cleanName,
      createdAt: Date.now(),
      selection: normalizedSelection,
      stretch: { ...stretch },
      scaffold, magnetism, signedPenetrationPercent, requireFullFaces,
      bodyRecipes: [...snapshot.bodyRecipes],
      snapshot: serializeMixedSnapshot(snapshot),
    };
    const next = [entry, ...savedPackings].slice(0, 30);
    try {
      writeSavedMixedPackings(next);
      setSavedPackings(next);
      setSelectedSavedPackingId(entry.id);
      setError(null);
    } catch {
      setError('Could not save in this browser. Try deleting an older mixed-shape packing first.');
    }
  };

  const selectedSaved = savedPackings.find(item => item.id === selectedSavedPackingId);
  const savedMatchesSelection = Boolean(selectedSaved && sameSelection(
    selectedSaved.selection, normalizedSelection, selectedSaved.stretch, stretch,
  ));
  const loadSavedPacking = async () => {
    if (!selectedSaved || !baseSource) return;
    if (!sameSelection(selectedSaved.selection, currentSelection.current, selectedSaved.stretch, stretch)) {
      setError('Choose the same recipes, quantities, and stretch settings before loading this arrangement.');
      return;
    }
    try {
      const bodies = await buildMixedPackingBodies(
        selectedSaved.selection, selectedSaved.stretch, selectedSaved.snapshot.bodyScales,
      );
      if (bodies.sources.length !== selectedSaved.bodyRecipes.length
        || bodies.sources.some((source, index) => source.recipe !== selectedSaved.bodyRecipes[index])) {
        throw new Error('The saved recipe order no longer matches the object picker.');
      }
      const snapshot = restoreMixedSnapshot(selectedSaved.bodyRecipes, selectedSaved.snapshot);
      currentSources.current = bodies.sources;
      currentSnapshot.current = snapshot;
      hasPublishedResult.current = true;
      publishRef.current(mixedPackingRenderData(bodies.sources, snapshot, baseSource.recipe));
      setScaffold(selectedSaved.scaffold);
      setMagnetism(selectedSaved.magnetism);
      setSignedPenetrationPercent(selectedSaved.signedPenetrationPercent);
      setRequireFullFaces(selectedSaved.requireFullFaces);
      setStats({ ...snapshot.stats, status: `Loaded saved mixed packing · ${selectedSaved.name}` });
      setHasResult(true);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const deleteSavedPacking = () => {
    const next = savedPackings.filter(item => item.id !== selectedSavedPackingId);
    try {
      writeSavedMixedPackings(next);
      setSavedPackings(next);
      setSelectedSavedPackingId(next[0]?.id ?? '');
      setError(null);
    } catch {
      setError('Could not update saved mixed-shape packings in this browser.');
    }
  };

  return {
    total, scaffold, magnetism, signedPenetrationPercent, requireFullFaces,
    busy, hasResult, stats, error, savedPackings, selectedSavedPackingId,
    savedMatchesSelection,
    onScaffoldChange: setScaffold,
    onMagnetismChange: setMagnetism,
    onPenetrationChange: setSignedPenetrationPercent,
    onRequireFullFacesChange: setRequireFullFaces,
    onSelectedSavedPackingChange: setSelectedSavedPackingId,
    onSavePacking: savePacking,
    onLoadSavedPacking: () => { void loadSavedPacking(); },
    onDeleteSavedPacking: deleteSavedPacking,
    onStart: () => { void start(); },
    onStop: () => abort.current?.abort(),
    onReset: () => {
      abort.current?.abort();
      abort.current = null;
      currentSnapshot.current = null;
      currentSources.current = [];
      hasPublishedResult.current = false;
      if (baseSource) publishRef.current(baseSource);
      setBusy(false);
      setHasResult(false);
      setStats(null);
      setError(null);
    },
  };
}
