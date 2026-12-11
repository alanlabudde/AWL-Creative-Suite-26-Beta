import kolamNotice from "../pages/app6/kolam/THIRD_PARTY_NOTICES.md?raw";

export const softwareNotice = kolamNotice;

export const creditedSources = [
  {
    title: "Kolam Maker",
    author: "Olivier Giulieri · Copyright © 2026",
    license: "MIT",
    url: "https://github.com/evoluteur/kolam-maker",
    use: "Adapted mirror-curve grid construction, path tracing, and pattern controls in Chaotic Pendulum’s Kolam mode. Modified for the suite’s painting tools and bounded or toroidal drawing.",
  },
  {
    title: "Enso Maker",
    author: "Olivier Giulieri · Copyright © 2026",
    license: "MIT",
    url: "https://github.com/evoluteur/enso-maker",
    use: "Adapted the 46-bristle path and speed-responsive dry-streak brush approach for Chaotic Pendulum’s manual Canvas drawing, with a separate pointer-drag guide and toroidal, high-resolution rendering.",
  },
  {
    title: "Celtic Knot Maker",
    author: "Olivier Giulieri · Copyright © 2026",
    license: "MIT",
    url: "https://github.com/evoluteur/celtic-knot-maker",
    use: "Reference for the mirror-curve over/under rule used by optional Kolam weaving. The suite adds continuous adjustable outlines and its existing color, dash, and width styles.",
  },
  {
    title: "Reaction Diffusion Playground",
    author: "Jason Webb · bundled project",
    license: "CC BY-NC-SA 4.0",
    url: "https://github.com/jasonwebb/reaction-diffusion-playground",
    use: "The suite includes a local copy of this project with a CC BY-NC-SA 4.0 license file. It is not an MIT-licensed source. Noncommercial, attribution, and share-alike conditions require attention when distributing or reusing the included work. Inclusion here is a notice, not a grant of commercial permission.",
  },
  {
    title: "Cosmodial Sky Atlas",
    author: "Frank Force · KilledByAPixel",
    license: "MIT application + separately licensed assets/data",
    url: "https://github.com/KilledByAPixel/Cosmodial",
    use: "The complete standalone atlas is included at /cosmodial. Its application code is MIT; its star and deep-sky datasets, constellation lines, and astronomy textures retain their original licenses. Full upstream notices are included with the copied app.",
  },
  {
    title: "AlgebraicSubstitutionTiling — RhoQuad",
    author: "Ed Pegg Jr. · Wolfram Function Repository",
    license: "CC BY 4.0",
    url: "https://resources.wolframcloud.com/FunctionRepository/resources/AlgebraicSubstitutionTiling",
    use: "Adapted the published RhoQuad construction for the plastic-ratio tiling in Heisenberg Lattice. Changes include conversion of signed-square coordinates to Cartesian coordinates, TypeScript recursion, lineage coloring, and camera framing. This is an adaptation, not the original resource.",
  },
  {
    title: "Modulo Krinkle tiling",
    author: "David Ryan",
    license: "MIT",
    url: "https://github.com/davidryan59/davidryan59.github.io/tree/main/app/tiles/krinkle",
    use: "Adapted the parameterized integer-lattice tile generator for viewport-chunked Web Worker generation and GPU rendering. Spiral-aware color maps are additional artwork controls; the published generator's MIT notice is included in Third-Party Licenses.",
  },
  {
    title: "Aperiodic Pairs gallery",
    author: "David Ryan",
    license: "MIT",
    url: "https://github.com/davidryan59/davidryan59.github.io/tree/main/app/aperiodic-pairs",
    use: "Adapted the gallery's source-backed Penrose kite/dart and rhomb rules, Ammann A2 substitution, Trilobite/Crab chair arrangement, solved Taylor–Socolar patch, and two-shape Spectre patch. The gallery's MIT notice is included in Third-Party Licenses.",
  },
  {
    title: "Flowsnake coordinate recurrence",
    author: "Patrick Surry",
    license: "CC BY 4.0",
    url: "https://patricksurry.github.io/posts/flowsnake/",
    use: "Coordinate recurrence referenced by the hexagonal center-path construction in Heisenberg Lattice. Adapted to the suite’s path, camera, and painting systems.",
  },
];

export interface MathReference {
  title: string;
  category: string;
  apps: string;
  appPath: string;
  idea: string;
  hint: string;
  caution?: string;
  sourceLabel: string;
  sourceUrl: string;
}

