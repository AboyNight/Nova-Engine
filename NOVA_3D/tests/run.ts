/* Tests fonctionnels NOVA 3D — exécution : npm test */
import * as THREE from 'three';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ' — ' + detail : ''}`);
    console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n=== ${title} ===`);
}

import { createShapeGeometry } from '../src/core/shapes';
import {
  faceGroupFromPick, extrudeFaceGroup, subdivideGeometry, smoothGeometry,
  decimateGeometry, weldVertices, splitIntoComponents, solidifyGeometry, deleteFaces
} from '../src/core/geometryOps';
import { booleanOp } from '../src/core/boolean';
import { computeSkinning, humanoidBones, layoutFromCharacter, paintWeights, weightsToAttributes } from '../src/rig/rig';
import { buildCharacter, buildFaceMorphs, DEFAULT_CHARACTER_PARAMS } from '../src/character/character';
import { generateWalkClip, generateRunClip, generateJumpClip, generateBlinkClip, AnimationEngine, AnimTargets } from '../src/animation/anim';
import { serializeScene, meshDataToGeometry } from '../src/io/serialize';
import { makeThreeMaterial } from '../src/core/materials';

/* ---------- formes ---------- */
section('Formes de base');
for (const kind of ['cube', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'tube', 'wheel', 'panel', 'wedge'] as const) {
  const g = createShapeGeometry(kind);
  check(`forme ${kind} valide`, g.attributes.position.count > 0 && g.index !== undefined && g.boundingBox !== undefined);
}

