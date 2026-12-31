# Données : GDD, catalogues Unity, scènes

Où vivent les données que l'application lit et écrit, et comment les tenir à jour. L'état de
l'application elle-même (comptes, collections, réglages) est dans `data/app.db` : `.claude/rules/storage.md`.

| Dossier | Contenu | Dans git |
|---|---|---|
| `data/GDD_categories/`, `data/Vision.json` | le GDD, extrait de Notion | oui |
| `data/gdd_images/` | images des fiches | non |
| `data/notion_cache/` | vocabulaire et guides, copiés de Notion | non |
| `data/UnityData/` | catalogues Unity : traits, compétences, flags (CSV) | oui |
| `Assets/Dialogue/` | les scènes, en JSON Unity | non |
| `Assets/Scenes/` | la fiche de chaque scène (`{id}.scene.json`) | non |
| `Assets/Layouts/` | la position des cartes du graphe | non |
| `Assets/Versions/` | les versions de chaque scène (`{id}.versions/`) | non |
| `Assets/Journal/` | le journal d'édition des répliques | non |
| `docs/resources/dialogue-format.schema.json` | le schéma JSON Unity qui sert à valider | oui |

Ce qui est hors de git part dans la sauvegarde de la nuit ([SAUVEGARDES.md](SAUVEGARDES.md)), images
du GDD exceptées.

## Mettre à jour le GDD

L'application le synchronise depuis Notion : [GDD_NOTION_SYNC.md](../guides/GDD_NOTION_SYNC.md).

**En production, une synchronisation ne tient pas** : chaque déploiement remet `data/GDD_categories/`
dans l'état du dépôt (`git reset --hard`), et le serveur n'a pas de jeton Notion. Pour mettre à jour le
GDD en ligne : synchronisation complète en local, PR, puis déploiement **depuis le même dossier**.

Images, vocabulaire et guides ne sont pas dans git : la dernière étape de `npm run deploy` les envoie,
quand la copie du poste est plus récente que celle du serveur ou que le serveur ne l'a pas.

- Une copie plus récente sur le serveur reste, et le déploiement l'annonce ; une image déposée à la main
  sur le site n'est jamais remplacée par une image de Notion.
- Rien ne se supprime sur le serveur, et une image retirée du site revient si le poste l'a encore.
- Si l'étape échoue, le déploiement reste valable : il affiche la commande qui la rejoue seule.

Une catégorie est un dossier de fiches (`personnages/*.json`, une fiche par fichier). Un ancien fichier
unique à la racine (`personnages.json`) se lit encore quand le dossier est absent ; le découper :
`python scripts/split_gdd_category_to_shards.py --category <clé>`.

Deux variables changent l'emplacement :

- `GDD_CATEGORIES_PATH` : le dossier des catégories (défaut `data/GDD_categories`) ;
- `GDD_IMPORT_PATH` : `Vision.json`, ou le dossier qui le contient (défaut `data/Vision.json`).

## Mettre à jour les catalogues Unity

**Notion fait autorité** sur les traits et les compétences. Leurs CSV se régénèrent :

1. synchroniser les bases `Compétences.json`, `Qualités.json` et `Défauts.json`
   (`POST /api/v1/gdd-notion-sync/sync?category_file=…`) ;
2. `python -m scripts.generate_unity_catalogs_from_gdd`.

Un trait est une entrée des bases Qualités ou Défauts ; la relation « Défaut opposé » forme l'axe. On
ne l'ajoute pas dans le CSV mais dans Notion : `tests/services/test_unity_catalogs_present.py` vérifie
que les deux concordent.

Les flags du GDD (base Notion « Flags ») sont proposés dans l'app dès leur synchronisation, à côté de ceux de `FlagCatalog.csv`. Le jeu, lui, ne lit que le CSV : la validation d'une scène avertit quand elle utilise un flag qui n'y est pas. Pour l'y ajouter :

```
python -m scripts.generate_unity_catalogs_from_gdd --flags
```

Les lignes écrites à la main (`PLAYER_KILLED_BOSS`, `CADRAN_EMPORTE`…) sont gardées ; celles des flags `Flag_…` et `Compteur_…` sont réécrites depuis le GDD.

## Les scènes

Le dossier `Assets/Dialogue/` est posé par `DEFAULT_UNITY_DIALOGUES_PATH`
(`services/configuration_service.py`). **Rien ne copie les scènes vers le projet Unity** : les télécharger depuis la bibliothèque. Un fichier copié à la main garde les champs d'éditeur, que la copie téléchargée n'a pas.

### Fiches de scène

- Une fiche s'écrit, se restaure et se supprime avec sa scène
  (`services/document_persistence_service.py`, chemins dans `services/scene_files.py`) ; l'API la rend sous la clé `scene` du document.
- Aucun export ne la contient : elle n'a rien à faire dans le projet Unity.
- Renommer ou copier une scène à la main sur le disque impose de faire de même avec sa fiche.

### Versions d'une scène

Le serveur garde l'état **d'avant** certains enregistrements (`services/scene_version_service.py`) : une
version toutes les dix minutes d'écriture au plus, et une avant chaque suppression de réplique, lot,
renommage de mécanique ou restauration.

Quand deux personnes ou deux onglets écrivent la même scène, l'état remplacé est gardé aussi : « Avant un
conflit » à chaque fois, sans délai, si le même champ a été écrit des deux côtés (une frappe qui continue
ne garde que son dernier état) ; « Avant une fusion » au rythme de l'écriture sinon.

- Un dossier par scène : `index.json` (la liste) et un `{versionId}.json` par version (document, fiche,
  positions).
- Cinquante versions sans nom par scène, plus cinquante « Avant un conflit », comptées à part ; une
  version nommée reste tant que la scène existe. Le dossier part avec la scène : ce n'est **pas** une
  sauvegarde de la bibliothèque. Récupérer depuis une archive une scène encore présente y ajoute une
  version « Sauvegarde du … », sans effet sur la règle des dix minutes.
- Un `index.json` abîmé ou absent se reconstruit depuis les fichiers lisibles. Une version abîmée
  s'affiche « VERSION ILLISIBLE » et ne se restaure pas ; la supprimer à la main est sans effet sur la
  scène.

### Schéma JSON Unity

Si Unity change son format de dialogue, `docs/resources/dialogue-format.schema.json` se met à jour à la
main. Il est lu par `services/unity_schema_validator.py`.

## Une liste de fiches est vide

1. Le rapport de démarrage dit ce qui a été chargé et d'où : `STARTUP_REPORT=full`, et la ligne
   « Chargement des fichiers GDD terminé » dans `data/logs/`.
2. `GET /api/v1/context/characters` rend ce que le serveur voit vraiment.
3. Un fichier illisible est écarté, avec une alerte à son nom dans les journaux.
4. Une région est un lieu dont `Catégorie` vaut `Région`.
