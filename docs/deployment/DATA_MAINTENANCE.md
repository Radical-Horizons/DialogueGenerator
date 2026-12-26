# Maintenance des Données GDD et Unity

## Contexte

Pour des raisons de déploiement en production, les dossiers suivants ne sont **plus des liens symboliques** mais des **dossiers réels** :

- `data/GDD_categories/` : Contient les fichiers JSON des catégories GDD (personnages, lieux, objets, etc.)
- `data/UnityData/` : Contient les catalogues de référence Unity (TraitCatalog.csv, SkillCatalog.csv, FlagCatalog.csv)
- `Assets/Dialogue/` : Contient les dialogues Unity JSON exportés (dossier réel, plus de lien symbolique)
- `Assets/Scenes/` : Contient les fiches de scène (`{id}.scene.json`), voir ci-dessous
- `Assets/Versions/` : Contient les versions des scènes (`{id}.versions/`), voir ci-dessous

## ⚠️ Important : comment le GDD est alimenté

**Option A — Sync intégrée (Notion → disque)** : l’application peut synchroniser le GDD depuis Notion via l’API **`/api/v1/gdd-notion-sync`** (configuration dans `data/gdd_notion_sync/settings.json`, token fichier ou `NOTION_API_KEY`). Guide : [`docs/guides/GDD_NOTION_SYNC.md`](../guides/GDD_NOTION_SYNC.md).

**Production** : `data/GDD_categories/` est versionné, et chaque déploiement le remet dans l'état du dépôt (`git reset --hard`). Une sync lancée depuis le site ne tient donc que jusqu'au déploiement suivant, et le serveur n'a pas de token Notion. Pour mettre à jour le GDD en ligne : sync complète en local, PR, déploiement, puis copie des nouvelles images (`data/gdd_images/`, hors de git) sur le serveur par `scp`.

**Option B — Chaîne externe** : sans utiliser la sync intégrée, le dossier `data/GDD_categories/` peut être mis à jour **manuellement** (ex. export depuis le projet Notion Scrapper, copie des JSON).

Le dossier `data/UnityData/` contient les catalogues CSV de référence Unity. Ces fichiers doivent être **mis à jour manuellement** si le système Unity change (nouveaux traits, compétences, drapeaux).

**Note** : Les dialogues Unity JSON générés sont exportés vers un chemin configuré (voir section "Export des Dialogues Unity JSON" ci-dessous), pas dans `data/UnityData/`.

## Processus de Mise à Jour

### Pour `data/GDD_categories/` (sans sync intégrée)

1. **Exporter les données depuis Notion** :
   - Exécuter les scripts du projet `Notion_Scrapper` :
     - `main.py` : Export des pages et bases de données Notion
     - `merge.py` : Agrégation des fichiers par catégorie
     - `filter.py` : Génération des variantes filtrées

2. **Copier les fichiers** :
   - Les fichiers générés se trouvent dans `../Notion_Scrapper/output/` ou `../Notion_Scrapper/GDD/`
   - Copier les fichiers JSON nécessaires vers `DialogueGenerator/data/GDD_categories/`
   - Fichiers attendus :
     - `lieux.json` ou `lieux_full.json`
     - `personnages.json` ou `personnages_full.json`
     - `objets.json` ou `objets_full.json`
     - `especes.json` ou `especes_full.json`
     - `communautes.json` ou `communautes_full.json`
     - `quetes.json` ou `quetes_full.json`
     - `dialogues.json` ou `dialogues_full.json`
     - `structure_narrative.json`
     - `structure_macro.json`
     - `structure_micro.json`

3. **Vérifier le format** :
   - Les fichiers doivent respecter le format attendu par `GDDLoader`
   - Format attendu : `{"lieux": [...], "personnages": [...], ...}` ou liste directe `[...]`

### Pour `data/UnityData/`

Ce dossier contient les **catalogues de référence Unity** (fichiers CSV) :
- `TraitCatalog.csv` : Catalogue des traits Unity
- `SkillCatalog.csv` : Catalogue des compétences Unity
- `FlagCatalog.csv` : Catalogue des drapeaux Unity

Ces fichiers sont utilisés par l'application pour valider et référencer les traits, compétences et drapeaux lors de la génération de dialogues.

