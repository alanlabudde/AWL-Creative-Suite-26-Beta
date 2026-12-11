import { AlertTriangle, X } from "lucide-react";

interface PerformanceWarningProps {
  isVisible: boolean;
  fps: number;
  onDismiss: () => void;
}

export function PerformanceWarning({ isVisible, fps, onDismiss }: PerformanceWarningProps) {
  if (!isVisible) return null;

  return (
    <div 
      className="fixed bottom-6 right-6 z-[50] pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bg-destructive text-destructive-foreground rounded-lg p-4 max-w-sm shadow-2xl border border-destructive/50 animate-pulse">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-bold text-sm">Performance Warning</h3>
            <p className="text-xs mt-1 opacity-90">
              FPS is low ({Math.round(fps)}). Try:
            </p>
            <ul className="text-xs mt-2 opacity-90 space-y-1">
              <li>• Lower density</li>
              <li>• Disable animation</li>
              <li>• Reduce effects</li>
            </ul>
          </div>
          <button
            onClick={onDismiss}
            className="p-1 hover:bg-destructive/80 rounded transition-colors flex-shrink-0"
            data-testid="button-close-performance-warning"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
