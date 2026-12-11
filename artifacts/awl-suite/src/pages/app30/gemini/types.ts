export interface Vertex {
  // Supports (x, y) or (q, r, s) via array mapping, and quadratic integers [a, b] for metallic means
  coords: number[]; 
}

export interface Placement {
  id: number;
  vertices: Vertex[];
  scale: number;
  rotation: number;
}
