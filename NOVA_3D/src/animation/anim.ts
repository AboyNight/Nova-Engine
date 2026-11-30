import * as THREE from 'three';
import type { AnimationClipData, AnimChannel, AnimKey } from '../core/types';

export interface AnimTargets {
  bones: Map<string, THREE.Bone>;
  objects: Map<string, THREE.Object3D>;
  meshesWithMorphs: Map<string, THREE.Mesh>;
}

export const OBJ_PREFIX = 'obj:';

export function parseTarget(target: string): { kind: 'bone' | 'object'; id: string } {
  if (target.startsWith(OBJ_PREFIX)) return { kind: 'object', id: target.slice(OBJ_PREFIX.length) };
  return { kind: 'bone', id: target };
}

export function isMorphProperty(p: string): boolean {
  return p.startsWith('morph:');
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sampleKeys(keys: AnimKey[], t: number): number[] | null {
  if (keys.length === 0) return null;
  if (t <= keys[0].t) return keys[0].value;
  if (t >= keys[keys.length - 1].t) return keys[keys.length - 1].value;
  for (let i = 0; i < keys.length - 1; i++) {
    const k0 = keys[i];
    const k1 = keys[i + 1];
    if (t >= k0.t && t <= k1.t) {
      const span = k1.t - k0.t;
      const f = span <= 1e-9 ? 0 : (t - k0.t) / span;
      const smooth = f * f * (3 - 2 * f);
      const dim = k0.value.length;
      const out = new Array(dim);
      if (dim === 4) {
        const qa = new THREE.Quaternion(k0.value[0], k0.value[1], k0.value[2], k0.value[3]);
        const qb = new THREE.Quaternion(k1.value[0], k1.value[1], k1.value[2], k1.value[3]);
        qa.slerp(qb, smooth).toArray(out);
      } else {
        for (let d = 0; d < dim; d++) out[d] = lerp(k0.value[d], k1.value[d], smooth);
      }
      return out;
    }
  }
  return keys[keys.length - 1].value;
}

export function setKey(channel: AnimChannel, t: number, value: number[]): void {
  const existing = channel.keys.find((k) => Math.abs(k.t - t) < 1e-4);
  if (existing) {
    existing.value = value.slice();
  } else {
    channel.keys.push({ t, value: value.slice() });
    channel.keys.sort((a, b) => a.t - b.t);
  }
}

export function removeKeyAt(channel: AnimChannel, t: number): void {
  channel.keys = channel.keys.filter((k) => Math.abs(k.t - t) > 1e-4);
}

export class AnimationEngine {
  playing = false;
  time = 0;
  duration = 3;
  loop = true;

  constructor(public clips: AnimationClipData[]) { }

  currentClip(): AnimationClipData | null {
    return this.clips[0] || null;
  }

  play(): void { this.playing = true; }
  pause(): void { this.playing = false; }
  stop(): void { this.playing = false; this.time = 0; }

  ensureClip(name = 'Animation 1', duration = 3): AnimationClipData {
    if (this.clips.length === 0) {
      this.clips.push({ id: 'anim-1', name, duration, channels: [] });
    }
    return this.clips[0];
  }

  getChannel(clip: AnimationClipData, boneId: string, property: string, create: boolean): AnimChannel | null {
    let ch = clip.channels.find((c) => c.boneId === boneId && c.property === property);
    if (!ch && create) {
      ch = { boneId, property: property as AnimChannel['property'], keys: [] };
      clip.channels.push(ch);
    }
    return ch || null;
  }

  applyPose(clip: AnimationClipData | null, t: number, targets: AnimTargets, restPose: Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>): void {
    if (!clip) return;
    for (const ch of clip.channels) {
      if (isMorphProperty(ch.property)) continue;
      const value = sampleKeys(ch.keys, t);
      if (!value) continue;
      const { kind, id } = parseTarget(ch.boneId);
      const target: THREE.Object3D | undefined =
        kind === 'bone' ? targets.bones.get(id) : targets.objects.get(id);
      if (!target) continue;

      if (ch.property === 'rotation') {
        target.quaternion.set(value[0], value[1], value[2], value[3]);
      } else if (ch.property === 'position') {
        target.position.set(value[0], value[1], value[2]);
      }
    }
    for (const [objId, mesh] of targets.meshesWithMorphs) {
      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (!dict || !influences) continue;
      for (const [morphName, idx] of Object.entries(dict)) {
        const ch = clip.channels.find((c) => c.boneId === `obj:${objId}` && c.property === `morph:${morphName}`);
        if (!ch) continue;
        const v = sampleKeys(ch.keys, t);
        if (v && idx < influences.length) influences[idx] = v[0];
      }
    }
    void restPose;
  }

  buildThreeClips(resolveName: (kind: 'bone' | 'object', id: string) => string): THREE.AnimationClip[] {
    const clip = this.currentClip();
    if (!clip || clip.channels.length === 0) return [];
    const tracks: THREE.KeyframeTrack[] = [];
    for (const ch of clip.channels) {
      if (ch.keys.length === 0) continue;
      const times = ch.keys.map((k) => k.t);
      const { kind, id } = parseTarget(ch.boneId);

      if (isMorphProperty(ch.property)) {
        continue;
      }

      const name = resolveName(kind, id);
      if (ch.property === 'rotation') {
        const values: number[] = [];
        for (const k of ch.keys) values.push(...k.value);
        tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
      } else if (ch.property === 'position') {
        const values: number[] = [];
        for (const k of ch.keys) values.push(...k.value);
        tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, values));
      }
    }
    return [new THREE.AnimationClip(clip.name || 'NOVA', clip.duration, tracks)];
  }

  buildMorphTracks(meshId: string, mesh: THREE.Mesh, resolveName: (kind: 'bone' | 'object', id: string) => string): THREE.KeyframeTrack[] {
    const clip = this.currentClip();
    if (!clip || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return [];
    const dict = mesh.morphTargetDictionary;
    const order = Object.entries(dict).sort((a, b) => a[1] - b[1]);
    const morphChannels = clip.channels.filter(
      (c) => c.boneId === `obj:${meshId}` && isMorphProperty(c.property)
    );
    if (morphChannels.length === 0) return [];
    const timeSet = new Set<number>();
    for (const ch of morphChannels) for (const k of ch.keys) timeSet.add(Math.round(k.t * 1000) / 1000);
    const times = [...timeSet].sort((a, b) => a - b);
    const values: number[] = [];
    for (const t of times) {
      const frame = new Array(order.length).fill(0);
      for (const ch of morphChannels) {
        const morphName = ch.property.slice(6);
        const idx = dict[morphName];
        if (idx === undefined) continue;
        const v = sampleKeys(ch.keys, t);
        frame[idx] = v ? v[0] : 0;
      }
      values.push(...frame);
    }
    return [new THREE.NumberKeyframeTrack(`${resolveName('object', meshId)}.morphTargetInfluences`, times, values)];
  }
}

