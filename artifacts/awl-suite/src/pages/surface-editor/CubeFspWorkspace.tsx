import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  createCubeFspCandidate,
  fillCubeFspGaps,
  generateCubeFspCandidates,
  updateCubeFspPlacement,
  type CubeFspCandidate,
  type CubeFspOptions,
  type CubeFspPlacement,
} from './cubeFsp';
import { findExactSquareTilings, type ExactSquareSearchConfig } from './cubeFspExact';
import { PERFECT_21_SIDE, PERFECT_21_SQUARE } from './cubeFspPerfect21';
import { searchCubeFspByRelaxation } from './cubeFspRelax';
import type { PackingSearchEvent } from '@shared/packing-solver';

interface CubeFspWorkspaceProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFaceOnReset?: (previousView: ViewMode) => void;
  onLayerChange: (
    candidate: CubeFspCandidate | null,
    photo: HTMLCanvasElement | null,
    viewMode: 'face' | 'inspect' | 'negative',
    exploded: number,
  ) => void;
}

type ViewMode = 'face' | 'inspect' | 'negative';

const GRID_SIZE = 64;
const INITIAL_OPTIONS: CubeFspOptions = {
  gridSize: GRID_SIZE,
  minPieces: 8,
  maxPieces: 15,
  minSizePercent: 6,
  maxSizePercent: 24,
  favorLarge: 48,
  distinctSizes: false,
  toroidal: false,
};
const KNOWN_PERFECT_21 = createCubeFspCandidate(
  PERFECT_21_SQUARE.map((placement) => ({ ...placement })),
  PERFECT_21_SQUARE.length,
  PERFECT_21_SIDE,
  false,
  'known',
);
const EXACT_SEARCH_NODE_LIMIT = 250_000;

type ExactWorkerResponse =
  | { type: 'progress'; id: number; visitedNodes: number; targetPieces: number }
  | { type: 'result'; id: number; result: Awaited<ReturnType<typeof findExactSquareTilings>> }
  | { type: 'error'; id: number; message: string };

