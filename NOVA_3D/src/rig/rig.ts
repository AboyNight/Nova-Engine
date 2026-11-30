import * as THREE from 'three';
import type { BoneData } from '../core/types';

export interface BoneLayout {
  hipY: number;
  shoulderY: number;
  headY: number;
  headR: number;
  legTop: number;
  kneeY: number;
  ankleY: number;
  hipHalf: number;
  shoulderHalf: number;
  scale: number;
}

export function layoutFromCharacter(params: {
  hauteur: number; jambesLongueur: number; torseLongueur: number; teteTaille: number;
  bassin: number; epaules: number;
}): BoneLayout {
  const s = params.hauteur;
  const legLen = 0.42 * params.jambesLongueur;
  const shinLen = 0.4 * params.jambesLongueur;
  const footH = 0.07;
  const hipY = (footH + legLen + shinLen) * s;
  const torsoLen = 0.55 * params.torseLongueur;
  const shoulderY = hipY + torsoLen * s;
  const headR = 0.115 * params.teteTaille;
  const headY = shoulderY + 0.07 * s + headR * 1.05;
  return {
    hipY: hipY - 0.03 * s,
    shoulderY,
    headY,
    headR,
    legTop: hipY,
    kneeY: (footH + shinLen) * s,
    ankleY: footH * s,
    hipHalf: 0.085 * params.bassin,
    shoulderHalf: 0.15 * params.epaules,
    scale: s
  };
}

export function humanoidBones(l: BoneLayout): BoneData[] {
  const s = l.scale;
  const v = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  const bones: BoneData[] = [];
  const push = (id: string, name: string, parent: string | null, head: [number, number, number], tail: [number, number, number], radius = 0.06) => {
    bones.push({ id, name, parent, head, tail, radius: radius * s });
  };

  push('bassin', 'Bassin', null, v(0, l.hipY, 0), v(0, l.hipY + 0.06 * s, 0), 0.09);
  push('colonne', 'Colonne', 'bassin', v(0, l.hipY + 0.06 * s, 0), v(0, l.shoulderY - 0.04 * s, 0), 0.07);
  push('cou', 'Cou', 'colonne', v(0, l.shoulderY - 0.04 * s, 0), v(0, l.headY - l.headR * 1.05, 0), 0.04);
  push('tete', 'Tête', 'cou', v(0, l.headY - l.headR * 1.05, 0), v(0, l.headY + l.headR, 0), 0.1);

  for (const [suffix, side] of [['G', -1], ['D', 1]] as const) {
    const sx = side * l.shoulderHalf;
    push(`epaule${suffix}`, `Épaule ${suffix}`, 'colonne', v(0, l.shoulderY - 0.04 * s, 0), v(sx, l.shoulderY - 0.05 * s, 0), 0.04);
    push(`bras${suffix}`, `Bras ${suffix}`, `epaule${suffix}`, v(sx, l.shoulderY - 0.05 * s, 0), v(sx, l.shoulderY - 0.05 * s - 0.26 * s, 0), 0.04);
    push(`avantbras${suffix}`, `Avant-bras ${suffix}`, `bras${suffix}`, v(sx, l.shoulderY - 0.05 * s - 0.26 * s, 0), v(sx, l.shoulderY - 0.05 * s - 0.5 * s, 0), 0.035);
    push(`main${suffix}`, `Main ${suffix}`, `avantbras${suffix}`, v(sx, l.shoulderY - 0.05 * s - 0.5 * s, 0), v(sx, l.shoulderY - 0.05 * s - 0.6 * s, 0), 0.04);
  }

  for (const [suffix, side] of [['G', -1], ['D', 1]] as const) {
    const hx = side * l.hipHalf;
    push(`cuisse${suffix}`, `Cuisse ${suffix}`, 'bassin', v(hx, l.hipY, 0), v(hx, l.kneeY, 0), 0.055);
    push(`tibia${suffix}`, `Tibia ${suffix}`, `cuisse${suffix}`, v(hx, l.kneeY, 0), v(hx, l.ankleY, 0), 0.045);
    push(`pied${suffix}`, `Pied ${suffix}`, `tibia${suffix}`, v(hx, l.ankleY, 0), v(hx, l.ankleY, 0.18 * s), 0.04);
  }

  return bones;
}

