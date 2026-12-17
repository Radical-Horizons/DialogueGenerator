---
title: 'Story 20.16 — Papier, taille, mesure, Focus'
type: feature
ticket: 16
created: '2026-12-17'
status: done
baseline_revision: 'dd15a170fa2bacd9eb55a435fb5f435715906282'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Reglages.dc.html
  - docs/design/refonte-scene/Main.dc.html
  - docs/design/refonte-scene/Gestes.dc.html
  - docs/architecture/refonte-scene-architecture.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R18

**Problem:** L'app n'a qu'un thème sombre, une taille de réplique et une colonne fixes, et un mode Focus provisoire qui ne fait que replier classeur et fiche. Le thème Papier ne peut pas s'appliquer tant que 172 fichiers lisent les littéraux de `theme.ts` et que ~400 couleurs restent en dur (107 fichiers).

**Approach:** Un second jeu de valeurs (Papier) sous `:root[data-theme="papier"]`, `theme.ts` et les couleurs en dur passés par les variables CSS, un réglage d'apparence (thème, taille, mesure, densité, mouvement) appliqué sur `<html>` et enregistré seul (local + compte), A− / A+ / Focus dans la barre de vue du Script, et un vrai mode Focus.

## Boundaries & Constraints

**Always:**
- R18 : aucun bouton Enregistrer ; chaque réglage s'applique aussitôt, copie locale d'abord, puis compte (namespace `interface`, clé `appearance`), état « ENREGISTRÉ · hh:mm » dans la barre d'état. Invité : réglage local seulement, section Apparence ouverte (rien de partagé n'est écrit).
- Nuit reste le défaut et reste identique au pixel (valeurs inchangées ; seules les références passent en `var()`).
- Chaque paire du README § 10 est vérifiée par un test de contraste automatique sur les valeurs de Papier ; toute nouvelle valeur Papier tient ≥ 4,5:1 pour du texte, ≥ 3:1 pour un contour ou un trait porteur de sens.
- Le thème s'applique avant le premier rendu (pas de flash Nuit → Papier) ; « Suivre le système » suit `prefers-color-scheme` en direct.
- Mouvement : durées 100 / 160 / 240 ms en tokens ; sous `prefers-reduced-motion` (réglage « Suivre le système ») ou « Toujours réduire », aucune transition ni animation, défilement instantané.
- Focus (CTRL+\, bouton de la barre de vue) : classeur, fiche et fil masqués, en-tête à 0,4 d'opacité, barre d'état réduite à « FOCUS · ÉCHAP POUR SORTIR » (plus MOTS et ? RACCOURCIS, board `Main`), blocs du Script hors focus à 0,5 ; ÉCHAP ne sort du Focus que si aucun champ, popover, tiroir ou fenêtre ne l'a pris.
- Raccourcis en CTRL, table unique `generalShortcuts.ts`.

**Never:**
- Niveau d'ambiance (Pleine / Réduite / Aucune) du board `Reglages` : story 20.20.
- Taille et mesure sur les cartes du graphe (géométrie 360 / 500 px, hauteurs de dagre) : elles ne touchent que les répliques du Script et de Jouer.
- Changer une valeur de Nuit, la géométrie, le backend hors liste blanche des préférences, l'export Unity ; appel LLM ; nouvelle dépendance.
- Téléphone et tactile (20.18), journal de versions (20.17).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R18 | Choisir Papier | Réglages › Apparence | `data-theme="papier"` sur `<html>`, tout l'écran en Papier, local + compte | PUT en échec : réglage gardé, « NON ENREGISTRÉ » |
| R18 | Suivre le système | OS passe en clair | Papier sans rechargement ; mention « PAPIER EN CE MOMENT » | — |
| R18 | A+ à 24 px / A− à 16 px | bornes | bouton désactivé à la borne, valeur inchangée | — |
| R18 | Préférence du compte ≠ locale | connexion sur un autre poste | la préférence du compte remplace la copie locale | compte sans préférence : copie locale |
| R18 | Valeur stockée invalide | `fontSize: 99`, thème inconnu | valeurs par défaut champ par champ (Nuit, 19 px, 72 car., Confortable, Suivre le système) | — |
| R18 | ÉCHAP en Focus, champ ouvert | curseur dans une réplique | le champ se ferme, Focus reste ; second ÉCHAP sort du Focus | — |
| R18 | Clic dans un bloc atténué | Focus actif | ce bloc revient à 1 ; les autres restent à 0,5 | — |
| R18 | Réduction de mouvement | « Toujours réduire » ou OS | aucune transition calculée (`transition-duration` 0) | — |

