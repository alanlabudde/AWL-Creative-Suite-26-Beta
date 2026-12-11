# Cube FSP third-party notices

## Exact integer-square tiling search

The TypeScript backtracking routine in `../../cubeFspExact.ts` is adapted from
`MIT-CompGeom/tiling-rectangles-with-squares`, by Jayson Lynch and Erik Demaine:
<https://github.com/MIT-CompGeom/tiling-rectangles-with-squares>.

The upstream routine recursively fills the first uncovered board cell with an
allowed square size and undoes placements when a branch cannot complete. This
project's adaptation adds a bounded piece-count range, optional distinct sizes,
worker progress, and cancellation. The upstream MIT license is in
`MIT-COMPGEO-LICENSE.txt`.

## Known perfect squared-square layout

The order-21 square placement data in `../../cubeFspPerfect21.ts` is copied from
`tetunori/minimalPerfectSquaredSquares` by Tetsunori Nakayama:
<https://github.com/tetunori/minimalPerfectSquaredSquares>.

It is a ready-made, verified layout, not a result discovered by the search.
The upstream MIT license is in `MPSS-LICENSE.txt`.
