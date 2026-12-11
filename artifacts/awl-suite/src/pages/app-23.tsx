import { useState, useRef, useCallback, useEffect } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, RefreshCw, Download, Trash2 } from "lucide-react";

const TILE_TYPES = [
  { id: 'A', name: 'Solid Black', baseSignature: ['black', 'black', 'black', 'black'] },
  { id: 'E', name: 'Solid White', baseSignature: ['white', 'white', 'white', 'white'] },
  { id: 'B', name: 'One White Triangle', baseSignature: ['black', 'white', 'black', 'black'] },
  { id: 'C', name: 'Two Adjacent White', baseSignature: ['white', 'black', 'black', 'white'] },
  { id: 'D', name: 'Three White', baseSignature: ['white', 'white', 'white', 'black'] },
  { id: 'F', name: 'Opposite X', baseSignature: ['black', 'white', 'black', 'white'] }
];

function rotateSignature(sig: string[], times: number): string[] {
  let res = sig.slice();
  for (let i = 0; i < times; i++) {
    res = [res[3], res[0], res[1], res[2]];
  }
  return res;
}

interface Tile {
  typeId: string;
  rotation: number;
  signature: string[];
}

function generateGrid(size: number, maxAttempts = 2000): Tile[][] | null {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const cells: Tile[][] = Array.from({ length: size }, () => Array(size).fill(null));
    let success = true;
    
    for (let row = 0; row < size && success; row++) {
      for (let col = 0; col < size && success; col++) {
        const candidates: Tile[] = [];
        
        for (const base of TILE_TYPES) {
          for (let rot = 0; rot < 4; rot++) {
            const sig = rotateSignature(base.baseSignature, rot);
            let ok = true;
            
            // Check tile above (if exists)
            if (row > 0) {
              const aboveTile = cells[row - 1][col];
              if (sig[0] !== aboveTile.signature[2]) ok = false;
            }
            
            // Check tile to left (if exists)
            if (col > 0) {
              const leftTile = cells[row][col - 1];
              if (sig[3] !== leftTile.signature[1]) ok = false;
            }
            
            // Toroidal: last row's bottom must match first row's top
            if (row === size - 1) {
              const topRowTile = cells[0][col];
              if (sig[2] !== topRowTile.signature[0]) ok = false;
            }
            
            // Toroidal: last column's right must match first column's left
            if (col === size - 1) {
              const leftColTile = cells[row][0];
              if (sig[1] !== leftColTile.signature[3]) ok = false;
            }
            
            if (ok) {
              candidates.push({ typeId: base.id, rotation: rot, signature: sig });
            }
          }
        }
        
        if (candidates.length === 0) {
          success = false;
        } else {
          cells[row][col] = candidates[Math.floor(Math.random() * candidates.length)];
        }
      }
    }
    
    if (success) return cells;
  }
  return null;
}

type TileStyle = 'triangles' | 'semicircles' | 'altcurves' | 'arccenter' | 'cross' | 'shapes' | 'curvilinear' | 'curvy' | 'bezier';

function TileSVG({ tile, style }: { tile: Tile; style: TileStyle }) {
  const sig = tile.signature;
  
  if (tile.typeId === 'A') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
      </svg>
    );
  }
  
  if (tile.typeId === 'E') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
      </svg>
    );
  }
  
  if (style === 'semicircles') {
    return <TileSVGCurved tile={tile} />;
  }
  
  if (style === 'altcurves') {
    return <TileSVGAltCurved tile={tile} />;
  }
  
  if (style === 'arccenter') {
    return <TileSVGArcCenter tile={tile} />;
  }
  
  if (style === 'cross') {
    return <TileSVGCross tile={tile} />;
  }
  
  // shapes style is handled separately in the grid with showLabels prop
  
  if (style === 'curvilinear') {
    return <TileSVGCurvilinear tile={tile} />;
  }
  
  // curvy style is handled separately in the grid with showLabels prop
  
  const sidePoints = [
    '0,0 100,0 50,50',
    '100,0 100,100 50,50',
    '0,100 100,100 50,50',
    '0,0 0,100 50,50'
  ];
  
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#111" />
      {sig.map((s, i) => (
        <polygon 
          key={i} 
          points={sidePoints[i]} 
          fill={s === 'black' ? '#000' : '#fff'} 
          fillOpacity={s === 'black' ? 1 : 0.15}
        />
      ))}
    </svg>
  );
}

function TileSVGCurved({ tile }: { tile: Tile }) {
  const [top, right, bottom, left] = tile.signature;
  
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#000" />
      
      {top === 'white' && left === 'white' && (
        <path d="M 0 0 L 50 0 A 50 50 0 0 0 0 50 Z" fill="#fff" />
      )}
      {top === 'white' && left === 'black' && (
        <path d="M 0 0 L 50 0 A 50 50 0 0 1 0 50 L 0 0 Z" fill="#fff" />
      )}
      {top === 'black' && left === 'white' && (
        <path d="M 0 0 L 0 50 A 50 50 0 0 1 50 0 Z" fill="#fff" />
      )}
      
      {top === 'white' && right === 'white' && (
        <path d="M 100 0 L 50 0 A 50 50 0 0 1 100 50 Z" fill="#fff" />
      )}
      {top === 'white' && right === 'black' && (
        <path d="M 100 0 L 50 0 A 50 50 0 0 0 100 50 L 100 0 Z" fill="#fff" />
      )}
      {top === 'black' && right === 'white' && (
        <path d="M 100 0 L 100 50 A 50 50 0 0 0 50 0 Z" fill="#fff" />
      )}
      
      {bottom === 'white' && right === 'white' && (
        <path d="M 100 100 L 50 100 A 50 50 0 0 0 100 50 Z" fill="#fff" />
      )}
      {bottom === 'white' && right === 'black' && (
        <path d="M 100 100 L 50 100 A 50 50 0 0 1 100 50 L 100 100 Z" fill="#fff" />
      )}
      {bottom === 'black' && right === 'white' && (
        <path d="M 100 100 L 100 50 A 50 50 0 0 1 50 100 Z" fill="#fff" />
      )}
      
      {bottom === 'white' && left === 'white' && (
        <path d="M 0 100 L 50 100 A 50 50 0 0 1 0 50 Z" fill="#fff" />
      )}
      {bottom === 'white' && left === 'black' && (
        <path d="M 0 100 L 50 100 A 50 50 0 0 0 0 50 L 0 100 Z" fill="#fff" />
      )}
      {bottom === 'black' && left === 'white' && (
        <path d="M 0 100 L 0 50 A 50 50 0 0 0 50 100 Z" fill="#fff" />
      )}
    </svg>
  );
}

