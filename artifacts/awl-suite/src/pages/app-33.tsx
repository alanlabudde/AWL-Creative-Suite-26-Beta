import { useRef, useState, useCallback, useEffect } from "react";
import { Link } from "wouter";

const BLOCK_SIZE = 24;
const F_MIN = 80;
const F_MAX = 8000;
const EVENT_AMP = 0.35;
const EVENT_DURATION = 0.08;

interface PixelBlock {
  x_norm: number;
  y_norm: number;
  luminosity: number;
  pixelBuffer: number[];
  freq: number;
  amp: number;
}

function extractBlocks(imageData: ImageData): PixelBlock[] {
  const { width, height, data } = imageData;
  const blocks: PixelBlock[] = [];

  for (let y = 0; y < height; y += BLOCK_SIZE) {
    for (let x = 0; x < width; x += BLOCK_SIZE) {
      let sumR = 0, sumG = 0, sumB = 0, sumA = 0;
      let count = 0;
      const pixelBuffer: number[] = [];

      // Sample ~1 in every 27 pixels for the audio buffer — gives ~64 RGB
      // values per block instead of 1728, cutting postMessage payload by 96%.
      // Timbre character is preserved; the worklet loops the buffer anyway.
      const BUF_STEP = Math.max(1, Math.floor((BLOCK_SIZE * BLOCK_SIZE) / 21));
      let pixelIdx = 0;
      for (let by = 0; by < BLOCK_SIZE && y + by < height; by++) {
        for (let bx = 0; bx < BLOCK_SIZE && x + bx < width; bx++) {
          const i = ((y + by) * width + (x + bx)) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
          sumR += r; sumG += g; sumB += b; sumA += a;
          count++;
          if (pixelIdx % BUF_STEP === 0) {
            pixelBuffer.push((r / 127.5) - 1.0, (g / 127.5) - 1.0, (b / 127.5) - 1.0);
          }
          pixelIdx++;
        }
      }

      if (count === 0 || sumA / count < 10) continue;

      const avgR = sumR / count;
      const avgG = sumG / count;
      const avgB = sumB / count;
      const maxC = Math.max(avgR, avgG, avgB) / 255;
      const minC = Math.min(avgR, avgG, avgB) / 255;
      const luminosity = (maxC + minC) / 2;

      // Skip near-white (background of App 32 exports and most tilings)
      if (luminosity > 0.91) continue;
      // Skip near-transparent
      if (sumA / count < 20) continue;

      const x_norm = (x + BLOCK_SIZE / 2) / width;
      const y_norm = (y + BLOCK_SIZE / 2) / height;
      const freq = F_MIN * Math.pow(F_MAX / F_MIN, 1 - y_norm);
      const amp = Math.max(0.1, 1 - luminosity); // darker = louder

      blocks.push({ x_norm, y_norm, luminosity, pixelBuffer, freq, amp });
    }
  }

  return blocks.sort((a, b) => a.x_norm - b.x_norm);
}

