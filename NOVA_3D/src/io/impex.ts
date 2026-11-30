import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export type ExportFormat = 'glb' | 'gltf';

export async function exportScene(
  scene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  format: ExportFormat
): Promise<ArrayBuffer | string> {
  const exporter = new GLTFExporter();
  const options = {
    binary: format === 'glb',
    animations,
    onlyVisible: true,
    truncateDrawRange: true
  };
  return new Promise((resolve, reject) => {
    exporter.parse(scene, (result) => resolve(result as ArrayBuffer | string), (err) => reject(err), options);
  });
}

export async function importGLB(data: ArrayBuffer): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(data, '', (gltf) => resolve(gltf.scene), (err) => reject(err));
  });
}

export async function importFBX(data: ArrayBuffer): Promise<THREE.Group> {
  const loader = new FBXLoader();
  return new Promise((resolve, reject) => {
    try {
      const obj = loader.parse(data, '');
      resolve(obj);
    } catch (e) {
      reject(e);
    }
  });
}

export function importOBJ(text: string): THREE.Group {
  const loader = new OBJLoader();
  return loader.parse(text);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function downloadBlob(data: ArrayBuffer | string, filename: string, mime: string): void {
  const blob = new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function describeGeometryStats(root: THREE.Object3D): { meshes: number; triangles: number; bones: number; animations: number } {
  let meshes = 0;
  let triangles = 0;
  let bones = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if ((m as unknown as THREE.Bone).isBone) bones++;
    if (m.isMesh && m.geometry) {
      meshes++;
      const g = m.geometry;
      if (g.index) triangles += g.index.count / 3;
      else if (g.attributes.position) triangles += g.attributes.position.count / 3;
    }
  });
  return { meshes, triangles: Math.round(triangles), bones, animations: 0 };
}
