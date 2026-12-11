interface DelaywareLockoutProps {
  isLocked: boolean;
  onUnlockSession: () => void;
}

export function DelaywareLockout({ isLocked, onUnlockSession }: DelaywareLockoutProps) {
  if (!isLocked) return null;

  return (
    <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 p-6 bg-slate-800 border-2 border-red-500 rounded-lg max-w-sm">
        <div className="text-4xl font-bold text-red-500">⏱️</div>
        <h2 className="text-2xl font-bold text-white text-center">Time's Up!</h2>
        <a href="https://ko-fi.com/W0A527B8IT" target="_blank" rel="noopener noreferrer"
          onClick={onUnlockSession} data-testid="link-kofi-unlock-session"
          className="rounded bg-amber-600 px-4 py-3 text-center font-semibold text-white">
          Buy me a coffee · unlock unlimited time this session
        </a>
        <p className="text-slate-300 text-center">
          Enjoy another 15 minutes by clicking:
        </p>
        <ul className="text-slate-300 text-sm space-y-1 text-center">
          <li>💖 <span className="font-semibold">Tip</span> - Support the creator</li>
          <li>📢 <span className="font-semibold">Ads & Advice</span> - Check out recommendations</li>
          <li>🔓 <span className="font-semibold">Future Pro</span> - Unlock upcoming features</li>
        </ul>
        <p className="text-slate-400 text-xs text-center italic">
          (Or wait 15 minutes for automatic unlock)
        </p>
      </div>
    </div>
  );
}
