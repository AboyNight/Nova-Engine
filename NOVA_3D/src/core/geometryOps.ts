import * as THREE from 'three';
import { toIndexed } from './shapes';

/* ============ helpers ============ */

export function ensureIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const gi = toIndexed(g);
  if (!gi.attributes.normal) gi.computeVertexNormals();
  return gi;
}

export function posArray(g: THREE.BufferGeometry): Float32Array {
  return g.attributes.position.array as Float32Array;
}

export function vertexCount(g: THREE.BufferGeometry): number {
  return g.attributes.position.count;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export interface EdgeMap {
  edges: Map<string, number[]>;
}

export function buildEdgeMap(index: THREE.BufferAttribute | null, triCount: number): EdgeMap {
  const edges = new Map<string, number[]>();
  if (!index) return { edges };
  for (let t = 0; t < triCount; t++) {
    const a = index.getX(t * 3);
    const b = index.getX(t * 3 + 1);
    const c = index.getX(t * 3 + 2);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(u, v);
      const arr = edges.get(k);
      if (arr) arr.push(t);
      else edges.set(k, [t]);
    }
  }
  return { edges };
}

export function triangleNormal(p: Float32Array, ia: number, ib: number, ic: number, out: THREE.Vector3): THREE.Vector3 {
  const ax = p[ia * 3], ay = p[ia * 3 + 1], az = p[ia * 3 + 2];
  const bx = p[ib * 3], by = p[ib * 3 + 1], bz = p[ib * 3 + 2];
  const cx = p[ic * 3], cy = p[ic * 3 + 1], cz = p[ic * 3 + 2];
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const l = Math.hypot(nx, ny, nz) || 1;
  out.set(nx / l, ny / l, nz / l);
  return out;
}

/* ============ sélection de faces (groupe coplanaire connecté) ============ */

export function faceGroupFromPick(
  g: THREE.BufferGeometry,
  faceIndex: number,
  normalThreshold = 0.92
): Set<number> {
  const index = g.index;
  if (!index) return new Set([faceIndex]);
  const p = posArray(g);
  const triCount = index.count / 3;
  const { edges } = buildEdgeMap(index, triCount);

  const n = new THREE.Vector3();
  const ia = index.getX(faceIndex * 3);
  const ib = index.getX(faceIndex * 3 + 1);
  const ic = index.getX(faceIndex * 3 + 2);
  triangleNormal(p, ia, ib, ic, n);

  const group = new Set<number>([faceIndex]);
  const stack = [faceIndex];
  const tmp = new THREE.Vector3();
  while (stack.length > 0) {
    const t = stack.pop()!;
    const ta = index.getX(t * 3), tb = index.getX(t * 3 + 1), tc = index.getX(t * 3 + 2);
    for (const [u, v] of [[ta, tb], [tb, tc], [tc, ta]]) {
      const k = edgeKey(u, v);
      for (const other of edges.get(k) || []) {
        if (group.has(other)) continue;
        const oa = index.getX(other * 3), ob = index.getX(other * 3 + 1), oc = index.getX(other * 3 + 2);
        triangleNormal(p, oa, ob, oc, tmp);
        if (tmp.dot(n) >= normalThreshold) {
          group.add(other);
          stack.push(other);
        }
      }
    }
  }
  return group;
}

function groupBoundaryEdges(
  g: THREE.BufferGeometry,
  group: Set<number>
): Array<[number, number]> {
  const index = g.index!;
  const counts = new Map<string, number>();
  const pairOf = new Map<string, [number, number]>();
  for (const t of group) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      const k = edgeKey(u, v);
      counts.set(k, (counts.get(k) || 0) + 1);
      pairOf.set(k, [u, v]);
    }
  }
  const boundary: Array<[number, number]> = [];
  for (const [k, cnt] of counts) {
    if (cnt === 1) boundary.push(pairOf.get(k)!);
  }
  return boundary;
}

/* ============ extrusion d'un groupe de faces ============ */

