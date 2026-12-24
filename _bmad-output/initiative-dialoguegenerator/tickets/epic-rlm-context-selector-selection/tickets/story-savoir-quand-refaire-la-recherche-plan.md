---
title: 'Savoir quand refaire la recherche'
type: feature
ticket: '6'
created: '2026-12-24'
status: done
baseline_revision: '5856345012fbae14e21bf835a5c753fbd9f270e0'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
  - _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/field_classification.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R1

**Problem:** Une recherche gardée continue de servir quand la scène a changé, sans que rien ne le dise. Une fiche choisie retirée du GDD disparaît du prompt en silence. Une fiche modifiée peut repartir avec son ancien texte : un cache du serveur ne regarde pas le contenu.

**Approach:** Le front compare la fiche de scène aux valeurs du lancement, champ par champ. Le serveur dit, sans modèle, quelles fiches choisies ont disparu et lesquelles n'ont plus leurs sections. Le tiroir et la barre d'état le montrent ; seul l'auteur relance.

**Décisions**

- **Comparaison :** PNJ, PJ et lieu par id de page si les deux côtés en ont un, sinon par nom (casse et accents ignorés). L'ordre des PNJ et des tons ne compte pas. Dans le brief, espaces et `@` de mention ne comptent pas.
- **Recherche ancienne :** une valeur du lancement absente ou illisible n'est pas comparée ; elle ne signale rien.
- **Garder, écarter, remettre, passer en COMPLET, lier une fiche :** ne périment rien. Ces gestes règlent le résultat, ils ne changent pas la scène.
- **Fiche gardée disparue, avec une recherche :** comme une fiche choisie. Mention, nom, INTROUVABLE, omise de l'envoi. La relance ne l'impose plus et la retire des gardées.
- **Fiche gardée disparue, sans recherche :** ligne INTROUVABLE, omise de l'envoi, aucune mention puisqu'il n'y a rien à refaire.
- **« retirer »** sur une ligne INTROUVABLE l'enlève de la recherche et des gardées, sans la ranger dans ÉCARTÉES. La mention tombe si c'était la seule cause.
- **Fiche renommée dans le GDD :** retrouvée par son id, ce n'est pas une perte. Fiche écartée ou fiche de l'auteur disparue : rien de plus qu'aujourd'hui.
- **Sections toutes disparues :** extrait habituel envoyé, page système comprise ; la ligne montre EXTRAIT et le dit. Ne périme pas : la fiche existe encore. COMPLET l'emporte toujours.
- **Contrôle en échec ou en attente :** aucune mention de fiche perdue. Jamais de fausse alerte.
- **Lecteur et invité :** lignes INTROUVABLE, sans mention ni marque : ils ne peuvent pas relancer.
- **Affichage :** pendant une recherche, le tiroir montre son avancement à la place de la mention. Tant qu'elle est à refaire, les raisons remplacent le bilan AJOUTÉES / PARTIES.

## Boundaries & Constraints

**Always:** Signaler n'appelle jamais le modèle. Aucune recherche ne part seule. Une synchro qui ne retire rien aux fiches choisies ne signale rien. Une recherche à refaire reste envoyée. Une scène sans recherche ni fiche gardée envoie le même contexte qu'avant, octet pour octet. Écran conforme au board `Contexte` (`perime`).

**Never:** Téléphone. Réglage du modèle de recherche. Alerte « GDD modifié » des répliques déjà écrites (`gdd-content-fingerprint`) : signaler en suite. Changer le repli de sections de `ContextFieldManager` pour les scènes sans recherche. Appel facturé hors de l'accord de l'auteur.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R1 | Chaque cause | Brief, PNJ, PJ, lieu, tons changés un par un | « RECHERCHE À REFAIRE », raison exacte, marque « À REFAIRE » | — |
| R1 | Retour | Valeur d'origine remise | Ni mention ni marque | — |
| R1 | Sans effet | Titre, réplique, fiche liée, garder, écarter, COMPLET | Rien | — |
| R1 | Recherche ancienne | `start` absent ou partiel | Rien pour les champs manquants | — |
| R1 | Toujours utilisée | Recherche à refaire | Fiches dans le prompt | — |
| R1 | Fiche disparue | Choisie, ou gardée sous une recherche | Mention avec son nom, INTROUVABLE, hors du compte | Génération sans elle, sans erreur |
| R1 | Gardée disparue sans recherche | — | INTROUVABLE seul | Idem |
| R1 | Sections disparues | Aucune section choisie restante, mode `full` ou `excerpt`, fiche ou page système | Extrait habituel | Une seule reste : elle seule part |
| R1 | Fiche à jour | Section choisie modifiée, GDD rechargé | Nouveau texte à la génération suivante | — |
| R1 | Synchro sans perte | Autre fiche retirée | Rien | — |

