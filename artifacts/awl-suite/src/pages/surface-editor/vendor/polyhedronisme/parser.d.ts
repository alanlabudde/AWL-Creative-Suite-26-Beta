export interface Polyhedron {
  name: string;
  vertices: number[][];
  faces: number[][];
  edges(): number[][];
}

export interface RecipeParser {
  parse(source: string): Array<{ op: string; args: number[] }>;
}

export function setOpParser(parser: RecipeParser): void;
export function parseOpList(spec: string): Array<{ op: string; args: number[] }>;
export function generatePoly(spec: string, customSeed?: {
  vertices: number[][];
  faces: number[][];
  name: string;
}, options?: { normalize?: boolean; paint?: boolean; maxElements?: number }): Polyhedron;
