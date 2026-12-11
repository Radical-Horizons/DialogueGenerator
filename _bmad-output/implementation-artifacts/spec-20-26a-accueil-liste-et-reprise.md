---
title: 'Story 20.26 lot A — Accueil : liste des scènes et reprise'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '6c600e2e5202e9ac79c91638c84c424d53d744d9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Bibliotheque.dc.html'
  - '{project-root}/.claude/rules/guest_first_auth.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'Accueil provisoire de 20.5 (`SceneHome`) ne montre que le titre, les répliques et la date, et ne dit pas où l'auteur s'était arrêté. La liste du serveur ne donne ni extrait, ni « à valider », ni suites à écrire, ni réponses vides, ni distribution.

**Approach:** Le listing calcule ces agrégats sur chaque fichier lu (donc à jour après chaque enregistrement). Un test miroir les compare aux compteurs du front. `SceneHome` suit le board `Bibliotheque` en vue Liste : totaux, lignes complètes, distribution. Le front garde dans `localStorage` la position où l'auteur a laissé la dernière scène ouverte, et « REPRENDRE » la nomme et y ramène.

## Boundaries & Constraints

**Always:**
- Mêmes définitions que le front : suites à écrire = `count_open_slots` (miroir `scriptCounters().openSlots`, fin voulue exclue) ; réponse vide = texte vide après trim (`choiceIsEmpty`) ; à valider = nœuds `status == "pending"` ; extrait = `line` de `START` (sinon premier nœud), au plus 280 caractères.
- Distribution = fiche `Scenes/{id}.scene.json` (PNJ puis PJ). Sans fiche : `speakers` du listing, avec le rôle PJ si le nom est un `PLAYABLE_CHARACTERS` (`speakerKey`), sinon PNJ.
- La position de reprise n'est jamais écrite dans le document (A4). Stockage refusé : pas de « REPRENDRE », rien ne casse.
- Valeurs du board (tailles, espacements, couleurs par tokens), chiffres en mono, compte nul omis, milliers groupés (`groupThousands`).
- Invité : la liste et « REPRENDRE » se lisent, aucun bouton de création (comportement actuel).

**Never:**
- Barre de filtres, tri, « Aucune scène ne correspond » (lot B) ; collections, sélection multiple, export et validation par lot, journal, redirection `/unity-dialogues` (lot C).
- Bascule COUVERTURES / LISTE (avec 20.20) ; « AVEC PROBLÈMES » et le compte d'erreurs (20.14).
- Aucun nouvel index ni cache serveur : calcul au listing, sur le JSON déjà parsé.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ligne complète | scène avec fiche, 2 nœuds `pending`, 12 réponses vides | « 19 RÉPLIQUES · 2 À VALIDER · 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE … », extrait, distribution PNJ / PJ | N/A |
| Extrait narration | réplique d'ouverture qui commence par `*…*` | didascalie en italique sans-serif, sans guillemets ; sinon la parole entre « » en serif italique | `*` non fermé = texte |
| JSON illisible | fichier corrompu | agrégats `null`, ligne sans comptes ni extrait | listing inchangé (warning) |
| Reprise du jour | dernière scène laissée aujourd'hui à 11:24, réponse 01, issue Réussite, suite vide | « REPRENDRE  Titre — réponse 01 · Réussite, suite à écrire  LAISSÉE À 11:24 › » | N/A |
| Reprise ancienne | laissée un autre jour | « LAISSÉE LE 09/12 À 11:24 » (année ajoutée si autre année) | N/A |
| Reprise périmée | scène supprimée ou absente de la liste | pas de « REPRENDRE » | N/A |
| ↵ | focus hors champ et hors bouton sur l'Accueil, ou sur « REPRENDRE » | ouvre la scène dans la vue où elle a été laissée ; le Script y reprend le chemin gardé | N/A |

</frozen-after-approval>

## Code Map

