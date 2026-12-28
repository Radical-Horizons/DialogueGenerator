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

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Glisser à 500 répliques au-dessus de 200 ms quand le poste est chargé ; rejouer `PERF_STRICT=1 npm run test:perf:graph` poste calme sur le code final.
  evidence: 186 et 194 ms à 2 cœurs occupés, 227 et 300 ms à 15 cœurs (avant la story : 357 et 455). Plus gros poste restant à la frappe, préexistant : la fiche de scène déduite, refaite à chaque touche (~18 ms, build non minifié). Dette 2026-12-26 : la frappe est réglée (lecture du PJ dans tout le dialogue, 107 ms par touche sur 223 à 4 cœurs surchargés, 2 ms après ; `sceneDramatis.dialogue.test.ts`). Le glisser reste à juger sur un poste calme avec GPU : dans ce conteneur sans GPU, chargé à 10-13 pour 4 cœurs, le témoin de 2 répliques dépasse déjà le seuil (p95 230 à 235 ms), 500 répliques donnent 144 à 284 ms en médiane (jusqu'à 502 avec les renvois).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: Jouer ne simule pas le forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : une réponse verrouillée qui se forcerait avec assez d'influence reste verrouillée dans la partie.
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence du PJ possédé existe désormais dans le rejeu (`replayPlaythrough`, `relation`, une seule paire de jauges depuis la 11.3), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "Ajouter à `.claude/rules/ai_conversations.md`, qui porte déjà la page d'aide et les questions sur l'outil (`paths` à compléter : `frontend/src/utils/helpRoute.ts`, `frontend/src/hooks/useOpenHelp.ts`, `scripts/help_images.py`, `e2e/scene-help.spec.ts`), le fait technique de la 11.2. Ces fichiers d'instructions n'ont pas été modifiés sans accord direct de l'auteur."
  evidence: "Texte proposé : **Aide** (story 11.2, board `Aide`, `components/help/`, adresses `utils/helpRoute.ts`, `hooks/useOpenHelp.ts`) : tout accès passe par `HelpLink` ou `useOpenHelp`, qui gardent l'écran quitté dans `location.state` (retour dans la même vue, F5 compris ; adresse tapée : Accueil) ; un nouvel écran ajoute son accès. Recherche locale (`helpSearch.ts`, `?q=`, sans accents, tous les mots), jamais d'appel au modèle ; « Demander à l'IA » ouvre le tiroir prérempli, absent au téléphone. Compte requis : `HelpLink` ne rend rien pour l'invité, l'adresse répond « Cet écran demande un compte. ». Guides : `docs/guides/auteur/*.md`, liste blanche ordonnée de `services/help_guides.py` ; un titre renommé garde son ancre par `{#ancre}` (67 ancres publiées, `tests/fixtures/help_published_anchors.json`), lien ou image sans cible = test en échec, et tous les guides doivent tenir dans `UI_HELP_GUIDE_TOKENS`. Images : table `HELP_IMAGES`, une par thème, scène inventée, refaites par `e2e/scene-help.spec.ts` (`HELP_CAPTURES_DIR`) puis `scripts/help_images.py`. Règle d'écriture : consigne à l'infinitif, libellé exact du bouton, une idée par phrase ; un libellé changé à l'écran se change dans le guide."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Ajouter à `.claude/rules/ui_charter.md` (composants, fenêtres, menus) le fait technique de la 11.3. Ce fichier d'instructions n'a pas été modifié sans accord direct de l'auteur."
  evidence: "Texte proposé : **Comprendre sur place** (story 11.3, board `Comprendre`). Un terme s'explique par `FieldHelp` ou `useFieldHelp` (« ? », définition dépliée sous le champ, jamais au survol), avec un texte de `utils/helpTerms.ts`, présent mot pour mot dans la section du guide que son lien ouvre (`helpTerms.test.ts`). Un contrôle inactif passe par `InactiveAction` (`reason`), jamais par `disabled` seul : une raison par cause, phrases communes dans `utils/inactiveReasons.ts`, test par `expectInactive`. Un bouton sans mot visible porte un `aria-label` et pas de `title` : `IconNames` affiche ce nom, et `IconNames.inventory.test.ts` refuse l'oubli. Un échec réessayable s'affiche par `RetryNotice`, sa phrase par `failureMessage(quoi, erreur)` ; un code (`utils/errorCodes.ts`), jamais un texte, décide d'un comportement. ÉCHAP d'une couche ouverte par-dessus un popover ou un tiroir : `useEscapeLayer`. Échec tenu pendant le réessai (le bouton garde place et focus) : `useQueryFailure` / `useHeldFailure`. À corriger aussi dans `.claude/rules/scene_play.md` : « respect et influence se cumulent par locuteur (`relations`…) » devient « respect et influence sont ceux du PJ possédé, une seule paire de jauges cumulée avec tous les PNJ (`relation`, base éditable `playStore.relationBase`) ; sans PJ possédé, pas de jauges »."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Rebrancher sur les générations de scène les quatre réglages qui n'agissent que sur « Prévisualiser le contexte » et Optimiser : champs des fiches, organisation du prompt, vocabulaire, guides narratifs."
  evidence: "Constaté le 2026-12-27. Le front ne les envoie qu'à Optimiser (`sceneOptimizeRequest.ts:37-42`), et champs et organisation à la prévisualisation (`contextConfigStore.ts:203-204`). Le serveur sait lire vocabulaire, guides et organisation pour une ouverture (`services/opening_request.py:32-41`, `services/graph_prompt_context.py:249,277-278`) ; `POST …/expand-tree` lit guides et organisation, pas le vocabulaire (`api/schemas/graph.py:550-557`, `api/routers/graph_expansion.py:317-318`), et aucun écran ne l'appelle. Pour une suite, l'organisation est en dur (`graph_prompt_context.py:184`). Aucune route de génération ne reçoit les champs choisis. En attendant, les Réglages et les guides disent que ces réglages sont sans effet sur les générations."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "« Flag posé » refuse 976 des 984 flags du catalogue : le schéma Unity n'accepte dans `consequences.flag` que des majuscules, des chiffres et _."
  evidence: "Schéma : `consequences.flag` borné à `^[A-Z][A-Z0-9_]*$`, `flagId` libre dans conditions et effets. Depuis la 11.3 le refus s'affiche avec le geste (effet de réponse, flag ajouté dans « Flags du dialogue »). Reste à trancher avec le jeu : élargir le schéma, ou écrire le flag autrement. Le format Unity était hors du périmètre."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Optimiser compte les fiches des PNJ et du lieu, alors que « Accepter » n'applique que les fiches liées : le budget visé peut ne pas être atteint."
  evidence: "Calcul : `sceneOptimizeRequest.ts` envoie toutes les fiches de la scène ; l'application n'écrit que `scene.linkedEntries`. La définition d'Optimiser et le guide disent « fiches liées » sans promettre le budget."
