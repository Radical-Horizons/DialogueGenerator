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
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence par locuteur existe désormais dans le rejeu (`replayPlaythrough`, `relations`), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "Ajouter à `.claude/rules/ai_conversations.md`, qui porte déjà la page d'aide et les questions sur l'outil (`paths` à compléter : `frontend/src/utils/helpRoute.ts`, `frontend/src/hooks/useOpenHelp.ts`, `scripts/help_images.py`, `e2e/scene-help.spec.ts`), le fait technique de la 11.2. Ces fichiers d'instructions n'ont pas été modifiés sans accord direct de l'auteur."
  evidence: "Texte proposé : **Aide** (story 11.2, board `Aide`, `components/help/`, adresses `utils/helpRoute.ts`, `hooks/useOpenHelp.ts`) : tout accès passe par `HelpLink` ou `useOpenHelp`, qui gardent l'écran quitté dans `location.state` (retour dans la même vue, F5 compris ; adresse tapée : Accueil) ; un nouvel écran ajoute son accès. Recherche locale (`helpSearch.ts`, `?q=`, sans accents, tous les mots), jamais d'appel au modèle ; « Demander à l'IA » ouvre le tiroir prérempli, absent au téléphone. Compte requis : `HelpLink` ne rend rien pour l'invité, l'adresse répond « Cet écran demande un compte. ». Guides : `docs/guides/auteur/*.md`, liste blanche ordonnée de `services/help_guides.py` ; un titre renommé garde son ancre par `{#ancre}` (67 ancres publiées, `tests/fixtures/help_published_anchors.json`), lien ou image sans cible = test en échec, et tous les guides doivent tenir dans `UI_HELP_GUIDE_TOKENS`. Images : table `HELP_IMAGES`, une par thème, scène inventée, refaites par `e2e/scene-help.spec.ts` (`HELP_CAPTURES_DIR`) puis `scripts/help_images.py`. Règle d'écriture : consigne à l'infinitif, libellé exact du bouton, une idée par phrase ; un libellé changé à l'écran se change dans le guide."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) La confirmation de suppression d'une scène dit « irréversible », alors que Réglages › Sauvegardes sait la récupérer."
  evidence: "`frontend/src/utils/dialogueDeletion.ts` ; récupération livrée en 10.3 (`recover_scene`, `e2e/scene-backup.spec.ts`)."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) Export Unity refusé par le schéma depuis Script ou Jouer : seul un message court s'affiche, la liste des erreurs n'est visible que dans la vue Graphe."
  evidence: "`useUnityExport` remplit les erreurs de validation, dont le panneau (`SchemaValidationPanel`) est rendu dans `GraphEditor` par `GraphToolPanels`, masqué hors de la vue Graphe. Le guide `ecrire-et-generer` le dit."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-trouver-l-aide-depuis-n-importe-quel-ecran-plan.md`
  summary: "(préexistant) `test_unknown_archive_is_not_found` échoue sur un poste où `frontend/dist` existe : un build local suffit à rendre `test:premerge` rouge."
  evidence: "`api/main.py` monte `StaticFiles` sur `/` si `frontend/dist` existe ; `POST /scene-backups/..%2Fdehors/scenes/forgeron/recover` répond alors 405 au lieu de 404. Joué le 2026-12-27 : 1 échec avec `dist`, 7 réussites sans. Correctif : accepter 405 dans le test, ou ne pas monter `dist` sous pytest."
