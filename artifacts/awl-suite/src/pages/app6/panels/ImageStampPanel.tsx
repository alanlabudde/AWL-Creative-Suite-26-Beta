import type { RefObject, MutableRefObject } from 'react';
import type { MipmapCanvas } from '../stampUtils';

type Point = { x: number; y: number };
type CurveAdaptSnap = { displayData: Uint8ClampedArray; offsetX: number; offsetY: number; exportData: Uint8ClampedArray | null; exportSize: number };

interface ImageStampPanelProps {
  stampPanelRef: RefObject<HTMLDivElement>;
  imageStampEnabled: boolean;
  setImageStampEnabled: (v: boolean) => void;
  setShowImageStampPanel: (v: boolean) => void;
  imageStampSrc: string | null;
  setImageStampSrc: (v: string | null) => void;
  imageStampBgColor: string;
  setImageStampBgColor: (v: string) => void;
  anchorEyedropperRef: MutableRefObject<boolean>;
  anchorEyedropperActive: boolean;
  setAnchorEyedropperActive: (v: boolean) => void;
  imageStampBgTolerance: number;
  setImageStampBgTolerance: (v: number) => void;
  stampCurveAdapt: boolean;
  setStampCurveAdapt: (v: boolean) => void;
  curveAdaptRdpTol: number;
  setCurveAdaptRdpTol: (v: number) => void;
  curveAdaptMinSeg: number;
  setCurveAdaptMinSeg: (v: number) => void;
  curveAdaptMaxSegLen: number;
  setCurveAdaptMaxSegLen: (v: number) => void;
  curveAdaptSegLen: number;
  setCurveAdaptSegLen: (v: number) => void;
  curveAdaptDebug: boolean;
  setCurveAdaptDebug: (v: boolean) => void;
  curveAdaptInSession: boolean;
  setCurveAdaptInSession: (v: boolean) => void;
  curveAdaptInSessionRef: MutableRefObject<boolean>;
  curveAdaptSessionSnapshotRef: MutableRefObject<CurveAdaptSnap | null>;
  curveAdaptCompletedSnapshotRef: MutableRefObject<CurveAdaptSnap | null>;
  curveAdaptSessionStrokesRef: MutableRefObject<Point[][]>;
  curveAdaptCurrentStrokeRef: MutableRefObject<Point[]>;
  curveAdaptPathRef: MutableRefObject<Point[]>;
  curveAdaptArcRef: MutableRefObject<number[]>;
  curveAdaptSimplifiedRef: MutableRefObject<Point[]>;
  curveAdaptDebugCanvasRef: RefObject<HTMLCanvasElement>;
  restoreSnapshot: (snap: CurveAdaptSnap) => void;
  saveSnapshot: () => void;
  anchorCanvasRef: RefObject<HTMLCanvasElement>;
  imageStampMipmapsRef: MutableRefObject<MipmapCanvas[]>;
  imageStampAnchorA: Point;
  setImageStampAnchorA: (v: Point) => void;
  imageStampAnchorB: Point;
  setImageStampAnchorB: (v: Point) => void;
  anchorDraggingRef: MutableRefObject<'A' | 'B' | null>;
  lineWidth: number;
}

