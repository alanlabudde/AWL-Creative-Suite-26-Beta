import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';

interface SourceDumpPart {
  name: string;
  bytes: number;
  sha256: string;
  files: string[];
}

interface SourceDumpFile {
  path: string;
  bytes: number;
  sha256: string;
  parts: number[];
}

interface SourceDumpManifest {
  targetPartBytes: number;
  totalSourceFiles: number;
  totalSourceBytes: number;
  brief: {
    name: string;
    bytes: number;
    sha256: string;
  };
  missingParts: {
    name: string;
    bytes: number;
    sha256: string;
  };
  parts: SourceDumpPart[];
  files: SourceDumpFile[];
}

interface Props {
  onClose: () => void;
}

const sourceDumpBase = `${import.meta.env.BASE_URL}ltcc-full-source-dump/`;

function formatBytes(bytes: number) {
  return `${(bytes / 1024).toFixed(0)} KB`;
}

export function LtccSourcePanel({ onClose }: Props) {
  const [manifest, setManifest] = useState<SourceDumpManifest | null>(null);
  const [selectedPart, setSelectedPart] = useState<number | null>(-1);
  const [partText, setPartText] = useState('');
  const [loadError, setLoadError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${sourceDumpBase}manifest.json`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`Source manifest request failed (${response.status}).`);
        return response.json() as Promise<SourceDumpManifest>;
      })
      .then(nextManifest => {
        setManifest(nextManifest);
        setSelectedPart(-1);
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setLoadError(error instanceof Error ? error.message : 'The complete source list could not be loaded.');
      });
    return () => controller.abort();
  }, []);

  const currentPart = selectedPart !== null && selectedPart >= 0
    ? manifest?.parts[selectedPart] ?? null
    : null;
  const currentResource = selectedPart === null
    ? manifest?.brief ?? null
    : selectedPart === -1
      ? manifest?.missingParts ?? null
      : currentPart;

  useEffect(() => {
    if (!currentResource) return;
    const controller = new AbortController();
    setPartText('');
    setCopyStatus('');
    fetch(`${sourceDumpBase}${currentResource.name}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`Source part request failed (${response.status}).`);
        return response.text();
      })
      .then(setPartText)
      .catch(error => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setLoadError(error instanceof Error ? error.message : 'The selected source part could not be loaded.');
      });
    return () => controller.abort();
  }, [currentResource?.name]);

  async function copyPart() {
    if (!partText) return;
    try {
      await navigator.clipboard.writeText(partText);
      setCopyStatus(selectedPart === null
        ? 'Copied Gemini brief.'
        : selectedPart === -1
          ? 'Copied missing source files.'
          : `Copied part ${selectedPart + 1}.`);
    } catch {
      setCopyStatus('Clipboard access is unavailable. Select the displayed source and copy it.');
    }
  }

  function downloadPart() {
    if (!partText || !currentResource) return;
    const blob = new Blob([partText], { type: selectedPart === null ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = currentResource.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCopyStatus(selectedPart === null
      ? 'Downloaded Gemini brief.'
      : selectedPart === -1
        ? 'Downloaded missing source files.'
        : `Downloaded part ${selectedPart + 1}.`);
  }

  return (
    <section role="dialog" aria-label="Shit Box LTCC source handoff" data-testid="panel-ltcc-source"
      className="absolute right-0 mt-1 w-[min(720px,96vw)] p-3 rounded-md text-xs grid gap-2"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
      style={{ background: '#231f1b', color: '#f6e7c8', border: '1px solid #e8b04a', maxHeight: '82dvh', overflowY: 'auto' }}>
      <div className="flex justify-between items-center gap-2">
        <div>
          <b className="text-sm">Shit Box LTCC</b>
          <p className="text-[10px] text-[#c9bca6]">
            Gemini brief and complete Chaotic Pendulums and Conway source parts.
          </p>
        </div>
        <button type="button" className="h-8 w-8 rounded inline-flex items-center justify-center"
          onClick={onClose} aria-label="Close LTCC source panel" data-testid="button-close-ltcc-source">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="flex items-center gap-2">
          <span>View</span>
          <select
            value={selectedPart === null ? 'brief' : selectedPart === -1 ? 'missing-parts' : String(selectedPart)}
            onChange={event => {
              const value = event.currentTarget.value;
              setSelectedPart(value === 'brief' ? null : value === 'missing-parts' ? -1 : Number(value));
            }}
            disabled={!manifest}
            aria-label="Select the Gemini brief or a source part"
            data-testid="select-ltcc-source-part"
            className="h-8 max-w-[min(70vw,380px)] rounded border border-[#7a664c] bg-[#151311] px-2 text-[#f6e7c8]">
            {manifest?.brief && (
              <option value="brief">Gemini brief · {formatBytes(manifest.brief.bytes)}</option>
            )}
            {manifest?.missingParts && (
              <option value="missing-parts">Missing source files · {formatBytes(manifest.missingParts.bytes)}</option>
            )}
            {(manifest?.parts ?? []).map((part, index) => (
              <option key={part.name} value={index}>
                Part {index + 1} of {manifest?.parts.length} · {formatBytes(part.bytes)} · {part.files.length} files
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="h-8 px-2 rounded border border-[#7a664c] bg-[#3a332b] hover:bg-[#4b4136] inline-flex items-center gap-1"
          onClick={copyPart} disabled={!partText} data-testid="button-copy-ltcc-source">
          {copyStatus.startsWith('Copied') ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {selectedPart === null ? 'Copy brief' : selectedPart === -1 ? 'Copy missing source files' : 'Copy this part'}
        </button>
        <button type="button" className="h-8 px-2 rounded border border-[#7a664c] bg-[#3a332b] hover:bg-[#4b4136] inline-flex items-center gap-1"
          onClick={downloadPart} disabled={!partText} data-testid="button-download-ltcc-source">
          <Download className="w-3.5 h-3.5" />{selectedPart === null ? 'Download brief' : selectedPart === -1 ? 'Download missing source files' : 'Download this part'}
        </button>
        {copyStatus && <span role="status" aria-live="polite" className="self-center text-[10px]">{copyStatus}</span>}
        {loadError && <span role="alert" className="text-red-300">{loadError}</span>}
      </div>
      {manifest && selectedPart !== null && selectedPart >= 0 && (
        <details className="rounded border border-[#5a4a36] bg-[#151311] p-2">
          <summary className="cursor-pointer">
            Alphabetical file list · {manifest.totalSourceFiles} files · {formatBytes(manifest.totalSourceBytes)} source
          </summary>
          <ol className="mt-2 max-h-36 overflow-y-auto list-decimal pl-5 font-mono text-[10px]">
            {manifest.files.map(file => (
              <li key={file.path} className="break-all">
                {file.path} <span className="text-[#a99a83]">({formatBytes(file.bytes)}, part{file.parts.length === 1 ? '' : 's'} {file.parts.join(', ')})</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      <textarea
        value={partText || (loadError ? '' : selectedPart === null ? 'Loading Gemini brief…' : selectedPart === -1 ? 'Loading missing source files…' : 'Loading complete source part…')}
        readOnly
        onFocus={event => event.currentTarget.select()}
        aria-label={selectedPart === null ? 'Gemini debugging brief' : selectedPart === -1 ? 'Missing source files for Gemini' : 'Complete source part'}
        data-testid="textarea-ltcc-source"
        className="w-full min-h-48 rounded border border-[#5a4a36] bg-[#151311] text-[#f6e7c8] p-2 font-mono text-[10px] leading-relaxed"
        style={{ height: 'min(42dvh, 380px)', resize: 'vertical' }}
      />
    </section>
  );
}
