import { useEffect, useRef, useState } from 'react';
import type { PolyhedronRenderData } from '../polyhedronAdapter';
import { preparePrototype } from './geometry';
import { runPacking, type PackingStats } from './search';
import { packingRenderData } from './assembly';
import {
  readSavedPackings,
  restorePackingSnapshot,
  serializePackingSnapshot,
  writeSavedPackings,
  type SavedPacking,
} from './saved';

export function usePacking(source: PolyhedronRenderData | null, publish: (data: PolyhedronRenderData) => void) {
  const [count, setCount] = useState(12);
  const [scaffold, setScaffold] = useState<'cubic' | 'fcc'>('cubic');
  const [magnetism, setMagnetism] = useState(true);
  const [signedPenetrationPercent, setSignedPenetrationPercent] = useState(0);
  const [requireFullFaces, setRequireFullFaces] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasResult, setHasResult] = useState(false);
  const [stats, setStats] = useState<PackingStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedPackings, setSavedPackings] = useState<SavedPacking[]>(readSavedPackings);
  const [selectedSavedPackingId, setSelectedSavedPackingId] = useState('');
  const currentSnapshot = useRef<import('./search').PackingSnapshot | null>(null);
  const abort = useRef<AbortController | null>(null);
  const publishRef = useRef(publish);
  publishRef.current = publish;
  useEffect(() => {
    abort.current?.abort();
    abort.current = null;
    currentSnapshot.current = null;
    setBusy(false); setHasResult(false); setStats(null); setError(null);
    return () => { abort.current?.abort(); abort.current = null; };
  }, [source]);
  const start = async () => {
    if (!source || abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setError(null);
    try {
      const prototype = preparePrototype(source);
      const result = await runPacking(prototype, {
        count, scaffold, magnetism, signedPenetrationPercent, requireFullFaces, signal: controller.signal,
        onUpdate: snapshot => {
          if (abort.current !== controller || controller.signal.aborted) return;
          currentSnapshot.current = snapshot;
          publishRef.current(packingRenderData(source, snapshot));
          setStats(snapshot.stats); setHasResult(true);
        },
      });
      if (abort.current === controller) {
        currentSnapshot.current = result;
        setStats(result.stats);
      }
    } catch (e) {
      if (abort.current === controller) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abort.current === controller) { abort.current = null; setBusy(false); }
    }
  };
  const savePacking = (name: string) => {
    if (!source || !currentSnapshot.current || !hasResult) return;
    const cleanName = name.trim().slice(0, 64);
    if (!cleanName) { setError('Enter a name for this saved packing.'); return; }
    const snapshot = currentSnapshot.current;
    const entry: SavedPacking = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `packing-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
      name: cleanName,
      createdAt: Date.now(),
      recipe: source.recipe,
      sourceName: source.name,
      count: snapshot.poses.length,
      scaffold,
      magnetism,
      signedPenetrationPercent,
      requireFullFaces,
      snapshot: serializePackingSnapshot(snapshot),
    };
    const next = [entry, ...savedPackings].slice(0, 50);
    try {
      writeSavedPackings(next);
      setSavedPackings(next);
      setSelectedSavedPackingId(entry.id);
      setError(null);
    } catch {
      setError('Could not save this packing in this browser. Try deleting an older saved packing first.');
    }
  };
  const loadSavedPacking = () => {
    const entry = savedPackings.find(item => item.id === selectedSavedPackingId);
    if (!source || !entry) return;
    if (entry.recipe !== source.recipe) {
      setError(`Select the saved solid recipe “${entry.sourceName}” first, then load this arrangement.`);
      return;
    }
    const snapshot = restorePackingSnapshot(entry.snapshot);
    currentSnapshot.current = snapshot;
    publishRef.current(packingRenderData(source, snapshot));
    setCount(entry.count);
    setScaffold(entry.scaffold);
    setMagnetism(entry.magnetism);
    setSignedPenetrationPercent(entry.signedPenetrationPercent);
    setRequireFullFaces(entry.requireFullFaces);
    setStats({ ...snapshot.stats, status: `Loaded saved packing · ${entry.name}` });
    setHasResult(true);
    setError(null);
  };
  const deleteSavedPacking = () => {
    const next = savedPackings.filter(item => item.id !== selectedSavedPackingId);
    try {
      writeSavedPackings(next);
      setSavedPackings(next);
      setSelectedSavedPackingId(next[0]?.id ?? '');
      setError(null);
    } catch {
      setError('Could not update saved packings in this browser.');
    }
  };
  return {
    count, scaffold, magnetism, signedPenetrationPercent, requireFullFaces, busy, hasResult, stats, error,
    savedPackings, selectedSavedPackingId,
    selectedSavedPackingMatchesRecipe: Boolean(savedPackings.find(item =>
      item.id === selectedSavedPackingId && item.recipe === source?.recipe)),
    onCountChange: setCount, onScaffoldChange: setScaffold, onMagnetismChange: setMagnetism,
    onSelectedSavedPackingChange: setSelectedSavedPackingId,
    onPenetrationChange: setSignedPenetrationPercent,
    onRequireFullFacesChange: setRequireFullFaces,
    onSavePacking: savePacking,
    onLoadSavedPacking: loadSavedPacking,
    onDeleteSavedPacking: deleteSavedPacking,
    onStart: () => { void start(); },
    onStop: () => abort.current?.abort(),
    onReset: () => {
      if (source) publishRef.current(source);
      currentSnapshot.current = null;
      setHasResult(false); setStats(null); setError(null);
    },
  };
}