</frozen-after-approval>

## Code Map

**Serveur**
- `services/scene_search_context.py` `merge_scene_search` -- omet déjà les fiches absentes ; y tirer `fiche_status` (absentes, sections disparues), partagé par la fusion et la route. `_sent_as` : revenir à l'extrait
- `services/context_field_manager.py` `_resolve_filtered_fields` -- repli `full` ⇒ fiche entière : **ne pas changer** ; exposer son test « filtre périmé »
- `services/selected_context_service.py` -- `usual_excerpt_fields`, `_usual_page_fields` à réutiliser ; `_system_fields` n'envoie que `Nom` si les sections ont disparu
- `services/context_organizer.py:508` -- `_ORGANIZE_JSON_CACHE` : clé sans contenu, jamais vidée ⇒ ancien texte après une synchro
- `services/gdd_context_refresh.py` -- rechargement après synchro ; cache précompilé déjà protégé par `compute_content_hash`
- `api/routers/graph_cost.py` `_estimate_cost_cache` -- 60 s, estimation seule : laisser
- `api/routers/context_select.py`, `api/schemas/context_selection.py` -- route `POST /context/select-context/status`
- `core/llm/llm_client.py` `DummyLLMClient.run_tool_turn` -- lève toujours : jouer un script

**Front**
- `types/sceneSearch.ts` (`SceneSearchStart`), `utils/sceneSearchRequest.ts` (`searchStartOf`, hints), `utils/sceneSheet.ts` (`speakerKey`, `sceneTones`, `stripBriefMentions`)
- `utils/sceneFicheChoices.ts` -- seule à écrire les choix ; `withNewSearch`
- `store/sceneSearchStore.ts` -- `start`, `erase` ; `hooks/useSceneReplyEstimate.ts` -- `countContextFiches`
- `components/scene/shell/` : `SceneContextSearch.tsx` (grille de `ChangesSinceLastSearch` à réutiliser), `SceneContextSections.tsx`, `contextFicheRows.ts`, `SceneStatusBar.tsx`, `SceneShell.tsx`

## Tasks & Acceptance

**Execution:**
- [x] `services/context_organizer.py` -- empreinte du contenu dans la clé du cache ; test d'abord rouge ; **commit séparé**
- [x] `scene_search_context.py`, `selected_context_service.py`, `context_field_manager.py` -- état des fiches, extrait habituel ; puis comparer les prompts : **60 / 60 avant l'interface**
- [x] `context_select.py`, schémas -- route d'état, sans modèle, ouverte au lecteur
- [x] `llm_client.py`, `playwright.config.ts` -- modèle joué depuis un fichier nommé par une variable d'environnement ; sans elle, comportement actuel
- [x] `utils/sceneSearchFreshness.ts` (nouveau) -- raisons, fonction pure
- [x] `store/sceneFicheStatusStore.ts` (nouveau) -- état par scène, relu à l'ouverture de la scène et du tiroir, au retour sur l'onglet et quand les fiches choisies changent ; réponse d'une autre scène ignorée
- [x] `sceneFicheChoices.ts`, `sceneSearchRequest.ts`, `sceneSearchStore.ts`, `useSceneReplyEstimate.ts` -- retirer, relance sans les absentes, compte
- [x] Composants du tiroir et de la barre d'état -- board `perime`
- [x] Tests : une cause par test, retour, sans effet, API (disparue, sections, texte à jour), composants
- [x] `e2e/scene-search-journey.spec.ts` (nouveau) -- parcours entier, vrai serveur, modèle joué
- [x] README du board § 5 et § 13, `api-contracts-api.md`, `CLAUDE.md`, `deferred-work.md`

**Acceptance Criteria:**
- R1: WHEN l'auteur cherche, garde, écarte, génère, recharge, change le brief puis relance, chaque étape shall se voir dans l'écran et dans le prompt.
- R1: WHILE aucune recherche ni fiche gardée n'existe, les 60 prompts relevés shall rester identiques.

## Implementation Notes

- **Relevé « avant »** (60 prompts, 4 vraies scènes, sans modèle, 40 s) : `C:/Users/ecali/AppData/Local/Temp/claude/s/111002031321/scratchpad/avant`, identique 60 / 60 à la fin de 15.5. Rejouer : `bash tmp/snap.sh <dossier neuf>`, puis `.venv/Scripts/python.exe tmp/snap/compare.py <avant> <dossier neuf>`. Ne jamais écrire dans `avant`.

