---
title: 'Sauvegarder toutes les scènes chaque jour et pouvoir en récupérer une'
type: feature
ticket: 3
created: '2026-12-24'
status: built
baseline_revision: '362428b2f485cea85aa936ecb17f986ee47174f9'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Reglages.dc.html
  - docs/deployment/PRODUCTION.md
  - docs/deployment/DATA_MAINTENANCE.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/backend_api.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R4

**Problem:** Rien ne sauvegarde les scènes : un disque perdu ou une scène supprimée par erreur ne se rattrapent pas.

**Approach:** L'application archive toutes les scènes chaque nuit dans un dossier hors du sien, et en envoie le contenu à un dépôt Git privé dès qu'il est réglé. Une section Sauvegardes des Réglages liste les archives, en crée, les télécharge et récupère une scène.

## Boundaries & Constraints

**Always:**
- Une sauvegarde ne bloque pas l'écriture et n'archive jamais un fichier à moitié écrit : verrou tenu le temps de lire une scène, archive écrite à côté puis renommée.
- Récupérer une scène n'écrase jamais son état actuel.
- Ni clés, ni mots de passe, ni fiches de compte dans une archive ou dans le dépôt privé ; seul l'identifiant du propriétaire y figure.
- **Déclenchement par l'application**, pas par le serveur : `deploy-production.ps1` n'installe aucune minuterie, et un processus séparé n'aurait pas le verrou d'écriture. L'échéance se lit dans les archives présentes (aucune pour aujourd'hui et 4 h passées, heure de Paris) : un redémarrage n'en perd ni n'en double aucune, une nuit manquée est rattrapée au démarrage.
- **Emplacement** `SCENE_BACKUP_DIR` ; défaut en production `~/DialogueGenerator-sauvegardes`, car le déploiement fait `git reset --hard` dans `/opt/DialogueGeneratorV2` et `/opt` n'est pas inscriptible ; ailleurs `data/scene_backups/`, ignoré par Git.
- Réglage du dépôt absent = aucun envoi, dit dans la section. L'envoi n'est jamais forcé ; son échec ne touche pas l'archive locale et il est retenté chaque heure.
- Archives du jour en cours : la première et les neuf dernières restent jusqu'à minuit, puis une seule par jour (la dernière). Sinon « Sauvegarder maintenant » après une suppression accidentelle effacerait l'archive du matin, seule à contenir la scène.
- Écran = `Reglages`, section Sauvegardes, tous ses états.

**Never:** créer le dépôt privé, une clé ou un accès ; se connecter à la production ; toucher aux scènes d'origine du poste ; scène, secret ou adresse privée dans un commit ; sauvegarde du GDD ; commit à la main ; retour des modifications du dépôt privé ; récupération de toutes les scènes d'un coup.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R4 | Contenu | Deux scènes, dont une avec fiche, journal et versions | Tous leurs fichiers, plus date, titre et propriétaire | Une scène au JSON illisible est archivée telle quelle et signalée |
| R4 | Rotation | 200 jours simulés | 14 quotidiennes et 6 mensuelles | Une archive non effaçable est journalisée |
| R4 | À la demande | Sauvegarde déjà en cours | Une seule à la fois, les deux demandes ont son résultat | Disque plein : message, aucune archive partielle |
| R4 | Scène supprimée | Archivée puis supprimée | Revient chez son propriétaire avec fiche, positions, journal, versions et dates | Propriétaire disparu : la scène va au compte qui récupère |
| R4 | Scène existante | Modifiée depuis l'archive | Contenu et révision intacts, version « Sauvegarde du 24 décembre 2026 » ; la refaire ne la double pas | — |
| R4 | Écriture en cours | Rafale d'enregistrements | Archive lisible, aucun enregistrement refusé | — |
| R4 | Hors du serveur | Deux jours simulés, puis dépôt injoignable | Deux états dans le dépôt, puis « Échec de l'envoi » et sa date | Message simple, sans adresse ni identifiant |
| R4 | Retard | Aucune archive, puis une vieille de 3 jours | Alerte | — |
| R4 | Archive abîmée | Octets modifiés | « ARCHIVE ILLISIBLE », les autres restent utilisables | 422, aucune scène modifiée |
| R4 | Accès | Invité, puis écrivain non propriétaire | 403 et section absente, puis accès | Identifiant d'archive invalide : 404 |

</frozen-after-approval>

