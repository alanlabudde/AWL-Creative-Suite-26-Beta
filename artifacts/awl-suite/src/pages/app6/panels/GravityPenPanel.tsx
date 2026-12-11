import { Button } from "@/components/ui/button";
import { GravNode, MoonObject } from "../types";

export interface GravityPenPanelProps {
  TORUS_SIZE: number;
  gravG: number; setGravG: React.Dispatch<React.SetStateAction<number>>;
  gravEccentricity: number; setGravEccentricity: React.Dispatch<React.SetStateAction<number>>;
  gravMoonMassLog: number; setGravMoonMassLog: React.Dispatch<React.SetStateAction<number>>;
  gravMoonMassLogRef: React.MutableRefObject<number>;
  globalMoonMassActive: boolean; setGlobalMoonMassActive: React.Dispatch<React.SetStateAction<boolean>>;
  globalMoonMassActiveRef: React.MutableRefObject<boolean>;
  globalMoonMassValue: number; setGlobalMoonMassValue: React.Dispatch<React.SetStateAction<number>>;
  globalMoonMassValueRef: React.MutableRefObject<number>;
  globalMoonMassText: string; setGlobalMoonMassText: React.Dispatch<React.SetStateAction<string>>;
  selectedMoonIdx: number | null; setSelectedMoonIdx: React.Dispatch<React.SetStateAction<number | null>>;
  selectedMoonMass: number; setSelectedMoonMass: React.Dispatch<React.SetStateAction<number>>;
  selectedMoonMassText: string; setSelectedMoonMassText: React.Dispatch<React.SetStateAction<string>>;
  moonsRef: React.MutableRefObject<MoonObject[]>;
  moonCount: number; setMoonCount: React.Dispatch<React.SetStateAction<number>>;
  gravMaxSpeed: number; setGravMaxSpeed: React.Dispatch<React.SetStateAction<number>>;
  gravMinDist: number; setGravMinDist: React.Dispatch<React.SetStateAction<number>>;
  gravNodes: GravNode[]; setGravNodes: React.Dispatch<React.SetStateAction<GravNode[]>>;
  gravNodesRef: React.MutableRefObject<GravNode[]>;
  selectedNodeIdx: number | null; setSelectedNodeIdx: React.Dispatch<React.SetStateAction<number | null>>;
  selectedNodeIdxRef: React.MutableRefObject<number | null>;
  selectedNodeMassText: string; setSelectedNodeMassText: React.Dispatch<React.SetStateAction<string>>;
  nextNodeIdRef: React.MutableRefObject<number>;
}

