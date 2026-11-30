import * as THREE from 'three';

import { Viewport, type ShadingMode, type PickResult } from '../engine/viewport';
import { createShapeGeometry, type ShapeKind } from './shapes';
import { MATERIAL_LIBRARY, makeThreeMaterial, findMaterialDef } from './materials';
import {
  faceGroupFromPick, extrudeFaceGroup, subdivideGeometry, smoothGeometry,
  decimateGeometry, deleteFaces, solidifyGeometry, splitIntoComponents, ensureIndexed
} from './geometryOps';
import { booleanOp } from './boolean';
import { SculptEngine, brushCursorMesh, DEFAULT_BRUSH_SETTINGS, type BrushKind, type BrushSettings } from '../sculpt/sculpt';
import type { CharacterParams, CharacterBuild } from '../character/character';
import type { NovaDocument, MaterialDef, BoneData, CameraState } from './types';
import { serializeScene } from '../io/serialize';
import type { RuntimeObject } from '../io/serialize';
import { CharacterOps } from './characterOps';
import { AnimationOps } from './animationOps';
import { ProjectIO } from './projectIO';

export type Mode = 'build' | 'animation';
export type BuildTab = 'construire' | 'sculpter' | 'personnage';
export type BuildTool = 'select' | 'move' | 'rotate' | 'scale' | 'extrude' | 'deleteFaces';

export interface Toast { id: number; text: string; kind: 'info' | 'success' | 'error' }
export interface AutosaveInfo { exists: boolean; when: string | null }

