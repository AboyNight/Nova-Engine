import * as THREE from 'three';
import type {
  NovaDocument, SceneObjectData, MeshData, MorphTargetData, CameraState, MaterialDef,
  BoneData, AnimationClipData
} from '../core/types';
import type { CharacterParams } from '../character/character';

export interface RuntimeObject {
  id: string;
  name: string;
  category: 'object' | 'character';
  node: THREE.Object3D;
  materialIds: string[];
  params: Record<string, string | number | boolean>;
  morphs: MorphTargetData[] | null;
  skin: { indices: number[]; weights: number[] } | null;
  charId?: string;
  part?: string;
}

export function geometryToMeshData(geometry: THREE.BufferGeometry): MeshData {
  const pos = geometry.attributes.position.array as ArrayLike<number>;
  const data: MeshData = { positions: Array.from(pos) };
  if (geometry.attributes.normal) data.normals = Array.from(geometry.attributes.normal.array as ArrayLike<number>);
  if (geometry.attributes.uv) data.uvs = Array.from(geometry.attributes.uv.array as ArrayLike<number>);
  if (geometry.index) data.indices = Array.from(geometry.index.array as ArrayLike<number>);
  return data;
}

export function meshDataToGeometry(data: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.positions), 3));
  if (data.normals) g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(data.normals), 3));
  if (data.uvs) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(data.uvs), 2));
  if (data.indices) g.setIndex(new THREE.BufferAttribute(new Uint32Array(data.indices), 1));
  if (!data.normals) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function objectToData(obj: RuntimeObject): SceneObjectData {
  const node = obj.node;
  const geometry = (node as THREE.Mesh).isMesh
    ? (node as THREE.Mesh).geometry
    : new THREE.BufferGeometry();
  const materialIds = obj.materialIds.length ? obj.materialIds : ['mat-plastic'];
  return {
    id: obj.id,
    name: obj.name,
    category: obj.category,
    geometry: geometryToMeshData(geometry),
    materialId: materialIds[0],
    transform: {
      position: node.position.toArray() as [number, number, number],
      rotation: [node.rotation.x, node.rotation.y, node.rotation.z],
      scale: node.scale.toArray() as [number, number, number]
    },
    visible: node.visible,
    morphs: obj.morphs || undefined,
    skin: obj.skin || undefined,
    params: { ...obj.params }
  };
}

export function makeDocument(name = 'Sans titre'): NovaDocument {
  return {
    version: 1,
    app: 'NOVA 3D',
    name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    objects: [],
    materials: [],
    bones: [],
    animations: [],
    faceStates: {},
    settings: { showGrid: true, showAxes: true, shading: 'material', performanceMode: false }
  };
}

export function serializeScene(
  objects: RuntimeObject[],
  materials: MaterialDef[],
  bones: BoneData[],
  animations: AnimationClipData[],
  character: CharacterParams | null,
  faceStates: Record<string, number>,
  camera: CameraState,
  settings: NovaDocument['settings'],
  name: string
): string {
  const doc: NovaDocument & { character?: CharacterParams } = makeDocument(name);
  doc.name = name;
  doc.updatedAt = new Date().toISOString();
  doc.objects = objects.map(objectToData);
  doc.materials = JSON.parse(JSON.stringify(materials));
  doc.bones = JSON.parse(JSON.stringify(bones));
  doc.animations = JSON.parse(JSON.stringify(animations));
  doc.faceStates = { ...faceStates };
  doc.camera = camera;
  doc.settings = settings ? { ...settings } : undefined;
  if (character) doc.character = { ...character };
  return JSON.stringify(doc);
}

export function restoreCharacterParams(doc: NovaDocument): CharacterParams | null {
  const c = (doc as NovaDocument & { character?: CharacterParams }).character;
  return c || null;
}