export function GravityPenPanel(p: GravityPenPanelProps) {
  const {
    TORUS_SIZE,
    gravG, setGravG,
    gravEccentricity, setGravEccentricity,
    gravMoonMassLog, setGravMoonMassLog, gravMoonMassLogRef,
    globalMoonMassActive, setGlobalMoonMassActive, globalMoonMassActiveRef,
    globalMoonMassValue, setGlobalMoonMassValue, globalMoonMassValueRef,
    globalMoonMassText, setGlobalMoonMassText,
    selectedMoonIdx, setSelectedMoonIdx,
    selectedMoonMass, setSelectedMoonMass,
    selectedMoonMassText, setSelectedMoonMassText,
    moonsRef, moonCount, setMoonCount,
    gravMaxSpeed, setGravMaxSpeed,
    gravMinDist, setGravMinDist,
    gravNodes, setGravNodes, gravNodesRef,
    selectedNodeIdx, setSelectedNodeIdx, selectedNodeIdxRef,
    selectedNodeMassText, setSelectedNodeMassText,
    nextNodeIdRef,
  } = p;

  return (
    <>
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-400 whitespace-nowrap">G</span>
        <input type="range" min={0.1} max={10} step={0.1} value={gravG}
          onChange={e => setGravG(Number(e.target.value))}
          className="w-16 accent-amber-500"
          data-testid="slider-grav-g-top"
        />
        <span className="text-xs font-mono text-slate-300 w-6">{gravG.toFixed(1)}</span>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-400 whitespace-nowrap">Ecc</span>
        <input type="range" min={0.5} max={2.0} step={0.05} value={gravEccentricity}
          onChange={e => setGravEccentricity(Number(e.target.value))}
          className="w-16 accent-amber-500"
          data-testid="slider-grav-ecc-top"
        />
        <span className="text-xs font-mono text-slate-300 w-6">{gravEccentricity.toFixed(2)}</span>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-400 whitespace-nowrap">M.Mass</span>
        <input type="range" min={-1} max={5.08} step={0.01} value={gravMoonMassLog}
          onChange={e => { const v = Number(e.target.value); setGravMoonMassLog(v); gravMoonMassLogRef.current = v; }}
          className="w-16 accent-amber-500"
          data-testid="slider-grav-moon-mass-top"
        />
        <span className="text-xs font-mono text-slate-300 w-8">
          {Math.pow(10, gravMoonMassLog) >= 1000
            ? `${(Math.pow(10, gravMoonMassLog) / 1000).toFixed(1)}k`
            : Math.pow(10, gravMoonMassLog) >= 10
              ? Math.pow(10, gravMoonMassLog).toFixed(0)
              : Math.pow(10, gravMoonMassLog).toFixed(2)}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <label className="flex items-center gap-1 cursor-pointer">
          <input type="checkbox" checked={globalMoonMassActive}
            onChange={e => { setGlobalMoonMassActive(e.target.checked); globalMoonMassActiveRef.current = e.target.checked; }}
            data-testid="checkbox-global-moon-mass-top"
          />
          <span className="text-xs text-slate-400 whitespace-nowrap">Global Moon Mass</span>
        </label>
        {globalMoonMassActive && (
          <input
            type="text"
            inputMode="decimal"
            value={globalMoonMassText}
            onChange={e => {
              const raw = e.target.value;
              setGlobalMoonMassText(raw);
              const v = parseFloat(raw);
              if (!isNaN(v) && v > 0) { setGlobalMoonMassValue(v); globalMoonMassValueRef.current = v; }
            }}
            className="w-16 text-xs font-mono bg-slate-800 text-slate-200 border border-slate-600 rounded px-1 py-0.5 text-center"
            data-testid="input-global-moon-mass-top"
            title="Temporarily override all moon masses — reverts when unchecked"
          />
        )}
      </div>
      {selectedMoonIdx !== null && (
        <div className="flex items-center gap-1">
          <span className="text-xs text-slate-400 whitespace-nowrap">Moon {selectedMoonIdx + 1} Mass</span>
          <input type="range" min={0.1} max={20} step={0.1} value={selectedMoonMass}
            onChange={e => {
              const v = Number(e.target.value);
              setSelectedMoonMass(v);
              setSelectedMoonMassText(v.toFixed(1));
              if (moonsRef.current[selectedMoonIdx]) moonsRef.current[selectedMoonIdx].mass = v;
            }}
            className="w-14 accent-amber-500"
            data-testid="slider-moon-mass-top"
          />
          <input
            type="text"
            inputMode="decimal"
            value={selectedMoonMassText}
            onChange={e => {
              const raw = e.target.value;
              setSelectedMoonMassText(raw);
              const v = parseFloat(raw);
              if (!isNaN(v) && v > 0) {
                setSelectedMoonMass(v);
                if (moonsRef.current[selectedMoonIdx]) moonsRef.current[selectedMoonIdx].mass = v;
              }
            }}
            className="w-12 text-xs font-mono bg-slate-800 text-slate-200 border border-slate-600 rounded px-1 py-0.5 text-center"
            data-testid="input-moon-mass-individual-top"
            title={`Mass for Moon ${selectedMoonIdx + 1} — any positive number`}
          />
          <Button size="sm" variant="outline"
            onClick={() => {
              if (selectedMoonIdx === null) return;
              moonsRef.current.splice(selectedMoonIdx, 1);
              setMoonCount(c => c - 1);
              setSelectedMoonIdx(null);
            }}
            data-testid="button-delete-moon-top"
            title="Delete selected moon"
            className="text-red-400 border-red-700"
          >Del</Button>
        </div>
      )}
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-400 whitespace-nowrap">Cap</span>
        <input type="range" min={50} max={1000} step={10} value={gravMaxSpeed}
          onChange={e => setGravMaxSpeed(Number(e.target.value))}
          className="w-16 accent-amber-500"
          data-testid="slider-grav-speed-top"
        />
        <span className="text-xs font-mono text-slate-300 w-7">{gravMaxSpeed}</span>
      </div>
      <div className="flex items-center gap-1">
        <span className="text-xs text-slate-400 whitespace-nowrap">Mdist</span>
        <input type="range" min={5} max={100} step={1} value={gravMinDist}
          onChange={e => setGravMinDist(Number(e.target.value))}
          className="w-16 accent-amber-500"
          data-testid="slider-grav-mindist-top"
        />
        <span className="text-xs font-mono text-slate-300 w-5">{gravMinDist}</span>
      </div>
      {/* Node controls */}
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-xs text-slate-500 whitespace-nowrap">
          {gravNodes.length} node{gravNodes.length !== 1 ? "s" : ""}
        </span>
        <Button size="sm" variant="outline"
          onClick={() => {
            const id = nextNodeIdRef.current++;
            const newNode = { id, x: TORUS_SIZE / 2, y: TORUS_SIZE / 2, mass: 60000 };
            gravNodesRef.current = [...gravNodesRef.current, newNode];
            setGravNodes([...gravNodesRef.current]);
          }}
          data-testid="button-add-node-top"
          title="Add a gravity node at center"
          className="text-amber-400 border-amber-700"
        >+ Node</Button>
        <Button size="sm" variant="outline"
          onClick={() => {
            gravNodesRef.current = [];
            setGravNodes([]);
            setSelectedNodeIdx(null);
            selectedNodeIdxRef.current = null;
          }}
          data-testid="button-clear-nodes-top"
          title="Remove all nodes"
          className="text-slate-400"
        >Clear Nodes</Button>
      </div>
      {selectedNodeIdx !== null && gravNodes[selectedNodeIdx] && (
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-xs text-slate-400 whitespace-nowrap">Node {selectedNodeIdx + 1} Mass</span>
          <Button size="sm" variant="outline"
            onClick={() => {
              const ni = selectedNodeIdx;
              if (!gravNodesRef.current[ni]) return;
              gravNodesRef.current[ni].mass = -gravNodesRef.current[ni].mass;
              setGravNodes([...gravNodesRef.current]);
              setSelectedNodeMassText(String(gravNodesRef.current[ni].mass));
            }}
            data-testid="button-node-sign-top"
            title="Toggle positive/negative mass"
            className={gravNodes[selectedNodeIdx].mass < 0 ? "text-slate-300 border-slate-500" : "text-amber-400 border-amber-700"}
          >{gravNodes[selectedNodeIdx].mass < 0 ? "−" : "+"}</Button>
          <input
            type="text"
            inputMode="decimal"
            value={selectedNodeMassText}
            onChange={e => {
              const raw = e.target.value;
              setSelectedNodeMassText(raw);
              const v = parseFloat(raw);
              if (!isNaN(v) && v !== 0) {
                gravNodesRef.current[selectedNodeIdx].mass = v;
                setGravNodes([...gravNodesRef.current]);
              }
            }}
            className="w-20 text-xs font-mono bg-slate-800 text-slate-200 border border-slate-600 rounded px-1 py-0.5 text-center"
            data-testid="input-node-mass-top"
            title="Node mass (any non-zero number; negative = repulsive)"
          />
          <Button size="sm" variant="outline"
            onClick={() => {
              gravNodesRef.current.splice(selectedNodeIdx, 1);
              setGravNodes([...gravNodesRef.current]);
              setSelectedNodeIdx(null);
              selectedNodeIdxRef.current = null;
            }}
            data-testid="button-delete-node-top"
            title="Delete this node"
            className="text-red-400 border-red-700"
          >Del</Button>
        </div>
      )}
      {/* Moon controls */}
      <span className="text-xs text-slate-500 whitespace-nowrap">
        {moonCount} moon{moonCount !== 1 ? "s" : ""}
      </span>
      <Button size="sm" variant="outline"
        onClick={() => { moonsRef.current = []; setMoonCount(0); setSelectedMoonIdx(null); }}
        data-testid="button-clear-moons-top"
        title="Remove all moons"
        className="text-slate-400"
      >Clear Moons</Button>
    </>
  );
}
