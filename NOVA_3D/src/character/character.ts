import * as THREE from 'three';
import type { MorphTargetData } from '../core/types';

export interface CharacterParams {
  hauteur: number;
  teteTaille: number;
  machoire: number;
  epaules: number;
  torseLargeur: number;
  torseEpaisseur: number;
  torseLongueur: number;
  bassin: number;
  brasLongueur: number;
  brasEpaisseur: number;
  jambesLongueur: number;
  jambesEpaisseur: number;
  yeuxTaille: number;
  yeuxEcart: number;
  yeuxHauteur: number;
  nezTaille: number;
  nezLongueur: number;
  boucheLargeur: number;
  boucheHauteur: number;
  levresEpaisseur: number;
  oreillesTaille: number;
  sourcils: number;
  cheveux: number;
  couleurPeau: string;
  couleurCheveux: string;
  couleurHaut: string;
  couleurBas: string;
}

export const DEFAULT_CHARACTER_PARAMS: CharacterParams = {
  hauteur: 1,
  teteTaille: 1,
  machoire: 1,
  epaules: 1,
  torseLargeur: 1,
  torseEpaisseur: 1,
  torseLongueur: 1,
  bassin: 1,
  brasLongueur: 1,
  brasEpaisseur: 1,
  jambesLongueur: 1,
  jambesEpaisseur: 1,
  yeuxTaille: 1,
  yeuxEcart: 1,
  yeuxHauteur: 0,
  nezTaille: 1,
  nezLongueur: 1,
  boucheLargeur: 1,
  boucheHauteur: 1,
  levresEpaisseur: 1,
  oreillesTaille: 1,
  sourcils: 1,
  cheveux: 1,
  couleurPeau: '#e8b48f',
  couleurCheveux: '#3d2b1f',
  couleurHaut: '#4a90d9',
  couleurBas: '#34495e'
};

export const CHARACTER_PARAM_RANGES: Record<string, [number, number]> = {
  hauteur: [0.5, 2],
  teteTaille: [0.6, 1.8],
  machoire: [0.6, 1.6],
  epaules: [0.6, 1.8],
  torseLargeur: [0.6, 1.6],
  torseEpaisseur: [0.6, 1.6],
  torseLongueur: [0.7, 1.4],
  bassin: [0.6, 1.6],
  brasLongueur: [0.6, 1.5],
  brasEpaisseur: [0.6, 1.8],
  jambesLongueur: [0.6, 1.5],
  jambesEpaisseur: [0.6, 1.8],
  yeuxTaille: [0.5, 1.8],
  yeuxEcart: [0.7, 1.5],
  yeuxHauteur: [-0.3, 0.3],
  nezTaille: [0.5, 1.8],
  nezLongueur: [0.5, 1.8],
  boucheLargeur: [0.5, 1.6],
  boucheHauteur: [0.5, 1.6],
  levresEpaisseur: [0.5, 2],
  oreillesTaille: [0.5, 1.8],
  sourcils: [0.4, 2],
  cheveux: [0, 3]
};

export interface CharacterPart {
  name: string;
  mesh: THREE.Mesh;
  materialId: string;
  label: string;
}

export interface CharacterBuild {
  group: THREE.Group;
  parts: Map<string, CharacterPart>;
  anchors: {
    head: THREE.Vector3;
    headR: number;
    mouth: THREE.Vector3;
    mouthRadius: number;
    eyeL: THREE.Vector3;
    eyeR: THREE.Vector3;
    eyeR2: number;
  };
}

function capsuleGeo(r: number, len: number): THREE.BufferGeometry {
  return new THREE.CapsuleGeometry(r, Math.max(0.01, len), 6, 16);
}

function part(g: THREE.BufferGeometry, materialId: string, name: string, label: string): CharacterPart {
  const mesh = new THREE.Mesh(g);
  mesh.name = name;
  mesh.userData.part = name;
  mesh.userData.label = label;
  mesh.userData.materialId = materialId;
  return { name, mesh, materialId, label };
}

