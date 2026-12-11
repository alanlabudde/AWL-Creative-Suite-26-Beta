# Retained annotated planar Conway proposal

User-provided commentary, retained in full as a reference—not an approved implementation or a verified mathematical specification. Read `planar-conway-review.md` alongside it.

---

ANNOTATED BRIEF: PLANAR & APERIODIC CONWAY SUBDIVISION MODULE (`planarConwayEngine.ts`)
Target Hosts: Approximation Again (planar N-fold lattice scaffolding) & Heisenberg (Penrose / aperiodic 2D tilings)
Environment & Constraints: Pure TypeScript, zero UI / Three.js / Canvas / DOM / Web Audio imports; MIT / clean-room compatible; engineered to stay fast and low-allocation on a 2020 iPad Pro without relying on WebGPU.

================================================================================
1. MODULE ARCHITECTURE & SEPARATION OF CONCERNS [Annotation: Architectural Core]
================================================================================
- Pure Geometry Engine vs. Rendering & UI:
  `planarConwayEngine.ts` operates purely on indexed 2D planar topology and coordinates (`[x, y]`). It never creates DOM nodes, Canvas contexts, Three.js objects, or audio nodes. Host apps (Approximation Again, Heisenberg, and later Graham Bell / Flying World) consume its immutable output and own all visual styling (RYB/earth/cyanotype/metallic/engraved palettes, Canvas 2D strokes, WebGL2 shaders, `InstancedMesh` batches, or `LineSegments2` screen-space lines).
  [Annotation: Keeps mathematical transforms reusable across apps and prevents tangled UI/rendering coupling while preserving backward compatibility with existing host save data and generators.]

- Dual Input Ingestion (Existing Faces Preferred Over Blind Reconstruction):
  Accepts `{ vertices: Float64Array | number[][], edges?: [number, number][], faces?: number[][], faceMeta?: FaceAncestry[] }`.
  - When explicit CCW polygon `faces` already exist (such as Penrose kites/darts or thick/thin rhombi from Heisenberg), preserve those polygons and their winding rather than discarding them.
  - When only `vertices` and `edges`/`struts` are supplied (such as N-fold lattice scaffolding from Approximation Again), run planar graph preprocessing first: weld near-coincident vertices within tolerance `eps = 1e-6`, split intersecting segments at exact 2D line-segment intersections (with topological snap/dedup so T-junctions/crossings share explicit vertices), decompose into connected components, separate dangling/tree spurs from biconnected/cycle boundaries, sort incident half-edges CCW around each vertex by polar angle `atan2(dy, dx)`, and trace left-hand half-edge cycles (`twin -> next`).
  [Annotation: Fixes the naive "drop largest negative-area loop" trap on open/disconnected/holed planar patches and avoids throwing away known tile corners.]

- Logical Polygon Faces vs. Render Triangles & Ancestry Lineage:
  Every output `PlanarFace` stores:
  - `ring: number[]` — ordered CCW vertex indices of the true topological polygon (e.g., triangle, quad, pentagon, decagon, or n-gon).
  - `triangles: [number, number, number][]` — ear-clipped or fan-triangulated indices derived from `ring` strictly for rasterization/mesh fill.
  - `ancestry: { depth: number; operator: string; parentFaceId: number | null; rootTileId: number; parity: number }` — records which operator and parent face produced each child polygon.
  [Annotation: Prevents coloring/shading bugs where face-degree or tile-origin logic breaks after triangulation, and lets hosts re-color or inspect lineage deterministically.]

================================================================================
2. MATHEMATICAL FOUNDATIONS FOR PLANAR & QUASIPERIODIC CONWAY OPERATORS [Annotation: Heavy Math]
================================================================================
- Planar Half-Edge & Signed Shoelace Orientation:
  For any closed polygon P = (v_0, v_1, ..., v_{m-1}) with v_i = (x_i, y_i) in R^2, the signed shoelace area is:
    A(P) = (1 / 2) * sum_{i=0}^{m-1} (x_i * y_{i+1} - x_{i+1} * y_i),   indices mod m.
  - A(P) > 0 indicates Counter-Clockwise (CCW) interior orientation; A(P) < 0 indicates Clockwise (CW) orientation (such as the unbounded exterior face on a finite planar embedding, which is excluded from interior face sets while its boundary half-edges are flagged as `isBoundary = true`).
  - Polygon centroid (barycenter) c(P) = (1 / m) * sum_{i=0}^{m-1} v_i, and area-weighted centroid c_A(P) = (1 / (6 * A(P))) * sum_{i=0}^{m-1} (v_i + v_{i+1}) * (x_i * y_{i+1} - x_{i+1} * y_i).

