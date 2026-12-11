// ============================================================================
// usePolyformPacker — React hook wiring the OptimizedPackingEngine to animation
// Owns the engine instance ref, animStopRef, and animation frame loop.
// Pattern mirrors startMCAllSettings in app-32.tsx (setTimeout-based loop).
// ============================================================================

import { useRef, useState, useCallback } from "react";
import {
  OptimizedPackingEngine,
  EngineConfig,
  EngineSnapshot,
  Polyform,
} from "./polyformPacker";
import { PackerRenderInstance } from "./types";
import { LatticeType, Cell } from "./types";

export interface PackerShapeSlot {
  id: string;
  name: string;
  lattice: LatticeType;
  cells: Cell[];
  color: string;
  opacity: number;
  locked?: boolean;
}

export interface UsePolyformPackerReturn {
  packerInstances: PackerRenderInstance[] | null;
  gapInstances: PackerRenderInstance[] | null;
  isAnimating: boolean;
  wasStopped: boolean;
  packingDensity: number;
  statusMsg: string;
  dsaturColors: Map<string, number> | null;
  startPack: (
    slots: PackerShapeSlot[],
    selectedIds: Set<string>,
    config: EngineConfig,
    canvasW: number,
    canvasH: number,
    cellSize: number,
    batchSize: number,
  ) => void;
  stopPack: () => void;
  resumePack: () => void;
  repack: (newSeed: number) => void;
  clearPack: () => void;
  runGapFill: (fuzzyThreshold: number, gapPolyform?: Polyform | null) => void;
  runShuffledContinue: (fuzzyThreshold: number) => void;
  runDSatur: () => Map<string, number> | null;
  createSnapshot: () => EngineSnapshot | null;
  restoreSnapshot: (snap: EngineSnapshot) => void;
  getGapCells: () => Cell[];
}

