export interface StampOffset {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Offsets for the optional artistic eight-copy overlap around the centre tile. */
export function getNineStampOffsets(
  width: number,
  height: number,
  overlapPercent: number,
): StampOffset[] {
  const overlap = clamp(overlapPercent, 0, 80) / 100;
  const offsetX = width * (1 - overlap);
  const offsetY = height * (1 - overlap);
  return [
    { x: 0, y: 0 },
    { x: -offsetX, y: -offsetY },
    { x: 0, y: -offsetY },
    { x: offsetX, y: -offsetY },
    { x: -offsetX, y: 0 },
    { x: offsetX, y: 0 },
    { x: -offsetX, y: offsetY },
    { x: 0, y: offsetY },
    { x: offsetX, y: offsetY },
  ];
}

export interface TileCompositionOptions {
  overlapEnabled: boolean;
  overlapPercent: number;
  background?: string;
  backgroundImage?: HTMLCanvasElement | null;
  backgroundMode?: 'checker' | 'image' | 'solid';
  backgroundCheckerSize?: number;
  backgroundCheckerLight?: string;
  backgroundCheckerDark?: string;
  backgroundImageScale?: number;
}

/**
 * Compose a transparent 3D render into one artwork tile. Toroidal 3D wrapping
 * happens before this function; this compositor only applies the artistic
 * nine-stamp treatment.
 */
export function composeArtworkTile(
  target: HTMLCanvasElement,
  source: CanvasImageSource,
  width: number,
  height: number,
  options: TileCompositionOptions,
): void {
  if (target.width !== width) target.width = width;
  if (target.height !== height) target.height = height;
  const context = target.getContext('2d');
  if (!context) throw new Error('A 2D canvas context is required to compose the tile.');

  context.clearRect(0, 0, width, height);
  context.fillStyle = options.background ?? '#071117';
  context.fillRect(0, 0, width, height);
  if (options.backgroundMode === 'checker') {
    const cellSize = width / clamp(options.backgroundCheckerSize ?? 8, 1, 64);
    const columns = Math.ceil(width / cellSize);
    const rows = Math.ceil(height / cellSize);
    context.fillStyle = options.backgroundCheckerLight ?? '#e8c879';
    context.fillRect(0, 0, width, height);
    context.fillStyle = options.backgroundCheckerDark ?? '#24535a';
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        if ((row + column) % 2 === 1) {
          context.fillRect(column * cellSize, row * cellSize, cellSize, cellSize);
        }
      }
    }
  } else if ((options.backgroundMode === 'image' || !options.backgroundMode) && options.backgroundImage) {
    const scale = clamp(options.backgroundImageScale ?? 100, 10, 400) / 100;
    context.drawImage(
      options.backgroundImage,
      (width - width * scale) / 2,
      (height - height * scale) / 2,
      width * scale,
      height * scale,
    );
  }

  const offsets = options.overlapEnabled
    ? getNineStampOffsets(width, height, options.overlapPercent)
    : [{ x: 0, y: 0 }];
  offsets.forEach((offset, index) => {
    context.globalAlpha = index === 0 ? 1 : 0.62;
    for (let wrapX = -1; wrapX <= 1; wrapX++) {
      const x = offset.x + wrapX * width;
      if (x >= width || x + width <= 0) continue;
      for (let wrapY = -1; wrapY <= 1; wrapY++) {
        const y = offset.y + wrapY * height;
        if (y >= height || y + height <= 0) continue;
        context.drawImage(
          source,
          x,
          y,
          width,
          height,
        );
      }
    }
  });
  context.globalAlpha = 1;
}
