# Review of the retained annotated planar Conway proposal

Status: engineering assessment and discussion reference, not build approval. The original is retained separately, without silently correcting its claims.

## Useful directions to retain

- A planar core separate from renderers, interfaces, audio, and host saves.
- Explicit host polygon faces preferred over reconstruction from struts.
- Intersection splitting, T-junction handling, component classification, and half-edge traversal for edge-only input.
- Logical polygon rings retained independently of rasterization triangles.
- Provenance and chirality metadata, deterministic transformations, bounded growth, caching, and optional worker execution.
- A 2020 iPad Pro/no-WebGPU performance target rather than requiring recent graphics hardware.
- The square Kis example is well specified: 5 vertices, 8 edges, 4 triangular faces, one boundary loop. The pinned-square Ambo example with retained corners, 8 vertices, 12 edges, and 5 faces is also a concrete candidate boundary extension; do not describe it as the only possible standard open-boundary Ambo.

## Corrections and unresolved definitions

1. **The pinned dual example is not a trustworthy test oracle yet.** Two adjacent squares have 7 total edges but only 6 perimeter edges; the original text calls all 7 perimeter edges. It does not supply the output face loops that justify its proposed 8/14/7 counts. If the shared primal edge is retained, connecting the two face centers crosses it and needs an explicit intersection vertex. An Euler sum alone does not prove a valid embedding. Specify all output vertices, edges, and face loops before asserting counts. A single edge between two vertices is not a polygonal 2-D cell.

2. **Pin and trim remain choices, not complete algorithms.** The original still says "either" connect to midpoints/endpoints "or" leave perimeter struts. Define one policy per operator. Clarify whether trim is clipping or eroding boundary-adjacent cells, how holes are treated, and whether small examples may legitimately produce an empty surface or only a graph. Do not use a convex hull as a substitute for a concave domain with holes.

3. **Penrose P2 angles need correction.** The listed 72/144/72/36 degrees sum to 324, not 360. Standard kite angles are 72, 72, 72, 144 degrees; standard dart angles are 36, 36, 72, 216 degrees. Keep separate fixtures for concave darts and convex kites. P3 thick rhombi have 72/108-degree angles, thin rhombi 36/144-degree angles.

4. **A single ring cannot represent a face with holes.** Either provide an outer ring plus hole rings, or explicitly restrict the supported input and reject unsupported cases. A bare edge graph does not by itself identify which bounded regions the host intends as empty holes; a domain/fill convention or explicit face information is required.

5. **Fan triangulation is not valid for every concave polygon.** Use an appropriate triangulator or a proved valid fan anchor, including explicit hole handling. Derive rendering triangles from the authoritative face structure; never feed them back as replacement Conway topology.

6. **One parent face or root tile is not always enough.** Dual and vertex-derived faces may involve several source faces/tiles. Consider source vertex/edge identifiers and multiple parent/root references instead of assigning a misleading single ancestor.

7. **Float64 intersections are not automatically exact arithmetic.** Define scale-aware tolerances, robust orientation/intersection predicates, overlap handling, and deterministic tie-breaking. Avoid promising exactness from a fixed epsilon. The area-centroid formula requires nonzero signed area.

8. **Uniform chiral sign is not a complete Gyro/Propeller definition.** Rotation formulas alone do not establish shared-edge connectivity, avoid crossings, or preserve arbitrary patch symmetry. These operators need explicit construction rules and seam tests.

9. **A torus is not a globally embedded planar patch.** Its Euler characteristic is 0, but periodic seams require explicit identifications. The formula c - h describes an appropriate planar filled cell complex, with the exterior excluded and holes defined consistently. It is not a universal assertion for arbitrary graph walks or closed 3-D surfaces.

10. **Performance targets require measurement.** Add edge/intersection/step budgets, avoid an unbounded all-pairs intersection pass, and benchmark actual devices. Depth 2 or 3 alone does not guarantee interactive speed.

## Suggested next Gemini math assignment

Before adding more operators, request one fully specified pinned-dual example, including coordinates, every edge and face loop, boundary loops, and crossing checks. Then request deterministic per-operator pin/trim rules and small fixtures containing a concave dart, a hole, a disconnected component, and a T-junction. Keep this future planar work separate from the already-proven 3-D Stage topology repair.
