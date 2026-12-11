# AWL Creative Suite 26 Beta

This repository is a source-only backup of the current AWL Creative Suite 26 Beta workspace. It is not a hosted demo and does not claim that every app is polished.

## Included

- The AWL Creative Suite launcher and its current tools, including Rain Tile and ZZFXMOD26.
- SAMMY, Threelab, and the API server linked to or used by the suite.
- Shared libraries, including the modified ZZFXMOD soundbank, plus workspace manifests, lockfile, scripts, build documentation, and three source-referenced images.

## Excluded

- The old RaindropCanvas repository and its history.
- The old migration copy, RainTile archive, and full-project export ZIP.
- The mockup sandbox, unrelated artifacts, installed dependencies, environment files, and generated build output.

## Getting the source

Use GitHub's Code → Download ZIP to download a copy, or clone the repository with Git. To install dependencies for local work, use pnpm from the repository root. The AWL Suite's Vite configuration expects PORT and BASE_PATH to be set; API-backed features may also require separately configured services and environment variables. Environment files are not included.

## Licensing note

Existing license and attribution files are preserved. This backup does not add a blanket license covering every included app, dependency, or asset; check their individual notices before reusing them.