</frozen-after-approval>

## Code Map

- `frontend/src/theme/tokenValues.ts` -- `nightTokens` ; ajouter `paperTokens` (mêmes clés, `satisfies` du type de Nuit), familles `motion` et `ui` (ex-`theme.ts`, clés à plat : `buttonDefaultHoverBackground`).
- `frontend/src/theme/publishTokens.ts` -- `THEMES` : ajouter `:root[data-theme="papier"]` ; règle de mouvement réduit (`:root[data-motion="reduce"]`, et `@media (prefers-reduced-motion)` sous `[data-motion="system"]`).
- `frontend/src/theme.ts` -- 54 couleurs littérales lues par 172 fichiers : même forme d'objet, chaque feuille → `var(--dg-ui-…)`. Pas de concaténation d'alpha (vérifié) ; `?? ` repli à `DialogueNode.tsx:518`, `badgeTokens.ts:50,55` sans effet.
- `frontend/src/index.css:8-10,44,48,56-57,84-85,344-361`, `App.css:13` -- `color-scheme`, fond, liens, champs, sélection React Flow, barre de défilement → `var(--dg-…)`.
- Couleurs en dur, CSS (171) : `GenerationLogsPanel.css` 37, `DialogueCostBreakdown.css` 34, `ExportLogsPanel.css` 27, `UsageDashboard.css` 26 (+ `color-scheme: dark` l. 93), `UsageHistoryTable.css` 17, `UsageStatsCard.css` 7. TSX (~178) : `DialogueNode` 11, `GraphValidationPanelLists` 10, `scene/shell/contextDrawerStyles.ts` 7, `graphEdgeBuilders.ts:32-36` (`TEST_RESULT_EDGE_COLORS`), `discussionParts`, `GraphCanvas`, `DialogueBatchDialogs` 4, puis ~60 fichiers à 1–2 (voiles `rgba(0,0,0,…)`, survols blancs). Restent littéraux : masques `#000` (`ScriptView.tsx:78`, `PlayView.tsx:101`, `discussionParts.tsx:164`), fond d'icône PWA (`utils/pwaIcons.ts:91`).
- `frontend/src/main.tsx` -- `publishTokens()` avant le rendu : y appliquer l'apparence locale sur `document.documentElement`.
- `frontend/src/api/userSettings.ts`, `hooks/useUserSettingsSync.ts` (clés `:14-20`, `readLocalSetting :87`, `cacheServerSettings :110`, `clearForeignAccountLocalCaches :165`, `subscribeUserSettingsHydration`), `store/sceneGenerationSettingsStore.ts` -- modèle à copier (copie locale, chaîne d'envoi, hydratation).
- `services/repositories/sqlite/user_settings_repository.py:10-12` (`ALLOWED_USER_SETTING_KEYS`), `api/routers/user_settings.py:23` (`SettingsNamespace`) -- ajouter `interface: {appearance}`.
- `frontend/src/components/settings/settingsModel.ts:11-23`, `SettingsPage.tsx:111` (`locked`), `:217-220` (rendu) -- section `apparence` en tête ; ouverte à l'invité.
- `components/scene/shell/useSceneBinderLayout.ts:42-45,106-111` -- Focus provisoire (`focusBinder`, `sheetHidden`, `useState`) à remplacer par l'état de Focus ; `SceneShell.tsx:452-461` (écouteur CTRL+\), `:371-378` (entrée d'aide `enabled:false`), `:653` (commande de palette), `:727` (fiche).
- `components/scene/shell/SceneViewBar.tsx` -- `toolsSlotRef` (Script : « FIL ▾ ») ; A− / A+ / Focus à droite de `actionsSlotRef`. `SceneHeader.tsx:115`, `SceneStatusBar.tsx:57` (variante `compact` existante), `script/ScriptThread.tsx:141` (fil en marge).
- `components/scene/script/ScriptView.tsx:85-90` (`maxWidth: 680` littéral), `:391-408` (rendu des `ScriptBlock`), `ScriptBlock.tsx:237` (`<article data-block>`), `InSituTextField.tsx:127-129,150` (`script` 19 px, `choiceScript` 15 px, didascalie 15 px), `play/PlayStep.tsx:101`, `PlayView.tsx:137`.
- ÉCHAP aujourd'hui : traité par chaque composant (`fieldChain.ts:114`, `InSituTextField.tsx:399`, `ScriptBlock.tsx:225`, `StatusBarPopover.tsx:80`, `useModalDrawer.ts:62`, `SceneWindow.tsx:34`, `ScenePalette.tsx:240`, `WriteSlot.tsx:279`, `SceneLotReview.tsx:261`) ; pas d'écouteur global.
- Transitions littérales dans ~23 fichiers (`0.2s ease`, `0.15s ease`, `160ms ease-out`) ; seules `GraphToolbarStatusRow.tsx:236` et `discussionParts.tsx:67` respectent déjà la réduction ; `ScriptView.tsx:94` défile en `smooth`.
- Écran mobile `uiLayoutStore.writingMode` (`Dashboard.tsx:549`) : section `/` historique, ne pas toucher.

