export type ExportFrameFormat = 'square' | 'hdtv';
export type FrameDimensions = { width: number; height: number };
export type SourceCrop = { x: number; y: number; width: number; height: number };

export function exactFrameDimensions(
  sourceWidth: number,
  sourceHeight: number,
  format: ExportFrameFormat,
): FrameDimensions {
  if (![sourceWidth, sourceHeight].every(value => Number.isFinite(value) && value > 0))
    throw new Error('Source image dimensions must be positive.');
  if (format === 'square') {
    const side = Math.max(1, Math.round(Math.min(sourceWidth, sourceHeight)));
    return { width: side, height: side };
  }
  const frameUnits = Math.max(1, Math.round(Math.min(sourceWidth / 16, sourceHeight / 9)));
  return { width: frameUnits * 16, height: frameUnits * 9 };
}

export function centeredSourceCrop(
  sourceWidth: number,
  sourceHeight: number,
  format: ExportFrameFormat,
): SourceCrop {
  if (![sourceWidth, sourceHeight].every(value => Number.isFinite(value) && value > 0))
    throw new Error('Source image dimensions must be positive.');
  const targetAspect = format === 'square' ? 1 : 16 / 9;
  const sourceAspect = sourceWidth / sourceHeight;
  if (sourceAspect > targetAspect) {
    const width = sourceHeight * targetAspect;
    return { x: (sourceWidth - width) / 2, y: 0, width, height: sourceHeight };
  }
  const height = sourceWidth / targetAspect;
  return { x: 0, y: (sourceHeight - height) / 2, width: sourceWidth, height };
}

export function createExactFrameCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  format: ExportFrameFormat,
) {
  const dimensions = exactFrameDimensions(sourceWidth, sourceHeight, format);
  const crop = centeredSourceCrop(sourceWidth, sourceHeight, format);
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser could not create an export canvas.');
  context.drawImage(
    source,
    crop.x, crop.y, crop.width, crop.height,
    0, 0, dimensions.width, dimensions.height,
  );
  return { canvas, ...dimensions };
}

export async function normalizeJpegBlob(blob: Blob, format: ExportFrameFormat) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The exported image could not be decoded for frame sizing.'));
    });
    image.src = url;
    await loaded;
    const result = createExactFrameCanvas(image, image.naturalWidth, image.naturalHeight, format);
    const normalized = await new Promise<Blob>((resolve, reject) => {
      result.canvas.toBlob(
        output => output ? resolve(output) : reject(new Error('The exact-frame JPEG could not be encoded.')),
        'image/jpeg',
        1,
      );
    });
    return { blob: normalized, width: result.width, height: result.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
