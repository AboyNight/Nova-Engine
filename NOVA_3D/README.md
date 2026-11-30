# NOVA 3D

Logiciel de création 3D de bureau pour Windows 10/11, conçu pour les débutants : créez des objets, sculptez, générez des personnages, animez-les et exportez en GLB — le tout localement, sans abonnement.

![NOVA 3D](resources/icon.png)

## Installation rapide (Windows)

1. Installez [Node.js LTS](https://nodejs.org) (version 18 ou plus).
2. Double-cliquez sur **`install.bat`** — installe les dépendances (une seule fois).
3. Double-cliquez sur **`launch.bat`** — lance NOVA 3D.

## Générer l'application installable

Double-cliquez sur **`build.bat`**. Résultat dans `dist\` :

- `NOVA 3D Setup <version>.exe` — installateur Windows (NSIS)
- `NOVA 3D <version>.exe` — version portable sans installation

## Démarrage en ligne de commande

```bash
npm install        # dépendances
npm run build      # compile l'interface (Vite)
npm start          # lance l'application Electron
npm test           # tests : géométrie/rig/animation (45), rendu UI, parcours complets (33)
npm run dist       # génère les exécutables Windows
```

## Fonctionnalités

### Mode CONSTRUCTION — Construire

- **11 formes cliquables** : cube, sphère, cylindre, cône, plan, tore, capsule, tube, roue, panneau, coin (wedge).
- **Gizmos visuels** : déplacer / tourner / redimensionner directement à la souris.
- **Extrusion de faces** : cliquez sur une face et tirez pour créer du volume (maillage étanche garanti, testé).
- **Outils** : épaisseur, lisser, arrondir (subdivision lissée), découper (suppression de faces), dupliquer, symétrie miroir, subdivision, séparer les parties, souder/réparer.
- **Fusion géométrique réelle** : union, soustraction et intersection booléennes via three-bvh-csg (pas un simple groupement).
- **18 matériaux prédéfinis** (métal, plastique, bois, verre, cuir, tissu, pierre, peau, caoutchouc, or…) avec couleur, rugosité, metalness, transparence.

### Mode CONSTRUCTION — Sculpter

- **10 pinceaux** : ajouter du volume, retirer, lisser, aplatir, déplacer (grab), gonfler, creuser, pincer, plis, détails + gomme (effacer les modifications avec historique de trait).
- Réglages : taille, intensité, symétrie **X / Y / Z**, lissage.
- **Subdivision**, décimation (« réduire les polygones »), densité adaptée.

### Créateur de personnage

- Personnage paramétrique : ~20 curseurs temps réel (tête, mâchoire, yeux, nez, bouche, lèvres, oreilles, sourcils, torse, bras, jambes, bassin, épaules, hauteur, cheveux 0–3…).
- Couleurs : peau, cheveux, haut, bas, chaussures.
- Bouton **FUSIONNER ET PRÉPARER** : fusion réelle des pièces en un seul maillage, squelette humanoïde 16+ os (bassin, colonne, cou, tête, bras/avant-bras/mains, cuisses/tibias/pieds), **skinning réel** (4 influences/os, poids normalisés, testé), 3 morphs faciaux (`boucheOuverte`, `sourire`, `yeuxFermes`) et barre de progression en 6 étapes.

### Mode ANIMATION

- Timeline avec clés déplaçables/supprimables, lecture / pause / stop, durée réglable.
- **Créer une animation en 3 étapes** : pose A → pose B → générer (interpolation quaternion slerp).
- **9 animations prédéfinies** : marche, course, saut, rotation, tête, bras, respiration, clignement, parole + rotation mécanique d'objet (roues, hélices…) par axe X/Y/Z.
- **Peinture des poids** : renforcer / réduire / lisser avec visualisation colorée par os.
- **6 expressions faciales** prédéfinies (neutre, heureux, triste, surpris, en colère, fatigué) + curseurs de morphs.

### Fichiers et export

- Format natif **`.nova`** (JSON) : objets, maillages, matériaux, squelettes, animations, morphs, caméra, réglages.
- **Sauvegarde automatique** toutes les 30 s + bannière de récupération au redémarrage.
- **Annuler / rétablir** (historique 25 niveaux).
- **Export GLB / glTF** : géométrie, matériaux, squelette, animations et morph targets — compatible moteurs de jeu (Unity, Unreal, Godot, three.js…).
- **Import GLB / glTF / OBJ / FBX**.

### Confort

- Interface entièrement en **français**, thème sombre professionnel.
- **Tutoriel interactif** en 10 étapes au premier lancement (relançable).
- Aide contextuelle : infobulle sur chaque outil + indication dans la barre d'état.
- **Mode performance** (rendu allégé pour PC modestes), vues caméra prédéfinies (face, côté, dessus…), grille/axes, filaire/solide/matériaux.

## Structure du projet

```
NOVA_3D/
├─ electron/          Processus principal + preload (Electron, IPC fichiers/autosave)
├─ src/
│  ├─ core/           Types, matériaux, formes, opérations géométriques, booléens, manager
│  ├─ engine/         Viewport three.js (caméra, picking, gizmos, rendu)
│  ├─ sculpt/         Moteur de sculpture (pinceaux, symétrie, falloff)
│  ├─ character/      Personnage paramétrique + morphs faciaux
│  ├─ rig/            Squelette, skinning, peinture des poids
│  ├─ animation/      Clés, interpolation, presets, moteur de pose
│  ├─ io/             Sérialisation .nova, import/export GLB-glTF-OBJ-FBX
│  └─ ui/             Interface React (barres, panneaux, timeline, tutoriel)
├─ tests/             3 suites (npm test) : 45 tests fonctionnels, rendu UI sans viewport,
│                     simulation complète des parcours (construction, personnage, animation, sauvegarde)
├─ scripts/           Génération icône + scène de démo
├─ demo/              demo-scene.nova (projet d'exemple à ouvrir dans le logiciel)
├─ resources/         Icônes (png + svg)
├─ install.bat / launch.bat / build.bat
```

## Limitations connues (version 1.0)

- L'import **FBX** couvre les fichiers classiques à maillage/squelette ; certains fichiers FBX exotiques (binaires anciens ou animations complexes) peuvent ne pas se charger — utilisez alors GLB.
- La décimation utilise un clustering de sommets : rapide et robuste, mais moins fin qu'une réduction d'arêtes.
- Le remeshing de sculpture est réalisé par subdivision/décimation manuelles (pas de remeshing automatique voxel).
- L'extrusion fonctionne sur des groupes de faces coplanaires (sélection par clic sur une face).

## Licence

Logiciel fourni tel quel pour utilisation locale. Dépendances sous licence MIT / Apache (three.js, React, Electron, three-bvh-csg).
