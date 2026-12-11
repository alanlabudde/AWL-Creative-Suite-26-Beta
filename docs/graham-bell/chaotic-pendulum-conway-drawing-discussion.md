# Chaotic Pendulum → Conway Way: saved design discussion

Status: discussion reference, not authorization to implement. Preserve existing tools and square mode. Do not treat this document as queued project tasks.

## Purpose and requested workflow

The user wants an HDTV 16:9 drawing surface with genuine toroidal wrapping, alongside the existing square format. Capture structural vector paths from manual drawing, pendulums, gravity/sun-and-moon pens, and eligible automatic/recursive drawing modes. Open the result in an embedded Conway Way window, not another browser tab. Keep the original drawing available.

Conway Way should offer a toggle bringing forward the applicable Chaotic Pendulum brush controls. Repaint the original drawing, the transformed geometry, or both independently with dashes, alternating colors, gradations, Enso brushes, width, opacity, and compatible settings.

## Shared structure, not a stretched canvas

- Separate domain width and height throughout wrapping, clipping, coordinate conversion, export, brush ghost copies, and relevant physics.
- Do not merely stretch a square image, distort circular brushes, or silently alter physics to obtain HDTV.
- Preserve continuous stroke movement internally. Export clipped pieces with exact frame-contact vertices, avoiding false lines across the drawing.
- Retain opposite-edge relationships. A bounded flat export is not equivalent to periodic/toroidal Conway topology; periodic operators remain a separate capability.
- Existing wrapping and gravity modules provide a starting point, but square assumptions still require inspection. This discussion does not establish complete rectangular compatibility.

## Original vector record and appearance

Keep geometry, appearance, and history separate. Retain paths with positions, stroke breaks, colors, width/opacity changes, and timing or motion metadata where actually available.

Capture the structural stroke path, not every bristle, brush stamp, antialiased pixel, or blur sample. Some Enso and recursive Enso records already retain points and brush settings; do not assume every existing paint mode retains complete editable history.

Pixel effects, smears, image stamps, and textures may require raster layers/checkpoints. Do not claim a centerline reproduces every painted effect.

## Reversible detail controls and recursion

The user explicitly requires useful support for recursive drawings and proposed a vertex/segment simplification control before export and inside Conway Way.

- Retain the original high-fidelity captured vector record. Never replace it with the low-detail preview.
- Generate every simplification from that original, not from the preceding simplified version.
- A live Path Detail control should update the visible approximation and show vertex/segment counts. Restoring detail must restore the retained information.
- This cannot recover samples never captured in the first place. Memory/storage limits must be explicit rather than silently discarding the original.
- Protect important corners, stroke ends, junctions, frame contacts, and meaningful style changes. Preserve shared boundaries consistently.
- Ordinary simplification should not silently destroy loops, close gaps, or introduce crossings. More aggressive tiny-feature removal requires a separate opt-in preview.
- Store recursive motifs and transforms compactly where available. Intersection and Conway processing may still require expanded geometry and can be expensive.
- Optional minimum recursive feature size must be user-controlled. Never silently omit branches.
- Simplify before heavy polygon arrangement construction, while checking that the simplification preserves intended topology.
- Borrow the progressive-preview principle discussed for Substitute Teacher: keep a completed image visible, update a cheaper preview while interacting, then refine. Do not present this as verified direct code reuse.

## Two geometry interpretations

### Centerlines and enclosed spaces

Split actual intersections into shared vertices and detect the smallest bounded cells. Open strokes remain open; isolated lines do not automatically provide faces for every Conway operator. Filling the spaces between strokes differs from filling the bodies of thick strokes.

### Ribbon polygons

Offset the centerline by half a geometry width on each side. Use explicit joins and end caps. Straight segments yield rectangles; curved and bent paths yield bands, not necessarily rectangles.

Keep ribbon geometry width independent of painting width. Constant geometry width is the simplest initial proposal; captured variable width is a possible extension.

### Expressive width requested by the user