export function createBoneObjects(bones: BoneData[], parent: THREE.Object3D | null): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>();
  for (const def of bones) {
    const b = new THREE.Bone();
    b.name = def.name;
    b.userData.boneId = def.id;
    map.set(def.id, b);
  }
  const defById = new Map<string, BoneData>();
  bones.forEach((def) => defById.set(def.id, def));
  for (const def of bones) {
    const b = map.get(def.id)!;
    const parentDef = def.parent ? defById.get(def.parent) : null;
    if (parentDef) {
      const p = map.get(def.parent!);
      if (p) {
        p.add(b);
        b.position.set(
          def.head[0] - parentDef.head[0],
          def.head[1] - parentDef.head[1],
          def.head[2] - parentDef.head[2]
        );
        continue;
      }
    }
    if (parent) parent.add(b);
    b.position.set(def.head[0], def.head[1], def.head[2]);
  }
  return map;
}

export function computeSkinning(
  geometry: THREE.BufferGeometry,
  bones: BoneData[],
  maxInfluences = 4,
  sharpness = 6
): { indices: number[]; weights: number[] } {
  const pos = geometry.attributes.position.array as Float32Array;
  const n = geometry.attributes.position.count;
  const boneIndex = new Map<string, number>();
  bones.forEach((b, i) => boneIndex.set(b.id, i));

  const segments = bones.map((b, i) => {
    const tail = b.tail;
    return { i, a: new THREE.Vector3(b.head[0], b.head[1], b.head[2]), b: new THREE.Vector3(tail[0], tail[1], tail[2]) };
  });

  const indices = new Array(n * maxInfluences).fill(0);
  const weights = new Array(n * maxInfluences).fill(0);
  const p = new THREE.Vector3();
  const closest = new THREE.Vector3();
  const line = new THREE.Line3();

  for (let i = 0; i < n; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const scores: Array<{ idx: number; w: number }> = [];
    for (const seg of segments) {
      line.start.copy(seg.a);
      line.end.copy(seg.b);
      line.closestPointToPoint(p, true, closest);
      const d = Math.max(closest.distanceTo(p), 1e-4);
      const w = 1 / Math.pow(d, sharpness);
      scores.push({ idx: seg.i, w });
    }
    scores.sort((a, b) => b.w - a.w);
    let sum = 0;
    for (let k = 0; k < maxInfluences; k++) {
      const s = scores[k];
      indices[i * maxInfluences + k] = s.idx;
      weights[i * maxInfluences + k] = s.w;
      sum += s.w;
    }
    if (sum <= 0) {
      weights[i * maxInfluences] = 1;
    } else {
      for (let k = 0; k < maxInfluences; k++) weights[i * maxInfluences + k] /= sum;
    }
  }
  return { indices, weights };
}