export function extrudeFaceGroup(
  geometry: THREE.BufferGeometry,
  group: Set<number>,
  distance: number
): THREE.BufferGeometry {
  let g = ensureIndexed(geometry.clone());
  const welded = weldVertices(g);
  if (welded.index && welded.index.count === g.index!.count) g = welded;
  const index = g.index!;
  const p = posArray(g).slice();
  const vCount = vertexCount(g);

  const groupTris = [...group];
  const groupVerts = new Set<number>();
  for (const t of groupTris) {
    groupVerts.add(index.getX(t * 3));
    groupVerts.add(index.getX(t * 3 + 1));
    groupVerts.add(index.getX(t * 3 + 2));
  }

  const normal = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let n0 = 0;
  {
    const acc = new THREE.Vector3();
    for (const t of groupTris) {
      triangleNormal(p, index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2), tmp);
      acc.add(tmp);
      n0++;
    }
    if (n0 === 0) return g;
    normal.copy(acc.normalize());
  }

  const boundary = groupBoundaryEdges(g, group);

  const remap = new Map<number, number>();
  const newPos: number[] = [];
  for (const v of groupVerts) {
    remap.set(v, vCount + newPos.length / 3);
    newPos.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
  }
  for (let i = 0; i < newPos.length; i += 3) {
    newPos[i] += normal.x * distance;
    newPos[i + 1] += normal.y * distance;
    newPos[i + 2] += normal.z * distance;
  }

  const keptTris: number[] = [];
  for (let t = 0; t < index.count / 3; t++) {
    if (!group.has(t)) {
      keptTris.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
    }
  }

  const capTris: number[] = [];
  for (const t of groupTris) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    capTris.push(remap.get(a)!, remap.get(b)!, remap.get(c)!);
  }

  const sideTris: number[] = [];
  for (const [u, v] of boundary) {
    const u2 = remap.get(u)!;
    const v2 = remap.get(v)!;
    sideTris.push(u, v, v2, u, v2, u2);
  }

  const total = vCount * 3 + newPos.length;
  const out = new Float32Array(total);
  out.set(p, 0);
  out.set(newPos, vCount * 3);
  const allTris = [...keptTris, ...capTris, ...sideTris];
  const newIndex = new Uint32Array(allTris);

  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(out, 3));
  ng.setIndex(new THREE.BufferAttribute(newIndex, 1));
  for (const name of Object.keys(g.attributes)) {
    if (name === 'position') continue;
    const src = g.attributes[name] as THREE.BufferAttribute;
    const dst = new Float32Array(total / 3 * src.itemSize);
    for (let i = 0; i < vCount; i++) {
      for (let c = 0; c < src.itemSize; c++) dst[i * src.itemSize + c] = src.array[i * src.itemSize + c];
    }
    for (const [v, nv] of remap) {
      for (let c = 0; c < src.itemSize; c++) dst[nv * src.itemSize + c] = src.array[v * src.itemSize + c];
    }
    ng.setAttribute(name, new THREE.BufferAttribute(dst, src.itemSize));
  }
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ subdivision (Ajouter des détails) ============ */

function posHash(x: number, y: number, z: number, prec: number): string {
  return `${Math.round(x * prec)}_${Math.round(y * prec)}_${Math.round(z * prec)}`;
}

export function subdivideGeometry(g: THREE.BufferGeometry, smoothing = 0.35): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const index = gi.index!;
  const p = posArray(gi);
  const vCount = vertexCount(gi);
  const triCount = index.count / 3;

  const newPositions: number[] = Array.from(p);
  const newIndex: number[] = [];
  const cache = new Map<string, number>();

  const midOf = (a: number, b: number): number => {
    const k = edgeKey(a, b);
    const hit = cache.get(k);
    if (hit !== undefined) return hit;
    const id = newPositions.length / 3;
    newPositions.push(
      (p[a * 3] + p[b * 3]) / 2,
      (p[a * 3 + 1] + p[b * 3 + 1]) / 2,
      (p[a * 3 + 2] + p[b * 3 + 2]) / 2
    );
    cache.set(k, id);
    return id;
  };

  for (let t = 0; t < triCount; t++) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    const ab = midOf(a, b);
    const bc = midOf(b, c);
    const ca = midOf(c, a);
    newIndex.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }

  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(newPositions), 3));
  ng.setIndex(new THREE.BufferAttribute(new Uint32Array(newIndex), 1));
  ng.computeVertexNormals();

  if (smoothing > 0) {
    return smoothGeometry(ng, smoothing, 1);
  }
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ lissage laplacien (Lisser / Arrondir) ============ */

