# Champs du GDD choisis pour le contexte

`context_config.json`, à la racine, dit quels champs de chaque type de fiche partent dans le contexte.
Les fiches viennent de Notion et leurs champs changent : un chemin écrit là peut ne plus exister.

- `services/context_field_detector.py` relève les champs réellement présents : chemin (imbriqués
  compris), fréquence, catégorie, et s'il s'agit d'une métadonnée (placée avant « Introduction »).
- `services/context_field_validator.py` compare le fichier à ce relevé et propose, pour un chemin
  absent, le champ qui lui ressemble.

## Ce qui se passe avec un champ absent

Il est **ignoré à la génération** : `ContextFieldManager.filter_fields_by_condition_flags` ne garde que
les champs qui existent. Au démarrage, une alerte donne le nombre de champs écartés, et le serveur
démarre quand même, production comprise. Le détail : `STARTUP_REPORT=full`, ou
`npm run diagnose:context-fields`.

`npm run dev:fast` saute ce contrôle ; à ne pas utiliser quand on touche au fichier.

## Vérifier et corriger

```bash
python scripts/validate_fields.py                          # résumé
python scripts/validate_fields.py --report                 # détail
python scripts/validate_fields.py --fix                    # corrections proposées, sans rien écrire
python scripts/validate_fields.py --element-type character # un seul type de fiche
```

`GET /api/v1/config/context-fields/{element_type}` liste les champs détectés, avec leur fréquence et leur
présence dans le fichier (`is_in_config`).

Un chemin est sensible à la casse et suit l'imbrication (`Background.Relations`). Avant de suivre une
suggestion, regarder sa fréquence : le champ proposé peut n'exister que sur deux fiches.
