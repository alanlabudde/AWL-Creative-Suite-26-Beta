/**
 * AWL Creative Suite — shared image-save utility
 *
 * drawWatermark  — stamps the signature onto a 2D context (lower-right)
 * saveCanvasAs   — copies canvas → watermark → share/download (2D canvas apps)
 * shareBlobAsJpeg — just share/download a pre-built blob (WebGL apps like App 36)
 *
 * Insider status is read directly from localStorage so callers don't need to
 * import useInsider or pass any extra argument.
 */

import { trackEvent } from "@/lib/analytics";
import { insiderUnlocked } from "./insiderAccess";

const WATERMARK_TXT = "AWL Creative Suite / Alan LaBudde '26";

export type SaveOutcome =
  | 'shared'
  | 'cancelled'
  | 'share-failed'
  | 'share-unavailable'
  | 'downloaded'
  | 'failed';

export interface SaveResult {
  outcome: SaveOutcome;
  file?: File;
}

export interface SaveOptions {
  /** On iOS, never start an anchor download if file sharing is unavailable or fails. */
  iosShareOnly?: boolean;
}

function isIOSDevice(): boolean {
  const userAgent = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);
}

function isShareCancellation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' &&
    'name' in error && (error as { name?: string }).name === 'AbortError');
}

function shareErrorOutcome(error: unknown): SaveOutcome {
  if (isShareCancellation(error)) return 'cancelled';
  if (error && typeof error === 'object' && 'name' in error) {
    const name = (error as { name?: string }).name;
    if (name === 'NotSupportedError' || name === 'TypeError') return 'share-unavailable';
  }
  return 'share-failed';
}

/**
 * Invoke this directly from a user gesture when retrying a prepared file.
 * navigator.share is called synchronously before this function returns its promise.
 */
export function sharePreparedFile(file: File, title: string): Promise<SaveResult> {
  if (!navigator.share) return Promise.resolve({ outcome: 'share-unavailable', file });
  try {
    if (navigator.canShare && !navigator.canShare({ files: [file] })) {
      return Promise.resolve({ outcome: 'share-unavailable', file });
    }
  } catch {
    return Promise.resolve({ outcome: 'share-unavailable', file });
  }
  try {
    const sharePromise = navigator.share({ files: [file], title });
    return sharePromise.then<SaveResult>(() => {
      trackEvent('artwork_exported', { format: file.type, delivery: 'share' });
      return { outcome: 'shared', file };
    }).catch((error: unknown): SaveResult => ({ outcome: shareErrorOutcome(error), file }));
  } catch (error) {
    return Promise.resolve({ outcome: shareErrorOutcome(error), file });
  }
}

/** Draw the AWL signature watermark — lower-right corner, semi-transparent. */
export function drawWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const margin   = Math.max(10, Math.floor(width * 0.015));
  const fontSize = Math.max(14, Math.floor(width * 0.02));
  ctx.save();
  ctx.font         = `${fontSize}px Inter, Arial, sans-serif`;
  ctx.textAlign    = 'right';
  ctx.textBaseline = 'bottom';
  ctx.shadowColor   = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur    = 10;
  ctx.shadowOffsetX = 1;
  ctx.shadowOffsetY = 1;
  ctx.fillStyle = 'rgba(255,255,255,0.60)';
  ctx.fillText(WATERMARK_TXT, width - margin, height - margin);
  ctx.restore();
}

/**
 * Copy any 2D or WebGL canvas to an offscreen canvas, stamp watermark
 * (unless insider), encode as JPEG or PNG, then Web Share → download fallback.
 * Opted-in iOS callers can disable the download fallback. The visible canvas is never mutated.
 */
export async function saveCanvasAs(
  sourceCanvas: HTMLCanvasElement,
  title: string,
  filename: string,
  mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.95,
  options: SaveOptions = {},
): Promise<SaveResult> {
  const out = document.createElement('canvas');
  out.width  = sourceCanvas.width;
  out.height = sourceCanvas.height;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(sourceCanvas, 0, 0);
  if (!insiderUnlocked()) drawWatermark(ctx, out.width, out.height);

  const blob = await new Promise<Blob | null>(res =>
    out.toBlob(res, mimeType, mimeType === 'image/jpeg' ? quality : undefined),
  );
  if (!blob) return { outcome: 'failed' };
  return _shareOrDownload(blob, mimeType, title, filename, options);
}

/**
 * For WebGL apps (e.g. App 36) that build their own blob via gl.readPixels:
 * just handle the share / download step.
 */
export async function shareBlobAsJpeg(
  blob: Blob,
  title: string,
  filename: string,
): Promise<void> {
  await _shareOrDownload(blob, 'image/jpeg', title, filename);
}

/** Share a prepared JPEG and let iOS callers retain the image for a retry without starting a download. */
export async function shareBlobAsJpegWithResult(
  blob: Blob,
  title: string,
  filename: string,
  options: SaveOptions = {},
): Promise<SaveResult> {
  return _shareOrDownload(blob, 'image/jpeg', title, filename, options);
}

async function _shareOrDownload(
  blob: Blob,
  mimeType: string,
  title: string,
  filename: string,
  options: SaveOptions = {},
): Promise<SaveResult> {
  const file = new File([blob], filename, { type: mimeType });
  const protectIOS = options.iosShareOnly === true && isIOSDevice();
  if (protectIOS) {
    const result = await sharePreparedFile(file, title);
    return result.outcome === 'shared'
      ? result
      : { ...result, file };
  }

  if (navigator.canShare?.({ files: [file] })) {
    const result = await sharePreparedFile(file, title);
    if (result.outcome === 'shared') return result;
    // Preserve legacy behavior for all non-opted-in callers, including cancellation.
  }
  const url = URL.createObjectURL(file);
  const a   = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  trackEvent('artwork_exported', { format: mimeType, delivery: 'download' });
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { outcome: 'downloaded' };
}
