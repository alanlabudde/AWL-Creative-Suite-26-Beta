export interface PendulumState {
  length: number;
  mass: number;
  color: string;
  showTrail: boolean;
}

export interface GravNode {
  id: number;
  x: number;
  y: number;
  mass: number;
}

export interface MoonObject {
  x: number; y: number;
  prevX: number; prevY: number;
  vx: number; vy: number;
  mass: number;
  color: string;
  hasPrev: boolean;
  crossedBoundary: boolean;
  // colour-alternation
  distAccum: number;
  colorFlipped: boolean;
  colorIdx: number;
  grThresh: number;
  // gradation mode
  gradDistAccum: number;
  gradAltAccum: number;
  gradAltFlipped: boolean;
  grGradThresh: number;
  // dash mode
  dashAccum: number;
  dashPenDown: boolean;
  dashGROnThresh: number;
  dashGROffThresh: number;
  // stamp / arrow
  stampAccum: number;
  arrowDist: number;
  // velocity-width & speed-brightness tracking (auto-scaling ranges)
  velWRange: { min: number; max: number; decay: number };
  speedRange: { min: number; max: number; decay: number };
  relativeMass: number;
  id: number;
}

export type BrushShapeExt = "circle" | "square" | "triangle" | "diamond" | "star" | "ring" | "cross" | "custom" | "image";
