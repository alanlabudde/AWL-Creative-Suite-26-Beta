import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEffect, useRef, useState } from "react";
import { thermalMonitor, type ThermalMetrics } from "@/lib/thermalMonitor";
import { ThermalIndicator } from "@/components/thermal-indicator";
import { useTipFlash } from "@/hooks/useTipFlash";
import { useInsider } from "@/hooks/useInsider";
import { AlertTriangle, CloudOff, Copy, ExternalLink, HelpCircle, Home as HomeIcon, LayoutGrid, List, Lock, LockOpen, Star, Thermometer, Trash2, WifiOff } from "lucide-react";
import { clearHeavyCache, formatBytes } from "@/lib/utils";

// Blink duration after a fresh deploy (5 minutes)
const BLINK_WINDOW_MS = 5 * 60 * 1000;

function BuildStamp() {
  const [info, setInfo] = useState<{ label: string; fresh: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/version")
      .then(r => r.json())
      .then((data: { buildTime: string }) => {
        const d = new Date(data.buildTime);
        const fresh = Date.now() - d.getTime() < BLINK_WINDOW_MS;
        const dateStr = d.toLocaleDateString("en-US", { year: "numeric", month: "2-digit", day: "2-digit" });
        const timeStr = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
        setInfo({ label: `v${dateStr} · ${timeStr}`, fresh });
      })
      .catch(() => {});
  }, []);

  if (!info) return null;

  return (
    <span
      className="text-[10px] tracking-widest font-mono text-slate-500"
      style={info.fresh ? { animation: "random-blink 1.2s ease-in-out 8" } : undefined}
    >
      {info.label}
    </span>
  );
}

function appHelpRoute(name: string): string {
  if (name === "Approximation Again App") return "/approximation-again.html";
  if (name.startsWith("Ammann Approximation")) return "/ammann-approximation.html";
  if (name === "Alexander") return "/field-playground";
  if (name === "Contour Helper") return "/contour-helper";
  if (name === "Fluid Paint") return "/fluid-paint";
  if (name === "Crystal Singing Bowls") return "/crystal-singing-bowls";
  if (name === "Isohedral Tile Demo") return "/isohedral-demo";
  if (name === "ZzFX Sound Designer") return "/zzfx/index.html";
  if (name === "ZZFXMOD26") return "/zzfxmod26";
  if (name === "SAMMY") return "/sammy-speech/";
  if (name === "Star Atlas") return "/cosmodial/index.html";
  const m = name.match(/\(app-(\d+)\)/);
  return m ? `/app-${m[1]}` : "/raindrop-generator";
}

