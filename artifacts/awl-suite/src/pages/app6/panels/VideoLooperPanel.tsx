import React, { useState, useEffect, useCallback, useRef } from 'react';
import { X, Video, Square, Download, Share2, Maximize2 } from 'lucide-react';
import {
  type VideoRecipe, type Envelope, type AngleSetMode, type BrushShapeMode,
  ALL_BLEND_MODES, ALL_BRUSH_SHAPES, saveRecipe, loadRecipe,
  downloadVideoBlob, shareVideoBlob,
  VIDEO_RESOLUTIONS, COLOR_DEPTH_OPTIONS,
} from '../videoLooper';

interface VideoRecordProgress {
  frame: number;
  total: number;
}

interface VideoLooperPanelProps {
  onStartRecord: (recipe: VideoRecipe) => void;
  onStopRecord: () => void;
  onClose: () => void;
  progress: VideoRecordProgress | null;
  /** Set when a recording has finished — holds the result blob and filename. */
  readyVideo?: { blob: Blob; fileName: string } | null;
  /** Call to dismiss the ready-video state (e.g. after saving or starting a new recording). */
  onClearReadyVideo?: () => void;
  /** Start live dry-run preview: runs the drawing engine without recording. */
  onStartLivePreview?: (recipe: VideoRecipe) => void;
  /** Whether the canvas is currently maximised (CSS scale). */
  videoMaximise?: boolean;
  /** Toggle canvas maximise. */
  onToggleMaximise?: () => void;
}

const BTN: React.CSSProperties = {
  padding: '4px 10px',
  fontSize: '11px',
  fontFamily: 'monospace',
  borderRadius: '4px',
  cursor: 'pointer',
  letterSpacing: '0.02em',
};

const active = (on: boolean): React.CSSProperties => ({
  ...BTN,
  border: on ? '1px solid #a78bfa' : '1px solid #555',
  background: on ? 'rgba(139,92,246,0.25)' : 'rgba(80,80,80,0.3)',
  color: on ? '#c4b5fd' : '#aaa',
});

const MODES = ['fixed', 'sweep', 'random'] as const;

