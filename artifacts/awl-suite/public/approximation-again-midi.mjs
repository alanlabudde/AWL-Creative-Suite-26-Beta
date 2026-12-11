/*
 * Approximation Again vertex sequencer.
 * This file intentionally has no dependency on the host application's lexical
 * scope.  The small approximationAgainMidiHost adapter is its only geometry
 * and camera integration point.
 */

export const MIDI_LOW = 21;
export const MIDI_HIGH = 108;
export const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_CLASSES = new Set([1, 3, 6, 8, 10]);

export const OCTAVE_BANDS = [
    { index: 0, label: 'A0–B0' },
    ...Array.from({ length: 7 }, (_, i) => ({
        index: i + 1,
        label: `C${i + 1}–B${i + 1}`,
    })),
    { index: 8, label: 'C8' },
];

export const OCTAVE_ANCHORS = [
    { label: 'A0', note: 21 },
    ...Array.from({ length: 7 }, (_, i) => ({
        label: `C${i + 1}`,
        note: (i + 2) * 12,
    })),
];

export const TIMBRE_OPTIONS = [
    { value: 'sine', label: 'Sine wave', midiProgram: 88 },
    { value: 'flute', label: 'Flute', midiProgram: 73 },
    { value: 'clarinet', label: 'Clarinet (square wave)', midiProgram: 71 },
    { value: 'brass', label: 'Brass (sawtooth)', midiProgram: 56 },
    { value: 'piano', label: 'Piano', midiProgram: 0 },
    { value: 'acoustic-bass', label: 'Acoustic bass', midiProgram: 32 },
    { value: 'mute', label: 'Mute', midiProgram: null },
];

export function octaveBandForNote(note) {
    const pitch = Math.max(MIDI_LOW, Math.min(MIDI_HIGH, Math.round(Number(note) || MIDI_LOW)));
    if (pitch <= 23) return 0;
    if (pitch >= MIDI_HIGH) return 8;
    return Math.floor(pitch / 12) - 1;
}

export function midiProgramForTimbre(timbre) {
    const option = TIMBRE_OPTIONS.find(item => item.value === timbre);
    return option ? option.midiProgram : 88;
}

export function getPitchWindow(spanValue = 8, anchorIndex = 4) {
    const span = Math.max(1, Math.min(8, Math.round(Number(spanValue) || 1)));
    const anchor = OCTAVE_ANCHORS[Math.max(0, Math.min(
        OCTAVE_ANCHORS.length - 1, Math.round(Number(anchorIndex) || 0),
    ))].note;
    if (span === 8) return { low: MIDI_LOW, high: MIDI_HIGH, anchor, span };

    const noteCount = span * 12;
    const centeredLow = Math.round(anchor + 5.5 - noteCount / 2);
    const low = Math.max(MIDI_LOW, Math.min(MIDI_HIGH - noteCount + 1, centeredLow));
    const high = low + noteCount - 1;
    return { low, high, anchor, span };
}

export function pitchAtPosition(position, length, vertical, pitchWindow) {
    const t = Math.max(0, Math.min(1, Number(position) / Math.max(1, Number(length))));
    const noteCount = pitchWindow.high - pitchWindow.low + 1;
    return vertical
        ? pitchWindow.low + t * noteCount - 0.5
        : pitchWindow.low + (1 - t) * noteCount - 0.5;
}

export function stableVertexHash(vertex) {
    // IDs in the host graph are regenerated after a rebuild; world coordinates
    // are the stable identity used by the density stage.
    const text = `${Number(vertex?.bx || 0).toFixed(7)}:${Number(vertex?.by || 0).toFixed(7)}`;
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
}

export function selectVertices(vertices = [], fraction = 1) {
    const list = Array.isArray(vertices) ? vertices.filter(v =>
        Number.isFinite(v?.bx) && Number.isFinite(v?.by)) : [];
    const cap = Math.max(0, Math.min(1, Number(fraction) || 0));
    const count = Math.min(list.length, Math.max(cap > 0 ? 1 : 0, Math.round(list.length * cap)));
    return list.slice().sort((a, b) => stableVertexHash(a) - stableVertexHash(b)).slice(0, count);
}

