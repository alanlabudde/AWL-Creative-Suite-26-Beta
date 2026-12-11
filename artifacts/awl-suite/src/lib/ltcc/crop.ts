export type NormalizedCrop = { x: number; y: number; width: number; height: number };
export type CropBounds = { minX: number; minY: number; maxX: number; maxY: number };
export type SvgCropRect = { x: number; y: number; width: number; height: number };
export type CropPreset = 'off' | 'square' | 'hdtv';

const MIN_CROP_EDGE = 0.04;
const ASPECT_TOLERANCE = 0.015;

/** Match the initial export crop to the logical frame; unknown ratios stay uncropped. */
export function cropPresetForFrame(width?: number, height?: number): CropPreset {
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'off';
  const aspect = width / height;
  if (Math.abs(aspect - 1) <= ASPECT_TOLERANCE) return 'square';
  if (Math.abs(aspect - 16 / 9) <= ASPECT_TOLERANCE) return 'hdtv';
  return 'off';
}

/** Logical source-frame bounds; torus tiles use the operator's centered origin. */
export function sourceFrameBounds(
  width: number,
  height: number,
  toroidal: boolean,
  repeat3x3 = false,
): CropBounds {
  const scale = toroidal && repeat3x3 ? 1.5 : 0.5;
  return toroidal
    ? { minX: -width * scale, minY: -height * scale, maxX: width * scale, maxY: height * scale }
    : { minX: 0, minY: 0, maxX: width, maxY: height };
}

/** Express a fixed source-frame rectangle in a stable SVG viewBox. */
export function normalizedBoundsWithin(inner: CropBounds, outer: CropBounds): NormalizedCrop {
  const outerWidth = Math.max(outer.maxX - outer.minX, 1e-9);
  const outerHeight = Math.max(outer.maxY - outer.minY, 1e-9);
  return {
    x: (inner.minX - outer.minX) / outerWidth,
    y: (inner.minY - outer.minY) / outerHeight,
    width: (inner.maxX - inner.minX) / outerWidth,
    height: (inner.maxY - inner.minY) / outerHeight,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function fitCropToAspect(viewWidth: number, viewHeight: number, outputAspect: number): NormalizedCrop {
  if (![viewWidth, viewHeight, outputAspect].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Crop dimensions and aspect ratio must be positive.');
  }
  const normalizedAspect = outputAspect * viewHeight / viewWidth;
  const width = normalizedAspect <= 1 ? normalizedAspect : 1;
  const height = normalizedAspect <= 1 ? 1 : 1 / normalizedAspect;
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

/** Re-locks an existing crop to the requested output ratio after the viewBox changes. */
export function lockCropToAspect(
  crop: NormalizedCrop,
  viewWidth: number,
  viewHeight: number,
  outputAspect: number,
): NormalizedCrop {
  if (![viewWidth, viewHeight, outputAspect].every(value => Number.isFinite(value) && value > 0)) return crop;
  const centerX = clamp(crop.x + crop.width / 2, 0, 1);
  const centerY = clamp(crop.y + crop.height / 2, 0, 1);
  const targetNormalizedAspect = outputAspect * viewHeight / viewWidth;
  let width = crop.width, height = crop.height;
  if (width / height > targetNormalizedAspect) width = height * targetNormalizedAspect;
  else height = width / targetNormalizedAspect;
  const maxWidth = Math.max(0, Math.min(1, centerX * 2, (1 - centerX) * 2));
  const maxHeight = Math.max(0, Math.min(1, centerY * 2, (1 - centerY) * 2));
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  width *= scale;
  height = width / targetNormalizedAspect;
  return {
    x: clamp(centerX - width / 2, 0, 1 - width),
    y: clamp(centerY - height / 2, 0, 1 - height),
    width,
    height,
  };
}

export function moveNormalizedCrop(crop: NormalizedCrop, dx: number, dy: number): NormalizedCrop {
  return {
    ...crop,
    x: clamp(crop.x + dx, 0, 1 - crop.width),
    y: clamp(crop.y + dy, 0, 1 - crop.height),
  };
}

export function scaleNormalizedCrop(crop: NormalizedCrop, factor: number): NormalizedCrop {
  if (!Number.isFinite(factor) || factor <= 0) return crop;
  const centerX = crop.x + crop.width / 2;
  const centerY = crop.y + crop.height / 2;
  const maxWidth = Math.max(0, Math.min(1, centerX * 2, (1 - centerX) * 2));
  const maxHeight = Math.max(0, Math.min(1, centerY * 2, (1 - centerY) * 2));
  const maxFactor = Math.min(maxWidth / crop.width, maxHeight / crop.height);
  const minFactor = Math.max(MIN_CROP_EDGE / crop.width, MIN_CROP_EDGE / crop.height);
  const scale = clamp(factor, Math.min(minFactor, maxFactor), maxFactor);
  const width = crop.width * scale;
  const height = crop.height * scale;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

export function resizeNormalizedCropFromCenter(
  crop: NormalizedCrop,
  pointerX: number,
  pointerY: number,
): NormalizedCrop {
  const centerX = crop.x + crop.width / 2;
  const centerY = crop.y + crop.height / 2;
  const aspect = crop.width / crop.height;
  let width = Math.abs(pointerX - centerX) * 2;
  let height = Math.abs(pointerY - centerY) * 2;
  if (height <= 1e-6 || width / height > aspect) height = width / aspect;
  else width = height * aspect;
  return scaleNormalizedCrop(crop, Math.min(width / crop.width, height / crop.height));
}

export function normalizedCropToSvg(crop: NormalizedCrop, bounds: CropBounds): SvgCropRect {
  const viewWidth = bounds.maxX - bounds.minX;
  const viewHeight = bounds.maxY - bounds.minY;
  return {
    x: bounds.minX + crop.x * viewWidth,
    y: bounds.minY + crop.y * viewHeight,
    width: crop.width * viewWidth,
    height: crop.height * viewHeight,
  };
}
