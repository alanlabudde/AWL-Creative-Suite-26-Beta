# Gemini add-on: retain scaffold line colors as polygon-edge colors

This supplements **Gemini-planar-Conway-brief.txt** and its **planar-conway-source-notes.txt**. Do not replace the main geometry brief. Alan specifically asked how Approximation Again's differently colored scaffold lines could become different-colored polygon edges.

This is a requested design/implementation consideration for the proposed module, not a statement that Conway-derived edge coloring is already implemented in either host. No new host coloring controls have been added for this handoff.

## 1. What Approximation Again currently does

Source: `artifacts/awl-suite/public/approximation-again.html`.

There are several separate coloring mechanisms; do not conflate them.

### A. Existing line-scale / layer colors

The primary scaffold's subharmonic and higher-frequency layers have their own color controls. The inspected Canvas overlay reads:

    gridColSub8, gridColSub4, gridColSub2,
    gridCol1, gridCol2, gridCol3,
    gridCol4, gridCol5, gridCol6

Layers also have stroke width and opacity treatment. These are presentation attributes, not geometric edge lengths or vertex-merging tolerances.

### B. Line-family coloring

`selScaffoldPalette` currently offers:

- 0: Existing line-scale / hierarchy colors.
- 1: Custom binary, 2 colors.
- 2: Painterly 4-color, RYB + orange.
- 3: Painterly 5-color, RYB + green/orange.
- 4: Painterly 5-color, RYB + black/white.
- 5: Seeded random colors by direction.
- 6: Continuous angle spectrum.

For example, the current four-color preset is `#c9483f`, `#e2b84a`, `#3e7193`, `#d77b36`; it is an artist-oriented palette, not idealized RGB primaries.

`scaffoldOverlayFamilyColor(family, familyIndex, paletteMode, mapping)` selects from these rules. Discrete palettes can be mapped by normalized angle or family phase index. Random coloring is derived from stable input keys and `scaffoldPaletteSeed`; the palette reroll explicitly changes that seed. The continuous spectrum is based on normalized angle.

**Convention warning:** `family.angle` describes the scaffold line's NORMAL, not its tangent. The line renderer derives tangent `(-sin(angle), cos(angle))`. A newly generated edge's `atan2(dy, dx)` is a tangent direction. Mixing the two would rotate angle-based color assignment by 90 degrees.

### C. Directional treatment, enabled by layer

`scaffoldOverlayDirectionalColor()` supports hue variation, monochrome/value shading, or a directional palette. It depends on angle, layer, family index and a stored seed. The Random option changes when explicitly enabled/rerolled, not every frame.

In the inspected primary Canvas overlay, precedence is:

1. If that layer's directional option is enabled, apply its directional treatment to the layer base color.
2. Otherwise, use the selected family palette if enabled.
3. Otherwise, use the existing layer color.

Do not assume all these controls are simply multiplied together. The WebGL shader contains corresponding `scaffoldFamilyPaletteColor()` and `scaffoldDirectionalLevelColor()` functions; relevant source is in the companion notes.

### D. Appearance and compositing

Glow, opacity, overlapping strokes and blend/composite modes change the final apparent pixel colors. The current overlay can use operations including screen, source-over, lighter, multiply and difference, depending on controls.

**Do not sample a screenshot to infer an edge's source color.** A pixel at a crossing may be the blend of several strokes and the background. Retain original style parameters/provenance and let the host renderer reproduce appearance.

### E. Polygon fill is a DIFFERENT existing feature

The current app really does have a button labeled **LATTICE POLYGON FILL: OFF**, inside the folding scaffold controls. Its state starts false. It has a Cell coloring selector, opacity and cell-edge-width controls. This is existing detected-cell fill, not a new Conway face-coloring system.

`buildHierarchyFaces()` finds bounded cells; `colorHierarchyFaces()` assigns fill colors from palettes, with adjacency/angle/sequential behavior. Its adjacency mode uses a greedy assignment and reports conflicts; do not promise an exact globally conflict-free coloring for every palette/view.

Line coloring and polygon fill must remain independently controllable. A blue fill does not imply that all of that polygon's boundary edges should become blue.

