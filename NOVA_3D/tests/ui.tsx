/* Test de fumée UI : rend l'interface complète AVANT l'initialisation du viewport 3D
   (état exact du premier rendu dans Electron) pour détecter tout crash de rendu. */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Manager } from '../src/core/manager';
import { App } from '../src/ui/App';
import { Timeline } from '../src/ui/Timeline';

let failed = 0;

function render(name: string, el: React.ReactElement): void {
  try {
    const html = renderToStaticMarkup(el);
    if (html.length < 10) throw new Error('rendu vide');
    console.log(`  ✓ ${name} (${html.length} octets)`);
  } catch (e) {
    failed++;
    console.error(`  ✗ ${name} — ${(e as Error).message}`);
    console.error((e as Error).stack?.split('\n').slice(1, 4).join('\n'));
  }
}

console.log('\n=== Rendu UI avant initialisation du viewport ===');
const m = new Manager();
render('App (mode construction)', React.createElement(App, { manager: m }));
render('Timeline', React.createElement(Timeline, { m }));

console.log('\n=== Rendu UI après passage en mode animation (sans viewport) ===');
m.setMode('animation');
render('App (mode animation)', React.createElement(App, { manager: m }));
render('Timeline', React.createElement(Timeline, { m }));

console.log('\n=== Getters UI utilisés par les panneaux (sans viewport) ===');
const reads: Array<[string, () => unknown]> = [
  ['gridVisible', () => m.gridVisible],
  ['axesVisible', () => m.axesVisible],
  ['shading', () => m.shading],
  ['performanceMode', () => m.performanceMode],
  ['stats', () => m.stats],
  ['selectedObject', () => m.selectedObject],
  ['char.rig.hasRig', () => m.char.rig.hasRig],
  ['char.rig.boneLabels', () => m.char.rig.boneLabels],
  ['char.hasCharacter', () => m.char.hasCharacter],
  ['char.characterRigged', () => m.char.characterRigged],
  ['anim.presets', () => m.anim.presets],
  ['anim.availableMorphs', () => m.anim.availableMorphs],
  ['anim.faceStateValues', () => m.anim.faceStateValues],
  ['anim.threeStepWaiting', () => m.anim.threeStepWaiting]
];
for (const [name, fn] of reads) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.error(`  ✗ ${name} — ${(e as Error).message}`);
  }
}

console.log(`\nRÉSULTAT UI : ${failed === 0 ? 'OK' : failed + ' échec(s)'}`);
if (failed > 0) process.exit(1);
