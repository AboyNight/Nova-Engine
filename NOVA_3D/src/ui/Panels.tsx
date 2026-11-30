import React from 'react';
import type { Manager, BuildTab } from '../core/manager';
import type { ShapeKind } from '../core/shapes';
import { BRUSH_LABELS, type BrushKind } from '../sculpt/sculpt';
import { CHARACTER_PARAM_RANGES, type CharacterParams } from '../character/character';
import { Btn, Section, Slider, Toggle, NumberInput } from './common';

const SHAPE_LIST: Array<{ kind: ShapeKind; label: string; icon: string }> = [
  { kind: 'cube', label: 'Cube', icon: '◼' },
  { kind: 'sphere', label: 'Sphère', icon: '⬤' },
  { kind: 'cylinder', label: 'Cylindre', icon: '⬛' },
  { kind: 'cone', label: 'Cône', icon: '▲' },
  { kind: 'plane', label: 'Plan', icon: '▭' },
  { kind: 'torus', label: 'Tore', icon: '◯' },
  { kind: 'capsule', label: 'Capsule', icon: '⬭' },
  { kind: 'tube', label: 'Tube', icon: '◎' },
  { kind: 'wheel', label: 'Roue', icon: '⊛' },
  { kind: 'panel', label: 'Panneau', icon: '▬' },
  { kind: 'wedge', label: 'Prisme', icon: '◺' }
];

const MATERIAL_SWATCHES: Array<{ id: string; label: string; color: string }> = [
  { id: 'mat-plastic', label: 'Plastique', color: '#4a90d9' },
  { id: 'mat-metal', label: 'Métal', color: '#b8bcc2' },
  { id: 'mat-gold', label: 'Doré', color: '#d9a441' },
  { id: 'mat-wood', label: 'Bois', color: '#8a5a2b' },
  { id: 'mat-glass', label: 'Verre', color: '#cfe8ef' },
  { id: 'mat-leather', label: 'Cuir', color: '#6b3e26' },
  { id: 'mat-fabric', label: 'Tissu', color: '#b04a5a' },
  { id: 'mat-stone', label: 'Pierre', color: '#8d8d85' },
  { id: 'mat-skin', label: 'Peau', color: '#e8b48f' },
  { id: 'mat-rubber', label: 'Caoutchouc', color: '#2b2b2e' },
  { id: 'mat-white', label: 'Blanc', color: '#e6e6e6' },
  { id: 'mat-black', label: 'Noir', color: '#151518' },
  { id: 'mat-red', label: 'Rouge', color: '#c0392b' },
  { id: 'mat-green', label: 'Vert', color: '#27ae60' },
  { id: 'mat-yellow', label: 'Jaune', color: '#f1c40f' }
];

export function BuildPanel({ m }: { m: Manager }): React.ReactElement {
  if (m.buildTab === 'construire') return <ConstructPanel m={m} />;
  if (m.buildTab === 'sculpter') return <SculptPanel m={m} />;
  return <CharacterPanel m={m} />;
}