## Tasks & Acceptance

**Lot A — apparence et Focus (cette session)**
- [x] `tmp/captures-20-16/` (non versionné) -- **avant toute modification**, captures Playwright headless de référence en Nuit (Script, Graphe, Accueil, Réglages, section Graphe de `/`), deux passages identiques.
- [x] `frontend/src/theme/tokenValues.ts`, `publishTokens.ts` -- `paperTokens` (README § 10, board `Main` pour `hair`, `chip`, `raised`, `input`, `ctrl`, `field`, `spk`, `rcrit`, `accText` ; le reste dérivé et vérifié), `motion`, `ui` ; feuille par thème + règles de mouvement.
- [x] `frontend/src/theme/paperContrast.test.ts` -- paires du README § 10 et de chaque couple texte/fond utilisé ; parité des clés Nuit ↔ Papier ; aucune `var()` sans variable.
- [x] `frontend/src/theme.ts`, `index.css`, `App.css` -- références `var()`, `color-scheme` suivant le thème.
- [x] `frontend/src/utils/appearance.ts` (+ test) -- modèle pur : valeurs par défaut, `parseAppearance`, bornes, mesure en px, attributs à poser.
- [x] `frontend/src/store/appearanceStore.ts` (+ test) -- local d'abord, envoi au compte en série, hydratation, `prefers-color-scheme` et `prefers-reduced-motion` suivis ; application sur `<html>` (`data-theme`, `data-motion`, `data-density`, `--dg-reading-size`, `--dg-reading-measure`).
- [x] `api/userSettings.ts`, `hooks/useUserSettingsSync.ts`, `user_settings_repository.py`, `routers/user_settings.py`, `tests/api/test_user_settings*.py` -- namespace `interface`, clé `appearance` ; pytest du 200 et du 422 voisin.
- [x] `frontend/src/main.tsx` -- appliquer l'apparence locale avant le rendu.
- [x] `components/settings/SettingsAppearanceSection.tsx` (+ test), `settingsModel.ts`, `SettingsPage.tsx` -- board `Reglages` sans le bloc Ambiance : thème (3 vignettes), taille (curseur 16–24), mesure (64 / 72 / 80), densité, mouvement, aperçu réel ; résumé mono dans la colonne de sections.
- [x] `ScriptView.tsx`, `InSituTextField.tsx`, `ScriptBlock.tsx`, `PlayStep.tsx`, `PlayView.tsx` -- taille, mesure et densité lues par variables.
- [x] `components/scene/shell/useSceneFocus.ts` (remplace le Focus de `useSceneBinderLayout`), `SceneShell.tsx`, `SceneViewBar.tsx`, `SceneHeader.tsx`, `SceneStatusBar.tsx`, `ScriptView.tsx` -- A− / A+ / Focus CTRL+\ (vue Script), Focus complet, ÉCHAP en dernier, blocs hors focus à 0,5 ; `generalShortcuts.ts` à jour ; Vitest du Focus et d'ÉCHAP.
- [x] Transitions des ~23 fichiers -- durées par token ; défilement `smooth` coupé en mouvement réduit.
- [x] `e2e/scene-appearance.spec.ts` -- Papier choisi dans Réglages relu après rechargement, A+ dans le Script, Focus et ÉCHAP.
- [x] `docs/design/refonte-scene/README.md` § 13 -- lignes Mode Focus et Options cochées ; `CLAUDE.md` -- fait technique Apparence.

