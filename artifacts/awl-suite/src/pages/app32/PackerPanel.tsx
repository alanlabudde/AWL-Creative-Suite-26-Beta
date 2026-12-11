// ============================================================================
// PackerPanel.tsx — All Packer UI (React component only, no canvas drawing)
// Uses usePolyformPacker hook internally.
// Shape library stored in localStorage "awl-app32-packer-library".
// ============================================================================

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { LatticeType, Cell, PackerRenderInstance } from "./types";
import { usePolyformPacker, PackerShapeSlot } from "./usePolyformPacker";
import { EngineConfig, Polyform } from "./polyformPacker";

const LIBRARY_KEY = "awl-app32-packer-library";
const DRAW_BASE_SIZE = 58;
const BUNDLED_COUNT = 14;
const USER_SLOTS = 20;

// ── Built-in shapes (always present, read-only) ───────────────────────────────
const BUNDLED_SHAPES = [
  {"id":"19ae4bbc-967e-4217-9353-14b96455ec40","name":"Shape 1","lattice":"gaussian","cells":[{"u":-2,"v":3},{"u":-2,"v":2},{"u":-2,"v":1},{"u":-1,"v":1}],"color":"#111111","opacity":1,"locked":true},
  {"id":"0bfeb1e4-ec08-4ba8-99cb-5d436393d750","name":"Shape 2","lattice":"gaussian","cells":[{"u":-2,"v":4},{"u":-2,"v":3},{"u":-1,"v":3},{"u":-2,"v":2},{"u":-1,"v":2}],"color":"#6b7280","opacity":1,"locked":true},
  {"id":"7cd66c22-85df-4f92-aae6-851870003cac","name":"Shape 3","lattice":"gaussian","cells":[{"u":-2,"v":3},{"u":-2,"v":2},{"u":-1,"v":2}],"color":"#7f1d1d","opacity":1,"locked":true},
  {"id":"e9ba7f63-a5e5-443d-b038-71d42ce5d434","name":"Shape 4","lattice":"gaussian","cells":[{"u":-1,"v":2},{"u":0,"v":2},{"u":1,"v":2},{"u":0,"v":3},{"u":0,"v":1}],"color":"#f5f5f4","opacity":1,"locked":true},
  {"id":"79862b8b-c293-4dfe-b14d-b6d5a263d794","name":"Shape 5","lattice":"gaussian","cells":[{"u":0,"v":3},{"u":-1,"v":3},{"u":-2,"v":3},{"u":-2,"v":2},{"u":-2,"v":1},{"u":-1,"v":1},{"u":0,"v":1}],"color":"#374151","opacity":1,"locked":true},
  {"id":"7ce8b6f2-f2b6-4b67-8090-8ff5edbfb6f7","name":"Shape 6","lattice":"gaussian","cells":[{"u":-2,"v":2},{"u":-3,"v":2},{"u":-3,"v":1},{"u":-3,"v":0},{"u":-2,"v":0}],"color":"#b45309","opacity":1,"locked":true},
  {"id":"854878d4-ed8b-43a5-9996-10ada58883a9","name":"Shape 7","lattice":"gaussian","cells":[{"u":-4,"v":3},{"u":-3,"v":3},{"u":-2,"v":3},{"u":-3,"v":2},{"u":-3,"v":1}],"color":"#292524","opacity":1,"locked":true},
  {"id":"c8ae6490-6ee4-4b35-a646-b64cebc017a2","name":"Shape 8","lattice":"gaussian","cells":[{"u":-2,"v":2},{"u":-2,"v":0},{"u":-1,"v":0},{"u":-1,"v":1},{"u":-1,"v":2},{"u":-2,"v":1},{"u":0,"v":0},{"u":0,"v":1},{"u":0,"v":2}],"color":"#d6c9a5","opacity":1,"locked":true},
  {"id":"2e781c30-9148-4e14-bb60-a09879bfbf15","name":"Shape 9","lattice":"gaussian","cells":[{"u":-3,"v":2},{"u":-3,"v":1},{"u":-2,"v":1},{"u":-1,"v":1},{"u":-1,"v":2},{"u":0,"v":1},{"u":1,"v":1},{"u":1,"v":2}],"color":"#111111","opacity":1,"locked":true},
  {"id":"7e6d2869-ae10-4a58-88d9-204fb45a12c8","name":"Shape 10","lattice":"gaussian","cells":[{"u":0,"v":2},{"u":0,"v":3},{"u":-1,"v":3},{"u":-2,"v":3},{"u":-2,"v":2},{"u":-2,"v":1},{"u":-2,"v":0},{"u":-1,"v":0},{"u":0,"v":0},{"u":1,"v":0},{"u":2,"v":0},{"u":2,"v":1},{"u":2,"v":2},{"u":2,"v":3}],"color":"#6b7280","opacity":1,"locked":true},
  {"id":"5635bb72-cd2c-45d2-9d72-a830513a9a58","name":"Shape 11","lattice":"gaussian","cells":[{"u":-2,"v":1},{"u":-2,"v":0},{"u":-1,"v":0},{"u":0,"v":0},{"u":0,"v":1},{"u":0,"v":2},{"u":0,"v":3},{"u":2,"v":3},{"u":1,"v":3},{"u":2,"v":2}],"color":"#7f1d1d","opacity":1,"locked":true},
  {"id":"8e1a161d-2cb6-4684-a251-5affdc5ce6f5","name":"Shape 12","lattice":"gaussian","cells":[{"u":-3,"v":3},{"u":-3,"v":2},{"u":-3,"v":1},{"u":-2,"v":1},{"u":-1,"v":1},{"u":-1,"v":2},{"u":-1,"v":3},{"u":-2,"v":3}],"color":"#f5f5f4","opacity":1,"locked":true},
  {"id":"4b9844aa-0d7d-41c5-9c0b-9e0754a0eaf6","name":"Shape 13","lattice":"gaussian","cells":[{"u":-3,"v":1},{"u":-2,"v":1},{"u":-2,"v":2},{"u":-1,"v":2}],"color":"#374151","opacity":1,"locked":true},
  {"id":"c39c04eb-7297-41ac-a2d0-63d20cdf812c","name":"Shape 14","lattice":"gaussian","cells":[{"u":-4,"v":-1},{"u":-3,"v":0},{"u":-2,"v":1},{"u":-1,"v":2}],"color":"#b45309","opacity":1,"locked":true},
] as const satisfies readonly { id: string; name: string; lattice: "gaussian"; cells: { u: number; v: number }[]; color: string; opacity: number; locked: true }[];

// Matches FRACTAL_PALETTE in app-32.tsx so default slot colours are consistent
const DEFAULT_COLORS = [
  "#111111", "#6b7280", "#7f1d1d", "#f5f5f4",
  "#374151", "#b45309", "#292524", "#d6c9a5",
];