function ConstructPanel({ m }: { m: Manager }): React.ReactElement {
  return (
    <>
      <Section title="Créer une forme" hint="Cliquez : la forme apparaît dans la scène">
        <div className="n-shape-grid">
          {SHAPE_LIST.map((s) => (
            <Btn key={s.kind} onClick={() => m.addShape(s.kind)} title={`Ajouter : ${s.label}`}>
              <span className="n-shape-icon">{s.icon}</span>
              {s.label}
            </Btn>
          ))}
        </div>
      </Section>

      <Section title="Outils de base" hint="Déplacer, tourner, redimensionner avec la souris">
        <div className="n-tool-row">
          <Btn active={m.tool === 'move'} onClick={() => m.setTool('move')} title="Déplacer l'objet avec les flèches">✥ Déplacer</Btn>
          <Btn active={m.tool === 'rotate'} onClick={() => m.setTool('rotate')} title="Faire tourner l'objet">⟳ Tourner</Btn>
          <Btn active={m.tool === 'scale'} onClick={() => m.setTool('scale')} title="Agrandir ou réduire l'objet">⤢ Échelle</Btn>
        </div>
      </Section>

      <Section title="Extrusion" hint="Tirez une face pour créer du volume">
        <div className="n-tool-col">
          <Btn active={m.tool === 'extrude'} onClick={() => m.setTool('extrude')} title="Cliquez une face puis tirez la souris pour l'étirer">🡕 Extruder une face</Btn>
          <Btn active={m.tool === 'deleteFaces'} onClick={() => m.setTool('deleteFaces')} title="Cliquez une face pour supprimer cette partie">✂ Supprimer une partie</Btn>
        </div>
      </Section>

      <Section title="Modifier l'objet" hint="Sélectionnez un objet puis choisissez une action">
        <div className="n-tool-col">
          <Btn onClick={() => m.solidifySelected(0.05)} title="Donne de l'épaisseur à une surface (ex : un plan devient une plaque)">🧱 Ajouter une épaisseur</Btn>
          <Btn onClick={() => m.smoothSelected()} title="Adoucit toute la surface">〜 Lisser</Btn>
          <Btn onClick={() => m.subdivideSelected(true)} title="Arrondit les angles en ajoutant des détails puis en lissant">◌ Arrondir les angles</Btn>
          <Btn onClick={() => m.subdivideSelected(false)} title="Ajoute des polygones pour permettre plus de détails">⊞ Ajouter des détails (subdivision)</Btn>
          <Btn onClick={() => m.decimateSelected(0.5)} title="Réduit le nombre de polygones pour alléger l'objet">⤓ Optimiser (moins de polygones)</Btn>
        </div>
      </Section>

      <Section title="Combinaisons" hint="Sélectionnez plusieurs objets avec Ctrl+clic">
        <div className="n-tool-col">
          <Btn onClick={() => m.mergeSelection('union')} title="Réunit les objets en un seul (véritable fusion géométrique)">⊕ Fusionner les volumes</Btn>
          <Btn onClick={() => m.mergeSelection('subtract')} title="Retire le 2e objet du 1er (le dernier sélectionné découpe)">⊖ Découper un objet</Btn>
          <Btn onClick={() => m.mergeSelection('intersect')} title="Garde uniquement la partie commune">∩ Intersection</Btn>
          <Btn onClick={() => m.splitSelection()} title="Sépare l'objet en ses parties indépendantes">⑂ Séparer les parties</Btn>
        </div>
      </Section>

      <Section title="Objets" hint="Actions sur l'objet sélectionné">
        <div className="n-tool-row">
          <Btn onClick={() => m.duplicateSelection()} title="Crée une copie">⧉ Dupliquer</Btn>
          <Btn onClick={() => m.mirrorSelection('x')} title="Crée une copie symétrique (gauche ↔ droite)">⇋ Symétrie X</Btn>
          <Btn danger onClick={() => m.deleteSelection()} title="Supprime l'objet">🗑 Supprimer</Btn>
        </div>
      </Section>
    </>
  );
}

const BRUSH_ORDER: BrushKind[] = ['draw', 'subtract', 'smooth', 'flatten', 'grab', 'inflate', 'crease', 'pinch', 'detail', 'erase'];

