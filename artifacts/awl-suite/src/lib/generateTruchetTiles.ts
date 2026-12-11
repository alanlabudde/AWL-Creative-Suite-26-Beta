/**
 * Generate 9 classic Truchet tile patterns programmatically
 * Each tile is 512x512 pixels (retina/print quality) with simple geometric patterns
 */

const TILE_SIZE = 512;

export function generateTruchetTiles(
  lineColor: string = "#FFA500",
  bgColor: string = "#808080",
  lineWidth: number = 2,
  lineOpacity: number = 0.8,
  bgOpacity: number = 0.5
): ImageData[] {
  const tiles: ImageData[] = [];
  
  // Parse colors
  const lineR = parseInt(lineColor.slice(1, 3), 16);
  const lineG = parseInt(lineColor.slice(3, 5), 16);
  const lineB = parseInt(lineColor.slice(5, 7), 16);
  
  const bgR = parseInt(bgColor.slice(1, 3), 16);
  const bgG = parseInt(bgColor.slice(3, 5), 16);
  const bgB = parseInt(bgColor.slice(5, 7), 16);

  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return tiles;

  // Tile 0: Diagonal line (top-left to bottom-right)
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(TILE_SIZE, TILE_SIZE);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 1: Reverse diagonal (top-right to bottom-left)
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(TILE_SIZE, 0);
  ctx.lineTo(0, TILE_SIZE);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 2: Arc from top-left to bottom-right
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2, Math.PI * 1.25, Math.PI * 0.25, false);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 3: Arc from top-right to bottom-left
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 2, Math.PI * 0.25, Math.PI * 1.25, false);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 4: Two parallel horizontal lines
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(0, TILE_SIZE / 3);
  ctx.lineTo(TILE_SIZE, TILE_SIZE / 3);
  ctx.moveTo(0, (TILE_SIZE * 2) / 3);
  ctx.lineTo(TILE_SIZE, (TILE_SIZE * 2) / 3);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 5: Two parallel vertical lines
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(TILE_SIZE / 3, 0);
  ctx.lineTo(TILE_SIZE / 3, TILE_SIZE);
  ctx.moveTo((TILE_SIZE * 2) / 3, 0);
  ctx.lineTo((TILE_SIZE * 2) / 3, TILE_SIZE);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 6: Four-way arc (spiral-like from center)
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(TILE_SIZE / 2, TILE_SIZE / 2, TILE_SIZE / 3.33, 0, Math.PI * 2);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 7: Cross (+ shape)
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(TILE_SIZE / 2, 0);
  ctx.lineTo(TILE_SIZE / 2, TILE_SIZE);
  ctx.moveTo(0, TILE_SIZE / 2);
  ctx.lineTo(TILE_SIZE, TILE_SIZE / 2);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  // Tile 8: X shape
  ctx.fillStyle = `rgba(${bgR}, ${bgG}, ${bgB}, ${bgOpacity})`;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = `rgba(${lineR}, ${lineG}, ${lineB}, ${lineOpacity})`;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(TILE_SIZE, TILE_SIZE);
  ctx.moveTo(TILE_SIZE, 0);
  ctx.lineTo(0, TILE_SIZE);
  ctx.stroke();
  tiles.push(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE));

  return tiles;
}
