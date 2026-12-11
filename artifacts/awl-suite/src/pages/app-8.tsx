import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Home } from "lucide-react";
import { useRef, useState, useCallback, useEffect } from "react";

interface DictionaryEntry {
  id: string;
  lexeme: string;
  gloss: string;
  resonance: string;
  category: string;
  tags: string[];
}

const initialDictionary: DictionaryEntry[] = [
  { id: "E-001", lexeme: "aurora", gloss: "first light on the horizon", resonance: "newness / clarity / rise", category: "elemental", tags: ["light", "dawn"] },
  { id: "E-012", lexeme: "zephyr", gloss: "a light west wind", resonance: "soft / passing / cool", category: "elemental", tags: ["wind", "air"] },
  { id: "E-013", lexeme: "ember", gloss: "a glowing coal", resonance: "heat / endurance / memory", category: "elemental", tags: ["fire", "warmth"] },
  { id: "E-014", lexeme: "delta", gloss: "river mouth spreading into land", resonance: "branching / flow / change", category: "elemental", tags: ["water", "river"] },
  { id: "E-015", lexeme: "terra", gloss: "the solid ground beneath us", resonance: "stable / ancient / firm", category: "elemental", tags: ["earth", "ground"] },
  { id: "E-016", lexeme: "solis", gloss: "the sun as a force", resonance: "radiant / steady / central", category: "elemental", tags: ["sun", "light"] },
  { id: "E-017", lexeme: "boreal", gloss: "northern cold air", resonance: "sharp / distant / clean", category: "elemental", tags: ["cold", "north"] },
  { id: "E-018", lexeme: "maris", gloss: "the open sea", resonance: "vast / shifting / deep", category: "elemental", tags: ["ocean", "water"] },
  { id: "E-019", lexeme: "pyra", gloss: "controlled flame", resonance: "focused / bright / rising", category: "elemental", tags: ["fire", "energy"] },
  { id: "E-020", lexeme: "strata", gloss: "layered stone", resonance: "compressed / historical / patient", category: "elemental", tags: ["rock", "time"] },
  { id: "S-011", lexeme: "ration", gloss: "food measured for survival", resonance: "careful / limited / essential", category: "survival", tags: ["food", "scarcity"] },
  { id: "S-012", lexeme: "harbor", gloss: "a safe place to rest", resonance: "shelter / pause / protection", category: "survival", tags: ["safety", "refuge"] },
  { id: "S-013", lexeme: "emberline", gloss: "heat shared between people", resonance: "warm / communal / human", category: "survival", tags: ["warmth", "bond"] },
  { id: "S-014", lexeme: "trailmark", gloss: "a sign left for others to follow", resonance: "guidance / memory / path", category: "survival", tags: ["navigation", "signal"] },
  { id: "S-015", lexeme: "canteen", gloss: "water carried for travel", resonance: "portable / vital / simple", category: "survival", tags: ["water", "travel"] },
  { id: "S-016", lexeme: "hearth", gloss: "a fire used for living", resonance: "home / heat / center", category: "survival", tags: ["fire", "home"] },
  { id: "S-017", lexeme: "forage", gloss: "searching for food", resonance: "active / necessary / alert", category: "survival", tags: ["search", "food"] },
  { id: "S-018", lexeme: "shelterline", gloss: "a temporary structure", resonance: "improvised / protective / brief", category: "survival", tags: ["shelter", "emergency"] },
  { id: "S-019", lexeme: "signalfire", gloss: "a flame used to call others", resonance: "urgent / visible / direct", category: "survival", tags: ["communication", "fire"] },
  { id: "S-020", lexeme: "lifeline", gloss: "a rope or support that saves", resonance: "tense / crucial / steady", category: "survival", tags: ["support", "safety"] },
  { id: "SO-011", lexeme: "greeting", gloss: "a simple act of welcome", resonance: "open / warm / human", category: "social", tags: ["welcome", "connection"] },
  { id: "SO-012", lexeme: "kinship", gloss: "a bond formed by relation", resonance: "deep / shared / rooted", category: "social", tags: ["family", "bond"] },
  { id: "SO-013", lexeme: "council", gloss: "a group making decisions", resonance: "deliberate / collective / steady", category: "social", tags: ["group", "decision"] },
  { id: "SO-014", lexeme: "ritual", gloss: "a repeated cultural act", resonance: "patterned / meaningful / old", category: "social", tags: ["culture", "tradition"] },
  { id: "SO-015", lexeme: "storyline", gloss: "a tale passed between people", resonance: "shared / evolving / memorable", category: "social", tags: ["story", "memory"] },
  { id: "SO-016", lexeme: "handshake", gloss: "a gesture of agreement", resonance: "direct / mutual / clear", category: "social", tags: ["agreement", "gesture"] },
  { id: "SO-017", lexeme: "chorus", gloss: "voices joined together", resonance: "harmonic / unified / strong", category: "social", tags: ["music", "group"] },
  { id: "SO-018", lexeme: "signalword", gloss: "a phrase used to coordinate", resonance: "precise / functional / quick", category: "social", tags: ["communication", "coordination"] },
  { id: "SO-019", lexeme: "bondmark", gloss: "a symbol of trust", resonance: "quiet / mutual / lasting", category: "social", tags: ["trust", "symbol"] },
  { id: "SO-020", lexeme: "farewell", gloss: "a parting phrase", resonance: "gentle / final / respectful", category: "social", tags: ["parting", "speech"] },
  { id: "M-011", lexeme: "oracle", gloss: "a source of ancient insight", resonance: "cryptic / deep / guiding", category: "mythic", tags: ["prophecy", "wisdom"] },
  { id: "M-012", lexeme: "labyrinth", gloss: "a complex winding structure", resonance: "confusing / symbolic / old", category: "mythic", tags: ["maze", "trial"] },
  { id: "M-013", lexeme: "leviathan", gloss: "a vast sea creature", resonance: "immense / deep / primal", category: "mythic", tags: ["ocean", "creature"] },
  { id: "M-014", lexeme: "phoenix", gloss: "a bird reborn from fire", resonance: "renewal / flame / cycle", category: "mythic", tags: ["rebirth", "fire"] },
  { id: "M-015", lexeme: "atlas", gloss: "a figure carrying the world", resonance: "burden / endurance / strength", category: "mythic", tags: ["strength", "earth"] },
  { id: "M-016", lexeme: "echo", gloss: "a returning sound", resonance: "repetition / memory / distance", category: "mythic", tags: ["sound", "memory"] },
  { id: "M-017", lexeme: "omen", gloss: "a sign of what may come", resonance: "uncertain / symbolic / charged", category: "mythic", tags: ["sign", "future"] },
  { id: "M-018", lexeme: "rune", gloss: "an ancient carved symbol", resonance: "etched / potent / old", category: "mythic", tags: ["symbol", "carving"] },
  { id: "M-019", lexeme: "aether", gloss: "the upper air of myth", resonance: "light / rare / elevated", category: "mythic", tags: ["sky", "spirit"] },
  { id: "M-020", lexeme: "chronos", gloss: "time personified", resonance: "endless / consuming / steady", category: "mythic", tags: ["time", "force"] },
  { id: "O-011", lexeme: "focus", gloss: "direct attention to one point", resonance: "sharp / narrow / clear", category: "operator", tags: ["attention", "precision"] },
  { id: "O-012", lexeme: "divide", gloss: "separate into parts", resonance: "clean / structured / exact", category: "operator", tags: ["math", "split"] },
  { id: "O-013", lexeme: "merge", gloss: "combine into one", resonance: "joining / smoothing / whole", category: "operator", tags: ["union", "blend"] },
  { id: "O-014", lexeme: "invert", gloss: "flip orientation or meaning", resonance: "reversal / shift / contrast", category: "operator", tags: ["reverse", "logic"] },
  { id: "O-015", lexeme: "extend", gloss: "lengthen or continue", resonance: "flow / reach / carry", category: "operator", tags: ["continue", "expand"] },
  { id: "O-016", lexeme: "reduce", gloss: "make smaller or simpler", resonance: "tighten / refine / compress", category: "operator", tags: ["simplify", "shrink"] },
  { id: "O-017", lexeme: "align", gloss: "bring into straight relation", resonance: "true / balanced / ordered", category: "operator", tags: ["balance", "order"] },
  { id: "O-018", lexeme: "shift", gloss: "move from one state to another", resonance: "change / tilt / adjust", category: "operator", tags: ["change", "motion"] },
  { id: "O-019", lexeme: "bind", gloss: "connect two elements firmly", resonance: "secure / unify / hold", category: "operator", tags: ["connect", "join"] },
  { id: "O-020", lexeme: "separate", gloss: "pull apart into distinct pieces", resonance: "clear / decisive / exact", category: "operator", tags: ["divide", "clarify"] },
  { id: "SP-001", lexeme: "border", gloss: "the edge of a place", resonance: "limit / threshold / line", category: "spatial", tags: ["edge", "boundary"] },
  { id: "SP-002", lexeme: "center", gloss: "the middle point", resonance: "balanced / grounded / still", category: "spatial", tags: ["middle", "focus"] },
  { id: "SP-003", lexeme: "corridor", gloss: "a narrow passage", resonance: "direct / channelled / tight", category: "spatial", tags: ["path", "passage"] },
  { id: "SP-004", lexeme: "horizon", gloss: "the line where sky meets earth", resonance: "distant / open / vast", category: "spatial", tags: ["sky", "distance"] },
  { id: "SP-005", lexeme: "chamber", gloss: "an enclosed space", resonance: "quiet / interior / held", category: "spatial", tags: ["room", "inside"] },
  { id: "SP-006", lexeme: "summit", gloss: "the highest point", resonance: "peak / clarity / exposure", category: "spatial", tags: ["height", "top"] },
  { id: "SP-007", lexeme: "valley", gloss: "a low area between hills", resonance: "sheltered / fertile / calm", category: "spatial", tags: ["lowland", "earth"] },
  { id: "SP-008", lexeme: "crossroads", gloss: "a place where paths meet", resonance: "choice / convergence / pause", category: "spatial", tags: ["junction", "decision"] },
  { id: "SP-009", lexeme: "archway", gloss: "a curved structural opening", resonance: "entry / frame / passage", category: "spatial", tags: ["entry", "structure"] },
  { id: "SP-010", lexeme: "plain", gloss: "a wide open expanse", resonance: "broad / exposed / free", category: "spatial", tags: ["land", "open"] },
  { id: "T-001", lexeme: "dawn", gloss: "the first appearance of light", resonance: "beginning / rise / clarity", category: "temporal", tags: ["start", "light"] },
  { id: "T-002", lexeme: "dusk", gloss: "the fading of daylight", resonance: "ending / warmth / calm", category: "temporal", tags: ["evening", "light"] },
  { id: "T-003", lexeme: "interval", gloss: "a pause between events", resonance: "suspended / quiet / thin", category: "temporal", tags: ["pause", "gap"] },
  { id: "T-004", lexeme: "cycle", gloss: "a repeating sequence", resonance: "turning / steady / inevitable", category: "temporal", tags: ["pattern", "time"] },
  { id: "T-005", lexeme: "moment", gloss: "a brief point in time", resonance: "focused / immediate / small", category: "temporal", tags: ["time", "instant"] },
  { id: "T-006", lexeme: "era", gloss: "a long distinct period", resonance: "broad / historical / defining", category: "temporal", tags: ["history", "period"] },
  { id: "T-007", lexeme: "shiftpoint", gloss: "a sudden change in direction", resonance: "sharp / decisive / quick", category: "temporal", tags: ["change", "pivot"] },
  { id: "T-008", lexeme: "memoryline", gloss: "a stretch of recalled time", resonance: "soft / drifting / deep", category: "temporal", tags: ["memory", "time"] },
  { id: "T-009", lexeme: "duration", gloss: "the length of an event", resonance: "extended / measured / steady", category: "temporal", tags: ["length", "time"] },
  { id: "T-010", lexeme: "threshold", gloss: "the moment before transition", resonance: "poised / weighted / still", category: "temporal", tags: ["transition", "edge"] }
];

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

