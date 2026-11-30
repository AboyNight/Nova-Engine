import React, { useEffect, useRef } from 'react';
import type { Manager } from '../core/manager';
import { Btn, useForce } from './common';
import { BuildPanel, PropertiesPanel, AnimationPanel } from './Panels';
import { Timeline } from './Timeline';
import { Tutorial } from './Tutorial';

export function App({ manager }: { manager: Manager }): React.ReactElement | null {
  const force = useForce();
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = React.useState(false);

  useEffect(() => {
    manager.subscribe(force);
  }, [manager, force]);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;
    manager.init(containerRef.current).then(() => {
      if (!cancelled) {
        setReady(true);
        manager.startTutorial();
      }
    });
    return () => { cancelled = true; };
  }, [manager]);

  const sel = manager.selectedObject;
  const mode = manager.mode;

  return (
    <div className="n-app">
      <header className="n-topbar">
        <div className="n-logo">
          <span className="n-logo-badge">N</span>
          <span className="n-logo-text">NOVA <b>3D</b></span>
        </div>

        <div className="n-mode-switch">
          <button
            className={mode === 'build' ? 'n-mode n-mode-active' : 'n-mode'}
            onClick={() => manager.setMode('build')}
            title="Créer et modifier vos modèles"
          >
            🧊 CONSTRUCTION
          </button>
          <button
            className={mode === 'animation' ? 'n-mode n-mode-active' : 'n-mode'}
            onClick={() => manager.setMode('animation')}
            title="Animer vos créations"
          >
            ▶ ANIMATION
          </button>
        </div>

        {mode === 'build' && (
          <div className="n-tabs">
            {(['construire', 'sculpter', 'personnage'] as const).map((tab) => (
              <button
                key={tab}
                className={manager.buildTab === tab ? 'n-tab n-tab-active' : 'n-tab'}
                onClick={() => manager.setBuildTab(tab)}
              >
                {tab === 'construire' ? '🔨 Construire' : tab === 'sculpter' ? '🖐 Sculpter' : '🧍 Personnage'}
              </button>
            ))}
          </div>
        )}

        <div className="n-topbar-right">
          <Btn onClick={() => manager.undo()} title="Annuler la dernière action (Ctrl+Z)">↶</Btn>
          <Btn onClick={() => manager.redo()} title="Rétablir (Ctrl+Y)">↷</Btn>
          <span className="n-sep" />
          <Btn onClick={() => manager.io.newProject()} title="Vider la scène et commencer un nouveau projet">Nouveau</Btn>
          <Btn onClick={() => manager.io.openProject()} title="Ouvrir un projet .nova">Ouvrir</Btn>
          <Btn onClick={() => manager.io.saveProject()} title="Enregistrer le projet (.nova)">💾 Enregistrer</Btn>
          <Btn primary onClick={() => manager.io.exportModel('glb')} title="Exporter en GLB (compatible moteurs de jeu et logiciels 3D)">⤓ Exporter</Btn>
          <span className="n-sep" />
          <Btn onClick={() => manager.io.importModel('glb')} title="Importer GLB / glTF">GLB</Btn>
          <Btn onClick={() => manager.io.importModel('obj')} title="Importer OBJ">OBJ</Btn>
          <Btn onClick={() => manager.io.importModel('fbx')} title="Importer FBX (si le format est compatible)">FBX</Btn>
          <span className="n-sep" />
          <Btn onClick={() => manager.startTutorial()} title="Revoir le tutoriel">?</Btn>
        </div>
      </header>

      <div className="n-main">
        <aside className="n-left">
          {ready ? (mode === 'build' ? <BuildPanel m={manager} /> : <AnimationPanel m={manager} />) : (
            <div style={{ padding: 16, color: '#8a92a6' }}>Initialisation du moteur 3D…</div>
          )}
        </aside>

        <main className="n-viewport-wrap">
          <div ref={containerRef} className="n-viewport" />
          {!ready && (
            <div className="n-loading">
              <div className="n-loading-logo">NOVA 3D</div>
              <div>Chargement du moteur 3D…</div>
            </div>
          )}
          <div className="n-view-pills">
            <button onClick={() => manager.setView('front')} title="Vue de face">F</button>
            <button onClick={() => manager.setView('right')} title="Vue de droite">D</button>
            <button onClick={() => manager.setView('top')} title="Vue de dessus">S</button>
            <button onClick={() => manager.focusSelection()} title="Centrer sur la sélection">◎</button>
          </div>
          {manager.autosave.exists && (
            <div className="n-recover">
              <span>Sauvegarde automatique trouvée ({manager.autosave.when}).</span>
              <Btn onClick={() => manager.io.recoverAutosave()}>Récupérer</Btn>
              <Btn onClick={() => manager.io.discardAutosave()}>Ignorer</Btn>
            </div>
          )}
        </main>

        <aside className="n-right">
          <PropertiesPanel m={manager} />
        </aside>
      </div>

      {mode === 'animation' ? (
        <div className="n-bottom-timeline">
          {ready && <Timeline m={manager} />}
        </div>
      ) : (
        <footer className="n-statusbar">
          <span className="n-status-hint">{statusHint(manager)}</span>
          <span className="n-status-right">
            {manager.stats.objects} objet(s) · {manager.stats.triangles.toLocaleString('fr-FR')} triangles
            {sel ? ` · sélection : ${sel.name}` : ''}
          </span>
        </footer>
      )}

      <div className="n-toasts">
        {manager.toasts.map((t) => (
          <div key={t.id} className={`n-toast n-toast-${t.kind}`}>{t.text}</div>
        ))}
      </div>

      {manager.showTutorial && <Tutorial m={manager} />}
    </div>
  );
}

function statusHint(m: Manager): string {
  if (m.mode === 'animation') {
    if (m.showWeights) return 'Peinture des poids : cliquez-glissez sur le personnage pour peindre les influences.';
    if (m.selectedBone) return 'Os sélectionné : tournez-le avec les flèches du gizmo, puis « ＋ Clé ».';
    return "Mode Animation : cliquez une articulation orange pour sélectionner un os. Clic droit / molette pour la caméra.";
  }
  if (m.buildTab === 'sculpter') return "Sculpture : cliquez-glissez sur le modèle pour sculpter. Clic droit pour tourner la caméra.";
  if (m.tool === 'extrude') return "Extrusion : cliquez une face (elle devient orange), puis tirez la souris pour créer du volume.";
  if (m.tool === 'deleteFaces') return "Suppression : cliquez une partie du modèle pour la retirer.";
  return 'Construire : clic gauche = sélectionner / déplacer · Ctrl+clic = sélection multiple · Clic droit = tourner la caméra · Molette = zoom.';
}
