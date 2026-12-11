import { useState, useRef, useCallback, useEffect } from "react";
import { Link } from "wouter";
import { Excalidraw, exportToBlob } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { ArrowLeft, Download, Grid3X3, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import "@excalidraw/excalidraw/index.css";

const CANVAS_SIZE = 1024;

export default function App18() {
  const [showControls, setShowControls] = useState(true);
  const [showPreview, setShowPreview] = useState(false);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [canvasSize, setCanvasSize] = useState(Math.min(window.innerWidth - 40, window.innerHeight - 120, CANVAS_SIZE));
  const excalidrawAPIRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => {
      const size = Math.min(window.innerWidth - 40, window.innerHeight - 120, CANVAS_SIZE);
      setCanvasSize(size);
    };

    window.addEventListener("resize", handleResize);
    handleResize();

    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleExcalidrawAPI = useCallback((api: ExcalidrawImperativeAPI) => {
    excalidrawAPIRef.current = api;
  }, []);

  const exportCanvas = useCallback(async () => {
    const api = excalidrawAPIRef.current;
    if (!api) return;

    try {
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      
      const blob = await exportToBlob({
        elements,
        appState: {
          ...appState,
          exportWithDarkMode: true,
          exportBackground: true,
        },
        files: api.getFiles(),
        getDimensions: () => ({ width: CANVAS_SIZE, height: CANVAS_SIZE, scale: 2 }),
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = `excalidraw-tile-${Date.now()}.png`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Export failed:", error);
    }
  }, []);

  const generatePreview = useCallback(async () => {
    const api = excalidrawAPIRef.current;
    if (!api) return;

    previewImages.forEach(url => URL.revokeObjectURL(url));

    try {
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      
      const blob = await exportToBlob({
        elements,
        appState: {
          ...appState,
          exportWithDarkMode: true,
          exportBackground: true,
        },
        files: api.getFiles(),
        getDimensions: () => ({ width: CANVAS_SIZE, height: CANVAS_SIZE, scale: 1 }),
      });

      const url = URL.createObjectURL(blob);
      setPreviewImages([url]);
      setShowPreview(true);
    } catch (error) {
      console.error("Preview generation failed:", error);
    }
  }, [previewImages]);

  const closePreview = useCallback(() => {
    previewImages.forEach(url => URL.revokeObjectURL(url));
    setPreviewImages([]);
    setShowPreview(false);
  }, [previewImages]);

  return (
    <div 
      className="min-h-screen bg-gray-950 text-white flex flex-col overflow-hidden"
      style={{ touchAction: "none" }}
    >
      {showControls && (
        <div className="fixed top-0 left-0 right-0 z-50 bg-gray-900/95 border-b border-cyan-500/50 p-3">
          <div className="flex items-center gap-4 flex-wrap">
            <Link href="/">
              <Button variant="ghost" size="sm" className="text-cyan-400 hover:text-cyan-300" data-testid="button-back">
                <ArrowLeft className="w-4 h-4 mr-1" />
                Home
              </Button>
            </Link>

            <div className="h-6 w-px bg-gray-700" />

            <Button
              variant="outline"
              size="sm"
              onClick={generatePreview}
              data-testid="button-preview"
            >
              <Grid3X3 className="w-4 h-4 mr-1" />
              Preview 3x3 Tile
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={exportCanvas}
              data-testid="button-export"
            >
              <Download className="w-4 h-4 mr-1" />
              Export PNG
            </Button>

            <div className="ml-auto text-xs text-gray-500">
              {CANVAS_SIZE}x{CANVAS_SIZE} • Pure Excalidraw
            </div>
          </div>
        </div>
      )}

      <Button
        variant="ghost"
        size="icon"
        className="fixed top-16 right-4 z-40 bg-gray-800/80 hover:bg-gray-700"
        onClick={() => setShowControls(prev => !prev)}
        data-testid="button-toggle-controls"
      >
        <Menu className="w-4 h-4" />
      </Button>

      <div className="flex-1 flex items-center justify-center pt-16 pb-4">
        <div 
          ref={containerRef}
          className="border-2 border-cyan-500/50 shadow-[0_0_30px_rgba(0,255,255,0.3)] bg-white rounded overflow-hidden"
          style={{ 
            width: canvasSize, 
            height: canvasSize,
            touchAction: "none",
          }}
        >
          <Excalidraw
            excalidrawAPI={handleExcalidrawAPI}
            initialData={{
              appState: {
                viewBackgroundColor: "#1a1a2e",
                currentItemStrokeColor: "#00ffff",
                currentItemBackgroundColor: "transparent",
                currentItemStrokeWidth: 2,
                currentItemRoughness: 1,
                gridSize: undefined,
                zenModeEnabled: false,
                viewModeEnabled: false,
              },
            }}
            UIOptions={{
              canvasActions: {
                loadScene: false,
                export: false,
                saveToActiveFile: false,
                toggleTheme: false,
                changeViewBackgroundColor: true,
              },
            }}
            theme="dark"
          />
        </div>
      </div>

      {showPreview && (
        <div 
          className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4"
          onClick={closePreview}
        >
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <div 
              className="grid grid-cols-3 gap-0 border-2 border-cyan-500"
              style={{ 
                width: Math.min(window.innerWidth - 80, 600), 
                height: Math.min(window.innerWidth - 80, 600) 
              }}
            >
              {Array.from({ length: 9 }).map((_, idx) => (
                <div 
                  key={idx} 
                  className="bg-gray-900"
                  style={{
                    backgroundImage: previewImages[0] ? `url(${previewImages[0]})` : "none",
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }}
                />
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="absolute -top-10 right-0"
              onClick={closePreview}
              data-testid="button-close-preview"
            >
              Close Preview
            </Button>
            <p className="text-center text-gray-400 text-sm mt-4">
              3x3 Tiled Preview • Click outside to close
            </p>
          </div>
        </div>
      )}

      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 text-xs text-gray-600">
        Excalidraw Drawing App v0.2 • Future: Pendulum Automation
      </div>
    </div>
  );
}
