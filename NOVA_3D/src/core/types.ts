export type Vec3 = [number, number, number];

export interface MaterialDef {
  id: string;
  name: string;
  color: string;
  roughness: number;
  metalness: number;
  transparent: boolean;
  opacity: number;
  emissive?: string;
  doubleSided?: boolean;
}

export interface MeshData {
  positions: number[];
  normals?: number[];
  uvs?: number[];
  indices?: number[];
}

export interface MorphTargetData {
  name: string;
  deltas: number[];
}

export interface SkinData {
  indices: number[];
  weights: number[];
}

export interface ObjectTransform {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface SceneObjectData {
  id: string;
  name: string;
  category: 'object' | 'character';
  geometry: MeshData;
  materialId: string;
  transform: ObjectTransform;
  visible: boolean;
  morphs?: MorphTargetData[];
  skin?: SkinData;
  params?: Record<string, number | string | boolean>;
}

export interface BoneData {
  id: string;
  name: string;
  parent: string | null;
  head: Vec3;
  tail: Vec3;
  radius: number;
}

export interface AnimKey {
  t: number;
  value: number[];
}

export interface AnimChannel {
  boneId: string;
  property: string;
  keys: AnimKey[];
}

export interface AnimationClipData {
  id: string;
  name: string;
  duration: number;
  channels: AnimChannel[];
}

export interface CameraState {
  position: Vec3;
  target: Vec3;
}

export interface NovaDocument {
  version: 1;
  app: 'NOVA 3D';
  name: string;
  createdAt: string;
  updatedAt: string;
  objects: SceneObjectData[];
  materials: MaterialDef[];
  bones: BoneData[];
  animations: AnimationClipData[];
  faceStates?: Record<string, number>;
  camera?: CameraState;
  settings?: {
    showGrid?: boolean;
    showAxes?: boolean;
    shading?: 'solid' | 'wireframe' | 'material';
    performanceMode?: boolean;
  };
}

export interface SerializedMaterialUse {
  [objectId: string]: string;
}
