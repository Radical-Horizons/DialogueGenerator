---
title: "Lire l'application avec un contraste suffisant, ou élevé"
type: feature
ticket: '3'
created: '2026-12-25'
status: draft
baseline_revision: ''
route: full
route_source: auto
risk: low
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Papier.dc.html
  - docs/design/refonte-scene/Reglages.dc.html
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/frontend.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R3

**Problem:** En Nuit, plusieurs textes discrets passent sous 4,5:1 (libellés 4,4 sur une carte, 3,8 sur son en-tête ; en-tête sélectionné jusqu'à 3,2). Rien ne permet de demander plus de contraste.

**Approach:** Corriger les seules couleurs de Nuit sous le seuil, et ajouter à Apparence un contraste Normal, Élevé ou Suivre le système (défaut), décliné pour Nuit et Papier.

## Boundaries & Constraints

**Always:** Au contraste normal, seules changent les couleurs sous le seuil. En Papier (décision de Marc, 2026-12-25), ce sont quatre éléments : initiales de Jouer, « RÉUSSITE » sur un en-tête de carte, cadre des filtres de Templates, crédit React Flow ; tout le reste y est identique. Dans Jouer, les répliques passées restent plus pâles que la courante, mais tiennent 4,5:1 (décision de Marc, même jour). L'atténuation du mode Focus reste au contraste normal et tombe au contraste élevé. Les contrôles inactifs sont exemptés. Les niveaux de gris restent distincts.

**Never:** Choix libre des couleurs, nouveau thème, noms et annonces pour lecteur d'écran (14.4). Aucun enregistrement à la main.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R3 | Changer | Clic sur « Élevé » | Appliqué sans rechargement, gardé sur le poste puis au compte | Compte injoignable : gardé sur le poste, dit comme les autres réglages |
| R3 | Ancien réglage | Apparence enregistrée sans contraste, ou valeur inconnue | Suivre le système ; autres réglages intacts | — |
| R3 | Autre poste | Connexion au compte | Contraste du compte | — |
| R3 | Chargement | Élevé déjà choisi, ou système en contraste élevé | Première image en élevé | Stockage illisible : préférence du système |
| R3 | Système | Préférence changée, application ouverte | Bascule en direct si « Suivre le système », sinon rien | Préférence inconnue du navigateur : normal |
| R3 | Couleurs forcées | Thème de contraste de Windows | Focus, sélection, états et liens du graphe visibles | — |
| R3 | Invité | Clic sur « Élevé » | Appliqué et gardé sur son poste, rien envoyé | — |

</frozen-after-approval>

## Code Map

- `frontend/src/theme/tokenValues.ts` -- `nightTokens`, `paperTokens`, `ThemeTokens` ; seul fichier où une couleur s'écrit.
- `frontend/src/theme/publishTokens.ts` -- `THEMES` : un sélecteur par thème ; feuille adoptée, l'ordre et la spécificité comptent.
- `frontend/src/theme/paperContrast.test.ts` -- `contrast()` et paires à réutiliser ; `hardcodedColors.test.ts` interdit toute couleur ailleurs.
- `frontend/src/utils/appearance.ts`, `store/appearanceStore.ts` -- modèle pur, attributs de `<html>`, `watchSystem` ; le compte garde déjà l'objet entier, serveur inchangé.
- `frontend/index.html` -- script en ligne avant tout affichage.
- `frontend/src/components/settings/SettingsAppearanceSection.tsx` -- `Row`, `Segmented`, `systemThemeHint` à réutiliser.
- `frontend/src/components/graph/nodes/textCard/CardHeader.tsx` -- en-tête sélectionné ; `SceneSheetBar.tsx` montre comment remplacer localement les gris par `text.secondary`.
- Opacités de texte actif : `script/ScriptBlock.tsx`, `script/ScriptView.tsx`, `shell/SceneHeader.tsx`, `play/PlayStep.tsx`, `lot/SceneLotReview.tsx`, `theme/selectionTokens.ts`.
- Ne pas toucher (story 11.2 en cours ailleurs) : `components/help/**`, `docs/guides/auteur/**`, `SettingsSectionsColumn.tsx`, `ScenePalette.tsx`, `SceneShell.tsx`, `App.tsx`.

## Tasks & Acceptance

**Execution:**
- [ ] `frontend/src/theme/contrast.ts` -- sortir le calcul de `paperContrast.test.ts` -- partagé par les tests.
- [ ] `frontend/src/theme/tokenValues.ts` -- corriger Nuit ; ajouter les écarts `nightHighTokens` et `paperHighTokens` -- seules les clés qui changent.
- [ ] `frontend/src/theme/publishTokens.ts` -- publier les deux niveaux élevés et les règles de couleurs forcées -- un seul endroit.
- [ ] `frontend/src/theme/nightContrast.test.ts`, `highContrast.test.ts` -- paires texte et fond, bords, focus, gris distincts -- empêche la régression.
- [ ] `frontend/src/utils/appearance.ts`, `store/appearanceStore.ts`, `frontend/index.html` et leurs tests -- `contrast`, `data-contrast`, suivi en direct, matrice ci-dessus.
- [ ] `SettingsAppearanceSection.tsx` et son test -- rangée « Contraste » du board, entre Thème et Ambiance.
- [ ] `CardHeader.tsx` et fichiers à opacité -- gris de l'en-tête sélectionné ; atténuations levées en élevé.
- [ ] `e2e/scene-contrast.spec.ts` -- chargement, système, couleurs forcées, mesure des écrans dans les quatre combinaisons et les deux ambiances.
- [ ] `play/PlayStep.tsx`, `play/playModel.ts`, `TemplateCatalog.tsx`, `CardHeader.tsx`, crédit React Flow -- les quatre défauts de Papier et l'atténuation du passé.
- [ ] `docs/design/refonte-scene/Jouer.dc.html` -- atténuation allégée des répliques passées.
- [ ] `docs/design/refonte-scene/README.md` § 10 et § 11 -- nouvelles valeurs et niveau élevé.

**Acceptance Criteria:**
- R3: Au contraste normal, hors atténuation du mode Focus, tout texte actif de Nuit et de Papier doit avoir au moins 4,5:1 ; tout bord de champ et anneau de focus, 3:1.
- R3: WHILE le contraste est élevé, tout texte actif doit avoir au moins 7:1, et les bords de champ, de carte et de bouton 4,5:1.
- R3: WHILE le contraste est élevé, le mode Focus ne doit atténuer aucun texte.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Nuit, valeurs mesurées : `text.label` `#84848f` → `#92929d` (4,6 sur l'en-tête de carte), `text.muted` `#8a8a95` → `#9696a1` (4,9), `text.secondary` inchangé (5,1). En-tête sélectionné `#1a3a5a` → `#173250` (secondaire 4,7, erreur 4,7) ; `label` et `muted` y prennent `text.secondary`.

Élevé : les fonds ne bougent pas, sauf l'en-tête sélectionné de Nuit ; textes, états, accents et bords s'éloignent du fond. En Nuit, le bouton plein devient clair à texte sombre : un bleu foncé sous texte blanc ne se détacherait pas du fond à 4,5:1.

Les écarts restent partiels et fusionnés sur le thème dans les tests : une nouvelle clé hérite du thème et échoue si elle passe sous le seuil.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/theme src/utils/appearance.test.ts src/store/appearanceStore.test.ts src/components/settings` -- expected: vert
- `npm --prefix frontend run typecheck && npm --prefix frontend run lint` -- expected: zéro erreur
- `node scripts/e2e-dummy-llm.cjs e2e/scene-contrast.spec.ts e2e/scene-appearance.spec.ts e2e/scene-ambiance.spec.ts` -- expected: vert
- `npm run test:premerge` -- expected: vert avant la PR

**Manual checks (if no CLI):**
- Captures regardées : quatre combinaisons, couleurs forcées claires et sombres.
