---
title: "Lire l'application avec un contraste suffisant, ou élevé"
type: feature
ticket: '3'
created: '2026-12-25'
status: built
baseline_revision: '936d719f557596a9dd2399eac05a680af55f1b06'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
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

**Always:** Au contraste normal, seules changent les couleurs sous le seuil. En Papier (décisions de Marc, 2026-12-25), ce sont : initiales de Jouer, « RÉUSSITE » sur un en-tête de carte, cadre des filtres de Templates, crédit React Flow, puis, après la revue, texte d'invite, bords de champ, de liste et de case à cocher, rangées non choisies, réplique rejetée du lot et filtre du lot sans effet ; tout le reste y est identique. Dans Jouer, les répliques passées restent plus pâles que la courante, mais tiennent 4,5:1 (décision de Marc, même jour). L'atténuation du mode Focus reste au contraste normal et tombe au contraste élevé. Les contrôles inactifs sont exemptés. Les niveaux de gris restent distincts.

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
- [x] `frontend/src/theme/contrast.ts` -- sortir le calcul de `paperContrast.test.ts` -- partagé par les tests.
- [x] `frontend/src/theme/tokenValues.ts` -- corriger Nuit ; ajouter les écarts `nightHighTokens` et `paperHighTokens` -- seules les clés qui changent.
- [x] `frontend/src/theme/publishTokens.ts` -- publier les deux niveaux élevés et les règles de couleurs forcées -- un seul endroit.
- [x] `frontend/src/theme/nightContrast.test.ts`, `highContrast.test.ts` -- paires texte et fond, bords, focus, gris distincts -- empêche la régression.
- [x] `frontend/src/utils/appearance.ts`, `store/appearanceStore.ts`, `frontend/index.html` et leurs tests -- `contrast`, `data-contrast`, suivi en direct, matrice ci-dessus.
- [x] `SettingsAppearanceSection.tsx` et son test -- rangée « Contraste » du board, entre Thème et Ambiance.
- [x] `CardHeader.tsx` et fichiers à opacité -- gris de l'en-tête sélectionné ; atténuations levées en élevé.
- [x] `e2e/scene-contrast.spec.ts` -- chargement, système, couleurs forcées, mesure des écrans dans les quatre combinaisons et les deux ambiances.
- [x] `play/PlayStep.tsx`, `play/playModel.ts`, `TemplateCatalog.tsx`, `CardHeader.tsx`, crédit React Flow -- les quatre défauts de Papier et l'atténuation du passé.
- [x] `docs/design/refonte-scene/Jouer.dc.html` -- atténuation allégée des répliques passées.
- [x] `docs/design/refonte-scene/README.md` § 10 et § 11 -- nouvelles valeurs et niveau élevé.

**Acceptance Criteria:**
- R3: Au contraste normal, hors atténuation du mode Focus, tout texte actif de Nuit et de Papier doit avoir au moins 4,5:1 ; tout bord de champ et anneau de focus, 3:1.
- R3: WHILE le contraste est élevé, tout texte actif doit avoir au moins 7:1, et les bords de champ, de carte et de bouton 4,5:1.
- R3: WHILE le contraste est élevé, le mode Focus ne doit atténuer aucun texte.

## Implementation Notes

- Ordre des sélecteurs dans `THEMES` : l'élevé de Nuit vient avant Papier, qui le recouvre à spécificité égale parce qu'il porte toutes les clés à thème.
- Atténuations de texte : famille de tokens `dim`, toutes à 1 en élevé. Jouer pâlit par ses couleurs (`text.past`, `text.pastAnswer`), plus par une opacité.
- Défaut trouvé en plus des mesures du plan : le texte d'invite des champs vides (gris du navigateur, 3,6 à 3,9:1 en Nuit), corrigé dans `index.css` : il lit `text.muted`.
- Après la revue, Papier est corrigé partout (décision de Marc) : les jetons propres aux exceptions disparaissent, les champs reprennent le bord de champ ordinaire.
- Papier comparé mesure à mesure avant la revue (deux ambiances) : seuls bougeaient les quatre éléments, le passé de Jouer et la nouvelle rangée. La revue y ajoute les éléments nommés dans le cadre.
- Atténuations sur texte discret : l'étiquette des réponses d'une réplique rejetée, et les étiquettes et marques d'issue d'Usage pendant la relecture, prennent `text.secondary`. Sinon il fallait 0,94 à 0,99, une atténuation invisible.
- Non parcourus par la mesure à l'écran, tenus par les tests de couleurs : réplique rejetée, filtre du lot sans effet, rangées de la palette, Usage en relecture, tiroirs et fenêtres.
- Les filets entre deux rangées restent sous 4,5:1 en élevé (comme au board) : ils ne bordent aucun contrôle.

## Plan Change Log