export function smoothGeometry(g: THREE.BufferGeometry, strength: number, iterations: number): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const index = gi.index!;
  const p = posArray(gi);
  const n = vertexCount(gi);

  const neighbors: Set<number>[] = new Array(n);
  for (let i = 0; i < n; i++) neighbors[i] = new Set();
  for (let t = 0; t < index.count / 3; t++) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    neighbors[a].add(b); neighbors[a].add(c);
    neighbors[b].add(a); neighbors[b].add(c);
    neighbors[c].add(a); neighbors[c].add(b);
  }

  let cur = p.slice();
  for (let it = 0; it < iterations; it++) {
    const next = cur.slice();
    for (let i = 0; i < n; i++) {
      const nb = neighbors[i];
      if (nb.size === 0) continue;
      let sx = 0, sy = 0, sz = 0;
      for (const j of nb) {
        sx += cur[j * 3]; sy += cur[j * 3 + 1]; sz += cur[j * 3 + 2];
      }
      sx /= nb.size; sy /= nb.size; sz /= nb.size;
      next[i * 3] = cur[i * 3] + (sx - cur[i * 3]) * strength;
      next[i * 3 + 1] = cur[i * 3 + 1] + (sy - cur[i * 3 + 1]) * strength;
      next[i * 3 + 2] = cur[i * 3 + 2] + (sz - cur[i * 3 + 2]) * strength;
    }
    cur = next;
  }

  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cur), 3));
  if (g.index) ng.setIndex(g.index.clone());
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ soudure de sommets ============ */

export function weldVertices(g: THREE.BufferGeometry, precision = 1e4): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const p = posArray(gi);
  const n = vertexCount(gi);
  const remap = new Map<string, number>();
  const newIndex: number[] = [];
  const newPos: number[] = [];
  const map = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = posHash(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], precision);
    let target = remap.get(k);
    if (target === undefined) {
      target = newPos.length / 3;
      newPos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      remap.set(k, target);
    }
    map.set(i, target);
  }
  const index = gi.index!;
  for (let t = 0; t < index.count / 3; t++) {
    const a = map.get(index.getX(t * 3))!;
    const b = map.get(index.getX(t * 3 + 1))!;
    const c = map.get(index.getX(t * 3 + 2))!;
    if (a !== b && b !== c && a !== c) newIndex.push(a, b, c);
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(newPos), 3));
  ng.setIndex(new THREE.BufferAttribute(new Uint32Array(newIndex), 1));
  for (const name of Object.keys(gi.attributes)) {
    if (name === 'position') continue;
    const src = gi.attributes[name] as THREE.BufferAttribute;
    const dst = new Float32Array(newPos.length / 3 * src.itemSize);
    for (let i = 0; i < n; i++) {
      const t = map.get(i)!;
      for (let c = 0; c < src.itemSize; c++) {
        const sv = src.array[i * src.itemSize + c];
        if (sv !== undefined) dst[t * src.itemSize + c] = sv;
      }
    }
    ng.setAttribute(name, new THREE.BufferAttribute(dst, src.itemSize));
  }
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ réduction de polygones par clustering ============ */