const APP_HELP: { name: string; displayName?: string; accent: string; paras: string[] }[] = [
  {
    name: "Rain Tile as-is Meditation",
    accent: "text-yellow-400",
    paras: [
      "A generative art meditation tool that creates animated rain patterns layered over tiled backgrounds. Raindrops fall, ripple on impact, and collect in slowly evaporating pools, producing a calming visual loop that never repeats exactly.",
      "The control panel lets you adjust raindrop count, fall speed, pool size, evaporation rate, tile style, grid size, and color palette. Oracle Bone Script and Hobo Signs fonts are permanently bundled as tile symbols, adding layers of ancient visual texture to the pattern.",
      "Preset collections can be saved, loaded, and deleted. Bundled master presets are permanent and cannot be overwritten. The undo/redo system stores up to 24 hours of parameter history in localStorage so you can step backward through an entire session.",
      "Export the current frame as a PNG using the share button. On iOS the native share sheet appears, letting you save directly to Photos or send elsewhere. The export captures the full canvas at the current resolution.",
    ],
  },
  {
    name: "Music / Video (app-2)",
    accent: "text-blue-400",
    paras: [
      "A multimedia companion screen with an embedded YouTube player. Intended as an ambient audio and visual layer you can run alongside the other apps in the suite.",
      "The interface is intentionally minimal — just the video player in a full-screen layout. All playback controls (volume, seek, quality) come from the YouTube player itself.",
      "Navigate away from the page and the video keeps playing in the background until you explicitly pause or return to stop it. Best used as a music source during longer creative sessions.",
      "Load any YouTube URL by pasting it into the input field. The player accepts standard YouTube watch links, short youtu.be links, and embed URLs.",
    ],
  },
  {
    name: "the Interlude (app-3)",
    accent: "text-blue-300",
    paras: [
      "An experimental noise animation suite generating GPU-powered Perlin-like visual fields in real time. The animations are procedurally driven — no two loops are identical, and they never settle into a repeating cycle.",
      "Interactive sliders control noise frequency, amplitude, scroll speed, and color palette. Changes take effect immediately without interrupting the current animation frame. A YouTube embed sits alongside the visual field so you can layer ambient music or video with the noise.",
      "The suite includes several animation modes selectable from the panel — each mode uses a different noise function or color mapping, producing results that range from foggy and atmospheric to sharp and crystalline.",
      "Designed as a rest space between more active creative sessions. The animations are intentionally hypnotic — low stimulus, high immersion. Use the freeze control to hold a particularly beautiful frame.",
    ],
  },
  {
    name: "Trace Edges Deluxe (app-4)",
    accent: "text-slate-300",
    paras: [
      "An edge detection and stylization tool that extracts contours from imported images and renders them as clean traced lines. The output has the feel of a technical drawing or architectural linework.",
      "The button on the home screen blinks and disappears periodically — this is intentional behavior, not a bug. It reflects the transient nature of the tool's output, which changes every time you apply it.",
      "Edge sensitivity, line weight, threshold, and color are all adjustable from the control panel. Higher threshold values produce sparser, bolder edges; lower values pick up subtle gradients and fine detail.",
      "Export the traced result as a PNG. Works best with high-contrast source images. Try feeding output from other apps in the suite back into this one for multi-pass effects.",
    ],
  },
  {
    name: "Reaction Diffusion (app-5)",
    accent: "text-cyan-400",
    paras: [
      "A GPU experiment based on the Gray-Scott reaction-diffusion model. Two virtual fields, U and V, spread and react over time, which can produce spots, stripes, worms, spirals, and maze-like patterns.",
      "The main controls are feed rate, kill rate, diffusion rates, and seed strength. Small numerical changes can move the simulation into a completely different pattern family, so it is more of a laboratory than a predictable drawing tool.",
      "This is a work in progress and it is genuinely hard to use. The fields run continuously through ping-pong GPU textures, and clicking the canvas injects new V material into the current state. It is not a polished or beginner-friendly app yet.",
      "Seed starts a new field. Export saves the current frame as a PNG.",
    ],
  },
  {
    name: "Chaotic Pendulum (app-6)",
    accent: "text-orange-400",
    paras: [
      "A physics simulation of multiple coupled pendulums drawing trails on a torus-wrapped canvas. Each pendulum swings under gravity and transfers angular momentum to the next in the chain, producing chaotic trajectories that are exquisitely sensitive to initial conditions and never repeat. Tap the canvas once to pause or resume; double-tap to open the control panel.",
      "The control panel is organized into sections. Drawing controls cover line width, opacity, blend mode, fade rate, and line cap style. Color modes include flat color, gradient cycling between two user-chosen colors, alternating complementary colors, speed-mapped brightness, velocity-mapped line width, and golden ratio color intervals per pendulum. Jitter sliders add organic noise displacement to each drawn point. Rake mode replicates the drawing path across multiple parallel tines, like dragging a garden rake through wet paint — each tine draws its own synchronized trail.",
      "Selective Blur applies zone-based softening independently to shadows, midtones, and highlights. Glow overlays a luminance-gated blurred halo on bright areas. Colour Bloom spreads a chosen color outward as a radial halo — use the eyedropper to sample from the canvas or pick manually. Bezier mode lets you draw smooth curves by hand directly on the canvas; these paths are stored and replay as the drawing source. Pen Up/Down pauses canvas marks while physics keeps running, useful for repositioning without drawing a trail.",
      "Gravity Pen mode replaces pendulum physics with a full n-body orbital simulation. Tap inside the torus to spawn moons that orbit the gravity nodes. Drag the gold rings to reposition nodes at any time — even while the simulation runs. Each node and moon displays a mass ring scaled by the logarithm of its mass: gold for positive (attractive) nodes, black for negative (repulsive) nodes. Moons at default mass show crosshairs; higher mass moons show growing rings. Tap any node or moon to select it and adjust its mass or toggle its sign.",
      "Distort mode warps the existing canvas trails by injecting directional velocity into a fluid warp field as you drag across the canvas. When active simultaneously with Gravity Pen, moon orbital movement feeds directly into the warp field instead of drawing trails, creating fluid distortions driven by the physics simulation. The draggable pendulum anchor shifts the pivot point of the entire pendulum system — drag the gold ring handle to offset it, or press Reset Anchor to return it to center.",
      "Speed runs from 0.1× to 3× real time via the Speed slider. All parameter changes are captured in a persistent undo/redo history that survives page refresh for up to 24 hours in localStorage. The overlay canvas — which shows node rings, moon dots, and pendulum arms — is separate from the drawing canvas and is never included in exports. Export the drawing canvas at any time as a high-resolution PNG.",
    ],
  },
  {
    name: "Alexander",
    accent: "text-red-400",
    paras: [
      "Alexander is a Matter.js-powered toroidal physics playground. Drag circles, boxes, chamfered boxes and concave compound bodies through attraction and repulsion fields. Try collisions across opposite edges, tune physical properties, explore field overlays and save square or HDTV JPEGs.",
      "The visualization distinguishes equal-potential contours from force direction and shows the field as color, arrows, and a displaced periodic grid. Square and HDTV spaces are available, with toroidal or wall boundaries.",
      "This first stage visualizes the field only. Collision bodies, custom biomorphic colliders, springs, and mobile construction are planned as later modules in the same expandable playground.",
    ],
  },
  {
    name: "Contour Helper",
    accent: "text-emerald-700",
    paras: [
      "A new parent workbench for exploring shared potential-field contours and source-wave interference. Drag and edit source points, tune contour appearance, cluster nearby points, and save the current view.",
      "This first version is a standalone workbench. Child buttons inside other apps are intentionally not included yet.",
    ],
  },
  {
    name: "Fluid Paint",
    accent: "text-cyan-300",
    paras: [
      "A quick copy-in test of David Li's Fluid Paint: paint directly with a GPU-driven bristle brush, adjust fluidity and brush size, and explore how the pigment moves.",
      "This preserves the original app as a separate page. The test checks whether its WebGL renderer, shader files, and touch controls work inside the suite before any deeper integration.",
      "Source: David Li's Fluid Paint, MIT licensed. Use the browser's Back button to return to the suite.",
    ],
  },
  {
    name: "Crystal Singing Bowls",
    accent: "text-amber-300",
    paras: [
      "A copy-in test of Olivier Giulieri's original Web Audio bowl app, including its bowl choices, tuning modes, strike and sing controls, water animation, chakra journey, and sound bath.",
      "The source is preserved as a separate app with its MIT license. Suite navigation is added at the top left, and the original service worker is not registered so it cannot interfere with suite caches.",
    ],
  },
  {
    name: "Isohedral Tile Demo",
    accent: "text-teal-300",
    paras: [
      "An inspection copy of TactileJS by Craig S. Kaplan. Start with the touch editor to browse periodic tile types, adjust valid vertex parameters, edit boundary points, and export SVG. The top links open the author's other demos.",
      "This is an exploratory demo, not the suite's parquet morphing tool: it does not provide animated tile-to-tile morphs or saved animation states. TactileJS and bundled libraries retain their own license notices.",
    ],
  },
  {
    name: "ZzFX Sound Designer",
    accent: "text-fuchsia-300",
    paras: [
      "The complete upstream ZzFX sound-design demo, copied as a separate page rather than rebuilt: generate and mutate sounds, edit the full parameter set, audition the waveform, and keep a sound library.",
      "It also includes code-format choices, favorites, looping, sound import/export, share links, and WAV download. The sounds are synthesized effects, not a bundled sample or instrument library.",
      "The original source files and MIT license are retained. Use the Home button at the top left to return to the suite.",
    ],
  },
  {
    name: "ZZFXMOD26",
    accent: "text-lime-300",
    paras: [
      "A Creative Suite sound workshop built around ZzFX effects and the ZzFXM music renderer. Shape, audition, and save small synthesized patches for interactive experiments and game collisions.",
      "ZzFX and ZzFXM retain their upstream credits and MIT license notices. ZZFXMOD26 is a Suite adaptation, separate from the original ZzFX Sound Designer. Text-to-speech is a possible later addition, not part of this build.",
    ],
  },
  {
    name: "SAMMY",
    displayName: "SAMᵉ",
    accent: "text-amber-200",
    paras: [
      "A standalone, browser-based speech and singing synthesizer with editable phonetic input and WAV export.",
      "SAMᵉ's speech engine runs locally in the browser. It is an independent project and does not depend on Creative Suite modules.",
    ],
  },
  {
    name: "Star Atlas",
    accent: "text-sky-300",
    paras: [
      "The complete Cosmodial Sky Atlas by Frank Force, copied as a standalone app. Set an observing location and explore the live sky, stars, constellations, planets, the Milky Way, and night mode.",
      "The upstream application and its bundled datasets keep their original separate license notices. Use the AWL Creative Suite heading at the top left to return home.",
    ],
  },
  {
    name: "Truchet Tiles (app-7)",
    accent: "text-slate-300",
    paras: [
      "A classic Truchet tile pattern generator. Each cell in the grid contains a quarter-circle arc placed in one of two orientations. The combination of all cells produces flowing continuous curves that travel across the entire canvas in organic, interlocking paths.",
      "The grid size slider controls how many cells appear across the canvas. Smaller cells produce finer, more intricate patterns; larger cells give bold, graphic compositions. The Regenerate button randomizes all cell orientations from scratch.",
      "4-Way Mirror symmetry mode forces the pattern to reflect across both the horizontal and vertical axes simultaneously, producing mandala-like compositions with four-fold rotational symmetry. Random mode gives fully chaotic interlocking curves with no imposed structure.",
      "Export the completed pattern as a PNG. The pattern is deterministic given the same seed value shown in the panel, so you can reproduce any composition by recording that number and re-entering it later.",
    ],
  },
  {
    name: "Jungian Friend (app-8)",
    accent: "text-green-400",
    paras: [
      "A reflective journaling and archetype exploration tool drawing loosely on Jungian psychology. It surfaces prompts, symbols, and commentary intended to make unconscious patterns visible and legible.",
      "The interface uses a deep forest green palette and minimal typography to create a contemplative, unhurried atmosphere. It is designed to be used slowly and privately, not scanned quickly.",
      "Nothing you type or respond to is sent to any server. All responses stay local to the device. The tool functions as a mirror, not a database — it reflects back, it does not store.",
      "Best experienced in a quiet moment away from notifications. The prompts are non-directive: there are no correct answers, no scoring, and no judgment. Follow wherever the associations lead.",
    ],
  },
  {
    name: "a9 pub domain Truchet (app-9)",
    accent: "text-slate-300",
    paras: [
      "A public-domain Truchet pattern generator based on classical tile configurations documented in historical mathematical literature. Unlike the custom Truchet tools, this one draws on historically verified arc placements rather than freely generated ones.",
      "The grid, color, and symmetry controls work the same way as the main Truchet app. Orientation is randomized per cell within the chosen symmetry mode. The difference is in the tile vocabulary — the available arc shapes are drawn from the public domain catalog.",
      "The name reflects the fact that Truchet tile art predates copyright by centuries. These patterns are free to use, reproduce, and distribute without restriction in any context.",
      "Export as PNG. Combine with the Effects Lab for post-processing, or feed the output into Custom Halftone to convert it to a CMYK halftone rendering.",
    ],
  },
  {
    name: "Sweeps 4×4 (app-10)",
    accent: "text-indigo-400",
    paras: [
      "A 4×4 grid-based generative sweep pattern tool. Each of the sixteen cells generates a sweeping gradient or arc according to parameterized rules, and the cells combine to form a larger cohesive composition.",
      "Controls adjust the sweep angle, color range, cell size, transition sharpness, and the blending mode between adjacent cells. Small parameter changes cascade across all sixteen cells simultaneously.",
      "Individual cells can be locked and re-randomized independently, giving you fine-grained control over which portions of the pattern to keep and which to regenerate without disturbing the rest.",
      "Export as PNG. Works well as a source texture for other apps in the suite — try importing into Effects Lab or Mosaic Ripple Looper for further transformation.",
    ],
  },
  {
    name: "TRUCHET custom 9-t (app-11)",
    accent: "text-yellow-400",
    paras: [
      "A full-screen 9-tile Truchet pattern creator with a built-in drawing interface for designing custom tile shapes. Instead of using preset arc configurations, you draw your own tile on a 64×64 canvas pad, and that drawing becomes the repeating unit of the tessellation.",
      "The 9-tile preview grid shows your custom tile live as it tessellates — each of the nine cells displays the same tile rotated and reflected according to the Truchet rules. Changes to the drawing update the preview in real time, so you see the tessellation as you draw.",
      "Drawing tools include variable brush size, color, and an eraser. The undo/redo system preserves your complete drawing history. Named presets can be saved and reloaded across sessions — Oracle Bone Script and Hobo Signs bundles are included as permanent master presets.",
      "Optimized for iPad with fully touch-aware controls. The drawing pad supports both finger and Apple Pencil input. Export the tessellation as a PNG from the panel, or use the Web Share API on iOS to send it directly to Photos or another app.",
    ],
  },
  {
    name: "Heat Advisory 12 (app-12)",
    accent: "text-yellow-400",
    paras: [
      "A high-intensity generative art app that places significant sustained load on the GPU and CPU. You are given a strict two-minute session before being automatically returned to the home screen — no exceptions.",
      "The time limit is a thermal protection measure. Extended use of this app can cause the iPad Pro's processor to heat significantly. The timer is displayed prominently during the session so you always know how much time remains.",
      "Controls are available for pattern parameters during the session, but the primary experience is the raw visual output running at full intensity. The patterns are intentionally demanding — that is the point.",
      "If you feel the device becoming uncomfortably warm before the timer expires, close the app manually. The two-minute limit is a guideline designed around typical thermal behavior, not a guarantee of safety for every device.",
    ],
  },
  {
    name: "Ads & Advice (app-13)",
    accent: "text-purple-400",
    paras: [
      "A playful satirical app presenting procedurally generated fake advertisements and unsolicited life advice in the style of late-night infomercials and self-help pamphlets. The content is assembled from text templates and recombined each visit.",
      "Each session produces a new combination of product pitch, enthusiastic testimonial, bold guarantee, and call-to-action. Nothing is for sale. No links go anywhere real. The ads are entirely fictional.",
      "The tone ranges from deadpan absurdist to earnest parody. It is intended as a palate cleanser between more intense creative sessions — something that produces a small laugh without requiring any input from you.",
      "No data is collected. No purchases are possible. The experience ends when you close the tab or navigate home.",
    ],
  },
  {
    name: "FUTURE PRO! (app-14)",
    accent: "text-orange-400",
    paras: [
      "A placeholder for a planned premium feature set. Currently shows a preview of capabilities reserved for a future Pro tier, marked clearly as coming soon rather than hidden.",
      "The LockOpen icon in the home button signals that the features are designated but not yet active. The lock is open because the intent is transparency — you can see what is planned before it exists.",
      "The suite is actively developed. New tools are added on an irregular schedule based on what becomes technically feasible and what the existing user base finds useful.",
      "If you have strong opinions about what should live here, leave a note in the Shoutbox (mini shout 22!) — it is the best way to make a suggestion that the developer will actually read.",
    ],
  },
  {
    name: "TIP (app-15)",
    accent: "text-red-400",
    paras: [
      "A direct link to the tipping interface. The AWL Creative Suite is free and ad-free — tips are the only revenue source for continued development, hosting, and iPad hardware for testing.",
      "The button flashes periodically on the home screen. The flashing is not random — it follows a deterministic timing pattern from the useTipFlash logic, which ensures it appears at moments likely to be noticed without being obnoxious.",
      "No amount is required or implied. A small tip covers hosting costs; a larger one funds new features. Any amount is appreciated and goes directly to the developer.",
      "If you tip and want to request a specific feature or fix, mention it in the Shoutbox. Tippers get priority attention — not because of any formal policy, but because it is the right thing to do.",
    ],
  },
  {
    name: "Substitute Teacher (app-16)",
    accent: "text-indigo-400",
    paras: [
      "A pattern substitution system where you draw a simple line segment and define a rule for what it gets replaced with. The tool then applies that rule recursively across the canvas, transforming the initial pattern through successive iterations of substitution — a visual implementation of L-system-style rewriting.",
      "The drawing interface lets you sketch any segment shape on the canvas. You then specify its replacement: a more complex version of the same shape, a mirror, a rotation, or an entirely different path. Each iteration applies the rule to every segment simultaneously, so complexity grows exponentially with each pass.",
      "RAND mode distributes substitutions probabilistically rather than deterministically, introducing variation and asymmetry across the canvas that makes the output feel hand-drawn rather than mechanical. Print-to-screen layering accumulates iterations as visible strata, building up a historical record of the substitution process.",
      "The custom undo/redo history lets you step backward through substitution iterations independently of the parameter changes. The indigo color scheme distinguishes this tool visually from the other drawing apps in the suite, signaling that the drawing process here is rule-driven rather than direct.",
    ],
  },
  {
    name: "mini shout 22! (app-17)",
    accent: "text-amber-400",
    paras: [
      "A retired social space — formerly a public mini shoutbox backed by a PostgreSQL database. The feature required a live database connection that is not available in this environment.",
    ],
  },
  {
    name: "STMP (app-19)",
    accent: "text-stone-300",
    paras: [
      "A stamp-based pattern tool where you design a custom stamp shape on a drawing pad and then apply it repeatedly across the canvas to build up layered, rhythmic compositions. The aesthetic is reminiscent of a letterpress print shop.",
      "Draw any shape on the stamp pad — the drawn shape becomes the repeating unit. It can then be tiled in a regular grid, scattered randomly, arrayed in spiral or radial patterns, or placed manually by tapping the canvas.",
      "Controls include stamp spacing, rotation range (fixed, random, or directional), opacity per stamp, and color. Each application of the stamp adds a new layer on top of the previous ones, building depth through accumulation.",
      "The dark wood-tone palette is intentional — it evokes the physicality of hand-stamping and printmaking. Export the composed canvas as a PNG, or feed the output into Effects Lab for further darkroom treatment.",
    ],
  },
  {
    name: "homeless practically? (app-20)",
    accent: "text-slate-400",
    paras: [
      "An experimental conceptual app exploring themes of transience, impermanence, and the threshold between shelter and exposure. The name is deliberately ambiguous — it is both a question and a statement.",
      "The black-on-near-black aesthetic creates a minimal, contemplative space in which subtle animations emerge from the darkness. There is no obvious UI — the experience unfolds on its own terms at its own pace.",
      "Controls, if they exist, are intentionally obscure. Discovering them is part of the experience. Not everything in the suite is meant to be fully understood or mastered on first contact.",
      "No export. No presets. No undo. Just the present moment and whatever you bring to it.",
    ],
  },
  {
    name: "chez a.w.l. (app-23)",
    accent: "text-amber-400",
    paras: [
      "A personal space within the suite — a digital studio corner or living room maintained by the creator. The amber and black color scheme reflects AWL's signature visual identity across the suite.",
      "Content here is curated directly by the creator and may include personal notes, current works in progress, experiments that didn't become full apps, or simply a current mood captured in text and image.",
      "The name 'chez' — French for 'at the home of' — signals that you are entering a more personal and less structured part of the suite. The rules here are different from those in the tool apps.",
      "Check in periodically. The contents change without notice, reflecting whatever the creator is currently focused on. It is a living page, not a static archive.",
    ],
  },
  {
    name: "GIFS Engine (app-30)",
    accent: "text-emerald-400",
    paras: [
      "A thermodynamic geometric discovery engine for finding self-tiling shapes and near-misses using simulated annealing. Start from a triangle, square, rhombus, or octagon and watch the shape mutate toward tileability as the virtual temperature slowly cools.",
      "The engine tracks the Heesch number of each candidate shape — how many concentric rings of copies can surround it before a gap or collision occurs. Shapes that tile the plane have an infinite Heesch number. Near-misses with Heesch numbers of 1 or higher are worth saving to the Discoveries library.",
      "Supports four lattice geometries: Triangular (for hexiamonds and sphinx-type shapes), Square (for polyominoes), Golden Ratio (for Penrose-type aperiodic tiles), and Silver Ratio (for Ammann-Beenker tilings). Switching lattice changes which rotation angles are valid for packing attempts.",
      "Phason strain lines connect structured patterns in defect cells — the magenta dots left by failed ring packings. Linear arrays of gaps indicate near-miss crystallographic relationships. Save interesting shapes with taxonomy labels (Perfect, Near-Miss, Fractal) to a persistent local library. Double-click the canvas to toggle the control panel.",
    ],
  },
  {
    name: "Motion Loop Studio (app-29)",
    accent: "text-amber-300",
    paras: [
      "A seamless motion loop tool that applies rotation, zoom, sine-wave translation, and circular drift to any imported image tiled across the full screen. Because the image is drawn in a tiled grid before transforms are applied, there are never any black edges regardless of how far the canvas rotates or zooms.",
      "Motion effects are composable — enable any combination of Rotate, Zoom, Sine Translate, and Circular Drift simultaneously. Each effect has its own ease curve selector (Linear, Sine, Elastic) and a global Ping-pong toggle that makes the entire loop reverse smoothly, like a boomerang.",
      "The Glitch panel provides eight modular effects: Vibrate (with Uniform, Directional, and Sine sub-types for different tremor characters), Hue Rotate, Motion Trail, Flash, RGB Split, Scan Lines, Vignette Pulse, and Stutter. The system is architected as a registry — future effects like datamosh or bloom can be added without touching the core renderer.",
      "Recording captures exactly one full loop at up to 16 Mbps. The loop duration is adjustable from 1 to 10 seconds. On iOS the native share sheet appears for direct camera roll saving; on desktop the video downloads automatically.",
    ],
  },
  {
    name: "Mosaic Ripple Looper (app-21)",
    accent: "text-indigo-300",
    paras: [
      "An animated water ripple distortion tool for tile images. Import any image and it is transformed into a seamlessly looping animation with sinusoidal wave distortion applied on top, as if the image were reflecting off the surface of slowly moving water.",
      "Waveform sliders control the amplitude, frequency, and phase offset of the ripple independently in both horizontal and vertical axes, allowing you to dial in anything from gentle undulation to complex interference patterns. The color mode selector switches between preserving original colors and applying various palette transforms.",
      "The tiling preview shows how the ripple animation would look if the image were tessellated across a larger surface — useful for creating seamless animated tile backgrounds. Drag and drop any image file directly onto the canvas to import it; no file picker required.",
      "The animation loop is exactly 7 seconds long. The built-in video recording feature captures one complete seamless loop and exports it as an MP4. Because the loop is mathematically exact, the exported video can be set to repeat indefinitely without any visible seam.",
    ],
  },
  {
    name: "Effects Lab (app-24)",
    accent: "text-violet-400",
    paras: [
      "A standalone photo effects darkroom. Import any image and apply a chain of effects: Mezzotint Overlay, Noise Filter, Dithering, Silhouette, Glow, Inversion, Scratches, Dust and Debris, Solarization (in the style of Man Ray), HSL Shift, Channel Remap, and Sharpening. Effects are applied to the static image immediately as you toggle and adjust them.",
      "Each effect has its own parameter sliders that update the canvas in real time. Effects can be combined in any combination — the order they appear in the panel is the order in which they are applied to the image data, which matters for effects that interact with each other (for example, Glow applied before Inversion produces different results than after).",
      "The section-based panel architecture makes it straightforward to add new effects in future updates without disrupting existing ones. Each section is self-contained with its own toggle and parameters. The extensible design means the darkroom will continue to grow over time.",
      "Export the finished result via the share sheet (iOS native) or the download button. Undo and redo let you step through your effect history. This tool is for still images only — there are no animations, and the canvas does not update on a timer.",
    ],
  },
  {
    name: "Custom Halftone (app-25)",
    accent: "text-cyan-400",
    paras: [
      "A CMYK halftone renderer with a built-in 64×64 stamp drawing pad. Import any photograph or graphic and it is processed through four color separation channels — Cyan, Magenta, Yellow, and Key (Black) — each screened independently at the classic halftone angles used in offset printing.",
      "The stamp pad is where you design the halftone dot shape. Draw any form you want, or select a preset: circle, cross, diamond, square, ring, or star. Whatever shape you draw becomes the dot used across all four color channels. The live preview updates as you draw, so you can see the halftone effect changing in real time.",
      "Cell size controls the coarseness of the screen — larger cells produce an obvious, graphic halftone visible from normal reading distance; smaller cells approach photographic reproduction. Aligned mode places all four channel screens at the same angle, eliminating the traditional rosette moiré pattern and producing a more abstract, graphic result that emphasizes the dot shape.",
      "Undo and redo work independently for the stamp pad and the image history, so you can edit your dot shape and reprocess without losing either track of changes. Canvas area is clamped to 16 megapixels for iOS compatibility. Export via the download button or the iOS share sheet.",
    ],
  },
  {
    name: "Voronoi Tiler (app-28)",
    accent: "text-amber-400",
    paras: [
      "A full-screen generative tiling app that produces seamless, recursive Voronoi diagrams on a torus. Seed points are placed using a golden-ratio angle bias — each seed is nudged toward a grid rotated at arctan(1/φ) ≈ 31.7°, causing Voronoi edges to cluster around that angle and its reflections. The result has a characteristic diagonal flow that encodes the golden ratio's proportions.",
      "Recursion depth 1 produces a flat toroidal Voronoi diagram. At depth 2–7 each cell is recursively subdivided by a fresh local Voronoi diagram. Leaf cell count grows as nSeeds × subSeeds^(depth−1), so depth 4 with 20 seeds and 3 sub-seeds yields 540 cells. The tiling is seamless across all four edges — suitable for dropping into any AWL tiling app.",
      "Fillet radius rounds the corner of every polygon with a quadratic Bézier arc, automatically clamped so adjacent fillets never collide even in tiny deep-recursion cells. Optional node display draws seed centroids (amber dots) and polygon vertices (white dots) as visual guides.",
      "Double-tap opens the control panel; single-tap does nothing (there is no live animation to pause). Use the Refresh button in the top-right corner to regenerate with a new random seed. Controls: seeds (8–200), recursion depth (1–7), sub-seeds per cell (2–8), width/height ratio (0.25–4.0), golden bias (0–1), stroke width, fillet radius, fill opacity, stroke/fill/background colour pickers, show seeds, show vertices, manual seed entry. Save exports a JPEG directly to Camera Roll via the share sheet on iOS, or downloads on desktop.",
    ],
  },
  {
    name: "Stranger Tractors (app-27)",
    accent: "text-indigo-300",
    paras: [
      "A high-resolution animated gallery of strange attractors — the beautiful, infinitely complex trajectories produced by chaotic dynamical systems. Ten attractors are included: Lorenz, Rössler, Halvorsen, Dadras, Aizawa, Chen, Thomas Cyclically Symmetric, Burke–Shaw, Dequan Li, and Sprott B. Each one is rendered in real time by integrating its differential equations thousands of times per frame and stamping each point as a luminous glow onto the canvas.",
      "The attractor selector strip at the bottom of the screen shows live animated previews of all attractors simultaneously. Tap any thumbnail to switch. The selected attractor fills the full screen with an accumulated trail of glowing filaments — the longer you leave it running, the denser and more intricate the structure becomes.",
      "Double-tap the canvas to open the control panel. Color settings include five palettes (mono, fire, ice, aurora, neon), adjustable trail fade, point size, and glow intensity. Animation settings cover integration step size, points per frame, speed multiplier, and auto-rotation with tunable rate. Each attractor also has its own parameter sliders — change σ, ρ, and β for the Lorenz system, for example, and watch the butterfly topology deform in real time. A Reset to Default button is always available.",
      "Each attractor has an info button that opens a science card: discoverer, year, a plain-English explanation of the chaos, and a guide to what the parameters do. Export via the Save button — on iOS this invokes the share sheet for direct Camera Roll access; on desktop it downloads a high-resolution PNG rendered at up to 3× device pixel ratio. A toroidal strange attractor slot is reserved for a future update.",
    ],
  },
  {
    name: "Ratio Hunter (app-26)",
    accent: "text-indigo-300",
    paras: [
      "A high-speed geometric discovery engine that searches for rep-tile shapes — polygons that can be dissected into smaller copies of themselves. The search runs in a background thread at thousands of trials per second, mutating candidate polygons across a triangular lattice of equilateral-triangle intersections.",
      "The left panel shows the flash viewport: candidate shapes and their child subdivisions appear and fade as the search explores the space, with the current best candidate always visible in indigo. The ancestor shape is the starting seed for each search. The cyan lines are the triangular grid — three families of parallel lines at 30°, 90°, and 150°.",
      "When a candidate exceeds the discovery threshold — verified by a Paper.js boolean area check — the search automatically pauses and presents a Save to Hall of Fame prompt. Saved shapes are stored per lattice in local storage and displayed as thumbnail cards in the right panel. Up to 20 shapes can be saved per lattice.",
      "Speed (¼× to 8×), mutation radius (tight local versus wide global), and discovery threshold are all adjustable at runtime without restarting the search. Phase 1 uses the Triangular (Δ) lattice; Golden, Silver, Plastic, and Robinson Triangle lattices are planned for future phases. Export the current viewport as a PNG using the download button.",
    ],
  },
  {
    name: "Heesch Rings (app-31)",
    accent: "text-cyan-400",
    paras: [
      "A combinatorial geometry tool that computes the Heesch number of any polyomino you draw. The Heesch number measures how many complete concentric rings of identical copies can be packed around a single central seed before the arrangement is forced to fail — a precise mathematical indicator of how close a shape is to being able to tile the plane.",
      "Draw any shape on the square-lattice grid, then watch the engine attempt to build ring after ring of surrounding copies using backtracking exact-cover search. Each successful ring is rendered in a distinct color. If a ring cannot be completed, the engine stops and reports the Heesch number. Shapes that can tile the plane have, by definition, an infinite Heesch number.",
      "The search runs with a 3-second per-ring time budget. Complex shapes with many valid placements can exhaust this budget — if that happens, the result shows as unknown rather than failing silently. Most known finite Heesch numbers in the mathematical literature are 0, 1, 2, or 3; shapes with Heesch number 4 or higher are extremely rare and mathematically significant.",
    ],
  },
  {
    name: "Reptile Hunter (app-32)",
    accent: "text-green-400",
    paras: [
      "A browser-based generative tiling engine. Draw any polyform — a connected arrangement of cells — on a square, triangular, or hexagonal lattice, then let the packer fill the canvas with copies of it. The engine grows the packing outward from a seed point using a frontier-BFS greedy algorithm, placing each new shape at the frontier position that scores the highest edge-contact ratio.",
      "Tile Mode switches the engine to a toroidal domain: the shape is packed on an N×N torus, meaning cells that exit one edge re-enter from the opposite side. The result is a mathematically valid seamless tile — any arrangement the engine produces is guaranteed to repeat without gaps or mismatches when tiled edge-to-edge. Save the tile as a JPEG and share it directly to the iOS Rep-Tile app for immediate tiling preview.",
      "DSatur graph colouring is applied to the completed packing in real time, assigning colours to adjacent shapes so no two neighbours share a colour using the minimum number of colours required. Reseed generates a new random arrangement of the same shape. The Warm adjacency palette with six extra colours is on by default, giving richly coloured packings immediately without manual setup.",
    ],
  },
  {
    name: "CMYK Halftone Fractal (app-35)",
    accent: "text-fuchsia-400",
    paras: [
      "A GPU-powered full-screen WebGL app that renders CMYK halftone dot patterns whose density field cycles through four procedural states as you zoom in. Each power-of-two zoom level transitions to the next state with a smooth blend — Halftone Base, Aizawa Attractor, Sierpinski Inversion, and Voronoi Foam.",
      "Scroll to zoom, click any point to pan toward it, and double-tap to open the control panel. Auto-zoom mode drifts the zoom level continuously, cycling through all states hands-free. Dot density and zoom speed are adjustable in real time without any shader recompile.",
      "The state registry is fully modular: adding a new fractal transition requires only appending one entry (name + GLSL function body) to the STATES array in app-35.tsx. The shader assembles itself from that array automatically.",
    ],
  },
  {
    name: "Semi Custom Fractal (app-36)",
    accent: "text-amber-400",
    paras: [
      "A fractal playground with formula slots. Slot A changes the main operation on z, while additional slots and behavior switches alter how the orbit is folded, blended, zoomed, and escaped.",
      "The sliders change the formula being iterated, not just the colors. Small changes can create a new family of shapes, so this is a frontier lab rather than a fixed-effect filter.",
      "It includes Julia and Mandelbrot-style views, custom presets, zoom journeys, natural palettes, and an experimental Ising/Heisenberg section for domain and flow behavior. Many parts are still exploratory.",
    ],
  },
  {
    name: "Coupled Harmonograph (app-37)",
    accent: "text-teal-400",
    paras: [
      "A coupled pendulum drawing engine where several oscillators influence one another. Their combined motion creates slowly changing curves, dense knots, and drifting harmonograph patterns.",
      "It includes attractor-style motion, velocity coloring, zoom and stretch controls, automatic morphing, presets, and a biomorphic formula mode. The result comes from several moving systems interacting, not one simple sine wave.",
      "This is one of the suite's newer and more ambitious experiments. It is innovative, but it is still being tuned; some modes are much more reliable than others.",
    ],
  },
  {
    name: "Welcome to the Heights (app-38)",
    accent: "text-indigo-400",
    paras: [
      "A photo-to-height-map tool. The source image is converted into a terrain-like field, where brightness controls height and the result is rendered as a tiled or sculpted surface.",
      "Lighting, source rotation, tile orientation, height range, camera angle, and surface treatment change how the image becomes a physical-looking relief. Rotating the source before sampling can produce a completely different tile from the same photograph.",
      "It is useful for turning ordinary photos into topographic, architectural, or geological-looking surfaces. The image data drives the geometry and the lighting reveals that geometry.",
      "Full-resolution processing and export are the goal. Draft previews may be used for speed, but the final export is intended to preserve the source resolution.",
    ],
  },
  {
    name: "Heisenberg Lattice (app-39)",
    accent: "text-cyan-400",
    paras: [
      "A 3-D ray-marched lattice world with an experimental Ising/Heisenberg field behind it. Heisenberg mode uses three-component spins; Ising mode reduces the field to binary spin domains.",
      "The spin engine uses local Monte Carlo updates rather than reaction diffusion. Temperature, interaction range, pinning, and seeded domains influence whether the field forms smooth chunks, walls, vortices, or restless motion.",
      "The photo is mainly used as a texture or deformation source. The visible 3-D lattice world is a separate experiment, so this is related to phase-transition imagery but not the same as a tonal photo-transition system.",
    ],
  },
  {
    name: "Holographic Automata",
    accent: "text-stone-300",
    paras: [
      "A Phase 1 toroidal glyph automaton. Nine square tile species — Hermaphrodite, X, Cross, lines, diagonals, dot, and Hologram — connect only when their vertex ports meet in compatible positions.",
      "The initial population is controlled by nine linked percentage sliders and a repeatable seed. Every generation evaluates the wrapped neighborhood simultaneously, allowing tiles to simplify under starvation or grow into forms supported by their environment.",
      "Line width, vertex size, line color, and vertex color are separate rendering controls so future palette work does not change the automaton rules. The current version is deliberately black-and-white and focused on finding coherent transformations.",
    ],
  },
  {
    name: "Ammann Approximation",
    accent: "text-lime-400",
    paras: [
      "A custom approximation of Ammann–Beenker-style aperiodic geometry. It uses a small set of directions and substitutions to build a non-periodic quasicrystal-like arrangement.",
      "The point is not a repeating wallpaper tile. Local pieces can line up in structured ways while the whole pattern avoids a simple repeating period. It is an approximation and a visual exploration, not a formal proof engine.",
      "This is a newer experiment with a deliberately narrow purpose: explore custom quasi-crystal structure and see what the geometry suggests.",
    ],
  },
  {
    name: "Approximation Again App",
    accent: "text-violet-300",
    paras: [
      "A separate copy of the Ammann Approximation from before the secondary scaffold, secondary warp, and relationship-grid additions.",
      "The current Ammann Approximation remains available separately; this copy is an independent starting point for new work.",
    ],
  },
  {
    name: "Eigenmode (app-34)",
    accent: "text-pink-300",
    paras: [
      "A Cymatics / Chladni resonance map generator. Import any image and the app treats its luminance as a resonant cavity: bright pixels become walls, dark pixels become open air (or vice versa in Dark mode), and a Helmholtz wave solver finds the standing-wave pressure field that fits inside that cavity at the mode number you choose.",
      "The solver runs in a Web Worker so the UI stays live during the computation. A progress bar tracks the iteration count. The k slider maps to the internal wave-number k² and controls which resonance harmonic you're solving for — low values give simple broad patterns, high values give dense, finely-detailed Chladni figures.",
      "Four colour modes shape the output: Chladni renders the classic sand-pattern look (dark nodal lines on bright antinodes), Source multiplies or additively blends the pressure field onto the original image colours, Spectral runs three solves at slightly offset frequencies and maps them to R/G/B channels for iridescent colour splitting, and RGB per-channel builds a separate resonance cavity from each colour channel of the source image.",
      "Three wall modes — Bright, Dark, and Midtone — control which tonal range acts as the acoustic barrier. Midtone mode exposes two boundary sliders so you can isolate any luminance band as the wall region. Export HD runs the full solver at the original image resolution (up to 4096 px) and saves the result as a PNG.",
    ],
  },
];