// ── Adjacency colour palettes ─────────────────────────────────────────────────
type AdjPalette = { label: string; base: readonly string[]; extra: readonly string[] };
const ADJ_PALETTES: Record<string, AdjPalette> = {
  gray:   { label: "Grayscale", base: ["#ffffff","#aaaaaa","#555555","#111111"],   extra: ["#dddddd","#888888","#333333","#000000","#bbbbbb","#666666"] },
  warm:   { label: "Warm",      base: ["#f5f0e8","#3d3d3d","#111111","#8b1a1a"],   extra: ["#d4521a","#c8960c","#e8d5b0","#6b2020","#b07a40","#f0c070"] },
  forest: { label: "Forest",    base: ["#1a3a1a","#5c3d1e","#4a6741","#7a8c6e"],   extra: ["#9ab87a","#c4a96e","#2d5a2d","#8b6914","#3d7a52","#b0c890"] },
  ocean:  { label: "Ocean",     base: ["#0a1f3d","#1a4a7a","#2d7a8a","#5aacaa"],   extra: ["#c4b07a","#4a6a3a","#0d3060","#38a0b0","#a0c8c0","#7ab8d0"] },
};
const PALETTE_ORDER = ["gray","warm","forest","ocean"] as const;

function generateThumbnail(cells: Cell[], color: string): string {
  if (cells.length === 0) return "";
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0d1520";
  ctx.fillRect(0, 0, size, size);

  const uMin = Math.min(...cells.map(c => c.u));
  const uMax = Math.max(...cells.map(c => c.u));
  const vMin = Math.min(...cells.map(c => c.v));
  const vMax = Math.max(...cells.map(c => c.v));
  const uSpan = uMax - uMin + 1;
  const vSpan = vMax - vMin + 1;
  const cellPx = Math.max(2, Math.floor((size - 8) / Math.max(uSpan, vSpan)));
  const offX = (size - uSpan * cellPx) / 2;
  const offY = (size - vSpan * cellPx) / 2;

  ctx.fillStyle = color + "dd";
  ctx.lineWidth = 1;

  for (const c of cells) {
    const px = offX + (c.u - uMin) * cellPx;
    const py = offY + (vMax - c.v) * cellPx;
    ctx.fillRect(px, py, cellPx - 1, cellPx - 1);
    // Always stroke in semi-transparent white so shape is visible on any bg
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.strokeRect(px + 0.5, py + 0.5, cellPx - 2, cellPx - 2);
  }

  return canvas.toDataURL("image/png");
}

interface SlotUIProps {
  slot: PackerShapeSlot | null;
  index: number;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onEdit: (index: number) => void;
  onDelete: (index: number) => void;
  onAdd: (index: number) => void;
  onColorChange: (index: number, color: string) => void;
  onOpacityChange: (index: number, opacity: number) => void;
  onNameChange: (index: number, name: string) => void;
  onToggleLock: (index: number) => void;
  thumbnail: string;
  dsaturColors: Map<string, number> | null;
  readOnly?: boolean;
}

function SlotUI({
  slot, index, isSelected, onToggleSelect, onEdit, onDelete, onAdd,
  onColorChange, onOpacityChange, onNameChange, onToggleLock, thumbnail, dsaturColors,
  readOnly = false,
}: SlotUIProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(slot?.name ?? "");

  useEffect(() => {
    setNameVal(slot?.name ?? "");
  }, [slot?.name]);

  if (!slot) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        width: "100%", height: 48, borderRadius: 6,
        background: "#0a1420", border: "1px dashed #1a2538",
        cursor: "pointer",
      }}
        onClick={() => onAdd(index)}
        data-testid={`button-packer-slot-add-${index}`}
      >
        <span style={{ color: "#334155", fontSize: 20, lineHeight: 1 }}>+</span>
      </div>
    );
  }

  // DSatur colours instances, not slots, so the slot thumbnail always shows
  // the user-chosen colour (per-instance recolouring happens in the canvas render).
  const displayColor = slot.color;

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 6,
      padding: "4px 6px", borderRadius: 6,
      background: isSelected ? "#0f2240" : "#0a1420",
      border: `1px solid ${isSelected ? "#1e4d7b" : "#1a2538"}`,
    }}>
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onToggleSelect(slot.id)}
        data-testid={`checkbox-packer-slot-${index}`}
        style={{ flexShrink: 0, accentColor: "#3b82f6", width: 13, height: 13 }}
      />
      {thumbnail ? (
        <img src={thumbnail} alt={slot.name}
          style={{ width: 34, height: 34, borderRadius: 4, flexShrink: 0, border: "1px solid #1a2538" }} />
      ) : (
        <div style={{ width: 34, height: 34, borderRadius: 4, flexShrink: 0, border: "1px solid #1a2538", background: "#0d1520" }} />
      )}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        {!readOnly && editingName ? (
          <input
            autoFocus
            value={nameVal}
            onChange={e => setNameVal(e.target.value)}
            onBlur={() => { onNameChange(index, nameVal); setEditingName(false); }}
            onKeyDown={e => { if (e.key === "Enter") { onNameChange(index, nameVal); setEditingName(false); } }}
            style={{
              background: "#0d1520", border: "1px solid #1e4d7b", borderRadius: 3,
              color: "#94a3b8", fontSize: 10, padding: "1px 4px", width: "100%", outline: "none",
            }}
            data-testid={`input-packer-slot-name-${index}`}
          />
        ) : (
          <span
            onClick={readOnly ? undefined : () => setEditingName(true)}
            style={{ color: "#94a3b8", fontSize: 10, cursor: readOnly ? "default" : "text", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            data-testid={`text-packer-slot-name-${index}`}
          >
            {slot.name}
          </span>
        )}
        {!readOnly && (
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <input
              type="range" min="20" max="100" step="5"
              value={Math.round(slot.opacity * 100)}
              onChange={e => onOpacityChange(index, Number(e.target.value) / 100)}
              data-testid={`slider-packer-slot-opacity-${index}`}
              style={{ flex: 1, accentColor: displayColor, height: 3 }}
            />
            <span style={{ color: "#475569", fontSize: 9, fontFamily: "Roboto Mono, monospace", flexShrink: 0 }}>
              {Math.round(slot.opacity * 100)}%
            </span>
          </div>
        )}
      </div>
      {readOnly ? (
        <div style={{ width: 20, height: 20, borderRadius: "50%", border: "1px solid #1a2538", background: slot.color, flexShrink: 0 }} />
      ) : (
        <input
          type="color"
          value={slot.color}
          onChange={e => onColorChange(index, e.target.value)}
          data-testid={`input-packer-slot-color-${index}`}
          title="Change color"
          style={{
            width: 20, height: 20, borderRadius: "50%", border: "1px solid #1a2538",
            padding: 1, background: "none", cursor: "pointer", flexShrink: 0,
          }}
        />
      )}
      {!readOnly && (
        <button
          onClick={() => onEdit(index)}
          data-testid={`button-packer-slot-edit-${index}`}
          title="Edit shape"
          style={{
            background: "#0d1520", border: "1px solid #1a2538", borderRadius: 4,
            color: "#475569", fontSize: 10, cursor: "pointer", padding: "2px 5px", flexShrink: 0,
          }}
        >
          Edit
        </button>
      )}
      <span
        data-testid={`button-packer-slot-lock-${index}`}
        title={readOnly ? "Built-in shape (permanent)" : slot.locked ? "Unlock slot" : "Lock slot (protect from deletion)"}
        onClick={readOnly ? undefined : () => onToggleLock(index)}
        style={{
          color: "#f59e0b", cursor: readOnly ? "default" : "pointer",
          fontSize: 12, flexShrink: 0, lineHeight: 1,
        }}
      >
        🔒
      </span>
      {!readOnly && (
        <button
          onClick={() => !slot.locked && onDelete(index)}
          disabled={slot.locked}
          data-testid={`button-packer-slot-delete-${index}`}
          title={slot.locked ? "Unlock to delete" : "Delete shape"}
          style={{
            background: "none", border: "none",
            color: slot.locked ? "#1e2a3a" : "#374151",
            cursor: slot.locked ? "not-allowed" : "pointer",
            fontSize: 12, flexShrink: 0, padding: 0,
            opacity: slot.locked ? 0.3 : 1,
          }}
        >
          x
        </button>
      )}
    </div>
  );
}

