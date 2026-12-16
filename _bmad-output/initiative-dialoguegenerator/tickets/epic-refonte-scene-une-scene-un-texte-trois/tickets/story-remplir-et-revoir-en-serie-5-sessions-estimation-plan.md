---
title: 'Story 20.12 lot C — revue en série des répliques du lot (J/K/G/R, TAB, correction au clic), e2e sur client factice, README § 13'
type: feature
ticket: 12
created: '2026-12-16'
status: in-review
baseline_revision: 3592e09f3ab6416dcfa27374bd5b954eab226e50
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
- docs/design/refonte-scene/Lot.dc.html
- docs/design/refonte-scene/README.md
- .claude/rules/graph_editor.md
- _bmad-output/test-artifacts/test-design-epic-20.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R20 (parent R141)

**Problem:** Un lot pose des dizaines de répliques À VALIDER (105 sur le forgeron) ; l'auteur ne peut les valider qu'une à une, en les cherchant dans le Script ou le graphe.

**Approach:** Revue en série du board `Lot` (état « INTERROMPU + REVUE ») : un mode de la scène qui remplace la vue par la réplique courante du lot (contexte du parent, réplique et réponses corrigeables au clic) et le Fil par la file des répliques du lot ; J / K parcourent, G garde, R rejette, TAB va à la suivante À VALIDER ; entrées depuis le tiroir, le Fil, la barre d'état et la palette. E2E du lot entier sur client factice ; README § 13 coché.

## Boundaries & Constraints

