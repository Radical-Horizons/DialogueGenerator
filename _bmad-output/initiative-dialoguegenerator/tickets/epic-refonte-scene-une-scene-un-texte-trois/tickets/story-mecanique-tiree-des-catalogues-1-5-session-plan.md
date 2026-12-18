---
title: 'Mécanique tirée des catalogues (20.19)'
type: feature
ticket: '19'
created: '2026-12-18'
status: in-progress
baseline_revision: '9b8a68a37831de4ce341ecc426173b15c6039b78'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Graphe.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/graph_editor.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R21 (FR142, A7)

**Problem:** Les popovers de puces acceptent n'importe quel trait, compétence ou flag : un trait se complète même depuis le catalogue des **flags** (`TraitRequirementsEditor` appelle `listFlags`), un test garde une compétence inconnue, un flag de condition ou « POSE » est libre. Une faute de frappe casse le test dans Unity sans que l'auteur le voie.

**Approach:** Deux lots, une session et une PR chacun, sur ce même plan. **Lot A** : autocomplétion depuis `data/UnityData/*.csv`, refus à la saisie avec la raison et la suggestion la plus proche (board `Graphe`, prop `inconnu`), alias de genre des traits, `dialogueFlags` admis, valeurs inconnues déjà présentes signalées sans bloquer l'autosave. **Lot B** : renommage d'un trait, d'une compétence ou d'un flag, portée document ou tous les dialogues, occurrences listées avant d'appliquer, une étape d'undo pour le document courant.

## Boundaries & Constraints

**Always:** Une saisie refusée reste dans l'éditeur, n'est jamais écrite au store, et le pied le dit (même motif que « TEST INCOMPLET — NON ENREGISTRÉ ») ; une valeur déjà présente au document n'est jamais retirée, réécrite ni bloquante (autosave brouillon inchangé ; l'export strict garde ses règles actuelles) ; catalogue injoignable ⇒ saisie libre avec l'avertissement actuel, jamais un popover inutilisable ; un alias de genre s'écrit sous le libellé du catalogue (« Loyal » ⇒ `Loyale`) ; la largeur des puces ne change pas (`mechanicChipItems` garde ses libellés : la disposition en dépend) ; raccourcis en CTRL.

**Never:** Pas d'édition des CSV depuis la scène (l'ajout d'un flag reste « fiche de scène ▾ › Flags du dialogue ») ; pas de diagnostic Santé pour les valeurs hors catalogue (20.14 reste sans réseau) ; ambiance et portraits (20.20) ; pas de nouvel endpoint d'écriture de graphe (ADR-006).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R21-a | Trait connu | « empathique » | écrit `Empathique` | — |
| R21-b | Alias de genre | « Loyal », « Courageux », « Provocateur » | écrit `Loyale`, `Courageuse`, `Provocatrice` | — |
| R21-c | Trait inconnu | « Empatique » | rien n'est écrit ; « « Empatique » n'est pas au catalogue des traits : saisie refusée. » ; « Au catalogue : Empathique » écrit la suggestion au clic | annuler rend la valeur du store |
| R21-d | Compétence / caractéristique inconnue | `Intelligence+Rhetorik:8` | test non écrit, raison sous le sous-champ | pied « TEST INCOMPLET — NON ENREGISTRÉ » |
| R21-e | Flag | flag du catalogue ou de `dialogueFlags` ; autre flag | accepté ; refusé avec raison (condition, POSE) | — |
| R21-f | Valeur inconnue présente | document avec `Empatique ≥ 5` | puce affichée, marquée « hors catalogue » (titre + style), autosave OK | — |
| R21-g | Renommer (lot B) | `Empatique` → `Empathique`, portée document | occurrences listées (réplique, réponse), appliqué en une étape d'undo | cible hors catalogue ⇒ refus |
| R21-h | Renommer partout (lot B) | portée tous les dialogues | occurrences (dialogue, réplique, réponse) ; autres documents écrits par le serveur ; courant par le store | document sans droit d'écriture : listé, non modifié, dit |

</frozen-after-approval>

## Code Map

