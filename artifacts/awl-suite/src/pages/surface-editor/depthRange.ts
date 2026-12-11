import {
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Vector3,
  type Camera,
  type Object3D,
} from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';

export interface CameraDepthRange {
  near: number;
  far: number;
}

export interface CameraDepthBand extends CameraDepthRange {}

function pushMatrix(signature: number[], matrix: Matrix4): void {
  signature.push(...matrix.elements);
}

export class VisibleGeometryDepthRange {
  private readonly signature: number[] = [];
  private readonly previousSignature: number[] = [];
  private readonly point = new Vector3();
  private readonly viewMatrix = new Matrix4();
  private cached: CameraDepthRange = { near: 0, far: 1 };
  private hasCached = false;

  measure(roots: Object3D[], camera: Camera): CameraDepthRange {
    this.signature.length = 0;
    pushMatrix(this.signature, camera.matrixWorldInverse);

    const appendVisible = (object: Object3D): void => {
      if (!object.visible) {
        this.signature.push(object.id, 0);
        return;
      }
      this.signature.push(object.id, 1);

      if (object instanceof LineSegments2) {
        const starts = object.geometry.getAttribute('instanceStart');
        const ends = object.geometry.getAttribute('instanceEnd');
        if (
          starts instanceof InterleavedBufferAttribute
          && ends instanceof InterleavedBufferAttribute
        ) {
          this.signature.push(object.geometry.id, starts.data.version, starts.count);
          pushMatrix(this.signature, object.matrixWorld);
        }
      } else if (object instanceof Mesh) {
        const positions = object.geometry.getAttribute('position');
        if (positions) {
          const version = positions instanceof InterleavedBufferAttribute
            ? positions.data.version
            : positions.version;
          this.signature.push(object.geometry.id, version, positions.count);
          pushMatrix(this.signature, object.matrixWorld);
        }
      }

      object.children.forEach(appendVisible);
    };

    roots.forEach(root => {
      this.signature.push(root.visible ? 1 : 0);
      if (root.visible) appendVisible(root);
    });

    if (
      this.hasCached
      && this.signature.length === this.previousSignature.length
      && this.signature.every((value, index) => value === this.previousSignature[index])
    ) {
      return this.cached;
    }

    let near = Number.POSITIVE_INFINITY;
    let far = Number.NEGATIVE_INFINITY;
    const include = (attribute: { getX(index: number): number; getY(index: number): number; getZ(index: number): number }, index: number, matrix: Matrix4) => {
      this.point
        .set(attribute.getX(index), attribute.getY(index), attribute.getZ(index))
        .applyMatrix4(matrix);
      const depth = -this.point.z;
      if (Number.isFinite(depth) && depth > 0) {
        near = Math.min(near, depth);
        far = Math.max(far, depth);
      }
    };

    const scan = (object: Object3D): void => {
      if (!object.visible) return;
      if (object instanceof LineSegments2) {
        const starts = object.geometry.getAttribute('instanceStart');
        const ends = object.geometry.getAttribute('instanceEnd');
        if (
          starts instanceof InterleavedBufferAttribute
          && ends instanceof InterleavedBufferAttribute
        ) {
          this.viewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
          for (let index = 0; index < Math.min(starts.count, ends.count); index++) {
            include(starts, index, this.viewMatrix);
            include(ends, index, this.viewMatrix);
          }
        }
      } else if (object instanceof Mesh) {
        const positions = object.geometry.getAttribute('position');
        if (positions) {
          this.viewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
          for (let index = 0; index < positions.count; index++) {
            include(positions, index, this.viewMatrix);
          }
        }
      }
      object.children.forEach(scan);
    };
    roots.forEach(root => {
      if (root.visible) scan(root);
    });

    if (!Number.isFinite(near) || !Number.isFinite(far)) {
      this.cached = { near: 0, far: 1 };
    } else {
      this.cached = { near, far: Math.max(far, near + 0.001) };
    }
    this.previousSignature.splice(0, this.previousSignature.length, ...this.signature);
    this.hasCached = true;
    return this.cached;
  }
}

export function depthBandFromPercent(
  range: CameraDepthRange,
  startPercent: number,
  endPercent: number,
): CameraDepthBand {
  const span = Math.max(0.001, range.far - range.near);
  let start = Math.max(0, Math.min(100, startPercent));
  let end = Math.max(0, Math.min(100, endPercent));
  if (end <= start) {
    if (start >= 100) start = 99;
    end = Math.min(100, start + 1);
  }
  return {
    near: range.near + span * start / 100,
    far: range.near + span * end / 100,
  };
}
