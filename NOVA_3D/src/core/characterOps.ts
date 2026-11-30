import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Manager } from './manager';
import {
  buildCharacter, DEFAULT_CHARACTER_PARAMS, buildFaceMorphs, type CharacterParams, type CharacterBuild
} from '../character/character';
import {
  humanoidBones, layoutFromCharacter, createBoneObjects, computeSkinning,
  paintWeights, weightsToAttributes, boneVisualization
} from '../rig/rig';
import type { BoneData, SkinData } from './types';

export class RigOps {
  constructor(private m: Manager) { }

  get hasRig(): boolean {
    return this.m.boneObjects !== null;
  }

  get boneLabels(): Array<{ id: string; name: string }> {
    return this.m.bones.map((b) => ({ id: b.id, name: b.name }));
  }

  boneLabelOf(id: string): string {
    return this.m.bones.find((b) => b.id === id)?.name || id;
  }

  selectBone(boneId: string): void {
    this.m.selectedBone = boneId;
    this.m.selection = [];
    if (this.m.boneObjects) {
      this.m.viewport.attachTransform(this.m.boneObjects.get(boneId) || null, 'rotate');
    }
    this.refreshWeightVisualization();
    this.m.notify();
  }

  showSkeleton(show: boolean): void {
    if (this.m.boneVisual) {
      this.m.viewport.helperRoot.remove(this.m.boneVisual);
      this.m.boneVisual = null;
    }
    if (!show || !this.m.boneObjects || this.m.bones.length === 0) return;
    this.m.boneVisual = boneVisualization(this.m.bones);
    this.m.viewport.helperRoot.add(this.m.boneVisual);
  }

  weightsToAttributes(geometry: THREE.BufferGeometry, skin: SkinData): void {
    weightsToAttributes(geometry, skin);
  }

  refreshWeightVisualization(): void {
    const sel = this.m.selectedObject;
    if (!sel || !sel.skin || !(sel.node as THREE.Mesh).isMesh) return;
    const mesh = sel.node as THREE.Mesh;
    const geo = mesh.geometry;
    if (!this.m.showWeights || !this.m.weightPaintBone) {
      if (geo.attributes.color) geo.deleteAttribute('color');
      this.setMeshVertexColors(mesh, false);
      if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
      return;
    }
    const boneIdx = this.m.bones.findIndex((b) => b.id === this.m.weightPaintBone);
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    const cold = new THREE.Color('#2255aa');
    const hot = new THREE.Color('#ff4433');
    for (let i = 0; i < n; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) {
        if (sel.skin.indices[i * 4 + k] === boneIdx) w = sel.skin.weights[i * 4 + k];
      }
      const c = cold.clone().lerp(hot, w);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.setMeshVertexColors(mesh, true);
    if (geo.attributes.position) geo.attributes.position.needsUpdate = true;
  }

