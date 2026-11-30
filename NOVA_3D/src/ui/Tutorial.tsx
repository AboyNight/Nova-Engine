import React from 'react';
import type { Manager } from '../core/manager';
import { Btn } from './common';

interface Step { title: string; text: string }

const STEPS: Step[] = [
  {
    title: 'Bienvenue dans NOVA 3D !',
    text: "NOVA 3D vous permet de créer des objets 3D, des personnages et des animations sans compétence technique. Ce tutoriel dure 1 minute. Vous pouvez le quitter à tout moment."
  },
  {
    title: '1. Créer une forme',
    text: "Dans le mode CONSTRUCTION, onglet Construire : cliquez sur « Cube » ou une autre forme. Elle apparaît immédiatement dans la scène, au centre."
  },
  {
    title: '2. La modifier',
    text: "Utilisez Déplacer / Tourner / Échelle : des flèches colorées apparaissent sur l'objet. Tirez-les avec la souris pour transformer l'objet. La caméra se déplace avec le clic droit et la molette."
  },
  {
    title: '3. Extruder',
    text: "Cliquez sur « Extruder une face », puis cliquez sur une face du cube : elle devient orange. Tirez la souris pour créer du volume. Répétez pour construire des formes complexes."
  },
  {
    title: '4. Sculpter',
    text: "Passez dans l'onglet Sculpter : choisissez « Ajouter du volume » et peignez sur le modèle avec la souris. La symétrie gauche-droite est active par défaut."
  },
  {
    title: '5. Un matériau',
    text: "Sélectionnez votre objet puis, dans le panneau de droite, cliquez un matériau (Métal, Bois, Verre…). Ajustez la couleur et la brillance juste en dessous."
  },
  {
    title: '6. Créer un personnage',
    text: "Onglet Personnage : cliquez « Créer un personnage ». Un humain complet apparaît. Ajustez les proportions, le visage, les yeux et la bouche avec les curseurs."
  },
  {
    title: '7. Ajouter les os',
    text: "Toujours dans l'onglet Personnage, cliquez « FUSIONNER ET PRÉPARER » : le logiciel fusionne les parties, crée le squelette et calcule automatiquement les influences des os."
  },
  {
    title: '8. Animer',
    text: "Passez en mode ANIMATION. Cliquez une articulation orange, tournez-la, puis cliquez « ＋ Clé ». Déplacez le temps et créez une nouvelle pose. Ou utilisez une animation prédéfinie (marche, saut…)."
  },
  {
    title: '9. Exporter',
    text: "Cliquez « Exporter » pour créer un fichier GLB utilisable dans Unity, Unreal, Blender et tous les logiciels 3D. Bonne création !"
  }
];

export function Tutorial({ m }: { m: Manager }): React.ReactElement {
  const step = Math.min(m.tutorialStep, STEPS.length - 1);
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  return (
    <div className="n-tutorial-backdrop" onClick={() => m.tutorialClose()}>
      <div className="n-tutorial" onClick={(e) => e.stopPropagation()}>
        <div className="n-tutorial-step">{step + 1} / {STEPS.length}</div>
        <h2>{s.title}</h2>
        <p>{s.text}</p>
        <div className="n-tutorial-actions">
          <Btn onClick={() => m.tutorialClose()}>Quitter le tutoriel</Btn>
          <span className="n-flex" />
          {step > 0 && <Btn onClick={() => m.tutorialPrev()}>← Précédent</Btn>}
          <Btn primary onClick={() => (last ? m.tutorialClose() : m.tutorialNext())}>
            {last ? 'Commencer à créer !' : 'Suivant →'}
          </Btn>
        </div>
      </div>
    </div>
  );
}