export function usePolyformPacker(): UsePolyformPackerReturn {
  const engineRef = useRef<OptimizedPackingEngine | null>(null);
  const animStopRef = useRef(false);
  const currentSlotsRef = useRef<PackerShapeSlot[]>([]);
  const currentSelectedIdsRef = useRef<Set<string>>(new Set());
  const currentConfigRef = useRef<EngineConfig | null>(null);
  const currentCanvasRef = useRef<{ W: number; H: number; cellSize: number } | null>(null);
  const batchSizeRef = useRef(10);
  // Tracks the step count across stop/resume cycles so the status reads correctly
  const stoppedStepRef = useRef(0);

  const [packerInstances, setPackerInstances] = useState<PackerRenderInstance[] | null>(null);
  const [gapInstances, setGapInstances] = useState<PackerRenderInstance[] | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [wasStopped, setWasStopped] = useState(false);
  const [packingDensity, setPackingDensity] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [dsaturColors, setDsaturColors] = useState<Map<string, number> | null>(null);

  // Build PackerRenderInstance[] from placed instances in the engine,
  // looking up color/opacity from the slots map (enables instant recolor).
  const buildRenderInstances = useCallback(
    (engine: OptimizedPackingEngine, slots: PackerShapeSlot[], opacityScale = 1.0): PackerRenderInstance[] => {
      const slotMap = new Map<string, PackerShapeSlot>();
      for (const s of slots) slotMap.set(s.id, s);
      const instances: PackerRenderInstance[] = [];
      for (const [, inst] of engine.getPlacedInstances()) {
        const slot = slotMap.get(inst.polyformId);
        if (!slot) continue;
        instances.push({
          instanceId: inst.id,
          polyformId: inst.polyformId,
          worldCells: inst.worldCells,
          colorHex: slot.color,
          opacity: slot.opacity * opacityScale,
        });
      }
      return instances;
    },
    [],
  );

  const startPack = useCallback(
    (
      slots: PackerShapeSlot[],
      selectedIds: Set<string>,
      config: EngineConfig,
      canvasW: number,
      canvasH: number,
      cellSize: number,
      batchSize: number,
    ) => {
      animStopRef.current = true;
      batchSizeRef.current = batchSize;

      const selectedSlots = slots.filter(s => selectedIds.has(s.id) && s.cells.length > 0);
      if (selectedSlots.length === 0) {
        setStatusMsg("Select at least one shape to pack.");
        return;
      }

      const polyforms: Polyform[] = selectedSlots.map(s => ({
        id: s.id,
        lattice: s.lattice,
        cells: s.cells,
      }));

      const useToroidal = config.allowToroidal && config.toroidalSize > 0;
      const gridW = useToroidal ? config.toroidalSize : Math.ceil(canvasW / cellSize);
      const gridH = useToroidal ? config.toroidalSize : Math.ceil(canvasH / cellSize);
      const fullConfig: EngineConfig = { ...config, gridWidth: gridW, gridHeight: gridH };

      currentSlotsRef.current = slots;
      currentSelectedIdsRef.current = new Set(selectedIds);
      currentConfigRef.current = fullConfig;
      currentCanvasRef.current = { W: canvasW, H: canvasH, cellSize };

      // In toroidal tile mode derive starting cell from seed so each seed
      // produces a genuinely different tile arrangement (not just shape order).
      const canvasCenterCell: Cell = useToroidal && gridW > 0 && gridH > 0
        ? {
            u: ((config.seed * 1664525 + 1013904223) >>> 0) % gridW,
            v: (((((config.seed * 1664525 + 1013904223) >>> 0) * 1664525 + 1013904223) >>> 0)) % gridH,
          }
        : { u: 0, v: 0 };
      const engine = new OptimizedPackingEngine(polyforms, fullConfig, canvasCenterCell);
      engineRef.current = engine;

      animStopRef.current = false;
      stoppedStepRef.current = 0;
      setIsAnimating(true);
      setWasStopped(false);
      setDsaturColors(null);
      setGapInstances(null);
      setPackerInstances([]);
      setStatusMsg("Packing…");

      let step = 0;
      const loop = () => {
        if (animStopRef.current) {
          stoppedStepRef.current = step;
          setIsAnimating(false);
          setWasStopped(true);
          const density = engine.calculatePackingDensity();
          setPackingDensity(density);
          setStatusMsg(`Stopped · ${step} shapes · ${Math.round(density * 100)}% density`);
          setPackerInstances(buildRenderInstances(engine, slots));
          const colors = engine.getDSaturGraph().executeColoring();
          setDsaturColors(new Map(colors));
          return;
        }

        let canContinue = true;
        const n = batchSizeRef.current;
        for (let b = 0; b < n; b++) {
          if (!engine.executePackingStep()) { canContinue = false; break; }
          step++;
        }

        setPackerInstances(buildRenderInstances(engine, slots));
        const density = engine.calculatePackingDensity();
        setPackingDensity(density);

        if (canContinue) {
          setStatusMsg(`Placing shape ${step}… ${Math.round(density * 100)}% density`);
          requestAnimationFrame(loop);
        } else {
          stoppedStepRef.current = step;
          setIsAnimating(false);
          setWasStopped(false);
          setStatusMsg(`Complete · ${step} shapes · ${Math.round(density * 100)}% density`);
          const colors = engine.getDSaturGraph().executeColoring();
          setDsaturColors(new Map(colors));
        }
      };

      requestAnimationFrame(loop);
    },
    [buildRenderInstances],
  );

  const stopPack = useCallback(() => {
    animStopRef.current = true;
  }, []);

  const resumePack = useCallback(() => {
    const engine = engineRef.current;
    const slots = currentSlotsRef.current;
    if (!engine || isAnimating) return;

    animStopRef.current = false;
    setIsAnimating(true);
    setWasStopped(false);

    let step = stoppedStepRef.current;
    const loop = () => {
      if (animStopRef.current) {
        stoppedStepRef.current = step;
        setIsAnimating(false);
        setWasStopped(true);
        const density = engine.calculatePackingDensity();
        setPackingDensity(density);
        setStatusMsg(`Stopped · ${step} shapes · ${Math.round(density * 100)}% density`);
        setPackerInstances(buildRenderInstances(engine, slots));
        const colors = engine.getDSaturGraph().executeColoring();
        setDsaturColors(new Map(colors));
        return;
      }

      let canContinue = true;
      const n = batchSizeRef.current;
      for (let b = 0; b < n; b++) {
        if (!engine.executePackingStep()) { canContinue = false; break; }
        step++;
      }

      setPackerInstances(buildRenderInstances(engine, slots));
      const density = engine.calculatePackingDensity();
      setPackingDensity(density);

      if (canContinue) {
        setStatusMsg(`Placing shape ${step}… ${Math.round(density * 100)}% density`);
        requestAnimationFrame(loop);
      } else {
        stoppedStepRef.current = step;
        setIsAnimating(false);
        setWasStopped(false);
        setStatusMsg(`Complete · ${step} shapes · ${Math.round(density * 100)}% density`);
        const colors = engine.getDSaturGraph().executeColoring();
        setDsaturColors(new Map(colors));
      }
    };

    requestAnimationFrame(loop);
  }, [isAnimating, buildRenderInstances]);

  const repack = useCallback(
    (newSeed: number) => {
      const config = currentConfigRef.current;
      const slots = currentSlotsRef.current;
      const selectedIds = currentSelectedIdsRef.current;
      if (!config || slots.length === 0) return;

      // Honor the same selected IDs that were used in the original pack
      const selectedSlots = slots.filter(s => selectedIds.has(s.id) && s.cells.length > 0);
      if (selectedSlots.length === 0) return;

      const polyforms: Polyform[] = selectedSlots.map(s => ({
        id: s.id,
        lattice: s.lattice,
        cells: s.cells,
      }));

      const canvas = currentCanvasRef.current;
      if (!canvas) return;

      const useToroidal = config.allowToroidal && config.toroidalSize > 0;
      const gridW = useToroidal ? config.toroidalSize : Math.ceil(canvas.W / canvas.cellSize);
      const gridH = useToroidal ? config.toroidalSize : Math.ceil(canvas.H / canvas.cellSize);
      const fullConfig: EngineConfig = { ...config, seed: newSeed, gridWidth: gridW, gridHeight: gridH };
      const canvasCenterCell: Cell = useToroidal && gridW > 0 && gridH > 0
        ? {
            u: ((newSeed * 1664525 + 1013904223) >>> 0) % gridW,
            v: (((((newSeed * 1664525 + 1013904223) >>> 0) * 1664525 + 1013904223) >>> 0)) % gridH,
          }
        : { u: 0, v: 0 };
      const newEngine = new OptimizedPackingEngine(polyforms, fullConfig, canvasCenterCell);
      engineRef.current = newEngine;
      currentConfigRef.current = fullConfig;

      animStopRef.current = false;
      setIsAnimating(true);
      setDsaturColors(null);
      setGapInstances(null);
      setPackerInstances([]);
      setStatusMsg("Repacking…");

      let step = 0;
      const loop = () => {
        if (animStopRef.current) {
          setIsAnimating(false);
          const density = newEngine.calculatePackingDensity();
          setPackingDensity(density);
          setStatusMsg(`Stopped · ${step} shapes · ${Math.round(density * 100)}% density`);
          setPackerInstances(buildRenderInstances(newEngine, slots));
          const colors = newEngine.getDSaturGraph().executeColoring();
          setDsaturColors(new Map(colors));
          return;
        }
        let canContinue = true;
        const n = batchSizeRef.current;
        for (let b = 0; b < n; b++) {
          if (!newEngine.executePackingStep()) { canContinue = false; break; }
          step++;
        }
        setPackerInstances(buildRenderInstances(newEngine, slots));
        const density = newEngine.calculatePackingDensity();
        setPackingDensity(density);
        if (canContinue) {
          setStatusMsg(`Placing shape ${step}… ${Math.round(density * 100)}% density`);
          requestAnimationFrame(loop);
        } else {
          setIsAnimating(false);
          setStatusMsg(`Complete · ${step} shapes · ${Math.round(density * 100)}% density`);
          const colors = newEngine.getDSaturGraph().executeColoring();
          setDsaturColors(new Map(colors));
        }
      };
      requestAnimationFrame(loop);
    },
    [buildRenderInstances],
  );

  const clearPack = useCallback(() => {
    animStopRef.current = true;
    setIsAnimating(false);
    setPackerInstances(null);
    setGapInstances(null);
    setPackingDensity(0);
    setDsaturColors(null);
    setStatusMsg("");
    engineRef.current = null;
  }, []);

  const runGapFill = useCallback(
    (fuzzyThreshold: number, gapPolyform?: Polyform | null) => {
      const engine = engineRef.current;
      const slots = currentSlotsRef.current;
      const config = currentConfigRef.current;
      if (!engine || slots.length === 0) return;

      setStatusMsg("Running gap fill…");

      // Use BFS-derived gap cells (empty cells adjacent to placed shapes)
      const gapCells = engine.getBfsGapCells();
      if (gapCells.length === 0) {
        setStatusMsg("No gap cells found.");
        return;
      }

      // If a gap polyform was drawn, temporarily swap it in for the fill pass
      let savedShapes: ReturnType<typeof engine.swapPolyforms> | null = null;
      if (gapPolyform) {
        savedShapes = engine.swapPolyforms(
          [gapPolyform],
          config?.allowChiralityFlip ?? true,
        );
      }

      engine.runGapFillPass(gapCells, fuzzyThreshold);

      // Restore original shapes if swapped
      if (savedShapes) engine.restorePolyforms(savedShapes);

      // Split into original + gap-fill instances
      const allPlacedIds = new Set(
        [...engine.getPlacedInstances().keys()],
      );

      // Rebuild original instances with current slot colors (rehydration)
      const slotMap = new Map<string, PackerShapeSlot>();
      for (const s of slots) { if (s) slotMap.set(s.id, s); }

      const mainInstances: PackerRenderInstance[] = [];
      const newGapInstances: PackerRenderInstance[] = [];

      for (const [, inst] of engine.getPlacedInstances()) {
        const slot = slotMap.get(inst.polyformId);
        const color = slot?.color ?? (gapPolyform ? "#ffffff" : "#888888");
        const baseOpacity = slot?.opacity ?? 0.65;

        const ri: PackerRenderInstance = {
          instanceId: inst.id,
          polyformId: inst.polyformId,
          worldCells: inst.worldCells,
          colorHex: color,
          opacity: baseOpacity,
        };

        // Gap instances are ones whose polyformId matches the gap shape
        if (gapPolyform && inst.polyformId === gapPolyform.id) {
          newGapInstances.push({ ...ri, opacity: ri.opacity * 0.65 });
        } else {
          mainInstances.push(ri);
        }
      }

      if (gapPolyform) {
        setGapInstances(newGapInstances);
      } else {
        // No gap shape — everything new goes into gapInstances at reduced opacity
        const existingMainCount = (packerInstances ?? []).length;
        const allInstances = [...mainInstances];
        setGapInstances(
          allInstances.slice(existingMainCount).map(i => ({ ...i, opacity: i.opacity * 0.65 })),
        );
        // Keep packerInstances as-is (the gap fills are separate)
      }

      const density = engine.calculatePackingDensity();
      setPackingDensity(density);
      setStatusMsg(`Gap fill done · ${Math.round(density * 100)}% density`);

      const colors = engine.getDSaturGraph().executeColoring();
      setDsaturColors(new Map(colors));
    },
    [packerInstances],
  );

  const runShuffledContinue = useCallback(
    (fuzzyThreshold: number) => {
      const engine = engineRef.current;
      const slots = currentSlotsRef.current;
      if (!engine || slots.length === 0) return;

      // Reseed the RNG so placement order is different — placed pieces stay put
      engine.reshuffleRng(Date.now());

      setStatusMsg("Continuing packing…");

      const gapCells = engine.getBfsGapCells();
      if (gapCells.length === 0) {
        setStatusMsg("No gaps remaining.");
        return;
      }

      engine.runGapFillPass(gapCells, fuzzyThreshold);

      const allInstances = buildRenderInstances(engine, slots);
      setPackerInstances(allInstances);
      setGapInstances(null);

      const density = engine.calculatePackingDensity();
      setPackingDensity(density);
      setStatusMsg(`Continue done · ${allInstances.length} shapes · ${Math.round(density * 100)}% density`);

      const colors = engine.getDSaturGraph().executeColoring();
      setDsaturColors(new Map(colors));
    },
    [buildRenderInstances],
  );

  const runDSatur = useCallback((): Map<string, number> | null => {
    const engine = engineRef.current;
    if (!engine) return null;
    const colors = engine.getDSaturGraph().executeColoring();
    const result = new Map(colors);
    setDsaturColors(result);
    return result;
  }, []);

  const createSnapshot = useCallback((): EngineSnapshot | null => {
    return engineRef.current?.createSnapshot() ?? null;
  }, []);

  const restoreSnapshot = useCallback(
    (snap: EngineSnapshot) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.restoreSnapshot(snap);
      setPackerInstances(buildRenderInstances(engine, currentSlotsRef.current));
      setGapInstances(null);
    },
    [buildRenderInstances],
  );

  const getGapCells = useCallback((): Cell[] => {
    return engineRef.current?.getBfsGapCells() ?? [];
  }, []);

  return {
    packerInstances,
    gapInstances,
    isAnimating,
    wasStopped,
    packingDensity,
    statusMsg,
    dsaturColors,
    startPack,
    stopPack,
    resumePack,
    repack,
    clearPack,
    runGapFill,
    runShuffledContinue,
    runDSatur,
    createSnapshot,
    restoreSnapshot,
    getGapCells,
  };
}