## Code Map

- `services/document_persistence_service.py` -- `_lock`, `_replace_file`, chemins des compagnons (`.meta`, `.seq`), `delete_document` (:1035).
- `services/scene_version_service.py` -- `_is_due`, `_loses_reply` et `_prune` lisent la dernière version : ignorer l'origine `backup` dans l'échéance.
- `services/repositories/sqlite/dialogues_index_repository.py` -- `create` pose les dates à maintenant ; clé étrangère du propriétaire.
- `api/main.py` -- `lifespan` ; `gdd_notion_scheduler` est le précédent d'une tâche planifiée.
- `api/container.py`, `api/dependencies.py` -- injection, `require_non_guest`.
- `frontend/src/components/settings/` -- `settingsModel.ts`, `SettingsPage.tsx`, `SettingsBlock.tsx` ; pas de phrase « Chaque réglage s'applique aussitôt » ici.
- `frontend/src/components/scene/versions/sceneVersionsLabels.ts`, `types/sceneVersions.ts`, `api/schemas/documents.py` (:116) -- nouvelle origine.

Pièges : l'unité systemd réduit `PATH` au venv, donc `git` et `ssh` sont introuvables sans compléter celui du sous-processus ; index et fichiers peuvent diverger (entrée orpheline) ; `tzdata` n'est qu'une dépendance transitive.

## Tasks & Acceptance

**Execution:**
- [x] `services/scene_backup_archive.py` -- écrire, lire et vérifier une archive zip (`manifest.json` + fichiers rangés comme dans `Assets/`) -- vérification complète avant toute récupération.
- [x] `services/scene_backup_service.py` -- créer, lister, faire tourner, récupérer -- horloge injectée.
- [x] `services/scene_backup_remote.py` -- clone persistant, un commit par archive, envoi ; état dans `state.json` ; `SCENE_BACKUP_GIT_URL`, `SCENE_BACKUP_GIT_SSH_KEY`.
- [x] `services/scene_backup_scheduler.py`, `api/main.py`, `api/container.py`, `services/configuration_service.py` -- tâche du `lifespan`, hors de la boucle d'événements.
- [x] `services/{document_persistence_service,scene_version_service}.py`, `services/repositories/sqlite/dialogues_index_repository.py` -- lecture d'une scène sous verrou, recréation, version `backup`.
- [x] `api/routers/scene_backups.py`, `api/schemas/scene_backups.py` -- liste, création, contenu, téléchargement, récupération.
- [x] `frontend/src/api/sceneBackups.ts`, `components/settings/BackupsSettings.tsx` et modèle pur, `settingsModel.ts`, `SettingsPage.tsx`, libellé d'origine -- section selon la maquette.
- [x] `tests/services/test_scene_backup_*.py`, `tests/api/test_scene_backups.py`, Vitest, `e2e/scene-backup.spec.ts` -- une preuve par ligne de la matrice ; `tests/conftest.py` et le serveur e2e écrivent dans un dossier temporaire.
- [x] `docs/deployment/SAUVEGARDES.md`, `PRODUCTION.md`, `DATA_MAINTENANCE.md`, `.env.example`, `.gitignore`, `requirements.txt`, guide auteur, README de la refonte, contrats d'API, `CLAUDE.md`.

**Quatre preuves exigées à l'approbation (un test nommé chacune) :**
- [x] Une scène supprimée puis recréée sous le même identifiant n'est jamais écrasée : la présence se décide au moment de l'écriture, sous verrou, d'après le fichier du dialogue ; elle reçoit une version.
- [x] Un chemin piégé dans le zip (`../`, chemin absolu, lecteur Windows, barre inverse) est refusé sans rien écrire.
- [x] Une récupération qui échoue au milieu ne laisse ni fichier, ni dossier de versions, ni entrée d'index (échec provoqué à chaque étape).
- [x] La version « Sauvegarde du … » ne décale pas la règle des 10 minutes et n'empêche pas la version « Avant une suppression ».

**Acceptance Criteria:**
- R4 : WHEN le dossier de l'application est remis à l'état du dépôt (`git reset --hard`, `git clean -xfd`, sur une copie), the archives shall rester présentes et lisibles.
- R4 : WHEN l'historique du dépôt privé est la seule copie restante, the système shall lire une archive tirée de lui par `git archive`.
- R4 : WHEN une copie d'une vraie scène du poste est archivée, supprimée puis récupérée, the fichiers shall être identiques à l'octet.

