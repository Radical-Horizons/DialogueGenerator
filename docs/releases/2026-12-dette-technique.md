# Chantier dette technique (décembre 2026)

Ce qu'il faut savoir pour déployer cette version, ce qui change à l'écran, et ce qui reste ouvert.
Le détail de chaque règle vit dans `.claude/rules/` ; les procédures, dans `docs/deployment/`.

## Sur le poste, après avoir récupéré la branche

1. `npm run setup` (ou `pip install -r requirements-dev.lock`) : mypy est ajouté, cachetools passe en version 8.
2. Copier `data/llm_usage/` ailleurs **avant** de récupérer la branche si ces fichiers comptent : neuf fichiers
   d'usage (décembre 2025 à janvier 2026, environ 4,74 $) ne sont plus suivis par git et disparaissent du disque.
   Ils restent dans l'historique.
3. Export Unity : lancer `scripts/golden-export-local.py --snapshot` avant la mise à jour et `--check` après,
   puis chercher `skillCheck|_fr94|faction_title` dans `Assets/Dialogue`.
4. Les suites n'ont pas tourné sous un vrai Windows. Les types y sont vérifiés, les scripts PowerShell sont lus
   par PowerShell 7.4 ; `npm run test:premerge` sur le poste reste à faire une fois.

## Premier déploiement

- **Python 3.12 attendu sur le serveur** (`.python-version`). Le script s'arrête avant de toucher à quoi que ce
  soit si la version diffère. À vérifier avant : `/opt/DialogueGeneratorV2/.venv/bin/python --version`.
- Ne pas changer de modèle, de tarif ni lancer de synchro Notion pendant ce déploiement.
- Un onglet resté ouvert sur l'ancienne version peut échouer à générer une ouverture et écrase encore l'autre
  version en cas de conflit, jusqu'à son rechargement.
- **Migrations** 016 (journal d'audit en ajout seul), 017 (trois tables sans lecteur supprimées) et 018 (scènes
  fermées aux invités). Le retour arrière de la 017 passe par la sauvegarde de `app.db`.
- `-GenerationWaitSeconds 0` pour un correctif urgent, sans attendre la fin des générations.
- Le script de déploiement a été essayé contre un faux serveur seulement.

**Juste après** : ouvrir les scènes à montrer aux invités, sinon ils ne voient rien (`docs/deployment/PRODUCTION.md`).
Vérifier aussi Réglages › Sauvegardes : « Hors du serveur » doit afficher « ENVOYÉE ».

## Droits

- **Invité** : il lit les scènes ouvertes par leur propriétaire ou l'administrateur, en Script, Graphe et Jouer. Tout le
  reste demande un compte. Une scène fermée lui répond comme une scène absente.
- **Archives** : seul l'administrateur les télécharge ; un auteur récupère toujours une scène à la fois.
- **Quota de budget** : seul l'administrateur le change, pour lui dans Réglages › Modèles et budget, pour chaque auteur dans
  Administration › Utilisateurs. Un auteur lit le sien. Les quotas déjà réglés restent ; un compte sans quota a 10 $ par mois.
- **Réglages communs** : seul l'administrateur change les règles de contexte, les règles de détection de contexte ignoré et
  la synchronisation Notion (vocabulaire et guides compris). Un auteur les lit, actualise une fiche depuis son écran et
  règle les règles de ses propres templates.
- **Entre auteurs** : prompts, réponses, coûts, messages d'échec, journal d'export et essais A/B d'une scène ne se lisent
  plus sans pouvoir ouvrir la scène. Le lot arrêté d'un co-éditeur ne bloque plus la scène.

## Ce qui change à l'écran

- **Conflit d'enregistrement** : les deux versions se réunissent. Sur un même champ, le texte local reste et l'autre va
  dans Versions (« Avant un conflit », « Avant une fusion »).
- **Onglet fermé sans réseau** : la fin de la dernière phrase tapée est retrouvée à la réouverture. Fermer juste après
  la frappe pouvait en couper les dernières lettres.
- **CTRL+Z** annule aussi les changements de la fiche de scène, titre exclu. Une fiche repliée change sans signe visible.
- **Export Unity** : un dialogue non conforme est refusé avec ses erreurs ; une archive ZIP qui en contient un est
  refusée entière. « Options d'export » disparaît.
- **Coûts** : l'estimation compte le raisonnement du modèle. Les valeurs par niveau sont supposées, à recaler sur l'usage.
  Un appel coupé par le serveur à 240 s annonce qu'il a pu être facturé.
- **Réponses tronquées** de Mistral et d'OpenRouter : refusées. Un client mal configuré lève une erreur au lieu de rendre un
  texte factice. Aucun vrai fournisseur n'a été appelé pendant ce chantier.
- **Scène vidée de ses répliques** : elle s'enregistre vide ; la dernière réplique supprimée ne revient plus.
- **Consignes** : six templates « brief narratif » arrivent au premier démarrage. Appliquer un template remplace la
  distribution, le lieu, le brief et les fiches liées.
- **Tactile** : cibles de 44 px au doigt et sous 1024 px.

## API

Routes retirées, sans appelant dans l'interface : `GET /unity-dialogues/{filename}`,
`POST /unity-dialogues/graph/load`, `…/graph/save-and-write`, `…/graph/preview-export`,
`…/graph/validate-schema`, `…/graph/nodes/{id}/accept` et `reject`, `POST /context/estimate-tokens`,
`POST /dialogues/estimate-tokens` et `preview-prompt`. L'estimation d'une ouverture passe par
`POST /unity-dialogues/graph/opening/estimate-cost`.

## Reste ouvert

| Sujet | Pourquoi |
|---|---|
| Synchro des Flags | Notion n'a plus qu'une page par flag depuis le 2026-12-27, mais `Flags.json` porte encore les doublons. Une synchro ordinaire ne les retire pas : en local, synchro complète limitée à cette base (commande ci-dessous), puis PR et déploiement |
| Catalogue CSV de Unity | Non régénéré : `python -m scripts.generate_unity_catalogs_from_gdd --flags` |
| Fluidité du glisser à 500 répliques | Demande une machine avec carte graphique : `PERF_STRICT=1 npm run test:perf:graph` |
| openai 3, mistralai 3, sentry-sdk 3 | Versions majeures écartées, sans gain pour l'application |
| Trois entrées de `deferred-work.md` | Fonctions à décider, pas des défauts : extrait surligné dans la recherche, lignes de diagnostic qualitatives, forçage par influence dans Jouer |

Dans Notion, 30 pages en double sont à la corbeille, leur contenu réuni dans la page gardée. Deux flags mal nommés
ont repris leur nom : `Flag_perso_laios_arc_outcome` (il portait celui du Premier) et
`Flag_quete_textes_effaces_arc_outcome` (celui du Glossaire). Jusqu'à la synchro, l'application garde, pour chaque
nom en double, la fiche « Défini » au plus grand numéro.

```powershell
pwsh -File scripts/Invoke-DialogueApi.ps1 -Method POST -Path /api/v1/gdd-notion-sync/sync -QueryString "full=true&category_file=Flags.json"
```

Limites connues, sans correctif prévu :

- Fusionner deux versions d'une réplique peut dépasser huit réponses.
- Deux onglets du même compte partagent la même entrée du journal local.
- Une scène restaurée d'une archive, après qu'un autre auteur a utilisé puis supprimé son nom, montrerait les appels de
  cet auteur.
- Se déconnecter juste après un enregistrement en échec envoie une requête que le serveur refuse. Le texte reste dans
  le journal local et revient à la reconnexion.
