import { useRef, useState } from 'react';
import { DEFAULT_BIOMORPHIC_CONFIG, type BiomorphicConfig } from './biomorphicWarp';
import './biomorphic-pedalboard.css';

type PedalKey = keyof BiomorphicConfig;
type Slider = readonly [key: string, label: string, min: number, max: number, step: number];
interface Pedal {
  key: PedalKey;
  label: string;
  sliders: readonly Slider[];
  modes?: readonly (readonly [value: string, label: string])[];
  modeField?: 'mode' | 'axis';
}

const PEDALS: readonly Pedal[] = [
  { key: 'funkWarp', label: '★ Funk Warp',
    modes: [['standard', 'Standard'], ['recursive', 'Recursive'], ['branching', 'Branching']],
    sliders: [
      ['amount', 'Funk Amount', 0, 1.5, 0.01], ['waveScale', 'Wave Scale', 0.5, 6, 0.05],
      ['fullness', 'Fullness', -0.85, 0.65, 0.01],
      ['stretchX', 'Stretch X', 0.4, 2.2, 0.01], ['stretchY', 'Stretch Y', 0.4, 2.2, 0.01],
      ['stretchZ', 'Stretch Z', 0.4, 2.2, 0.01],
    ] },
  { key: 'angelSymmetry', label: 'Angel Symmetry',
    modes: [['mirrorX', 'Mirror X'], ['mirrorXY', 'Mirror XY'], ['mirrorXYZ', 'Mirror XYZ'], ['kaleidoscope', 'Kaleidoscope']],
    sliders: [['foldOffset', 'Fold Offset', -0.6, 0.6, 0.01]] },
  { key: 'twistSag', label: 'Twist & Sag', sliders: [['twist', 'Twist', -4, 4, 0.05], ['sag', 'Sag', -0.8, 0.8, 0.01]] },
  { key: 'nautilusCoil', label: 'Nautilus Coil', sliders: [['tightness', 'Tightness', 0, 2.5, 0.01], ['taper', 'Taper', 0, 0.6, 0.01]] },
  { key: 'bioMagnetic', label: 'Bio-Magnetic', sliders: [['strength', 'Pull Strength', 0, 0.6, 0.01], ['scale', 'Tendril Scale', 1, 5, 0.05]] },
  { key: 'helicalFluting', label: 'Helical Fluting', sliders: [['ribCount', 'Rib Count', 3, 20, 1], ['grooveDepth', 'Groove Depth', 0, 0.22, 0.01], ['spiralTwist', 'Spiral Twist', -4, 4, 0.05]] },
  { key: 'cymaticHarmonics', label: 'Cymatic Harmonics', sliders: [['harmonicMode', 'Harmonic Mode', 1, 8, 1], ['amplitude', 'Amplitude', 0, 0.25, 0.01]] },
  { key: 'strataTerraces', label: 'Strata / Terraces', sliders: [['stepCount', 'Step Count', 3, 24, 1], ['crispness', 'Crispness', 0, 1, 0.01]] },
  { key: 'onionShells', label: 'Onion Shells', sliders: [['thickness', 'Thickness', 0.03, 0.22, 0.01], ['layers', 'Layers', 1, 4, 1]] },
  { key: 'gyroidLattice', label: 'Gyroid Lattice', sliders: [['scale', 'Tunnel Scale', 2, 12, 0.1], ['thickness', 'Wall Thickness', 0.05, 0.55, 0.01]] },
  { key: 'cathedralSponge', label: 'Cathedral Sponge', sliders: [['depth', 'Detail Depth', 1, 3, 1], ['corridorWidth', 'Corridor Width', 0.15, 0.65, 0.01]] },
  { key: 'stalactiteDrip', label: 'Stalactite Drip', sliders: [['length', 'Drip Length', 0, 0.8, 0.01], ['density', 'Bead Density', 2, 10, 0.1]] },
  { key: 'tectonicShatter', label: 'Tectonic Shatter', sliders: [['scale', 'Fragment Scale', 1.5, 7, 0.1], ['crackWidth', 'Crack Width', 0.01, 0.14, 0.01]] },
  { key: 'bubbleFoam', label: 'Bubble Foam', sliders: [['poreSize', 'Pore Size', 0.08, 0.42, 0.01], ['density', 'Foam Density', 2, 8, 0.1]] },
  { key: 'dropletCloud', label: 'Droplet Cloud', sliders: [['dropletSize', 'Droplet Size', 0.05, 0.32, 0.01], ['spacing', 'Spacing', 0.18, 0.65, 0.01], ['jitter', 'Jitter', 0, 0.8, 0.01]] },
  { key: 'crystalCleave', label: 'Crystal Cleave', sliders: [['strength', 'Strength', 0, 1, 0.01], ['facetCount', 'Facet Count', 6, 24, 2]] },
  { key: 'portalPunch', label: 'Portal Punch', modeField: 'axis',
    modes: [['z', 'Z'], ['x', 'X'], ['y', 'Y'], ['all', 'All 3']],
    sliders: [['radius', 'Hole Radius', 0.1, 0.65, 0.01]] },
];

