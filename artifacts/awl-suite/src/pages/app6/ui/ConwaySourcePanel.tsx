import { useEffect, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';

interface Props {
  onClose: () => void;
}

export function ConwaySourcePanel({ onClose }: Props) {
  const [packet, setPacket] = useState('');
  const [loadError, setLoadError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  useEffect(() => {
    let active = true;
    import('../conwaySourcePacket')
      .then(({ buildConwaySourcePacket }) => {
        if (active) setPacket(buildConwaySourcePacket());
      })
      .catch(() => {
        if (active) setLoadError('The source packet could not be assembled.');
      });
    return () => { active = false; };
  }, []);

  async function copyPacket() {
    if (!packet) return;
    try {
      await navigator.clipboard.writeText(packet);
      setCopyStatus('Copied. Paste it into Gemini when you are ready.');
    } catch {
      setCopyStatus('Clipboard access is unavailable. Select the text below and copy it.');
    }
  }

  function downloadPacket() {
    if (!packet) return;
    const blob = new Blob([packet], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'conway-way-gemini-source.md';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCopyStatus('Source packet downloaded.');
  }

  return (
    <section role="dialog" aria-label="Conway Way source for Gemini" data-testid="panel-conway-source"
      className="absolute right-0 mt-1 w-[min(720px,96vw)] p-3 rounded-md text-xs grid gap-2"
      onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
      style={{ background: '#231f1b', color: '#f6e7c8', border: '1px solid #e8b04a', maxHeight: '82dvh', overflowY: 'auto' }}>
      <div className="flex justify-between items-center gap-2">
        <div>
          <b className="text-sm">Conway Way source for Gemini</b>
          <p className="text-[10px] text-[#c9bca6]">Copy or download selected source and a short explanation. Nothing is sent automatically.</p>
        </div>
        <button type="button" className="h-8 w-8 rounded inline-flex items-center justify-center"
          onClick={onClose} aria-label="Close source panel" data-testid="button-close-source">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="h-8 px-2 rounded border border-[#7a664c] bg-[#3a332b] hover:bg-[#4b4136] inline-flex items-center gap-1"
          onClick={copyPacket} disabled={!packet} data-testid="button-copy-conway-source">
          {copyStatus.startsWith('Copied') ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          Copy for Gemini
        </button>
        <button type="button" className="h-8 px-2 rounded border border-[#7a664c] bg-[#3a332b] hover:bg-[#4b4136] inline-flex items-center gap-1"
          onClick={downloadPacket} disabled={!packet} data-testid="button-download-conway-source">
          <Download className="w-3.5 h-3.5" />Download source packet
        </button>
        {copyStatus && <span role="status" aria-live="polite" className="self-center text-[10px]">{copyStatus}</span>}
        {loadError && <span role="alert" className="text-red-300">{loadError}</span>}
      </div>
      <textarea
        value={packet || (loadError ? '' : 'Assembling the selected Conway Way source files…')}
        readOnly
        onFocus={event => event.currentTarget.select()}
        aria-label="Gemini source packet text"
        data-testid="textarea-conway-source"
        className="w-full min-h-48 rounded border border-[#5a4a36] bg-[#151311] text-[#f6e7c8] p-2 font-mono text-[10px] leading-relaxed"
        style={{ height: 'min(42dvh, 380px)', resize: 'vertical' }}
      />
    </section>
  );
}
