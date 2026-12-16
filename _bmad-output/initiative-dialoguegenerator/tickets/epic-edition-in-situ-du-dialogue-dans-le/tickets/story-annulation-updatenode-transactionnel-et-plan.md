---
title: '18.4 (reste) — CTRL+Z / CTRL+Y dans un champ, annonce au lecteur d''écran, mesure des clones'
type: 'feature'
created: '2026-12-03'
status: 'done'
baseline_commit: '99c6d461a727836a3f9dc1ebb76ab07f2f998119'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.claude/rules/graph_editor.md'
  - '{project-root}/.claude/rules/frontend_testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le cœur de 18.4 est livré (`61462f0a8` : `updateNode` transactionnel, frappes regroupées par rafales d'1 s). Mais CTRL+Z / CTRL+Y tapés **dans un champ** ne touchent pas le store : `useKeyboardShortcuts` ignore ces touches dans un `<input>`/`<textarea>`, l'undo natif du navigateur s'applique au DOM seul et diverge de la pile du store (risque R-06). Un undo qui restaure du texte n'est annoncé à personne (UX-DR9), et le coût en clones n'a jamais été mesuré.

**Approach:** Les champs qui écrivent le graphe se déclarent par un attribut `data-store-undo` ; dans ces champs (et seulement eux), le gestionnaire global laisse passer CTRL+Z, CTRL+Y et CTRL+MAJ+Z vers l'undo/redo du store et bloque toujours l'undo natif. Les autres champs (consignes IA, recherche, formulaires hors graphe, éditeur Unity) gardent l'undo natif. Le panneau pousse sa saisie en attente avant l'undo, puis se resynchronise sur le texte restauré. Chaque undo/redo du store produit une annonce dans une région `role="status"` invisible ; le nombre de clones par minute de frappe est mesuré par un test et consigné.

## Boundaries & Constraints

**Always:** un seul point qui applique l'undo (les raccourcis enregistrés par `useGraphToolbar`, gardes `isLoadingDialogue`/`canUndo` inchangées) ; après un undo, la frappe suivante part du texte restauré, jamais de l'ancien DOM ; raccourcis en CTRL (CMD sur Apple via `matchesShortcut`, déjà en place) ; nom accessible et texte en français.

**Never:** recoder ou re-tester la coalescence (couverte par `graphStore.updateNodeUndo.test.ts`) ; toucher `UNDO_COALESCE_WINDOW_MS`, `MAX_UNDO_SNAPSHOTS` ou `cloneSnapshot` ; mettre `ctrl+z` dans `allowedInInputs` pour **tous** les champs ; toast visuel d'annulation (c'est le geste « suppression » du board `Gestes`, autre story) ; assertion de durée dans un test (poste chargé).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Undo dans la carte | Carte en écriture, texte tapé, CTRL+Z | Store et `<textarea>` reviennent au texte d'avant la rafale ; annonce « Annulé : réplique — « … » » | N/A |
| Undo dans le panneau, saisie en attente | Frappe < 100 ms avant CTRL+Z dans Réplique | La saisie en attente est poussée puis annulée avec sa rafale ; le champ affiche le texte restauré ; la frappe suivante part de lui | N/A |
| Redo | Après un undo, CTRL+Y ou CTRL+MAJ+Z dans le champ | Texte rétabli dans store et champ ; annonce « Rétabli : … » | N/A |
| Rien à annuler | Pile vide, CTRL+Z dans un champ `data-store-undo` | Rien ne change (ni store, ni DOM : undo natif bloqué) | N/A |
| Champ hors graphe | CTRL+Z dans « Instructions » du panneau ou un champ sans attribut | Undo natif du navigateur, store intact | N/A |
| Undo structurel | Undo d'un ajout de nœud (bouton ou CTRL+Z hors champ) | Annonce « Annulé » sans texte | N/A |

</frozen-after-approval>

## Code Map

