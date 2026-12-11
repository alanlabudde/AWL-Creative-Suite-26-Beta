# Gemini handoff: shared planar n-fold / Penrose Conway module

## Read this first

Alan's idea is to transform the polygon cells of **Approximation Again's n-fold grids** with Conway operators, then reuse the same mathematical core in **Heisenberg's polygon tilings**, Graham Bell, and eventually Flying World.

This handoff requests a carefully specified, testable geometry module and adapter guidance. It is **not** permission to rewrite either host, change their appearance, replace the existing 3-D engine, add game physics/audio, or implement every proposed operator immediately.

Read the companion **planar-conway-source-notes.txt**. It contains selected actual source, path/line references, source hashes, and two geometry fixtures generated using the current host functions. It is a reference document, not a complete runnable app. Source findings below were inspected, not inferred from screenshots. The proposed module has not been built or benchmarked.

## 1. Desired first result

1. An immutable, renderer-independent planar cell complex.
2. A small adapter for a bounded primary n-fold scaffold patch.
3. A second adapter for complete Heisenberg Penrose rhombi.
4. **Planar Kis** and a fully specified **boundary-pinned Ambo extension**.
5. Accurate polygon boundaries, shared edges, operation history and source ancestry.
6. Deterministic tests, explicit geometry-growth limits and diagnostic failures.

Kis must remain flat: insert an appropriate interior point and connect to the polygon corners. Do not reuse a 3-D raised-pyramid implementation unchanged. For concave polygons, a centroid is not guaranteed to be inside or visible from every corner: support only an explicitly validated class initially, or supply a proved valid construction. Never silently produce crossing triangles.

Ambo on an open patch requires a boundary convention. Preserve the outer boundary in the initial extension, and explain exactly what new boundary vertices, segments and corner cells are created. This is a chosen extension, not the unique universal definition of open-boundary Ambo.

**Dual, Gyro, Propeller and additional operators come after their boundary rules and fixtures are specified.** A broad operator/library coverage review is welcome, but do not turn an inventory into speculative implementations.

## 2. Approximation Again: verified existing structure

Host: `artifacts/awl-suite/public/approximation-again.html`.

This is a standalone HTML/JavaScript/WebGL application in the suite, not a React component. Do not propose directly importing a TypeScript file into its inline script without a packaging/adapter plan.

### Actual n-fold configuration

`readScaffoldParams()` returns:

- `families: { angle, phaseIndex }[]`; angles are radians and define line normals.
- `layers: { layer, frequency, betaPhase }[]`.
- `phase`, `alpha`, `beta`, `baseScale`.
- `pLeft`, `pRight`, `pBottom`, `pTop`: a world-space bounding box calculated from the current camera/view.

Without custom directions, the code creates normals at `2π i / folds` (currently capped at 24). With custom directions, enabled degree controls supply angles and original control indices supply phase indices. Do not silently replace this with normals at `π i / N`: opposite normals, offsets and phases must be considered together before deduplicating lines.

World-space line equations, also used by the existing MIDI geometry helper:

    cos(angle) * bx + sin(angle) * by = offset
    phaseForLine = phase + phaseIndex * alpha + betaPhase
    offset = (n * 2π - phaseForLine) / frequency

The selected layers include subharmonics and higher frequencies; their beta offsets are deliberately not identical. Preserve the actual configuration instead of inventing a generic regular grid.

### Geometry already exists

`buildPopularityGraph()` computes analytic intersections and consecutive same-line segments. Its cached result includes:

    {
      vertices, segments, counts, familyCount, layerCount,
      hierarchyUniformBudgeted, analyzedLineCount, totalLineCount,
      anchorPanX, anchorPanY, anchorBaseScale, anchorViewRotation, ...
    }

Vertices carry world coordinates `bx/by`, projected coordinates `px/py`, IDs, supporting-line keys and popularity/family metadata. Segments contain endpoint references `a/b`, `lineId`, `layer`, `frequency`, `directionIndex`, `familyKey`, and display classification.

`buildHierarchyFaces(graph, includeViewportFrame = false)` ALREADY performs angular adjacency sorting and directed-edge face walking. Its result is:

    {
      faces: [{
        vertices, edges, edgeKeys, signedArea, area, cx, cy, index
      }],
      segments,
      truncatedOrbits
    }

