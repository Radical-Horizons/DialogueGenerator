---
description: "Vue Script — chemin lu, passage entre Script et Graphe, graphe masqué"
paths:
  - "frontend/src/components/scene/script/**"
  - "frontend/src/components/scene/shell/useSceneViews.ts"
  - "frontend/src/components/scene/palette/**"
  - "frontend/src/store/utils/revealSceneNode.ts"
  - "frontend/src/store/scriptPathStore.ts"
  - "frontend/src/utils/scriptPath.ts"
  - "e2e/scene-script.spec.ts"
---
# Vue Script

Champs écrits sur place : `scene_fields.md`. Clavier : `scene_keyboard.md`. Réponses et liens : `graph_links.md`.

- **Vue Script et graphe masqué** (story 20.6) : dans une scène, `GraphEditor` reste **monté** hors vue Graphe (`scene-graph-pane` en `display: none`) — c'est lui qui charge, enregistre et porte ↶ ↷ et « Actions ▾ » ; ses raccourcis de canvas sont coupés (`canvasHidden`, `deleteKeyCode` nul, P). Le canvas masqué garde les demandes de `focusNode` et les sert une fois affiché ; la scène ne bascule en Graphe que sur une demande explicite (`useSceneViews` ; `graphViewStore.requestRevealGraph` : CTRL+CLIC du Script, « Aller à » hors du chemin lu, PROBLÈMES), jamais sur un `focusNode` seul (erreur d'enregistrement). TAB n'a le sens « suite vide suivante » qu'en Script, sans contrôle focalisé.
- **Chemin Script ↔ Graphe** : une seule source, `scriptPathStore`. ALT+2 sélectionne la dernière réplique lue ; ALT+1 fait défiler le Script jusqu'à la carte sélectionnée, en gardant le chemin lu s'il y passe, sinon le plus court (`shortestScriptPaths`) (`switchView` de `useSceneViews`). « Aller à » (CTRL+J, palette CTRL+K) ne touche pas au chemin : en Script, la vue reste et défile si la réplique est sur le chemin lu, sinon le Graphe s'ouvre sur sa carte (`revealSceneNode` sans `steps`). CTRL+J est servi par `ScenePalette` en Script, par la barre du graphe dans le Graphe, avec la même fenêtre.
- **Palette, recherche** : une réplique se trouve par son texte, le texte de ses réponses ou son titre, une rangée par réplique. Les commandes restent toutes listées sous les résultats (board `Palette`) ; seul « > » les filtre.