- `frontend/src/hooks/useKeyboardShortcuts.ts:98-117` -- `handleKeyDown` : `allowedInInputs` ; ajouter le passage conditionnel `target.closest('[data-store-undo]')` pour `ctrl+z`, `ctrl+y`, `ctrl+shift+z`, avec `preventDefault` systématique (garder `closest` sous garde : la cible peut ne pas être un `Element`).
- `frontend/src/hooks/useGraphToolbar.ts:311-337` -- raccourcis undo/redo existants ; inchangés (point unique d'application).
- `frontend/src/store/slices/undoSlice.ts` -- `undo`/`redo` : poser l'annonce dans l'état (`historyAnnouncement: { message, seq }`), calculée par un utilitaire pur à partir des nœuds avant/après.
- `frontend/src/store/types/graphState.ts` + état initial du graph store -- déclarer `historyAnnouncement`.
- `frontend/src/components/graph/nodes/TextCardNode.tsx:110` -- `CardTextEditor` (contrôlé, écrit à chaque frappe) : ajouter `data-store-undo`.
- `frontend/src/components/graph/NodeEditorPanel.tsx` -- champs titre (736), speaker (753), réplique (780) : `data-store-undo` + `onKeyDown` qui appelle `flushCurrentFormToStoreRef.current()` sur les trois combinaisons (le handler React du champ passe avant l'écouteur `window`) ; `flushFormToStore` met `lastSeenStoreTextRef` à jour après `updateNode`, pour que la resynchronisation (branche « écriture externe », ~l. 336) recale le formulaire après l'undo. Ne pas marquer le textarea « Instructions » (1034, état local).
- `frontend/src/components/graph/ChoiceEditor.tsx:149` -- texte de réponse : même traitement (le flush passe par le contexte : exposer la fonction de flush au `ChoiceEditor` par prop ou contexte, au choix le plus simple).
- `frontend/src/components/graph/GraphEditor.tsx` -- monter `GraphHistoryAnnouncer` (nouveau, `components/graph/`) : `<span role="status" aria-live="polite">` visuellement masqué, relu à chaque `seq`.
- Tests existants à suivre : `frontend/src/hooks/useKeyboardShortcuts.test.tsx`, `frontend/src/__tests__/graphStore.updateNodeUndo.test.ts`, `NodeEditorPanel.storeTextResync.test.tsx`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/hooks/useKeyboardShortcuts.ts` -- passage conditionnel des trois raccourcis dans les champs `data-store-undo`, undo natif bloqué -- décision AC « allowedInInputs ou champ » : hybride, opt-in par champ
- [x] `frontend/src/utils/historyAnnouncement.ts` (+ test) -- `describeHistoryChange(kind, before, after)` : libellés réplique / locuteur / titre / réponse N, texte restauré tronqué à 120 caractères, « vidé » si vide, « N textes » si plusieurs, sinon « Annulé » / « Rétabli » seul
- [x] `undoSlice.ts`, `graphState.ts`, état initial -- `historyAnnouncement` posé par `undo`/`redo`
- [x] `GraphHistoryAnnouncer.tsx` + montage dans `GraphEditor.tsx` -- région `status` masquée
- [x] `TextCardNode.tsx`, `NodeEditorPanel.tsx`, `ChoiceEditor.tsx` -- attribut, flush avant undo, `lastSeenStoreTextRef` après flush
- [x] Tests composant -- carte et panneau : CTRL+Z/CTRL+Y dans le champ ⇒ store et DOM restaurés, frappe suivante part du texte restauré ; champ « Instructions » ⇒ store intact ; annonce rendue
- [x] `frontend/src/__tests__/graphStore.undoCloneBudget.test.ts` -- une minute de frappe simulée (horloge factice, 5 car./s, pause de 1,5 s toutes les 10 s) : nombre de snapshots poussés compté et vérifié ; valeur consignée dans Implementation Notes et dans `docs/architecture/refonte-scene-architecture.md` (section A2, une ligne)

**Acceptance Criteria:**
- Given le focus dans un champ du graphe, when je presse CTRL+Z, then l'undo du store s'applique et jamais l'undo natif du DOM.
- Given un undo ou un redo qui restaure du texte, when il s'applique (raccourci ou bouton), then NVDA lit l'annonce de la région `status`.
- Given une minute de frappe, when les snapshots sont comptés, then le nombre de clones par minute est consigné et la pile structurelle n'est pas vidée.

## Design Notes

Décision consignée (AC « allowedInInputs ou gestion par le champ ») : **hybride**. Un ajout global à `allowedInInputs` volerait l'undo natif à des champs dont le texte n'est pas dans le store (consignes IA du panneau, recherche) ; une gestion entièrement par le champ dupliquerait l'application de l'undo et ses gardes. L'attribut `data-store-undo` déclare le champ, le registre global reste seul à appliquer l'undo, le champ ne fait que pousser sa saisie en attente. 18.5a réutilisera l'attribut pour le champ unique.

Coût des clones (attendu, à confirmer par le test) : un snapshot par rafale (fenêtre glissante d'1 s), soit ~ nombre de pauses ≥ 1 s par minute, plus un clone par undo/redo. p95 frappe : chemin de frappe inchangé, pas de nouvelle mesure e2e.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/hooks/useKeyboardShortcuts.test.tsx src/__tests__/graphStore.updateNodeUndo.test.ts src/__tests__/graphStore.undoCloneBudget.test.ts src/utils/historyAnnouncement.test.ts --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npm run test:premerge` -- expected: vert

**Manual checks (if no CLI):**
- Navigateur intégré (`dialogue-generator-dev-sans-llm`) : taper dans la réplique du panneau, CTRL+Z, le champ affiche le texte d'avant ; la région `status` contient l'annonce (lue par `read_page`).

## Implementation Notes

- **Clones mesurés** (`graphStore.undoCloneBudget.test.ts`, horloge factice) : une minute à 5 car./s avec pause de 1,5 s toutes les 10 s = 263 frappes, **6 snapshots** (un par rafale) ; chaque undo/redo fait en plus deux copies complètes (snapshot de la pile opposée et copie JSON des données restaurées). Le snapshot structurel antérieur reste au fond de la pile (7 entrées sur 50). Consigné en A2 de `docs/architecture/refonte-scene-architecture.md`.
- **Flush avant undo** : un seul `onKeyDown` sur le `<form>` de `NodeEditorPanel` (au lieu d'un par champ) couvre titre, locuteur, réplique et texte des réponses (`ChoiceEditor` n'a besoin que de l'attribut). Il annule le debounce en cours et appelle `flushCurrentFormToStoreRef.current()` ; React le traite avant l'écouteur `window` du registre.
- `isStoreUndoShortcut` / `isStoreUndoField` exportés de `useKeyboardShortcuts.ts` : même `matchesShortcut` (CMD sur Apple) pour le registre et le panneau.
- Le nœud de test (`testNode`) n'est pas compté dans l'annonce : il reprend le texte de son choix, qui est annoncé comme « réponse N ».
- Après un reset du formulaire, `useFieldArray` regénère les lignes des choix : le `<textarea>` d'une réponse est remonté (piège de test, relire le champ).
- Preuve navigateur (`dialogue-generator-dev-sans-llm`, admin) : réplique du panneau, ` ZZTEST` tapé, CTRL+Z → champ revenu au texte d'origine, région `status` = « Annulé : réplique — « Ah. Une présence… » ».

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Route / evidence |
|---|---|---|---|---|
| 1 | blind | Flush avant undo seulement dans le `<form>` : bouton Annuler ou CTRL+Z hors champ < 100 ms après frappe ⇒ le debounce réécrit l'ancien texte | low | defer — préexistant (le bouton avait le même trou avant ce diff) ; fenêtre de 100 ms |
| 2 | blind + edge | `historyAnnouncement` jamais remis à `null` (changement de dialogue, `clearUndoHistory`) | medium | patch — `persistenceSlice.ts:547` vide les piles, pas l'annonce |
| 3 | blind | Undo natif par menu Édition / clic droit (`beforeinput historyUndo`) | false | l'undo natif déclenche `input` ⇒ `onChange` ⇒ `updateNode` : le store suit le DOM, pas de divergence |
| 4 | blind | Pas de test unitaire de `isStoreUndoField` (cible non-`Element`) ni du chemin CMD Apple | low | patch — tests ajoutés |
| 5 | blind | Le test réimplémente les raccourcis, sans garde `isLoadingDialogue` | medium | patch — définitions extraites de `useGraphToolbar`, cas « chargement » |
| 6 | blind | Curseur renvoyé en fin de champ après undo (l'undo natif le gardait) | medium | patch — curseur placé en fin de la zone restaurée |
| 7 | blind + edge | Mesure : undo/redo font deux copies complètes, pas « un clone » ; spy non restauré | low | patch — formulation corrigée (doc A2), spy restauré |
| 8 | blind | Annonce sans nœud désigné ; undo d'une réponse supprimée annoncé comme texte | low | patch pour le locuteur (« réplique de X ») ; le second est exact (le texte de la réponse revient) |
| 9 | blind | `GraphFieldUndo.test.tsx` en vraies minuteries | low | rejeté — attentes de 200 ms contre un debounce de 100 ms, pas de dépendance au rythme du poste |
| 10 | blind | Harnais non mis à jour pour `data-store-undo` | low | defer (fichiers d'agent) — traité hors revue : ligne ajoutée dans `CLAUDE.md` |
| 11 | blind | Spec incohérente (Code Map vs `onKeyDown` unique), logs vides, commentaire sprint-status | false | correction de spec rejetée par la règle ; Implementation Notes décrivent l'écart ; sprint-status mis à jour à la livraison |
| 12 | verif | Montage de `GraphHistoryAnnouncer` dans `GraphEditor` non testé | medium | patch — assertion sur un `GraphEditor` rendu |
| 13 | verif | Titre et locuteur du panneau sans test d'undo | medium | patch — `it.each` |
| 14 | edge | Disposition non latine : `event.key` ≠ z | low | rejeté — l'undo natif reste alors cohérent (cf. 3) ; même limite pour tous les raccourcis |
| 15 | edge | Aucun raccourci enregistré (onglet « Édition de nœud » du Dashboard) ⇒ CTRL+Z bloqué et inopérant | high | patch — interception seulement si le registre connaît la touche |
| 16 | edge | CTRL+Z pendant une composition IME | low | patch — garde `isComposing` d'une ligne |
| 17 | edge | Flush pendant `isLoadingDialogue` | low | rejeté — le chargement réinitialise le formulaire ; garde supplémentaire non justifiée |
| 18 | edge | Troncature au milieu d'une paire de substitution | low | patch — découpe par points de code |
| 19 | edge | Texte d'espaces annoncé « vidé » | low | patch — seul `''` est vide |
| 20 | edge | Undo d'ajout/retrait de réponse annoncé « Annulé » seul | low | rejeté — geste structurel, l'annonce générique est juste |
| 21 | edge | Test carte : pas de frappe après l'undo | medium | patch — frappe ajoutée |
