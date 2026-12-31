---
description: "Chargement différé des écrans, rechargement automatique, poids du premier écran"
paths:
  - "frontend/src/utils/{lazyWithReload,chunkLoadError,quietWork,whenIdle,newVersionNotice}.ts"
  - "frontend/src/App.tsx"
  - "frontend/src/main.tsx"
  - "frontend/src/components/scene/shell/sceneParts.tsx"
  - "frontend/src/components/scene/shell/home/homeWindows.tsx"
  - "frontend/src/components/shared/{ErrorBoundary,AppErrorBoundary,NewVersionBanner}.tsx"
  - "frontend/vite.config.ts"
  - "e2e/pwa-installability.spec.ts"
  - "frontend/src/index.css"
---
# Chargement différé

- **Chargement différé** (2026-12-25, `utils/lazyWithReload.ts`) : l'Accueil ne charge que l'enveloppe de la scène et les stores ; écrans (`lazyPage`, `App.tsx`), graphe, Script, Jouer, tiroirs et fenêtre de renommage (`components/scene/shell/sceneParts.tsx`) arrivent à l'ouverture, téléchargés d'avance au repos (`preloadScene` sur l'Accueil, `preloadSceneExtras` une fois la scène ouverte). Fenêtres de l'Accueil (journal et options d'export, aperçu et vérification par lot, export d'une scène, collections) : `components/scene/shell/home/homeWindows.tsx`, téléchargées au repos pour un compte (`preloadHomeWindows`), chacune montée ouverte seulement, dans `DrawerErrorBoundary inScene={false}` ; garde `homeWindows.test.tsx`. Morceau introuvable : enregistrement attendu, une seule page rechargée, puis l'ErrorBoundary, dont « Réessayer » recharge la page ; jamais hors ligne, ni quand une saisie ou une consigne serait perdue. Aucune attente ne remonte au-dessus de `GraphEditor` (garde `SceneShell.parts.test.tsx`). `reactflow/dist/style.css` s'importe dans `main.tsx`, avant `index.css`, qui le corrige. Plafond du premier écran : 350 Ko gzip (334 mesurés le 2026-12-31), `npm run check:bundle`, joué par la CI. Avant tout rechargement automatique, et au « Réessayer » de l'écran d'erreur, `wouldLoseText()` : un résultat payé qui ne vit que dans la page (génération du graphe, recherche de fiches, réécriture, relecture, lot de sélection que l'onglet n'a pas pu garder) l'interdit ; tout nouveau résultat payé gardé en mémoire s'y ajoute. « Recharger » de la bannière de version le demande aussi : elle dit alors « Recharger perdrait un texte en cours », tant que c'est vrai (relu chaque seconde), et propose « Recharger quand même », qui enregistre d'abord aussi. Les consignes tapées des emplacements sont gardées en `sessionStorage` (`dialogueGenerator.writeSlotInstructions.v1`). « Précédent » sort d'un écran introuvable (`resetKey` de l'`ErrorBoundary`).
- **Nouvelle version** : `NewVersionBanner` (`utils/newVersionNotice.ts`) l'annonce au changement de service worker, sans recharger. Ne pas utiliser `virtual:pwa-register`, qui recharge seul en `autoUpdate`.
