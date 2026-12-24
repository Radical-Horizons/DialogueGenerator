# Sauvegardes des scènes

Story 10.3. L'application archive toutes les scènes chaque nuit, et en envoie le contenu à un dépôt Git privé dès qu'il est réglé. Écran : Réglages › Sauvegardes (tout compte, sauf invité).

## Ce qui est sauvegardé

Un fichier `scenes-AAAAMMJJTHHMMSSZ.zip` par archive (heure UTC) : pour chaque scène, son dialogue, sa fiche, ses positions, son journal d'édition et ses versions, plus un `manifest.json` (titre, identifiant du propriétaire, dates, empreinte de chaque fichier).

**Pas dedans** : les comptes, les mots de passe, les clés, le GDD (Notion en est la source), les images, les coûts. Les versions d'une scène contiennent déjà le nom affiché de leur auteur : il part avec elles.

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
| Envoi refusé par le dépôt | Règle de protection sur la branche du dépôt : la retirer |
| Git absent du serveur | `sudo apt install git openssh-client` |

⚠️ L'historique Git garde pour toujours les scènes supprimées. Le dépôt doit rester privé.

## Récupérer une scène

Réglages › Sauvegardes, « Récupérer une scène » sur l'archive voulue. Rien n'est jamais remplacé :

- scène **absente** du serveur : elle revient à l'Accueil de son propriétaire, avec sa fiche, ses positions, son journal, ses versions et ses dates. Si le serveur ne connaît pas ce propriétaire (compte disparu, ou scène qui n'en avait pas), elle va au compte qui la récupère ;
- scène **présente** : son contenu ne change pas ; l'état d'alors s'ajoute à ses versions sous « Sauvegarde du … ».

Une archive « ILLISIBLE » (fichier abîmé) se télécharge encore, mais rien ne s'en récupère ; les autres restent utilisables.

## Après la perte du serveur

1. Réinstaller l'application et recréer les comptes.
2. Remettre une archive dans `SCENE_BACKUP_DIR` : une archive téléchargée, ou une tirée du dépôt privé (la branche est `main` si le dépôt était vide au départ) :

   ```bash
   git clone git@github.com:<compte>/<depot-prive>.git scenes && cd scenes
   git log --oneline                                      # un commit par archive ; le dernier avant la perte
   git archive --format=zip -o archive.zip <commit>       # le nom du fichier est libre
   ```

   ⚠️ Un serveur réinstallé peut envoyer d'abord un état vide, à la suite des autres : prendre le dernier commit **d'avant la perte**, pas le plus récent.

   Utiliser `git archive`, pas le bouton « Download ZIP » de GitHub, qui ajoute un dossier autour des fichiers.
3. Elle apparaît dans Réglages › Sauvegardes à sa date d'origine : récupérer les scènes une par une.

## Vérifier de temps en temps

Télécharger une archive de production, la déposer dans `data/scene_backups/` d'une copie locale de l'application, et y récupérer une scène.
