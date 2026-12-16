---
title: 'Story 20.9 lot B — Lentille Technique et popover « Mécaniques de la réplique »'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '0797b4851c37bcd7a6c2ab0536d65207e4150a2e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-20-9a-puces-et-popover-de-la-reponse.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La bascule TEXTE / TECHNIQUE et la touche L sont posées mais inactives (20.7) ; ids, tags, GDD↑, conditions, effets et flags ne se voient que dans le panneau de droite, seul aussi à écrire la condition d'entrée et le flag posé d'une réplique.

**Approach:** Lentille Technique de la vue Graphe (board `Technique`) : L hors champ de texte ou la bascule cliquable. La carte passe en vue technique ; son pied ENTRÉE / POSE ouvre un popover ancré « Mécaniques de la réplique », sur le même socle que celui de la réponse (lot A). Lot B de 20.9 ; le lot C reste à faire.

## Boundaries & Constraints

**Always:**
- Carte technique, au palier « écrire » (board `Graphe`, `lens="technique"`) : en-tête inchangé ; rangée mono : id du nœud, tag (`data.tag`), « GDD↑ » si le contexte GDD est périmé (`useGddStaleIndicator`, appelé seulement en vue technique), « COND. » si la réplique a une condition d'entrée ; réplique en 12,5 px sans mise en forme (astérisques retirés, didascalie ni italique ni retour à la ligne), bornée à 2 lignes ; chaque réponse sur 1 ligne (ellipse), suivie de ses puces : celles du lot A, plus « Cond. … » et « Effets … » (résumés, une ligne, ellipse, titre complet) qui ouvrent le popover de la réponse sur leur rangée ; issues de test, « + Réponse », ×, ■ Fin inchangés ; pied `dl` « ENTRÉE » (résumé de la condition, sinon « toujours atteignable ») et « POSE » (`consequences.flag`, sinon « — »).
- Un clic dans la réplique ou une réponse technique écrit, comme en vue texte (curseur au point cliqué) : le champ s'ouvre entier le temps de l'écriture.
- L : bascule la lentille en vue Graphe d'une scène, jamais dans un `input`, `textarea`, `select`, contenteditable ni dans un popover ou une liste ouverte ; MAJ+L, CTRL+L ne font rien. L ne sert qu'à la lentille. Bascule : TEXTE et TECHNIQUE cliquables, `aria-pressed`. Lentille gardée au rechargement (`localStorage`, lecture et écriture protégées). Commande « Lentille Technique » dans la palette, raccourci L, en vue Graphe.
- ENTRÉE, POSE et COND. sont des boutons de 24 px, arrêts de la chaîne de la carte dans l'ordre du DOM, qui ouvrent le popover de la réplique sur leur rangée. Popover : 340 px, titre mono « MÉCANIQUES — RÉPLIQUE, TITRE DE LA CARTE », « ÉCHAP » ; rangées « Condition d'entrée » (`ConditionEditor variant="node"`) et « Flag posé » (champ mono) ; pied « ENREGISTRÉ AU FIL DE LA SAISIE ». Mêmes règles que le lot A : un seul popover ouvert dans l'app, réplique et réponses confondues ; ancrage, ÉCHAP qui rend le focus au bouton, clic dehors, TAB qui boucle, borne à la fenêtre ; une étape d'undo par rafale sur un champ ; `data-store-undo` sur les champs dont la valeur vit dans le store.
- Flag posé : saisi en majuscules (les minuscules converties à la frappe) ; seul un flag au format Unity `^[A-Z][A-Z0-9_]*$` s'écrit, sinon pied « FLAG INVALIDE — NON ENREGISTRÉ ». Vidé : `consequences` retiré. La `description` existante est gardée. Condition d'entrée vide : retirée.
- Invité ou lecture seule : vue technique lisible, boutons en texte, aucun popover.
- Décision (2026-12-11) : la vue technique n'agit qu'au palier « écrire » ; aux paliers « lire » et « situer », la carte reste en vue texte et la bascule reste sur TECHNIQUE (option A).
- Décision (2026-12-11) : spec gardée entière, un seul lot B (lentille et popover de la réplique).

