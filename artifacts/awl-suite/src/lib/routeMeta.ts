export interface RouteMeta {
  title: string;
  description: string;
}

export const ROUTE_META: Record<string, RouteMeta> = {
  "/conway-way": {
    title: "Conway Way — Grid Transformations | AWL Creative Suite",
    description: "Transfer vector scaffold grids from Approximation Again and explore bounded planar Conway Kis subdivisions.",
  },
  "/licenses": {
    title: "Third-party Licenses & Mathematical References | AWL Creative Suite",
    description: "Software attribution, complete reviewed license notices, and practical mathematical references for the AWL Creative Suite.",
  },
  "/": {
    title: "AWL Creative Suite — Generative Art & Interactive Visual Tools",
    description: "30 browser-based generative art tools: chaotic pendulums, polyform tiling, reaction diffusion, Truchet patterns, strange attractors, halftone, and more. Create and export interactive visual experiments — optimised for iPad.",
  },
  "/raindrop-generator": {
    title: "Rain Tile Meditation | AWL Creative Suite",
    description: "A generative art meditation tool that creates animated rain patterns layered over tiled backgrounds. Raindrops fall, ripple on impact, and collect in slowly evaporating pools, producing a calming visual loop that never repeats exactly.",
  },
  "/app-2": {
    title: "Music / Video | AWL Creative Suite",
    description: "A multimedia companion screen with an embedded YouTube player. Intended as an ambient audio and visual layer you can run alongside the other apps in the suite.",
  },
  "/app-3": {
    title: "the Interlude | AWL Creative Suite",
    description: "An experimental noise animation suite generating GPU-powered Perlin-like visual fields in real time. The animations are procedurally driven — no two loops are identical, and they never settle into a repeating cycle.",
  },
  "/app-4": {
    title: "Trace Edges Deluxe | AWL Creative Suite",
    description: "An edge detection and stylization tool that extracts contours from imported images and renders them as clean traced lines with the feel of technical drawing or architectural linework.",
  },
  "/app-5": {
    title: "Reaction Diffusion | AWL Creative Suite",
    description: "A real-time GPU simulation of the Gray-Scott reaction-diffusion model using WebGL. Two virtual chemicals interact across the canvas, producing coral, fingerprint, and labyrinthine patterns at interactive frame rates.",
  },
  "/app-6": {
    title: "Chaotic Pendulum | AWL Creative Suite",
    description: "A physics simulation of multiple coupled pendulums drawing generative art trails on a torus-wrapped canvas. Includes Gravity Pen n-body orbital mode, Bezier drawing, Rake mode, and Distort fluid warping.",
  },
  "/field-playground": {
    title: "Alexander — Toroidal Field Playground | AWL Creative Suite",
    description: "Explore interactive attraction and repulsion fields in a seamless 2D toroidal space with a warped grid, potential contours, and force-direction overlays.",
  },
  "/contour-helper": {
    title: "Contour Helper | AWL Creative Suite",
    description: "A shared field and contour workbench for exploring attraction, repulsion, source-wave interference, and geometric source clustering.",
  },
  "/app-7": {
    title: "Truchet Tiles | AWL Creative Suite",
    description: "A classic Truchet tile pattern generator. Quarter-circle arcs in randomised orientations produce flowing, continuous curves across the full canvas. Supports 4-way mirror symmetry and PNG export.",
  },
  "/app-8": {
    title: "Jungian Friend | AWL Creative Suite",
    description: "A reflective journaling and archetype exploration tool drawing loosely on Jungian psychology. Surfaces prompts, symbols, and commentary to make unconscious patterns visible. Nothing you type is sent to any server.",
  },
  "/app-9": {
    title: "Public Domain Truchet | AWL Creative Suite",
    description: "A Truchet pattern generator based on classical tile configurations from historical mathematical literature. Grid, color, and symmetry controls match the main Truchet app. All patterns are free to use without restriction.",
  },
  "/app-10": {
    title: "Sweeps 4×4 | AWL Creative Suite",
    description: "A 4×4 grid-based generative sweep pattern tool. Each of the sixteen cells generates a sweeping gradient or arc; small parameter changes cascade across all sixteen cells simultaneously.",
  },
  "/app-11": {
    title: "Truchet Custom 9-Tile | AWL Creative Suite",
    description: "A full-screen 9-tile Truchet pattern creator with a built-in drawing interface. Draw your own tile shape and watch it tessellate live across the 9-cell preview grid. Optimised for iPad with Apple Pencil support.",
  },
  "/app-12": {
    title: "Heat Advisory 12 | AWL Creative Suite",
    description: "A high-intensity generative art app with a strict two-minute session limit. Extended use places significant load on the GPU and CPU — the timer is a thermal protection measure.",
  },
  "/app-13": {
    title: "Ads & Advice | AWL Creative Suite",
    description: "A playful satirical app presenting procedurally generated fake advertisements and unsolicited life advice in the style of late-night infomercials. Entirely fictional — nothing is for sale.",
  },
  "/app-14": {
    title: "Future Pro | AWL Creative Suite",
    description: "A preview of planned premium features for the AWL Creative Suite, marked clearly as coming soon. The suite is actively developed with new tools added on an irregular schedule.",
  },
  "/app-15": {
    title: "Tip | AWL Creative Suite",
    description: "Support the AWL Creative Suite — free, ad-free generative art tools. Tips are the only revenue source for continued development, hosting, and iPad hardware for testing.",
  },
  "/app-16": {
    title: "Substitute Teacher | AWL Creative Suite",
    description: "A pattern substitution system — draw a line segment, define what it gets replaced with, and watch the rule apply recursively across the canvas. A visual implementation of L-system rewriting with RAND probabilistic mode.",
  },
  "/app-17": {
    title: "Mini Shoutbox | AWL Creative Suite",
    description: "A public message board backed by PostgreSQL. Post short messages, see a live visitor counter, and view a Leaflet.js geolocation map of all visitors. XSS-sanitized. The community space of the AWL Creative Suite.",
  },
  "/app-18": {
    title: "Excalidraw | AWL Creative Suite",
    description: "A collaborative whiteboard drawing tool integrated into the AWL Creative Suite.",
  },
  "/app-19": {
    title: "STMP | AWL Creative Suite",
    description: "A stamp-based pattern tool — design a custom stamp shape and apply it repeatedly across the canvas in grids, spirals, or random scatter to build up layered, rhythmic letterpress-style compositions.",
  },
  "/app-20": {
    title: "homeless practically? | AWL Creative Suite",
    description: "An experimental conceptual app exploring themes of transience and impermanence. Minimal dark aesthetic with subtle animations. No export, no presets — just the present moment.",
  },
  "/app-21": {
    title: "Mosaic Ripple Looper | AWL Creative Suite",
    description: "Import any image and transform it into a seamlessly looping 7-second water ripple animation. Adjustable waveform, color modes, tiling preview, and direct MP4 export via the iOS share sheet.",
  },
  "/app-23": {
    title: "chez a.w.l. | AWL Creative Suite",
    description: "A personal digital studio corner maintained by the creator. Curated content including current works in progress, experiments, and notes. Check in periodically — the contents change without notice.",
  },
  "/app-24": {
    title: "Effects Lab | AWL Creative Suite",
    description: "A standalone photo effects darkroom. Apply Mezzotint, Noise, Dithering, Silhouette, Glow, Solarization, HSL Shift, Channel Remap, and more to any imported image. Effects are composable and update in real time.",
  },
  "/app-25": {
    title: "Custom Halftone | AWL Creative Suite",
    description: "A CMYK halftone renderer with a built-in 64×64 stamp drawing pad. Design any halftone dot shape, separate any photo into C/M/Y/K channels, and export. Canvas area clamped to 16MP for iOS compatibility.",
  },
  "/app-26": {
    title: "Ratio Hunter | AWL Creative Suite",
    description: "A geometric rep-tile discovery engine running thousands of trials per second in a Web Worker. Searches for polygons that can be dissected into smaller copies of themselves across triangular, square, and golden-ratio lattices.",
  },
  "/app-27": {
    title: "Stranger Tractors | AWL Creative Suite",
    description: "A live gallery of ten strange attractors — Lorenz, Rössler, Halvorsen, and more — rendered as accumulated glow-point trails using RK4 integration. Per-attractor parameter sliders and science cards included.",
  },
  "/app-28": {
    title: "Voronoi Tiler | AWL Creative Suite",
    description: "Full-screen seamless recursive Voronoi diagrams on a torus, with golden-ratio angle bias. Depth 1–7 recursion, fillet radius, adjustable seeds, and JPEG export via iOS share sheet.",
  },
  "/app-29": {
    title: "Motion Loop Studio | AWL Creative Suite",
    description: "Apply rotation, zoom, sine-wave translation, and circular drift to any tiled image for seamless video loops. Eight composable glitch effects. Records one exact loop at up to 16 Mbps.",
  },
  "/app-30": {
    title: "GIFS Engine | AWL Creative Suite",
    description: "A thermodynamic geometric discovery engine using simulated annealing to find self-tiling shapes. Tracks Heesch numbers, supports four lattice geometries, and saves discoveries to a local library.",
  },
  "/app-31": {
    title: "Heesch Rings | AWL Creative Suite",
    description: "Computes the Heesch number of any polyomino — how many complete concentric rings of identical copies can surround a central seed before packing fails. Uses backtracking exact-cover search with a 3-second per-ring budget.",
  },
  "/app-32": {
    title: "Reptile Hunter — Polyform Packer | AWL Creative Suite",
    description: "Draw any polyform on a square, triangle, or hex lattice, then pack it with frontier-BFS greedy packing. Toroidal tile mode produces mathematically seamless tiles — share direct to iOS Rep-Tile. DSatur adjacency colouring included.",
  },
  "/app-36": {
    title: "Semi Custom Fractal | AWL Creative Suite",
    description: "A WebGL fractal engine with swappable formula slots (18 operations on z, 5 c-combinators, 8 extra ingredients), 6 mutation behaviour toggles, click-to-zoom journey recorder, cinematic playback, high-res video export, and square tessellation mosaic mode.",
  },
  "/app-37": {
    title: "Coupled Compound Harmonograph | AWL Creative Suite",
    description: "A tiling compound-pendulum harmonograph with FM-style frequency coupling between two arms. Draws incrementally onto a seamless torus-wrapped canvas displayed as a 3×3 tiling. Blend modes, speed-mapped line weight and colour, golden-ratio dashes, and region flood-fill coloring.",
  },
  "/app-39": {
    title: "Heisenberg Lattice | AWL Creative Suite",
    description: "A GPU raymarcher built on Heisenberg-Ising thermodynamic spin fields and aperiodic Conway-Danzer quasicrystalline lattices. Perspective and orthographic camera modes, 3×3 tiling preview, photo texture mapping, and native-resolution JPEG export.",
  },
  "/dini-surface-editor": {
    title: "Graham Bell | AWL Creative Suite",
    description: "Explore Dini, pseudosphere, and Klein-bottle surfaces alongside polyhedra, toroidal projections, and interactive 3D forms.",
  },
  "/flying-world": {
    title: "Flying World | Graham Bell",
    description: "Steer a weather balloon through a Three.js and Rapier world with visible wind, a rising thermal, and rolling geometric solids.",
  },
  "/holographic-automata": {
    title: "Holographic Automata | AWL Creative Suite",
    description: "A toroidal glyph automaton where nine square tile species connect through matching vertices, transform under local support and starvation, and evolve across a seamless 16:9 rectangle.",
  },
  "/fluid-paint": {
    title: "Fluid Paint | AWL Creative Suite",
    description: "A copy-in test of David Li's GPU-driven Fluid Paint, with a simulated bristle brush, fluid pigment, and adjustable paint controls.",
  },
  "/crystal-singing-bowls": {
    title: "Crystal Singing Bowls | AWL Creative Suite",
    description: "An isolated copy-in test of Olivier Giulieri's Web Audio crystal bowl synthesizer, with its original tuning, bowl, journey, and sound bath controls.",
  },
  "/isohedral-demo": {
    title: "TactileJS Isohedral Tiling Demo | AWL Creative Suite",
    description: "An isolated preview of TactileJS's original periodic isohedral tiling demos, including its touch-oriented editor and SVG export.",
  },
  "/zzfxmod26": {
    title: "ZZFXMOD26 Sound Workshop | AWL Creative Suite",
    description: "Design, audition, and export ZzFX sound patches, import local audio, play a touch keyboard, and sequence ZzFXM patterns.",
  },
};

export function getRouteMeta(pathname: string): RouteMeta {
  return ROUTE_META[pathname] ?? ROUTE_META["/"];
}