/* ================= presets d'animation ================= */

function qFromEuler(x: number, y: number, z: number): number[] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  return q.toArray();
}

export function generateWalkClip(duration = 1.1): AnimationClipData {
  const channels: AnimChannel[] = [];
  const ch = (boneId: string, property: 'rotation' | 'position'): AnimChannel => {
    const c: AnimChannel = { boneId, property, keys: [] };
    channels.push(c);
    return c;
  };
  const steps = 8;
  const TAU = Math.PI * 2;

  const rot = (bone: string, fn: (t: number) => number[]) => {
    const c = ch(bone, 'rotation');
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * duration;
      c.keys.push({ t, value: fn(i / steps) });
    }
  };

  rot('cuisseG', (u) => qFromEuler(Math.sin(u * TAU) * 0.6, 0, 0));
  rot('cuisseD', (u) => qFromEuler(-Math.sin(u * TAU) * 0.6, 0, 0));
  rot('tibiaG', (u) => qFromEuler(Math.max(0, -Math.sin(u * TAU + 1.2)) * 0.9, 0, 0));
  rot('tibiaD', (u) => qFromEuler(Math.max(0, Math.sin(u * TAU + 1.2)) * 0.9, 0, 0));
  rot('brasG', (u) => qFromEuler(-Math.sin(u * TAU) * 0.45, 0, 0.08));
  rot('brasD', (u) => qFromEuler(Math.sin(u * TAU) * 0.45, 0, -0.08));
  rot('avantbrasG', (u) => qFromEuler(-0.2 + Math.max(0, Math.sin(u * TAU)) * 0.35, 0, 0));
  rot('avantbrasD', (u) => qFromEuler(-0.2 + Math.max(0, -Math.sin(u * TAU)) * 0.35, 0, 0));
  rot('tete', (u) => qFromEuler(Math.sin(u * TAU * 2) * 0.03, Math.sin(u * TAU) * 0.06, 0));

  const body = ch('bassin', 'position');
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = u * duration;
    body.keys.push({ t, value: [0, Math.abs(Math.sin(u * TAU)) * 0.02, 0] });
  }

  return { id: `anim-${Date.now()}`, name: 'Marche', duration, channels };
}