function meanEdgeLength(g: THREE.BufferGeometry): number {
  const index = g.index!;
  const p = posArray(g);
  let sum = 0;
  let cnt = 0;
  for (let t = 0; t < index.count / 3; t++) {
    for (let e = 0; e < 3; e++) {
      const a = index.getX(t * 3 + e);
      const b = index.getX(t * 3 + (e + 1) % 3);
      const dx = p[a * 3] - p[b * 3], dy = p[a * 3 + 1] - p[b * 3 + 1], dz = p[a * 3 + 2] - p[b * 3 + 2];
      sum += Math.sqrt(dx * dx + dy * dy + dz * dz);
      cnt++;
    }
  }
  return cnt === 0 ? 0.01 : Math.max(sum / cnt, 1e-4);
}

export function decimateGeometry(g: THREE.BufferGeometry, factor: number): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const p = posArray(gi);
  const bb = gi.boundingBox || gi.computeBoundingBox();
  if (!bb) return g;
  const size = new THREE.Vector3();
  bb.getSize(size);
  const meanEdge = meanEdgeLength(gi);
  const cell = Math.max(meanEdge * factor * 2, 1e-6);
  const prec = 1 / cell;
  const n = vertexCount(gi);
  const remap = new Map<string, number>();
  const newPos: number[] = [];
  const map = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = posHash(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], prec);
    let target = remap.get(k);
    if (target === undefined) {
      target = newPos.length / 3;
      newPos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      remap.set(k, target);
    }
    map.set(i, target);
  }
  const index = gi.index!;
  const tris: number[] = [];
  for (let t = 0; t < index.count / 3; t++) {
    const a = map.get(index.getX(t * 3))!;
    const b = map.get(index.getX(t * 3 + 1))!;
    const c = map.get(index.getX(t * 3 + 2))!;
    if (a !== b && b !== c && a !== c) tris.push(a, b, c);
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(newPos), 3));
  ng.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ suppression de faces ============ */

export function deleteFaces(g: THREE.BufferGeometry, group: Set<number>): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const index = gi.index!;
  const tris: number[] = [];
  for (let t = 0; t < index.count / 3; t++) {
    if (group.has(t)) continue;
    tris.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  }
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(posArray(gi).slice(), 3));
  ng.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ épaisseur (solidifier) ============ */

export function solidifyGeometry(g: THREE.BufferGeometry, thickness: number): THREE.BufferGeometry {
  const gi = ensureIndexed(g.clone());
  const index = gi.index!;
  const p = posArray(gi).slice();
  const n = vertexCount(gi);

  const vertNormal = new Float32Array(n * 3);
  const tmp = new THREE.Vector3();
  const acc = new THREE.Vector3();
  for (let t = 0; t < index.count / 3; t++) {
    triangleNormal(p, index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2), tmp);
    for (const vi of [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]) {
      vertNormal[vi * 3] += tmp.x;
      vertNormal[vi * 3 + 1] += tmp.y;
      vertNormal[vi * 3 + 2] += tmp.z;
    }
  }
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(vertNormal[i * 3], vertNormal[i * 3 + 1], vertNormal[i * 3 + 2]) || 1;
    vertNormal[i * 3] /= l; vertNormal[i * 3 + 1] /= l; vertNormal[i * 3 + 2] /= l;
  }

  const boundary = new Set<string>();
  const counts = new Map<string, number>();
  const pairOf = new Map<string, [number, number]>();
  for (let t = 0; t < index.count / 3; t++) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    for (const [u, v] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) {
      const k = edgeKey(u, v);
      counts.set(k, (counts.get(k) || 0) + 1);
      pairOf.set(k, [u, v]);
    }
  }
  for (const [k, cnt] of counts) {
    if (cnt === 1) boundary.add(k);
  }

  const innerOffset = new Float32Array(n * 3);
  const openMesh = boundary.size > 0;
  for (let i = 0; i < n; i++) {
    const sign = openMesh ? -1 : -1;
    innerOffset[i * 3] = p[i * 3] + vertNormal[i * 3] * thickness * sign;
    innerOffset[i * 3 + 1] = p[i * 3 + 1] + vertNormal[i * 3 + 1] * thickness * sign;
    innerOffset[i * 3 + 2] = p[i * 3 + 2] + vertNormal[i * 3 + 2] * thickness * sign;
  }

  const origTris: number[] = [];
  const innerTris: number[] = [];
  const innerRemap = new Map<number, number>();
  const vTotal = openMesh ? n * 2 : n;
  for (let i = 0; i < n; i++) {
    innerRemap.set(i, openMesh ? n + i : i);
  }
  for (let t = 0; t < index.count / 3; t++) {
    const a = index.getX(t * 3), b = index.getX(t * 3 + 1), c = index.getX(t * 3 + 2);
    origTris.push(a, b, c);
    if (!openMesh) {
      innerTris.push(a, c, b);
    } else {
      innerTris.push(n + a, n + c, n + b);
    }
  }

  const stitchTris: number[] = [];
  if (openMesh) {
    for (const k of boundary) {
      const [u, v] = pairOf.get(k)!;
      stitchTris.push(u, v, n + v, u, n + v, n + u);
    }
  }

  const total = vTotal * 3;
  const out = new Float32Array(total);
  out.set(p, 0);
  if (openMesh) out.set(innerOffset, n * 3);
  else for (let i = 0; i < n * 3; i++) out[i] = p[i] + vertNormal[i] * thickness;

  const all = [...origTris, ...innerTris, ...stitchTris];
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(out, 3));
  ng.setIndex(new THREE.BufferAttribute(new Uint32Array(all), 1));
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  ng.computeBoundingSphere();
  return ng;
}