function SculptPanel({ m }: { m: Manager }): React.ReactElement {
  const bs = m.brushSettings;
  return (
    <>
      <Section title="Pinceaux de sculpture" hint="Choisissez un pinceau puis cliquez-glissez sur le modèle">
        <div className="n-tool-col">
          {BRUSH_ORDER.map((b) => (
            <Btn key={b} active={m.brush === b} onClick={() => m.setBrush(b)} title={BRUSH_HINTS_SAFE[b]}>
              {BRUSH_LABELS[b]}
            </Btn>
          ))}
        </div>
      </Section>
      <Section title="Réglages du pinceau">
        <Slider label="Taille" value={bs.size} min={0.03} max={1.5} onChange={(v) => m.setBrushSettings({ size: v })} />
        <Slider label="Intensité" value={bs.strength} min={0.05} max={1} onChange={(v) => m.setBrushSettings({ strength: v })} />
        <Slider label="Lissage" value={bs.smoothing} min={0} max={1} onChange={(v) => m.setBrushSettings({ smoothing: v })} />
        <div className="n-field">
          <span>Symétrie</span>
          <select
            value={bs.symmetry}
            onChange={(e) => m.setBrushSettings({ symmetry: e.target.value as 'X' | 'Y' | 'Z' | 'none' })}
            title="Reproduit chaque coup de pinceau de l'autre côté"
          >
            <option value="X">Gauche ↔ Droite (X)</option>
            <option value="Y">Haut ↔ Bas (Y)</option>
            <option value="Z">Avant ↔ Arrière (Z)</option>
            <option value="none">Aucune</option>
          </select>
        </div>
      </Section>
      <Section title="Géométrie" hint="Prépare le maillage pour sculpter finement">
        <div className="n-tool-col">
          <Btn onClick={() => m.subdivideSelected(false)} title="Ajoute des polygones (faites-le avant de sculpter des détails)">⊞ Ajouter des détails au maillage</Btn>
          <Btn onClick={() => m.smoothSelected()} title="Lisse toute la surface">〜 Lisser tout</Btn>
          <Btn onClick={() => m.decimateSelected(0.5)} title="Réduit les polygones pour alléger le modèle">⤓ Réduire les polygones</Btn>
        </div>
      </Section>
    </>
  );
}

const BRUSH_HINTS_SAFE: Record<BrushKind, string> = {
  draw: 'Fait grossir la surface (nez, muscles…)',
  subtract: 'Enfonce la surface (orbites…)',
  smooth: 'Adoucit la surface',
  flatten: 'Aplatit la zone (plis de vêtements)',
  grab: 'Tire la surface avec la souris (mâchoire, oreilles)',
  inflate: 'Gonfle la zone comme un ballon',
  crease: 'Creuse une ligne nette (plis, délimitations)',
  pinch: 'Rapproche les points (lèvres)',
  detail: 'Ajoute un léger relief (texture de peau)',
  erase: 'Restaure la géométrie du début du trait'
};

const CHAR_SLIDERS: Array<{ key: keyof CharacterParams; label: string; group: string }> = [
  { key: 'hauteur', label: 'Taille générale', group: 'Proportions' },
  { key: 'epaules', label: 'Largeur des épaules', group: 'Proportions' },
  { key: 'torseLargeur', label: 'Largeur du torse', group: 'Proportions' },
  { key: 'torseEpaisseur', label: 'Épaisseur du torse', group: 'Proportions' },
  { key: 'torseLongueur', label: 'Longueur du torse', group: 'Proportions' },
  { key: 'bassin', label: 'Largeur du bassin', group: 'Proportions' },
  { key: 'brasLongueur', label: 'Longueur des bras', group: 'Proportions' },
  { key: 'brasEpaisseur', label: 'Épaisseur des bras', group: 'Proportions' },
  { key: 'jambesLongueur', label: 'Longueur des jambes', group: 'Proportions' },
  { key: 'jambesEpaisseur', label: 'Épaisseur des jambes', group: 'Proportions' },
  { key: 'teteTaille', label: 'Taille de la tête', group: 'Visage' },
  { key: 'machoire', label: 'Mâchoire', group: 'Visage' },
  { key: 'oreillesTaille', label: 'Oreilles', group: 'Visage' },
  { key: 'yeuxTaille', label: 'Taille des yeux', group: 'Visage' },
  { key: 'yeuxEcart', label: 'Écart des yeux', group: 'Visage' },
  { key: 'yeuxHauteur', label: 'Hauteur des yeux', group: 'Visage' },
  { key: 'nezTaille', label: 'Largeur du nez', group: 'Visage' },
  { key: 'nezLongueur', label: 'Longueur du nez', group: 'Visage' },
  { key: 'boucheLargeur', label: 'Largeur de la bouche', group: 'Visage' },
  { key: 'boucheHauteur', label: 'Hauteur de la bouche', group: 'Visage' },
  { key: 'levresEpaisseur', label: 'Épaisseur des lèvres', group: 'Visage' },
  { key: 'sourcils', label: 'Épaisseur des sourcils', group: 'Visage' },
  { key: 'cheveux', label: 'Coiffure (0-3)', group: 'Cheveux & style' }
];

