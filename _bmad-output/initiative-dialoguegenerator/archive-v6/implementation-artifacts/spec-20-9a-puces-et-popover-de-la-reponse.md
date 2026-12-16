---
title: 'Story 20.9 lot A — Puces cliquables et popover « Mécaniques de la réponse » (carte et Script)'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '71acb9e553da107d3dc4af5bd1e6c38babc46b58'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Graphe.dc.html'
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-20.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène, les puces d'une réponse (trait, test, respect, influence) ne sont que du texte : test, traits, deltas, conditions et effets d'une réponse ne s'écrivent que dans le panneau de droite, que 20.9 doit éteindre par défaut (A14).

**Approach:** Chaque puce, et un « + » au bout de la rangée, devient un bouton de 24 px qui ouvre un popover ancré unique pour la réponse (board `Graphe`, prop `popover`), sur la carte et dans le bloc du Script ; il réutilise `AttributeSkillTestEditor`, `TraitRequirementsEditor`, `ConditionEditor`, `EffectEditor` et écrit dans le store au fil de la saisie. Lot A de 20.9 (lots B et C ci-dessous).

## Boundaries & Constraints

**Always:**
- Popover du board : 340 px, titre mono « MÉCANIQUES — RÉPONSE 01, TITRE DE LA CARTE », bouton « ÉCHAP » ; test (Caractéristique, Compétence, Difficulté) en tête s'il existe ; puis rangées Trait requis, Respect, Influence, Condition, Effets (résumé + « modifier » ou « + ajouter » qui déplie l'éditeur existant) ; pied mono « ENREGISTRÉ AU FIL DE LA SAISIE », précédé de « 4 ISSUES · CHACUNE SA SUITE · » pour une réponse testée. Sans test : rangée « Test · aucun · + ajouter ».
- Ancré sous la puce (flip au-dessus si la place manque), hors du zoom du canvas, un seul ouvert dans l'app ; ÉCHAP ou clic dehors ferme, le focus revient à la puce qui l'a ouvert. Toute puce d'une réponse ouvre le même popover.
- Rangée de puces sur toute réponse non vide : puces existantes puis « + » (`aria-label="Ajouter une mécanique"`). Script : puces de 24 px (le board `Main` en dessine 20, sous la cible WCAG 2.5.8 du README § 11 : la carte fait foi).
- Clavier : chaque puce et le « + » sont des arrêts de la chaîne de la carte et du bloc (18.9), après le texte de la réponse, avant × et ■ Fin ; ENTRÉE ou ESPACE ouvre.
- Écriture : une action de store par champ (`updateChoiceMechanics`), une étape d'undo par rafale sur un champ (comme `updateChoiceText`) ; jamais `text`, `targetNode`, `test*Node` ni `intendedEnd` hors des règles ci-dessous. Bloc de conditions vide et delta vide ou `NaN` retirés de la réponse, pas écrits.
- Retirer un test garde ses issues écrites dans le graphe, détachées (comme `removeChoice`) ; CTRL+Z les raccroche.
- Décision (2026-12-11) : ajouter un test à une réponse qui mène déjà à une carte fait de cette carte l'issue « Réussite » (`testSuccessNode`) ; les 3 autres issues restent « À ÉCRIRE ». Un seul geste, une étape d'undo.
- Décision (2026-12-11) : un clic sur la puce « ■ FIN » retire la fin voulue, comme en 20.8 lot B ; elle n'ouvre pas le popover.
- Décision (2026-12-11) : découpage en trois lots, celui-ci est le A ; B et C sont notés dans `deferred-work.md`, la story reste `in-progress`.
- La hauteur estimée de la carte (`estimateTextCardHeight`) compte la rangée de puces de toute réponse non vide.
- Invité ou lecture seule : puces en texte, ni « + » ni popover.

