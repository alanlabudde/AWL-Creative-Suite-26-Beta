# Graham Bell: geometry review and shared Conway lattice module

## Read this first

These are three related UTF-8 text snapshots, not a standalone application:

1. **Graham-Bell-Geometry-and-Conway.txt** — mesh contracts, Library/Stage conversion, Conway integration, original operator code, and its existing MIT license.
2. **Graham-Bell-Rendering-and-Coloring.txt** — the host screen, rendering, normals, palette grouping, outlines, and related helpers.
3. **Graham-Bell-Brief-and-Reproduction.txt** — this brief, the executable reproduction, relevant tests, and package/configuration information.

Upload all three together. Begin your review with this brief. Each packet records its timestamp, source paths, byte lengths, and SHA-256 hashes. They deliberately omit secrets, environment files, databases, personal browser saves, installed packages, built assets, and unrelated applications. Focused snapshots do not contain every transitive dependency; use the existing workspace to run them.

The brief packet also retains the user's additional annotated planar proposal in `docs/graham-bell/planar-conway-annotated-reference.md`, with a separate assessment in `planar-conway-review.md`. Treat the original's claimed boundary semantics and worked dual counts as proposals, not verified mathematics.

## Confirmed lumpiness diagnosis

The shared Stage-to-Conway polygon-preservation repair is now included. The table below documents the original failure, not the current expected result. The staged Ambo path now matches the direct path: 30 vertices, 60 edges, 32 faces, and approximately 0.0000058 maximum face-plane deviation.

The repair keeps indexed logical vertices, polygon loops, triangle-to-face mappings and face history alongside drawing triangles, including composition and XYZ stretch. All Conway operators use the corrected shared input. Legacy triangle-only Stage records without verified polygon boundaries are conservatively refused by Conway with an explanation to re-add the original; they are not silently merged or overwritten. Fresh extracted SDF triangles remain supported as intentional surface topology.

The user observed warped faces and an uneven silhouette after applying Ambo to a dodecahedron loaded through Object Library/Stage.

| Path | Vertices | Edges | Faces | Largest measured face-plane deviation |
| --- | ---: | ---: | ---: | ---: |
| Original dodecahedron directly into Ambo | 30 | 60 | 32 | approximately 0.0000058 |
| Historical broken Library/Stage → Ambo path | 54 | 108 | 56 | approximately 0.15956 |

The second row exactly matched the counts visible in the user's screenshot.

Cause: the original dodecahedron has 12 pentagonal faces. Its renderer draws these as 36 triangles. Stage conversion stores those rendering triangles as the mesh's face topology. The subsequent Conway operation receives those triangles through `source.faces`, so their internal diagonals become real operator edges. Ambo then constructs extra vertices and substantially nonplanar faces.

A prior palette repair retained/recovered face color groups so Adjacent and Face size color whole panels. It did NOT restore polygon boundary loops for subsequent geometry operations. Passing color tests is therefore not proof that the topology is correct.

### Reproduce in the existing workspace

```sh
pnpm exec tsx scripts/reproduce-graham-stage-ambo.ts
```

This regression check compares direct and staged paths, prints their counts and planarity, and fails if they no longer match. The correct baseline is 30 vertices, 60 edges, and 32 faces. Planarity values are measured in the adapter's normalized coordinate system.

`sdf-workshop/stageTopology.test.ts` checks 23 operator selections and four chains, a second separately staged operation, combined/repeated objects, nonuniform stretch, intentional triangles, legacy refusal, and malformed metadata. Compare to direct operator output rather than assuming every operator intentionally creates a regular or planar polyhedron.

### Requested review

- Propose a small, auditable repair that preserves authoritative polygon loops alongside rendering triangles throughout extraction, stretching, composition, and conversion.
- Before applying Conway, ensure it receives actual polygon faces rather than internal rendering triangles.
- Preserve genuine triangular faces intentionally produced by Snub, Kis, or other operations.
- Where old triangle-only meshes require recovery, explain assumptions and reject ambiguous cases. Do not silently merge unrelated surfaces, disconnected objects, holes, or non-manifold regions.
- Preserve winding, shared vertex indices, object separation, color ancestry, and existing save behavior.
- Do not rewrite Ambo mathematics, add cosmetic smoothing, globally project vertices onto a sphere, or average normals merely to conceal the error.
- Do not silently overwrite saved originals. An already-distorted result may require regeneration from its original source; moving vertices cannot undo incorrect combinatorics.

### Required verification of a proposed fix

Test the complete Library → Stage → Ambo route, not only direct `aD` construction. Compare topology, planarity, boundaries, and rendered output against the direct baseline. Then test a second operator, repeated/combined objects, nonuniform stretch, genuine triangular faces, and a legacy planar triangulated mesh. Keep existing Adjacent, Face size, Fill source, Conway colors, overlay struts, default appearance, and Rotate/two-finger pan behavior intact.

