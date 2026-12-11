import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { useState } from "react";
import { Home, Download, Square, Video, ChevronDown, ChevronRight } from "lucide-react";
import type { RibbonSettings } from "@/lib/conway-way/drawing/types";

export interface RailroadControls {
  on: boolean;
  setOn: (on: boolean) => void;
  ribbon: RibbonSettings;
  setRibbon: (patch: Partial<RibbonSettings>) => void;
  lineWidth: number;
  setLineWidth: (w: number) => void;
  status: string;
  refining: boolean;
}

function RailSlider({ name, value, min, max, step, onChange, id }: {
  name: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; id: string;
}) {
  return (
    <label className="grid gap-0.5 text-[11px] text-gray-300">
      <span>{name}: <b className="text-amber-200">{value}</b></span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))} className="w-full" data-testid={`slider-rail-${id}`} />
    </label>
  );
}

export interface SimplifyControls {
  tolerance: number;
  setTolerance: (v: number) => void;
  vectorPenEnabled: boolean;
  setVectorPenEnabled: (enabled: boolean) => void;
  editDots?: boolean;
  setEditDots?: (enabled: boolean) => void;
  openWorkbench: () => void;
}

export interface ExportPanelProps {
  simplify?: SimplifyControls;
  TORUS_SIZE: number;
  TORUS_HEIGHT?: number;
  frameFormat?: 'square' | 'hdtv';
  onFrameFormat?: (format: 'square' | 'hdtv') => void;
  exportMultiplier: number;
  setExportMultiplier: React.Dispatch<React.SetStateAction<number>>;
  exportTexture: () => void;
  /** Quick save: JPEG at 0.95 quality of the current frame. */
  exportJpeg95?: () => void;
  railroad?: RailroadControls;
  pendingShareFile: File | null;
  exportShareStatus: string;
  retryExportShare: () => void;
  isRecording: boolean;
  startVideoRecording: () => void;
  stopVideoRecording: () => void;
  recordingTime: number;
}

