# Sauvegardes

Story 10.3. L'application archive chaque nuit les scènes et les données d'auteur, et en envoie une copie sans compte à un dépôt Git privé dès qu'il est réglé. Écran : Réglages › Sauvegardes (tout compte, sauf invité).

## Ce qui est sauvegardé

Un fichier `scenes-AAAAMMJJTHHMMSSZ.zip` par archive (heure UTC), avec un `manifest.json` (scènes, dates, empreinte de chaque fichier) :

- **Scènes** : dialogue, fiche, positions, journal d'édition, versions.
- **Base de l'application** (`data/app.db`) : comptes, préférences, partages, collections, conversations avec l'IA. Copiée proprement pendant que l'application tourne.
- **Fichiers d'auteur** : templates et leurs versions, profils, images des fiches, essais A/B, règles de contexte, budget.
- **Réglages locaux** : modèles, prix et synchro Notion changés sur ce serveur (`*.local.json`).

**Pas dedans** : `.env` et la clé Notion (`notion_token.secret`), le GDD (Notion en est la source), le suivi des coûts (`data/llm_usage/`), les journaux. Une archive d'avant le 26 décembre 2026 n'a que les scènes : l'écran la marque « SCÈNES SEULES ».

### Ce qui sort du serveur

L'archive complète reste sur le serveur, dans un dossier que seul le compte du service peut lire. Ce qui en sort est réduit :

| Copie | Contenu |
|---|---|
| Dépôt privé | Tout, mais chaque compte n'y garde que son identifiant technique et son rôle : ni nom, ni adresse, ni mot de passe ; le journal d'audit est vidé |
| Téléchargement par l'administrateur | Le même contenu |
| Téléchargement par un autre compte | Les scènes seules |

Au-delà de 50 Mo, la base sort en morceaux (`data/app.db.001`, `.002`…), car GitHub refuse un fichier de plus de 100 Mo, et les scènes avec lui. L'application et `restore_author_data.py` les rassemblent ; à la main : `cat data/app.db.* > app.db`.

Les versions d'une scène contiennent déjà le nom affiché de leur auteur : il part avec elles.

## Quand, et combien de temps

- Première sauvegarde du jour à partir de **4 h, heure de Paris**. Serveur arrêté à cette heure : elle se fait à son redémarrage. Il n'y a ni minuterie `systemd` ni `cron` à installer.
- Gardées : la dernière archive de chacun des 14 derniers jours, et la première de chacun des 6 derniers mois. Le jour même, la première et les neuf dernières restent jusqu'à minuit.
- Aucune archive lisible, une dernière archive vieille d'au moins deux jours, ou d'un jour après un échec : la section affiche une alerte, avec la raison si elle est connue.
- « Aucune scène trouvée sur le serveur, alors que la dernière sauvegarde en contient » : le dossier des scènes a sans doute disparu. Rien n'est archivé ni envoyé, et les archives existantes restent. Remettre le dossier, ou récupérer une scène ; la sauvegarde repart d'elle-même.

## Où

| Variable | Rôle | Défaut |
|---|---|---|
| `SCENE_BACKUP_DIR` | Dossier des archives | `~/DialogueGenerator-sauvegardes` en production (celui du compte qui lance le service), `data/scene_backups/` ailleurs |
| `SCENE_BACKUP_GIT_URL` | Dépôt privé qui reçoit chaque archive | vide : aucun envoi |
| `SCENE_BACKUP_GIT_SSH_KEY` | Chemin de la clé SSH privée de ce dépôt | vide |
| `SCENE_BACKUP_HEARTBEAT_URL` | Adresse appelée après chaque sauvegarde en sûreté | vide : aucun appel |

Place à prévoir : une vingtaine de fois le poids des scènes et des images (les images ne se compressent pas).

⚠️ Ne jamais mettre `SCENE_BACKUP_DIR` dans le dossier de l'application : le déploiement y fait `git reset --hard`. Le compte du service doit pouvoir y écrire.