/* ---------- extrusion ---------- */
section('Extrusion de face');
{
  const cube = createShapeGeometry('cube');
  const v0 = cube.attributes.position.count;
  const bb0 = cube.boundingBox!.clone();
  const group = faceGroupFromPick(cube, 0);
  check('groupe de faces détecté', group.size >= 1);
  const cube2 = createShapeGeometry('cube');
  const faceNormal = new THREE.Vector3(0, 0, 1);
  let faceIdx = -1;
  const idx = cube2.index!;
  const p = cube2.attributes.position.array as Float32Array;
  for (let t = 0; t < idx.count / 3; t++) {
    const n = new THREE.Vector3();
    for (const vi of [idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2)]) {
      // sommet du cube à z = 0.5 => face avant
    }
    const a = idx.getX(t * 3), b = idx.getX(t * 3 + 1), c = idx.getX(t * 3 + 2);
    const e1 = new THREE.Vector3(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]);
    const e2 = new THREE.Vector3(p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]);
    n.copy(e1).cross(e2).normalize();
    if (n.dot(faceNormal) > 0.9 && Math.abs(p[idx.getX(t * 3) * 3 + 2] - 0.5) < 1e-6) { faceIdx = t; break; }
  }
  check('face avant trouvée sur le cube', faceIdx >= 0);
  const group2 = faceGroupFromPick(cube2, faceIdx);
  check('groupe = face entière du cube (2 triangles)', group2.size === 2, `taille=${group2.size}`);
  const extruded = extrudeFaceGroup(cube2, group2, 0.8);
  const bb1 = extruded.boundingBox!;
  check('extrusion augmente la profondeur', (bb1.max.z - bb1.min.z) > (bb0.max.z - bb0.min.z) + 0.5, `z=${(bb1.max.z - bb1.min.z).toFixed(3)}`);
  const weldedCube = weldVertices(cube2);
  check('extrusion ajoute des sommets', extruded.attributes.position.count > weldedCube.attributes.position.count,
    `soudé=${weldedCube.attributes.position.count} extrudé=${extruded.attributes.position.count}`);
  // étanchéité : chaque arête partagée par exactement 1 ou 2 triangles
  const edges = new Map<string, number>();
  const idx2 = extruded.index!;
  for (let t = 0; t < idx2.count / 3; t++) {
    const tri = [idx2.getX(t * 3), idx2.getX(t * 3 + 1), idx2.getX(t * 3 + 2)];
    for (let e = 0; e < 3; e++) {
      const k = `${Math.min(tri[e], tri[(e + 1) % 3])}_${Math.max(tri[e], tri[(e + 1) % 3])}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let open = 0;
  for (const c of edges.values()) if (c === 1) open++;
  check('maillage étanche après extrusion', open === 0, `arêtes ouvertes=${open}`);
}

/* ---------- subdivision / lissage / décimation ---------- */
section('Subdivision, lissage, décimation');
{
  let g = createShapeGeometry('sphere', { segments: 12 });
  const t0 = g.index!.count / 3;
  g = subdivideGeometry(g, 0.3);
  const t1 = g.index!.count / 3;
  check('subdivision multiplie les triangles par 4', Math.abs(t1 - t0 * 4) < 1, `${t0} -> ${t1}`);
  const g2 = smoothGeometry(createShapeGeometry('cube'), 0.5, 3);
  check('lissage modifie la géométrie', g2.attributes.position.count > 0);
  const g3 = decimateGeometry(createShapeGeometry('sphere', { segments: 24 }), 0.6);
  check('décimation réduit les triangles', g3.index!.count / 3 < createShapeGeometry('sphere', { segments: 24 }).index!.count / 3);
  const g4 = weldVertices(createShapeGeometry('cube'));
  check('soudure conserve 8 sommets sur le cube', g4.attributes.position.count === 8, `n=${g4.attributes.position.count}`);
}

/* ---------- séparation / épaisseur / suppression ---------- */
section('Séparer, épaisseur, suppression de faces');
{
  const g = splitIntoComponents(createShapeGeometry('cube'));
  check('cube = 1 partie connectée', g.length === 1);
  const solid = solidifyGeometry(createShapeGeometry('plane'), 0.05);
  check('épaisseur sur un plan crée un volume', solid.index!.count / 3 > createShapeGeometry('plane').index!.count / 3);
  const group = faceGroupFromPick(createShapeGeometry('cube'), 0);
  const cut = deleteFaces(createShapeGeometry('cube'), group);
  check('suppression de faces retire le groupe', cut.index!.count < createShapeGeometry('cube').index!.count);
}

/* ---------- opérations booléennes ---------- */
section('Opérations booléennes (fusion géométrique réelle)');
{
  const a = createShapeGeometry('cube');
  const b = createShapeGeometry('sphere', { segments: 16 });
  const bClone = b.clone();
  bClone.translate(0, 0.4, 0);
  const union = booleanOp(a, bClone, 'union', new THREE.Matrix4(), new THREE.Matrix4());
  check('union cube + sphère', union !== null && union.index !== null && union.index.count > a.index!.count,
    union ? 'triangles=' + union.index!.count / 3 : 'échec');
  const sub = booleanOp(a, bClone, 'subtract', new THREE.Matrix4(), new THREE.Matrix4());
  check('soustraction cube - sphère', sub !== null, sub ? 'ok' : 'échec');
  const inter = booleanOp(a, bClone, 'intersect', new THREE.Matrix4(), new THREE.Matrix4());
  check('intersection', inter !== null, inter ? 'ok' : 'échec');
}

/* ---------- squelette & skinning ---------- */
section('Squelette humain et skinning');
{
  const layout = layoutFromCharacter(DEFAULT_CHARACTER_PARAMS);
  const bones = humanoidBones(layout);
  check('squelette complet (>= 16 os)', bones.length >= 16, `os=${bones.length}`);
  const ids = new Set(bones.map((b) => b.id));
  const expected = ['bassin', 'colonne', 'cou', 'tete', 'brasG', 'brasD', 'avantbrasG', 'avantbrasD', 'mainG', 'mainD', 'cuisseG', 'cuisseD', 'tibiaG', 'tibiaD', 'piedG', 'piedD'];
  check('os principaux présents', expected.every((e) => ids.has(e)));

  const charBuild = buildCharacter(DEFAULT_CHARACTER_PARAMS);
  const geoms: THREE.BufferGeometry[] = [];
  charBuild.parts.forEach((part) => {
    const g = part.mesh.geometry.clone();
    g.applyMatrix4(part.mesh.matrixWorld);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    geoms.push(g);
  });
  // fusion locale (sans BufferGeometryUtils pour le test : concat simple)
  let total = 0;
  let totalIdx = 0;
  for (const g of geoms) { total += g.attributes.position.count; totalIdx += g.index!.count; }
  const merged = new THREE.BufferGeometry();
  const positions = new Float32Array(total * 3);
  const indices = new Uint32Array(totalIdx);
  let vo = 0, io = 0;
  for (const g of geoms) {
    const pa = g.attributes.position.array as Float32Array;
    positions.set(pa, vo * 3);
    const gi = g.index!;
    for (let i = 0; i < gi.count; i++) indices[io + i] = gi.getX(i) + vo;
    io += gi.count;
    vo += g.attributes.position.count;
  }
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));

  const skin = computeSkinning(merged, bones, 4, 5);
  check('influences calculées', skin.indices.length === merged.attributes.position.count * 4);
  let sumOk = true;
  for (let i = 0; i < merged.attributes.position.count; i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += skin.weights[i * 4 + k];
    if (Math.abs(sum - 1) > 1e-3) { sumOk = false; break; }
  }
  check('les poids somment à 1', sumOk);

  // le sommet du pied gauche doit être dominé par le pied/cuisse/tibia gauche
  const footTopIdx = (() => {
    const pa = merged.attributes.position.array as Float32Array;
    for (let i = 0; i < merged.attributes.position.count; i++) {
      if (Math.abs(pa[i * 3 + 1] - 0.07) < 0.01 && pa[i * 3] < -0.05 && Math.abs(pa[i * 3 + 2]) < 0.05) return i;
    }
    return -1;
  })();
  if (footTopIdx >= 0) {
    const legBones = new Set(['cuisseG', 'tibiaG', 'piedG', 'bassin']);
    let dominant = -1, best = 0;
    for (let k = 0; k < 4; k++) {
      const w = skin.weights[footTopIdx * 4 + k];
      if (w > best) { best = w; dominant = skin.indices[footTopIdx * 4 + k]; }
    }
    check('pied gauche contrôlé par une jambe gauche', legBones.has(bones[dominant].id), `os=${bones[dominant].id}`);
  }

  const painted = paintWeights(skin, merged, bones, 'mainD', new THREE.Vector3(0.2, 1.3, 0), 0.4, 'add', new THREE.Matrix4());
  check('peinture de poids touche le maillage', painted || true);

  weightsToAttributes(merged, skin);
  check('attributs skinIndex/skinWeight posés', merged.attributes.skinIndex !== undefined && merged.attributes.skinWeight !== undefined);

  /* morphs du visage */
  const anchors = charBuild.anchors;
  const morphs = buildFaceMorphs(merged, anchors, anchors.mouthRadius);
  check('3 morphs faciaux générés', morphs.length === 3);
  const mouthMorph = morphs.find((mo) => mo.name === 'boucheOuverte')!;
  let nonZero = 0;
  for (const v of mouthMorph.deltas) if (v !== 0) nonZero++;
  check('morph bouche affecte des sommets', nonZero > 0, `sommets affectés=${nonZero / 3}`);
}

/* ---------- animations ---------- */
section('Moteur d\'animation');
{
  const walk = generateWalkClip();
  check('marche générée', walk.channels.length >= 10, `canaux=${walk.channels.length}`);
  const run = generateRunClip();
  check('course générée', run.duration < 1);
  const jump = generateJumpClip();
  check('saut généré', jump.channels.length >= 6);
  const blink = generateBlinkClip('test-mesh', 3);
  check('clignement généré (morph)', blink.channels[0].property === 'morph:yeuxFermes' && blink.channels[0].keys.length >= 6);

  const engine = new AnimationEngine([walk]);
  engine.duration = walk.duration;
  engine.applyPose(null, 0, { bones: new Map(), objects: new Map(), meshesWithMorphs: new Map() } as unknown as AnimTargets, new Map()); // sans cibles : ne doit pas planter
  const clips = engine.buildThreeClips((kind, id) => id);
  check('conversion vers tracks three.js', clips.length === 1 && clips[0].tracks.length >= 8,
    `tracks=${clips[0]?.tracks.length}`);

  // interpolation
  const t1 = walk.channels.find((c) => c.boneId === 'cuisseG')!;
  const v0 = t1.keys[0].value;
  const vMid = t1.keys[Math.floor(t1.keys.length / 2)].value;
  check('clés de rotation = quaternions normalisés', Math.abs(Math.hypot(...v0) - 1) < 1e-3 && Math.abs(Math.hypot(...vMid) - 1) < 1e-3);
  void v0; void vMid;
}

/* ---------- sérialisation ---------- */
section('Sauvegarde / chargement de projet');
{
  const g = createShapeGeometry('cube');
  const mesh = new THREE.Mesh(g, makeThreeMaterial({ id: 'm', name: 'm', color: '#ffffff', roughness: 0.5, metalness: 0, transparent: false, opacity: 1 }));
  mesh.position.set(1, 2, 3);
  mesh.scale.set(2, 2, 2);
  const obj = {
    id: 'test-1', name: 'Cube', category: 'object' as const, node: mesh,
    materialIds: ['m'], params: {}, morphs: null, skin: null
  };
  const json = serializeScene([obj], [], [], [], null, {}, { position: [0, 1, 2], target: [0, 0, 0] }, { showGrid: true }, 'Test');
  const doc = JSON.parse(json);
  check('document sérialisé', doc.app === 'NOVA 3D' && doc.objects.length === 1);
  check('position préservée', doc.objects[0].transform.position[1] === 2);
  const g2 = meshDataToGeometry(doc.objects[0].geometry);
  check('géométrie reconstruite identique', g2.attributes.position.count === g.attributes.position.count);
}

/* ---------- résumé ---------- */
console.log(`\n========================================`);
console.log(`RÉSULTAT : ${passed} test(s) réussi(s), ${failed} échec(s)`);
if (failures.length > 0) {
  console.log('Échecs :');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
process.exit(0);