export function ImageStampPanel({
  stampPanelRef,
  imageStampEnabled, setImageStampEnabled,
  setShowImageStampPanel,
  imageStampSrc, setImageStampSrc,
  imageStampBgColor, setImageStampBgColor,
  anchorEyedropperRef, anchorEyedropperActive, setAnchorEyedropperActive,
  imageStampBgTolerance, setImageStampBgTolerance,
  stampCurveAdapt, setStampCurveAdapt,
  curveAdaptRdpTol, setCurveAdaptRdpTol,
  curveAdaptMinSeg, setCurveAdaptMinSeg,
  curveAdaptMaxSegLen, setCurveAdaptMaxSegLen,
  curveAdaptSegLen, setCurveAdaptSegLen,
  curveAdaptDebug, setCurveAdaptDebug,
  curveAdaptInSession, setCurveAdaptInSession,
  curveAdaptInSessionRef,
  curveAdaptSessionSnapshotRef, curveAdaptCompletedSnapshotRef,
  curveAdaptSessionStrokesRef, curveAdaptCurrentStrokeRef,
  curveAdaptPathRef, curveAdaptArcRef, curveAdaptSimplifiedRef,
  curveAdaptDebugCanvasRef,
  restoreSnapshot, saveSnapshot,
  anchorCanvasRef, imageStampMipmapsRef,
  imageStampAnchorA, setImageStampAnchorA,
  imageStampAnchorB, setImageStampAnchorB,
  anchorDraggingRef,
  lineWidth,
}: ImageStampPanelProps) {
  return (
    <div
      ref={stampPanelRef}
      className="fixed top-2 right-16 z-30 rounded-lg overflow-y-auto text-sm"
      style={{
        backgroundColor: "rgba(0,0,0,0.85)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        border: "1px solid rgba(139,92,246,0.4)",
        width: 300,
        maxHeight: "92vh",
        color: "#eee",
        padding: "12px",
      }}
      data-testid="panel-image-stamp"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <span style={{ fontSize: "12px", fontFamily: "monospace", color: "#c4b5fd", fontWeight: "bold" }}>
          Image Stamp Editor
        </span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 cursor-pointer" title="Enable image stamp (overrides brush shape)">
            <input
              type="checkbox"
              checked={imageStampEnabled}
              onChange={e => setImageStampEnabled(e.target.checked)}
              data-testid="checkbox-image-stamp-enabled"
            />
            <span style={{ fontSize: "11px", color: imageStampEnabled ? "#c4b5fd" : "#888" }}>
              {imageStampEnabled ? "ON" : "OFF"}
            </span>
          </label>
          <button
            onClick={() => setShowImageStampPanel(false)}
            style={{
              background: "none", border: "none", color: "#888", cursor: "pointer",
              fontSize: "16px", lineHeight: 1, padding: "2px 4px",
            }}
            data-testid="button-close-image-stamp"
            title="Close"
          >×</button>
        </div>
      </div>

      {/* Zone 1: Import */}
      <div style={{ borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "10px", marginBottom: "10px" }}>
        <p style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginBottom: "6px" }}>IMPORT</p>
        <label
          style={{
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            border: "1px dashed rgba(139,92,246,0.5)", borderRadius: "6px",
            padding: "12px 8px", cursor: "pointer", color: "#a78bfa",
            fontSize: "11px", fontFamily: "monospace", gap: "4px",
            background: "rgba(139,92,246,0.05)",
          }}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (!file || !file.type.startsWith("image/")) return;
            const reader = new FileReader();
            reader.onload = ev => {
              if (ev.target?.result) {
                setImageStampSrc(ev.target.result as string);
                setImageStampEnabled(true);
              }
            };
            reader.readAsDataURL(file);
          }}
          data-testid="label-image-stamp-import"
        >
          <input
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={e => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = ev => {
                if (ev.target?.result) {
                  setImageStampSrc(ev.target.result as string);
                  setImageStampEnabled(true);
                }
              };
              reader.readAsDataURL(file);
              e.target.value = "";
            }}
            data-testid="input-image-stamp-file"
          />
          {imageStampSrc ? (
            <>
              <img
                src={imageStampSrc}
                alt="stamp preview"
                style={{ width: 48, height: 48, objectFit: "contain", borderRadius: 4, border: "1px solid rgba(139,92,246,0.4)" }}
              />
              <span style={{ color: "#888", fontSize: "10px" }}>click to replace · drag & drop</span>
            </>
          ) : (
            <>
              <span style={{ fontSize: "20px" }}>+</span>
              <span>Click or drag image here</span>
            </>
          )}
        </label>
        {imageStampSrc && (
          <button
            onClick={() => { setImageStampSrc(null); setImageStampEnabled(false); }}
            style={{
              marginTop: "6px", width: "100%", padding: "3px", fontSize: "10px",
              fontFamily: "monospace", color: "#888", background: "rgba(80,80,80,0.3)",
              border: "1px solid #555", borderRadius: "4px", cursor: "pointer",
            }}
            data-testid="button-clear-image-stamp"
          >
            Clear image
          </button>
        )}
      </div>

      {/* Zone 2: Background removal */}
      <div style={{ borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "10px", marginBottom: "10px" }}>
        <p style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginBottom: "6px" }}>BACKGROUND REMOVAL</p>
        <div className="flex items-center gap-2 mb-2">
          <span style={{ fontSize: "11px", color: "#aaa", whiteSpace: "nowrap" }}>Bg color:</span>
          <input
            type="color"
            value={imageStampBgColor}
            onChange={e => setImageStampBgColor(e.target.value)}
            style={{ width: 32, height: 22, borderRadius: 4, border: "1px solid #555", cursor: "pointer", background: "none" }}
            data-testid="input-image-stamp-bg-color"
            title="Background color to make transparent"
          />
          <button
            onClick={() => {
              anchorEyedropperRef.current = !anchorEyedropperRef.current;
              setAnchorEyedropperActive(anchorEyedropperRef.current);
            }}
            style={{
              padding: "2px 8px", fontSize: "10px", fontFamily: "monospace",
              borderRadius: "4px",
              border: anchorEyedropperActive ? "1px solid #60a5fa" : "1px solid #555",
              background: anchorEyedropperActive ? "rgba(59,130,246,0.25)" : "rgba(80,80,80,0.3)",
              color: anchorEyedropperActive ? "#93c5fd" : "#aaa",
              cursor: "pointer",
            }}
            data-testid="button-eyedropper"
            title="Click to activate eyedropper, then click on the image below to pick background color"
          >
            {anchorEyedropperActive ? "Pick color…" : "Eyedropper"}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span style={{ fontSize: "11px", color: "#aaa", whiteSpace: "nowrap" }}>Tolerance:</span>
          <input
            type="range"
            min={0} max={100} step={1}
            value={imageStampBgTolerance}
            onChange={e => setImageStampBgTolerance(Number(e.target.value))}
            className="flex-1"
            data-testid="slider-image-stamp-tolerance"
          />
          <span style={{ fontSize: "11px", fontFamily: "monospace", width: 28, textAlign: "right" }}>
            {imageStampBgTolerance}
          </span>
        </div>
      </div>

      {/* Curve-adaptive mode toggle */}
      <div>
        <label
          className="flex items-center gap-2 cursor-pointer"
          style={{ marginTop: "4px" }}
          title="Records your drawn path as a polyline and stamps tiles at exact pitch intervals along it, using the local path direction at each stamp. Tight spirals and curves tile accurately without arc drift."
        >
          <input
            type="checkbox"
            checked={stampCurveAdapt}
            onChange={e => setStampCurveAdapt(e.target.checked)}
            data-testid="checkbox-stamp-curve-adapt"
          />
          <span style={{ fontSize: "11px", color: stampCurveAdapt ? "#c4b5fd" : "#888", fontFamily: "monospace" }}>
            Curve Adapt — path-accurate tiling
          </span>
        </label>
        {stampCurveAdapt && (
          <div style={{ marginTop: "6px", paddingLeft: "20px", display: "flex", flexDirection: "column", gap: "7px" }}>
            {/* Simplify — RDP tolerance */}
            <div>
              <div style={{ fontSize: "10px", color: "#c4b5fd", fontFamily: "monospace", marginBottom: "2px" }}>
                Simplify: {curveAdaptRdpTol}px tolerance
              </div>
              <input
                type="range"
                min={0} max={30} step={1}
                value={curveAdaptRdpTol}
                onChange={e => setCurveAdaptRdpTol(Number(e.target.value))}
                data-testid="slider-curve-adapt-rdp"
                style={{ width: "140px" }}
                title="RDP simplification tolerance. Higher = fewer AB segments (straight-line approximation). Lower = follows curve more closely with more segments."
              />
              <div style={{ fontSize: "9px", color: "#555", fontFamily: "monospace" }}>
                ← follow curve · simplify →
              </div>
            </div>
            {/* Min AB segment */}
            <div>
              <div style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginBottom: "2px" }}>
                Min AB length: {curveAdaptMinSeg}px
              </div>
              <input
                type="range"
                min={5} max={200} step={5}
                value={curveAdaptMinSeg}
                onChange={e => setCurveAdaptMinSeg(Number(e.target.value))}
                data-testid="slider-curve-adapt-min-seg"
                style={{ width: "140px" }}
                title="Merge AB segments shorter than this. Prevents tiny zigzag segments from causing direction jitter."
              />
              <div style={{ fontSize: "9px", color: "#555", fontFamily: "monospace" }}>
                ← short ok · merge short →
              </div>
            </div>
            {/* Max AB segment */}
            <div>
              <div style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginBottom: "2px" }}>
                Max AB length: {curveAdaptMaxSegLen}px
              </div>
              <input
                type="range"
                min={20} max={600} step={10}
                value={curveAdaptMaxSegLen}
                onChange={e => setCurveAdaptMaxSegLen(Number(e.target.value))}
                data-testid="slider-curve-adapt-max-seg"
                style={{ width: "140px" }}
                title="Subdivide AB segments longer than this. Ensures stamps on long straight runs are properly spaced."
              />
              <div style={{ fontSize: "9px", color: "#555", fontFamily: "monospace" }}>
                ← fine · allow long →
              </div>
            </div>
            {/* Raw recording density — advanced */}
            <div>
              <div style={{ fontSize: "9px", color: "#555", fontFamily: "monospace", marginBottom: "2px" }}>
                Raw density: {curveAdaptSegLen}px
              </div>
              <input
                type="range"
                min={1} max={50} step={1}
                value={curveAdaptSegLen}
                onChange={e => setCurveAdaptSegLen(Number(e.target.value))}
                data-testid="slider-curve-adapt-seg-len"
                style={{ width: "140px" }}
                title="Min cursor distance between raw recorded points. RDP reduces these to the AB chain."
              />
            </div>
            {/* AB-chain debug overlay toggle */}
            <label className="flex items-center gap-2 cursor-pointer" style={{ marginTop: "2px" }}>
              <input
                type="checkbox"
                checked={curveAdaptDebug}
                onChange={e => setCurveAdaptDebug(e.target.checked)}
                data-testid="checkbox-curve-adapt-debug"
              />
              <span style={{ fontSize: "10px", color: curveAdaptDebug ? "#0df" : "#666", fontFamily: "monospace" }}>
                Show AB chain overlay
              </span>
            </label>
            {curveAdaptDebug && (
              <div style={{ fontSize: "9px", color: "#555", fontFamily: "monospace" }}>
                Cyan line = AB segments · dots = vertices (green=start, red=end)
              </div>
            )}
            {/* Session controls row: Clear Path + Done */}
            <div style={{ marginTop: "6px", display: "flex", gap: "6px", flexWrap: "wrap" }}>
              {/* Clear Path — always visible in curve adapt mode */}
              <button
                data-testid="button-curve-adapt-clear"
                onClick={() => {
                  const snap = curveAdaptSessionSnapshotRef.current;
                  if (snap) restoreSnapshot(snap);
                  curveAdaptInSessionRef.current = false;
                  curveAdaptSessionSnapshotRef.current = null;
                  curveAdaptCompletedSnapshotRef.current = null;
                  curveAdaptSessionStrokesRef.current = [];
                  curveAdaptCurrentStrokeRef.current = [];
                  curveAdaptPathRef.current = [];
                  curveAdaptArcRef.current = [];
                  curveAdaptSimplifiedRef.current = [];
                  setCurveAdaptInSession(false);
                  const dbgCv = curveAdaptDebugCanvasRef.current;
                  if (dbgCv) {
                    const dbgCtx = dbgCv.getContext("2d");
                    if (dbgCtx) dbgCtx.clearRect(0, 0, dbgCv.width, dbgCv.height);
                  }
                }}
                style={{
                  padding: "4px 12px",
                  background: "rgba(239,68,68,0.15)",
                  color: "#f87171",
                  border: "1px solid rgba(239,68,68,0.4)",
                  borderRadius: "4px",
                  fontSize: "11px",
                  fontFamily: "monospace",
                  cursor: "pointer",
                }}
              >
                Clear path
              </button>
              {/* Done — only when session is active */}
              {curveAdaptInSession && (
                <button
                  data-testid="button-curve-adapt-done"
                  onClick={() => {
                    saveSnapshot();
                    curveAdaptInSessionRef.current = false;
                    curveAdaptSessionSnapshotRef.current = null;
                    curveAdaptCompletedSnapshotRef.current = null;
                    curveAdaptSessionStrokesRef.current = [];
                    curveAdaptCurrentStrokeRef.current = [];
                    setCurveAdaptInSession(false);
                  }}
                  style={{
                    padding: "4px 12px",
                    background: "rgba(74,222,128,0.18)",
                    color: "#4ade80",
                    border: "1px solid rgba(74,222,128,0.5)",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    cursor: "pointer",
                  }}
                >
                  Done
                </button>
              )}
            </div>
            {/* Session stroke count */}
            {curveAdaptInSession && (
              <div style={{ fontSize: "10px", color: "#4ade80", fontFamily: "monospace" }}>
                ● {curveAdaptSessionStrokesRef.current.length} stroke{curveAdaptSessionStrokesRef.current.length !== 1 ? "s" : ""} · sliders redraw live
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zone 3: Anchor editor — moved to bottom as it's set once and rarely changed */}
      <div style={{ marginTop: "8px", paddingTop: "8px", borderTop: "1px solid rgba(255,255,255,0.08)" }}>
        <p style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginBottom: "6px" }}>
          ANCHOR POINTS
          {imageStampMipmapsRef.current.length > 0 && (
            <span style={{ color: "#22c55e", marginLeft: 6 }}>● ready</span>
          )}
        </p>
        <p style={{ fontSize: "9px", color: "#666", fontFamily: "monospace", marginBottom: "6px" }}>
          Drag A (green) = tile start · B (orange) = tile end
        </p>
        <canvas
          ref={anchorCanvasRef}
          width={270}
          height={270}
          style={{
            display: "block", width: "100%", borderRadius: "6px",
            border: anchorEyedropperActive ? "1px solid #60a5fa" : "1px solid rgba(139,92,246,0.3)",
            cursor: anchorEyedropperActive ? "crosshair" : "grab",
            touchAction: "none",
          }}
          data-testid="canvas-anchor-editor"
          onPointerDown={e => {
            const canvas = anchorCanvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width;
            const ny = (e.clientY - rect.top) / rect.height;

            if (anchorEyedropperRef.current && imageStampSrc) {
              const ctx2 = canvas.getContext("2d");
              if (ctx2) {
                const px = Math.min(canvas.width - 1, Math.max(0, Math.round(nx * canvas.width)));
                const py = Math.min(canvas.height - 1, Math.max(0, Math.round(ny * canvas.height)));
                const pxData = ctx2.getImageData(px, py, 1, 1).data;
                const hex = "#" + [pxData[0], pxData[1], pxData[2]].map(v => v.toString(16).padStart(2, "0")).join("");
                setImageStampBgColor(hex);
              }
              anchorEyedropperRef.current = false;
              setAnchorEyedropperActive(false);
              return;
            }

            const ax = imageStampAnchorA.x, ay = imageStampAnchorA.y;
            const bx = imageStampAnchorB.x, by = imageStampAnchorB.y;
            const distA = Math.hypot(nx - ax, ny - ay);
            const distB = Math.hypot(nx - bx, ny - by);
            const threshold = 14 / canvas.width;
            if (distA < distB && distA < threshold) {
              anchorDraggingRef.current = 'A';
            } else if (distB < distA && distB < threshold) {
              anchorDraggingRef.current = 'B';
            } else if (distA < threshold) {
              anchorDraggingRef.current = 'A';
            } else if (distB < threshold) {
              anchorDraggingRef.current = 'B';
            }
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            if (!anchorDraggingRef.current) return;
            const canvas = anchorCanvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            if (anchorDraggingRef.current === 'A') {
              setImageStampAnchorA({x: nx, y: ny});
            } else {
              setImageStampAnchorB({x: nx, y: ny});
            }
          }}
          onPointerUp={() => { anchorDraggingRef.current = null; }}
          onPointerLeave={() => { anchorDraggingRef.current = null; }}
        />
        {imageStampMipmapsRef.current.length > 0 && (
          <div style={{ fontSize: "10px", color: "#888", fontFamily: "monospace", marginTop: "6px" }}>
            A→B distance: {(Math.hypot(
              imageStampAnchorB.x - imageStampAnchorA.x,
              imageStampAnchorB.y - imageStampAnchorA.y
            ) * 100).toFixed(0)}% of image ·{" "}
            pitch at current size: {Math.max(1, Math.round(Math.hypot(
              imageStampAnchorB.x - imageStampAnchorA.x,
              imageStampAnchorB.y - imageStampAnchorA.y
            ) * lineWidth * 2))}px
          </div>
        )}
      </div>
    </div>
  );
}