function TileSVGAltCurved({ tile }: { tile: Tile }) {
  const [top, right, bottom, left] = tile.signature;
  
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#000" />
      
      {top === 'white' && left === 'white' && (
        <path d="M 0 0 A 100 100 0 0 0 100 100 L 50 50 Z" fill="#fff" />
      )}
      {top === 'white' && left === 'black' && (
        <path d="M 0 0 L 50 0 A 50 50 0 0 1 50 50 L 0 0 Z" fill="#fff" />
      )}
      {top === 'black' && left === 'white' && (
        <path d="M 0 0 L 0 50 A 50 50 0 0 1 50 50 L 0 0 Z" fill="#fff" />
      )}
      
      {top === 'white' && right === 'white' && (
        <path d="M 100 0 A 100 100 0 0 1 0 100 L 50 50 Z" fill="#fff" />
      )}
      {top === 'white' && right === 'black' && (
        <path d="M 100 0 L 50 0 A 50 50 0 0 0 50 50 L 100 0 Z" fill="#fff" />
      )}
      {top === 'black' && right === 'white' && (
        <path d="M 100 0 L 100 50 A 50 50 0 0 0 50 50 L 100 0 Z" fill="#fff" />
      )}
      
      {bottom === 'white' && right === 'white' && (
        <path d="M 100 100 A 100 100 0 0 0 0 0 L 50 50 Z" fill="#fff" />
      )}
      {bottom === 'white' && right === 'black' && (
        <path d="M 100 100 L 50 100 A 50 50 0 0 1 50 50 L 100 100 Z" fill="#fff" />
      )}
      {bottom === 'black' && right === 'white' && (
        <path d="M 100 100 L 100 50 A 50 50 0 0 1 50 50 L 100 100 Z" fill="#fff" />
      )}
      
      {bottom === 'white' && left === 'white' && (
        <path d="M 0 100 A 100 100 0 0 1 100 0 L 50 50 Z" fill="#fff" />
      )}
      {bottom === 'white' && left === 'black' && (
        <path d="M 0 100 L 50 100 A 50 50 0 0 0 50 50 L 0 100 Z" fill="#fff" />
      )}
      {bottom === 'black' && left === 'white' && (
        <path d="M 0 100 L 0 50 A 50 50 0 0 0 50 50 L 0 100 Z" fill="#fff" />
      )}
    </svg>
  );
}

function TileSVGArcCenter({ tile }: { tile: Tile }) {
  const [top, right, bottom, left] = tile.signature;
  const whiteCount = tile.signature.filter(s => s === 'white').length;
  
  // All black
  if (whiteCount === 0) {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
      </svg>
    );
  }
  
  // All white
  if (whiteCount === 4) {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
      </svg>
    );
  }
  
  // 1 white: arc with apex at center
  if (whiteCount === 1) {
    const whiteIdx = tile.signature.indexOf('white');
    const rotation = whiteIdx * 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 L 100 0 L 100 50 Q 50 50 0 50 Z" fill="#fff" />
        </g>
      </svg>
    );
  }
  
  // 3 white (1 black): inverse - black arc with apex at center
  if (whiteCount === 3) {
    const blackIdx = tile.signature.indexOf('black');
    const rotation = blackIdx * 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 L 100 0 L 100 50 Q 50 50 0 50 Z" fill="#000" />
        </g>
      </svg>
    );
  }
  
  // 2 white
  const first = tile.signature.indexOf('white');
  const second = tile.signature.indexOf('white', first + 1);
  const adjacent = (second - first === 1) || (first === 0 && second === 3);
  
  if (adjacent) {
    // Adjacent: quarter-circle arc from diagonal corner
    let rotation = 0;
    if (first === 0 && second === 1) rotation = 0;
    else if (first === 1 && second === 2) rotation = 90;
    else if (first === 2 && second === 3) rotation = 180;
    else if (first === 0 && second === 3) rotation = 270;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 141.42 141.42 0 0 1 0 100 L 100 100 Z" fill="#fff" />
        </g>
      </svg>
    );
  } else {
    // Opposite: two arcs facing each other
    const rotation = first === 0 ? 0 : 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 L 100 0 L 100 50 Q 50 50 0 50 Z" fill="#fff" />
          <path d="M 0 100 L 100 100 L 100 50 Q 50 50 0 50 Z" fill="#fff" />
        </g>
      </svg>
    );
  }
}

function TileSVGCross({ tile }: { tile: Tile }) {
  const [top, right, bottom, left] = tile.signature;
  const whiteCount = tile.signature.filter(s => s === 'white').length;
  
  // All black
  if (whiteCount === 0) {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
      </svg>
    );
  }
  
  // All white
  if (whiteCount === 4) {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
      </svg>
    );
  }
  
  // 1 white: arc with apex at center
  if (whiteCount === 1) {
    const whiteIdx = tile.signature.indexOf('white');
    const rotation = whiteIdx * 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 L 100 0 L 100 50 Q 50 50 0 50 Z" fill="#fff" />
        </g>
      </svg>
    );
  }
  
  // 3 white (1 black): inverse - black arc
  if (whiteCount === 3) {
    const blackIdx = tile.signature.indexOf('black');
    const rotation = blackIdx * 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 L 100 0 L 100 50 Q 50 50 0 50 Z" fill="#000" />
        </g>
      </svg>
    );
  }
  
  // 2 white
  const first = tile.signature.indexOf('white');
  const second = tile.signature.indexOf('white', first + 1);
  const adjacent = (second - first === 1) || (first === 0 && second === 3);
  
  if (adjacent) {
    // Adjacent: quarter-circle arc from diagonal corner
    let rotation = 0;
    if (first === 0 && second === 1) rotation = 0;
    else if (first === 1 && second === 2) rotation = 90;
    else if (first === 2 && second === 3) rotation = 180;
    else if (first === 0 && second === 3) rotation = 270;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 141.42 141.42 0 0 1 0 100 L 100 100 Z" fill="#fff" />
        </g>
      </svg>
    );
  } else {
    // Opposite: CROSS pattern - alternating triangles
    const rotation = first === 0 ? 0 : 90;
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <polygon points="0,0 50,50 100,0" fill="#fff" />
          <polygon points="0,100 50,50 100,100" fill="#fff" />
        </g>
      </svg>
    );
  }
}

