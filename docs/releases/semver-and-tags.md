# Version du produit et tags git

Règle pour les agents : `.claude/rules/app_versioning.md`. Mise en production : `/prod-release`.

| Événement | Version | Tag |
|---|---|---|
| PR d'epic fusionnée dans `main`, dans l'ordre des fusions | mineure | `vX.Y.0` sur le commit de fusion |
| Correctif déployé hors epic | patch | `vX.Y.Z` sur le commit déployé |

Le numéro d'une epic n'est pas un numéro de version : l'epic 17 a donné la `1.5.0`.

La version s'écrit dans `package.json`, à la racine. `npm run version:sync` la recopie dans
`frontend/package.json` et `api/app_version.py` ; `npm run verify:app-version` contrôle les trois.

Ce que contient chaque version, avec sa PR et son commit :
`.claude/skills/prod-release/references/epic-pr-map.md`, à compléter à chaque version.

Deux tags anciens ne suivent pas ce format : `1.0`, le même commit que `v1.0.0`, et `v1.1`, un
déploiement d'infrastructure.

```bash
git tag -l "v*" --sort=-v:refname
npm run release:commits-since-prod     # depuis le dernier tag vX.Y.Z
npm run verify:app-version
```

La rétrospective d'une epic comporte une section « Version livrée » : version, tag, PR.