`buildHierarchySandwich()` also builds edge-to-face ownership and face adjacency from those faces. Reuse and assess this work; do not start by declaring that the host has no polygons.

### Why this is not yet a reusable mathematical mesh

- The display face walker uses `px/py`, Canvas y-down winding, a 0.25-pixel short-edge cutoff and a 4-square-pixel face cutoff. Those are not world-space topology rules.
- Optional viewport-frame clipping introduces screen/frame vertices; do not mix those with world coordinates without an explicit conversion and domain definition.
- Popularity clustering, sparse/draft modes and budgeted analysis can merge or omit intersections. Inspect the options and source carefully before treating a displayed graph as a complete line arrangement.
- The separate closed-popularity-polygon/nearest-neighbor shape modes are selected visual networks. They are not automatically the elementary cells of the original scaffold.
- Duplicate/coincident support lines, near-concurrent intersections, overlaps, crossings and T-junctions need explicit policies.
- Camera projection must not distort the connectivity of an existing world-space cell. If the chosen domain follows the viewport, changes in which cells are included must be explicit and deterministic.
- The separate **secondary scaffold** renderer exists. Do not claim that its geometry is included in the primary configuration getter or initial adapter without checking. Start with the primary scaffold only.

### A useful existing pure-world entry point

`artifacts/awl-suite/public/approximation-again-midi.mjs` exports:

    async generateGridVertices(config) -> [{
      id, bx, by, layers: number[], lineKeys: string[]
    }]

It consumes a serializable snapshot:

    {
      families: [{ angle, phaseIndex }],
      layers: [{ layer, frequency, betaPhase }],
      phase, alpha,
      bounds: { left, right, bottom, top }
    }

`window.approximationAgainMidiHost.getGeometryConfig()` currently provides that snapshot. Its `getProjectionState()` is separate.

This helper calculates world intersections independently of the popularity graph. It retains line support, but **does not return edges, face loops, holes or a half-edge mesh**. Its current all-pairs line enumeration, fixed determinant threshold and rounded-coordinate keys are reference behavior, not a scalability/robustness proof. Do not import its audio/UI implementation into the geometry core; extract or adapt only the relevant mathematics.

## 3. Heisenberg: verified existing polygons

Host: `artifacts/awl-suite/src/pages/app-39.tsx` (public-facing name: Heisenberg Lattice).

The host has both ray-marched/shader lattice modes and explicit 2-D polygon inspectors. **A shader-rendered 3-D lattice is not itself an indexed polygon mesh.** The initial target here is the existing polygon/tiling route, especially Penrose.

### Shared polygon contract

`artifacts/awl-suite/src/tiling-family.ts` defines:

    type PolygonTile = {
      id: string;
      kind: string;
      vertices: readonly { x: number; y: number }[];
      markerVertices?: readonly { x: number; y: number }[];
      center: { x: number; y: number };
      orientation: number;
      hand?: 0 | 1;
      generation?: number;
      parentId?: string;
    };

    type PolygonTilingFamily = {
      id: string;
      name: string;
      symmetryOrder: number;
      kindLabels: Readonly<Record<string, string>>;
      createPatch: (level: number) => readonly PolygonTile[];
    };

These are ordered per-tile polygon loops, not a global shared indexed mesh. `markerVertices` are not authoritative face corners. Optional generation/parent fields do not guarantee a complete ancestry graph.

### Penrose source

`artifacts/awl-suite/src/penrose-geometry.ts` exports:

    type PenroseRhombus = {
      id: string;
      kind: 'thick' | 'thin';
      vertices: [Point2, Point2, Point2, Point2];
      center: Point2;
      orientation: number;
    };
    createPenroseRhombusPatch(generation = 2): PenroseRhombus[];

This supplies complete ordered four-corner **P3 rhombi**, from a cached 5-D projection/baked-seed reconstruction. Neighbor tiles contain coordinate-valued corners, not an exported shared vertex-index table.

The current selector levels 0..7 use radii `[4, 6, 8, 10, 12, 14, 33, 95]` and tile counts `[61, 139, 247, 387, 561, 755, 4215, 34909]`. These levels select/reconstruct radius-limited patches from baked data; do not assume each is an inflation/substitution step or invent parent links from the level number.

