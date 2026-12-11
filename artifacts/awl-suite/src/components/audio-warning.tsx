import { useState, useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";

interface AudioWarningProps {
  isVisible: boolean;
  onDismiss: () => void;
}

export function AudioWarning({ isVisible, onDismiss }: AudioWarningProps) {
  const [isAnimating, setIsAnimating] = useState(true);

  useEffect(() => {
    if (!isVisible) {
      setIsAnimating(false);
      return;
    }

    setIsAnimating(true);
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div 
      className={`fixed inset-0 flex items-center justify-center z-[60] pointer-events-none transition-opacity duration-300 ${
        isAnimating ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={onDismiss}
    >
      <div 
        className="pointer-events-auto relative bg-yellow-600 text-yellow-50 rounded-lg p-8 max-w-md shadow-2xl border-2 border-yellow-500"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onDismiss}
          className="absolute top-2 right-2 p-1 hover:bg-yellow-700 rounded transition-colors"
          data-testid="button-close-audio-warning"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4">
          <AlertTriangle className="w-8 h-8 flex-shrink-0 mt-1" />
          <div className="text-center">
            <h2 className="text-xl font-bold mb-3">Work In Progress</h2>
            <p className="text-base font-semibold mb-4">
              Sound generation currently causing processor heat issues
            </p>
            <p className="text-sm mb-4 opacity-90">
              Keep an eye on the thermal indicator. Disable audio if your device gets too warm.
            </p>
            <button
              onClick={onDismiss}
              className="px-6 py-2 bg-yellow-50 text-yellow-700 rounded font-semibold hover:bg-yellow-100 transition-colors"
              data-testid="button-acknowledge-audio-warning"
            >
              I understand
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
