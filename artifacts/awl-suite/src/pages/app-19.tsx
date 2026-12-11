import { useState, useEffect, useCallback } from "react";
import { Link } from "wouter";
import { Home, Settings, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const defaultVerbs = ["be", "have", "do", "say", "get", "make", "go", "know", "take", "see"];
const defaultNouns = ["time", "person", "year", "way", "day", "thing", "man", "world", "life", "hand"];
const defaultAdjs = ["good", "new", "first", "last", "long", "great", "little", "own", "other", "old"];
const defaultAdvs = ["very", "really", "just", "still", "even", "also", "always", "never", "often", "usually"];

const STORAGE_KEY = "stmp_custom_words";

const consonants = ["t", "n", "r", "s", "l", "h", "d", "c", "m", "f", "p", "g", "b", "v", "k"];
const vowels = ["a", "e", "i", "o", "u"];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

const shortTemplates = ["CV", "CVC", "VC"];
const longTemplates = ["CVCV", "CVVC", "CVCVC", "CVCCV", "CVCVCV"];

function makeSyllable(template: string): string {
  let out = "";
  for (const ch of template) {
    if (ch === "C") out += pick(consonants);
    else if (ch === "V") out += pick(vowels);
  }
  return out;
}

function generateNoiseWord(syllables: number): string {
  if (syllables <= 1) {
    const t = pick(shortTemplates);
    return makeSyllable(t);
  }
  const parts: string[] = [];
  for (let i = 0; i < syllables; i++) {
    const useLong = Math.random() < 0.4;
    const t = useLong ? pick(longTemplates) : pick(shortTemplates);
    parts.push(makeSyllable(t));
  }
  return parts.join("").toLowerCase();
}

function generateMotif(min: number, max: number): string {
  const syllables = randomInt(min, max);
  return generateNoiseWord(syllables);
}

function chance(p: number): boolean {
  return Math.random() < p;
}

function loadCustomWords() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        verbs: parsed.verbs || [...defaultVerbs],
        nouns: parsed.nouns || [...defaultNouns],
        adjs: parsed.adjs || [...defaultAdjs],
        advs: parsed.advs || [...defaultAdvs],
        motifA: parsed.motifA || "",
        motifB: parsed.motifB || "",
        pauseEnabled: parsed.pauseEnabled ?? true,
        pauseRate: parsed.pauseRate ?? 35
      };
    }
  } catch {}
  return { verbs: [...defaultVerbs], nouns: [...defaultNouns], adjs: [...defaultAdjs], advs: [...defaultAdvs], motifA: "", motifB: "", pauseEnabled: true, pauseRate: 35 };
}