- `api/routers/unity_dialogues.py:287-402` -- boucle du listing, JSON déjà parsé : y brancher les agrégats et la lecture de la fiche.
- `services/unity_dialogue_search_fields.py` -- helpers du listing (`count_replies`, `extract_speakers_and_text`) : y ajouter `count_scene_aggregates(nodes)` et `extract_excerpt(nodes)`.
- `services/graph_choice_slots.py:91` -- `count_open_slots`, à réutiliser tel quel.
- `services/document_persistence_service.py:35,417` -- `scene_sheet_path`, `_read_scene` : exposer une lecture publique de la fiche.
- `api/schemas/dialogue.py:712` -- `UnityDialogueMetadata` : `excerpt`, `pending_count`, `open_slot_count`, `empty_choice_count`, `cast` (`[{name, role}]`), tous optionnels.
- `frontend/src/types/api.ts:580` -- type miroir.
- `frontend/src/utils/scriptPath.ts:346` -- `scriptCounters` (référence du miroir), `resolveScriptPath`, `stepLink`, `ScriptEnding`.
- `frontend/src/utils/dialogueLineBlocks.ts` -- `parseDialogueLine` pour l'extrait.
- `frontend/src/utils/sceneSheet.ts`, `sceneDramatis.ts` -- `PLAYABLE_CHARACTERS`, `speakerKey`.
- `frontend/src/components/scene/shell/SceneHome.tsx` -- Accueil à compléter (garder l'état vide `Etats` 06 et ses testids).
- `frontend/src/components/scene/shell/sceneRoute.ts:72` -- `formatSceneModified`, `buildSceneHref(id, view)`.
- `frontend/src/components/scene/shell/SceneShell.tsx:379-437,605` -- scène ouverte (`storeHoldsScene`, `view`), montage de `SceneHome`.
- `frontend/src/store/scriptPathStore.ts` -- chemin par scène en `localStorage` : modèle d'accès gardé (try/catch).
- `frontend/src/theme/tokenValues.ts:89` -- `speaker.first/second` pour les pastilles PNJ.
- `tests/fixtures/unity_dialogues/inputs/` -- corpus du test miroir.

## Tasks & Acceptance

**Execution:**
- [x] `services/unity_dialogue_search_fields.py` -- `count_scene_aggregates` (pending, open slots, empty choices) et `extract_excerpt` -- calcul partagé, typé, docstrings.
- [x] `services/document_persistence_service.py` -- `read_scene_sheet(base_dir, document_id)` public (réutilise `_read_scene`) -- lecture de la distribution.
- [x] `api/schemas/dialogue.py`, `api/routers/unity_dialogues.py` -- nouveaux champs, remplis dans la boucle ; `cast` depuis la fiche (`npcs` → PNJ, `pc` → PJ), `null` sans fiche.
- [x] `tests/fixtures/scene_list_aggregates.json` + `tests/services/test_scene_list_aggregates.py` + `frontend/src/__tests__/sceneListAggregates.mirror.test.ts` -- attendus par fichier d'entrée, vérifiés côté serveur et par `scriptCounters` côté front.
- [x] `tests/api/test_unity_dialogues_list_counts.py` -- champs au listing : avec et sans fiche, JSON illisible.
- [x] `frontend/src/types/api.ts` -- champs optionnels.
- [x] `frontend/src/utils/sceneResume.ts` (+ test) -- lecture et écriture gardées de `ui.sceneResume` (`{sceneId, view, at, position}`), libellé de position depuis `resolveScriptPath`, format « LAISSÉE … ».
- [x] `frontend/src/components/scene/shell/SceneShell.tsx` -- tant que la scène est ouverte : enregistrer la reprise quand le chemin, la fin de lecture ou la vue change, et au départ (changement de scène, démontage, `pagehide`).
- [x] `frontend/src/components/scene/shell/SceneHome.tsx` (+ test) -- totaux, « REPRENDRE », lignes (extrait, comptes, date, distribution en colonne de 210 px, sous le texte en dessous de 768 px), ↵.
- [x] `e2e/scene-home.spec.ts` -- ouvrir une scène, revenir à l'Accueil, « REPRENDRE » la nomme, ↵ y ramène.

**Acceptance Criteria:**
- Given aucune scène ouverte, when l'Accueil s'affiche, then on voit « Scènes », « n SCÈNES · n RÉPLIQUES · n SUITES À ÉCRIRE », « Nouvelle scène ALT+N », et pour chaque scène son titre, son extrait, ses comptes, sa date et sa distribution.
- Given un document enregistré qui change ses suites à écrire, when l'Accueil est relu, then le compte suit (listing recalculé, classeur invalidé à l'enregistrement).
- Given le corpus `tests/fixtures/unity_dialogues/inputs`, when serveur et front comptent, then ils rendent les mêmes valeurs (test miroir, A6).
- Given une scène laissée dans la vue Jouer, when on fait ↵ sur « REPRENDRE », then la scène s'ouvre en vue Jouer.

## Design Notes

Le libellé de reprise se calcule à l'enregistrement de la position (document chargé), jamais sur l'Accueil, qui n'a que le listing. Position = `stepLink` de la dernière étape, en minuscules sauf le nom de l'issue (« réponse 01 · Réussite »), puis l'état de la fin de lecture : `slot` → « suite à écrire », `return` → « renvoi vers TITRE », `none` → « fin ». Sans étape : « ouverture ».