async function decodePhotoSource(file: File): Promise<CanvasImageSource & {
  width: number;
  height: number;
  close?: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall back to the browser's image decoder for formats unsupported by ImageBitmap.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('That image could not be opened.'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function CubeFspWorkspace({
  open,
  onOpenChange,
  onFaceOnReset,
  onLayerChange,
}: CubeFspWorkspaceProps) {
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [controlHost, setControlHost] = useState<HTMLElement | null>(null);
  const [photoHost, setPhotoHost] = useState<HTMLElement | null>(null);
  const [options, setOptions] = useState<CubeFspOptions>(INITIAL_OPTIONS);
  const [candidates, setCandidates] = useState<CubeFspCandidate[]>([KNOWN_PERFECT_21]);
  const [generatedOptions, setGeneratedOptions] = useState<CubeFspOptions | null>(null);
  const [searchMode, setSearchMode] = useState<'exact' | 'fsp' | 'solver'>('fsp');
  const [packingSolverProgress, setPackingSolverProgress] = useState('');
  const [savedSolverCandidate, setSavedSolverCandidate] = useState<CubeFspCandidate | null>(null);
  const [savedSolverLockedPieces, setSavedSolverLockedPieces] = useState<number[]>([]);
  const [previewingSolverCandidate, setPreviewingSolverCandidate] = useState(false);
  const solverAbortRef = useRef<AbortController | null>(null);
  const solverRunIdRef = useRef(0);
  const solverRevisionRef = useRef(0);
  const solverBestRef = useRef<CubeFspCandidate | null>(null);
  const solverLockedIndicesRef = useRef<number[]>([]);
  const solverBackupRef = useRef<{
    candidates: CubeFspCandidate[];
    selectedIndex: number;
    selectedPieces: number[];
    lockedPieces: number[];
    manualMode: boolean;
    undoLayouts: CubeFspPlacement[][];
    redoLayouts: CubeFspPlacement[][];
  } | null>(null);
  const [exactBoardSize, setExactBoardSize] = useState(12);
  const [exactSizes, setExactSizes] = useState('1, 2, 3, 4, 5, 6, 7, 8');
  const [exactMinimum, setExactMinimum] = useState(6);
  const [exactMaximum, setExactMaximum] = useState(30);
  const [exactDistinct, setExactDistinct] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const searchIdRef = useRef(0);
  const [searchProgress, setSearchProgress] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [photoName, setPhotoName] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('face');
  const [exploded, setExploded] = useState(0);
  const [manualMode, setManualMode] = useState(false);
  const [selectedPieces, setSelectedPieces] = useState<number[]>([0]);
  const [lockedPieces, setLockedPieces] = useState<number[]>([]);
  const [undoLayouts, setUndoLayouts] = useState<CubeFspPlacement[][]>([]);
  const [redoLayouts, setRedoLayouts] = useState<CubeFspPlacement[][]>([]);
  const [relaxProgress, setRelaxProgress] = useState('');
  const relaxationWorkerRef = useRef<Worker | null>(null);
  const relaxationIdRef = useRef(0);
  const relaxationBaselineRef = useRef<CubeFspCandidate | null>(null);
  const relaxationCurrentRef = useRef<CubeFspCandidate | null>(null);
  const relaxationUndoSavedRef = useRef(false);
  const [message, setMessage] = useState('Showing the known perfect 21 preset. Your fuzzy size packing sliders are below; generate approximate layouts for noisy arrangements and leftovers.');
  const [isGenerating, setIsGenerating] = useState(false);
  const selectedCandidate = candidates[selectedIndex] ?? null;

  const markWorkspaceEdited = useCallback(() => {
    solverRevisionRef.current += 1;
    const best = solverBestRef.current;
    if (best) {
      setSavedSolverCandidate(best);
      setSavedSolverLockedPieces(solverLockedIndicesRef.current);
    }
  }, []);

  const commitManualCandidate = useCallback((next: CubeFspCandidate) => {
    if (!selectedCandidate) return;
    markWorkspaceEdited();
    setUndoLayouts(history => [...history.slice(-49), selectedCandidate.placements.map(piece => ({ ...piece }))]);
    setRedoLayouts([]);
    setCandidates(current => current.map((candidate, index) =>
      index === selectedIndex ? next : candidate,
    ));
    setSelectedPieces(current => current.filter(index => index < next.placements.length));
    setLockedPieces(current => current.filter(index => index < next.placements.length));
    setMessage(`Manual layout updated: ${next.placements.length} cubes, ${(next.coverage * 100).toFixed(1)}% covered, no overlaps.`);
  }, [markWorkspaceEdited, selectedCandidate, selectedIndex]);

  const moveSelectedPieces = useCallback((dx: number, dy: number) => {
    if (!selectedCandidate || !selectedPieces.length
      || selectedPieces.some(index => lockedPieces.includes(index))) return;
    const placements = selectedCandidate.placements.map(piece => ({ ...piece }));
    selectedPieces.forEach(index => {
      if (placements[index]) {
        placements[index] = { ...placements[index], x: placements[index].x + dx, y: placements[index].y + dy };
      }
    });
    try {
      commitManualCandidate(createCubeFspCandidate(
        placements, placements.length, selectedCandidate.gridSize, selectedCandidate.toroidal, 'fsp',
      ));
    } catch {
      setMessage('That move would overlap another cube or cross the square boundary; the layout was not changed.');
    }
  }, [commitManualCandidate, lockedPieces, selectedCandidate, selectedPieces]);

  const resizeSelectedPiece = useCallback((delta: number) => {
    if (!selectedCandidate || selectedPieces.length !== 1) return;
    const index = selectedPieces[0];
    if (lockedPieces.includes(index)) {
      setMessage('Unlock this cube before resizing it.');
      return;
    }
    const piece = selectedCandidate.placements[index];
    if (!piece) return;
    const nextSize = piece.size + delta;
    const minSize = Math.max(1, Math.round(selectedCandidate.gridSize * options.minSizePercent / 100));
    const maxSize = Math.max(minSize, Math.round(selectedCandidate.gridSize * options.maxSizePercent / 100));
    if (nextSize < minSize || nextSize > maxSize) {
      setMessage(`Manual size must stay in the current ${minSize}–${maxSize} grid-unit range.`);
      return;
    }
    const updated = updateCubeFspPlacement(selectedCandidate, index, { size: nextSize });
    if (!updated) {
      setMessage('That size would overlap a neighbor or cross the boundary. The layout was not changed.');
      return;
    }
    commitManualCandidate(updated);
  }, [commitManualCandidate, lockedPieces, options.maxSizePercent, options.minSizePercent, selectedCandidate, selectedPieces]);

  const undoManualChange = useCallback(() => {
    if (!selectedCandidate || !undoLayouts.length) return;
    markWorkspaceEdited();
    const previous = undoLayouts[undoLayouts.length - 1];
    setUndoLayouts(history => history.slice(0, -1));
    setRedoLayouts(history => [...history, selectedCandidate.placements.map(piece => ({ ...piece }))]);
    setCandidates(current => current.map((candidate, index) => index === selectedIndex
      ? createCubeFspCandidate(previous, previous.length, candidate.gridSize, candidate.toroidal, 'fsp')
      : candidate));
    setMessage('Undid the last manual packing change.');
  }, [markWorkspaceEdited, selectedCandidate, selectedIndex, undoLayouts]);

  const redoManualChange = useCallback(() => {
    if (!selectedCandidate || !redoLayouts.length) return;
    markWorkspaceEdited();
    const next = redoLayouts[redoLayouts.length - 1];
    setRedoLayouts(history => history.slice(0, -1));
    setUndoLayouts(history => [...history, selectedCandidate.placements.map(piece => ({ ...piece }))]);
    setCandidates(current => current.map((candidate, index) => index === selectedIndex
      ? createCubeFspCandidate(next, next.length, candidate.gridSize, candidate.toroidal, 'fsp')
      : candidate));
  }, [markWorkspaceEdited, redoLayouts, selectedCandidate, selectedIndex]);

  const fillGaps = useCallback(() => {
    if (!selectedCandidate) return;
    const next = fillCubeFspGaps(selectedCandidate, options);
    if (next.placements.length === selectedCandidate.placements.length) {
      setMessage(`No additional square fits at the current minimum size, ${Math.max(1, Math.round(selectedCandidate.gridSize * options.minSizePercent / 100))} grid units, and maximum count. Try a smaller minimum or raise Maximum cubes.`);
      return;
    }
    markWorkspaceEdited();
    setUndoLayouts(history => [...history.slice(-49), selectedCandidate.placements.map(piece => ({ ...piece }))]);
    setRedoLayouts([]);
    setCandidates(current => current.map((candidate, index) => index === selectedIndex ? next : candidate));
    setLockedPieces(current => current.filter(index => index < selectedCandidate.placements.length));
    setMessage(`Added ${next.placements.length - selectedCandidate.placements.length} non-overlapping cubes into available gaps. Existing cubes were not moved.`);
  }, [markWorkspaceEdited, options, selectedCandidate, selectedIndex]);

  const startRelaxationSearch = useCallback(() => {
    if (!selectedCandidate) return;
    relaxationWorkerRef.current?.terminate();
    const id = ++relaxationIdRef.current;
    relaxationBaselineRef.current = selectedCandidate;
    relaxationCurrentRef.current = selectedCandidate;
    relaxationUndoSavedRef.current = false;
    const worker = new Worker(new URL('./cubeFspRelax.worker.ts', import.meta.url), { type: 'module' });
    relaxationWorkerRef.current = worker;
    setRelaxProgress('Starting enlarge/shrink search…');
    setMessage('Searching from the displayed arrangement. Appearance controls remain available; only a better valid layout replaces this one.');
    worker.onmessage = (event: MessageEvent<{
      type: 'progress' | 'result' | 'error';
      id: number;
      cycles?: number;
      bestCoverage?: number;
      bestCount?: number;
      candidate?: CubeFspCandidate;
      message?: string;
    }>) => {
      const result = event.data;
      if (result.id !== id) return;
      if (result.type === 'progress') {
        setRelaxProgress(`${result.cycles} cycles · best ${result.bestCount} cubes · ${((result.bestCoverage ?? 0) * 100).toFixed(1)}%`);
        if (result.candidate) {
          const currentBest = relaxationCurrentRef.current ?? relaxationBaselineRef.current;
          const improved = result.candidate.placements.length > (currentBest?.placements.length ?? 0)
            || result.candidate.coverage > (currentBest?.coverage ?? 0) + 1e-6;
          if (improved) {
            if (!relaxationUndoSavedRef.current && relaxationBaselineRef.current) {
              const baseline = relaxationBaselineRef.current;
              setUndoLayouts(history => [...history.slice(-49), baseline.placements.map(piece => ({ ...piece }))]);
              setRedoLayouts([]);
              relaxationUndoSavedRef.current = true;
            }
            relaxationCurrentRef.current = result.candidate;
          }
          setCandidates(current => current.map((candidate, index) => {
            if (index !== selectedIndex) return candidate;
            return improved ? result.candidate! : candidate;
          }));
        }
        return;
      }
      worker.terminate();
      relaxationWorkerRef.current = null;
      setRelaxProgress('');
      relaxationCurrentRef.current = null;
      relaxationBaselineRef.current = null;
      if (result.type === 'error' || !result.candidate) {
        setMessage(result.message ?? 'The enlarge/shrink search could not finish.');
        return;
      }
      const next = result.candidate;
      setMessage(`Background search completed at ${next.placements.length} cubes and ${(next.coverage * 100).toFixed(1)}% coverage. This heuristic does not prove a global optimum.`);
    };
    worker.onerror = () => {
      worker.terminate();
      relaxationWorkerRef.current = null;
      setRelaxProgress('');
      relaxationCurrentRef.current = null;
      relaxationBaselineRef.current = null;
      setMessage('The background search could not run. The displayed layout was preserved.');
    };
    worker.postMessage({ type: 'start', id, candidate: selectedCandidate, options, lockedIndices: lockedPieces });
  }, [lockedPieces, options, selectedCandidate, selectedIndex]);

  const stopRelaxationSearch = useCallback(() => {
    relaxationIdRef.current += 1;
    relaxationWorkerRef.current?.terminate();
    relaxationWorkerRef.current = null;
    setRelaxProgress('');
    relaxationCurrentRef.current = null;
    relaxationBaselineRef.current = null;
    setMessage('Background search stopped. The best completed layout remains displayed.');
  }, []);

  const restoreSolverWork = useCallback(() => {
    const backup = solverBackupRef.current;
    if (backup) {
      setCandidates(backup.candidates);
      setSelectedIndex(backup.selectedIndex);
      setSelectedPieces(backup.selectedPieces);
      setLockedPieces(backup.lockedPieces);
      setManualMode(backup.manualMode);
      setUndoLayouts(backup.undoLayouts);
      setRedoLayouts(backup.redoLayouts);
    }
    solverBackupRef.current = null;
    setPreviewingSolverCandidate(false);
  }, []);

  const startPackingSolverSearch = useCallback(async () => {
    if (!selectedCandidate || options.toroidal || previewingSolverCandidate) return;
    if (solverAbortRef.current) {
      solverAbortRef.current.abort();
      solverAbortRef.current = null;
    }
    const id = ++solverRunIdRef.current;
    const controller = new AbortController();
    solverAbortRef.current = controller;
    solverBestRef.current = null;
    setPackingSolverProgress('Starting PackingSolver…');
    setMessage('PackingSolver is searching in the background. Appearance controls remain available.');
    const startedAtRevision = solverRevisionRef.current;
    const solverOptions = { ...options, gridSize: selectedCandidate.gridSize };
    const solverLocked = selectedCandidate.placements.filter((_, index) => lockedPieces.includes(index));
    const solverLockedIndices = Array.from({ length: solverLocked.length }, (_, index) => index);
    solverLockedIndicesRef.current = solverLockedIndices;
    const requestedSeed = Math.floor(Math.random() * 0x1_0000_0000);
    try {
      const response = await fetch('/api/packing-solver/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          options: solverOptions,
          locked: solverLocked,
          seed: requestedSeed,
          timeLimitSeconds: 15,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || 'PackingSolver could not start.');
      }
      if (!response.body) throw new Error('PackingSolver did not open a results stream.');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      const finalMessageRef: { current: PackingSearchEvent | null } = { current: null };
      const processEvent = (event: PackingSearchEvent) => {
        if (id !== solverRunIdRef.current || controller.signal.aborted) return;
        if (event.type === 'status') {
          setPackingSolverProgress(event.message);
          return;
        }
        if (event.type === 'error') {
          finalMessageRef.current = event;
          return;
        }
        if (event.type === 'done') {
          finalMessageRef.current = event;
          return;
        }
        if (event.type !== 'solution') return;
        const candidate = createCubeFspCandidate(
          event.solution.placements.map(piece => ({ ...piece })),
          event.solution.count,
          solverOptions.gridSize,
          false,
          'fsp',
        );
        const best = solverBestRef.current;
        if (best && (candidate.coverage < best.coverage
          || (candidate.coverage === best.coverage && candidate.placements.length <= best.placements.length))) return;
        solverBestRef.current = candidate;
        if (solverRevisionRef.current === startedAtRevision && !solverBackupRef.current) {
          setCandidates([candidate]);
          setSelectedIndex(0);
          setSelectedPieces([0]);
          setLockedPieces(solverLockedIndices);
          setManualMode(false);
        } else {
          setSavedSolverCandidate(candidate);
          setSavedSolverLockedPieces(solverLockedIndices);
        }
        setPackingSolverProgress(
          `${candidate.placements.length} cubes · ${(candidate.coverage * 100).toFixed(1)}% covered · searching for improvements…`,
        );
      };
      while (true) {
        const { value, done } = await reader.read();
        pending += decoder.decode(value, { stream: !done });
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) {
          try { processEvent(JSON.parse(line) as PackingSearchEvent); }
          catch (error) {
            if (error instanceof SyntaxError) throw new Error('PackingSolver sent an unreadable result. Your packing was kept.');
            throw error;
          }
        }
        if (done) break;
      }
      if (pending.trim()) processEvent(JSON.parse(pending) as PackingSearchEvent);
      if (id !== solverRunIdRef.current || controller.signal.aborted) return;
      const completedCandidate = solverBestRef.current as CubeFspCandidate | null;
      if (finalMessageRef.current?.type === 'error') setMessage(finalMessageRef.current.message);
      else if (!completedCandidate) {
        setMessage('No layout met the current size and cube-count requirements. Your existing packing was kept.');
      } else if (solverRevisionRef.current === startedAtRevision && !solverBackupRef.current) {
        setMessage(`PackingSolver finished: ${completedCandidate.placements.length} cubes, ${(completedCandidate.coverage * 100).toFixed(1)}% covered. Try another method or change settings anytime.`);
      } else {
        setMessage('A later PackingSolver result is available. It did not replace your newer work.');
      }
    } catch (error) {
      if (!controller.signal.aborted && id === solverRunIdRef.current) {
        setMessage(error instanceof Error ? error.message : 'PackingSolver could not finish. Your layout was kept.');
      }
    } finally {
      if (id === solverRunIdRef.current) {
        setPackingSolverProgress('');
        solverAbortRef.current = null;
      }
    }
  }, [lockedPieces, options, previewingSolverCandidate, selectedCandidate]);

  const stopPackingSolverSearch = useCallback(() => {
    solverRunIdRef.current += 1;
    solverAbortRef.current?.abort();
    solverAbortRef.current = null;
    setPackingSolverProgress('');
    setMessage('PackingSolver search stopped. Your current work and any result already found are kept.');
  }, []);

  const previewSavedSolverResult = useCallback(() => {
    if (!savedSolverCandidate || previewingSolverCandidate) return;
    solverRevisionRef.current += 1;
    solverBackupRef.current = {
      candidates: [...candidates],
      selectedIndex,
      selectedPieces: [...selectedPieces],
      lockedPieces: [...lockedPieces],
      manualMode,
      undoLayouts: undoLayouts.map(layout => layout.map(piece => ({ ...piece }))),
      redoLayouts: redoLayouts.map(layout => layout.map(piece => ({ ...piece }))),
    };
    setCandidates([savedSolverCandidate]);
    setSelectedIndex(0);
    setSelectedPieces([0]);
    setLockedPieces(savedSolverLockedPieces);
    setManualMode(false);
    setPreviewingSolverCandidate(true);
  }, [candidates, lockedPieces, manualMode, previewingSolverCandidate, redoLayouts, savedSolverCandidate, savedSolverLockedPieces, selectedIndex, selectedPieces, undoLayouts]);

  const acceptPreviewedSolverResult = useCallback(() => {
    if (!previewingSolverCandidate || !selectedCandidate) return;
    const backup = solverBackupRef.current;
    solverRevisionRef.current += 1;
    setUndoLayouts(history => [...history.slice(-49), ...(backup?.candidates[backup.selectedIndex]
      ? [backup.candidates[backup.selectedIndex].placements.map(piece => ({ ...piece }))]
      : [])]);
    setRedoLayouts([]);
    setCandidates([selectedCandidate]);
    setSelectedIndex(0);
    setSelectedPieces([0]);
    setManualMode(false);
    solverBackupRef.current = null;
    setPreviewingSolverCandidate(false);
    setSavedSolverCandidate(null);
    setSavedSolverLockedPieces([]);
    setMessage(`PackingSolver result adopted: ${selectedCandidate.placements.length} cubes, ${(selectedCandidate.coverage * 100).toFixed(1)}% covered. Undo restores the previous layout.`);
  }, [previewingSolverCandidate, selectedCandidate]);

  const dismissSavedSolverResult = useCallback(() => {
    setSavedSolverCandidate(null);
    setSavedSolverLockedPieces([]);
    if (previewingSolverCandidate) restoreSolverWork();
  }, [previewingSolverCandidate, restoreSolverWork]);

  const toggleSelectedLocks = useCallback(() => {
    if (!selectedPieces.length) return;
    markWorkspaceEdited();
    const allLocked = selectedPieces.every(index => lockedPieces.includes(index));
    setLockedPieces(current => allLocked
      ? current.filter(index => !selectedPieces.includes(index))
      : Array.from(new Set([...current, ...selectedPieces])));
  }, [lockedPieces, markWorkspaceEdited, selectedPieces]);

  const selectLayout = useCallback((index: number) => {
    markWorkspaceEdited();
    setSelectedIndex(index);
    setSelectedPieces([0]);
    setLockedPieces([]);
    setUndoLayouts([]);
    setRedoLayouts([]);
    setManualMode(false);
  }, [markWorkspaceEdited]);

  useEffect(() => {
    setControlHost(document.getElementById('cube-fsp-control-slot'));
    setPhotoHost(document.getElementById('cube-fsp-photo-slot'));
  }, []);

  const generate = useCallback(async () => {
    markWorkspaceEdited();
    setIsGenerating(true);
    setMessage('');
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    try {
      const nextCandidates = generateCubeFspCandidates(options, 4);
      if (!nextCandidates.length) {
        setCandidates([]);
        setGeneratedOptions({ ...options });
        setSelectedIndex(0);
        setLockedPieces([]);
        setSelectedPieces([]);
        setUndoLayouts([]);
        setRedoLayouts([]);
        setManualMode(false);
        setMessage('No layouts were found. Widen the size range or lower the minimum count.');
      } else {
        setCandidates(nextCandidates);
        setGeneratedOptions({ ...options });
        setSelectedIndex(0);
        setLockedPieces([]);
        setSelectedPieces([0]);
        setUndoLayouts([]);
        setRedoLayouts([]);
        setManualMode(false);
        const best = nextCandidates[0];
        setMessage(best.placements.length < options.minPieces
          ? `Best found: ${best.placements.length} cubes, below your minimum of ${options.minPieces}. Try smaller sizes or enable toroidal wrapping.`
          : `Best found: ${best.placements.length} cubes. This bounded search does not prove a global minimum.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The layout search could not finish.');
    } finally {
      setIsGenerating(false);
    }
  }, [markWorkspaceEdited, options]);

  const optionsChanged = selectedCandidate?.source === 'fsp' && generatedOptions !== null && (
    generatedOptions.minPieces !== options.minPieces
    || generatedOptions.maxPieces !== options.maxPieces
    || generatedOptions.minSizePercent !== options.minSizePercent
    || generatedOptions.maxSizePercent !== options.maxSizePercent
    || generatedOptions.favorLarge !== options.favorLarge
    || generatedOptions.distinctSizes !== options.distinctSizes
    || generatedOptions.toroidal !== options.toroidal
  );

  const stopSearch = useCallback(() => {
    searchIdRef.current++;
    workerRef.current?.terminate();
    workerRef.current = null;
    setIsGenerating(false);
    setSearchProgress('');
    setMessage('Search stopped. Previously displayed layouts were kept; this is not a proof of impossibility.');
  }, []);

  const showPerfect21 = useCallback(() => {
    markWorkspaceEdited();
    workerRef.current?.terminate();
    workerRef.current = null;
    searchIdRef.current++;
    setIsGenerating(false);
    setSearchProgress('');
    setCandidates([KNOWN_PERFECT_21]);
    setSelectedIndex(0);
    setSelectedPieces([0]);
    setLockedPieces([]);
    setUndoLayouts([]);
    setRedoLayouts([]);
    setManualMode(false);
    setMessage('Known perfect layout: 21 distinct squares, fully verified. This preset was not newly searched.');
  }, [markWorkspaceEdited]);

  const startExactSearch = useCallback((sixSquareDemo = false) => {
    markWorkspaceEdited();
    workerRef.current?.terminate();
    const id = ++searchIdRef.current;
    const boardSize = sixSquareDemo ? 3 : exactBoardSize;
    const allowedSizes = sixSquareDemo ? [1, 2] : exactSizes.trim().split(/[\s,;]+/).map(Number);
    if (!allowedSizes.length || allowedSizes.some((size) =>
      !Number.isInteger(size) || size < 1 || size >= boardSize)) {
      setMessage(`Enter whole-number sizes from 1 to ${boardSize - 1}, separated by commas.`);
      return;
    }
    if (sixSquareDemo) {
      setSearchMode('exact');
      setExactBoardSize(3);
      setExactSizes('1, 2');
      setExactMinimum(6);
      setExactMaximum(6);
      setExactDistinct(false);
    }
    const config: ExactSquareSearchConfig = {
      boardSize,
      allowedSizes,
      minPieces: sixSquareDemo ? 6 : exactMinimum,
      maxPieces: sixSquareDemo ? 6 : exactMaximum,
      distinctSizes: sixSquareDemo ? false : exactDistinct,
      maxNodes: EXACT_SEARCH_NODE_LIMIT,
      maxLayouts: 4,
    };
    setIsGenerating(true);
    setMessage('Searching exact tilings. The old layout stays visible until a verified solution is found.');
    setSearchProgress('Starting backtracking search…');
    const worker = new Worker(new URL('./cubeFspExact.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<ExactWorkerResponse>) => {
      if (id !== searchIdRef.current || event.data.id !== id) return;
      const response = event.data;
      if (response.type === 'progress') {
        setSearchProgress(`${response.visitedNodes.toLocaleString()} search states · trying ${response.targetPieces} pieces`);
        return;
      }
      worker.terminate();
      workerRef.current = null;
      setIsGenerating(false);
      setSearchProgress('');
      if (response.type === 'error') {
        setMessage(response.message);
        return;
      }
      const result = response.result;
      if (result.candidates.length) {
        markWorkspaceEdited();
        setCandidates(result.candidates);
        setSelectedIndex(0);
        setSelectedPieces([0]);
        setLockedPieces([]);
        setUndoLayouts([]);
        setRedoLayouts([]);
        setManualMode(false);
        setMessage(`${result.candidates.length} verified exact layout${result.candidates.length === 1 ? '' : 's'} found after ${result.visitedNodes.toLocaleString()} search states. Each covers 100% without overlaps. ${result.exhausted ? '' : 'Search budget reached; more solutions may exist.'}`);
      } else {
        setMessage(result.exhausted
          ? `No exact tiling exists within these integer sizes and piece-count limits (${result.visitedNodes.toLocaleString()} states checked). Previous layout kept.`
          : `Stopped at the ${EXACT_SEARCH_NODE_LIMIT.toLocaleString()}-state safety budget. No exact layout found yet—not a proof of impossibility. Previous layout kept.`);
      }
    };
    worker.onerror = () => {
      if (id !== searchIdRef.current) return;
      worker.terminate();
      workerRef.current = null;
      setIsGenerating(false);
      setSearchProgress('');
      setMessage('The exact-search worker could not run. Your previous layout was kept.');
    };
    worker.postMessage({ type: 'search', id, config });
  }, [exactBoardSize, exactSizes, exactMinimum, exactMaximum, exactDistinct, markWorkspaceEdited]);

  useEffect(() => () => {
    searchIdRef.current++;
    workerRef.current?.terminate();
    relaxationIdRef.current++;
    relaxationWorkerRef.current?.terminate();
  }, []);

  useEffect(() => {
    onLayerChange(open ? selectedCandidate : null, photo, viewMode, exploded);
  }, [open, selectedCandidate, photo, viewMode, exploded, onLayerChange]);

  const updateOption = useCallback(<K extends keyof CubeFspOptions>(
    key: K,
    value: CubeFspOptions[K],
  ) => {
    markWorkspaceEdited();
    setOptions((current) => ({ ...current, [key]: value }));
  }, [markWorkspaceEdited]);

  const handlePhoto = useCallback(async (file: File | undefined) => {
    if (!file) return;
    try {
      const source = await decodePhotoSource(file);
      const largestSide = Math.max(source.width, source.height);
      const scale = Math.min(1, 2048 / Math.max(1, largestSide));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(source.width * scale));
      canvas.height = Math.max(1, Math.round(source.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('This browser could not prepare the photo texture.');
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      if ('close' in source && typeof source.close === 'function') source.close();
      setPhoto(canvas);
      setPhotoName(file.name);
      setMessage('Separate cube-face photo loaded.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The photo could not be loaded.');
    }
  }, []);

  const candidateSummary = useMemo(() => {
    if (!selectedCandidate) return null;
    return {
      count: selectedCandidate.placements.length,
      coverage: selectedCandidate.coverage === 1 ? '100' : (selectedCandidate.coverage * 100).toFixed(1),
      regions: selectedCandidate.negativeRegionCount,
    };
  }, [selectedCandidate]);

  return (
    <>
      <style>{`
        .cube-fsp-preview {
          grid-column: 1; width: 100%; height: 100%; min-width: 0; min-height: 0;
          container-type: size;
          color: #e5eee9; font-family: Inter, ui-sans-serif, system-ui, sans-serif;
        }
        .cube-fsp-preview {
          min-width: 0; min-height: 0; border: 1px solid rgba(153,184,171,.18);
          border-radius: 16px; background: rgba(3,10,12,.54);
        }
        .cube-fsp-preview {
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 12px; padding: clamp(12px, 2vw, 22px); overflow: hidden;
          container-type: size;
        }
        .cube-fsp-heading { width: 100%; display: flex; align-items: end; justify-content: space-between; gap: 10px; }
        .cube-fsp-heading h1 { margin: 0; color: #e5eee9; font: 500 clamp(19px, 2.4vw, 27px) Georgia, serif; }
        .cube-fsp-heading p { margin: 5px 0 0; color: #8da39b; font-size: 11px; line-height: 1.45; }
        .cube-fsp-mode-badge {
          padding: 6px 9px; border: 1px solid rgba(102,210,181,.28); border-radius: 999px;
          color: #a8d9c8; white-space: nowrap; font: 9px ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .cube-fsp-square {
          position: relative; width: min(100%, calc(100cqh - 100px)); max-width: 100%;
          aspect-ratio: 1; flex: 0 1 auto; overflow: hidden;
          border: 1px solid rgba(102,210,181,.35); border-radius: 5px;
          box-shadow: 0 18px 48px rgba(0,0,0,.28), 0 0 24px rgba(43,156,130,.08);
          background: #10181b;
        }
        .cube-fsp-square canvas { display: block; width: 100%; height: 100%; touch-action: none; }
        .cube-fsp-stats {
          width: min(100%, 540px); display: flex; flex-wrap: wrap; justify-content: space-between;
          gap: 8px 16px; color: #91a79e; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .cube-fsp-candidates { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; width: 100%; }
        .cube-fsp-candidates button, .cube-fsp-view button, .cube-fsp-exit {
          min-height: 40px; border: 1px solid rgba(168,201,188,.2); border-radius: 7px;
          padding: 0 10px; background: #102024; color: #b9ccc3; cursor: pointer;
          font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; touch-action: manipulation;
        }
        .cube-fsp-candidates button[aria-pressed="true"], .cube-fsp-view button[aria-pressed="true"] {
          border-color: rgba(95,205,177,.48); background: rgba(35,127,107,.42); color: #f4fff9;
        }
        .cube-fsp-candidates button:disabled { opacity: .45; cursor: default; }
        .cube-fsp-candidates button { text-align: left; padding-block: 5px; }
        .cube-fsp-candidates small { display: block; margin-top: 3px; color: #a5b9b0; font-size: 9px; }
        .cube-fsp-exact-input {
          width: 100%; min-height: 40px; padding: 7px 9px; box-sizing: border-box;
          color: #d1e3db; background: #102024; border: 1px solid #31524a; border-radius: 6px;
        }
        .cube-fsp-menu select { color-scheme: dark; }
        .cube-fsp-attribution { grid-column: 1 / -1; color: #94b7a8; font-size: 10px; line-height: 1.6; }
        .cube-fsp-attribution a { color: #9ee0c9; text-decoration: underline; }
        .cube-fsp-manual-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
        .cube-fsp-menu-body .cube-fsp-manual-actions button {
          min-height: 38px; padding: 6px 9px; border: 1px solid rgba(40,19,8,.35);
          border-radius: 6px; color: #281308; background: rgba(255,222,178,.38);
          font: 650 11px ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .cube-fsp-menu-body .cube-fsp-manual-actions button:disabled { opacity: .45; }
        .cube-fsp-menu {
          width: 100%; min-width: 0; color: #281308; background: #d97835;
          border: 1px solid #f4ae67; border-radius: 9px; overflow: hidden;
        }
        .cube-fsp-menu > summary {
          display: flex; align-items: center; gap: 8px; min-height: 40px;
          padding: 10px; background: #e47b28; color: #281308;
          cursor: pointer; font-size: 13px; font-weight: 750;
          list-style: none; user-select: none;
        }
        .cube-fsp-menu > summary::-webkit-details-marker { display: none; }
        .cube-fsp-menu > summary::before { content: '▾'; font-size: 19px; flex: 0 0 auto; }
        .cube-fsp-menu[open] > summary::before { content: '▴'; }
        .cube-fsp-menu > summary:focus-visible { outline: 2px solid #75320f; outline-offset: 3px; }
        .cube-fsp-menu-body {
          display: grid; gap: 0; padding: 0 10px 8px; border-radius: 9px;
          background: #d97835; color: #281308;
        }
        .cube-fsp-menu-body .cube-fsp-range-head,
        .cube-fsp-menu-body .cube-fsp-toggle,
        .cube-fsp-menu-body .cube-fsp-toggle small,
        .cube-fsp-menu-body .cube-fsp-help,
        .cube-fsp-menu-body .cube-fsp-message,
        .cube-fsp-menu-body .cube-fsp-stats,
        .cube-fsp-menu-body .cube-fsp-section-title,
        .cube-fsp-menu-body output { color: #281308; }
        .cube-fsp-menu-body .cube-fsp-section { border-color: rgba(255,231,211,.24); }
        .cube-fsp-section { display: grid; gap: 12px; padding: 15px 0; border-top: 1px solid rgba(153,184,171,.14); }
        .cube-fsp-section:first-of-type { margin-top: 12px; }
        .cube-fsp-section-title { color: #79baa4; font: 9px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .12em; text-transform: uppercase; }
        .cube-fsp-range { display: grid; gap: 5px; }
        .cube-fsp-range-head { display: flex; justify-content: space-between; gap: 8px; color: #c3d3cc; font-size: 11px; }
        .cube-fsp-range output { color: #79cfb4; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; }
        .cube-fsp-range input { width: 100%; margin: 0; accent-color: #55b8a3; touch-action: pan-y; }
        .cube-fsp-toggle { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: #c3d3cc; font-size: 11px; }
        .cube-fsp-toggle small { display: block; margin-top: 3px; color: #80968e; font-size: 9px; line-height: 1.4; }
        .cube-fsp-toggle input { width: 17px; height: 17px; accent-color: #55b8a3; }
        .cube-fsp-select-photo, .cube-fsp-generate {
          width: 100%; min-height: 39px; border-radius: 8px; border: 1px solid rgba(168,201,188,.22);
          padding: 0 10px; background: #152527; color: #d1e3db; cursor: pointer; font-size: 11px;
        }
        .cube-fsp-generate { border-color: #318f79; background: #176a5b; color: #f1fff8; font-weight: 700; }
        .cube-fsp-generate:disabled { opacity: .55; cursor: wait; }
        .cube-fsp-help, .cube-fsp-message { color: #849b92; font-size: 9px; line-height: 1.5; }
        .cube-fsp-message { color: #a8d9c8; }
        .cube-fsp-view { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
        .cube-fsp-file { display: none; }
        .cube-fsp-menu button:focus-visible, .cube-fsp-menu input:focus-visible, .cube-fsp-menu select:focus-visible {
          outline: 2px solid #ffd2a4; outline-offset: 2px;
        }
        @media (max-width: 860px) {
          .cube-fsp-preview { padding: 8px; gap: 7px; }
          .cube-fsp-heading p { display: none; }
          .cube-fsp-square { width: min(100%, calc(100cqh - 90px)); }
          .cube-fsp-section { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .cube-fsp-section-title, .cube-fsp-generate, .cube-fsp-view, .cube-fsp-message, .cube-fsp-help { grid-column: 1 / -1; }
        }
        @media (max-width: 520px) and (min-height: 600px) {
          .cube-fsp-heading h1 { font-size: 20px; }
          .cube-fsp-mode-badge { font-size: 8px; }
          .cube-fsp-stats { font-size: 9px; }
          .cube-fsp-square { width: min(100%, calc(100cqh - 80px)); }
        }
        @media (max-width: 860px) and (max-height: 520px) {
          .cube-fsp-preview { padding: 8px; }
          .cube-fsp-square { width: min(100%, calc(100cqh - 72px)); }
          .cube-fsp-section { grid-template-columns: minmax(0, 1fr); }
        }
      `}</style>

      {open && photoHost && createPortal(
        <>
          <input
            ref={photoInputRef}
            className="cube-fsp-file"
            type="file"
            accept="image/*"
            aria-label="Choose a separate photo texture for every cube face"
            onChange={(event) => {
              void handlePhoto(event.currentTarget.files?.[0]);
              event.currentTarget.value = '';
            }}
          />
          <button className="surface-tool-button" type="button"
            onPointerDown={event => event.stopPropagation()}
            onClick={() => photoInputRef.current?.click()}
            title="Choose an image from Photos or files; stretched across every cube face">
            {photoName ? `Cube photo: ${photoName}` : 'Cube photo · Photos / Files'}
          </button>
          {photo && <button className="surface-tool-button" type="button"
            onPointerDown={event => event.stopPropagation()}
            onClick={() => { setPhoto(null); setPhotoName(''); }}>
            Clear cube photo
          </button>}
        </>,
        photoHost,
      )}

      {controlHost && createPortal(
        <details
          className="cube-fsp-menu"
          open={open}
          onPointerDown={event => event.stopPropagation()}
          onPointerMove={event => event.stopPropagation()}
          onPointerUp={event => event.stopPropagation()}
          onWheel={event => event.stopPropagation()}
        >
          <summary
            onClick={(event) => {
              event.preventDefault();
              onOpenChange(!open);
            }}
          >
            Cube fuzzy shape packing
          </summary>
          <div className="cube-fsp-menu-body">
        <div className="cube-fsp-stats">
          {candidateSummary ? (
            <>
              <span>{candidateSummary.count} cubes</span>
              <span>{candidateSummary.coverage}% covered</span>
              <span>{candidateSummary.regions} uncovered region{candidateSummary.regions === 1 ? '' : 's'}</span>
            </>
          ) : <span>Generate layouts to begin</span>}
        </div>
        <div className="cube-fsp-candidates" aria-label="Generated candidates">
          {candidates.map((candidate, index) => (
            <button key={`${candidate.placements.length}-${candidate.coverage}-${index}`}
              type="button" aria-pressed={selectedIndex === index}
              disabled={Boolean(relaxProgress)}
              onClick={() => selectLayout(index)}
              aria-label={`Show layout ${index + 1}: ${candidate.placements.length} cubes, ${Math.round(candidate.coverage * 100)} percent covered`}>
              Layout {index + 1} · {candidate.placements.length} cubes
              <small>{(candidate.coverage * 100).toFixed(candidate.coverage === 1 ? 0 : 1)}% covered · {candidate.source === 'fsp' ? 'FSP' : candidate.source === 'known' ? 'known preset' : 'exact'}</small>
            </button>
          ))}
        </div>
        {savedSolverCandidate && !previewingSolverCandidate && (
          <button type="button" className="cube-fsp-generate" onClick={previewSavedSolverResult}>
            Saved result available · {savedSolverCandidate.placements.length} cubes · {(savedSolverCandidate.coverage * 100).toFixed(1)}% covered
          </button>
        )}
        {previewingSolverCandidate && selectedCandidate && (
          <section className="cube-fsp-section" aria-label="Saved packing preview">
            <div className="cube-fsp-section-title">Previewing saved result</div>
            <div className="cube-fsp-help">
              {selectedCandidate.placements.length} cubes · {(selectedCandidate.coverage * 100).toFixed(1)}% covered.
              Your previous work and camera position are still available.
            </div>
            <div className="cube-fsp-manual-actions">
              <button type="button" onClick={restoreSolverWork}>Back to my work</button>
              <button type="button" onClick={acceptPreviewedSolverResult}>Use this result</button>
              <button type="button" onClick={dismissSavedSolverResult}>Discard</button>
            </div>
          </section>
        )}
        <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">Start here</div>
          <button type="button" className="cube-fsp-select-photo" onClick={showPerfect21} disabled={isGenerating || Boolean(relaxProgress)}>
            Show known perfect 21
          </button>
          <button type="button" className="cube-fsp-select-photo" onClick={() => startExactSearch(true)} disabled={isGenerating || Boolean(relaxProgress)}>
            Solve six-square example
          </button>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head">Search method</span>
            <select className="cube-fsp-exact-input" aria-label="Search method" value={searchMode}
              disabled={isGenerating || Boolean(relaxProgress)} onChange={(event) => setSearchMode(event.currentTarget.value as 'exact' | 'fsp' | 'solver')}>
              <option value="exact">Exact tiling — backtracking</option>
              <option value="fsp">Fuzzy size packing — approximate</option>
              <option value="solver">PackingSolver — guided search</option>
            </select>
          </label>
          <div className="cube-fsp-help">
            The 21-square button loads a known solution. The six-square button runs the actual solver.
            All layouts drive the same 3D cube layer and separate photo texture.
          </div>
        </section>

        {searchMode === 'exact' && (
          <section className="cube-fsp-section">
            <div className="cube-fsp-section-title">Exact integer-square search</div>
            <label className="cube-fsp-range">
              <span className="cube-fsp-range-head"><span>Parent side in grid units</span><output>{exactBoardSize}</output></span>
              <input aria-label="Exact parent side" type="range" min="3" max="32" step="1"
                value={exactBoardSize} disabled={isGenerating || Boolean(relaxProgress)}
                onChange={(event) => setExactBoardSize(Number(event.currentTarget.value))} />
            </label>
            <label className="cube-fsp-range">
              <span className="cube-fsp-range-head">Allowed square side lengths</span>
              <input className="cube-fsp-exact-input" aria-label="Allowed square sizes" type="text"
                value={exactSizes} disabled={isGenerating || Boolean(relaxProgress)}
                onChange={(event) => setExactSizes(event.currentTarget.value)} />
            </label>
            <label className="cube-fsp-range">
              <span className="cube-fsp-range-head"><span>Minimum exact pieces</span><output>{exactMinimum}</output></span>
              <input aria-label="Minimum exact pieces" type="range" min="2" max="256" step="1"
                value={exactMinimum} disabled={isGenerating || Boolean(relaxProgress)}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  setExactMinimum(value); setExactMaximum((current) => Math.max(current, value));
                }} />
            </label>
            <label className="cube-fsp-range">
              <span className="cube-fsp-range-head"><span>Maximum exact pieces</span><output>{exactMaximum}</output></span>
              <input aria-label="Maximum exact pieces" type="range" min="2" max="256" step="1"
                value={exactMaximum} disabled={isGenerating || Boolean(relaxProgress)}
                onChange={(event) => {
                  const value = Number(event.currentTarget.value);
                  setExactMaximum(value); setExactMinimum((current) => Math.min(current, value));
                }} />
            </label>
            <label className="cube-fsp-toggle">
              <span>Require all different sizes<small>Strict constraint, not a preference. Can make the selected grid impossible.</small></span>
              <input type="checkbox" checked={exactDistinct} disabled={isGenerating || Boolean(relaxProgress)}
                onChange={(event) => setExactDistinct(event.currentTarget.checked)} />
            </label>
            <button type="button" className="cube-fsp-generate" disabled={isGenerating || Boolean(relaxProgress)} onClick={() => startExactSearch()}>
              {isGenerating ? 'Searching exact tilings…' : 'Search exact tilings'}
            </button>
          {isGenerating && (
              <button type="button" className="cube-fsp-select-photo" onClick={stopSearch}>Stop search</button>
            )}
            <div className="cube-fsp-help">
              Tries lower piece counts first and keeps up to four solutions. Each complete result is checked for overlaps and full coverage.
              Safety budget: {EXACT_SEARCH_NODE_LIMIT.toLocaleString()} search states. Bounded square only; toroidal exact search is not implemented.
              The 21-square preset uses its original 112-unit grid, independently of these search controls.
            </div>
          </section>
        )}

        {(searchMode === 'fsp' || searchMode === 'solver') && <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">Search range</div>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head"><span>Minimum cubes</span><output>{options.minPieces}</output></span>
            <input
              type="range" min="3" max="256" step="1" value={options.minPieces} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('minPieces', Math.min(Number(event.currentTarget.value), options.maxPieces))}
            />
          </label>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head"><span>Maximum cubes</span><output>{options.maxPieces}</output></span>
            <input
              type="range" min="3" max="256" step="1" value={options.maxPieces} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('maxPieces', Math.max(Number(event.currentTarget.value), options.minPieces))}
            />
          </label>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head"><span>Smallest cube</span><output>{options.minSizePercent}%</output></span>
            <input
              type="range" min="3" max="30" step="1" value={options.minSizePercent} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('minSizePercent', Math.min(Number(event.currentTarget.value), options.maxSizePercent))}
            />
          </label>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head"><span>Largest cube</span><output>{options.maxSizePercent}%</output></span>
            <input
              type="range" min="8" max="45" step="1" value={options.maxSizePercent} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('maxSizePercent', Math.max(Number(event.currentTarget.value), options.minSizePercent))}
            />
          </label>
          <label className="cube-fsp-range">
            <span className="cube-fsp-range-head"><span>Favor larger sizes</span><output>{options.favorLarge}%</output></span>
            <input
              type="range" min="0" max="100" step="1" value={options.favorLarge} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('favorLarge', Number(event.currentTarget.value))}
            />
          </label>
          <label className="cube-fsp-toggle">
            <span>{searchMode === 'solver' ? 'Require different sizes' : 'Prefer distinct sizes'}
              <small>{searchMode === 'solver' ? 'Strict for this solver; repeated sizes are excluded.' : 'Each cube uses a different grid size when possible.'}</small></span>
              <input
                type="checkbox" checked={options.distinctSizes} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('distinctSizes', event.currentTarget.checked)}
            />
          </label>
          <label className="cube-fsp-toggle">
            <span>Toroidal edge wrapping<small>Opposite edges connect; this is not a curved doughnut mesh.</small></span>
              <input
                type="checkbox" checked={options.toroidal} disabled={Boolean(relaxProgress)}
              onChange={(event) => updateOption('toroidal', event.currentTarget.checked)}
            />
          </label>
          {searchMode === 'fsp' && <>
            <button type="button" className="cube-fsp-generate" onClick={generate} disabled={isGenerating || Boolean(relaxProgress)}>
              {isGenerating ? 'Searching…' : 'Generate up to 4 approximate layouts'}
            </button>
            <div className="cube-fsp-help">
              Best found by a bounded randomized search. FSP prevents overlaps; it does not prove the global minimum.
            </div>
          </>}
        </section>}

        {searchMode === 'solver' && <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">PackingSolver search</div>
          <div className="cube-fsp-help">
            Uses PackingSolver to place the sizes from your current cube range inside the current square. Minimum/Maximum cubes, size range, large-size preference, different sizes, and locked cubes are applied. A search can keep improving for up to 15 seconds.
            {options.toroidal ? ' Turn off toroidal wrapping to use this bounded-square solver.' : ''}
          </div>
          {packingSolverProgress
            ? <button type="button" className="cube-fsp-select-photo" onClick={stopPackingSolverSearch}>
              Stop PackingSolver search
            </button>
            : <button type="button" className="cube-fsp-generate"
              disabled={!selectedCandidate || options.toroidal || previewingSolverCandidate}
              onClick={startPackingSolverSearch}>
              Run optional PackingSolver search
            </button>}
          {packingSolverProgress && <p className="cube-fsp-message" role="status">{packingSolverProgress}</p>}
        </section>}

        <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">Manual packing</div>
          <button type="button" className="cube-fsp-select-photo"
            aria-pressed={manualMode} disabled={!selectedCandidate || isGenerating || Boolean(relaxProgress)}
            onClick={() => {
              setManualMode(value => !value);
              if (!manualMode) {
                setViewMode('face');
                setExploded(0);
              }
            }}>
            {manualMode ? 'Finish manual editing' : 'Edit this packing manually'}
          </button>
          {manualMode && selectedCandidate && <>
            <label className="cube-fsp-range">
              <span className="cube-fsp-range-head">Select cubes · locked pieces are protected</span>
              <select
                aria-label="Select cubes to edit"
                multiple
                size={Math.min(6, Math.max(3, selectedCandidate.placements.length))}
                value={selectedPieces.map(String)}
                onChange={event => setSelectedPieces(
                  Array.from(event.currentTarget.selectedOptions, option => Number(option.value)),
                )}
                style={{ width: '100%', minHeight: 80 }}
              >
                {selectedCandidate.placements.map((piece, index) => (
                  <option key={index} value={index}>
                    Cube {index + 1} · {piece.size} units{lockedPieces.includes(index) ? ' · locked' : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="cube-fsp-manual-actions">
              <button type="button" onClick={() => setSelectedPieces(selectedCandidate.placements.map((_, index) => index))}>Select all</button>
              <button type="button" onClick={() => setSelectedPieces([])}>Clear selection</button>
            </div>
            <div className="cube-fsp-manual-actions" role="group" aria-label="Move selected cubes">
              <button type="button" aria-label="Move cubes left" disabled={!selectedPieces.length || selectedPieces.some(index => lockedPieces.includes(index))} onClick={() => moveSelectedPieces(-1, 0)}>←</button>
              <button type="button" aria-label="Move cubes up" disabled={!selectedPieces.length || selectedPieces.some(index => lockedPieces.includes(index))} onClick={() => moveSelectedPieces(0, -1)}>↑</button>
              <button type="button" aria-label="Move cubes down" disabled={!selectedPieces.length || selectedPieces.some(index => lockedPieces.includes(index))} onClick={() => moveSelectedPieces(0, 1)}>↓</button>
              <button type="button" aria-label="Move cubes right" disabled={!selectedPieces.length || selectedPieces.some(index => lockedPieces.includes(index))} onClick={() => moveSelectedPieces(1, 0)}>→</button>
            </div>
            <div className="cube-fsp-manual-actions" role="group" aria-label="Resize and protect selected cubes">
              <button type="button" disabled={selectedPieces.length !== 1 || lockedPieces.includes(selectedPieces[0])} onClick={() => resizeSelectedPiece(-1)}>Shrink 1</button>
              <button type="button" disabled={selectedPieces.length !== 1 || lockedPieces.includes(selectedPieces[0])} onClick={() => resizeSelectedPiece(1)}>Grow 1</button>
              <button type="button" disabled={!selectedPieces.length} onClick={toggleSelectedLocks}>
                {selectedPieces.length && selectedPieces.every(index => lockedPieces.includes(index)) ? 'Unlock' : 'Lock'}
              </button>
            </div>
            <div className="cube-fsp-manual-actions">
              <button type="button" disabled={!undoLayouts.length} onClick={undoManualChange}>Undo</button>
              <button type="button" disabled={!redoLayouts.length} onClick={redoManualChange}>Redo</button>
              <button type="button" disabled={Boolean(relaxProgress)} onClick={fillGaps}>Fill remaining gaps</button>
            </div>
            <div className="cube-fsp-help">
              Moves are one grid unit and only commit when all cubes remain inside the boundary without overlap. Resize one selected cube at a time. Fill holds existing cubes still and inserts the largest allowed smaller squares that fit until the minimum size or Maximum cubes is reached.
            </div>
          </>}
        </section>

        <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">Enlarge/shrink search</div>
          <div className="cube-fsp-help">
            Starts from this layout, cycles through gradual and deep shrink phases, tries horizontal/vertical shifts, grows pieces where they fit, then fills gaps. Every accepted layout stays axis-aligned, inside the square, and non-overlapping.
          </div>
          {relaxProgress
            ? <button type="button" className="cube-fsp-select-photo" onClick={stopRelaxationSearch}>
              Stop background search
            </button>
            : <button type="button" className="cube-fsp-generate"
              disabled={!selectedCandidate || isGenerating} onClick={startRelaxationSearch}>
              Start background packing search
            </button>}
          {relaxProgress && <p className="cube-fsp-message" role="status">{relaxProgress}</p>}
          <div className="cube-fsp-help">
            Better valid layouts appear as they are found, so you can keep adjusting photos and appearance. Stop preserves the best one found. This heuristic does not prove a perfect or globally optimal solution.
          </div>
        </section>

        <div className="cube-fsp-message" role="status" aria-live="polite">
          {searchProgress && <p>{searchProgress}</p>}
          {message}{optionsChanged ? ' FSP controls changed; generate again to apply them.' : ''}
        </div>

        <section className="cube-fsp-section">
          <div className="cube-fsp-section-title">View</div>
          <div className="cube-fsp-view" role="group" aria-label="Packing display">
            <button
              type="button"
              aria-pressed={viewMode === 'face'}
              onClick={() => {
                setViewMode('face');
                onFaceOnReset?.(viewMode);
              }}
            >
              Face-on
            </button>
            <button type="button" aria-pressed={viewMode === 'inspect'} onClick={() => setViewMode('inspect')}>3D inspect</button>
            <button type="button" aria-pressed={viewMode === 'negative'} onClick={() => setViewMode('negative')}>Leftovers</button>
          </div>
          <div className="cube-fsp-help">
            Actual cubes with depth equal to their footprint size. Use Graham Bell’s shared camera, rotation, depth of field, and opacity controls.
          </div>
          {viewMode === 'inspect' && <label className="cube-fsp-help">
            Exploded view <output>{exploded}%</output>
            <input
              aria-label="Exploded view"
              type="range" min={0} max={200} step={1} value={exploded}
              style={{ width: '100%' }}
              onChange={event => setExploded(Number(event.target.value))}
            />
            Display only: spreads cube centers apart without resizing cubes or changing the packing.
          </label>}
        </section>

        <p className="cube-fsp-help">The separate cube photo picker is above the canvas beside Export image. Images stretch across all six faces without margin bands. Repeat and scale use Graham Bell’s shared controls.</p>
        <details className="cube-fsp-attribution">
          <summary>Solver sources and MIT licenses</summary>
          <p>The optional PackingSolver search is powered by <a href="https://github.com/fontanf/packingsolver" target="_blank" rel="noreferrer">PackingSolver by Florian Fontan</a>.
            Its MIT notice and dependency acknowledgements are <a href="/licenses/packing-solver.txt" target="_blank" rel="noreferrer">available here</a>.</p>
          <p>Exact search adapted from <a href="https://github.com/MIT-CompGeom/tiling-rectangles-with-squares" target="_blank" rel="noreferrer">MIT Computational Geometry</a>,
            copyright 2023 Jayson Lynch and Erik Demaine. Known 21-square data from <a href="https://github.com/tetunori/minimalPerfectSquaredSquares" target="_blank" rel="noreferrer">Tetsunori Nakayama’s mPSS</a>,
            copyright 2021 Tetsunori NAKAYAMA.</p>
          <pre style={{ whiteSpace: 'pre-wrap', fontSize: 9 }}>
            {`MIT License\n\nCopyright (c) 2023 Jayson Lynch and Erik Demaine\nCopyright (c) 2021 Tetsunori NAKAYAMA\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`}
          </pre>
        </details>
          </div>
        </details>,
        controlHost,
      )}
    </>
  );
}