  private setMeshVertexColors(mesh: THREE.Mesh, on: boolean): void {
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((mat) => {
        const c = (mat as THREE.MeshStandardMaterial).clone();
        c.vertexColors = on;
        return c;
      });
    } else {
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.vertexColors = on;
      mesh.material = mat;
    }
  }

  setWeightPaintBone(id: string): void {
    this.m.weightPaintBone = id;
    this.refreshWeightVisualization();
    this.m.notify();
  }

  setWeightPaintMode(mode: 'add' | 'remove' | 'smooth'): void {
    this.m.weightPaintMode = mode;
    this.m.notify();
  }

  paintWeightStroke(worldPoint: THREE.Vector3, radius: number): void {
    const sel = this.m.selectedObject;
    if (!sel || !sel.skin || !this.m.weightPaintBone || !this.m.skeleton) return;
    const mesh = sel.node as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const touched = paintWeights(sel.skin, mesh.geometry, this.m.bones, this.m.weightPaintBone, worldPoint, radius, this.m.weightPaintMode, mesh.matrixWorld);
    if (touched) {
      weightsToAttributes(mesh.geometry, sel.skin);
      mesh.bind(this.m.skeleton, mesh.matrixWorld);
      this.refreshWeightVisualization();
      this.m.dirty = true;
      this.m.notify();
    }
  }

  resetBoneWeights(boneId: string): void {
    const sel = this.m.selectedObject;
    if (!sel || !sel.skin) return;
    this.m.pushHistory('Réinitialiser les influences');
    const boneIdx = this.m.bones.findIndex((b) => b.id === boneId);
    const K = 4;
    const bassinIdx = this.m.bones.findIndex((b) => b.id === 'bassin');
    for (let i = 0; i < sel.skin.indices.length / K; i++) {
      for (let k = 0; k < K; k++) {
        if (sel.skin.indices[i * K + k] === boneIdx) sel.skin.weights[i * K + k] = 0;
      }
      let sum = 0;
      for (let k = 0; k < K; k++) sum += sel.skin.weights[i * K + k];
      if (sum <= 0) {
        sel.skin.weights[i * K] = 1;
        sel.skin.indices[i * K] = bassinIdx >= 0 ? bassinIdx : 0;
      }
    }
    if (this.m.selectedObject) this.m.replaceGeometry(this.m.selectedObject, (this.m.selectedObject.node as THREE.Mesh).geometry);
    this.refreshWeightVisualization();
    this.m.notify();
  }

  restoreRestPose(): void {
    if (!this.m.boneObjects) return;
    for (const [id, rest] of this.m.restPose) {
      const b = this.m.boneObjects.get(id);
      if (b) {
        b.quaternion.copy(rest.q);
        b.position.copy(rest.p);
      }
    }
  }

  async prepareForAnimation(): Promise<void> {
    const m = this.m;
    if (!m.char.hasCharacter) {
      m.toast("Créez d'abord un personnage (onglet Personnage), puis revenez ici", 'info');
      return;
    }
    if (m.char.characterRigged) {
      m.toast("Ce personnage est déjà préparé pour l'animation", 'info');
      return;
    }
    m.pushHistory('Fusionner et préparer');
    m.progressLabel = 'Analyse du maillage…';
    m.progressValue = 0.05;
    m.notify();
    await m.frameBreak();

    const charId = m.char.currentCharId();
    const parts = m.objects.filter((o) => o.charId === charId);
    if (parts.length === 0) return;

    m.progressLabel = 'Fusion des parties…';
    m.progressValue = 0.25;
    m.notify();
    await m.frameBreak();

    const geometries: THREE.BufferGeometry[] = [];
    const partMats: string[] = [];
    for (const part of parts) {
      const mesh = part.node as THREE.Mesh;
      mesh.updateMatrixWorld(true);
      const g = mesh.geometry.clone();
      g.applyMatrix4(mesh.matrixWorld);
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      geometries.push(g);
      partMats.push(m.char.materialIdForPart(part.part || ''));
    }

    let merged: THREE.BufferGeometry;
    try {
      merged = mergeGeometries(geometries, true) || geometries[0];
    } catch {
      m.toast('Fusion impossible sur ce maillage', 'error');
      return;
    }
    merged.computeBoundingBox();

    m.progressLabel = 'Construction du squelette…';
    m.progressValue = 0.45;
    m.notify();
    await m.frameBreak();

    if (!m.characterParams) return;
    const layout = layoutFromCharacter(m.characterParams);
    const boneDefs: BoneData[] = humanoidBones(layout);
    m.bones = boneDefs;

    m.progressLabel = 'Calcul des influences des os…';
    m.progressValue = 0.6;
    m.notify();
    await m.frameBreak();

    const skin = computeSkinning(merged, boneDefs, 4, 5);

    m.progressLabel = 'Création des expressions du visage…';
    m.progressValue = 0.8;
    m.notify();
    await m.frameBreak();

    const anchors = m.characterAnchors || buildCharacter(m.characterParams).anchors;
    const morphs = buildFaceMorphs(merged, anchors, anchors.mouthRadius);
    merged.morphAttributes.position = morphs.map((mo) => new THREE.BufferAttribute(new Float32Array(mo.deltas), 3));
    merged.morphTargetsRelative = true;

    m.progressLabel = 'Assemblage du personnage animable…';
    m.progressValue = 0.92;
    m.notify();
    await m.frameBreak();

    m.char.removeParts(charId);
    weightsToAttributes(merged, skin);

    const materialArray = partMats.map((mat) => m.char.getCharacterMaterial(mat));
    const mesh = new THREE.SkinnedMesh(merged, materialArray);
    const rootBone = new THREE.Bone();
    rootBone.name = 'racine';
    createBoneObjects(boneDefs, rootBone);
    rootBone.updateMatrixWorld(true);
    const allBones = flattenBones(rootBone);
    const skel = new THREE.Skeleton(allBones);
    mesh.add(rootBone);
    mesh.bind(skel);
    mesh.frustumCulled = false;
    mesh.userData.isRiggedCharacter = true;

    const id = `${charId}:rigged`;
    mesh.userData.objectId = id;
    mesh.name = id;
    m.viewport.contentRoot.add(mesh);
    m.objects.push({
      id, name: 'Personnage', category: 'character', node: mesh,
      materialIds: partMats, params: { charId, rigged: true },
      morphs, skin, charId
    });
    m.animTargets.objects.set(id, mesh);
    m.animTargets.meshesWithMorphs.set(id, mesh);
    m.boneObjects = new Map(allBones.map((b) => [b.userData.boneId as string, b]));
    m.skeleton = skel;
    m.restPose.clear();
    for (const b of allBones) {
      m.restPose.set(b.userData.boneId as string, { q: b.quaternion.clone(), p: b.position.clone() });
    }

    this.showSkeleton(true);
    m.progressLabel = 'Terminé !';
    m.progressValue = 1;
    m.selection = [id];
    m.updateSelectionVisuals();
    m.toast("Personnage préparé ! Passez à l'animation : sélectionnez un os et créez des clés.", 'success');
    m.notify();
  }
}

