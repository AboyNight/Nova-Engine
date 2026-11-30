import * as THREE from 'three';
import type { Manager } from './manager';
import { makeDocument, meshDataToGeometry } from '../io/serialize';
import type { NovaDocument, SceneObjectData } from '../core/types';
import type { RuntimeObject } from '../io/serialize';
import type { CharacterParams } from '../character/character';
import { MATERIAL_LIBRARY } from './materials';
import { createBoneObjects } from '../rig/rig';
import {
  exportScene, importGLB, importOBJ, importFBX, downloadBlob,
  arrayBufferToBase64, base64ToArrayBuffer
} from '../io/impex';

function flattenBones(root: THREE.Object3D): THREE.Bone[] {
  const out: THREE.Bone[] = [];
  const walk = (o: THREE.Object3D) => {
    if ((o as THREE.Bone).isBone) out.push(o as THREE.Bone);
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

function safeFileName(name: string): string {
  return name.replace(/[^\w\- àâäéèêëïîôöùûüç]/gi, '').trim() || 'projet';
}

export class ProjectIO {
  constructor(private m: Manager) { }

  /* ========= projets ========= */

  async newProject(): Promise<void> {
    const m = this.m;
    m.objects = [];
    m.bones = [];
    m.boneObjects = null;
    m.skeleton = null;
    m.boneVisual = null;
    m.anim.clips = [];
    m.anim.time = 0;
    m.anim.duration = 3;
    m.anim.playing = false;
    m.characterParams = null;
    m.characterAnchors = null;
    m.selection = [];
    m.selectedBone = null;
    m.history = [];
    m.redoStack = [];
    m.rig.showSkeleton(false);
    this.clearScene();
    m.projectName = 'Sans titre';
    m.dirty = false;
    m.viewport.focusOn(null);
    m.toast('Nouveau projet créé', 'success');
    m.notify();
  }

  async saveProject(): Promise<void> {
    const m = this.m;
    const json = m.buildSnapshot();
    const fileName = `${safeFileName(m.projectName)}.nova`;
    if (m.desktop && window.novaDesktop) {
      const res = await window.novaDesktop.saveFile({
        title: 'Enregistrer le projet NOVA 3D',
        defaultName: fileName,
        filters: [{ name: 'Projet NOVA 3D', extensions: ['nova'] }],
        data: json
      });
      if (res.canceled) return;
      if (res.ok) {
        m.projectName = (res.path || fileName).split(/[\\/]/).pop()!.replace(/\.nova$/, '');
        m.dirty = false;
        this.updateTitle();
        m.toast(`Projet enregistré : ${res.path}`, 'success');
      } else {
        m.toast(`Erreur d'enregistrement : ${res.error}`, 'error');
      }
    } else {
      downloadBlob(json, fileName, 'application/json');
      m.dirty = false;
      m.toast('Projet téléchargé (.nova)', 'success');
    }
    m.notify();
  }

  async openProject(): Promise<void> {
    const m = this.m;
    let content: string | null = null;
    if (m.desktop && window.novaDesktop) {
      const res = await window.novaDesktop.openFile({
        title: 'Ouvrir un projet NOVA 3D',
        filters: [{ name: 'Projet NOVA 3D', extensions: ['nova'] }]
      });
      if (res.canceled || !res.ok) return;
      content = res.content || null;
    } else {
      content = await this.pickFileText('.nova,.json');
    }
    if (!content) return;
    try {
      const doc = JSON.parse(content) as NovaDocument;
      this.loadFromJSON(doc);
      m.toast(`Projet « ${doc.name || 'sans titre'} » ouvert`, 'success');
    } catch (e) {
      m.toast(`Fichier de projet invalide : ${e instanceof Error ? e.message : e}`, 'error');
    }
  }

  private pickFileText(accept: string): Promise<string | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => resolve(null);
        reader.readAsText(f);
      };
      input.click();
    });
  }

  private pickFileBinary(accept: string): Promise<{ name: string; buffer: ArrayBuffer } | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = () => {
        const f = input.files?.[0];
        if (!f) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve({ name: f.name, buffer: reader.result as ArrayBuffer });
        reader.onerror = () => resolve(null);
        reader.readAsArrayBuffer(f);
      };
      input.click();
    });
  }

  private clearScene(): void {
    const m = this.m;
    for (const child of [...m.viewport.contentRoot.children]) {
      m.viewport.contentRoot.remove(child);
    }
    for (const child of [...m.viewport.helperRoot.children]) {
      m.viewport.helperRoot.remove(child);
    }
    m.animTargets = { bones: new Map(), objects: new Map(), meshesWithMorphs: new Map() };
  }

  loadFromJSON(doc: NovaDocument): void {
    const m = this.m;
    m.rig.showSkeleton(false);
    this.clearScene();
    m.objects = [];
    m.bones = doc.bones || [];
    m.anim.clips = doc.animations || [];
    m.anim.duration = m.anim.clips[0]?.duration || 3;
    m.anim.time = 0;
    m.anim.playing = false;
    m.materials = doc.materials && doc.materials.length ? doc.materials : MATERIAL_LIBRARY.map((mat) => ({ ...mat }));
    m.characterParams = (doc as NovaDocument & { character?: CharacterParams }).character || null;
    m.faceStates = doc.faceStates || { boucheOuverte: 0, sourire: 0, yeuxFermes: 0 };
    m.projectName = doc.name || 'Sans titre';
    m.selectedBone = null;
    m.selection = [];

    for (const data of doc.objects || []) {
      this.createObjectFromData(data);
    }

    if (doc.camera) {
      m.viewport.camera.position.fromArray(doc.camera.position);
      m.viewport.orbit.target.fromArray(doc.camera.target);
      m.viewport.orbit.update();
    }
    if (doc.settings) {
      m.viewport.setGridVisible(doc.settings.showGrid !== false);
      m.viewport.setAxesVisible(doc.settings.showAxes !== false);
      if (doc.settings.shading) m.setShading(doc.settings.shading);
    }

    if (m.bones.length > 0) {
      const rigged = m.objects.find((o) => o.skin);
      if (rigged) {
        const rootBone = new THREE.Bone();
        rootBone.name = 'racine';
        createBoneObjects(m.bones, rootBone);
        rootBone.updateMatrixWorld(true);
        const allBones = flattenBones(rootBone);
        const skel = new THREE.Skeleton(allBones);
        const mesh = rigged.node as THREE.SkinnedMesh;
        mesh.add(rootBone);
        mesh.bind(skel);
        mesh.frustumCulled = false;
        m.boneObjects = new Map(allBones.map((b) => [b.userData.boneId as string, b]));
        m.skeleton = skel;
        m.restPose.clear();
        for (const b of allBones) {
          m.restPose.set(b.userData.boneId as string, { q: b.quaternion.clone(), p: b.position.clone() });
        }
        m.rig.showSkeleton(true);
      }
    }

    m.dirty = false;
    this.updateTitle();
    m.updateSelectionVisuals();
    m.notify();
  }

  private createObjectFromData(data: SceneObjectData): void {
    const m = this.m;
    const geometry = meshDataToGeometry(data.geometry);
    if (data.morphs && data.morphs.length) {
      geometry.morphAttributes.position = data.morphs.map((mo) => new THREE.BufferAttribute(new Float32Array(mo.deltas), 3));
      geometry.morphTargetsRelative = true;
    }
    let node: THREE.Object3D;
    if (data.skin) {
      node = new THREE.SkinnedMesh(geometry, m.getMaterial(data.materialId));
    } else {
      node = new THREE.Mesh(geometry, m.getMaterial(data.materialId));
    }
    node.userData.objectId = data.id;
    node.name = data.id;
    node.position.fromArray(data.transform.position);
    node.rotation.set(data.transform.rotation[0], data.transform.rotation[1], data.transform.rotation[2]);
    node.scale.fromArray(data.transform.scale);
    node.visible = data.visible;
    m.viewport.contentRoot.add(node);
    const obj: RuntimeObject = {
      id: data.id,
      name: data.name,
      category: data.category,
      node,
      materialIds: [data.materialId],
      params: { ...(data.params || {}) },
      morphs: data.morphs || null,
      skin: data.skin || null,
      charId: (data.params?.charId as string) || undefined,
      part: (data.params?.part as string) || undefined
    };
    if (obj.charId) {
      const matId = m.char.materialIdForPart(obj.part || '');
      (node as THREE.Mesh).material = m.char.getCharacterMaterial(matId);
      obj.materialIds = [matId];
    }
    m.objects.push(obj);
    m.animTargets.objects.set(data.id, node);
    if (data.morphs && data.morphs.length) m.animTargets.meshesWithMorphs.set(data.id, node as THREE.Mesh);
  }

  updateTitle(): void {
    const m = this.m;
    const t = `${m.projectName}${m.dirty ? ' •' : ''} — NOVA 3D`;
    document.title = t;
    if (m.desktop && window.novaDesktop) window.novaDesktop.setTitle(t);
  }

  /* ========= sauvegarde automatique ========= */

  async doAutosave(): Promise<void> {
    const m = this.m;
    if (!m.dirty || m.objects.length === 0) return;
    const json = m.buildSnapshot();
    if (m.desktop && window.novaDesktop) {
      await window.novaDesktop.autosaveWrite(json);
    } else {
      try {
        localStorage.setItem('nova3d-autosave', json);
      } catch { /* quota dépassé */ }
    }
  }

  async checkAutosave(): Promise<void> {
    const m = this.m;
    if (m.desktop && window.novaDesktop) {
      const res = await window.novaDesktop.autosaveRead();
      if (res.ok && res.exists) {
        const when = new Date(res.mtime || Date.now()).toLocaleString('fr-FR');
        m.autosave = { exists: true, when };
      }
    } else {
      const s = localStorage.getItem('nova3d-autosave');
      if (s) m.autosave = { exists: true, when: 'session précédente' };
    }
    m.notify();
  }

  async recoverAutosave(): Promise<void> {
    const m = this.m;
    let content: string | null = null;
    if (m.desktop && window.novaDesktop) {
      const res = await window.novaDesktop.autosaveRead();
      if (res.ok && res.exists) content = res.content || null;
    } else {
      content = localStorage.getItem('nova3d-autosave');
    }
    if (content) {
      try {
        this.loadFromJSON(JSON.parse(content));
        m.toast('Sauvegarde automatique restaurée', 'success');
      } catch {
        m.toast('Fichier de récupération illisible', 'error');
      }
    }
    await this.discardAutosave();
  }

  async discardAutosave(): Promise<void> {
    const m = this.m;
    if (m.desktop && window.novaDesktop) await window.novaDesktop.autosaveClear();
    else localStorage.removeItem('nova3d-autosave');
    m.autosave = { exists: false, when: null };
    m.notify();
  }

  /* ========= import ========= */

  async importModel(kind: 'glb' | 'gltf' | 'obj' | 'fbx'): Promise<void> {
    const m = this.m;
    m.pushHistory('Importer');
    try {
      if (kind === 'obj') {
        let text: string | null;
        if (m.desktop && window.novaDesktop) {
          const res = await window.novaDesktop.openFile({
            title: 'Importer un fichier OBJ',
            filters: [{ name: 'Modèle OBJ', extensions: ['obj'] }]
          });
          if (res.canceled || !res.ok) return;
          text = res.content || null;
        } else {
          text = await this.pickFileText('.obj');
        }
        if (!text) return;
        this.addImportedGroup(importOBJ(text), 'OBJ');
      } else {
        let buffer: ArrayBuffer | null = null;
        if (m.desktop && window.novaDesktop) {
          const res = await window.novaDesktop.openFile({
            title: 'Importer un modèle 3D',
            filters: [kind === 'fbx'
              ? { name: 'Modèle FBX', extensions: ['fbx'] }
              : { name: 'Modèle glTF/GLB', extensions: ['glb', 'gltf'] }],
            asBase64: true
          });
          if (res.canceled || !res.ok) return;
          buffer = res.base64 ? base64ToArrayBuffer(res.base64) : null;
        } else {
          const picked = await this.pickFileBinary(kind === 'fbx' ? '.fbx' : '.glb,.gltf');
          buffer = picked ? picked.buffer : null;
        }
        if (!buffer) return;
        const group = kind === 'fbx' ? await importFBX(buffer) : await importGLB(buffer);
        this.addImportedGroup(group, kind.toUpperCase());
      }
    } catch (e) {
      m.toast(`Import impossible : ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }

  private addImportedGroup(group: THREE.Group, label: string): void {
    const m = this.m;
    let count = 0;
    group.updateMatrixWorld(true);
    const groupTransform = group.matrixWorld.clone();
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const g = mesh.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(groupTransform, mesh.matrix));
      if (!g.index && g.attributes.position) {
        const vc = g.attributes.position.count;
        const index = new Uint32Array(vc);
        for (let i = 0; i < vc; i++) index[i] = i;
        g.setIndex(new THREE.BufferAttribute(index, 1));
      }
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const id = `obj-import-${Date.now().toString(36)}-${count}`;
      const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const color = (srcMat as THREE.MeshStandardMaterial)?.color?.getHexString?.() || 'b8bcc2';
      const node = new THREE.Mesh(g, m.getMaterial('mat-plastic'));
      (node.material as THREE.MeshStandardMaterial).color.set(`#${color}`);
      node.userData.objectId = id;
      node.name = id;
      m.viewport.contentRoot.add(node);
      m.objects.push({
        id, name: `${label} ${++count}`, category: 'object', node,
        materialIds: ['mat-plastic'], params: {}, morphs: null, skin: null
      });
      m.animTargets.objects.set(id, node);
    });
    if (count === 0) {
      m.toast('Aucun maillage trouvé dans ce fichier', 'error');
      return;
    }
    m.viewport.focusOn(new THREE.Box3().setFromObject(m.viewport.contentRoot));
    m.toast(`${count} objet(s) importé(s)`, 'success');
    m.notify();
  }

  /* ========= export ========= */

  async exportModel(format: 'glb' | 'gltf'): Promise<void> {
    const m = this.m;
    if (m.objects.length === 0) {
      m.toast('La scène est vide : rien à exporter', 'info');
      return;
    }
    try {
      const exportRoot = new THREE.Group();
      exportRoot.name = 'NOVAScene';
      const nodeNameMap = new Map<string, string>();
      for (const obj of m.objects) {
        let clone: THREE.Object3D;
        if ((obj.node as THREE.SkinnedMesh).isSkinnedMesh && m.skeleton) {
          const src = obj.node as THREE.SkinnedMesh;
          clone = new THREE.SkinnedMesh(src.geometry.clone(), (Array.isArray(src.material) ? src.material.map((x) => x.clone()) : src.material.clone()));
          const skelRoot = new THREE.Bone();
          skelRoot.name = 'racine';
          createBoneObjects(m.bones, skelRoot);
          skelRoot.updateMatrixWorld(true);
          const allBones = flattenBones(skelRoot);
          const skel = new THREE.Skeleton(allBones);
          clone.add(skelRoot);
          (clone as THREE.SkinnedMesh).bind(skel, src.bindMatrix);
          for (const b of allBones) {
            b.name = (b.userData.boneId as string) || b.name;
          }
        } else {
          clone = obj.node.clone();
        }
        clone.position.copy(obj.node.position);
        clone.quaternion.copy(obj.node.quaternion);
        clone.scale.copy(obj.node.scale);
        const exportName = obj.name.replace(/[^\w\-]/g, '_') || obj.id;
        nodeNameMap.set(obj.id, exportName);
        clone.name = exportName;
        exportRoot.add(clone);
      }

      const animations = m.anim.buildThreeClips((_kind, id) => {
        if (_kind === 'bone') return id;
        return nodeNameMap.get(id) || id;
      });

      const data = await exportScene(exportRoot, animations, format);
      const ext = format === 'glb' ? 'glb' : 'gltf';
      const fileName = `${safeFileName(m.projectName)}.${ext}`;
      if (m.desktop && window.novaDesktop) {
        const res = await window.novaDesktop.saveFile({
          title: 'Exporter le modèle 3D',
          defaultName: fileName,
          filters: [format === 'glb'
            ? { name: 'Modèle GLB (binaire glTF)', extensions: ['glb'] }
            : { name: 'Modèle glTF', extensions: ['gltf'] }],
          data: format === 'glb'
            ? Uint8Array.from(atob(arrayBufferToBase64(data as ArrayBuffer)), (c) => c.charCodeAt(0))
            : data,
          dataIsBinary: format === 'glb'
        });
        if (res.canceled) return;
        if (res.ok) m.toast(`Modèle exporté : ${res.path}`, 'success');
        else m.toast(`Erreur d'export : ${res.error}`, 'error');
      } else {
        downloadBlob(data, fileName, format === 'glb' ? 'model/gltf-binary' : 'model/gltf+json');
        m.toast('Modèle exporté (téléchargement)', 'success');
      }
      m.notify();
    } catch (e) {
      m.toast(`Export impossible : ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }
}
