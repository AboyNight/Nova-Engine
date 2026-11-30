/* Simulation des parcours utilisateur : viewport factice (sans WebGL),
   exécution réelle du Manager, des ops personnage/animation et de la sauvegarde. */
import * as THREE from 'three';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Manager } from '../src/core/manager';
import { App } from '../src/ui/App';
import { serializeScene } from '../src/io/serialize';
import type { NovaDocument } from '../src/core/types';
import type { Viewport } from '../src/engine/viewport';

(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame =
  (cb: FrameRequestCallback) => setImmediate(() => cb(0));
(globalThis as { document?: unknown }).document = { title: '' };

let passed = 0, failed = 0;
const failures: string[] = [];

function step(name: string, fn: () => void | Promise<void>): void {
  try {
    const r = fn();
    if (r instanceof Promise) {
      failures.push(`${name} — asynchrone non attendu`);
      failed++;
      return;
    }
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    failures.push(`${name} — ${(e as Error).message}`);
    console.error(`  ✗ ${name} — ${(e as Error).message}`);
  }
}

async function stepAsync(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; failures.push(`${name} — ${(e as Error).message}`); console.error(`  ✗ ${name} — ${(e as Error).message}`); }
}

function stubViewport(): Viewport {
  const scene = new THREE.Group();
  const contentRoot = new THREE.Group();
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(3, 3, 3);
  const vp = {
    scene,
    contentRoot,
    helperRoot: new THREE.Group(),
    camera,
    orbit: { target: new THREE.Vector3(), update() { /* noop */ } },
    grid: { visible: true },
    axes: { visible: true },
    renderer: { domElement: { addEventListener() { /* noop */ } } },
    domElement: { addEventListener() { /* noop */ } },
    performanceMode: false,
    focusOn() { /* noop */ },
    attachTransform() { /* noop */ },
    detachTransform() { /* noop */ },
    setTransformVisible() { /* noop */ },
    setTransformMode() { /* noop */ },
    setInteraction() { /* noop */ },
    setView() { /* noop */ },
    setShading() { /* noop */ },
    setPerformanceMode() { /* noop */ },
    setGridVisible() { /* noop */ },
    setAxesVisible() { /* noop */ },
    onRender() { /* noop */ },
    raycastPoint() { return null; },
    raycastObjects() { return null; },
    ndcFromClient() { return new THREE.Vector2(); },
    screenDirectionOfNormal() { return new THREE.Vector2(); }
  };
  return vp as unknown as Viewport;
}

console.log('\n=== Parcours utilisateur simulé (Construction) ===');
const m = new Manager();
m.viewport = stubViewport();

let cubeId = '';
step('création d un cube', () => {
  m.addShape('cube');
  if (m.objects.length !== 1) throw new Error('objet non créé');
  cubeId = m.objects[0].id;
});
step('création d une sphère', () => { m.addShape('sphere'); });
step('sélection du cube', () => { m.selectObject(cubeId, false); if (!m.selectedObject) throw new Error('rien de sélectionné'); });
step('outil rotation', () => { m.setTool('rotate'); });
step('matériau métal appliqué', () => { m.applyMaterialToSelection('mat-metal'); if (m.objects[0].materialIds[0] !== 'mat-metal') throw new Error('matériau non appliqué'); });
step('subdivision', () => { m.subdivideSelected(); });
step('lissage', () => { m.smoothSelected(); });
step('épaisseur', () => { m.solidifySelected(0.03); });
step('décimation', () => { m.decimateSelected(0.4); });
step('annuler (undo) décrémente l historique', () => { const h = m.historyCount; m.undo(); if (m.historyCount >= h) throw new Error('undo sans effet'); });
step('rétablir (redo) restaure l historique', () => { const h = m.historyCount; m.redo(); if (m.historyCount <= h) throw new Error('redo sans effet'); });
step('duplication', () => { m.selection = [m.objects[0].id]; m.duplicateSelection(); if (m.objects.length !== 3) throw new Error(`objets=${m.objects.length}`); });
step('miroir X', () => { m.mirrorSelection('x'); });
step('vidange de la scène', () => {
  while (m.objects.length > 0) {
    m.selection = [m.objects[m.objects.length - 1].id];
    m.deleteSelection();
  }
  if (m.objects.length !== 0) throw new Error(`objets=${m.objects.length}`);
});
step('fusion booléenne union sur primitives fraîches', () => {
  m.addShape('cube');
  m.addShape('sphere');
  m.objects[1].node.position.set(0.3, 0.5, 0);
  m.selection = [m.objects[0].id, m.objects[1].id];
  m.mergeSelection('union');
  if (m.objects.length !== 1) throw new Error(`objets=${m.objects.length}`);
});
step('suppression', () => { m.deleteSelection(); if (m.objects.length !== 0) throw new Error('objet non supprimé'); });
step('undo restaure l objet supprimé', () => { m.undo(); if (m.objects.length !== 1) throw new Error(`objets=${m.objects.length}`); });
step('redo re-supprime l objet', () => { m.redo(); if (m.objects.length !== 0) throw new Error(`objets=${m.objects.length}`); });

