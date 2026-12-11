import { Vertex } from './types';

// Palette mapping configuration for high-contrast multi-layer indexing layout
const RING_COLORS = [
  '#00E5FF', '#FF007F', '#7000FF', '#FFD700', '#00FF66', '#FF6600', '#9932CC'
];

const TILE_STROKES = [
  'rgba(255, 255, 255, 0.85)', // Color profile step for Tile ID 0
  'rgba(255, 255, 0, 0.9)'     // Alternating highlight profile step for Tile ID 1 (N=2)
];

/**
 * Coordinate Projection Module. Converts discrete multidimensional lattices, 
 * including quadratic integer vectors [a, b], cleanly into pixel spaces.
 */
export function projectToScreen(
  coords: number[],
  scale: number,
  originX: number,
  originY: number,
  latticeId: string
): { x: number; y: number } {
  
  // Standard default fallbacks if array elements match zero allocations
  const c0 = coords[0] || 0;
  const c1 = coords[1] || 0;
  const c2 = coords[2] || 0;

  switch (latticeId.toLowerCase()) {
    case 'triangular':
    case 'hexagonal': {
      // Axial to standard 2D Isometric projection vectors
      const x = scale * (Math.sqrt(3) * c0 + (Math.sqrt(3) / 2) * c1);
      const y = scale * ((3 / 2) * c1);
      return { x: originX + x, y: originY + y };
    }
    case 'golden':
    case 'phi': {
      // Golden Ratio irrational value calculation (approximate floating point for rendering scales)
      const phi = (1 + Math.sqrt(5)) / 2;
      const realValue = c0 + c1 * phi;
      return { x: originX + realValue * scale, y: originY - (c0 * scale) }; 
    }
    case 'silver':
    case 'delta_s': {
      // Silver Ratio irrational value calculation
      const silver = 1 + Math.sqrt(2);
      const realValue = c0 + c1 * silver;
      return { x: originX + realValue * scale, y: originY + c0 * scale };
    }
    case 'bronze':
    case 'delta_b': {
      // Bronze Ratio irrational value calculation
      const bronze = (3 + Math.sqrt(13)) / 2;
      const realValue = c0 + c1 * bronze;
      return { x: originX + realValue * scale, y: originY + (c1 * scale) };
    }
    case 'square':
    case 'orthogonal':
    default:
      // Linear coordinate scaling mappings
      return { x: originX + c0 * scale, y: originY + c1 * scale };
  }
}

/**
 * Core Canvas paint pipeline executor loop execution
 */
export function renderGeometricWorkspace(
  ctx: CanvasRenderingContext2D,
  centerShape: Vertex[],
  ringData: Vertex[][][],
  scale: number,
  originX: number,
  originY: number,
  latticeId: string
): void {
  
  // Clear the execution context canvas surface bound completely
  ctx.save();
  
  // 1. Draw Concentric Heesch Ring Layers (Back to Front)
  for (let r = ringData.length - 1; r >= 0; r--) {
    const ringColor = RING_COLORS[r % RING_COLORS.length];
    const tilesInRing = ringData[r];

    for (let t = 0; t < tilesInRing.length; t++) {
      const tileVertices = tilesInRing[t];
      if (tileVertices.length < 3) continue;

      // Select border strokes based on alternating multi-tile collection signatures (N=2 validation support)
      const tileTypeId = t % 2; 
      ctx.strokeStyle = TILE_STROKES[tileTypeId];
      ctx.fillStyle = ringColor;

      ctx.beginPath();
      const firstPt = projectToScreen(tileVertices[0].coords, scale, originX, originY, latticeId);
      ctx.moveTo(firstPt.x, firstPt.y);

      for (let v = 1; v < tileVertices.length; v++) {
        const pt = projectToScreen(tileVertices[v].coords, scale, originX, originY, latticeId);
        ctx.lineTo(pt.x, pt.y);
      }
      
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 2. Render Central Base Seed Prototile Highlight Overlay
  if (centerShape.length >= 3) {
    ctx.fillStyle = '#FFFFFF'; // Distinct solid high-contrast center core signature
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;

    ctx.beginPath();
    const startPt = projectToScreen(centerShape[0].coords, scale, originX, originY, latticeId);
    ctx.moveTo(startPt.x, startPt.y);

    for (let v = 1; v < centerShape.length; v++) {
      const pt = projectToScreen(centerShape[v].coords, scale, originX, originY, latticeId);
      ctx.lineTo(pt.x, pt.y);
    }

    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}