interface PackerPanelProps {
  zoom: number;
  onZoomChange: (z: number) => void;
  lattice: LatticeType;
  /** Called at pack time (not at render time) so dimensions are always fresh. */
  getCanvasSize: () => { w: number; h: number };
  panOffset: { x: number; y: number };
  onPackerInstancesChange: (instances: PackerRenderInstance[] | null) => void;
  onEnterDrawMode: (slotIndex: number) => void;
  onSaveJpeg: () => void;
  pendingShape?: { cells: Cell[]; slotIndex: number } | null;
  onPendingShapeConsumed?: () => void;
  bgColor: string;
  onBgColorChange: (c: string) => void;
  showGrid: boolean;
  onShowGridChange: (v: boolean) => void;
  /** Called with N>0 when tile mode activates, 0 when it deactivates. */
  onTileModeChange?: (n: number) => void;
  /** Called when the user requests saving the current tile as JPEG. */
  onSaveTile?: () => void;
  /** Called whenever the internal packing animation state changes. */
  onPackingAnimatingChange?: (animating: boolean) => void;
}

export function PackerPanel({
  zoom,
  onZoomChange,
  lattice,
  getCanvasSize,
  onPackerInstancesChange,
  onEnterDrawMode,
  onSaveJpeg,
  pendingShape,
  onPendingShapeConsumed,
  bgColor,
  onBgColorChange,
  showGrid,
  onShowGridChange,
  onTileModeChange,
  onSaveTile,
  onPackingAnimatingChange,
}: PackerPanelProps) {

  // ── Library state (20 user slots; bundled shapes live in BUNDLED_SHAPES constant) ──
  const [slots, setSlots] = useState<(PackerShapeSlot | null)[]>(() => {
    try {
      const raw = localStorage.getItem(LIBRARY_KEY);
      if (raw) {
        const parsed: (PackerShapeSlot | null)[] = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === USER_SLOTS) return parsed;
        // Any other format (old 28-slot library etc.) → start fresh.
        // Built-in shapes are now embedded in BUNDLED_SHAPES.
      }
    } catch (_) {}
    return Array(USER_SLOTS).fill(null);
  });

  // Bundled thumbnails: generated once from the constant (never changes)
  const [bundledThumbnails] = useState<string[]>(() =>
    BUNDLED_SHAPES.map(s => generateThumbnail(s.cells as Cell[], s.color))
  );
  const [thumbnails, setThumbnails] = useState<(string | null)[]>(Array(USER_SLOTS).fill(null));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [seed, setSeed] = useState(42);
  const [batchSize, setBatchSize] = useState(10);
  const [allowChiralityFlip, setAllowChiralityFlip] = useState(true);
  const [absoluteFuzzy, setAbsoluteFuzzy] = useState(false);
  const [maxOverlapCells, setMaxOverlapCells] = useState(3);
  const [adjPaletteKey, setAdjPaletteKey] = useState<string>("warm");
  const [useExtraColors, setUseExtraColors] = useState(true);
  const [extraColorCount, setExtraColorCount] = useState(6);
  const [adjOpacity, setAdjOpacity] = useState(1.0);
  const [showGapOverlay, setShowGapOverlay] = useState(false);
  const [gapColor, setGapColor] = useState("#ffaa00");
  const [fuzzyThreshold, setFuzzyThreshold] = useState(0);
  // Gap shape: a custom shape drawn specifically for gap filling
  const [gapShape, setGapShape] = useState<{ cells: Cell[]; lattice: LatticeType } | null>(null);
  const [copyFlash, setCopyFlash] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tileMode,          setTileMode]          = useState(false);
  const [tileN,             setTileN]             = useState(0);
  const [packNoticeVisible, setPackNoticeVisible] = useState(false);
  const [packElapsedSecs,   setPackElapsedSecs]   = useState<number | null>(null);
  const packIntervalRef    = useRef<ReturnType<typeof setInterval> | null>(null);
  const packDismissedRef   = useRef(false);

  const handleCopyLibrary = useCallback(() => {
    const combined = [...BUNDLED_SHAPES, ...slots];
    navigator.clipboard.writeText(JSON.stringify(combined)).then(() => {
      setCopyFlash(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopyFlash(false), 1800);
    });
  }, [slots]);

  const {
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
    getGapCells,
  } = usePolyformPacker();

  const hasResult = packerInstances !== null && packerInstances.length > 0;

  // ── Propagate isAnimating to parent ───────────────────────────────────────
  useEffect(() => {
    onPackingAnimatingChange?.(isAnimating);
  }, [isAnimating, onPackingAnimatingChange]);

  // ── Estimated total shapes for toroidal tile mode ─────────────────────────
  const estimatedTotal = useMemo(() => {
    if (!tileMode || tileN <= 0) return null;
    const active = ([...BUNDLED_SHAPES, ...slots] as (PackerShapeSlot | null)[])
      .filter((s): s is PackerShapeSlot => !!s && selectedIds.has(s.id) && s.cells.length > 0);
    if (active.length === 0) return null;
    const avgCells = active.reduce((sum, s) => sum + s.cells.length, 0) / active.length;
    return Math.ceil(tileN * tileN / avgCells);
  }, [tileMode, tileN, slots, selectedIds]);

  // ── Long-pack notice: shows upfront when estimate > 8s, or after 8s elapsed ─
  // packDismissedRef prevents the notice from reopening until the next pack run.
  useEffect(() => {
    if (isAnimating) {
      const startTime = Date.now();
      packDismissedRef.current = false;
      setPackNoticeVisible(false);
      setPackElapsedSecs(null);
      if (packIntervalRef.current) clearInterval(packIntervalRef.current);
      packIntervalRef.current = setInterval(() => {
        const secs = Math.round((Date.now() - startTime) / 1000);
        setPackElapsedSecs(secs);
        if (secs >= 8 && !packDismissedRef.current) setPackNoticeVisible(true);
      }, 1000);
    } else {
      if (packIntervalRef.current) clearInterval(packIntervalRef.current);
      setPackNoticeVisible(false);
      setPackElapsedSecs(null);
    }
    return () => {
      if (packIntervalRef.current) clearInterval(packIntervalRef.current);
    };
  }, [isAnimating]);

  // Show notice immediately if upfront estimate predicts > 8s (~200ms per shape)
  useEffect(() => {
    if (isAnimating && estimatedTotal !== null && estimatedTotal * 200 > 8000 && !packDismissedRef.current) {
      setPackNoticeVisible(true);
    }
  }, [isAnimating, estimatedTotal]);

  // Active adjacency palette: base colours + optional extras
  const activePalette = useMemo<string[] | null>(() => {
    if (adjPaletteKey === "off") return null;
    const p = ADJ_PALETTES[adjPaletteKey];
    if (!p) return null;
    return useExtraColors
      ? [...p.base, ...p.extra.slice(0, extraColorCount)]
      : [...p.base];
  }, [adjPaletteKey, useExtraColors, extraColorCount]);

  // ── Persistence: store full 8-slot array (preserves slot indices/holes) ──
  useEffect(() => {
    try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(slots)); } catch (_) {}
  }, [slots]);

  // ── Thumbnails ────────────────────────────────────────────────────────────
  useEffect(() => {
    const newThumbs = slots.map(s => s ? generateThumbnail(s.cells, s.color) : null);
    setThumbnails(newThumbs);
  }, [slots]);

  // ── Consume pending shape from draw mode ──────────────────────────────────
  useEffect(() => {
    if (!pendingShape || !onPendingShapeConsumed) return;
    const { cells, slotIndex } = pendingShape;
    if (cells.length === 0) { onPendingShapeConsumed(); return; }

    // Gap shape slot index -1
    if (slotIndex === -1) {
      setGapShape({ cells, lattice });
      onPendingShapeConsumed();
      return;
    }

    setSlots(prev => {
      const next = [...prev];
      const existing = next[slotIndex];
      const usedColors = prev.filter(Boolean).map(s => s!.color);
      const color = existing?.color ?? DEFAULT_COLORS.find(c => !usedColors.includes(c)) ?? DEFAULT_COLORS[slotIndex % DEFAULT_COLORS.length];
      next[slotIndex] = {
        id: existing?.id ?? crypto.randomUUID(),
        name: existing?.name ?? `Shape ${slotIndex + 1}`,
        lattice: lattice,
        cells,
        color,
        opacity: 1.0,
      };
      return next;
    });
    onPendingShapeConsumed();
  }, [pendingShape, lattice, onPendingShapeConsumed]);

  // ── Combine instances → onPackerInstancesChange ───────────────────────────
  // Instant recolor: rehydrate colorHex/opacity from current slot state via polyformId.
  // Gap overlay: include BFS gap cells as a single instance with gapColor.
  useEffect(() => {
    const slotMap = new Map<string, PackerShapeSlot>();
    for (const s of slots) { if (s) slotMap.set(s.id, s); }

    let combined: PackerRenderInstance[] | null = null;

    if (packerInstances && packerInstances.length > 0) {
      // Rehydrate main instances with current slot color/opacity
      const rehydrated: PackerRenderInstance[] = packerInstances.map(inst => {
        const slot = slotMap.get(inst.polyformId);
        return slot
          ? { ...inst, colorHex: slot.color, opacity: slot.opacity }
          : inst;
      });

      // Rehydrate gap fill instances at 65% opacity
      const rehydratedGap: PackerRenderInstance[] = (gapInstances ?? []).map(inst => {
        const slot = slotMap.get(inst.polyformId);
        return slot
          ? { ...inst, colorHex: slot.color, opacity: slot.opacity * 0.65 }
          : inst;
      });

      combined = [...rehydrated, ...rehydratedGap];

      // Gap overlay: highlight BFS gap cells
      if (showGapOverlay && hasResult) {
        const gapCells = getGapCells();
        if (gapCells.length > 0) {
          combined = [...combined, {
            instanceId: "__gap_overlay__",
            polyformId: "__gap_overlay__",
            worldCells: gapCells,
            colorHex: gapColor,
            opacity: 0.28,
          }];
        }
      }

      // Adjacency palette: recolor by DSatur node coloring (keyed by instanceId)
      if (activePalette && dsaturColors) {
        const numClasses = Math.max(...Array.from(dsaturColors.values()), 0) + 1;
        const totalColors = activePalette.length;

        // When palette is larger than DSatur class count, spread classes into
        // buckets so every palette entry gets used. Shapes within the same
        // DSatur class are never adjacent, so sub-dividing them is safe.
        const bucketSize = totalColors > numClasses
          ? Math.ceil(totalColors / numClasses)
          : 1;

        // Tiny deterministic hash: spreads instanceId chars across bucket range
        const hashMod = (id: string, n: number) => {
          let h = 0;
          for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
          return h % n;
        };

        combined = combined.map(inst => {
          if (inst.polyformId === "__gap_overlay__") return inst;
          const classIdx = dsaturColors.get(inst.instanceId) ?? 0;
          let paletteIdx: number;
          if (totalColors <= numClasses) {
            paletteIdx = classIdx % totalColors;
          } else {
            const bucketStart = classIdx * bucketSize;
            const available = Math.min(bucketSize, totalColors - bucketStart);
            paletteIdx = bucketStart + hashMod(inst.instanceId, available);
          }
          return { ...inst, colorHex: activePalette[paletteIdx], opacity: adjOpacity };
        });
      }
    }

    onPackerInstancesChange(combined);
  }, [packerInstances, gapInstances, activePalette, adjOpacity, dsaturColors, slots,
      showGapOverlay, gapColor, hasResult, getGapCells, onPackerInstancesChange]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const handleAdd = useCallback((index: number) => {
    onEnterDrawMode(index);
  }, [onEnterDrawMode]);

  const handleEdit = useCallback((index: number) => {
    onEnterDrawMode(index);
  }, [onEnterDrawMode]);

  const handleDelete = useCallback((index: number) => {
    setSlots(prev => {
      const next = [...prev];
      const slot = next[index];
      if (slot) {
        setSelectedIds(prev2 => {
          const s2 = new Set(prev2); s2.delete(slot.id); return s2;
        });
      }
      next[index] = null;
      return next;
    });
  }, []);

  const handleColorChange = useCallback((index: number, color: string) => {
    setSlots(prev => {
      const next = [...prev];
      if (next[index]) next[index] = { ...next[index]!, color };
      return next;
    });
  }, []);

  const handleOpacityChange = useCallback((index: number, opacity: number) => {
    setSlots(prev => {
      const next = [...prev];
      if (next[index]) next[index] = { ...next[index]!, opacity };
      return next;
    });
  }, []);

  const handleNameChange = useCallback((index: number, name: string) => {
    setSlots(prev => {
      const next = [...prev];
      if (next[index]) next[index] = { ...next[index]!, name };
      return next;
    });
  }, []);

  const handleToggleLock = useCallback((index: number) => {
    setSlots(prev => {
      const next = [...prev];
      if (next[index]) next[index] = { ...next[index]!, locked: !next[index]!.locked };
      return next;
    });
  }, []);

  const latticesMismatch = (() => {
    const selected = slots.filter(s => s && selectedIds.has(s.id));
    if (selected.length < 2) return false;
    const first = selected[0]!.lattice;
    return selected.some(s => s!.lattice !== first);
  })();

  const mismatchMsg = (() => {
    if (!latticesMismatch) return "";
    const selected = slots.filter(s => s && selectedIds.has(s.id));
    const diff = selected.find(s => s!.lattice !== selected[0]!.lattice);
    const lbl = (l: LatticeType) => l === "gaussian" ? "Square" : l === "eisenstein" ? "Hex" : "Tri";
    return `Can't pack — "${selected[0]!.name}" (${lbl(selected[0]!.lattice)}) and "${diff!.name}" (${lbl(diff!.lattice)}) use different grids.`;
  })();

  const canPack   = selectedIds.size > 0 && !latticesMismatch && !isAnimating;
  const canStop   = isAnimating;
  const canRepack = !isAnimating && hasResult;
  const canClear  = !isAnimating && (packerInstances !== null);
  const canFillGaps = !isAnimating && hasResult;

  const cellSize = DRAW_BASE_SIZE * zoom;

  const handlePackWithToroidal = useCallback((N: number, overrideSeed?: number) => {
    if (selectedIds.size === 0) return;
    const { w, h } = getCanvasSize();
    const activeSeed = overrideSeed ?? seed;
    const config: EngineConfig = {
      allowChiralityFlip,
      balanceWeight: 0.01,
      seed: activeSeed,
      allowHoles: false,
      allowKeys: false,
      allowFuzzy: false,
      allowScaling: false,
      allowToroidal: true,
      toroidalSize: N,
      fuzzyThreshold: 0,
      gridWidth: N,
      gridHeight: N,
      absoluteFuzzy,
      maxOverlapCells: absoluteFuzzy ? maxOverlapCells : 0,
    };
    const allShapes = ([...BUNDLED_SHAPES, ...slots] as (PackerShapeSlot | null)[]).filter(Boolean) as PackerShapeSlot[];
    startPack(allShapes, selectedIds, config, w, h, cellSize, batchSize);
  }, [selectedIds, getCanvasSize, seed, allowChiralityFlip, absoluteFuzzy, maxOverlapCells, slots, cellSize, batchSize, startPack]);

  const handlePack = useCallback(() => {
    if (tileMode && tileN > 0) { handlePackWithToroidal(tileN); return; }
    const { w, h } = getCanvasSize();
    const config: EngineConfig = {
      allowChiralityFlip,
      balanceWeight: 0.01,
      seed,
      allowHoles: false,
      allowKeys: false,
      allowFuzzy: false,
      allowScaling: false,
      allowToroidal: false,
      toroidalSize: 0,
      fuzzyThreshold,
      gridWidth: 0,
      gridHeight: 0,
      absoluteFuzzy,
      maxOverlapCells: absoluteFuzzy ? maxOverlapCells : 0,
    };
    const allShapes = ([...BUNDLED_SHAPES, ...slots] as (PackerShapeSlot | null)[]).filter(Boolean) as PackerShapeSlot[];
    startPack(allShapes, selectedIds, config, w, h, cellSize, batchSize);
  }, [tileMode, tileN, handlePackWithToroidal, slots, selectedIds, seed, allowChiralityFlip, fuzzyThreshold, absoluteFuzzy, maxOverlapCells, getCanvasSize, cellSize, startPack]);

  const handleRepack = useCallback(() => {
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    if (tileMode && tileN > 0) { handlePackWithToroidal(tileN, nextSeed); return; }
    repack(nextSeed);
  }, [tileMode, tileN, handlePackWithToroidal, repack, seed]);

  const handleTileToggle = useCallback(() => {
    if (tileMode) {
      setTileMode(false);
      setTileN(0);
      onTileModeChange?.(0);
    } else {
      if (selectedIds.size === 0) return;
      const { w, h } = getCanvasSize();
      const cs = cellSize;
      const N = Math.max(4, Math.min(1024, Math.floor(Math.min(w, h) / cs)));
      setTileMode(true);
      setTileN(N);
      onTileModeChange?.(N);
      handlePackWithToroidal(N);
    }
  }, [tileMode, selectedIds, getCanvasSize, cellSize, onTileModeChange, handlePackWithToroidal]);

  const handleTileReseed = useCallback(() => {
    if (!tileMode || tileN <= 0) return;
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    handlePackWithToroidal(tileN, nextSeed);
  }, [tileMode, tileN, seed, handlePackWithToroidal]);

  const handleFillGaps = useCallback(() => {
    let gapPolyform: Polyform | null = null;
    if (gapShape) {
      gapPolyform = {
        id: "__gap_shape__",
        lattice: gapShape.lattice,
        cells: gapShape.cells,
      };
    }
    runGapFill(fuzzyThreshold, gapPolyform);
  }, [runGapFill, fuzzyThreshold, gapShape]);

  const panelBtn = (bg: string, border: string, color: string, disabled: boolean) => ({
    flex: 1 as const,
    padding: "5px 4px",
    borderRadius: 5,
    fontSize: 11,
    fontWeight: 600 as const,
    background: bg,
    border: `1px solid ${border}`,
    color,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.4 : 1,
  });

  const lbl = {
    fontSize: 10, fontWeight: 600 as const, color: "#334155",
    textTransform: "uppercase" as const, letterSpacing: "0.08em", marginBottom: 5, display: "block",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>

      {/* [A] Built-in shapes (14, read-only, always present) */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
          <label style={{ ...lbl, marginBottom: 0 }}>Built-in Shapes</label>
          <button
            data-testid="button-copy-library"
            onClick={handleCopyLibrary}
            title="Copy entire shape library to clipboard"
            style={{
              fontSize: 10, fontWeight: 600, padding: "2px 8px", borderRadius: 4,
              background: copyFlash ? "#059669" : "#1e3a5f",
              color: "#fff", border: "none", cursor: "pointer",
              transition: "background 0.2s",
            }}
          >
            {copyFlash ? "Copied ✓" : "Copy Library"}
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {Array.from({ length: BUNDLED_COUNT }, (_, i) => (
            <SlotUI
              key={BUNDLED_SHAPES[i].id}
              slot={BUNDLED_SHAPES[i] as unknown as PackerShapeSlot}
              index={i}
              isSelected={selectedIds.has(BUNDLED_SHAPES[i].id)}
              onToggleSelect={handleToggleSelect}
              onEdit={() => {}}
              onDelete={() => {}}
              onAdd={() => {}}
              onColorChange={() => {}}
              onOpacityChange={() => {}}
              onNameChange={() => {}}
              onToggleLock={() => {}}
              thumbnail={bundledThumbnails[i] ?? ""}
              dsaturColors={dsaturColors}
              readOnly
            />
          ))}
        </div>
      </div>

      {/* [A2] My Shapes — 20 user slots */}
      <div>
        <label style={lbl}>My Shapes — 20 open slots</label>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {Array.from({ length: USER_SLOTS }, (_, j) => (
            <SlotUI
              key={j}
              slot={slots[j]}
              index={j}
              isSelected={slots[j] ? selectedIds.has(slots[j]!.id) : false}
              onToggleSelect={handleToggleSelect}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onAdd={handleAdd}
              onColorChange={handleColorChange}
              onOpacityChange={handleOpacityChange}
              onNameChange={handleNameChange}
              onToggleLock={handleToggleLock}
              thumbnail={thumbnails[j] ?? ""}
              dsaturColors={dsaturColors}
            />
          ))}
        </div>
      </div>

      {/* Lattice mismatch warning */}
      {latticesMismatch && (
        <div style={{
          padding: "6px 8px", borderRadius: 5,
          background: "#1a0a0a", border: "1px solid #7f1d1d",
          color: "#f87171", fontSize: 10,
        }}>
          {mismatchMsg}
        </div>
      )}

      {/* [B] Pack Controls */}
      <div>
        <label style={lbl}>Pack Controls</label>

        {/* Zoom slider */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>Zoom</span>
          <input
            type="range"
            min={0.10}
            max={3}
            step={0.05}
            value={zoom}
            onChange={e => onZoomChange(Number(e.target.value))}
            data-testid="slider-packer-zoom"
            style={{ flex: 1, accentColor: "#3b82f6" }}
          />
          <span style={{ color: zoom < 0.20 ? "#f87171" : "#94a3b8", fontSize: 10, fontFamily: "Roboto Mono, monospace", minWidth: 28, textAlign: "right" }}>
            {zoom.toFixed(2)}×
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <span style={{ color: "#475569", fontSize: 10, fontWeight: 600 }}>Seed</span>
          <input
            type="number"
            value={seed}
            onChange={e => setSeed(Number(e.target.value))}
            data-testid="input-packer-seed"
            style={{
              flex: 1, background: "#0a1020", border: "1px solid #1a2538",
              borderRadius: 4, color: "#94a3b8", fontFamily: "Roboto Mono, monospace",
              fontSize: 11, padding: "2px 6px", outline: "none",
            }}
          />
        </div>

        {/* Speed — shapes per frame */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>Speed</span>
          <input
            type="range" min={1} max={100} step={1}
            value={batchSize}
            onChange={e => setBatchSize(Number(e.target.value))}
            data-testid="slider-packer-speed"
            style={{ flex: 1, accentColor: "#a855f7" }}
          />
          <span style={{ color: "#94a3b8", fontSize: 10, fontFamily: "Roboto Mono, monospace", minWidth: 44, textAlign: "right" }}>
            {batchSize}/frame
          </span>
        </div>

        {/* Chirality flip toggle */}
        <div style={{ marginBottom: 6 }}>
          <button
            onClick={() => setAllowChiralityFlip(v => !v)}
            data-testid="button-packer-chirality"
            style={{
              width: "100%", padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: allowChiralityFlip ? "#0f2240" : "#0d1520",
              border: `1px solid ${allowChiralityFlip ? "#1e4d7b" : "#1a2538"}`,
              color: allowChiralityFlip ? "#93c5fd" : "#475569",
              cursor: "pointer",
            }}>
            Chirality Flip {allowChiralityFlip ? "On" : "Off"}
          </button>
        </div>

        {/* Absolute Fuzzy toggle + slider */}
        <div style={{ marginBottom: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 4 }}>
            <button
              onClick={() => setAbsoluteFuzzy(v => !v)}
              data-testid="button-packer-abs-fuzzy"
              style={{
                flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
                background: absoluteFuzzy ? "#1a0a30" : "#0d1520",
                border: `1px solid ${absoluteFuzzy ? "#7c3aed" : "#1a2538"}`,
                color: absoluteFuzzy ? "#c4b5fd" : "#475569",
                cursor: "pointer",
              }}>
              Abs Fuzzy {absoluteFuzzy ? "On" : "Off"}
            </button>
            <span
              title={"Allows shapes to overlap during packing by a fixed cell count.\n\n1–3 cells: hair-thin seams at edges\n5–8 cells: visible layering, collage effect\n10–14 cells: half a shape can slide under another\n15–20 cells: dense, painterly coverage\n\nThe engine still prefers clean placements — overlapping spots are only used when nothing better fits."}
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 16, height: 16, borderRadius: "50%",
                background: "#0f1e35", border: "1px solid #1e3a5f",
                color: "#475569", fontSize: 9, fontWeight: 700,
                cursor: "help", flexShrink: 0, userSelect: "none",
              }}
            >?</span>
          </div>
          {absoluteFuzzy && (
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>Max overlap</span>
              <input
                type="range" min={1} max={20} step={1}
                value={maxOverlapCells}
                onChange={e => setMaxOverlapCells(Number(e.target.value))}
                data-testid="slider-packer-abs-fuzzy"
                style={{ flex: 1, accentColor: "#7c3aed" }}
              />
              <span style={{ color: "#c4b5fd", fontSize: 10, fontFamily: "Roboto Mono, monospace", minWidth: 28, textAlign: "right" }}>
                {maxOverlapCells}c
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-2 mb-2">
          <button
            onClick={handlePack}
            disabled={!canPack}
            data-testid="button-packer-pack"
            style={panelBtn("#052e16", "#16a34a", "#22c55e", !canPack)}>
            Pack
          </button>
          <button
            onClick={stopPack}
            disabled={!canStop}
            data-testid="button-packer-stop"
            style={panelBtn("#3b0a0a", "#dc2626", "#f87171", !canStop)}>
            Stop
          </button>
          <button
            onClick={resumePack}
            disabled={!wasStopped || isAnimating}
            data-testid="button-packer-resume"
            title="Resume packing from where it stopped"
            style={panelBtn("#0f1a30", "#1d4ed8", "#60a5fa", !wasStopped || isAnimating)}>
            Resume
          </button>
        </div>
        <div className="flex gap-2 mb-2">
          <button
            onClick={handleRepack}
            disabled={!canRepack}
            data-testid="button-packer-repack"
            style={panelBtn("#0f1a0a", "#166534", "#4ade80", !canRepack)}>
            Repack
          </button>
          <button
            onClick={clearPack}
            disabled={!canClear}
            data-testid="button-packer-clear"
            style={panelBtn("#1a1a2e", "#334155", "#64748b", !canClear)}>
            Clear
          </button>
        </div>
        <div className="flex gap-2 mb-2">
          <button
            onClick={() => runShuffledContinue(fuzzyThreshold)}
            disabled={!canFillGaps}
            data-testid="button-packer-continue"
            title="Keep all placed pieces and try a shuffled pass to fill remaining gaps"
            style={panelBtn("#0f1520", "#1e3a5f", canFillGaps ? "#60a5fa" : "#334155", !canFillGaps)}>
            Continue Packing
          </button>
        </div>

        {/* Low-zoom warning (shown before packing starts) */}
        {zoom < 0.20 && !isAnimating && (
          <div style={{
            marginBottom: 4, padding: "4px 7px", borderRadius: 5,
            background: "#1a0808", border: "1px solid #7f1d1d",
            color: "#f87171", fontSize: 10, fontFamily: "Roboto Mono, monospace",
          }}>
            Very low zoom — grid is huge. Pack will run for minutes. Use Stop to keep the result so far.
          </div>
        )}

        {/* Status bar */}
        <div style={{
          padding: "6px 8px", borderRadius: 5,
          background: "#0a1020", border: "1px solid #1a2538",
          color: "#64748b", fontSize: 10, minHeight: 32,
          fontFamily: "Roboto Mono, monospace",
        }}>
          {(() => {
            if (isAnimating) {
              // Build the base status line
              let base = statusMsg;
              if (tileMode && estimatedTotal) {
                const m = statusMsg.match(/Placing shape (\d+)/);
                if (m) base = statusMsg.replace(`Placing shape ${m[1]}`, `Placing shape ${m[1]} / ~${estimatedTotal}`);
              }
              // Append live stopwatch
              const secs = packElapsedSecs ?? 0;
              const mm = String(Math.floor(secs / 60)).padStart(2, "0");
              const ss = String(secs % 60).padStart(2, "0");
              return (
                <>
                  <span>{base}</span>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
                    <span style={{ color: "#f59e0b", fontWeight: 700 }}>⏱ {mm}:{ss}</span>
                    {(() => {
                      const m2 = statusMsg.match(/Placing shape (\d+)/);
                      const placed = m2 ? parseInt(m2[1]) : 0;
                      const total = estimatedTotal ?? null;
                      if (total && placed >= 2 && secs >= 3) {
                        const rate = placed / secs;
                        const remaining = Math.max(0, total - placed);
                        const etaSecs = rate > 0.01 ? Math.round(remaining / rate) : null;
                        if (etaSecs !== null) {
                          const em = String(Math.floor(etaSecs / 60)).padStart(2, "0");
                          const es = String(etaSecs % 60).padStart(2, "0");
                          return <span style={{ color: "#64748b" }}>~{em}:{es} left</span>;
                        }
                      }
                      return null;
                    })()}
                  </div>
                </>
              );
            }
            return statusMsg || (canPack ? "Select shapes and press Pack." : "Add shapes to library to begin.");
          })()}
          {!isAnimating && hasResult && (
            <div style={{ color: "#334155", marginTop: 2 }}>
              {Math.round(packingDensity * 100)}% density
              {tileMode && ` · ${tileN}×${tileN} tile`}
            </div>
          )}
        </div>

        {/* Long-pack dismissible notice with ETA */}
        {packNoticeVisible && (
          <div style={{
            marginTop: 6, padding: "5px 8px", borderRadius: 5,
            background: "#1a1000", border: "1px solid #854d0e",
            color: "#fbbf24", fontSize: 10,
            fontFamily: "Roboto Mono, monospace",
            display: "flex", alignItems: "flex-start", gap: 6,
          }}>
            <span style={{ flex: 1 }}>
              {(() => {
                if (packElapsedSecs && packElapsedSecs >= 3 && estimatedTotal) {
                  const m = statusMsg.match(/Placing shape (\d+)/);
                  const placed = m ? parseInt(m[1]) : 0;
                  if (placed >= 2 && packElapsedSecs > 0) {
                    const rate = placed / packElapsedSecs;
                    const remaining = Math.max(0, estimatedTotal - placed);
                    const etaSecs = rate > 0.01 ? Math.round(remaining / rate) : null;
                    if (etaSecs !== null) return `Packing taking a while (est. ${etaSecs}s remaining) — press Stop to keep current result.`;
                  }
                }
                return `Packing taking a while (${packElapsedSecs ?? 0}s elapsed) — press Stop at any time.`;
              })()}
            </span>
            <button
              onClick={() => { packDismissedRef.current = true; setPackNoticeVisible(false); }}
              style={{
                background: "none", border: "none", color: "#854d0e",
                cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1,
                flexShrink: 0,
              }}>
              ×
            </button>
          </div>
        )}
      </div>

      {/* [B2] Tile Mode */}
      <div>
        <label style={lbl}>Tile Mode</label>
        <div className="flex gap-2 mb-2">
          <button
            onClick={handleTileToggle}
            disabled={isAnimating || (!tileMode && selectedIds.size === 0)}
            data-testid="button-packer-tile-toggle"
            style={{
              flex: 2, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: tileMode ? "#082020" : "#0d1520",
              border: `1px solid ${tileMode ? "#0d9488" : "#1a2538"}`,
              color: tileMode ? "#2dd4bf" : "#475569",
              cursor: (isAnimating || (!tileMode && selectedIds.size === 0)) ? "not-allowed" : "pointer",
              opacity: (isAnimating || (!tileMode && selectedIds.size === 0)) ? 0.4 : 1,
            }}>
            {tileMode ? `Tile On · ${tileN}×${tileN}` : "Tile Off"}
          </button>
          <button
            onClick={handleTileReseed}
            disabled={!tileMode || isAnimating}
            data-testid="button-packer-tile-reseed"
            title="Try a different starting position and shape order for the tile"
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: (tileMode && !isAnimating) ? "#082020" : "#0d1520",
              border: `1px solid ${(tileMode && !isAnimating) ? "#0d9488" : "#1a2538"}`,
              color: (tileMode && !isAnimating) ? "#5eead4" : "#334155",
              cursor: (!tileMode || isAnimating) ? "not-allowed" : "pointer",
              opacity: (!tileMode || isAnimating) ? 0.4 : 1,
            }}>
            ↺ Reshuffle
          </button>
        </div>
        <button
          onClick={() => onSaveTile?.()}
          disabled={!tileMode || isAnimating || !hasResult}
          data-testid="button-packer-save-tile"
          style={{
            width: "100%", padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
            background: (tileMode && !isAnimating && hasResult) ? "#082020" : "#0d1520",
            border: `1px solid ${(tileMode && !isAnimating && hasResult) ? "#0d9488" : "#1a2538"}`,
            color: (tileMode && !isAnimating && hasResult) ? "#2dd4bf" : "#334155",
            cursor: (!tileMode || isAnimating || !hasResult) ? "not-allowed" : "pointer",
            opacity: (!tileMode || isAnimating || !hasResult) ? 0.4 : 1,
          }}>
          Save Tile JPEG
        </button>
      </div>

      {/* [C] Colour Panel */}
      <div>
        <label style={lbl}>Adjacency Colour</label>

        {/* Palette selector row: Off + 4 named palettes */}
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
          {/* Off button */}
          <button
            onClick={() => setAdjPaletteKey("off")}
            data-testid="button-packer-palette-off"
            style={{
              padding: "4px 8px", borderRadius: 5, fontSize: 10, fontWeight: 600,
              background: adjPaletteKey === "off" ? "#1a1030" : "#0d1520",
              border: `1px solid ${adjPaletteKey === "off" ? "#6d28d9" : "#1a2538"}`,
              color: adjPaletteKey === "off" ? "#a78bfa" : "#475569",
              cursor: "pointer", whiteSpace: "nowrap",
            }}>
            Off
          </button>
          {PALETTE_ORDER.map(key => {
            const p = ADJ_PALETTES[key];
            const active = adjPaletteKey === key;
            return (
              <button
                key={key}
                onClick={() => setAdjPaletteKey(key)}
                data-testid={`button-packer-palette-${key}`}
                style={{
                  flex: 1, padding: "4px 4px", borderRadius: 5, fontSize: 10, fontWeight: 600,
                  background: active ? "#0c1f18" : "#0d1520",
                  border: `1px solid ${active ? "#166534" : "#1a2538"}`,
                  color: active ? "#22c55e" : "#475569",
                  cursor: "pointer", whiteSpace: "nowrap",
                }}>
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Swatch preview — always visible, greyed when off */}
        <div style={{ display: "flex", gap: 3, marginBottom: 8, opacity: adjPaletteKey === "off" ? 0.25 : 1 }}>
          {(() => {
            const key = adjPaletteKey === "off" ? "gray" : adjPaletteKey;
            const p = ADJ_PALETTES[key];
            const shown = useExtraColors
              ? [...p.base, ...p.extra.slice(0, extraColorCount)]
              : [...p.base];
            return shown.map((shade, i) => (
              <div key={i} title={shade} style={{
                flex: 1, height: 16, borderRadius: 3,
                background: shade,
                border: "1px solid rgba(255,255,255,0.1)",
                outline: i < p.base.length ? "none" : "1px dashed rgba(255,255,255,0.3)",
                outlineOffset: 1,
              }} />
            ));
          })()}
        </div>

        {/* Extra colours checkbox + count slider */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, opacity: adjPaletteKey === "off" ? 0.35 : 1 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 5, cursor: adjPaletteKey === "off" ? "not-allowed" : "pointer" }}>
            <input
              type="checkbox"
              checked={useExtraColors}
              disabled={adjPaletteKey === "off"}
              onChange={e => setUseExtraColors(e.target.checked)}
              data-testid="checkbox-packer-extra-colors"
              style={{ accentColor: "#22c55e" }}
            />
            <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>Extra colours</span>
          </label>
          <input
            type="range" min={1} max={6} step={1}
            value={extraColorCount}
            disabled={!useExtraColors || adjPaletteKey === "off"}
            onChange={e => setExtraColorCount(Number(e.target.value))}
            data-testid="slider-packer-extra-count"
            style={{ flex: 1, accentColor: "#22c55e", opacity: (useExtraColors && adjPaletteKey !== "off") ? 1 : 0.35 }}
          />
          <span style={{ color: "#94a3b8", fontSize: 10, fontFamily: "Roboto Mono, monospace", minWidth: 24, textAlign: "right" }}>
            {useExtraColors ? `+${extraColorCount}` : "+0"}
          </span>
        </div>

        {/* Palette opacity */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, opacity: adjPaletteKey === "off" ? 0.35 : 1 }}>
          <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, whiteSpace: "nowrap" }}>Opacity</span>
          <input
            type="range" min={0} max={1} step={0.01}
            value={adjOpacity}
            disabled={adjPaletteKey === "off"}
            onChange={e => setAdjOpacity(Number(e.target.value))}
            data-testid="slider-packer-adj-opacity"
            style={{ flex: 1, accentColor: "#22c55e", opacity: adjPaletteKey === "off" ? 0.35 : 1 }}
          />
          <span style={{ color: "#94a3b8", fontSize: 10, fontFamily: "Roboto Mono, monospace", minWidth: 30, textAlign: "right" }}>
            {Math.round(adjOpacity * 100)}%
          </span>
        </div>
      </div>

      {/* [C2] Canvas — grid toggle + background colour */}
      <div>
        <label style={lbl}>Canvas</label>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {/* Grid toggle */}
          <button
            onClick={() => onShowGridChange(!showGrid)}
            data-testid="button-packer-grid-toggle"
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: showGrid ? "#0c1f18" : "#0d1520",
              border: `1px solid ${showGrid ? "#166534" : "#1a2538"}`,
              color: showGrid ? "#22c55e" : "#475569",
              cursor: "pointer",
            }}>
            Grid {showGrid ? "On" : "Off"}
          </button>
          {/* Background colour */}
          <input
            type="color"
            value={bgColor}
            onChange={e => onBgColorChange(e.target.value)}
            data-testid="input-packer-bg-color"
            title="Background colour"
            style={{
              width: 26, height: 26, borderRadius: 4, border: "1px solid #1a2538",
              padding: 1, background: "none", cursor: "pointer", flexShrink: 0,
            }}
          />
          {/* Reset bg to default */}
          <button
            onClick={() => onBgColorChange("#7a5800")}
            data-testid="button-packer-bg-reset"
            title="Reset background to default"
            style={{
              padding: "4px 6px", borderRadius: 5, fontSize: 9, fontWeight: 600,
              background: "#0d1520", border: "1px solid #1a2538",
              color: "#475569", cursor: "pointer", whiteSpace: "nowrap",
            }}>
            ↺
          </button>
        </div>
        {/* Bg colour hex readout */}
        <div style={{ color: "#334155", fontSize: 9, fontFamily: "Roboto Mono, monospace", marginTop: 3, paddingLeft: 2 }}>
          {bgColor}
        </div>
      </div>

      {/* [D] Gap Tools — always visible; disabled+dimmed until pack is complete */}
      <div style={{ opacity: (!hasResult || isAnimating) ? 0.4 : 1 }}>
        <label style={lbl}>Gap Tools</label>

        {/* Gap overlay toggle + color */}
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
          <button
            onClick={() => setShowGapOverlay(v => !v)}
            disabled={!hasResult || isAnimating}
            data-testid="button-packer-gap-overlay"
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: showGapOverlay ? "#1a0f00" : "#0d1520",
              border: `1px solid ${showGapOverlay ? "#92400e" : "#1a2538"}`,
              color: showGapOverlay ? "#fbbf24" : "#475569",
              cursor: (hasResult && !isAnimating) ? "pointer" : "not-allowed",
            }}>
            Gap Overlay {showGapOverlay ? "On" : "Off"}
          </button>
          <input
            type="color"
            value={gapColor}
            onChange={e => setGapColor(e.target.value)}
            disabled={!hasResult || isAnimating}
            data-testid="input-packer-gap-color"
            title="Gap overlay color"
            style={{
              width: 26, height: 26, borderRadius: 4, border: "1px solid #1a2538",
              padding: 1, background: "none",
              cursor: (hasResult && !isAnimating) ? "pointer" : "not-allowed",
              opacity: (hasResult && !isAnimating) ? 1 : 0.4,
            }}
          />
        </div>

        {/* Draw Gap Shape — always enabled; gap shape is defined before fill */}
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
          <button
            onClick={() => onEnterDrawMode(-1)}
            data-testid="button-packer-draw-gap-shape"
            style={{
              flex: 1, padding: "5px 4px", borderRadius: 5, fontSize: 11, fontWeight: 600,
              background: gapShape ? "#0f1e35" : "#0d1520",
              border: `1px solid ${gapShape ? "#1e4d7b" : "#1a2538"}`,
              color: gapShape ? "#93c5fd" : "#475569",
              cursor: "pointer",
            }}>
            {gapShape ? "Gap Shape Set" : "Draw Gap Shape"}
          </button>
          {gapShape && (
            <button
              onClick={() => setGapShape(null)}
              data-testid="button-packer-clear-gap-shape"
              style={{
                padding: "5px 8px", borderRadius: 5, fontSize: 11,
                background: "none", border: "1px solid #1a2538",
                color: "#374151", cursor: "pointer",
              }}>
              x
            </button>
          )}
        </div>

        {/* Fuzzy slider */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <span style={{ color: "#475569", fontSize: 10, fontWeight: 600, flexShrink: 0 }}>
            Fuzzy:
          </span>
          <input
            type="range"
            min="10" max="80" step="5"
            value={Math.round(fuzzyThreshold * 100)}
            onChange={e => setFuzzyThreshold(Number(e.target.value) / 100)}
            disabled={!hasResult || isAnimating}
            data-testid="slider-packer-fuzzy"
            style={{ flex: 1, accentColor: "#f59e0b", height: 3, opacity: (hasResult && !isAnimating) ? 1 : 0.4 }}
          />
          <span style={{ color: "#475569", fontSize: 9, fontFamily: "Roboto Mono, monospace", flexShrink: 0 }}>
            {Math.round(fuzzyThreshold * 100)}%
          </span>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleFillGaps}
            disabled={!canFillGaps}
            data-testid="button-packer-fill-gaps"
            style={panelBtn("#1a0f00", "#92400e", "#fbbf24", !canFillGaps)}>
            Fill Gaps
          </button>
        </div>
      </div>

      {/* [E] Footer — Save JPEG (triggers sidebar collapse → capture → reopen) */}
      <div style={{ borderTop: "1px solid #1a2538", paddingTop: 10 }}>
        <button
          onClick={onSaveJpeg}
          data-testid="button-packer-save-jpeg"
          style={{
            width: "100%", padding: "6px", borderRadius: 5, fontSize: 11, fontWeight: 600,
            background: "#0f1e35", border: "1px solid #1e3a5f",
            color: "#60a5fa", cursor: "pointer",
          }}>
          Save JPEG
        </button>
      </div>
    </div>
  );
}
