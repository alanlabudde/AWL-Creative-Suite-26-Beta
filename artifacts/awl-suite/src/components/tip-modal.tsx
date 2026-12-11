import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import tipImage from "@assets/image_1763848273103.png";

interface TipModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function TipModal({ isOpen, onClose }: TipModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={onClose}
      data-testid="modal-tip"
    >
      <div
        className="relative bg-card rounded-lg shadow-2xl max-w-md w-full mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-2 right-2 z-10 hover:bg-white/10 p-1 rounded"
          data-testid="button-close-tip-modal"
        >
          <X className="h-5 w-5 text-foreground" />
        </button>

        <img
          src={tipImage}
          alt="Thank you"
          className="w-full h-auto"
          data-testid="img-tip-image"
        />

        <div className="p-4 border-t border-card-border">
          <p className="text-sm text-foreground text-center mb-3">
            I know I know, it's a AI generated KLUDGE beware the audio, and the animation overheating your iPad Pro, which this was designed for... but thanks for the coffee!... ha ❤️ it's not easy, even with a little help.zzzz
          </p>
          <Button
            onClick={onClose}
            variant="default"
            className="w-full"
            data-testid="button-done-tip"
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
