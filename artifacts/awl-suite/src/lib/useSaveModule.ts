import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useInsider } from "@/hooks/useInsider";
import { drawWatermark } from "./saveWithWatermark";

interface UseSaveModuleConfig {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  appName: string; // "Rain Tile Meditation", "Heat Advisory 12", etc.
  format: "png" | "jpeg";
  jpegQuality: number; // 0-1
  hiResView?: number; // Optional: 1, 2, 3, 4
  onResolutionChange?: (resolution: number) => Promise<void>;
  exportRegion?: "full" | "custom";
  customCrop?: { x: number; y: number; w: number; h: number };
}

interface UseSaveModuleReturn {
  handleSaveImage: () => Promise<void>;
  showResolutionDialog: boolean;
  confirmResolutionChange: () => void;
  cancelResolutionChange: () => void;
  pendingResolution: number | null;
  estimatedFileSize: string;
}

export function useSaveModule(config: UseSaveModuleConfig): UseSaveModuleReturn {
  const { toast } = useToast();
  const { isInsider } = useInsider();
  const [showResolutionDialog, setShowResolutionDialog] = useState(false);
  const [pendingResolution, setPendingResolution] = useState<number | null>(null);
  const savingRef = useRef(false);

  const estimateFileSize = (multiplier: number): string => {
    if (!config.canvasRef.current) return "Unknown";
    const baseSize = config.canvasRef.current.width * config.canvasRef.current.height * 4; // RGBA
    const multipliedSize = baseSize * multiplier * multiplier;
    const compressed = config.format === "jpeg" ? multipliedSize * 0.1 : multipliedSize * 0.5;
    const mb = compressed / (1024 * 1024);
    return `~${mb.toFixed(1)}MB`;
  };

  const estimatedFileSize = estimateFileSize(config.hiResView || 1);

  const confirmResolutionChange = async () => {
    if (!pendingResolution) return;

    try {
      savingRef.current = true;

      // Call the optional re-render callback
      if (config.onResolutionChange) {
        await config.onResolutionChange(pendingResolution);
        // Wait a bit for rendering to complete
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      await performSave(pendingResolution);
      setShowResolutionDialog(false);
      setPendingResolution(null);
    } catch (err) {
      console.error("Resolution change error:", err);
      toast({
        title: "Error",
        description: "Failed to save at this resolution",
        variant: "destructive",
      });
    } finally {
      savingRef.current = false;
    }
  };

  const cancelResolutionChange = () => {
    setShowResolutionDialog(false);
    setPendingResolution(null);
  };

  const performSave = async (multiplier: number = 1) => {
    const sourceCanvas = config.canvasRef.current;
    if (!sourceCanvas || savingRef.current) return;

    try {
      const mimeType = config.format === "png" ? "image/png" : "image/jpeg";
      const fileExt = config.format === "png" ? "png" : "jpg";
      const fileName = `${config.appName.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}.${fileExt}`;

      // For multiplier > 1, create upscaled canvas
      if (multiplier > 1) {
        const hiResCanvas = document.createElement("canvas");
        hiResCanvas.width = sourceCanvas.width * multiplier;
        hiResCanvas.height = sourceCanvas.height * multiplier;

        const hiResCtx = hiResCanvas.getContext("2d", { willReadFrequently: true });
        if (!hiResCtx) {
          toast({
            title: "Error",
            description: "Failed to create rendering context",
            variant: "destructive",
          });
          return;
        }

        hiResCtx.scale(multiplier, multiplier);
        hiResCtx.drawImage(sourceCanvas, 0, 0);

        await saveCanvasToFile(hiResCanvas, fileName, mimeType, multiplier);
      } else {
        // Direct save at 1x
        await saveCanvasToFile(sourceCanvas, fileName, mimeType, 1);
      }
    } catch (err) {
      console.error("Save error:", err);
      toast({
        title: "Error saving",
        description: "Failed to save the image",
        variant: "destructive",
      });
    }
  };

  const saveCanvasToFile = async (
    canvas: HTMLCanvasElement,
    fileName: string,
    mimeType: string,
    multiplier: number
  ): Promise<void> => {
    return new Promise((resolve, reject) => {
      const quality = config.format === "jpeg" ? config.jpegQuality : undefined;
      // Copy to offscreen canvas and stamp watermark (skipped for insiders)
      const out = document.createElement('canvas');
      out.width = canvas.width; out.height = canvas.height;
      const outCtx = out.getContext('2d')!;
      outCtx.drawImage(canvas, 0, 0);
      if (!isInsider) drawWatermark(outCtx, out.width, out.height);

      out.toBlob(
        async (blob) => {
          if (!blob) {
            toast({
              title: "Error",
              description: "Failed to create image blob",
              variant: "destructive",
            });
            reject(new Error("Blob creation failed"));
            return;
          }

          const file = new File([blob], fileName, { type: mimeType });

          // Try Web Share API first (for mobile/camera roll)
          if (navigator.share) {
            try {
              await navigator.share({
                files: [file],
                title: config.appName,
              });
              toast({
                title: "Saved to camera roll",
                description: `${multiplier}x resolution ${config.format.toUpperCase()} saved`,
              });
              resolve();
              return;
            } catch (err: any) {
              if (err.name === "AbortError") {
                reject(new Error("User cancelled share"));
                return;
              }
              console.error("Share failed:", err);
              // Fall through to download fallback
            }
          }

          // Fallback: download as file
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);

          toast({
            title: "Image saved",
            description: `Downloaded at ${multiplier}x resolution ${config.format.toUpperCase()}`,
          });
          resolve();
        },
        mimeType,
        quality
      );
    });
  };

  const handleSaveImage = async () => {
    // If hiResView exists and is > 1, show resolution confirmation dialog
    if (config.hiResView && config.hiResView > 1 && config.onResolutionChange) {
      setPendingResolution(config.hiResView);
      setShowResolutionDialog(true);
      return;
    }

    // Otherwise, save immediately at current resolution
    await performSave(config.hiResView || 1);
  };

  return {
    handleSaveImage,
    showResolutionDialog,
    confirmResolutionChange,
    cancelResolutionChange,
    pendingResolution,
    estimatedFileSize,
  };
}