**Never:** lot C (`legacyInspector`, migration des specs e2e du panneau) ; vue Script et section Graphe de `/` (aucune lentille) ; catalogue de flags imposé (20.19) ; redisposition au changement de lentille (les cartes gardent leurs positions, calculées en vue texte).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| L, focus sur la carte | lentille texte | vue technique ; L de nouveau : texte |
| L dans la réplique ouverte | champ actif | « l » tapé, lentille inchangée |
| POSE puis « met_grish » | aucun flag | `consequences: { flag: 'MET_GRISH' }`, pied « POSE MET_GRISH » |
| « 1ER » tapé | flag `A` | store inchangé, « FLAG INVALIDE — NON ENREGISTRÉ » |
| Flag vidé | `{ flag: 'A', description: 'd' }` | `consequences` retiré |
| ÉCHAP dans le popover de la réplique | — | fermé, focus sur POSE |
| Réponse ouverte en popover, clic sur ENTRÉE | — | popover de la réponse fermé, celui de la réplique ouvert |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/SceneLensToggle.tsx` -- bascule posée inactive (20.7) : la rendre active, lue dans le store.
- `store/graphViewStore.ts:85-95,142,220,311,362` -- `choiceMechanicsPopover` / `open|closeChoiceMechanics` : généraliser en `mechanicsPopover` (`choiceKey: string | null`, `null` = réplique) ; y ajouter `sceneLens` + `setSceneLens` / `toggleSceneLens`. Utilisateurs : `MechanicChips.tsx`, `MechanicChips.test.tsx`, `ScriptView.test.tsx`, `TextCardNode.test.tsx`.
- `components/scene/mechanics/ChoiceMechanicsPopover.tsx` -- extraire le socle (portail, suivi de l'ancre, ÉCHAP en capture, clic dehors, TAB qui boucle, en-tête, pied) en `AnchoredMechanicsPopover.tsx` ; le popover de la réponse le réutilise sans changer de comportement.
- `components/scene/mechanics/choiceMechanicsForm.tsx` -- modèle du pont `FormProvider` ; `ConditionEditor variant="node"` lit `visibilityConditions` à la racine du formulaire.
- `components/scene/mechanics/mechanicChipsModel.ts` (`rowOfAnchor`) et `utils/textCardLayout.ts:113-140` (`mechanicChipItems`) -- ancres `condition` / `effects` et puces techniques (option `technical`).
- `components/graph/nodes/TextCardNode.tsx` -- `WriteBody` (l. 863), `ChoiceRow` (l. 640), `CardLine` (l. 420), `ports` (l. 1230, y ajouter la lentille pour `updateNodeInternals`), `EntryPort` inchangé.
- `components/scene/InSituTextField.tsx:108-115,370-385`, `components/shared/DialogueLineText.tsx` -- variantes `cardTech` / `choiceCardTech` : lecture sans mise en forme (blocs en ligne, `data-text-start` gardés pour le curseur), bornée par `line-clamp`.
- `components/graph/nodes/DialogueNode.tsx:175,219,511-533,683` -- tag, `useGddStaleIndicator`, badge GDD↑, COND. : modèle d'affichage.
- `components/graph/NodeEditorPanel.tsx:860-905` -- écriture actuelle de `consequences.flag` (au blur, description gardée).
- `store/slices/nodeSlice.ts:588,651,775,1001` -- `normalizeMechanicValue`, `patchChoiceMechanicOnly`, `commitFieldEdit`, `updateChoiceMechanics` : modèles de `updateNodeMechanics(nodeId, field: 'visibilityConditions' | 'consequences', value)` ; `store/types/graphState.ts`.
- `components/scene/shell/SceneShell.tsx:225-260,370` -- raccourcis (`useKeyboardShortcuts`, `enabled` dynamique) et palette ; `hooks/useKeyboardShortcuts.ts:128` ignore déjà `input`/`textarea`/contenteditable, pas `select`.
- Tests : `__tests__/TextCardNode.test.tsx`, `components/scene/mechanics/MechanicChips.test.tsx`, `__tests__/graphStore.choiceMechanics.test.ts`, `components/scene/shell/SceneShell.test.tsx`, `e2e/scene-graph.spec.ts:342,586`.

## Tasks & Acceptance

**Execution:**
- [x] `store/graphViewStore.ts` (+ test) -- `sceneLens` persisté, popover généralisé.
- [x] `store/slices/nodeSlice.ts`, `store/types/graphState.ts` (+ test `graphStore.nodeMechanics.test.ts`) -- `updateNodeMechanics` : normalisation, `description` gardée, coalescence par champ.
- [x] `components/scene/mechanics/AnchoredMechanicsPopover.tsx`, `ChoiceMechanicsPopover.tsx`, `LineMechanicsPopover.tsx`, `LineMechanics.tsx` (+ tests) -- socle commun, popover et boutons de la réplique.
- [x] `components/shared/DialogueLineText.tsx`, `components/scene/InSituTextField.tsx`, `DialogueLineField.tsx`, `DialogueChoiceField.tsx` (+ tests) -- lecture technique.
- [x] `utils/textCardLayout.ts`, `mechanicChipsModel.ts` (+ tests) -- puces techniques.
- [x] `components/graph/nodes/TextCardNode.tsx` (+ tests) -- carte technique.
- [x] `components/graph/SceneLensToggle.tsx`, `components/scene/shell/SceneShell.tsx` (+ tests) -- bascule, touche L, palette.
- [x] `e2e/scene-graph.spec.ts` -- L, carte technique, POSE écrit un flag relu par `GET`, L de retour ; test du chrome mis à jour.
- [x] `deferred-work.md` (retirer le lot B, aide « L : TECHNIQUE » vérifiée), README § 13 (ligne « Tags de nœud, badge GDD↑, COND. »), `graph_editor.md`, `sprint-status.yaml` (story `in-progress`).

**Acceptance Criteria:**
- Given une scène en vue Graphe au palier « écrire », when je presse L sur une carte, then elle montre id, réplique sur 2 lignes, réponses sur 1 ligne et ENTRÉE / POSE, et TECHNIQUE est `aria-pressed`.
- Given la vue technique, when je pose un flag par POSE au clavier seul puis ÉCHAP, then le focus est sur POSE et le document relu contient le flag.

## Design Notes

Ordre de chaîne de la carte technique : locuteur → titre → COND. (rangée d'id, s'il y a une condition) → réplique → réponse 1 (texte, puces, +, ×, ■ Fin) → … → « + Réponse » → ENTRÉE → POSE. Un seul `mechanicsPopover` dans le store : ouvrir l'un ferme l'autre sans code de plus.

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert

## Implementation Notes

- Popover généralisé : `graphViewStore.mechanicsPopover` (`choiceKey: null` = réplique), actions `openMechanics` / `closeMechanics(owner)` ; l'ancien nom `choiceMechanicsPopover` est retiré partout (tests compris).
- `updateNodeMechanics` patche directement document et nœud (`patchNodeMechanicOnly`) : `updateDialogueNodeInDocumentSoT` ne recopie pas `consequences`. `consequences` reçoit le flag seul ; un flag hors `UNITY_FLAG_PATTERN` renvoie `false` sans rien écrire.
- Socle `AnchoredMechanicsPopover` extrait du popover de la réponse ; styles partagés dans `mechanicChipsModel.ts`, constantes de la réplique dans `lineMechanicsModel.ts`, hook dans `useLineMechanics.tsx` (règle `react-refresh/only-export-components`).
- La commande de palette « Lentille Technique » bascule (TECHNIQUE puis TEXTE), libellé fixe ; raccourci `l` ajouté à `GENERAL_SHORTCUTS` pour que la palette l'affiche.
- La carte porte `data-lens` (`texte` | `technique`), utilisé par l'e2e.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | blind, edge | Vider le flag efface `consequences.description`, contrairement à l'en-tête de `LineMechanicsPopover` | low | `normalizeNodeMechanicValue` renvoie `undefined` pour un flag vide ; le schéma exige `flag` (`required: ["flag"]`), donc `{description}` seul serait invalide : le comportement est le bon, l'en-tête ment ; CTRL+Z rend la description | patch (en-tête corrigé) |
| 2 | blind | Flag invalide : le store garde le dernier préfixe valide (« MET ») alors que le pied dit « NON ENREGISTRÉ » | medium | `onFlagChange` écrit chaque frappe valide ; à « MET- » plus rien ne s'écrit, POSE montre « MET » à la fermeture | patch (pied : valeur réellement enregistrée) |
| 3 | edge | `clampStyle` pose `overflow` (raccourci) sur une boîte qui porte `overflowY` : au retour en TEXTE, React retire `overflow` et efface `overflowY` | medium | `InSituTextField.tsx` l. 130 et 393 : `overflowY` inchangé entre les deux rendus n'est pas réappliqué, la réplique déborde de `MAX_FIELD_HEIGHT_PX` | patch (longhands) |
| 4 | edge | CTRL+Z dans le flag avec un brouillon invalide défait un pas du store sans rapport | low | Seul cas : brouillon invalide dès la première frappe ; rare, et le correctif ajoute une bascule d'attribut | rejeté |
| 5 | edge | `toUpperCase` qui change la longueur (ß → SS) décale le curseur | low | Aucune touche ß sur un clavier français ; flags ASCII | rejeté |
| 6 | blind, edge | `useGddStaleIndicator` : un POST d'empreinte par montage de carte technique | low | Le hook n'a pas de cache (déjà vrai pour `DialogueNode`) ; un cache module ajoute un état non démontré | defer |
| 7 | blind, edge | Carte technique plus haute que l'estimation de disposition : chevauchement possible | maybe-false (medium si vrai) | Rangée d'id + pied ENTRÉE/POSE (~84 px) contre réplique bornée à 2 lignes ; la redisposition est exclue par l'intention (Never) ; à mesurer sur la scène de démonstration | defer |
| 8 | edge | Réponse disparue sous un popover ouvert : `mechanicsPopover` reste posé | false | La rangée propriétaire est la réponse elle-même ; elle se démonte avec elle et ferme le popover (lot A) | rejeté |
| 9 | edge | Ancre jamais résolue : le focus n'entre pas dans le popover | false | Sans ancre le popover n'est jamais placé ni visible ; rien à focaliser | rejeté |
| 10 | blind | Test SceneShell « menu ou liste déroulée : rien » : une seule vérification finale, deux bascules s'annulent | low | Deux gardes cassées ⇒ L bascule deux fois ⇒ `texte`, test vert | patch |
| 11 | blind | Test de répétition envoie `key: 'L'` : ne distingue pas répétition et majuscule | low | Le cas `repeat` peut passer pour une autre raison | patch |
| 12 | blind | En-tête de `LineMechanics.tsx` copié de `useLineMechanics.tsx` | low | Identique mot pour mot ; le fichier ne contient plus que le pied | patch (fait) |
| 13 | blind | rgba écrit en dur dans `lineConditionChipStyle` | false | Valeur du board `Graphe` (`rgba(255,255,255,0.12)`) sans token équivalent ; même motif que les puces du lot A | rejeté |
| 14 | blind | Lignes vides en trop (4 fichiers) | low | Constat direct | patch |
| 15 | blind | Palette « Lentille Technique » ramène aussi à TEXTE | low | Libellé fixe alors que la commande bascule | patch (libellé selon `sceneLens`) |
| 16 | blind | README coche l'e2e pour tag, GDD↑, COND. alors que seul Vitest les couvre | low | `scene-graph.spec.ts` ne vérifie que l'id, ENTRÉE et POSE | patch (README) |
| 17 | blind, verif-gap | Undo avec le popover de la réplique ouvert non vérifié (`NodeMechanicsForm` reset, `setFlagDraft(null)`) | medium | Retirer l'un ou l'autre effet ne casse aucun test | patch (tests) |
| 18 | verif-gap | Clic → curseur dans la lecture `plain` (`cardTech`) non vérifié | medium | Retirer `data-text-start` du span `plain` ne casse aucun test | patch (test) |
| 19 | verif-gap | Absence de « LIRE TOUT » en technique : test vacant (carte toujours sélectionnée) | low | Retirer `&& !technical` ne casse aucun test | patch (test) |
| 20 | verif-gap | Focus initial sans `getInitialFocus` (popover de réponse, ENTRÉE, COND.) non vérifié | medium | Retirer le repli `?? sectionRef.current` ne casse aucun test | patch (tests) |
