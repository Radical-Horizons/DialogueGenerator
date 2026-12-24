# Éditeur de Graphe Narratif - Guide Utilisateur

## Vue d'ensemble

L'éditeur de graphe narratif permet de visualiser, éditer et gérer les dialogues Unity JSON sous forme de graphe interactif. Inspiré d'Articy:Draft X, il transforme l'outil de génération de dialogues en un véritable IDE narratif.

## Accès

- **Vue Graphe de la scène** : `/scene?scene=<id>&vue=graphe`, ALT+2 dans une scène. `/graph-editor(/:id)` et `/?section=graph&dialogue=X` y redirigent.

> **Suivi (2026-03)** : décisions détaillées (sélecteurs de cibles branchés sur le store, merge formulaire, resync, implications tests E2E) → [`adr-graph-connection-targets-ui-shell.md`](./adr-graph-connection-targets-ui-shell.md).

## Interface

### Layout Principal

La vue Graphe occupe la zone de vue de la scène, entre la fiche et la barre d'état, à côté du classeur. Tout s'écrit dans les cartes : réplique, réponses, locuteur, titre, mécaniques et liens.

### Header

`GraphEditorHeader` expose une toolbar **binaire** selon la largeur du conteneur (pas seulement le viewport). Sous-composants (Epic 17.9) : `GraphToolbarTitleBlock`, `GraphToolbarToolsRow`, `GraphToolbarStatusRow`, `GraphToolbarUndoRedoButtons` ; logique menu dans `useGraphToolbarMenuItems.tsx`.

| Mode | Seuil conteneur | Comportement |
|------|-----------------|--------------|
| Confortable (full) | ≥640px (`GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX`) | Une rangée horizontale complète |
| Narrow | &lt;640px | Grille verticale (2 rangées actions/status dans la zone tools) |

Mesure : hook `useGraphToolbarLayoutMode` (`frontend/src/hooks/useGraphToolbarLayoutMode.ts`) — encapsule `useNarrowInlineSize(GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX, { measureParentClientWidth: true })`. Tokens : `graphToolbarChrome` dans `responsiveChrome.ts`. Détail : [`responsive-ui.md`](./responsive-ui.md).

> **Note (2026-06)** : l'ancien mode intermédiaire « compact desktop » (640–1099px, deux rangées) a été retiré ; le refactor tri-state complet est couvert par les stories 17.9–17.11 (plus de dette DT-1 séparée).

**Actions principales** :

- **Auto-layout** : Organise automatiquement les nœuds
- **Valider** : Vérifie le graphe
- **Enregistrement** : automatique (`PUT /documents/{id}`), état affiché dans la barre d'état
- **Exporter Unity** : Validation schéma puis `POST /unity-dialogues/graph/save-and-write` (écriture disque) ; option **Prévisualiser export** via `preview-export`
- **Télécharger JSON** : `GET /dialogues/{id}/download` depuis la bibliothèque Unity

### Canvas

- **Zoom** : Molette ou controls (coin bas-gauche)
- **Pan** : Clic + drag sur le fond
- **Minimap** : Vue d'ensemble (coin bas-droite)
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

### DialogueNode (Bleu)

- **Usage** : Réplique de PNJ avec ou sans choix
- **Ports** :
  - Entrée (haut) : Reçoit des connexions
  - Sorties (bas) : nextNode (1 port) ou choices (N ports)
- **Édition** : Speaker, Line

### TestNode (Orange)

- **Usage** : Test d'attribut avec branches success/failure
- **Ports** :
  - Entrée (haut) : Reçoit des connexions
  - Sorties (bas) : success (gauche), failure (droite)
- **Édition** : Test (format validé), Line (optionnel)

### EndNode (Gris)

- **Usage** : Fin de dialogue
- **Ports** : Entrée uniquement (pas de sortie)
- **Édition** : Non éditable (node technique)

## Interactions

### Sélection

- **Clic sur nœud** : Sélectionne et affiche dans le panel
- **Clic sur canvas** : Désélectionne

### Connexion

- **Drag depuis port de sortie vers port d'entrée** : Crée une connexion
- **Types de connexions** :
  - `nextNode` : Navigation linéaire
  - `choice` : Choix du joueur (index)
  - `success/failure` : Branches de test

### Déplacement

- **Drag nœud** : Repositionne manuellement
- **Snap to grid** : Alignement automatique (grid 15x15)