export default function App33() {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [blockCount, setBlockCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [playheadX, setPlayheadX] = useState(0);
  const [speed, setSpeed] = useState(10);
  const [status, setStatus] = useState("Pick an image to begin");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageAreaRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const pixelBlocksRef = useRef<PixelBlock[]>([]);
  const animFrameRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);
  const playheadXRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const speedRef = useRef<number>(10);
  const objectUrlRef = useRef<string | null>(null);
  // Image bounds in screen-space [0,1]: scan stays within these, never sweeps black bars
  const imgBoundsRef = useRef<{ left: number; right: number }>({ left: 0, right: 1 });

  // Sync speed ref
  useEffect(() => { speedRef.current = speed; }, [speed]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      cancelAnimationFrame(animFrameRef.current);
      audioCtxRef.current?.close();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const initAudio = useCallback(async () => {
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      if (audioCtxRef.current.state === "suspended") {
        await audioCtxRef.current.resume();
      }
      return true;
    }

    try {
      const ctx = new AudioContext();
      await ctx.audioWorklet.addModule("/synth-worklet.js?v=3");

      const workletNode = new AudioWorkletNode(ctx, "synth-worklet");
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.8;

      workletNode.connect(masterGain);
      masterGain.connect(ctx.destination);

      audioCtxRef.current = ctx;
      workletNodeRef.current = workletNode;
      masterGainRef.current = masterGain;
      setAudioReady(true);
      return true;
    } catch (err) {
      console.error("AudioWorklet init failed:", err);
      setStatus("Audio failed to initialize");
      return false;
    }
  }, []);

  const fireEvent = useCallback((block: PixelBlock) => {
    if (!workletNodeRef.current) return;
    workletNodeRef.current.port.postMessage({
      charType: 1,
      f: block.freq,
      amp: block.amp * EVENT_AMP,
      duration: EVENT_DURATION,
      pixelBuffer: block.pixelBuffer,
    });
  }, []);

  const stopScan = useCallback(() => {
    isPlayingRef.current = false;
    cancelAnimationFrame(animFrameRef.current);
    setIsPlaying(false);
  }, []);

  const startScan = useCallback(() => {
    isPlayingRef.current = true;
    lastTimeRef.current = performance.now();

    const step = (timestamp: number) => {
      if (!isPlayingRef.current) return;

      const delta = Math.min((timestamp - lastTimeRef.current) / 1000, 0.1);
      lastTimeRef.current = timestamp;

      const { left: imgLeft, right: imgRight } = imgBoundsRef.current;
      const imgWidth = imgRight - imgLeft;

      // scanRate: crosses the full image width in 30/speed seconds
      const scanRate = (speedRef.current / 30) * imgWidth;
      const prevX = playheadXRef.current;
      let newX = prevX + delta * scanRate;

      // Wrap at image right edge, restart at image left edge
      const wrapped = newX >= imgRight;
      if (wrapped) newX = imgLeft + (newX - imgLeft) % imgWidth;

      const blocks = pixelBlocksRef.current;
      if (workletNodeRef.current && blocks.length > 0) {
        for (const block of blocks) {
          if (!wrapped) {
            if (block.x_norm >= prevX && block.x_norm < newX) fireEvent(block);
          } else {
            if (block.x_norm >= prevX || block.x_norm < newX) fireEvent(block);
          }
        }
      }

      playheadXRef.current = newX;
      setPlayheadX(newX);
      animFrameRef.current = requestAnimationFrame(step);
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [fireEvent]);

  const togglePlay = useCallback(async () => {
    if (pixelBlocksRef.current.length === 0) {
      setStatus("Load an image first");
      return;
    }

    const ok = await initAudio();
    if (!ok) return;

    if (isPlayingRef.current) {
      stopScan();
      setStatus(`Paused — ${blockCount} blocks loaded`);
    } else {
      // Wait one audio-pipeline flush before starting the visual scan so the
      // first events land on a warm pipeline and visual + audio stay in sync.
      await new Promise(r => setTimeout(r, 80));
      startScan();
      setIsPlaying(true);
      setStatus("Scanning…");
    }
  }, [initAudio, startScan, stopScan, blockCount]);

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) return;

    // Pre-warm AudioContext while the image decodes — the file-picker tap is a
    // user gesture so iOS/Chrome will allow AudioContext creation here.
    // By the time the user taps Play the pipeline is already live.
    initAudio().catch(() => {});

    // Revoke previous URL
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);

    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setImageSrc(url);
    setStatus("Loading image…");

    // Stop any current scan
    stopScan();
    playheadXRef.current = 0;
    setPlayheadX(0);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, img.width, img.height);
      const rawBlocks = extractBlocks(imageData);

      // Remap each block's x_norm from image-space (0→1 of img.width) to
      // screen-space (0→1 of container width), accounting for objectFit:contain
      // letterboxing. Without this, blocks fire while the scan line is visually
      // over the black margins rather than over the image.
      const container = imageAreaRef.current;
      let imgLeft = 0, imgWidthFrac = 1;
      if (container) {
        const cW = container.offsetWidth;
        const cH = container.offsetHeight;
        if (cW > 0 && cH > 0) {
          const scale = Math.min(cW / img.width, cH / img.height);
          const rW = img.width * scale;
          const offX = (cW - rW) / 2;
          imgLeft = offX / cW;
          imgWidthFrac = rW / cW;
        }
      }

      const blocks = rawBlocks.map(b => ({
        ...b,
        x_norm: imgLeft + b.x_norm * imgWidthFrac,
      }));

      // Store image screen-space bounds so the scan line stays inside the image
      imgBoundsRef.current = { left: imgLeft, right: imgLeft + imgWidthFrac };
      // Start the playhead at the image's left edge
      playheadXRef.current = imgLeft;
      setPlayheadX(imgLeft);

      pixelBlocksRef.current = blocks;
      setBlockCount(blocks.length);
      setStatus(`${blocks.length} blocks ready — tap Play`);
    };
    img.onerror = () => setStatus("Could not load image");
    img.src = url;
  }, [stopScan]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = "";
  }, [handleFile]);

  const sweepSeconds = speed > 0 ? (30 / speed).toFixed(1) : "∞";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#000",
        display: "flex",
        flexDirection: "column",
        fontFamily: "Inter, sans-serif",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 16px",
          background: "#0a0a0a",
          borderBottom: "1px solid #1a1a1a",
          flexShrink: 0,
        }}
      >
        <Link href="/">
          <button
            data-testid="button-back-home"
            style={{
              background: "none",
              border: "1px solid #333",
              borderRadius: 6,
              color: "#888",
              padding: "4px 10px",
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            ← Home
          </button>
        </Link>
        <div style={{ color: "#9f7aea", fontWeight: 700, fontSize: 15, letterSpacing: "0.05em" }}>
          PROTO-NOISE
        </div>
        <div style={{ color: "#444", fontSize: 12, marginLeft: "auto" }}>
          {status}
        </div>
      </div>

      {/* Image area with playhead */}
      <div ref={imageAreaRef} style={{ flex: 1, position: "relative", overflow: "hidden", background: "#050505" }}>
        {imageSrc ? (
          <>
            <img
              src={imageSrc}
              alt="Loaded"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                display: "block",
                opacity: isPlaying ? 0.75 : 0.9,
                transition: "opacity 0.3s",
              }}
            />
            {/* Playhead line */}
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: `${playheadX * 100}%`,
                width: 2,
                background: isPlaying
                  ? "rgba(159, 122, 234, 0.9)"
                  : "rgba(159, 122, 234, 0.4)",
                boxShadow: isPlaying ? "0 0 8px rgba(159, 122, 234, 0.6)" : "none",
                transition: "box-shadow 0.3s",
                pointerEvents: "none",
              }}
            />
          </>
        ) : (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 16,
              color: "#2a2a2a",
            }}
          >
            <div style={{ fontSize: 48, opacity: 0.3 }}>◈</div>
            <div style={{ fontSize: 14, color: "#444" }}>Pick an image to begin</div>
          </div>
        )}
      </div>

      {/* Control strip */}
      <div
        style={{
          background: "#0d0d0d",
          borderTop: "1px solid #1a1a1a",
          padding: "14px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
          flexShrink: 0,
        }}
      >
        {/* Hidden file input — opens camera roll on iOS */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={handleFileInput}
          data-testid="input-image-file"
        />

        {/* Pick Image button */}
        <button
          data-testid="button-pick-image"
          onClick={() => fileInputRef.current?.click()}
          style={{
            background: "#1a1a2e",
            border: "1px solid #4a3080",
            borderRadius: 8,
            color: "#9f7aea",
            padding: "10px 18px",
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          Pick Image
        </button>

        {/* Play / Pause */}
        <button
          data-testid="button-play-pause"
          onClick={togglePlay}
          disabled={blockCount === 0}
          style={{
            background: isPlaying ? "#2d1f4a" : "#1a0d30",
            border: `1px solid ${isPlaying ? "#9f7aea" : "#4a3080"}`,
            borderRadius: 8,
            color: blockCount === 0 ? "#444" : "#c4a6ff",
            padding: "10px 22px",
            fontSize: 13,
            fontWeight: 700,
            cursor: blockCount === 0 ? "not-allowed" : "pointer",
            whiteSpace: "nowrap",
            letterSpacing: "0.05em",
          }}
        >
          {isPlaying ? "⏸ Pause" : "▶ Play"}
        </button>

        {/* Speed control */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 160 }}>
          <span style={{ color: "#555", fontSize: 11, whiteSpace: "nowrap" }}>Speed</span>
          <input
            data-testid="input-speed"
            type="range"
            min={1}
            max={60}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            style={{ flex: 1, accentColor: "#9f7aea", cursor: "pointer" }}
          />
          <span
            style={{
              color: "#9f7aea",
              fontSize: 11,
              fontFamily: "Roboto Mono, monospace",
              whiteSpace: "nowrap",
              minWidth: 52,
              textAlign: "right",
            }}
          >
            {sweepSeconds}s
          </span>
        </div>

        {/* Block count indicator */}
        {blockCount > 0 && (
          <div
            style={{
              color: "#444",
              fontSize: 11,
              fontFamily: "Roboto Mono, monospace",
              whiteSpace: "nowrap",
            }}
          >
            {blockCount} blk
          </div>
        )}

        {/* Audio ready indicator */}
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: audioReady ? "#22c55e" : "#333",
            flexShrink: 0,
          }}
          title={audioReady ? "Audio ready" : "Audio not started"}
        />
      </div>
    </div>
  );
}