- Planar Chiral Twist & Rotation Around a Point/Centroid:
  For a 2D point p = (x, y) around anchor c = (c_x, c_y) by angle theta (with chiral sign sigma in {-1, +1} for left/right chirality):
    R(theta_eff) * (p - c) + c,   where theta_eff = sigma * theta,
    R(phi) = [ cos(phi)  -sin(phi) ; sin(phi)  cos(phi) ].
  In Gyro (`g`) and Propeller (`p`) / Whirl (`w`) operators on planar polygons, rotating inner/sub-stepped vertices by a controlled fraction of the interior sector angle (e.g., theta in (0, pi/n)) produces consistent chiral pinwheel/vortex geometry when `sigma` is uniform across all interior faces.

- Topological & Combinatorial Bookkeeping (Euler Characteristic on Planar Patches):
  For a closed planar 2-manifold (e.g., a periodic patch wrapped onto a 2-torus T^2), Euler's formula gives:
    chi = V - E + F = 0   (on T^2),
  whereas a connected finite planar patch with b >= 1 boundary cycles and c connected components satisfies:
    chi = V - E + F = c - h   (where h is the number of interior holes).
  Tracking valence/degree distributions deg(v) and face-gonality deg(f) across each operator step verifies topological consistency and guards against duplicate/unwelded edges.

- Exact Semantics of Open-Boundary Modes (`"pin"` vs. `"trim"`):
  On a finite planar patch (such as a finite Penrose rhombus/kite-dart patch or an N-fold star/grid patch), boundary half-edges e have `twin == null` (or belong to the exterior face). Two explicit boundary policies govern how operators treat boundary vertices and boundary-incident faces:
  1. `boundaryMode: "pin"`:
     - Boundary vertices and outer perimeter boundary edges are anchored/pinned (no inward collapse of the outer silhouette).
     - Interior dual vertices are placed at interior face centroids; if a boundary edge belongs to a single face f, dual/ambo/kis construction either connects interior face centroids to pinned boundary-edge midpoints/endpoints so the outer hull remains intact without shrinking inward, or leaves outer perimeter struts pinned while subdividing interior faces cleanly.
  2. `boundaryMode: "trim"`:
     - After applying the operator across the patch, any newly created faces, struts, or vertices that touch or lie outside the original interior boundary hull (or fall below a minimum cell-area / boundary-support threshold) are pruned/trimmed, and exposed cut edges are re-indexed cleanly.
  [Annotation: Makes `"pin"` and `"trim"` mathematically unambiguous, deterministic, and testable on finite open patches with boundaries, holes, and spurs.]

- Quasicrystal & N-Fold Lattice Note (Penrose / Aperiodic Tilings):
  For a Penrose P2 (kite and dart, interior angles 72 deg / 144 deg / 72 deg / 36 deg, edge ratio phi = (1 + sqrt(5))/2) or P3 (thick 72 deg and thin 36 deg rhombi) patch, or an N-fold lattice scaffold:
  Applying a Conway operator to the planar cell complex yields a valid derived topological/geometric subdivision of that patch, while preserving the patch's local/global symmetry axis where operator weights are symmetric. However, a generic topological Conway step does NOT automatically satisfy Penrose inflation/deflation matching rules unless paired with an explicit substitution/deflation rule—so `ancestry` should flag derived Conway cells distinctly from substitution generations.

- Complexity & Performance Budgeting (iPad Pro 60 FPS Discipline):
  - Enforce explicit limits per pass: `maxFaces`, `maxVertices`, and `maxDepth` (e.g., depth <= 2 or 3 for live interactive scrubbing).
  - Pre-allocate typed arrays where sizes are known, avoid per-frame object/closure churn inside inner loops, and support pre-computing/caching operator states or running heavy passes off the hot frame path.

================================================================================
3. WORKED EXAMPLES WITH EXACT COUNTS (V, E, F, BOUNDARY LOOPS) [Annotation: Verification Spec]
================================================================================
Consider a single planar unit square patch Q_0 in R^2:
- Vertices (4):  v0=(0,0), v1=(1,0), v2=(1,1), v3=(0,1)
- Edges / Struts (4): e0=(v0,v1), e1=(v1,v2), e2=(v2,v3), e3=(v3,v0) — all 4 are boundary edges (1 outer boundary loop of length 4).
- Faces (1):     f0=[v0, v1, v2, v3] (quad, area = 1).
  Check Euler on finite patch (c=1, h=0): V - E + F = 4 - 4 + 1 = 1.

Example A — Kis (`k`) on Q_0 (center centroid c0=(0.5, 0.5) connected to all 4 corners, `boundaryMode: "pin"`):
- Vertices: 4 original corner vertices + 1 face centroid = V = 5.
- Struts/Edges: 4 pinned outer boundary edges + 4 radial spokes from c0 to v0..v3 = E = 8.
- Faces: 4 triangles around c0: [v0,v1,c0], [v1,v2,c0], [v2,v3,c0], [v3,v0,c0] = F = 4.
- Boundary loops: 1 outer boundary loop of length 4 (v0 -> v1 -> v2 -> v3 -> v0).
- Check Euler: V - E + F = 5 - 8 + 4 = 1 (matches c - h = 1).

