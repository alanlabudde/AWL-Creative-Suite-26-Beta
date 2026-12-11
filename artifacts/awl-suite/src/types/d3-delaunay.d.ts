/**
 * Minimal hand-written type declarations for d3-delaunay (no bundled .d.ts).
 * Covers only the surface used by app28/lattice.ts.
 */
declare module 'd3-delaunay' {
  type GeoPosition = [number, number];

  export class Voronoi {
    /** Returns the closed polygon [x0,y0], [x1,y1], …, [x0,y0] for cell i, or null. */
    cellPolygon(i: number): GeoPosition[] | null;
    renderCell(i: number, context?: CanvasRenderingContext2D): string | void;
    render(context?: CanvasRenderingContext2D): string | void;
    contains(i: number, x: number, y: number): boolean;
    neighbors(i: number): Iterable<number>;
  }

  export class Delaunay<P = [number, number]> {
    readonly points: Float64Array;
    readonly triangles: Uint32Array;

    /** Construct from a flat coordinate array [x0, y0, x1, y1, …]. */
    constructor(coordinates: ArrayLike<number>);

    /** Construct from an iterable of [x, y] points. */
    static from<P>(
      points: Iterable<Readonly<ArrayLike<number>>>,
      fx?: (d: P) => number,
      fy?: (d: P) => number,
    ): Delaunay<P>;

    /** Return the nearest input point index to (x, y). */
    find(x: number, y: number, start?: number): number;

    /** Create a Voronoi diagram within the given bounds. */
    voronoi(bounds?: [number, number, number, number]): Voronoi;
  }
}