export function generateRunClip(): AnimationClipData {
  const clip = generateWalkClip(0.7);
  clip.name = 'Course';
  for (const c of clip.channels) {
    if (c.property !== 'rotation') continue;
    for (const k of c.keys) {
      for (let d = 0; d < 3; d++) k.value[d] *= 1.7;
    }
  }
  return clip;
}

export function generateJumpClip(duration = 1.4): AnimationClipData {
  const channels: AnimChannel[] = [];
  const body: AnimChannel = { boneId: 'bassin', property: 'position', keys: [] };
  const thighL: AnimChannel = { boneId: 'cuisseG', property: 'rotation', keys: [] };
  const thighR: AnimChannel = { boneId: 'cuisseD', property: 'rotation', keys: [] };
  const shinL: AnimChannel = { boneId: 'tibiaG', property: 'rotation', keys: [] };
  const shinR: AnimChannel = { boneId: 'tibiaD', property: 'rotation', keys: [] };
  const armL: AnimChannel = { boneId: 'brasG', property: 'rotation', keys: [] };
  const armR: AnimChannel = { boneId: 'brasD', property: 'rotation', keys: [] };
  channels.push(body, thighL, thighR, shinL, shinR, armL, armR);

  const frames: Array<[number, number, number, number, number, number, number, number]> = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0.3, -0.12, 0.7, 0.7, 0.9, 0.9, -0.4, -0.4],
    [0.55, 0.22, 0.25, 0.25, 0.2, 0.2, -2.4, -2.4],
    [0.8, 0.05, 0.15, 0.15, 0.35, 0.35, -1.2, -1.2],
    [1.0, -0.1, 0.6, 0.6, 0.8, 0.8, -0.5, -0.5],
    [1.4, 0, 0, 0, 0, 0, 0, 0]
  ];
  const [b, tl, tr, sl, sr, al, ar] = [body, thighL, thighR, shinL, shinR, armL, armR];
  for (const f of frames) {
    const t = f[0] * duration / 1.4;
    b.keys.push({ t, value: [0, f[1], 0] });
    tl.keys.push({ t, value: qFromEuler(-f[2], 0, 0) });
    tr.keys.push({ t, value: qFromEuler(-f[3], 0, 0) });
    sl.keys.push({ t, value: qFromEuler(f[4], 0, 0) });
    sr.keys.push({ t, value: qFromEuler(f[5], 0, 0) });
    al.keys.push({ t, value: qFromEuler(f[6], 0, 0) });
    ar.keys.push({ t, value: qFromEuler(f[7], 0, 0) });
  }
  return { id: `anim-${Date.now()}`, name: 'Saut', duration, channels };
}

export function generateBreathClip(duration = 3): AnimationClipData {
  const channels: AnimChannel[] = [];
  const spine: AnimChannel = { boneId: 'colonne', property: 'rotation', keys: [] };
  const armL: AnimChannel = { boneId: 'brasG', property: 'rotation', keys: [] };
  const armR: AnimChannel = { boneId: 'brasD', property: 'rotation', keys: [] };
  channels.push(spine, armL, armR);
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const t = u * duration;
    const wave = Math.sin(u * Math.PI * 2);
    spine.keys.push({ t, value: qFromEuler(wave * 0.03, 0, 0) });
    armL.keys.push({ t, value: qFromEuler(wave * 0.06, 0, 0.06) });
    armR.keys.push({ t, value: qFromEuler(wave * 0.06, 0, -0.06) });
  }
  return { id: `anim-${Date.now()}`, name: 'Respiration', duration, channels };
}

