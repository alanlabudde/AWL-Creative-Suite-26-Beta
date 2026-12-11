import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home, Shuffle } from "lucide-react";
import { Link } from "wouter";

export default function App9() {
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(6);
  const [size, setSize] = useState(60);
  const [tileStyle, setTileStyle] = useState<"traditional" | "smith" | "rounded" | "curveSquare">("traditional");
  const [tiles, setTiles] = useState<number[][]>([]);
  const [showBorder, setShowBorder] = useState(false);

  // Initialize tiles grid
  useEffect(() => {
    const newTiles: number[][] = [];
    for (let i = 0; i < rows; i++) {
      newTiles[i] = [];
      for (let j = 0; j < cols; j++) {
        newTiles[i][j] = 0;
      }
    }
    setTiles(newTiles);
  }, [rows, cols]);

  const rotateTile = (i: number, j: number) => {
    const newTiles = tiles.map((row) => [...row]);
    newTiles[i][j] = (newTiles[i][j] + 1) % 4;
    setTiles(newTiles);
  };

  const randomizeTile = () => {
    const newTiles = tiles.map((row) => [...row]);
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    newTiles[r][c] = (newTiles[r][c] + 1) % 4;
    setTiles(newTiles);
  };

  const renderTile = (rotation: number) => {
    const c = size;
    const defs = `<defs><style>svg { cursor: pointer; }</style></defs>`;

    if (tileStyle === "traditional") {
      const points = [
        `0,${c} 0,0 ${c},0`,
        `0,0 ${c},0 ${c},${c}`,
        `${c},0 ${c},${c} 0,${c}`,
        `${c},${c} 0,${c} 0,0`,
      ];
      return `${defs}<polygon points="${points[rotation]}" stroke-width="0" fill="black"/>`;
    }

    if (tileStyle === "smith") {
      if (rotation % 2 === 0) {
        const arc1 = `M ${c / 2} 0 A ${c / 2} ${c / 2} 0 0 0 ${c} ${c / 2}`;
        const arc2 = `M 0 ${c / 2} A ${c / 2} ${c / 2} 0 0 1 ${c / 2} ${c}`;
        return `${defs}<path d="${arc1}" style="stroke:rgb(0,0,255);stroke-width:3;fill:none" stroke-linecap="round"/><path d="${arc2}" style="stroke:rgb(0,0,255);stroke-width:3;fill:none" stroke-linecap="round"/>`;
      } else {
        const arc1 = `M 0 ${c / 2} A ${c / 2} ${c / 2} 0 0 0 ${c / 2} 0`;
        const arc2 = `M ${c / 2} ${c} A ${c / 2} ${c / 2} 0 0 1 ${c} ${c / 2}`;
        return `${defs}<path d="${arc1}" style="stroke:rgb(0,0,255);stroke-width:3;fill:none" stroke-linecap="round"/><path d="${arc2}" style="stroke:rgb(0,0,255);stroke-width:3;fill:none" stroke-linecap="round"/>`;
      }
    }

    if (tileStyle === "rounded") {
      const points = [
        `0,${c} 0,0 ${c},0`,
        `0,0 ${c},0 ${c},${c}`,
        `${c},0 ${c},${c} 0,${c}`,
        `${c},${c} 0,${c} 0,0`,
      ];
      const arcs = [
        `M 0 ${c} A ${c} ${c} 0 0 0 ${c} 0`,
        `M 0 0 A ${c} ${c} 0 0 0 ${c} ${c}`,
        `M ${c} 0 A ${c} ${c} 0 0 0 0 ${c}`,
        `M ${c} ${c} A ${c} ${c} 0 0 0 0 0`,
      ];
      return `${defs}<polygon points="${points[rotation]}" stroke-width="1" stroke="rgb(0,0,0)" fill="rgb(0,0,0)"/><path d="${arcs[rotation]}" style="stroke:rgb(0,0,0);stroke-width:0;fill:rgb(0,0,0)"/>`;
    }

    if (tileStyle === "curveSquare") {
      const lines = [
        [
          [0, c / 2, c / 2, c / 2],
          [c / 2, c / 2, c / 2, c],
        ],
        [
          [c, c / 2, c / 2, c / 2],
          [c / 2, c / 2, c / 2, c],
        ],
        [
          [c / 2, 0, c / 2, c / 2],
          [c / 2, c / 2, c, c / 2],
        ],
        [
          [c / 2, 0, c / 2, c / 2],
          [c / 2, c / 2, 0, c / 2],
        ],
      ];
      const arcs = [
        `M ${c / 2} 0 A ${c / 2} ${c / 2} 0 0 0 ${c} ${c / 2}`,
        `M 0 ${c / 2} A ${c / 2} ${c / 2} 0 0 0 ${c / 2} 0`,
        `M 0 ${c / 2} A ${c / 2} ${c / 2} 0 0 1 ${c / 2} ${c}`,
        `M ${c / 2} ${c} A ${c / 2} ${c / 2} 0 0 1 ${c} ${c / 2}`,
      ];
      return `${defs}
        <line x1="${lines[rotation][0][0]}" y1="${lines[rotation][0][1]}" x2="${lines[rotation][0][2]}" y2="${lines[rotation][0][3]}" style="stroke:rgb(0,0,0);stroke-width:3" stroke-linecap="square"/>
        <line x1="${lines[rotation][1][0]}" y1="${lines[rotation][1][1]}" x2="${lines[rotation][1][2]}" y2="${lines[rotation][1][3]}" style="stroke:rgb(0,0,0);stroke-width:3" stroke-linecap="square"/>
        <path d="${arcs[rotation]}" style="stroke:rgb(0,0,0);stroke-width:3;fill:none" stroke-linecap="square"/>`;
    }

    return "";
  };

  return (
    <div className="w-screen h-screen bg-white flex flex-col p-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-3xl font-bold">Truchet Generator</h1>
        <Link href="/">
          <Button size="sm" variant="outline">
            <Home className="w-4 h-4 mr-2" />
            Home
          </Button>
        </Link>
      </div>

      <div className="bg-slate-100 p-4 rounded-lg mb-4 grid grid-cols-3 gap-4">
        <div>
          <label className="text-sm font-semibold">Rows:</label>
          <input type="number" min="1" value={rows} onChange={(e) => setRows(parseInt(e.target.value))} className="w-full px-2 py-1 border rounded" />
        </div>
        <div>
          <label className="text-sm font-semibold">Columns:</label>
          <input type="number" min="1" value={cols} onChange={(e) => setCols(parseInt(e.target.value))} className="w-full px-2 py-1 border rounded" />
        </div>
        <div>
          <label className="text-sm font-semibold">Size (px):</label>
          <input type="number" min="10" step="10" value={size} onChange={(e) => setSize(parseInt(e.target.value))} className="w-full px-2 py-1 border rounded" />
        </div>
      </div>

      <div className="bg-slate-100 p-4 rounded-lg mb-4 flex gap-2 flex-wrap">
        <Button onClick={() => setTileStyle("traditional")} variant={tileStyle === "traditional" ? "default" : "outline"} size="sm">
          Traditional
        </Button>
        <Button onClick={() => setTileStyle("smith")} variant={tileStyle === "smith" ? "default" : "outline"} size="sm">
          Smith
        </Button>
        <Button onClick={() => setTileStyle("rounded")} variant={tileStyle === "rounded" ? "default" : "outline"} size="sm">
          Rounded
        </Button>
        <Button onClick={() => setTileStyle("curveSquare")} variant={tileStyle === "curveSquare" ? "default" : "outline"} size="sm">
          Curve + Square
        </Button>
        <Button onClick={() => setShowBorder(!showBorder)} variant={showBorder ? "default" : "outline"} size="sm">
          Grid
        </Button>
        <Button onClick={randomizeTile} variant="secondary" size="sm">
          <Shuffle className="w-4 h-4 mr-2" />
          Random
        </Button>
      </div>

      <div className="flex-1 overflow-auto flex items-center justify-center">
        <div style={{ display: "inline-block" }}>
          <table style={{ borderCollapse: "collapse", border: showBorder ? "1px solid black" : "none" }}>
            <tbody>
              {tiles.map((row, i) => (
                <tr key={i}>
                  {row.map((rotation, j) => (
                    <td
                      key={`${i}-${j}`}
                      onClick={() => rotateTile(i, j)}
                      style={{
                        padding: "0px",
                        border: showBorder ? "1px solid #ccc" : "0px",
                        cursor: "pointer",
                      }}
                    >
                      <svg
                        width={size}
                        height={size}
                        viewBox={`0 0 ${size} ${size}`}
                        style={{ display: "block" }}
                        dangerouslySetInnerHTML={{ __html: renderTile(rotation) }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 text-center text-sm text-slate-600">
        <p>Click any tile to rotate it. Use "Random" to randomly rotate a tile.</p>
      </div>
    </div>
  );
}
