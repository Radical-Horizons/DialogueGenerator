---
title: Story 20.10 — États transverses
type: feature
ticket: 10
created: '2026-12-11'
status: done
baseline_revision: 3b926147e84047060f65f36eaa9e2c5349332a6c
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/docs/design/refonte-scene/Etats.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La scène dit déjà la plupart de ses états (hors ligne, bandeau invité et chargement du Script, classeur vide, point de couleur par PNJ). Il en manque quelques-uns. La vue Graphe n'a ni bandeau invité ni chargement en filets. Un 409 adopté s'annonce par un long toast en haut à droite. Le budget atteint n'est dit que par une fenêtre « Budget dépassé », sans plafond, sans date ni lien. Une réponse ne dit pas quel PNJ parle ensuite. Enfin, rien ne prouve qu'une frappe faite pendant un 409 survit.

**Approach:** Combler ces écarts d'après le board `Etats` et en réutilisant l'existant (comportement 409 v1.9.3, `getBudget`, `ScriptLoading`). Les toasts de la scène se posent en bas de la surface d'écriture : c'est ce que montrent les boards `Etats` (04) et `Gestes` (02), et cela tranche la note de 18.6 lot B.

## Boundaries & Constraints

**Always:**
- **Invité :**
  - Script et Graphe portent le même bandeau `role="note"`, monté une fois par `SceneShell` au-dessus de la vue : « LECTURE SEULE · MODE INVITÉ — Se connecter pour écrire » (lien `/login`). Un document seulement non modifiable affiche « LECTURE SEULE ».
  - Aucun champ in-situ n'est monté dans une carte ni dans un bloc (déjà vrai, à garder sous test).
- **Chargement :** la vue Graphe d'une scène, comme l'attente de la liste des scènes, montre la rangée « CHARGEMENT · n RÉPLIQUES » puis des filets d'un pixel, sans spinner : le composant du Script, extrait et partagé. Hors scène, « Chargement du graphe... » ne change pas.
- **Conflit 409 :**
  - Le comportement v1.9.3 est inchangé : la révision serveur est adoptée, le document local renvoyé une fois, le dernier qui écrit l'emporte.
  - Dans une scène (cartes de texte), l'adoption s'annonce par « VERSION PLUS RÉCENTE ADOPTÉE · SAISIE RÉAPPLIQUÉE », en mono sur deux lignes, `role="status"`, dans la région de toasts de la scène.
  - Hors scène, le message actuel `REPLACED_NEWER_VERSION_INFO` reste.
- **Région de toasts de la scène :**
  - Centrée en bas de la surface d'écriture, au-dessus de la barre d'état.
  - Un toast demandé avec `placement: 'scene'` s'y affiche quand la région est montée. Sinon, il va dans le conteneur global.
  - Le toast « Réponse supprimée · Annuler » (`useChoiceGestures`) passe par cette région.
- **Budget atteint (≥ 100 %) :**
  - Le panneau de génération du graphe affiche dès son ouverture, ou sur un 429 `QUOTA_EXCEEDED` du serveur, la ligne mono « BUDGET MENSUEL ATTEINT · 100 % » (couleur « à valider »).
  - Sous cette ligne : « Plafond de 20,00 $ consommé : aucun appel avant le 1er janvier. Le changer dans les réglages du budget. » Le plafond vient de `getBudget` ; la date est le premier jour du mois suivant, heure locale. Le lien ouvre les Réglages sur l'onglet du budget.
  - « Générer » reste éteint. La fenêtre « Budget dépassé » disparaît. L'écriture à la main continue, rien d'autre n'est bloqué.
