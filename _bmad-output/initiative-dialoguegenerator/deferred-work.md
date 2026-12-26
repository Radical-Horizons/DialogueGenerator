# Travail reporté

Seulement les reports **ouverts**. Une entrée tient en un bloc : `- source_spec:` ou
`- source_plan:` (d'où elle vient), `summary:`, `evidence:` ; elle s'ajoute en fin de fichier.

**Clore** une entrée (livrée, sans objet, abandonnée) :

1. lui ajouter une dernière ligne `  status: done (<date ou PR>) — <preuve>` ;
2. lancer `node scripts/getPythonPath.js scripts/archive_deferred_work.py`, qui la déplace
   telle quelle dans `deferred-work-archive.md`.

Ne jamais supprimer une entrée à la main, ni réécrire une entrée ouverte pour la trier.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-rechercher-des-dialogues-nom-personnage-lieu-plan.md`
  summary: Afficher un extrait surligné de la réplique quand un dialogue matche uniquement via son contenu (search_text), pas via nom/personnage.
  evidence: Revue adversarial — un résultat de recherche par réplique s'affiche sans indice visible de la raison du match ; lisibilité de la recherche, proche du panneau métadonnées 8.7.

- source_spec: `docs/design/refonte-ui-2026/etats-2a-2e.dc.html` (bloc 2b, colonne Diagnostic)
  summary: Lignes de diagnostic qualitatives (« ton demandé : tenu », « mensonge possible », « répétition détectée ») — voir la proposition ci-dessus, dont elles sont la brique 2.
  evidence: Les lignes calculables sont livrées (longueur vs cible, réponses mécaniques, flags, fiches citées / envoyées inutilement). Les jugements demandent une évaluation par modèle — le service existe (`LLMQualityJudgeService`), il n'est simplement pas branché sur les variantes de génération. Coût N× à arbitrer, et vocabulaire à trancher : « variante » est aujourd'hui le libellé d'une **action** (relancer une option seule), pas de l'objet.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-templates-et-reutilisabilite/tickets/story-configurer-templates-anti-context-dropping-plan.md`
  summary: Toast GraphEditor du warning post-detect non couvert par un test de montage GraphEditor.
  evidence: Revue 6.5 — le store et generationSlice sont testés ; monter GraphEditor pour l’effet toast est hors budget T1.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-4a-fiche-de-scene-document-et-generation.md`
  summary: En lot par job, le contexte noté sur les nœuds créés est recalculé à l'application du rapport, pas celui envoyé au lancement.
  evidence: `contextForParent` (`useBatchGenerateFromNodes.ts`) relit la fiche à l'application ; une fiche modifiée entre-temps fausse `gddContextSelectionsSnapshot` et l'indicateur « GDD périmé ». Le même recalcul existait avec la colonne globale.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-indicateur-de-synchronisation-et-annonce-plan.md`
  summary: `SceneFlagsWindow` garde son propre affichage d'état d'enregistrement (« Non enregistré », « En attente », `role="status"` relu à chaque rafale), différent de l'indicateur unique de 18.8.
  evidence: relevé en revue 18.8 ; il lit `lastSaveError` (non nul hors ligne) au lieu de `deriveGraphSaveStatus`. Préexistant. À aligner quand la barre d'état (20.5) remplace l'en-tête.
  status: done (dette 2026-12-26) — la fenêtre affiche `GraphSaveStatusIndicator`, comme la barre d'état ; `SceneSheetMenu.test.tsx` (échec et hors ligne).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Sous 1024 px, les boutons de la barre d'état (PROBLÈMES, MODÈLE, ?) restent à 20 px de haut dans une barre de 28 px, sous la cible de 44 px du README § 11 ; le rail, le tiroir, « Classeur » et la recherche en icône la tiennent.
  evidence: hors des critères du lot D, qui ne fixe 44 px que pour le classeur ; agrandir la barre change sa hauteur de 28 px (board `Main`). À trancher avec la mise en page téléphone (`Mobile`, 20.18 / 20.24).
  status: done (dette 2026-12-26) — barre et boutons à 44 px sous 1024 px et au doigt (`useSceneTouchTargets`), tous dans la fenêtre alors que MOTS et « ? » en sortaient jusqu'à 1230 px ; `SceneStatusBar.test.tsx`, `scene-mobile.spec.ts` à 768 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-5a-enveloppe-scene.md`
  summary: Le menu de compte partagé (`components/layout/AccountMenu.tsx`) annonce `aria-haspopup="menu"` sans `role="menu"`/`menuitem`, ne se ferme pas à ÉCHAP, ne déplace ni ne rend le focus, a deux boutons sans `type="button"` et écoute à la fois `mousedown` et `pointerdown`.
  evidence: relevé en revue du lot A de 20.5 ; défauts copiés tels quels de `Header.tsx` (préexistants). Désormais un seul composant à corriger pour les deux en-têtes.
  status: done (dette 2026-12-26) — `role="menu"`, flèches, ÉCHAP, focus rendu, un seul écouteur, posé menu ouvert ; `AccountMenu.test.tsx` et parcours au clavier à 820 et 1 440 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: `prompt-preview` n'a pas de cache et reconstruit le contexte GDD en même temps qu'`estimate-cost` à chaque changement de fiche, de modèle ou de réglage.
  evidence: Revue 20.25 lot A — `estimate-cost` a un `TTLCache`, l'aperçu non ; la barre d'état et le tiroir partent sur la même clé.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-25a-tiroir-contexte.md`
  summary: L'estimation de coût (barre d'état, tiroir, contrôle de budget) ne tient pas compte du niveau de raisonnement choisi.
  evidence: Revue 20.25 lot A — `completion_tokens` identique quel que soit `reasoning_effort` ; antérieur à la story (`estimate-cost`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: (non vérifié, medium si vrai) Une réouverture de la scène de 500 répliques sur environ 200 n'a pas affiché le graphe en 90 s (chrome de la scène présent, aucun viewport React Flow), même symptôme que l'échec intermittent noté en 20.2.
  evidence: un passage du harnais de perf sous charge, non reproduit au passage complet suivant ; à établir en relançant `PERF_STEPS=load` plusieurs fois et en capturant la console et l'état du store au moment de l'échec.


- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: Au palier « situer », la marge haute du cadre « ▲ JAMAIS ATTEINTES » (42 px écran, donc ~120 px de canvas à 34 %) recouvre une carte atteinte placée juste au-dessus du groupe : le cadre passe sur le bas de cette carte.
  evidence: capture headless du 2026-12-09 (5 répliques, 2 orphelines, 34 %) : le haut du cadre coupe la carte « Le marteau ». Sans redisposition (exigence du lot B), piste : borner la marge haute à l'espace libre au-dessus du groupe, ou poser le libellé dans le cadre.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: À 1440 px, quand la barre d'état est pleine (état, branche déconnectée, contexte, tokens, modèle), l'aide de gestes est tronquée (« … L : TEC… »).
  evidence: capture headless du 2026-12-09, vue Graphe d'une scène, 1440 × 900 ; à revoir avec la vérification du libellé par 18.5b et 20.9.
  status: done (dette 2026-12-26) — chaque geste se montre entier ou pas du tout, la liste complète est dans « ? RACCOURCIS » ; `scene-graph.spec.ts` de 1100 à 1920 px.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: `CHARS_PER_LINE` (estimation de hauteur des cartes) n'a pas été recalé sur la largeur de texte du champ (326 px au lieu de 332 px) : l'estimation peut sous-compter d'une ligne sur les répliques longues.
  evidence: `LINE_BLOCK_PADDING_PX` a pris les +13 px de la boîte du champ ; la largeur utile a perdu 6 px (marges négatives et padding du board `Carte`). À mesurer sur Voknir avant de toucher la constante.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-monter-le-champ-dans-le-bloc-de-script-et-la-plan.md`
  summary: Une demande d'édition jamais servie (carte hors écran ou aux paliers « lire »/« situer ») n'expire pas : elle ouvre le champ et prend le focus dès que la carte repasse au palier « écrire », parfois bien plus tard, après un zoom sans rapport.
  evidence: `graphViewStore.nodeEditRequest` n'est vidé que par le champ qui la sert ; ni changement de sélection ni délai ne l'efface. À trancher avec 20.9 (indice « Zoomez pour écrire », zoom automatique ou expiration au changement de sélection).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Glisser à 500 répliques au-dessus de 200 ms quand le poste est chargé ; rejouer `PERF_STRICT=1 npm run test:perf:graph` poste calme sur le code final.
  evidence: 186 et 194 ms à 2 cœurs occupés, 227 et 300 ms à 15 cœurs (avant la story : 357 et 455). Plus gros poste restant à la frappe, préexistant : la fiche de scène déduite, refaite à chaque touche (~18 ms, build non minifié).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une réponse testée prend jusqu'à 88 px de plus sur sa carte ; dans une scène déjà disposée, une carte peut donc recouvrir celle du dessous jusqu'au prochain « Disposer ».
  evidence: `outcomesHeight` (7 + 4 × 18 + 3 × 3) contre 48 px d'écart vertical (36 en compact), et la spec interdit de déplacer à l'ouverture une carte déjà placée. Relevé en revue à la lecture, non mesuré sur les scènes réelles.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Le graphe de mesure à 500 répliques n'a aucun lien lointain : le coût de `GutterEdge` et de `gutterKey` n'est pas mesuré.
  evidence: `scripts/generate-perf-graph.mjs` construit un arbre strict. Ajouter des renvois dans une fixture à part, pour garder comparables les chiffres de 20.2.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Une issue reliée depuis une carte dont l'id contient `-choice-` n'est pas enregistrée.
  evidence: `parseTestNodeId` (`testNodeSync.ts`, figé par la spec) découpe sur `-choice-` et refuse plus de deux morceaux ; l'ancien `graphToDocument` relisait l'arête. Aucun id de ce genre dans les 63 dialogues du dépôt le 2026-12-10. Correctif : découper sur le dernier `-choice-`.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: (préexistant) Juste après l'ouverture d'une scène, l'ajustement automatique peut reprendre un zoom posé entre-temps ; `e2e/graph-authoring-journey.spec.ts` en devient instable.
  evidence: page à « 53 % · LIRE » après un zoom à 100 %, 1 échec sur 4 passages sur `2494f89e9` et 1 sur 7 avec la story. Cause probable, non prouvée : `runAutoFit` (`GraphCanvas`) relève sa vue de référence après le zoom, donc ne voit aucun mouvement.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-clavier-pattern-composite-focus-visible-curseur-a-plan.md`
  summary: Les cartes focalisables gardent l’annonce anglaise par défaut de React Flow (« Press enter or space to select a node… arrow keys to move ») et les flèches déplacent la carte sélectionnée, alors qu’ENTRÉE ouvre la réplique en scène.
  evidence: NodeWrapper de `@reactflow/core` 11.11.4 pose `aria-describedby` et traite les flèches dès que `nodesFocusable` ; aucune `ariaLabel` par carte ni `disableKeyboardA11y` en scène (préexistant depuis 18.9 lot A).
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: `useGddStaleIndicator` envoie un POST d'empreinte à chaque montage de carte en lentille Technique (déplacement, passage de palier, bascule de lentille), sans cache.
  evidence: le hook n'a aucune mémoïsation (déjà vrai pour `DialogueNode`) ; avec `onlyRenderVisibleElements`, les cartes se remontent souvent. Piste : cache module par instantané sérialisé, à courte durée de vie.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-9b-lentille-technique.md`
  summary: Non vérifié — une carte en lentille Technique (rangée d'id + pied ENTRÉE/POSE, ~84 px de plus ; réplique bornée à 2 lignes) peut dépasser la hauteur estimée en vue texte et chevaucher la carte suivante de sa colonne, la redisposition étant exclue.
  evidence: gravité medium si avéré ; à trancher en mesurant le pire cas (réplique courte, plusieurs réponses) sur la scène de démonstration au palier « écrire », lentille Technique.
- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-lentille-technique-et-popovers-ancres-plan.md`
  summary: Lâcher « SUITE → » sur le corps d'une carte ne relie rien, alors que les ports de réponse le peuvent ; il faut viser le port d'entrée.
  evidence: `onConnectStart` (`useReactFlowHandlers.ts`) ne retient que les poignées de réponse (`isChoiceHandle`), donc `onConnectEnd` ne complète pas un lâcher hors poignée pour le port sans id ; l'e2e `graph-connection-target-dropdown` vise `entryPortOf` pour cette raison.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-jouer-plan.md`
  summary: Entre 768 et 1023 px, les contrôles de la vue Jouer (outils de la barre de vue, champs du rail, liens d'aide, réponses non testées) restent à 22–30 px de haut, sous les 44 px du README § 11 ; au téléphone (< 768 px) le rail n'est pas monté et les cibles font 44 px.
  evidence: revue 20.24c, constat 4 ; même arbitrage que la barre d'état de 20.5d (hauteur du chrome du board `Main`).
  status: done (dette 2026-12-26) — outils, rail, issues et fins à 44 px (`useSceneTargetHeight`) ; `PlayView.test.tsx` à 820 px, `scene-mobile.spec.ts` à 768 px.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: Jouer ne simule pas le forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : une réponse verrouillée qui se forcerait avec assez d'influence reste verrouillée dans la partie.
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence par locuteur existe désormais dans le rejeu (`replayPlaythrough`, `relations`), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Scène sans `START` — Jouer part de `findPlaythroughStartNode` (racine sans arête entrante), le Script de `nodes[0]` : le chemin recopié peut s'appliquer depuis une autre ouverture (non vérifié, medium si avéré).
  evidence: semer une scène sans `START` dont `nodes[0]` n'est pas la racine, jouer 2 choix, ALT+1.
  status: done (dette 2026-12-26) — divergence reproduite au navigateur (Jouer partait de la racine, le Script de la première réplique) ; une seule règle, `openingNode`, celle de Santé côté serveur ; `playthroughReplay.test.ts` et `scriptPath.test.ts`.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Après un renvoi vers une réplique déjà lue, le Script s'arrête (fin « return ») alors que la partie continue : les choix joués au-delà ne s'y voient pas.
  evidence: `resolveScriptPath` finit sur un nœud déjà montré ; `replayPlaythrough` n'a pas cette borne.
  status: done (dette 2026-12-26) — reproduit, puis corrigé : le Script lit le chemin joué au-delà du renvoi, la réplique relue tient en une ligne « → TITRE · RÉPONSE 02 » ; `scriptPath.test.ts`, `ScriptView.test.tsx`.
- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Les appels LLM des variantes non gardées restent rattachés à des ids de nœud que le front ne crée jamais ; coût par nœud et conversations IA les listent comme des nœuds fantômes.
  evidence: "`reopen_node_id` n'existe que côté front ; le job annote l'id généré par le serveur (`annotate_generated_nodes`). Seule l'option gardée est rattachée à la réplique (`option-kept`). Faire porter au serveur la cible rouverte, ou rattacher chaque variante à la réplique."

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-11c-options-et-ouverture.md`
  summary: Garder le texte d'origine après « Régénérer » n'est inscrit nulle part au suivi d'usage (option 1 sans `callId`) ; `option_rank` ne décrit que des options générées.
  evidence: low ; inscrire le refus sur les appels des variantes écartées, ou documenter la limite.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(20.12 lot B) Les tokens engagés du tiroir Lot sont une proportion de l'estimation (suites générées / total) : le job ne garde pas les tokens réels de chaque appel. La dépense, elle, est réelle (`spent_cost_eur`, somme des `cost_usd` convertie par le serveur)."
  evidence: "`spentTokens` (`frontend/src/components/scene/lot/sceneLotModel.ts`) ; `SceneLotItemResult` n'a pas de champ de tokens. Ajouter `prompt_tokens`/`completion_tokens` par résultat si l'auteur veut le chiffre exact."
- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-remplir-et-revoir-en-serie-5-sessions-estimation-plan.md`
  summary: "(cas limite) Une réponse testée qui garde un `targetNode` vers un nœud absent compte, comme `listOpenSlots`, un emplacement de réponse (`parent|i|-`) ; l'orchestrateur, voyant le test, écrit alors toutes ses issues vides en un passage au lieu d'une seule réplique."
  evidence: "aucun cas dans le corpus (`tests/fixtures/unity_dialogues/inputs`) ; `_open_target_copy` (`api/routers/scene_lots.py`) vide la cible absente. À trancher si un import en produit."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-telephone-tactile-et-petits-gestes-4-sessions-integre-18-10-plan.md`
  summary: Au téléphone, la fiche de scène compacte n'est pas le bandeau de 44 px « fiche de scène ▾ » du board Mobile.
  evidence: Le board `docs/design/refonte-scene/Mobile.dc.html` montre un bandeau repliable de 44 px sous l'en-tête ; le rendu actuel garde la fiche compacte livrée en 20.4/20.5, antérieure au lot A (écart préexistant, non causé par 20.18).
  status: done (dette 2026-12-26) — bandeau de 44 px du board (`SceneSheetPhoneBand`) au lieu de 120 px environ ; `SceneSheetBar.test.tsx`, `scene-mobile.spec.ts` à 375 px.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-ambiance-teinte-de-lieu-portraits-couvertures-3-sessions-plan.md`
  summary: "(préexistant) Aucun champ de la fiche de scène (lieu, teinte, brief, tons, distribution) n'est une étape d'undo : CTRL+Z ne défait pas un changement de fiche."
  evidence: "`store/slices/sceneSlice.ts` `updateScene` ne fait que `set` + `markDirty`, sans `runGraphTransaction` ; `GraphSnapshot` (`store/types/graphState.ts`) n'a pas de `scene`. Relevé à la revue du lot A de 20.20."
  status: done (dette 2026-12-26) — chaque geste sur la fiche est une étape de CTRL+Z (`GraphSnapshot.scene`, rafale pour le brief et le lieu) ; `sceneSheet.store.test.ts` « CTRL+Z sur la fiche », `SceneSheetBar.complete.test.tsx` pour le brief et le lieu.


- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-notes-d-intention-experience-mesuree-1-session-plan.md`
  summary: "Les estimations (`estimate-cost`, `prompt-preview`, aperçu des lots) ignorent les notes d'intention : avec `intent_notes_default: true`, chaque génération écrit ≈ 100–200 tokens de plus que l'estimation, sur laquelle portent les refus de budget."
  evidence: "Relevé à la revue de 20.23 : aucune de ces routes ne lit `intent_notes` ni `resolve_intent_notes` ; écart ≈ 0,002 $ par nœud, à ajouter à la complétion estimée quand l'interrupteur est ouvert."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/tickets/story-savoir-quand-refaire-la-recherche-plan.md`
  summary: "L'alerte « GDD modifié » d'une réplique déjà écrite ne regarde pas les fiches choisies par la recherche ni les fiches gardées : l'une d'elles modifiée après la génération ne déclenche rien."
  evidence: "`POST /context/gdd-content-fingerprint` ne lit que les listes de `context_selections` ; `gdd_search` en est retiré avant l'enregistrement dans le nœud (`withoutGddSearch`). Exclu de 15.6 ; inventorié dans `tests/api/test_scene_search_inventory.py`."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-monitoring-et-analytics/tickets/story-voir-l-evolution-des-durees-des-echecs-et-des-couts-plan.md`
  summary: "Ajouter à `CLAUDE.md`, après « Durées et issue des appels LLM », le fait technique de la 13.2 (jours locaux, `days` et `previous`, export). Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur."
  evidence: "Texte proposé : **Évolution et export de l'usage** (story 13.2, `components/usage/UsageEvolution.tsx`, `UsagePlot.tsx`, calculs purs `evolutionModel.ts`) : tout l'écran et l'export comptent en jours locaux (`timezone` IANA envoyé par `usageParams`, `usage_zone` côté serveur, 422 si inconnu, UTC par défaut) ; budget et fichiers d'usage restent en UTC. `/statistics` porte `days` (jours avec appel seulement, le front complète) et `previous` (même nombre de jours juste avant, mêmes filtres, `null` si impossible), d'une seule lecture. Toute lecture d'usage part de `get_period_calls` + `filter_calls`, sinon les totaux divergent. `GET /llm-usage/export` : même CSV pour tous les comptes, titres seuls (`UsageReplyResolver.titles`), jamais identifiant, extrait, prompt ni erreur ; cellules par `services/csv_cells.py`. Couleurs : famille `chart` de `tokenValues.ts`. E2E : `e2e/usage-evolution.spec.ts`."

