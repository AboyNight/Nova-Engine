import * as THREE from 'three';
import type { MaterialDef } from './types';

export function makeThreeMaterial(def: MaterialDef): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name: def.name,
    color: new THREE.Color(def.color),
    roughness: def.roughness,
    metalness: def.metalness,
    transparent: def.transparent,
    opacity: def.opacity,
    side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
  if (def.emissive) {
    m.emissive = new THREE.Color(def.emissive);
    m.emissiveIntensity = 0.35;
  }
  return m;
}

export interface PresetMaterial extends MaterialDef { }

export const MATERIAL_LIBRARY: PresetMaterial[] = [
  { id: 'mat-plastic', name: 'Plastique', color: '#4a90d9', roughness: 0.45, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-metal', name: 'Métal', color: '#b8bcc2', roughness: 0.25, metalness: 1.0, transparent: false, opacity: 1 },
  { id: 'mat-gold', name: 'Métal doré', color: '#d9a441', roughness: 0.3, metalness: 1.0, transparent: false, opacity: 1 },
  { id: 'mat-wood', name: 'Bois', color: '#8a5a2b', roughness: 0.75, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-glass', name: 'Verre', color: '#cfe8ef', roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.35 },
  { id: 'mat-leather', name: 'Cuir', color: '#6b3e26', roughness: 0.65, metalness: 0.05, transparent: false, opacity: 1 },
  { id: 'mat-fabric', name: 'Tissu', color: '#b04a5a', roughness: 0.95, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-stone', name: 'Pierre', color: '#8d8d85', roughness: 0.9, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-skin', name: 'Peau', color: '#e8b48f', roughness: 0.6, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-rubber', name: 'Caoutchouc', color: '#2b2b2e', roughness: 0.98, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-white', name: 'Blanc mat', color: '#e6e6e6', roughness: 0.5, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-black', name: 'Noir brillant', color: '#151518', roughness: 0.2, metalness: 0.2, transparent: false, opacity: 1 },
  { id: 'mat-red', name: 'Rouge', color: '#c0392b', roughness: 0.4, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-green', name: 'Vert', color: '#27ae60', roughness: 0.4, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-yellow', name: 'Jaune', color: '#f1c40f', roughness: 0.4, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-eyes-white', name: 'Blanc des yeux', color: '#f4f2ee', roughness: 0.15, metalness: 0.0, transparent: false, opacity: 1 },
  { id: 'mat-iris', name: 'Iris', color: '#3a5a3a', roughness: 0.1, metalness: 0.1, transparent: false, opacity: 1 },
  { id: 'mat-hair', name: 'Cheveux', color: '#3d2b1f', roughness: 0.55, metalness: 0.05, transparent: false, opacity: 1 }
];

export function defaultMaterial(): MaterialDef {
  return { ...MATERIAL_LIBRARY[0] };
}

export function findMaterialDef(materials: MaterialDef[], id: string): MaterialDef {
  return materials.find((m) => m.id === id) || defaultMaterial();
}