## Implementation Notes

- **Clone nu et `git fast-import`** plutôt qu'un clone avec arbre de travail : ni conversion de fins de ligne, ni nom de fichier refusé par le poste, ni `git add` sur des milliers de fichiers. Même contrat (historique conservé, poussée ordinaire, un commit par archive).
- **Présence d'une scène** : création exclusive du fichier du dialogue sous verrou ; un autre processus qui la crée au dernier moment fait passer à la version ajoutée.
- **États ajoutés à la maquette** : « ENVOI EN COURS… » et « ENVOI EN ATTENTE » (première archive pas encore partie), « ▲ n SCÈNE(S) ABÎMÉE(S) » sur une archive dont une scène a un JSON illisible, « REVENUE À VOTRE ACCUEIL : PROPRIÉTAIRE INCONNU DU SERVEUR », erreur sur la ligne concernée.
- **Scène au contenu illisible et encore présente** : aucun bouton, puisqu'aucune version ne peut en être tirée (422 côté serveur).
- **Archive déposée à la main** sous un nom libre : listée à la date de son manifeste, jamais effacée par la rotation, jamais envoyée.
- **Acceptation** jouée sur des copies des 36 vraies scènes du poste (137 fichiers) : identiques à l'octet depuis l'archive locale après `git reset --hard` et `git clean -xfd`, puis depuis `git archive` du dépôt nu ; originaux inchangés (dates et tailles).

## Plan Change Log

## Review Triage Log

Relecture `quick`, itération 0. Toutes les remarques ont été vérifiées dans le code.

