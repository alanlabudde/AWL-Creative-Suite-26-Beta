import { useEffect, useState } from "react";
import { FileCode2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface SourcePacket {
  name: string;
  title: string;
  bytes: number;
  sha256: string;
}

interface SourceManifest {
  packets: SourcePacket[];
}

const expectedNames = new Set([
  "AWLCS-architecture-map.txt",
  "ZZFXMOD26-and-SAMMY-source.txt",
]);

const base = `${import.meta.env.BASE_URL}zzfxmod26-source-packets/`;
const buttonStyle = "min-h-10 rounded-md border border-[#c9c7bc] bg-transparent px-3 py-2 text-xs font-bold text-[#292d27] hover:bg-[#e6e4d9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#687b39] disabled:opacity-50";

export default function SourceDownloads() {
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<SourceManifest | null>(null);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setManifest(null);
    setFiles({});
    setError("");
    setStatus("");

    async function loadPackets() {
      try {
        const response = await fetch(`${base}manifest.json`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
          throw new Error("The Gemini source files are not available yet.");
        }
        const next: SourceManifest = await response.json();
        if (!Array.isArray(next.packets) || next.packets.length !== 2
          || new Set(next.packets.map((packet) => packet.name)).size !== 2
          || !next.packets.every((packet) => expectedNames.has(packet.name)
            && typeof packet.title === "string"
            && Number.isSafeInteger(packet.bytes)
            && packet.bytes > 0
            && /^[a-f0-9]{64}$/i.test(packet.sha256))) {
          throw new Error("The Gemini source file list is invalid.");
        }
        const entries = await Promise.all(next.packets.map(async (packet) => {
          const fileResponse = await fetch(`${base}${packet.name}`, {
            cache: "no-store",
            signal: controller.signal,
          });
          if (!fileResponse.ok || fileResponse.headers.get("content-type")?.includes("text/html")) {
            throw new Error(`Could not load ${packet.title}.`);
          }
          const blob = await fileResponse.blob();
          if (blob.size !== packet.bytes) throw new Error(`${packet.title} appears incomplete.`);
          const file = new File([blob], packet.name, { type: "text/plain;charset=utf-8" });
          return [packet.name, file] as const;
        }));
        if (!controller.signal.aborted) {
          setManifest(next);
          setFiles(Object.fromEntries(entries));
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not prepare the source files.");
        }
      }
    }

    void loadPackets();
    return () => controller.abort();
  }, [open, attempt]);

  const save = async (packet: SourcePacket) => {
    const file = files[packet.name];
    if (!file) return;
    setStatus("");
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: packet.title });
        setStatus("Share sheet closed. Check Files or Downloads.");
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = packet.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setStatus("Download requested. Check your browser’s Downloads.");
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setStatus("Save / Share did not open. Use the direct download link below.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="button-quiet zzfx-source-trigger"
          aria-label="Download the AWLCS architecture map and ZZFXMOD26 plus SAMMY source files"
          data-testid="button-zzfxmod-source"
        >
          <FileCode2 size={15} aria-hidden="true" />
          <span>Source for Gemini</span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto rounded-xl border-[#d6d2c5] bg-[#f8f6ef] text-[#292d27]">
        <DialogHeader>
          <DialogTitle>AWLCS source files for Gemini</DialogTitle>
          <DialogDescription className="text-[#5e6458]">
            Two separate plain-text downloads: the suite map, then the ZZFXMOD26 and SAMMY source.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <div role="alert" className="space-y-2">
            <p>{error}</p>
            <button type="button" className={buttonStyle} onClick={() => setAttempt((value) => value + 1)}>
              Retry loading files
            </button>
          </div>
        ) : !manifest ? (
          <p role="status">Preparing the two download files…</p>
        ) : (
          <>
            <ol className="space-y-3">
              {manifest.packets.map((packet) => (
                <li key={packet.name} className="rounded-lg border border-[#d6d2c5] bg-white/70 p-3">
                  <h3 className="font-semibold">{packet.title}</h3>
                  <p className="mt-1 text-xs text-[#62675d]">
                    {Math.ceil(packet.bytes / 1024).toLocaleString()} KB · plain text
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      className={buttonStyle}
                      disabled={!files[packet.name]}
                      data-testid={`button-save-source-${packet.name}`}
                      onClick={() => void save(packet)}
                    >
                      Save to Files / Share
                    </button>
                    <a
                      className="py-2 text-sm text-[#536a2e] underline"
                      href={`${base}${packet.name}`}
                      download={packet.name}
                      data-testid={`link-download-source-${packet.name}`}
                    >
                      Direct download
                    </a>
                  </div>
                </li>
              ))}
            </ol>
            <p className="text-sm">
              On iPad, tap <b>Save to Files / Share</b>, then choose <b>Save to Files</b>. Attach both text files in Gemini.
              The small double-square icon elsewhere copies a path, not file contents.
            </p>
          </>
        )}
        <p role="status" aria-live="polite" className="text-sm text-[#596150]" data-testid="status-zzfx-source">
          {status}
        </p>
      </DialogContent>
    </Dialog>
  );
}
