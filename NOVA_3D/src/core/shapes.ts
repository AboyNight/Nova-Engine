import * as THREE from 'three';

export type ShapeKind =
  | 'cube' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'capsule'
  | 'tube' | 'wheel' | 'panel' | 'wedge';

export interface ShapeOptions {
  segments?: number;
}

export function createShapeGeometry(kind: ShapeKind, opts: ShapeOptions = {}): THREE.BufferGeometry {
  const s = opts.segments ?? 32;
  let g: THREE.BufferGeometry;
  switch (kind) {
    case 'cube':
      g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1);
      break;
    case 'sphere':
      g = new THREE.SphereGeometry(0.5, Math.max(24, s), Math.max(16, Math.round(s * 0.75)));
      break;
    case 'cylinder':
      g = new THREE.CylinderGeometry(0.5, 0.5, 1, Math.max(24, s));
      break;
    case 'cone':
      g = new THREE.ConeGeometry(0.5, 1, Math.max(24, s));
      break;
    case 'plane':
      g = new THREE.PlaneGeometry(1, 1, 1, 1);
      g.rotateX(-Math.PI / 2);
      break;
    case 'torus':
      g = new THREE.TorusGeometry(0.4, 0.15, 20, Math.max(32, s));
      g.rotateX(-Math.PI / 2);
      break;
    case 'capsule':
      g = new THREE.CapsuleGeometry(0.3, 0.6, 12, Math.max(16, Math.round(s * 0.75)));
      break;
    case 'tube': {
      g = new THREE.CylinderGeometry(0.4, 0.4, 1, Math.max(24, s), 1, true);
      g.rotateX(-Math.PI / 2);
      break;
    }
    case 'wheel': {
      const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.25, Math.max(28, s));
      wheel.rotateZ(Math.PI / 2);
      const hub = new THREE.CylinderGeometry(0.16, 0.16, 0.3, 20);
      hub.rotateZ(Math.PI / 2);
      g = mergeSimple([wheel, hub]);
      break;
    }
    case 'panel': {
      g = new THREE.BoxGeometry(1.4, 0.08, 1.0, 1, 1, 1);
      break;
    }
    case 'wedge': {
      g = buildWedge();
      break;
    }
    default:
      g = new THREE.BoxGeometry(1, 1, 1);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // petite fusion locale pour éviter une dépendance dans ce module
  let vCount = 0;
  let iCount = 0;
  const withIndex = parts.map((p) => {
    const gg = p.index ? p : toIndexed(p);
    vCount += gg.attributes.position.count;
    iCount += gg.index!.count;
    return gg;
  });
  const pos = new Float32Array(vCount * 3);
  const idx = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  for (const gg of withIndex) {
    const p = gg.attributes.position as THREE.BufferAttribute;
    pos.set(p.array as Float32Array, vo * 3);
    const index = gg.index!;
    for (let i = 0; i < index.count; i++) idx[io + i] = index.getX(i) + vo;
    io += index.count;
    vo += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeVertexNormals();
  return out;
}

export function toIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index) return g;
  const count = g.attributes.position.count;
  const index = new Uint32Array(count);
  for (let i = 0; i < count; i++) index[i] = i;
  const out = g.clone();
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

function buildWedge(): THREE.BufferGeometry {
  const p = new Float32Array([
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5,
    -0.5, 0.5, -0.5, 0.5, 0.5, -0.5
  ]);
  const idx = new Uint32Array([
    0, 1, 2, 0, 2, 3,       // dessous
    0, 5, 1, 0, 4, 5,       // dos (z-)
    3, 2, 5, 3, 5, 4,       // pente
    0, 3, 4, 1, 5, 2        // côtés
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}