The user explicitly wants the railroad ribbon to support velocity-sensitive or curvature-sensitive width with minimum and maximum bounds, preserving this idea for expressiveness. This extends the earlier constant-width proposal; its delivery scope is not yet agreed.

Treat ribbon width (distance between the rails) independently of crossbar spacing. Offer constant, velocity-driven, and curvature-driven width, with reversible response direction: faster/wider or faster/narrower, and tighter-bend/wider or tighter-bend/narrower. Optional combinations can be considered without conflating the controls.

Evaluate width drivers from retained source motion and an appropriate geometric neighborhood, not simplified vertex spacing or redraw speed. Curvature estimation should be scale-aware and robust to sampling noise. Preserve recorded timing where available; new Conway edges require explicitly synthetic speed rather than invented historical velocity.

Smooth abrupt changes without silently modifying the retained source. Width bounds do not alone prevent offset crossings at tight bends; flag or explicitly resolve those cases. Variable widths naturally produce tapered quadrilateral/trapezoidal cells. True triangular tips require a deliberate zero-width endpoint or another explicit construction; ordinary width variation does not automatically produce valid triangles. Handle collapsed tips without zero-length edges or zero-area faces.

The user proposes crossbars connecting the ribbon sides, like railroad ties, so long ribbons become useful polygon cells. Offer regular spacing and golden-ratio-derived spacing, measured along the continuous centerline rather than sampled vertex index.

The inspected existing golden-ratio helper chooses random intervals from scale × phi^k over an exponent range; it is not a deterministic Fibonacci tiling. Reuse the intended interval family with retained crossbar positions or a repeatable seed so redraws and Undo/Redo do not reshuffle it. Add user-requested minimum/maximum gap constraints.

Gap bounds and polygon-area bounds are different. Cell area also depends on width, curvature, joins, and overlaps. A minimum/maximum cell-area option would require additional geometric checks and may not be satisfiable everywhere.

Crossbar density and Path Detail must be separate controls. Protect crossbar endpoints and shared vertices when constructing the cells. Changing curve resolution must not randomly relocate ties.

Self-crossings, junctions, holes, and periodic seams need explicit polygon construction rules. A set of overlapping rectangles is not automatically a valid Conway mesh. A merged stroke band may contain holes; do not silently fill them. Arrangement cells and merged ribbon bodies are distinct options.

Retain source stroke identity and line-color provenance independently of fill. Apply the user's distinct incident-source color mixing rule when appropriate.

## Repainting the result

Reuse brush rendering logic and applicable controls without running the pendulum simulation. Geometry does not change merely because a brush becomes thicker, dashed, or textured.

Build sensible continuous paths where possible; split deliberately at branches, avoid duplicate shared-edge painting, and never join disconnected paths accidentally. Specify dash/color phase continuity.

New Conway edges have no recorded hand velocity or pressure. Offer a defined constant or synthetic drawing speed for speed-sensitive brushes rather than fabricating recorded input.

Only explicit painted-outline-to-geometry conversion should feed brush thickness/details back into topology.

## History and responsiveness

Use retained geometry/style actions plus periodic checkpoints for a larger bounded Undo/Redo history, rather than full-resolution bitmap copies for every slider tick. One slider interaction should normally be one undo-able adjustment. Pixel operations need appropriate raster checkpoints; random effects require reproducible seeds.

Keep expensive simplification checks, intersection finding, ribbon arrangements, and Conway processing out of the live simulation loop. Use workers, progress/cancel behavior, and honest geometry estimates. Extra waiting does not fix invalid topology.

Live detail changes can preview the input; rebuilding an expensive transformed result should be an explicit operation preserving the previous result and recipe. Never silently overwrite settled artwork.

## Proposed processing order

Original path record → reversible simplification → centerline or ribbon interpretation → intersections, frame splits and valid cells → Conway recipe → independent original/result brush rendering.

The first usable scope and handling of difficult topology still require agreement. This document preserves the whole discussion, including proposals that are not implemented or mathematically validated.
