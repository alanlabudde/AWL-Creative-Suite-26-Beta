import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { X, Upload, Pipette, Shuffle, Share2 } from 'lucide-react';
import { applyColorToAlpha, downsampleToMax, findAlphaBoundingBox } from './bgRemove';

type BlendMode = 'source-over' | 'lighter' | 'multiply' | 'darken';
type RotationMode = 'none' | 'ninety' | 'random';

const BLEND_LABELS: Record<BlendMode, string> = {
  'source-over': 'Normal',
  'lighter':     'Lighter',
  'multiply':    'Multiply',
  'darken':      'Darken',
};

const WORKING_MAX = 4000;
const EXPORT_CLAMP = 16384;

// 90° rotation pattern (radians) for the 8 surrounding tiles.
// Order: TL, T, TR, L, R, BL, B, BR. Corners 90°, edges 180°.
const NINETY_PATTERN = [
  Math.PI / 2, Math.PI, Math.PI / 2,
  Math.PI,                   Math.PI,
  Math.PI / 2, Math.PI, Math.PI / 2,
];

function hexToRgb(h: string): [number, number, number] {
  const s = h.replace('#', '');
  const v = s.length === 3
    ? s.split('').map(c => c + c).join('')
    : s;
  const n = parseInt(v, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export default function TileStudio({ onClose }: { onClose: () => void }) {
  // Source image (decoded), and a working canvas (downsampled if huge).
  const sourceBitmapRef = useRef<ImageBitmap | HTMLImageElement | null>(null);
  const workingRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImageDataRef = useRef<ImageData | null>(null);

  // Cached cropped tile (alpha-keyed and trimmed to bbox).
  const tileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasTile, setHasTile] = useState(false);

  // Preview canvas (where the alpha-keyed source is shown for eyedropping +
  // the 9-tile composite gets rendered on top via separate canvas).
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const compositeRef = useRef<HTMLCanvasElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rebuildRafRef = useRef(0);
  const renderRafRef = useRef(0);

  // ── controls ──
  const [hasImage, setHasImage]   = useState(false);
  const [bgHex, setBgHex]         = useState('#000000');
  const [tolerance, setTolerance] = useState(18);
  const [blend, setBlend]         = useState<BlendMode>('source-over');
  const [overlap, setOverlap]     = useState(20);
  const [rotMode, setRotMode]     = useState<RotationMode>('none');
  const [randomAngles, setRandomAngles] = useState<number[]>(() =>
    Array.from({ length: 8 }, () => Math.random() * Math.PI * 2),
  );
  const [eyedropArmed, setEyedropArmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading]   = useState(false);

  // ── load file ──
  const loadFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|heic|heif|webp)$/i.test(file.name)) {
      setErrorMsg('Please drop an image file (JPEG, PNG, HEIC).');
      return;
    }
    setLoading(true);
    try {
      let bitmap: ImageBitmap | HTMLImageElement;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        // Fallback (e.g. desktop browsers without HEIC support fall through here).
        const url = URL.createObjectURL(file);
        bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
          img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
          img.src = url;
        });
      }
      sourceBitmapRef.current = bitmap;
      const work = downsampleToMax(bitmap as CanvasImageSource & { width: number; height: number }, WORKING_MAX);
      workingRef.current = work;
      const wctx = work.getContext('2d')!;
      sourceImageDataRef.current = wctx.getImageData(0, 0, work.width, work.height);
      setHasImage(true);
      setEyedropArmed(false);
    } catch {
      setErrorMsg('Could not decode that image. iOS Safari supports HEIC; on desktop try JPEG or PNG.');
    } finally {
      setLoading(false);
    }
  }, []);

  // ── alpha-key + bbox crop pipeline ──
  const rebuildTile = useCallback(() => {
    const work = workingRef.current;
    const src  = sourceImageDataRef.current;
    if (!work || !src) return;
    const [r, g, b] = hexToRgb(bgHex);
    const keyed = applyColorToAlpha(src, r, g, b, tolerance);
    // Render keyed result into preview canvas at working dims.
    const prev = previewRef.current;
    if (prev) {
      prev.width = work.width;
      prev.height = work.height;
      const pctx = prev.getContext('2d')!;
      pctx.clearRect(0, 0, prev.width, prev.height);
      pctx.putImageData(keyed, 0, 0);
    }
    // Crop to alpha bbox into tile canvas.
    const bbox = findAlphaBoundingBox(keyed, 0);
    if (!bbox) {
      tileCanvasRef.current = null;
      setHasTile(false);
      return;
    }
    const tile = document.createElement('canvas');
    tile.width = bbox.w;
    tile.height = bbox.h;
    const tctx = tile.getContext('2d')!;
    // Use putImageData via temp to extract sub-region.
    const tmp = document.createElement('canvas');
    tmp.width = work.width;
    tmp.height = work.height;
    tmp.getContext('2d')!.putImageData(keyed, 0, 0);
    tctx.drawImage(tmp, bbox.x, bbox.y, bbox.w, bbox.h, 0, 0, bbox.w, bbox.h);
    tileCanvasRef.current = tile;
    setHasTile(true);
  }, [bgHex, tolerance]);

  // ── compositor ──
  // Renders a SINGLE seamless / toroidal T × T tile from the cropped source.
  // Centre stamp is drawn source-over for a crisp base. The 8 surrounding
  // stamps are positioned at offsets ±tw·(1-overlap) / ±th·(1-overlap) from
  // centre and stamped with wrap-around (3×3 lattice of shifts) so any
  // contribution that runs off one edge appears on the opposite edge —
  // making the output truly tile when repeated.
  const compose = useCallback((target: HTMLCanvasElement, tile: HTMLCanvasElement, scale: number) => {
    const tw = Math.max(1, Math.round(tile.width * scale));
    const th = Math.max(1, Math.round(tile.height * scale));
    const ovr = overlap / 100;
    const offX = tw * (1 - ovr);
    const offY = th * (1 - ovr);
    target.width = tw;
    target.height = th;
    const ctx = target.getContext('2d')!;
    const [bgR, bgG, bgB] = hexToRgb(bgHex);
    ctx.fillStyle = `rgb(${bgR},${bgG},${bgB})`;
    ctx.fillRect(0, 0, tw, th);

    const stampWrapped = (cx: number, cy: number, angle: number, mode: BlendMode) => {
      ctx.globalCompositeOperation = mode;
      for (let wx = -1; wx <= 1; wx++) {
        for (let wy = -1; wy <= 1; wy++) {
          ctx.save();
          ctx.translate(cx + wx * tw, cy + wy * th);
          if (angle) ctx.rotate(angle);
          ctx.drawImage(tile, -tw / 2, -th / 2, tw, th);
          ctx.restore();
        }
      }
    };

    // Centre stamp first, source-over, for crisp base.
    stampWrapped(tw / 2, th / 2, 0, 'source-over');

    // 8 surrounding offsets in NINETY_PATTERN order: TL, T, TR, L, R, BL, B, BR.
    const surrounding: Array<[number, number, number]> = [
      [-offX, -offY, 0], [    0, -offY, 1], [+offX, -offY, 2],
      [-offX,     0, 3],                    [+offX,     0, 4],
      [-offX, +offY, 5], [    0, +offY, 6], [+offX, +offY, 7],
    ];
    for (const [dx, dy, idx] of surrounding) {
      let angle = 0;
      if (rotMode === 'ninety') angle = NINETY_PATTERN[idx];
      else if (rotMode === 'random') angle = randomAngles[idx] ?? 0;
      stampWrapped(tw / 2 + dx, th / 2 + dy, angle, blend);
    }
    ctx.globalCompositeOperation = 'source-over';
  }, [bgHex, blend, overlap, randomAngles, rotMode]);

  // Preview: render the seamless T × T tile, then draw it 3 × 3 times on the
  // preview canvas so the user can visually confirm the seams disappear.
  const renderPreview = useCallback(() => {
    const tile = tileCanvasRef.current;
    const tgt = compositeRef.current;
    if (!tile || !tgt) return;
    const baseT = Math.max(tile.width, tile.height);
    const tileScale = Math.min(1, 220 / baseT);  // ~220 px per tile → ~660 px grid
    const seamless = document.createElement('canvas');
    compose(seamless, tile, tileScale);
    const tw = seamless.width;
    const th = seamless.height;
    tgt.width  = tw * 3;
    tgt.height = th * 3;
    const ctx = tgt.getContext('2d')!;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.drawImage(seamless, c * tw, r * th);
      }
    }
    // Faint guide rectangle around the centre tile (the unit that gets saved).
    ctx.strokeStyle = 'rgba(199, 210, 254, 0.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(tw + 0.5, th + 0.5, tw - 1, th - 1);
    ctx.setLineDash([]);
  }, [compose]);

  // Re-key + re-crop only when image / bgHex / tolerance change.
  useEffect(() => {
    if (!hasImage) return;
    cancelAnimationFrame(rebuildRafRef.current);
    rebuildRafRef.current = requestAnimationFrame(() => {
      rebuildTile();
      renderPreview();
    });
  }, [hasImage, bgHex, tolerance, rebuildTile, renderPreview]);

  // Re-render only when composition controls change — tile cache is reused.
  useEffect(() => {
    if (!hasImage) return;
    cancelAnimationFrame(renderRafRef.current);
    renderRafRef.current = requestAnimationFrame(() => { renderPreview(); });
  }, [hasImage, overlap, blend, rotMode, randomAngles, renderPreview]);

  // ESC to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Cancel any pending rAF on unmount.
  useEffect(() => () => {
    cancelAnimationFrame(rebuildRafRef.current);
    cancelAnimationFrame(renderRafRef.current);
  }, []);

  // ── eyedropper handler ──
  const handlePreviewClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!eyedropArmed) return;
    const work = workingRef.current;
    const src  = sourceImageDataRef.current;
    if (!work || !src) return;
    const rect = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width)  * work.width);
    const y = Math.floor(((e.clientY - rect.top)  / rect.height) * work.height);
    if (x < 0 || y < 0 || x >= work.width || y >= work.height) return;
    const i = (y * work.width + x) * 4;
    const r = src.data[i], g = src.data[i + 1], b = src.data[i + 2];
    setBgHex(rgbToHex(r, g, b));
    setEyedropArmed(false);
  }, [eyedropArmed]);

  // ── drag-drop ──
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  }, [loadFile]);

  const onDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); }, []);

  // ── export ──
  const exporting = useRef(false);
  const handleExport = useCallback(async () => {
    if (exporting.current) return;
    const bitmap = sourceBitmapRef.current;
    if (!bitmap) return;
    exporting.current = true;
    try {
      // Build a NATIVE-resolution alpha-keyed + bbox-cropped tile from the
      // original source bitmap (not the downsampled working canvas) so the
      // export preserves full source resolution.
      const native = document.createElement('canvas');
      native.width  = (bitmap as { width: number }).width;
      native.height = (bitmap as { height: number }).height;
      const nctx = native.getContext('2d')!;
      nctx.drawImage(bitmap as CanvasImageSource, 0, 0);
      const nativeData = nctx.getImageData(0, 0, native.width, native.height);
      const [r, g, b] = hexToRgb(bgHex);
      const keyed = applyColorToAlpha(nativeData, r, g, b, tolerance);
      const bbox = findAlphaBoundingBox(keyed, 0);
      if (!bbox) return;
      const exportTile = document.createElement('canvas');
      exportTile.width = bbox.w;
      exportTile.height = bbox.h;
      const etctx = exportTile.getContext('2d')!;
      const tmp = document.createElement('canvas');
      tmp.width = native.width;
      tmp.height = native.height;
      tmp.getContext('2d')!.putImageData(keyed, 0, 0);
      etctx.drawImage(tmp, bbox.x, bbox.y, bbox.w, bbox.h, 0, 0, bbox.w, bbox.h);

      // Output is a single seamless T × T tile at native bbox dims, clamped
      // to EXPORT_CLAMP per side.
      const scale = Math.min(1, EXPORT_CLAMP / Math.max(exportTile.width, exportTile.height));
      const out = document.createElement('canvas');
      compose(out, exportTile, scale);
      await saveCanvasAs(out, 'Tile Studio', `tile-studio-${Date.now()}.jpg`, 'image/jpeg', 0.92);
    } finally {
      exporting.current = false;
    }
  }, [compose, overlap, bgHex, tolerance]);

  const reshuffle = useCallback(() => {
    setRandomAngles(Array.from({ length: 8 }, () => Math.random() * Math.PI * 2));
  }, []);

  const cursorStyle = useMemo(() => eyedropArmed ? 'crosshair' : 'default', [eyedropArmed]);

  return (
    <div
      data-testid="modal-tile-studio"
      style={{
        position: 'fixed', inset: 0, zIndex: 200,
        background: 'rgba(0,0,0,0.92)',
        padding: 12,
        boxSizing: 'border-box',
        color: '#fff',
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
     <div style={{
       width: '100%', height: '100%',
       display: 'flex', flexDirection: 'column',
       background: '#0a0a14',
       border: '1px solid rgba(255,255,255,0.08)',
       borderRadius: 8,
       overflow: 'hidden',
     }}>
      {/* Header */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '12px 16px',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(8px)',
      }}>
        <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.06em', color: '#c7d2fe' }}>
          TILE STUDIO
        </div>
        <button
          data-testid="button-tile-close"
          onClick={onClose}
          style={{
            background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)',
            color: 'rgba(255,255,255,0.7)', borderRadius: 6, padding: '6px 8px', cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Body — two columns on wide screens, stacked on narrow */}
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'row', minHeight: 0,
        gap: 0, overflow: 'hidden',
      }}>
        {/* Preview area */}
        <div
          data-testid="region-preview"
          onDrop={onDrop}
          onDragOver={onDragOver}
          style={{
            flex: 1, minWidth: 0, minHeight: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 16,
            background: '#0a0a14',
            position: 'relative',
            overflow: 'auto',
          }}
        >
          {!hasImage ? (
            <div style={{
              border: '2px dashed rgba(255,255,255,0.18)', borderRadius: 12,
              padding: '48px 32px', textAlign: 'center', maxWidth: 420,
              background: 'rgba(255,255,255,0.02)',
            }}>
              <Upload size={36} color="rgba(255,255,255,0.4)" />
              <div style={{ marginTop: 14, fontSize: 14, color: 'rgba(255,255,255,0.7)' }}>
                Drop an image here, or
              </div>
              <button
                data-testid="button-pick-file"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  marginTop: 12,
                  background: 'rgba(129,140,248,0.2)',
                  border: '1px solid rgba(129,140,248,0.5)',
                  borderRadius: 6, padding: '8px 16px', color: '#c7d2fe',
                  cursor: 'pointer', fontSize: 13,
                }}
              >
                Choose from Camera Roll
              </button>
              <div style={{ marginTop: 12, fontSize: 11, color: 'rgba(255,255,255,0.4)' }}>
                JPEG, PNG, HEIC accepted.
              </div>
              {loading && <div style={{ marginTop: 14, fontSize: 11, color: '#c7d2fe' }}>Decoding…</div>}
              {errorMsg && <div style={{ marginTop: 14, fontSize: 11, color: '#fca5a5' }}>{errorMsg}</div>}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '100%', minHeight: 0 }}>
              {/* Seamless tile preview — drawn 3×3 with a guide rect around the saved unit */}
              <div style={{ flex: '0 0 auto', display: 'flex', justifyContent: 'center' }}>
                <canvas
                  data-testid="canvas-composite"
                  ref={compositeRef}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '60vh',
                    background: 'transparent',
                    borderRadius: 6,
                    boxShadow: '0 0 0 1px rgba(255,255,255,0.08)',
                  }}
                />
              </div>
              {/* Source preview (alpha-keyed) for eyedropping */}
              <div style={{
                fontSize: 10, letterSpacing: '0.1em', color: 'rgba(255,255,255,0.35)',
                textTransform: 'uppercase', textAlign: 'center',
              }}>
                {eyedropArmed ? 'Click a pixel to sample background colour' : 'Source (alpha-keyed)'}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <canvas
                  data-testid="canvas-source"
                  ref={previewRef}
                  onClick={handlePreviewClick}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '20vh',
                    background:
                      'repeating-conic-gradient(#222 0% 25%, #333 0% 50%) 50% / 12px 12px',
                    cursor: cursorStyle,
                    borderRadius: 4,
                  }}
                />
              </div>
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            data-testid="input-file"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadFile(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* Controls panel */}
        <div style={{
          width: 280, flexShrink: 0,
          borderLeft: '1px solid rgba(255,255,255,0.08)',
          background: 'rgba(8,8,18,0.97)',
          padding: '16px 16px 32px',
          overflowY: 'auto',
          boxSizing: 'border-box',
        }}>
          {/* Replace image */}
          <button
            data-testid="button-replace-file"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            style={{
              width: '100%', padding: '8px 0',
              borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.65)',
              fontSize: 12, cursor: 'pointer', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <Upload size={13} /> {hasImage ? 'Replace Image' : 'Choose Image'}
          </button>
          {errorMsg && hasImage && (
            <div style={{ marginTop: 10, fontSize: 11, color: '#fca5a5' }}>{errorMsg}</div>
          )}

          {/* ── Background removal ── */}
          <SectionLabel>Background Removal</SectionLabel>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            <input
              data-testid="input-bg-color"
              type="color"
              value={bgHex}
              onChange={(e) => setBgHex(e.target.value)}
              style={{
                width: 36, height: 30, padding: 0, border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 4, background: 'transparent', cursor: 'pointer',
              }}
            />
            <button
              data-testid="button-eyedrop"
              onClick={() => setEyedropArmed(v => !v)}
              title="Eyedropper — click a pixel in the source preview"
              style={{
                flex: 1, padding: '6px 0', borderRadius: 6,
                border: '1px solid rgba(255,255,255,0.1)',
                background: eyedropArmed ? 'rgba(129,140,248,0.25)' : 'rgba(255,255,255,0.05)',
                color: eyedropArmed ? '#c7d2fe' : 'rgba(255,255,255,0.6)',
                fontSize: 11, cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              }}
            >
              <Pipette size={12} /> {eyedropArmed ? 'Click image' : 'Eyedrop'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <button
              data-testid="button-pick-black"
              onClick={() => setBgHex('#000000')}
              style={presetBtn(bgHex === '#000000', '#000', '#fff')}
            >
              Pick Black
            </button>
            <button
              data-testid="button-pick-white"
              onClick={() => setBgHex('#ffffff')}
              style={presetBtn(bgHex.toLowerCase() === '#ffffff', '#fff', '#000')}
            >
              Pick White
            </button>
          </div>
          <Row label="Tolerance" value={`${tolerance}`}>
            <input
              data-testid="slider-tolerance"
              type="range" min={0} max={100} step={1} value={tolerance}
              onChange={(e) => setTolerance(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#818cf8' }}
            />
          </Row>

          {/* ── Tile composition ── */}
          <SectionLabel>Composition</SectionLabel>
          <Row label="Overlap" value={`${overlap}%`}>
            <input
              data-testid="slider-overlap"
              type="range" min={0} max={100} step={1} value={overlap}
              onChange={(e) => setOverlap(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#818cf8' }}
            />
          </Row>
          <div style={{ marginBottom: 12 }}>
            <Label>Blend Mode</Label>
            <select
              data-testid="select-blend"
              value={blend}
              onChange={(e) => setBlend(e.target.value as BlendMode)}
              style={selectStyle}
            >
              {(Object.keys(BLEND_LABELS) as BlendMode[]).map(m => (
                <option key={m} value={m}>{BLEND_LABELS[m]}</option>
              ))}
            </select>
          </div>
          <div style={{ marginBottom: 12 }}>
            <Label>Rotation</Label>
            <div style={{ display: 'flex', gap: 4 }}>
              {([
                ['none',   'None'],
                ['ninety', '90°'],
                ['random', 'Random'],
              ] as Array<[RotationMode, string]>).map(([m, lbl]) => (
                <button
                  key={m}
                  data-testid={`button-rot-${m}`}
                  onClick={() => setRotMode(m)}
                  style={{
                    flex: 1, padding: '6px 0', borderRadius: 5,
                    border: rotMode === m ? '1px solid rgba(129,140,248,0.6)' : '1px solid rgba(255,255,255,0.08)',
                    background: rotMode === m ? 'rgba(129,140,248,0.25)' : 'rgba(255,255,255,0.04)',
                    color: rotMode === m ? '#c7d2fe' : 'rgba(255,255,255,0.5)',
                    fontSize: 11, cursor: 'pointer',
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {rotMode === 'random' && (
              <button
                data-testid="button-reshuffle"
                onClick={reshuffle}
                style={{
                  width: '100%', marginTop: 6, padding: '6px 0',
                  borderRadius: 5, border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.05)',
                  color: 'rgba(255,255,255,0.65)', fontSize: 11, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                }}
              >
                <Shuffle size={12} /> Reshuffle
              </button>
            )}
          </div>

          {/* ── Export ── */}
          <SectionLabel>Export</SectionLabel>
          <button
            data-testid="button-export"
            onClick={handleExport}
            disabled={!hasTile}
            style={{
              width: '100%', padding: '10px 0', borderRadius: 6,
              border: 'none', cursor: hasTile ? 'pointer' : 'default',
              background: hasTile ? 'rgba(129,140,248,0.25)' : 'rgba(255,255,255,0.05)',
              color: hasTile ? '#c7d2fe' : 'rgba(255,255,255,0.3)',
              fontSize: 13, display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <Share2 size={14} /> Save / Share
          </button>
          <div style={{ marginTop: 8, fontSize: 10, color: 'rgba(255,255,255,0.35)', lineHeight: 1.5 }}>
            Exports a single seamless / toroidal tile at native bbox size (clamped 16384 px), JPEG q 0.92. Drop it into any tiling app — the seams will be invisible.
          </div>
          {hasImage && !hasTile && (
            <div style={{ marginTop: 10, fontSize: 11, color: '#fca5a5', lineHeight: 1.5 }}>
              No content detected — every pixel is within the background tolerance. Try a smaller Tolerance or a different background colour.
            </div>
          )}
        </div>
      </div>
     </div>
    </div>
  );
}

// ── tiny presentational helpers ────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.3)',
      textTransform: 'uppercase', marginBottom: 10, marginTop: 18,
    }}>
      {children}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 5 }}>
      {children}
    </div>
  );
}

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>{label}</span>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', fontFamily: 'monospace' }}>{value}</span>
      </div>
      {children}
    </div>
  );
}

function presetBtn(active: boolean, bg: string, fg: string): React.CSSProperties {
  return {
    flex: 1, padding: '6px 0', borderRadius: 5,
    border: active ? '1px solid rgba(129,140,248,0.7)' : '1px solid rgba(255,255,255,0.1)',
    background: bg,
    color: fg,
    fontSize: 11, cursor: 'pointer',
    fontWeight: 600,
  };
}

const selectStyle: React.CSSProperties = {
  width: '100%', padding: '6px 8px', borderRadius: 5,
  border: '1px solid rgba(255,255,255,0.1)',
  background: 'rgba(255,255,255,0.05)',
  color: 'rgba(255,255,255,0.85)',
  fontSize: 12,
};
