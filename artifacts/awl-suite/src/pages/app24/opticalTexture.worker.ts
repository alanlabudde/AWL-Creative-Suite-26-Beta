import { drawOpticalTexture, type OpticalTextureConfig } from "./opticalTexture";

self.onmessage = (event: MessageEvent<{
  source: ImageBitmap;
  config: OpticalTextureConfig;
  fullEdge: number;
  output?: { width: number; height: number };
}>) => {
  const { source, config, fullEdge, output } = event.data;
  try {
    const canvas = new OffscreenCanvas(source.width, source.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Worker 2D rendering is unavailable in this browser.");
    ctx.drawImage(source, 0, 0);
    source.close();
    drawOpticalTexture(canvas, config, progress => self.postMessage({ type: "progress", progress }), fullEdge);
    let result = canvas;
    if (output && (output.width !== canvas.width || output.height !== canvas.height)) {
      result = new OffscreenCanvas(output.width, output.height);
      const out = result.getContext("2d");
      if (!out) throw new Error("Export canvas could not be created.");
      out.drawImage(canvas, 0, 0, output.width, output.height);
    }
    const bitmap = result.transferToImageBitmap();
    self.postMessage({ type: "complete", bitmap }, { transfer: [bitmap] });
  } catch (error) {
    source.close();
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