export async function generateGridVertices(config = {}) {
    const families = Array.isArray(config.families) ? config.families : [];
    const layers = Array.isArray(config.layers) ? config.layers : [];
    const bounds = config.bounds || {};
    const left = Number(bounds.left), right = Number(bounds.right);
    const bottom = Number(bounds.bottom), top = Number(bounds.top);
    if (![left, right, bottom, top].every(Number.isFinite)) return [];

    const tau = Math.PI * 2;
    const basePhase = Number(config.phase) || 0;
    const alpha = Number(config.alpha) || 0;
    const corners = [[left, bottom], [left, top], [right, bottom], [right, top]];
    const lines = [];
    layers.forEach(layer => {
        const frequency = Number(layer?.frequency);
        if (!Number.isFinite(frequency) || frequency <= 0) return;
        families.forEach((family, directionIndex) => {
            const angle = Number(family?.angle);
            if (!Number.isFinite(angle)) return;
            const ax = Math.cos(angle), ay = Math.sin(angle);
            const phase = basePhase + (Number(family.phaseIndex) || 0) * alpha +
                (Number(layer.betaPhase) || 0);
            const projections = corners.map(([x, y]) => x * ax + y * ay);
            const nMin = Math.ceil((Math.min(...projections) * frequency + phase) / tau - 1);
            const nMax = Math.floor((Math.max(...projections) * frequency + phase) / tau + 1);
            for (let n = nMin; n <= nMax; n++) {
                lines.push({
                    id: `${layer.layer}:${directionIndex}:${n}`,
                    layer: Number(layer.layer) || 0,
                    ax,
                    ay,
                    family: Math.round(((angle % Math.PI) + Math.PI) % Math.PI * 1e6),
                    offset: (n * tau - phase) / frequency,
                });
            }
        });
    });

    const vertices = new Map();
    let pairCount = 0;
    for (let i = 0; i < lines.length; i++) {
        const a = lines[i];
        for (let j = i + 1; j < lines.length; j++) {
            const b = lines[j];
            const det = a.ax * b.ay - a.ay * b.ax;
            if (Math.abs(det) < 1e-6) continue;
            const bx = (a.offset * b.ay - a.ay * b.offset) / det;
            const by = (a.ax * b.offset - a.offset * b.ax) / det;
            if (bx < left - 0.01 || bx > right + 0.01 ||
                by < bottom - 0.01 || by > top + 0.01) continue;

            const xKey = Math.round(bx * 1e6), yKey = Math.round(by * 1e6);
            const key = `${xKey}:${yKey}`;
            let vertex = vertices.get(key);
            if (!vertex) {
                vertex = { id: key, bx, by, layers: new Set(), lineKeys: new Set() };
                vertices.set(key, vertex);
            }
            vertex.layers.add(a.layer);
            vertex.layers.add(b.layer);
            vertex.lineKeys.add(a.id);
            vertex.lineKeys.add(b.id);

            if ((++pairCount & 0x3ffff) === 0) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
        }
    }
    return Array.from(vertices.values(), vertex => ({
        id: vertex.id,
        bx: vertex.bx,
        by: vertex.by,
        layers: Array.from(vertex.layers).sort((a, b) => a - b),
        lineKeys: Array.from(vertex.lineKeys).sort(),
    })).sort((a, b) => a.bx === b.bx ? a.by - b.by : a.bx - b.bx);
}

export function nearestAllowedPitch(pitch, allowed = PITCH_CLASSES, minPitch = MIDI_LOW, maxPitch = MIDI_HIGH) {
    const set = new Set((allowed || []).map(value => {
        if (typeof value === 'string') {
            const named = PITCH_CLASSES.indexOf(value.trim().toUpperCase());
            return named >= 0 ? named : Number(value);
        }
        return Number(value);
    }).filter(Number.isInteger));
    const low = Math.max(MIDI_LOW, Math.min(MIDI_HIGH, Math.round(Number(minPitch) || MIDI_LOW)));
    const high = Math.max(low, Math.min(MIDI_HIGH, Math.round(Number(maxPitch) || MIDI_HIGH)));
    if (!set.size) return Math.max(low, Math.min(high, Math.round(pitch)));
    const p = Math.max(low, Math.min(high, Math.round(pitch)));
    let best = p;
    let distance = Infinity;
    for (let n = low; n <= high; n++) {
        if (set.has(n % 12)) {
            const d = Math.abs(n - p);
            if (d < distance || (d === distance && n < best)) { best = n; distance = d; }
        }
    }
    return best;
}

