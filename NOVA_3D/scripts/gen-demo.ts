/* Génère demo/demo-scene.nova via le sérialiseur réel du logiciel. Exécution : npm run gen-demo */
import * as THREE from 'three';
import * as fs from 'fs';
import * as path from 'path';
import { createShapeGeometry } from '../src/core/shapes';
import { serializeScene, RuntimeObject } from '../src/io/serialize';
import { MaterialDef } from '../src/core/types';

const materials: MaterialDef[] = [
  { id: 'demo-metal', name: 'Métal bleu', color: '#4a90d9', roughness: 0.25, metalness: 0.9, transparent: false, opacity: 1 },
  { id: 'demo-plastic', name: 'Plastique rouge', color: '#d94a4a', roughness: 0.6, metalness: 0, transparent: false, opacity: 1 },
  { id: 'demo-sol', name: 'Sol', color: '#8a8f98', roughness: 0.9, metalness: 0, transparent: false, opacity: 1 }
];

function makeObj(id: string, name: string, kind: Parameters<typeof createShapeGeometry>[0], mat: string, pos: [number, number, number], scale: [number, number, number]): RuntimeObject {
  const mesh = new THREE.Mesh(createShapeGeometry(kind));
  mesh.position.set(...pos);
  mesh.scale.set(...scale);
  return { id, name, category: 'object', node: mesh, materialIds: [mat], params: {}, morphs: null, skin: null };
}

const objects = [
  makeObj('demo-sol', 'Sol', 'plane', 'demo-sol', [0, 0, 0], [6, 1, 6]),
  makeObj('demo-cube', 'Cube', 'cube', 'demo-plastic', [-1.2, 0.5, 0], [1, 1, 1]),
  makeObj('demo-sphere', 'Sphère', 'sphere', 'demo-metal', [1.2, 0.5, 0], [1, 1, 1]),
  makeObj('demo-cylindre', 'Cylindre', 'cylinder', 'demo-metal', [0, 0.5, -1.4], [0.6, 1, 0.6])
];

const json = serializeScene(
  objects,
  materials,
  [],
  [],
  null,
  {},
  { position: [3.5, 2.8, 4.2], target: [0, 0.5, 0] },
  { showGrid: true, showAxes: true, shading: 'material', performanceMode: false },
  'Scène de démonstration'
);

const outDir = path.join(__dirname, '..', 'demo');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'demo-scene.nova'), json, 'utf8');
console.log('demo/demo-scene.nova écrit (' + json.length + ' octets)');