export default function Home() {
  const [, navigate] = useLocation();
  const [thermalMetrics, setThermalMetrics] = useState<ThermalMetrics | null>(null);
    const [showApp12Warning, setShowApp12Warning] = useState(false);
  const [showKludgeDialog, setShowKludgeDialog] = useState(false); // was true — commented out for now
  const [app12LastAccess, setApp12LastAccess] = useState<string>("");
  const [isApp4Visible, setIsApp4Visible] = useState(true);
  const [isApp4Blinking, setIsApp4Blinking] = useState(true);
  const [app4BlinkDuration, setApp4BlinkDuration] = useState(Math.random() * 3 + 1);
  const [showClearCacheDialog, setShowClearCacheDialog] = useState(false);
  const [cacheResult, setCacheResult] = useState<{ keysCleared: number; bytesFreed: number } | null>(null);
  const [storageInfo, setStorageInfo] = useState<{ used: number; quota: number; quotaKnown: boolean }>({ used: 0, quota: 5 * 1024 * 1024, quotaKnown: false });
  
  // Delayware's timed lockout is intentionally disabled; suite use is not time-limited.
  const registerInteraction = () => {};
  const { isFlashing, isQuestionVisible } = useTipFlash();
  const { isInsider, grantInsider, checkCode } = useInsider();
  const [showHelpDialog, setShowHelpDialog] = useState(false);
  const [guideCopyStatus, setGuideCopyStatus] = useState("");
  const [showCodeDialog, setShowCodeDialog] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [showJackpot, setShowJackpot] = useState(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [viewMode, setViewMode] = useState<'buttons' | 'list'>(() => {
    return (localStorage.getItem('awl-home-view') as 'buttons' | 'list') ?? 'buttons';
  });
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [swReady, setSwReady] = useState(false);
  const [cacheWarming, setCacheWarming] = useState(false);
  const [cacheWarmed, setCacheWarmed] = useState(() => localStorage.getItem('awl-cache-warmed-v7') === '1');

  useEffect(() => {
    // Update thermal display every 500ms - synced with ThermalIndicator
    const interval = setInterval(() => {
      const metrics = thermalMonitor.update();
      setThermalMetrics(metrics);
    }, 500);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // Update app-12 last access time
    const updateLastAccess = () => {
      const lastAccessed = localStorage.getItem("app12-lastAccessed");
      if (lastAccessed) {
        const lastTime = parseInt(lastAccessed, 10);
        const now = Date.now();
        const diffMs = now - lastTime;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) {
          setApp12LastAccess("just now");
        } else if (diffMins < 60) {
          setApp12LastAccess(`${diffMins}m ago`);
        } else if (diffHours < 24) {
          setApp12LastAccess(`${diffHours}h ago`);
        } else if (diffDays === 1) {
          setApp12LastAccess("yesterday");
        } else {
          setApp12LastAccess(`${diffDays}d ago`);
        }
      }
    };
    updateLastAccess();
    const interval = setInterval(updateLastAccess, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // App 4 blink/blank cycle
    let timeout: ReturnType<typeof setTimeout>;

    if (isApp4Blinking) {
      // Currently blinking - set timeout to go blank
      const blinkDuration = app4BlinkDuration * 1000;
      timeout = setTimeout(() => {
        setIsApp4Visible(false);
        setIsApp4Blinking(false);
      }, blinkDuration);
    } else {
      // Currently blank - set timeout to start blinking again
      const blankDuration = (Math.random() * 28 + 5) * 1000; // 5-33 seconds
      timeout = setTimeout(() => {
        setIsApp4Visible(true);
        setIsApp4Blinking(true);
        setApp4BlinkDuration(Math.random() * 3 + 1); // New random blink duration 1-4 seconds
      }, blankDuration);
    }

    return () => clearTimeout(timeout);
  }, [isApp4Blinking, app4BlinkDuration]);

  // Calculate storage usage on mount and after cache clear
  useEffect(() => {
    const calculateStorage = async () => {
      // Calculate localStorage usage
      let usedBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          const value = localStorage.getItem(key);
          if (value) {
            usedBytes += (key.length + value.length) * 2; // UTF-16
          }
        }
      }
      
      // Try to get quota from Storage API (Safari 17+, Chrome, Firefox)
      let quota = 5 * 1024 * 1024; // Default 5MB
      let quotaKnown = false;
      
      if (navigator.storage && navigator.storage.estimate) {
        try {
          const estimate = await navigator.storage.estimate();
          if (estimate.quota) {
            quota = estimate.quota;
            quotaKnown = true;
          }
        } catch (e) {
          // Storage API not available or failed
        }
      }
      
      setStorageInfo({ used: usedBytes, quota, quotaKnown });
    };
    
    calculateStorage();
  }, [cacheResult]); // Recalculate after cache clear

  useEffect(() => {
    const goOnline  = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online',  goOnline);
    window.addEventListener('offline', goOffline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(() => setSwReady(true)).catch(() => {});
    }

    return () => {
      window.removeEventListener('online',  goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  async function warmCache() {
    if (cacheWarming || !swReady) return;
    setCacheWarming(true);
    const routes = [
      '/', '/manifest.json', '/favicon.png',
      '/raindrop-generator', '/app-2', '/app-3', '/app-5', '/app-6',
      '/field-playground',
      '/app-7', '/app-11', '/app-17', '/app-24', '/app-25', '/app-26',
      '/app-27', '/app-28', '/app-36', '/dini-surface-editor',
    ];
    await Promise.allSettled(routes.map(url => fetch(url, { cache: 'no-store' }).catch(() => null)));
    localStorage.setItem('awl-cache-warmed-v7', '1');
    setCacheWarmed(true);
    setCacheWarming(false);
  }

  if (!thermalMetrics) return null;

  // Determine thermometer color based on thermal level (same as top-left indicator)
  let fillColor = "#00ff00"; // cool - green
  if (thermalMetrics.thermalLevel === "warm") {
    fillColor = "#ffff00"; // warm - yellow
  } else if (thermalMetrics.thermalLevel === "hot") {
    fillColor = "#ff0000"; // hot - red
  }

  const thermalPercentage = Math.round(thermalMetrics.cpuPressure * 100);
  // Calculate fill height based on pressure (0-100%)
  const fillHeight = (thermalMetrics.cpuPressure * 8); // 8 is the max height of the fill area

  const copyAppGuide = async () => {
    const guideText = [
      "AWL Creative Suite — App Guide",
      ...APP_HELP.map(app => `${app.name}\n${app.displayName ?? ""}\n${app.paras.join("\n\n")}`),
      "A candid note: many of these apps are very rough works in progress. Some are experimental and unfinished, and some are honestly horrible messes. They remain here because AWL is an active studio for trying things, keeping discoveries, and improving what proves worth keeping.",
    ].join("\n\n");

    const fallbackCopy = () => {
      const textarea = document.createElement("textarea");
      textarea.value = guideText;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      textarea.remove();
      if (!copied) throw new Error("Clipboard copy was not available");
    };

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(guideText);
        } catch {
          fallbackCopy();
        }
      } else {
        fallbackCopy();
      }
      setGuideCopyStatus("Guide text copied. Paste it into Gemini.");
    } catch {
      setGuideCopyStatus("Could not copy automatically. Try selecting the guide text and copying it.");
    }
  };

  return (
    <div className="h-screen w-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 relative">
      {/* Top Banner - Temperature readings disclaimer */}
      <div className="absolute top-0 left-0 right-0 py-3 bg-slate-800 border-b border-slate-700 text-center">
        <p className="text-slate-400 text-sm font-mono">temperature readings, not necessarily accurate!</p>
      </div>

      {/* Thermal Indicator - Continuously tracks heat across all pages */}
      <ThermalIndicator />

      <div className="flex flex-col items-center justify-start gap-4 md:gap-8 px-3 md:px-6 pt-16 md:pt-20 pb-6 w-full h-full overflow-y-auto transition-opacity opacity-100">
        <div className="space-y-1 md:space-y-2">
          <h1 className="text-3xl md:text-5xl font-bold text-white relative">
            AWL creat<span className="relative inline-block">
              <span className="absolute -top-6 md:-top-8 left-1/2 transform -translate-x-1/2" title={`Thermal: ${thermalPercentage}% - ${thermalMetrics.thermalLevel}`}>
                <svg width="16" height="24" viewBox="0 0 16 24" className="drop-shadow-lg md:w-[21px] md:h-[31px]">
                  {/* Thermometer tube */}
                  <rect x="6" y="2" width="4" height="16" fill="none" stroke="#cccccc" strokeWidth="1" rx="2"/>
                  {/* Temperature fill - dynamic height based on thermal state */}
                  <rect x="6.5" y={10 + (8 - fillHeight)} width="3" height={fillHeight} fill={fillColor} rx="1.5"/>
                  {/* Bulb */}
                  <circle cx="8" cy="21" r="2.5" fill={fillColor}/>
                </svg>
              </span>
              i
            </span>ve Suite 26 beta
          </h1>
          <p className="text-xs md:text-lg text-slate-300">Generative art & meditation tools</p>
          <BuildStamp />
          <p className="text-[10px] text-slate-600 italic leading-relaxed max-w-xs">all possible tipping = reward for your generosity and good taste and interest in the frontiers of math — well, sometimes frontier ha ha ha</p>
          <Button variant="outline" size="sm" onClick={() => setShowHelpDialog(true)} data-testid="button-help" className="mt-1 text-slate-300 border-slate-600 gap-1">
            <HelpCircle className="w-4 h-4" /> App Guide
          </Button>
          <Link href="/licenses" className="inline-flex min-h-11 items-center text-sm text-amber-300 underline underline-offset-4 hover:text-amber-200" data-testid="link-licenses">
            Third-party licenses &amp; mathematical references
          </Link>
        </div>

        <p className="text-center text-slate-400 text-xs md:text-sm max-w-md leading-relaxed px-2">
          works <span className="text-slate-200 italic">{"{very much}"}</span> in progress! Always updating&hellip; this is meant to be a pleasant puzzle &amp; foraging place inside of a kludge — find interesting geometrical abilities &amp; ideas&thinsp;— graphic
        </p>
        <div className="flex flex-col items-center gap-2 rounded-lg border border-amber-800/60 bg-slate-900/70 px-4 py-3 text-center shadow-[0_0_18px_rgba(245,158,11,0.08)]" data-testid="support-awl-home">
          <p className="text-xs text-amber-200">Enjoy the experiments? Support the studio on Ko-fi.</p>
          <a
            href="https://ko-fi.com/W0A527B8IT"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Support AWL Creative Suite on Ko-fi"
            data-testid="link-kofi-home"
          >
            <img
              height={36}
              style={{ border: 0, height: 36 }}
              src="https://storage.ko-fi.com/cdn/kofi6.png?v=6"
              alt="Buy Me a Coffee at ko-fi.com"
            />
          </a>
          <p className="max-w-sm text-xs leading-relaxed text-amber-100" data-testid="text-kofi-foraging">
            Your support helps sustain ongoing development of these experimental creative tools.
          </p>
          <p className="text-[10px] text-slate-500">Tips help keep the free, ad-free creative tools running.</p>
        </div>

        {/* View toggle + open-in-new-tab + offline badge */}
        <div className="flex flex-wrap items-center gap-2 justify-center">
          <div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1 border border-slate-700">
            <Button
              size="sm"
              data-testid="button-view-buttons"
              className={`gap-1 ${viewMode === 'buttons' ? 'bg-slate-600 text-white' : 'bg-transparent text-slate-400 hover:text-white'}`}
              variant="ghost"
              onClick={() => { setViewMode('buttons'); localStorage.setItem('awl-home-view', 'buttons'); }}
            >
              <LayoutGrid className="w-4 h-4" /> Buttons
            </Button>
            <Button
              size="sm"
              data-testid="button-view-list"
              className={`gap-1 ${viewMode === 'list' ? 'bg-slate-600 text-white' : 'bg-transparent text-slate-400 hover:text-white'}`}
              variant="ghost"
              onClick={() => { setViewMode('list'); localStorage.setItem('awl-home-view', 'list'); }}
            >
              <List className="w-4 h-4" /> List
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            data-testid="button-open-new-tab"
            className="gap-1 border-slate-600 text-slate-300 hover:text-white"
            onClick={() => window.open(window.location.href, '_blank')}
            title="Open in new tab"
          >
            <ExternalLink className="w-4 h-4" /> New tab
          </Button>

          {/* Offline status badge */}
          {'serviceWorker' in navigator && (
            !isOnline ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="badge-offline-status"
                disabled
                className="gap-1 border-red-700 text-red-400 opacity-90 cursor-default"
                title="You are offline — the app is running from cache"
              >
                <WifiOff className="w-3 h-3" /> Offline
              </Button>
            ) : !swReady ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="badge-offline-status"
                disabled
                className="gap-1 border-slate-600 text-slate-500 opacity-60 cursor-default"
                title="Service worker is starting up…"
              >
                <CloudOff className="w-3 h-3" /> Offline ready…
              </Button>
            ) : cacheWarming ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="badge-offline-status"
                disabled
                className="gap-1 border-amber-700 text-amber-400 opacity-80 cursor-default"
                title="Caching pages for offline use…"
              >
                <CloudOff className="w-3 h-3" /> Saving…
              </Button>
            ) : cacheWarmed ? (
              <Button
                size="sm"
                variant="outline"
                data-testid="badge-offline-status"
                disabled
                className="gap-1 border-green-700 text-green-400 opacity-90 cursor-default"
                title="App pages are cached — works offline"
              >
                <CloudOff className="w-3 h-3" /> Offline ready
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                data-testid="button-save-offline"
                onClick={warmCache}
                className="gap-1 border-sky-700 text-sky-400 hover:text-sky-200 hover:border-sky-500"
                title="Tap to cache pages for offline use"
              >
                <CloudOff className="w-3 h-3" /> Save offline
              </Button>
            )
          )}
        </div>

        {viewMode === 'buttons' && <div className="grid grid-cols-2 md:grid-cols-3 gap-2 w-full max-w-2xl md:max-w-3xl">
          <Link href="/raindrop-generator">
            <Button size="lg" className="w-full h-24 rounded-none text-xs bg-yellow-400 hover:bg-yellow-300 text-gray-950 font-semibold border-2 border-yellow-200 shadow-[0_0_20px_rgba(250,204,21,0.75)] hover:shadow-[0_0_28px_rgba(250,204,21,0.9)] flex flex-col items-center justify-center gap-1" data-testid="button-raindrop-app">
              <span className="text-[9px] leading-tight">it's all began here</span>
              <span className="leading-tight">rain tile<br/>as is meditation</span>
            </Button>
          </Link>
          
          <Link href="/app-2">
            <Button size="lg" className="w-full h-12 text-xs bg-gray-700 hover:bg-gray-600 text-white font-semibold border-2 border-blue-500 shadow-lg shadow-blue-500/50" data-testid="button-app2">
              Music/<br/>Video
            </Button>
          </Link>

          <Link href="/app-3">
            <Button size="lg" className="w-full h-12 text-xs bg-gray-700 hover:bg-gray-600 text-white font-semibold border-2 border-blue-500 shadow-lg shadow-blue-500/50" data-testid="button-app3">
              the<br/>Interlude
            </Button>
          </Link>

          <Link href="/app-4">
            <Button 
              size="lg" 
              className={`w-full h-12 text-xs bg-slate-700 hover:bg-slate-600 text-white ${isApp4Visible && isApp4Blinking ? 'animate-random-blink' : ''}`}
              data-testid="button-app4"
              style={{ 
                '--blink-duration': `${app4BlinkDuration}s`,
                visibility: isApp4Visible ? 'visible' : 'hidden'
              } as React.CSSProperties}
            >
              Trace Edges<br/>Deluxe
            </Button>
          </Link>

          <Link href="/app-5">
            <Button size="lg" className="w-full h-12 text-xs bg-cyan-700 hover:bg-cyan-600 text-white font-semibold" data-testid="button-app5">
              Reaction<br/>Diffusion
            </Button>
          </Link>

          <Link href="/app-6">
            <Button size="lg" className="suite-pendulum-glass w-full text-sm font-semibold flex flex-col items-center justify-center gap-2" data-testid="button-app6">
              <span className="text-[9px] leading-tight">★ gravity drawing also...</span>
              <span className="text-base leading-tight">Chaotic<br/>Pendulum</span>
            </Button>
          </Link>

          <Link href="/field-playground">
            <Button size="lg" className="w-full h-24 rounded-none text-xs bg-red-600 hover:bg-red-500 text-white border-2 border-red-300 shadow-[0_0_20px_rgba(239,68,68,0.8)] hover:shadow-[0_0_28px_rgba(248,113,113,0.95)] flex flex-col items-center justify-center gap-1" data-testid="button-alexander" aria-label="Alexander, new toroidal field playground">
              <span className="text-[9px] leading-tight tracking-[0.18em]">NEW</span>
              <span className="text-base font-bold leading-tight">Alexander</span>
            </Button>
          </Link>
          <Link href="/contour-helper">
            <Button
              size="lg"
              className="w-full h-48 rounded-none text-xs bg-[#32ff72] hover:bg-[#54ff89] text-[#0d2815] font-bold border-2 border-[#baffcc] shadow-[0_0_24px_rgba(57,255,117,0.9)] hover:shadow-[0_0_34px_rgba(57,255,117,1)] flex flex-col items-center justify-center gap-2"
              data-testid="button-contour-helper"
              aria-label="Contour Helper, new 26 beta parent workbench"
              onClick={() => registerInteraction()}
            >
              <span className="text-[10px] leading-tight tracking-[0.2em]">BRAND NEW 26BETA</span>
              <span className="text-base leading-tight">Contour<br/>Helper</span>
              <span className="text-[9px] leading-tight font-medium">shared field workbench</span>
            </Button>
          </Link>

          <Link href="/app-7">
            <Button size="lg" className="w-full h-12 text-xs bg-slate-700 hover:bg-slate-600 text-white" data-testid="button-app7">
              Truchet<br/>Tiles
            </Button>
          </Link>

          <Link href="/app-8">
            <Button size="lg" className="w-full h-12 text-xs text-white" style={{ backgroundColor: '#228B22' }} data-testid="button-app8">
              Jungian<br/>Friend
            </Button>
          </Link>

          <Link href="/app-9">
            <Button size="lg" className="w-full h-12 text-xs bg-slate-700 hover:bg-slate-600 text-white" data-testid="button-app9">
              a9 pub domain<br/>Truchet
            </Button>
          </Link>

          <Link href="/app-10">
            <Button size="lg" className="w-full h-12 text-xs text-white" style={{ backgroundColor: '#3949AB' }} data-testid="button-app10">
              Sweeps<br/>4x4
            </Button>
          </Link>

          <Link href="/app-11">
            <Button size="lg" className="w-full h-12 text-xs bg-yellow-500 hover:bg-yellow-600 text-gray-900 font-semibold" data-testid="button-app11">
              TRUCHET<br/>custom 9-t
            </Button>
          </Link>

          <div className="relative">
            <Button size="lg" className="w-full h-24 rounded-none text-xs bg-yellow-400 hover:bg-yellow-300 text-gray-950 font-semibold border-2 border-yellow-200 shadow-[0_0_20px_rgba(250,204,21,0.75)] hover:shadow-[0_0_28px_rgba(250,204,21,0.9)] flex flex-col items-center justify-center gap-1" data-testid="button-app12" onClick={() => setShowApp12Warning(true)}>
              <span className="text-[9px] leading-tight">hopefully hyperbole…*</span>
              <AlertTriangle className="w-4 h-4" />
              <span className="leading-tight">Heat Advisory<br/>12</span>
            </Button>
            {app12LastAccess && (
              <p className="text-xs text-slate-400 text-center mt-1">{app12LastAccess}</p>
            )}
          </div>

          <Link href="/app-13">
            <Button 
              size="lg" 
              className="w-full h-12 text-xs bg-purple-600 hover:bg-purple-700 text-white font-semibold" 
              data-testid="button-app13"
              onClick={() => registerInteraction()}
            >
              Ads &<br/>Advice
            </Button>
          </Link>

          <Link href="/app-14">
            <Button 
              size="lg" 
              className="w-full h-12 text-xs bg-orange-500 hover:bg-orange-600 text-white font-semibold flex flex-col items-center justify-center gap-1" 
              data-testid="button-app14"
              onClick={() => registerInteraction()}
            >
              <LockOpen className="w-4 h-4" />
              <span>FUTURE<br/>PRO!</span>
            </Button>
          </Link>

          <div>
            <Link href="/app-15">
              <Button
                size="lg"
                className={`w-full h-12 text-xs font-semibold transition-all duration-100 ${isFlashing ? 'bg-red-300 scale-105' : 'bg-red-500 hover:bg-red-600'} text-white`}
                data-testid="button-app15"
                onClick={() => registerInteraction()}
              >
                TIP {isFlashing || isQuestionVisible ? '?' : ''}
              </Button>
            </Link>
          </div>

          <Link href="/app-16">
            <Button 
              size="lg" 
              className="w-full h-24 rounded-none text-xs bg-indigo-500 hover:bg-indigo-400 text-white font-semibold border-2 border-indigo-200 shadow-[0_0_20px_rgba(129,140,248,0.8)] hover:shadow-[0_0_28px_rgba(129,140,248,0.95)] transition-shadow duration-300 flex flex-col items-center justify-center gap-1"
              data-testid="button-app16"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">★ recursive drawing</span>
              <span className="leading-tight">Substitute<br/>Teacher&nbsp;<span className="text-yellow-300 font-bold tracking-wide">NEW</span></span>
            </Button>
          </Link>

          <Button size="lg" className="w-full h-12 text-xs bg-slate-700 text-slate-400 font-bold border border-slate-600 cursor-not-allowed opacity-60 flex items-center justify-center gap-1" data-testid="button-app17" disabled>
            mini shout 22! (offline)
          </Button>

          <Button 
            size="lg" 
            className="w-full h-12 text-xs bg-slate-700 text-slate-400 font-bold border border-slate-600 cursor-not-allowed opacity-60 flex items-center justify-center gap-1" 
            data-testid="button-app18"
            disabled
          >
            <Lock className="w-3 h-3" />
            <span>Excalidraw<br/>LOCKED</span>
          </Button>

          <Link href="/app-19">
            <Button 
              size="lg" 
              className="w-full h-12 text-sm bg-[#3a3632] hover:bg-[#4a4642] text-white font-bold tracking-widest"
              data-testid="button-app19"
              onClick={() => registerInteraction()}
            >
              STMP
            </Button>
          </Link>

          <Link href="/app-20">
            <Button 
              size="lg" 
              className="w-full h-12 text-xs bg-black hover:bg-slate-900 text-white font-semibold border border-slate-600"
              data-testid="button-app20"
            >
              homeless<br/>practically?
            </Button>
          </Link>

          <Link href="/app-23">
            <Button 
              size="lg" 
              className="w-full h-12 text-xs bg-black hover:bg-slate-900 text-amber-400 font-semibold border border-amber-600"
              data-testid="button-app23"
            >
              chez a.w.l.
            </Button>
          </Link>

          <Link href="/app-21">
            <Button 
              size="lg" 
              className="w-full h-12 text-xs bg-[#151821] hover:bg-[#202431] text-[#a9b1ff] font-semibold border border-[#2b2f3a]"
              data-testid="button-app21"
              onClick={() => registerInteraction()}
            >
              Mosaic<br/>Ripple Looper
            </Button>
          </Link>

          <Link href="/app-24">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-violet-900 hover:bg-violet-800 text-violet-200 font-semibold border border-violet-600"
              data-testid="button-app24"
            >
              Effects<br/>Lab
            </Button>
          </Link>

          <Link href="/app-25">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-cyan-950 hover:bg-cyan-900 text-cyan-300 font-semibold border border-cyan-800"
              data-testid="button-app25"
            >
              Custom<br/>Halftone
            </Button>
          </Link>

          <Link href="/app-26">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0d0d1a] hover:bg-[#13132b] text-indigo-300 font-semibold border border-indigo-900"
              data-testid="button-app26"
            >
              Ratio<br/>Hunter
            </Button>
          </Link>

          <Link href="/app-27">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#070714] hover:bg-[#0e0e24] text-violet-300 font-semibold border border-violet-900"
              data-testid="button-app27"
            >
              Stranger<br/>Tractors
            </Button>
          </Link>

          <Link href="/app-28">
            <Button
              size="lg"
              className="w-full h-24 rounded-none text-xs bg-[#241500] hover:bg-[#382000] text-amber-300 font-semibold border-2 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.8)] hover:shadow-[0_0_28px_rgba(251,191,36,0.95)] flex flex-col items-center justify-center gap-1"
              data-testid="button-app28"
            >
              <span className="text-[9px] leading-tight">★ nice!</span>
              <span className="leading-tight">Voronoi<br/>Tiler</span>
            </Button>
          </Link>

          <Link href="/app-29">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0a0800] hover:bg-[#140f00] text-amber-300 font-semibold border border-amber-800"
              data-testid="button-app29"
              onClick={() => registerInteraction()}
            >
              Motion<br/>Loop
            </Button>
          </Link>

          <Link href="/app-30">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#030f08] hover:bg-[#061a10] text-emerald-400 font-semibold border border-emerald-900"
              data-testid="button-app30"
              onClick={() => registerInteraction()}
            >
              GIFS<br/>Engine
            </Button>
          </Link>

          <Link href="/app-31">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0a0f1e] hover:bg-[#131c38] text-cyan-400 font-semibold border border-cyan-900"
              data-testid="button-app31"
              onClick={() => registerInteraction()}
            >
              Heesch<br/>Rings
            </Button>
          </Link>

          <Link href="/app-32">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0a1a0f] hover:bg-[#112a18] text-green-400 font-semibold border border-green-900"
              data-testid="button-app32"
              onClick={() => registerInteraction()}
            >
              Reptile<br/>Hunter
            </Button>
          </Link>

          <Link href="/app-33">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0d0a1a] hover:bg-[#1a1230] text-purple-300 font-semibold border border-purple-900"
              data-testid="button-app33"
              onClick={() => registerInteraction()}
            >
              Proto<br/>Noise
            </Button>
          </Link>

          <Link href="/app-34">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#1a0515] hover:bg-[#2a0a22] text-pink-300 font-semibold border border-pink-900"
              data-testid="button-app34"
              onClick={() => registerInteraction()}
            >
              Eigen<br/>mode
            </Button>
          </Link>

          <Link href="/app-35">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0d0015] hover:bg-[#1a0028] text-fuchsia-300 font-semibold border border-fuchsia-900"
              data-testid="button-app35"
              onClick={() => registerInteraction()}
            >
              CMYK<br/>Fractal
            </Button>
          </Link>

          <Link href="/app-36">
            <Button
              size="lg"
              className="w-full h-24 rounded-none text-xs bg-[#2b1800] hover:bg-[#402400] text-amber-300 font-semibold border-2 border-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.8)] hover:shadow-[0_0_28px_rgba(245,158,11,0.95)] flex flex-col items-center justify-center gap-1"
              data-testid="button-app36"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">Complicatedly frontiers tangentennial</span>
              <span className="leading-tight">Semi Custom<br/>Fractal</span>
            </Button>
          </Link>

          <Link href="/app-37">
            <Button
              size="lg"
              className="w-full h-36 rounded-none text-xs bg-[#002b23] hover:bg-[#003d31] text-teal-300 font-semibold border-2 border-teal-200 shadow-[0_0_20px_rgba(45,212,191,0.85)] hover:shadow-[0_0_30px_rgba(45,212,191,1)] flex flex-col items-center justify-center gap-1"
              data-testid="button-app37"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">★ INNOVATIVE! NEW</span>
              <span className="leading-tight">Coupled<br/>Harmonograph</span>
            </Button>
          </Link>

          <Link href="/app-38">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#080818] hover:bg-[#10102a] text-indigo-400 font-semibold border border-indigo-900"
              data-testid="button-app38"
              onClick={() => registerInteraction()}
            >
              Welcome to<br/>the Heights
            </Button>
          </Link>

          <Link href="/app-39">
            <Button
              size="lg"
              className="heisenberg-obsidian-launch no-default-hover-elevate no-default-active-elevate w-full h-24 text-xs font-semibold flex flex-col items-center justify-center gap-1"
              data-testid="button-app39"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">★ NEW</span>
              <span className="leading-tight">Heisenberg<br/>Lattice</span>
            </Button>
          </Link>

          <Link href="/holographic-automata">
            <Button
              size="lg"
              className="w-full h-24 rounded-none text-xs bg-[#171717] hover:bg-[#242424] text-stone-200 font-semibold border-2 border-stone-400 shadow-[0_0_20px_rgba(231,229,228,0.35)] hover:shadow-[0_0_28px_rgba(231,229,228,0.55)] flex flex-col items-center justify-center gap-1"
              data-testid="button-holographic-automata"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">★ PHASE 1 · TOROIDAL GLYPHS</span>
              <span className="leading-tight">Holographic<br/>Automata</span>
            </Button>
          </Link>

          <a href="/reaction-diffusion-playground/index.html" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#081c1b] hover:bg-[#0d2b29] text-emerald-300 font-semibold border-2 border-emerald-500 shadow-[0_0_20px_rgba(52,211,153,0.55)] hover:shadow-[0_0_28px_rgba(52,211,153,0.8)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-reaction-diffusion-playground"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">full original controls + style maps</span>
              <span className="leading-tight">Reaction Diffusion<br/>Playground</span>
            </Button>
          </a>

          <a href="/ammann-approximation.html" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#162d00] hover:bg-[#214400] text-lime-300 font-semibold border-2 border-lime-200 shadow-[0_0_20px_rgba(163,230,53,0.8)] hover:shadow-[0_0_28px_rgba(163,230,53,0.95)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-ammann"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">non-periodic custom quasi crystal..new</span>
              <span className="leading-tight">Ammann<br/>Approximation</span>
            </Button>
          </a>
          <a href="/approximation-again.html" className="w-full">
            <Button
              size="lg"
              className="suite-isometric-launch suite-light-push--violet w-full h-36 text-xs font-semibold text-center leading-tight whitespace-normal break-words"
              data-testid="button-approximation-again"
              onClick={(event) => {
                registerInteraction();
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                const destination = event.currentTarget.closest("a")?.href;
                if (!destination) return;
                event.preventDefault();
                window.setTimeout(() => window.location.assign(destination), 240);
              }}
            >
              <span className="suite-isometric-cap">
                <span className="text-[9px] leading-tight">independent pre-secondary-grid copy</span>
                <span className="suite-isometric-label leading-tight">Approximation Again<br/>App</span>
              </span>
            </Button>
          </a>

          <a href="/hough-transform.html" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#0d0a1f] hover:bg-[#160f2e] text-violet-400 font-semibold border border-violet-900"
              data-testid="button-hough-accumulator"
              onClick={() => registerInteraction()}
            >
              Line Field<br/>Accumulator EXP
            </Button>
          </a>

          <Link href="/app-40" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#1a0a0a] hover:bg-[#2a1010] text-rose-400 font-semibold border border-rose-900"
              data-testid="button-hough-photo"
              onClick={() => registerInteraction()}
            >
              HOUGH Transform<br/>Photo EXP
            </Button>
          </Link>

          <Link href="/dini-surface-editor" className="w-full">
            <Button
              size="lg"
              className="suite-light-push suite-light-push--amber w-full h-36 py-0 text-xs font-semibold flex flex-col items-center justify-center gap-2 px-2 text-center leading-tight whitespace-normal break-words"
              data-testid="button-dini-surface-editor"
              onClick={() => registerInteraction()}
            >
              <span className="text-lg font-bold tracking-wide">Graham Bell</span>
              <span className="text-[10px] font-medium text-orange-300">Very new 2026 beta</span>
            </Button>
          </Link>

          <Link href="/fluid-paint" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#06272b] hover:bg-[#0a3a40] text-cyan-100 font-semibold border-2 border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.28)] hover:shadow-[0_0_26px_rgba(34,211,238,0.48)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-fluid-paint"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">David Li · GPU brush</span>
              <span className="leading-tight">Fluid Paint</span>
            </Button>
          </Link>

          <Link href="/crystal-singing-bowls" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#21152b] hover:bg-[#31203f] text-amber-200 font-semibold border-2 border-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.25)] hover:shadow-[0_0_26px_rgba(251,191,36,0.45)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-crystal-singing-bowls"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">Olivier Giulieri · Web Audio</span>
              <span className="leading-tight">Crystal Singing Bowls</span>
            </Button>
          </Link>

          <Link href="/isohedral-demo" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#062c2b] hover:bg-[#0a403e] text-teal-100 font-semibold border-2 border-teal-400 shadow-[0_0_18px_rgba(45,212,191,0.24)] hover:shadow-[0_0_26px_rgba(45,212,191,0.42)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-isohedral-demo"
              onClick={() => registerInteraction()}
            >
              <span className="text-[9px] leading-tight">TactileJS · periodic tiles</span>
              <span className="leading-tight">Isohedral Tile Demo</span>
            </Button>
          </Link>

          <a href="/zzfx/index.html" className="w-full" onClick={() => registerInteraction()}>
            <Button
              size="lg"
              className="w-full h-12 rounded-none py-0 text-xs bg-[#251024] hover:bg-[#351532] text-fuchsia-100 font-semibold border-2 border-fuchsia-400 shadow-[0_0_18px_rgba(232,121,249,0.25)] hover:shadow-[0_0_26px_rgba(232,121,249,0.45)] flex flex-col items-center justify-center gap-0.5 px-1 text-center leading-tight whitespace-normal break-words"
              data-testid="button-zzfx-sound-designer"
            >
              <span className="text-[9px] leading-tight">ZzFX · MIT · original demo</span>
              <span className="leading-tight">ZzFX Sound Designer</span>
            </Button>
          </a>

          <Link href="/zzfxmod26" className="w-full">
            <Button
              size="lg"
              className="zzfxmod-suite-launch w-full h-72 min-w-0 overflow-hidden text-sm font-semibold border-2 flex flex-col items-center justify-center gap-3 px-2 text-center whitespace-normal break-words"
              data-testid="button-zzfxmod26"
              onClick={() => registerInteraction()}
            >
              <span className="w-full min-w-0 max-w-full px-2 text-[10px] leading-tight tracking-[0.1em] text-center whitespace-normal break-words">NEW · CREATIVE SUITE SOUND WORKSHOP</span>
              <span className="w-full min-w-0 max-w-full px-2 text-xl sm:text-2xl leading-tight text-center whitespace-normal break-words">ZZFXMOD26</span>
              <span className="w-full min-w-0 max-w-full px-2 text-xs leading-tight font-medium text-center whitespace-normal break-words">ZzFX effects · ZzFXM patterns · collision audio</span>
              <span className="w-full min-w-0 max-w-full px-2 text-[11px] leading-tight opacity-75 text-center whitespace-normal break-words">Possible later addition: text-to-speech</span>
            </Button>
          </Link>

          <a href="/sammy-speech/" className="w-full" onClick={() => registerInteraction()}>
            <Button
              size="lg"
              className="sammy-suite-launch w-full h-24 py-2 text-xs font-mono font-semibold flex flex-col items-center justify-center gap-1 px-2 text-center leading-tight whitespace-normal break-words"
              data-testid="button-sammy-speech"
            >
              <span className="sammy-suite-launch-kicker">NEW · STANDALONE SPEECH</span>
              <span className="sammy-suite-launch-title">
                <span className="sammy-suite-launch-mark" aria-hidden="true">Sᵉ</span>
                <span>SAMᵉ</span>
              </span>
              <span className="sammy-suite-launch-caption">Speech workshop</span>
            </Button>
          </a>

          <a href="/cosmodial/index.html" className="w-full" onClick={() => registerInteraction()}>
            <Button
              size="lg"
              className="w-full h-12 rounded-none text-xs bg-[#071b45] hover:bg-[#0b2a66] text-white font-semibold border border-white flex items-center justify-center gap-2"
              data-testid="button-star-atlas"
            >
              <Star className="h-4 w-4" aria-hidden="true" />
              <span>Star Atlas</span>
            </Button>
          </a>

          <a href="/threelab/" className="w-full" onClick={() => registerInteraction()}>
            <Button
              size="lg"
              className="w-full h-12 rounded-none text-xs bg-[#112638] hover:bg-[#193b54] text-cyan-100 font-semibold border border-cyan-400 flex items-center justify-center"
              data-testid="button-threelab"
            >
              Threelab
            </Button>
          </a>

          <a href="/reptile-hunter-algorithms.html" target="_blank" rel="noopener noreferrer" className="w-full">
            <Button
              size="lg"
              className="w-full h-12 text-xs bg-[#111111] hover:bg-[#181818] text-neutral-600 font-semibold border border-neutral-800 opacity-50"
              data-testid="button-algo-ref"
            >
              Code for<br/>your perusal
            </Button>
          </a>

          <Button 
            size="lg" 
            className="w-full h-12 text-xs bg-red-600 hover:bg-red-700 text-white font-bold flex flex-col items-center justify-center gap-1"
            data-testid="button-clear-cache"
            onClick={() => setShowClearCacheDialog(true)}
          >
            <Trash2 className="w-4 h-4" />
            <span>CLEAR<br/>CACHE</span>
          </Button>
          <Button
            size="lg"
            data-testid="button-remove-watermark"
            onClick={() => {
              setShowCodeDialog(true);
              setCodeInput('');
              setCodeError('');
              setTimeout(() => codeInputRef.current?.focus(), 80);
            }}
            className="w-full h-14 text-xs font-bold flex flex-col items-center justify-center gap-1"
            style={{
              gridColumn: '1 / -1',
              background: isInsider ? '#174c3b' : '#14532d',
              color: isInsider ? '#b8ffe8' : '#dcfce7',
              border: `2px solid ${isInsider ? '#4adeb0' : '#22c55e'}`,
              boxShadow: `0 0 18px ${isInsider ? 'rgba(74,222,176,0.35)' : 'rgba(34,197,94,0.3)'}`,
            }}
          >
            <LockOpen className="w-5 h-5" />
            {isInsider ? 'WATERMARKS REMOVED · RE-ENTER CODE' : 'REMOVE WATERMARKS'}
          </Button>
        </div>}

        {/* Storage Meter — button view only */}
        {viewMode === 'buttons' && <div className="w-full max-w-md mt-4 bg-slate-800 rounded-lg p-3 border border-slate-700" data-testid="storage-meter">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-slate-400">Storage Used</span>
            <span className="text-xs text-slate-300 font-mono">
              {formatBytes(storageInfo.used)}
              <span className="text-slate-500">
                {" / "}
                {formatBytes(storageInfo.quota)}
                {!storageInfo.quotaKnown && " (est.)"}
              </span>
            </span>
          </div>
          <div className="w-full h-3 bg-slate-700 rounded-full overflow-hidden">
            <div 
              className={`h-full transition-all rounded-full ${
                (storageInfo.used / storageInfo.quota) > 0.9
                  ? "bg-red-500"
                  : (storageInfo.used / storageInfo.quota) > 0.7
                  ? "bg-yellow-500"
                  : "bg-green-500"
              }`}
              style={{ width: `${Math.min(100, (storageInfo.used / storageInfo.quota) * 100)}%` }}
            />
          </div>
          {!storageInfo.quotaKnown && (
            <p className="text-xs text-slate-500 mt-1 italic">
              Quota detection not supported. Actual limit may vary.
            </p>
          )}
        </div>}

        {/* App directory — list view */}
        {viewMode === 'list' && <section aria-label="App directory" className="w-full max-w-2xl md:max-w-3xl mt-2 border-t border-slate-800 pt-5 pb-2">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-4">What's inside</h2>
          <div className="space-y-1">
            {APP_HELP.map((app) => (
              <Link key={app.name} href={appHelpRoute(app.name)}>
                <div className="flex gap-2 rounded-md px-2 py-1.5 hover:bg-slate-800 transition-colors cursor-pointer">
                  <span className="text-slate-600 text-xs leading-relaxed shrink-0 pt-0.5">—</span>
                  <p className="text-xs leading-relaxed">
                    <span className="text-slate-300 font-semibold">{app.displayName ?? app.name}:</span>{" "}
                    <span className="text-slate-500">{app.paras[0]}</span>
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>}
      </div>

      {/* App Guide Help Dialog */}
      <Dialog open={showHelpDialog} onOpenChange={setShowHelpDialog}>
        <DialogContent className="max-w-2xl bg-slate-900 border-slate-700 max-h-[85vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => { setShowHelpDialog(false); navigate("/"); }}
              data-testid="button-help-home"
              className="text-slate-200 border-slate-500 gap-1"
            >
              <HomeIcon className="w-4 h-4" /> Home
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={copyAppGuide}
              data-testid="button-copy-app-guide"
              className="text-slate-200 border-slate-500 gap-1"
            >
              <Copy className="w-4 h-4" /> Copy text
            </Button>
            <p className="w-full min-h-4 text-sm text-emerald-300" role="status" aria-live="polite" data-testid="guide-copy-status">
              {guideCopyStatus}
            </p>
          </div>
          <DialogHeader>
            <DialogTitle className="text-white text-xl flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-slate-400" /> AWL Creative Suite — App Guide
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-sm">
              Tap any app description to read about it. Scroll for all {APP_HELP.length} apps.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-8 pt-2">
            {APP_HELP.map((app) => (
              <div key={app.name} className="border-b border-slate-800 pb-6 last:border-0 last:pb-0">
                <h3 className={`font-bold text-base mb-3 ${app.accent}`}>{app.displayName ?? app.name}</h3>
                <div className="space-y-2">
                  {app.paras.map((para, i) => (
                    <p key={i} className="text-slate-300 text-sm leading-relaxed">{para}</p>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="border border-amber-700/60 bg-amber-950/30 px-4 py-3 text-sm leading-relaxed text-amber-100">
            <span className="font-semibold">A candid note:</span> many of these apps are very rough works in progress. Some are experimental and unfinished, and some are honestly horrible messes. They remain here because AWL is an active studio for trying things, keeping discoveries, and improving what proves worth keeping.
          </div>
          <div className="pt-4 flex justify-end">
            <Button variant="outline" onClick={() => setShowHelpDialog(false)} data-testid="button-help-close" className="text-slate-300 border-slate-600">
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* APP12 Warning Modal */}
      <Dialog open={showApp12Warning} onOpenChange={setShowApp12Warning}>
        <DialogContent className="max-w-md bg-slate-800 border-slate-700">
          <DialogHeader>
            <DialogTitle className="text-white text-xl">⚠️ Heat Advisory</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <DialogDescription className="text-slate-100 text-base leading-relaxed">
              You have <span className="font-bold text-yellow-400">two minutes</span> to make a drawing tile and then you're given the boot! Out! You, Kat!... you're going back to the homepage.
            </DialogDescription>
            <div className="bg-slate-700 p-4 rounded-md border border-slate-600">
              <p className="text-slate-200 text-sm italic">
                "courtesy AWL because the processor is heating up on my iPad Pro. Oh brother, I'm not responsible for that. If you can't handle it then hit the home button and keep on walking!"
              </p>
              <p className="text-slate-300 text-xs mt-2">— AWL</p>
            </div>
            <p className="text-slate-400 text-sm">
              END.
            </p>
          </div>
          <div className="flex gap-3 justify-end pt-4">
            <Button className="bg-slate-700 hover:bg-slate-600 text-white" onClick={() => setShowApp12Warning(false)} data-testid="button-warning-cancel-app12">
              Keep on Walking
            </Button>
            <Button onClick={() => navigate("/app-12")} className="bg-orange-600 hover:bg-orange-700" data-testid="button-warning-proceed-app12">
              understood! 👍
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* KLUDGE intro popup — commented out, restore by setting showKludgeDialog initial state back to true
      <Dialog open={showKludgeDialog} onOpenChange={setShowKludgeDialog}>
        <DialogContent className="max-w-lg bg-slate-800 border-slate-700">
          <div className="space-y-6 text-center py-8">
            <p className="text-xs text-slate-400 mb-2">rain-tile meditation app</p>
            <p className="text-4xl md:text-6xl font-bold text-white leading-tight">
              KLUDGE
            </p>
            <p className="text-2xl md:text-4xl font-semibold text-slate-100 leading-tight">
              currently, but if you tip, I will keep trying to make improvements!!!
            </p>
            <p className="text-base md:text-lg font-bold italic flex items-center justify-center gap-2 animate-thermal-pulse">
              <Thermometer className="w-6 h-6 md:w-8 md:h-8" />
              {"{please don't overheat your processor too much using the heat advisory 12 app}"}
            </p>
            <Button 
              onClick={() => setShowKludgeDialog(false)} 
              className="bg-orange-500 hover:bg-orange-600 text-white font-bold w-full text-lg"
              data-testid="button-kludge-dismiss"
            >
              Got It
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      */}

      {/* Clear Cache Confirmation Dialog */}
      <Dialog open={showClearCacheDialog} onOpenChange={(open) => {
        setShowClearCacheDialog(open);
        if (!open) setCacheResult(null);
      }}>
        <DialogContent className="max-w-md bg-red-950 border-2 border-red-600">
          <DialogHeader>
            <DialogTitle className="text-red-100 text-xl flex items-center gap-2">
              <Trash2 className="w-5 h-5" />
              {cacheResult ? "Cache Cleared!" : "Clear Cache?"}
            </DialogTitle>
          </DialogHeader>
          {!cacheResult ? (
            <div className="space-y-4">
              <DialogDescription className="text-red-200 text-base leading-relaxed">
                This will delete ALL saved data from ALL apps:
              </DialogDescription>
              <ul className="text-red-100 text-xs space-y-1 list-disc list-inside">
                <li><strong>App-5, App-8, App-11, App-12, App-16</strong></li>
                <li><strong>Raindrop Generator</strong> - Presets and settings</li>
              </ul>
              <p className="text-red-300 text-sm italic">
                Page will reload. This cannot be undone!
              </p>
              <div className="flex gap-3 justify-end pt-4">
                <Button 
                  className="bg-slate-700 hover:bg-slate-600 text-white" 
                  onClick={() => setShowClearCacheDialog(false)}
                  data-testid="button-cache-cancel"
                >
                  Cancel
                </Button>
                <Button 
                  className="bg-red-600 hover:bg-red-700 text-white font-bold"
                  onClick={() => {
                    const result = clearHeavyCache();
                    setCacheResult(result);
                  }}
                  data-testid="button-cache-confirm"
                >
                  Clear All
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {cacheResult.keysCleared > 0 ? (
                <>
                  <p className="text-green-300 text-lg">
                    Freed ~{formatBytes(cacheResult.bytesFreed)} ({cacheResult.keysCleared} items)
                  </p>
                  <p className="text-red-200 text-sm">
                    All app data cleared. Click reload to apply changes.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-yellow-300 text-lg">
                    No cache data found
                  </p>
                  <p className="text-red-200 text-sm">
                    No saved data to clear.
                  </p>
                </>
              )}
              <div className="flex justify-end pt-4">
                <Button 
                  className={`${cacheResult.keysCleared > 0 ? 'bg-green-600 hover:bg-green-700' : 'bg-slate-600 hover:bg-slate-700'} text-white font-bold`}
                  onClick={() => {
                    if (cacheResult.keysCleared > 0) {
                      window.location.reload();
                    } else {
                      setShowClearCacheDialog(false);
                      setCacheResult(null);
                    }
                  }}
                  data-testid="button-cache-done"
                >
                  {cacheResult.keysCleared > 0 ? "Reload" : "Done"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Insider code dialog ─────────────────────────────────────── */}
      <Dialog open={showCodeDialog} onOpenChange={open => { setShowCodeDialog(open); setCodeError(''); }}>
        <DialogContent className="max-w-xs bg-slate-900 border-slate-700">
          <DialogHeader>
            <DialogTitle className="text-white text-lg">
              {isInsider ? 'Re-enter your code' : 'Enter your code'}
            </DialogTitle>
            <DialogDescription className="text-slate-400 text-sm">
              {isInsider
                ? 'Your insider access is saved. Re-enter the phrase any time to confirm it.'
                : 'Two words. You know the one.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 pt-2">
            <input
              ref={codeInputRef}
              data-testid="input-insider-code"
              type="text"
              value={codeInput}
              onChange={e => { setCodeInput(e.target.value); setCodeError(''); }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  if (checkCode(codeInput)) {
                    grantInsider();
                    setShowCodeDialog(false);
                    setShowJackpot(true);
                    setTimeout(() => setShowJackpot(false), 5000);
                  } else {
                    setCodeError('not quite — try again');
                  }
                }
              }}
              placeholder="type your code…"
              autoComplete="off"
              className="w-full bg-slate-800 border border-slate-600 text-white text-sm rounded-md px-3 py-2 outline-none focus:border-amber-500"
            />
            {codeError && <p className="text-red-400 text-xs">{codeError}</p>}
            <Button
              data-testid="button-submit-code"
              onClick={() => {
                if (checkCode(codeInput)) {
                  grantInsider();
                  setShowCodeDialog(false);
                  setShowJackpot(true);
                  setTimeout(() => setShowJackpot(false), 5000);
                } else {
                  setCodeError('not quite — try again');
                }
              }}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              Submit
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Jackpot flash overlay ────────────────────────────────────── */}
      {showJackpot && (
        <div
          data-testid="overlay-jackpot"
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'radial-gradient(ellipse at center, #1a0a00 0%, #000000 100%)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: 24, animation: 'jackpot-flash 0.6s ease-out',
          }}
          onClick={() => setShowJackpot(false)}
        >
          <div style={{
            fontSize: 'clamp(36px, 8vw, 72px)', fontWeight: 900, letterSpacing: '0.04em',
            background: 'linear-gradient(135deg, #f0c040 0%, #ffee88 40%, #c07808 70%, #f0c040 100%)',
            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
            filter: 'drop-shadow(0 0 24px rgba(240,192,64,0.8))',
            animation: 'jackpot-flash 1.4s ease-in-out infinite alternate',
            textAlign: 'center', padding: '0 24px',
          }}>
            JACKPOT!
          </div>
          <div style={{
            fontSize: 'clamp(14px, 3vw, 22px)', color: '#d0a040',
            fontFamily: 'Roboto Mono, monospace', textAlign: 'center',
            padding: '0 32px', lineHeight: 1.6,
            filter: 'drop-shadow(0 0 8px rgba(200,160,32,0.6))',
          }}>
            Thanks very much for all your generosity.<br/>
            Unlimited time is yours.
          </div>
          <div style={{ fontSize: 11, color: '#4a3010', marginTop: 16, fontFamily: 'Roboto Mono, monospace' }}>
            tap to dismiss
          </div>
        </div>
      )}
    </div>
  );
}