- **Deux PNJ :** dans le Script, quand la fiche compte au moins 2 PNJ, une réponse dont la suite écrite est une réplique d'un autre locuteur remplace « SUITE ÉCRITE » par « → NOM DU LOCUTEUR » (mono, capitales).
- **Fiche compacte (décision de l'auteur, 2026-12-11 : « puces du board ») :** les noms de la ligne compacte deviennent les puces des boards `Main` et `Etats` (05, 07). Chaque puce porte, dans cet ordre :
  - un rond de 18 px avec les initiales en mono 10 px, sur la couleur du locuteur reprise du Script (`speakerColor` pour les PNJ, fond relevé pour le PJ) ;
  - le nom en 12,5 px ;
  - « PNJ » ou « PJ » en mono 10 px ;
  - le tout dans une capsule de 26 px de haut, rayon 99, filet de puce.

  Le lieu et le brief suivent les puces. Une distribution vide garde « PNJ à préciser » et « PJ à préciser ».

**Never:**
- Fusion fine sur 409.
- La génération en erreur qui garde le texte reçu, ou « Générer » éteint dans l'emplacement : ce sont les critères de 20.11.
- Un budget en euros, ou un seuil inventé.
- Changer l'export Unity, ou les gardes serveur des invités.
- Supprimer une spec ou un test existant.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| 409 pendant une rafale | PUT retenu ; on tape « abc » puis « def » ; 409 (révision 9) | La relance part à la révision 9. Le PUT suivant porte « abcdef ». Le store finit propre, avec la révision serveur. |
| Deux 409 de suite | Relance refusée elle aussi | Comportement actuel : erreur, nouvelle tentative 3 s plus tard, rien de perdu |
| Toast de scène sans région | `placement: 'scene'` hors de toute scène | Conteneur global |
| Budget à 95 % | Ouverture du panneau | Pas de bloc budget (l'avertissement à 90 % ne change pas) |
| Quota ≤ 0 | Pas de plafond | Pas de bloc |
| 429 `QUOTA_EXCEEDED` | Le serveur refuse | Bloc budget, pas de toast d'erreur générique |
| Un seul PNJ | Suite écrite par un autre locuteur | « SUITE ÉCRITE » (rien ne change) |

</frozen-after-approval>

## Code Map

Racine `frontend/src/`.

- `components/scene/script/ScriptView.tsx:85-118,305-334` -- `ScriptLoading` et le bandeau : à extraire vers `components/scene/shell/SceneLoading.tsx` et `SceneReadOnlyNote.tsx`.
- `components/scene/shell/SceneShell.tsx:224,487,528,537-543,595` -- `isGuest`, `replyCount`, « Chargement de la scène… », `GenerationOptionsModal` (Réglages). Y monter le bandeau et la région de toasts au-dessus des deux vues.
- `hooks/useSceneReadOnly.ts` -- lecture seule (invité ou `canEditDocument` faux).
- `components/graph/GraphEditor.tsx:641-652` -- « Chargement du graphe... » ; en `mode="scene"`, rendre `SceneLoading`.
- `components/shared/Toast.tsx:25-32,205,247-269` -- `Toast`, `show`, `ToastContainer` (fixe en haut à droite) : ajouter `placement` et un enregistrement de région (compteur dans `toastManager`).
- `components/scene/useChoiceGestures.ts:61-62` -- toast de suppression → `placement: 'scene'`.
- `hooks/useDialogueLoader.ts:52,206-208` -- `notifySaveOutcome` : en mode cartes (`isTextCardsWorkingLayout(state.layout)`), texte du board et `placement: 'scene'`.
- `store/slices/persistenceSlice.ts:461-472,996-1005,1099` -- `putOverwritingRevisionConflict`, `savedDocument`, `hasUnsavedChanges`. **À ne pas changer** : le test doit prouver le comportement tel quel.
- `__tests__/persistenceSlice.revisionConflict.test.ts` + motif `heldPut` (`__tests__/sceneSheet.store.test.ts:201-216`).
- `components/graph/AIGenerationPanel.tsx:92,159-165,241-242,773,833-842` -- `checkBudget`, toast d'erreur générique, `ConfirmModal` budget. Remplacer par le bloc en place ; reconnaître `error.code === 'QUOTA_EXCEEDED'` (corps de `api/middleware/cost_governance.py:148-160`).
- `api/costs.ts` (`getBudget` → `{quota, amount, percentage, remaining}`), `hooks/useCostGovernance.ts:31-100`.
- `components/settings/GenerationOptionsModal.tsx:112,460-468` -- onglet `general` (budget) par défaut. Le panneau monte sa propre instance pour le lien.
- `components/scene/script/ScriptResponses.tsx`, `utils/scriptPath.ts:94-103` (`choiceState`), `scriptModel.ts:14` (`speakerKey`, `speakerColor`) -- libellé « → NOM ».
- Tests existants : `ScriptView.test.tsx:289,331`, `SceneShell.test.tsx`, `SceneStatusBar.test.tsx:400`, `TextCardNode.test.tsx:663`, `AIGenerationPanel*.test.tsx`, `useDialogueLoader.autosaveRetry.test.ts`.
- e2e : `helpers.ts:76` `seedDocumentWithRetry`, `:67` `gotoSceneGraphAndWaitForDocument`, `scene-script.spec.ts` (écrire dans un bloc).

## Tasks & Acceptance

**Execution:**
- [x] `components/scene/shell/SceneLoading.tsx`, `SceneReadOnlyNote.tsx` (+ tests) -- extraits de `ScriptView`, montés par `SceneShell` (bandeau) et `GraphEditor` en scène (chargement).
- [x] `components/shared/Toast.tsx` (+ test), `components/scene/shell/SceneToastRegion.tsx`, `SceneShell.tsx` -- placement `scene` et sa région ; le conteneur global le prend quand aucune région n'est montée.
- [x] `hooks/useDialogueLoader.ts`, `components/scene/useChoiceGestures.ts` (+ tests) -- annonce 409 de la scène ; toast de suppression dans la région.
- [x] `__tests__/persistenceSlice.revisionConflict.test.ts` -- cas « 409 pendant une rafale » de la matrice.
- [x] `components/graph/AIGenerationPanel.tsx`, `components/graph/BudgetReachedNotice.tsx` (+ tests) -- bloc budget à l'ouverture et sur 429, lien vers les Réglages, fenêtre retirée.
- [x] `components/scene/script/ScriptResponses.tsx` (+ test) -- « → NOM » avec deux PNJ.
- [x] `components/scene/SceneSheetBar.tsx` (+ test) -- puces de la distribution dans la ligne compacte (`SceneSheetBar.tsx:198-201`, puces de la vue dépliée :352-372 à réutiliser).
- [x] `e2e/scene-states.spec.ts` (nouveau, local, sans LLM) -- on tape dans un bloc du Script. Un PUT concurrent fait monter la révision, on continue de taper, on attend « ENREGISTRÉ ». Le GET relit le texte tapé ; l'annonce 409 est visible.
- [x] `deferred-work.md` (note sur la place des toasts tranchée), README § 13 si une ligne bouge, `sprint-status.yaml`.

**Acceptance Criteria:**
- Given une session invitée, when on passe du Script au Graphe, then le bandeau reste en place et aucune carte ni aucun bloc ne monte de champ.
- Given un 409 en pleine frappe dans un bloc du Script, when l'enregistrement aboutit, then le GET rend exactement le texte tapé et l'annonce du board s'affiche en bas de la surface d'écriture.
- Given un budget à 100 %, when on ouvre le panneau de génération, then il affiche plafond, date et lien, « Générer » est éteint, et le texte de la carte reste modifiable.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | Un 429 `QUOTA_EXCEEDED` sur une requête trop chère (dépensé + estimation ≥ plafond, réel < 100 %) affiche « BUDGET MENSUEL ATTEINT · 100 % » et éteint Générer | medium | `graph_generation.py:130-140` et le middleware refusent sur `amount + estimated_cost`. `AIGenerationPanel` force `max(percentage, 100)` dès que quota > 0. Le titre de l'Intent pose « ≥ 100 % » et « Never » interdit un seuil inventé. | patch |
| 2 | blind, edge | Annonce 409 de la scène choisie sur le layout seul : sans région montée, deux lignes mono collées dans le conteneur global | low | `notifySaveOutcome` teste `isTextCardsWorkingLayout` ; `ToastComponent` ignore `mono` et `\n`. Correction directe : tester aussi la région. | patch |
| 3 | blind, edge | Ligne compacte : puces `flex: none` sans ellipse, 3 PNJ ou plus écrasent titre, lieu et brief | medium | `SceneSheetBar.tsx` : groupe et puces `flex: 'none'` dans un résumé `nowrap`. | patch |
| 4 | blind | Troisième PNJ : `speakerColor` rend le gris d'étiquette, la puce met le texte canvas dessus ; clé `npc.name` en double possible | low | `scriptModel.ts:22-27`. Correction directe. | patch |
| 5 | edge | `choiceNextSpeaker` : `.trim()` sur un `speaker` non textuel (donnée brute) | low | `readNodes` ne valide que `id` ; `ScriptBlock` garde `typeof`. Correction directe. | patch |
| 6 | edge | Bloc sans locuteur : toute suite écrite par un PNJ affiche « → NOM » | low | Vrai, mais c'est bien un changement de locuteur ; information juste. | rejeté |
| 7 | blind, edge | Date de reprise sur l'horloge du client, mois serveur sur celle du VPS | low | Écart de quelques heures à la bascule ; corriger demande un champ d'API. | rejeté |
| 8 | blind | Le texte 409 du board masque l'écrasement des modifications de l'autre onglet | false | Libellé imposé par l'Intent (board `Etats` 04) ; le comportement v1.9.3 n'a pas changé. | rejeté |
| 9 | blind | Toasts de scène annoncés de façon peu fiable (`role=status` monté avec son texte), compteur de doublons non affiché | low | Même motif que le conteneur global existant. | rejeté |
| 10 | blind | Autres voies de génération (page Générer, lot, régénération) gardent le toast générique sur budget atteint | medium | `useGenerationHandlers.ts:155` ; hors du panneau du graphe que vise l'Intent, préexistant. | defer |
| 11 | blind | Critères sans e2e (bandeau invité en Graphe, bloc budget, texte modifiable au budget atteint) | low | Couverts en Vitest ; e2e de bout en bout du 409 seul. | rejeté |
| 12 | blind, verif | `choiceNextSpeaker` sans tests unitaires de ses exclusions | low | Aucune occurrence dans les tests ; ajout direct avec le patch 5. | patch |
| 13 | blind | README § 13, chemin faux dans le Code Map, fait manquant dans CLAUDE.md | low | Code Map = spec (rejet) ; CLAUDE.md = fichier de contexte agent. | defer (CLAUDE.md), rejeté (reste) |
| 14 | blind | Petits points : `testId="scene-empty-state"` sur un chargement, « Lecture seule » redondant dans la fiche, branche de `useToast`, espacements hors échelle | low | Cosmétiques ; l'id garde les tests existants. | rejeté |
| 15 | verif | Toast de suppression : rien ne vérifie qu'il atterrit dans `scene-toast-region` | gap | Préverifié : tests et e2e matchent dans les deux conteneurs. | patch |
| 16 | verif | `SceneShell` → `sceneReplyCount` de `GraphEditor` non testé | gap | Préverifié : le stub ignore la prop. | patch |
| 17 | verif | Fermer les réglages ne relit pas le budget sous test | gap | Préverifié : le mock de la fenêtre n'appelle jamais `onClose`. | patch |
| 18 | verif | Toasts de repli (budget illisible) non testés | gap | Préverifié, disposition `defer`. | defer |
| 19 | verif | Deux specs e2e attendent encore « Chargement du graphe » sur une URL de scène | low | Attente morte mais inoffensive (elles attendent ensuite un nœud). | rejeté |

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npx playwright test e2e/scene-states.spec.ts e2e/scene-script.spec.ts e2e/scene-graph.spec.ts --workers=1` (`OPENAI_API_KEY` vidée) -- verts
- `npm run test:premerge` -- vert

**Manual checks:**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : bandeau invité en Graphe, chargement en filets, annonce 409, bloc budget, toast de suppression en bas. Captures comparées au board `Etats`.

## Critères de l'épic (epics v6, epic-20.md)

**En tant qu'** auteur, **je veux** que l'app me dise toujours ce qui se passe. (NFR-R3, board `Etats`)

- **Given** une session invitée, **Then** le Script et le Graphe sont en lecture avec le bandeau du board `Etats`,
  « LECTURE SEULE · MODE INVITÉ — Se connecter pour écrire », « LECTURE SEULE » en barre d'état et « Connexion requise
  pour écrire la suite » à la place de l'emplacement ; aucun champ n'est monté (règle `guest_first_auth.md`).
- **Given** une coupure réseau, **Then** la barre d'état dit « HORS LIGNE — MODIFICATIONS GARDÉES ».
- **Given** un 409 reçu **pendant** une rafale de frappe dans un champ in-situ, **Then** le texte persisté après la
  relance unique est le texte tapé (test de store qui prolonge `persistenceSlice.revisionConflict.test.ts`, en CI ;
  e2e local avec un PUT concurrent, relecture par `GET`).
- **Given** un 409 à l'enregistrement, **Then** le comportement existant (v1.9.3) s'applique : la révision serveur est
  adoptée et le document local renvoyé une fois (le dernier qui écrit l'emporte, pas de fusion fine) ; le toast
  « VERSION PLUS RÉCENTE ADOPTÉE · SAISIE RÉAPPLIQUÉE » dit que la frappe locale a été renvoyée sur la nouvelle
  révision ; rien de ce qui est tapé n'est perdu (test e2e). Une vraie fusion serait une story à part, hors epic.
- **Given** un budget atteint, **Then** la barre ou le panneau en place affiche le plafond, la date de réarmement et le
  lien « réglages du budget » ; l'écriture à la main continue. (La génération en erreur et le bouton Générer éteint
  sont des critères de 20.11.)
- **Given** une scène en chargement, un classeur vide, une scène à deux PNJ, **Then** chacun s'affiche comme sur le
  board `Etats` (filets sans spinner ; un seul bouton « Nouvelle scène » ; un point de couleur par locuteur et la
  réponse qui dit qui parle ensuite).
