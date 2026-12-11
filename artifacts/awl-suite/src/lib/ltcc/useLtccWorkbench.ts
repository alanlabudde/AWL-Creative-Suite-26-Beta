import { useEffect, useMemo, useRef, useState } from 'react';
import type { Graph } from '../conway-way/geometry';
import { graphToLtccMesh } from './bridge';
import { placeStrands, strandsForMesh } from './strands';
import { createCurveEngine } from './curveEngines';
import { applyPipeline, LTCC_MAX_HALF_EDGES } from './operators';
import {
  colorizeLtccMesh, estimateLtccStructureColors, ltccPaletteColors,
  type LtccFillSettings, type LtccStructureEstimate,
} from './palettes';
import { parseNotation } from './parser';
import type { BoundaryMode, CurveEngineKind, HalfEdgeMesh } from './types';
import { sameLtccMeshDrawing } from '../conway-way/mesh-outcomes';

export type LtccSource = 'imported' | 'seed';
export type LtccSeed = 'S' | 'P' | 'H' | 'O' | 'P6';
export type LtccPreview = 'source' | 'overlay' | 'result';

const LTCC_STORAGE_KEY = 'awl-ltcc-state-v1';
const TORUS_DOMAIN = { width: 320, height: 320 };

interface PersistedLtccState {
  source?: LtccSource;
  seed?: LtccSeed;
  notation?: string;
  engine?: CurveEngineKind;
  tension?: number;
  boundary?: BoundaryMode;
  tilePreview?: boolean;
  preview?: LtccPreview;
  showFills?: boolean;
  lineWidth?: number;
  useFullLimit?: boolean;
}

function loadPersistedLtccState(): PersistedLtccState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LTCC_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedLtccState;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

const VALID_SEEDS = new Set<LtccSeed>(['S', 'P', 'H', 'O', 'P6']);
const VALID_ENGINES = new Set<CurveEngineKind>(['straight', 'arc', 'bezier', 'biarc']);
const VALID_BOUNDARIES = new Set<BoundaryMode>(['frame-lock', 'loop-back', 'toroidal']);
const VALID_PREVIEWS = new Set<LtccPreview>(['source', 'overlay', 'result']);
const defaultFillSettings: LtccFillSettings = {
  mode: 'palette', paletteId: 'painterly', color: '#238d88',
  assignment: 'adjacent', seed: 1, opacity: 1,
};
type Snapshot = {
  source: LtccSource;
  seed: LtccSeed;
  notation: string;
  engine: CurveEngineKind;
  tension: number;
  boundary: BoundaryMode;
  tilePreview: boolean;
  maxHalfEdges: number;
  sourceMesh: HalfEdgeMesh;
  resultMesh: HalfEdgeMesh;
};
type History = { past: Snapshot[]; future: Snapshot[]; current: Snapshot | null; skipNext: boolean };