console.log('\n=== Parcours personnage : création → paramétrage → rig ===');
step('création du personnage', () => { m.char.createCharacter(); if (!m.char.hasCharacter) throw new Error('pas de personnage'); });
step('modification d un paramètre (tête plus grande)', () => { m.char.updateParam('teteTaille', 1.4); });
step('couleur de peau', () => { m.char.updateColor('couleurPeau', '#c68642'); });

(async () => {
  await stepAsync('FUSIONNER ET PRÉPARER (skinning réel)', async () => {
    await m.char.rig.prepareForAnimation();
    if (!m.char.rig.hasRig) throw new Error(`pas de squelette (progression : "${m.progressLabel}" ${(m.progressValue * 100).toFixed(0)}%, personnages : ${m.objects.map((o) => o.name).join(', ')})`);
  });
  step('squelette 16+ os', () => { if (m.bones.length < 16) throw new Error(`os=${m.bones.length}`); });

  console.log('\n=== Parcours animation ===');
  step('preset marche', () => { m.anim.applyPreset('marche'); if (!m.anim.currentClip()) throw new Error('pas de clip'); });
  step('lecture', () => { m.anim.play(); (m as unknown as { tick: (dt: number) => void }).tick(0.016); m.anim.pause(); });
  step('durée', () => { m.anim.setDuration(5); });
  step('clé sur la sélection', () => { m.rig.selectBone('brasG'); m.anim.addKeyOnSelection(); });
  step('wizard 3 étapes (capture A puis B puis génération)', () => {
    m.anim.threeStepCaptureOrGenerate();
    m.rig.selectBone('tibiaD');
    m.anim.threeStepCaptureOrGenerate();
    m.anim.threeStepCaptureOrGenerate();
  });
  step('expression visage (heureux)', () => { m.anim.setExpression('heureux'); });
  step('curseur morph', () => { m.anim.setMorphInfluence('sourire', 0.7); });

  console.log('\n=== Sauvegarde / rechargement complet ===');
  let json = '';
  step('sérialisation du projet complet', () => {
    json = serializeScene(m.objects, m.materials, m.bones, m.anim.clips, m.characterParams, m.faceStates, m.cameraState(), { showGrid: true, showAxes: true, shading: 'material', performanceMode: false }, 'Test');
    const doc = JSON.parse(json) as NovaDocument;
    if (!doc.objects.length || !doc.bones.length) throw new Error('document incomplet');
  });
  await stepAsync('rechargement du projet', async () => { m.io.loadFromJSON(JSON.parse(json)); if (m.objects.length === 0) throw new Error('scène vide après rechargement'); });

  console.log('\n=== Rendu UI complet après parcours (personnage riggé sélectionné) ===');
  m.setMode('animation');
  try {
    const html = renderToStaticMarkup(React.createElement(App, { manager: m }));
    passed++;
    console.log(`  ✓ App mode animation après rig (${html.length} octets)`);
  } catch (e) {
    failed++;
    failures.push('App après rig — ' + (e as Error).message);
    console.error('  ✗ App après rig — ' + (e as Error).message);
  }

  console.log(`\n========================================`);
  console.log(`RÉSULTAT PARCOURS : ${passed} réussi(s), ${failed} échec(s)`);
  if (failures.length) { console.log('Échecs :'); for (const f of failures) console.log('  - ' + f); process.exit(1); }
})();
