export const JPEG_QUALITY = 0.95;
export function jpegDimensions(width: number, height: number) {
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw new Error('Invalid drawing dimensions.');
  const output = { width: 2048, height: Math.max(1, Math.round(2048 * height / width)) };
  if (output.height > 8192) throw new Error('This frame is too tall for a safe JPEG export. Use a square or landscape frame.');
  return output;
}
export function svgUnitsPerPixel(viewBox: { width: number; height: number }, viewport: { width: number; height: number }) {
  if (viewport.width <= 0 || viewport.height <= 0) throw new Error('The drawing must be visible before saving.');
  return Math.max(viewBox.width / viewport.width, viewBox.height / viewport.height);
}
export function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) reject(new Error('The browser could not encode this JPEG.'));
    else if (blob.type !== 'image/jpeg') reject(new Error('The browser returned a different image format instead of JPEG.'));
    else resolve(blob);
  }, 'image/jpeg', JPEG_QUALITY));
}

/** Snapshot only the rendered SVG layers; no menus, and no reconstruction of hidden layers. */
export async function createDrawingJpeg(
  svg: SVGSVGElement,
  frameWidth: number,
  frameHeight: number,
  background: string,
  options: { cropToFrame?: boolean; crop?: { x: number; y: number; width: number; height: number } } = {},
) {
  const exportBox = options.crop ?? (options.cropToFrame === false
    ? {
      x: svg.viewBox.baseVal.x,
      y: svg.viewBox.baseVal.y,
      width: svg.viewBox.baseVal.width,
      height: svg.viewBox.baseVal.height,
    }
    : { x: 0, y: 0, width: frameWidth, height: frameHeight });
  const dimensions = jpegDimensions(exportBox.width, exportBox.height);
  const rect = svg.getBoundingClientRect();
  const scale = svgUnitsPerPixel(svg.viewBox.baseVal, rect);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(dimensions.width));
  clone.setAttribute('height', String(dimensions.height));
  clone.setAttribute('viewBox', `${exportBox.x} ${exportBox.y} ${exportBox.width} ${exportBox.height}`);
  clone.removeAttribute('class');
  clone.removeAttribute('style');
  clone.querySelectorAll('[data-export-exclude="true"]').forEach(element => element.remove());
  // Freeze screen-sized strokes into drawing units before rendering at higher resolution.
  clone.querySelectorAll('[vector-effect="non-scaling-stroke"]').forEach(element => {
    const strokeWidth = Number(element.getAttribute('stroke-width') ?? 1);
    element.setAttribute('stroke-width', String(strokeWidth * scale));
    const dash = element.getAttribute('stroke-dasharray');
    if (dash) element.setAttribute('stroke-dasharray', dash.split(/[ ,]+/).map(n => Number(n) * scale).join(' '));
    element.removeAttribute('vector-effect');
  });
  const text = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('The JPEG drawing took too long to render. Please try again.')), 15000);
      image.onload = () => { clearTimeout(timeout); resolve(); };
      image.onerror = () => { clearTimeout(timeout); reject(new Error('The browser could not render the drawing for JPEG export.')); };
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width; canvas.height = dimensions.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The browser could not create an image canvas.');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await encodeJpeg(canvas);
    return { blob, ...dimensions };
  } finally { URL.revokeObjectURL(url); }
}

/** Explicit fallback when the user chooses Download rather than a share sheet. */
export function downloadPreparedJpeg(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = file.name;
  document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