**Never:** catalogue imposé et saisie inconnue refusée (A7, story 20.19) ; lentille Technique et touche L (lot B) ; drapeau `legacyInspector` (lot C) ; section Graphe de `/` et `ChoiceEditor` du panneau ; mécanique au niveau de la réplique (condition d'entrée, flag posé : lot B).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Clic sur « TEST RAISON · DD 12 » | réponse testée | popover ouvert, test en tête |
| « + » puis Respect +1 | réponse sans mécanique | `respectDelta: 1`, puce « RESPECT +1 » |
| Delta effacé | `respectDelta: 1` | champ retiré, puce retirée |
| Test retiré | 2 issues écrites | test et 4 `test*Node` retirés, les 2 cartes restent, détachées |
| ÉCHAP dans un champ du popover | — | popover fermé, focus sur la puce |
| Carte hors du palier « écrire » ou démontée | popover ouvert | popover fermé |

</frozen-after-approval>

## Code Map

Racine : `frontend/src/`.

- `components/graph/nodes/TextCardNode.tsx:622-731` -- `cardChipStyle`, `ChoiceRow`, rendu des puces (`textCardChips`) ; modèle de bouton de chaîne : `scene/intendedEnd.tsx:39-56` (`chainStopProps`, `tabIndex=-1`, `nodrag nopan`, `onKeyDown` stop).
- `components/scene/script/ScriptResponses.tsx:197-218` -- puces du Script (`scriptChoiceChips`), en `<span>` aujourd'hui.
- `components/scene/fieldChain.ts` -- ordre des arrêts = ordre du DOM ; un bouton reçoit `focus()`.
- `utils/textCardLayout.ts:113,146-170` -- `textCardChips`, `estimateTextCardHeight` (`CHIP_ROW_CHARS`, `CHIP_ROW_PX`).
- `store/slices/nodeSlice.ts:226,684,818,883` -- `editChoiceList` (reprojette barres et issues), `commitFieldEdit` (coalescence 1 s), `updateChoiceText`, `setChoiceIntendedEnd` (modèles) ; `store/types/graphState.ts:189`.
- `components/graph/AttributeSkillTestEditor.tsx`, `components/shared/TraitRequirementsEditor.tsx` -- contrôlés (`value`/`onChange`).
- `components/graph/conditions/ConditionEditor.tsx`, `effects/EffectEditor.tsx` -- `useFormContext<DialogueNodeData>` sur `choices.N.*` : les monter dans un `FormProvider` local amorcé depuis le store, réinitialisé quand le store change de l'extérieur (undo).
- `components/scene/shell/StatusBarPopover.tsx` (ÉCHAP en capture, clic dehors, retour du focus) ; `components/shared/InSituSuggestionList.tsx:47-65` (portail + `position: fixed` suivi par rAF).
- `store/graphViewStore.ts:85-95` -- état de vue de la scène : y loger le popover ouvert.
- Tests : `components/graph/nodes/TextCardNode.test.tsx`, `components/scene/script/ScriptResponses.test.tsx`, `__tests__/graphStore.*.test.ts`, `e2e/scene-graph.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `store/slices/nodeSlice.ts`, `store/types/graphState.ts` (+ test `graphStore.choiceMechanics.test.ts`) -- `updateChoiceMechanics` : normalisation, test ajouté ou retiré, coalescence par champ.
- [x] `store/graphViewStore.ts` (+ test) -- popover ouvert (nœud, réponse, puce d'origine) et sa fermeture.
- [x] `components/scene/mechanics/ChoiceMechanicsPopover.tsx` (+ test) -- popover, rangées, éditeurs réutilisés, focus.
- [x] `components/scene/mechanics/MechanicChips.tsx` (+ test) -- rangée de puces et « + », partagée par carte et Script.
- [x] `TextCardNode.tsx`, `ScriptResponses.tsx` (+ tests) -- brancher la rangée ; ordre de chaîne.
- [x] `utils/textCardLayout.ts` (+ test) -- hauteur avec la rangée.
- [x] `e2e/scene-graph.spec.ts`, `e2e/scene-script.spec.ts` -- ouvrir, écrire un delta et un test, ÉCHAP, relu par `GET`.
- [x] `deferred-work.md` (lots B, C), README § 13, `sprint-status.yaml`.

**Acceptance Criteria:**
- Given une réponse de la carte au palier « écrire », when je pose un test par « + » puis ferme par ÉCHAP, then la réponse porte 4 issues « À ÉCRIRE », le focus est sur le « + » et le document relu contient le test.
- Given le clavier seul, when je parcours la chaîne d'une carte, then chaque puce et le « + » sont atteints entre le texte de la réponse et ×.

## Design Notes

Lots proposés : **A** (ce lot) puces et popover de la réponse ; **B** lentille Technique (L, bascule, carte en vue technique : id, réplique sur 2 lignes, réponses sur 1, tags, GDD↑, COND., pied ENTRÉE / POSE cliquable vers un popover de la réplique — condition d'entrée et flag posé, que seul le panneau écrit aujourd'hui) ; **C** `legacyInspector` à faux par défaut et ses suites en scène (onglets Santé, Qualité, Slop, Coût sans panneau, attente de 5 s du flush sans `NodeEditorPanel`), couverture e2e en scène des fonctions du panneau.

## Verification

**Commands:**
- `cd frontend && npx vitest run <fichiers touchés> --reporter=dot` -- verts
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert

## Implementation Notes

- Saisie partielle du test (relevée par l'implémentation) : seul un test complet (`isCompleteAttributeSkillTest`) s'écrit dans le store ; sinon la suite serait déjà déplacée en « Réussite » sur une saisie inachevée.
- Revue passe 1 appliquée en un cycle de correctifs (constats 1–7, 9–25 ; voir le journal de tri) : poser un test retire `targetNode`, `intendedEnd` et les issues résiduelles ; le retirer rend la seule `testSuccessNode` en `targetNode` ; deltas entiers, 0 = absent ; puce de test « Test <Compétence> · DD <n> » (board `Carte`) ; `data-store-undo` sur les rangées dont la valeur vit dans le store, pas sur l'éditeur de test ; pied « TEST INCOMPLET — NON ENREGISTRÉ » ; ancre figée à l'ouverture ; ÉCHAP ferme d'abord une liste de suggestions ; TAB boucle dans le popover ; popover borné à la fenêtre ; clé `popover:<ancre>` (la clé `add` entrait en collision avec le bouton « + »).
- Le serveur remet `targetNode: 'END'` sur une réponse testée au PUT (normalisation préexistante) : reporté dans `deferred-work.md`.

## Spec Change Log

## Review Triage Log

Passe 1 (relecteurs : aveugle, cas limites, trous de vérification).

| # | Source | Constat | Verdict | Route |
|---|---|---|---|---|
| 1 | vérif. | Rangées Condition / Effets / Trait requis et pont `ChoiceMechanicsForm` jamais exercés par un test | medium — aucun test n'ouvre ces rangées (recherche citée par le relecteur) ; le pont lui-même est correct (`updateChoiceMechanics` ignore une valeur inchangée, reset à l'undo) | patch (tests) |
| 2 | vérif. | CTRL+Z depuis un champ du popover non vérifié | medium — aucun `ctrlKey` sous `scene/mechanics` | patch si les raccourcis de la barre se montent en test, sinon defer |
| 3 | vérif. | `scriptChoiceChips` a perdu son commentaire | low — correction directe | patch |
| 4 | aveugle | CTRL+Z dans un test incomplet annule une autre étape du store | medium — la `<section>` porte `data-store-undo` alors que la saisie incomplète n'est pas dans le store | patch |
| 5 | aveugle | Test incomplet perdu sans le dire, pied « ENREGISTRÉ » ; l'éditeur ouvert par « + ajouter » ne se replie pas | medium — contraire au principe « là où l'écriture est impossible, l'interface le dit » | patch |
| 6 | aveugle | Poser un test laisse `intendedEnd`, qui revient au retrait du test | medium — vérifié dans `withChoiceMechanic` | patch |
| 7 | aveugle | Retirer le test détache la suite d'avant le test | medium — pose et retrait asymétriques ; seul `testSuccessNode` écrit → il redevient `targetNode` | patch |
| 8 | aveugle | Hauteur avec « + » même pour un invité ; positions `nodesLR` enregistrées plus serrées | low — hauteur indépendante du rôle voulue (dispositions identiques pour tous) ; un chevauchement se règle par « Disposer » | reject |
| 9 | aveugle | `textCards.layout.test.ts` affaibli en `toBeGreaterThanOrEqual(2)` | low — correction directe | patch |
| 10 | aveugle | ÉCHAP ferme tout le popover même avec une liste de suggestions ouverte | medium — capture sur `document` avant le champ | patch |
| 11 | aveugle | TAB sort du popover vers la fin de la page | medium — portail en fin de `body`, pas de bouclage | patch (TAB boucle, ÉCHAP sort) |
| 12 | aveugle | L'ancre saute quand la puce d'ouverture disparaît (ancres de trait par index) | medium — repli sur « + » et focus rendu ailleurs | patch |
| 13 | aveugle | Un trait sans nom donne une puce « ≥ 0 » | low — filtrer à l'affichage ; la normalisation garde la ligne en cours d'édition | patch |
| 14 | aveugle | Puce de test « Test Raison+Artisanat:12 » au lieu de « TEST ARTISANAT · DD 12 » (`Carte.dc.html` l. 51) | medium — la maquette prime | patch |
| 15 | aveugle | Pas de test de placement du popover ; pas de doc dans `graph_editor.md` ; e2e figeant `targetNode: 'END'` sur une réponse testée | medium — « + Réponse » crée `targetNode: 'END'` et poser un test ne le retire pas (invariant « un choix testé n'a jamais de targetNode ») | patch (code + e2e + test), doc ajoutée à `graph_editor.md` |
| 16 | cas limites | Réponse au texte vide : sa seule puce retirée en cours d'édition démonte la rangée et le popover, focus perdu, état ouvert résiduel | medium | patch |
| 17 | cas limites | Popover plus haut que la place au-dessus et au-dessous : déborde de la fenêtre | medium | patch |
| 18 | cas limites | TAB sort du popover | medium — même cause que #11 | patch (avec #11) |
| 19 | cas limites | Clic sur une autre puce de la même rangée popover ouvert : la rangée cliquée ne se déplie pas | medium — `openRow`/`testOpen` initialisés une fois | patch |
| 20 | cas limites | Delta décimal enregistré tel quel (backend : entier) → PUT 4xx | high | patch (arrondi entier) |
| 21 | cas limites | Delta 0 enregistré sans puce, résumé « −0 » | low — correction directe | patch (0 = vide) |
| 22 | cas limites | Test complet existant modifié en incomplet puis fermé : modification perdue sans le dire | medium — même cause que #5 | patch (avec #5) |
| 23 | cas limites | Trait vide enregistré, puce « ≥ 0 », bouton « modifier » contre résumé « aucun » | low — affichage aligné sur le résumé ; la normalisation garde la ligne en cours (comme le panneau historique) | patch (affichage) |
| 24 | cas limites | Test posé sur une réponse qui porte encore des `test*Node` résiduels : anciennes issues réactivées | medium | patch |
| 25 | cas limites | `intendedEnd` gardé sous un test | medium — même cause que #6 | patch (avec #6) |
| 26 | cas limites | Hauteur avec « + » pour un invité | low — même constat que #8 | reject |
| 27 | cas limites | Chaîne : « ■ FIN » atteint avant « + » | false — le critère demande les puces et « + » entre le texte et × ; c'est le cas | reject |