export function ExportPanel(p: ExportPanelProps) {
  const {
    TORUS_SIZE,
    TORUS_HEIGHT = TORUS_SIZE,
    exportMultiplier, setExportMultiplier,
    exportTexture, railroad,
    pendingShareFile, exportShareStatus, retryExportShare,
    isRecording, startVideoRecording, stopVideoRecording,
    recordingTime,
  } = p;

  const [railOpen, setRailOpen] = useState(false);
  const rb = railroad?.ribbon;

  return (
    <>
      {/* Quick bar: always first in the panel, visible without scrolling. */}
      <div className="flex gap-2 mb-3 flex-wrap items-stretch" data-testid="export-quick-bar">
        {railroad && (
          <div role="radiogroup" aria-label="View" className="flex rounded-md border border-gray-600 overflow-hidden">
            {([false, true] as const).map(on => (
              <button key={String(on)} type="button" role="radio" aria-checked={railroad.on === on}
                onClick={() => railroad.setOn(on)}
                className={`h-10 px-3 text-xs font-semibold transition-colors touch-manipulation ${railroad.on === on
                  ? 'bg-amber-300 text-gray-900' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}
                data-testid={on ? 'button-view-railroad' : 'button-view-original'}>
                {on ? 'Railroad' : 'Original'}
              </button>
            ))}
          </div>
        )}
        {railroad?.on && (
          <p className="basis-full text-[10px] leading-tight text-amber-200" data-testid="text-railroad-note">
            Railroad view uses recorded paths. Raster-only effects remain in Original view; your painting is unchanged.
            {' '}Saves export the rails.{railroad.refining ? ' Refining...' : ''}{railroad.status ? ` ${railroad.status}` : ''}
          </p>
        )}
        {railroad && rb && (
          <div className="basis-full">
            <button type="button" onClick={() => setRailOpen(v => !v)} aria-expanded={railOpen}
              className="flex items-center gap-1 text-[11px] text-gray-300 hover:text-white min-h-8"
              data-testid="button-toggle-rail-settings">
              {railOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />} Rail settings
            </button>
            {railOpen && (
              <div className="grid gap-2 mt-1 p-2 rounded border border-gray-700" data-testid="panel-rail-settings">
                <RailSlider id="line-width" name="Rail line width" value={railroad.lineWidth} min={0.5} max={12} step={0.5} onChange={railroad.setLineWidth} />
                <label className="grid gap-0.5 text-[11px] text-gray-300">Width mode
                  <select value={rb.widthMode} onChange={e => railroad.setRibbon({ widthMode: e.target.value as RibbonSettings['widthMode'] })}
                    className="bg-gray-800 border border-gray-600 rounded px-1 py-1 text-xs text-white" data-testid="select-rail-width-mode">
                    <option value="constant">Constant</option><option value="velocity">Velocity</option><option value="curvature">Curvature</option>
                  </select></label>
                <RailSlider id="gauge" name="Track width" value={rb.width} min={1} max={120} step={1} onChange={v => railroad.setRibbon({ width: v })} />
                {rb.widthMode !== 'constant' && <>
                  <RailSlider id="min-width" name="Minimum width" value={rb.minWidth} min={0} max={120} step={1} onChange={v => railroad.setRibbon({ minWidth: v })} />
                  <RailSlider id="max-width" name="Maximum width" value={rb.maxWidth} min={1} max={200} step={1} onChange={v => railroad.setRibbon({ maxWidth: v })} />
                  <RailSlider id="smoothing" name="Ribbon geometry smoothing" value={rb.smoothing} min={0} max={1} step={0.05} onChange={v => railroad.setRibbon({ smoothing: v })} />
                  <label className="text-[11px] text-gray-300 flex items-center gap-1">
                    <input type="checkbox" checked={rb.reverse} onChange={e => railroad.setRibbon({ reverse: e.target.checked })} data-testid="checkbox-rail-reverse" /> Reverse response
                  </label>
                </>}
                <label className="grid gap-0.5 text-[11px] text-gray-300">Tie spacing
                  <select value={rb.spacingMode} onChange={e => railroad.setRibbon({ spacingMode: e.target.value as RibbonSettings['spacingMode'] })}
                    className="bg-gray-800 border border-gray-600 rounded px-1 py-1 text-xs text-white" data-testid="select-rail-spacing-mode">
                    <option value="regular">Regular</option><option value="golden">Golden ratio</option>
                  </select></label>
                <RailSlider id="spacing" name={rb.spacingMode === 'golden' ? 'Golden scale' : 'Spacing'} value={rb.spacing} min={2} max={300} step={1} onChange={v => railroad.setRibbon({ spacing: v })} />
                {rb.spacingMode === 'golden' && <>
                  <RailSlider id="spread" name="Golden spread" value={rb.goldenSpread} min={0} max={5} step={1} onChange={v => railroad.setRibbon({ goldenSpread: v })} />
                  <RailSlider id="seed" name="Seed" value={rb.seed} min={1} max={99999} step={1} onChange={v => railroad.setRibbon({ seed: v })} />
                </>}
                <RailSlider id="min-gap" name="Minimum gap" value={rb.minGap} min={1} max={300} step={1} onChange={v => railroad.setRibbon({ minGap: v })} />
                <RailSlider id="max-gap" name="Maximum gap" value={rb.maxGap} min={2} max={600} step={1} onChange={v => railroad.setRibbon({ maxGap: v })} />
                <p className="text-[10px] text-gray-400">These rail and ribbon-geometry controls affect Railroad display/export only. Ribbon geometry smoothing is separate from pointer-path smoothing.</p>
              </div>
            )}
          </div>
        )}
        {p.simplify && (
          <div className="basis-full grid gap-2 p-2 rounded border border-[#7a664c]" data-testid="panel-host-simplify">
            <button type="button" aria-pressed={p.simplify.vectorPenEnabled}
              onClick={() => p.simplify?.setVectorPenEnabled(!p.simplify.vectorPenEnabled)}
              className={`w-full min-h-9 rounded border px-2 text-xs font-semibold ${
                p.simplify.vectorPenEnabled
                  ? 'border-amber-300 bg-amber-300 text-gray-900'
                  : 'border-gray-600 bg-gray-800 text-gray-200'
              }`}
              data-testid="button-conway-vector-pen">
              Conway vector pen: {p.simplify.vectorPenEnabled ? 'On' : 'Off'}
            </button>
            {p.simplify.vectorPenEnabled && p.simplify.setEditDots && (
              <button type="button" aria-pressed={!!p.simplify.editDots}
                onClick={() => p.simplify?.setEditDots?.(!p.simplify.editDots)}
                className={`w-full min-h-9 rounded border px-2 text-xs font-semibold ${
                  p.simplify.editDots
                    ? 'border-pink-300 bg-pink-300 text-gray-900'
                    : 'border-gray-600 bg-gray-800 text-gray-200'
                }`}
                data-testid="button-edit-dots">
                Edit dots: {p.simplify.editDots ? 'On (drawing paused)' : 'Off'}
              </button>
            )}
            <span className="text-[10px] text-[#c9bca6]">
              When on, new strokes are kept as vector lines shown with dots over the drawing. Edit dots lets you drag a dot; drop a line end on its other end to close it. When off, normal Chaotic Pendulums drawing with no dots.
            </span>
          </div>
        )}
        <p className="basis-full text-[10px] leading-tight text-gray-400" data-testid="text-frame-size">
          Frame {TORUS_SIZE} x {TORUS_HEIGHT}px. Square / HDTV and JPEG 95% are in the toolbar above the frame.
        </p>
      </div>
              <div className="flex gap-2 mb-4 flex-wrap items-center">
                <Link href="/">
                  <Button size="sm" variant="outline" className="text-xs" data-testid="button-home">
                    <Home className="w-4 h-4 mr-1" /> Home
                  </Button>
                </Link>
                <Button size="sm" variant="outline" className="text-xs" onClick={exportTexture} data-testid="button-export">
                  <Download className="w-4 h-4 mr-1" /> Export
                </Button>
                {isRecording ? (
                  <Button 
                    size="sm" 
                    variant="destructive" 
                    className="text-xs animate-pulse" 
                    onClick={stopVideoRecording}
                    data-testid="button-stop-recording"
                  >
                    <Square className="w-4 h-4 mr-1" /> Stop ({recordingTime}s)
                  </Button>
                ) : (
                  <Button 
                    size="sm" 
                    variant="outline" 
                    className="text-xs" 
                    onClick={startVideoRecording}
                    data-testid="button-start-recording"
                  >
                    <Video className="w-4 h-4 mr-1" /> Record
                  </Button>
                )}
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">Quality:</span>
                  <select
                    value={exportMultiplier}
                    onChange={(e) => setExportMultiplier(parseInt(e.target.value))}
                    className="bg-gray-800 border border-gray-600 rounded px-1 py-0.5 text-xs text-white"
                    data-testid="select-export-quality"
                  >
                    <option value="1">1x ({TORUS_SIZE} x {TORUS_HEIGHT}px)</option>
                    <option value="2">2x ({TORUS_SIZE * 2} x {TORUS_HEIGHT * 2}px)</option>
                    <option value="3">3x ({TORUS_SIZE * 3} x {TORUS_HEIGHT * 3}px)</option>
                    <option value="4">4x ({TORUS_SIZE * 4} x {TORUS_HEIGHT * 4}px)</option>
                  </select>
                </div>
                <p className="basis-full text-[10px] leading-tight text-gray-400" data-testid="export-share-guidance">
                  On iPad, the share sheet opens; choose Save Image to add it to Photos.
                </p>
                {exportShareStatus && (
                  <p className="basis-full text-xs text-amber-200" role="status" data-testid="export-share-status">
                    {exportShareStatus}
                  </p>
                )}
                {pendingShareFile && (
                  <Button size="sm" variant="outline" className="basis-full text-xs"
                    onClick={retryExportShare} data-testid="button-retry-export-share">
                    Retry Share to Camera Roll
                  </Button>
                )}
              </div>
    </>
  );
}
