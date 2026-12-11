import { useEffect, useRef, useState } from "react";
import "./source-downloads.css";

interface SourcePacket {
  name: string;
  title: string;
  bytes: number;
}

interface SourceManifest {
  generatedAt: string;
  packets: SourcePacket[];
}

/** Deliberate source snapshots, not a live export of arbitrary workspace files. */
export default function SourceDownloads() {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<SourceManifest | null>(null);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("");
  const base = `${import.meta.env.BASE_URL}source-packets/`;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      setError("");
      try {
        const response = await fetch(`${base}manifest.json`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("The source snapshot is unavailable.");
        const next: SourceManifest = await response.json();
        const entries = await Promise.all(next.packets.map(async packet => {
          const result = await fetch(`${base}${packet.name}`, { cache: "no-store", signal: controller.signal });
          if (!result.ok) throw new Error(`Could not load ${packet.title}.`);
          return [packet.name, new File([await result.blob()], packet.name, { type: "text/plain" })] as const;
        }));
        if (!controller.signal.aborted) {
          setManifest(next);
          setFiles(Object.fromEntries(entries));
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load the source files.");
      }
    }
    void load();
    return () => controller.abort();
  }, [open, attempt, base]);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && detailsRef.current) {
        detailsRef.current.open = false;
        detailsRef.current.querySelector("summary")?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  const save = async (packet: SourcePacket) => {
    const file = files[packet.name];
    if (!file) return;
    setStatus("");
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: packet.title });
        setStatus("Share sheet closed.");
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = packet.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setStatus("Download requested. Check your browser’s downloads.");
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setStatus("Could not open Save / Share. Try the direct download link below.");
    }
  };

  return (
    <details className="fw-source-downloads" ref={detailsRef} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Source</summary>
      {open && (
        <section className="fw-source-panel" aria-label="Flying World source downloads">
          <strong>Flying World → Gemini</strong>
          <p>Three source packets plus the separate Sun moon and rain brief. Each names its companion files.</p>
          {manifest && <small>Snapshot: {new Date(manifest.generatedAt).toLocaleString()}. Not a live export.</small>}
          {error ? (
            <p role="alert">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>
          ) : !manifest ? <p role="status">Preparing download buttons…</p> : manifest.packets.map(packet => (
            <div className="fw-source-file" key={packet.name}>
              <span>{packet.title} <small>({(packet.bytes / 1_000_000).toFixed(2)} MB)</small></span>
              <button type="button" disabled={!files[packet.name]} onClick={() => void save(packet)}>Save / Share</button>
              <a href={`${base}${packet.name}`} download={packet.name}>Direct download</a>
            </div>
          ))}
          <p>On iPad, tap <b>Save / Share</b>, then <b>Save to Files</b>. Repeat for the files you need; attach them together in Gemini.</p>
          <p className="fw-source-status" role="status">{status}</p>
          <button type="button" onClick={() => { if (detailsRef.current) detailsRef.current.open = false; }}>Close</button>
        </section>
      )}
    </details>
  );
}
