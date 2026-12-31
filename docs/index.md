# Documentation

Ce dossier décrit l'application telle qu'elle est. En cas d'écart, le code et les tests ont raison, et
la page est à corriger. Les décisions et les plans sont dans `_bmad-output/` ; les règles de travail
par sujet sont dans `.claude/rules/`, avec leur index dans [CLAUDE.md](../CLAUDE.md).

Pour commencer : [installer et lancer](guides/DEVELOPMENT.md), puis
[l'architecture](architecture/architecture.md).

## Se servir de l'application

Ces pages s'affichent aussi dans l'aide de l'application (`/aide`).

- [Les écrans](guides/auteur/ecrans.md)
- [Scène et vues](guides/auteur/scene-et-vues.md)
- [Écrire et générer](guides/auteur/ecrire-et-generer.md)
- [Fiches et contexte](guides/auteur/fiches-et-contexte.md)
- [Lot et revue](guides/auteur/lot-et-revue.md)
- [Jouer](guides/auteur/jouer.md)
- [Discussion et questions](guides/auteur/discussion-et-questions.md)
- [Réglages et profils](guides/auteur/reglages-et-profils.md)

## Développer

- [Guide de développement](guides/DEVELOPMENT.md) : installer, lancer, dépanner
- [Tests](guides/TESTING.md)
- [Sécurité](guides/SECURITY.md) : comptes, jetons, secrets, limites
- [Intégration continue](deployment/CI.md)
- [Vérifications d'une PR sur le graphe](pr-checklist-graph.md)
- [Versions et tags](releases/semver-and-tags.md)
- [Chantier dette technique, décembre 2026](releases/2026-12-dette-technique.md) : à lire avant de déployer cette version

## Comprendre

- [Architecture](architecture/architecture.md) : la vue d'ensemble
- [Contrats de l'API](api/api-contracts-api.md) : toutes les routes
- [Du document Unity au graphe](architecture/graph-conversion-architecture.md)
- [Le document d'une scène, d'Unity à l'interface](architecture/pipeline-unity-backend-front-architecture.md)
- [Le graphe d'une scène](architecture/GRAPH_EDITOR.md), [les barres de test](architecture/test-node-sync.md)
- [Interface responsive et PWA](architecture/responsive-ui.md)
- [Le prompt](prompts/PROMPT_STRUCTURE.md), [la sortie structurée](prompts/STRUCTURED_OUTPUT_EXPLANATION.md),
  [les appels à OpenAI](architecture/OPENAI_API_GPT5.md)
- [Champs du GDD choisis pour le contexte](architecture/FIELD_VALIDATION.md)
- [Discussion avec l'IA](architecture/conversations-ia.md)
- [Systèmes de jeu](guides/game-systems-integration.md) : tests de compétence, effort, réputation
- [Templates et profils d'auteur](guides/templates-et-profils-auteur.md)
- [Tests d'attribut à quatre issues, au format Unity](specifications/Unity_Dialogue_Format_4_Test_Results.md)
- [Ce que l'API ne fait pas](architecture/FONCTIONNALITES_MANQUANTES_API.md)

## Exploiter

- [Production](deployment/PRODUCTION.md) : le serveur, le déploiement, le retour arrière
- [Installer un autre serveur](guides/DEPLOYMENT.md), avec les modèles
  [Nginx](deployment/nginx.conf.example) et
  [en-têtes](deployment/nginx-headers.conf.example)
- [Sauvegardes des scènes](deployment/SAUVEGARDES.md)
- [Données : GDD, catalogues, scènes](deployment/DATA_MAINTENANCE.md)
- [Synchroniser le GDD depuis Notion](guides/GDD_NOTION_SYNC.md),
  [ce que l'API de Notion ne rend pas](notion_public_api_block_gap.md)
- [Tests avec un vrai modèle](troubleshooting/e2e-llm.md) : clé, budget, pannes

## Décisions, études et historique

Datés, gardés pour le pourquoi. Ils ne décrivent pas forcément l'application d'aujourd'hui.

**Décisions**

- [Refonte « Scène », architecture](architecture/refonte-scene-architecture.md) et
  [maquettes](design/refonte-scene/README.md)
- [Refonte 2026, maquettes](design/refonte-ui-2026/README.md), remplacées écran par écran par la précédente
- [Cibles de connexion du graphe](architecture/adr-graph-connection-targets-ui-shell.md) et
  [suivi de livraison](features/graph-connection-targets-delivery.md)
- [Cibles de performance du graphe](architecture/adr-008-perf-targets.md)
- Epic 0.9 : [audit](analysis/epic-00-9-audit.md), [exploration](analysis/epic-00-9-exploration-results.md),
  [décisions](analysis/epic-00-9-party-mode-decisions.md)

**Études**

- [Notes d'intention](Studies/notes-d-intention-2026-12-19.md)
- [Modèles de langage récursifs](https://arxiv.org/abs/2512.24601) (article, arXiv 2512.24601)
- Prompts : [niveaux](analysis/ANALYSE_PROMPTS_NIVEAUX.md), [évaluation du XML](analysis/EVALUATION_PROMPT_XML.md)
- Mécaniques : [suggérer des traits depuis les relations](mechanics/ANALYSE_APPROCHE_RELATIONS.md),
  [ce qui peut entrer dans le prompt](mechanics/INTEGRATION_MECANIQUES_STABLE.md)
- [Un appel complet à GPT-5 Mini](api_call_response_gpt5_mini.md)

**Historique**

- [Spécification technique d'origine](specifications/Spécification%20technique.md) et
  [génération modulaire](specifications/Specification_Generation_Modulaire_Dialogues.md)
- [Spécifications d'interface V1.0](features/v1.0-ux-specs.md),
  [recherche unifiée V1.5](features/v1.5-unified-context-search.md) (non réalisée)
- [Refactoring de janvier 2026](analysis/REFACTORING_ANALYSIS_2026.md),
  [barre supérieure, janvier 2025](ui-refactoring-header-2025-01.md)
- [Post-mortem des tests avec un vrai modèle](troubleshooting/post-mortem-e2e-llm.md),
  [positions perdues, mars 2026](troubleshooting/DEBUG-REPORT-POSITION-AND-LOAD-FAILURES.md)

## Ressources

- [Schéma JSON d'un dialogue Unity](resources/dialogue-format.schema.json), celui qui valide
- Exemples de dialogues : [Marc](resources/MarcHumanDialogue.xml),
  [Planescape](resources/Planescape_AStoryOfTorment.txt)