export function useLtccWorkbench(
  originalGraph: Graph | null,
  enabled: boolean,
  options: { allowImportedTorus?: boolean } = {},
) {
  const allowImportedTorus = !!options.allowImportedTorus;
  const saved = useRef<PersistedLtccState | null>(null);
  if (saved.current === null) saved.current = loadPersistedLtccState();
  const initial = saved.current;

  const [source, setSourceValue] = useState<LtccSource>(() =>
    initial.source === 'imported' || initial.source === 'seed' ? initial.source : 'seed');
  const observedOriginalGraph = useRef<Graph | null>(null);
  const importedGraphMesh = useRef<Graph | null>(null);
  const [seed, setSeed] = useState<LtccSeed>(() =>
    initial.seed && VALID_SEEDS.has(initial.seed) ? initial.seed : 'S');
  const [notation, setNotation] = useState(() =>
    typeof initial.notation === 'string' ? initial.notation : 'a');
  const [engine, setEngine] = useState<CurveEngineKind>(() =>
    initial.engine && VALID_ENGINES.has(initial.engine) ? initial.engine : 'straight');
  const [tension, setTension] = useState(() =>
    typeof initial.tension === 'number' && Number.isFinite(initial.tension)
      ? Math.max(0.05, Math.min(2, initial.tension)) : 0.33);
  const [boundary, setBoundary] = useState<BoundaryMode>(() =>
    allowImportedTorus ? 'toroidal' :
      initial.boundary && VALID_BOUNDARIES.has(initial.boundary) ? initial.boundary : 'frame-lock');
  const [tilePreview, setTilePreview] = useState(() =>
    allowImportedTorus ? false : Boolean(initial.tilePreview));
  const [preview, setPreview] = useState<LtccPreview>(() =>
    initial.preview && VALID_PREVIEWS.has(initial.preview) ? initial.preview : 'result');
  const [showFills, setShowFills] = useState(() =>
    typeof initial.showFills === 'boolean' ? initial.showFills : true);
  const [lineWidth, setLineWidth] = useState(() =>
    typeof initial.lineWidth === 'number' && Number.isFinite(initial.lineWidth)
      ? Math.max(0, Math.min(55, initial.lineWidth)) : 2.4);
  const [sourceLineWidth, setSourceLineWidth] = useState(1.7);
  const [sourceColorMode, setSourceColorMode] = useState<'source' | 'single'>('source');
  const [sourceStrokeColor, setSourceStrokeColor] = useState('#e8dfd0');
  const [sourceOutline, setSourceOutline] = useState(false);
  const [sourceOutlineWidth, setSourceOutlineWidth] = useState(2.2);
  const [sourceOutlineColorMode, setSourceOutlineColorMode] = useState<'contrast' | 'single'>('contrast');
  const [sourceOutlineColor, setSourceOutlineColor] = useState('#101820');
  const [resultColorMode, setResultColorMode] = useState<'source' | 'single'>('source');
  const [resultStrokeColor, setResultStrokeColor] = useState('#e8dfd0');
  const [resultOutline, setResultOutline] = useState(false);
  const [resultOutlineWidth, setResultOutlineWidth] = useState(2.2);
  const [resultOutlineColorMode, setResultOutlineColorMode] = useState<'contrast' | 'single'>('contrast');
  const [resultOutlineColor, setResultOutlineColor] = useState('#101820');
  const [resultOpacity, setResultOpacity] = useState(1);
  const [resultBlur, setResultBlur] = useState(0);
  const [baseOpacity, setBaseOpacity] = useState(1);
  const [sourceBlur, setSourceBlur] = useState(0);
  const [useFullLimit, setUseFullLimit] = useState(() =>
    typeof initial.useFullLimit === 'boolean' ? initial.useFullLimit : true);
  const [sourceFill, setSourceFill] = useState<LtccFillSettings>({ ...defaultFillSettings });
  const [resultFill, setResultFill] = useState<LtccFillSettings>({ ...defaultFillSettings });
  const maxHalfEdges = useFullLimit ? LTCC_MAX_HALF_EDGES : 12_000;
  const [sourceMesh, setSourceMesh] = useState<HalfEdgeMesh | null>(null);
  const [resultMesh, setResultMesh] = useState<HalfEdgeMesh | null>(null);
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState(false);
  const historyRef = useRef<History>({ past: [], future: [], current: null, skipNext: false });
  const [, bumpHistory] = useState(0);

  useEffect(() => {
    if (!originalGraph) {
      observedOriginalGraph.current = null;
      return;
    }
    if (observedOriginalGraph.current === originalGraph) return;
    observedOriginalGraph.current = originalGraph;
    // A newly loaded lattice is the intended Conway input, even if an older session
    // persisted the built-in seed as its last selected source.
    setSourceValue('imported');
  }, [originalGraph]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload: PersistedLtccState = {
        source, seed, notation, engine, tension, boundary,
        tilePreview, preview, showFills, lineWidth, useFullLimit,
      };
      window.localStorage.setItem(LTCC_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota or storage errors cleanly so large drawings never crash the workbench.
    }
  }, [source, seed, notation, engine, tension, boundary, tilePreview, preview, showFills, lineWidth, useFullLimit]);

  const tilePreviewEnabled = (source === 'seed' && seed === 'S') ||
    (source === 'imported' && allowImportedTorus);
  const setSource = (value: LtccSource) => {
    setSourceValue(value);
    if (value !== 'seed' && !allowImportedTorus && boundary === 'toroidal') setBoundary('frame-lock');
  };
  const changeSeed = (value: LtccSeed) => {
    setSeed(value);
    if (value !== 'S' && boundary === 'toroidal') setBoundary('frame-lock');
  };
  const changeBoundary = (value: BoundaryMode) => {
    if (value === 'toroidal' && !tilePreviewEnabled) return;
    setBoundary(value);
    if (value === 'toroidal') setTilePreview(true);
  };
  const changeTilePreview = (value: boolean) => {
    if (tilePreviewEnabled && boundary === 'toroidal') setTilePreview(value);
  };

  useEffect(() => {
    if (!enabled) return;
    if (source === 'imported' && !originalGraph) {
      setBusy(false);
      setErrorText('No imported drawing is available. Load a grid packet or choose a built-in seed.');
      return;
    }

    setBusy(true);
    const timer = setTimeout(() => {
      try {
        const torusDomain = allowImportedTorus && source === 'imported' && originalGraph
          ? { width: originalGraph.width, height: originalGraph.height }
          : TORUS_DOMAIN;
        const context = {
          engine: createCurveEngine(engine),
          boundaryMode: boundary,
          baseTension: tension,
          torusDomain,
        };
        let input: HalfEdgeMesh;
        let result: HalfEdgeMesh;
        if (source === 'imported') {
          input = graphToLtccMesh(originalGraph!, 0.33, {
            repair: true,
            ...(allowImportedTorus && boundary === 'toroidal' ? { torusDomain } : {}),
          });
          if (importedGraphMesh.current !== originalGraph) {
            importedGraphMesh.current = originalGraph;
            // Keep the valid import available if the selected operator exceeds its
            // limits or cannot process this topology.
            setSourceMesh(input);
            setResultMesh(input);
          }
          result = applyPipeline(notation, context, input, { maxHalfEdges });
        } else {
          input = applyPipeline(seed, context, undefined, { maxHalfEdges });
          result = applyPipeline(`${notation}${seed}`, context, undefined, { maxHalfEdges });
        }
        const snapshot: Snapshot = {
          source, seed, notation, engine, tension, boundary, tilePreview, maxHalfEdges,
          sourceMesh: input, resultMesh: result,
        };
        const history = historyRef.current;
        const previous = history.current;
        if (history.skipNext) {
          history.skipNext = false;
          history.current = snapshot;
        } else if (previous && (
          previous.source !== source || previous.seed !== seed || previous.notation !== notation ||
          previous.engine !== engine || previous.tension !== tension || previous.boundary !== boundary ||
          previous.tilePreview !== tilePreview || previous.maxHalfEdges !== maxHalfEdges
        )) {
          history.past.push(previous);
          if (history.past.length > 24) history.past.shift();
          history.future = [];
          history.current = snapshot;
        } else {
          history.current = snapshot;
        }
        bumpHistory(value => value + 1);
        setSourceMesh(input);
        setResultMesh(result);
        setErrorText('');
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        setErrorText(`${reason} Previous successful preview kept.`);
      } finally {
        setBusy(false);
      }
    }, historyRef.current.current ? 160 : 0);
    return () => clearTimeout(timer);
  }, [enabled, originalGraph, source, seed, notation, engine, tension, boundary, tilePreview, maxHalfEdges, allowImportedTorus]);

  const restore = (snapshot: Snapshot) => {
    historyRef.current.skipNext = true;
    setSourceValue(snapshot.source);
    setSeed(snapshot.seed);
    setNotation(snapshot.notation);
    setEngine(snapshot.engine);
    setTension(snapshot.tension);
    setBoundary(snapshot.boundary);
    setTilePreview(snapshot.tilePreview);
    setUseFullLimit(snapshot.maxHalfEdges >= LTCC_MAX_HALF_EDGES);
    setSourceMesh(snapshot.sourceMesh);
    setResultMesh(snapshot.resultMesh);
    setErrorText('');
    setBusy(false);
    bumpHistory(value => value + 1);
  };
  const undo = () => {
    const history = historyRef.current;
    if (!history.past.length) return;
    if (history.current) history.future.push(history.current);
    const previous = history.past.pop()!;
    history.current = previous;
    restore(previous);
  };
  const redo = () => {
    const history = historyRef.current;
    if (!history.future.length) return;
    if (history.current) history.past.push(history.current);
    const next = history.future.pop()!;
    history.current = next;
    restore(next);
  };

  const conwayStructureEligibility = useMemo(() => {
    if (!sourceMesh || !resultMesh)
      return { available: false, reason: 'Apply one changed 2D operator to a loaded or built-in drawing first.' };
    if (sourceMesh.dimension !== '2d' || resultMesh.dimension !== '2d')
      return { available: false, reason: 'The estimate is available only for 2D LTCC geometry.' };
    let operationToken: string | undefined;
    try {
      parseNotation(notation, { allowSeed: false });
      const single = notation.replace(/\s+/g, '').match(/^\(*([a-zA-Z])(\d*)([+\-~]*)(?:\^1)?\)*$/);
      if (single) operationToken = `${single[1]}${single[2] ? `:${single[2]}` : ''}`;
    } catch {
      return { available: false, reason: 'Enter one valid operator to use the estimate.' };
    }
    if (!operationToken)
      return { available: false, reason: 'Use one Conway operator at a time; grouped multi-step chains are not available yet.' };
    if (sameLtccMeshDrawing(sourceMesh, resultMesh))
      return { available: false, reason: 'The current operator has not changed the geometry.' };
    return { available: true, reason: '', operation: operationToken };
  }, [sourceMesh, resultMesh, notation]);
  const resultStructureEstimate = useMemo<LtccStructureEstimate | undefined>(() => {
    if (resultFill.mode !== 'palette' || resultFill.assignment !== 'conway-structure') return undefined;
    if (!resultMesh) return {
      applied: false, groups: 0, ruleLabel: 'Unavailable', ruleRoles: 0, roleLabels: [],
      facesWithSourceAncestry: 0, totalFaces: 0, symmetryOrbits: 0, symmetryCoverage: 0,
      symmetryTransforms: [],
      reason: conwayStructureEligibility.reason,
    };
    if (!conwayStructureEligibility.available) return {
      applied: false, groups: 0, ruleLabel: 'Unavailable', ruleRoles: 0, roleLabels: [],
      facesWithSourceAncestry: 0, totalFaces: resultMesh.faces.size, symmetryOrbits: 0,
      symmetryCoverage: 0, symmetryTransforms: [],
      reason: conwayStructureEligibility.reason,
    };
    return estimateLtccStructureColors(
      resultMesh, ltccPaletteColors(resultFill.paletteId, resultFill.color), resultFill.seed,
      sourceMesh, conwayStructureEligibility.operation,
    ).estimate;
  }, [resultFill.mode, resultFill.assignment, resultFill.paletteId, resultFill.color, resultFill.seed,
    resultMesh, sourceMesh, conwayStructureEligibility]);
  // Open lines (no closed shape on either side) are kept as their own layer and ride
  // along with the shape they touch, instead of being dropped by the face-based operators.
  const sourceStrands = useMemo(() => source === 'imported' && originalGraph && sourceMesh?.dimension === '2d'
    ? strandsForMesh(originalGraph, sourceMesh, allowImportedTorus && boundary === 'toroidal') : [],
    [source, originalGraph, sourceMesh, allowImportedTorus, boundary]);
  const resultStrands = useMemo(() => placeStrands(sourceStrands, sourceMesh, resultMesh,
    resultMesh?.toroidalDomain), [sourceStrands, sourceMesh, resultMesh]);
  const coloredSourceMesh = useMemo(() => sourceMesh ? colorizeLtccMesh(sourceMesh, sourceFill) : null,
    [sourceMesh, sourceFill]);
  const coloredResultMesh = useMemo(() => resultMesh ? colorizeLtccMesh(resultMesh, resultFill, {
    allowConwayStructure: conwayStructureEligibility.available,
    sourceMesh,
    operation: conwayStructureEligibility.operation,
  }) : null, [resultMesh, resultFill, sourceMesh, conwayStructureEligibility]);
  const displayMesh = preview === 'source' ? coloredSourceMesh : coloredResultMesh;
  const geometryUnchanged = useMemo(() =>
    !!sourceMesh && !!resultMesh && sameLtccMeshDrawing(sourceMesh, resultMesh),
  [sourceMesh, resultMesh]);
  const errorKind = !errorText ? null
    : /too dense|half-edge limit|limit was reached|limited to|too many|maximum .*faces/i.test(errorText) ? 'complexity' as const
      : /not available|does not support|accepts flat 2d|use seedless|no imported drawing/i.test(errorText)
        ? 'unsupported' as const : 'error' as const;
  const prunedSlivers = preview !== 'source' ? (resultMesh?.diagnostics?.prunedSlivers ?? 0) : 0;
  const repairedCount = preview !== 'source' ? (resultMesh?.diagnostics?.repairedCount ?? 0) : 0;
  const torusDiagnostics = boundary === 'toroidal' && source === 'imported'
    ? resultMesh?.toroidalDiagnostics : undefined;
  const strandNote = sourceStrands.length
    ? `Kept ${sourceStrands.length} open line${sourceStrands.length === 1 ? '' : 's'}${
      sourceStrands.some(strand => strand.attachFace !== undefined) ? '; lines touching a shape move with it' : ''}.`
    : '';
  const diagnosticsNotes = [
    strandNote,
    prunedSlivers > 0 ? `Pruned ${prunedSlivers} invalid or sliver face${prunedSlivers === 1 ? '' : 's'}.` : '',
    repairedCount > 0 ? `Adjusted ${repairedCount} curve${repairedCount === 1 ? '' : 's'} to prevent overlap.` : '',
    torusDiagnostics
      ? [
          torusDiagnostics.pairedSeamEdges > 0
            ? `Paired ${torusDiagnostics.pairedSeamEdges} opposite-edge seam segments; ${torusDiagnostics.unpairedSeamEdges} unmatched.`
            : torusDiagnostics.warning ? '' : 'No opposite-edge seams were paired; this mesh remains frame-locked.',
          torusDiagnostics.warning ?? '',
          torusDiagnostics.centroidFallbackFaces
            ? `Used approximate centroids for ${torusDiagnostics.centroidFallbackFaces} irregular face${torusDiagnostics.centroidFallbackFaces === 1 ? '' : 's'}.`
            : '',
        ].filter(Boolean).join(' ')
      : '',
  ].filter(Boolean).join(' ');
  const statusText = !enabled ? 'Select LTCC to compute its preview.'
    : busy ? 'Computing; the last valid preview stays visible.'
      : errorText ? 'LTCC could not finish this preview; see the error details below.'
      : displayMesh ? geometryUnchanged && preview !== 'source'
        ? 'No geometry change: the source and result have the same polygons and curves. Try a different operator or setting.'
        : `${preview === 'source' ? 'Source' : preview === 'overlay' ? 'Overlay' : 'Result'} preview ready.${diagnosticsNotes ? ` ${diagnosticsNotes}` : ''}`
        : 'Waiting for valid geometry.';

  return {
    source, setSource, seed, setSeed: changeSeed, notation, setNotation,
    engine, setEngine, tension, setTension, boundary, setBoundary: changeBoundary,
    tilePreview, setTilePreview: changeTilePreview, tilePreviewEnabled,
    preview, setPreview, sourceMesh, resultMesh, coloredSourceMesh, displayMesh, sourceStrands,
    displayStrands: preview === 'source' ? sourceStrands : resultStrands, errorText, errorKind, busy, statusText,
    showFills, setShowFills, lineWidth, setLineWidth, sourceLineWidth, setSourceLineWidth,
    sourceColorMode, setSourceColorMode, sourceStrokeColor, setSourceStrokeColor,
    sourceOutline, setSourceOutline, sourceOutlineWidth, setSourceOutlineWidth,
    sourceOutlineColorMode, setSourceOutlineColorMode, sourceOutlineColor, setSourceOutlineColor,
    resultColorMode, setResultColorMode, resultStrokeColor, setResultStrokeColor,
    resultOutline, setResultOutline, resultOutlineWidth, setResultOutlineWidth,
    resultOutlineColorMode, setResultOutlineColorMode, resultOutlineColor, setResultOutlineColor,
    resultOpacity, setResultOpacity, resultBlur, setResultBlur,
    baseOpacity, setBaseOpacity,
    sourceBlur, setSourceBlur, useFullLimit, setUseFullLimit,
    sourceFill, setSourceFill, resultFill, setResultFill,
    canUseConwayStructure: conwayStructureEligibility.available,
    conwayStructureReason: conwayStructureEligibility.reason,
    resultStructureEstimate,
    canUndo: historyRef.current.past.length > 0, canRedo: historyRef.current.future.length > 0, undo, redo,
    torusDomain: allowImportedTorus && source === 'imported' && originalGraph
      ? { width: originalGraph.width, height: originalGraph.height }
      : TORUS_DOMAIN,
  };
}
