import type { SurfaceMaterialKind, SurfaceRenderSettings } from './SurfaceRenderer';
import {
  theaterScaleFromSliderValue,
  theaterScaleToSliderValue,
} from './theaterObjectScale';

interface TheaterRoomControlsProps {
  settings: SurfaceRenderSettings;
  hasImage: boolean;
  artworkScaleDisabled?: boolean;
  onChange: <K extends keyof SurfaceRenderSettings>(key: K, value: SurfaceRenderSettings[K]) => void;
}

export default function TheaterRoomControls({
  settings,
  hasImage,
  artworkScaleDisabled = false,
  onChange,
}: TheaterRoomControlsProps) {
  const disabled = !settings.theaterRoomEnabled;
  const range = (
    id: string,
    label: string,
    value: number,
    min: number,
    max: number,
    suffix: string,
    change: (next: number) => void,
    step = 1,
    isDisabled = disabled,
  ) => (
    <label className="ts-room-range" htmlFor={id}>
      <span>{label}<b>{Number.isInteger(value) ? value : value.toFixed(2)}{suffix}</b></span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={isDisabled}
        onChange={event => change(Number(event.currentTarget.value))}
      />
    </label>
  );

  return (
    <details className="ts-room-panel" data-testid="theater-room-controls">
      <summary>Theater room appearance</summary>
      <p className="ts-room-note">
        Five interior walls stay fixed; the transparent front force field stays clear and passes selection through.
        {disabled ? ' Choose Theater to display the room.' : ''}
      </p>
      <label className="ts-room-range" htmlFor="ts-theater-object-scale">
        <span>Single solid size<b>{Math.round(settings.theaterObjectScale)}%</b></span>
        <input
          id="ts-theater-object-scale"
          type="range"
          min="0"
          max="1000"
          step="1"
          value={theaterScaleToSliderValue(settings.theaterObjectScale)}
          disabled={disabled || artworkScaleDisabled}
          aria-label="Single solid size, logarithmic 10 to 5000 percent"
          onChange={event => onChange('theaterObjectScale', theaterScaleFromSliderValue(Number(event.currentTarget.value)))}
        />
      </label>
      <p className="ts-room-note">
        Logarithmic range to 5000% (50×); in a static Polyhedron view, pinch the solid to resize it without changing the camera or brick.
      </p>
      <label className="ts-room-select">
        <span>Wall surface</span>
        <select
          value={settings.theaterWallMaterial}
          disabled={disabled}
          onChange={event => onChange('theaterWallMaterial', event.currentTarget.value as SurfaceMaterialKind)}
        >
          <option value="solid">Solid color</option>
          <option value="checker">Checker texture</option>
          <option value="image" disabled={!hasImage}>Background image projection</option>
        </select>
      </label>
      <label className="ts-room-color">
        <span>Wall color</span>
        <input
          type="color"
          value={settings.theaterWallColor}
          disabled={disabled}
          onChange={event => onChange('theaterWallColor', event.currentTarget.value)}
        />
      </label>
      {settings.theaterWallMaterial === 'image' && (
        <>
          {range(
            'ts-theater-image-repeat',
            'Room image repeat',
            settings.theaterImageRepeat,
            0.25,
            16,
            '×',
            value => onChange('theaterImageRepeat', value),
            0.05,
            disabled || !hasImage,
          )}
          {range(
            'ts-theater-image-scale',
            'Room image scale',
            settings.theaterImageScale,
            0.1,
            4,
            '×',
            value => onChange('theaterImageScale', value),
            0.01,
            disabled || !hasImage,
          )}
          <p className="ts-room-note">
            These controls repeat and scale the image on every room face; the solid’s own texture settings stay separate.
          </p>
        </>
      )}
      {range(
        'ts-theater-wall-opacity',
        'Wall opacity',
        settings.theaterWallOpacity,
        5,
        100,
        '%',
        value => onChange('theaterWallOpacity', value),
      )}
      {range(
        'ts-theater-forcefield-opacity',
        'Front force-field visibility',
        settings.theaterForcefieldOpacity,
        0,
        20,
        '%',
        value => onChange('theaterForcefieldOpacity', value),
      )}
      <label className="ts-room-color">
        <span>Edge line color</span>
        <input
          type="color"
          value={settings.theaterEdgeColor}
          disabled={disabled}
          onChange={event => onChange('theaterEdgeColor', event.currentTarget.value)}
        />
      </label>
      {range(
        'ts-theater-edge-width',
        'Edge line width',
        settings.theaterEdgeWidth,
        1,
        12,
        ' px',
        value => onChange('theaterEdgeWidth', value),
      )}
      {range(
        'ts-theater-edge-opacity',
        'Edge line opacity',
        settings.theaterEdgeOpacity,
        0,
        100,
        '%',
        value => onChange('theaterEdgeOpacity', value),
      )}
      <style>{`
        .ts-room-panel {
          margin: 10px 0;
          padding: 10px;
          border: 1px solid var(--ts-line, #35434b);
          border-radius: 10px;
          background: var(--ts-panel, #17242b);
          color: var(--ts-ink, #eff5f5);
        }
        .ts-room-panel summary {
          cursor: pointer;
          font-weight: 700;
          font-size: 13px;
        }
        .ts-room-note {
          margin: 8px 0;
          color: var(--ts-muted, #a9b7bc);
          font-size: 11px;
          line-height: 1.35;
        }
        .ts-room-select, .ts-room-color, .ts-room-range {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin: 8px 0;
          font-size: 12px;
        }
        .ts-room-select select {
          max-width: 150px;
          min-width: 0;
        }
        .ts-room-color input {
          width: 38px;
          height: 28px;
          padding: 2px;
          border: 1px solid var(--ts-line, #35434b);
          border-radius: 6px;
          background: transparent;
        }
        .ts-room-range {
          display: block;
        }
        .ts-room-range span {
          display: flex;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 3px;
        }
        .ts-room-range b {
          font-variant-numeric: tabular-nums;
          font-weight: 600;
        }
        .ts-room-range input {
          display: block;
          width: 100%;
          margin: 0;
          accent-color: var(--ts-accent, #60d9cb);
        }
      `}</style>
    </details>
  );
}
