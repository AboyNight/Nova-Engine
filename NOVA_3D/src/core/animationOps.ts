import * as THREE from 'three';
import type { Manager } from './manager';
import type { AnimationClipData, AnimChannel, AnimKey } from './types';
import {
  setKey, isMorphProperty, parseTarget,
  generateWalkClip, generateRunClip, generateJumpClip, generateBreathClip,
  generateWaveClip, generateSpinClip, generateHeadClip, generateSpinObjectClip,
  generateBlinkClip, generateTalkClip, PRESET_LIST
} from '../animation/anim';
import { FACE_EXPRESSIONS } from '../rig/rig';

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
        for (let d = 0; d < dim; d++) out[d] = k0.value[d] + (k1.value[d] - k0.value[d]) * smooth;
      }
      return out;
    }
  }
  return keys[keys.length - 1].value;
}

export class AnimationOps {
  clips: AnimationClipData[] = [];
  time = 0;
  duration = 3;
  playing = false;
  loop = true;

  constructor(private m: Manager) { }

  currentClip(): AnimationClipData | null {
    return this.clips[0] || null;
  }

  play(): void {
    const clip = this.currentClip();
    if (!clip || clip.channels.length === 0) {
      this.m.toast("Ajoutez d'abord des clés d'animation", 'info');
      return;
    }
    this.playing = true;
    this.m.notify();
  }

  pause(): void {
    this.playing = false;
    this.m.notify();
  }

  stop(): void {
    this.playing = false;
    this.time = 0;
    this.applyPose();
    this.m.notify();
  }

  setTime(t: number): void {
    this.time = Math.max(0, Math.min(this.duration, t));
    this.applyPose();
    this.m.notify();
  }

  setDuration(d: number): void {
    this.duration = Math.max(0.2, d);
    const clip = this.currentClip();
    if (clip) clip.duration = this.duration;
    this.m.dirty = true;
    this.m.notify();
  }

  advance(dt: number): void {
    this.time += dt;
    if (this.time > this.duration) {
      this.time = this.loop ? this.time % this.duration : this.duration;
      if (!this.loop) this.playing = false;
    }
    this.applyPose();
    this.m.notify();
  }

  ensureClip(name = 'Animation 1'): AnimationClipData {
    if (this.clips.length === 0) {
      this.clips.push({ id: 'anim-1', name, duration: this.duration, channels: [] });
    }
    return this.clips[0];
  }

  getChannel(clip: AnimationClipData, target: string, property: string): AnimChannel {
    let ch = clip.channels.find((c) => c.boneId === target && c.property === property);
    if (!ch) {
      ch = { boneId: target, property: property as AnimChannel['property'], keys: [] };
      clip.channels.push(ch);
    }
    return ch;
  }

  applyPose(): void {
    const clip = this.currentClip();
    if (!clip) return;
    const targets = this.m.animTargets;

    for (const ch of clip.channels) {
      if (isMorphProperty(ch.property)) continue;
      const value = sampleKeys(ch.keys, this.time);
      if (!value) continue;
      const { kind, id } = parseTarget(ch.boneId);
      const target = kind === 'bone' ? targets.bones.get(id) : targets.objects.get(id);
      if (!target) continue;
      if (ch.property === 'rotation') target.quaternion.set(value[0], value[1], value[2], value[3]);
      else if (ch.property === 'position') target.position.set(value[0], value[1], value[2]);
    }

    for (const [objId, mesh] of targets.meshesWithMorphs) {
      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (!dict || !influences) continue;
      for (const [morphName, idx] of Object.entries(dict)) {
        const ch = clip.channels.find((c) => c.boneId === `obj:${objId}` && c.property === `morph:${morphName}`);
        if (!ch) continue;
        const v = sampleKeys(ch.keys, this.time);
        if (v && idx < influences.length) influences[idx] = v[0];
      }
    }
  }

  /* ===== clés ===== */

  addKeyOnSelection(): void {
    const clip = this.ensureClip();
    this.m.beginUndoTransaction();
    if (this.m.selectedBone && this.m.boneObjects) {
      const bone = this.m.boneObjects.get(this.m.selectedBone)!;
      const ch = this.getChannel(clip, this.m.selectedBone, 'rotation');
      setKey(ch, this.time, bone.quaternion.toArray());
      this.m.commitUndoTransaction('Clé sur os');
      this.m.toast(`Clé ajoutée sur « ${this.m.rig.boneLabelOf(this.m.selectedBone)} » à ${this.time.toFixed(2)}s`, 'success');
    } else {
      const sel = this.m.selectedObject;
      if (!sel) {
        this.m.toast('Sélectionnez un os (clic sur une articulation) ou un objet', 'info');
        return;
      }
      const ch = this.getChannel(clip, `obj:${sel.id}`, 'rotation');
      setKey(ch, this.time, sel.node.quaternion.toArray());
      const chp = this.getChannel(clip, `obj:${sel.id}`, 'position');
      setKey(chp, this.time, sel.node.position.toArray());
      this.m.commitUndoTransaction('Clé sur objet');
      this.toastSuccess(`Clé d'animation ajoutée sur « ${sel.name} »`);
    }
    this.m.notify();
  }