function TileSVGShapes({ tile, showLabel }: { tile: Tile; showLabel: boolean }) {
  const [top, right, bottom, left] = tile.signature;
  
  // Tile A: all 4 sides black = solid black
  if (tile.typeId === 'A') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#666" fontSize="28" fontWeight="bold">A</text>}
      </svg>
    );
  }
  
  // Tile E: all 4 sides white = solid white
  if (tile.typeId === 'E') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#999" fontSize="28" fontWeight="bold">E</text>}
      </svg>
    );
  }
  
  // Tile B: 1 white edge, 3 black edges - triangles with apex at center (rotates to fit)
  // Tile C: 2 adjacent white edges (top+left), 2 black edges - triangles with apex at center (rotates to fit)
  // Tile D: 1 black edge (left), 3 white edges - triangles with apex at center (rotates to fit)
  if (tile.typeId === 'B' || tile.typeId === 'C' || tile.typeId === 'D') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        {/* Top triangle */}
        <polygon points="0,0 100,0 50,50" fill={top === 'white' ? '#fff' : '#000'} />
        {/* Right triangle */}
        <polygon points="100,0 100,100 50,50" fill={right === 'white' ? '#fff' : '#000'} />
        {/* Bottom triangle */}
        <polygon points="0,100 100,100 50,50" fill={bottom === 'white' ? '#fff' : '#000'} />
        {/* Left triangle */}
        <polygon points="0,0 0,100 50,50" fill={left === 'white' ? '#fff' : '#000'} />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">{tile.typeId}</text>}
      </svg>
    );
  }
  
  // Tile F: 2 opposite white edges (left+right), 2 opposite black edges (top+bottom) - X pattern of alternating triangles
  if (tile.typeId === 'F') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        {/* Top triangle */}
        <polygon points="0,0 100,0 50,50" fill={top === 'white' ? '#fff' : '#000'} />
        {/* Right triangle */}
        <polygon points="100,0 100,100 50,50" fill={right === 'white' ? '#fff' : '#000'} />
        {/* Bottom triangle */}
        <polygon points="0,100 100,100 50,50" fill={bottom === 'white' ? '#fff' : '#000'} />
        {/* Left triangle */}
        <polygon points="0,0 0,100 50,50" fill={left === 'white' ? '#fff' : '#000'} />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">F</text>}
      </svg>
    );
  }
  
  // Fallback
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#444" />
      {showLabel && <text x="50" y="55" textAnchor="middle" fill="#888" fontSize="24">{tile.typeId}</text>}
    </svg>
  );
}

function TileSVGCurvilinear({ tile }: { tile: Tile }) {
  const [top, right, bottom, left] = tile.signature;
  
  // Tile A: all 4 sides black = solid black
  if (tile.typeId === 'A') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <text x="50" y="58" textAnchor="middle" fill="#666" fontSize="28" fontWeight="bold">A</text>
      </svg>
    );
  }
  
  // Tile E: all 4 sides white = solid white
  if (tile.typeId === 'E') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <text x="50" y="58" textAnchor="middle" fill="#999" fontSize="28" fontWeight="bold">E</text>
      </svg>
    );
  }
  
  // Tile B: 1 white edge - semicircle with diameter on white edge, bulging through center
  if (tile.typeId === 'B') {
    // Find which edge is white
    const whiteIdx = [top, right, bottom, left].indexOf('white');
    // Rotation: 0=top, 1=right, 2=bottom, 3=left - we want white edge to be on right for base drawing
    const rotation = ((whiteIdx - 1 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          {/* Semicircle: diameter on right edge (100,0 to 100,100), bulging left through center */}
          <path d="M 100 0 A 50 50 0 0 0 100 100 Z" fill="#fff" />
        </g>
        <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">B</text>
      </svg>
    );
  }
  
  // Tile C: 2 adjacent white (top+left), 2 black (right+bottom) - quarter circle from top-left corner
  if (tile.typeId === 'C') {
    // Find rotation based on where the two adjacent whites are
    // Base: top=white, left=white means whites at indices 0 and 3
    let rotation = 0;
    if (top === 'white' && left === 'white') rotation = 0;
    else if (top === 'white' && right === 'white') rotation = 90;
    else if (bottom === 'white' && right === 'white') rotation = 180;
    else if (bottom === 'white' && left === 'white') rotation = 270;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          {/* Quarter circle: center at top-left (0,0), radius 100, from (100,0) to (0,100) */}
          <path d="M 100 0 A 100 100 0 0 1 0 100 L 0 0 Z" fill="#fff" />
        </g>
        <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">C</text>
      </svg>
    );
  }
  
  // Tile D: 1 black edge (left) - black semicircle on black edge, rest white
  if (tile.typeId === 'D') {
    // Find which edge is black
    const blackIdx = [top, right, bottom, left].indexOf('black');
    // Rotation: 0=top, 1=right, 2=bottom, 3=left - we want black edge to be on left for base drawing
    const rotation = ((blackIdx - 3 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <g transform={`rotate(${rotation} 50 50)`}>
          {/* Semicircle: diameter on left edge (0,0 to 0,100), bulging right through center */}
          <path d="M 0 0 A 50 50 0 0 1 0 100 Z" fill="#000" />
        </g>
        <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">D</text>
      </svg>
    );
  }
  
  // Tile F: opposite whites (left+right), opposite blacks (top+bottom) - curvy X pattern
  if (tile.typeId === 'F') {
    // Determine rotation based on which edges are white
    // Base: left=white, right=white (indices 3 and 1)
    let rotation = 0;
    if (left === 'white' && right === 'white') rotation = 0;
    else if (top === 'white' && bottom === 'white') rotation = 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          {/* Left white shape: two quarter-circle arcs */}
          {/* Arc 1: from top-left (0,0) to center (50,50), center at left midpoint (0,50), radius 50 */}
          {/* Arc 2: from center (50,50) to bottom-left (0,100), center at bottom midpoint (50,100), radius 50 */}
          <path d="M 0 0 A 50 50 0 0 1 50 50 A 50 50 0 0 1 0 100 L 0 0 Z" fill="#fff" />
          
          {/* Right white shape: 180° rotated version */}
          {/* Arc 1: from bottom-right (100,100) to center (50,50), center at right midpoint (100,50), radius 50 */}
          {/* Arc 2: from center (50,50) to top-right (100,0), center at top midpoint (50,0), radius 50 */}
          <path d="M 100 100 A 50 50 0 0 1 50 50 A 50 50 0 0 1 100 0 L 100 100 Z" fill="#fff" />
        </g>
        <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">F</text>
      </svg>
    );
  }
  
  // Fallback
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#444" />
      <text x="50" y="55" textAnchor="middle" fill="#888" fontSize="24">{tile.typeId}</text>
    </svg>
  );
}

