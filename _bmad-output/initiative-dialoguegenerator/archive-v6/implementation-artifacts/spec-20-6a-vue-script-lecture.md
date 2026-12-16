---
title: 'Story 20.6, lot A — Vue Script : lire le chemin suivi'
type: 'feature'
created: '2026-12-04'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '91b058d4ca85d3ba56b942ebbb25c3701f6e677f'
context:
  - '{project-root}/docs/design/refonte-scene/Main.dc.html'
  - '{project-root}/docs/design/refonte-scene/Etats.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans une scène, SCRIPT est grisé : on ne lit une réplique qu'une carte à la fois dans le graphe ou le panneau, sans jamais voir un chemin de la scène se dérouler comme un scénario ni ce qui reste à écrire.

**Approach:** Activer la vue SCRIPT (board `Main`) : la colonne de lecture déroule le chemin suivi depuis l'ouverture, bloc par bloc ; le fil à droite liste le chemin et les compteurs dérivés du document en une passe. Premier de deux lots de 20.6 ; le lot B porte TAB (suite vide suivante), les flèches et CTRL+CLIC.

## Boundaries & Constraints

**Always:**
- **Chemin** (A4) : liste `[{choiceIndex, outcome?}]` dans un store d'interface par scène, copiée dans `localStorage` (clé par scène, lecture/écriture sous `try/catch`), jamais dans le document. Sans chemin gardé : réponse 01 à chaque bloc, issue RÉUSSITE pour un test. Une étape devenue invalide (réponse supprimée, issue sans test) tronque le chemin là. Un nœud sans réponses mais avec `nextNode` se suit seul. Un test au niveau du nœud (`START` du forgeron) ne change pas le chemin.
- **Bloc** : ligne de lien « RÉPONSE 01 · RÉUSSITE » (dès le 2e bloc), en-tête (point 7 px, locuteur en mono capitales, `VALIDÉ` en `ok` pour `status: accepted`, `À VALIDER` en `pend` pour `pending`, rien sinon ; titre à droite), réplique par `DialogueLineText` en Instrument Serif 19 px/1.6, didascalies à la ligne en sans italique 15 px. Réponses : en-tête « <PJ> — N RÉPONSES », lignes `28px 1fr auto`, numéro `01` et état mono en boutons « Suivre la réponse 01 », marges cliquables (suivent), **texte non cliquable** (sélectionnable ; son champ vient de 18.6), `Réponse vide` en italique si vide. Puces sous le texte en mono capitales (`textCardChips`, `−` typographique). Réponse suivie : fond `selBg`, filet gauche 2 px accent, état = issue suivie.
- **États mono** (README § 6) : `SUITE À ÉCRIRE`, `SUITE ÉCRITE`, `4 ISSUES · À ÉCRIRE`, `4 ISSUES · n ÉCRITES`, `4 ISSUES · 4 ÉCRITES`, `▲ RÉPONSE VIDE` (en `pend`, prioritaire). Cible `END` ou vide = suite à écrire. `■ FIN` n'existe pas avant 20.8.
- **Sélecteur d'issue** sous la réponse suivie qui porte un test, écrite ou non : `role="group"` « Issue du test à suivre », quatre pastilles 24 px `É. CRIT`, `ÉCHEC`, `RÉUSSITE`, `R. CRIT` (`aria-pressed`, couleurs `err`/`err`/`ok`/`rcrit`).
- **Fin du chemin** : réponse ou issue sans suite → emplacement pointillé (board) avec la ligne « SUITE DE LA RÉPONSE 01 · RÉUSSITE — À ÉCRIRE », le locuteur attendu (celui du bloc parent) et le bouton « Écrire la réplique de <locuteur>… » qui crée le nœud vide relié (un seul CTRL+Z : `runAsSingleUndoStep`, `addNode` + `connectNodes` ; issue : depuis le nœud de test, handle de l'issue), puis l'affiche dans le chemin. Le champ d'écriture du bloc arrive avec 18.5b ; le texte d'invite de la réplique vide le dit (« Réplique vide — elle s'écrit dans le graphe jusqu'à l'écriture dans le Script »). Renvoi vers une réplique déjà affichée dans le chemin : ligne mono « → <titre> » sans redérouler.
- **Fil** (aside 220 px, `aria-label="Fil de la lecture"`) : « FIL — CHEMIN SUIVI », une ligne par bloc (pastille, titre ou `À écrire`, sous-titre `RÉPONSE 01 SUR 4` / `4 RÉPONSES` / `SUITE DE LA RÉPONSE 01 · RÉUSSITE`), un clic ramène le bloc en vue ; compteurs `RÉPLIQUES`, `MOTS`, `LECTURE ≈ n MIN`, `SUITES À ÉCRIRE`, `RÉPONSES VIDES` (en `pend`) ; pied « CTRL+CLIC · OUVRIR DANS LE GRAPHE » seulement avec le lot B. Fil d'Ariane `START › 01 › RÉUSSITE › 01` dans la barre de vue. Entre 768 et 1280 px, l'aside devient un bouton « FIL ▾ » de la barre de vue qui ouvre le même contenu en popover (ÉCHAP ferme, rend le focus) ; sous 768 px, idem.
- **Compteurs** : une fonction pure en une passe sur `document.nodes` ; mots = `countWords` existant (`/[\p{L}\p{N}_]+/gu`) ; suites à écrire = comptage de `graphChoiceLabels` (une issue sans suite compte 1, une réponse sans suite compte 1) ; réponses vides = réponses sans texte. Valeurs de référence recalculées par un test sur la fixture du forgeron, jamais recopiées du README.
- **Couleur du locuteur** : 1er PNJ de la fiche `spk` (#5fb8ac), 2e `spk2` (#c895c9), tout autre locuteur `label` ; nouveaux tokens dans `tokenValues.ts`.
- **Vue** : `script` dans `AVAILABLE_SCENE_VIEWS`, onglet actif, ALT+1, « Vue Script » dans la palette et `generalShortcuts.ts`. Le graphe reste monté (document, autosave, ↶ ↷ et « Actions ▾ » par portail) mais masqué en Script ; les exports PNG/SVG, qui exigent le canvas visible, n'apparaissent qu'en Graphe.
- **États** : invité ou lecture seule → bandeau « LECTURE SEULE · MODE INVITÉ — Se connecter pour écrire » et « Connexion requise pour écrire la suite. » à la place du bouton ; chargement → « CHARGEMENT · n RÉPLIQUES » ; scène sans réplique → emplacement de la première réplique. Noms accessibles sur chaque bloc (`article` « Réplique <titre> de <locuteur> »), réponse et sélecteur.

**Never:** TAB vers la suite vide suivante, flèches, CTRL+CLIC (lot B) ; « Générer » et la consigne (20.11) ; monter `DialogueLineField` ou un champ de réponse (18.5b, 18.6) ; A−/A+/Focus (20.16) ; écrire le chemin dans le document ; appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| Ouverture sans chemin gardé | forgeron | START › 01 › RÉUSSITE › … jusqu'à un emplacement ou un renvoi | — |
| Clic sur l'état d'une autre réponse | bloc 2 | chemin tronqué après le bloc 2, suit la nouvelle réponse | — |
| Issue ÉCHEC choisie | réponse testée | bloc suivant = cible `testFailureNode` ; document inchangé | — |
| Écrire | réponse sans suite | nœud vide relié, un CTRL+Z le retire | invité : pas de bouton |
| Chemin gardé invalide | réponse 03 supprimée | chemin tronqué à l'étape invalide | `localStorage` refusé : chemin par défaut |
| Boucle | cible déjà affichée | ligne « → titre » | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/scene/shell/sceneRoute.ts:14` -- `AVAILABLE_SCENE_VIEWS` ; `SceneViewBar.tsx:24-28` -- retirer `pendingReason` de SCRIPT, accueillir fil d'Ariane et « FIL ▾ ».
- `frontend/src/components/scene/shell/SceneShell.tsx:170-212,293-302,378-388` -- ALT+1 déjà câblé ; palette ; rendu conditionnel : `GraphEditor` toujours monté (masqué en Script), `ScriptView` à côté.
- `frontend/src/components/graph/GraphEditorHeader.tsx:281`, `useGraphToolbarMenuItems.tsx` -- portail ↶ ↷ / Actions ▾ ; masquer PNG/SVG hors vue Graphe (prop `sceneView`).
- `frontend/src/store/graphStore.ts` -- `document.nodes` (lecture), `runAsSingleUndoStep`, `createEmptyNode`, `addNode`, `connectNodes` (`edgeSlice.ts:29` ; issue : source = id du nœud de test, `parseTestNodeId`/`CHOICE_FIELD_TO_HANDLE` dans `utils/testNodeSync.ts`).
- `frontend/src/utils/graphChoiceLabels.ts` (`isOpenTarget`, `choiceHasNonemptyTest`, `countOpenTestOutcomes`), `graphEdgeBuilders.ts:40` (`TEST_RESULT_EDGE_CONFIG`, ordre des issues), `sceneWordCount.ts` (`countWords`, `readingMinutes`), `textCardLayout.ts:40` (`textCardChips`).
- `frontend/src/components/shared/DialogueLineText.tsx` -- réplique en lecture ; `hooks/useSceneSheet.ts`, `utils/sceneDramatis.ts:191` (`speakerKey`) -- ordre des PNJ.
- `frontend/src/hooks/useSceneReadOnly.ts`, `components/scene/shell/useSceneBinderLayout.ts` (`tier`) -- invité, palier de largeur.
- `frontend/src/theme/tokenValues.ts`, `redesignTokens.ts` -- tokens `speaker`, `selBg`, `rcrit` s'ils manquent.
- `frontend/src/components/shared/generalShortcuts.ts` -- `alt+1`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/utils/scriptPath.ts` -- pur : résoudre le chemin (défaut, troncature, renvoi, fin), états mono, fil d'Ariane, compteurs en une passe.
- [x] `frontend/src/utils/scriptPath.test.ts` -- matrice + référence sur `tests/fixtures/unity_dialogues/inputs/` (forgeron et les autres).
- [x] `frontend/src/store/scriptPathStore.ts` -- chemin par scène + `localStorage`.
- [x] `frontend/src/components/scene/script/` -- `ScriptView`, `ScriptBlock`, `ScriptResponses`, `ScriptOutcomeSelector`, `ScriptSlot`, `ScriptThread` (+ popover replié).
- [x] `sceneRoute.ts`, `SceneViewBar.tsx`, `SceneShell.tsx`, `generalShortcuts.ts`, `GraphEditorHeader`/menu, tokens -- branchement.
- [x] Vitest composants -- suivre, issue, Écrire (un CTRL+Z), invité, renvoi, noms accessibles, fil replié.
- [x] `e2e/scene-script.spec.ts` -- scène seedée : ALT+1, suivre une réponse, issue, Écrire.
- [x] README § 13 (si une ligne bouge), `deferred-work.md` (lot B), `sprint-status.yaml`.

**Acceptance Criteria:**
- Given le Script, when on change de vue et revient, then le chemin est le même ; when on recharge, then aussi.
- Given les compteurs, then ils égalent la fonction de référence sur chaque fixture.

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | gap + blind + edge | Retour arrière supprime en silence le nœud sélectionné du graphe masqué | high | `GraphCanvas` ne fixe pas `deleteKeyCode` (défaut React Flow : Backspace, écouté sur `document`) ; `onNodesChange` → `deleteNode` | patch |
| 2 | edge | P (aperçu de scénario) reste actif en Script | medium | `GraphEditor.tsx:283`, hors `silencedWhen` | patch |
| 3 | blind + edge | Actions ▾ en Script : l'action tourne avant que le canvas soit visible (0×0) | medium | `revealCanvas()` puis `action.run()` dans le même tick | patch |
| 4 | blind + edge | Scène ouverte en `vue=script` : canvas initialisé à 0×0, mal cadré au passage en Graphe | maybe-false | à prouver par e2e (ALT+2 après ouverture en Script, nœud visible) | patch (test + correctif si rouge) |
| 5 | blind | Nœud créé en Script jamais mesuré | maybe-false | même e2e : après Écrire, ALT+2, nœud visible | patch (test) |
| 6 | blind + edge | Écrire sous une issue sans barre de test : nœud orphelin | low | repli `test-node-…` non vérifié avant `addNode` ; correction directe | patch |
| 7 | blind + edge | `writeOpening` hors étape d'annulation unique | medium | `ensureSceneStored` + `addNode` hors `runAsSingleUndoStep` | patch |
| 8 | blind + edge | « FIL ▾ » affiché pour une scène vide ; popover reste ouvert après un clic d'entrée | low | `threadSlot && !threadInline` sans `!isEmpty` ; correction directe | patch |
| 9 | blind | `aria-readonly` sur un `div` sans rôle ; pas d'`aria-controls` sur « FIL ▾ » | low | balisage ; correction directe | patch |
| 10 | blind | Deux boutons « Suivre » par réponse | false | imposé par l'intent gelé (numéro et état en boutons) | rejet |
| 11 | blind | Fil d'Ariane sans marque pour un saut `nextNode`, libellé « RÉPLIQUE » | low | rare (modèle sans « continuer ») ; changement de format | rejet |
| 12 | blind | Test des compteurs non indépendant des helpers | medium | `referenceCounters` réutilise `countOpenTestOutcomes` etc. | patch (valeurs du forgeron écrites en dur, calculées ici) |
| 13 | gap + blind | Aucun test de `silencedWhen`, du filtrage d'Actions ▾, de `narrationStyle`, de la branche `nextNode` absente | medium | aucun appel avec `canvasHidden` dans les tests | patch |
| 14 | blind | Après Écrire, aucune voie vers la réplique créée | false | CTRL+CLIC et l'ouverture dans le graphe sont le lot B ; l'invite le dit | rejet |
| 15 | blind | Chemins gardés jamais purgés ; e2e après rechargement peu exigeant | low | quelques octets par scène ; e2e : assertion du fil d'Ariane ajoutée | patch (e2e) |
| 16 | blind | `test-tiers.md` et `CLAUDE.md` non mis à jour | low | fichiers d'agent | defer |
| 17 | edge | `null` dans `choices` : index décalé | false | le document Unity ne porte pas de choix `null` (schéma) | rejet |
| 18 | edge | Clic sur la réponse déjà suivie tronque le chemin plus bas | medium | `followStep` coupe toujours | patch |
| 19 | edge | `pendingScroll` resté en attente | low | rare, sans dommage | rejet |
| 20 | edge | Élision « de Yvain » | low | regex incomplète ; correction directe | patch |
| 21 | edge | Statut autre que `accepted`/`pending` | false | seuls ces deux statuts existent (`DialogueNode.tsx:89`) | rejet |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/utils/scriptPath.test.ts src/components/scene --reporter=dot` -- vert
- `npm --prefix frontend run typecheck` et `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/scene-script.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440, 1100 et 390 px : comparé au board `Main`.