- `data/UnityData/{TraitCatalog,SkillCatalog,FlagCatalog}.csv` -- sources ; traits au féminin (`Loyale`, `Provocatrice`), deux pôles par axe.
- `services/trait_catalog_service.py` -- `load_traits()` ; à étendre (alias), pas de nouvelle lecture du CSV.
- `api/routers/mechanics_systems.py` -- `/api/v1/mechanics/systems/skill-check-catalog` (caractéristiques + compétences) ; y ajouter `trait-catalog`.
- `frontend/src/hooks/useSkillCheckCatalog.ts` -- cache de module à imiter pour les traits.
- `frontend/src/components/shared/TraitRequirementsEditor.tsx` -- bug : options = flags ; partagé avec `ChoiceEditor` (panneau historique).
- `frontend/src/components/graph/AttributeSkillTestEditor.tsx` + `utils/attributeSkillTest.ts` -- `resolveCatalogToken` garde un inconnu ; « Caractéristique » y est déjà (popover 20.9).
- `frontend/src/components/scene/mechanics/ChoiceMechanicsPopover.tsx` -- porte d'écriture du test (`isCompleteAttributeSkillTest`).
- `frontend/src/components/graph/conditions/ConditionEditor.tsx` -- trois champs `flagId` à `datalist` (l. ~413–485), react-hook-form.
- `frontend/src/components/scene/mechanics/LineMechanicsPopover.tsx` -- flag POSE (`UNITY_FLAG_PATTERN`), pied d'erreur existant.
- `frontend/src/components/graph/effects/EffectEditor.tsx` -- flags en `<select>` : déjà fermé, ne pas toucher.
- `frontend/src/utils/textCardLayout.ts` `mechanicChipItems` + `components/scene/mechanics/MechanicChips.tsx` -- puces ; marquer sans changer le libellé.
- `frontend/src/utils/dialogueFlagBindings.ts` `parseBindingsFromDocument` -- ids de `dialogueFlags`.
- Lot B : `store/slices/nodeSlice.ts` (`runAsSingleUndoStep`, `runGraphTransaction`), `api/routers/documents.py` (PUT par révision, droits d'écriture), palette `ScenePalette` et « Actions ▾ ».

## Tasks & Acceptance

**Execution (lot A) :**
- [x] `services/trait_gender_aliases.py` -- `gender_aliases(label)` par suffixes (-euse/-eux, -trice/-teur, -esse, -ive/-if, -ète/-et, -elle/-el, -ée/-é, -nte/-nt, -rte/-rt, -ale/-al, et l'inverse pour un libellé masculin du CSV), épicènes sans alias -- une seule dérivation, côté serveur.
- [x] `api/routers/mechanics_systems.py` + `api/schemas/game_systems.py` -- `GET …/trait-catalog` : `{label, aliases, axis, sphere, pole}`.
- [x] `tests/services/test_trait_gender_aliases.py` + `tests/api/test_mechanics_trait_catalog.py` -- table attendue des 60 libellés ; aucun alias ne collisionne avec un autre libellé.
- [x] `frontend/src/api/traitCatalog.ts`, `hooks/useTraitCatalog.ts`, `utils/mechanicsCatalog.ts` -- résolveurs purs `resolveTrait`, `resolveCatalogId` (caractéristique, compétence), `resolveFlag(id, catalogIds, dialogueFlagIds)` : `{known, value}` ou `{unknown, suggestion}` ; message de refus unique par type.
- [x] `TraitRequirementsEditor.tsx` -- options = traits (libellés + alias), brouillon par rangée, refus + « Au catalogue : X », écriture du libellé canonique ; catalogue en échec : saisie libre comme aujourd'hui.
- [x] `AttributeSkillTestEditor.tsx`, `utils/attributeSkillTest.ts`, `ChoiceMechanicsPopover.tsx` -- inconnu = erreur de sous-champ, plus de repli silencieux ; le popover n'écrit qu'un test complet **et** au catalogue.
- [x] `ConditionEditor.tsx`, `LineMechanicsPopover.tsx` -- flag hors catalogue ∪ `dialogueFlags` refusé avec raison (non écrit).
- [x] `MechanicChips.tsx` (+ lecture de la popover) -- puce hors catalogue : style d'avertissement, `title` « hors catalogue des traits », résumé de rangée suffixé.
- [x] Vitest : `utils/mechanicsCatalog.test.ts`, `TraitRequirementsEditor.catalog.test.tsx`, `MechanicChips.test.tsx`, `ChoiceMechanicsPopover` (refus, suggestion, valeur inconnue présente intacte) ; e2e `scene-graph.spec.ts` : « Empatique » refusé, suggestion cliquée, relu par GET.

**Execution (lot B, session suivante) :**
- [ ] `services/mechanics_rename.py` + routes `…/mechanics/rename/preview` et `…/mechanics/rename` -- occurrences (trait, compétence d'un test, flag : conditions, effets, POSE, `dialogueFlags`), cible au catalogue sinon 422, écriture par révision des autres documents, droits vérifiés ; miroir front `utils/mechanicsOccurrences.ts` + fixture partagée.
- [ ] Fenêtre « Renommer une mécanique… » (palette, « Actions ▾ », lien depuis une valeur hors catalogue) : type, de, vers (autocomplété), portée, occurrences, Appliquer ; document courant en une étape d'undo.

**Acceptance Criteria:**
- R21: WHEN l'auteur tape dans un champ trait, compétence, caractéristique ou flag d'un popover de puce, the system shall proposer les valeurs du catalogue (traits avec leurs alias) en autocomplétion.
- R21: WHEN une valeur saisie n'est ni au catalogue ni un alias (ni, pour un flag, dans `dialogueFlags`), the system shall ne pas l'écrire et afficher la raison avec la suggestion la plus proche.
- R21: WHEN un document contient déjà une valeur hors catalogue, the system shall l'afficher, la signaler sur la puce, et l'enregistrer sans erreur au fil des modifications.
- R21 (lot B): WHEN l'auteur applique un renommage, the system shall l'avoir précédé de la liste des occurrences, refuser une cible hors catalogue, et l'annuler par un seul CTRL+Z dans le document courant.

## Implementation Notes

- 2026-12-18, session 1 : **lot A seulement** (approuvé par l'auteur : « Oui, lot A seul ») ; les tâches du lot B restent décochées pour la session suivante. Contraintes du poste : aucune fenêtre de navigateur (Playwright headless uniquement), tout serveur lancé avec `OPENAI_API_KEY` vidée (aucun appel LLM facturé), ne tuer aucun processus qui n'est pas à soi.

## Plan Change Log

- 2026-12-18, lot A : **suggestion** — `rankFuzzyOptions` ne note pas « Empatique » contre « Empathique » (score 0 : ni préfixe ni sous-chaîne) ; la suggestion la prend d'abord, puis, à défaut, la plus petite distance d'édition (Damerau, au plus max(2, ⌈n/3⌉)) sur noms normalisés. Même règle pour traits, caractéristiques, compétences et flags (`utils/mechanicsCatalog.ts`).
- 2026-12-18, lot A : **pieds des popovers** — trait ou flag de condition refusé : « HORS CATALOGUE — NON ENREGISTRÉ » (après « TEST INCOMPLET — NON ENREGISTRÉ », qui l'emporte) ; flag de POSE hors catalogue : « FLAG HORS CATALOGUE — ENREGISTRÉ : X », sur le modèle de « FLAG INVALIDE ». Un test dont une caractéristique ou une compétence est inconnue est « TEST INCOMPLET » (R21-d).
- 2026-12-18, lot A : **catalogue en chargement** — une saisie faite avant l'arrivée du catalogue n'est pas écrite ; elle l'est à l'arrivée si elle est connue (mode « wait » de `useCatalogField`). Catalogue vide ou injoignable : saisie libre (format Unity seul pour un flag).
- 2026-12-18, lot A (revue) : le pied « HORS CATALOGUE » suit le refus affiché ; tant que la saisie commence encore une valeur du catalogue (« Empa », « CADRAN_ »), il dit « SAISIE EN COURS — NON ENREGISTRÉ » (POSE : « SAISIE EN COURS — ENREGISTRÉ : X »). Une caractéristique ou une compétence égale à celle du test déjà au document passe telle quelle (changer le seul DD de `Raison+Rhetorik:8` s'écrit). Un test tapé pendant le chargement du catalogue s'écrit à son arrivée. Rangée de trait refusée : « annuler » prend la place de « Retirer » (board `Graphe`, prop `inconnu`) ; les rangées gardent leur brouillon au retrait d'une voisine.
- 2026-12-18, lot A : **puces** — seules les puces de trait et de test sont marquées « hors catalogue » (`MechanicChipItem.catalog`) ; la puce POSE ne l'est pas, le popover de la réplique signale le flag présent hors catalogue.
- 2026-12-18, lot A : le champ « Flag posé » porte une liste de suggestions (`datalist`) : son rôle ARIA devient `combobox` (tests et e2e mis à jour). Le POSE de l'e2e « lentille Technique » passe de `MET_GRISH` (absent de `FlagCatalog.csv`, désormais refusé) à `CADRAN_EMPORTE`.

## Review Triage Log

Lentille quick, itération 0 (2026-12-18).

| # | Constat | Verdict | Catégorie | Suite |
|---|---|---|---|---|
| 1 | Test tapé pendant le chargement du catalogue des compétences jamais écrit à son arrivée, alors que le pied le dit enregistré | medium | patch | corrigé : revérifié au passage idle/loading → ready/error (`ChoiceMechanicsPopover`), test dans `MechanicChips.test.tsx` |
| 2 | Un test déjà au document avec une partie hors catalogue ne se modifie plus (changer le DD est refusé) — viole « valeur présente gardée » | high | patch | corrigé : `catalogTestValue(value, catalog, storeTest)` accepte une partie égale à celle du document |
| 3 | « HORS CATALOGUE » affiché pendant la frappe d'un préfixe valide | low | patch | corrigé : pied « SAISIE EN COURS — NON ENREGISTRÉ » tant que le refus n'est pas montré (`useFieldFlags`) |
| 4 | Hôtes historiques (`AttributeSkillTestEditor`) écrivent une compétence non normalisée (espaces) | medium | patch | corrigé : partie connue réécrite en id du catalogue, inconnue compactée |
| 5 | Un flag stocké au format invalide reçoit le message « hors catalogue » | low | false | rejeté : le pied « FLAG INVALIDE » existant l'emporte déjà, le message ne trompe pas |
| 6 | Brouillon de `TraitRow` indexé par position : migre vers une autre rangée au retrait | low | patch | corrigé : clés stables en ref |
| 7 | Route absente de `docs/api/api-contracts-api.md` | low | patch | corrigé |
| 8 | `.claude/rules/graph_editor.md` dit encore « seul un test complet s'écrit (`isCompleteAttributeSkillTest`) » | medium | patch | corrigé par la session (règle du harnais, `meta_agent.md`) |
| 9 | Test de collision d'alias en `casefold()` garde les accents | low | patch | corrigé : `_fold` (NFD, marques retirées) |
| 10 | « annuler » placé sous le champ, le board `Graphe` (prop `inconnu`) le met en colonne 3 | low | patch | corrigé : `CatalogCancelButton` à la place de « Retirer » |
| 11 | Suggestion calculée à chaque rendu de chaque puce inconnue | low | patch | corrigé : `isKnownTrait` / `isKnownCatalogId` sans suggestion |
| 12 | `TextCardNode.test.tsx` « test posé » échoue lancé seul (catalogue non préchargé) | medium | patch | corrigé : `await skillCheckCatalogResource.ensureLoaded()` |

## Design Notes

- **Refus « à la saisie »** : tant que la saisie est un préfixe d'une valeur du catalogue, seule la liste s'affiche ; le message de refus vient quand plus rien ne commence ainsi, ou à la sortie du champ / ENTRÉE. Suggestion = `rankFuzzyOptions` (déjà utilisé par `resolveCatalogToken`), sur libellés et alias, alias rendu sous son libellé.
- **Alias écrits sous le libellé du catalogue** : Unity compare des chaînes ; garder « Loyal » referait la faute qu'on veut éviter. Un « Courageux » déjà au document (génération LLM) est lu comme connu, pas signalé.
- **Puce marquée sans changer son texte** : `mechanicChipItems` alimente l'estimation de hauteur des cartes ; l'état « hors catalogue » est calculé au rendu dans `MechanicChips` (hook de catalogue, cache de module), jamais dans le modèle de disposition.
- **Répétition** : trois hooks de catalogue (compétences, traits, flags déjà chargés par `ConditionEditor`) ; on consolide les flags dans un `useFlagCatalog` à cache de module, réutilisé par `ConditionEditor`, `LineMechanicsPopover` et les puces, pour ne pas refaire un `listFlags` par carte.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_trait_gender_aliases.py tests/api/test_mechanics_trait_catalog.py -q` -- expected: vert
- `cd frontend && npx vitest run src/utils/mechanicsCatalog.test.ts src/components/scene/mechanics src/components/shared --reporter=dot` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npx playwright test e2e/scene-graph.spec.ts` -- expected: vert
- `npm run test:premerge` -- expected: vert avant la PR
