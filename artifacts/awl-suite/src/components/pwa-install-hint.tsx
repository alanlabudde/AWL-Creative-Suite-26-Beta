import { X } from "lucide-react";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";

export function PWAInstallHint() {
  const [isVisible, setIsVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Check if running on iOS Safari
    const ua = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/chrome|firefox/.test(ua);
    const isStandalone = (window.navigator as any).standalone === true;

    // Show hint only on iOS Safari, not already installed
    if (isIOSDevice && isSafari && !isStandalone) {
      setIsIOS(true);
      // Show hint after a short delay
      const timer = setTimeout(() => {
        const dismissed = localStorage.getItem("pwa-hint-dismissed");
        if (!dismissed) {
          setIsVisible(true);
        }
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  if (!isVisible) return null;

  const dismiss = () => {
    setIsVisible(false);
    localStorage.setItem("pwa-hint-dismissed", Date.now().toString());
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 bg-slate-900 border border-slate-700 rounded-lg p-4 shadow-lg z-50 max-w-md">
      <div className="flex gap-3">
        <div className="flex-1">
          <p className="text-sm font-medium text-white mb-2">
            Install AWL Creative Suite
          </p>
          <p className="text-xs text-slate-300 mb-3">
            Tap the Share button below, then select "Add to Home Screen" to use as a standalone app that works offline.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                // Trigger share sheet hint
                if (navigator.share) {
                  navigator.share({
                    title: "AWL Creative Suite",
                    text: "Check out this awesome generative art app!"
                  }).catch(() => {
                    // User cancelled, just close
                  });
                }
              }}
              className="h-7 text-xs"
              data-testid="button-install-pwa"
            >
              Share
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={dismiss}
              className="h-7 text-xs"
              data-testid="button-dismiss-hint"
            >
              Later
            </Button>
          </div>
        </div>
        <button
          onClick={dismiss}
          className="text-slate-400 hover:text-slate-200 flex-shrink-0"
          data-testid="button-close-hint"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