let nextId = 1;
export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${(nextId++).toString(36)}`;
}

export class Manager {
  viewport!: Viewport;
  sculptEngine = new SculptEngine();
  anim: AnimationOps;
  char: CharacterOps;
  io: ProjectIO;

  objects: RuntimeObject[] = [];
  materials: MaterialDef[] = MATERIAL_LIBRARY.map((m) => ({ ...m }));
  bones: BoneData[] = [];
  boneObjects: Map<string, THREE.Bone> | null = null;
  skeleton: THREE.Skeleton | null = null;
  boneVisual: THREE.Group | null = null;
  restPose = new Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>();

  characterParams: CharacterParams | null = null;
  characterAnchors: CharacterBuild['anchors'] | null = null;
  faceStates: Record<string, number> = { boucheOuverte: 0, sourire: 0, yeuxFermes: 0 };

  mode: Mode = 'build';
  buildTab: BuildTab = 'construire';
  tool: BuildTool = 'move';
  transformMode: 'translate' | 'rotate' | 'scale' = 'translate';
  brush: BrushKind = 'draw';
  brushSettings: BrushSettings = { ...DEFAULT_BRUSH_SETTINGS };
  weightPaintBone: string | null = null;
  weightPaintMode: 'add' | 'remove' | 'smooth' = 'add';
  showWeights = false;

  selection: string[] = [];
  selectedBone: string | null = null;
  projectName = 'Sans titre';
  dirty = false;
  desktop = false;
  showTutorial = false;
  tutorialStep = 0;
  toasts: Toast[] = [];
  autosave: AutosaveInfo = { exists: false, when: null };

  listeners = new Set<() => void>();
  history: string[] = [];
  redoStack: string[] = [];
  undoSnapshot: string | null = null;
  faceGroup: Set<number> | null = null;
  faceGroupMesh: THREE.Mesh | null = null;
  extrudeStart: { normal: THREE.Vector3; screenDir: THREE.Vector2; screenStart: THREE.Vector2; dist0: number } | null = null;
  extrudeDistance = 0;
  extrudeGeometry: THREE.BufferGeometry | null = null;
  extrudeObject: RuntimeObject | null = null;
  grabLast: { x: number; y: number } | null = null;
  grabAccum: THREE.Vector3 | null = null;
  selectionHelpers: THREE.BoxHelper[] = [];
  brushCursor = brushCursorMesh();
  animTargets: AnimTargets = { bones: new Map(), objects: new Map(), meshesWithMorphs: new Map() };
  poseA: Map<string, THREE.Quaternion> | null = null;
  threeShading: ShadingMode = 'material';
  sculptTarget: RuntimeObject | null = null;
  sculptPlaneCenter: THREE.Vector3 | null = null;
  progressLabel = '';
  progressValue = 0;
  charMaterials: Record<string, THREE.MeshStandardMaterial> = {};
  lastMouse = { x: 0, y: 0 };

  constructor() {
    this.char = new CharacterOps(this);
    this.anim = new AnimationOps(this);
    this.io = new ProjectIO(this);
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  notify(): void {
    for (const cb of this.listeners) cb();
  }

  toast(text: string, kind: Toast['kind'] = 'info'): void {
    const t: Toast = { id: Date.now() + Math.random(), text, kind };
    this.toasts = [...this.toasts, t];
    this.notify();
    setTimeout(() => {
      this.toasts = this.toasts.filter((x) => x.id !== t.id);
      this.notify();
    }, 4200);
  }

  async init(container: HTMLElement): Promise<void> {
    this.viewport = new Viewport(container, {
      onSelectRequest: (pick, additive) => this.handlePick(pick, additive),
      onSculptDown: (pick) => this.sculptDown(pick),
      onSculptMove: (pick, e) => this.sculptMove(pick, e),
      onSculptUp: () => this.sculptUp(),
      onExtrudeDown: (pick) => this.extrudeDown(pick),
      onExtrudeMove: (pick, e) => this.extrudeMove(pick, e),
      onExtrudeUp: () => this.extrudeUp(),
      onTransformChanged: () => { this.dirty = true; this.refreshHelpers(); this.notify(); },
      onBackgroundClick: () => this.clearSelection()
    });
    this.viewport.scene.add(this.brushCursor);
    this.viewport.onRender((dt) => this.tick(dt));
    this.viewport.renderer.domElement.addEventListener('pointermove', (e) => {
      this.lastMouse = { x: e.clientX, y: e.clientY };
      if (this.mode === 'build' && this.buildTab === 'sculpter') {
        const p = this.viewport.raycastPoint(e.clientX, e.clientY);
        if (p) this.updateBrushCursor(p);
        else this.updateBrushCursor();
      }
    });

    try {
      const desk = await window.novaDesktop?.isDesktop();
      this.desktop = !!desk;
    } catch {
      this.desktop = false;
    }
    await this.io.checkAutosave();
    window.setInterval(() => this.io.doAutosave(), 30000);
  }

  private tick(dt: number): void {
    if (this.mode === 'animation' && this.anim.playing) {
      this.anim.advance(dt);
    }
  }

  /* ================= sélection ================= */

  get selectedObject(): RuntimeObject | null {
    if (this.selection.length === 0) return null;
    return this.objects.find((o) => o.id === this.selection[this.selection.length - 1]) || null;
  }

  private handlePick(pick: PickResult | null, additive: boolean): void {
    if (this.mode === 'animation') {
      if (pick && pick.object.userData.isJoint) {
        this.rig.selectBone(pick.object.userData.boneId as string);
        return;
      }
      if (pick && pick.object.userData.objectId) {
        this.selectObject(pick.object.userData.objectId as string, additive);
        return;
      }
      return;
    }
    if (this.tool === 'deleteFaces') {
      if (pick) this.deleteFaceClick(pick);
      return;
    }
    if (!pick) {
      if (!additive) this.clearSelection();
      return;
    }
    const objectId = pick.object.userData.objectId as string | undefined;
    if (!objectId) {
      if (!additive) this.clearSelection();
      return;
    }
    this.selectObject(objectId, additive);
  }

  selectObject(id: string, additive: boolean): void {
    if (additive) {
      if (this.selection.includes(id)) this.selection = this.selection.filter((s) => s !== id);
      else this.selection = [...this.selection, id];
    } else {
      this.selection = [id];
    }
    this.selectedBone = null;
    this.rig.refreshWeightVisualization();
    this.updateSelectionVisuals();
    this.updateGizmo();
    this.notify();
  }

  clearSelection(): void {
    this.selection = [];
    this.selectedBone = null;
    this.updateSelectionVisuals();
    this.updateGizmo();
    this.notify();
  }

  updateSelectionVisuals(): void {
    for (const h of this.selectionHelpers) h.parent?.remove(h);
    this.selectionHelpers = [];
    for (const id of this.selection) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) continue;
      const helper = new THREE.BoxHelper(obj.node, new THREE.Color('#ff8a3d'));
      helper.userData.isHelper = true;
      (helper.material as THREE.LineBasicMaterial).transparent = true;
      (helper.material as THREE.LineBasicMaterial).opacity = 0.9;
      this.viewport.scene.add(helper);
      this.selectionHelpers.push(helper);
    }
  }

  refreshHelpers(): void {
    for (const h of this.selectionHelpers) h.update();
  }

  updateGizmo(): void {
    if (!this.viewport) return;
    if (this.mode === 'animation') {
      if (this.selectedBone && this.boneObjects) {
        this.viewport.attachTransform(this.boneObjects.get(this.selectedBone) || null, 'rotate');
        return;
      }
      const sel = this.selectedObject;
      this.viewport.attachTransform(sel ? sel.node : null, this.transformMode);
      return;
    }
    const sel = this.selectedObject;
    if (!sel || this.tool === 'select') {
      this.viewport.attachTransform(null, this.transformMode);
      return;
    }
    const gizmoMode = this.tool === 'rotate' ? 'rotate' : this.tool === 'scale' ? 'scale' : 'translate';
    this.viewport.attachTransform(sel.node, gizmoMode);
  }

  setTool(tool: BuildTool): void {
    this.tool = tool;
    if (!this.viewport) { this.notify(); return; }
    const sculpting = this.mode === 'build' && this.buildTab === 'sculpter';
    this.viewport.setInteraction(
      tool === 'extrude' || tool === 'deleteFaces' ? 'extrude'
        : sculpting ? 'sculpt' : this.mode === 'animation' && this.showWeights ? 'paint' : 'select'
    );
    this.viewport.setTransformVisible(tool !== 'extrude' && tool !== 'deleteFaces' && !sculpting);
    this.clearFaceHighlight();
    this.updateGizmo();
    this.notify();
  }

  setTransformMode(m: 'translate' | 'rotate' | 'scale'): void {
    this.transformMode = m;
    if (!this.viewport) { this.notify(); return; }
    this.viewport.setTransformMode(m);
    if (this.tool === 'select') this.tool = m === 'rotate' ? 'rotate' : m === 'scale' ? 'scale' : 'move';
    this.updateGizmo();
    this.notify();
  }

  /* ================= matériaux ================= */

  getMaterial(id: string): THREE.MeshStandardMaterial {
    return makeThreeMaterial(findMaterialDef(this.materials, id));
  }

  applyMaterialToSelection(materialId: string): void {
    if (this.selection.length === 0) {
      this.toast("Sélectionnez d'abord un objet", 'info');
      return;
    }
    this.pushHistory('Matériau');
    for (const id of this.selection) {
      const obj = this.objects.find((o) => o.id === id);
      if (!obj) continue;
      obj.materialIds = [materialId];
      obj.params.materialId = materialId;
      if ((obj.node as THREE.Mesh).isMesh) {
        (obj.node as THREE.Mesh).material = this.getMaterial(materialId);
      }
    }
    this.dirty = true;
    this.notify();
  }

  updateCustomMaterial(id: string, patch: Partial<MaterialDef>): void {
    const def = this.materials.find((m) => m.id === id);
    if (!def) return;
    Object.assign(def, patch);
    for (const obj of this.objects) {
      if (obj.materialIds.includes(id) && (obj.node as THREE.Mesh).isMesh) {
        (obj.node as THREE.Mesh).material = this.getMaterial(id);
      }
    }
    this.dirty = true;
    this.notify();
  }

  get objectMaterialId(): string {
    const sel = this.selectedObject;
    return sel ? sel.materialIds[0] || 'mat-plastic' : 'mat-plastic';
  }

  /* ================= historique ================= */

  buildSnapshot(): string {
    return serializeScene(
      this.objects, this.materials, this.bones, this.anim.clips, this.characterParams,
      this.faceStates, this.cameraState(),
      {
        showGrid: this.viewport.grid.visible, showAxes: this.viewport.axes.visible,
        shading: this.threeShading, performanceMode: this.viewport.performanceMode
      },
      this.projectName
    );
  }

  pushHistory(_label: string): void {
    this.history.push(this.buildSnapshot());
    if (this.history.length > 25) this.history.shift();
    this.redoStack = [];
    this.dirty = true;
  }

  beginUndoTransaction(): void {
    this.undoSnapshot = this.buildSnapshot();
  }

  commitUndoTransaction(_label: string): void {
    if (!this.undoSnapshot) return;
    this.history.push(this.undoSnapshot);
    if (this.history.length > 25) this.history.shift();
    this.undoSnapshot = null;
    this.dirty = true;
  }

  undo(): void {
    if (this.history.length === 0) {
      this.toast('Rien à annuler', 'info');
      return;
    }
    const snap = this.history.pop()!;
    this.redoStack.push(this.buildSnapshot());
    this.io.loadFromJSON(JSON.parse(snap));
    this.toast('Annulé', 'info');
  }

  redo(): void {
    if (this.redoStack.length === 0) {
      this.toast('Rien à rétablir', 'info');
      return;
    }
    const snap = this.redoStack.pop()!;
    this.history.push(this.buildSnapshot());
    this.io.loadFromJSON(JSON.parse(snap));
    this.toast('Rétabli', 'info');
  }

  get historyCount(): number {
    return this.history.length;
  }

  /* ================= objets ================= */

  addShape(kind: ShapeKind): void {
    this.pushHistory('Forme');
    const geometry = createShapeGeometry(kind);
    geometry.translate(0, this.geometryRestHeight(geometry), 0);
    const id = uid('obj');
    const node = new THREE.Mesh(geometry, this.getMaterial('mat-plastic'));
    node.userData.objectId = id;
    node.name = id;
    this.viewport.contentRoot.add(node);
    this.objects.push({
      id, name: this.shapeLabel(kind), category: 'object', node,
      materialIds: ['mat-plastic'], params: {}, morphs: null, skin: null
    });
    this.animTargets.objects.set(id, node);
    this.selectObject(id, false);
    this.viewport.focusOn(new THREE.Box3().setFromObject(node));
  }

  private geometryRestHeight(g: THREE.BufferGeometry): number {
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    return Math.max(0, -bb.min.y);
  }

  private shapeLabel(kind: ShapeKind): string {
    const labels: Record<ShapeKind, string> = {
      cube: 'Cube', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône',
      plane: 'Plan', torus: 'Tore', capsule: 'Capsule', tube: 'Tube',
      wheel: 'Roue', panel: 'Panneau', wedge: 'Prisme'
    };
    return labels[kind] || 'Objet';
  }

  duplicateSelection(): void {
    const sel = this.selectedObject;
    if (!sel) { this.toast('Sélectionnez un objet à dupliquer', 'info'); return; }
    this.pushHistory('Dupliquer');
    const id = uid('obj');
    let node: THREE.Object3D;
    if (sel.charId && this.characterParams) {
      node = this.char.buildGroup();
      node.position.copy(sel.node.position);
      node.position.x += 0.5;
    } else {
      const mesh = (sel.node as THREE.Mesh).clone();
      mesh.geometry = (sel.node as THREE.Mesh).geometry.clone();
      mesh.position.x += 0.5;
      node = mesh;
    }
    node.traverse((o) => { o.userData.objectId = id; });
    node.userData.objectId = id;
    node.name = id;
    this.viewport.contentRoot.add(node);
    this.objects.push({
      id, name: `${sel.name} (copie)`, category: 'object', node,
      materialIds: [...sel.materialIds], params: { ...sel.params },
      morphs: sel.morphs ? JSON.parse(JSON.stringify(sel.morphs)) : null,
      skin: sel.skin ? { indices: [...sel.skin.indices], weights: [...sel.skin.weights] } : null
    });
    this.animTargets.objects.set(id, node);
    this.selectObject(id, false);
    this.notify();
  }

  deleteSelection(): void {
    if (this.selection.length === 0) { this.toast('Sélectionnez un objet à supprimer', 'info'); return; }
    this.pushHistory('Supprimer');
    for (const id of [...this.selection]) {
      const idx = this.objects.findIndex((o) => o.id === id);
      if (idx < 0) continue;
      const obj = this.objects[idx];
      this.viewport.contentRoot.remove(obj.node);
      this.animTargets.objects.delete(id);
      this.animTargets.meshesWithMorphs.delete(id);
      this.objects.splice(idx, 1);
    }
    this.clearSelection();
    this.notify();
  }

  renameObject(id: string, name: string): void {
    const obj = this.objects.find((o) => o.id === id);
    if (!obj) return;
    obj.name = name;
    this.dirty = true;
    this.notify();
  }

  /* ================= opérations géométriques ================= */

  requireSingleMesh(): { obj: RuntimeObject; mesh: THREE.Mesh } | null {
    const sel = this.selectedObject;
    if (!sel || !(sel.node as THREE.Mesh).isMesh) {
      this.toast('Sélectionnez un objet maillé', 'info');
      return null;
    }
    return { obj: sel, mesh: sel.node as THREE.Mesh };
  }

  replaceGeometry(obj: RuntimeObject, geometry: THREE.BufferGeometry): void {
    const mesh = obj.node as THREE.Mesh;
    const old = mesh.geometry;
    mesh.geometry = geometry;
    old.dispose();
    if (obj.skin) {
      this.rig.weightsToAttributes(geometry, obj.skin);
    }
    this.refreshHelpers();
  }

  subdivideSelected(roundMore = false): void {
    const r = this.requireSingleMesh();
    if (!r) return;
    this.pushHistory(roundMore ? 'Arrondir' : 'Ajouter des détails');
    let g = subdivideGeometry(r.mesh.geometry, roundMore ? 0.5 : 0.3);
    if (roundMore) g = smoothGeometry(g, 0.4, 1);
    this.replaceGeometry(r.obj, g);
    this.toast(roundMore ? 'Angles arrondis' : 'Détails ajoutés au maillage', 'success');
    this.notify();
  }

  smoothSelected(): void {
    const r = this.requireSingleMesh();
    if (!r) return;
    this.pushHistory('Lisser');
    const g = smoothGeometry(r.mesh.geometry, 0.45, 2);
    this.replaceGeometry(r.obj, g);
    this.toast('Surface lissée', 'success');
    this.notify();
  }

  decimateSelected(factor = 0.5): void {
    const r = this.requireSingleMesh();
    if (!r) return;
    this.pushHistory('Optimiser');
    const g = decimateGeometry(r.mesh.geometry, factor);
    this.replaceGeometry(r.obj, g);
    this.toast('Maillage optimisé (polygones réduits)', 'success');
    this.notify();
  }

  solidifySelected(thickness = 0.05): void {
    const r = this.requireSingleMesh();
    if (!r) return;
    this.pushHistory('Ajouter une épaisseur');
    const g = solidifyGeometry(r.mesh.geometry, thickness);
    this.replaceGeometry(r.obj, g);
    this.toast('Épaisseur ajoutée', 'success');
    this.notify();
  }

  mergeSelection(op: 'union' | 'subtract' | 'intersect'): void {
    if (this.selection.length < 2) {
      this.toast('Sélectionnez 2 objets ou plus (Ctrl+clic pour en ajouter)', 'info');
      return;
    }
    const objs = this.selection.map((id) => this.objects.find((o) => o.id === id)!).filter(Boolean);
    if (objs.length < 2) return;
    this.pushHistory(op === 'union' ? 'Fusionner' : op === 'subtract' ? 'Découper' : 'Intersection');

    let accGeom = ensureIndexed((objs[0].node as THREE.Mesh).geometry.clone());
    accGeom.applyMatrix4(objs[0].node.matrixWorld);
    for (let i = 1; i < objs.length; i++) {
      const g = ensureIndexed((objs[i].node as THREE.Mesh).geometry.clone());
      g.applyMatrix4(objs[i].node.matrixWorld);
      const result = booleanOp(accGeom, g, op, new THREE.Matrix4(), new THREE.Matrix4());
      if (!result) {
        this.toast('Opération impossible sur ces formes (géométries non fermées ou trop complexes)', 'error');
        return;
      }
      accGeom = result;
    }
    accGeom.applyMatrix4(new THREE.Matrix4().copy(objs[0].node.matrixWorld).invert());

    const mergedId = uid('obj');
    const node = new THREE.Mesh(accGeom, this.getMaterial(objs[0].materialIds[0]));
    node.userData.objectId = mergedId;
    node.name = mergedId;
    node.position.copy(objs[0].node.position);
    node.quaternion.copy(objs[0].node.quaternion);
    node.scale.copy(objs[0].node.scale);
    this.viewport.contentRoot.add(node);
    this.animTargets.objects.set(mergedId, node);
    for (const o of objs) {
      this.viewport.contentRoot.remove(o.node);
      this.animTargets.objects.delete(o.id);
      this.animTargets.meshesWithMorphs.delete(o.id);
    }
    this.objects = this.objects.filter((o) => !this.selection.includes(o.id));
    this.objects.push({
      id: mergedId, name: op === 'union' ? 'Fusion' : op === 'subtract' ? 'Découpe' : 'Intersection',
      category: 'object', node, materialIds: [...objs[0].materialIds], params: {}, morphs: null, skin: null
    });
    this.selection = [mergedId];
    this.viewport.focusOn(new THREE.Box3().setFromObject(node));
    this.updateSelectionVisuals();
    this.updateGizmo();
    this.toast(op === 'union' ? 'Objets fusionnés (union géométrique réelle)' : 'Découpe réalisée (soustraction géométrique réelle)', 'success');
    this.notify();
  }

  splitSelection(): void {
    const r = this.requireSingleMesh();
    if (!r) return;
    this.pushHistory('Séparer');
    const baked = ensureIndexed(r.mesh.geometry.clone());
    baked.applyMatrix4(r.mesh.matrixWorld);
    const parts = splitIntoComponents(baked);
    if (parts.length < 2) {
      this.toast("Cet objet ne contient qu'une seule partie connectée", 'info');
      return;
    }
    this.viewport.contentRoot.remove(r.obj.node);
    this.animTargets.objects.delete(r.obj.id);
    this.objects = this.objects.filter((o) => o.id !== r.obj.id);
    const newIds: string[] = [];
    parts.forEach((g, i) => {
      const id = uid('obj');
      const node = new THREE.Mesh(g, this.getMaterial(r.obj.materialIds[0]));
      node.userData.objectId = id;
      node.name = id;
      this.viewport.contentRoot.add(node);
      this.animTargets.objects.set(id, node);
      this.objects.push({
        id, name: `${r.obj.name} ${i + 1}`, category: 'object', node,
        materialIds: [...r.obj.materialIds], params: {}, morphs: null, skin: null
      });
      newIds.push(id);
    });
    this.selection = newIds;
    this.updateSelectionVisuals();
    this.toast(`${parts.length} parties séparées`, 'success');
    this.notify();
  }

  mirrorSelection(axis: 'x' | 'y' | 'z'): void {
    const sel = this.selectedObject;
    if (!sel) { this.toast('Sélectionnez un objet', 'info'); return; }
    this.pushHistory('Symétrie');
    const id = uid('obj');
    let node: THREE.Object3D;
    if (sel.charId && this.characterParams) {
      node = this.char.buildGroup();
      node.position.set(-sel.node.position.x, sel.node.position.y, sel.node.position.z);
      this.toast('Copie symétrique du personnage créée', 'success');
    } else {
      const baked = ensureIndexed((sel.node as THREE.Mesh).geometry.clone());
      baked.applyMatrix4(sel.node.matrixWorld);
      const mirror = new THREE.Matrix4().makeScale(
        axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, axis === 'z' ? -1 : 1
      );
      const mirrored = baked.clone().applyMatrix4(mirror);
      this.flipWinding(mirrored);
      mirrored.computeVertexNormals();
      node = new THREE.Mesh(mirrored, this.getMaterial(sel.materialIds[0]));
      this.toast('Copie symétrique créée', 'success');
    }
    node.traverse((o) => { o.userData.objectId = id; });
    node.userData.objectId = id;
    node.name = id;
    this.viewport.contentRoot.add(node);
    this.objects.push({
      id, name: `${sel.name} (miroir)`, category: 'object', node,
      materialIds: [...sel.materialIds], params: { ...sel.params }, morphs: null, skin: null
    });
    this.animTargets.objects.set(id, node);
    this.selectObject(id, false);
    this.notify();
  }

  flipWinding(g: THREE.BufferGeometry): void {
    const index = g.index;
    if (!index) return;
    const arr = index.array as Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = t;
    }
    index.needsUpdate = true;
  }

  /* ================= extrusion ================= */

  clearFaceHighlight(): void {
    if (this.faceGroupMesh) {
      this.viewport.scene.remove(this.faceGroupMesh);
      (this.faceGroupMesh.geometry as THREE.BufferGeometry).dispose();
      this.faceGroupMesh = null;
    }
    this.faceGroup = null;
  }

  private showFaceHighlight(pick: PickResult): void {
    this.clearFaceHighlight();
    if (pick.faceIndex < 0 || !(pick.object as THREE.Mesh).isMesh) return;
    const geometry = (pick.object as THREE.Mesh).geometry;
    const group = faceGroupFromPick(geometry, pick.faceIndex);
    this.faceGroup = group;
    const index = geometry.index!;
    const tris: number[] = [];
    for (const t of group) {
      tris.push(index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', (geometry.attributes.position as THREE.BufferAttribute).clone());
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(tris), 1));
    const mat = new THREE.MeshBasicMaterial({
      color: '#ff8a3d', transparent: true, opacity: 0.55, depthTest: false,
      polygonOffset: true, polygonOffsetFactor: -2
    });
    this.faceGroupMesh = new THREE.Mesh(g, mat);
    this.faceGroupMesh.renderOrder = 990;
    this.faceGroupMesh.position.copy(pick.object.getWorldPosition(new THREE.Vector3()));
    this.faceGroupMesh.quaternion.copy(pick.object.getWorldQuaternion(new THREE.Quaternion()));
    this.faceGroupMesh.scale.copy(pick.object.getWorldScale(new THREE.Vector3()));
    this.viewport.scene.add(this.faceGroupMesh);
  }

  private extrudeDown(pick: PickResult): void {
    const mesh = pick.object as THREE.Mesh;
    if (!mesh.isMesh) return;
    this.showFaceHighlight(pick);
    if (!this.faceGroup || this.faceGroup.size === 0) return;
    const obj = this.objects.find((o) => o.id === mesh.userData.objectId);
    if (!obj) return;
    this.extrudeObject = obj;
    this.extrudeGeometry = mesh.geometry;

    const index = mesh.geometry.index!;
    const p = mesh.geometry.attributes.position.array as Float32Array;
    const acc = new THREE.Vector3();
    for (const t of this.faceGroup) {
      const ia = index.getX(t * 3), ib = index.getX(t * 3 + 1), ic = index.getX(t * 3 + 2);
      const e1 = new THREE.Vector3(p[ib * 3] - p[ia * 3], p[ib * 3 + 1] - p[ia * 3 + 1], p[ib * 3 + 2] - p[ia * 3 + 2]);
      const e2 = new THREE.Vector3(p[ic * 3] - p[ia * 3], p[ic * 3 + 1] - p[ia * 3 + 1], p[ic * 3 + 2] - p[ia * 3 + 2]);
      const n = new THREE.Vector3().copy(e1).cross(e2);
      if (n.lengthSq() > 0) acc.add(n.normalize());
    }
    acc.normalize();
    const worldNormal = acc.clone().transformDirection(mesh.matrixWorld).normalize();
    const origin = pick.point.clone();
    const ndc = this.viewport.ndcFromClient(this.lastMouse.x, this.lastMouse.y);
    this.extrudeStart = {
      normal: worldNormal,
      screenDir: this.viewport.screenDirectionOfNormal(worldNormal, origin),
      screenStart: ndc,
      dist0: this.viewport.camera.position.distanceTo(origin)
    };
    this.extrudeDistance = 0;
    this.beginUndoTransaction();
  }

  private extrudeMove(pick: PickResult | null, e: PointerEvent): void {
    if (!this.extrudeStart || !this.extrudeObject || !this.extrudeGeometry || !this.faceGroup) return;
    void pick;
    const ndc = this.viewport.ndcFromClient(e.clientX, e.clientY);
    const delta = new THREE.Vector2(ndc.x - this.extrudeStart.screenStart.x, ndc.y - this.extrudeStart.screenStart.y);
    this.extrudeDistance = delta.dot(this.extrudeStart.screenDir) * this.extrudeStart.dist0 * 1.4;
    const preview = extrudeFaceGroup(this.extrudeGeometry, this.faceGroup, this.extrudeDistance);
    const mesh = this.extrudeObject.node as THREE.Mesh;
    const old = mesh.geometry;
    mesh.geometry = preview;
    old.dispose();
    this.refreshHelpers();
    this.notify();
  }

  private extrudeUp(): void {
    if (!this.extrudeStart || !this.extrudeObject || !this.extrudeGeometry || !this.faceGroup) {
      this.clearFaceHighlight();
      this.extrudeStart = null;
      return;
    }
    const finalGeom = extrudeFaceGroup(this.extrudeGeometry, this.faceGroup, this.extrudeDistance);
    this.replaceGeometry(this.extrudeObject, finalGeom);
    this.commitUndoTransaction('Extruder');
    this.clearFaceHighlight();
    this.extrudeStart = null;
    this.extrudeGeometry = null;
    this.extrudeObject = null;
    this.toast('Face extrudée', 'success');
    this.notify();
  }

  private deleteFaceClick(pick: PickResult): void {
    const mesh = pick.object as THREE.Mesh;
    if (!mesh.isMesh || pick.faceIndex < 0) return;
    const obj = this.objects.find((o) => o.id === mesh.userData.objectId);
    if (!obj) return;
    const group = faceGroupFromPick(mesh.geometry, pick.faceIndex);
    this.pushHistory('Supprimer une partie');
    const g = deleteFaces(mesh.geometry, group);
    this.replaceGeometry(obj, g);
    this.toast('Partie supprimée', 'success');
    this.notify();
  }

  /* ================= sculpture ================= */

  private sculptDown(pick: PickResult): void {
    if (this.mode === 'animation' && this.showWeights) {
      this.anim.paintStrokeDown(pick.point);
      return;
    }
    const mesh = pick.object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const obj = this.objects.find((o) => o.id === mesh.userData.objectId);
    if (!obj) return;
    this.sculptTarget = obj;
    this.sculptEngine.beginStroke(mesh);
    this.grabLast = null;
    this.grabAccum = new THREE.Vector3();
    this.beginUndoTransaction();
    this.applyBrushAt(pick.point, null);
  }

  private sculptMove(pick: PickResult | null, e: PointerEvent): void {
    if (this.mode === 'animation' && this.showWeights) {
      if (pick) this.anim.paintStrokeMove(pick.point);
      return;
    }
    if (!this.sculptTarget) return;
    let point: THREE.Vector3;
    if (pick && (pick.object as THREE.Mesh).isMesh) {
      point = pick.point;
    } else {
      const projected = this.projectOnSculptPlane(e);
      if (!projected) return;
      point = projected;
    }
    this.applyBrushAt(point, e);
  }

  private projectOnSculptPlane(e: PointerEvent): THREE.Vector3 | null {
    if (!this.sculptPlaneCenter) return null;
    const ndc = this.viewport.ndcFromClient(e.clientX, e.clientY);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, this.viewport.camera);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      this.viewport.camera.getWorldDirection(new THREE.Vector3()).negate(),
      this.sculptPlaneCenter
    );
    const out = new THREE.Vector3();
    return raycaster.ray.intersectPlane(plane, out) ? out : null;
  }

  private sculptUp(): void {
    if (this.mode === 'animation' && this.showWeights) return;
    if (this.sculptTarget) {
      this.commitUndoTransaction('Sculpture');
      this.sculptEngine.endStroke();
      this.sculptTarget = null;
      this.sculptPlaneCenter = null;
      this.notify();
    }
  }

  private applyBrushAt(worldPoint: THREE.Vector3, e: PointerEvent | null): void {
    const obj = this.sculptTarget;
    if (!obj) return;
    const mesh = obj.node as THREE.Mesh;
    if (!mesh.isMesh) return;
    this.sculptPlaneCenter = worldPoint.clone();

    let grabOffset: THREE.Vector3 | null = null;
    const delta2 = new THREE.Vector2(0, 0);
    if (this.brush === 'grab') {
      if (e && this.grabLast) {
        const dx = e.clientX - this.grabLast.x;
        const dy = e.clientY - this.grabLast.y;
        const right = new THREE.Vector3();
        this.viewport.camera.getWorldDirection(right);
        right.cross(this.viewport.camera.up).normalize();
        const up = this.viewport.camera.up.clone();
        const dist = this.viewport.camera.position.distanceTo(worldPoint);
        const scale = dist * 0.0016;
        this.grabAccum = (this.grabAccum || new THREE.Vector3())
          .add(right.multiplyScalar(dx * scale))
          .add(up.multiplyScalar(dy * scale));
      }
      grabOffset = this.grabAccum ? this.grabAccum.clone() : new THREE.Vector3();
    }
    if (e) this.grabLast = { x: e.clientX, y: e.clientY };

    this.sculptEngine.applyBrush(this.brush, worldPoint, this.viewport.camera, this.brushSettings, delta2, grabOffset);
    this.dirty = true;
    this.updateBrushCursor(worldPoint);
  }

  updateBrushCursor(worldPoint?: THREE.Vector3): void {
    const sculptActive = this.mode === 'build' && this.buildTab === 'sculpter';
    if (!sculptActive || !worldPoint) {
      this.brushCursor.visible = false;
      return;
    }
    this.brushCursor.visible = true;
    this.brushCursor.position.copy(worldPoint);
    this.brushCursor.scale.setScalar(this.brushSettings.size);
  }

  setBrush(kind: BrushKind): void {
    this.brush = kind;
    this.notify();
  }

  setBrushSettings(patch: Partial<BrushSettings>): void {
    Object.assign(this.brushSettings, patch);
    this.brushCursor.scale.setScalar(this.brushSettings.size);
    this.notify();
  }

  /* ================= modes ================= */

  setMode(mode: Mode): void {
    this.mode = mode;
    if (this.viewport) {
      if (mode === 'animation') {
        this.viewport.setInteraction('select');
        this.viewport.setTransformVisible(true);
        if (!this.rig.hasRig && this.char.hasCharacter && !this.char.characterRigged) {
          this.toast("Cliquez sur « Préparer cet objet pour l'animation » pour créer le squelette", 'info');
        }
      } else {
        this.anim.pause();
        this.viewport.setInteraction(this.buildTab === 'sculpter' ? 'sculpt' : 'select');
        this.viewport.setTransformVisible(this.buildTab !== 'sculpter');
      }
    }
    this.updateGizmo();
    this.notify();
  }

  setBuildTab(tab: BuildTab): void {
    this.buildTab = tab;
    if (this.viewport) {
      if (tab === 'sculpter') {
        this.viewport.setInteraction('sculpt');
        this.viewport.setTransformVisible(false);
        this.viewport.detachTransform();
      } else {
        this.viewport.setInteraction('select');
        this.viewport.setTransformVisible(true);
        this.updateGizmo();
      }
    }
    this.updateBrushCursor();
    this.notify();
  }

  /* ================= vue ================= */

  setView(view: 'front' | 'back' | 'left' | 'right' | 'top' | 'perspective'): void {
    if (this.viewport) this.viewport.setView(view);
  }

  focusSelection(): void {
    if (!this.viewport) return;
    const box = new THREE.Box3();
    let empty = true;
    const ids = this.selectedBone ? [] : this.selection;
    if (ids.length === 0) {
      for (const o of this.objects) {
        box.expandByObject(o.node);
        empty = false;
      }
    } else {
      for (const id of ids) {
        const o = this.objects.find((x) => x.id === id);
        if (o) {
          box.expandByObject(o.node);
          empty = false;
        }
      }
    }
    this.viewport.focusOn(empty ? null : box);
  }

  toggleGrid(): void {
    if (!this.viewport) return;
    this.viewport.setGridVisible(!this.viewport.grid.visible);
    this.notify();
  }

  toggleAxes(): void {
    if (!this.viewport) return;
    this.viewport.setAxesVisible(!this.viewport.axes.visible);
    this.notify();
  }

  get gridVisible(): boolean { return this.viewport ? this.viewport.grid.visible : true; }
  get axesVisible(): boolean { return this.viewport ? this.viewport.axes.visible : true; }

  setShading(mode: ShadingMode): void {
    this.threeShading = mode;
    if (this.viewport) this.viewport.setShading(mode);
    this.notify();
  }

  get shading(): ShadingMode { return this.threeShading; }

  setPerformanceMode(on: boolean): void {
    if (this.viewport) this.viewport.setPerformanceMode(on);
    this.notify();
  }

  get performanceMode(): boolean { return this.viewport ? this.viewport.performanceMode : false; }

  cameraState(): CameraState {
    if (!this.viewport) return { position: [3.5, 2.8, 4.2], target: [0, 0.5, 0] };
    return {
      position: this.viewport.camera.position.toArray() as [number, number, number],
      target: this.viewport.orbit.target.toArray() as [number, number, number]
    };
  }

  /* ================= tutoriel ================= */

  startTutorial(): void {
    this.showTutorial = true;
    this.tutorialStep = 0;
    this.notify();
  }

  tutorialNext(): void {
    this.tutorialStep++;
    this.notify();
  }

  tutorialPrev(): void {
    this.tutorialStep = Math.max(0, this.tutorialStep - 1);
    this.notify();
  }

  tutorialClose(): void {
    this.showTutorial = false;
    this.notify();
  }

  frameBreak(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  get stats(): { objects: number; triangles: number } {
    let triangles = 0;
    for (const o of this.objects) {
      const g = (o.node as THREE.Mesh).geometry;
      if (g) {
        if (g.index) triangles += g.index.count / 3;
        else if (g.attributes.position) triangles += g.attributes.position.count / 3;
      }
    }
    return { objects: this.objects.length, triangles: Math.round(triangles) };
  }

  get rig(): CharacterOps['rig'] {
    return this.char.rig;
  }
}

export type AnimTargets = {
  bones: Map<string, THREE.Bone>;
  objects: Map<string, THREE.Object3D>;
  meshesWithMorphs: Map<string, THREE.Mesh>;
};
