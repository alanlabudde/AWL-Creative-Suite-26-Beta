import { useEffect, useMemo, useRef } from 'react';
import { buildPolyhedronNetLayout, type PolyhedronNetLayout } from './polyhedronNet';
import type { PolyhedronRenderData } from './polyhedronAdapter';
import type { SurfaceRenderSettings } from './SurfaceRenderer';
import { colorPolyhedronFaces } from './polyhedron-palette';

interface PolyhedronNetViewProps {
  data: PolyhedronRenderData | null;
  settings: SurfaceRenderSettings;
  imageTexture: HTMLCanvasElement | null;
  backgroundImage: HTMLCanvasElement | null;
}

function createCheckerTexture(settings: SurfaceRenderSettings): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const count = Math.max(2, Math.round(settings.checkerSize));
  const cellSize = canvas.width / count;
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      context.fillStyle = (x + y) % 2 === 0 ? settings.checkerLight : settings.checkerDark;
      context.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }
  return canvas;
}

function drawFaceFill(
  context: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  settings: SurfaceRenderSettings,
  checker: HTMLCanvasElement,
  imageTexture: HTMLCanvasElement | null,
  faceTint: string | null,
): void {
  if (!points.length) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  points.forEach(([x, y]) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  });
  context.save();
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  points.slice(1).forEach(([x, y]) => context.lineTo(x, y));
  context.closePath();
  context.clip();
  if (settings.material === 'image' && imageTexture) {
    context.drawImage(imageTexture, minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
  } else if (settings.material === 'checker') {
    context.drawImage(checker, minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
  } else {
    context.fillStyle = settings.polyhedronColorMode === 'source' ? settings.solidColor : '#ffffff';
    context.fillRect(minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
  }
  if (settings.polyhedronColorMode !== 'source' && settings.polyhedronPaletteTintEnabled) {
    context.globalCompositeOperation = 'multiply';
    context.fillStyle = settings.solidColor;
    context.fillRect(minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
  }
  if (faceTint) {
    context.globalCompositeOperation = 'multiply';
    context.fillStyle = faceTint;
    context.fillRect(minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY));
  }
  context.restore();
}

export function drawPolyhedronNet(
  canvas: HTMLCanvasElement,
  layout: PolyhedronNetLayout,
  settings: SurfaceRenderSettings,
  imageTexture: HTMLCanvasElement | null,
  backgroundImage: HTMLCanvasElement | null,
  faceData: PolyhedronRenderData | null = null,
  faceColorsOverride?: string[] | null,
): void {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not draw the flat net.');
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  if (backgroundImage) {
    context.drawImage(backgroundImage, 0, 0, width, height);
  } else {
    context.fillStyle = settings.backgroundColor;
    context.fillRect(0, 0, width, height);
  }

  const scale = (height / 5.2) * Math.max(0.25, Math.min(64, settings.zoom));
  const centerX = (layout.bounds.minX + layout.bounds.maxX) / 2;
  const centerY = (layout.bounds.minY + layout.bounds.maxY) / 2;
  const panScale = height / 5.2;
  const rotation = settings.rotationZ * Math.PI / 180;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  const checker = createCheckerTexture(settings);
  const faceColors = faceColorsOverride === undefined
    ? faceData
      ? colorPolyhedronFaces(
        faceData,
        settings.polyhedronColorMode,
        settings.polyhedronPalette,
        settings.polyhedronPaletteOverrides[settings.polyhedronPalette],
        settings.polyhedronPaletteHueShifts[settings.polyhedronPalette] ?? 0,
        settings.vividPalette,
      )
      : null
    : faceColorsOverride;
  const tileOffsets = settings.toroidalWrap
    ? [-1, 0, 1].flatMap(y => [-1, 0, 1].map(x => [x * width, y * height] as [number, number]))
    : [[0, 0] as [number, number]];

  context.save();
  context.globalAlpha = Math.max(0, Math.min(1, settings.modelOpacity / 100));
  context.lineJoin = 'round';
  context.lineCap = 'round';
  tileOffsets.forEach(([offsetX, offsetY]) => {
    const transform = (point: [number, number]): [number, number] => [
      width / 2
        + ((point[0] - centerX) * cosine - (point[1] - centerY) * sine) * scale
        + settings.panX * panScale + offsetX,
      height / 2
        - ((point[0] - centerX) * sine + (point[1] - centerY) * cosine) * scale
        - settings.panY * panScale + offsetY,
    ];
    if (settings.displayMode !== 'mesh') {
      layout.faces.forEach(face => {
        drawFaceFill(
          context,
          face.points.map(transform),
          settings,
          checker,
          imageTexture,
          faceColors?.[face.faceIndex] ?? null,
        );
      });
    }
    if (settings.displayMode !== 'surface') {
      context.strokeStyle = settings.meshColor;
      context.lineWidth = Math.max(0.5, settings.meshLineWidth);
      context.setLineDash([]);
      context.beginPath();
      layout.cutLines.forEach(line => {
        const a = transform(line.a);
        const b = transform(line.b);
        context.moveTo(a[0], a[1]);
        context.lineTo(b[0], b[1]);
      });
      context.stroke();

      context.setLineDash([8, 5]);
      context.beginPath();
      layout.foldLines.forEach(line => {
        const a = transform(line.a);
        const b = transform(line.b);
        context.moveTo(a[0], a[1]);
        context.lineTo(b[0], b[1]);
      });
      context.stroke();
    }
  });
  context.setLineDash([]);
  context.restore();
}

interface PolyhedronNetCanvasProps extends PolyhedronNetViewProps {
  onLayout: (layout: PolyhedronNetLayout | null, error: string | null) => void;
}

export default function PolyhedronNetCanvas({
  data,
  settings,
  imageTexture,
  backgroundImage,
  onLayout,
}: PolyhedronNetCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutResult = useMemo(() => {
    if (!data) return { layout: null, error: null };
    try {
      return { layout: buildPolyhedronNetLayout(data.vertices, data.faces), error: null };
    } catch (error) {
      return {
        layout: null,
        error: error instanceof Error ? error.message : 'This solid could not be unfolded.',
      };
    }
  }, [data]);
  const faceColors = useMemo(
    () => data
      ? colorPolyhedronFaces(
        data,
        settings.polyhedronColorMode,
        settings.polyhedronPalette,
        settings.polyhedronPaletteOverrides[settings.polyhedronPalette],
        settings.polyhedronPaletteHueShifts[settings.polyhedronPalette] ?? 0,
        settings.vividPalette,
      )
      : null,
    [
      data,
      settings.polyhedronColorMode,
      settings.polyhedronPalette,
      settings.polyhedronPaletteOverrides,
      settings.polyhedronPaletteHueShifts,
      settings.vividPalette,
    ],
  );
  const height = settings.tileShape === 'square' ? 1024 : 576;

  useEffect(() => {
    onLayout(layoutResult.layout, layoutResult.error);
  }, [layoutResult, onLayout]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = 1024;
    canvas.height = height;
    if (layoutResult.layout) {
      drawPolyhedronNet(
        canvas,
        layoutResult.layout,
        settings,
        imageTexture,
        backgroundImage,
        data,
        faceColors,
      );
    } else {
      const context = canvas.getContext('2d');
      if (context) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (backgroundImage) context.drawImage(backgroundImage, 0, 0, canvas.width, canvas.height);
        else {
          context.fillStyle = settings.backgroundColor;
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
      }
    }
  }, [
    backgroundImage,
    faceColors,
    height,
    imageTexture,
    layoutResult,
    settings.backgroundColor,
    settings.checkerDark,
    settings.checkerLight,
    settings.checkerSize,
    settings.displayMode,
    settings.material,
    settings.meshColor,
    settings.meshLineWidth,
    settings.modelOpacity,
    settings.panX,
    settings.panY,
    settings.polyhedronPalette,
    settings.polyhedronColorMode,
    settings.polyhedronPaletteOverrides,
    settings.polyhedronPaletteHueShifts,
    settings.polyhedronPaletteTintEnabled,
    settings.rotationZ,
    settings.solidColor,
    settings.tileShape,
    settings.toroidalWrap,
    settings.zoom,
  ]);

  return (
    <div className="surface-net-view">
      <canvas
        ref={canvasRef}
        data-testid="surface-net-canvas"
        className="surface-preview-canvas surface-net-canvas"
        style={{
          maxWidth: settings.tileShape === 'square'
            ? 'min(100%, 76vh, 56.25cqw)'
            : 'min(100%, calc(76vh * 16 / 9))',
          aspectRatio: settings.tileShape === 'square' ? '1 / 1' : '16 / 9',
          backgroundColor: settings.backgroundColor,
        }}
        aria-label="Unfolded polyhedron net with solid cut edges and dashed fold edges"
      />
    </div>
  );
}
