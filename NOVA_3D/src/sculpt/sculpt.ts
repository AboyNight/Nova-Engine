import * as THREE from 'three';

export type BrushKind =
  | 'draw' | 'subtract' | 'smooth' | 'flatten' | 'grab'
  | 'inflate' | 'crease' | 'pinch' | 'detail' | 'erase';

export const BRUSH_LABELS: Record<BrushKind, string> = {
  draw: 'Ajouter du volume',
  subtract: 'Retirer du volume',
  smooth: 'Lisser',
  flatten: 'Aplatir',
  grab: 'Déplacer la surface',
  inflate: 'Gonfler',
  crease: 'Creuser / Pincer',
  pinch: 'Pincer',
  detail: 'Ajouter des détails (relief fin)',
  erase: 'Effacer les modifications'
};

export const BRUSH_HINTS: Record<BrushKind, string> = {
  draw: 'Fait grossir la surface dans la direction des normales. Idéal pour former un nez, des muscles.',
  subtract: 'Enfonce la surface. Idéal pour creuser les orbites des yeux.',
  smooth: 'Adoucit les irrégularités de la surface.',
  flatten: 'Aplatit la zone vers un plan moyen. Idéal pour les plis de vêtements.',
  grab: 'Tire la surface dans la direction du déplacement de la souris. Idéal pour la mâchoire, les oreilles.',
  inflate: 'Gonfle la zone comme un ballon, en suivant chaque normale.',
  crease: 'Creuse une ligne nette. Idéal pour les plis et les délimitations musculaires.',
  pinch: 'Rapproche les points vers le centre du pinceau. Idéal pour les lèvres.',
  detail: 'Ajoute un léger relief aléatoire (texture de peau, grain).',
  erase: 'Restaure la géométrie telle qu\'elle était au début du trait de pinceau.'
};

export interface BrushSettings {
  size: number;
  strength: number;
  symmetry: 'X' | 'Y' | 'Z' | 'none';
  smoothing: number;
}

export const DEFAULT_BRUSH_SETTINGS: BrushSettings = {
  size: 0.35,
  strength: 0.5,
  symmetry: 'X',
  smoothing: 0.3
};

export interface StrokeSnapshot {
  positions: Float32Array;
}

export class SculptEngine {
  private geometry: THREE.BufferGeometry | null = null;
  private mesh: THREE.Mesh | null = null;
  private strokeSnapshot: StrokeSnapshot | null = null;
  private neighbors: Int32Array | null = null;
  private neighborStart: Int32Array | null = null;
  private vertexCount = 0;

  beginStroke(mesh: THREE.Mesh): void {
    this.mesh = mesh;
    this.geometry = mesh.geometry as THREE.BufferGeometry;
    const pos = this.geometry.attributes.position;
    this.vertexCount = pos.count;
    this.strokeSnapshot = { positions: (pos.array as Float32Array).slice() };
  }

  endStroke(): void {
    this.strokeSnapshot = null;
    this.mesh = null;
    this.geometry = null;
  }

  hasActiveStroke(): boolean {
    return this.strokeSnapshot !== null;
  }