const CHAR_GROUPS = ['Proportions', 'Visage', 'Cheveux & style'];

function CharacterPanel({ m }: { m: Manager }): React.ReactElement {
  const p = m.char.params;
  if (!p) {
    return (
      <Section title="Créateur de personnage" hint="Crée un humain complet modifiable">
        <p className="n-help-text">
          Créez un personnage de base, puis ajustez chaque partie avec les curseurs :
          proportions, visage, yeux, bouche, cheveux et couleurs.
        </p>
        <Btn primary onClick={() => m.char.createCharacter()}>＋ Créer un personnage</Btn>
      </Section>
    );
  }
  const rigged = m.char.characterRigged;
  return (
    <>
      {rigged && (
        <div className="n-warn">
          Ce personnage est préparé pour l'animation : les curseurs de proportions sont désactivés.
        </div>
      )}
      {CHAR_GROUPS.map((group) => (
        <Section key={group} title={group}>
          {CHAR_SLIDERS.filter((s) => s.group === group).map((s) => {
            const [min, max] = CHARACTER_PARAM_RANGES[s.key as string] || [0.5, 2];
            const val = p[s.key] as number;
            return (
              <Slider
                key={s.key as string}
                label={s.label}
                value={val}
                min={min}
                max={max}
                step={0.02}
                onChange={(v) => !rigged && m.char.updateParam(s.key as string, v)}
              />
            );
          })}
          {group === 'Cheveux & style' && (
            <div className="n-color-row">
              {([
                ['couleurPeau', 'Peau'],
                ['couleurCheveux', 'Cheveux'],
                ['couleurHaut', 'Haut'],
                ['couleurBas', 'Bas']
              ] as const).map(([k, label]) => (
                <label key={k} className="n-color" title={`Couleur : ${label}`}>
                  <span>{label}</span>
                  <input
                    type="color"
                    value={p[k]}
                    onChange={(e) => m.char.updateColor(k, e.target.value)}
                  />
                </label>
              ))}
            </div>
          )}
        </Section>
      ))}
      <Section title="Prêt pour l'animation ?">
        {!rigged ? (
          <Btn primary onClick={() => m.rig.prepareForAnimation()} title="Fusionne les parties, crée le squelette et calcule les influences">
            🦴 FUSIONNER ET PRÉPARER
          </Btn>
        ) : (
          <p className="n-help-text">✓ Personnage préparé. Passez en mode <b>Animation</b>.</p>
        )}
      </Section>
    </>
  );
}