function TileSVGCurvy({ tile, showLabel }: { tile: Tile; showLabel: boolean }) {
  const [top, right, bottom, left] = tile.signature;
  
  // Tile A: solid black
  if (tile.typeId === 'A') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#666" fontSize="28" fontWeight="bold">A</text>}
      </svg>
    );
  }
  
  // Tile E: solid white
  if (tile.typeId === 'E') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#999" fontSize="28" fontWeight="bold">E</text>}
      </svg>
    );
  }
  
  // Tile B: 1 white edge - semicircle
  if (tile.typeId === 'B') {
    const whiteIdx = [top, right, bottom, left].indexOf('white');
    const rotation = ((whiteIdx - 1 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 50 50 0 0 0 100 100 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">B</text>}
      </svg>
    );
  }
  
  // Tile C: 2 adjacent white - quarter circle from corner
  if (tile.typeId === 'C') {
    let rotation = 0;
    if (top === 'white' && left === 'white') rotation = 0;
    else if (top === 'white' && right === 'white') rotation = 90;
    else if (bottom === 'white' && right === 'white') rotation = 180;
    else if (bottom === 'white' && left === 'white') rotation = 270;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 100 100 0 0 1 0 100 L 0 0 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">C</text>}
      </svg>
    );
  }
  
  // Tile D: 1 black edge - black semicircle on white
  if (tile.typeId === 'D') {
    const blackIdx = [top, right, bottom, left].indexOf('black');
    const rotation = ((blackIdx - 3 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 A 50 50 0 0 1 0 100 Z" fill="#000" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">D</text>}
      </svg>
    );
  }
  
  // Tile F: opposite whites - curvy X with two S-curves using circular arcs
  if (tile.typeId === 'F') {
    let rotation = 0;
    if (left === 'white' && right === 'white') rotation = 0;
    else if (top === 'white' && bottom === 'white') rotation = 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          {/* Left white shape: S-curve from top-left to bottom-left through center */}
          <path d="M 0 0 A 50 50 0 0 1 50 50 A 50 50 0 0 0 0 100 Z" fill="#fff" />
          {/* Right white shape: S-curve from bottom-right to top-right through center */}
          <path d="M 100 100 A 50 50 0 0 1 50 50 A 50 50 0 0 0 100 0 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">F</text>}
      </svg>
    );
  }
  
  // Fallback
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#444" />
      {showLabel && <text x="50" y="55" textAnchor="middle" fill="#888" fontSize="24">{tile.typeId}</text>}
    </svg>
  );
}

function TileSVGBezier({ tile, showLabel }: { tile: Tile; showLabel: boolean }) {
  const [top, right, bottom, left] = tile.signature;
  
  // Tile A: solid black
  if (tile.typeId === 'A') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#666" fontSize="28" fontWeight="bold">A</text>}
      </svg>
    );
  }
  
  // Tile E: solid white
  if (tile.typeId === 'E') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#999" fontSize="28" fontWeight="bold">E</text>}
      </svg>
    );
  }
  
  // Tile B: 1 white edge - semicircle
  if (tile.typeId === 'B') {
    const whiteIdx = [top, right, bottom, left].indexOf('white');
    const rotation = ((whiteIdx - 1 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 50 50 0 0 0 100 100 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">B</text>}
      </svg>
    );
  }
  
  // Tile C: 2 adjacent white - quarter circle
  if (tile.typeId === 'C') {
    let rotation = 0;
    if (top === 'white' && left === 'white') rotation = 0;
    else if (top === 'white' && right === 'white') rotation = 90;
    else if (bottom === 'white' && right === 'white') rotation = 180;
    else if (bottom === 'white' && left === 'white') rotation = 270;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 100 0 A 100 100 0 0 1 0 100 L 0 0 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">C</text>}
      </svg>
    );
  }
  
  // Tile D: 1 black edge - black semicircle on white
  if (tile.typeId === 'D') {
    const blackIdx = [top, right, bottom, left].indexOf('black');
    const rotation = ((blackIdx - 3 + 4) % 4) * 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#fff" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 A 50 50 0 0 1 0 100 Z" fill="#000" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">D</text>}
      </svg>
    );
  }
  
  // Tile F: bezier S-curves
  if (tile.typeId === 'F') {
    let rotation = 0;
    if (left === 'white' && right === 'white') rotation = 0;
    else if (top === 'white' && bottom === 'white') rotation = 90;
    
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full block">
        <rect x="0" y="0" width="100" height="100" fill="#000" />
        <g transform={`rotate(${rotation} 50 50)`}>
          <path d="M 0 0 Q 50 0 50 50 Q 50 100 0 100 Z" fill="#fff" />
          <path d="M 100 100 Q 50 100 50 50 Q 50 0 100 0 Z" fill="#fff" />
        </g>
        {showLabel && <text x="50" y="58" textAnchor="middle" fill="#888" fontSize="28" fontWeight="bold">F</text>}
      </svg>
    );
  }
  
  // Fallback
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block">
      <rect x="0" y="0" width="100" height="100" fill="#444" />
      {showLabel && <text x="50" y="55" textAnchor="middle" fill="#888" fontSize="24">{tile.typeId}</text>}
    </svg>
  );
}

