import { useEffect, useState } from "react";

interface ExportPreviewOverlayProps {
  isVisible?: boolean;
}

export function ExportPreviewOverlay({ isVisible = true }: ExportPreviewOverlayProps) {
  const [dimensions, setDimensions] = useState({ width: 0, height: 0, x: 0, y: 0 });

  useEffect(() => {
    const updateDimensions = () => {
      // Get the canvas element
      const canvas = document.querySelector('canvas');
      if (!canvas) return;

      const rect = canvas.getBoundingClientRect();
      const size = Math.min(rect.width, rect.height);
      
      // Export preview is 90% of the square, centered
      const previewSize = size * 0.9;
      const padding = (size - previewSize) / 2;

      setDimensions({
        width: previewSize,
        height: previewSize,
        x: rect.left + padding,
        y: rect.top + padding,
      });
    };

    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, []);

  if (!isVisible || dimensions.width === 0) return null;

  return (
    <>
      {/* Semi-transparent gray overlay showing export area */}
      <div
        className="fixed pointer-events-none border-2 border-gray-400 rounded-sm"
        style={{
          left: `${dimensions.x}px`,
          top: `${dimensions.y}px`,
          width: `${dimensions.width}px`,
          height: `${dimensions.height}px`,
          boxShadow: '0 0 0 9999px rgba(107, 114, 128, 0.15)',
          zIndex: 35,
        }}
      >
        <div className="absolute -top-6 left-0 text-xs text-gray-500 font-mono">
          Export Preview (90% + Gray)
        </div>
      </div>
    </>
  );
}