P2 kites/darts are discussed as a possible different seed; do not report them as implemented by this P3 function.

Use a small patch initially. Build canonical shared vertices/edges, normalize winding, verify adjacency, and preserve tile IDs/kinds. Split T-junctions where necessary instead of identifying shared edges only by their two original endpoints.

### Important viewport trap

`pages/contour-helper/contour-overlay.ts` defines `HeisenbergContourSource { sourceLabel, polygons, captureVisible? }`, with polygon corner lists. It also has `captureVisibleContourSource()`.

That helper retains the complete original corners as `clipVertices`, but its `vertices` field can contain **only the corners individually inside the viewport**. It is a point-sampling/view helper, not correct polygon clipping. Such a list can have one or two corners, omit a crossing polygon entirely, or connect formerly nonadjacent corners.

**Never pass those filtered corner lists into Conway as faces.** Take complete source tiles (or verified complete `clipVertices` with the proper source context) and perform an explicitly defined polygon/domain selection or real clipping.

The host supports other polygon families too, but do not assume they are all convex, edge-to-edge, hole-free, or interchangeable without validation.

## 4. Proposed core contract — design, not existing API

Propose a compact serializable mesh with:

- Float64 world-space 2-D coordinates; deterministic vertex IDs/indexing.
- Authoritative ordered polygon rings, separate from rendering triangles.
- Explicit shared edge/half-edge incidence and boundary loops, or a reproducible builder for them.
- An explicit domain/fill convention; do not infer intended holes solely from an edge drawing.
- Source IDs, face kind, chirality where applicable, operation step/history.
- Multiple source/parent references when a vertex-derived or dual face combines several source tiles.
- Output correspondence maps useful for coloring and later animation.
- Structured validation errors, budgets and cancellation.

Initial support may be restricted to validated simple convex polygon cells on a bounded planar patch, with unsupported holes/concavity reported explicitly. Do not silently fill holes, drop cells, replace a concave boundary with its convex hull, or force a general concave fan triangulation.

Pure TypeScript core: no Three.js, React, Canvas, DOM, Web Audio, physics or host imports. Separate host adapters and rendering. Explain bundling for the standalone HTML host. A worker-friendly message contract is useful, but do not require a worker or GPU merely to run small fixtures.

## 5. Small exact test fixtures to start from

### Unit square Q

Vertices: `(0,0), (1,0), (1,1), (0,1)`; one CCW face `[0,1,2,3]`.

- Input: V=4, E=4, F=1; one outer boundary.
- Flat Kis with center `(0.5,0.5)`: V=5, E=8, F=4; four triangles; unchanged area 1 and perimeter.
- Pinned Ambo extension: retain all four original corners, add four edge midpoints, connect the midpoint ring and retain four corner triangles. V=8, E=12, F=5; outer boundary now has eight segments; area 1.

For those finite filled patches, `V - E + F = 1`, excluding the unbounded exterior. Also test edge incidence, loop closure, positive/nonzero face areas, no crossings or overlaps, complete area coverage and boundary preservation. Euler alone is insufficient.

### Two adjacent squares

Coordinates `(0,0),(1,0),(2,0),(0,1),(1,1),(2,1)`;
faces `[0,1,4,3]` and `[1,2,5,4]`.

Input V=6, E=7, F=2; **six** perimeter edges and one shared interior edge. Test shared midpoint reuse across the interior edge, valid new cells around interior vertices, and deterministic indexing. Do not repeat the old proposal's incorrect claim that all seven edges are perimeter edges.

### Actual-host samples in the companion notes

- All complete tiles of `createPenroseRhombusPatch(0)` (61 rhombi).
- The output of `generateGridVertices()` for a small, explicitly stated five-fold configuration. These are representative settings, **not Alan's current live controls**; vertices/line support only, not a claim that a complete face mesh has already been built.

Also request fixtures for near concurrency, opposite/coincident line families, a T-junction, disconnected components, and an unsupported hole/concave case. Later support for such cases requires explicit accepted behavior, not a silent fallback.

## 6. Boundary mathematics and previous-proposal corrections