type SentenceLengthMode = "short" | "medium" | "long" | "epic";

function getClauseCountForMode(mode: SentenceLengthMode): number {
  switch (mode) {
    case "short":  return 1;
    case "medium": return 2 + Math.floor(Math.random() * 2);
    case "long":   return 4 + Math.floor(Math.random() * 3);
    case "epic":   return 8 + Math.floor(Math.random() * 5);
    default:       return 2;
  }
}

function randomChoice<T>(arr: T[]): T | null {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function filterByCategory(dict: DictionaryEntry[], cat: string): DictionaryEntry[] {
  return dict.filter(entry => entry.category === cat);
}

function findByLexeme(dict: DictionaryEntry[], lexeme: string): DictionaryEntry | null {
  return dict.find(e => e.lexeme === lexeme) || null;
}

function filterByTag(dict: DictionaryEntry[], tag: string): DictionaryEntry[] {
  return dict.filter(entry => entry.tags && entry.tags.includes(tag));
}

function safePick(dict: DictionaryEntry[], category?: string, tag?: string): DictionaryEntry | null {
  let pool = category ? filterByCategory(dict, category) : dict.slice();
  if (tag) {
    const tagged = pool.filter(e => e.tags && e.tags.includes(tag));
    if (tagged.length > 0) pool = tagged;
  }
  return randomChoice(pool);
}

function opWord(dict: DictionaryEntry[], name: string, fallback: string): string {
  const entry = findByLexeme(dict, name);
  return entry ? entry.lexeme : fallback;
}

function buildElementalSceneClause(dict: DictionaryEntry[]): string {
  const element = safePick(dict, "elemental");
  const place = safePick(dict, "spatial");
  const time = safePick(dict, "temporal");
  if (!element || !place) return "";
  const parts: string[] = [];
  parts.push(opWord(dict, "focus", "focus"));
  parts.push(element.lexeme);
  if (place) {
    parts.push("over");
    parts.push(place.lexeme);
  }
  if (time && Math.random() < 0.7) {
    parts.push("at");
    parts.push(time.lexeme);
  }
  return parts.join(" ");
}

function buildSurvivalActionClause(dict: DictionaryEntry[]): string {
  const need = safePick(dict, "survival");
  const place = safePick(dict, "spatial");
  const time = safePick(dict, "temporal");
  if (!need) return "";
  const parts: string[] = [];
  parts.push(opWord(dict, "align", "align"));
  parts.push("with");
  parts.push(need.lexeme);
  if (place && Math.random() < 0.8) {
    parts.push("near");
    parts.push(place.lexeme);
  }
  if (time && Math.random() < 0.5) {
    parts.push("during");
    parts.push(time.lexeme);
  }
  return parts.join(" ");
}

function buildSocialWeaveClause(dict: DictionaryEntry[]): string {
  const social = safePick(dict, "social");
  const mythic = safePick(dict, "mythic");
  if (!social) return "";
  const parts: string[] = [];
  parts.push(opWord(dict, "merge", "merge"));
  parts.push(social.lexeme);
  if (mythic && Math.random() < 0.7) {
    parts.push("through");
    parts.push(mythic.lexeme);
  }
  return parts.join(" ");
}

function buildMythicFrameClause(dict: DictionaryEntry[]): string {
  const mythic = safePick(dict, "mythic");
  const time = safePick(dict, "temporal");
  if (!mythic) return "";
  const parts: string[] = [];
  const opCandidates = ["invert", "reduce", "extend", "shift"];
  const chosenOp = randomChoice(opCandidates) || "shift";
  parts.push(opWord(dict, chosenOp, chosenOp));
  parts.push(mythic.lexeme);
  if (time && Math.random() < 0.6) {
    parts.push("across");
    parts.push(time.lexeme);
  }
  return parts.join(" ");
}

function buildTemporalPivotClause(dict: DictionaryEntry[]): string {
  const t1 = safePick(dict, "temporal");
  const t2 = safePick(dict, "temporal");
  if (!t1 || !t2) return "";
  const parts: string[] = [];
  parts.push(opWord(dict, "shift", "shift"));
  parts.push("from");
  parts.push(t1.lexeme);
  parts.push("to");
  parts.push(t2.lexeme);
  return parts.join(" ");
}

function buildBindClause(dict: DictionaryEntry[]): string {
  let left = safePick(dict, "mythic");
  let right = safePick(dict, "survival");
  if (!left || !right) {
    left = safePick(dict, "elemental");
    right = safePick(dict, "social");
  }
  if (!left || !right) return "";
  const parts: string[] = [];
  parts.push(opWord(dict, "bind", "bind"));
  parts.push(left.lexeme);
  parts.push("to");
  parts.push(right.lexeme);
  return parts.join(" ");
}

const clauseBuilders = [
  buildElementalSceneClause,
  buildSurvivalActionClause,
  buildSocialWeaveClause,
  buildMythicFrameClause,
  buildTemporalPivotClause,
  buildBindClause
];

function generateSentence(dict: DictionaryEntry[], mode: SentenceLengthMode): string {
  const clauseCount = getClauseCountForMode(mode);
  const clauses: string[] = [];
  for (let i = 0; i < clauseCount; i++) {
    const builder = randomChoice(clauseBuilders);
    if (!builder) continue;
    const clause = builder(dict);
    if (clause && clause.trim().length > 0) {
      clauses.push(clause);
    }
  }
  if (clauses.length === 0) {
    clauses.push("focus aurora over horizon at dawn");
  }
  const separator = mode === "epic" ? " / " : ", ";
  return clauses.join(separator);
}

function getModeFromPos(pos: number): { code: string; label: string } {
  if (pos < 0.125) return { code: "LIT", label: "literal" };
  if (pos < 0.375) return { code: "GLS", label: "gloss" };
  if (pos < 0.625) return { code: "RES", label: "resonance" };
  if (pos < 0.875) return { code: "POE", label: "poetic" };
  return { code: "MAX", label: "maximal mythic" };
}

function countSyllables(word: string): number {
  const vowels = word.toLowerCase().match(/[aeiouy]+/g);
  if (!vowels) return 1;
  let count = vowels.length;
  if (word.toLowerCase().endsWith("e") && count > 1) count--;
  return Math.max(1, count);
}

function whisperNoise(n: number): string {
  const consonants = "bcdfghjklmnprstvwxz";
  const vowels = "aeiou";
  let result = "";
  for (let i = 0; i < n; i++) {
    result += consonants[Math.floor(Math.random() * consonants.length)];
    result += vowels[Math.floor(Math.random() * vowels.length)];
  }
  return result;
}

export default function App8() {
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>([...initialDictionary]);
  const [glyphIndex, setGlyphIndex] = useState(0);
  const [sliderPos, setSliderPos] = useState(0);
  const [scrambleMeta, setScrambleMeta] = useState(0);
  const [outputLines, setOutputLines] = useState<string[]>([]);
  const [tokenCount, setTokenCount] = useState(0);
  const [syllableCount, setSyllableCount] = useState(0);
  const [statusText, setStatusText] = useState("idle · awaiting first utterance");
  const [bindNote, setBindNote] = useState("");
  
  const [newLexeme, setNewLexeme] = useState("");
  const [newGloss, setNewGloss] = useState("");
  const [newCategory, setNewCategory] = useState("elemental");
  const [newResonance, setNewResonance] = useState("");
  const [newTags, setNewTags] = useState("");
  const [sentenceLengthMode, setSentenceLengthMode] = useState<SentenceLengthMode>("medium");

  const glyphCanvasRef = useRef<HTMLCanvasElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const metaKnobRef = useRef<HTMLDivElement>(null);

  const currentEntry = dictionary[glyphIndex] || dictionary[0];
  const mode = getModeFromPos(sliderPos);
  
  const lex = clamp(0.05 + 0.8 * scrambleMeta, 0, 1);
  const syn = clamp(0.05 + 0.7 * scrambleMeta, 0, 1);
  const pro = clamp(0.10 + 0.6 * scrambleMeta, 0, 1);
  const myth = clamp(0.15 + 0.85 * scrambleMeta, 0, 1);

  const drawGlyph = useCallback(() => {
    const canvas = glyphCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.fillStyle = "#0a0a0f";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(34, 139, 34, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(34, 139, 34, 0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 50, cy - 30);
    ctx.lineTo(cx + 50, cy + 30);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 40, cy - 40);
    ctx.lineTo(cx - 30, cy + 50);
    ctx.stroke();

    const nodePositions = [
      { x: cx - 35, y: cy - 25 },
      { x: cx + 40, y: cy - 10 },
      { x: cx - 10, y: cy + 45 },
      { x: cx + 25, y: cy + 30 }
    ];

    nodePositions.forEach((pos) => {
      const gradient = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 12);
      gradient.addColorStop(0, "rgba(100, 255, 100, 0.9)");
      gradient.addColorStop(0.5, "rgba(34, 139, 34, 0.5)");
      gradient.addColorStop(1, "rgba(34, 139, 34, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
      ctx.fill();
      
      ctx.fillStyle = "#90EE90";
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }, []);

  useEffect(() => {
    drawGlyph();
  }, [drawGlyph, glyphIndex]);

  const handleSliderDrag = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!sliderRef.current) return;
    const rect = sliderRef.current.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const pos = clamp((clientX - rect.left) / rect.width, 0, 1);
    setSliderPos(pos);
  }, []);

  const handleMetaDrag = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!metaKnobRef.current) return;
    const rect = metaKnobRef.current.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const pos = clamp((clientX - rect.left) / rect.width, 0, 1);
    setScrambleMeta(pos);
  }, []);

  const buildUtterance = useCallback(() => {
    const head = currentEntry;
    const supports = dictionary.filter((_, i) => i !== glyphIndex).slice(0, 3);
    const support1 = supports[0] || head;
    const support2 = supports[1] || head;

    let line = "";
    switch (mode.label) {
      case "literal":
        line = `${head.lexeme} = ${head.gloss}`;
        break;
      case "gloss":
        line = `${head.lexeme} ⇢ ${head.gloss} (${head.category})`;
        break;
      case "resonance":
        line = `${head.lexeme} :: ${head.resonance}`;
        break;
      case "poetic":
        line = `${head.lexeme} under ${support1.lexeme} // ${head.gloss}`;
        break;
      case "maximal mythic":
        line = `⟦${head.lexeme}⟧ rides with ${support1.lexeme} · ${support2.lexeme} … // ${head.resonance}`;
        break;
    }

    if (scrambleMeta > 0.15) {
      const noiseCount = Math.floor(scrambleMeta * 4) + 1;
      line += ` ~ ${whisperNoise(noiseCount)}`;
    }

    return line;
  }, [currentEntry, dictionary, glyphIndex, mode.label, scrambleMeta]);

  const handleGenerate = () => {
    const line = generateSentence(dictionary, sentenceLengthMode);
    setOutputLines(prev => [...prev, line]);
    
    const tokens = line.split(/\s+/).length;
    const sylls = line.split(/\s+/).reduce((acc, word) => acc + countSyllables(word), 0);
    
    setTokenCount(prev => prev + tokens);
    setSyllableCount(prev => prev + sylls);
    setStatusText(`stream active · ${sentenceLengthMode} mode`);
  };

  const handleReshuffle = () => {
    setGlyphIndex(prev => (prev + 1) % dictionary.length);
  };

  const handleSoftClear = () => {
    setOutputLines([]);
    setTokenCount(0);
    setSyllableCount(0);
    setStatusText("cleared · ready");
  };

  const handleHardReset = () => {
    setSliderPos(0);
    setScrambleMeta(0);
    setOutputLines([]);
    setTokenCount(0);
    setSyllableCount(0);
    setGlyphIndex(0);
    setStatusText("reset · awaiting first utterance");
  };

  const handleBind = () => {
    if (!newLexeme.trim() || !newGloss.trim()) {
      setBindNote("Error: lexeme and gloss are required");
      return;
    }

    const categoryPrefix = newCategory.charAt(0).toUpperCase();
    const existingOfCategory = dictionary.filter(d => d.id.startsWith(categoryPrefix)).length;
    const newId = `${categoryPrefix}-${String(existingOfCategory + 1).padStart(3, "0")}`;

    const newEntry: DictionaryEntry = {
      id: newId,
      lexeme: newLexeme.trim().toLowerCase(),
      gloss: newGloss.trim(),
      resonance: newResonance.trim() || "(user-defined resonance)",
      category: newCategory,
      tags: newTags.split(",").map(t => t.trim()).filter(Boolean)
    };

    setDictionary(prev => [...prev, newEntry]);
    setGlyphIndex(dictionary.length);
    setBindNote(`bound ${newId} to field; available for all future utterances.`);
    
    setNewLexeme("");
    setNewGloss("");
    setNewResonance("");
    setNewTags("");
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: "#0a0a0f", color: "#e0e0e0" }}>
      <div className="flex items-center justify-between p-3 border-b" style={{ borderColor: "#1a1a2e" }}>
        <Link href="/">
          <Button size="icon" style={{ backgroundColor: "#228B22" }} className="text-white" data-testid="button-home">
            <Home className="w-5 h-5" />
          </Button>
        </Link>
        <span className="text-sm tracking-widest uppercase" style={{ color: "#90EE90" }}>Jungian Friend</span>
        <div className="w-9" />
      </div>

      <div className="p-4 grid gap-4" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <div className="space-y-4">
          <div className="rounded-lg p-4" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="flex justify-between text-xs mb-2">
              <span style={{ color: "#666" }}>{currentEntry.id}</span>
              <span className="px-2 py-0.5 rounded text-xs" style={{ backgroundColor: "#1a1a2e", color: "#90EE90" }}>
                {currentEntry.category.toUpperCase()} · GLYPH
              </span>
            </div>
            
            <div className="flex justify-center mb-3">
              <canvas 
                ref={glyphCanvasRef} 
                width={180} 
                height={180} 
                className="rounded"
                style={{ backgroundColor: "#0a0a0f" }}
              />
            </div>
            
            <div className="text-center text-lg tracking-widest mb-3" style={{ color: "#90EE90" }}>
              {currentEntry.lexeme.toUpperCase()}
            </div>
            
            <div className="space-y-1 text-xs" style={{ color: "#888" }}>
              <div><span style={{ color: "#555" }}>Lexeme:</span> {currentEntry.lexeme}</div>
              <div><span style={{ color: "#555" }}>Gloss:</span> {currentEntry.gloss}</div>
              <div><span style={{ color: "#555" }}>Resonance:</span> {currentEntry.resonance}</div>
            </div>
            
            <div className="flex flex-wrap gap-1 mt-3">
              {currentEntry.tags.map((tag, i) => (
                <span 
                  key={i} 
                  className="px-2 py-0.5 rounded-full text-xs"
                  style={{ backgroundColor: "#1a2e1a", color: "#90EE90" }}
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-lg p-4" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="text-xs uppercase tracking-wider mb-2" style={{ color: "#666" }}>Translation Slider</div>
            <div 
              ref={sliderRef}
              className="h-8 rounded-full cursor-pointer relative"
              style={{ backgroundColor: "#1a1a2e" }}
              onMouseDown={handleSliderDrag}
              onMouseMove={(e) => e.buttons === 1 && handleSliderDrag(e)}
              onTouchStart={handleSliderDrag}
              onTouchMove={handleSliderDrag}
              data-testid="slider-translation"
            >
              <div 
                className="absolute top-0 left-0 h-full rounded-full"
                style={{ 
                  width: `${sliderPos * 100}%`,
                  background: "linear-gradient(90deg, #228B22, #90EE90)",
                  boxShadow: "0 0 10px rgba(144, 238, 144, 0.5)"
                }}
              />
              <div 
                className="absolute top-1/2 -translate-y-1/2 w-10 h-6 rounded flex items-center justify-center text-xs font-bold"
                style={{ 
                  left: `calc(${sliderPos * 100}% - 20px)`,
                  backgroundColor: "#228B22",
                  color: "#fff",
                  boxShadow: "0 0 8px rgba(34, 139, 34, 0.8)"
                }}
              >
                {mode.code}
              </div>
            </div>
            <div className="flex justify-between mt-2 text-xs">
              <span style={{ color: "#90EE90" }}>{sliderPos.toFixed(2)}</span>
              <span style={{ color: "#666" }}>{mode.label}</span>
            </div>
          </div>

          <div className="rounded-lg p-4" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="text-xs uppercase tracking-wider mb-2" style={{ color: "#666" }}>Scramble Matrix</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Lexical", value: lex },
                { label: "Syntax", value: syn },
                { label: "Prosody", value: pro },
                { label: "Mythic", value: myth }
              ].map((item) => (
                <div key={item.label} className="p-2 rounded" style={{ backgroundColor: "#1a1a2e" }}>
                  <div className="text-xs mb-1" style={{ color: "#888" }}>{item.label}</div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ backgroundColor: "#0a0a0f" }}>
                    <div 
                      className="h-full rounded-full"
                      style={{ 
                        width: `${item.value * 100}%`,
                        backgroundColor: "#228B22"
                      }}
                    />
                  </div>
                  <div className="text-xs mt-1" style={{ color: "#90EE90" }}>{item.value.toFixed(2)}</div>
                </div>
              ))}
            </div>
            
            <div className="mt-3">
              <div className="text-xs mb-1" style={{ color: "#666" }}>Meta-Scrambler</div>
              <div 
                ref={metaKnobRef}
                className="h-10 rounded-full cursor-pointer relative"
                style={{ backgroundColor: "#1a1a2e" }}
                onMouseDown={handleMetaDrag}
                onMouseMove={(e) => e.buttons === 1 && handleMetaDrag(e)}
                onTouchStart={handleMetaDrag}
                onTouchMove={handleMetaDrag}
                data-testid="knob-meta-scrambler"
              >
                <div 
                  className="absolute top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
                  style={{ 
                    left: `calc(${scrambleMeta * 100}% - 16px)`,
                    backgroundColor: "#228B22",
                    color: "#fff",
                    boxShadow: "0 0 12px rgba(34, 139, 34, 0.8)"
                  }}
                >
                  {scrambleMeta.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg p-4" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm uppercase tracking-wider" style={{ color: "#90EE90" }}>Symbolic Stream</span>
              <div className="flex gap-2">
                <span className="px-2 py-0.5 rounded text-xs" style={{ backgroundColor: "#1a2e1a", color: "#90EE90" }}>
                  MODE: {mode.code}
                </span>
                <span className="px-2 py-0.5 rounded text-xs" style={{ backgroundColor: "#1a2e1a", color: "#90EE90" }}>
                  SCR: {scrambleMeta.toFixed(2)}
                </span>
              </div>
            </div>
            
            <div 
              className="h-48 overflow-y-auto rounded p-3 font-mono text-sm space-y-1"
              style={{ backgroundColor: "#0a0a0f" }}
              data-testid="output-stream"
            >
              {outputLines.length === 0 ? (
                <div style={{ color: "#444" }}>tap 'Generate' to breathe the field…</div>
              ) : (
                outputLines.map((line, i) => (
                  <div key={i} style={{ color: "#c0c0c0" }}>{line}</div>
                ))
              )}
            </div>
            
            <div className="flex justify-between mt-2 text-xs" style={{ color: "#555" }}>
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: outputLines.length ? "#228B22" : "#444" }} />
                <span>{statusText}</span>
              </div>
              <span>{tokenCount} tokens · {syllableCount} syllables</span>
            </div>
          </div>

          <div className="rounded-lg p-3 mb-2" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="text-xs uppercase tracking-wider mb-2" style={{ color: "#666" }}>Sentence Length</div>
            <div className="flex gap-2">
              {(["short", "medium", "long", "epic"] as SentenceLengthMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setSentenceLengthMode(m)}
                  className="flex-1 px-2 py-1 rounded text-xs uppercase tracking-wider transition-colors"
                  style={{
                    backgroundColor: sentenceLengthMode === m ? "#228B22" : "#1a1a2e",
                    color: sentenceLengthMode === m ? "#fff" : "#888",
                    border: sentenceLengthMode === m ? "1px solid #90EE90" : "1px solid #333"
                  }}
                  data-testid={`button-mode-${m}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button 
              onClick={handleGenerate}
              className="text-white"
              style={{ backgroundColor: "#228B22" }}
              data-testid="button-generate"
            >
              Generate
            </Button>
            <Button 
              onClick={handleReshuffle}
              variant="outline"
              style={{ borderColor: "#228B22", color: "#90EE90" }}
              data-testid="button-reshuffle"
            >
              Reshuffle Glyph
            </Button>
            <Button 
              onClick={handleSoftClear}
              variant="outline"
              style={{ borderColor: "#333", color: "#888" }}
              data-testid="button-soft-clear"
            >
              Soft Clear
            </Button>
            <Button 
              onClick={handleHardReset}
              variant="outline"
              style={{ borderColor: "#333", color: "#888" }}
              data-testid="button-hard-reset"
            >
              Hard Reset
            </Button>
          </div>

          <div className="rounded-lg p-4" style={{ backgroundColor: "#12121a", border: "1px solid #1a1a2e" }}>
            <div className="text-sm uppercase tracking-wider mb-3" style={{ color: "#90EE90" }}>Add New Word</div>
            
            <div className="space-y-2">
              <input
                type="text"
                placeholder="Lexeme"
                value={newLexeme}
                onChange={(e) => setNewLexeme(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm"
                style={{ backgroundColor: "#1a1a2e", border: "1px solid #333", color: "#e0e0e0" }}
                data-testid="input-lexeme"
              />
              <input
                type="text"
                placeholder="Gloss"
                value={newGloss}
                onChange={(e) => setNewGloss(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm"
                style={{ backgroundColor: "#1a1a2e", border: "1px solid #333", color: "#e0e0e0" }}
                data-testid="input-gloss"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm"
                style={{ backgroundColor: "#1a1a2e", border: "1px solid #333", color: "#e0e0e0" }}
                data-testid="select-category"
              >
                <option value="elemental">Elemental</option>
                <option value="survival">Survival</option>
                <option value="social">Social</option>
                <option value="mythic">Mythic</option>
                <option value="operator">Operator</option>
                <option value="spatial">Spatial</option>
                <option value="temporal">Temporal</option>
              </select>
              <input
                type="text"
                placeholder="Resonance"
                value={newResonance}
                onChange={(e) => setNewResonance(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm"
                style={{ backgroundColor: "#1a1a2e", border: "1px solid #333", color: "#e0e0e0" }}
                data-testid="input-resonance"
              />
              <input
                type="text"
                placeholder="Tags (comma-separated)"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                className="w-full px-3 py-2 rounded text-sm"
                style={{ backgroundColor: "#1a1a2e", border: "1px solid #333", color: "#e0e0e0" }}
                data-testid="input-tags"
              />
              <Button 
                onClick={handleBind}
                className="w-full text-white"
                style={{ backgroundColor: "#228B22" }}
                data-testid="button-bind"
              >
                Bind
              </Button>
              {bindNote && (
                <div className="text-xs mt-2" style={{ color: bindNote.startsWith("Error") ? "#ff6b6b" : "#90EE90" }}>
                  {bindNote}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 768px) {
          .grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