- 2026-12-25, itération 1 (intent_gap). **Déclencheur :** le cadre limitait Papier à quatre éléments, le critère R3 demandait le seuil partout. **Modifié :** cadre gelé, par Marc, qui corrige aussi les autres éléments de Papier. **État à éviter :** des jetons qui gardent exprès une valeur sous le seuil (`inputFiletBorder`, `selectBorder`, `placeholder`). **KEEP :** tout le reste du code. Il n'a pas été annulé puis réécrit, contrairement à la règle de l'étape 4 : la décision ne change que des valeurs et retire des exceptions.

## Review Triage Log

| # | Constat | Verdict | Suite | Preuve |
|---|---|---|---|---|
| 1 | `dim.stale` : chiffres de `/usage` à 0,55 pendant la relecture | medium | patch | `UsageDashboard.tsx:159` pose `aria-busy` sur tous les résultats ; 2,6 à 2,8:1 en Nuit, hors exemption Focus |
| 2 | Papier normal sous le seuil (invite, bords, `dim.*`) | medium | intent_gap, tranché par Marc | 1,2 à 4,4:1 ; cadre gelé contre critère R3 |
| 3 | La mesure e2e ne juge ni l'invite de Papier ni les cases à cocher | medium | patch | seuil `placeholder` omis pour Papier normal ; `[type=checkbox]` exclu du sélecteur |
| 4 | Case à cocher de l'accueil : cadre à 1,3:1 | medium | patch | `SceneCheckbox.tsx:58`, `control.border` ; seul signe du contrôle, l'input est à opacité 0 |
| 5 | Listes de la barre de filtres de l'accueil : cadre à 1,3:1 | medium | patch | `SceneHomeFilterBar.tsx:105` : un `<select>`, donc un champ. `SceneHomeSelectionBar.tsx` est un bouton d'action (« Ajouter à… »), libellé : false pour lui |
| 6 | Boards : anciens gris de Nuit | low | patch | 22 fichiers citent `#84848f`, `#8a8a95` ou `#1a3a5a` ; `Avant` montre l'ancienne app et reste |
| 7 | `CLAUDE.md` : ligne Apparence périmée | medium | defer | fichier d'instructions : texte proposé dans `deferred-work.md` |
| 8 | Commentaire périmé sur `#84848f` | low | patch | `DialogueMetadataPanel.tsx:33` |

## Design Notes

Nuit, valeurs mesurées : `text.label` `#84848f` → `#92929d` (4,6 sur l'en-tête de carte), `text.muted` `#8a8a95` → `#9696a1` (4,9), `text.secondary` inchangé (5,1). En-tête sélectionné `#1a3a5a` → `#173250` (secondaire 4,7, erreur 4,7) ; `label` et `muted` y prennent `text.secondary`.

Élevé : les fonds ne bougent pas, sauf l'en-tête sélectionné de Nuit ; textes, états, accents et bords s'éloignent du fond. En Nuit, le bouton plein devient clair à texte sombre : un bleu foncé sous texte blanc ne se détacherait pas du fond à 4,5:1.

Départ vérifié pour l'élevé (fond, carte, en-tête, survol) : Nuit `label #bebeca`, `muted #c4c4cf`, `secondary #cacad4`, `body` et `row #ececf2`, `strong #ffffff`, `ok #6fdc9a`, `pending #ffc45c`, `error #ffb0b0`, `criticalSuccess #8cc6ff`, `accent.text #b9cfff`, `focus.ring #d3e0ff`, bords `#9a9aa8`, en-tête sélectionné `#142a45`, bouton plein `#a9c3ff` sous `#0c0c10`. Papier `label #46423a`, `muted #403c34`, `secondary #3a362f`, `body` et `row #1b1916`, `strong #000000`, `ok #0f4f2a`, `pending #643a02`, `error #861c1c`, `criticalSuccess #143f82`, accent et bouton `#1f3f9a`, bords `#69645a`.

Machine de travail sous Linux : aucune clé LLM, tout serveur lancé avec `OPENAI_API_KEY=` et `MISTRAL_API_KEY=` vides. Chromium est préinstallé.

Les écarts restent partiels et fusionnés sur le thème dans les tests : une nouvelle clé hérite du thème et échoue si elle passe sous le seuil.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/theme src/utils/appearance.test.ts src/store/appearanceStore.test.ts src/components/settings` -- expected: vert
- `npm --prefix frontend run typecheck && npm --prefix frontend run lint` -- expected: zéro erreur
- `node scripts/e2e-dummy-llm.cjs e2e/scene-contrast.spec.ts e2e/scene-appearance.spec.ts e2e/scene-ambiance.spec.ts` -- expected: vert
- `npm run test:premerge` -- expected: vert avant la PR

**Manual checks (if no CLI):**
- Captures regardées : quatre combinaisons, couleurs forcées claires et sombres.
