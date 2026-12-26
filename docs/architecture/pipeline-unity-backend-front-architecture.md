# Pipeline du document canonique (ADR-008)

Le **document canonique** d'une scène est le JSON Unity, partout : sur disque, dans l'API, dans
l'interface et dans le jeu. Décision et contexte :
[ADR-008](../../_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md)
dans `v10-architectural-decisions-adrs.md`. Livré par l'epic 16.

## Les six décisions

1. **Le serveur est propriétaire du document** : source canonique, révision, arbitrage des conflits.
2. **Les positions sont un fichier à part** (`Assets/Layouts/*.layout.json`), partagé par scène et soumis à la même concurrence.
3. **`schemaVersion` est dans le JSON**, avec le même sens pour l'interface, le serveur et Unity.
4. **Unity ne perd aucun champ** : même format strict, DTO alignés (à la charge du projet Unity).
5. **Un ancien document est amené à la forme canonique à la lecture** (liste nue, version antérieure, réponse sans `choiceId`) par `services/unity_document_format.py`, sans réécrire le fichier.
6. **Cible de taille** : plusieurs milliers de nœuds ; 4 réponses au plus en cinématique, 8 sinon. Bornes mesurées : [adr-008-perf-targets.md](adr-008-perf-targets.md).

## Modèle de données

- **Document** : objet racine avec `schemaVersion` (`UNITY_SCHEMA_VERSION`, 1.2.0) et `nodes`. `choices[].choiceId` est requis et stable. `node.id` est un identifiant stable, non éditable ; `title` est le libellé éditable. `END` est un pseudo-nœud, absent de `nodes`.
- Le schéma fait foi : [dialogue-format.schema.json](../resources/dialogue-format.schema.json).

## Serveur

- `GET /api/v1/documents/{id}` rend `document`, `schemaVersion`, `revision` ; `PUT` reçoit `document` et `revision`, rend la nouvelle révision et un rapport de validation. Révision périmée : `409` avec l'état actuel. Même contrat pour `/documents/{id}/layout`.
- Le serveur valide et normalise le document reçu ; il ne le reconstruit jamais depuis un graphe d'interface.
- **Brouillon** : l'enregistrement n'est pas bloqué par une scène incomplète. **Export** : la validation bloque, avec des erreurs structurées (`code`, `message`, `path`) de `api/utils/unity_schema_validator.py`.

## Interface

- La source de vérité est `document` pour le texte et `layout` pour les positions ; nœuds et liens n'en sont qu'une projection.
- Les identités d'interface sont stables : nœud = `node.id`, port d'une réponse = `choice:<choiceId>`, lien désigné par sa **sortie**, jamais par sa seule destination.

Projection et chemins d'export : [graph-conversion-architecture.md](graph-conversion-architecture.md).