function TileImage({ tile, src }: { tile: Tile; src: string }) {
  return (
    <img 
      src={src} 
      alt={tile.typeId}
      className="w-full h-full object-cover block"
      style={{ transform: `rotate(${tile.rotation * 90}deg)` }}
    />
  );
}

export default function App23() {
  const [gridSize, setGridSize] = useState(5);
  const [gridSizeText, setGridSizeText] = useState("5");
  const [grid, setGrid] = useState<Tile[][] | null>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [showDebug, setShowDebug] = useState(false);
  const [tileStyle, setTileStyle] = useState<TileStyle>('curvy');
  const [showLabels, setShowLabels] = useState(true);
  const [containerSize, setContainerSize] = useState(600);
  const gridRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  
  // Save images to localStorage whenever they change
  useEffect(() => {
    try {
      if (Object.keys(images).length > 0) {
        localStorage.setItem('chez-awl-images', JSON.stringify(images));
      }
    } catch {
      // localStorage might be full or unavailable
    }
  }, [images]);
  
  const regenerate = useCallback(() => {
    const newGrid = generateGrid(gridSize);
    setGrid(newGrid);
  }, [gridSize]);
  
  useEffect(() => {
    regenerate();
  }, []);
  
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const size = Math.min(rect.width - 32, rect.height - 32);
        setContainerSize(Math.max(200, size));
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);
  
  const handleSizeChange = useCallback((newSize: number) => {
    const clamped = Math.max(2, Math.min(80, newSize));
    setGridSize(clamped);
    setGridSizeText(String(clamped));
    setGrid(null); // show loading state immediately
    setTimeout(() => {
      const newGrid = generateGrid(clamped);
      setGrid(newGrid);
    }, 0);
  }, []);
  
  const handleFileChange = useCallback((typeId: string, file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        setImages(prev => ({ ...prev, [typeId]: e.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }, []);
  
  const resetImages = useCallback(() => {
    setImages({});
    localStorage.removeItem('chez-awl-images');
    Object.values(fileInputRefs.current).forEach(input => {
      if (input) input.value = '';
    });
  }, []);
  
  const loadSavedImages = useCallback(() => {
    try {
      const saved = localStorage.getItem('chez-awl-images');
      if (saved) {
        setImages(JSON.parse(saved));
      }
    } catch {
      // localStorage might be unavailable
    }
  }, []);
  
  const drawCurvedTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const [top, right, bottom, left] = tile.signature;
    const r = size / 2;
    
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#fff';
    
    // Top-left corner
    if (top === 'white' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'white' && left === 'black') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'black' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + r);
      ctx.arc(x, y, r, Math.PI / 2, 0, true);
      ctx.closePath();
      ctx.fill();
    }
    
    // Top-right corner
    if (top === 'white' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + r, y);
      ctx.arc(x + size, y, r, Math.PI, Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'white' && right === 'black') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + r, y);
      ctx.arc(x + size, y, r, Math.PI, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'black' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + size, y + r);
      ctx.arc(x + size, y, r, Math.PI / 2, Math.PI);
      ctx.closePath();
      ctx.fill();
    }
    
    // Bottom-right corner
    if (bottom === 'white' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(x + size, y + size, r, Math.PI, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'white' && right === 'black') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(x + size, y + size, r, Math.PI, Math.PI * 1.5, true);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'black' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x + size, y + r);
      ctx.arc(x + size, y + size, r, -Math.PI / 2, Math.PI, true);
      ctx.closePath();
      ctx.fill();
    }
    
    // Bottom-left corner
    if (bottom === 'white' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(x, y + size, r, 0, -Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'white' && left === 'black') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(x, y + size, r, 0, -Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'black' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.lineTo(x, y + r);
      ctx.arc(x, y + size, r, -Math.PI / 2, 0);
      ctx.closePath();
      ctx.fill();
    }
  }, []);
  
  const drawAltCurvedTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const [top, right, bottom, left] = tile.signature;
    const r = size / 2;
    const cx = x + r;
    const cy = y + r;
    
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#fff';
    
    // Top-left corner: arc to center or diagonal
    if (top === 'white' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, size, 0, Math.PI / 2);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'white' && left === 'black') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r, y);
      ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI, true);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'black' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + r);
      ctx.arc(cx, cy, r, Math.PI, -Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
    }
    
    // Top-right corner
    if (top === 'white' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.arc(x + size, y, size, Math.PI / 2, Math.PI);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'white' && right === 'black') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + r, y);
      ctx.arc(cx, cy, r, -Math.PI / 2, 0);
      ctx.closePath();
      ctx.fill();
    } else if (top === 'black' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y);
      ctx.lineTo(x + size, y + r);
      ctx.arc(cx, cy, r, 0, -Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    }
    
    // Bottom-right corner
    if (bottom === 'white' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.arc(x + size, y + size, size, Math.PI, Math.PI * 1.5);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'white' && right === 'black') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(cx, cy, r, Math.PI / 2, 0, true);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'black' && right === 'white') {
      ctx.beginPath();
      ctx.moveTo(x + size, y + size);
      ctx.lineTo(x + size, y + r);
      ctx.arc(cx, cy, r, 0, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    }
    
    // Bottom-left corner
    if (bottom === 'white' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.arc(x, y + size, size, -Math.PI / 2, 0);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'white' && left === 'black') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.lineTo(x + r, y + size);
      ctx.arc(cx, cy, r, Math.PI / 2, Math.PI);
      ctx.closePath();
      ctx.fill();
    } else if (bottom === 'black' && left === 'white') {
      ctx.beginPath();
      ctx.moveTo(x, y + size);
      ctx.lineTo(x, y + r);
      ctx.arc(cx, cy, r, Math.PI, Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
    }
  }, []);
  
  const drawArcCenterTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const whiteCount = tile.signature.filter(s => s === 'white').length;
    const r = size / 2;
    
    if (whiteCount === 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, size, size);
      return;
    }
    if (whiteCount === 4) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    if (whiteCount === 1) {
      const whiteIdx = tile.signature.indexOf('white');
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((whiteIdx * 90 * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    if (whiteCount === 3) {
      const blackIdx = tile.signature.indexOf('black');
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((blackIdx * 90 * Math.PI) / 180);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    const first = tile.signature.indexOf('white');
    const second = tile.signature.indexOf('white', first + 1);
    const adjacent = (second - first === 1) || (first === 0 && second === 3);
    
    if (adjacent) {
      let rotation = 0;
      if (first === 0 && second === 1) rotation = 0;
      else if (first === 1 && second === 2) rotation = 90;
      else if (first === 2 && second === 3) rotation = 180;
      else if (first === 0 && second === 3) rotation = 270;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-r, -r, size * 1.414, 0, Math.PI / 2);
      ctx.lineTo(r, r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      const rotation = first === 0 ? 0 : 90;
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r, r);
      ctx.lineTo(r, r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }, []);
  
  const drawCrossTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const whiteCount = tile.signature.filter(s => s === 'white').length;
    const r = size / 2;
    
    if (whiteCount === 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, size, size);
      return;
    }
    if (whiteCount === 4) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    if (whiteCount === 1) {
      const whiteIdx = tile.signature.indexOf('white');
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((whiteIdx * 90 * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    if (whiteCount === 3) {
      const blackIdx = tile.signature.indexOf('black');
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((blackIdx * 90 * Math.PI) / 180);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.lineTo(r, 0);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    const first = tile.signature.indexOf('white');
    const second = tile.signature.indexOf('white', first + 1);
    const adjacent = (second - first === 1) || (first === 0 && second === 3);
    
    if (adjacent) {
      let rotation = 0;
      if (first === 0 && second === 1) rotation = 0;
      else if (first === 1 && second === 2) rotation = 90;
      else if (first === 2 && second === 3) rotation = 180;
      else if (first === 0 && second === 3) rotation = 270;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-r, -r, size * 1.414, 0, Math.PI / 2);
      ctx.lineTo(r, r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // Cross pattern: alternating triangles
      const rotation = first === 0 ? 0 : 90;
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(0, 0);
      ctx.lineTo(r, -r);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-r, r);
      ctx.lineTo(0, 0);
      ctx.lineTo(r, r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }, []);
  
  const drawCurvyTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const [top, right, bottom, left] = tile.signature;
    const r = size / 2;
    
    // Tile A: solid black
    if (tile.typeId === 'A') {
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    // Tile E: solid white
    if (tile.typeId === 'E') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    // Tile B: 1 white edge - semicircle bulging INTO the tile from that edge
    // SVG viewBox 0-100: M 100 0 A 50 50 0 0 0 100 100 Z
    // Center at (100, 50), radius 50, from angle -90deg to 90deg counterclockwise
    if (tile.typeId === 'B') {
      const whiteIdx = [top, right, bottom, left].indexOf('white');
      const rotation = ((whiteIdx - 1 + 4) % 4) * 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      // Semicircle centered on right edge (r, 0), from top to bottom, curving left
      ctx.arc(r, 0, r, -Math.PI / 2, Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile C: 2 adjacent white - quarter circle filling corner
    // SVG viewBox 0-100: M 100 0 A 100 100 0 0 1 0 100 L 0 0 Z
    // Arc centered at (0,0), radius 100, from (100,0) to (0,100)
    if (tile.typeId === 'C') {
      let rotation = 0;
      if (top === 'white' && left === 'white') rotation = 0;
      else if (top === 'white' && right === 'white') rotation = 90;
      else if (bottom === 'white' && right === 'white') rotation = 180;
      else if (bottom === 'white' && left === 'white') rotation = 270;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      // Quarter circle centered at top-left corner (-r, -r), radius = size
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.arc(-r, -r, size, 0, Math.PI / 2, false);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile D: 1 black edge - black semicircle on white background
    // SVG viewBox 0-100: M 0 0 A 50 50 0 0 1 0 100 Z
    // Center at (0, 50), radius 50, from top to bottom, curving right
    if (tile.typeId === 'D') {
      const blackIdx = [top, right, bottom, left].indexOf('black');
      const rotation = ((blackIdx - 3 + 4) % 4) * 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      // Semicircle centered on left edge (-r, 0), from top to bottom, curving right
      ctx.arc(-r, 0, r, -Math.PI / 2, Math.PI / 2, false);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile F: opposite whites - two S-curves with circular arcs
    if (tile.typeId === 'F') {
      let rotation = 0;
      if (left === 'white' && right === 'white') rotation = 0;
      else if (top === 'white' && bottom === 'white') rotation = 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      
      // Left S-curve using circular arcs (matching SVG)
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.arc(0, -r, r, Math.PI, Math.PI / 2, true);
      ctx.arc(0, r, r, -Math.PI / 2, Math.PI, false);
      ctx.closePath();
      ctx.fill();
      
      // Right S-curve using circular arcs
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.arc(0, r, r, 0, -Math.PI / 2, true);
      ctx.arc(0, -r, r, Math.PI / 2, 0, true);
      ctx.closePath();
      ctx.fill();
      
      ctx.restore();
      return;
    }
    
    // Fallback
    ctx.fillStyle = '#444';
    ctx.fillRect(x, y, size, size);
  }, []);
  
  const drawBezierTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const [top, right, bottom, left] = tile.signature;
    const r = size / 2;
    
    // Tile A: solid black
    if (tile.typeId === 'A') {
      ctx.fillStyle = '#000';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    // Tile E: solid white
    if (tile.typeId === 'E') {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, y, size, size);
      return;
    }
    
    // Tile B: 1 white edge - semicircle
    if (tile.typeId === 'B') {
      const whiteIdx = [top, right, bottom, left].indexOf('white');
      const rotation = ((whiteIdx - 1 + 4) % 4) * 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(r, 0, r, -Math.PI / 2, Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile C: 2 adjacent white - quarter circle
    if (tile.typeId === 'C') {
      let rotation = 0;
      if (top === 'white' && left === 'white') rotation = 0;
      else if (top === 'white' && right === 'white') rotation = 90;
      else if (bottom === 'white' && right === 'white') rotation = 180;
      else if (bottom === 'white' && left === 'white') rotation = 270;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, -r);
      ctx.arc(-r, -r, size, 0, Math.PI / 2, false);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile D: 1 black edge - black semicircle on white
    if (tile.typeId === 'D') {
      const blackIdx = [top, right, bottom, left].indexOf('black');
      const rotation = ((blackIdx - 3 + 4) % 4) * 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#fff';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(-r, 0, r, -Math.PI / 2, Math.PI / 2, false);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    
    // Tile F: bezier S-curves
    if (tile.typeId === 'F') {
      let rotation = 0;
      if (left === 'white' && right === 'white') rotation = 0;
      else if (top === 'white' && bottom === 'white') rotation = 90;
      
      ctx.save();
      ctx.translate(x + r, y + r);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.fillStyle = '#000';
      ctx.fillRect(-r, -r, size, size);
      ctx.fillStyle = '#fff';
      
      // Left S-curve with bezier
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.quadraticCurveTo(0, -r, 0, 0);
      ctx.quadraticCurveTo(0, r, -r, r);
      ctx.closePath();
      ctx.fill();
      
      // Right S-curve with bezier
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.quadraticCurveTo(0, r, 0, 0);
      ctx.quadraticCurveTo(0, -r, r, -r);
      ctx.closePath();
      ctx.fill();
      
      ctx.restore();
      return;
    }
    
    // Fallback
    ctx.fillStyle = '#444';
    ctx.fillRect(x, y, size, size);
  }, []);
  
  const drawShapesTile = useCallback((ctx: CanvasRenderingContext2D, tile: Tile, x: number, y: number, size: number) => {
    const [top, right, bottom, left] = tile.signature;
    const half = size / 2;
    
    // Fill background black
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, size, size);
    
    // Draw 4 triangles from each edge to center
    const drawTriangle = (color: string, points: [number, number][]) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x + points[0][0], y + points[0][1]);
      ctx.lineTo(x + points[1][0], y + points[1][1]);
      ctx.lineTo(x + points[2][0], y + points[2][1]);
      ctx.closePath();
      ctx.fill();
    };
    
    // Top triangle: corners (0,0), (size,0), apex at center
    drawTriangle(top === 'white' ? '#fff' : '#000', [[0, 0], [size, 0], [half, half]]);
    // Right triangle: corners (size,0), (size,size), apex at center
    drawTriangle(right === 'white' ? '#fff' : '#000', [[size, 0], [size, size], [half, half]]);
    // Bottom triangle: corners (0,size), (size,size), apex at center
    drawTriangle(bottom === 'white' ? '#fff' : '#000', [[0, size], [size, size], [half, half]]);
    // Left triangle: corners (0,0), (0,size), apex at center
    drawTriangle(left === 'white' ? '#fff' : '#000', [[0, 0], [0, size], [half, half]]);
  }, []);
  
  const exportImage = useCallback(async () => {
    if (!gridRef.current || !grid) return;
    
    const displayCellSize = Math.floor(containerSize / gridSize);
    const dpr = window.devicePixelRatio || 1;
    const exportCellSize = Math.round(displayCellSize * dpr);
    const exportSize = gridSize * exportCellSize;
    
    // Create canvas at retina resolution
    const canvas = document.createElement('canvas');
    canvas.width = exportSize;
    canvas.height = exportSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // Fill black background
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, exportSize, exportSize);
    
    // Get all tile cells from the grid DOM
    const tileCells = gridRef.current.querySelectorAll('[data-tile-cell]');
    
    const drawPromises: Promise<void>[] = [];
    
    tileCells.forEach((cell, idx) => {
      const rowIdx = Math.floor(idx / gridSize);
      const colIdx = idx % gridSize;
      const x = colIdx * exportCellSize;
      const y = rowIdx * exportCellSize;
      const tile = grid[rowIdx][colIdx];
      
      // Check if this cell has a custom image - grab it directly from DOM
      const imgElement = cell.querySelector('img') as HTMLImageElement | null;
      if (imgElement) {
        const promise = new Promise<void>((resolve) => {
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.translate(x + exportCellSize / 2, y + exportCellSize / 2);
          ctx.rotate((tile.rotation * 90 * Math.PI) / 180);
          ctx.drawImage(imgElement, -exportCellSize / 2, -exportCellSize / 2, exportCellSize, exportCellSize);
          ctx.restore();
          resolve();
        });
        drawPromises.push(promise);
      } else {
        // Capture SVG directly from DOM - this guarantees export matches display
        const svgElement = cell.querySelector('svg');
        if (svgElement) {
          const promise = new Promise<void>((resolve) => {
            // Clone the SVG and set explicit dimensions for export
            const clonedSvg = svgElement.cloneNode(true) as SVGSVGElement;
            clonedSvg.setAttribute('width', String(exportCellSize));
            clonedSvg.setAttribute('height', String(exportCellSize));
            
            // Serialize SVG to data URL
            const svgData = new XMLSerializer().serializeToString(clonedSvg);
            const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            
            const img = new Image();
            img.onload = () => {
              ctx.drawImage(img, x, y, exportCellSize, exportCellSize);
              URL.revokeObjectURL(url);
              resolve();
            };
            img.onerror = () => {
              URL.revokeObjectURL(url);
              resolve();
            };
            img.src = url;
          });
          drawPromises.push(promise);
        }
      }
    });
    
    await Promise.all(drawPromises);
    
    await saveCanvasAs(canvas, 'chez a.w.l.', `chez-awl-${gridSize}x${gridSize}.jpg`);
  }, [grid, gridSize, images, containerSize]);
  
  const cellSize = Math.floor(containerSize / gridSize);
  
  return (
    <div className="min-h-screen bg-black text-slate-100 flex flex-col">
      <header className="p-3 bg-slate-900 border-b border-slate-700 flex flex-wrap gap-3 items-center">
        <Link href="/">
          <Button size="sm" variant="ghost" className="text-xs" data-testid="button-back">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back
          </Button>
        </Link>
        
        <h1 className="text-lg font-bold text-amber-400">chez a.w.l.</h1>
        
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Grid:</span>
          <input
            type="text"
            inputMode="numeric"
            value={gridSizeText}
            onChange={(e) => setGridSizeText(e.target.value)}
            onBlur={() => {
              const n = parseInt(gridSizeText, 10);
              if (!isNaN(n)) handleSizeChange(n);
              else setGridSizeText(String(gridSize));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            className="w-12 text-center text-xs bg-slate-700 text-slate-200 border border-slate-500 rounded px-1 py-0.5"
            data-testid="input-grid-size"
          />
        </div>
        
        <Button 
          size="sm" 
          variant="outline" 
          onClick={regenerate}
          className="text-xs"
          data-testid="button-reseed"
        >
          <RefreshCw className="w-3 h-3 mr-1" /> Re-seed
        </Button>
        
        <Select value={tileStyle} onValueChange={(v) => setTileStyle(v as TileStyle)}>
          <SelectTrigger className="w-36 h-8 text-xs bg-slate-700 border-slate-600 text-amber-400" data-testid="select-tile-style">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="curvy">◠ Curvy</SelectItem>
            <SelectItem value="bezier">◠ Bezier Curves</SelectItem>
            <SelectItem value="shapes">✖ Shapes</SelectItem>
            <SelectItem value="curvilinear">◠ Curvilinear</SelectItem>
            <SelectItem value="triangles">△ Triangles</SelectItem>
            <SelectItem value="semicircles">◠ Curves</SelectItem>
            <SelectItem value="altcurves">◗ Alt Curves</SelectItem>
            <SelectItem value="arccenter">⌒ Arc Center</SelectItem>
            <SelectItem value="cross">✕ Cross</SelectItem>
          </SelectContent>
        </Select>
        
        <Button 
          size="sm" 
          variant="default" 
          onClick={exportImage}
          className="text-xs bg-emerald-600 hover:bg-emerald-700"
          data-testid="button-export"
        >
          <Download className="w-3 h-3 mr-1" /> Export
        </Button>
      </header>
      
      <div className="p-3 bg-slate-800 border-b border-slate-700 flex flex-wrap gap-3 items-center text-xs">
        <span className="text-slate-400 font-medium">Tile Images:</span>
        {['A', 'B', 'C', 'D', 'E', 'F'].map(id => (
          <label key={id} className="flex items-center gap-1 cursor-pointer">
            <span className="text-slate-300">{id}</span>
            <input 
              type="file" 
              accept="image/*"
              ref={el => fileInputRefs.current[id] = el}
              onChange={(e) => e.target.files?.[0] && handleFileChange(id, e.target.files[0])}
              className="w-24 text-xs"
              data-testid={`file-tile-${id}`}
            />
          </label>
        ))}
        <Button 
          size="sm" 
          variant="outline" 
          onClick={loadSavedImages}
          className="text-xs"
          data-testid="button-load-saved"
        >
          Load Saved
        </Button>
        
        <Button 
          size="sm" 
          variant="destructive" 
          onClick={resetImages}
          className="text-xs"
          data-testid="button-reset-images"
        >
          <Trash2 className="w-3 h-3 mr-1" /> Reset
        </Button>
        
        <label className="flex items-center gap-1 ml-auto cursor-pointer">
          <input 
            type="checkbox" 
            checked={showLabels}
            onChange={(e) => setShowLabels(e.target.checked)}
            data-testid="checkbox-labels"
          />
          <span className="text-slate-400">Labels</span>
        </label>
        
        <label className="flex items-center gap-1 cursor-pointer">
          <input 
            type="checkbox" 
            checked={showDebug}
            onChange={(e) => setShowDebug(e.target.checked)}
            data-testid="checkbox-debug"
          />
          <span className="text-slate-400">Debug</span>
        </label>
      </div>
      
      <div ref={containerRef} className="flex-1 flex justify-center items-center overflow-auto p-4 bg-black">
        {grid && (
          <div 
            ref={gridRef}
            className="border border-slate-700"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${gridSize}, ${cellSize}px)`,
              gridTemplateRows: `repeat(${gridSize}, ${cellSize}px)`,
              gap: 0
            }}
            data-testid="truchet-grid"
          >
            {grid.flat().map((tile, idx) => (
              <div 
                key={idx} 
                data-tile-cell
                className="relative overflow-hidden bg-slate-900"
                style={{ width: cellSize, height: cellSize }}
              >
                {images[tile.typeId] ? (
                  <TileImage tile={tile} src={images[tile.typeId]} />
                ) : tileStyle === 'curvy' ? (
                  <TileSVGCurvy tile={tile} showLabel={showLabels} />
                ) : tileStyle === 'bezier' ? (
                  <TileSVGBezier tile={tile} showLabel={showLabels} />
                ) : tileStyle === 'shapes' ? (
                  <TileSVGShapes tile={tile} showLabel={showLabels} />
                ) : (
                  <TileSVG tile={tile} style={tileStyle} />
                )}
                {showDebug && (
                  <div className="absolute bottom-0 left-0 right-0 text-center text-[6px] text-green-400 bg-black/60">
                    {tile.typeId}r{tile.rotation}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
