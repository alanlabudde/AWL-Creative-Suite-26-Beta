# Flying World terrain map sources

This file records the source maps and processing choices so the map can be
reconstructed if the generated data or chat history is lost.

## Current 12 × 12 km Island Home map

- Elevation: USGS 3DEP, 1/3 arc-second source data, downsampled into the
  257 × 257 grid used by the current preview.
- Water: USGS National Hydrography Dataset (NHD) waterbody polygon for the
  Fort Loudoun Lake / Tennessee River reach.
- Map center: 35.9638333° N, 83.8736667° W; UTM zone 17N (EPSG:26917).
- Local origin: easting 240851.057 m, northing 3983755.495 m.
- Base elevation: 252.9767 m; water surface in the current map: 247.8 m.
- Source product names are retained in `island-home-hydro.json`. The exact
  original download request was not included with that older tile.

Files:

- `island-home-dem.i16.bin` — existing 257 × 257 elevation samples.
- `island-home-hydro.json` — center, water boundary, relative elevations, and
  the source-product notes.

## Expanded 60 × 60 km test map

- Elevation: USGS 3DEP Elevation ImageServer export. The request uses
  `renderingRule={"rasterFunction":"None"}` so the export contains raw elevation
  values rather than a shaded rendering.
- Water: USGS 3D Hydrography Program (3DHP), Waterbody layer 60. The expanded
  preview includes all waterbody features returned within the 60 km map bounds,
  without a minimum-area filter, and uses 5 m simplification throughout.
- Map center and CRS match the current 12 km map exactly. The outer elevation
  grid is 513 × 513 (about 117 m between source samples); heights are stored as
  0.1 m increments relative to the current 252.9767 m base.
- The rendered grid has 437 × 437 vertices: it preserves the existing 47 m
  center grid, transitions over 1.5 km, then reaches about 300 m spacing in the
  outer terrain. The collision mesh keeps the denser center and uses every
  second outer vertex to reduce its triangle count.
- The prepared terrain is lowered at least 1.5 m below mapped water, with a
  bank blend no narrower than 15 m. The actual bevel follows the local terrain
  cell size (about 47 m in the center and up to about 300 m outside), because a
  narrower cut cannot be represented by those terrain vertices.
- The exported 3DEP tile spans approximately 196.9–1216.0 m. It is a source
  coverage check, not a claim that the app preview has already been visually
  verified.

Files:

- `expanded-island-home-dem.i16.bin` — compact 513 × 513 source elevation tile.
- `expanded-island-home-mesh-dem.i16.bin` — prepared 437 × 437 terrain grid
  loaded by the app, including the center-to-outer blend and bank profile.
- `expanded-island-home-hydro.json` — clipped center and outer water polygons,
  the nonuniform grid coordinates, source links, processing tolerances, and
  coordinate metadata. Water features are included without a minimum-area
  cutoff; polygons are still clipped to the map and inner/outer processing
  regions.
- `scripts/prepare-expanded-island-home-map.mjs` — regenerates the expanded
  source and mesh elevation plus water data from the public USGS services.

Source endpoints:

- 3DEP: <https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer>
- 3DHP Waterbody layer: <https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/FeatureServer/60>

## Preserved comparison candidate

- `candidates/island-home-tigerweb-hydro.geojson` is the TIGERweb water-line
  comparison the user selected. It is preserved for reference and is not the
  current app water layer.
- `candidates/README.md` records its source and comparison purpose.

The USGS and Census source data are U.S. government public-domain data; the
generated files keep source attribution and processing metadata alongside them.