## 2. The new capability Alan is suggesting

A polygon may have several differently colored sides because each side lies on a differently colored source scaffold line.

Example: a cell bounded by four source segments might keep **red / blue / gold / green** edges around its perimeter, while its interior has a separately chosen fill (or none).

This is more informative than reducing all boundary information to one averaged face color. It also preserves which direction system/layer produced each edge.

Keep three distinct classifications:

1. **Source edge identity/style:** scaffold family, line, layer and original color.
2. **Face identity/style:** source tile/cell, kind, optional fill.
3. **Transformation history:** which operation created a new edge or face.

Do not substitute any one for the others.

## 3. Required provenance and shared-edge rules

Propose minimal metadata such as:

    SourceLineStyle {
      sourceLineId, familyId, sourceNormalAngle, layerId,
      palette/style reference, seed snapshot
    }
    EdgeProvenance {
      sourceLineIds[], parentEdgeIds[],
      birthOperation?, classification: inherited | split | generated | domainBoundary
    }

These names are proposals, not existing exported types.

- One physical shared edge has one canonical record. The two neighboring face loops can refer to it in opposite directions.
- By default both faces must agree on that shared edge's style.
- Draw each physical edge once; drawing it once per face can double opacity/brightness or apparent thickness.
- If coincident original lines have different styles, preserve all source identities and define a deterministic resolution/compositing rule. Do not arbitrarily discard all but one.
- Preserve stable family/line IDs; do not change seeded colors because an operation reorders an array.
- Preserve the originally selected style settings. A CSS color alone cannot reproduce a seeded palette after editing, but provenance alone also needs the relevant settings/seed snapshot.

## 4. Inheritance through operations

### Splitting original edges

When an edge is split by an intersection, T-junction, clipping, or an Ambo midpoint, the collinear descendant portions retain the original edge's source line/style.

### New interior edges

Kis spokes and Ambo midpoint-connection edges generally do not lie on an original scaffold line. Do not falsely label them as inherited original lines.

Propose an explicit separate generated-edge style policy:

- Neutral/new-edge color as a conservative starting option.
- Color by creating operation/generation.
- Optional angle-based recoloring, clearly identified as a new style mapping rather than inherited provenance.

Recommend a default and explain the alternatives; do not silently average surrounding line colors. If deriving a style from multiple parents, retain those parent IDs and state the rule.

The four colored edges in the square example must retain their colors when split. Kis leaves those boundary colors unchanged while its four new spokes use the selected generated-edge policy. In the pinned Ambo example, the eight half-boundary edges retain their four original side styles; the inner diamond edges are newly generated.

## 5. Efficiency and rendering

- Keep the pure geometry core independent of palette UI and rendering libraries. Carry semantic IDs/provenance; use a separate serializable style snapshot/resolver.
- Geometry/topology caches should not be invalidated merely because a swatch, opacity or seed changes. Recolor cached edges rather than rebuilding intersections and faces.
- No fresh random choices each animation frame.
- Batch drawing by resolved edge style where possible.
- Keep edge colors piecewise constant per edge unless a gradient is explicitly chosen; don't unintentionally interpolate them through face interiors.
- Triangulation diagonals are rendering details, not new outline/strut edges.
- Preserve the existing host's line width/opacity/glow controls rather than baking their screen-space appearance into mesh coordinates.
- Treat CSS/base swatches as sRGB; a renderer using linear-light GPU vertex attributes must convert once at its boundary. Do not repeat Graham Bell's already-fixed washed-out-color conversion error.

## 6. What Gemini should add to its response

1. Explain how the existing source style settings are captured by each adapter.
2. Add provenance fields/correspondence needed for per-edge inheritance without coupling the core to the UI.
3. Supply a colored-square Kis/Ambo fixture proving original-side inheritance and deterministic generated-edge styles.
4. Test that a shared edge is resolved/drawn once, rerenders don't change seeded colors, and palette changes don't alter geometry.
5. Keep face fill, edge style and generation coloring as independent concepts.
6. Explicitly separate existing behavior, recommended defaults and unresolved choices.
