# Éditeur de Graphe Narratif - Guide Utilisateur

## Vue d'ensemble

L'éditeur de graphe narratif permet de visualiser, éditer et gérer les dialogues Unity JSON sous forme de graphe interactif. Inspiré d'Articy:Draft X, il transforme l'outil de génération de dialogues en un véritable IDE narratif.

## Accès

- **Vue Graphe de la scène** : `/scene?scene=<id>&vue=graphe`, ALT+2 dans une scène. `/graph-editor(/:id)` et `/?section=graph&dialogue=X` y redirigent.

> **Suivi (2026-03)** : décisions détaillées (liens branchés sur le store, coque de l'éditeur, implications tests E2E) → [`adr-graph-connection-targets-ui-shell.md`](./adr-graph-connection-targets-ui-shell.md).

## Interface

### Layout Principal

La vue Graphe occupe la zone de vue de la scène, entre la fiche et la barre d'état, à côté du classeur. Tout s'écrit dans les cartes : réplique, réponses, locuteur, titre, mécaniques et liens.

### Header

`GraphEditorHeader` tient en une rangée au-dessus du canvas, à toute largeur : opérations sur la sélection, outils (`GraphToolbarToolsRow`), santé. Annuler, rétablir et « Actions ▾ » passent par un portail dans la barre de vue de la scène, où les trois vues les gardent. La logique des menus vit dans `useGraphToolbarMenuItems.tsx`, les tailles dans `graphToolbarChrome` (`responsiveChrome.ts`). Titre et état d'enregistrement sont dans la fiche et la barre d'état de la scène.

**Actions principales** :

- **Auto-layout** : Organise automatiquement les nœuds
- **Valider** : Vérifie le graphe
- **Enregistrement** : automatique (`PUT /documents/{id}`), état affiché dans la barre d'état
- **Exporter Unity** : enregistrement de ce qui attend, puis `GET /dialogues/{id}/preview-export` (rendu du document enregistré et verdict du schéma) ; un document refusé ouvre ses erreurs et ne se télécharge pas. **Prévisualiser export** montre le même rendu
- **Télécharger JSON** : `GET /dialogues/{id}/download` depuis la bibliothèque Unity

### Canvas

- **Zoom** : molette, ou barrette « − 100 % · ÉCRIRE + │ AJUSTER » (à droite)
- **Pan** : clic + drag sur le fond
- **Carte** : vue d'ensemble « CARTE · n RÉPLIQUES » (coin bas-droite), absente d'un canvas étroit
- **Snap to Grid** : Alignement automatique

### Écrire dans une carte

- **Réplique, réponses, locuteur, titre** : un clic dans le texte de la carte, au palier « écrire »
- **Mécaniques** (test, trait requis, conditions, effets) : puces et « + » de la réponse, popover « Mécaniques de la réponse » ; test choisi au catalogue (`GET /mechanics/systems/skill-check-catalog`)
- **Suite et cibles** : tirer un port vers une carte, ou « Relier à… »

### Footer

- **Stats** : Nombre de nœuds et connexions
- **Erreurs** : Clic pour afficher les détails
- **Raccourcis** : Aide-mémoire

## Types de Nœuds

### Carte de texte (`dialogueNode`, `TextCardNode`)

- **Usage** : une réplique et ses réponses, écrites sur place
- **Ports** : entrée à gauche ; à droite, la suite (`nextNode`), un port par réponse, quatre par réponse testée (une issue chacun)

### Barre de test (`testNode`)

- **Usage** : nœud du store dérivé d'une réponse testée, jamais dessiné ; ses issues sont des lignes de la réponse
- **Synchronisation** : [`test-node-sync.md`](./test-node-sync.md)

### EndNode (Gris)

- **Usage** : Fin de dialogue
- **Ports** : Entrée uniquement (pas de sortie)
- **Édition** : Non éditable (node technique)

## Interactions

### Sélection

- **Clic sur une carte** : la sélectionne ; dans un texte au palier « écrire », ouvre le champ
- **Clic sur un fil** : le sélectionne, Suppr ou Retour arrière le délie
- **Clic sur canvas** : Désélectionne

### Connexion

- **Drag depuis port de sortie vers port d'entrée** : Crée une connexion
- **Types de connexions** :
  - `nextNode` : Navigation linéaire
  - `choice` : Choix du joueur (index)
  - issue de test : échec critique, échec, réussite, réussite critique
- **Lâcher dans le vide** : créer une carte, générer la suite ou relier une réplique cherchée par son nom

### Déplacement

- **Drag de l'en-tête d'une carte** : la repositionne avec sa suite, seule avec CTRL
- **Snap to grid** : Alignement automatique (grid 15x15)

### Suppression

- Suppr, Retour arrière ou le menu de la carte : la réplique part sans question, un toast propose « Annuler » pendant 6 s

## Vue Jouer de la scène (« Preview scénario »)

Le parcours joueur se fait dans la **vue Jouer** de la scène (`/scene?scene=<id>&vue=jouer`, ALT+3),
qui n'écrit rien dans le document.

### Accès

- `P` (hors champ), le bouton **Jouer** de la barre du graphe et **Qualités ▾ → Preview scénario** :
  `graphViewStore.requestPlayView()`. `SceneShell` sert la demande.

### Moteur et état

| Couche | Fichiers |
|--------|----------|
| Vue | `frontend/src/components/scene/play/` (`PlayView`, `PlayRail`, `PlaySimulation`, `PlayChoices`) |
| Partie (pas, réglages, par scène) | `frontend/src/store/playStore.ts` |
| Rejeu | `frontend/src/utils/playthroughReplay.ts` (`replayPlaythrough`, `playPathTo`) |
| Logique pure | `frontend/src/utils/scenarioPlaythroughEngine.ts` (résolution, couverture) |

### Raccourcis (vue Jouer)

| Touche | Action |
|--------|--------|
| `1`–`9` | Choisir une réponse (le chiffre d'une réponse vide ouvre le Script) |
| `Entrée` | Continuer (flux linéaire `nextNode`) |
| `Retour arrière` | Revenir d'un choix |
| `R` | Rejouer depuis le début |
| `D` | Tiroir de l'état (bureau) |
| `J` | Aller à une réplique (`JumpToNodeModal`, plus court chemin) |
| `G` | Ouvrir la réplique en cours dans le graphe |

Le rail porte l'état éditable : scores du test, traits du PJ, respect et influence, flags (booléens,
compteurs, énumérations), effort, réputation FR94, issue imposée aux tests à venir, synthèse de
visibilité, limites de simulation, historique des effets effaçable et couverture (réponses non testées).
Au téléphone (< 768 px), pas de rail : choix épinglés en bas, cibles de 44 px.

## Raccourcis Clavier

`?` dans une scène ouvre la liste, la même que Réglages › Raccourcis (`utils/generalShortcuts.ts`).

## Workflow Typique

### 1. Charger un Dialogue Existant

Ouvrir une scène depuis l'Accueil, puis la vue Graphe (ALT+2), ou l'adresse `/scene?scene=<id>&vue=graphe`.

### 2. Visualiser le Graphe

- Le graphe se charge automatiquement
- Utiliser zoom/pan pour naviguer
- La carte du coin bas-droit situe la vue dans la scène

### 3. Éditer un Nœud

- Zoomer jusqu'au palier « écrire »
- Cliquer dans le texte de la carte et écrire : tout s'enregistre seul

### 4. Organiser le Layout

- Cliquer "Auto-layout"
- Les nœuds s'organisent automatiquement
- Ajuster manuellement si besoin

### 5. Valider le Graphe

- Cliquer "Valider"
- Les erreurs s'affichent dans le footer
- Cliquer sur les erreurs pour voir les détails

## Validation

### Types d'Erreurs

- **missing_id** : Nœud sans ID
- **broken_reference** : Connexion vers nœud inexistant
- **empty_node** : Nœud sans contenu (ni line ni choices)
- **missing_test** : TestNode sans test d'attribut

### Types d'Avertissements

- **orphan_node** : Nœud sans connexion entrante
- **unreachable_node** : Nœud inaccessible depuis START
- **cycle_detected** : Cycle dans le graphe (peut être intentionnel)

## Limitations Actuelles (MVP)

### Non implémenté

- ❌ Génération de nœuds avec IA (depuis le graphe)
- ❌ Édition avancée des choix (conditions, mécaniques RPG)
- ❌ Animation de la disposition automatique
- ❌ Validation visuelle (badges, outline)
- ❌ Recherche & filtrage
- ❌ Export PNG/SVG

### Workarounds

- **Génération IA** : Utiliser l'interface principale puis ouvrir dans l'éditeur
- **Édition choix** : Modifier le JSON exporté manuellement
- **Recherche** : Utiliser Ctrl+F du navigateur dans le JSON exporté

## Architecture Technique

### Backend

- **Services** :
  - `services/graph_conversion_service.py` : Conversion Unity JSON ↔ ReactFlow, export pour validation schéma
  - `services/graph_validation_service.py` : Validation structurelle, simulation de flux (dead ends, cul-de-sacs, couverture)
  - `services/context_dropping_detector.py` / `services/ai_slop_detector.py` : Analyses qualité « context dropping » et « AI slop »
  - `services/context_dropping_rules_service.py` : Persistance des règles anti-context-dropping (`data/validation-rules/context-dropping.json`)
- **API REST** (JWT obligatoire sur ces routes) :
  - **Graphe** : préfixe `/api/v1/unity-dialogues/graph/` — I/O (`load`), `generate-node`, `estimate-cost`, `validate`, `validate-lore-explicit`, `simulate-flow`, `calculate-layout`, `detect-ai-slop`, `detect-context-dropping`, `evaluate-dialogue-quality`, cycle de vie nœuds générés (`prompt`, `nodes/.../accept|reject|regenerate`). Détail et schémas : [Backend API Contracts — Graph editor API](../api/api-contracts-api.md#graph-editor-api-apiv1unity-dialoguesgraph).
  - **Export bibliothèque** : `/api/v1/dialogues/batch-export`, `preview-export`, `download` — voir [Export Unity Epic 5](../../README_API.md#export-unity-epic-5--matrice-preview--export--batch).
  - **Logs export** : `GET /api/v1/exports/logs`
  - **Règles context-dropping** : `/api/v1/validation/rules/context-dropping` (GET/PUT) — utilisées par défaut par `detect-context-dropping` quand les options ne les surchargent pas.
- **Client TS** : `frontend/src/api/graph.ts`

### Frontend

- **Store** : `graphStore.ts` (Zustand), une slice par sujet dans `store/slices/` (`undoSlice` pour undo/redo) ; les calculs sur le graphe sont des fonctions pures de `utils/`
- **Components** :
  - `GraphCanvas.tsx` : canvas ReactFlow, qui assemble `useCanvasCards`, `useCanvasEdges`, `useCanvasMenus`, `useChoiceDrop`, `useCardKeyboard`, `CanvasViewFraming` et `SceneCanvasChrome`
  - `nodes/TextCardNode.tsx` : carte d'une réplique, où tout s'écrit ; ses parties (en-tête, réplique, réponses, issues d'un test, pied à valider, paliers « lire » et « situer ») sont dans `nodes/textCard/`
  - `nodes/EndNode.tsx` : nœud de fin
  - `edges/CardLinkEdge.tsx`, `edges/GutterEdge.tsx` : fil entre deux cartes, bout de fil vers une carte lointaine
- **Page** : le graphe vit dans `SceneShell` (`GraphEditor`)

## API REST (graphe et validation)

L’éditeur consomme l’API sous le préfixe **`/api/v1/unity-dialogues/graph`** (chargement, sauvegarde, validation structurelle, schéma Unity, lore explicite, simulation de flux, détection AI slop / **context dropping**, juge qualité LLM, génération de nœud, etc.). JWT obligatoire sur ces routes.

- **Contrat détaillé** : [`docs/api/api-contracts-api.md`](../api/api-contracts-api.md) (section *Graph Editor Endpoints* et *Validation rules — context dropping*).
- **Règles anti-context-dropping persistées** : `GET` / `PUT` **`/api/v1/validation/rules/context-dropping`** → fichier `data/validation-rules/context-dropping.json` (voir `ContextDroppingRulesService`).

## Support

Pour signaler un bug ou demander une feature :
1. Vérifier la section "Limitations Actuelles"
2. Consulter les logs de validation
3. Exporter le JSON et partager si nécessaire

## Roadmap

### Phase 2 (Futures Features)

1. **AI Generation Panel** : Générer des nœuds en contexte
2. **Auto-layout Dagre** : Layout avec animation
3. **Validation Visuelle** : Badges et outlines colorés
4. **Recherche** : Barre de recherche avec highlight
5. **Export PNG/SVG** : Export visuel du graphe

### Phase 3 (Polish)

1. **Tests** : Vitest + Playwright
2. **Tooltips** : Sur tous les boutons
3. **Animations** : Transitions fluides
4. **Accessibilité** : Navigation clavier complète
5. **Documentation** : Vidéo démo

## Références

- **ReactFlow** : https://reactflow.dev/
- **Zustand** : https://github.com/pmndrs/zustand
- **Zundo** : https://github.com/charkour/zundo
- **Plan détaillé** : Voir `.cursor/plans/graph_editor_visual_*.plan.md`