export function buildCharacter(params: CharacterParams): CharacterBuild {
  const group = new THREE.Group();
  const parts = new Map<string, CharacterPart>();
  const add = (p: CharacterPart) => {
    parts.set(p.name, p);
    group.add(p.mesh);
  };

  const s = params.hauteur;
  const legLen = 0.42 * params.jambesLongueur;
  const shinLen = 0.4 * params.jambesLongueur;
  const footH = 0.07;
  const hipY = (footH + legLen + shinLen) * s;
  const torsoLen = 0.55 * params.torseLongueur;
  const shoulderY = hipY + torsoLen * s;
  const neckLen = 0.07 * s;
  const headR = 0.115 * params.teteTaille;
  const headY = shoulderY + neckLen + headR * 1.05;

  const legR = 0.055 * params.jambesEpaisseur;
  const hipHalf = 0.085 * params.bassin;
  const armR = 0.04 * params.brasEpaisseur;
  const upperArmLen = 0.26 * params.brasLongueur;
  const foreArmLen = 0.24 * params.brasLongueur;

  const skin = 'peau';
  const shirt = 'haut';
  const pants = 'bas';
  const shoes = 'shoes';
  const hairM = 'hair';

  /* jambes */
  for (const side of [-1, 1]) {
    const sd = side < 0 ? 'G' : 'D';
    const x = side * hipHalf;
    const thigh = part(capsuleGeo(legR, legLen * s), pants, `cuisse${sd}`, 'Cuisse');
    thigh.mesh.position.set(x, hipY - (legLen * s) / 2, 0);
    const shin = part(capsuleGeo(legR * 0.85, shinLen * s), pants, `tibia${sd}`, 'Tibia');
    shin.mesh.position.set(x, footH * s + (shinLen * s) / 2, 0);
    const foot = part(new THREE.BoxGeometry(0.09 * s, footH * s, 0.2 * s), shoes, `pied${sd}`, 'Pied');
    foot.mesh.position.set(x, (footH * s) / 2, 0.045 * s);
    add(thigh); add(shin); add(foot);
  }

  /* bassin + torse */
  const pelvis = part(new THREE.BoxGeometry(hipHalf * 2.1, 0.16 * s, 0.15 * s * params.torseEpaisseur), pants, 'bassin', 'Bassin');
  pelvis.mesh.position.set(0, hipY - 0.03 * s, 0);
  add(pelvis);

  const torso = part(capsuleGeo(0.13, torsoLen * s), shirt, 'torse', 'Torse');
  torso.mesh.scale.set(params.torseLargeur, 1, params.torseEpaisseur);
  torso.mesh.position.set(0, hipY + (torsoLen * s) / 2, 0);
  add(torso);

  /* épaules + bras */
  const shoulderHalf = 0.15 * params.epaules;
  for (const side of [-1, 1]) {
    const sd = side < 0 ? 'G' : 'D';
    const sx = side * shoulderHalf;
    const shoulder = part(new THREE.SphereGeometry(0.05 * params.epaules, 16, 12), shirt, `epaule${sd}`, 'Épaule');
    shoulder.mesh.position.set(sx, shoulderY - 0.03 * s, 0);
    add(shoulder);

    const upper = part(capsuleGeo(armR, upperArmLen * s), shirt, `bras${sd}`, 'Bras');
    upper.mesh.position.set(sx, shoulderY - 0.05 * s - (upperArmLen * s) / 2, 0);
    const fore = part(capsuleGeo(armR * 0.85, foreArmLen * s), skin, `avantbras${sd}`, 'Avant-bras');
    fore.mesh.position.set(sx, shoulderY - 0.05 * s - upperArmLen * s - (foreArmLen * s) / 2, 0);
    const hand = part(new THREE.SphereGeometry(0.045 * params.brasEpaisseur, 16, 12), skin, `main${sd}`, 'Main');
    hand.mesh.scale.set(0.8, 1.2, 0.5);
    hand.mesh.position.set(sx, shoulderY - 0.05 * s - (upperArmLen + foreArmLen) * s - 0.03 * s, 0);
    add(upper); add(fore); add(hand);
  }

  /* cou + tête */
  const neck = part(new THREE.CylinderGeometry(0.045 * s, 0.05 * s, neckLen, 16), skin, 'cou', 'Cou');
  neck.mesh.position.set(0, shoulderY + neckLen / 2, 0);
  add(neck);

  const head = part(new THREE.SphereGeometry(headR, 32, 24), skin, 'tete', 'Tête');
  head.mesh.scale.set(0.95, 1.12, 1);
  head.mesh.position.set(0, headY, 0.005);
  add(head);

  const jaw = part(new THREE.SphereGeometry(headR * 0.78, 24, 18), skin, 'machoire', 'Mâchoire');
  jaw.mesh.scale.set(params.machoire, 0.62, 0.9);
  jaw.mesh.position.set(0, headY - headR * 0.5, headR * 0.12);
  add(jaw);

  /* yeux + sourcils */
  const eyeR = 0.022 * params.yeuxTaille * headR * 40;
  const eyeSpacing = 0.042 * params.yeuxEcart;
  const eyeY = headY + headR * 0.1 + params.yeuxHauteur * headR * 0.6;
  const eyeZ = headR * 0.78;

  for (const side of [-1, 1]) {
    const sd = side < 0 ? 'G' : 'D';
    const white = part(new THREE.SphereGeometry(eyeR, 20, 16), 'oeilBlanc', `oeilBlanc${sd}`, 'Œil');
    white.mesh.position.set(side * eyeSpacing, eyeY, eyeZ);
    const iris = part(new THREE.SphereGeometry(eyeR * 0.45, 16, 12), 'iris', `iris${sd}`, 'Iris');
    iris.mesh.position.set(side * eyeSpacing, eyeY, eyeZ + eyeR * 0.72);
    add(white); add(iris);

    const brow = part(new THREE.BoxGeometry(eyeR * 2.6, eyeR * 0.35 * params.sourcils, eyeR * 0.5), hairM, `sourcil${sd}`, 'Sourcil');
    brow.mesh.position.set(side * eyeSpacing, eyeY + eyeR * 1.5, eyeZ + eyeR * 0.4);
    add(brow);
  }

  /* nez */
  const nose = part(new THREE.ConeGeometry(0.022 * params.nezTaille, 0.05 * params.nezLongueur, 12), skin, 'nez', 'Nez');
  nose.mesh.rotation.x = Math.PI / 2.2;
  nose.mesh.position.set(0, eyeY - eyeR * 2.2, eyeZ + eyeR * 0.6);
  add(nose);

  /* bouche */
  const mouthY = eyeY - eyeR * 5.2;
  const mouth = part(new THREE.TorusGeometry(0.03 * params.boucheLargeur, 0.008 * params.levresEpaisseur, 10, 24, Math.PI), skin, 'bouche', 'Bouche');
  mouth.mesh.rotation.set(0, 0, Math.PI);
  mouth.mesh.scale.set(1, params.boucheHauteur, 1);
  mouth.mesh.position.set(0, mouthY, headR * 0.75);
  add(mouth);

  /* oreilles */
  for (const side of [-1, 1]) {
    const sd = side < 0 ? 'G' : 'D';
    const ear = part(new THREE.SphereGeometry(headR * 0.28 * params.oreillesTaille, 12, 10), skin, `oreille${sd}`, 'Oreille');
    ear.mesh.scale.set(0.4, 1, 0.7);
    ear.mesh.position.set(side * headR * 0.95, headY, 0);
    add(ear);
  }

  /* cheveux */
  if (params.cheveux >= 1) {
    const cap = part(new THREE.SphereGeometry(headR * 1.06, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM, 'cheveux', 'Cheveux');
    cap.mesh.position.set(0, headY + headR * 0.03, 0);
    add(cap);
    if (params.cheveux >= 2) {
      const back = part(new THREE.SphereGeometry(headR * 0.9, 24, 18), hairM, 'cheveuxLongs', 'Cheveux longs');
      back.mesh.scale.set(1, 1.6, 0.5);
      back.mesh.position.set(0, headY - headR * 0.9, -headR * 0.55);
      add(back);
    }
    if (params.cheveux >= 3) {
      for (const side of [-1, 1]) {
        const sd = side < 0 ? 'G' : 'D';
        const strand = part(new THREE.CapsuleGeometry(headR * 0.16, headR * 1.6, 6, 12), hairM, `meche${sd}`, 'Mèche');
        strand.mesh.position.set(side * headR * 0.9, headY - headR * 0.6, headR * 0.15);
        add(strand);
      }
    }
  }

  group.updateMatrixWorld(true);

  group.userData.isCharacter = true;
  group.userData.params = { ...params };

  return {
    group,
    parts,
    anchors: {
      head: new THREE.Vector3(0, headY, 0),
      headR,
      mouth: new THREE.Vector3(0, mouthY, headR * 0.78),
      mouthRadius: 0.05 * params.boucheLargeur + headR * 0.2,
      eyeL: new THREE.Vector3(-eyeSpacing, eyeY, eyeZ),
      eyeR: new THREE.Vector3(eyeSpacing, eyeY, eyeZ),
      eyeR2: eyeR
    }
  };
}

/* ============ morphs faciaux (cibles de déformation exportables) ============ */

export function buildFaceMorphs(
  merged: THREE.BufferGeometry,
  anchors: { mouth: THREE.Vector3; eyeL: THREE.Vector3; eyeR: THREE.Vector3; eyeR2: number },
  mouthRadius: number
): MorphTargetData[] {
  const pos = merged.attributes.position.array as Float32Array;
  const n = merged.attributes.position.count;
  const mouthOpen = new Float32Array(n * 3);
  const smile = new Float32Array(n * 3);
  const blink = new Float32Array(n * 3);
  const rM = mouthRadius;
  const rE = anchors.eyeR2 * 1.6;

  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const dm = Math.hypot(x - anchors.mouth.x, y - anchors.mouth.y, (z - anchors.mouth.z) * 0.8);
    if (dm < rM) {
      const w = 1 - dm / rM;
      const ww = w * w;
      mouthOpen[i * 3 + 1] = -rM * 0.55 * ww;
      smile[i * 3 + 1] = rM * 0.12 * ww;
      smile[i * 3] = Math.sign(x - anchors.mouth.x) * rM * 0.18 * ww;
    }
    for (const eye of [anchors.eyeL, anchors.eyeR]) {
      const de = Math.hypot(x - eye.x, y - eye.y, (z - eye.z) * 1.2);
      if (de < rE) {
        const w = (1 - de / rE) * (1 - de / rE);
        blink[i * 3 + 1] = -rE * 0.45 * w;
      }
    }
  }

  return [
    { name: 'boucheOuverte', deltas: Array.from(mouthOpen) },
    { name: 'sourire', deltas: Array.from(smile) },
    { name: 'yeuxFermes', deltas: Array.from(blink) }
  ];
}