  applyBrush(
    kind: BrushKind,
    worldPoint: THREE.Vector3,
    camera: THREE.Camera,
    settings: BrushSettings,
    pointerDeltaScreen: THREE.Vector2,
    grabOffset: THREE.Vector3 | null
  ): void {
    if (!this.mesh || !this.geometry || !this.strokeSnapshot) return;
    const mesh = this.mesh;
    mesh.updateWorldMatrix(true, false);
    const inverse = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
    const local = worldPoint.clone().applyMatrix4(inverse);
    const radius = settings.size;

    const symPoints: THREE.Vector3[] = [];
    if (settings.symmetry !== 'none') {
      const s = local.clone();
      const axis = settings.symmetry.toLowerCase() as 'x' | 'y' | 'z';
      s[axis] = -s[axis];
      symPoints.push(s);
    }

    this.applyAtPoint(kind, local, radius, settings, camera, pointerDeltaScreen, grabOffset, inverse, mesh.matrixWorld);
    for (const sp of symPoints) {
      this.applyAtPoint(kind, sp, radius, settings, camera, pointerDeltaScreen, grabOffset, inverse, mesh.matrixWorld);
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingBox();
    this.geometry.computeBoundingSphere();
  }

  private applyAtPoint(
    kind: BrushKind,
    localPoint: THREE.Vector3,
    radius: number,
    settings: BrushSettings,
    camera: THREE.Camera,
    pointerDelta: THREE.Vector2,
    grabOffset: THREE.Vector3 | null,
    inverse: THREE.Matrix4,
    worldMatrix: THREE.Matrix4
  ): void {
    const g = this.geometry!;
    const pos = g.attributes.position.array as Float32Array;
    const n = this.vertexCount;
    const r2 = radius * radius;
    let nx = 0, ny = 0, nz = 0, count = 0;
    const inside: number[] = [];
    const weights: number[] = [];

    if (!g.boundingSphere) g.computeBoundingSphere();

    for (let i = 0; i < n; i++) {
      const dx = pos[i * 3] - localPoint.x;
      const dy = pos[i * 3 + 1] - localPoint.y;
      const dz = pos[i * 3 + 2] - localPoint.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 <= r2) {
        const d = Math.sqrt(d2);
        const t = 1 - d / radius;
        const w = t * t * (3 - 2 * t);
        inside.push(i);
        weights.push(w);
        nx += dx; ny += dy; nz += dz;
        count++;
      }
    }
    if (count === 0) return;

    if (kind === 'smooth') {
      this.ensureNeighbors(g);
      const iterations = 1 + Math.round(settings.smoothing * 2);
      for (let it = 0; it < iterations; it++) {
        const snapshot = pos.slice();
        for (let k = 0; k < inside.length; k++) {
          const i = inside[k];
          const w = weights[k] * settings.strength;
          const nb = this.neighborsOf(i);
          if (!nb.length) continue;
          let sx = 0, sy = 0, sz = 0;
          for (const j of nb) {
            sx += snapshot[j * 3]; sy += snapshot[j * 3 + 1]; sz += snapshot[j * 3 + 2];
          }
          sx /= nb.length; sy /= nb.length; sz /= nb.length;
          pos[i * 3] += (sx - snapshot[i * 3]) * w;
          pos[i * 3 + 1] += (sy - snapshot[i * 3 + 1]) * w;
          pos[i * 3 + 2] += (sz - snapshot[i * 3 + 2]) * w;
        }
      }
      return;
    }

    if (kind === 'erase') {
      const snap = this.strokeSnapshot!.positions;
      for (let k = 0; k < inside.length; k++) {
        const i = inside[k];
        const w = weights[k];
        pos[i * 3] = pos[i * 3] * (1 - w) + snap[i * 3] * w;
        pos[i * 3 + 1] = pos[i * 3 + 1] * (1 - w) + snap[i * 3 + 1] * w;
        pos[i * 3 + 2] = pos[i * 3 + 2] * (1 - w) + snap[i * 3 + 2] * w;
      }
      return;
    }

    if (kind === 'grab') {
      let delta: THREE.Vector3;
      if (grabOffset) {
        delta = grabOffset.clone();
      } else {
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        camera.getWorldDirection(right);
        right.cross(camera.up).normalize();
        up.copy(camera.up);
        delta = right.multiplyScalar(pointerDelta.x * radius * 1.2)
          .add(up.multiplyScalar(-pointerDelta.y * radius * 1.2));
        delta.applyMatrix4(new THREE.Matrix4().copy(worldMatrix).extractRotation(inverse.clone().invert()).invert());
      }
      for (let k = 0; k < inside.length; k++) {
        const i = inside[k];
        const w = weights[k] * settings.strength;
        pos[i * 3] += delta.x * w;
        pos[i * 3 + 1] += delta.y * w;
        pos[i * 3 + 2] += delta.z * w;
      }
      return;
    }

    const avgNormal = new THREE.Vector3(nx, ny, nz);
    if (avgNormal.lengthSq() < 1e-12) return;
    avgNormal.normalize();
    const gNormal = avgNormal.clone().applyMatrix4(new THREE.Matrix4().extractRotation(worldMatrix)).normalize();

    for (let k = 0; k < inside.length; k++) {
      const i = inside[k];
      const w = weights[k] * settings.strength;
      const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];

      switch (kind) {
        case 'draw': {
          pos[i * 3] = px + gNormal.x * radius * 0.12 * w;
          pos[i * 3 + 1] = py + gNormal.y * radius * 0.12 * w;
          pos[i * 3 + 2] = pz + gNormal.z * radius * 0.12 * w;
          break;
        }
        case 'subtract': {
          pos[i * 3] = px - gNormal.x * radius * 0.12 * w;
          pos[i * 3 + 1] = py - gNormal.y * radius * 0.12 * w;
          pos[i * 3 + 2] = pz - gNormal.z * radius * 0.12 * w;
          break;
        }
        case 'inflate': {
          const vx = px - localPoint.x, vy = py - localPoint.y, vz = pz - localPoint.z;
          const l = Math.hypot(vx, vy, vz) || 1;
          pos[i * 3] = px + (vx / l) * radius * 0.1 * w;
          pos[i * 3 + 1] = py + (vy / l) * radius * 0.1 * w;
          pos[i * 3 + 2] = pz + (vz / l) * radius * 0.1 * w;
          break;
        }
        case 'flatten': {
          const dist = (px - localPoint.x) * gNormal.x + (py - localPoint.y) * gNormal.y + (pz - localPoint.z) * gNormal.z;
          pos[i * 3] = px - gNormal.x * dist * 0.6 * w;
          pos[i * 3 + 1] = py - gNormal.y * dist * 0.6 * w;
          pos[i * 3 + 2] = pz - gNormal.z * dist * 0.6 * w;
          break;
        }
        case 'crease': {
          const vx = px - localPoint.x, vy = py - localPoint.y, vz = pz - localPoint.z;
          const l = Math.hypot(vx, vy, vz) || 1;
          const inward = -gNormal.x * radius * 0.18 * w;
          pos[i * 3] = px + gNormal.x * inward - (vx / l) * radius * 0.05 * w;
          pos[i * 3 + 1] = py + gNormal.y * inward - (vy / l) * radius * 0.05 * w;
          pos[i * 3 + 2] = pz + gNormal.z * inward - (vz / l) * radius * 0.05 * w;
          break;
        }
        case 'pinch': {
          const vx = px - localPoint.x, vy = py - localPoint.y, vz = pz - localPoint.z;
          pos[i * 3] = px - vx * 0.25 * w;
          pos[i * 3 + 1] = py - vy * 0.25 * w;
          pos[i * 3 + 2] = pz - vz * 0.25 * w;
          break;
        }
        case 'detail': {
          const n1 = Math.sin(i * 12.9898 + px * 7.7) * 0.5;
          const n2 = Math.sin(i * 78.233 + py * 3.1) * 0.5;
          const n3 = Math.sin(i * 39.425 + pz * 5.3) * 0.5;
          pos[i * 3] = px + gNormal.x * (n1 + 0.5) * radius * 0.02 * w;
          pos[i * 3 + 1] = py + gNormal.y * (n2 + 0.5) * radius * 0.02 * w;
          pos[i * 3 + 2] = pz + gNormal.z * (n3 + 0.5) * radius * 0.02 * w;
          break;
        }
      }
    }
  }

  private neighborCacheGeo: THREE.BufferGeometry | null = null;

  private ensureNeighbors(g: THREE.BufferGeometry): void {
    if (this.neighborCacheGeo === g && this.neighbors && this.neighborStart) return;
    const index = g.index;
    const n = g.attributes.position.count;
    const sets: Set<number>[] = new Array(n);
    for (let i = 0; i < n; i++) sets[i] = new Set();
    if (index) {
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
        sets[a].add(b); sets[a].add(c);
        sets[b].add(a); sets[b].add(c);
        sets[c].add(a); sets[c].add(b);
      }
    } else {
      const posCount = n;
      for (let t = 0; t < posCount; t += 3) {
        const a = t, b = t + 1, c = t + 2;
        sets[a].add(b); sets[a].add(c);
        sets[b].add(a); sets[b].add(c);
        sets[c].add(a); sets[c].add(b);
      }
    }
    let total = 0;
    for (let i = 0; i < n; i++) total += sets[i].size;
    this.neighbors = new Int32Array(total);
    this.neighborStart = new Int32Array(n + 1);
    let o = 0;
    for (let i = 0; i < n; i++) {
      this.neighborStart[i] = o;
      for (const j of sets[i]) this.neighbors[o++] = j;
    }
    this.neighborStart[n] = o;
    this.neighborCacheGeo = g;
  }

  private neighborsOf(i: number): number[] {
    if (!this.neighbors || !this.neighborStart) return [];
    const s = this.neighborStart[i];
    const e = this.neighborStart[i + 1];
    const out: number[] = [];
    for (let k = s; k < e; k++) out.push(this.neighbors[k]);
    return out;
  }
}

export function brushCursorMesh(): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const m = new THREE.MeshBasicMaterial({ color: '#ff8a3d', transparent: true, opacity: 0.25, depthTest: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 999;
  mesh.visible = false;
  return mesh;
}
