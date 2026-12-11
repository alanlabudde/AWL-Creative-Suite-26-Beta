import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';

interface Packet { name: string; title: string; bytes: number }
interface Manifest { generatedAt: string; packets: Packet[] }
const names = new Set([
  'Graham-Bell-Geometry-and-Conway.txt',
  'Graham-Bell-Rendering-and-Coloring.txt',
  'Graham-Bell-Brief-and-Reproduction.txt',
]);
const buttonStyle = 'rounded-md border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700';

/** Downloads explicit public code snapshots, never arbitrary workspace files or user saves. */
export default function SourceDownloads() {
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [attempt, setAttempt] = useState(0);
  const base = `${import.meta.env.BASE_URL}graham-bell-source-packets/`;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setManifest(null); setFiles({}); setError(''); setStatus('');
    async function load() {
      try {
        const response = await fetch(`${base}manifest.json`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('The source snapshot is unavailable.');
        const next: Manifest = await response.json();
        if (!Array.isArray(next.packets) || next.packets.length !== 3
          || new Set(next.packets.map(packet => packet.name)).size !== 3
          || !Number.isFinite(Date.parse(next.generatedAt))
          || !next.packets.every(packet => names.has(packet.name) && typeof packet.title === 'string'
            && Number.isSafeInteger(packet.bytes) && packet.bytes > 0)) {
          throw new Error('The source snapshot manifest is invalid.');
        }
        const entries = await Promise.all(next.packets.map(async packet => {
          const result = await fetch(`${base}${packet.name}`, { cache: 'no-store', signal: controller.signal });
          if (!result.ok || result.headers.get('content-type')?.includes('text/html')) {
            throw new Error(`Could not load ${packet.title}.`);
          }
          const blob = await result.blob();
          if (blob.size !== packet.bytes) throw new Error(`The snapshot for ${packet.title} is incomplete.`);
          return [packet.name, new File([blob], packet.name, { type: 'text/plain' })] as const;
        }));
        if (!controller.signal.aborted) {
          setManifest(next); setFiles(Object.fromEntries(entries));
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'Could not load the source packets.');
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [open, attempt, base]);

  const save = async (packet: Packet) => {
    const file = files[packet.name];
    if (!file) return;
    setStatus('');
    try {
      // Files are prepared in advance so iPad's share call retains the tap gesture.
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: packet.title });
        setStatus('Share sheet closed.');
      } else {
        const url = URL.createObjectURL(file), link = document.createElement('a');
        link.href = url; link.download = packet.name;
        document.body.appendChild(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setStatus('Download requested. Check your browser’s downloads.');
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setStatus('Save / Share could not open. Use the direct download link instead.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="surface-editor-home min-h-10 rounded-md border border-white/25 px-2.5 py-1.5" aria-label="Graham Bell source packets">
          <Download size={15} aria-hidden="true" /> Source
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto rounded-xl bg-[#e7efe9] text-slate-900">
        <DialogHeader>
          <DialogTitle>Graham Bell → Gemini</DialogTitle>
          <DialogDescription className="text-slate-700">
            Three related text packets: geometry, rendering, and the diagnosis plus shared Conway-to-lattice brief.
            These are source snapshots—not user saves or a standalone app.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <div role="alert">
            <p>{error}</p>
            <button type="button" className={buttonStyle} onClick={() => setAttempt(value => value + 1)}>Retry</button>
          </div>
        ) : !manifest ? <p role="status">Preparing download buttons…</p> : (
          <>
            <p className="text-xs text-slate-600">Snapshot: {new Date(manifest.generatedAt).toLocaleString()}.
              {' '}Regenerated when the app starts or builds.</p>
            <ol className="space-y-3">
              {manifest.packets.map(packet => (
                <li key={packet.name} className="rounded-lg border border-slate-300 bg-white/60 p-3">
                  <h3 className="font-semibold">{packet.title}
                    {' '}<span className="text-sm font-normal text-slate-600">({Math.ceil(packet.bytes / 1024).toLocaleString()} KB)</span>
                  </h3>
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    <button type="button" className={buttonStyle} disabled={!files[packet.name]} onClick={() => void save(packet)}>Save / Share</button>
                    <a className="py-2 text-sm text-teal-800 underline" href={`${base}${packet.name}`} download={packet.name}>Direct download</a>
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
        <p className="text-sm">Start with <b>Brief and reproduction</b>. On iPad, tap <b>Save / Share</b>,
          then <b>Save to Files</b>. Attach all three packets together in Gemini.</p>
        <p className="text-sm text-slate-700">Includes the polygon-topology repair, its diagnosis and regression checks. Downloading source never changes your objects.</p>
        <p role="status" aria-live="polite" className="text-sm">{status}</p>
      </DialogContent>
    </Dialog>
  );
}