/* ============ séparer en parties connectées ============ */

export function splitIntoComponents(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const gi = weldVertices(g, 1e4);
  const index = gi.index!;
  const n = vertexCount(gi);
  const parent = new Array(n).fill(0).map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let t = 0; t < index.count / 3; t++) {
    union(index.getX(t * 3), index.getX(t * 3 + 1));
    union(index.getX(t * 3 + 1), index.getX(t * 3 + 2));
  }
  const groups = new Map<number, Set<number>>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let s = groups.get(r);
    if (!s) { s = new Set(); groups.set(r, s); }
    s.add(i);
  }

  const p = posArray(gi);
  const results: THREE.BufferGeometry[] = [];
  const fullIndex = g.index;
  const origP = posArray(ensureIndexed(g.clone()));
  const origIndex = fullIndex || null;

  for (const verts of groups.values()) {
    if (verts.size === 0) continue;
    const remap = new Map<number, number>();
    const newPos: number[] = [];
    for (const v of verts) {
      remap.set(v, newPos.length / 3);
      newPos.push(origP[v * 3], origP[v * 3 + 1], origP[v * 3 + 2]);
    }
    const tris: number[] = [];
    if (origIndex) {
      for (let t = 0; t < origIndex.count / 3; t++) {
        const a = origIndex.getX(t * 3), b = origIndex.getX(t * 3 + 1), c = origIndex.getX(t * 3 + 2);
        if (verts.has(a) && verts.has(b) && verts.has(c)) {
          tris.push(remap.get(a)!, remap.get(b)!, remap.get(c)!);
        }
      }
    } else {
      const pos = origP;
      for (let t = 0; t < pos.length / 9; t++) {
        const ia = t * 3, ib = t * 3 + 1, ic = t * 3 + 2;
        if (verts.has(ia) && verts.has(ib) && verts.has(ic)) {
          tris.push(remap.get(ia)!, remap.get(ib)!, remap.get(ic)!);
        }
      }
    }
    if (tris.length === 0) continue;
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(new Float32Array(newPos), 3));
    ng.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
    ng.computeVertexNormals();
    ng.computeBoundingBox();
    ng.computeBoundingSphere();
    results.push(ng);
  }
  void p;
  return results;
}

/* ============ appliquer la transformation monde ============ */

export function bakeTransform(g: THREE.BufferGeometry, obj: THREE.Object3D): THREE.BufferGeometry {
  const out = g.clone();
  obj.updateWorldMatrix(true, false);
  out.applyMatrix4(obj.matrixWorld);
  return out;
}