export default function App19() {
  const [verbFreq, setVerbFreq] = useState(0.5);
  const [nounFreq, setNounFreq] = useState(0.5);
  const [adjFreq, setAdjFreq] = useState(0.3);
  const [advFreq, setAdvFreq] = useState(0.3);
  const [noiseDensity, setNoiseDensity] = useState(0.5);
  const [noiseLength, setNoiseLength] = useState(0.5);
  const [motifA, setMotifA] = useState(0.3);
  const [motifB, setMotifB] = useState(0.2);
  const [motifAMin, setMotifAMin] = useState(1);
  const [motifAMax, setMotifAMax] = useState(3);
  const [motifBMin, setMotifBMin] = useState(1);
  const [motifBMax, setMotifBMax] = useState(3);
  const [stress, setStress] = useState(0.6);
  const [phraseVar, setPhraseVar] = useState(0.5);
  const [ornament, setOrnament] = useState(0.4);
  const [length, setLength] = useState(0.1);
  const [output, setOutput] = useState("");
  
  const [showWordEditor, setShowWordEditor] = useState(false);
  const [customWords, setCustomWords] = useState(loadCustomWords);
  const [editVerbs, setEditVerbs] = useState<string[]>([]);
  const [editNouns, setEditNouns] = useState<string[]>([]);
  const [editAdjs, setEditAdjs] = useState<string[]>([]);
  const [editAdvs, setEditAdvs] = useState<string[]>([]);
  const [editMotifA, setEditMotifA] = useState("");
  const [editMotifB, setEditMotifB] = useState("");
  const [editPauseEnabled, setEditPauseEnabled] = useState(true);
  const [editPauseRate, setEditPauseRate] = useState(35);
  
  const openEditor = () => {
    setEditVerbs([...customWords.verbs]);
    setEditNouns([...customWords.nouns]);
    setEditAdjs([...customWords.adjs]);
    setEditAdvs([...customWords.advs]);
    setEditMotifA(customWords.motifA || "");
    setEditMotifB(customWords.motifB || "");
    setEditPauseEnabled(customWords.pauseEnabled ?? true);
    setEditPauseRate(customWords.pauseRate ?? 35);
    setShowWordEditor(true);
  };
  
  const saveWords = () => {
    const newWords = { 
      verbs: editVerbs, 
      nouns: editNouns, 
      adjs: editAdjs, 
      advs: editAdvs, 
      motifA: editMotifA.trim(), 
      motifB: editMotifB.trim(),
      pauseEnabled: editPauseEnabled,
      pauseRate: editPauseRate
    };
    setCustomWords(newWords);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newWords));
    setShowWordEditor(false);
  };
  
  const resetToDefaults = () => {
    setEditVerbs([...defaultVerbs]);
    setEditNouns([...defaultNouns]);
    setEditAdjs([...defaultAdjs]);
    setEditAdvs([...defaultAdvs]);
    setEditMotifA("");
    setEditMotifB("");
    setEditPauseEnabled(true);
    setEditPauseRate(35);
  };
  
  const verbs = customWords.verbs;
  const nouns = customWords.nouns;
  const adjs = customWords.adjs;
  const advs = customWords.advs;

  const generateText = useCallback(() => {
    const baseLines = 18;
    const totalLines = baseLines + Math.round(length * 20);

    const motifAWord = customWords.motifA || generateMotif(motifAMin, motifAMax);
    const motifBWord = customWords.motifB || generateMotif(motifBMin, motifBMax);

    const realPool: string[] = [];
    function pushWeighted(arr: string[], weight: number) {
      const count = Math.round(weight * 5);
      for (let i = 0; i < count; i++) {
        realPool.push(...arr);
      }
    }

    pushWeighted(verbs, verbFreq);
    pushWeighted(nouns, nounFreq);
    pushWeighted(adjs, adjFreq);
    pushWeighted(advs, advFreq);

    if (realPool.length === 0) {
      realPool.push(...verbs, ...nouns, ...adjs, ...advs);
    }

    function pickRealWord(): string {
      return pick(realPool);
    }

    function pickNoiseSyllables(): number {
      const r = Math.random();
      if (noiseLength < 0.3) {
        if (r < 0.7) return 1;
        if (r < 0.9) return 2;
        return 3;
      } else if (noiseLength < 0.7) {
        if (r < 0.4) return 1;
        if (r < 0.7) return 2;
        if (r < 0.9) return 3;
        return randomInt(4, 5);
      } else {
        if (r < 0.2) return 1;
        if (r < 0.5) return 2;
        if (r < 0.8) return randomInt(3, 4);
        return randomInt(5, 6);
      }
    }

    function getPhraseLength(): number {
      const base = 8;
      const swing = Math.round(phraseVar * 8);
      return Math.max(4, base + randomInt(-swing, swing));
    }

    function maybeOrnament(words: string[]): string[] {
      if (ornament <= 0.05) return words;
      const result: string[] = [];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        result.push(w);
        if (chance(ornament * 0.15)) {
          result.push(",");
        }
        if (chance(ornament * 0.1) && i > 0) {
          result.push(words[i - 1]);
        }
      }
      return result;
    }

    function applyStressPattern(words: string[]): string[] {
      if (stress < 0.2) return words;
      const out: string[] = [];
      let strong = true;
      for (const w of words) {
        if (strong && w.length <= 4 && chance(stress * 0.7)) {
          const extra = generateNoiseWord(randomInt(2, 3));
          out.push(extra);
        }
        out.push(w);
        strong = !strong;
      }
      return out;
    }

    const lines: string[] = [];

    for (let i = 0; i < totalLines; i++) {
      const phraseLength = getPhraseLength();
      let words: string[] = [];

      for (let j = 0; j < phraseLength; j++) {
        if (chance(motifA * 0.1)) {
          words.push(motifAWord);
          continue;
        }
        if (chance(motifB * 0.1)) {
          words.push(motifBWord);
          continue;
        }

        if (chance(noiseDensity)) {
          const sylls = pickNoiseSyllables();
          words.push(generateNoiseWord(sylls));
        } else {
          words.push(pickRealWord());
        }
      }

      words = applyStressPattern(words);
      words = maybeOrnament(words);
      
      if (customWords.pauseEnabled && customWords.pauseRate > 0) {
        const pausedWords: string[] = [];
        for (const w of words) {
          pausedWords.push(w);
          if (chance(customWords.pauseRate / 100 * 0.3)) {
            pausedWords.push("...");
          }
        }
        words = pausedWords;
      }

      if (words.length > 0) {
        words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
      }
      let line = words.join(" ");
      if (!/[.!?]$/.test(line)) {
        line += ".";
      }
      lines.push(line);
    }

    const motifInfo = "// Motif A: " + motifAWord + " | Motif B: " + motifBWord + "\n\n";
    setOutput(motifInfo + lines.join("\n"));
  }, [verbFreq, nounFreq, adjFreq, advFreq, noiseDensity, noiseLength, motifA, motifB, motifAMin, motifAMax, motifBMin, motifBMax, stress, phraseVar, ornament, length, verbs, nouns, adjs, advs, customWords.motifA, customWords.motifB, customWords.pauseEnabled, customWords.pauseRate]);

  useEffect(() => {
    generateText();
  }, [generateText]);

  const sliderStyle = "w-full h-2 bg-[#333] rounded-lg appearance-none cursor-pointer accent-[#666]";

  return (
    <div className="flex flex-col h-screen" style={{ backgroundColor: "#111111", color: "#f8f5e7" }}>
      <div 
        className="text-center py-2 text-sm tracking-[0.18em] border-b"
        style={{ borderColor: "#333333" }}
      >
        <div className="flex items-center justify-center gap-4">
          <Link href="/">
            <Button 
              size="icon" 
              className="bg-orange-500 hover:bg-orange-600 text-white"
              data-testid="button-back"
            >
              <Home className="w-5 h-5" />
            </Button>
          </Link>
          <span>STATISTICAL PHONOTACTIC TEXTURE MODELING</span>
          <Button 
            size="icon" 
            variant="outline"
            className="border-gray-600"
            onClick={openEditor}
            data-testid="button-customize-words"
          >
            <Settings className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        <div 
          className="w-80 max-w-[45%] p-3 overflow-y-auto border-r"
          style={{ backgroundColor: "#1a1a1a", borderColor: "#333333" }}
        >
          <div className="mb-4 pb-2 border-b" style={{ borderColor: "#333333" }}>
            <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
              Real word anchors
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Verb frequency</span>
                <span style={{ color: "#b8b1a0" }}>{verbFreq.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={verbFreq}
                onChange={(e) => setVerbFreq(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-verb-freq"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Noun frequency</span>
                <span style={{ color: "#b8b1a0" }}>{nounFreq.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={nounFreq}
                onChange={(e) => setNounFreq(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-noun-freq"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Adjective frequency</span>
                <span style={{ color: "#b8b1a0" }}>{adjFreq.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={adjFreq}
                onChange={(e) => setAdjFreq(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-adj-freq"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Adverb frequency</span>
                <span style={{ color: "#b8b1a0" }}>{advFreq.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={advFreq}
                onChange={(e) => setAdvFreq(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-adv-freq"
              />
            </div>
          </div>

          <div className="mb-4 pb-2 border-b" style={{ borderColor: "#333333" }}>
            <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
              Noise distribution
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Noise vs real</span>
                <span style={{ color: "#b8b1a0" }}>{noiseDensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={noiseDensity}
                onChange={(e) => setNoiseDensity(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-noise-density"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Noise length bias</span>
                <span style={{ color: "#b8b1a0" }}>{noiseLength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={noiseLength}
                onChange={(e) => setNoiseLength(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-noise-length"
              />
            </div>
          </div>

          <div className="mb-4 pb-2 border-b" style={{ borderColor: "#333333" }}>
            <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
              Motif controls
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Motif A frequency</span>
                <span style={{ color: "#b8b1a0" }}>{motifA.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={motifA}
                onChange={(e) => setMotifA(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-motif-a"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Motif B frequency</span>
                <span style={{ color: "#b8b1a0" }}>{motifB.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={motifB}
                onChange={(e) => setMotifB(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-motif-b"
              />
            </div>

            <div className="text-xs uppercase tracking-[0.16em] mb-1 mt-3" style={{ color: "#dcd6c5" }}>
              Motif A syllables
            </div>
            <div className="flex gap-1.5 mb-2">
              <input
                type="number"
                min="1"
                value={motifAMin}
                onChange={(e) => setMotifAMin(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-12 px-1 py-0.5 text-xs border"
                style={{ backgroundColor: "#222", borderColor: "#444", color: "#f8f5e7" }}
                data-testid="input-motif-a-min"
              />
              <input
                type="number"
                min="1"
                value={motifAMax}
                onChange={(e) => setMotifAMax(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-12 px-1 py-0.5 text-xs border"
                style={{ backgroundColor: "#222", borderColor: "#444", color: "#f8f5e7" }}
                data-testid="input-motif-a-max"
              />
            </div>

            <div className="text-xs uppercase tracking-[0.16em] mb-1" style={{ color: "#dcd6c5" }}>
              Motif B syllables
            </div>
            <div className="flex gap-1.5 mb-2">
              <input
                type="number"
                min="1"
                value={motifBMin}
                onChange={(e) => setMotifBMin(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-12 px-1 py-0.5 text-xs border"
                style={{ backgroundColor: "#222", borderColor: "#444", color: "#f8f5e7" }}
                data-testid="input-motif-b-min"
              />
              <input
                type="number"
                min="1"
                value={motifBMax}
                onChange={(e) => setMotifBMax(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-12 px-1 py-0.5 text-xs border"
                style={{ backgroundColor: "#222", borderColor: "#444", color: "#f8f5e7" }}
                data-testid="input-motif-b-max"
              />
            </div>
          </div>

          <div className="mb-4 pb-2 border-b" style={{ borderColor: "#333333" }}>
            <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
              Cadence / prosody
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Stress alternation</span>
                <span style={{ color: "#b8b1a0" }}>{stress.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={stress}
                onChange={(e) => setStress(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-stress"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Phrase variability</span>
                <span style={{ color: "#b8b1a0" }}>{phraseVar.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={phraseVar}
                onChange={(e) => setPhraseVar(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-phrase-var"
              />
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Ornamentation</span>
                <span style={{ color: "#b8b1a0" }}>{ornament.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={ornament}
                onChange={(e) => setOrnament(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-ornament"
              />
            </div>
          </div>

          <div>
            <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
              Output
            </div>

            <div className="mb-2">
              <div className="flex justify-between text-xs mb-1">
                <span>Page length</span>
                <span style={{ color: "#b8b1a0" }}>{length.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={length}
                onChange={(e) => setLength(parseFloat(e.target.value))}
                className={sliderStyle}
                data-testid="slider-length"
              />
            </div>

            <div className="flex gap-2 mt-2">
              <button
                onClick={generateText}
                className="px-3 py-1.5 text-xs border cursor-pointer"
                style={{ 
                  backgroundColor: "#333333", 
                  color: "#f8f5e7", 
                  borderColor: "#555555" 
                }}
                data-testid="button-generate"
              >
                Generate
              </button>
              <button
                onClick={() => setOutput("")}
                className="px-3 py-1.5 text-xs border cursor-pointer"
                style={{ 
                  backgroundColor: "#333333", 
                  color: "#f8f5e7", 
                  borderColor: "#555555" 
                }}
                data-testid="button-clear"
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        <div 
          className="flex-1 p-3 flex flex-col min-w-0"
          style={{ backgroundColor: "#111111" }}
        >
          <div className="text-xs uppercase tracking-[0.16em] mb-2" style={{ color: "#dcd6c5" }}>
            Generated texture
          </div>
          <div 
            className="flex-1 p-3 overflow-y-auto whitespace-pre-wrap border"
            style={{ 
              backgroundColor: "#0d0d0d", 
              borderColor: "#444444",
              fontFamily: '"SF Mono", Menlo, Consolas, monospace',
              fontSize: "13px"
            }}
            data-testid="output-box"
          >
            {output}
          </div>
        </div>
      </div>
      
      {showWordEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80">
          <div 
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg p-4"
            style={{ backgroundColor: "#1a1a1a" }}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium">Customize Word Lists</h2>
              <Button 
                size="icon" 
                variant="ghost" 
                onClick={() => setShowWordEditor(false)}
                data-testid="button-close-editor"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
            
            <div className="space-y-4">
              <div>
                <h3 className="text-sm uppercase tracking-wider mb-2" style={{ color: "#dcd6c5" }}>
                  Verbs (10)
                </h3>
                <div className="grid grid-cols-5 gap-2">
                  {editVerbs.map((word, i) => (
                    <Input
                      key={`verb-${i}`}
                      value={word}
                      onChange={(e) => {
                        const newVerbs = [...editVerbs];
                        newVerbs[i] = e.target.value;
                        setEditVerbs(newVerbs);
                      }}
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid={`input-verb-${i}`}
                    />
                  ))}
                </div>
              </div>
              
              <div>
                <h3 className="text-sm uppercase tracking-wider mb-2" style={{ color: "#dcd6c5" }}>
                  Nouns (10)
                </h3>
                <div className="grid grid-cols-5 gap-2">
                  {editNouns.map((word, i) => (
                    <Input
                      key={`noun-${i}`}
                      value={word}
                      onChange={(e) => {
                        const newNouns = [...editNouns];
                        newNouns[i] = e.target.value;
                        setEditNouns(newNouns);
                      }}
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid={`input-noun-${i}`}
                    />
                  ))}
                </div>
              </div>
              
              <div>
                <h3 className="text-sm uppercase tracking-wider mb-2" style={{ color: "#dcd6c5" }}>
                  Adjectives (10)
                </h3>
                <div className="grid grid-cols-5 gap-2">
                  {editAdjs.map((word, i) => (
                    <Input
                      key={`adj-${i}`}
                      value={word}
                      onChange={(e) => {
                        const newAdjs = [...editAdjs];
                        newAdjs[i] = e.target.value;
                        setEditAdjs(newAdjs);
                      }}
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid={`input-adj-${i}`}
                    />
                  ))}
                </div>
              </div>
              
              <div>
                <h3 className="text-sm uppercase tracking-wider mb-2" style={{ color: "#dcd6c5" }}>
                  Adverbs (10)
                </h3>
                <div className="grid grid-cols-5 gap-2">
                  {editAdvs.map((word, i) => (
                    <Input
                      key={`adv-${i}`}
                      value={word}
                      onChange={(e) => {
                        const newAdvs = [...editAdvs];
                        newAdvs[i] = e.target.value;
                        setEditAdvs(newAdvs);
                      }}
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid={`input-adv-${i}`}
                    />
                  ))}
                </div>
              </div>
              
              <div className="border-t pt-4 mt-2" style={{ borderColor: "#444" }}>
                <h3 className="text-sm uppercase tracking-wider mb-2" style={{ color: "#dcd6c5" }}>
                  Custom Motifs (leave empty for random)
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs mb-1 block" style={{ color: "#888" }}>Motif A</label>
                    <Input
                      value={editMotifA}
                      onChange={(e) => setEditMotifA(e.target.value)}
                      placeholder="e.g. zaluma"
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid="input-motif-a"
                    />
                  </div>
                  <div>
                    <label className="text-xs mb-1 block" style={{ color: "#888" }}>Motif B</label>
                    <Input
                      value={editMotifB}
                      onChange={(e) => setEditMotifB(e.target.value)}
                      placeholder="e.g. krev"
                      className="bg-[#222] border-[#444] text-sm"
                      data-testid="input-motif-b"
                    />
                  </div>
                </div>
                <p className="text-xs mt-2" style={{ color: "#666" }}>
                  If set, these exact words will be used instead of random generation.
                </p>
              </div>
              
              <div className="border-t pt-4 mt-2" style={{ borderColor: "#444" }}>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm uppercase tracking-wider" style={{ color: "#dcd6c5" }}>
                    Random Pauses "..."
                  </h3>
                  <button
                    onClick={() => setEditPauseEnabled(!editPauseEnabled)}
                    className={`w-12 h-6 rounded-full transition-colors ${editPauseEnabled ? 'bg-green-600' : 'bg-gray-600'}`}
                    data-testid="toggle-pause"
                  >
                    <div className={`w-5 h-5 bg-white rounded-full transition-transform ${editPauseEnabled ? 'translate-x-6' : 'translate-x-0.5'}`} />
                  </button>
                </div>
                {editPauseEnabled && (
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span>Pause frequency</span>
                      <span style={{ color: "#b8b1a0" }}>{editPauseRate}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={editPauseRate}
                      onChange={(e) => setEditPauseRate(parseInt(e.target.value))}
                      className="w-full h-2 bg-[#333] rounded-lg appearance-none cursor-pointer accent-[#666]"
                      data-testid="slider-pause-rate"
                    />
                    <p className="text-xs mt-1" style={{ color: "#666" }}>
                      Default 35% approximates conversational pause rate
                    </p>
                  </div>
                )}
              </div>
            </div>
            
            <div className="flex gap-3 mt-6">
              <Button onClick={saveWords} className="flex-1" data-testid="button-save-words">
                Save Words
              </Button>
              <Button variant="outline" onClick={resetToDefaults} data-testid="button-reset-defaults">
                Reset to Defaults
              </Button>
              <Button variant="ghost" onClick={() => setShowWordEditor(false)} data-testid="button-cancel-editor">
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