export function generateWaveClip(duration = 1.6): AnimationClipData {
  const channels: AnimChannel[] = [];
  const upper: AnimChannel = { boneId: 'brasD', property: 'rotation', keys: [] };
  const fore: AnimChannel = { boneId: 'avantbrasD', property: 'rotation', keys: [] };
  channels.push(upper, fore);
  for (let i = 0; i <= 10; i++) {
    const u = i / 10;
    const t = u * duration;
    upper.keys.push({ t, value: qFromEuler(0, 0, -2.4 + Math.min(u * 4, 1) * 0.2) });
    fore.keys.push({ t, value: qFromEuler(0, 0, Math.sin(u * Math.PI * 4) * 0.45) });
  }
  return { id: `anim-${Date.now()}`, name: 'Salut de la main', duration, channels };
}

export function generateSpinClip(duration = 2): AnimationClipData {
  const body: AnimChannel = { boneId: 'bassin', property: 'rotation', keys: [] };
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    body.keys.push({ t: u * duration, value: qFromEuler(0, u * Math.PI * 2, 0) });
  }
  return { id: `anim-${Date.now()}`, name: 'Rotation', duration, channels: [body] };
}

export function generateHeadClip(duration = 2): AnimationClipData {
  const head: AnimChannel = { boneId: 'tete', property: 'rotation', keys: [] };
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    head.keys.push({ t: u * duration, value: qFromEuler(Math.sin(u * Math.PI * 2) * 0.25, Math.sin(u * Math.PI * 2 + 1) * 0.35, 0) });
  }
  return { id: `anim-${Date.now()}`, name: 'Mouvement de tête', duration, channels: [head] };
}

export function generateSpinObjectClip(objectId: string, axis: 'x' | 'y' | 'z', duration = 2): AnimationClipData {
  const ch: AnimChannel = { boneId: `obj:${objectId}`, property: 'rotation', keys: [] };
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const e: [number, number, number] = axis === 'x' ? [u * Math.PI * 2, 0, 0] : axis === 'y' ? [0, u * Math.PI * 2, 0] : [0, 0, u * Math.PI * 2];
    ch.keys.push({ t: u * duration, value: qFromEuler(e[0], e[1], e[2]) });
  }
  return { id: `anim-${Date.now()}`, name: 'Rotation mécanique', duration, channels: [ch] };
}

export function generateBlinkClip(meshId: string, duration = 3): AnimationClipData {
  const ch: AnimChannel = { boneId: `obj:${meshId}`, property: 'morph:yeuxFermes', keys: [] };
  const frames: Array<[number, number]> = [[0, 0], [0.4, 0], [0.45, 1], [0.5, 0], [1.9, 0], [1.95, 1], [2.0, 0], [3, 0]];
  for (const [u, v] of frames) {
    ch.keys.push({ t: u * duration / 3, value: [v] });
  }
  return { id: `anim-${Date.now()}`, name: 'Clignement des yeux', duration, channels: [ch] };
}

export function generateTalkClip(meshId: string, duration = 2): AnimationClipData {
  const ch: AnimChannel = { boneId: `obj:${meshId}`, property: 'morph:boucheOuverte', keys: [] };
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    ch.keys.push({ t: u * duration, value: [Math.abs(Math.sin(u * Math.PI * 6)) * 0.8] });
  }
  return { id: `anim-${Date.now()}`, name: 'Parole (bouche)', duration, channels: [ch] };
}

export const PRESET_LIST = [
  { id: 'marche', label: 'Marche' },
  { id: 'course', label: 'Course' },
  { id: 'saut', label: 'Saut' },
  { id: 'rotation', label: 'Rotation du corps' },
  { id: 'tete', label: 'Mouvement de tête' },
  { id: 'bras', label: 'Salut de la main' },
  { id: 'respiration', label: 'Respiration' },
  { id: 'clignement', label: 'Clignement des yeux' },
  { id: 'parole', label: 'Parole (bouche)' }
];