export const mathReferences: MathReference[] = [
  {
    title: "Kolam mirror curves & Celtic weaving", category: "Paths & knots",
    apps: "Chaotic Pendulum · Kolam", appPath: "/app-6",
    idea: "A crossing continues straight, or a break reconnects the strands into turns. The same grid can be drawn as a Kolam line or as an alternating over/under ribbon.",
    hint: "Keep the same seed while changing turn density, symmetry, or painting styles. Use Redraw same Kolam to compare styles without generating a new pattern.",
    caution: "The weave follows designed grid crossings. Strong jitter or very wide strokes can create extra overlaps that are not knot crossings.",
    sourceLabel: "Celtic Knot Maker — construction explanation", sourceUrl: "https://github.com/evoluteur/celtic-knot-maker#how-it-works",
  },
  {
    title: "Toroidal wrapping", category: "Geometry",
    apps: "Chaotic Pendulum and tileable drawing tools", appPath: "/app-6",
    idea: "Opposite edges of a rectangular domain are identified: x wraps modulo the width, and y wraps modulo the height. A path can leave one side and return from the other.",
    hint: "For seamless artwork, compare opposite edges. The pattern, stroke width, and any noise or jitter must agree across the seam.",
    sourceLabel: "Torus — mathematical background", sourceUrl: "https://mathworld.wolfram.com/Torus.html",
  },
  {
    title: "Chaos & coupled pendulums", category: "Dynamics",
    apps: "Chaotic Pendulum", appPath: "/app-6",
    idea: "Coupled nonlinear motion can be highly sensitive to initial conditions. Similar starting states can produce very different trajectories over time.",
    hint: "Change one motion parameter at a time and compare trails. In pendulum mode, speed-driven width uses actual motion; static Kolam instead uses curvature and straight-run grading.",
    caution: "Chaotic does not mean random, and a finite drawing is not proof of non-repetition.",
    sourceLabel: "Double pendulum", sourceUrl: "https://mathworld.wolfram.com/DoublePendulum.html",
  },
  {
    title: "Golden ratio & rhythmic spacing", category: "Ratios & tilings",
    apps: "Chaotic Pendulum · Heisenberg Lattice", appPath: "/app-6",
    idea: "φ = (1 + √5)/2 ≈ 1.618034. It appears in Penrose geometry and can also be used as a ratio between drawing intervals.",
    hint: "In Kolam, alternating colors divide the path into colored lengths; dash mode creates actual gaps. The φ scale controls the interval size, not the line width.",
    caution: "Using golden-ratio intervals does not turn an arbitrary pattern into a Penrose tiling.",
    sourceLabel: "Golden ratio", sourceUrl: "https://mathworld.wolfram.com/GoldenRatio.html",
  },
  {
    title: "Plastic number & RhoQuad", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "The plastic number ρ ≈ 1.324718 is the real root of ρ³ = ρ + 1. RhoQuad uses a specific algebraic substitution—not simply angles chosen from that number.",
    hint: "Use hierarchical coloring to see parent/child structure, and compare generations without changing the camera.",
    caution: "A nonperiodic substitution patch is not made by repeating one rectangular image. A ratio alone does not specify a tiling.",
    sourceLabel: "Ed Pegg Jr. — AlgebraicSubstitutionTiling", sourceUrl: "https://resources.wolframcloud.com/FunctionRepository/resources/AlgebraicSubstitutionTiling",
  },
  {
    title: "Modulo Krinkle fans and arrangements", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "A parameterized plane built from an integer-lattice tile with fan, repeating, and grain-boundary arrangements. The same tile has periodic arrangements, so the non-periodic fan is not an aperiodic monotile.",
    hint: "Start with the published (3, 7, 14) fan and compare verified fan arms with visual spiral fields and radial colors.",
    caution: "Verified arm colors use exact fan-turn lineage only for offset-free fan arrangements with a published arm count. Other arrangements retain visual spiral-field coloring.",
    sourceLabel: "David Ryan — Modulo Krinkle generator", sourceUrl: "https://github.com/davidryan59/davidryan59.github.io/tree/main/app/tiles/krinkle",
  },
  {
    title: "Aperiodic matching-rule pairs", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "Penrose, Ammann A2, Trilobite/Crab, Taylor–Socolar, and Spectre systems use specific substitution or matching rules. The defining rules—not a similar-looking repeated patch—are what preserve their nonperiodic structure.",
    hint: "Switch families to compare the distinct tile shapes and matching mechanisms; in Trilobite/Crab, enable parent chairs to see the larger hierarchical scaffold.",
    caution: "Each gallery patch is a bounded construction, not a claim that every displayed finite patch independently proves the full infinite tiling.",
    sourceLabel: "David Ryan — Aperiodic Pair Gallery (MIT)", sourceUrl: "https://drbuild.uk/app/aperiodic-pairs/index.html",
  },
  {
    title: "Superplastic χ & the √χ triangle", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "In this construction, χ ≈ 1.220744 is the positive root of χ⁴ = χ + 1. Ed Pegg Jr.’s SqrtChi family divides a parent triangle into eight similar children.",
    hint: "Recursive palettes reveal ancestry. Compare the larger area classes first: the source construction refines the currently largest triangles rather than subdividing every leaf together.",
    caution: "The displayed finite triangular patch is not, by itself, a proven plane-wide placement rule. χ and the ordinary plastic number ρ are different.",
    sourceLabel: "Ed Pegg Jr. — Shattering the Plane (2019)", sourceUrl: "https://blog.wolfram.com/2019/03/07/shattering-the-plane-with-twelve-new-substitution-tilings-using-2-phi-psi-chi-rho/",
  },
  {
    title: "Penrose & Danzer substitutions", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "Penrose constructions use fivefold geometry and the golden ratio. The Danzer triangle family here uses angles based on π/7 and three triangle types. They are distinct rule systems.",
    hint: "Color by tile type to compare shapes, or by ancestry to reveal the recursive hierarchy. More generations increase detail quickly.",
    caution: "Do not infer the substitution rules from a color palette or from a similar-looking triangle.",
    sourceLabel: "Tilings Encyclopedia — substitution families", sourceUrl: "https://tilings.math.uni-bielefeld.de/",
  },
  {
    title: "Silver Chairs & Ammann Chair", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "The two Silver Chair dissections use q = √2 − 1, the reciprocal of the silver ratio 1 + √2. Ammann Chair is a separate two-prototile construction with √φ inflation.",
    hint: "Inspect a single recursive parent before extending the view. Diagonal overlays reveal several generations at once; depth-dependent width helps distinguish them.",
    caution: "Dissecting one chair correctly does not automatically establish how larger chairs fit across the entire plane.",
    sourceLabel: "Tilings Encyclopedia", sourceUrl: "https://tilings.math.uni-bielefeld.de/",
  },
  {
    title: "Sphinx rep-tile", category: "Ratios & tilings",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "A Sphinx is a concave shape made from six equilateral triangles. In its Rep-4 subdivision, four half-scale copies fit inside one parent.",
    hint: "Ancestry palettes make the nested structure visible. Center paths are a separate layer: a valid dissection does not guarantee a noncrossing center-visit order.",
    sourceLabel: "Rep-tiles", sourceUrl: "https://mathworld.wolfram.com/Rep-Tile.html",
  },
  {
    title: "Hilbert-type paths & Bézier smoothing", category: "Paths & knots",
    apps: "Heisenberg Lattice", appPath: "/app-39",
    idea: "Recursive traversal orders can visit cell centers in square, triangular, or hexagonal constructions. Bézier segments replace angular joins with curves.",
    hint: "Compare straight and smoothed paths at the same depth. Increase stroke width independently if you want a bold ribbon.",
    caution: "A noncrossing mathematical centerline can still have overlapping thick strokes. Not every center-visiting path is a classical Hilbert curve.",
    sourceLabel: "Hilbert curve", sourceUrl: "https://mathworld.wolfram.com/HilbertCurve.html",
  },
  {
    title: "Complex iteration & Collatz extensions", category: "Dynamics",
    apps: "Semi Custom Fractal", appPath: "/app-36",
    idea: "Fractal images are built by repeatedly applying a map such as z ← f(z) + c. Trigonometric functions, conjugation, and formula sequencing change that orbit. A complex Collatz extension is different from the integer sequence.",
    hint: "Start from a known preset and change one formula or modifier at a time. Check the camera and palette before interpreting a dark image as a broken equation.",
    caution: "Logarithms and fractional powers introduce branch choices. Escape limits and floating-point precision affect the image.",
    sourceLabel: "Collatz problem", sourceUrl: "https://mathworld.wolfram.com/CollatzProblem.html",
  },
  {
    title: "Gray–Scott reaction diffusion", category: "Fields & color",
    apps: "Reaction Diffusion · Semi Custom Fractal", appPath: "/app-5",
    idea: "Two interacting fields diffuse and react. Feed and removal rates can produce spots, stripes, waves, and maze-like structures.",
    hint: "Keep a useful starting state, then make small feed/kill changes. Scale, time step, and diffusion interact, so changing them together makes comparisons difficult.",
    sourceLabel: "Karl Sims — Reaction-Diffusion Tutorial", sourceUrl: "https://www.karlsims.com/rd.html",
  },
  {
    title: "Perlin noise & hierarchical palettes", category: "Fields & color",
    apps: "Heisenberg Lattice and procedural color tools", appPath: "/app-39",
    idea: "Coherent noise changes smoothly through space. Hierarchical color instead follows tile ancestry; the two methods can be combined but describe different relationships.",
    hint: "Change noise scale to control the size of color regions. Keep the seed fixed when comparing palettes so geometry and color structure remain comparable.",
    caution: "An ordinary noise field is not automatically periodic. Seamless output needs a periodic construction or matched boundary sampling.",
    sourceLabel: "Ken Perlin — Improving Noise", sourceUrl: "https://mrl.cs.nyu.edu/~perlin/paper445.pdf",
  },
  {
    title: "Voronoi cells & vertex rings", category: "Geometry",
    apps: "Snap Voronoi · Heisenberg Lattice", appPath: "/app-39",
    idea: "A Voronoi cell contains locations closest to one seed. Vertex rings ask a different question: which other vertices lie near a circle’s circumference?",
    hint: "Treat ring radius and ring line width as independent controls. Compare counts in source geometry rather than letting camera zoom change the result.",
    caution: "Circumference hits are not the same as counting every vertex inside a disk.",
    sourceLabel: "Voronoi diagram", sourceUrl: "https://mathworld.wolfram.com/VoronoiDiagram.html",
  },
  {
    title: "Truchet tiles", category: "Ratios & tilings",
    apps: "Truchet Tiles", appPath: "/app-7",
    idea: "A small set of tile motifs can form large networks when their orientations are varied across a grid. Local arc connections create global paths and loops.",
    hint: "Compare random orientations with mirror symmetry using the same tile motif. A simple quarter-circle tile can produce surprisingly different large-scale structures.",
    caution: "A historically old mathematical motif and a modern implementation of it are different things: the latter can still carry a software license.",
    sourceLabel: "Truchet tiling", sourceUrl: "https://mathworld.wolfram.com/TruchetTiling.html",
  },
  {
    title: "Strange attractors", category: "Dynamics",
    apps: "Coupled Compound Harmonograph", appPath: "/app-37",
    idea: "An iterated map or differential equation can settle into a structured set of trajectories without converging to a single point. Density and motion-derived colors emphasize different aspects of the same orbit.",
    hint: "Let enough points accumulate before judging a parameter change. Compare density coloring with speed, acceleration, or local sensitivity rather than assuming they measure the same thing.",
    sourceLabel: "Strange attractor", sourceUrl: "https://mathworld.wolfram.com/StrangeAttractor.html",
  },
  {
    title: "Lenia & continuous cellular automata", category: "Fields & color",
    apps: "Holographic Automata", appPath: "/holographic-automata",
    idea: "A neighborhood kernel averages a continuous field, and a growth rule updates it. Small changes in kernel shape, growth range, or time step can change whether patterns move, stabilize, spread, or disappear.",
    hint: "Keep a surviving seed and adjust one growth parameter at a time. Kernel geometry and display color are separate: hiding visible glyphs need not remove their influence from the field.",
    caution: "A visually lifelike pattern is an emergent simulation, not a biological model by default.",
    sourceLabel: "Bert Wang-Chak Chan — Lenia", sourceUrl: "https://chakazul.github.io/lenia.html",
  },
  {
    title: "Wave scaffolds & interference", category: "Fields & color",
    apps: "Ammann Approximation / Approximation Again", appPath: "/app-40",
    idea: "Superimposed directional waves create peaks, troughs, nodes, and interference structures. The chosen line families, phases, and harmonics control their organization.",
    hint: "Reduce the scaffold density to see individual line families. Compare line coloring, blending, and polygon filling as separate layers, and use zero line width to inspect fills alone where supported.",
    caution: "A quasiperiodic-looking interference field is not automatically an exact substitution tiling. High fold counts can also exceed the device’s practical rendering limits.",
    sourceLabel: "Wave interference", sourceUrl: "https://en.wikipedia.org/wiki/Wave_interference",
  },
  {
    title: "Chladni figures & cymatics", category: "Fields & color",
    apps: "Research reference", appPath: "/",
    idea: "Grains on a vibrating plate tend to collect near nodal lines. Plate shape, boundary conditions, and vibration modes determine the pattern.",
    hint: "A new plate shape needs appropriate mode solutions or a numerical solver; cropping a square pattern into a Sphinx outline is not the same physics.",
    caution: "Cymatics is listed here as a research source, not as a claim that its code has been incorporated. Enso brush work is also a future reference, not an installed feature.",
    sourceLabel: "Olivier Giulieri — Cymatics", sourceUrl: "https://github.com/evoluteur/cymatics",
  },
];
