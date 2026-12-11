import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { parsePacket } from "@/lib/conway-way/geometry";
import type { GridPacket } from "@/lib/conway-way/geometry";
import { useConwayHistory } from "@/lib/conway-way/useConwayHistory";
import ConwayTransformControls from "./ConwayTransformControls";
import { originalFillDefaults, conwayFillDefaults, safePrepareFills } from "@/lib/conway-way/fills";
import ConwayFillControls from "./ConwayFillControls";
import {
  originalLineDefaults, conwayLineDefaults, originalVertexDefaults, conwayVertexDefaults,
} from "@/lib/conway-way/appearance";
import { createDrawingJpeg, downloadPreparedJpeg } from "@/lib/conway-way/jpeg-export";
import { shareBlobAsJpegWithResult, sharePreparedFile } from "@/lib/saveWithWatermark";
import ConwayDrawing from "./ConwayDrawing";
import { LineAppearanceControls, VertexAppearanceControls } from "./ConwayAppearanceControls";
import ConwayPaintControls from "./ConwayPaintControls";
import { defaultPaintSettings, paintGraph, type PaintSettings } from "@/lib/conway-way/drawing/paint";
import type { Graph } from "@/lib/conway-way/geometry";
import { DocumentHistory, parseDrawingDocument, validateDrawingSettings } from "@/lib/conway-way/drawing/document";
import { defaultDrawingSettings, type DrawingSettings, type PreparedDrawing } from "@/lib/conway-way/drawing/types";
import { prepareDrawingAsync } from "@/lib/conway-way/drawing/client";
import { useLtccWorkbench } from "@/lib/ltcc/useLtccWorkbench";
import { simplifyGridPacketForResolution } from "@/lib/conway-way/input-resolution";
import { prepareLtccDrawingAsync } from "@/lib/ltcc/drawing-simplification-client";
import {
  PENDULUM_SOURCE_SESSION_KEY, pendulumDetailFromReduction,
  pendulumPixelToleranceFromReduction, pendulumReductionFromDetail,
  pendulumToleranceFromReduction, parsePendulumSourceHandoff,
  type PendulumSourceHandoff,
} from "@/lib/ltcc/pendulum-source";
import ConwayLtccControls from "./ConwayLtccControls";
import ConwayLtccSvgPreview from "./ConwayLtccSvgPreview";
import type { SvgCropRect } from "@/lib/ltcc/crop";
import {
  isHostToLtccSimplificationMessage, LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
  type LtccToHostSimplificationMessage,
} from "@/lib/ltcc/simplification-messages";
import "./conway-way.css";