export function paintWeights(
  skin: { indices: number[]; weights: number[] },
  geometry: THREE.BufferGeometry,
  boneDefs: BoneData[],
  boneId: string,
  worldPoint: THREE.Vector3,
  radius: number,
  mode: 'add' | 'remove' | 'smooth',
  matrixWorld: THREE.Matrix4
): boolean {
  const boneIdx = boneDefs.findIndex((b) => b.id === boneId);
  if (boneIdx < 0) return false;
  const inv = new THREE.Matrix4().copy(matrixWorld).invert();
  const local = worldPoint.clone().applyMatrix4(inv);
  const pos = geometry.attributes.position.array as Float32Array;
  const n = geometry.attributes.position.count;
  const K = 4;
  let touched = false;
  const { indices, weights } = skin;

  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3] - local.x;
    const dy = pos[i * 3 + 1] - local.y;
    const dz = pos[i * 3 + 2] - local.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > radius * radius) continue;
    const d = Math.sqrt(d2);
    const t = 1 - d / radius;
    const w = t * t * (3 - 2 * t);
    const base = i * K;

    if (mode === 'smooth') {
      let avg = 0;
      for (let k = 0; k < K; k++) avg += weights[base + k];
      for (let k = 0; k < K; k++) {
        weights[base + k] += (avg / K - weights[base + k]) * w * 0.5;
      }
    } else {
      let target = -1;
      for (let k = 0; k < K; k++) if (indices[base + k] === boneIdx) { target = k; break; }
      if (mode === 'add') {
        if (target < 0) {
          let minK = 0;
          for (let k = 1; k < K; k++) if (weights[base + k] < weights[base + minK]) minK = k;
          target = minK;
          indices[base + target] = boneIdx;
        }
        weights[base + target] += (1 - weights[base + target]) * w * 0.7;
      } else {
        if (target >= 0) {
          weights[base + target] *= 1 - w * 0.7;
        }
      }
    }

    let sum = 0;
    for (let k = 0; k < K; k++) sum += weights[base + k];
    if (sum > 0) for (let k = 0; k < K; k++) weights[base + k] /= sum;
    touched = true;
  }
  return touched;
}

export function weightsToAttributes(
  geometry: THREE.BufferGeometry,
  skin: { indices: number[]; weights: number[] }
): void {
  const n = geometry.attributes.position.count;
  const K = 4;
  const idxAttr = new Uint16Array(n * K);
  const wAttr = new Float32Array(n * K);
  for (let i = 0; i < n * K; i++) {
    idxAttr[i] = skin.indices[i] || 0;
    wAttr[i] = skin.weights[i] || 0;
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(idxAttr, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(wAttr, 4));
}

export function boneVisualization(bones: BoneData[]): THREE.Group {
  const group = new THREE.Group();

  const jointMat = new THREE.MeshBasicMaterial({ color: '#ff8a3d', depthTest: false, transparent: true, opacity: 0.95 });
  const boneMat = new THREE.MeshBasicMaterial({ color: '#ff8a3d', transparent: true, opacity: 0.4, depthTest: false });

  for (const def of bones) {
    const joint = new THREE.Mesh(new THREE.SphereGeometry(def.radius * 0.7, 12, 8), jointMat);
    joint.position.set(def.head[0], def.head[1], def.head[2]);
    joint.renderOrder = 998;
    joint.userData.boneId = def.id;
    joint.userData.isJoint = true;
    group.add(joint);

    const a = new THREE.Vector3(...def.head);
    const b = new THREE.Vector3(...def.tail);
    const dir = b.clone().sub(a);
    const len = Math.max(dir.length(), 0.01);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const oct = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), boneMat);
    oct.scale.set(def.radius * 0.6, len / 2, def.radius * 0.6);
    oct.position.copy(mid);
    oct.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    oct.renderOrder = 997;
    oct.userData.boneId = def.id;
    oct.userData.isJoint = false;
    group.add(oct);
  }
  return group;
}

export const FACE_EXPRESSIONS: Record<string, Record<string, number>> = {
  neutre: { boucheOuverte: 0, sourire: 0, yeuxFermes: 0 },
  heureux: { boucheOuverte: 0.25, sourire: 0.9, yeuxFermes: 0.15 },
  triste: { boucheOuverte: 0, sourire: -0.5, yeuxFermes: 0.1 },
  surpris: { boucheOuverte: 0.9, sourire: 0.1, yeuxFermes: -0.3 },
  colere: { boucheOuverte: 0.1, sourire: -0.7, yeuxFermes: -0.2 },
  fatigue: { boucheOuverte: 0.15, sourire: -0.2, yeuxFermes: 0.8 }
};
