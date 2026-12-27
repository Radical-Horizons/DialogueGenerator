---
description: "Charte de l'interface — bouton, chiffres, espacements, tokens, raccourcis, modèle de dialogue, pièges de rendu"
paths:
  - "frontend/src/**/*.{tsx,css}"
  - "frontend/src/theme/**"
  - "frontend/src/hooks/{useKeyboardShortcuts,useNarrowInlineSize}.ts"
---
# Charte de l'interface

Un écran repris d'une maquette : ouvrir son HTML et relever les valeurs, `docs/design/refonte-scene/` (scène) ou `docs/design/refonte-ui-2026/`. Où vit chaque fonction : `docs/design/refonte-scene/README.md` § 13.

- Un **seul** bouton plein par écran, par la classe `dg-btn-primary` (`#3d6ae8`, libellé blanc à 4,75:1) — jamais `redesignAccent.base`, réservé aux marques (sélection, jauge, filet d'onglet). Sinon bordure `#2e2e36`, fond transparent.
- Champs de saisie : cadre `redesignControl.inputBorder` (`#6a6a78`, 3:1), pas `#2e2e36`.
- **Aucun chiffre en sans-serif** : tokens, coûts, compteurs, horodatages, ids → mono.
- Espacements : **5 / 9 / 14 / 20 / 34 px**, rien entre.
- Rayons : 6 (contrôles) · 8 (nœuds) · 99 (chips).
- Chaque panneau vide porte une phrase disant ce qui s'y affichera.
- Tokens applicatifs : les composants importent `frontend/src/theme/redesignTokens.ts` — ne pas
  redéfinir de valeur en dur quand le token existe. Les **valeurs** sont dans
  `frontend/src/theme/tokenValues.ts`, publiées en variables CSS `--dg-…` sur `:root` : un nouveau
  token s'écrit là (une nouvelle famille s'exporte aussi dans `redesignTokens.ts`). Couleurs et
  ombre arrivent en `var(--dg-…)` : pas d'alpha concaténé, et `resolveToken` là où la valeur sort du CSS.
- **Ne pas supprimer une fonctionnalité pour « faire comme la maquette »** : lui trouver sa place (repli, pied de colonne, onglet). Quand un test tombe pendant une refonte, vérifier d'abord si une fonctionnalité a disparu.
- **Raccourcis en CTRL**, jamais ⌘ (utilisateur sous Windows). Le README du design system écrit encore ⌘ : traduire.
  Ni ALT seul (menus du navigateur sous Windows : la lentille est sur L), ni CTRL+1–9 (onglets : les vues sont sur
  ALT+1/2/3), ni CTRL+N (nouvelle fenêtre : nouvelle scène sur ALT+N).
- **Le modèle de dialogue est un arbre exponentiel** (réponses uniques, test = 4 issues, pas de « continuer ») ; ne
  jamais généraliser à partir de `voknir_latelier_du_cartographe.json`, import Notion hors modèle.
- **Un arbre qui n'est pas une scène ne passe pas par le store du graphe** : celui d'un essai A/B se lit dans sa
  fenêtre (`ABTreeReading`, chemin en état local) et ne devient éditable que par « Garder comme scène »
  (`createScene({ document, title })`). Les fiches d'une scène viennent de sa fiche seule : la palette ouvre `/fiches`, l'aperçu des Réglages lit `openSceneContext`.

## Pièges de rendu

- **Barre d'onglets : le filet appartient au libellé, pas au bouton.** Un
  `borderBottom` posé sur le `<button role="tab">` se fait arrondir par le rayon des
  contrôles et rend un **arc** au lieu d'un filet. Le motif unique est
  `redesignTab.buttonStyle()` + `redesignTab.labelStyle()` (mono capitales,
  `letter-spacing: 0.08em`, `box-shadow: inset 0 -1px 0` sur un `<span>` interne).
  Ne pas restyler une barre à la main (vécu en août 2026).
- **`hidden` ne masque pas un élément qui porte un `display` inline.** La règle UA
  `[hidden] { display: none }` perd en spécificité. Calculer le `display`.
- **`useNarrowInlineSize` : le `ResizeObserver` vit dans un effet**, pas dans la
  callback ref. Sous `React.StrictMode` le cleanup le déconnecterait sans jamais le
  recréer — hook aveugle après le premier paint.
- **« NŒUDS » de la toolbar ≠ « RÉPLIQUES » de la liste.** Le canvas compte aussi les
  nœuds de test et de fin dérivés ; le fichier compte les nœuds écrits. Deux mesures,
  deux mots — ne pas les uniformiser sans changer la logique.