| # | Remarque | Verdict | Suite | Preuve |
|---|---|---|---|---|
| 1 | `_discard_clone` : `shutil.rmtree(onexc=…)` absent avant Python 3.12 | high | patch | La CI installe 3.11 (`ci.yml` :91, :158, :223, :292) ; le poste est en 3.13, ce qui le cachait. |
| 2 | La rotation peut effacer une archive mensuelle inaccessible un instant | high | patch | `_manifest_of` rend `None` sur toute `OSError` ; `_rotate` ne protège que la fenêtre quotidienne. |
| 3 | Dossier des scènes disparu : archive « réussie » de 0 scène | high | patch | `_validate_and_prepare_path` recrée le dossier vide ; une archive de 0 scène, état vert, vue sur la capture de l'e2e. |
| 4 | Serveurs PWA et perf : dossier et dépôt réels | medium | patch | Les deux configurations lancent `api.main` sans `SCENE_BACKUP_*`. |
| 5 | `last_modified_by` dans le manifeste | medium | patch | Contraire au bloc gelé (« seul l'identifiant du propriétaire y figure ») ; les Design Notes, qui le demandaient, sont corrigées. |
| 6 | Message faux pour une scène qui n'a jamais eu de propriétaire | low | patch | `owner_kept` est faux aussi quand `owner_id` est nul ; correction directe du texte. |

Trouvé à la vérification, hors relecture : `e2e/scene-backup.spec.ts` attendait `/scene` sans la vue que la coque ajoute, et supposait une autre scène présente ; corrigé (scène témoin).

## Design Notes

**Archive.** `manifest.json` : format, date, et par scène identifiant, titre, `owner_id`, `created_at`, `updated_at`, nombres de répliques et de versions, liste de ses fichiers avec empreinte. Fichiers rangés `Dialogue/`, `Scenes/`, `Layouts/`, `Journal/`, `Versions/<id>.versions/`, `.meta` et `.seq` compris, octets d'origine. À la lecture, les chemins se calculent depuis l'identifiant validé et la liste du manifeste ; toute entrée inattendue rend l'archive illisible. Jamais `extractall`. Identifiant d'archive horodaté (UTC, `Z`), jour calculé en `ZoneInfo("Europe/Paris")`, `tzdata` ajouté à `requirements.txt`. Liste mise en cache par (date, taille du fichier). Temporaires orphelins retirés au démarrage. Dossier en 0700 sous POSIX.

**Archives récupérables après la perte du serveur.** Le dépôt privé porte le même arbre, `manifest.json` compris : `git archive --format=zip` rend un fichier que le lecteur accepte (mêmes octets : `core.autocrlf=false` et `.gitattributes` `* -text`). Une archive déposée à la main dans le dossier est listée d'après la date de son manifeste.

**Récupérer.** Tout lire et vérifier avant d'écrire. Scène absente : sous `_lock`, `_snapshot`/`_restore`, fichiers, versions, puis index avec propriétaire et dates d'origine ; une entrée d'index orpheline (fichier disparu) est reprise, et remise en cas d'échec ; ensuite indexation FTS et audit `dialogue.recovered`, dont l'échec ne défait rien. Scène présente : version nommée ajoutée par `SceneVersionService`, origine `backup`, sans droit d'édition requis (tout compte non invité). Une seconde récupération identique (même empreinte, même nom) rend la version existante. `_is_due`, `_loses_reply` et la fusion d'empreintes de `_keep` ignorent les versions `backup`. Le serveur dit ce qu'il a fait (`recreated` ou `version_added`) ; l'écran suit cette réponse, pas ce qu'il croyait.

**Dates.** Nom de version « Sauvegarde du 24 décembre 2026 », jour de Paris, « 1er » compris ; il vient du serveur.

**Envoi.** `git` en sous-processus, délai borné, sans shell. Clone persistant dans le dossier de sauvegarde ; `fetch`, position sur la branche distante sans perdre d'historique, arbre remplacé par le contenu de l'archive (scènes supprimées comprises), un commit par archive non envoyée dans l'ordre, poussée ordinaire. Dépôt vide accepté. `PATH` complété (`/usr/local/bin`, `/usr/bin`, `/bin`), `GIT_TERMINAL_PROMPT=0`, `GIT_SSH_COMMAND` avec `BatchMode=yes`, `IdentitiesOnly=yes` et `StrictHostKeyChecking=accept-new`, variables `GIT_*` héritées retirées, identité de commit générique, signature et hooks coupés. Un clone abîmé se refait. Erreurs traduites (« Dépôt injoignable », « Accès refusé », « Envoi refusé par le dépôt ») ; journaux et réponses sans adresse, chemin de clé ni identifiant. `state.json` : dernier envoi réussi, dernier échec et sa raison. L'envoi ne tient pas le verrou des scènes.

**Écran.** Aucun bouton plein ni fenêtre de confirmation. Après une création, la liste se relit et l'envoi se suit sans rechargement tant qu'il court. Au téléphone, cibles de 44 px. Téléchargement par `apiClient` en blob. Une scène récupérée apparaît à l'Accueil sans recharger la page.

**Contraintes du poste pour les tests.** Jamais deux pytest à la fois ; jamais lire `.env` ; tout serveur lancé a `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées ; Playwright headless seulement, serveurs arrêtés ensuite ; aucun accès réseau vers GitHub ou la production, l'envoi se teste sur un dépôt nu local ; ne rien modifier dans `F:/Projets/DialogueGenerator` hors de ce worktree ; aucun `git stash`, commit ni push ; ne tuer que ses propres processus.

**Ce que l'auteur fera après la livraison** (détaillé dans `SAUVEGARDES.md`) :
1. Déployer : les archives quotidiennes démarrent seules, sans réglage.
2. Donner son accord, puis créer sur GitHub un dépôt **privé** vide, réservé aux scènes.
3. Sur le serveur, créer une clé SSH neuve ; la coller dans ce dépôt, *Settings › Deploy keys*, « Allow write access » coché. Elle n'ouvre que ce dépôt.
4. Ajouter `SCENE_BACKUP_GIT_URL` et `SCENE_BACKUP_GIT_SSH_KEY` au `.env` du serveur, puis redémarrer l'application.
5. Contrôle restant : télécharger une archive de production et en récupérer une scène sur une copie locale.

L'historique Git garde pour toujours les scènes supprimées. Les comptes ne sont pas sauvegardés : après la perte du serveur, une scène dont le propriétaire n'existe plus va au compte qui la récupère. Les versions de scène contiennent déjà le nom affiché de leur auteur ; il part avec elles.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_backup_*.py tests/api/test_scene_backups.py` -- expected: vert.
- `npm run test:premerge` et `npm --prefix frontend run typecheck` -- expected: vert, zéro erreur.
- `e2e/scene-backup.spec.ts` au modèle factice (clés LLM vidées) -- expected: scène supprimée puis récupérée avec fiche et versions.

**Manual checks:**
- Survie au déploiement sur une copie du dossier ; captures headless de la section et de l'Accueil.