**Le Notion fait autorité.** `TraitCatalog.csv` et `SkillCatalog.csv` se régénèrent depuis le GDD synchronisé :
1. Synchroniser les bases Notion `Compétences.json`, `Qualités.json` et `Défauts.json` (API `POST /api/v1/gdd-notion-sync/sync?category_file=…`).
2. `python -m scripts.generate_unity_catalogs_from_gdd`.

Un trait est une entrée des bases **Qualités** ou **Défauts** ; la relation « Défaut opposé » forme l'axe. On n'ajoute pas de trait à la main dans le CSV : on l'ajoute dans Notion. `tests/services/test_unity_catalogs_present.py` vérifie que le catalogue colle aux bases synchronisées.

Les flags du GDD (base Notion « Flags ») sont proposés dans l'app dès leur synchronisation, à côté de ceux de `FlagCatalog.csv`. Le jeu, lui, ne lit que le CSV : la validation d'une scène avertit quand elle utilise un flag qui n'y est pas. Pour l'y ajouter :

```
python -m scripts.generate_unity_catalogs_from_gdd --flags
```

Les lignes écrites à la main (`PLAYER_KILLED_BOSS`, `CADRAN_EMPORTE`…) sont gardées ; celles des flags `Flag_…` et `Compteur_…` sont réécrites depuis le GDD.

### Export des Dialogues Unity JSON

Les **dialogues Unity JSON générés** sont exportés vers un **chemin fixe** (pas dans `data/UnityData/`) :
- **Chemin** : `DialogueGenerator/Assets/Dialogue/` (dossier réel, plus de lien symbolique), posé par `DEFAULT_UNITY_DIALOGUES_PATH` dans `services/configuration_service.py`
- L'export se fait via l'endpoint `POST /api/v1/unity-dialogues/graph/save-and-write`

**⚠️ Problème d'export à résoudre** : Le dossier `Assets/Dialogue/` n'est plus un lien symbolique mais un dossier réel. L'export automatique vers Unity doit être revu pour fonctionner correctement en production. Voir Epic 1 pour les améliorations prévues.

**Action manuelle actuelle** : Les dialogues exportés dans `Assets/Dialogue/` doivent être copiés manuellement vers le projet Unity si nécessaire.

### Fiches de scène (`Assets/Scenes/`)

Chaque dialogue peut avoir une **fiche de scène** (PNJ, PJ, lieu, brief, fiches liées), rangée dans `Assets/Scenes/{id}.scene.json`, à côté de `Assets/Dialogue/` et jamais dedans.

- Elle s'écrit, se restaure et se supprime avec le document (`services/document_persistence_service.py`) ; l'API la rend sous la clé `scene` du document.
- Elle **ne se copie pas** vers le projet Unity : aucun export ne la contient.
- Elle est ignorée par git, comme les dialogues : la **sauvegarde de la nuit** la prend, avec `Assets/Dialogue/` et `Assets/Layouts/` (`docs/deployment/SAUVEGARDES.md`).
- Renommer ou copier un dialogue à la main sur le disque impose de faire de même avec sa fiche.

### Versions des scènes (`Assets/Versions/`)

Le serveur garde l'état **d'avant** certains enregistrements (`services/scene_version_service.py`) : une version toutes les 10 minutes d'écriture au plus, et une avant chaque suppression de réplique, lot, renommage de mécanique ou restauration.

- Un dossier par scène, `Assets/Versions/{id}.versions/` : `index.json` (la liste) et un `{versionId}.json` par version (document, fiche de scène, positions).
- 50 versions sans nom par scène ; une version nommée reste tant que la scène existe. Le dossier part avec la scène : ce n'est **pas** une sauvegarde de la bibliothèque (voir `docs/deployment/SAUVEGARDES.md`). Récupérer depuis une archive une scène encore présente y ajoute une version « Sauvegarde du … », sans effet sur la règle des 10 minutes.
- Un `index.json` abîmé ou absent se reconstruit depuis les fichiers lisibles. Une version abîmée s'affiche « VERSION ILLISIBLE » et ne se restaure pas ; la supprimer à la main est sans effet sur la scène.
- Aucun export ne lit ce dossier, et il est ignoré par git : la **sauvegarde de la nuit** le prend, avec `Assets/Journal/`.