export function crossingTest(previous, current, line, direction = 'left') {
    if (!previous || !current || !Number.isFinite(line)) return false;
    const axis = direction === 'up' || direction === 'down' ? 'y' : 'x';
    const a = Number(previous[axis]), b = Number(current[axis]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return false;
    return direction === 'left' || direction === 'up'
        ? a > line && b <= line
        : a < line && b >= line;
}

function writeVlq(value) {
    let n = Math.max(0, Math.floor(value));
    const bytes = [n & 0x7f];
    while (n >>= 7) bytes.unshift((n & 0x7f) | 0x80);
    return bytes;
}

function bytes(...parts) {
    const out = [];
    parts.flat(Infinity).forEach(v => out.push(v & 255));
    return out;
}

export function normalizeBpm(bpm) {
    const value = Number(bpm);
    return Number.isFinite(value) && value > 0 ? Math.min(999, value) : 120;
}

export function processEventRules(event, eventRules = []) {
    return (Array.isArray(eventRules) ? eventRules : []).reduce((current, rule) => {
        if (typeof rule !== 'function' || current == null) return current;
        return rule(current);
    }, event);
}

export function encodeMidiFile(events = [], bpm = 120, ppq = 960) {
    const tempoBpm = normalizeBpm(bpm);
    const division = Math.max(1, Math.min(32767, Math.round(Number(ppq) || 960)));
    const sorted = events.filter(event => event && (event.type === 'on' || event.type === 'off'))
        .filter(event => event.timbre !== 'mute')
        .map((event, index) => ({ event, index })).sort((a, b) => {
        const time = (Number(a.event.time) || 0) - (Number(b.event.time) || 0);
        if (time) return time;
        const offOrder = (a.event.type === 'off' ? 0 : 1) - (b.event.type === 'off' ? 0 : 1);
        return offOrder || a.index - b.index;
    }).map(item => item.event);
    const midiEvents = [];
    const activePrograms = new Map();
    sorted.forEach(event => {
        const note = Math.max(MIDI_LOW, Math.min(MIDI_HIGH, Math.round(Number(event.note) || MIDI_LOW)));
        const channel = octaveBandForNote(note);
        if (event.type === 'on') {
            const program = midiProgramForTimbre(event.timbre || 'sine');
            if (activePrograms.get(channel) !== program) {
                midiEvents.push({ type: 'program', time: event.time, channel, program });
                activePrograms.set(channel, program);
            }
        }
        midiEvents.push({ ...event, note, channel });
    });
    const track = [];
    let lastTick = 0;
    const tickFor = ms => Math.max(0, Math.round((Number(ms) || 0) * tempoBpm * division / 60000));
    const micros = Math.max(1, Math.round(60000000 / tempoBpm));
    track.push(0, 0xff, 0x51, 3, (micros >>> 16) & 255, (micros >>> 8) & 255, micros & 255);
    midiEvents.forEach(event => {
        const tick = tickFor(event.time);
        const delta = Math.max(0, tick - lastTick);
        lastTick = tick;
        const velocity = Math.max(0, Math.min(127, Math.round(event.velocity ?? 86)));
        if (event.type === 'program') {
            track.push(...writeVlq(delta), 0xc0 | event.channel, event.program);
        } else {
            track.push(...writeVlq(delta), (event.type === 'off' ? 0x80 : 0x90) | event.channel,
                event.note, velocity);
        }
    });
    track.push(0, 0xff, 0x2f, 0);
    // MThd + length 6 + format 0 + one track + division (14 bytes total).
    const header = bytes([0x4d, 0x54, 0x68, 0x64], [0, 0, 0, 6],
        [0, 0], [0, 1], [(division >> 8) & 255, division & 255]);
    const length = track.length;
    return new Uint8Array([...header, 0x4d, 0x54, 0x72, 0x6b,
        (length >>> 24) & 255, (length >>> 16) & 255, (length >>> 8) & 255, length & 255, ...track]);
}

const css = `
#approx-midi-panel{position:fixed;z-index:12000;right:12px;top:12px;width:min(390px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;background:rgba(7,12,20,.97);border:1px solid #22d3ee;border-radius:9px;color:#dbeafe;padding:11px;box-shadow:0 0 28px #0891b244;font:12px/1.25 ui-monospace,SFMono-Regular,monospace}
#approx-midi-panel[hidden]{display:none}#approx-midi-panel h2{font-size:14px;color:#67e8f9;margin:0 0 7px}#approx-midi-panel .am-row{display:flex;gap:7px;align-items:center;margin:6px 0}#approx-midi-panel label{color:#a5b4fc;flex:1}#approx-midi-panel select,#approx-midi-panel button{background:#111c2c;border:1px solid #334155;border-radius:4px;color:#e0f2fe;padding:6px;font:inherit}#approx-midi-panel button{cursor:pointer;color:#67e8f9}#approx-midi-panel button:hover{border-color:#22d3ee}#approx-midi-panel .am-buttons{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:8px}#approx-midi-panel .am-status{color:#94a3b8;min-height:16px;margin-top:7px}.am-pitches{display:grid;grid-template-columns:repeat(6,1fr);gap:3px}.am-pitches label{display:flex;align-items:center;gap:2px;border:1px solid #26364a;border-radius:3px;padding:3px;font-size:10px}.am-pitches input{accent-color:#22d3ee}.am-help{color:#64748b;font-size:10px}#approx-midi-panel .am-row input[type=range]{min-width:86px;flex:1;accent-color:#22d3ee}#approx-midi-panel output{color:#67e8f9;font-size:10px}#approx-midi-panel .am-octaves{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 7px;margin:5px 0 8px}#approx-midi-panel .am-octave{display:flex;align-items:center;gap:4px;min-width:0}#approx-midi-panel .am-octave label{font-size:10px;flex:0 0 53px;color:#a5b4fc}#approx-midi-panel .am-octave select{min-width:0;flex:1;padding:4px}
`;

function init() {
    if (document.getElementById('approx-midi-panel')) return;
    const button = document.getElementById('approxMidiOpenButton');
    const host = window.approximationAgainMidiHost;
    if (!button || !host) return;
    const gl = document.getElementById('glCanvas');
    if (!gl) return;
    const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
    const panel = document.createElement('section');
    panel.id = 'approx-midi-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Vertex MIDI sequencer');
    panel.innerHTML = `<h2>VERTEX → MIDI <button data-action="close" style="float:right;padding:3px 7px">×</button></h2>
      <div class="am-help">Each unique grid intersection is an individual note source. Overlapping crossings sound together.</div>
      <div class="am-row"><label>Allowed pitch classes</label></div><div class="am-pitches"></div>
      <div class="am-row"><label>Pitch span <output data-out="pitch-span">Full range</output></label><input data-input="pitch-span" type="range" min="1" max="8" step="1" value="8" aria-label="Pitch span"></div>
      <div class="am-row"><label>Basis octave <output data-out="pitch-anchor">C4</output></label><input data-input="pitch-anchor" type="range" min="0" max="7" step="1" value="4" aria-label="Basis octave"></div>
      <div class="am-help">Visible notes: <output data-out="pitch-notes">A0–C8</output>. The chosen octave is highlighted.</div>
      <div class="am-row"><label>Sound by octave</label></div><div class="am-octaves" data-timbres></div>
      <div class="am-help">MIDI uses General MIDI patches; sine maps to New Age. Playback sound varies by instrument app.</div>
      <div class="am-row"><label>Active vertex density <output data-out="density">100%</output></label><input data-input="density" type="range" min="1" max="100" value="100"></div>
      <div class="am-row"><label>Sweep direction</label><select data-input="direction"><option value="left">Lattice left</option><option value="right">Lattice right</option><option value="up">Lattice up</option><option value="down">Lattice down</option></select></div>
      <div class="am-row"><label>Pan speed <output data-out="speed">0.18</output></label><input data-input="speed" type="range" min=".02" max=".8" step=".01" value=".18"></div>
      <div class="am-row"><label>Rotation <select data-input="rotation"><option value="0">Off</option><option value="-1">Left</option><option value="1">Right</option></select></label><input data-input="rotationRate" type="range" min=".02" max=".8" step=".01" value=".12"></div>
      <div class="am-row"><label>Zoom <select data-input="zoom"><option value="0">Off</option><option value="-1">Out</option><option value="1">In</option></select></label><input data-input="zoomRate" type="range" min=".02" max=".5" step=".01" value=".08"></div>
      <div class="am-buttons"><button data-action="preview">Start preview</button><button data-action="record">Record</button><button data-action="stop">Stop</button><button data-action="export">Export MIDI</button></div>
      <div class="am-status" data-status>Ready. Select a transport mode.</div>`;
    document.body.appendChild(panel);
    const overlay = document.createElement('canvas');
    overlay.id = 'approx-midi-overlay'; Object.assign(overlay.style, { position:'fixed', inset:'0', width:'100%', height:'100%', pointerEvents:'none', zIndex:'11000' });
    overlay.style.display = 'none';
    document.body.appendChild(overlay);
    const ctx = overlay.getContext('2d');
    const state = { running:false, recording:false, raf:0, vertices:[], projected:new Map(), previous:new Map(), active:new Map(), notes:[], start:0, lastRefresh:0, camera:null, audio:null, refreshing:false, overlayWidth:0, overlayHeight:0,
        geometrySource: { getVertices: () => generateGridVertices(host.getGeometryConfig()) },
        eventRules: [event => event] };
    const input = key => panel.querySelector(`[data-input="${key}"]`);
    const output = key => panel.querySelector(`[data-out="${key}"]`);
    const status = text => { panel.querySelector('[data-status]').textContent = text; };
    function selectedPitchWindow() {
        return getPitchWindow(+input('pitch-span').value, +input('pitch-anchor').value);
    }
    function updatePitchLabels() {
        const span = +input('pitch-span').value;
        output('pitch-span').value = span === 8 ? 'Full A0–C8' : `${span} octave${span === 1 ? '' : 's'}`;
        output('pitch-anchor').value = OCTAVE_ANCHORS[+input('pitch-anchor').value].label;
        const pitchWindow = selectedPitchWindow();
        output('pitch-notes').value = `${noteName(pitchWindow.low)}–${noteName(pitchWindow.high)}`;
        input('pitch-span').setAttribute('aria-valuetext', output('pitch-span').value);
        input('pitch-anchor').setAttribute('aria-valuetext', output('pitch-anchor').value);
    }
    const classes = panel.querySelector('.am-pitches');
    PITCH_CLASSES.forEach((name, pc) => {
        const label = document.createElement('label'); label.innerHTML = `<input type="checkbox" value="${pc}" checked>${name}`; classes.appendChild(label);
    });
    const octaveControls = panel.querySelector('[data-timbres]');
    OCTAVE_BANDS.forEach(band => {
        const row = document.createElement('div'); row.className = 'am-octave';
        const label = document.createElement('label');
        label.htmlFor = `approx-midi-timbre-${band.index}`; label.textContent = band.label;
        const select = document.createElement('select');
        select.id = label.htmlFor; select.dataset.timbreBand = String(band.index);
        select.setAttribute('aria-label', `${band.label} timbre`);
        TIMBRE_OPTIONS.forEach(timbre => {
            const option = document.createElement('option');
            option.value = timbre.value; option.textContent = timbre.label; select.appendChild(option);
        });
        row.append(label, select); octaveControls.appendChild(row);
    });
    function allowed() { return [...classes.querySelectorAll('input:checked')].map(x => +x.value); }
    function selectedTimbre(note) {
        const band = octaveBandForNote(note);
        return panel.querySelector(`[data-timbre-band="${band}"]`)?.value || 'sine';
    }
    classes.addEventListener('change', e => {
        if (!allowed().length) e.target.checked = true;
        if (state.running) status(`${state.recording ? 'Recording' : 'Previewing'} crossings · ${state.vertices.length} selected`);
    });
    function ensureAudio() {
        if (!state.audio) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;
            state.audio = new AudioContext();
        }
        if (state.audio.state === 'suspended') state.audio.resume();
    }
    function playNote(note, velocity, duration = 320, timbre = 'sine') {
        if (!state.audio || timbre === 'mute') return;
        const now = state.audio.currentTime, fundamental = 440 * Math.pow(2, (note - 69) / 12);
        const partials = {
            sine: { type: 'sine', ratios: [[1, 1]] },
            flute: { type: 'sine', ratios: [[1, 1], [2, .08], [3, .015]] },
            clarinet: { type: 'square', ratios: [[1, 1]] },
            brass: { type: 'sawtooth', ratios: [[1, 1]] },
            piano: { type: 'sine', ratios: [[1, 1], [2, .42], [3, .17], [4, .07], [5, .03]] },
            'acoustic-bass': { type: 'triangle', ratios: [[1, 1], [2, .22], [3, .07]] },
        }[timbre] || { type: 'sine', ratios: [[1, 1]] };
        partials.ratios.forEach(([ratio, level]) => {
            const osc = state.audio.createOscillator(), gain = state.audio.createGain();
            osc.type = partials.type; osc.frequency.value = fundamental * ratio;
            const peak = (velocity / 127) * .16 * level, attack = timbre === 'piano' ? .004 : .012;
            const release = Math.max(attack + .01, duration / 1000);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(peak, now + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + release);
            osc.connect(gain).connect(state.audio.destination);
            osc.start(now); osc.stop(now + release + .03);
        });
    }
    function project(v, camera) {
        const scale = Math.max(.0001, camera.baseScale || camera.spacing || 1), c = Math.cos(camera.viewRotation ?? camera.rotation ?? 0), s = Math.sin(camera.viewRotation ?? camera.rotation ?? 0);
        const x = (c * v.bx + s * v.by) / scale, y = (-s * v.bx + c * v.by) / scale;
        const md = Math.min(camera.width || 1, camera.height || 1);
        return { x: (camera.width || 1) / 2 + (x - (camera.panX || 0)) * md, y: (camera.height || 1) / 2 - (y - (camera.panY || 0)) * md };
    }
    function noteName(note) { return `${PITCH_CLASSES[note % 12]}${Math.floor(note / 12) - 1}`; }
    function vertexKey(vertex) { return `${Number(vertex.bx).toFixed(7)}:${Number(vertex.by).toFixed(7)}`; }
    function draw() {
        const rect = gl.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        const nextWidth = Math.max(1, Math.round(innerWidth * dpr)), nextHeight = Math.max(1, Math.round(innerHeight * dpr));
        if (overlay.width !== nextWidth || overlay.height !== nextHeight) {
            overlay.width = nextWidth; overlay.height = nextHeight;
            state.previous.clear(); state.projected.clear();
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
        const x0 = rect.left, y0 = rect.top, w = rect.width, h = rect.height, vertical = ['up','down'].includes(input('direction').value);
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
        const pitchWindow = selectedPitchWindow();
        const laneCount = pitchWindow.high - pitchWindow.low + 1;
        const laneH = (vertical ? w : h) / laneCount;
        for (let i = 0; i < laneCount; i++) {
            const note = vertical ? pitchWindow.low + i : pitchWindow.high - i;
            const pc = note % 12, oct = Math.floor(note / 12) - 1;
            const isBasis = note >= pitchWindow.anchor && note < pitchWindow.anchor + 12;
            ctx.fillStyle = isBasis ? 'rgba(8,145,178,.30)' :
                BLACK_CLASSES.has(pc) ? 'rgba(4,8,15,.20)' :
                    `hsla(${(oct * 37 + 190) % 360},75%,${35 + (oct % 2) * 8}%,.14)`;
            if (vertical) ctx.fillRect(x0 + i * laneH, y0, laneH + 1, h);
            else ctx.fillRect(x0, y0 + i * laneH, w, laneH + 1);
            ctx.strokeStyle = isBasis ? 'rgba(34,211,238,.55)' : 'rgba(103,232,249,.12)'; ctx.beginPath();
            if (vertical) { ctx.moveTo(x0 + i * laneH, y0); ctx.lineTo(x0 + i * laneH, y0 + h); }
            else { ctx.moveTo(x0, y0 + i * laneH); ctx.lineTo(x0 + w, y0 + i * laneH); }
            ctx.stroke();
            if (note % 12 === 0 || note === pitchWindow.anchor) {
                ctx.fillStyle = '#67e8f9'; ctx.font = '10px monospace';
                const label = `${noteName(note)}${note === pitchWindow.anchor ? ' *' : ''}`;
                if (vertical) ctx.fillText(label, x0 + i * laneH + 3, y0 + h - 5);
                else ctx.fillText(label, x0 + 4, y0 + i * laneH + 10);
            }
        }
        const line = vertical ? y0 + h / 2 : x0 + w / 2;
        ctx.strokeStyle = '#ff163d'; ctx.shadowColor = '#ff163d'; ctx.shadowBlur = 10; ctx.lineWidth = 2;
        ctx.beginPath(); vertical ? (ctx.moveTo(x0, line), ctx.lineTo(x0 + w, line)) : (ctx.moveTo(line, y0), ctx.lineTo(line, y0 + h)); ctx.stroke(); ctx.shadowBlur = 0;
        state.active.forEach((until, id) => { if (until < performance.now()) state.active.delete(id); });
        const camera = state.camera || host.getProjectionState();
        state.vertices.forEach(v => {
            const p = state.projected.get(vertexKey(v));
            if (!p) return;
            const px = rect.left + p.x, py = rect.top + p.y;
            if (px < x0 || px > x0 + w || py < y0 || py > y0 + h) return;
            const hot = state.active.has(vertexKey(v)); ctx.fillStyle = hot ? '#fff' : '#fbbf24'; ctx.shadowColor = hot ? '#fff' : '#fbbf24'; ctx.shadowBlur = hot ? 15 : 3;
            ctx.beginPath(); ctx.arc(px, py, hot ? 5 : 2, 0, Math.PI * 2); ctx.fill();
        }); ctx.restore();
    }
    function updateCamera(dt) {
        const cam = host.getProjectionState(); state.camera = cam;
        const dir = input('direction').value, speed = +input('speed').value * dt / 1000, panX = cam.panX || 0, panY = cam.panY || 0;
        const next = { panX, panY, rotation: cam.viewRotation ?? cam.rotation ?? 0, drawOverlay: false };
        if (dir === 'left') next.panX += speed; if (dir === 'right') next.panX -= speed;
        if (dir === 'up') next.panY -= speed; if (dir === 'down') next.panY += speed;
        next.rotation += (+input('rotation').value) * (+input('rotationRate').value) * dt / 1000;
        const zoom = +input('zoom').value;
        if (zoom) {
            const currentSpacing = cam.spacing || cam.baseScale || 250;
            next.spacing = Math.max(.5, Math.min(500, currentSpacing * Math.pow(1 + zoom * (+input('zoomRate').value), dt / 1000)));
        }
        host.setCamera(next);
        state.camera = host.getProjectionState();
    }
    function updateProjected(camera, rect) {
        state.projected.clear();
        state.vertices.forEach(v => {
            const raw = project(v, camera);
            state.projected.set(vertexKey(v), {
                x: raw.x * rect.width / Math.max(1, camera.width || rect.width),
                y: raw.y * rect.height / Math.max(1, camera.height || rect.height)
            });
        });
    }
    async function refresh() {
        if (state.refreshing) return;
        state.refreshing = true;
        try {
            const v = await state.geometrySource.getVertices();
            state.vertices = selectVertices(v, +input('density').value / 100);
            state.camera = host.getProjectionState();
            updateProjected(state.camera, gl.getBoundingClientRect());
            const mode = state.running ? (state.recording ? 'Recording' : 'Previewing') : 'Source';
            const noteCount = state.notes.filter(event => event.type === 'on').length;
            status(`${mode} · ${Array.isArray(v) ? v.length : 0} vertices · ${state.vertices.length} selected · ${noteCount} notes`);
            if (!panel.hidden) draw();
        }
        catch (e) { status(`Geometry unavailable: ${e?.message || e}`); }
        finally { state.refreshing = false; }
    }
    function tick(now) {
        if (!state.running) return;
        const elapsed = now - (state.lastFrame || now);
        if (elapsed < 1000 / 30) { state.raf = requestAnimationFrame(tick); return; }
        const dt = Math.min(120, elapsed); state.lastFrame = now; updateCamera(dt);
        const cam = state.camera || host.getProjectionState(), rect = gl.getBoundingClientRect(), direction = input('direction').value;
        const line = direction === 'left' || direction === 'right' ? rect.width / 2 : rect.height / 2;
        const vertical = direction === 'up' || direction === 'down';
        const pitchWindow = selectedPitchWindow();
        updateProjected(cam, rect);
        state.vertices.forEach(v => {
            const point = state.projected.get(vertexKey(v));
            if (!point) return;
            const key = vertexKey(v), old = state.previous.get(key);
            if (old && crossingTest(old, point, line, direction)) {
                const rawPitch = pitchAtPosition(vertical ? point.x : point.y,
                    vertical ? rect.width : rect.height, vertical, pitchWindow);
                const note = nearestAllowedPitch(rawPitch, allowed(), pitchWindow.low, pitchWindow.high);
                const velocity = Math.max(35, Math.min(127, 55 + Math.round((v.popularity || 2) * 11)));
                const t = performance.now() - state.start;
                const timbre = selectedTimbre(note);
                const crossing = processEventRules({ vertex:v, time:t, note, velocity, duration:320, timbre }, state.eventRules);
                if (state.recording && crossing && crossing.timbre !== 'mute') {
                    state.notes.push({ time:crossing.time, note:crossing.note, velocity:crossing.velocity, timbre:crossing.timbre, type:'on' },
                        { time:crossing.time + crossing.duration, note:crossing.note, velocity:0, timbre:crossing.timbre, type:'off' });
                }
                if (crossing) {
                    playNote(crossing.note, crossing.velocity, crossing.duration || 320, crossing.timbre);
                    state.active.set(key, now + (crossing.duration || 320) + 20);
                }
            }
            state.previous.set(key, point);
        });
        if (now - state.lastRefresh > 1800) { state.lastRefresh = now; refresh(); }
        draw(); state.raf = requestAnimationFrame(tick);
    }
    function start(record) {
        if (state.running) stop();
        ensureAudio(); state.running = true; state.recording = record; state.notes = []; state.previous.clear(); state.active.clear(); state.start = performance.now(); state.lastFrame = state.start; state.lastRefresh = 0;
        state.projected.clear(); refresh(); status(record ? 'Recording crossings…' : 'Previewing crossings…'); tick(state.start);
    }
    function stop() { state.running = false; state.recording = false; cancelAnimationFrame(state.raf); state.raf = 0; state.previous.clear(); state.projected.clear(); state.active.clear(); if (state.audio) state.audio.close().catch(() => {}); state.audio = null; status(`Stopped · ${state.notes.filter(e => e.type === 'on').length} notes`); draw(); }
    panel.addEventListener('click', e => {
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (!action) return;
        if (action === 'close') { stop(); panel.hidden = true; overlay.style.display = 'none'; return; }
        if (action === 'preview') start(false);
        if (action === 'record') start(true);
        if (action === 'stop') stop();
        if (action === 'export') { if (!state.notes.length) { status('No events to export yet.'); return; } const blob = new Blob([encodeMidiFile(state.notes)], {type:'audio/midi'}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'approximation-again-vertices.mid'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); status('MIDI downloaded · 120 BPM · format 0'); }
    });
    panel.addEventListener('input', e => {
        const key = e.target.dataset.input;
        if (key === 'density') {
            output('density').value = `${e.target.value}%`;
            refresh();
        }
        if (key === 'speed') output('speed').value = e.target.value;
        if (key === 'pitch-span' || key === 'pitch-anchor') {
            updatePitchLabels();
            draw();
        }
    });
    button.addEventListener('click', () => {
        panel.hidden = !panel.hidden;
        overlay.style.display = panel.hidden ? 'none' : 'block';
        if (!panel.hidden) { refresh(); draw(); } else stop();
    });
    function handleResize() {
        state.previous.clear(); state.projected.clear(); draw();
    }
    window.addEventListener('resize', handleResize); window.addEventListener('pagehide', () => { stop(); overlay.style.display = 'none'; });
    updatePitchLabels();
    draw();
}

function boot() {
    if (document.getElementById('approx-midi-panel')) return;
    if (document.getElementById('approxMidiOpenButton') && window.approximationAgainMidiHost) init();
    else setTimeout(boot, 250);
}
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
}