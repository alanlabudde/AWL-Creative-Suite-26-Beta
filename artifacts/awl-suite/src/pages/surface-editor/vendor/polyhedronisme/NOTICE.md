This directory contains the geometry and Conway-operator source from
`levskaya/polyhedronisme`, pinned to commit
`dd5f304adf967564232e60ab8072bc5f381ae600`.

The included source is licensed under the MIT License; see `LICENSE`.
The upstream project's explanatory text is separately licensed CC-BY and is
not included here. The original standalone viewer and its UI are not included.

Changes for this studio: the recipe parser is supplied by
`../polyhedronAdapter.ts`; the upstream math modules generate the polyhedron
data, which is converted into buffers for the studio's existing Three.js
renderer.
