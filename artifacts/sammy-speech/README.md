# SAMMY — Automatic Moose 4 The People

SAMMY is a small, standalone client-side speech synthesizer. It can render through its original renderer or the MIT-licensed Klattsch formant engine. It does not call a cloud speech service or depend on the AWL Creative Suite.

## Run independently

Requirements: Node.js 20.19+ or 22.12+, and npm or pnpm.

```sh
npm install
npm run dev
```

Build a static site with `npm run build`. The result is written to `dist/public/` and can be hosted on any static web host. The same source folder can be used as the root of a standalone GitHub repository.

## Current features

- Text input with an editable ARPABET pronunciation line
- Klattsch engine switch with the original SAMMY renderer retained for comparison
- Selectable SAMMY word corrections, compact CMUdict, and full CMUdict sources
- Compact CMUdict subset: 2,500 common words, approximately 62 KB
- Full CMUdict: loaded only when enabled; no runtime service or external network request
- Small set of voice controls, with unsupported engine-specific controls identified
- Browser playback and immediate Stop
- 44.1 kHz, 16-bit PCM WAV download

SAMMY's lightweight spelling rules remain the final fallback. The editable phonetic line can still be used to correct a word manually. The full CMU dictionary contains alternate entries; this version uses its primary entry.

## Architecture

- `src/phonemes/` — phoneme inventory and text/token mapping
- `src/dsp/` — Float32Array voice rendering and WAV encoding
- `src/audio/` — browser playback lifecycle
- `src/core/` — stable types, presets, and engine facade
- `src/phonemes/data/` — compact CMU subset and its frequency-ranked word list
- `src/` UI — browser-only interface; no backend

The full CMU dictionary is split into a lazy-loaded bundle; the compact subset is available immediately. Rebuild the subset with `pnpm run generate:compact-cmu`.

## License

SAMMY's original implementation is released under the MIT License. Klattsch, CMUdict, the CMU npm wrapper, and the compact frequency-ranked data have separate notices and terms; see [`public/THIRD-PARTY-NOTICES.txt`](public/THIRD-PARTY-NOTICES.txt). The app does not include legacy SAM/MacinTalk code or lookup tables.