  private toastSuccess(text: string): void {
    this.m.toast(text, 'success');
  }

  addKeysOnAllBones(): void {
    const clip = this.ensureClip();
    if (!this.m.boneObjects) return;
    this.m.beginUndoTransaction();
    let added = 0;
    for (const [boneId, bone] of this.m.boneObjects) {
      const ch = this.getChannel(clip, boneId, 'rotation');
      setKey(ch, this.time, bone.quaternion.toArray());
      added++;
    }
    this.m.commitUndoTransaction('Clé de pose complète');
    this.m.toast(`Pose enregistrée (${added} os) à ${this.time.toFixed(2)}s`, 'success');
    this.m.notify();
  }

  deleteKeysAtTime(): void {
    const clip = this.currentClip();
    if (!clip) return;
    this.m.beginUndoTransaction();
    for (const ch of clip.channels) {
      ch.keys = ch.keys.filter((k) => Math.abs(k.t - this.time) > 0.02);
    }
    clip.channels = clip.channels.filter((c) => c.keys.length > 0);
    this.m.commitUndoTransaction('Supprimer les clés');
    this.m.notify();
  }

  moveKey(boneId: string, property: string, keyIndex: number, newTime: number): void {
    const clip = this.currentClip();
    if (!clip) return;
    const ch = clip.channels.find((c) => c.boneId === boneId && c.property === property);
    if (!ch || !ch.keys[keyIndex]) return;
    ch.keys[keyIndex].t = Math.max(0, Math.min(this.duration, newTime));
    ch.keys.sort((a, b) => a.t - b.t);
    this.applyPose();
    this.m.dirty = true;
    this.m.notify();
  }

  deleteKey(boneId: string, property: string, keyIndex: number): void {
    const clip = this.currentClip();
    if (!clip) return;
    const ch = clip.channels.find((c) => c.boneId === boneId && c.property === property);
    if (!ch) return;
    ch.keys.splice(keyIndex, 1);
    this.m.dirty = true;
    this.m.notify();
  }

  /* ===== animation en 3 étapes ===== */

  get threeStepWaiting(): boolean {
    return this.m.poseA !== null;
  }

  threeStepCaptureOrGenerate(): void {
    if (!this.m.poseA) {
      this.m.poseA = new Map();
      if (this.m.boneObjects) {
        for (const [id, b] of this.m.boneObjects) this.m.poseA.set(id, b.quaternion.clone());
      }
      this.m.toast('Étape 1 : pose de départ enregistrée. Déplacez maintenant les os, puis cliquez à nouveau pour générer.', 'success');
      this.m.notify();
      return;
    }
    const clip = this.ensureClip('Animation en 3 étapes');
    this.m.beginUndoTransaction();
    let channels = 0;
    if (this.m.boneObjects) {
      for (const [id, b] of this.m.boneObjects) {
        const qa = this.m.poseA.get(id);
        if (!qa) continue;
        if (qa.angleTo(b.quaternion) < 0.01) continue;
        const ch = this.getChannel(clip, id, 'rotation');
        setKey(ch, 0, qa.toArray());
        setKey(ch, this.duration, b.quaternion.toArray());
        channels++;
      }
    }
    this.m.poseA = null;
    this.m.commitUndoTransaction('Animation en 3 étapes');
    if (channels === 0) {
      this.m.toast('Aucune différence entre les deux poses : déplacez des os entre les deux étapes', 'info');
    } else {
      this.m.toast(`Animation générée : ${channels} articulations animées`, 'success');
      this.playing = true;
    }
    this.m.notify();
  }

  threeStepCancel(): void {
    this.m.poseA = null;
    this.m.notify();
  }

  /* ===== presets ===== */

  get presets(): typeof PRESET_LIST {
    return PRESET_LIST;
  }

  applyPreset(presetId: string): void {
    const m = this.m;
    if (!this.m.rig.hasRig && !m.selectedObject) {
      m.toast("Préparez d'abord votre objet pour l'animation", 'info');
      return;
    }
    m.beginUndoTransaction();
    let clip: AnimationClipData | null = null;
    switch (presetId) {
      case 'marche': clip = generateWalkClip(); break;
      case 'course': clip = generateRunClip(); break;
      case 'saut': clip = generateJumpClip(); break;
      case 'rotation': clip = generateSpinClip(); break;
      case 'tete': clip = generateHeadClip(); break;
      case 'bras': clip = generateWaveClip(); break;
      case 'respiration': clip = generateBreathClip(); break;
      case 'clignement': {
        const rigged = m.objects.find((o) => o.morphs && o.morphs.length > 0);
        if (!rigged) {
          m.toast("Ce modèle n'a pas d'expressions du visage (préparez un personnage)", 'info');
          return;
        }
        clip = generateBlinkClip(rigged.id, 3);
        break;
      }
      case 'parole': {
        const rigged = m.objects.find((o) => o.morphs && o.morphs.length > 0);
        if (!rigged) {
          m.toast("Ce modèle n'a pas d'expressions du visage", 'info');
          return;
        }
        clip = generateTalkClip(rigged.id, 2);
        break;
      }
      case 'mecanique': {
        const sel = m.selectedObject;
        if (!sel) {
          m.toast('Sélectionnez la pièce à animer', 'info');
          return;
        }
        clip = generateSpinObjectClip(sel.id, 'x', 2);
        break;
      }
      default: return;
    }
    this.clips = [clip];
    this.duration = clip.duration;
    this.time = 0;
    m.commitUndoTransaction('Animation prédéfinie');
    this.playing = true;
    this.applyPose();
    m.toast(`Animation « ${clip.name} » appliquée`, 'success');
    m.notify();
  }

