# ZZFXMOD26 audio sources

- ZzFX sound designer and engine copy: `../../../public/zzfx/`
  - Upstream project: https://github.com/KilledByAPixel/ZzFX
  - Snapshot: `ac5a4727a44e5506a12f7340087e0b889cfd69dc`
  - MIT license and attribution: `../../../public/zzfx/LICENSE` and `../../../public/zzfx/UPSTREAM.md`
- ZzFXM music renderer: https://github.com/keithclark/ZzFXM
  - Snapshot: `cb07fa9ca36aefd67a0c8c656d2958b62f8ed9fe`
  - License: `LICENSE-ZZFXM`
  - The Suite uses an adapted pure renderer and does not include the upstream global AudioContext/player setup.
  - The original ZzFX demo remains a separate page; ZZFXMOD26 does not set `window.ZZFX` or reuse its storage key.

