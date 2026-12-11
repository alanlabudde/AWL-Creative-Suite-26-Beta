export interface AxisStretch {
  x: number;
  y: number;
  z: number;
}

/** Return local-space vertices scaled on the same axes as the rendered solid. */
export function scalePolyhedronVertices(
  vertices: Float32Array,
  stretch: AxisStretch,
): Float32Array {
  if (vertices.length % 3 !== 0) {
    throw new Error('Polyhedron vertices must be supplied as XYZ triples.');
  }
  const scaled = new Float32Array(vertices.length);
  for (let index = 0; index < vertices.length; index += 3) {
    scaled[index] = vertices[index] * stretch.x;
    scaled[index + 1] = vertices[index + 1] * stretch.y;
    scaled[index + 2] = vertices[index + 2] * stretch.z;
  }
  return scaled;
}