Example B — Ambo (`a`) on Q_0 (edge midpoints m01=(0.5,0), m12=(1,0.5), m23=(0.5,1), m30=(0,0.5)):
In standard Conway `a` (ambo / rectification), new vertices sit at edge midpoints and connect around each face and around each original vertex (for a single quad patch with open boundary, connecting midpoints around f0 forms the inner diamond [m01, m12, m23, m30], and corner/edge segments to midpoints yield corner triangles/quads depending on boundary rule):
- Using midpoint-ring + corner-cut topology on Q_0 with `boundaryMode: "pin"` (retaining outer corner/midpoint segments):
  - Vertices: 4 edge midpoints (plus 4 corner anchors if pinned) -> V = 8 (or V = 4 midpoints if midpoints replace corners).
  - Let's trace the midpoint-only vertex set M = {m01, m12, m23, m30} (4 vertices) with 4 diagonal/chord edges connecting consecutive midpoints around f0 (forming 1 central diamond face f_mid = [m01, m12, m23, m30]) plus 4 corner triangles at v0, v1, v2, v3 (each bounded by two half-edge segments from the corner to adjacent midpoints and one chord):
    - Vertices: 4 midpoints + 4 corners = V = 8.
    - Edges: 4 inner chord edges + 8 half-edge segments along the boundary = E = 12.
    - Faces: 1 central quad (diamond) + 4 corner triangles = F = 5.
    - Boundary loops: 1 outer boundary loop of length 8 along the perimeter.
    - Check Euler: V - E + F = 8 - 12 + 5 = 1 (matches c - h = 1).

Example C — Dual (`d`) on a 2x1 Two-Square Planar Patch (f_left and f_right sharing vertical edge e_mid):
- Base patch: 6 vertices (left col y=0,1 at x=0; mid col y=0,1 at x=1; right col y=0,1 at x=2), 7 edges, 2 square faces (c=1, h=0 -> V - E + F = 6 - 7 + 2 = 1).
- Dual (`d`) with `boundaryMode: "pin"`:
  - Interior dual vertices placed at face centroids: d_left = (0.5, 0.5), d_right = (1.5, 0.5) -> 2 dual vertices.
  - Shared interior edge e_mid connects the two adjacent faces, producing 1 dual edge between d_left and d_right.
  - With boundary vertices/edges pinned on the outer perimeter (6 pinned perimeter vertices, 7 perimeter edges) and connecting each face's dual vertex to its non-shared boundary edges/corners forms 2 dual regions/polygons around d_left and d_right:
    - Total V = 2 + 6 = 8, E = 1 + 7 + 6 (spokes/caps) = 14, F = 7 (2 dual cells + surrounding boundary/corner facets) -> V - E + F = 8 - 14 + 7 = 1.
  - With `boundaryMode: "trim"` (keeping only strictly interior dual elements supported by full interior neighborhood):
    - Retains the interior dual edge/vertex core (V = 2, E = 1, F = 0 on the dual graph alone, or 1 dual cell if dual-of-dual / closed interior cell is formed), cleanly excluding exterior overhang elements.

================================================================================
4. SUGGESTED FILE & TEST LAYOUT FOR REPLIT (`artifacts/awl-suite`) [Annotation: Next Steps]
================================================================================
- `shared/geometry/planarConwayTypes.ts` — `PlanarPoint2D`, `PlanarEdge`, `PlanarFace`, `FaceAncestry`, `BoundaryMode` (`"pin" | "trim"`), `ConwayOperatorSpec`, `PlanarConwayResult`, and `BudgetConfig`.
- `shared/geometry/planarFaceExtractor.ts` — Intersection splitter, component & hole/spur classifier, CCW half-edge sorter, and closed polygon ring + triangulation builder (used only when `faces` are not already supplied).
- `shared/geometry/planarConwayEngine.ts` — Pure implementations of `k` (kis), `a` (ambo), `d` (dual), `t` (truncate), `j` (join), `g` (gyro), `p` (propeller), `c` (chamfer), plus chain runner `applyPlanarConwayChain()` with `"pin"` and `"trim"` boundary handling and budget guards.
- `shared/geometry/planarConwayEngine.test.ts` — Unit tests asserting exact `V`, `E`, `F`, Euler characteristic `V - E + F = c - h`, boundary loop counts, `"pin"` vs. `"trim"` behavior, and ancestry preservation on N-fold lattice and Penrose test fixtures.