**Lot B — couleurs en dur (même session si le temps le permet, sinon reportée)**
- [x] Les 6 feuilles CSS d'usage et de journaux, puis les ~85 composants -- littéraux → tokens (`var(--dg-…)` ou `redesign*`) ; nouvelles clés dans les deux jeux.
- [x] `frontend/src/theme/hardcodedColors.test.ts` -- garde : aucun littéral de couleur hors `tokenValues.ts` et la liste d'exceptions nommées.
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md` -- entrée « couleurs en dur » close.

**Acceptance Criteria:**
- R18: WHEN l'auteur change un réglage d'Apparence, the system shall l'appliquer à l'écran sans rechargement ni bouton, et le retrouver après rechargement et sur un autre poste du même compte.
- R18: WHILE le thème Papier est actif, the system shall afficher la scène (Script, Graphe, Jouer, Accueil, Réglages) sans surface restée Nuit, captures à l'appui.
- R18: WHERE la vue Script est affichée, the system shall porter « A− / A+ / Focus CTRL+\ » dans sa barre de vue.
- R18: WHILE Nuit est actif, the system shall rendre les écrans identiques à la référence d'avant la story (captures, seuil 0).

## Design Notes

- **`theme.ts` en variables, pas réécrit** : même forme d'objet, feuilles `var(--dg-ui-…)`, valeurs dans `nightTokens.ui` / `paperTokens.ui`. Migrer 172 consommateurs vers `redesign*` serait un gros diff sans gain : le thème suit dès que la feuille change.
- **Papier dérivé** : rôle par rôle depuis le README § 10 et le board `Main` ; une valeur absente (canvas, en-tête de carte sélectionnée, voiles, issues de test, rewrite) est choisie dans la même famille chaude puis vérifiée par le test de contraste — rien d'affirmé sans chiffre.
- **Mesure** : `max-width = mesure × largeur moyenne d'un caractère × taille`, largeur d'un caractère fixée (`READING_CHAR_EM`, `utils/appearance.ts`) pour que 72 car. à 19 px donnent exactement les 640 px d'avant (Nuit identique au pixel) ; une mesure `canvas.measureText` aurait déplacé la colonne au défaut. 64 et 80 car. en sont la proportion ; colonne Script = mesure + gouttières.
- **Focus** : un seul état par scène (`useSceneFocus`), en mémoire de session. Bloc « en focus » = celui qui contient le focus clavier, la sélection de texte, l'emplacement actif ou le dernier clic ; à défaut, la suite vide en cours (comme le board). En Graphe et Jouer, CTRL+\ garde le repli du classeur, de la fiche, l'en-tête atténué et la barre réduite ; l'atténuation des blocs n'existe qu'au Script.
- **Densité** : interligne 1,6 / 1,5 et espacement des réponses et des listes (11 / 6 px), par `data-density` lu en CSS.

## Verification

**Commands:**
- `npm --prefix frontend run typecheck`, `npm --prefix frontend run lint` -- zéro erreur
- `cd frontend && npx vitest run src/theme src/utils/appearance.test.ts src/store/appearanceStore.test.ts src/components/settings src/components/scene/shell --reporter=dot` -- vert
- `node scripts/getPythonPath.js -m pytest tests/api -k user_settings` -- vert
- `npm run test:premerge` -- vert
- `npx playwright test e2e/scene-appearance.spec.ts` (API sur 4253, Vite sur 3010, `OPENAI_API_KEY` vidée) -- vert