The included color tests verify color behavior, not topology by themselves. Likewise, `check-graham-face-shading.mjs` is a targeted renderer/color diagnostic. The additional topology tests and Stage reproduction verify the geometry handoff.

## Shared Conway-to-lattice module: retained discussion

### Product direction

One reusable geometry module could serve Approximation Again, Heisenberg, Graham Bell, and eventually Flying World. In Flying World, hitting an object could trigger Conway operations on that object.

This direction is a discussion reference, not permission to implement every proposed feature. The immediate review concerns the confirmed Stage topology defect.

### Core contract

- Pure geometry/topology, independent of React, Three.js, Canvas, DOM, audio, flight controls, and host interfaces.
- Accept 2-D or 3-D vertices, struts, and preferably explicit polygon faces.
- Return transformed vertices, real polygon face loops, deduplicated struts, generation information, and source/parent provenance.
- Keep source geometry available; transformations should be deterministic, immutable, and non-destructive.
- Preserve logical polygon topology, not just a palette group identifier, through every host adapter.
- Use a clear public entry point with small internal modules rather than one oversized implementation.

### Host geometry and boundaries

Prefer existing host faces. Heisenberg's Penrose tiles already contain polygon corners.

A 3-D wire skeleton does not uniquely determine its faces. Explicit faces should be the normal 3-D input. Sorting edges in local tangent planes is not a universal reconstruction method.

For planar edge-only graphs, split crossing struts at their intersections before traversing half-edges. Welding coincident endpoints alone is insufficient. Account for disconnected components, holes, winding, dangling edges, and the unbounded region. Removing one largest negative-area loop does not handle every patch.

Define boundary modes such as pin and trim precisely for each operator, supported by worked examples. Do not promise that arbitrary Conway transformations preserve original Penrose or Spectre matching rules: the output may instead be a derived scaffold.

### Operators and existing mathematics

The proposed family includes dual, ambo, truncate, kis, join, gyro, propeller, chamfer, and expand, with explicit recipe order, optional degree filters, and bounded chaining.

Graham Bell's existing Polyhedronisme code carries an MIT license, included in the geometry packet. Inspect dependencies and retain notices before reuse. MIT compatibility does not itself require a clean-room rewrite. Do not assume this packet grants a new license to all custom suite code.

Useful Gemini work would be precise open-boundary definitions, small worked examples, and candidate pure-TypeScript helpers with independently checkable tests—not an unverified rewrite of every operator.

### Performance and testing

A vertex cap alone cannot guarantee 60 FPS. Bound edges, faces, operation depth, and computation too. Use prepared states or a worker for expensive calculations. Avoid narrow integer types that silently overflow large face degrees.

Tests should cover valid winding and face loops, deduplicated struts, deterministic chaining, topology provenance, panel coloring, and the appropriate Euler characteristic for closed solids versus open patches and holes.

### Flying World collision feasibility

Start with individual bounded-complexity objects, not transformations of the entire terrain. A contact-start event advances an object's operator state; a cooldown prevents one sustained contact from firing every physics frame.

Prepare/cache states or compute in a worker. Keep current geometry and collision representation until a replacement is ready, then update coherently. Preserve flight controls, scene organization, and audio routing.

An initial bounded cycle can derive each state from the original shape instead of accumulating operators indefinitely.

Topology-changing operators can change vertex counts, so ordinary one-to-one interpolation is not a general smooth morph solution. An immediate swap or short crossfade is simpler. Continuous geometric morphing needs correspondence or ancestry information.

## Suggested response from Gemini

### Retained future research request

Research a comprehensive library of core and extended Conway operators for cheap, efficient reuse in Flying World and all relevant hosts of the shared lattice/Conway module. Assess actual operator coverage, licenses and retained notices, runtime/dependency costs, and compatibility with planar and 3-D topology. This is a research note, not authorization to start that separate work or replace the existing engine.

### Palette and history follow-up repair

GPU face-color attributes now decode sRGB swatches to linear light before Three renders them; CSS swatches and flat-net colors stay sRGB. Vivid retains its saturation/contrast adjustment and existing lighting. Generated-shape Conway operations now start from the source's recorded face-generation history instead of resetting it to Seed. The generation legend counts distinct displayed polygon faces, marks unused generations, and explains legitimate single-color results and palette reuse. `paletteColorPipeline.test.tsx` covers these behaviors. `scripts/check-graham-palette.mjs` checks actual GPU color readback against exact primary swatches and verifies that normal/Vivid updates reach the real surface renderer.

First explain the Stage topology failure in your own words. Then identify the smallest proposed code changes, assumptions, and tests. Separate confirmed facts from hypotheses. Do not claim that smoothing solves wrong topology or that a size cap guarantees frame rate. Preserve existing mathematics and host behavior unless a change is necessary and justified.