**Always:**
- File de revue = les emplacements du job dans l'ordre du lot dont le résultat `ok` a son nœud dans le document ouvert, plus ceux rejetés pendant cette revue ; état par nœud : `pending` = À VALIDER, `accepted` = GARDÉE, rejetée = REJETÉE (mémoire de session ; au rechargement la ligne disparaît, son résultat est déjà acquitté). Pendant un lot en cours, les arrivées rejoignent la file.
- Garder = `writeSlotStore.keepOption` (validation + `option-kept`). Rejeter = la réplique entière part (options comprises) par `rejectNode` : l'emplacement redevient une suite à écrire. Après G ou R, la courante passe à la suivante À VALIDER (en boucle) ; plus aucune : écran « REVUE TERMINÉE » avec les comptes.
- Touches hors champ de texte, sans CTRL/ALT/MÉTA : J suivante, K précédente, G garder, R rejeter, TAB suivante À VALIDER, MAJ+TAB précédente À VALIDER ; ÉCHAP (hors champ) ou « Revenir au script » ferment la revue sur la vue Script. Boutons « Garder G », « Rejeter R », « ‹ K », « J › » ; clic sur une ligne de la file = courante.
- Correction au clic : réplique (`DialogueLineField`) et texte des réponses (`DialogueChoiceField`) s'écrivent sur place comme dans le Script (sauvegarde au fil de la saisie, undo du store) ; mention « Clic dans le texte pour corriger ».
- Contexte de la courante : fin de la réplique parente, locuteur et texte de la réponse suivie, test et issue s'il y en a, chemin « TITRE › RÉPONSE 02 · ISSUE », position « 03 / 12 », barre gardées / rejetées, heure d'arrivée (« GÉNÉRÉE PAR LE LOT À 11:24 », `finished_at`).
- Entrées : tiroir (lot interrompu ou terminé avec des À VALIDER : « Revoir en série › »), Fil du Script (lot avec des À VALIDER : « n répliques à valider — revoir en série › »), barre d'état (lot terminé avec des À VALIDER : « REVOIR »), palette. Ouvrir la revue ferme le tiroir ; CTRL+MAJ+↵ en revue ouvre le tiroir et ferme la revue (board).
- TAB dans le Script (décision de l'auteur, 2026-12-16 : le board) : tant qu'une réplique du lot est À VALIDER, TAB hors champ va à la suivante À VALIDER dans l'ordre du lot (le Script suit son chemin, `shortestScriptPaths`), MAJ+TAB à la précédente ; sans réplique à valider, TAB reprend « suite vide suivante ». L'aide du Fil dit « TAB · À VALIDER SUIVANTE » dans ce cas. Consigne de l'auteur : toujours l'option la plus ambitieuse, jamais une version réduite.
- Invité, lecture seule, téléphone (`compact`) : pas de revue (pas d'entrée).
- Heure dans les libellés d'interruption : « Interrompu par l'auteur à 11:24. », « Interrompu par un redémarrage du serveur à 11:24. » ; le serveur pose `stopped_at` sur le job (annulation, redémarrage, fin, erreur), effacé à la reprise.
- Libellés réunis dans `LOT_LABELS` (termes techniques usuels, consigne de l'auteur) ; board `Lot` et README alignés. Changés par rapport au board : « FILE DE REVUE — n » → « RÉPLIQUES DU LOT — n » ; « J / K · PASSER » → « J / K · SUIVANTE / PRÉCÉDENTE » ; « REJETÉE — L'EMPLACEMENT REDEVIENT À ÉCRIRE » → « REJETÉE — SUITE À ÉCRIRE » ; « TOUT EST REVU » → « REVUE TERMINÉE » ; « Les répliques du lot sont revues. Celles gardées font partie de la scène ; les emplacements rejetés redeviennent des suites à écrire. » → « Les répliques gardées sont dans la scène ; les rejetées redeviennent des suites à écrire. ». Gardés : « REVUE EN SÉRIE », « Revoir en série › », « Garder », « Rejeter », « Revenir au script », « Clic dans le texte pour corriger », « À VALIDER », « GARDÉE ».

**Never:**
- Réécrire CTRL+K (story 20.13, pas livrée) : aucun bouton ni raccourci dans la revue ; note posée sur 20.13 pour l'y ajouter.
- Changer le Garder / Rejeter des options sur place (20.11 lot C), la barre de sélection multiple, `BatchGenerateFromNodesModal`, les routes du lot hors `stopped_at`.
- Persister l'état « rejetée » ; écrire le document côté serveur ; appel LLM réel en test.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R20 | Ouvrir la revue | lot terminé, 3 répliques posées À VALIDER | file de 3, courante = 1re À VALIDER, « 01 / 03 » | aucune posée : pas d'entrée |
| R20 | Garder | G sur la courante | nœud `accepted`, ligne GARDÉE, courante = suivante À VALIDER | échec de validation : reste À VALIDER, message |
| R20 | Rejeter | R | nœud retiré, réponse du parent rouverte (suite à écrire), ligne REJETÉE | échec : rien retiré, message |
| R20 | Parcourir | J / K / TAB / MAJ+TAB / clic file | J, K bornés ; TAB saute aux À VALIDER | aucune À VALIDER : TAB sans effet |
| R20 | Correction | clic dans la réplique, frappe | texte écrit dans le store, J/K/G/R inertes dans le champ | — |
| R20 | Lot en cours | arrivée pendant la revue | ajoutée en fin de file, courante inchangée | — |
| R20 | Interruption | lot annulé à 11:24 | « Interrompu par l'auteur à 11:24. » | `stopped_at` absent : sans heure |
| R20 | TAB au Script | lot avec 2 À VALIDER, aucun champ ouvert | TAB va à la 1re puis la 2e (bloc amené en vue), MAJ+TAB revient ; plus d'À VALIDER : suite vide suivante | — |
| R20 | Invité / téléphone | — | aucune entrée vers la revue | — |

</frozen-after-approval>

## Code Map

- `frontend/src/store/sceneLotStore.ts` -- ajouter `reviewOpen`, `reviewCurrent` (clé d'emplacement), `reviewRejected` (Set de clés) et `openReview` / `closeReview` / `setReviewCurrent` / `markReviewRejected` ; `reset` et `resumeForDialogue` (autre dialogue) les vident.
- `frontend/src/components/scene/lot/sceneLotModel.ts` -- `LOT_LABELS` (libellés de la revue, heure d'interruption), fonction pure `lotReviewQueue(job, nodesById, rejected)` → lignes `{slot, nodeId, status}` et `nextPending(queue, from, dir)`.
- `frontend/src/store/writeSlotStore.ts:1609` (`keepOption`), `:1636` (`rejectOption`) -- garder tel quel ; ajouter `rejectReply(nodeId)` (abandonne variante et options puis `rejectNode`) pour Rejeter de la revue.
- `frontend/src/components/scene/DialogueLineField.tsx`, `DialogueChoiceField.tsx` -- champs réutilisés (variante `script`).
- `frontend/src/components/scene/script/scriptKeyboard.ts` (`isControlFocused`, `isModalOpen`) -- garde des touches.
- `frontend/src/components/scene/shell/SceneShell.tsx:606-653` (zone de vue : graphe masqué, `ScriptView`, `PlayView`), palette `:457-497`, raccourcis `:266-316` -- monter `SceneLotReview` à la place de la vue quand `reviewOpen` (graphe masqué mais monté).
- `frontend/src/components/scene/lot/SceneLotDrawer.tsx:620-635` (interruption), `ThreadLotEntry.tsx`, `SceneLotStatus.tsx` -- entrées et heure.
- `frontend/src/utils/scriptPath.ts` (`pad2`, `SCRIPT_OUTCOME_LABELS`, `scriptTitleFallback`), `components/shared/DialogueLineText` -- lecture du contexte.
- `api/services/in_memory_batch_job_manager.py` (`_load` :107, `cancel_job` :167, `complete` :243, `prepare_resume` :222) -- `stopped_at` ; `api/schemas/scene_lot.py:176`, `api/routers/scene_lots.py:276-300` -- l'exposer.
- `e2e/helpers/writeSlotJob.ts` (`singleNodeResult`), `e2e/helpers.ts` (`seedDocumentWithRetry`, `gotoSceneGraphAndWaitForDocument`) -- client factice du lot à écrire dans `e2e/helpers/sceneLot.ts`.
- `docs/design/refonte-scene/README.md` § 8 (raccourcis de la revue) et § 13 (lignes 20.12), `Lot.dc.html` (libellés).

## Tasks & Acceptance

**Execution:**
- [x] `api/services/in_memory_batch_job_manager.py`, `api/schemas/scene_lot.py`, `api/routers/scene_lots.py`, `tests/api/test_scene_lots.py` -- `stopped_at` posé, exposé, effacé à la reprise.
- [x] `sceneLotModel.ts` (+ tests) -- file de revue, suivante À VALIDER, libellés, heure d'interruption.
- [x] `sceneLotStore.ts`, `writeSlotStore.ts` (+ tests) -- état de la revue, `rejectReply`.
- [x] `frontend/src/components/scene/lot/SceneLotReview.tsx` (nouveau, + `SceneLotReview.test.tsx`) -- réplique courante, file, touches, boutons, fin de revue.
- [x] `SceneShell.tsx`, `SceneLotDrawer.tsx`, `ThreadLotEntry.tsx`, `SceneLotStatus.tsx` (+ tests existants étendus) -- montage, entrées, heure, invité/téléphone.
- [x] `ScriptView.tsx` (+ `ScriptView.test.tsx`), `ScriptThread.tsx` -- TAB / MAJ+TAB vers les À VALIDER du lot, aide du Fil.
- [x] `e2e/helpers/sceneLot.ts`, `e2e/scene-lot.spec.ts` -- tiroir, lancement, arrivées posées À VALIDER, revue (J, G, R, TAB, correction au clic), relu par GET.
- [x] `README.md` § 8 et § 13, `Lot.dc.html`, `CLAUDE.md` (fait « Tiroir Lot »), `deferred-work.md` (retirer le lot C) ; note sur 20.13.

**Acceptance Criteria:**
- R20: WHEN the author opens the review after a lot, the system shall show the lot's placed replies in lot order with their state, the first À VALIDER being current.
- R20: WHEN the author presses G or R outside a text field, the system shall keep or reject the current reply and move to the next À VALIDER.
- R20: WHILE a text field of the review is open, the system shall ignore J, K, G, R and TAB as review keys.

## Implementation Notes

- **Serveur** : `stopped_at` (ISO UTC) posé par `_load` (actif → interrompu), `cancel_job`, `complete` (seulement s'il manque : l'heure d'une annulation survit à l'appel en vol qui finit ensuite) et `abandon` ; remis à `None` à l'enregistrement et par `prepare_resume`. Exposé par `SceneLotJobResponse.stopped_at`. Tests : annulation (heure gardée après la fin de l'appel), redémarrage puis reprise (effacée), fin.
- **Modèle** : `lotReviewQueue`, `nextPending`, `nodeStatusMap`, `clockOf`, `interruptionReason` (`sceneLotModel.ts`) ; `byHand`/`byRestart` deviennent des fonctions de l'heure. Libellés de la revue dans `LOT_LABELS` (`reviewDoneHeader` pour « REVUE TERMINÉE », `doneHeader` reste « LOT TERMINÉ »).
- **Store** : `reviewOpen`, `reviewCurrent`, `reviewRejected` + `openReview` (ferme le tiroir, refusé en lecture seule ou sans lot), `closeReview`, `setReviewCurrent`, `markReviewRejected` ; `openDrawer` ferme la revue (d'où CTRL+MAJ+↵) ; `reset`, `abandon` et `resumeForDialogue` (autre dialogue) vident. `writeSlotStore.rejectReply(nodeId)` → `rejectNode`, puis variante et options oubliées si le nœud est parti ; vrai/faux.
- **Composant** : `SceneLotReview` (bandeau du lot, en-tête position · barre gardées/rejetées · chemin, contexte parent + réponse suivie + puces + issue, réplique et réponses sur place via `DialogueLineField` / `DialogueChoiceField` variante script, ligne rejetée relue depuis la réponse du lot à 45 %, file de 220 px, pied Garder G / Rejeter R / ‹ K / J ›). G vérifie que le nœud n'est plus `pending` après `keepOption` (qui avale ses erreurs) : sinon message et rien ne bouge.
- **SceneShell** : revue montée à la place de Script / Jouer et du volet graphe (affiché `none`, `sceneView='script'`), seulement si `lotDrawerAllowed` ; `switchView` la ferme ; ÉCHAP / « Revenir au script » → `closeReview` + `selectView('script')` ; changement de scène et perte du droit la ferment ; commande de palette « Revoir en série » s'il reste des À VALIDER.
- **Entrées** : tiroir (`lot-review`, interrompu ou terminé), Fil (`script-thread-lot-review`, tout lot avec À VALIDER), barre d'état (`scene-lot-status-review`, lot terminé).
- **Script** : TAB / MAJ+TAB hors champ vers les À VALIDER du lot dans son ordre (atteignables par `shortestScriptPaths`, en boucle), sinon suite vide suivante ; la palette « Suite vide suivante » garde `jumpToSlot`. Aide du Fil : `tabHint`.
- **E2E** : `e2e/helpers/sceneLot.ts` (routes `scene-lots` simulées : aperçu, lancement en cours, premier suivi = 1 résultat, suivant = terminé, accusé `applied`), `e2e/scene-lot.spec.ts` (tiroir → lancement → 3 À VALIDER → « Revoir en série › » → J, K, TAB, MAJ+TAB, correction au clic, G, R, G → « REVUE TERMINÉE » → ÉCHAP → document relu par GET).
- **Docs** : README § 8 (ligne Revue en série) et § 13 (deux lignes 20.12 avec la spec), `Lot.dc.html` (libellés, heure d'arrêt, rendu vérifié en headless sans erreur console), `CLAUDE.md` (fait « Revue en série »), `deferred-work.md` (lot C retiré), note sur 20.13 (Réécrire CTRL+K de la revue) via `tickets.py note`.
- **Écart au board assumé** : « Réécrire CTRL+K » reste dessiné sur le board `Lot` mais n'est pas implémenté (frozen intent : 20.13).

## Plan Change Log

## Review Triage Log

Passe 1 (lentille `quick`) — 0 high, 4 medium, 2 low, 1 false.

| # | Constat | Verdict | Route | Preuve / action |
|---|---|---|---|---|
| 1 | « Aller à » (révélation du graphe, CTRL+CLIC, G de Jouer) pendant la revue : `selectView` change la vue sans fermer la revue, rien ne se voit, puis la fermeture force le Script | medium | patch | `SceneShell.tsx:231-251` : seule `switchView` ferme la revue. Correctif : `selectView` ferme la revue ; la fermeture ne réécrase pas une vue choisie entre-temps |
| 2 | Seules des répliques À VALIDER jamais atteintes : TAB du Script ne fait rien, aide « À VALIDER SUIVANTE » | medium | patch | `ScriptView.tsx:158-184` : `tabJump` teste `pendingLotNodes.length`, `jumpToPending` filtre les atteignables et rend `false`. Correctif : liste calculée sur les atteignables |
| 3 | TAB repart de la première À VALIDER après une validation faite ailleurs | low | patch | curseur = id de nœud, `indexOf` = -1 une fois le nœud gardé. Correctif direct : curseur = rang dans l'ordre du lot |
| 4 | Réponse suivie retrouvée par l'index quand `choice_key` ne la trouve plus | medium | patch | `SceneLotReview.tsx:630` ; règle « jamais par l'index » (lot B, #1). Correctif : réponse dite absente |
| 5 | TAB n'aille pas à la suivante quand un bouton de la revue a le focus | false | rejeté | Même règle que le Script (README § 8 : TAB n'appartient à la vue que sans contrôle focalisé) ; sinon un clavier ne pourrait plus atteindre les boutons de la revue (piège de focus) |
| 6 | Heure d'arrêt par redémarrage = heure de relance | medium | patch | `_load` pose `_stopped_now()` au démarrage ; le libellé affirme l'heure de l'arrêt. Correctif : dernier `finished_at` des résultats |
| 7 | Une arrivée de reprise (emplacement d'abord en erreur) s'insère au milieu de la file, pas en fin | low | rejeté | File dans l'ordre du lot (règle Always) ; cas rare (erreur puis reprise) ; la courante est suivie par sa clé et ne bouge pas |

## Design Notes

**Revue = mode de la scène, pas une vue.** L'adresse garde `vue=script|graphe` ; la revue se pose par-dessus la zone de vue (graphe toujours monté), sans entrée d'historique, comme le tiroir. Sa fermeture mène au Script (« Revenir au script »).

**File dérivée, jamais stockée.** `lotReviewQueue` relit job + nœuds à chaque rendu : un nœud gardé ailleurs (Script, carte) passe GARDÉE ici sans synchronisation ; seule la marque « rejetée » vit dans le store, faute de nœud.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_scene_lots.py -q` -- expected: vert
- `cd frontend && npx vitest run src/components/scene/lot src/store/sceneLotStore.test.ts src/components/scene/shell/SceneShell.test.tsx src/components/scene/shell/SceneStatusBar.test.tsx --reporter=dot` -- expected: vert
- `npx playwright test e2e/scene-lot.spec.ts` -- expected: vert
- `npm --prefix frontend run typecheck`, `npm --prefix frontend run lint`, `npm run test:premerge` -- expected: zéro erreur, vert

**Manual checks:**
- Captures headless (client factice) : revue ouverte sur des répliques posées par un lot, garder, rejeter, revue terminée.

## Prior builds

### Lot B — tiroir Lot (PR #194)


#### Intent

**Traces:** R20 (parent R141)

**Problem:** Le lot serveur par emplacement (lot A, PR #193) n'a ni client ni interface : l'auteur ne peut ni voir ce qu'un lot écrirait et coûterait, ni le lancer, ni le suivre, ni retrouver ses répliques après avoir fermé l'app.

**Approach:** Tiroir Lot du board `Lot` (états réglage, en cours, interrompu, terminé) sur les routes `…/graph/scene-lots` ; un store de lot qui suit le job, pose chaque résultat `ok` au fil de l'eau par `applyGenerateNodeResponse` (À VALIDER), de façon idempotente, et se reprend au chargement de la scène ; entrées « Générer en lot › », « n SUITES À ÉCRIRE », CTRL+MAJ+↵ ; LOT dans la barre d'état ; emplacements du lot marqués dans le Script.

#### Boundaries & Constraints

**Always:**
- Tiroir temporaire de 380 px, même famille que Contexte (`useModalDrawer`, ÉCHAP ferme, un seul tiroir ou popover de barre d'état ouvert) ; libellés, ordre et états du board `Lot` (la maquette prime ; un écart manifestement meilleur se signale). Libellés revus par l'auteur après approbation (2026-12-16) : termes techniques usuels plutôt que formules imagées ; liste dans `sceneLotModel.ts`.
- Réglage : quatre portées (« Réponse sélectionnée », « Réplique sélectionnée », « Niveau 1 », « Scène entière ») avec, pour chacune, retenus « / brut » lus dans `scopes` de l'aperçu ; « Exclure les réponses vides » et « Exclure les répliques jamais atteintes », cochés par défaut, chacun avec son retrait seul (`removed_empty`, `removed_unreached`) ; « Profondeur maximale 0/1/2 » (coupée par défaut, active pour niveau et scène) avec `removed_depth` ; bloc « ESTIMATION » : suites, répliques parentes, tokens (`prompt_tokens + completion_tokens`, détail n × par suite), coût en **euros**, modèle ; bouton « Générer n suites » et CTRL+↵ ; portée vide : « Aucune suite à générer pour cette portée et ces filtres. ». Interrupteur « AFFICHER DANS LE SCRIPT ».
- Ancre des portées réponse et réplique : en Script, la réponse au bout de la lecture courante (emplacement de fin) ; en Graphe, la carte sélectionnée et sa première réponse ouverte. Sans ancre, ces deux portées sont grisées.
- Aucun appel LLM avant le clic « Générer n suites » / CTRL+↵ ; l'aperçu (sans appel LLM) se recalcule à chaque réglage ; le lancement envoie les `slot_keys` de l'aperçu affiché et une requête par parent construite comme `useBatchGenerateFromNodes.buildParentSpec` (fiche de scène, `currentGraphGenerationSettings`, modèle courant). 429 : raison affichée dans le tiroir (`BudgetReachedNotice` si budget atteint), rien lancé ; 409 `SCENE_LOT_EXISTS` : le tiroir adopte le lot existant ; 422 : message, aperçu relu.
- En cours / interrompu / terminé : « n / N suites générées », ligne d'état (en cours : réplique › réponse · issue ; interrompu : à la main ou redémarrage du serveur, « La reprise ne refait que les k restantes »), liste « RÉPLIQUES PARENTES — n » avec générées / total, À VALIDER, TOKENS, COÛT dépensé « SUR » estimé, en **euros**, RESTE ; « Interrompre » (cancel), « Reprendre : k suites restantes » + CTRL+↵ (`resume_job_id`), « Abandonner le lot » (abandon, terminal). Le lien « Revoir en série › » n'apparaît pas (lot C).
- Monnaie : tout montant du tiroir et de la barre LOT est en euros, dépense engagée comprise ; la conversion est faite par le serveur avec le taux unique d'`estimate-cost`, jamais par le front. README § 6 corrigé en ce sens.
- Application : chaque résultat `ok` est posé une seule fois, À VALIDER, en une étape d'undo, avec provenance et option comme une arrivée d'emplacement (Garder envoie `option-kept`) ; un nœud dont l'id existe déjà ou un emplacement fermé depuis (réponse écrite, reliée, retirée ou devenue fin voulue) n'est pas reposé et n'efface rien. Les résultats n'arrivent que dans le dialogue du lot, ouvert ; sinon ils attendent dans le job jusqu'à la réouverture.
- Reprise : à l'ouverture d'une scène, `GET …/scene-lots?dialogue_id=` rend le lot ; ses résultats `ok` non posés sont posés, et son suivi reprend s'il tourne. On continue d'écrire pendant le lot.
- Barre d'état : au repos « n SUITES À ÉCRIRE · CTRL+MAJ+↵ » ouvre le tiroir ; avec un lot, « LOT · n / N » (interrompu : « LOT INTERROMPU — n / N », terminé : « LOT TERMINÉ — N / N ») et « k RESTANTES » ou « k À VALIDER », plus INTERROMPRE / REPRENDRE. Le Fil du Script porte « Générer en lot › · CTRL+MAJ+↵ » ; le classeur, sur la scène ouverte, « LOT · n / N ».
- Script : avec le marquage actif, chaque réponse touchée dit son état de lot dans son méta (« DANS LE LOT », « EN COURS », compte des issues À VALIDER), et l'emplacement de fin dans le lot est marqué.
- Invité, téléphone (`compact`) et lecture seule : ni tiroir ni CTRL+MAJ+↵ ; la barre d'état montre seulement l'avancement d'un lot existant.
- Libellé du board `Lot` corrigé : le retrait « jamais atteintes » affiché est le calcul du serveur (84 sur le forgeron), jamais un chiffre recopié.

**Never:**
- Revue en série (J/K/G/R, file de revue, « Revoir en série › », TAB · À VALIDER SUIVANTE, correction au clic, Réécrire CTRL+K), e2e du lot, README § 13 : lot C.
- Retirer ou changer `BatchOperationsMenu`, `BatchGenerateFromNodesModal`, `batch-generate-from-nodes/jobs`.
- Seuil en euros ; écriture du document par le serveur ; changement des contrats `generate-node` et `estimate-cost`.
- Taux de change dans le front ; nouvelle copie de la constante `0.92` côté serveur.
- Aucun appel LLM réel en test.

#### I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R20 | Ouvrir le tiroir | forgeron, CTRL+MAJ+↵ | portée scène, deux filtres cochés ; comptes, retraits, tokens et coût en euros lus de l'aperçu (105 retenus sur 209, recalculés par le serveur) ; zéro appel de génération (espion) | aperçu en échec : message, bouton désactivé |
| R20 | Lancer | clic « Générer 105 suites » | `POST /scene-lots` avec les clés de l'aperçu et une requête par parent ; tiroir et barre passent « LOT · 0 / 105 » | 429 : raison, rien lancé ; 409 : lot existant adopté |
| R20 | Arrivée | résultat `ok` d'une issue | nœud posé À VALIDER sous la bonne issue, une étape d'undo, option et provenance « généré » | — |
| R20 | Idempotence | même résultat relu (poll ou rechargement) ; ou emplacement écrit à la main entre-temps | rien de reposé, rien d'effacé | — |
| R20 | Rechargement | lot `running` avec 3 `ok` déjà posés, 2 non posés | les 2 posés, suivi repris | lot inconnu : rien |
| R20 | Interrompre / Reprendre | lot en cours, puis CTRL+↵ dans le tiroir | `cancel`, état « LOT INTERROMPU — n / N » ; reprise par `resume_job_id`, seuls les restants | — |
| R20 | Abandonner | lot interrompu | `abandon`, retour au réglage ; répliques déjà posées gardées | — |
| R20 | Autre scène ouverte | résultats arrivés pendant qu'une autre scène est chargée | rien posé ailleurs ; posés à la réouverture | — |
| R20 | Invité / téléphone | — | ni tiroir ni raccourci | — |


#### Code Map

- `api/routers/scene_lots.py` (`_job_response` :276, création :510-690, `_run_scene_lot` :351) et `api/schemas/scene_lot.py` (`SceneLotJobResponse` :153) -- ajouter au job, persistés à la création, `prompt_tokens`, `completion_tokens`, `estimated_cost_eur`, et calculé `spent_cost_eur` (Σ `cost_usd` × taux) ; taux importé de `api/routers/graph_cost.py:54` (déjà importé par scene_lots).
- `api/services/scene_lot_job_manager.py` -- stockage du job (champs ajoutés au dict).
- `frontend/src/api/batchNodeGeneration.ts`, `api/graphGenerationJobs.ts` -- motif d'un client (types en tête du module, `apiClient`) pour un nouveau `api/sceneLots.ts`.
- `frontend/src/hooks/useBatchGenerateFromNodes.ts:107-119,422-431` -- construction d'une requête par parent et du corps commun, à extraire en fonction partagée plutôt que copiée.
- `frontend/src/store/batchNodeGenerationJobStore.ts:80-130` -- boucle de suivi à reprendre (compteur de génération, retries).
- `frontend/src/store/slices/generationSlice.ts:409-843` (`applyGenerateNodeResponse` ; `generate_all_choices: false`, `target_choice_index`, `_origin`) -- non idempotent : la garde est au store de lot.
- `frontend/src/store/writeSlotStore.ts:440-464` (`resolveTargetIndex`), `:729-771` (`settleCreated`, privé), `:842-883` (`applyJobResult`, appel de référence), `arrivals` -- exporter une action « arrivée d'un lot » qui réutilise `settleCreated` (options, provenance, `arrivals`).
- `frontend/src/components/graph/sceneWriteSlots.ts:89-122` (`useSceneWriteSlots`, appelé par `GraphEditor.tsx:310`) -- y brancher la reprise du lot au chargement.
- `frontend/src/components/scene/shell/SceneShell.tsx` (tiroir Contexte : état local :370-407, montage :652-672 ; raccourcis :266-316 ; palette :457-497) ; `SceneContextDrawer.tsx`, `useModalDrawer.ts`, `contextDrawerStyles.ts` (`formatEuros`, `monoCaps`) -- modèle du tiroir.
- `frontend/src/components/scene/shell/SceneStatusBar.tsx` (props :37-49, CONTEXTE :160-187, `toggle()` :78-88) -- segment LOT / SUITES À ÉCRIRE.
- `frontend/src/components/scene/script/ScriptThread.tsx:18-34` (Fil), `ScriptView.tsx:98,126-127,340-388`, `ScriptBlock.tsx` (méta des réponses), `ScriptSlot.tsx`, `slot/WriteSlot.tsx:325-342` (anneau `highlight`) -- marques.
- `frontend/src/components/shared/generalShortcuts.ts:26-50`, `hooks/useKeyboardShortcuts.ts:139` (`allowedInInputs`) -- CTRL+MAJ+↵.
- `frontend/src/utils/budgetReached.ts:34`, `BudgetReachedNotice` -- refus 429.
- `docs/design/refonte-scene/Lot.dc.html` (`compute`, filtre « jamais atteintes »), `docs/design/refonte-scene/README.md` § 6.

#### Tasks & Acceptance

**Execution:**
- [x] `api/schemas/scene_lot.py`, `api/routers/scene_lots.py` -- totaux estimés persistés et dépense en euros sur le job -- le tiroir garde son « SUR » après rechargement sans taux front.
- [x] `tests/api/test_scene_lots.py` -- champs ajoutés (création, reprise, dépense après résultats).
- [x] `frontend/src/api/sceneLots.ts` (nouveau) -- `previewSceneLot`, `startSceneLot`, `getSceneLot`, `getSceneLotForDialogue`, `cancelSceneLot`, `abandonSceneLot` et leurs types.
- [x] `frontend/src/utils/sceneLotRequest.ts` (nouveau) + `hooks/useBatchGenerateFromNodes.ts` -- requête par parent et corps commun partagés.
- [x] `frontend/src/store/sceneLotStore.ts` (nouveau) + `writeSlotStore.ts` -- réglage, aperçu, lancement, suivi, application idempotente, reprise, interrompre / reprendre / abandonner ; arrivée exportée.
- [x] `frontend/src/components/scene/lot/SceneLotDrawer.tsx` (+ modèle pur `sceneLotModel.ts`) -- les quatre états.
- [x] `SceneShell.tsx`, `SceneStatusBar.tsx`, `ScriptThread.tsx`, `ScriptView.tsx`, `ScriptBlock.tsx`, `ScriptSlot.tsx`/`WriteSlot.tsx`, classeur, `sceneWriteSlots.ts`, `generalShortcuts.ts`, `useKeyboardShortcuts.ts` -- entrées, raccourci, barre, marques, reprise.
- [x] Tests Vitest : `sceneLotStore.test.ts` (application idempotente, emplacement fermé, autre dialogue, reprise, 429/409, aucun appel avant lancement), `SceneLotDrawer.test.tsx` (états, comptes de l'aperçu, euros), `SceneStatusBar`/`SceneShell` (raccourci, invité, téléphone).
- [x] `docs/design/refonte-scene/README.md` § 6 et § 8, `Lot.dc.html` -- euros ; retrait « jamais atteintes » seul.
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md` (retirer le lot B, garder C), `CLAUDE.md` (fait « Tiroir Lot »).

**Acceptance Criteria:**
- R20: WHEN the author changes scope or filters in the drawer, the system shall show counts, removals, tokens and euros from the server preview without any generation call.
- R20: WHILE a lot runs, the system shall keep the scene editable and show its progress in the status bar.
- R20: IF the author leaves and reopens the scene, THEN the system shall show the lot and place each unplaced `ok` result exactly once.

#### Implementation Notes

- Le serveur énumère les emplacements depuis `dialogue_nodes` et lit `nextNode` et `intendedEnd`, que `serializeDialogueNodesForApi` ne garde pas : le lot envoie `serializeSceneLotNodes`.
- CTRL+↵ de l'emplacement à écrire arrêtait aussi CTRL+MAJ+↵ (`stopPropagation`) : il ignore désormais MAJ.
- Les tokens engagés du lot sont une proportion de l'estimation (le job ne garde pas les tokens réels) ; noté dans `deferred-work.md`.

#### Plan Change Log

- 2026-12-16 — Libellé de section « CE QUI PARTIRA » remplacé par « ESTIMATION » (décision de l'auteur après approbation) : constante, tests, board `Lot` et README.
- 2026-12-16 — Consigne de l'auteur sur les libellés : termes techniques clairs et usuels plutôt que formules imagées (« Générer en lot », « suites générées », « Reprendre : k suites restantes », « FILTRES », « RÉPLIQUES PARENTES », « AFFICHER DANS LE SCRIPT »…) ; termes établis gardés (SUITE À ÉCRIRE, À VALIDER, RÉPONSE VIDE, JAMAIS ATTEINTE, LOT). Tous réunis dans `LOT_LABELS` ; board `Lot` et README alignés.

#### Review Triage Log

Passe 1 (lentille `quick`) — 0 high, 5 medium, 3 low, 1 false, 1 hors code (libellés).

| # | Constat | Verdict | Route | Preuve / action |
|---|---|---|---|---|
| 1 | `applyLotArrival` recalcule la clé de réponse sur l'index du lancement : réponse supprimée ou réordonnée pendant le lot ⇒ réplique posée sous une autre réponse | medium | patch | `choiceKeyOf(choices[choiceIndex])` lu au moment de la pose ; le job ne garde que `choice_index`. Correctif : le serveur rend `choice_key` par emplacement (même règle que `choiceKeyOf`), la pose et les marques résolvent par cette clé |
| 2 | Réplique rejetée ou annulée reposée au rechargement (`handled` en mémoire seulement) | medium | patch | Vu aussi en relisant le diff : nœud supprimé + cible rouverte ⇒ `applied`. Correctif : acquittement serveur (`POST …/{id}/applied`, `applied` par résultat), résultats acquittés jamais reposés |
| 3 | CTRL+↵ du tiroir lance un aperçu périmé ou en échec | medium | patch | `launch` ne teste que `preview.slots.length` ; garde `previewLoading`/`previewError` ajoutée |
| 4 | Portée réponse/réplique sans ancre : l'aperçu et le lancement passent à la scène sans le montrer | medium | patch | `scopeAvailable(...) ? scope : 'scene'` alors que le bouton coché reste l'étroit ; correctif : la portée retenue passe visiblement à « Scène entière » |
| 5 | Interrompre pendant un appel : suivi arrêté, résultat en vol ni posé ni compté ; Reprendre ⇒ 409 `JOB_ALREADY_RUNNING` ; Abandonner perd le résultat payé | medium | patch | `cancel_job` passe `cancelled` avant la fin de l'appel (`has_live_task`) ; correctif : job rend `busy`, le suivi continue tant qu'il est vrai, Reprendre et Abandonner attendent |
| 6 | Lecture seule (non invité) : lot jamais chargé, barre muette | low | patch | `if (!readOnly) resumeForDialogue` ; correctif : chargement et suivi sans pose |
| 7 | Barre « LOT TERMINÉ — N / N » alors que le tiroir compte les `ok` | low | patch | `statusDone(job.total)` ; même compte que le tiroir |
| 8 | « 1 RESTANTES » | low | patch | `statusRest` sans singulier |
| 9 | Le sélecteur de modèle du tiroir change le modèle de l'app | false | rejeté | Le modèle d'une génération est le modèle courant (`useLLMStore`), le même que change le popover MODÈLE de la barre d'état ; il n'existe pas de modèle propre au lot |
| 10 | Libellés du bloc figé changés après approbation | — | plan | Changements demandés par l'auteur après approbation (« ESTIMATION », consigne « mots techniques clairs ») ; bloc figé mis à jour en conséquence, aucun code touché |

#### Design Notes

**Pourquoi le store de lot garde lui-même l'idempotence.** `applyGenerateNodeResponse` ajoute sans vérifier. Le store de lot tient l'ensemble des clés posées pour le job et, avant chaque pose, vérifie que l'id du nœud n'existe pas et que la cible est encore ouverte (`resolveTargetIndex`, la même garde que l'emplacement) ; il ne dépend donc d'aucun état persisté côté front : au rechargement, un résultat déjà posé a son nœud dans le document.

**Euros côté serveur.** Le serveur connaît déjà le taux (`estimate-cost`) et la dépense réelle (`cost_usd` par résultat) : il rend les deux en euros, le front n'affiche que ce qu'il reçoit.

**Libellés en discussion.** Le titre de section « CE QUI PARTIRA » est en cours de discussion avec l'auteur (« Prompt » proposé) : il vit dans une seule constante exportée (`sceneLotModel.ts`), utilisée par le tiroir et ses tests, pour qu'un changement ne touche qu'une ligne. Tous les libellés du tiroir et de la barre LOT sont regroupés dans ce même module.

#### Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_scene_lots.py tests/services/test_scene_slots.py -q` -- expected: vert
- `cd frontend && npx vitest run src/store/sceneLotStore.test.ts src/components/scene/lot src/components/scene/shell/SceneStatusBar.test.tsx src/components/scene/shell/SceneShell.test.tsx src/components/scene/script --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npm run test:premerge` -- expected: vert

**Manual checks:**
- Preuve navigateur (`dialogue-generator-dev-sans-llm`) : tiroir en réglage sur le forgeron, lot lancé (client factice), barre LOT, interrompu, marques du Script ; captures.


### Lot A — lot serveur par emplacement (PR #193)



#### Intent

**Traces:** R20 (parent R141)

**Problem:** Le lot actuel (FR87/FR88) travaille par parent : plancher de 10 parents (en dessous, boucle cliente), tout parent à moitié écrit refait en entier à la reprise, aucune portée ni exclusion, aucune estimation totale avant l'appel, nœuds posés seulement à la fin et perdus si l'on quitte la scène. Le tiroir Lot (board `Lot`) ne peut pas se construire dessus.

**Approach:** Story découpée en trois lots (même schéma que 20.11). **Lot A (celui-ci, serveur seul, aucune interface)** : un énumérateur d'emplacements de la scène (parent, réponse, issue) avec portées, profondeur et exclusions, un aperçu qui rend comptes, exclusions, liste des emplacements et coût total estimé sans aucun appel LLM, et un job de lot persisté qui écrit un emplacement par appel (`execute_generate_node` avec `target_choice_index` / `target_outcome`), enregistre chaque résultat dans son fichier, se reprend sur les seuls emplacements restants et se retrouve par dialogue. **Lot B** : tiroir Lot (réglage, en cours, interrompu, terminé), entrées « Remplir les suites › » / « n SUITES À ÉCRIRE » / CTRL+MAJ+↵, LOT dans la barre d'état, application au fil de l'eau À VALIDER, reprise au rechargement, marques dans le Script. **Lot C** : revue en série (J/K/G/R, TAB · À VALIDER SUIVANTE, correction au clic, Réécrire CTRL+K), e2e, README § 13.

#### Boundaries & Constraints

**Always:**
- Un emplacement = (parent, index de réponse, issue ou rien), clé `parent|choix|issue` identique à `scriptSlotKey` du front. Ouvert = règles de `services/graph_choice_slots.py` (cible vide ou `END`, issues vides d'une réponse testée, fin voulue exclue) ; une réponse non testée dont la cible désigne un nœud absent compte ouverte, comme `listOpenSlots`.
- Niveau d'un parent = distance la plus courte depuis `START` (sinon le premier nœud) par réponses et issues, comme `shortestScriptPaths` ; une réplique sans niveau est « jamais atteinte ».
- Portées : `choice` (parent + réponse), `node` (parent), `level` (parents de niveau 1), `scene`. Filtres : `skip_empty_responses`, `skip_unreached`, `max_depth` (0/1/2, niveau du parent, appliqué aux portées `level` et `scene`). Défaut du board : scène, les deux exclusions cochées, profondeur coupée.
- Une seule définition des exclusions : le serveur les calcule et rend, pour chaque portée, le compte brut, le compte retenu, le retrait de chaque filtre seul et celui des deux ensemble ; un test miroir garde l'énumérateur aligné sur `listOpenSlots` / `scriptCounters` du front, sur les fixtures committées.
- Aperçu et lancement ne font aucun appel LLM ; le coût total = somme sur les emplacements retenus de l'estimation d'`estimate-cost` (prompt complet + complétion, `estimate_requests_tokens`), calculée une fois par parent. Le refus de budget (429 `QUOTA_EXCEEDED`, avec sa raison) se calcule sur cette même estimation, avant tout appel ; aucun forfait par parent, aucun seuil en euros.
- Lancement : le front envoie la liste des emplacements obtenue par l'aperçu et une requête de génération par parent (comme `BatchGenerateParentSpec`, construite par `buildGenerateNodeRequest`) ; le serveur revérifie chaque emplacement sur `dialogue_nodes` reçus et refuse (422) un emplacement fermé ou inconnu. Aucun plancher de parents ; plafond `BATCH_GENERATE_HARD_MAX` porté sur les emplacements.
- Un appel LLM par emplacement, en série, un seul job ; chaque résultat (nœud(s), `call_id`, coût réel en dollars, statut `ok|error|skipped`) est écrit dans le fichier du job dès qu'il arrive ; provenance annotée comme le lot actuel.
- Redémarrage : job `interrupted` ; reprise = nouveau passage sur les seuls emplacements sans résultat `ok`. Interrompre = annulation reprenable ; Abandonner = statut terminal, non reprenable. Un dialogue n'a qu'un lot actif (création refusée 409 avec l'id du lot existant).
- Le serveur n'écrit jamais dans le document : le front reste le seul écrivain (liaison parent → nœud par `applyGenerateNodeResponse`, lot B). Les résultats restent lisibles dans le job jusqu'à son expiration.
- Invité refusé (403) ; accès au job réservé à son propriétaire (admin compris comme aujourd'hui).

**Never:**
- Aucune interface ni client front (lots B, C) ; ne pas retirer ni changer `batch-generate-from-nodes/jobs`, `BatchOperationsMenu`, `BatchGenerateFromNodesModal` (gardés pour la sélection multiple).
- Écriture du document par le serveur ; changement du contrat de `generate-node`, `generate-node/jobs` ou `estimate-cost`.
- Réécriture CTRL+K (20.13) ; versions et journal d'édition (20.17) ; diagnostics continus (20.14).
- Aucun appel LLM réel en test (`DummyLLMClient`, ou client simulé).

#### I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R20 | Aperçu scène, défaut | forgeron, portée `scene`, deux exclusions | brut = 209 (= `open_slot_count` de `scene_list_aggregates.json`), retenus et retraits calculés et égaux au calcul miroir du front ; coût total = Σ estimations ; aucun appel LLM | — |
| R20 | Portée réponse testée | réponse à 4 issues dont 1 écrite | 3 emplacements, un par issue vide | réponse sans emplacement ouvert : 0, liste vide |
| R20 | Profondeur 0 | portée `scene`, `max_depth=0` | seuls les emplacements de `START` | — |
| R20 | Lancement hors budget | estimation > budget restant | 429 `QUOTA_EXCEEDED` avec `slot_count`, aucun appel, aucun job | — |
| R20 | Emplacement fermé entre aperçu et lancement | liste contenant une issue déjà écrite | 422, rien lancé | — |
| R20 | Lot qui tourne | 5 emplacements | chaque résultat lisible par `GET` dès son arrivée (`results[clé]`), progression `current/total` | échec d'un emplacement : `error` avec message, le lot continue |
| R20 | Redémarrage | job `running` au chargement | `interrupted`, résultats `ok` gardés | — |
| R20 | Reprise | job interrompu, 2 `ok` sur 5 | 3 appels seulement, les 2 `ok` ni refaits ni refacturés | job `abandoned` ou inconnu : 409 / 404 |
| R20 | Lot actif par dialogue | second lancement sur le même dialogue | 409 avec l'id du lot en cours ; `GET ?dialogue_id=` le rend | — |



#### Code Map

- `services/graph_choice_slots.py` -- règles d'ouverture (`count_open_slots`, `open_test_outcomes`, `is_intended_end`, `TEST_OUTCOMES`) : à réutiliser, pas à changer.
- `frontend/src/utils/scriptPath.ts:346-470` -- `scriptCounters`, `scriptSlotKey`, `shortestScriptPaths`, `listOpenSlots` : référence du parcours (niveau, ordre réponse puis rang d'issue, cible absente = ouvert) ; divergences connues avec `count_open_slots` (cible absente ; réponse testée qui garde `targetNode`) à trancher dans l'énumérateur et à figer par le miroir.
- `services/unity_dialogue_search_fields.py:130-188` -- `count_scene_aggregates` (`_choice_is_empty`) : définition de « réponse vide » à reprendre.
- `tests/fixtures/unity_dialogues/inputs/*.json` (dont `forgeron-itinerant.json`), `tests/fixtures/scene_list_aggregates.json`, `tests/services/test_scene_list_aggregates.py`, `frontend/src/__tests__/sceneListAggregates.mirror.test.ts` -- motif du test miroir à reproduire.
- `api/routers/graph_cost.py:286-340` -- `estimate_tokens_per_node`, `estimate_requests_tokens`, `_resolve_model_and_provider` : source unique de l'estimation.
- `api/routers/graph_generation.py:98-146,241,446-730` -- `_check_budget_or_raise`, `execute_generate_node` (un appel par emplacement), job de lot actuel (création, tâche, `on_item`, `annotate_generated_nodes`, propriétaire, annulation) : modèle du nouveau router, sans le modifier.
- `api/services/in_memory_batch_job_manager.py` -- persistance `data/batch_jobs/`, `record_item`, `interrupted` au chargement, `prepare_resume`, nettoyage TTL : sous-classer comme `batch_node_generation_job_manager.py` ; câblage `api/container.py:370`.
- `api/utils/batch_job_resume.py` -- `resolve_resume_job_id`.
- `api/middleware/cost_governance.py:20-26,257` -- pré-filtre forfaitaire : la nouvelle route n'y est pas ajoutée (son contrôle est l'estimation du router).
- `api/schemas/batch_node_generation.py` -- `BatchGenerateParentSpec`, `GraphGenerationSettings` à réutiliser.
- `tests/api/test_batch_jobs_restart.py`, `test_graph_batch_budget.py`, `tests/services/test_in_memory_batch_job_manager.py` -- motifs de test (redémarrage, budget, client simulé).

#### Tasks & Acceptance

**Execution:**
- [x] `services/scene_slots.py` (nouveau) -- `enumerate_scene_slots(nodes)` (clé, parent, réponse, issue, niveau du parent ou `None`, réponse vide) et `select_scene_slots(slots, scope, filters)` rendant retenus, brut et retraits -- définition unique des portées et exclusions.
- [x] `tests/fixtures/scene_slot_scopes.json` (nouveau, généré une fois puis relu) + `tests/services/test_scene_slots.py` + `frontend/src/__tests__/sceneSlots.mirror.test.ts` -- comptes par fixture (brut, atteignables, vides, jamais atteintes, chevauchement, par niveau) calculés côté serveur et recalculés côté front avec `listOpenSlots`/`scriptCounters`/`shortestScriptPaths` ; 209 relu dans `scene_list_aggregates.json`, jamais recopié du README.
- [x] `api/schemas/scene_lot.py` (nouveau) -- requêtes aperçu / lancement / reprise, réponse d'aperçu (comptes, retraits, emplacements, tokens et coût total estimés, modèle), statut du job (`queued|running|completed|cancelled|interrupted|abandoned|error`, progression, `results` par clé).
- [x] `api/services/scene_lot_job_manager.py` (nouveau) + `api/container.py` -- sous-classe persistée (fichier `scene_lot_jobs.json`), recherche du lot actif ou dernier par dialogue, `abandon`.
- [x] `api/routers/scene_lots.py` (nouveau) + `api/main.py` -- `POST /api/v1/unity-dialogues/graph/scene-lots/preview`, `POST …/scene-lots` (création ou `resume_job_id`), `GET …/scene-lots/{id}`, `GET …/scene-lots?dialogue_id=`, `POST …/{id}/cancel`, `POST …/{id}/abandon` ; budget sur l'estimation, tâche en série, `record_item` par emplacement.
- [x] `tests/api/test_scene_lots.py` -- matrice ci-dessus (aperçu sans appel LLM par espion, 429, 422, 409, progression, redémarrage, reprise sans refaire ni refacturer, abandon, invité, propriétaire).
- [x] `_bmad-output/initiative-dialoguegenerator/deferred-work.md`, `CLAUDE.md` -- lots B et C notés ; fait technique « Lot par emplacement ».

**Acceptance Criteria:**
- R20: WHEN the front asks a preview for a scope, the system shall return slot count, raw count, per-filter removals and total estimated tokens and euros without any LLM call.
- R20: WHEN a lot's estimate exceeds the remaining budget, the system shall refuse it with 429 and its reason before any LLM call.
- R20: WHILE a lot runs, the system shall make each slot's result readable as soon as it is written, and after a server restart shall resume only the slots without an `ok` result.

#### Implementation Notes

- Énumérateur : `services/scene_slots.py` (`enumerate_scene_slots`, `select_scene_slots`, `parent_levels`, `scope_counts`). Index de réponse = index réel dans `choices` (une entrée non objet est sautée sans décaler les suivantes, contrairement à `choicesOf` du front ; aucun cas dans le corpus). Ordre : répliques atteintes dans l'ordre de découverte, puis jamais atteintes dans l'ordre du document.
- Retraits rendus : `removed_empty` et `removed_unreached` (chaque filtre seul), `removed_both` (union), `removed_depth` (après les exclusions actives, comme `compute()` du board) ; la profondeur retire aussi les jamais atteintes (pas de niveau).
- Aperçu : renvoie les comptes de toutes les portées calculables (`scopes`) avec ceux de la portée demandée (`counts`), pour que le tiroir affiche chaque ligne de portée en un appel. Requête d'un parent : celle de `parents`, sinon `parent_defaults` + son contenu lu dans `dialogue_nodes` (l'aperçu estime quand même sans l'un ni l'autre, à contexte vide ; le lancement refuse en 422).
- Modèle d'estimation et de budget : `_resolve_model_and_provider`, comme `estimate-cost`.
- Lancement : la cible d'un emplacement qui désigne un nœud absent est vidée dans la copie du parent envoyée à `execute_generate_node` (`_open_target_copy`), sinon l'orchestrateur refuserait.
- Reprise : les résultats non `ok` sont effacés puis rejoués ; un emplacement fermé depuis le lancement (posé par le front, écrit à la main) passe `skipped` sans appel au lieu de refuser toute la reprise. Lot bloquant son dialogue = `queued|running|interrupted|cancelled|error` (Reprendre ou Abandonner) ; un lot `completed` ou `abandoned` laisse en créer un autre.
- Interrompre / Abandonner prennent effet entre deux emplacements : l'appel en cours va à son terme et son résultat est gardé.
- Tests : `tests/services/test_scene_slots.py` (21), `tests/api/test_scene_lots.py` (16), `frontend/src/__tests__/sceneSlots.mirror.test.ts` (7).

#### Plan Change Log

- 2026-12-16 — Plafond : `SCENE_LOT_HARD_MAX = 500` emplacements au lieu de `BATCH_GENERATE_HARD_MAX` (100). Le lot par défaut du board (scène, deux exclusions) compte 105 emplacements sur la scène de démonstration (`forgeron-itinerant.json`) : le plafond FR88 l'aurait refusé. Changer la constante FR88 est exclu (« ne pas changer `batch-generate-from-nodes/jobs` ») ; la dépense reste bornée par le contrôle de budget sur l'estimation.

#### Review Triage Log

Passe 1 (lentille `quick`) — 2 medium, 4 low, 1 low-rejeté, 2 rejetés.

| # | Constat | Verdict | Route | Preuve / action |
|---|---|---|---|---|
| 1 | Abandon pendant un appel : `set_progress` → `_mark_running` repasse en `running`, `complete` écrit `cancelled` (reprenable, bloquant) | medium | patch | Lu dans `scene_lot_job_manager.py` : `set_progress` sans garde de statut ; correctif + test (appel retenu) |
| 2 | Reprise d'un lot annulé dont la tâche finit son appel : seconde tâche, emplacements payés deux fois ; reprises concurrentes non revérifiées après l'estimation | medium | patch | Garde `ACTIVE_STATUSES` seule, `has_live_task` inutilisé ; refus 409 + revérification |
| 3 | Lot d'un autre auteur bloque un dialogue partagé | low | rejeté | Outil mono-auteur en pratique ; le correctif ajoute une règle de droits (lot B l'affichera si besoin) |
| 4 | Cible absente : ouverte pour l'énumérateur, écrite pour `open_slot_count` | false | rejeté | Choix écrit dans le bloc figé (« comme `listOpenSlots` ») ; égalité vérifiée sur le corpus |
| 5 | Miroir sur des agrégats seulement, clés non comparées | low | patch | Lot B lira les résultats par clé ; clés et niveaux ajoutés à la fixture et comparés |
| 5b | Index réel vs ré-indexé pour une entrée de `choices` non objet | low | rejeté | Aucun document Unity n'en contient (schéma) ; correctif non trivial |
| 6 | Plafond 500 au lieu de `BATCH_GENERATE_HARD_MAX` | low | signalé | Écart au bloc figé, imposé par le lot par défaut du board (105) ; soumis à l'auteur au rendu |
| 7 | Invité : 404 au lieu de 403 sur GET / cancel / abandon | low | patch | Dépendance `_reject_guest_user` |
| 8 | `complete()` hors verrou | low | patch | Avec #1 |
| 9 | Réécriture complète du fichier à chaque emplacement | low | rejeté | ≤ 500 écritures de quelques Mo au pire, en série ; aucune mesure de gêne |

#### Design Notes

**Pourquoi le front reste le seul écrivain.** Le serveur pourrait poser les nœuds dans le document, mais l'autosave du front adopte la révision serveur au 409 puis renvoie *sa* copie : une arrivée écrite par le serveur pendant l'édition serait écrasée. Les résultats vivent donc dans le fichier du job (déjà persisté, déjà reprenable) ; le front (lot B) les pose par `applyGenerateNodeResponse`, idempotent (un id de nœud déjà présent ou un emplacement fermé n'est pas reposé). « Fermer l'app n'arrête ni ne perd rien » tient : le job continue, ses résultats attendent la réouverture de la scène.

**Requêtes par parent construites par le front.** La fiche de scène, les PNJ/PJ et les réglages de génération passent déjà par `buildGenerateNodeRequest` ; les dupliquer côté serveur créerait une seconde construction. Le serveur calcule *quels* emplacements, le front fournit *comment* générer chaque parent, le serveur ne fait qu'ajouter `target_choice_index` / `target_outcome`.

**Nouveau router plutôt qu'extension du job par parent.** Le job FR88 reste utilisé par « Générer batch depuis sélection » (barre gardée) avec son contrat ; un second contrat sur la même route brouillerait les deux. Le gestionnaire persistant est réutilisé par sous-classe, comme FR88.

#### Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_slots.py tests/api/test_scene_lots.py tests/api/test_batch_jobs_restart.py tests/api/test_graph_batch_budget.py tests/services/test_scene_list_aggregates.py -q` -- expected: vert
- `cd frontend && npx vitest run src/__tests__/sceneSlots.mirror.test.ts src/__tests__/sceneListAggregates.mirror.test.ts src/utils/scriptPath.test.ts --reporter=dot` -- expected: vert
- `npm run test:premerge` -- expected: vert