function flattenBones(root: THREE.Object3D): THREE.Bone[] {
  const out: THREE.Bone[] = [];
  const walk = (o: THREE.Object3D) => {
    if ((o as THREE.Bone).isBone) out.push(o as THREE.Bone);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

export class CharacterOps {
  rig: RigOps;

  constructor(private m: Manager) {
    this.rig = new RigOps(m);
  }

  get hasCharacter(): boolean {
    return this.m.objects.some((o) => o.charId);
  }

  get characterRigged(): boolean {
    return this.m.objects.some((o) => o.charId && o.skin);
  }

  get params(): CharacterParams | null {
    return this.m.characterParams;
  }

  createCharacter(): void {
    this.m.pushHistory('Personnage');
    this.m.characterParams = { ...DEFAULT_CHARACTER_PARAMS };
    this.rebuildParts();
    this.m.buildTab = 'personnage';
    this.m.toast('Personnage créé ! Modifiez-le avec les curseurs.', 'success');
    this.m.notify();
  }

  updateParam(key: string, value: number | string): void {
    if (!this.m.characterParams) return;
    (this.m.characterParams as unknown as Record<string, number | string>)[key] = value;
    this.rebuildParts();
    this.m.dirty = true;
    this.m.notify();
  }

  updateColor(which: 'couleurPeau' | 'couleurCheveux' | 'couleurHaut' | 'couleurBas', color: string): void {
    if (!this.m.characterParams) return;
    this.m.pushHistory('Couleur');
    this.m.characterParams[which] = color;
    const map: Record<string, string> = {
      couleurPeau: 'peau', couleurCheveux: 'hair', couleurHaut: 'haut', couleurBas: 'bas'
    };
    this.m.char.getCharacterMaterial(map[which]).color.set(color);
    this.m.dirty = true;
    this.m.notify();
  }

  rebuildParts(): void {
    const m = this.m;
    if (!m.characterParams) return;
    const charId = this.currentCharId();
    this.removeParts(charId);
    const build = buildCharacter(m.characterParams);
    m.characterAnchors = build.anchors;
    build.parts.forEach((partObj) => {
      const mesh = partObj.mesh;
      const partName = mesh.userData.part as string;
      const id = `${charId}:${partName}`;
      mesh.userData.objectId = id;
      mesh.userData.charId = charId;
      mesh.name = id;
      const matId = this.materialIdForPart(partName);
      mesh.material = this.getCharacterMaterial(matId);
      m.viewport.contentRoot.add(mesh);
      m.objects.push({
        id, name: partObj.label, category: 'character', node: mesh,
        materialIds: [matId], params: { charId, part: partName },
        morphs: null, skin: null, charId, part: partName
      });
      m.animTargets.objects.set(id, mesh);
    });
    m.viewport.focusOn(new THREE.Box3().setFromObject(m.viewport.contentRoot));
  }

  buildGroup(): THREE.Object3D {
    const build = buildCharacter(this.m.characterParams || DEFAULT_CHARACTER_PARAMS);
    const group = new THREE.Group();
    build.parts.forEach((p) => group.add(p.mesh));
    return group;
  }

  materialIdForPart(partName: string): string {
    if (['tete', 'machoire', 'cou', 'nez', 'bouche', 'oreilleG', 'oreilleD', 'mainG', 'mainD', 'avantbrasG', 'avantbrasD'].includes(partName)) return 'peau';
    if (['torse', 'epauleG', 'epauleD', 'brasG', 'brasD'].includes(partName)) return 'haut';
    if (['bassin', 'cuisseG', 'cuisseD', 'tibiaG', 'tibiaD'].includes(partName)) return 'bas';
    if (['piedG', 'piedD'].includes(partName)) return 'shoes';
    if (partName.startsWith('cheveux') || partName.startsWith('meche') || partName.startsWith('sourcil')) return 'hair';
    if (partName.startsWith('oeilBlanc')) return 'oeilBlanc';
    if (partName.startsWith('iris')) return 'iris';
    return 'peau';
  }

  getCharacterMaterial(id: string): THREE.MeshStandardMaterial {
    const m = this.m;
    if (!m.charMaterials[id]) {
      const colors: Record<string, string> = {
        peau: m.characterParams?.couleurPeau || '#e8b48f',
        haut: m.characterParams?.couleurHaut || '#4a90d9',
        bas: m.characterParams?.couleurBas || '#34495e',
        shoes: '#2b2b2e',
        hair: m.characterParams?.couleurCheveux || '#3d2b1f',
        oeilBlanc: '#f4f2ee', iris: '#3a5a3a'
      };
      m.charMaterials[id] = new THREE.MeshStandardMaterial({
        name: id, color: new THREE.Color(colors[id] || '#cccccc'),
        roughness: id === 'iris' ? 0.1 : 0.6, metalness: 0
      });
    }
    return m.charMaterials[id];
  }

  currentCharId(): string {
    const existing = this.m.objects.find((o) => o.charId);
    return existing ? existing.charId! : `char-${Date.now().toString(36)}`;
  }

  removeParts(charId: string): void {
    const m = this.m;
    const toRemove = m.objects.filter((o) => o.charId === charId);
    for (const o of toRemove) {
      m.viewport.contentRoot.remove(o.node);
      m.animTargets.objects.delete(o.id);
    }
    m.objects = m.objects.filter((o) => o.charId !== charId);
  }
}