interface Props {
  config: BiomorphicConfig;
  onChange: (config: BiomorphicConfig) => void;
  onScrubbingChange: (scrubbing: boolean) => void;
}

export default function BiomorphicPedalboard({ config, onChange, onScrubbingChange }: Props) {
  const [expanded, setExpanded] = useState(true);
  const pointerActive = useRef(false);
  const update = (key: PedalKey, field: string, value: number | boolean | string) => {
    onChange({ ...config, [key]: { ...config[key], [field]: value } });
  };
  const endScrub = () => {
    pointerActive.current = false;
    onScrubbingChange(false);
  };
  return (
    <section className="sdfw-section biop" aria-label="Biomorphic Warp (Fuzzy Helper)">
      <div className="biop-header">
        <button type="button" className="biop-heading" aria-expanded={expanded}
          aria-controls="biomorphic-pedals" onClick={() => setExpanded(value => !value)}>
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span> Biomorphic Warp
          <small>Fuzzy Helper · 17 stackable pedals</small>
        </button>
        <button type="button" className="biop-reset" onClick={() => {
          endScrub();
          onChange(structuredClone(DEFAULT_BIOMORPHIC_CONFIG));
        }}>Reset All</button>
      </div>
      <div id="biomorphic-pedals" hidden={!expanded}>
        <div className="biop-grid" role="group" aria-label="Biomorphic pedals">
          {PEDALS.map((pedal, index) => (
            <button type="button" className={`biop-pedal${index === 0 ? ' biop-master' : ''}`}
              key={pedal.key} aria-pressed={config[pedal.key].enabled}
              aria-controls={`biop-drawer-${pedal.key}`}
              data-testid={`pedal-${pedal.key}`}
              onClick={() => update(pedal.key, 'enabled', !config[pedal.key].enabled)}>
              <span className="biop-number">{String(index + 1).padStart(2, '0')}</span>
              {index === 0 && <span className="biop-led" aria-hidden="true" />}
              <span className="biop-name">{pedal.label}</span>
              <span className="biop-switch">{config[pedal.key].enabled ? 'ON' : 'OFF'}</span>
            </button>
          ))}
        </div>
        {PEDALS.map(pedal => {
          if (!config[pedal.key].enabled) return null;
          const settings = config[pedal.key] as unknown as Record<string, number | boolean | string>;
          return (
            <fieldset key={pedal.key} id={`biop-drawer-${pedal.key}`} className="biop-drawer">
              <legend>{pedal.label}</legend>
              {pedal.modes && (
                <label className="biop-mode">
                  {pedal.modeField === 'axis' ? 'Axis' : 'Mode'}
                  <select value={String(settings[pedal.modeField ?? 'mode'])}
                    aria-label={`${pedal.label} ${pedal.modeField ?? 'mode'}`}
                    onChange={event => update(pedal.key, pedal.modeField ?? 'mode', event.currentTarget.value)}>
                    {pedal.modes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              {pedal.sliders.map(([key, label, min, max, step]) => {
                const id = `biop-${pedal.key}-${key}`;
                return (
                  <div className="biop-control" key={key}>
                    <div className="sdfw-row">
                      <label htmlFor={id}>{label}</label>
                      <output htmlFor={id}>{Number(settings[key]).toFixed(step >= 1 ? 0 : 2)}</output>
                    </div>
                    <input id={id} type="range" min={min} max={max} step={step} value={Number(settings[key])}
                      onPointerDown={event => {
                        pointerActive.current = true;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        onScrubbingChange(true);
                      }}
                      onInput={() => { if (pointerActive.current) onScrubbingChange(true); }}
                      onChange={event => update(pedal.key, key, Number(event.currentTarget.value))}
                      onPointerUp={endScrub} onPointerCancel={endScrub} onLostPointerCapture={endScrub}
                      onKeyDown={event => {
                        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) onScrubbingChange(true);
                      }}
                      onKeyUp={endScrub} onBlur={endScrub} />
                  </div>
                );
              })}
              {pedal.key === 'funkWarp' && (
                <div className="biop-seed">
                  <span>Seed <output>{config.funkWarp.seed}</output></span>
                  <button type="button" onClick={() => update('funkWarp', 'seed',
                    (config.funkWarp.seed + 1 + Math.floor(Math.random() * 999_999)) % 1_000_000)}>New Seed</button>
                </div>
              )}
            </fieldset>
          );
        })}
        <p className="biop-hint">Stack pedals to combine effects. Drag for a coarse draft; release for full resolution.</p>
      </div>
    </section>
  );
}