export function PropertiesPanel({ m }: { m: Manager }): React.ReactElement {
  const sel = m.selectedObject;
  return (
    <>
      <Section title="Propriétés">
        {!sel ? (
          <p className="n-help-text">Cliquez sur un objet dans la scène pour voir ses propriétés.</p>
        ) : (
          <>
            <label className="n-field">
              <span>Nom</span>
              <input
                type="text"
                value={sel.name}
                onChange={(e) => m.renameObject(sel.id, e.target.value)}
              />
            </label>
            {(sel.node as unknown as { isMesh?: boolean }).isMesh === true && (
              <>
                <div className="n-prop-grid">
                  {(['x', 'y', 'z'] as const).map((axis, i) => (
                    <NumberInput
                      key={`p${axis}`}
                      label={`Position ${axis.toUpperCase()}`}
                      value={sel.node.position.getComponent(i)}
                      onChange={(v) => {
                        sel.node.position.setComponent(i, v);
                        m.refreshHelpers();
                      }}
                    />
                  ))}
                  {(['x', 'y', 'z'] as const).map((axis, i) => (
                    <NumberInput
                      key={`r${axis}`}
                      label={`Rotation ${axis.toUpperCase()}°`}
                      value={(sel.node.rotation.toArray() as number[])[i] * 180 / Math.PI}
                      step={5}
                      onChange={(v) => {
                        const arr = sel.node.rotation.toArray() as number[];
                        arr[i] = v * Math.PI / 180;
                        sel.node.rotation.set(arr[0], arr[1], arr[2]);
                        m.refreshHelpers();
                      }}
                    />
                  ))}
                  {(['x', 'y', 'z'] as const).map((axis, i) => (
                    <NumberInput
                      key={`s${axis}`}
                      label={`Échelle ${axis.toUpperCase()}`}
                      value={sel.node.scale.getComponent(i)}
                      onChange={(v) => {
                        sel.node.scale.setComponent(i, v || 0.001);
                        m.refreshHelpers();
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Section>

      <Section title="Matériau de l'objet" hint="Cliquez un matériau pour l'appliquer à la sélection">
        <div className="n-mat-grid">
          {MATERIAL_SWATCHES.map((mat) => (
            <button
              key={mat.id}
              className={`n-mat ${m.objectMaterialId === mat.id ? 'n-mat-active' : ''}`}
              onClick={() => m.applyMaterialToSelection(mat.id)}
              title={`Appliquer : ${mat.label}`}
            >
              <span className="n-mat-dot" style={{ background: mat.color }} />
              {mat.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Apparence personnalisée" hint="Ajuste le matériau actuel de la sélection">
        <CustomMaterialControls m={m} />
      </Section>

      <Section title="Vue" hint="Commandes de la caméra et de l'affichage">
        <div className="n-tool-row n-wrap">
          <Btn onClick={() => m.setView('front')} title="Regarder de face">Face</Btn>
          <Btn onClick={() => m.setView('back')} title="Regarder de dos">Dos</Btn>
          <Btn onClick={() => m.setView('left')} title="Regarder du côté gauche">Gauche</Btn>
          <Btn onClick={() => m.setView('right')} title="Regarder du côté droit">Droite</Btn>
          <Btn onClick={() => m.setView('top')} title="Voir du dessus">Dessus</Btn>
          <Btn onClick={() => m.focusSelection()} title="Centrer la caméra sur la sélection">🎯 Centrer</Btn>
        </div>
        <div className="n-tool-row n-wrap">
          <Toggle label="Grille" value={m.gridVisible} onChange={() => m.toggleGrid()} />
          <Toggle label="Axes" value={m.axesVisible} onChange={() => m.toggleAxes()} />
        </div>
        <div className="n-tool-row n-wrap">
          <Btn active={m.shading === 'solid'} onClick={() => m.setShading('solid')} title="Affiche la forme sans couleurs">Solide</Btn>
          <Btn active={m.shading === 'wireframe'} onClick={() => m.setShading('wireframe')} title="Affiche le maillage">Filaire</Btn>
          <Btn active={m.shading === 'material'} onClick={() => m.setShading('material')} title="Affiche les couleurs et matériaux">Matériaux</Btn>
        </div>
        <Toggle
          label="Mode performance (ordinateurs modestes)"
          value={m.performanceMode}
          onChange={(v) => m.setPerformanceMode(v)}
          hint="Réduit la qualité d'affichage pour gagner en fluidité"
        />
      </Section>
    </>
  );
}

function CustomMaterialControls({ m }: { m: Manager }): React.ReactElement {
  const id = m.objectMaterialId;
  const def = m.materials.find((x) => x.id === id);
  if (!def) return <p className="n-help-text">Sélectionnez un objet.</p>;
  return (
    <>
      <label className="n-color" title="Couleur du matériau">
        <span>Couleur</span>
        <input type="color" value={def.color} onChange={(e) => m.updateCustomMaterial(id, { color: e.target.value })} />
      </label>
      <Slider label="Rugosité" value={def.roughness} min={0} max={1} onChange={(v) => m.updateCustomMaterial(id, { roughness: v })} />
      <Slider label="Effet métal" value={def.metalness} min={0} max={1} onChange={(v) => m.updateCustomMaterial(id, { metalness: v })} />
      <Slider label="Transparence" value={1 - def.opacity} min={0} max={1} onChange={(v) => m.updateCustomMaterial(id, { opacity: 1 - v, transparent: v > 0.02 })} />
    </>
  );
}

export function AnimationPanel({ m }: { m: Manager }): React.ReactElement {
  const rigged = m.char.characterRigged;
  const hasRig = m.rig.hasRig;
  return (
    <>
      <Section title="Préparation" hint="Le logiciel analyse le modèle et crée le système d'animation">
        {!hasRig ? (
          m.char.hasCharacter ? (
            <>
              <p className="n-help-text">Préparez votre personnage : squelette humain complet + skinning automatique.</p>
              <Btn primary onClick={() => m.rig.prepareForAnimation()}>🦴 Préparer cet objet pour l'animation</Btn>
              {m.progressValue > 0 && m.progressValue < 1 && (
                <div className="n-progress">
                  <div className="n-progress-bar" style={{ width: `${m.progressValue * 100}%` }} />
                  <span>{m.progressLabel}</span>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="n-help-text">
                Aucun personnage. Vous pouvez animer vos objets directement (transformations),
                ou créer un personnage dans l'onglet Personnage du mode Construction.
              </p>
              <Btn onClick={() => m.setMode('build')}>← Retour en Construction</Btn>
            </>
          )
        ) : (
          <p className="n-help-text">✓ Squelette prêt : <b>{m.bones.length} os</b>. Cliquez une articulation orange pour la sélectionner, puis tournez-la.</p>
        )}
      </Section>

      {hasRig && (
        <Section title="Squelette" hint="Sélection rapide des os et affichage">
          <div className="n-tool-row n-wrap">
            <Btn onClick={() => m.rig.showSkeleton(!m.boneVisual)} title="Afficher ou masquer le squelette">
              {m.boneVisual ? 'Masquer le squelette' : 'Afficher le squelette'}
            </Btn>
            <Btn onClick={() => { m.rig.restoreRestPose(); m.notify(); }} title="Revenir à la pose naturelle">
              Pose de repos
            </Btn>
          </div>
          <div className="n-bone-list">
            {m.rig.boneLabels.map((b) => (
              <button
                key={b.id}
                className={`n-bone ${m.selectedBone === b.id ? 'n-bone-active' : ''}`}
                onClick={() => m.rig.selectBone(b.id)}
              >
                🦴 {b.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title="Clés d'animation" hint="Enregistrez une pose à l'instant actuel">
        <div className="n-tool-col">
          <Btn onClick={() => m.anim.addKeyOnSelection()} title="Enregistre la pose de l'os ou de l'objet sélectionné">＋ Ajouter une clé</Btn>
          <Btn onClick={() => m.anim.addKeysOnAllBones()} title="Enregistre tout le corps">＋ Clé sur tout le corps</Btn>
          <Btn onClick={() => m.anim.deleteKeysAtTime()} title="Supprime les clés à cet instant">－ Supprimer les clés ici</Btn>
        </div>
      </Section>

      <Section title="Animation en 3 étapes" hint="1) Pose de départ 2) Pose d'arrivée 3) Générer">
        <div className="n-tool-col">
          <Btn
            primary={m.anim.threeStepWaiting}
            active={m.anim.threeStepWaiting}
            onClick={() => m.anim.threeStepCaptureOrGenerate()}
            title={m.anim.threeStepWaiting ? 'Étape 2 : déplacez les os puis cliquez pour générer' : 'Commencer : enregistre la pose de départ'}
          >
            {m.anim.threeStepWaiting ? '2/3 Pose enregistrée — déplacez les os puis cliquez' : '🎬 Créer une animation en 3 étapes'}
          </Btn>
          {m.anim.threeStepWaiting && (
            <Btn onClick={() => m.anim.threeStepCancel()}>Annuler</Btn>
          )}
        </div>
      </Section>

      <Section title="Animations prédéfinies" hint="De véritables animations 3D, modifiables et exportables">
        <div className="n-tool-col">
          {m.anim.presets.map((p) => (
            <Btn key={p.id} onClick={() => m.anim.applyPreset(p.id)} title={`Applique l'animation : ${p.label}`}>
              ▶ {p.label}
            </Btn>
          ))}
          <Btn onClick={() => m.anim.applyPreset('mecanique')} title="Fait tourner l'objet sélectionné (roue, hélice…)">
            ⚙ Rotation mécanique (objet sélectionné)
          </Btn>
        </div>
      </Section>

      {m.anim.availableMorphs.length > 0 && (
        <Section title="Expressions du visage" hint="Cibles de déformation animables et exportables">
          <div className="n-tool-row n-wrap">
            {['neutre', 'heureux', 'triste', 'surpris', 'colere', 'fatigue'].map((e) => (
              <Btn key={e} onClick={() => m.anim.setExpression(e)} title={`Expression : ${e}`}>
                {EXPRESSION_LABELS[e]}
              </Btn>
            ))}
          </div>
          {m.anim.availableMorphs.map((morph) => (
            <Slider
              key={morph}
              label={MORPH_LABELS[morph] || morph}
              value={m.anim.faceStateValues[morph] ?? 0}
              min={-0.5}
              max={1}
              onChange={(v) => m.anim.setMorphInfluence(morph, v)}
            />
          ))}
        </Section>
      )}

      {hasRig && (
        <Section title="Peinture des poids" hint="Ajustez l'influence des os sur le corps">
          <Toggle
            label="Afficher les influences (zones colorées)"
            value={m.showWeights}
            onChange={(v) => {
              m.showWeights = v;
              if (m.viewport) m.viewport.setInteraction(v ? 'paint' : 'select');
              m.rig.refreshWeightVisualization();
              m.notify();
            }}
          />
          {m.showWeights && (
            <>
              <div className="n-field">
                <span>Os à peindre</span>
                <select value={m.weightPaintBone || ''} onChange={(e) => m.rig.setWeightPaintBone(e.target.value)}>
                  <option value="">— Choisir un os —</option>
                  {m.rig.boneLabels.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div className="n-tool-row n-wrap">
                <Btn active={m.weightPaintMode === 'add'} onClick={() => m.rig.setWeightPaintMode('add')} title="Renforce l'influence de l'os sur la zone peinte">＋ Renforcer</Btn>
                <Btn active={m.weightPaintMode === 'remove'} onClick={() => m.rig.setWeightPaintMode('remove')} title="Réduit l'influence de l'os">－ Réduire</Btn>
                <Btn active={m.weightPaintMode === 'smooth'} onClick={() => m.rig.setWeightPaintMode('smooth')} title="Adoucit la transition entre les os">〜 Lisser</Btn>
              </div>
              <Slider label="Taille du pinceau" value={m.brushSettings.size} min={0.03} max={1} onChange={(v) => m.setBrushSettings({ size: v })} />
              <Btn onClick={() => m.weightPaintBone && m.rig.resetBoneWeights(m.weightPaintBone)} title="Remet à zéro l'influence de cet os">
                ↺ Réinitialiser cette articulation
              </Btn>
            </>
          )}
        </Section>
      )}
    </>
  );
}

const EXPRESSION_LABELS: Record<string, string> = {
  neutre: '😐 Neutre', heureux: '😊 Heureux', triste: '😢 Triste',
  surpris: '😲 Surpris', colere: '😠 En colère', fatigue: '🥱 Fatigué'
};

const MORPH_LABELS: Record<string, string> = {
  boucheOuverte: 'Ouverture de la bouche',
  sourire: 'Sourire',
  yeuxFermes: 'Fermeture des yeux'
};

type THREEObj = { isMesh: boolean };
