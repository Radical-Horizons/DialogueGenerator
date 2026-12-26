# Conversion JSON Unity ↔ graphe

Une scène existe sous trois formes. Les confondre a produit la plupart des bugs de liaisons
perdues et de réponses décalées.

## Les trois couches

### 1. Le document : JSON Unity

Format de stockage, d'enregistrement et d'échange avec le jeu. Seule source de vérité.
Objet racine avec `schemaVersion` et `nodes` ; un ancien fichier en tableau nu est accepté en
lecture.

Il **ne contient ni positions ni nœuds de test**. Une réponse testée porte ses quatre issues dans
quatre champs :

```json
{
  "schemaVersion": "1.2.0",
  "nodes": [
    {
      "id": "START",
      "speaker": "…",
      "line": "Bonjour",
      "choices": [
        {
          "choiceId": "c1",
          "text": "Répondre",
          "test": "Raison+Diplomatie:8",
          "testCriticalFailureNode": "node-a",
          "testFailureNode": "node-b",
          "testSuccessNode": "node-c",
          "testCriticalSuccessNode": "node-d"
        }
      ]
    }
  ]
}
```

### 2. La projection : nœuds et liens

Ce que le canvas affiche. Elle se calcule depuis le document, dans les deux sens et à deux
endroits, qui doivent rester alignés :

| | Interface | Serveur |
|---|---|---|
| Document → graphe | `documentToGraph` | `GraphConversionService.unity_json_to_graph` |
| Graphe → document | `graphToDocument` | `GraphConversionService.graph_to_unity_document` |
| Sert à | afficher et enregistrer sans aller-retour | valider, évaluer ou exporter un graphe reçu par l'API |

Une réponse testée y gagne un **nœud de test** (`testNode`), intermédiaire entre la réponse et
ses quatre issues : c'est un artefact de projection, jamais écrit dans le document. Le canvas des
cartes ne le dessine pas non plus : il montre une ligne par issue. Édition de ces nœuds :
[test-node-sync.md](test-node-sync.md).

### 3. L'état de vue : positions et cadrage

- **Positions** : fichier à part, `GET`/`PUT /api/v1/documents/{id}/layout`, avec sa propre
  révision. Jamais dans `localStorage`.
- **Cadrage** (zoom, défilement) : état local de React Flow, non enregistré.
- Ni l'un ni l'autre n'a d'influence sur les liens ou les issues.

React Flow est en mode contrôlé (ADR-007) : ses nœuds et ses liens viennent du store, et de lui
seul. Un export PNG ou SVG photographie donc l'état du store.

## Enregistrer n'est pas exporter

- **Enregistrer** : `PUT /api/v1/documents/{id}`, au fil de la saisie. `graphToDocument` ne
  normalise ni ne valide rien : son résultat s'enregistre, il ne se télécharge pas.
- **Exporter** : validation bloquante, enregistrement, puis
  `GET /api/v1/dialogues/{id}/preview-export` sert le fichier normalisé et validé par le serveur.
  Un graphe jamais enregistré passe par `POST /api/v1/unity-dialogues/graph/save-and-write`.

Le fichier destiné à Unity vient donc toujours du serveur : une seule normalisation
(`services/unity_export_normalizer.py`), quelle que soit la porte de sortie. Les golden de
`tests/fixtures/unity_dialogues/` figent les chemins un par un.

## Références

- Schéma : `docs/resources/dialogue-format.schema.json`
- Routes : `api/routers/documents.py`, `api/routers/graph_io.py`
- Règles d'édition : `.claude/rules/graph_editor.md`, `.claude/rules/testnode_sync.md`
- Décisions ADR-006 (enregistrement) et ADR-007 (React Flow contrôlé) :
  `_bmad-output/initiative-dialoguegenerator/architecture/v10-architectural-decisions-adrs.md`
