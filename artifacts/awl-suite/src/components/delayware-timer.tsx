import { useEffect, useState } from 'react';
import { Clock, Heart } from 'lucide-react';

interface DelaywareTimerProps {
  timeRemaining: number;
  isLocked: boolean;
  lockTimeRemaining: number;
}

const FREE_MESSAGES = [
  { line1: 'gratis',               line2: null },
  { line1: '∞',                    line2: '♥'  },
  { line1: '24/7',                  line2: 'we\'re here to serve you' },
];

export function DelaywareTimer({ isLocked, lockTimeRemaining }: DelaywareTimerProps) {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    if (isLocked) return;
    const id = setInterval(() => setMsgIdx(i => (i + 1) % FREE_MESSAGES.length), 3000);
    return () => clearInterval(id);
  }, [isLocked]);

  const formatLock = (ms: number) => {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  if (isLocked) {
    return (
      <div className="fixed top-16 right-4 z-50 flex items-center gap-3 bg-slate-800 border border-slate-700 rounded-lg px-6 py-4 md:px-8 md:py-6">
        <Clock className="w-6 h-6 md:w-8 md:h-8 text-red-500" />
        <div className="flex flex-col items-end">
          <span className="text-lg md:text-2xl font-mono font-bold text-red-500">
            {formatLock(lockTimeRemaining)}
          </span>
          <span className="text-sm md:text-base text-red-400">LOCKED</span>
        </div>
      </div>
    );
  }

  const msg = FREE_MESSAGES[msgIdx];

  return (
    <div className="fixed top-16 right-4 z-50 flex items-center gap-3 bg-slate-800 border border-slate-700 rounded-lg px-6 py-4 md:px-8 md:py-6">
      <Heart className="w-6 h-6 md:w-8 md:h-8 text-emerald-400" />
      <div className="flex flex-col items-end">
        <span className="text-lg md:text-2xl font-bold text-emerald-400 transition-all duration-500">
          {msg.line1}
        </span>
        {msg.line2 && (
          <span className="text-xs md:text-sm text-emerald-300 transition-all duration-500">
            {msg.line2}
          </span>
        )}
      </div>
    </div>
  );
}