/** Paints fixed graph edges into an image; geometry is never modified. */
function renderPaint(graph: Graph, settings: PaintSettings): string | undefined {
  const scale = Math.min(4, 2048 / Math.max(graph.width, graph.height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(graph.width * scale));
  canvas.height = Math.max(1, Math.round(graph.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  paintGraph(ctx, graph, settings, scale);
  const url = canvas.toDataURL("image/png");
  canvas.width = canvas.height = 0;
  return url;
}

const EMBEDDED = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("embedded") === "1";
const EXTERNAL_MODE_CONTROL = typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("modeControl") === "outer";

const SESSION_KEY = "awl-conway-way-grid-v1";
const SOURCE_SESSION_KEY = "awl-conway-way-source-grid-v1";
const LAST_KEY = "awl-conway-way-last-grid-v1";
const SOURCE_URL = import.meta.env.BASE_URL + "approximation-again.html";
const MODULE_QUERY = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
const PREPARED_SOURCE = MODULE_QUERY.get("resolutionPrepared") === "1";
const SHARED_LTCC_SIMPLIFICATION = EMBEDDED &&
  MODULE_QUERY.get("source") === "pendulum" && MODULE_QUERY.get("mode") === "ltcc";
const RAW_PENDULUM_SOURCE = EMBEDDED &&
  MODULE_QUERY.get("source") === "pendulum" && MODULE_QUERY.get("rawDrawing") === "1";
const resolutionParam = MODULE_QUERY.get("resolution");
const parsedInitialResolution = resolutionParam === null ? 50 : Number(resolutionParam);
const INITIAL_RESOLUTION = Number.isFinite(parsedInitialResolution)
  ? Math.max(0, Math.min(100, parsedInitialResolution)) : 50;

type View = "original" | "transformed";

function exampleSquareGrid(): GridPacket {
  const n = 4, s = 100, segments: GridPacket["segments"] = [];
  for (let i = 0; i <= n; i++) {
    segments.push({ a: { x: i * s, y: 0 }, b: { x: i * s, y: n * s }, color: "#c2414f", family: "vertical" });
    segments.push({ a: { x: 0, y: i * s }, b: { x: n * s, y: i * s }, color: "#24708f", family: "horizontal" });
  }
  return { format: "conway-way-grid", version: 1, source: "example: square grid (not imported)", width: n * s, height: n * s, segments };
}

export default function ConwayWay() {
  const [packet, setPacket] = useState<GridPacket | null>(null);
  const sourcePacketRef = useRef<GridPacket | null>(null);
  const appliedResolutionRef = useRef<number | null>(null);
  const lastPreparedUpdateRevisionRef = useRef(0);
  const [inputResolution, setInputResolution] = useState(INITIAL_RESOLUTION);
  const inputResolutionRef = useRef(inputResolution);
  inputResolutionRef.current = inputResolution;
  const pendulumSourceRef = useRef<PendulumSourceHandoff | null>(null);
  const pendulumJobRef = useRef<{ cancel: () => void } | null>(null);
  const pendulumJobSequenceRef = useRef(0);
  const pendulumDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endpointJoinDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalSimplificationAtRef = useRef(0);
  const [endpointJoinPercent, setEndpointJoinPercent] = useState(defaultDrawingSettings.endpointJoinPercent);
  const [pendulumPreparationStatus, setPendulumPreparationStatus] = useState('');
  const [diagnosticPhase, setDiagnosticPhase] = useState('idle');
  const [diagnosticLastDurationMs, setDiagnosticLastDurationMs] = useState<number | null>(null);
  const [diagnosticEvents, setDiagnosticEvents] = useState<string[]>([]);
  const recordDiagnosticEvent = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    setDiagnosticEvents(current => [...current.slice(-7), `${time} ${message}`]);
  }, []);
  const engine = useConwayHistory();
  const { originalGraph, transformedGraph, busy, msg, setMsg } = engine;
  const [workbenchMode, setWorkbenchMode] = useState<"classic" | "ltcc">(() =>
    typeof window === "undefined" || new URLSearchParams(window.location.search).get("mode") !== "classic" ? "ltcc" : "classic");
  const ltcc = useLtccWorkbench(originalGraph ?? null, workbenchMode === "ltcc", {
    allowImportedTorus: SHARED_LTCC_SIMPLIFICATION,
  });
  const ltccSvgRef = useRef<SVGSVGElement | null>(null);
  const [ltccCrop, setLtccCrop] = useState<SvgCropRect | null>(null);
  const handleLtccCropChange = useCallback((crop: SvgCropRect | null) => {
    setLtccCrop(current => {
      if (!crop && !current) return current;
      if (crop && current && crop.x === current.x && crop.y === current.y &&
        crop.width === current.width && crop.height === current.height) return current;
      return crop;
    });
  }, []);
  const [selectedLayerIds, setSelectedLayerIds] = useState<number[]>([]);
  const layerOptions = useMemo(() => {
    if (!originalGraph) return [];
    const counts = new Map<number, number>();
    originalGraph.faces.forEach((_, i) => {
      const id = originalGraph.faceLayerIds?.[i] ?? 0;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    });
    return [...counts].sort(([a], [b]) => a - b)
      .map(([id, faces]) => ({ id, label: `Group ${id + 1}`, faces }));
  }, [originalGraph]);
  useEffect(() => { setSelectedLayerIds(layerOptions.map(layer => layer.id)); }, [layerOptions]);
  const [view, setView] = useState<View>("original");
  useEffect(() => {
    setView(engine.history.cursor >= 0 ? "transformed" : "original");
  }, [engine.history.cursor, engine.history.steps]);
  const [storageMsg, setStorageMsg] = useState<string | null>(null);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [showVerts, setShowVerts] = useState(false);
  const [showCells, setShowCells] = useState(true);
  const [originalFill, setOriginalFill] = useState({ ...originalFillDefaults });
  const [conwayFill, setConwayFill] = useState({ ...conwayFillDefaults });
  const [originalStyle, setOriginalStyle] = useState({ ...originalLineDefaults });
  const [originalBlur, setOriginalBlur] = useState(0);
  const [conwayStyle, setConwayStyle] = useState({ ...conwayLineDefaults });
  const [conwayBlur, setConwayBlur] = useState(0);
  const [originalVertices, setOriginalVertices] = useState({ ...originalVertexDefaults });
  const [conwayVertices, setConwayVertices] = useState({ ...conwayVertexDefaults });
  const [backgroundColor, setBackgroundColor] = useState("#0c1724");
  const [pasteText, setPasteText] = useState("");
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const [visibility, setVisibility] = useState({ originalLines: true, conwayLines: true, originalVertices: true, conwayVertices: true });
  const [savingJpeg, setSavingJpeg] = useState(false);
  const [preparedJpeg, setPreparedJpeg] = useState<File | null>(null);
  const [jpegStatus, setJpegStatus] = useState("");
  const drawingRef = useRef<SVGSVGElement>(null);
  const [panelMode, setPanelMode] = useState<"conway" | "paint">("conway");
  const [originalPaint, setOriginalPaint] = useState<PaintSettings>({ ...defaultPaintSettings, target: "original" });
  const [resultPaint, setResultPaint] = useState<PaintSettings>({ ...defaultPaintSettings, target: "result" });
  const [paintImages, setPaintImages] = useState<{ original?: string; result?: string }>({});
  const [paintError, setPaintError] = useState("");
  // Painting adjustments get their own Undo/Redo (one entry per settled change).
  type PaintPair = { original: PaintSettings; result: PaintSettings };
  const paintHistoryRef = useRef<DocumentHistory<PaintPair> | null>(null);
  if (!paintHistoryRef.current) paintHistoryRef.current = new DocumentHistory<PaintPair>({ original: originalPaint, result: resultPaint });
  const paintHistory = paintHistoryRef.current;
  const [, bumpPaintHistory] = useState(0);
  const paintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paintLatest = useRef<PaintPair>({ original: originalPaint, result: resultPaint });
  paintLatest.current = { original: originalPaint, result: resultPaint };
  const commitPaint = () => {
    if (paintTimer.current) { clearTimeout(paintTimer.current); paintTimer.current = null; }
    if (JSON.stringify(paintHistory.value) === JSON.stringify(paintLatest.current)) return;
    paintHistory.commit(paintLatest.current); bumpPaintHistory(v => v + 1);
  };
  const changePaint = (layer: "original" | "result", next: PaintSettings) => {
    if (layer === "original") setOriginalPaint(next); else setResultPaint(next);
    paintLatest.current = { ...paintLatest.current, [layer]: next };
    if (paintTimer.current) clearTimeout(paintTimer.current);
    paintTimer.current = setTimeout(commitPaint, 400);
  };
  const stepPaint = (dir: "undo" | "redo") => {
    commitPaint();
    if (dir === "undo" ? paintHistory.undo() : paintHistory.redo()) {
      setOriginalPaint(paintHistory.value.original); setResultPaint(paintHistory.value.result);
      bumpPaintHistory(v => v + 1);
    }
  };
  useEffect(() => () => { if (paintTimer.current) clearTimeout(paintTimer.current); }, []);

  const build = useCallback((p: GridPacket, persist: boolean, label: string) => {
    engine.build(p, () => {
      setPacket(p); setView("original"); setMsg({ kind: "ok", text: `${label} loaded.` });
      if (p.polygonFills) {
        setOriginalFill(value => ({ ...value, enabled: true, mode: 'source', opacity: 1 }));
        // Do not paint a second inherited fill over the imported colors.
        setConwayFill(value => ({ ...value, enabled: false, mode: 'inherit', opacity: 1 }));
      } else setOriginalFill(value => value.mode === 'source' ? { ...originalFillDefaults } : value);
      if (persist) {
        try { localStorage.setItem(LAST_KEY, JSON.stringify(p)); setStorageMsg(null); }
        catch (err) { setStorageMsg(`Could not save reload copy: ${(err as Error).message}`); }
        try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(p)); }
        catch (err) { setStorageMsg(`Could not retain this tab's import: ${(err as Error).message}`); }
      }
    });
  }, [engine.build, setMsg]);

  const loadText = useCallback((text: string, persist: boolean, label: string, alreadyPrepared = false) => {
    try {
      const sourcePacket = parsePacket(text);
      sourcePacketRef.current = sourcePacket;
      appliedResolutionRef.current = inputResolutionRef.current;
      if (persist) {
        try { sessionStorage.setItem(SOURCE_SESSION_KEY, JSON.stringify(sourcePacket)); } catch { /* build reports storage failures */ }
      }
      const result = simplifyGridPacketForResolution(sourcePacket, inputResolutionRef.current);
      const prepared = alreadyPrepared ? sourcePacket : result.packet;
      const sourcePoints = result.sourcePoints;
      const workingPoints = alreadyPrepared ? sourcePoints : result.workingPoints;
      build(prepared, persist, `${label} · ${inputResolutionRef.current}% detail · ${workingPoints.toLocaleString()} of ${sourcePoints.toLocaleString()} points`);
    }
    catch (err) { setMsg({ kind: "err", text: `Invalid grid packet: ${(err as Error).message}. Previous work kept.` }); }
  }, [build]);

  const preparePendulumSource = useCallback((reduction: number) => {
    const handoff = pendulumSourceRef.current;
    if (!handoff) {
      setDiagnosticPhase('error');
      recordDiagnosticEvent('prepare skipped: no retained drawing');
      return;
    }
    const boundedReduction = Math.max(0, Math.min(1000, reduction));
    const settings: DrawingSettings = {
      ...handoff.settings,
      tolerance: pendulumToleranceFromReduction(boundedReduction),
    };
    const updatedHandoff = { ...handoff, reduction: boundedReduction };
    pendulumSourceRef.current = updatedHandoff;
    try { sessionStorage.setItem(PENDULUM_SOURCE_SESSION_KEY, JSON.stringify(updatedHandoff)); }
    catch (error) {
      setDiagnosticPhase('error · storage');
      recordDiagnosticEvent(`source save failed: ${error instanceof Error ? error.message : String(error)}`);
      setPendulumPreparationStatus(`Could not retain the original drawing: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }

    if (pendulumJobRef.current) {
      pendulumJobRef.current.cancel();
      recordDiagnosticEvent(`cancel requested for prior build before ${boundedReduction}%`);
    }
    const sequence = ++pendulumJobSequenceRef.current;
    const startedAt = performance.now();
    setDiagnosticPhase(`running #${sequence}`);
    setDiagnosticLastDurationMs(null);
    recordDiagnosticEvent(`build #${sequence} started at ${boundedReduction}%`);
    const pixelTolerance = pendulumPixelToleranceFromReduction(boundedReduction);
    const prepare = MODULE_QUERY.get('mode') === 'classic'
      ? prepareDrawingAsync
      : prepareLtccDrawingAsync;
    setPendulumPreparationStatus(
      `${boundedReduction}% simplification · ${pixelTolerance.toFixed(1)} px tolerance · rebuilding from the retained master…`,
    );
    const job = prepare(handoff.document, settings, {
      onProgress: text => {
        if (sequence === pendulumJobSequenceRef.current) {
          setPendulumPreparationStatus(
            `${boundedReduction}% · ${pixelTolerance.toFixed(1)} px tolerance · ${text}`,
          );
        }
      },
    });
    pendulumJobRef.current = job;
    job.promise.then((prepared: PreparedDrawing) => {
      if (sequence !== pendulumJobSequenceRef.current) {
        recordDiagnosticEvent(`stale build #${sequence} ignored; current #${pendulumJobSequenceRef.current}`);
        return;
      }
      pendulumJobRef.current = null;
      const durationMs = Math.round(performance.now() - startedAt);
      setDiagnosticPhase(`ready #${sequence}`);
      setDiagnosticLastDurationMs(durationMs);
      recordDiagnosticEvent(
        `build #${sequence} ready in ${durationMs}ms: ${prepared.packet.segments.length} segments, ${prepared.cells} faces`,
      );
      sourcePacketRef.current = prepared.packet;
      appliedResolutionRef.current = pendulumDetailFromReduction(boundedReduction);
      inputResolutionRef.current = appliedResolutionRef.current;
      setInputResolution(appliedResolutionRef.current);
      setPendulumPreparationStatus(
        `${prepared.sourcePoints.toLocaleString()} source points → ${prepared.workingPoints.toLocaleString()} retained · ` +
        `${prepared.packet.segments.length.toLocaleString()} segments · ${prepared.cells.toLocaleString()} faces · ` +
        `${boundedReduction}% simplification (${pixelTolerance.toFixed(1)} px tolerance)`,
      );
      build(prepared.packet, true,
        `Chaotic Pendulums · ${boundedReduction}% simplification · ${prepared.workingPoints.toLocaleString()} of ${prepared.sourcePoints.toLocaleString()} points`);
    }).catch(error => {
      if (sequence !== pendulumJobSequenceRef.current) {
        recordDiagnosticEvent(`stale failure #${sequence} ignored; current #${pendulumJobSequenceRef.current}`);
        return;
      }
      pendulumJobRef.current = null;
      const durationMs = Math.round(performance.now() - startedAt);
      setDiagnosticLastDurationMs(durationMs);
      if (error instanceof Error && /cancel/i.test(error.message)) {
        setDiagnosticPhase(`cancelled #${sequence}`);
        recordDiagnosticEvent(`build #${sequence} cancelled after ${durationMs}ms`);
        return;
      }
      setDiagnosticPhase(`error #${sequence}`);
      recordDiagnosticEvent(
        `build #${sequence} failed after ${durationMs}ms: ${error instanceof Error ? error.message : String(error)}`,
      );
      setPendulumPreparationStatus(`Simplification failed; the retained drawing is unchanged. ${error instanceof Error ? error.message : String(error)}`);
      setMsg({ kind: "err", text: "Conway Way could not prepare this simplification. The retained source drawing is unchanged." });
    });
  }, [build, recordDiagnosticEvent, setMsg]);

  const changeEndpointJoinPercent = useCallback((value: number) => {
    const handoff = pendulumSourceRef.current;
    if (!handoff) {
      recordDiagnosticEvent('endpoint slider ignored: no retained drawing');
      return;
    }
    const bounded = Math.round(Math.max(0, Math.min(5, value)) * 4) / 4;
    const updatedHandoff = {
      ...handoff,
      settings: {
        ...handoff.settings,
        sealNearbyEndpoints: bounded > 0,
        endpointJoinPercent: bounded,
      },
    };
    pendulumSourceRef.current = updatedHandoff;
    setEndpointJoinPercent(bounded);
    setDiagnosticPhase('queued · endpoint join');
    recordDiagnosticEvent(`endpoint join changed to ${bounded.toFixed(2)}%`);
    try {
      sessionStorage.setItem(PENDULUM_SOURCE_SESSION_KEY, JSON.stringify(updatedHandoff));
    } catch (error) {
      setDiagnosticPhase('error · storage');
      recordDiagnosticEvent(`endpoint change not saved: ${error instanceof Error ? error.message : String(error)}`);
      setPendulumPreparationStatus(
        `Could not retain the original drawing: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    setPendulumPreparationStatus(
      `Endpoint joining ${bounded.toFixed(2)}% · rebuilding from the retained master…`,
    );
    if (endpointJoinDebounceRef.current) recordDiagnosticEvent('replaced pending endpoint-join build');
    if (endpointJoinDebounceRef.current) clearTimeout(endpointJoinDebounceRef.current);
    endpointJoinDebounceRef.current = setTimeout(() => {
      endpointJoinDebounceRef.current = null;
      preparePendulumSource(updatedHandoff.reduction);
    }, 300);
  }, [preparePendulumSource, recordDiagnosticEvent]);

  useEffect(() => {
    if (RAW_PENDULUM_SOURCE) return;
    let text: string | null = null, label = "Imported source grid";
    try {
      const source = MODULE_QUERY.get("source");
      text = source ? sessionStorage.getItem(SOURCE_SESSION_KEY) : null;
      text ||= sessionStorage.getItem(SESSION_KEY);
      if (!text) { text = localStorage.getItem(LAST_KEY); label = "Last saved grid (reload fallback)"; }
    } catch (err) { setStorageMsg(`Storage unavailable: ${(err as Error).message}`); }
    if (text) loadText(text, true, label, PREPARED_SOURCE);
  }, [loadText]);

  useEffect(() => {
    if (!RAW_PENDULUM_SOURCE) return;
    try {
      const text = sessionStorage.getItem(PENDULUM_SOURCE_SESSION_KEY);
      if (!text) throw new Error('No retained vector drawing was passed from Chaotic Pendulums.');
      const untrusted = parsePendulumSourceHandoff(JSON.parse(text));
      const handoff: PendulumSourceHandoff = {
        ...untrusted,
        document: parseDrawingDocument(JSON.stringify(untrusted.document)),
        settings: validateDrawingSettings(untrusted.settings),
      };
      pendulumSourceRef.current = handoff;
      setEndpointJoinPercent(handoff.settings.endpointJoinPercent);
      const detail = pendulumDetailFromReduction(handoff.reduction);
      inputResolutionRef.current = detail;
      setInputResolution(detail);
      preparePendulumSource(handoff.reduction);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setPendulumPreparationStatus(message);
      setMsg({ kind: "err", text: `Could not open the retained Chaotic Pendulums drawing: ${message}` });
    }
    return () => {
      if (pendulumDebounceRef.current) clearTimeout(pendulumDebounceRef.current);
      if (endpointJoinDebounceRef.current) clearTimeout(endpointJoinDebounceRef.current);
      pendulumJobSequenceRef.current++;
      pendulumJobRef.current?.cancel();
      pendulumJobRef.current = null;
    };
  }, [preparePendulumSource, setMsg]);

  useEffect(() => {
    if (!SHARED_LTCC_SIMPLIFICATION) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin || event.source !== window.parent ||
          !isHostToLtccSimplificationMessage(event.data)) return;
      const message = event.data;
      if (message.type === 'detail-profile') {
        const detail = pendulumDetailFromReduction(Math.round(message.reduction));
        if (RAW_PENDULUM_SOURCE) {
          const currentReduction = pendulumReductionFromDetail(inputResolutionRef.current);
          if (Math.abs(currentReduction - message.reduction) < 0.5) {
            recordDiagnosticEvent(`host echo ignored (${Math.round(message.reduction)}%, unchanged)`);
            return;
          }
          inputResolutionRef.current = detail;
          setInputResolution(detail);
          const requestedReduction = Math.round(pendulumReductionFromDetail(detail));
          const pixelTolerance = pendulumPixelToleranceFromReduction(requestedReduction);
          setPendulumPreparationStatus(
            `${requestedReduction}% simplification · ${pixelTolerance.toFixed(1)} px tolerance · update queued…`,
          );
          setDiagnosticPhase(`queued · host ${requestedReduction}%`);
          recordDiagnosticEvent(`host slider echo accepted at ${requestedReduction}%`);
          if (pendulumDebounceRef.current) clearTimeout(pendulumDebounceRef.current);
          pendulumDebounceRef.current = setTimeout(() => {
            pendulumDebounceRef.current = null;
            preparePendulumSource(Math.round(message.reduction));
          }, 90);
          return;
        }
        inputResolutionRef.current = detail;
        appliedResolutionRef.current = detail;
        setInputResolution(detail);
        return;
      }
      // With the raw Chaotic Pendulums drawing, Conway Way prepares the drawing itself from the
      // slider. The host's own prepared copy arrived after every slider move and rebuilt the
      // result a second time with older settings, which made the result and slider flash.
      if (RAW_PENDULUM_SOURCE) return;
      if (message.revision <= lastPreparedUpdateRevisionRef.current) return;
      lastPreparedUpdateRevisionRef.current = message.revision;
      try {
        const text = sessionStorage.getItem(SOURCE_SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
        if (text) loadText(text, true, 'Updated from the retained drawing', true);
        else setMsg({ kind: 'err', text: 'The host could not provide the updated prepared drawing.' });
      } catch (error) {
        setMsg({ kind: 'err', text: `Could not read the updated drawing: ${error instanceof Error ? error.message : String(error)}` });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadText, preparePendulumSource, recordDiagnosticEvent, setMsg]);

  const commitInputResolution = () => {
    if (SHARED_LTCC_SIMPLIFICATION) {
      const message: LtccToHostSimplificationMessage = {
        source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
        type: 'detail-change',
        reduction: pendulumReductionFromDetail(inputResolutionRef.current),
        commit: true,
      };
      window.parent.postMessage(message, window.location.origin);
      return;
    }
    const source = sourcePacketRef.current;
    const value = inputResolutionRef.current;
    if (!source || value === appliedResolutionRef.current) return;
    if (engine.busy) {
      setInputResolution(appliedResolutionRef.current ?? INITIAL_RESOLUTION);
      setMsg({ kind: "err", text: "Wait for the current operation to finish before changing input resolution." });
      return;
    }
    if (engine.history.cursor >= 0 && !window.confirm(
      "Changing input resolution rebuilds the source geometry and clears the current Conway transformation history. Continue?",
    )) {
      setInputResolution(appliedResolutionRef.current ?? INITIAL_RESOLUTION);
      return;
    }
    const result = simplifyGridPacketForResolution(source, value);
    appliedResolutionRef.current = value;
    build(result.packet, true, `Input resolution ${value}% (${result.workingPoints.toLocaleString()} of ${result.sourcePoints.toLocaleString()} points)`);
  };

  const changeSharedSimplification = (reduction: number) => {
    lastLocalSimplificationAtRef.current = Date.now();
    const bounded = Math.round(Math.max(0, Math.min(1000, reduction)));
    const detail = pendulumDetailFromReduction(bounded);
    inputResolutionRef.current = detail;
    setInputResolution(detail);
    if (RAW_PENDULUM_SOURCE) {
      const pixelTolerance = pendulumPixelToleranceFromReduction(bounded);
      setDiagnosticPhase(`queued · slider ${bounded}%`);
      recordDiagnosticEvent(`local slider changed to ${bounded}%`);
      setPendulumPreparationStatus(
        `${bounded}% simplification · ${pixelTolerance.toFixed(1)} px tolerance · update queued…`,
      );
      const message: LtccToHostSimplificationMessage = {
        source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
        type: 'detail-change',
        reduction: bounded,
        commit: false,
      };
      window.parent.postMessage(message, window.location.origin);
      if (pendulumDebounceRef.current) {
        recordDiagnosticEvent('replaced pending simplification build');
      }
      if (pendulumDebounceRef.current) clearTimeout(pendulumDebounceRef.current);
      pendulumDebounceRef.current = setTimeout(() => {
        pendulumDebounceRef.current = null;
        preparePendulumSource(bounded);
      }, 90);
      return;
    }
    const message: LtccToHostSimplificationMessage = {
      source: LTCC_SIMPLIFICATION_MESSAGE_SOURCE,
      type: 'detail-change',
      reduction: bounded,
      commit: false,
    };
    window.parent.postMessage(message, window.location.origin);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) { setMsg({ kind: "err", text: "Grid file is too large. Use a grid export smaller than 2 MB." }); return; }
    try { loadText(await f.text(), true, `File ${f.name}`); }
    catch (err) { setMsg({ kind: "err", text: `Could not read file: ${(err as Error).message}` }); }
  };

  const apply = (recipe: string) => { engine.apply(recipe, false, selectedLayerIds); };
  const reset = () => { engine.reset(); setView("original"); };
  const undo = () => { engine.undo(); setView("transformed"); };
  const redo = () => { engine.redo(); setView("transformed"); };
  const copyRecipe = async () => {
    try { await navigator.clipboard.writeText(engine.recipe); setMsg({ kind: "ok", text: "Active recipe copied. Paste it in Apply recipe to repeat these operations." }); }
    catch { setCopyFallback(engine.recipe); setMsg({ kind: "err", text: "Clipboard blocked. Select the recipe text below to copy." }); }
  };

  const copyOriginal = async () => {
    if (!packet) return;
    const t = JSON.stringify(packet, null, 2);
    try { await navigator.clipboard.writeText(t); setCopyFallback(null); setMsg({ kind: "ok", text: "Original packet copied." }); }
    catch { setCopyFallback(t); setMsg({ kind: "err", text: "Clipboard blocked. Select the text below to copy." }); }
  };

  const originalFills = useMemo(() => safePrepareFills(originalGraph, originalFill),
    [originalGraph, originalFill.mode, originalFill.color, originalFill.paletteId, originalFill.assignment,
      originalFill.colorSeed, originalFill.direction, originalFill.directionSeed, originalFill.strength]);
  const conwayFills = useMemo(() => safePrepareFills(transformedGraph, conwayFill, originalFills),
    [transformedGraph, conwayFill.mode, conwayFill.color, conwayFill.paletteId, conwayFill.assignment,
      conwayFill.colorSeed, conwayFill.direction, conwayFill.directionSeed, conwayFill.strength, originalFills]);
  const colorError = originalFills.error ?? conwayFills.error;

  const shown = view === "transformed" && transformedGraph ? transformedGraph : originalGraph;
  const applied = !!transformedGraph;
  const isApplied = !!shown && shown === transformedGraph;
  const operationDisplayHint = engine.operationNotice?.kind === "changed" &&
    !visibility.conwayLines && transformedGraph?.edges.some(edge => edge.kind === "conway")
    ? "Conway-added lines are hidden in Layer visibility." : undefined;
  const ltccEdgeCount = useMemo(() => {
    if (!ltcc.displayMesh) return undefined;
    const edges = new Set<string>();
    for (const edge of ltcc.displayMesh.halfEdges.values()) {
      const destination = ltcc.displayMesh.halfEdges.get(edge.nextId)?.originId;
      if (destination === undefined) continue;
      edges.add(edge.originId < destination ? `${edge.originId}:${destination}` : `${destination}:${edge.originId}`);
    }
    return edges.size;
  }, [ltcc.displayMesh]);
  // Debounced repaint; only reruns when a layer's graph or its own brush settings change.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setPaintImages({
          original: originalGraph && originalPaint.enabled ? renderPaint(originalGraph, originalPaint) : undefined,
          result: transformedGraph && resultPaint.enabled ? renderPaint(transformedGraph, resultPaint) : undefined,
        });
        setPaintError("");
      } catch (error) { setPaintError(`Painting failed: ${error instanceof Error ? error.message : String(error)}. Geometry is unchanged.`); }
    }, 180);
    return () => clearTimeout(timer);
  }, [originalGraph, transformedGraph, originalPaint, resultPaint]);
  const origVertCount = originalGraph?.vertices.length ?? 0;
  const retainedDocument = pendulumSourceRef.current?.document;
  const retainedStrokeCount = retainedDocument?.strokes.length ?? 0;
  const retainedPointCount = retainedDocument?.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0) ?? 0;
  const reduction = Math.round(pendulumReductionFromDetail(inputResolution));
  const seamInfo = ltcc.sourceMesh?.toroidalDiagnostics ?? ltcc.resultMesh?.toroidalDiagnostics;
  const diagnosticErrors = [
    msg?.kind === 'err' ? msg.text : '',
    ltcc.errorText,
    /failed|could not|error/i.test(pendulumPreparationStatus) ? pendulumPreparationStatus : '',
  ].filter(Boolean);
  const diagnosticSnapshot = [
    `source=${ltcc.source}; boundary=${ltcc.boundary}; preview=${ltcc.preview}; input=${packet?.width ?? '—'}×${packet?.height ?? '—'}`,
    `slider=${reduction}% reduction / ${inputResolution.toFixed(1)}% detail / ${pendulumPixelToleranceFromReduction(reduction).toFixed(1)}px tolerance; endpoint join=${endpointJoinPercent.toFixed(2)}%`,
    `prep=${diagnosticPhase}; request #${pendulumJobSequenceRef.current}; last duration=${diagnosticLastDurationMs === null ? '—' : `${diagnosticLastDurationMs}ms`}; LTCC busy=${ltcc.busy}`,
    `master=${retainedStrokeCount} strokes / ${retainedPointCount} points; packet=${packet?.segments.length ?? 0} segments / ${packet?.polygons?.length ?? 0} supplied polygons`,
    `source graph=${originalGraph ? `${originalGraph.vertices.length}V / ${originalGraph.edges.length}E / ${originalGraph.faces.length}F` : 'not built'}`,
    `LTCC source=${ltcc.sourceMesh ? `${ltcc.sourceMesh.vertices.size}V / ${ltcc.sourceMesh.halfEdges.size}HE / ${ltcc.sourceMesh.faces.size}F` : 'not built'}; result=${ltcc.resultMesh ? `${ltcc.resultMesh.vertices.size}V / ${ltcc.resultMesh.halfEdges.size}HE / ${ltcc.resultMesh.faces.size}F` : 'not built'}`,
    `torus seams=${seamInfo ? `${seamInfo.pairedSeamEdges} paired / ${seamInfo.unpairedSeamEdges} unmatched` : 'no torus diagnostics'}`,
    `current status=${pendulumPreparationStatus || ltcc.statusText}`,
    `error=${diagnosticErrors.join(' | ') || 'none'}`,
  ].join('\n');
  // A prepared file is a snapshot, never present an old one as the current drawing.
  useEffect(() => {
    setPreparedJpeg(null); setJpegStatus("");
  }, [shown, visibility, originalStyle, conwayStyle, originalVertices, conwayVertices,
    showVerts, showCells, backgroundColor, originalFill, conwayFill, originalFills, conwayFills, paintImages,
    originalBlur, conwayBlur, ltcc.sourceLineWidth, ltcc.baseOpacity, ltcc.sourceBlur, ltcc.sourceColorMode,
    ltcc.sourceStrokeColor, ltcc.sourceOutline, ltcc.sourceOutlineWidth, ltcc.sourceOutlineColorMode,
    ltcc.sourceOutlineColor, ltcc.resultColorMode, ltcc.resultStrokeColor, ltcc.resultOutline,
    ltcc.resultOutlineWidth, ltcc.resultOutlineColorMode, ltcc.resultOutlineColor,
    ltcc.resultOpacity, ltcc.resultBlur,
    ltcc.lineWidth,
    workbenchMode, ltcc.displayMesh, ltcc.preview, ltcc.engine, ltcc.boundary, ltcc.tilePreview, ltccCrop]);

  const saveJpeg = async () => {
    if (savingJpeg) return;
    if (workbenchMode === "ltcc" && (!ltcc.displayMesh || !ltccSvgRef.current)) return;
    if (workbenchMode === "classic" && (!shown || !drawingRef.current)) return;
    setSavingJpeg(true); setPreparedJpeg(null); setJpegStatus("Rendering JPEG…");
    try {
      let blob: Blob, width: number, height: number;
      let filename: string;
      if (workbenchMode === "ltcc") {
        const svg = ltccSvgRef.current!;
        const box = svg.viewBox.baseVal;
        if (!box.width || !box.height) throw new Error("The LTCC preview is not ready yet.");
        const result = await createDrawingJpeg(svg, box.width, box.height, backgroundColor, {
          cropToFrame: false,
          crop: ltccCrop ?? undefined,
        });
        blob = result.blob;
        width = result.width; height = result.height;
        filename = `conway-way-ltcc-${ltcc.preview}-${width}x${height}-${Date.now()}.jpg`;
      } else {
        const result = await createDrawingJpeg(drawingRef.current!, shown!.width, shown!.height, backgroundColor);
        blob = result.blob; width = result.width; height = result.height;
        filename = `conway-way-${isApplied ? "transformed" : "original"}-${width}x${height}-${Date.now()}.jpg`;
      }
      const detail = `${width} × ${height} · 95% quality · ${(blob.size / 1_000_000).toFixed(2)} MB`;
      const delivery = await shareBlobAsJpegWithResult(blob, "Conway Way drawing", filename, { iosShareOnly: true });
      if (delivery.outcome === "downloaded" || delivery.outcome === "shared") {
        setJpegStatus(`${delivery.outcome === "shared" ? "Shared" : "Downloaded"} JPEG · ${detail}`);
      } else if (delivery.file) {
        setPreparedJpeg(delivery.file);
        setJpegStatus(`JPEG ready · ${detail}. Tap Share prepared JPEG or Download prepared JPEG.`);
      } else throw new Error("The JPEG could not be delivered. Please try again.");
    } catch (error) { setJpegStatus(`JPEG save failed: ${error instanceof Error ? error.message : String(error)}`); }
    finally { setSavingJpeg(false); }
  };

  const shareJpeg = async () => {
    if (!preparedJpeg) return;
    const result = await sharePreparedFile(preparedJpeg, "Conway Way drawing");
    setJpegStatus(result.outcome === "shared" ? "JPEG shared." :
      result.outcome === "cancelled" ? "Share cancelled. The prepared JPEG is still available." :
      "Sharing is unavailable. Use Download prepared JPEG.");
  };

  const exportLtccSvg = () => {
    const svg = ltccSvgRef.current;
    if (!ltcc.displayMesh || !svg) return;
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement;
      const box = svg.viewBox.baseVal;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(box.width));
      clone.setAttribute("height", String(box.height));
      if (ltccCrop) {
        clone.setAttribute("viewBox", `${ltccCrop.x} ${ltccCrop.y} ${ltccCrop.width} ${ltccCrop.height}`);
        clone.setAttribute("width", String(ltccCrop.width));
        clone.setAttribute("height", String(ltccCrop.height));
      }
      clone.removeAttribute("class");
      clone.querySelectorAll('[data-export-exclude="true"]').forEach(element => element.remove());
      clone.querySelectorAll('[vector-effect="non-scaling-stroke"]').forEach(element => element.removeAttribute("vector-effect"));
      const serialized = new XMLSerializer().serializeToString(clone);
      const url = URL.createObjectURL(new Blob([serialized], { type: "image/svg+xml;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `conway-way-ltcc-${ltcc.preview}-${Date.now()}.svg`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ kind: "ok", text: "LTCC SVG exported." });
    } catch (error) {
      setMsg({ kind: "err", text: `SVG export failed: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  return (
    <div className={`cw ${EMBEDDED ? "cw-embedded" : ""}`}>
      <header className="cw-head">
        <div className="cw-brand">
          <h1 className="cw-title">Conway Way</h1>
          <span className="cw-threads" aria-hidden><i style={{ background: "hsl(352 62% 52%)" }} /><i style={{ background: "hsl(196 64% 40%)" }} /><i style={{ background: "hsl(41 88% 46%)" }} /></span>
        </div>
        <div className="cw-top-actions">
          {!SHARED_LTCC_SIMPLIFICATION && <label className="cw-input-resolution" data-testid="control-input-resolution">
            <span>{SHARED_LTCC_SIMPLIFICATION ? 'Simplification' : 'Input detail'}
              <b>{SHARED_LTCC_SIMPLIFICATION ? `${Math.round((100 - inputResolution) * 10)}%` : `${inputResolution}%`}</b></span>
            <input type="range" min={0} max={SHARED_LTCC_SIMPLIFICATION ? 1000 : 100}
              step={SHARED_LTCC_SIMPLIFICATION ? 10 : 1}
              value={SHARED_LTCC_SIMPLIFICATION ? (100 - inputResolution) * 10 : inputResolution}
              aria-label={SHARED_LTCC_SIMPLIFICATION ? 'Shared simplification amount' : 'Conway input resolution'}
              onChange={event => setInputResolution(Number(event.target.value))}
              onPointerUp={commitInputResolution} onKeyUp={commitInputResolution} onBlur={commitInputResolution}
              disabled={!sourcePacketRef.current || busy} data-testid="slider-conway-input-resolution" />
            <small>{SHARED_LTCC_SIMPLIFICATION ? 'Higher removes more points · rebuilds from retained paths' : 'Lower = fewer points · 50% balanced'}</small>
          </label>}
          {!EXTERNAL_MODE_CONTROL && <div className="cw-seg cw-engine-mode" role="group" aria-label="Conway engine">
              <button aria-pressed={workbenchMode === "classic"} onClick={() => setWorkbenchMode("classic")}
                data-testid="button-engine-classic">Classic</button>
              <button aria-pressed={workbenchMode === "ltcc"} onClick={() => setWorkbenchMode("ltcc")}
                aria-label="LTCC — LaBudde TRUCHET curvilinear Conway"
                title="LaBudde TRUCHET curvilinear Conway"
                data-testid="button-engine-ltcc">LTCC</button>
            </div>}
          {workbenchMode === "classic" && <>
            <button className="cw-btn" onClick={() => {
              const section = document.querySelector<HTMLElement>('[data-testid="section-original-fills"]');
              section?.scrollIntoView({ block: "start", behavior: "smooth" }); section?.focus({ preventScroll: true });
            }}>Fills</button>
          </>}
          {workbenchMode === "ltcc" && <button className="cw-btn" onClick={() => {
            const section = document.querySelector<HTMLElement>('[data-testid="section-ltcc-result-fills"]');
            section?.scrollIntoView({ block: "center", behavior: "smooth" }); section?.focus({ preventScroll: true });
          }} data-testid="button-ltcc-result-fills">Result fills</button>}
          <button className="cw-btn" onClick={workbenchMode === "classic" ? undo : ltcc.undo}
            disabled={workbenchMode === "classic" ? !engine.canUndo : !ltcc.canUndo} data-testid="button-undo">Undo</button>
          <button className="cw-btn" onClick={workbenchMode === "classic" ? redo : ltcc.redo}
            disabled={workbenchMode === "classic" ? !engine.canRedo : !ltcc.canRedo} data-testid="button-redo">Redo</button>
          <button className="cw-btn cw-btn-gold" type="button" onClick={saveJpeg}
            disabled={workbenchMode === "ltcc" ? (!ltcc.displayMesh || ltcc.busy || savingJpeg) : (!shown || busy || savingJpeg)}
            data-testid="button-save-jpeg">
            {savingJpeg ? "Saving JPEG…" : "Save JPEG · 2048 px"}
          </button>
        </div>
        {EMBEDDED ? <span className="cw-small" data-testid="text-embedded">Workbench window</span> : (
          <nav className="cw-nav">
            <Link href="/" data-testid="link-suite-home">Suite home</Link>
            <a href={SOURCE_URL} data-testid="link-source">Approximation Again</a>
          </nav>
        )}
      </header>
      {jpegStatus && <div className="cw-jpeg-status" role="status">
        <span>{jpegStatus}</span>
        {preparedJpeg && <div className="cw-row">
          <button className="cw-btn" onClick={shareJpeg}>Share prepared JPEG</button>
          <button className="cw-btn" onClick={() => { downloadPreparedJpeg(preparedJpeg); setJpegStatus("JPEG download started."); }}>Download prepared JPEG</button>
        </div>}
      </div>}

      <main className={`cw-main ${EMBEDDED && controlsCollapsed ? 'cw-menu-collapsed' : ''}`}>
        <aside className={`cw-panel ${EMBEDDED && controlsCollapsed ? 'cw-panel-collapsed' : ''}`}>
          {EMBEDDED && <button type="button" className="cw-panel-toggle"
            aria-label={controlsCollapsed ? 'Expand Conway controls' : 'Collapse Conway controls'}
            aria-expanded={!controlsCollapsed} title={controlsCollapsed ? 'Expand controls' : 'Collapse controls'}
            onClick={() => setControlsCollapsed(value => !value)} data-testid="button-toggle-conway-menu">
            {controlsCollapsed ? '›' : '‹'}
          </button>}
          {!controlsCollapsed && <div className="cw-panel-content">
          <div className={`cw-status ${workbenchMode === "ltcc" ? (ltcc.busy ? "busy" : ltcc.displayMesh ? "applied" : "") : (busy ? "busy" : applied ? "applied" : "")}`}
            data-testid="status-active" role="status">
            {workbenchMode === "ltcc" ? ltcc.statusText : busy ? "Working in background…" : !originalGraph ? "No grid loaded" :
              `${engine.history.cursor + 1} operations · viewing ${isApplied ? "Applied" : "Original"} · ${shown?.faces.length ?? 0} polygons · ${layerOptions.length} ${layerOptions.length === 1 ? "group" : "groups"}`}
          </div>
          {msg && <div className={`cw-msg ${msg.kind}`} data-testid="text-message">{msg.text}</div>}
          {storageMsg && <div className="cw-msg err" data-testid="text-storage-error">{storageMsg}</div>}
          {workbenchMode === "classic" && colorError && <div className="cw-msg err" role="alert">{colorError}</div>}

          <section className="cw-section" aria-label="Canvas appearance">
            <h2>Canvas appearance</h2>
            <label className="cw-field">
              <span>Background color</span>
              <input type="color" value={backgroundColor}
                onChange={event => setBackgroundColor(event.target.value)}
                data-testid="input-conway-background-color" />
            </label>
            <div className="cw-row" role="group" aria-label="Background presets">
              <button type="button" className="cw-btn" aria-pressed={backgroundColor === "#0c1724"}
                onClick={() => setBackgroundColor("#0c1724")}>Dark</button>
              <button type="button" className="cw-btn" aria-pressed={backgroundColor === "#f8f6f0"}
                onClick={() => setBackgroundColor("#f8f6f0")}>Light</button>
            </div>
          </section>

          {workbenchMode === "classic" && shown && (
            <div className="cw-counts" data-testid="text-counts">
              <div><b>{shown.vertices.length}</b><span>{isApplied ? `points (${shown.vertices.length - origVertCount} new)` : "vertices"}</span></div>
              <div><b>{shown.edges.length}</b><span>edges</span></div>
              <div><b>{shown.faces.length}</b><span>polygons</span></div>
            </div>
          )}

          {workbenchMode === "ltcc" ? (
            <ConwayLtccControls
              source={ltcc.source} onSourceChange={ltcc.setSource} importAvailable={!!originalGraph}
              seed={ltcc.seed} onSeedChange={ltcc.setSeed} notation={ltcc.notation} onNotationChange={ltcc.setNotation}
              engine={ltcc.engine} onEngineChange={ltcc.setEngine} tension={ltcc.tension} onTensionChange={ltcc.setTension}
              boundary={ltcc.boundary} onBoundaryChange={ltcc.setBoundary} tilePreview={ltcc.tilePreview}
              tilePreviewEnabled={ltcc.tilePreviewEnabled} onTilePreviewChange={ltcc.setTilePreview}
              sharedSimplificationEnabled={SHARED_LTCC_SIMPLIFICATION}
                sharedSimplification={Math.round(pendulumReductionFromDetail(inputResolution))}
              onSharedSimplificationChange={changeSharedSimplification}
              onSharedSimplificationCommit={commitInputResolution}
              endpointJoinPercentEnabled={RAW_PENDULUM_SOURCE}
              endpointJoinPercent={endpointJoinPercent}
              onEndpointJoinPercentChange={changeEndpointJoinPercent}
              diagnosticPhase={diagnosticPhase}
              diagnosticSnapshot={diagnosticSnapshot}
              diagnosticEvents={diagnosticEvents}
              preview={ltcc.preview} statusText={pendulumPreparationStatus || ltcc.statusText}
              showFills={ltcc.showFills} onShowFillsChange={ltcc.setShowFills}
              lineWidth={ltcc.lineWidth} onLineWidthChange={ltcc.setLineWidth}
              sourceLineWidth={ltcc.sourceLineWidth} onSourceLineWidthChange={ltcc.setSourceLineWidth}
              sourceColorMode={ltcc.sourceColorMode} onSourceColorModeChange={ltcc.setSourceColorMode}
              sourceStrokeColor={ltcc.sourceStrokeColor} onSourceStrokeColorChange={ltcc.setSourceStrokeColor}
              sourceOutline={ltcc.sourceOutline} onSourceOutlineChange={ltcc.setSourceOutline}
              sourceOutlineWidth={ltcc.sourceOutlineWidth} onSourceOutlineWidthChange={ltcc.setSourceOutlineWidth}
              sourceOutlineColorMode={ltcc.sourceOutlineColorMode}
              onSourceOutlineColorModeChange={ltcc.setSourceOutlineColorMode}
              sourceOutlineColor={ltcc.sourceOutlineColor} onSourceOutlineColorChange={ltcc.setSourceOutlineColor}
              resultColorMode={ltcc.resultColorMode} onResultColorModeChange={ltcc.setResultColorMode}
              resultStrokeColor={ltcc.resultStrokeColor} onResultStrokeColorChange={ltcc.setResultStrokeColor}
              resultOutline={ltcc.resultOutline} onResultOutlineChange={ltcc.setResultOutline}
              resultOutlineWidth={ltcc.resultOutlineWidth} onResultOutlineWidthChange={ltcc.setResultOutlineWidth}
              resultOutlineColorMode={ltcc.resultOutlineColorMode}
              onResultOutlineColorModeChange={ltcc.setResultOutlineColorMode}
              resultOutlineColor={ltcc.resultOutlineColor} onResultOutlineColorChange={ltcc.setResultOutlineColor}
              baseOpacity={ltcc.baseOpacity} onBaseOpacityChange={ltcc.setBaseOpacity}
              sourceBlur={ltcc.sourceBlur} onSourceBlurChange={ltcc.setSourceBlur}
              resultOpacity={ltcc.resultOpacity} onResultOpacityChange={ltcc.setResultOpacity}
              resultBlur={ltcc.resultBlur} onResultBlurChange={ltcc.setResultBlur}
              useFullLimit={ltcc.useFullLimit} onFullLimitChange={ltcc.setUseFullLimit}
              sourceFill={ltcc.sourceFill} onSourceFillChange={ltcc.setSourceFill}
              resultFill={ltcc.resultFill} onResultFillChange={ltcc.setResultFill}
              canUseConwayStructure={ltcc.canUseConwayStructure}
              conwayStructureReason={ltcc.conwayStructureReason}
              resultStructureEstimate={ltcc.resultStructureEstimate}
              errorText={ltcc.errorText} errorKind={ltcc.errorKind} vertexCount={ltcc.displayMesh?.vertices.size}
              edgeCount={ltccEdgeCount}
              faceCount={ltcc.displayMesh?.faces.size} halfEdgeCount={ltcc.displayMesh?.halfEdges.size}
              exportDisabled={!ltcc.displayMesh || ltcc.busy} onExportSvg={exportLtccSvg} />
          ) : <>
          <div className="cw-seg" role="tablist" aria-label="Panel">
            <button aria-pressed={panelMode === "conway"} onClick={() => setPanelMode("conway")} data-testid="button-panel-conway">Conway controls</button>
            <button aria-pressed={panelMode === "paint"} onClick={() => setPanelMode("paint")} data-testid="button-panel-paint">Painting</button>
          </div>
          {paintError && <div className="cw-msg err" role="alert">{paintError}</div>}
          {panelMode === "paint" ? <>
            <p className="cw-small">Brushes repaint fixed edges. Geometry, vertex counts and the recipe never change. Each layer keeps its own brush. An enabled painting replaces that layer's plain lines and follows its visibility switch; the result painting covers only new Conway edges.</p>
            <div className="cw-row">
              <button className="cw-btn" onClick={() => stepPaint("undo")} disabled={!paintHistory.canUndo && JSON.stringify(paintHistory.value) === JSON.stringify(paintLatest.current)} data-testid="button-paint-undo">Undo painting</button>
              <button className="cw-btn" onClick={() => stepPaint("redo")} disabled={!paintHistory.canRedo} data-testid="button-paint-redo">Redo painting</button>
            </div>
            <ConwayPaintControls title="Paint original drawing" value={originalPaint} onChange={next => changePaint("original", next)} />
            <ConwayPaintControls title="Paint Conway result" value={resultPaint} onChange={next => changePaint("result", next)} resultLayer />
            {!transformedGraph && resultPaint.enabled && <p className="cw-small">Apply a recipe to see the result painting.</p>}
          </> : <>
          <ConwayTransformControls loaded={!!originalGraph} busy={busy} applied={applied} recipe={engine.recipe}
            layerOptions={layerOptions} selectedLayerIds={selectedLayerIds} onLayerSelectionChange={setSelectedLayerIds}
            steps={engine.history.steps} cursor={engine.history.cursor} warnings={engine.warnings}
            operationNotice={engine.operationNotice} onDismissOperationNotice={engine.dismissOperationNotice}
            displayHint={operationDisplayHint} problem={engine.problem} onDismissProblem={engine.dismissProblem}
            onTryHeavy={engine.tryHeavy} heavyRunning={engine.heavyRunning}
            onApply={apply} onReset={reset} onCancel={engine.cancel} onCopyRecipe={copyRecipe} />

          <section className="cw-section">
            <h2>View</h2>
            <div className="cw-seg">
              <button aria-pressed={view === "original"} onClick={() => setView("original")} disabled={!originalGraph} data-testid="button-view-original">Original</button>
              <button aria-pressed={view === "transformed"} onClick={() => setView("transformed")} disabled={!transformedGraph} data-testid="button-view-transformed">Applied</button>
            </div>
            <label className="cw-check"><input type="checkbox" checked={showCells} onChange={e => setShowCells(e.target.checked)} data-testid="checkbox-cells" />All polygon fills</label>
            <h2 style={{ marginTop: 12 }}>Layer visibility</h2>
            <label className="cw-check"><input type="checkbox" checked={visibility.originalLines}
              onChange={e => setVisibility(v => ({ ...v, originalLines: e.target.checked }))} data-testid="checkbox-original-lines" />Original grid lines</label>
            <label className="cw-check"><input type="checkbox" checked={visibility.conwayLines}
              onChange={e => setVisibility(v => ({ ...v, conwayLines: e.target.checked }))} data-testid="checkbox-conway-lines" />Conway-added lines</label>
            <label className="cw-check"><input type="checkbox" checked={showVerts} onChange={e => setShowVerts(e.target.checked)} data-testid="checkbox-vertices" />All vertices</label>
            <label className="cw-check"><input type="checkbox" checked={visibility.originalVertices} disabled={!showVerts}
              onChange={e => setVisibility(v => ({ ...v, originalVertices: e.target.checked }))} data-testid="checkbox-original-vertices" />Original vertices</label>
            <label className="cw-check"><input type="checkbox" checked={visibility.conwayVertices} disabled={!showVerts}
              onChange={e => setVisibility(v => ({ ...v, conwayVertices: e.target.checked }))} data-testid="checkbox-conway-vertices" />Conway-created vertices</label>
          </section>

          <ConwayFillControls kind="original" value={originalFill} conflicts={originalFills.conflicts} onChange={setOriginalFill}
            hasSourceFills={!!originalGraph?.sourceFills} />
          <ConwayFillControls kind="conway" value={conwayFill} conflicts={conwayFills.conflicts} onChange={setConwayFill} />

          <LineAppearanceControls title="Original grid lines" kind="original" value={originalStyle}
            blur={originalBlur} onBlurChange={setOriginalBlur}
            onChange={setOriginalStyle} onReset={() => { setOriginalStyle({ ...originalLineDefaults }); setOriginalBlur(0); }} />
          <LineAppearanceControls title="Conway-added lines" kind="conway" value={conwayStyle}
            blur={conwayBlur} onBlurChange={setConwayBlur}
            onChange={setConwayStyle} onReset={() => { setConwayStyle({ ...conwayLineDefaults }); setConwayBlur(0); }} />
          <section className="cw-section" aria-label="Vertex appearance">
            <h2>Vertices</h2>
            <p className="cw-small">Original points stay solid; new Conway points stay hollow. Appearance changes never alter geometry.</p>
            <VertexAppearanceControls title="Original vertices" value={originalVertices}
              onChange={setOriginalVertices} onReset={() => setOriginalVertices({ ...originalVertexDefaults })} />
            <VertexAppearanceControls title="Conway-created vertices" value={conwayVertices}
              onChange={setConwayVertices} onReset={() => setConwayVertices({ ...conwayVertexDefaults })} />
          </section>
          </>}
          </>}

          <section className="cw-section">
            <h2>Import</h2>
            <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} placeholder="Paste conway-way-grid JSON" data-testid="input-paste" />
            <div className="cw-row" style={{ marginTop: 8 }}>
              <button className="cw-btn" onClick={() => loadText(pasteText, true, "Pasted grid")} disabled={!pasteText.trim() || busy} data-testid="button-load-paste">Load pasted</button>
              <label className="cw-btn" style={{ display: "inline-flex", alignItems: "center" }} data-testid="button-file">
                Open JSON file
                <input type="file" accept=".json,application/json" hidden onChange={e => { onFile(e.target.files?.[0]); e.target.value = ""; }} data-testid="input-file" />
              </label>
            </div>
          </section>

          <section className="cw-section">
            <h2>Original packet</h2>
            <button className="cw-btn" onClick={copyOriginal} disabled={!packet} data-testid="button-copy">Copy original packet</button>
            {copyFallback && <textarea readOnly value={copyFallback} onFocus={e => e.target.select()} style={{ marginTop: 8 }} data-testid="text-copy-fallback" />}
            {packet && <p className="cw-small" style={{ marginTop: 8 }} data-testid="text-source">Source: {packet.source} - {packet.segments.length} segments</p>}
          </section>
          </div>}
        </aside>

        <section className="cw-stage">
          {workbenchMode === "ltcc" ? (
            <>
              <div className="cw-stage-bar">
                <span data-testid="text-ltcc-view-label">
                  LTCC · {ltcc.preview === "source" ? "Source" : ltcc.preview === "overlay"
                    ? `Overlay (${ltcc.notation || "identity"}${ltcc.source === "seed" ? ltcc.seed : ""})`
                    : `Result (${ltcc.notation || "identity"}${ltcc.source === "seed" ? ltcc.seed : ""})`}
                </span>
                <div className="cw-ltcc-stage-mode" role="group" aria-label="LTCC layer view">
                  <span>View</span>
                  <div className="cw-seg">
                    <button type="button" aria-pressed={ltcc.preview === "source"}
                      onClick={() => ltcc.setPreview("source")} data-testid="button-ltcc-preview-source">Source</button>
                    <button type="button" aria-pressed={ltcc.preview === "overlay"}
                      onClick={() => ltcc.setPreview("overlay")} data-testid="button-ltcc-preview-overlay">Overlay</button>
                    <button type="button" aria-pressed={ltcc.preview === "result"}
                      onClick={() => ltcc.setPreview("result")} data-testid="button-ltcc-preview-result">Result</button>
                  </div>
                </div>
                <span className="cw-small">
                  {ltcc.source === "seed" ? `Seed ${ltcc.seed}` : "Imported drawing"} · {ltcc.engine} ·
                  {" "}{ltcc.displayMesh?.faces.size ?? 0} faces · {ltcc.displayMesh?.halfEdges.size ?? 0} half-edges
                  {RAW_PENDULUM_SOURCE && pendulumPreparationStatus
                    ? <span data-testid="text-pendulum-source-status"> · {pendulumPreparationStatus}</span> : ""}
                </span>
              </div>
              <div className="cw-ltcc-canvas-wrap" data-testid="stage-ltcc" style={{ backgroundColor }}>
                <ConwayLtccSvgPreview mesh={ltcc.displayMesh}
                  sourceMesh={ltcc.coloredSourceMesh ?? ltcc.sourceMesh} viewMode={ltcc.preview} engineKind={ltcc.engine}
                  strands={ltcc.displayStrands} sourceStrands={ltcc.sourceStrands}
                  boundary={ltcc.boundary} tilePreview={ltcc.tilePreview}
                  frameWidth={packet?.width} frameHeight={packet?.height}
                  baseOpacity={ltcc.baseOpacity} sourceBlur={ltcc.sourceBlur}
                  resultOpacity={ltcc.resultOpacity} resultBlur={ltcc.resultBlur}
                  sourceColorMode={ltcc.sourceColorMode} sourceStrokeColor={ltcc.sourceStrokeColor}
                  sourceOutline={ltcc.sourceOutline} sourceOutlineWidth={ltcc.sourceOutlineWidth}
                  sourceOutlineColorMode={ltcc.sourceOutlineColorMode} sourceOutlineColor={ltcc.sourceOutlineColor}
                  resultColorMode={ltcc.resultColorMode} resultStrokeColor={ltcc.resultStrokeColor}
                  resultOutline={ltcc.resultOutline} resultOutlineWidth={ltcc.resultOutlineWidth}
                  resultOutlineColorMode={ltcc.resultOutlineColorMode} resultOutlineColor={ltcc.resultOutlineColor}
                  backgroundColor={backgroundColor} showFills={ltcc.showFills}
                  lineWidth={ltcc.lineWidth} sourceLineWidth={ltcc.sourceLineWidth}
                  svgRef={ltccSvgRef} onCropChange={handleLtccCropChange} />
              </div>
            </>
          ) : busy && !shown ? <div className="cw-skel" /> : !shown ? (
            <div className="cw-empty" data-testid="state-empty">
              <h2>No lattice yet</h2>
              <p>Conway Way works on a grid exported from {EMBEDDED ? "Approximation Again" : <a href={SOURCE_URL} data-testid="link-empty-source">Approximation Again</a>}. Export there and you will land here with it loaded. You can also paste or open a packet file.</p>
              <button className="cw-btn" onClick={() => build(exampleSquareGrid(), false, "Example square grid")} data-testid="button-load-example">Load example square grid</button>
            </div>
          ) : (
            <>
              <div className="cw-stage-bar">
                <span data-testid="text-view-label">{isApplied ? `Applied (${engine.recipe})` : "Original"} - {shown.width} x {shown.height}</span>
                <span className="cw-legend">
                  <span><i style={{ background: "hsl(352 62% 52%)" }} />grid colors</span>
                  <span><i style={{ background: "hsl(222 30% 16%)", height: 2, borderTop: "1px dashed" }} />frame</span>
                  <span><i style={{ background: "linear-gradient(90deg,#c2414f,#24708f)" }} />Conway: {conwayStyle.mode === "source" ? "mixed source" : conwayStyle.mode}</span>
                </span>
              </div>
              <div className="cw-svgwrap" style={{ backgroundColor }}>
                <ConwayDrawing graph={shown} originalGraph={originalGraph!}
                  originalStyle={originalStyle} conwayStyle={conwayStyle} originalBlur={originalBlur}
                  conwayBlur={conwayBlur} backgroundColor={backgroundColor}
                  originalVertices={originalVertices} conwayVertices={conwayVertices}
                  faceColors={[]} fillOpacity={originalFill.opacity}
                  fillLayers={{ original: { graph: originalGraph!, style: originalFill, prepared: originalFills },
                    conway: isApplied ? { graph: shown, style: conwayFill, prepared: conwayFills } : undefined }}
                  showCells={showCells} showVerts={showVerts} dark={false}
                  visibility={visibility} svgRef={drawingRef}
                  paintImages={{ original: paintImages.original, result: isApplied ? paintImages.result : undefined }} />
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