**Manual checks:**
- Playwright headless sur ports propres : captures Nuit avant / après (seuil 0) de Script, Graphe, Accueil ; captures Papier du Script et des Réglages › Apparence ; Focus.

**Contraintes du poste (à respecter pour toute commande) :** des modèles IA tournent en permanence sur le poste (ne rien mesurer en supposant un PC au repos, ne tuer aucun processus qui n'est pas à soi) ; jamais les ports 3000 et 4243 (ni `npm run dev`, ni `dev:stop`, ni preview) : API sur 4253, Vite sur 3010 ; toujours `OPENAI_API_KEY=` vidée pour tout serveur lancé (le worktree hérite du `.env` principal) ; aucune fenêtre de navigateur, Playwright headless seulement ; jamais deux pytest en même temps sur le poste (vérifier qu'aucun `python … pytest` ne tourne avant d'en lancer un) ; pas de suite Vitest complète sans filtre ; pas de jonction de dépendances ; commandes longues au premier plan (délai 10 min). `npm run test:premerge` est lancé par l'orchestrateur après l'implémentation, pas par l'implémenteur.

## Review Triage Log

| # | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|
| 1 | `GraphCanvas.tsx:906` cadre du cycle `orange` devenu `state.pending` (#f5a623) en Nuit | medium | patch | Littéral `orange` = #ffa500 ; corrigé par `state.cycleBorder` (#ffa500 Nuit, #9a5b06 Papier). |
| 2 | CTRL+\ pose un Focus invisible sur l'Accueil, ÉCHAP y est pris | medium | patch | `useSceneFocus` écoutait sans condition ; touches séparées dans `useSceneFocusKeys(enabled)`, `enabled = canOpenScene && !reviewShown && !compact`, test Accueil ajouté. |
| 3 | Un seul état de Focus partagé par toutes les scènes | false | rejeté | Voulu : « en mémoire de session » (plan, CLAUDE.md) ; la barre d'état affiche FOCUS dès l'ouverture, ÉCHAP en sort. |
| 4 | En revue en série, ÉCHAP quitte le Focus avant de fermer la revue | medium | patch | Écouteur du Focus enregistré avant celui de la revue ; touches du Focus coupées pendant la revue, test ajouté (ÉCHAP ferme la revue, Focus gardé). |
| 5 | Menus du canvas (lâcher, issue) non vus par `escapeBelongsElsewhere` | false | rejeté | `DropChoiceModal` et `OutcomePickerModal` portent `role="dialog" aria-modal` : `isModalOpen()` les voit. |
| 6 | A−/A+ et Focus affichés au téléphone | low | patch | `readingTools` ne testait pas `compact` ; ajouté (le téléphone est 20.18). |
| 7 | Échec d'enregistrement d'A−/A+ non montré dans la barre d'état de la scène | low | rejeté | La valeur reste sur le poste (copie locale d'abord), l'échec n'apparaît qu'aux Réglages ; cas rare, le montrer ajoute un état à `SceneStatusBar`. |
| 8 | `READING_CHAR_EM` contre la note « canvas.measureText » | low | patch | Code voulu (Nuit au pixel) ; Design Notes corrigées. |
| 9 | Spec e2e : repli 4243 et compte admin réel | false | rejeté | Même convention que toutes les specs (`playwright.config.ts` démarre l'API sur 4243 sans auth) ; restauration en `afterEach` comme `cost-governance.spec.ts`. |
| 10 | Hydratation du compte qui écrase un A+ en vol | maybe-false | defer | Course lue dans le code, non reproduite ; la régler demanderait le motif « changement local en attente » de `sceneGenerationSettingsStore`. |
| 11 | Caret de `WriteSlot` en `1em` | false | rejeté | 1em = 19 px au défaut sous le `<p>` à `--dg-reading-size` ; aucun écart. |