function EnvelopeRow({
  label,
  env,
  onChange,
  min: globalMin = 0,
  max: globalMax = 100,
  step = 0.5,
  integers = false,
}: {
  label: string;
  env: Envelope;
  onChange: (e: Envelope) => void;
  min?: number;
  max?: number;
  step?: number;
  integers?: boolean;
}) {
  const fmt = (v: number) => integers ? Math.round(v).toString() : (Number.isInteger(v) ? v.toString() : v.toFixed(1));
  const clamp = (v: number) => Math.max(globalMin, Math.min(globalMax, v));

  const [minText, setMinText] = useState(() => fmt(env.min));
  const [maxText, setMaxText] = useState(() => fmt(env.max));
  const minRef = useRef(env.min);
  const maxRef = useRef(env.max);

  // Sync display when env changes from outside (e.g. mode buttons)
  useEffect(() => {
    if (env.min !== minRef.current) { minRef.current = env.min; setMinText(fmt(env.min)); }
  }, [env.min]);
  useEffect(() => {
    if (env.max !== maxRef.current) { maxRef.current = env.max; setMaxText(fmt(env.max)); }
  }, [env.max]);

  const commitMin = () => {
    const n = parseFloat(minText);
    const v = isNaN(n) ? env.min : clamp(n);
    minRef.current = v;
    setMinText(fmt(v));
    onChange({ ...env, min: v });
  };
  const commitMax = () => {
    const n = parseFloat(maxText);
    const v = isNaN(n) ? env.max : clamp(n);
    maxRef.current = v;
    setMaxText(fmt(v));
    onChange({ ...env, max: v });
  };

  const inputStyle: React.CSSProperties = {
    width: '64px', fontSize: '11px', fontFamily: 'monospace',
    background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
    borderRadius: '3px', color: '#e2e8f0', padding: '2px 4px',
  };

  return (
    <div style={{ marginBottom: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '11px', color: '#aaa', fontFamily: 'monospace', minWidth: '90px' }}>{label}</span>
        {MODES.map(m => (
          <button
            key={m}
            onClick={() => onChange({ ...env, mode: m })}
            style={active(env.mode === m)}
            data-testid={`btn-env-${label.toLowerCase().replace(/\s+/g, '-')}-${m}`}
          >
            {m}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <label style={{ fontSize: '10px', color: '#666', fontFamily: 'monospace', minWidth: '22px' }}>
          {env.mode === 'fixed' ? 'val' : 'min'}
        </label>
        <input
          type="text"
          inputMode="decimal"
          value={minText}
          onChange={e => setMinText(e.target.value)}
          onBlur={commitMin}
          onKeyDown={e => { if (e.key === 'Enter') { e.currentTarget.blur(); } }}
          style={inputStyle}
          data-testid={`input-env-${label.toLowerCase().replace(/\s+/g, '-')}-min`}
        />
        {env.mode !== 'fixed' && (
          <>
            <label style={{ fontSize: '10px', color: '#666', fontFamily: 'monospace', minWidth: '22px' }}>max</label>
            <input
              type="text"
              inputMode="decimal"
              value={maxText}
              onChange={e => setMaxText(e.target.value)}
              onBlur={commitMax}
              onKeyDown={e => { if (e.key === 'Enter') { e.currentTarget.blur(); } }}
              style={inputStyle}
              data-testid={`input-env-${label.toLowerCase().replace(/\s+/g, '-')}-max`}
            />
          </>
        )}
      </div>
    </div>
  );
}

export function VideoLooperPanel({ onStartRecord, onStopRecord, onClose, progress, readyVideo, onClearReadyVideo, onStartLivePreview, videoMaximise, onToggleMaximise }: VideoLooperPanelProps) {
  const canShareFiles = typeof navigator !== 'undefined' && !!navigator.canShare;
  const [recipe, setRecipe] = useState<VideoRecipe>(() => loadRecipe());

  useEffect(() => { saveRecipe(recipe); }, [recipe]);

  const set = useCallback(<K extends keyof VideoRecipe>(key: K, val: VideoRecipe[K]) => {
    setRecipe(r => ({ ...r, [key]: val }));
  }, []);

  const setEnv = useCallback((key: 'lineWidth' | 'collisionDistance' | 'lineSpacing', val: Envelope) => {
    setRecipe(r => ({ ...r, [key]: val }));
  }, []);

  const isRecording = progress !== null;
  const pct = progress ? Math.round((progress.frame / progress.total) * 100) : 0;
  const totalFrames = Math.round(recipe.fps * recipe.duration);

  const ANGLE_MODES: AngleSetMode[] = ['fixed', 'random-subset'];
  const BRUSH_MODES: BrushShapeMode[] = ['fixed', 'random'];

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '64px',
        right: '4px',
        width: '320px',
        maxHeight: 'calc(100vh - 80px)',
        background: 'rgba(15,15,20,0.97)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        border: '1px solid rgba(139,92,246,0.35)',
        borderRadius: '10px',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 50,
        boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
      }}
      data-testid="panel-video-looper"
    >
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 12px 8px',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Video size={13} color="#a78bfa" />
          <span style={{ fontSize: '12px', fontFamily: 'monospace', color: '#c4b5fd', letterSpacing: '0.04em' }}>
            DRAW STATIC VIDEO
          </span>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#666', padding: '2px' }}
          data-testid="btn-video-looper-close"
        >
          <X size={14} />
        </button>
      </div>

      {/* Scrollable body */}
      <div style={{ overflowY: 'auto', flex: 1, padding: '10px 12px' }}>

        {/* Draw function */}
        <div style={{ marginBottom: '10px' }}>
          <p style={{ fontSize: '10px', color: '#666', fontFamily: 'monospace', marginBottom: '4px' }}>DRAW FUNCTION</p>
          <select
            value={recipe.drawFunction}
            onChange={e => set('drawFunction', e.target.value as VideoRecipe['drawFunction'])}
            style={{
              width: '100%', fontSize: '11px', fontFamily: 'monospace',
              background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
              borderRadius: '4px', color: '#e2e8f0', padding: '4px 6px',
              cursor: 'pointer',
            }}
            data-testid="select-draw-function"
          >
            <option value="draws-me-lines">Draws Me (Lines)</option>
            <option value="draws-me-cross" disabled>Draws Me (Cross) — coming soon</option>
            <option value="draws-me-arc" disabled>Draws Me (Arc) — coming soon</option>
            <option value="golden-branch" disabled>Golden Branch — coming soon</option>
          </select>
        </div>

        {/* Config row */}
        <div style={{ marginBottom: '10px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px' }}>
          <p style={{ fontSize: '10px', color: '#666', fontFamily: 'monospace', marginBottom: '6px' }}>TIMING</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '6px' }}>
            {[
              { label: 'FPS', key: 'fps' as const, min: 2, max: 60, step: 1 },
              { label: 'Sec', key: 'duration' as const, min: 1, max: 60, step: 1 },
              { label: 'Lines/fr', key: 'linesPerFrame' as const, min: 1, max: 9999, step: 1 },
              { label: 'Passes/fr', key: 'drawPassesPerFrame' as const, min: 1, max: 100, step: 1 },
            ].map(({ label, key, min, max, step }) => (
              <div key={key}>
                <div style={{ fontSize: '9px', color: '#666', fontFamily: 'monospace', marginBottom: '2px' }}>{label}</div>
                <input
                  type="number"
                  value={recipe[key] as number}
                  min={min}
                  max={max}
                  step={step}
                  onChange={e => set(key, Math.round(Math.max(min, Math.min(max, Number(e.target.value)))) as VideoRecipe[typeof key])}
                  style={{
                    width: '100%', fontSize: '12px', fontFamily: 'monospace',
                    background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
                    borderRadius: '3px', color: '#e2e8f0', padding: '3px 4px',
                  }}
                  data-testid={`input-${key}`}
                />
              </div>
            ))}
          </div>
          {/* Resolution + Colour depth row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '6px' }}>
            {/* Resolution */}
            <div>
              <div style={{ fontSize: '9px', color: '#666', fontFamily: 'monospace', marginBottom: '2px' }}>Res</div>
              <select
                value={recipe.resolution}
                onChange={e => set('resolution', e.target.value as VideoRecipe['resolution'])}
                style={{
                  width: '100%', fontSize: '11px', fontFamily: 'monospace',
                  background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
                  borderRadius: '3px', color: '#e2e8f0', padding: '3px 4px',
                }}
                data-testid="select-resolution"
              >
                {VIDEO_RESOLUTIONS.map(r => (
                  <option key={r.id} value={r.id}>{r.label} ({r.w}×{r.h})</option>
                ))}
              </select>
            </div>

            {/* Colour depth + dither */}
            <div>
              <div style={{ fontSize: '9px', color: '#666', fontFamily: 'monospace', marginBottom: '2px' }}>Colors</div>
              <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                <select
                  value={recipe.colorDepth}
                  onChange={e => {
                    const bits = Number(e.target.value) as VideoRecipe['colorDepth'];
                    set('colorDepth', bits);
                    if (bits === 32 || bits === 8) set('dither', false);
                  }}
                  style={{
                    flex: 1, fontSize: '11px', fontFamily: 'monospace',
                    background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
                    borderRadius: '3px', color: '#e2e8f0', padding: '3px 4px',
                  }}
                  data-testid="select-color-depth"
                >
                  {COLOR_DEPTH_OPTIONS.map(o => (
                    <option key={o.bits} value={o.bits}>{o.label}</option>
                  ))}
                </select>
                {/* Dither toggle — only shown for 4-bit or 1-bit */}
                {(recipe.colorDepth === 4 || recipe.colorDepth === 1) && (
                  <button
                    onClick={() => set('dither', !recipe.dither)}
                    style={{
                      padding: '3px 6px', fontSize: '9px', fontFamily: 'monospace',
                      borderRadius: '3px', cursor: 'pointer', whiteSpace: 'nowrap',
                      border: recipe.dither ? '1px solid #a78bfa' : '1px solid #555',
                      background: recipe.dither ? 'rgba(139,92,246,0.25)' : 'rgba(0,0,0,0.4)',
                      color: recipe.dither ? '#c4b5fd' : '#888',
                    }}
                    data-testid="btn-dither-toggle"
                  >
                    Dither
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Stretch to fit */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}>
            <button
              onClick={() => set('stretchToFit', !recipe.stretchToFit)}
              style={{
                padding: '3px 6px', fontSize: '9px', fontFamily: 'monospace',
                borderRadius: '3px', cursor: 'pointer', whiteSpace: 'nowrap',
                border: recipe.stretchToFit ? '1px solid #67e8f9' : '1px solid #555',
                background: recipe.stretchToFit ? 'rgba(103,232,249,0.18)' : 'rgba(0,0,0,0.4)',
                color: recipe.stretchToFit ? '#a5f3fc' : '#888',
              }}
              data-testid="btn-stretch-to-fit"
            >
              Stretch to fit
            </button>
            <span style={{ fontSize: '9px', color: '#555', fontFamily: 'monospace' }}>
              {recipe.stretchToFit ? 'fills 16:9 frame' : 'letterbox (square)'}
            </span>
          </div>

          <div style={{ fontSize: '9px', color: '#555', fontFamily: 'monospace', marginTop: '4px' }}>
            {totalFrames} frames · <span style={{ color: '#a78bfa', textShadow: '0 0 6px #a78bfa' }}>{recipe.linesPerFrame * recipe.drawPassesPerFrame} lines/frame</span> · <span style={{ color: '#f97316' }}>{recipe.linesPerFrame * recipe.drawPassesPerFrame * totalFrames} total lines</span>
          </div>
        </div>

        {/* Accumulate */}
        <div style={{ marginBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              onClick={() => set('accumulate', !recipe.accumulate)}
              style={active(recipe.accumulate)}
              data-testid="btn-accumulate"
            >
              Accumulate
            </button>
            <span style={{ fontSize: '10px', color: '#555', fontFamily: 'monospace' }}>
              {recipe.accumulate ? 'builds across frames' : 'clears each frame'}
            </span>
          </div>
        </div>

        {/* Envelopes */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '8px', marginBottom: '4px' }}>
          <p style={{ fontSize: '10px', color: '#666', fontFamily: 'monospace', marginBottom: '8px' }}>ENVELOPES</p>

          <EnvelopeRow
            label="Line Width"
            env={recipe.lineWidth}
            onChange={v => setEnv('lineWidth', v)}
            min={0.5}
            max={444}
            step={0.5}
          />

          <EnvelopeRow
            label="Collision Dist"
            env={recipe.collisionDistance}
            onChange={v => setEnv('collisionDistance', v)}
            min={-100}
            max={50}
            step={1}
            integers
          />

          {/* Brush shape mode */}
          <div style={{ marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: '#aaa', fontFamily: 'monospace', minWidth: '90px' }}>Brush Shape</span>
              {BRUSH_MODES.map(m => (
                <button
                  key={m}
                  onClick={() => set('brushShapeMode', m)}
                  style={active(recipe.brushShapeMode === m)}
                  data-testid={`btn-brush-shape-${m}`}
                >
                  {m === 'fixed' ? 'fixed' : 'random/frame'}
                </button>
              ))}
            </div>
            {recipe.brushShapeMode === 'fixed' && (
              <select
                value={recipe.brushShapeFixed}
                onChange={e => set('brushShapeFixed', e.target.value as typeof recipe.brushShapeFixed)}
                style={{
                  width: '100%', fontSize: '11px', fontFamily: 'monospace',
                  background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
                  borderRadius: '4px', color: '#e2e8f0', padding: '4px 6px',
                  cursor: 'pointer',
                }}
                data-testid="select-brush-shape-fixed"
              >
                {ALL_BRUSH_SHAPES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            )}
            {recipe.brushShapeMode === 'random' && (
              <div style={{ fontSize: '9px', color: '#555', fontFamily: 'monospace', marginTop: '2px' }}>
                picks from: {ALL_BRUSH_SHAPES.join(' · ')}
              </div>
            )}
          </div>

          {/* Line spacing — meaningful when brush mode is random (stamp shapes) */}
          <EnvelopeRow
            label="Mark Spacing"
            env={recipe.lineSpacing}
            onChange={v => setEnv('lineSpacing', v)}
            min={2}
            max={80}
            step={1}
            integers
          />

          {/* Angle set mode */}
          <div style={{ marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: '#aaa', fontFamily: 'monospace', minWidth: '90px' }}>Angle Set</span>
              {ANGLE_MODES.map(m => (
                <button
                  key={m}
                  onClick={() => set('angleSetMode', m)}
                  style={active(recipe.angleSetMode === m)}
                  data-testid={`btn-angle-set-${m}`}
                >
                  {m === 'fixed' ? 'fixed' : 'rand subset'}
                </button>
              ))}
            </div>
            <div style={{ fontSize: '9px', color: '#555', fontFamily: 'monospace', marginTop: '3px' }}>
              {recipe.angleSetMode === 'fixed'
                ? 'uses current enabled angles each frame'
                : 'picks a random subset of enabled angles each frame'}
            </div>
          </div>

          {/* Blend mode */}
          <div style={{ marginBottom: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '4px' }}>
              <span style={{ fontSize: '11px', color: '#aaa', fontFamily: 'monospace', minWidth: '90px' }}>Blend Mode</span>
              <button
                onClick={() => set('blendModeRandom', !recipe.blendModeRandom)}
                style={active(recipe.blendModeRandom)}
                data-testid="btn-blend-random"
              >
                random/frame
              </button>
            </div>
            {!recipe.blendModeRandom && (
              <select
                value={recipe.blendModeFixed}
                onChange={e => set('blendModeFixed', e.target.value as GlobalCompositeOperation | 'invert')}
                style={{
                  width: '100%', fontSize: '11px', fontFamily: 'monospace',
                  background: 'rgba(0,0,0,0.5)', border: '1px solid #444',
                  borderRadius: '4px', color: '#e2e8f0', padding: '4px 6px',
                }}
                data-testid="select-blend-mode"
              >
                {ALL_BLEND_MODES.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Hint */}
        <div style={{
          fontSize: '9px', color: '#444', fontFamily: 'monospace',
          borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '6px', lineHeight: '1.5',
        }}>
          Uses current canvas as base. Canvas must be frozen. Color, angles, segment length, jitter, and gradation come from main draw settings. Mark Spacing applies to stamp brush shapes. Seamless looping depends on envelope settings — using fixed (non-sweeping) envelopes produces more consistent loops.
        </div>
      </div>

      {/* Footer: progress / save buttons / record button */}
      <div style={{ padding: '8px 12px 10px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>

        {/* Progress bar while recording */}
        {isRecording && (
          <div style={{ marginBottom: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
              <span style={{ fontSize: '10px', color: '#a78bfa', fontFamily: 'monospace' }}>
                Recording frame {progress!.frame} / {progress!.total}
              </span>
              <span style={{ fontSize: '10px', color: '#a78bfa', fontFamily: 'monospace' }}>{pct}%</span>
            </div>
            <div style={{
              height: '4px', background: 'rgba(255,255,255,0.08)', borderRadius: '2px', overflow: 'hidden',
            }}>
              <div style={{
                height: '100%', background: '#a78bfa', borderRadius: '2px',
                width: `${pct}%`, transition: 'width 0.1s linear',
              }} />
            </div>
          </div>
        )}

        {/* Save panel — shown after recording finishes */}
        {!isRecording && readyVideo && (
          <div style={{ marginBottom: '8px' }}>
            <div style={{
              fontSize: '10px', color: '#86efac', fontFamily: 'monospace',
              marginBottom: '6px', letterSpacing: '0.02em',
            }}>
              Video ready — {readyVideo.fileName.split('.').pop()?.toUpperCase()} format
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                onClick={() => downloadVideoBlob(readyVideo.blob, readyVideo.fileName)}
                style={{
                  ...BTN, flex: 1,
                  border: '1px solid #86efac',
                  background: 'rgba(134,239,172,0.15)',
                  color: '#86efac',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
                }}
                data-testid="btn-download-video"
              >
                <Download size={10} />
                Save to Files
              </button>
              {canShareFiles && (
                <button
                  onClick={() => shareVideoBlob(readyVideo.blob, readyVideo.fileName, readyVideo.blob.type)}
                  style={{
                    ...BTN, flex: 1,
                    border: '1px solid #7dd3fc',
                    background: 'rgba(125,211,252,0.15)',
                    color: '#7dd3fc',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
                  }}
                  data-testid="btn-share-video"
                >
                  <Share2 size={10} />
                  Save to Photos
                </button>
              )}
            </div>
            <button
              onClick={onClearReadyVideo}
              style={{
                ...BTN, width: '100%', marginTop: '5px',
                border: '1px solid #555',
                background: 'transparent',
                color: '#777',
              }}
              data-testid="btn-dismiss-ready"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Maximise + Preview buttons */}
        {!isRecording && (
          <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
            <button
              onClick={onToggleMaximise}
              style={{
                ...BTN, flex: 1,
                border: videoMaximise ? '1px solid #fbbf24' : '1px solid #555',
                background: videoMaximise ? 'rgba(251,191,36,0.18)' : 'rgba(0,0,0,0.4)',
                color: videoMaximise ? '#fde68a' : '#888',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
              }}
              data-testid="btn-toggle-maximise"
            >
              {videoMaximise ? 'Maximised' : 'Maximise'}
            </button>
            <button
              onClick={() => onStartLivePreview?.(recipe)}
              style={{
                ...BTN, flex: 1,
                border: '1px solid #34d399',
                background: 'rgba(52,211,153,0.15)',
                color: '#6ee7b7',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
              }}
              data-testid="btn-enter-preview"
            >
              <Maximize2 size={10} />
              Preview
            </button>
          </div>
        )}

        {/* Record / Stop button */}
        <div style={{ display: 'flex', gap: '6px' }}>
          {isRecording ? (
            <button
              onClick={onStopRecord}
              style={{
                ...BTN,
                flex: 1,
                border: '1px solid #f87171',
                background: 'rgba(239,68,68,0.2)',
                color: '#f87171',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
              }}
              data-testid="btn-stop-record"
            >
              <Square size={10} />
              Stop
            </button>
          ) : (
            <button
              onClick={() => onStartRecord(recipe)}
              style={{
                ...BTN,
                flex: 1,
                border: '1px solid #a78bfa',
                background: 'rgba(139,92,246,0.25)',
                color: '#c4b5fd',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
              }}
              data-testid="btn-start-record"
            >
              <Video size={10} />
              {readyVideo ? 'Record Again' : `Record ${recipe.duration}s · ${totalFrames} frames`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
