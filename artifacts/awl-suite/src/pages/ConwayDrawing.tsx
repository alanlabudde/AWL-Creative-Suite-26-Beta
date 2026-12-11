import * as React from 'react';
import type { Graph } from '../lib/conway-way/geometry';
import {
  automaticContrast, displayVertexColor, drawingBackground, prepareAppearance, prepareDerivedLineColors,
  type LineAppearance, type VertexAppearance,
} from '../lib/conway-way/appearance';
import { mixLineColors } from '../lib/conway-way/line-colors';
import ConwayFillLayer, { type FillLayer } from './ConwayFillLayer';

type Props = {
  graph: Graph; originalGraph: Graph;
  originalStyle: LineAppearance; conwayStyle: LineAppearance;
  originalBlur?: number;
  conwayBlur?: number;
  backgroundColor?: string;
  originalVertices: VertexAppearance; conwayVertices: VertexAppearance;
  faceColors: string[]; fillOpacity: number;
  showCells: boolean; showVerts: boolean; dark: boolean;
  visibility?: { originalLines: boolean; conwayLines: boolean; originalVertices: boolean; conwayVertices: boolean };
  svgRef?: React.RefObject<SVGSVGElement | null>;
  fillLayers?: { original: FillLayer; conway?: FillLayer };
  /** Enabled paintings REPLACE the matching plain-line layer and follow its visibility switch. Pre-rendered brush paintings (PNG data URLs) in graph coordinates; embedded so JPEG export includes them. */
  paintImages?: { original?: string; result?: string };
};
export default function ConwayDrawing(props: Props) {
  const { graph, originalGraph, originalStyle, conwayStyle, originalVertices, conwayVertices, dark } = props;
  const background = props.backgroundColor ?? drawingBackground(dark);
  const localSvg = React.useRef<SVGSVGElement>(null);
  const svg = props.svgRef ?? localSvg;
  const visibility = props.visibility ?? { originalLines: true, conwayLines: true, originalVertices: true, conwayVertices: true };
  const [viewport, setViewport] = React.useState({ width: 500, height: 500 });
  React.useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setViewport({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const cache = React.useMemo(() => prepareAppearance(originalGraph, originalStyle, conwayStyle, background),
    [originalGraph, originalStyle, conwayStyle, background]);
  const derivedColors = React.useMemo(() => prepareDerivedLineColors(originalGraph, graph, conwayStyle, background),
    [originalGraph, graph, conwayStyle, background]);
  const unit = Math.max(graph.width, graph.height) / 500, pad = unit * 10;
  const unitsPerPixel = Math.max((graph.width + pad * 2) / viewport.width, (graph.height + pad * 2) / viewport.height);
  const originalCount = originalGraph.vertices.length;
  const blurId = `original-blur-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const resultBlurId = `result-blur-${React.useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const blur = Math.max(0, Math.min(20, props.originalBlur ?? 0)) * unitsPerPixel;
  const resultBlur = Math.max(0, Math.min(20, props.conwayBlur ?? 0)) * unitsPerPixel;
  const filterBounds = (amount: number) => ({
    x: -pad - amount * 4,
    y: -pad - amount * 4,
    width: graph.width + pad * 2 + amount * 8,
    height: graph.height + pad * 2 + amount * 8,
  });
  const lines = (kind: 'original' | 'conway') => {
    const style = kind === 'original' ? originalStyle : conwayStyle;
    if (!(kind === 'original' ? visibility.originalLines : visibility.conwayLines) || style.width <= 0 || style.opacity <= 0) return null;
    const entries = graph.edges.map((edge, index) => ({ edge, index }))
      .filter(({ edge }) => (edge.kind === 'kis' || edge.kind === 'conway') === (kind === 'conway'));
    const colorFor = (index: number, a: number) => kind === 'original'
      ? cache.originalColors[index] : graph.edges[index].kind === 'conway'
        ? derivedColors[index]
        : cache.kisVertexColors[a];
    return (
      <g key={kind} opacity={style.opacity} data-testid={`drawing-${kind}-lines`}>
        {style.outline && entries.map(({ edge, index }) => {
          const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
          return <line key={`outline-${index}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={automaticContrast(colorFor(index, edge.a))} strokeWidth={style.width + 2.2}
            vectorEffect="non-scaling-stroke" strokeLinecap="round"
            strokeDasharray={edge.kind === 'frame' ? '6 3' : undefined} />;
        })}
        {entries.map(({ edge, index }) => {
          const a = graph.vertices[edge.a], b = graph.vertices[edge.b];
          return <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={colorFor(index, edge.a)} strokeWidth={style.width}
            vectorEffect="non-scaling-stroke" strokeLinecap="round"
            strokeDasharray={edge.kind === 'frame' ? '6 3' : undefined} />;
        })}
      </g>
    );
  };
  const vertices = (kind: 'original' | 'conway') => props.showVerts && graph.vertices.map((vertex, i) => {
    const center = i >= originalCount, style = center ? conwayVertices : originalVertices;
    if (center !== (kind === 'conway') || !(center ? visibility.conwayVertices : visibility.originalVertices) ||
      style.size <= 0 || style.opacity <= 0) return null;
    const source = center ? (graph.vertexSources
      ? mixLineColors((graph.vertexSources[i] ?? []).map(s => s.color))
      : cache.centerColors[i - originalCount]) : cache.sourceVertexColors[i];
    const color = displayVertexColor(source, style, background);
    return <circle key={i} cx={vertex.x} cy={vertex.y} r={style.size * unitsPerPixel} opacity={style.opacity}
      fill={center ? background : color} stroke={center ? color : automaticContrast(color)}
      strokeWidth={center ? 1.4 : .9} vectorEffect="non-scaling-stroke"
      data-vertex-kind={center ? 'conway' : 'original'} />;
  });
  return (
    <svg ref={svg} viewBox={`${-pad} ${-pad} ${graph.width + pad * 2} ${graph.height + pad * 2}`}
      preserveAspectRatio="xMidYMid meet" data-testid="svg-graph" role="img"
      aria-label="Conway grid with independently styled original and added geometry">
      {(blur > 0 || resultBlur > 0) && <defs>
        {blur > 0 && <filter id={blurId} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse"
          {...filterBounds(blur)} colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={blur} />
        </filter>}
        {resultBlur > 0 && <filter id={resultBlurId} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse"
          {...filterBounds(resultBlur)} colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation={resultBlur} />
        </filter>}
      </defs>}
      <g data-testid="drawing-original-pattern" filter={blur > 0 ? `url(#${blurId})` : undefined}>
        {props.showCells && <g data-testid="drawing-filled-cells">
          {props.fillLayers ? <ConwayFillLayer layer={props.fillLayers.original} kind="original" />
            : <g fillOpacity={props.fillOpacity}>{graph.faces.map((face, i) => <polygon key={i}
              points={face.map(v => `${graph.vertices[v].x},${graph.vertices[v].y}`).join(' ')}
              fill={props.faceColors[i] ?? 'transparent'} stroke="none" />)}</g>}
        </g>}
        {props.paintImages?.original ? (visibility.originalLines && <image href={props.paintImages.original} x={0} y={0}
          width={originalGraph.width} height={originalGraph.height} preserveAspectRatio="none" data-testid="drawing-paint-original" />) : lines('original')}
        {vertices('original')}
      </g>
      <g data-testid="drawing-transformed-pattern" filter={resultBlur > 0 ? `url(#${resultBlurId})` : undefined}>
        {props.showCells && props.fillLayers?.conway &&
          <ConwayFillLayer layer={props.fillLayers.conway} kind="conway" />}
        {props.paintImages?.result ? (visibility.conwayLines && <image href={props.paintImages.result} x={0} y={0}
          width={graph.width} height={graph.height} preserveAspectRatio="none" data-testid="drawing-paint-result" />) : lines('conway')}
        {vertices('conway')}
      </g>
    </svg>
  );
}