  /* ===== expressions du visage ===== */

  get availableMorphs(): string[] {
    const rigged = this.m.objects.find((o) => o.morphs && o.morphs.length > 0);
    return rigged ? rigged.morphs!.map((mo) => mo.name) : [];
  }

  private ensureMorphTargets(): THREE.Mesh | null {
    const rigged = this.m.objects.find((o) => o.morphs && o.morphs.length > 0);
    if (!rigged) return null;
    const mesh = rigged.node as THREE.Mesh;
    if (!mesh.morphTargetDictionary) {
      mesh.geometry.morphAttributes.position = rigged.morphs!.map((mo) => new THREE.BufferAttribute(new Float32Array(mo.deltas), 3));
      mesh.geometry.morphTargetsRelative = true;
      mesh.updateMorphTargets();
    }
    return mesh;
  }

  setExpression(expressionId: string): void {
    const expr = FACE_EXPRESSIONS[expressionId];
    if (!expr) return;
    const mesh = this.ensureMorphTargets();
    if (!mesh) {
      this.m.toast("Préparez d'abord le personnage pour l'animation (les expressions sont créées à ce moment)", 'info');
      return;
    }
    for (const [name, v] of Object.entries(expr)) {
      const idx = mesh.morphTargetDictionary![name];
      if (idx !== undefined) mesh.morphTargetInfluences![idx] = v;
      this.m.faceStates[name] = v;
    }
    this.m.dirty = true;
    this.m.notify();
  }

  setMorphInfluence(name: string, value: number): void {
    const mesh = this.ensureMorphTargets();
    if (!mesh) return;
    const idx = mesh.morphTargetDictionary![name];
    if (idx !== undefined) mesh.morphTargetInfluences![idx] = value;
    this.m.faceStates[name] = value;
    this.m.dirty = true;
    this.m.notify();
  }

  get faceStateValues(): Record<string, number> {
    return this.m.faceStates;
  }

  /* ===== export vers three.js ===== */

  buildThreeClips(resolveName: (kind: 'bone' | 'object', id: string) => string): THREE.AnimationClip[] {
    const clip = this.currentClip();
    if (!clip || clip.channels.length === 0) return [];
    const tracks: THREE.KeyframeTrack[] = [];
    for (const ch of clip.channels) {
      if (ch.keys.length === 0 || isMorphProperty(ch.property)) continue;
      const times = ch.keys.map((k) => k.t);
      const { kind, id } = parseTarget(ch.boneId);
      const name = resolveName(kind, id);
      const values: number[] = [];
      for (const k of ch.keys) values.push(...k.value);
      if (ch.property === 'rotation') {
        tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values));
      } else if (ch.property === 'position') {
        tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, values));
      }
    }
    for (const [meshId, mesh] of this.m.animTargets.meshesWithMorphs) {
      const obj = this.m.objects.find((o) => o.id === meshId);
      if (!obj) continue;
      const dict = mesh.morphTargetDictionary;
      if (!dict) continue;
      const morphChannels = clip.channels.filter((c) => c.boneId === `obj:${meshId}` && isMorphProperty(c.property));
      if (morphChannels.length === 0) continue;
      const timeSet = new Set<number>();
      for (const ch of morphChannels) for (const k of ch.keys) timeSet.add(Math.round(k.t * 1000) / 1000);
      const times = [...timeSet].sort((a, b) => a - b);
      const order = Object.entries(dict).sort((a, b) => a[1] - b[1]);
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
      tracks.push(new THREE.NumberKeyframeTrack(`${resolveName('object', meshId)}.morphTargetInfluences`, times, values));
    }
    if (tracks.length === 0) return [];
    return [new THREE.AnimationClip(clip.name || 'Animation NOVA', this.duration, tracks)];
  }

  /* ===== peinture de poids (routage depuis le viewport) ===== */

  paintStrokeDown(point: THREE.Vector3): void {
    this.m.rig.paintWeightStroke(point, this.m.brushSettings.size);
  }

  paintStrokeMove(point: THREE.Vector3): void {
    this.m.rig.paintWeightStroke(point, this.m.brushSettings.size);
  }
}
