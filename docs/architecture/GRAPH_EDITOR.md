# Le graphe d'une scène

La vue Graphe est l'une des trois vues d'une scène, avec Script et Jouer
(`/scene?scene=<id>&vue=graphe`, ALT+2). Les anciennes adresses `/graph-editor(/:id)` et
`/?section=graph&dialogue=X` y mènent.

Ce document donne la carte des lieux. Ce qui se passe quand on s'en sert est dans les guides
d'auteur ([scène et vues](../guides/auteur/scene-et-vues.md), [jouer](../guides/auteur/jouer.md)) ; les pièges et les règles à
tenir en le modifiant sont dans `.claude/rules/graph_editor.md`, `scene_cards.md`,
`scene_fields.md`, `scene_keyboard.md`, `scene_script.md` et `scene_play.md`.

## Ce qu'on voit

- **Une carte par réplique** (`nodes/TextCardNode.tsx`) : la réplique, ses réponses, le locuteur,
  les mécaniques et les liens s'écrivent dedans. Il n'y a ni panneau latéral ni bouton
  d'enregistrement.
- **Trois paliers de zoom** : « situer », « lire », « écrire ». On n'écrit qu'au dernier.
- **Ports** : une entrée à gauche ; à droite la suite (`nextNode`), un port par réponse, et quatre
  par réponse testée, une issue chacun.
- **Fils** : `edges/CardLinkEdge.tsx` entre deux cartes proches, `edges/GutterEdge.tsx` pour le bout
  de fil d'une carte lointaine.
- **Fin** (`nodes/EndNode.tsx`) : non éditable.
- **Barre de test** (`testNode`) : nœud du store déduit d'une réponse testée, jamais dessiné. Voir
  [test-node-sync.md](test-node-sync.md).
- **Autour du canvas** : outils et santé au-dessus (`GraphEditorHeader.tsx`), recherche, export en
  image, zoom, vue d'ensemble « CARTE ».

## Ce qu'on fait

| Geste | Effet |
|---|---|
| Tirer un port vers une carte | relie |
| Lâcher un port dans le vide | crée une carte, génère la suite, ou relie une réplique cherchée par son nom |
| Glisser l'en-tête d'une carte | la déplace avec sa suite ; seule avec CTRL. Grille de 15 × 15 |
| Suppr sur une carte ou un fil | supprime sans question ; un message propose « Annuler » |
| `?` | la liste des raccourcis, la même que Réglages › Raccourcis (`utils/generalShortcuts.ts`) |

Où sont dessinés les liens et pourquoi :
[adr-graph-connection-targets-ui-shell.md](adr-graph-connection-targets-ui-shell.md).

## Le code

| Couche | Où |
|---|---|
| État | `store/graphStore.ts`, une slice par sujet dans `store/slices/` ; annuler et rétablir dans `undoSlice` |
| Calculs | fonctions pures de `utils/` (projection du document, arêtes, disposition) |
| Canvas | `components/graph/GraphCanvas.tsx`, qui assemble `useCanvasCards`, `useCanvasEdges`, `useCanvasMenus`, `useChoiceDrop`, `useCardKeyboard`, `CanvasViewFraming`, `SceneCanvasChrome` |
| Carte | `components/graph/nodes/textCard/` : en-tête, réplique, réponses, issues d'un test, pied à valider, paliers « lire » et « situer » |
| Coque | `components/scene/shell/SceneShell.tsx`, qui porte les trois vues |
| Client de l'API | `api/graph.ts`, `api/documents.ts` |

Le graphe affiché est une projection du document Unity, jamais une deuxième source :
[graph-conversion-architecture.md](graph-conversion-architecture.md). Routes et schémas :
[contrats de l'API, éditeur de graphe](../api/api-contracts-api.md#graph-editor-endpoints-apiv1unity-dialoguesgraph).

## La validation

`services/graph_validation_service.py` contrôle la structure (`validate`) et parcourt la scène comme
un joueur (`simulate-flow`). Codes rendus :

| Code | Sens |
|---|---|
| `missing_start` | aucune réplique de départ |
| `missing_stable_id` | identifiant absent, ou différent entre la réplique et son nœud |
| `missing_display_name` | nœud sans nom affiché (alerte) |
| `missing_dialogue_text` | ni réplique ni réponse écrite |
| `broken_reference` | lien vers une réplique qui n'existe pas |
| `missing_test` | barre de test sans test |
| `orphan_node` | aucun lien n'y mène (alerte) |
| `unreachable_node`, `dead_end_node` | hors de portée du départ ; le second vient de `simulate-flow` |
| `cul_de_sac_node` | rien ensuite, ou seulement la fin (alerte) |
| `cycle_detected` | boucle, parfois voulue (alerte) |

S'y ajoutent le schéma Unity (`validate-schema`), le contrôle du lore (`validate-lore-explicit`),
les tics de style (`detect-ai-slop`), l'oubli du contexte (`detect-context-dropping`, réglages dans
`data/validation-rules/context-dropping.json`) et la note de qualité par un modèle
(`evaluate-dialogue-quality`, payante).

## La vue Jouer

`/scene?scene=<id>&vue=jouer`, ALT+3 ou `P`. Elle parcourt la scène comme un joueur et n'écrit rien
dans le document.

| Couche | Où (`frontend/src/`) |
|---|---|
| Vue | `components/scene/play/` : `PlayView`, `PlayRail`, `PlaySimulation`, `PlayChoices` |
| Partie en cours, par scène | `store/playStore.ts` |
| Rejeu d'un parcours | `utils/playthroughReplay.ts` |
| Résolution et couverture | `utils/scenarioPlaythroughEngine.ts` |

| Touche | Action |
|---|---|
| `1` à `9` | choisir une réponse ; celle d'une réponse vide ouvre le Script |
| Entrée | continuer |
| Retour arrière | revenir d'un choix |
| `R` | rejouer depuis le début |
| `D` | tiroir de l'état (bureau) |
| `J` | aller à une réplique, par le plus court chemin |
| `G` | ouvrir la réplique en cours dans le graphe |

Le rail porte l'état qu'on peut changer : scores, traits, respect et influence, flags, effort,
réputation, issue imposée aux tests à venir ; il montre aussi l'historique des effets et les réponses
pas encore jouées. Sous 768 px il disparaît, et les réponses s'épinglent en bas de l'écran.
