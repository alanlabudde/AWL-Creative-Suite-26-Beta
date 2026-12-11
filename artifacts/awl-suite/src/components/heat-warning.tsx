import { useState, useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";

interface HeatWarningProps {
  isVisible: boolean;
  onDismiss: () => void;
}

export function HeatWarning({ isVisible, onDismiss }: HeatWarningProps) {
  const [isFlashing, setIsFlashing] = useState(true);

  useEffect(() => {
    if (!isVisible) {
      setIsFlashing(false);
      return;
    }

    setIsFlashing(true);
    const interval = setInterval(() => {
      setIsFlashing(prev => !prev);
    }, 500); // Flash every 500ms

    return () => clearInterval(interval);
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div 
      className={`fixed inset-0 flex items-center justify-center z-[60] pointer-events-none transition-opacity duration-300 ${
        isFlashing ? 'opacity-100' : 'opacity-30'
      }`}
      onClick={onDismiss}
    >
      <div 
        className="pointer-events-auto relative bg-destructive text-destructive-foreground rounded-lg p-8 max-w-md shadow-2xl border-2 border-destructive/50 animate-pulse"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onDismiss}
          className="absolute top-2 right-2 p-1 hover:bg-destructive/80 rounded transition-colors"
          data-testid="button-close-warning"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4">
          <AlertTriangle className="w-8 h-8 flex-shrink-0 mt-1" />
          <div className="text-center">
            <h2 className="text-2xl font-bold mb-2">⚠️ Monitor Your Processor Heat!</h2>
            <p className="text-lg italic">Bob Dylan?</p>
            <p className="text-sm mt-3 opacity-90">
              This pattern is intensive. Watch the thermal indicator in the bottom right.
            </p>
            <button
              onClick={onDismiss}
              className="mt-4 px-6 py-2 bg-destructive-foreground text-destructive rounded font-semibold hover:bg-destructive-foreground/90 transition-colors"
              data-testid="button-acknowledge-warning"
            >
              I understand
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
