---
title: 'Story 20.25, lot B — L''écran Fiches du GDD'
type: 'feature'
created: '2026-12-04'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'bf7610f49a4927bfa99d53f3c5fd61d729878cd6'
context:
  - '{project-root}/docs/design/refonte-scene/Fiches.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Hors de la page Générer (que 20.11 retirera), aucun écran ne montre les fiches du GDD : on ne voit ni ce qu'une fiche contient, ni si elle est à jour avec Notion, ni quelles scènes l'utilisent, et une fiche ne se resynchronise pas seule.

**Approach:** Le classeur ouvre l'écran du board `Fiches` (route `/fiches`) : catégories comptées sur disque, liste filtrable groupée « dans les scènes » / « autres », fiche en lecture seule avec son état Notion, « Synchroniser » (`sync-entity`), « UTILISÉE DANS » (nouvel endpoint) et son historique local (`GddEntityHistoryViewer`). Deuxième des trois lots de 20.25 (C : palette).

## Boundaries & Constraints

**Always:**
- **Catégories** : les cinq du board, dans cet ordre — Personnages, Lieux, Objets, Espèces, Communautés (dossiers `personnages`, `lieux`, `objets`, `especes`, `communautes` de `data/GDD_categories/`) ; compte = fiches lues sur disque (aujourd'hui 87, 69, 43, 101, 33 = 333) ; en-tête « FICHES DU GDD — N », pied « N FICHES · 5 CATÉGORIES · LECTURE SEULE · LES FICHES SE MODIFIENT DANS NOTION ».
- **Endpoint liste** `GET /api/v1/gdd-fiches` : par catégorie, chaque fiche (id = `notion_page_id`, nom, type, épithète, état Notion `État`, `Dernière modification`, `synced_at` = date d'écriture du fichier de la fiche) et l'index d'usage (scènes qui la lient). **Endpoint détail** `GET /api/v1/gdd-fiches/{category}/{entry_id}` : faits (relations Notion résolues en noms ; ids inconnus omis) et sections (`section_titles` dans l'ordre, vides omises). Lecture seule, invité autorisé. Faits par catégorie : Personnages ESPÈCE, OCCUPATION, ÂGE, PRONOMS, COMMUNAUTÉS, LIEUX DE VIE ; Lieux TYPE, RÔLE, TAILLE, COMMUNAUTÉS PRÉSENTES, ESPÈCES PRÉSENTES ; Objets TYPE, TAILLE, CRÉÉ PAR, LIEUX DE PRÉSENCE ; Espèces TYPE, RÈGNE, ESPÉRANCE DE VIE ; Communautés TYPE, CLASSE SOCIALE, LIEUX DE VIE, LANGUES ; champ vide omis.
- **UTILISÉE DANS** : une scène utilise une fiche si sa fiche de scène (`Scenes/{id}.scene.json`) la cite en PNJ, PJ, lieu ou fiche liée, par `entryId`, sinon par nom et catégorie ; seuls les dialogues que l'utilisateur peut lister (`can_list`) ; ligne = titre, « RÔLE · N RÉPLIQUES » (nœuds à réplique non vide), lien vers `/scene?scene=<id>` ; aucune scène → « Aucune scène ne l'utilise encore. Les scènes qui lient cette fiche s'afficheront ici. » Liste : « DANS LES SCÈNES — n » puis « AUTRES <CATÉGORIE> — n », chaque ligne « TYPE · N SCÈNES ».
- **Filtre** : sur nom, épithète, occupation et type, sans accents ni casse ; aucune correspondance → message du board.
- **Synchro** : « NOTION · <ÉTAT> » en tête ; ligne « NOTION · SYNCHRONISÉE LE <synced_at> · MODIFIÉE DANS NOTION LE <date> » ; « Synchroniser » appelle `sync-entity` (nom, fichier de catégorie), affiche « SYNCHRONISATION… », puis recharge liste et fiche ; échec → message en ligne, fiche inchangée. Invité : bouton absent ; serveur : `sync-entity` refusé à l'invité (`require_non_guest`).
- **Fiche** : sections bornées à 520 px avec « Lire la fiche entière · N SECTIONS » quand elles débordent ; historique (`GddEntityHistoryViewer`, replié) sous les sections ; aucune sélection, aucun champ éditable.
- **Navigation** : URL `/fiches?cat=<dossier>&fiche=<id>` ; défaut Personnages et la première fiche du premier groupe. Classeur : lien « Fiches du GDD » au-dessus d'« Usage et coûts » ; colonne gauche de l'écran : « ‹ Toutes les scènes » (`/scene`), « Fiches du GDD » courant, « Usage et coûts », sans « Profils d'auteur » ni « Réglages » (20.27). Pas de champ CTRL+K (lot C).
- Libellés, couleurs et dimensions du board ; < 1024 px, les colonnes s'empilent sans défilement horizontal.

**Never:** palette CTRL+K (lot C) ; écrire dans le GDD autrement que par `sync-entity` ; sélectionner une fiche pour le contexte ; appeler Notion ailleurs que sur « Synchroniser » ; toucher la page Générer.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu | Erreur |
|---|---|---|---|
| Ouvrir depuis le classeur | écrivain | `/fiches`, Personnages 87, première fiche | — |
| Fiche liée dans une scène | Grish PNJ d'une scène | groupe DANS LES SCÈNES, « 1 SCÈNE », UTILISÉE DANS : titre, « PNJ · 19 RÉPLIQUES » | — |
| Scène privée d'un autre | `can_list` faux | absente de UTILISÉE DANS | — |
| Synchroniser | écrivain | SYNCHRONISATION…, fiche rechargée | échec : message, fiche intacte |
| Invité | guest | lecture, pas de « Synchroniser » | `sync-entity` 403 |
| Filtre sans résultat | « zzz » | message du board, compteur 0 | — |
| Fiche absente | `fiche` inconnu dans l'URL | première fiche de la catégorie | — |

</frozen-after-approval>

## Code Map

- `services/gdd_loader.py` (`_categories_path`, `load_category` l.287, `load_shard_json_records` l.170) -- lecture des cinq dossiers ; nouveau `services/gdd_fiches_service.py` (résumés, faits, sections, `synced_at` par mtime du fichier, index d'usage).
- `services/document_persistence_service.py:28-44,417` (`scene_sheet_path`, `_read_scene`) ; `api/routers/unity_dialogues.py:196-245` (glob des documents, `can_list`) -- index d'usage.
- `api/routers/gdd_notion_sync.py:238` (`sync-entity`), `api/schemas/gdd_notion_sync.py:123` ; `api/dependencies.py:241` (`require_non_guest`) ; montage des routeurs `api/main.py:801`.
- Front : `App.tsx:145` (route), `components/scene/shell/SceneBinder.tsx:230` (nav « Autour des scènes »), `components/context/GddEntityHistoryViewer.tsx` (props `categoryStem`, `entityName`), `theme/` (tokens du board : `redesignHairline`, `redesignFont`, `redesignText`), garde invité comme `SceneShell.tsx:155`.

## Tasks & Acceptance

**Execution:**
- [x] `services/gdd_fiches_service.py`, `api/routers/gdd_fiches.py`, `api/schemas/gdd_fiches.py`, `api/main.py` -- liste, détail, usage.
- [x] `api/routers/gdd_notion_sync.py` -- `require_non_guest` sur `sync-entity`.
- [x] `tests/api/test_gdd_fiches.py` -- comptes, faits résolus, sections, usage (rôles, `entryId`/nom, `can_list`, répliques), 404, invité refusé à la synchro.
- [x] `frontend/src/api/gddFiches.ts`, `types/` -- client.
- [x] `frontend/src/components/fiches/` (`GddFichesPage` + colonnes), `App.tsx`, `SceneBinder.tsx` -- écran et lien.
- [x] Vitest -- matrice : groupes, filtre, synchro (succès, échec, invité), fiche inconnue, liens.
- [x] `e2e/gdd-fiches.spec.ts` -- depuis le classeur d'une scène seedée : écran, compte, fiche liée, UTILISÉE DANS mène à la scène (sans Synchroniser).
- [x] README § 13 (ligne « Colonne Contexte GDD » : écran ☑ avec la spec e2e), `deferred-work.md` (retirer le lot B), `sprint-status.yaml` (reste `in-progress`).

**Acceptance Criteria:**
- Given une scène qui lie une fiche, when on ouvre Fiches du GDD et cette fiche, then UTILISÉE DANS montre la scène et son lien rouvre la scène.
- Given l'écran, then rien n'est modifiable ni sélectionnable pour le contexte.

## Implementation Notes

- Choix d'implémentation hors spec : suffixe « Nuées » aussi pour ESPÉRANCE DE VIE ; mentions Notion des sections résolues en noms, PDF/embeds/images retirés (`clean_notion_markup`) ; ligne « Aussi appelé » (alias, board) ; bord du champ = `inputBorder` de la charte.
- Preuve navigateur (1440 px) : la date « MODIFIÉE DANS NOTION » était coupée par une ellipse ; la ligne de synchro passe désormais à la ligne. 375 px : aucun défilement horizontal.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|---|
| 1 | edge | Synchro de A puis B : la fin de A efface l'état de B | medium | `runSync` fait `setSync({ficheId: A…})` sans comparer l'état courant | patch |
| 2 | edge + blind | `sync-entity` résout par nom flou : une autre fiche peut être réécrite en silence | medium | `notion_page_id` de la réponse jamais comparé à `selected.id` | patch |
| 3 | edge | Fiche sans `notion_page_id` : clé vide partagée | low | `_load` n'exige que `Nom` ; correction directe | patch |
| 4 | edge | Nom fait d'espaces / référence sans nom | low | `Nom` vide déjà exclu ; espaces seuls non rencontrés | rejet |
| 5 | edge | Fichier supprimé entre glob et stat → 500 | low | course rare pendant une synchro, garde à ajouter | rejet |
| 6 | edge | `can_list` lève autre chose qu'OSError/ValueError | low | aucune telle exception montrée ; `except Exception` proscrit | rejet |
| 7 | edge + blind | Débordement mesuré seulement au changement de fiche (largeur, police) | medium | `useLayoutEffect(..., [detail])` | patch |
| 8 | edge | Section sans titre ignorée | maybe-false | à vérifier : clés de `sections` absentes de `section_titles` sur disque ; au pire low | rejet |
| 9 | blind | `/sync` et les autres POST de la synchro restent ouverts à l'invité | medium | antérieur à la story | report |
| 10 | blind | Aucun test qu'un écrivain passe encore `sync-entity` | low | seul le 403 invité est testé ; correction directe : un test | patch |
| 11 | blind | Liste et détail relisent tout le GDD et les scènes à chaque requête | medium | 0,2–0,4 s mesurés ; pas de cache d'usage | report |
| 12 | blind | Dates Notion en UTC tronqué, synchro en heure locale | low | `formatNotionDate` coupe l'ISO ; correction directe | patch |
| 13 | blind | Point vert même « JAMAIS SYNCHRONISÉE » | low | `notionToneColor('ok')` hors synchro ; correction directe | patch |
| 14 | blind | `synced_at` = mtime faux après un `git pull` | medium | accepté en Design Notes pour un checkout ; un horodatage écrit par la synchro le rendrait fiable | report |
| 15 | blind | Historique ouvert pas rafraîchi après Synchroniser | low | état local de `GddEntityHistoryViewer` ; correction directe : clé sur `synced_at` | patch |
| 16 | blind + gap | Tests manquants : sections bornées / « Lire la fiche entière », erreurs liste/détail, `clean_notion_markup` (tableaux, images, mention inconnue) | medium | aucun test ne mesure le débordement (jsdom) | patch |
| 17 | blind | Message « aucun résultat » ne cite pas le type | false | texte exact du board | rejet |
| 18 | blind | `aria-pressed` et compteur `aria-hidden` | false | sémantique du board | rejet |
| 19 | blind | `role` typé `str` ; homonymes fusionnés | low | `Literal` : correction directe ; homonymes rares | patch (Literal), rejet (homonymes) |
| 20 | blind | `cat` invalide gardé dans l'URL | low | affichage correct (Personnages), lien copié seul touché | rejet |
| 21 | gap | Route `/fiches` et `can_list` réel non vérifiés par les gates | medium | e2e hors gate ; mock ignore utilisateur et chemin | patch |
| 22 | gap | Filtre sur le seul type non testé | low | `rêveur` trouve aussi par l'épithète | patch |

## Design Notes

- `synced_at` = mtime du fichier de la fiche : c'est le dernier écrit de la synchro (seule écriture de ces fichiers) ; dans un checkout git il vaut la date du checkout, accepté.
- Usage par les seules fiches de scène : un dialogue sans fiche (import ancien) n'apparaît pas, comme dans la génération du graphe.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_gdd_fiches.py -q` -- vert
- `cd frontend && npx vitest run src/components/fiches --reporter=dot` -- vert
- `npm --prefix frontend run typecheck`, `lint` -- zéro erreur ; `npm run test:premerge` -- vert ; `npx playwright test e2e/gdd-fiches.spec.ts` -- vert

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px et 390 px : classeur → Fiches, catégories, filtre, fiche, UTILISÉE DANS, historique.