Initiales de la distribution : premières lettres des deux premiers mots, élision `l'`/`d'` retirée (« Korga l'Effritée » → KE).

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_list_aggregates.py tests/api/test_unity_dialogues_list_counts.py -q` -- vert.
- `cd frontend && npx vitest run src/__tests__/sceneListAggregates.mirror.test.ts src/utils/sceneResume.test.ts src/components/scene/shell/ --reporter=dot` -- vert.
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur.
- `npx playwright test e2e/scene-home.spec.ts` -- vert.

**Manual checks (if no CLI):**
- Captures Playwright headless de l'Accueil (1440 px et 375 px) comparées au board `Bibliotheque`.

## Implementation Notes

- `cast[].role` vaut `npc` / `pc` (clés de la fiche) ; le front affiche PNJ / PJ. Une fiche sans personnage (`[]`) retombe aussi sur `speakers`.
- Extrait : la coupe serveur (279 caractères + « … ») peut ouvrir une didascalie ; `sceneExcerptView` la referme (même convention que `formatNodeLinePreview`). L'extrait montre les blocs du premier genre seulement (didascalie seule, ou parole seule entre « »).
- Reprise : `SceneResumeRecorder` (composant sans rendu, clé = scène) lit le libellé par sélecteur du store du graphe, n'écrit que si le store tient bien cette scène ; `SceneHome` lit `ui.sceneResume` après montage (la scène quittée l'écrit en se démontant).
- Téléphone (< 768 px, `layout.compact`) : distribution sous le texte, position de reprise sous « REPRENDRE » (retour à la ligne au lieu d'une coupe à 375 px).
- Totaux : « n SUITES À ÉCRIRE » omis quand il vaut 0 ; scènes et répliques toujours montrées. Dans une ligne, le compte de répliques reste toujours montré (premier compte du board), les autres comptes nuls sont omis.

## Spec Change Log

## Review Triage Log

| # | Couche | Constat | Verdict | Preuve / route |
|---|---|---|---|---|
| 1 | verification-gap | Écriture au départ (démontage, `pagehide`) non testée : `at` pourrait rester celui du dernier changement | medium | rien ne lit `at` après un départ dans les tests ; patch (test) |
| 2 | verification-gap | `compact` de `SceneShell` vers `SceneHome` non testé | low | tests à 375 px n'affichent jamais l'Accueil ; patch (test) |
| 3 | blind | Miroir « à valider » : compté dans le test, corpus sans `pending` | low | aucun compte front en production (l'Accueil lit le serveur) ; tests synthétiques serveur ; rejeté |
| 4 | blind | `SCENE_VIEWS` duplique `AVAILABLE_SCENE_VIEWS` | low | correction directe ; patch |
| 5 | blind | 3e PNJ coloré comme le PJ | low | deux tokens de locuteur seulement, libellé PNJ présent ; rare ; rejeté |
| 6 | blind + edge | Distribution sans dédoublonnage (clés React en double) ; pas de plafond | low | doublon réel si la fiche répète un nom ; patch (dédoublonnage par `speakerKey`) ; plafond non demandé, rejeté |
| 7 | blind | Fiche vide → repli sur les locuteurs | false | choix noté dans les Implementation Notes (fiche encore à déduire) |
| 8 | blind | Extrait : blocs du même genre joints, ce qui est entre eux disparaît | medium | « Ah. *Il sourit.* Entrez. » → « Ah. Entrez. » ; patch (première suite de blocs) |
| 9 | edge | Coupe serveur dans une didascalie ouverte après une parole : `*` dans les « » | low | `last.raw` ne commence pas par `*` ; patch (nombre impair de `*`) |
| 10 | blind | Distribution : `aria-label` sur un span sans rôle, nom et rôle collés | low | correction directe ; patch |
| 11 | blind + edge | Recorder : ref écrite au rendu ; `nodes` non tableau écrit « ouverture » | low | correction directe ; patch |
| 12 | blind | Tests manquants : changement de scène, fiche illisible, coupe serveur dans une didascalie | low | fiche illisible : patch (test API) ; le reste couvert par 1 et 9, rejeté |
| 13 | blind | Listing plus coûteux à chaque autosave | low | une lecture de petit fichier par document, à côté du JSON déjà parsé ; non mesuré ; rejeté |
| 14 | blind | Position de reprise ambiguë ou figée | false | libellé défini par la spec (Design Notes) |
| 15 | blind | Invité : « SUITES À ÉCRIRE » montrées | false | compte informatif, aucun champ ni bouton d'écriture |
| 16 | blind | Regex e2e construite sur un id non échappé | low | ids `uniqueE2EDocumentId` sans métacaractère ; rejeté |
| 17 | edge | Vérité Python / JS sur `choices` ou `targetNode` tableau | low | hors schéma Unity (documents validés) ; rejeté |
| 18 | edge | `strip()` et `trim()` n'ont pas le même jeu d'espaces | low | caractères de contrôle seuls dans une réponse : improbable ; rejeté |
| 19 | edge | Fichier avec BOM illisible au listing | low | préexistant (titre et comptes existants lus pareil) ; rejeté |
| 20 | edge | `PermissionError` sur la fiche retire la ligne | low | `_read_scene` attrape `OSError` à la lecture ; `exists()` sous Windows : improbable ; rejeté |
| 21 | edge | Reprise stockée avec une position vide | low | seulement un stockage altéré à la main ; rejeté |