The older annotated proposal exists in `docs/graham-bell/planar-conway-annotated-reference.md`; its separate review is `planar-conway-review.md`. They are references, not verified specifications.

- A pinned dual needs actual coordinates, every edge and every face loop. A center-to-center edge can cross a retained primal edge; resolve that explicitly. A two-vertex edge is not a polygon face.
- Define pin/trim per operator; "either connect to corners or midpoints" is not an algorithm.
- Correct P2 angles: kite 72,72,72,144 degrees; dart 36,36,72,216. P3 thick rhombi have 72/108-degree angles; thin rhombi 36/144.
- Generic Conway transformation does not enforce Penrose matching/inflation rules. Distinguish derived Conway cells from genuine substitution generations.
- Float64 is not exact arithmetic. Specify tolerances, robust orientation/intersection handling, overlap policy, deterministic ties and scale sensitivity.
- Periodic seams require explicit identification; a torus is not an ordinary globally embedded planar patch.
- Chiral rotation formulas alone do not prove connected, non-crossing Gyro/Propeller constructions.

## 7. Existing Graham Bell work and constraints not to regress

The suite already vendors a 3-D Polyhedronisme engine under MIT. Relevant files:

- `src/pages/surface-editor/vendor/polyhedronisme/parser.js` — operator map/composite expansion.
- `src/pages/surface-editor/vendor/polyhedronisme/LICENSE` — actual retained license.
- `src/pages/surface-editor/polyhedronAdapter.ts` — current host geometry and generation-history adapter.
- `src/pages/surface-editor/sdf-workshop/types.ts` — current explicit Stage polygon metadata.

The previous serious bug was feeding **rendering triangles back as logical polygon faces**. It created extra Conway vertices and visibly lumpy solids. That was repaired by retaining original polygon loops and shared vertices independently of triangles. Alan confirmed the lumpiness was gone. Do not replace that repair with smoothing, coplanar guessing or a different 3-D engine.

Face generation history also must survive successive operations and host conversion; do not reset existing ancestry whenever a new seed object is constructed. Generation coloring may legitimately have only one active color. Face-family coloring is a different classification.

Palette CSS colors are sRGB; GPU vertex colors need linear-light values. That conversion is already repaired. Do not change lighting/color behavior as part of this new geometry module.

An operator designed for a closed 3-D manifold is not automatically safe on an open planar patch. Audit relevant algorithms and licenses; retain copyright notices. There is no assumed uniquely "complete" finite extended-Conway list: state coverage, variants, parameter meanings and source references honestly.

## 8. Efficiency and scope

Target ordinary/older devices, including the proposed 2020 iPad Pro baseline, without requiring WebGPU.

- Recompute on geometry/operation changes, not each animation frame.
- Cache immutable results keyed by full source configuration, domain, boundary policy, tolerance and operator parameters.
- Bound vertices, edges, faces, candidate intersections and chain growth **before** large allocations when possible.
- Avoid unconditional all-pairs edge intersection work for large patches; discuss broad-phase/spatial indexing.
- Offer cancellation/progress for long operations; leave the last valid result intact.
- Depth alone is not a frame-rate guarantee. State measured timing/device/patch sizes separately from targets.
- Preserve original geometry; support reset/undo at host level without mutating source inputs.

## 9. What Gemini should return

1. A short explanation of what each host already supplies and what is missing.
2. An operator/boundary coverage table, distinguishing implementation-ready definitions from open questions.
3. A proposed minimal mesh/adapter API; justify numerical and topology policies.
4. Small, complete, separately named TypeScript files for topology validation/building and initial planar Kis/Ambo, plus executable tests. State the expected test runner/environment. Do not send a giant replacement host app.
5. Exact square/two-square fixtures with all output loops, and tests using the supplied actual-host samples.
6. Adapter sketches grounded in the quoted source; do not invent existing export names or hooks.
7. A clear limitations list, complexity/growth estimates and benchmark plan.
8. Optional concise research notes comparing reusable core/extended Conway libraries, with verified licenses, sources and coverage; no unsupported "all operators" claims.

If a definition is unresolved, identify it and supply the smallest concrete mathematical question/fixture needed to settle it. Prefer a correct narrow module over a long collection of plausible-looking formulas.
