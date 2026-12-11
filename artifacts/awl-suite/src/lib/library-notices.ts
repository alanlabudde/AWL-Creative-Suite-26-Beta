import react from "../../node_modules/react/LICENSE?raw";
import reactDom from "../../node_modules/react-dom/LICENSE?raw";
import scheduler from "../../node_modules/scheduler/LICENSE?raw";
import lucide from "../../node_modules/lucide-react/LICENSE?raw";
import queryCore from "../../node_modules/@tanstack/query-core/LICENSE?raw";
import reactQuery from "../../node_modules/@tanstack/react-query/LICENSE?raw";
import tailwind from "../../node_modules/tailwindcss/LICENSE?raw";
import motion from "../../node_modules/framer-motion/LICENSE.md?raw";
import zod from "../../node_modules/zod/LICENSE?raw";
import reactionDiffusion from "../../public/reaction-diffusion-playground/LICENSE?raw";
import krinkle from "../krinkle/THIRD_PARTY_NOTICES.md?raw";
import aperiodicPairs from "../aperiodic-pairs/THIRD_PARTY_NOTICES.md?raw";
import matter from "../../node_modules/matter-js/LICENSE?raw";
import polyDecomp from "../../node_modules/poly-decomp/LICENSE?raw";
import three from "../../node_modules/three/LICENSE?raw";
import simpleKeyboard from "../pages/flying-world/REACT_SIMPLE_KEYBOARD_LICENSE.txt?raw";
import tactileJs from "../../public/tactile-demo/LICENSE?raw";
import p5 from "../../public/tactile-demo/P5-LICENSE.txt?raw";
import quickSettings from "../../public/tactile-demo/demo/quicksettings-LICENSE.txt?raw";
import cosmodialLicense from "../../public/cosmodial/LICENSE?raw";
import cosmodialAttribution from "../../public/cosmodial/ATTRIBUTION.md?raw";

// Import the actual installed notice files rather than paraphrasing their terms.
// These raw imports ship inside the public page's build, not only in source Git.
export const libraryNotices = [
  { name: "React", text: react },
  { name: "React DOM", text: reactDom },
  { name: "React Scheduler", text: scheduler },
  { name: "Lucide React", text: lucide },
  { name: "TanStack Query Core", text: queryCore },
  { name: "TanStack React Query", text: reactQuery },
  { name: "Tailwind CSS", text: tailwind },
  { name: "Framer Motion", text: motion },
  { name: "Zod", text: zod },
  { name: "Modulo Krinkle tile generator (MIT)", text: krinkle },
  { name: "David Ryan's Aperiodic Pair Gallery (MIT)", text: aperiodicPairs },
  { name: "Matter.js rigid-body physics (MIT)", text: matter },
  { name: "poly-decomp convex decomposition (MIT)", text: polyDecomp },
  { name: "Three.js 3D renderer (MIT)", text: three },
  { name: "React Simple Keyboard (MIT)", text: simpleKeyboard },
  { name: "TactileJS isohedral tiling library (BSD-3-Clause)", text: tactileJs },
  { name: "p5.js 1.0.0 (LGPL-2.1)", text: p5 },
  { name: "QuickSettings 3.0.1 (MIT)", text: quickSettings },
  { name: "Cosmodial Sky Atlas — application MIT license", text: cosmodialLicense },
  { name: "Cosmodial Sky Atlas — full bundled data and asset attribution", text: cosmodialAttribution },
];

export const reactionDiffusionNotice = reactionDiffusion;
