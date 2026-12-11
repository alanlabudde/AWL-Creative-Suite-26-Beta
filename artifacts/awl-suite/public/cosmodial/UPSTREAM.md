# Cosmodial upstream copy

- Upstream: https://github.com/KilledByAPixel/Cosmodial
- Copied from the `main` branch at commit `630c92822ac9482a36fc845fb8fe998108000a30`.
- The copy includes the upstream application, data, images, tests, build scripts, and original notices.
- The upstream `.git` directory is not included.

## Suite-specific changes

- Added an AWL Creative Suite link at the top-left of the atlas and changed the privacy page's return link to stay inside this app.
- Set the PWA identity to `/cosmodial/` so it does not claim the suite root's identity.
- Isolated service-worker cache cleanup to `cosmodial-v*` caches; it must not erase other applications' caches on the shared site origin.
- Scoped development cleanup to Cosmodial's own service-worker registration and caches.

Cosmodial application code is MIT licensed. The datasets and textures retain the separate licenses listed in `ATTRIBUTION.md`; keep that file and the original `LICENSE` with distributions.
