import type { RenderedAudio } from "../core/types";

export interface WavExportOptions {
  padMs?: number;
  takeNumber?: number;
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index++) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}

function createFilename(takeNumber: number): string {
  const safeTake = Math.max(1, Math.floor(Number.isFinite(takeNumber) ? takeNumber : 1));
  return `sammy_speech_solo_${String(safeTake).padStart(3, "0")}.wav`;
}

export function encodeWav16(
  audio: RenderedAudio,
  options: WavExportOptions = {},
): { blob: Blob; filename: string } {
  const padMs = Math.min(250, Math.max(0, options.padMs ?? 25));
  const padSamples = Math.round((padMs / 1000) * audio.sampleRate);
  const frameCount = audio.samples.length + padSamples * 2;
  const dataBytes = frameCount * 2;

  if (!Number.isSafeInteger(dataBytes) || dataBytes > 0xffff_ffff - 36) {
    throw new RangeError("This audio is too long for a standard RIFF/WAV file.");
  }
  if (!Number.isFinite(audio.sampleRate) || audio.sampleRate <= 0) {
    throw new RangeError("Audio has an invalid sample rate.");
  }

  const arrayBuffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(arrayBuffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, audio.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44 + padSamples * 2;
  for (const rawSample of audio.samples) {
    const sample = Math.max(-1, Math.min(1, Number.isFinite(rawSample) ? rawSample : 0));
    const pcm = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
    view.setInt16(offset, pcm, true);
    offset += 2;
  }

  return {
    blob: new Blob([arrayBuffer], { type: "audio/wav" }),
    filename: createFilename(options.takeNumber ?? 1),
  };
}

export function downloadWav16(
  audio: RenderedAudio,
  options: WavExportOptions = {},
): string {
  const { blob, filename } = encodeWav16(audio, options);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  return filename;
}
