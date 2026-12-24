---
description: Récupération complète fiches Notion (corps + propriétés) — sync GDD et imports
paths:
  - "services/notion_api_client.py"
  - "services/notion_import_service.py"
  - "services/gdd_notion_sync_reader.py"
---
- **Corps de page (besoin central)** : utiliser uniquement `NotionAPIClient.get_page_content` pour obtenir tout le texte du corps (markdown enrichi `GET /v1/pages/{id}/markdown`, `Notion-Version: 2026-03-11`, puis repli arbre blocs). Ne pas ajouter de parcours « racine = seulement `blocks/.../children` » pour un export complet de page.
- **Fiche base de données → enregistrement GDD** : `fetch_record` (`services/gdd_notion_sync_reader.py`), seul chemin pour une base entière comme pour une fiche seule : `get_page` + `get_page_content` + `notion_page_to_gdd_record_merge_body_and_properties` ; ne pas omettre le mapper si des colonnes `rich_text` doivent alimenter les sections.
- **Sync bases sans corps** : seules les bases de `NOTION_DATABASE_COMPACT_TABLE_IDS` se passent de `get_page_content`. Ailleurs, `probe_database_body_sample` lit d'avance le corps des 3 premières lignes (gardé en cache) et signale au journal qu'elles sont vides ; les autres lignes sont toujours lues. La sonde n'arrête jamais un run : une ligne illisible y met fin, et la lecture ordinaire de cette ligne donne l'avertissement. Voir `docs/guides/GDD_NOTION_SYNC.md`.
- **Titres dans markdown Notion** (`<callout>`, `<span>**…**</span>`) : la normalisation avant découpe vit dans `normalize_notion_enhanced_markdown_for_section_split` ; toute évolution du découpage « sections » doit rester cohérente avec ce flux.
- **Référence** : `docs/notion_public_api_block_gap.md`.