À côté des archives, le dossier contient `state.json` (dernier envoi, dernier échec) et `depot.git` (copie de travail de l'envoi). `depot.git` se refait seul s'il est effacé.

## Activer la copie hors du serveur

Sans elle, perdre le disque du serveur, c'est perdre aussi les archives. À faire une fois, par le propriétaire du projet :

1. Sur GitHub, créer un dépôt **privé** et **vide**, réservé aux scènes (ni README ni licence).
2. Sur le serveur, avec le compte du service, créer une clé neuve, sans phrase secrète :

   ```bash
   ssh-keygen -t ed25519 -N "" -C "sauvegardes" -f ~/.ssh/scenes_sauvegarde
   cat ~/.ssh/scenes_sauvegarde.pub
   ```

3. Dans ce dépôt, *Settings › Deploy keys › Add deploy key* : coller la ligne affichée, cocher **Allow write access**. Cette clé n'ouvre que ce dépôt.
4. Ajouter au `.env` du serveur, puis redémarrer (`sudo systemctl restart dialogue-generator`) :

   ```bash
   SCENE_BACKUP_GIT_URL=git@github.com:<compte>/<depot-prive>.git
   SCENE_BACKUP_GIT_SSH_KEY=/home/<utilisateur>/.ssh/scenes_sauvegarde
   ```

5. Réglages › Sauvegardes, « Sauvegarder maintenant » : « Hors du serveur » passe à « ENVOYÉE ».

L'envoi fait un commit par archive et n'est jamais forcé. Un échec ne touche pas l'archive du serveur ; il est retenté toutes les heures.

| Message | Vérifier |
|---|---|
| Dépôt injoignable | Adresse du dépôt, réseau du serveur |
| Accès refusé | Clé collée dans **ce** dépôt, « Allow write access » coché, chemin de la clé, droits du fichier (`chmod 600`) |
| Envoi refusé par le dépôt | Règle de protection sur la branche du dépôt : la retirer. Ailleurs que sur GitHub, une taille de fichier maximale sous 50 Mo : la relever |
| Git absent du serveur | `sudo apt install git openssh-client` |

⚠️ L'historique Git garde pour toujours les scènes et les conversations supprimées. Le dépôt doit rester privé.

## Être prévenu d'une panne

- **Dans l'application** : une sauvegarde manquée ou un envoi en échec s'affiche à l'administrateur sur l'Accueil des scènes, et part au journal en `ERROR`.
- **Hors de l'application** : un surveillant extérieur, seul moyen d'apprendre que le serveur entier est tombé. L'application appelle `SCENE_BACKUP_HEARTBEAT_URL` une fois par archive, quand elle est gardée et, si un dépôt est réglé, envoyée. C'est l'absence d'appel qui prévient.

Exemple avec healthchecks.io (n'importe quel service du même genre convient) :

1. Créer un « check », période **1 jour**, délai de grâce **6 heures**, et y régler son adresse de courriel.
2. Copier son adresse (`https://hc-ping.com/…`) dans le `.env` du serveur, puis redémarrer :

   ```bash
   SCENE_BACKUP_HEARTBEAT_URL=https://hc-ping.com/<identifiant>
   ```

3. Réglages › Sauvegardes, « Sauvegarder maintenant » : le « check » passe au vert dans les deux minutes.

L'appel ne porte aucune donnée. L'adresse est à garder secrète : qui la connaît peut faire croire que tout va bien.

## Récupérer une scène

Réglages › Sauvegardes, « Récupérer une scène » sur l'archive voulue. Rien n'est jamais remplacé :

- scène **absente** du serveur : elle revient à l'Accueil de son propriétaire, avec sa fiche, ses positions, son journal, ses versions et ses dates. Si le serveur ne connaît pas ce propriétaire (compte disparu, ou scène qui n'en avait pas), elle va au compte qui la récupère. Un onglet resté ouvert dessus, plus avancé que la sauvegarde, garde son texte : à son prochain enregistrement il remplace la scène récupérée, et ce qui aurait été écrit dedans entre-temps. L'état remplacé reste dans Versions sous « Scène récupérée », et un message le dit. S'il y a plusieurs onglets, le plus avancé l'emporte, quel que soit l'ordre ; les autres se réunissent à lui ;
- scène **présente** : son contenu ne change pas ; l'état d'alors s'ajoute à ses versions sous « Sauvegarde du … ».

Une archive « ILLISIBLE » (fichier abîmé) reste sur le serveur : rien ne s'en récupère, et elle ne se télécharge pas, faute de pouvoir en retirer les mots de passe. Les autres restent utilisables.

## Remettre les données d'auteur

Comptes, conversations, templates, profils, images et réglages reviennent **tous ensemble**, à l'état de l'archive. Sur le serveur, avec le compte du service, dans le dossier de l'application :

```bash
sudo systemctl stop dialogue-generator
.venv/bin/python scripts/restore_author_data.py donnees ~/DialogueGenerator-sauvegardes/scenes-<date>.zip
sudo systemctl start dialogue-generator
```

- L'archive entière est vérifiée avant toute écriture. Service encore en marche, archive abîmée ou « scènes seules » : rien n'est modifié.
- Ce qui était en place part dans `data/avant-restauration-<date>/` ; à supprimer une fois le résultat vérifié (il contient des mots de passe chiffrés).
- Les scènes ne bougent pas : elles se récupèrent depuis l'écran.

## Après la perte du serveur

1. Réinstaller l'application (`docs/deployment/PRODUCTION.md`, `.env` compris), **sans la démarrer**.
2. Trouver une archive : une copie du dossier du serveur, un téléchargement de l'administrateur, ou une tirée du dépôt privé (la branche est `main` si le dépôt était vide au départ) :

   ```bash
   git clone git@github.com:<compte>/<depot-prive>.git scenes && cd scenes
   git log --oneline                                      # un commit par archive ; le dernier avant la perte
   git archive --format=zip -o archive.zip <commit>       # le nom du fichier est libre
   ```

   ⚠️ Un serveur réinstallé peut envoyer d'abord un état vide, à la suite des autres : prendre le dernier commit **d'avant la perte**, pas le plus récent.

   Utiliser `git archive`, pas le bouton « Download ZIP » de GitHub, qui ajoute un dossier autour des fichiers.
3. La mettre dans `SCENE_BACKUP_DIR`, puis remettre les données d'auteur :

   ```bash
   .venv/bin/python scripts/restore_author_data.py donnees ~/DialogueGenerator-sauvegardes/archive.zip
   ```

4. Archive du dépôt ou téléchargée : la commande liste les comptes à rouvrir (identifiant, rôle, nombre de scènes et de conversations). Redonner à chacun un nom et un mot de passe, demandé deux fois ; l'administrateur s'appelle `admin`, sinon l'application en crée un autre au démarrage :

   ```bash
   .venv/bin/python scripts/restore_author_data.py compte <identifiant> admin
   .venv/bin/python scripts/restore_author_data.py compte <identifiant> <nom>
   ```

   Un compte pas encore rouvert garde tout ce qu'il possède, mais personne ne peut s'y connecter. Une archive complète du serveur n'a rien à rouvrir.
5. Démarrer l'application. L'archive apparaît dans Réglages › Sauvegardes à sa date d'origine : récupérer les scènes une par une. Chacune retrouve son propriétaire, ses partages et ses collections.

   Un onglet est resté ouvert sur une scène perdue : ne pas le recharger. Récupérer la scène depuis un autre onglet, puis écrire un mot dans le premier : il rend tout ce qu'il tient, texte et options. Onglet déjà fermé : rouvrir la scène dans le même navigateur propose de reprendre la saisie qui n'était pas partie.

Procédure jouée par `tests/test_restore_author_data.py`.

## Vérifier de temps en temps

Télécharger une archive de production, la déposer dans `data/scene_backups/` d'une copie locale de l'application, et y récupérer une scène. Pour les données d'auteur, jouer `restore_author_data.py donnees` sur cette même copie.