### Schéma JSON Unity

Le **schéma JSON Unity** utilisé pour la validation est situé dans :
- `docs/resources/dialogue-format.schema.json`

Ce schéma est utilisé pour valider les dialogues avant export (uniquement en développement, pas en production).

**⚠️ Maintenance manuelle requise** : Si Unity met à jour son format de dialogue, ce schéma doit être mis à jour manuellement.

## Chemins de Configuration

Les chemins peuvent être configurés via variables d'environnement :

- `GDD_CATEGORIES_PATH` : Chemin vers le répertoire des catégories GDD (défaut : `data/GDD_categories`)
- `GDD_IMPORT_PATH` : Chemin vers le répertoire import/Bible_Narrative (défaut : `../import/Bible_Narrative`)

## Vérification

Pour vérifier que les données sont correctement chargées :

1. **Vérifier les logs au démarrage** :
   - Le serveur backend affiche les chemins utilisés et le nombre d'éléments chargés
   - Rechercher dans les logs : `"Chargement des fichiers GDD terminé"`

2. **Tester via l'API** :
   - `GET /api/v1/context/characters` : Liste des personnages
   - `GET /api/v1/context/locations` : Liste des lieux
   - `GET /api/v1/context/locations/regions` : Liste des régions

3. **Vérifier l'interface web** :
   - Le panneau de contexte doit afficher les personnages, lieux, etc.
   - Si les listes sont vides, vérifier que les fichiers JSON sont présents et correctement formatés

## Dépannage

### Problème : Les données ne se chargent pas

1. **Vérifier que les fichiers existent** :
   ```powershell
   Get-ChildItem "data/GDD_categories" -Filter "*.json"
   ```

2. **Vérifier le format JSON** :
   - Ouvrir un fichier et vérifier qu'il est valide JSON
   - Vérifier la structure attendue (clé principale ou liste directe)

3. **Vérifier les logs** :
   - Les erreurs de chargement sont loggées avec le niveau `WARNING` ou `ERROR`
   - Rechercher les messages contenant le nom du fichier problématique

### Problème : Les régions ne s'affichent pas

- Vérifier que `lieux.json` contient des lieux avec `"Catégorie": "Région"`
- Vérifier que les noms de régions sont corrects (pas de problèmes d'encodage)

## Notes pour le Développement Futur

- **Automatisation GDD** : la sync Notion intégrée couvre le flux API/UI ; la copie depuis `Notion_Scrapper` reste une alternative hors application
- **Export Unity** : Le système d'export automatique vers Unity doit être revu pour fonctionner avec le dossier réel `Assets/Dialogue/` (voir Epic 1 pour les améliorations prévues)
- **CI/CD** : Intégrer la mise à jour des données GDD dans le pipeline de déploiement
- **Monitoring** : Ajouter des alertes si les données GDD sont obsolètes ou manquantes

## Références

### GDD
- Code de chargement : `services/gdd_loader.py`
- Sync Notion → `data/GDD_categories/` : `services/gdd_notion_sync_service.py` et modules `services/gdd_notion_*.py`, `api/routers/gdd_notion_sync.py`, guide [`docs/guides/GDD_NOTION_SYNC.md`](../guides/GDD_NOTION_SYNC.md)
- Configuration des chemins : `services/gdd_paths.py`, `services/configuration_service.py`
- Documentation des chemins : `.cursor/rules/gdd_paths.mdc`

### Unity
- Export des dialogues : `api/routers/graph_io.py` (endpoint `POST /api/v1/unity-dialogues/graph/save-and-write`)
- Configuration du chemin Unity : `services/configuration_service.py` (méthode `get_unity_dialogues_path()`)
- Schéma JSON Unity : `docs/resources/dialogue-format.schema.json`
- Validateur de schéma : `api/utils/unity_schema_validator.py`
- Catalogues Unity (CSV) : `data/UnityData/` (TraitCatalog.csv, SkillCatalog.csv, FlagCatalog.csv)

---

**Dernière mise à jour** : 2026-04-06 (sync GDD Notion intégrée documentée ; chemins config)
