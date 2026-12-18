---
title: 'Mécanique tirée des catalogues (20.19)'
type: feature
ticket: '19'
created: '2026-12-18'
status: built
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
- [x] `services/mechanics_rename.py` + routes `…/mechanics/rename/preview` et `…/mechanics/rename` -- occurrences (trait, compétence d'un test, flag : conditions, effets, POSE, `dialogueFlags`), cible au catalogue sinon 422, écriture par révision des autres documents, droits vérifiés ; miroir front `utils/mechanicsOccurrences.ts` + fixture partagée.
- [x] Fenêtre « Renommer une mécanique… » (palette, « Actions ▾ », lien depuis une valeur hors catalogue) : type, de, vers (autocomplété), portée, occurrences, Appliquer ; document courant en une étape d'undo.

**Acceptance Criteria:**
- R21: WHEN l'auteur tape dans un champ trait, compétence, caractéristique ou flag d'un popover de puce, the system shall proposer les valeurs du catalogue (traits avec leurs alias) en autocomplétion.
- R21: WHEN une valeur saisie n'est ni au catalogue ni un alias (ni, pour un flag, dans `dialogueFlags`), the system shall ne pas l'écrire et afficher la raison avec la suggestion la plus proche.
- R21: WHEN un document contient déjà une valeur hors catalogue, the system shall l'afficher, la signaler sur la puce, et l'enregistrer sans erreur au fil des modifications.
- R21 (lot B): WHEN l'auteur applique un renommage, the system shall l'avoir précédé de la liste des occurrences, refuser une cible hors catalogue, et l'annuler par un seul CTRL+Z dans le document courant.

## Implementation Notes

- 2026-12-18, session 1 : **lot A seulement** (approuvé par l'auteur : « Oui, lot A seul ») ; les tâches du lot B restent décochées pour la session suivante. Contraintes du poste : aucune fenêtre de navigateur (Playwright headless uniquement), tout serveur lancé avec `OPENAI_API_KEY` vidée (aucun appel LLM facturé), ne tuer aucun processus qui n'est pas à soi.
- 2026-12-18, session 2 : **lot B** (contenu approuvé par l'auteur le 2026-12-18, fenêtre comprise), branche empilée sur celle du lot A (`6a0b72fa1`) ; le diff du lot B se lit depuis ce commit. Mêmes contraintes du poste. Deux points mineurs du lot A à régler s'ils restent petits (sinon les laisser dans `deferred-work.md`) : marquer la puce POSE « hors catalogue » comme les puces de trait et de test (`MechanicChipItem.catalog`, sans changer son libellé) ; une saisie faite puis abandonnée par ÉCHAP avant l'arrivée d'un catalogue lent ne doit pas être écrite à l'arrivée (abandon = rien d'écrit, la valeur du store reste).

### Lot B — conception (session 2)

**Occurrences** (une seule définition serveur, `services/mechanics_rename.py`, miroir `frontend/src/utils/mechanicsOccurrences.ts`, attendus partagés `tests/fixtures/mechanics_occurrences.json` relus par pytest **et** Vitest, sur le modèle de `tests/fixtures/scene_slot_scopes.json`) :
- `trait` : `choices[].traitRequirements[].trait`.
- `skill` : la partie compétence de `test` (`Caractéristique+Compétence:DD`), sur la réponse (`choices[].test`) et sur le nœud (`nodes[].test`) ; caractéristique et DD intacts.
- `flag` : `flagId` des atomes de `visibilityConditions` (nœud et réponse), `flagId` des atomes de `choiceEffects`, `consequences.flag` (POSE), `dialogueFlags[].flagId` (déclaration). Si la cible est déjà déclarée dans `dialogueFlags`, la déclaration renommée disparaît (pas de doublon) au lieu d'être réécrite.
- Comparaison casse et accents ignorés (même pliage que `utils/mechanicsCatalog.ts`), espaces de bord retirés. Chaque occurrence : `document_id`, titre du dialogue, `node_id`, extrait de la réplique (ou titre), `choice_index` + `choice_key` (`choiceKeyOf`) si réponse, `field` (`trait` | `test` | `condition` | `effect` | `pose` | `declaration`), `path` JSON.

**Cible** : canonisée par le catalogue (`trait` : libellé ou alias ⇒ libellé ; `skill` : id de `SkillCatalog.csv` ; `flag` : id de `FlagCatalog.csv`) ; absente ⇒ 422 `MECHANIC_TARGET_NOT_IN_CATALOG` avec la suggestion ; `de` vide ou égal à la cible ⇒ 422.

**Routes** (`api/routers/mechanics_systems.py` ou routeur voisin sous `/api/v1/mechanics`) : `POST …/rename/preview` `{kind, from, to, scope: "document"|"all", document_id, exclude_document_id?}` ⇒ cible canonique, occurrences, et par document `{document_id, title, count, revision, writable}` (documents listables par l'utilisateur seulement, `can_list` / `capabilities`) ; aucune écriture. `POST …/rename` même corps + `revisions: {document_id: revision}` de l'aperçu ⇒ écrit chaque document **modifiable** par `DocumentPersistenceService.write_document` (révision de l'aperçu, `must_exist`) ; résultat par document `renamed` | `conflict` (révision changée depuis l'aperçu : non écrit, dit) | `forbidden` (lecture seule : listé, non modifié) | `unchanged`. Le document ouvert (`exclude_document_id`) n'est **jamais** écrit par le serveur : le front le renomme dans le store. Invité : 403. Les deux routes sont lues par le serveur sans aucun appel LLM. Contrat dans `docs/api/api-contracts-api.md`.

**Document courant** : renommé par le front dans le store, en **une seule étape d'undo** (`runAsSingleUndoStep` autour de mutations du store qui passent par `runGraphTransaction`), à partir des occurrences calculées par le miroir sur l'état du store (frappes non encore enregistrées comprises) ; l'autosave l'enregistre. ⚠️ Le snapshot d'undo (`undoSlice`) ne contient que nœuds, arêtes, document et layout, pas `dialogueFlagBindings` : l'y ajouter (restauré à l'undo/redo, `flagsDirty`), sinon CTRL+Z laisserait la déclaration renommée.

**Fenêtre « Renommer une mécanique… »** (`components/scene/mechanics/RenameMechanicWindow.tsx`, sur `SceneWindow`) : Type (Trait / Compétence / Flag), De (texte ; liste des valeurs présentes dans la scène), Vers (autocomplété depuis le catalogue du type, refus à la saisie comme au lot A via `useCatalogField` / `CatalogRefusal`), Portée (Cette scène / Toutes les scènes), liste des occurrences groupées par dialogue (dialogue, réplique, réponse, champ ; « lecture seule — non modifiée » pour un document non modifiable), compte en mono, bouton **Appliquer** (le seul plein), désactivé sans occurrence ou cible refusée. Après application : résumé (« n occurrences renommées dans k scènes », conflits et lectures seules dits) et la fenêtre se ferme sur ÉCHAP / Fermer. Entrées : palette (« Renommer une mécanique… »), « Actions ▾ » (`useGraphToolbarMenuItems`), et lien « Renommer… » à côté d'une valeur hors catalogue déjà au document (pied « ; gardé tel quel. » des popovers), qui préremplit type et De. Jamais invité, lecture seule ni téléphone (`useScenePhone`).

**Tests** : pytest service (fixture partagée, 422, merge de `dialogueFlags`, conflit de révision, document en lecture seule non modifié) et API ; Vitest miroir (même fixture), renommage store en une étape d'undo (CTRL+Z rend tout, déclaration comprise), fenêtre (occurrences, refus de cible, Appliquer) ; e2e `scene-graph.spec.ts` ou spec dédiée : renommer `Empatique` → `Empathique` dans la scène, relu par GET, puis CTRL+Z.

## Plan Change Log

- 2026-12-18, lot A : **suggestion** — `rankFuzzyOptions` ne note pas « Empatique » contre « Empathique » (score 0 : ni préfixe ni sous-chaîne) ; la suggestion la prend d'abord, puis, à défaut, la plus petite distance d'édition (Damerau, au plus max(2, ⌈n/3⌉)) sur noms normalisés. Même règle pour traits, caractéristiques, compétences et flags (`utils/mechanicsCatalog.ts`).
- 2026-12-18, lot A : **pieds des popovers** — trait ou flag de condition refusé : « HORS CATALOGUE — NON ENREGISTRÉ » (après « TEST INCOMPLET — NON ENREGISTRÉ », qui l'emporte) ; flag de POSE hors catalogue : « FLAG HORS CATALOGUE — ENREGISTRÉ : X », sur le modèle de « FLAG INVALIDE ». Un test dont une caractéristique ou une compétence est inconnue est « TEST INCOMPLET » (R21-d).
- 2026-12-18, lot A : **catalogue en chargement** — une saisie faite avant l'arrivée du catalogue n'est pas écrite ; elle l'est à l'arrivée si elle est connue (mode « wait » de `useCatalogField`). Catalogue vide ou injoignable : saisie libre (format Unity seul pour un flag).
- 2026-12-18, lot A (revue) : le pied « HORS CATALOGUE » suit le refus affiché ; tant que la saisie commence encore une valeur du catalogue (« Empa », « CADRAN_ »), il dit « SAISIE EN COURS — NON ENREGISTRÉ » (POSE : « SAISIE EN COURS — ENREGISTRÉ : X »). Une caractéristique ou une compétence égale à celle du test déjà au document passe telle quelle (changer le seul DD de `Raison+Rhetorik:8` s'écrit). Un test tapé pendant le chargement du catalogue s'écrit à son arrivée. Rangée de trait refusée : « annuler » prend la place de « Retirer » (board `Graphe`, prop `inconnu`) ; les rangées gardent leur brouillon au retrait d'une voisine.
- 2026-12-18, lot A : **puces** — seules les puces de trait et de test sont marquées « hors catalogue » (`MechanicChipItem.catalog`) ; la puce POSE ne l'est pas, le popover de la réplique signale le flag présent hors catalogue.
- 2026-12-18, lot A : le champ « Flag posé » porte une liste de suggestions (`datalist`) : son rôle ARIA devient `combobox` (tests et e2e mis à jour). Le POSE de l'e2e « lentille Technique » passe de `MET_GRISH` (absent de `FlagCatalog.csv`, désormais refusé) à `CADRAN_EMPORTE`.
- 2026-12-18, lot B : **routeur** — routes dans un routeur voisin, `api/routers/mechanics_rename.py` (`/api/v1/mechanics/rename`), schémas `api/schemas/mechanics_rename.py` ; orchestration `MechanicsRenameService` dans `services/mechanics_rename.py`. Statut supplémentaire `missing` (document de l'aperçu disparu ou devenu non listable). Second code 422 `MECHANIC_RENAME_SOURCE_INVALID` (« de » vide ou égal à la cible), distinct de `MECHANIC_TARGET_NOT_IN_CATALOG`.
- 2026-12-18, lot B : **cible d'un flag** — seule `FlagCatalog.csv` fait foi pour la cible (serveur et fenêtre) : un flag déclaré par le seul dialogue n'est pas une cible de renommage. Le refus à la saisie de « Vers » reprend `CatalogRefusal` et les résolveurs du lot A, mais pas `useCatalogField`, qui écrit au store : la fenêtre garde sa saisie locale et n'écrit qu'à Appliquer.
- 2026-12-18, lot B : **scène ouverte** — renommée par `store/utils/renameMechanic.ts` (`renameMechanicInStore`) via les actions existantes (`updateChoiceMechanics`, `updateNodeMechanics`, `updateNode` pour le test d'un nœud, `setDialogueFlagBindings`) dans un seul `runAsSingleUndoStep`, encadré de `endFieldEditBurst` (une frappe qui suit ouvre sa propre étape). Le snapshot d'undo ne porte `dialogueFlagBindings` que si l'étape les a changées (`GraphSnapshot.dialogueFlagBindings?`) : une étape ordinaire ne revient pas sur le panneau des flags.
- 2026-12-18, lot B : **entrées** — « Actions ▾ » publie déjà ses commandes dans la palette en scène : une seule description (`rename-mechanic`) donne le menu et la palette. Droit d'ouvrir posé par `SceneShell` (`lotDrawerAllowed` : ni invité, ni lecture seule, ni téléphone, scène chargée) dans `store/renameMechanicStore.ts`. Lien « Renommer… » dans `CatalogRefusal` pour une valeur présente de type trait, compétence ou flag (jamais caractéristique ni saisie refusée).
- 2026-12-18, lot B : **points mineurs du lot A** — POSE hors catalogue marqué dans le pied technique (`data-out-of-catalog`, filet pointillé, titre « hors catalogue des flags », libellé inchangé ; flag déclaré par le dialogue = connu). ÉCHAP pendant le chargement d'un catalogue lent : déjà sans écriture (le popover fermé emporte son brouillon), prouvé par `TextCardNode.escapeWhileCatalogLoading.test.tsx` ; aucun correctif nécessaire.
- 2026-12-18, lot B (revue) : **test d'une réplique** — `updateNode` passe par `updateDialogueNodeInDocumentSoT`, qui ignore `data.test` : la compétence d'un test porté par la réplique n'était jamais renommée. `NodeMechanicsField` accepte `'test'` (`normalizeNodeMechanicValue` : chaîne nettoyée, vide = retiré) et le renommage l'écrit par `updateNodeMechanics`. Réponse du store retrouvée par `choice_index` (une réponse sans `choiceId` n'a pas la même clé dans le document d'enregistrement) ; seules les écritures acceptées comptent. Repli du focus à la fermeture de la fenêtre (`focusSceneFallback` : carte sélectionnée, sinon « Actions ▾ », sinon l'en-tête de scène).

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

Lot B — lentille quick, itération 0 (2026-12-18), diff depuis `6a0b72fa1`. Avant la revue, la session a déjà corrigé : routes en `asyncio.to_thread` (lecture de toutes les scènes hors de la boucle), dialogue illisible à l'application ⇒ `missing` au lieu d'une 500.

| # | Constat | Verdict | Catégorie | Suite |
|---|---|---|---|---|
| B1 | `renameMechanicInStore` cherche la réponse par la clé du document d'enregistrement (`choice_<id>_<i>` posé par `graphToDocument`) alors que le store garde `__idx_<i>` pour une réponse sans `choiceId` : trait, test, condition, effet non renommés | medium | patch | vérifié (`documentToGraph.ts` l. 272, `choiceKeyOf`) ; résoudre la réponse du store par `choice_index` |
| B2 | Le compte rendu « n occurrences renommées » compte aussi les écritures refusées par l'action du store | low | patch | compter les seules occurrences dont l'écriture a réussi |
| B3 | Branche « test d'un nœud » (`updateNode`) sans test | low | patch | test ajouté |
| B4 | Exclusion de la scène ouverte par égalité exacte d'id | maybe-false | patch | ids venus du même listing ; si la casse différait, la scène serait renommée deux fois sans dommage (409 adopté) ; comparaison sans casse (Windows), correction directe |
| B5 | Renommer un flag vers un flag du catalogue d'un autre type (bool → compteur) garde atomes et déclaration de l'ancien type | low | reject | geste rare (on renomme une faute vers le flag voulu, de même type) ; les validateurs du brouillon et l'export strict le signalent déjà ; le refuser ajouterait une branche et un code d'erreur |
| B6 | `LineMechanicsFooter` appelle `resolveFlag` (suggestion comprise) à chaque rendu de chaque carte technique | low | patch | test connu/inconnu sans suggestion, comme `isKnownCatalogId` |
| B7 | Fenêtre fermée : le focus tombe sur `<body>` quand l'ouvreur (popover, menu) a disparu, contrairement au commentaire du store | medium | patch | repli de focus sur un élément stable de la scène |
| B8 | Refus de « Vers » (flag) : le message cite « les flags du dialogue », qui ne sont pas une cible admise | low | patch | message propre à la cible du renommage |
| B9 | Espacements hors échelle (3, 18, 120 + 9) et chiffres en sans-serif dans la fenêtre | low | patch | échelle 5/9/14/20/34, chiffres en mono |
| B10 | Docstrings et annotations manquantes (règle `python.md`) | low | patch | ajoutées |
| B11 | `get_flag_catalog_service` recopié ; CSV des catalogues lus sur la boucle | low | patch | réutiliser le fournisseur existant ; catalogue chargé dans le même `to_thread` |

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
- Lot B : `node scripts/getPythonPath.js -m pytest tests/services/test_mechanics_rename.py tests/api/test_mechanics_rename.py -q` -- expected: vert
- Lot B : `cd frontend && npx vitest run src/utils/mechanicsOccurrences.test.ts src/components/scene/mechanics src/__tests__/graphStore.renameMechanic.test.ts src/__tests__/TextCardNode.poseOutOfCatalog.test.tsx src/__tests__/TextCardNode.escapeWhileCatalogLoading.test.tsx src/__tests__/GraphEditorHeader.palette.test.tsx --reporter=dot` -- expected: vert
- Lot B : `E2E_API_PORT=4343 E2E_WEB_PORT=3100 OPENAI_API_KEY= npx playwright test e2e/scene-rename-mechanic.spec.ts --project=chromium` -- expected: vert