### Édition

1. Sélectionner un nœud
2. Modifier les propriétés dans le panel
3. Cliquer "Enregistrer"

### Suppression

1. Sélectionner un nœud
2. Cliquer sur 🗑️ dans le panel
3. Confirmer

## Vue Jouer de la scène (ancien « Preview scénario »)

La surimpression plein écran (`ScenarioPlaythroughOverlay`) a été retirée par la story 20.24 lot C :
le parcours joueur se fait dans la **vue Jouer** de la scène (`/scene?scene=<id>&vue=jouer`, ALT+3),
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

`?` dans une scène ouvre la liste, la même que Réglages › Raccourcis (`components/shared/generalShortcuts.ts`).

## Workflow Typique

### 1. Charger un Dialogue Existant

Ouvrir une scène depuis l'Accueil, puis la vue Graphe (ALT+2), ou l'adresse `/scene?scene=<id>&vue=graphe`.

### 2. Visualiser le Graphe

- Le graphe se charge automatiquement
- Utiliser zoom/pan pour naviguer
- La minimap (vue d'ensemble) est masquée par défaut : « CARTE » dans la barrette de zoom l'affiche ou la masque (`uiLayoutStore.showGraphMinimap`, non persisté). Affichée d'office, elle recouvrait le coin bas-droit du canvas — là où atterrissent les nœuds générés — et interceptait les clics sur leurs actions.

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
- ❌ Auto-layout Dagre (avec animation)
- ❌ Validation visuelle (badges, outline)
- ❌ Recherche & filtrage
- ❌ Export PNG/SVG

### Workarounds

- **Génération IA** : Utiliser l'interface principale puis ouvrir dans l'éditeur
- **Édition choix** : Modifier le JSON exporté manuellement
- **Auto-layout** : Dagre côté client pour recalcul rapide ; autres algorithmes via `POST /calculate-layout`
- **Recherche** : Utiliser Ctrl+F du navigateur dans le JSON exporté

## Architecture Technique

### Backend

- **Services** :
  - `services/graph_conversion_service.py` : Conversion Unity JSON ↔ ReactFlow, export pour validation schéma
  - `services/graph_validation_service.py` : Validation structurelle, simulation de flux (dead ends, cul-de-sacs, couverture)
  - `services/context_dropping_detector.py` / `services/ai_slop_detector.py` : Analyses qualité « context dropping » et « AI slop »
  - `services/context_dropping_rules_service.py` : Persistance des règles anti-context-dropping (`data/validation-rules/context-dropping.json`)
- **API REST** (JWT obligatoire sur ces routes) :
  - **Graphe** : préfixe `/api/v1/unity-dialogues/graph/` — I/O (`load`, `save`, `save-and-write`, `preview-export`), `generate-node`, `estimate-cost`, `validate`, `validate-schema`, `validate-lore-explicit`, `simulate-flow`, `calculate-layout`, `detect-ai-slop`, `detect-context-dropping`, `evaluate-dialogue-quality`, cycle de vie nœuds générés (`prompt`, `nodes/.../accept|reject|regenerate`). Détail et schémas : [Backend API Contracts — Graph editor API](../api/api-contracts-api.md#graph-editor-api-apiv1unity-dialoguesgraph).
  - **Export bibliothèque** : `/api/v1/dialogues/batch-export`, `preview-export`, `download` — voir [Export Unity Epic 5](../../README_API.md#export-unity-epic-5--matrice-preview--export--batch).
  - **Logs export** : `GET /api/v1/exports/logs`
  - **Règles context-dropping** : `/api/v1/validation/rules/context-dropping` (GET/PUT) — utilisées par défaut par `detect-context-dropping` quand les options ne les surchargent pas.
- **Client TS** : `frontend/src/api/graph.ts`

### Frontend

- **Store** : `graphStore.ts` (Zustand + temporal pour undo/redo)
- **Components** :
  - `GraphCanvas.tsx` : Canvas ReactFlow
  - `nodes/DialogueNode.tsx` : Nœud de dialogue
  - `nodes/TestNode.tsx` : Nœud de test
  - `nodes/EndNode.tsx` : Nœud de fin
  - `NodeEditorPanel.tsx` : Panel d'édition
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
6. **Édition Avancée** : React Hook Form + Zod pour tous les champs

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
