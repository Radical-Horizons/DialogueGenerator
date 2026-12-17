---
title: 'Demander depuis la palette — interface et GDD'
type: feature
ticket: '22'
created: '2026-12-17'
status: done
baseline_revision: 'a26c31a9dcc98ba35f06c94619c73bc3131cc8e9'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Discussion.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - docs/architecture/conversations-ia.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R24

**Problem:** Pour une question sur le lore ou sur l'outil, l'auteur doit quitter la scène (écran Fiches, documentation) ; le back-end des conversations IA ne connaît que le sujet `dialogue_node`.

**Approach:** Dans la palette CTRL+K, un groupe DEMANDER en tête (« Demander au GDD », « Demander comment faire dans l'outil ») ouvre le tiroir Discussion question préremplie, avec les extraits ou guides qui partiront et le coût estimé par le serveur ; deux résolveurs de sujet (`gdd_query`, `ui_help`) sur le socle de la PR #103 ; chaque réponse cite ses sources en liens (fiche → écran Fiches, guide → page d'aide).

Décision prise (mémoire « option la plus ambitieuse », maquette qui montre les deux rangées) : `ui_help` est livré, pas reporté ; les guides d'auteur manquants sont écrits par cette story.

## Boundaries & Constraints

**Always:** La maquette prime (board `Discussion`, états `palette` et `gdd` : libellés, ordre, « LA QUESTION PART TELLE QUE TAPÉE », « ↵ DEMANDER », « COÛT AFFICHÉ DANS LE TIROIR AVANT L'ENVOI », « QUESTION AU GDD », « SUJET GDD · n FICHES TROUVÉES · MODÈLE », « EXTRAITS ENVOYÉS AU MODÈLE · n FICHES », puces SOURCES). Aucun appel LLM avant CTRL+↵ / Envoyer ; conversation créée au premier envoi. Coût estimé = estimation du serveur pour ce sujet (tokens · €), réel par réponse en $ ; aucun chiffre écrit en dur. Invité : `require_non_guest` côté serveur, tiroir verrouillé côté front, aucun appel aux conversations. `ui_help` ne lit que les guides d'une liste blanche (`docs/guides/auteur/`), jamais sécurité, déploiement, développement ni code ; aucune exécution de code ni accès aux secrets. Un seul tiroir à la fois (Contexte, Lot, Discussion). Raccourcis en CTRL. Codes d'erreur lus sur `error.code` (règles de 20.21).

**Never:** Outils de recherche appelables par le modèle. `code_assist` / « Signaler un problème » (hors epic). Liste des discussions dans Versions (20.17). Notes d'intention (20.23). Téléphone et tactile (20.18) : pas de rangée DEMANDER en `compact`. Toucher au sujet `dialogue_node` ou au contrat de génération. Écrire dans le GDD.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R24 | Palette | Texte tapé (≥ 2 car., pas `>`), écrivain, hors téléphone | Groupe DEMANDER en tête, 2 rangées, la première sélectionnée ; pied « ↵ DEMANDER » sur ces rangées | `>` ou champ vide : pas de groupe |
| R24 | Ouvrir GDD | ↵ sur « Demander au GDD » | Tiroir « QUESTION AU GDD », titre = question, champ prérempli, fiches trouvées listées sous « EXTRAITS ENVOYÉS AU MODÈLE », coût ≈ tokens · € ; aucun appel LLM | Aperçu en échec : message, rien n'est envoyé |
| R24 | Envoyer | CTRL+↵ | Création puis tour ; réponse avec heure · `x $` et puces SOURCES (nom + catégorie) vers `/fiches?cat=…&fiche=…` | 403/404/409/429/502 comme 20.21 |
| R24 | Aucune fiche | Question sans fiche trouvée | « 0 FICHE TROUVÉE » ; le modèle dit ne rien trouver, sans inventer | — |
| R24 | Aide | ↵ sur « Demander comment faire dans l'outil » | Tiroir « QUESTION SUR L'OUTIL », guides et écran courant listés, réponse citant ses guides vers `/aide?guide=…#section` | — |
| R24 | Invité | Rôle `guest` | Tiroir verrouillé « LECTURE SEULE · MODE INVITÉ », lien de connexion ; serveur : 403 sur preview, create, messages, estimate | Aucun appel |
| R24 | Liste blanche | Guide hors `docs/guides/auteur/` | Jamais lu ni cité | — |

</frozen-after-approval>

## Code Map

Back-end
- `services/ai_conversation_service.py` -- `AIConversationSubjectResolver` (255), `ConversationSeed` (161), `_choose_model(requested, origin)` (694, `origin=None` ⇒ défaut), `preview` (782), `_to_view` (719), `_persist_turn` (1044), `_message_view` (567). Ne pas toucher `DialogueNodeSubjectResolver`, budget ni verrou de tour.
- `services/gdd_fiches_service.py` -- `_search_corpus()`, `_SearchDoc`, `fold_search_text` (357), `search` (671, sous-chaîne entière : inutilisable sur une question), `FicheCategory.context_key` (68-130).
- `core/context/context_builder.py:912` `build_context_with_custom_fields(selected_elements, scene_instruction, max_tokens, include_dialogue_type=False, …)`, `count_tokens` (327) ; synchrone.
- `api/container.py:274-302` -- seul `DialogueNodeSubjectResolver` enregistré ; `get_context_builder()` (505) ; `resolve_gdd_categories_path`.
- `api/schemas/ai_conversations.py` -- union `AIConversationSubject` (30) utilisée par requêtes **et** réponses (100, 114) ; `AIConversationGenerationResponse` (61) ; `MAX_MESSAGE_LENGTH`.
- `api/routers/ai_conversations.py` -- `_raise_http` (113), `require_non_guest`, liste (248-264, `dialogue_id` force `dialogue_node`).
- Tests : `tests/services/test_ai_conversation_service.py` (`FakeConversationClient`, `_build(resolvers=…)`), `tests/api/test_ai_conversations.py` (`env`, `ScriptedClient`), GDD de test : `tests/api/test_gdd_fiches.py` (`_fiche`, `_write`, override `get_gdd_fiches_root`).

Front
- `components/scene/palette/scenePaletteModel.ts` -- `PaletteTarget`/`PaletteRow` (25-43), `buildPaletteModel` (126) ; `ScenePalette.tsx` -- `open()` (178), `onKeyDown` (201), `PaletteOption` (410), pied (385-392), `SCENE_PALETTE_PLACEHOLDER` (35) ; hôtes : `SceneShell.tsx:839`, `GddFichesPage.tsx:312`, `SettingsPage.tsx:270`, `ProfilesPage.tsx:246` ; `SceneHeader.tsx:22` `SCENE_SEARCH_LABEL`.
- `store/discussionStore.ts` -- lié au nœud (`nodeId` = ouvert, `dialogueId` requis, reset au changement de graphe) ; `serverError`, `failTurn` (245) à partager.
- `components/scene/discussion/DiscussionDrawer.tsx` -- en-tête (422-486), `MessageItem` (266), champ CTRL+↵ (654), pied coût (714) ; `discussionLabels.ts`, `discussionAccess.ts` ; montage `SceneShell.tsx:823`, exclusivité (`scene.why` 625-636).
- `api/aiConversations.ts` -- `DialogueNodeSubject` seul ; types génération et messages sans `sources`.
- `components/fiches/gddFichesModel.ts:31` `fichesHref` ; `components/settings/` coque des Réglages (comme `/profils`) ; `components/shared/generalShortcuts.ts` (`keys`, `context`).
- Tests : `discussionStore.test.ts`, `DiscussionDrawer.test.tsx`, `ScenePalette.test.tsx`, `e2e/scene-discussion.spec.ts` + `e2e/helpers/discussion.ts`, `e2e/scene-palette.spec.ts`.

## Tasks & Acceptance

Lot A — question au GDD (traceur de bout en bout), puis lot B — aide sur l'outil. Les deux dans cette PR.

**Execution:**
- [x] `services/gdd_fiches_service.py` -- `find_for_question(question, limit)` : nom replié contenu dans la question d'abord, puis mots de ≥ 4 lettres hors mots vides, score par occurrences ; rend `id, category, category_label, name, context_key`.
- [x] `services/ai_conversation_subjects.py` (nouveau) -- `GddQuerySubjectResolver` (fiches → extraits par `ContextBuilder`, budget de tokens fixe partagé entre fiches, sources numérotées `[n]`, consigne : répondre en français à partir des seuls extraits, dire ce qui manque, finir par `SOURCES : n, m`) et `UiHelpSubjectResolver` (guides de la liste blanche découpés en sections, description de l'écran `screen` lue dans le guide `ecrans`, raccourcis envoyés par le front, bornés) ; `check_access` = rien au-delà du non-invité ; `split_cited_sources(answer, sources)` retire la ligne `SOURCES` et rend les sources citées connues.
- [x] `services/ai_conversation_service.py` -- `sources` sur `AIConversationMessageView` (calculé à la lecture depuis la graine, aucune colonne), `generation.sources` exposé ; `_to_view` et `post_message` l'appliquent.
- [x] `api/schemas/ai_conversations.py`, `api/routers/ai_conversations.py`, `api/container.py` -- `GddQuerySubject {kind, question}`, `UiHelpSubject {kind, question, screen (enum), shortcuts[]}`, union étendue, `sources` (génération, message), enregistrement des deux résolveurs ; `GET /api/v1/help/guides/{id}` (sections d'un guide de la liste blanche, invité compris, 404 sinon).
- [x] `docs/guides/auteur/*.md` -- guides d'auteur en simple markdown (titres, paragraphes, listes) : scène et vues, écrire et générer, lot et revue, jouer, fiches et contexte, réglages et profils, `ecrans` (une section par écran), écrits d'après le README de la refonte et le comportement livré.
- [x] Tests pytest -- résolveurs (fiches trouvées, aucune fiche, budget d'extraits, liste blanche, écran inconnu → 422), `split_cited_sources`, routes (aperçu sans appel ni conversation, invité refusé sur les 4 routes, création, tour avec sources, liste qui ne casse pas avec les nouveaux sujets, guide hors liste → 404).
- [x] `frontend/src/api/aiConversations.ts`, `api/help.ts` -- sujets `gdd_query`/`ui_help`, `sources`, client des guides.
- [x] `frontend/src/store/askStore.ts` (nouveau) + `store/utils/conversationErrors.ts` -- question en cours (mode, écran), aperçu 400 ms après la frappe, création au premier envoi, tour verrouillé, erreurs partagées avec `discussionStore` (même `failTurn`).
- [x] `components/scene/discussion/` -- extraire du tiroir le cadre, l'en-tête, la liste de messages (puces SOURCES) et le champ ; `AskDrawer.tsx` (états GDD et outil, verrou invité) ; `AskDrawerHost` monté par les quatre hôtes de la palette, exclusif avec Contexte, Lot et Discussion dans la scène.
- [x] `scenePaletteModel.ts`, `ScenePalette.tsx`, `SceneHeader.tsx` -- cible `ask` (mode, texte tel que tapé), groupe DEMANDER, pied « ↵ DEMANDER » et « COÛT AFFICHÉ DANS LE TIROIR AVANT L'ENVOI » sur ces rangées, libellés « Rechercher, aller à, demander… » ; écran courant fourni par chaque hôte.
- [x] `components/help/HelpPage.tsx` + route `/aide?guide=…` -- guide en lecture, ancre de section, dans la coque des Réglages.
- [x] Vitest -- modèle de palette (DEMANDER, `>`, téléphone), `askStore` (aucun appel avant envoi, erreurs, invité), `AskDrawer` (états), puces SOURCES, `HelpPage` ; tests existants ajustés au nouveau libellé.
- [x] `e2e/scene-ask.spec.ts` (+ helper `page.route`) -- CTRL+K, question, « Demander au GDD », tiroir prérempli et coût, CTRL+↵, réponse et puce SOURCES qui mène à l'écran Fiches ; aucun appel réel.
- [x] `docs/architecture/conversations-ia.md`, `docs/api/api-contracts-api.md`, README de la refonte § 13, `CLAUDE.md` (Faits techniques).

**Acceptance Criteria:**
- R24: WHEN l'auteur choisit une rangée DEMANDER, the system shall ouvrir le tiroir question préremplie sans appel LLM ni conversation créée.
- R24: WHILE un tour est en cours, the system shall verrouiller champ et bouton.
- R24: WHEN la question change, the system shall réafficher les sources qui partiront et le coût estimé par le serveur.
- R24: WHEN une réponse cite une source, the system shall l'afficher en lien cliquable vers sa fiche ou son guide.
- R24: IF un guide n'est pas dans la liste blanche, the system shall ne jamais l'envoyer au modèle ni le servir.

## Design Notes

- Un store à part (`askStore`) plutôt que généraliser `discussionStore` : ce dernier est tenu au graphe (clé nœud, reset au changement de dialogue) et testé ainsi ; seule la gestion d'erreurs est mise en commun. Le tiroir partage ses composants (extraits une fois), pas sa logique.
- Les extraits sont figés à la création (graine) : une question suivante de la même discussion repart des mêmes fiches (board : « Les fiches trouvées n'en disent pas plus »).
- Sources : la réponse finit par `SOURCES : 1, 3` ; le serveur retire la ligne et rend `[{key, kind: fiche|guide, name, category_label?, href params}]`. Sans ligne exploitable, aucune puce (jamais de source inventée).
- **Écart à la tâche du résolveur GDD (tranché à l'implémentation)** : les extraits viennent du texte de la fiche tel que l'écran Fiches le montre (`GddFichesService.fiche_extracts` : nom, épithète, faits, sections), pas de `ContextBuilder.build_context_with_custom_fields`. `ContextBuilder` est un singleton partagé qui porte l'état « dialogue précédent » (`PreviousDialogueManager`) d'une génération en cours : l'appeler ici pouvait glisser le dialogue d'une autre scène dans les extraits. Et une source citée doit ouvrir le texte que le modèle a lu : la puce mène à l'écran Fiches, qui montre ce même texte. Budget : 6 000 tokens partagés (max-min) entre 5 fiches au plus ; guides : 9 000 tokens, section de l'écran ouvert d'abord.
- Une seule question à la fois dans le tiroir « Demander » : fermé pendant un tour, il se rouvre sur ce tour (la réponse s'y pose) ; une nouvelle question ne part qu'ensuite.
- Hôtes : le tiroir se ferme quand l'écran qui le porte se démonte (une puce SOURCES vers l'écran Fiches ou l'aide quitte la scène) ; sous 768 px, aucun hôte n'autorise le tiroir et la palette n'offre pas DEMANDER.
- Écran : le front envoie un id fermé (`scene.script`, `scene.graphe`, `scene.jouer`, `accueil`, `fiches`, `reglages`, `profils`) et ses raccourcis (table `generalShortcuts.ts`) ; le texte de l'écran vient du guide `ecrans`, jamais du client.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_ai_conversation_subjects.py tests/api/test_ai_conversations.py tests/services/test_ai_conversation_service.py tests/api/test_help_guides.py -q` -- expected: vert
- `cd frontend && npx vitest run src/store/askStore.test.ts src/components/scene/discussion src/components/scene/palette src/components/help src/components/fiches/GddFichesPage.test.tsx src/components/scene/shell/SceneShell.test.tsx --reporter=dot` -- expected: vert
- `npx playwright test e2e/scene-ask.spec.ts e2e/scene-discussion.spec.ts e2e/scene-palette.spec.ts` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur ; `npm run test:premerge` -- vert

**Manual checks:**
- Playwright headless sur ports propres, `OPENAI_API_KEY` vidée : palette avec DEMANDER, tiroir GDD prérempli avec fiches et coût, réponse factice avec puces SOURCES.

## Review Triage Log

| # | Finding | Verdict | Route | Evidence |
|---|---|---|---|---|
| 1 | `askStore.setDraft` laisse `previewState: 'ready'` : CTRL+↵ dans les 400 ms envoie une question dont fiches et coût n'ont pas été montrés | medium | patch | `setDraft` ne fait que `scheduleRefresh()` ; `send` ne teste que `previewState === 'ready'` et `create` résout la graine à nouveau. |
| 2 | DEMANDER offert à l'invité, présélectionné : ↵ ouvre le tiroir verrouillé au lieu du premier résultat | medium | patch | `askEnabled = askDrawerAllowed && askScreen !== null` sans le rôle ; la matrice « Palette » limite le groupe à l'écrivain. |
| 3 | Fiches, Réglages, Profils : tiroir `aria-modal` sans `inert` sur la page | medium | patch | `<AskDrawerHost />` monté sans `inertRootRef` dans les trois pages ; la scène passe `envelopeRef`. |
| 4 | Question tapée pendant un tour perdue (`open` ignore `mode`/`text` si `sending`) | low | rejected | Cas rare (palette rouverte pendant un tour en vol) ; conforme à la note « une nouvelle question ne part qu'ensuite » ; le correctif ajoute un état. |
| 5 | `fiche_extracts` relit toute la catégorie à chaque aperçu | low | rejected | Même schéma que `get_fiche` (écran Fiches) ; 87 fiches dans la plus grosse catégorie : coût de lecture négligeable ; un cache ajouterait de la complexité. |
| 6 | `HelpPage` : `decodeURIComponent` d'un hash malformé lève `URIError` | medium | patch | Corrigé après revue de la session parente : une URL tronquée, collée ou partagée suffit à faire tomber la page. `helpAnchorFromHash` (`helpModel.ts`) garde le hash brut s'il ne se décode pas ; test de régression `#%E0%A4%A` dans `HelpPage.test.tsx`. |
| 7 | Code mort (`ASK_MIN_QUESTION_LENGTH`, `ASK_LABELS.palette.enter`, JSDoc orphelin) et `MAX_SHORTCUTS` défini deux fois | low | patch | Vérifié par recherche : aucun usage ; suppression ou import direct. |
| 8 | Liste fermée des écrans tenue en quatre endroits | low | rejected | Front et serveur ne peuvent partager le littéral ; `test_shipped_screens_guide_covers_every_screen` lie guide et liste serveur. |
| 9 | `gdd_fiches_reader.build()` et `parse_guide.flush()` sans docstring (python.md) | low | patch | Règle du dépôt ; ajout direct. |
| 10 | Test SceneShell nommé « Accueil sans scène » n'assertant que `scene.graphe` | low | patch | Branche `accueil` jamais exercée. |
| 11 | Guide `discussion-et-questions` : « Nouvelle discussion » cité pour le tiroir Demander (« Nouvelle question ») | low | patch | Le guide est envoyé au modèle en `ui_help` ; libellé faux pour ce flux. |
| 12 | `api-contracts-api.md` : section Guides sans ligne vide ni `---` avant la suivante | low | patch | Rupture du motif de sections du fichier ; correction directe. |