- **Cache fait** (commit `ebcdd6a2d`) : 4 tests rouges sans le correctif, verts avec ; 60 / 60 prompts identiques. Ne plus y toucher.
- **Maquette et README § 5 faits** : état `perime` du board ; captures dans `tmp/maquette-15-6-*.png`. Le reste de la documentation est à faire à la fin.
- **Route d'état**, contrat : reçoit la sélection `gdd_search` telle que le front l'envoie ; rend `missing` (fiches choisies ou gardées absentes du GDD) et `sections_gone` (fiches dont aucune section choisie ne reste), par type et id. Une fiche imposée (`hint_explicit`) n'y figure jamais.
- **Textes et repères exacts de l'écran** : dans l'état `perime` du board. Raisons d'une liste (PNJ, tons) : « Kesh ajouté, Grish T'vok retiré » ; d'un remplacement (PJ, lieu) : « X au lieu de Y », « X, aucun à la recherche » ou « Aucun, au lieu de Y ».
- **Modèle joué** : le fichier est relu à chaque recherche, pour que la spec e2e le réécrive ; réutiliser la forme de `tests/fixtures/scripted_selection.py`. Un script absent ou illisible lève l'erreur actuelle.
- **Aucun appel facturé** : `OPENAI_API_KEY=` et `MISTRAL_API_KEY=` vidées pour toute commande qui lance le serveur ou pytest. Les essais réels ne font **pas** partie de l'implémentation. Ne tuer aucun processus lancé par d'autres, aucune fenêtre de navigateur, pas de `git stash`, ne pas commiter. Commandes longues au premier plan.

## Plan Change Log

## Review Triage Log

| Constat | Verdict | Route | Preuve |
|---|---|---|---|
| Après une relance en échec, le tiroir perd la mention et ses raisons (`SceneContextSearch.tsx`) | medium | patch | Branche `failure` lue avant `staleReasons` ; la barre d'état dit encore « À REFAIRE » |
| Seule fiche de son type disparue : jamais signalée (`read_fiche_status`) | medium | patch | `Game_Design.json` et `Rappel_du_Core_System.json` n'ont qu'une page ; la fusion l'omet, l'état saute le type vide |
| `start` partiel : `chosenReason` lève sans `brief`, `isRef` accepte un `entryId` qui n'est pas un texte | medium | patch | `search.start?.brief.trim()` lu au rendu du tiroir ; la matrice promet « rien » |
| Tiroir ouvert, fiche perdue au retour sur l'onglet : ligne à jour, totaux et prompt non | medium | patch | L'aperçu n'est relu que si la requête change |
| Sans aperçu (échec, scène sans réplique), ni ligne INTROUVABLE ni « retirer » | low | rejeté | Aucune fiche n'a de ligne dans cet état, antérieur à la story ; la mention nomme quand même la fiche. L'afficher demanderait une seconde liste hors de l'aperçu |
| Lier une fiche et changer le titre : pas de test à l'écran | low | patch | Le test « lier » retirait la fiche liée ; aucun ne changeait le titre |

## Design Notes

**Route d'état plutôt que l'aperçu ou l'estimation :** la barre d'état doit savoir tiroir fermé, et l'estimation est gardée 60 s. La route lit la même fonction que la fusion : ce qu'elle dit absent est ce que la génération omet.

**Essais réels** (seulement après accord, `gpt-6-luna`) : « Rencontre avec le forgeron itinérant », « Rencontre dans la galerie », « Rencontre dans les Plis d'ossements », lues en copie, jamais réécrites. Par scène : 1 recherche, puis 1 même suite (même réponse, même consigne) avec et sans recherche. 9 générations, réponse plafonnée à 16 000 tokens. Coût maximal 0,21 € (recherches 3 × 0,039 €, répliques 0,09 € à 60 000 tokens de prompt chacune) ; attendu vers 0,04 €. Sortie : textes côte à côte, taille des contextes, durée, coût.

## Verification

**Commands:**
- `.venv/Scripts/python.exe -m pytest tests/api/test_select_context.py tests/api/test_scene_search_inventory.py tests/services -k "search or organizer or select" -q` -- expected: vert
- `bash tmp/snap.sh …` puis `compare.py` -- expected: 60 / 60 identiques
- `npm --prefix frontend run typecheck`, Vitest ciblé -- expected: vert
- `node scripts/e2e-dummy-llm.cjs e2e/scene-search-journey.spec.ts e2e/scene-context-search.spec.ts e2e/scene-context-drawer.spec.ts` -- expected: vert
- `npm run test:premerge` -- expected: vert

**Manual checks (if no CLI):**
- Captures Playwright headless du tiroir et de la barre d'état, comparées au board `perime`
