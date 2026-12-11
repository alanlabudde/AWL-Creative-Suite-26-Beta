# Graham Bell SDF Workshop — phase one

The window consumes the existing object set without changing it. Recipes are assigned
round-robin to cage nodes (counts determine the sequence). Active nodes contribute equal
weights to a common, centered sampling domain. Cage geometry displays those assignments;
this phase evaluates the blend at the cage center, not an interactive spatial weight field.

Closed mesh sources are size-normalized, with XYZ stretch applied once. Signed distances
use BVH nearest-surface queries and parity scanlines. Welded edge checks reject open and
non-manifold inputs explicitly; this does not prove a mesh is free of self-intersections.
The default blender averages distances, while Blur separately filters the field.
Blur 0 means unfiltered interpolation, not a guarantee of sharp corners.

Grid generation and extraction run in a worker. Source fields are cached within that
worker with a 24 MiB limit; cancellation is cooperative between slices. Dragging either
slider requests a 24-grid draft, followed by the chosen 24–64 grid on release.
Cloud Painting draws soft points on the same extracted surface, not a volumetric fluid.

Send to Stage explicitly adapts the triangles to PolyhedronRenderData without starting
physics or adding a bounce-test floor. The existing bounce test remains a separate,
manual action and uses one approximate convex hull when requested. Sending intentionally
replaces the currently displayed geometry and stops the active scene simulation, but
does not change the selected object set. Sent meshes are in-memory editor-session data,
not saved recipes; a page reload does not preserve them.

The phase-two extension point is `SdfBlender`: the worker calls the default implementation,
independently of conversion, smoothing, extraction, and rendering. Replace that
implementation when the future Fuzzy Helper's rules are defined.

Geometry checks:

    pnpm exec tsx artifacts/awl-suite/src/pages/surface-editor/sdf-workshop/engine.test.ts

## Third-party notices

Uses Three.js (including its MarchingCubes addon), MIT, copyright 2010–2026 three.js
authors; and three-mesh-bvh, MIT, copyright 2018 Garrett Johnson. These libraries are
dependencies, not copied applications. Full notices follow.

MIT License

Copyright (c) 2018 Garrett Johnson
Copyright (c) 2010–2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
