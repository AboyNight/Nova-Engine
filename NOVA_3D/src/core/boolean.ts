import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';

export type BooleanOp = 'union' | 'subtract' | 'intersect';

export function ensureUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.attributes.uv) return g;
  const count = g.attributes.position.count;
  const uv = new Float32Array(count * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function prepareForCSG(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geometry.index ? geometry : toIndexedGeom(geometry);
  g = g.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  ensureUV(g);
  return g;
}

function toIndexedGeom(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const count = g.attributes.position.count;
  const index = new Uint32Array(count);
  for (let i = 0; i < count; i++) index[i] = i;
  const out = g.clone();
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

export function booleanOp(
  a: THREE.BufferGeometry,
  b: THREE.BufferGeometry,
  op: BooleanOp,
  matrixA: THREE.Matrix4,
  matrixB: THREE.Matrix4
): THREE.BufferGeometry | null {
  try {
    const brushA = new Brush(prepareForCSG(a));
    brushA.matrix.copy(matrixA);
    brushA.updateMatrixWorld(true);
    const brushB = new Brush(prepareForCSG(b));
    brushB.matrix.copy(matrixB);
    brushB.updateMatrixWorld(true);

    const evaluator = new Evaluator();
    const mode = op === 'union' ? ADDITION : op === 'subtract' ? SUBTRACTION : INTERSECTION;
    const result = evaluator.evaluate(brushA, brushB, mode);
    const out = result.geometry.clone();
    if (!out.index) {
      const count = out.attributes.position.count;
      const idx = new Uint32Array(count);
      for (let i = 0; i < count; i++) idx[i] = i;
      out.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    out.computeVertexNormals();
    out.computeBoundingBox();
    out.computeBoundingSphere();
    if (!out.attributes.position || out.attributes.position.count === 0) return null;
    return out;
  } catch (e) {
    console.error('Opération booléenne échouée', e);
    return null;
  }
}
