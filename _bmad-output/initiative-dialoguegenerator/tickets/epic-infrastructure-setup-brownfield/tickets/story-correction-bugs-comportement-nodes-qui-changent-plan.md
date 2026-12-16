---
title: Correction bugs comportement (nodes qui changent de place, etc.)
type: bugfix
ticket: 91
created: '2026-12-16'
status: done
---

# Correction bugs comportement (nodes qui changent de place, etc.)

Fichier de build manquant et story absente de sprint-status.yaml v6. Close done à la migration (2026-12-16) par déduction : l'épic 0 était done et l'application est en production (docs/deployment/PRODUCTION.md, tags v1.x). À rouvrir si un point reste à faire.

## Critères de l'épic (epics v6, epic-00-9.md)

As a **utilisateur travaillant sur l'éditeur de graphe**,
I want **que les nœuds conservent leur position après sauvegarde/chargement et que les TestNodes suivent leur parent lors du déplacement**,
So that **je peux travailler efficacement sans perdre mon organisation visuelle du graphe**.

**Acceptance Criteria:**

**Given** je déplace un DialogueNode dans le graphe (drag-and-drop)
**When** le DialogueNode est déplacé
**Then** tous les TestNodes associés suivent automatiquement leur parent
**And** les positions relatives entre parent et enfants sont préservées (offset x: +300, y: -150 + (choiceIndex * 200))

**Given** je déplace un nœud dans le graphe (drag-and-drop)
**When** je sauvegarde le dialogue
**Then** la position du nœud est persistée correctement
**And** après rechargement, le nœud est à la même position

**Given** je charge un dialogue avec des nœuds positionnés
**When** le graphe se charge
**Then** tous les nœuds apparaissent à leurs positions sauvegardées
**And** les TestNodes sont positionnés correctement relativement à leur parent
**And** aucune position n'est réinitialisée ou déplacée de manière inattendue

**Given** je génère plusieurs nœuds en batch (ex: 4 résultats de test)
**When** les nœuds sont créés
**Then** les nœuds sont positionnés avec détection de collision
**And** si collision détectée, les nœuds sont automatiquement décalés pour éviter chevauchement
**And** un espacement minimal de 50px est garanti entre nœuds

**Given** la détection de collision automatique est activée (toggle on)
**When** je génère un nouveau nœud depuis un parent
**Then** le nœud est positionné de manière logique (à droite du parent, légèrement décalé)
**And** si la position proposée chevauche un nœud existant, le nouveau nœud est décalé automatiquement
**And** les autres nœuds existants ne bougent pas

**Given** la détection de collision automatique est désactivée (toggle off)
**When** je génère un nouveau nœud depuis un parent
**Then** le nœud est positionné avec l'offset fixe (comportement actuel)
**And** je peux déplacer manuellement les nœuds si chevauchement

**Given** je déplace plusieurs nœuds rapidement (drag-and-drop multiple)
**When** les positions sont mises à jour
**Then** toutes les positions sont sauvegardées correctement (pas de perte de position)
**And** l'auto-save (Epic 0 Story 0.5) capture toutes les modifications de position

**Given** je charge un dialogue avec des nœuds sans position sauvegardée (données legacy)
**When** le graphe se charge
**Then** des positions par défaut sont générées (auto-layout)
**And** les positions sont sauvegardées pour les prochains chargements

**Given** l'auto-layout est appelé (bouton ou Ctrl+L)
**When** le layout est calculé
**Then** tous les nœuds sont repositionnés selon l'algorithme Dagre
**And** les nouvelles positions sont sauvegardées
**And** le graphe est visiblement réorganisé

**Technical Requirements:**

- Frontend : `graphStore.ts::updateNodePosition()` doit détecter TestNodes enfants et mettre à jour leurs positions
- Frontend : Fonction utilitaire `findFreePosition()` pour détection collision lors création nodes
- Frontend : Toggle on/off pour activation/désactivation détection collision (settings ou UI)
- Frontend : Vérifier `graphStore.ts::updateNodePosition()` persiste correctement dans dialogue JSON
- Frontend : Investiguer et corriger bug auto-layout (ligne 924-975 graphStore.ts)
- Backend : Vérifier sérialisation/désérialisation positions dans `services/dialogue_service.py`
- localStorage : Vérifier `saveNodePositions()` et `loadNodePositions()` fonctionnent correctement
- Tests : Unit (persistance position, suivi TestNodes, détection collision), Integration (sauvegarde/chargement positions), E2E (déplacer nœud → sauvegarder → recharger, auto-layout)
- Migration : Script migration données legacy (générer positions par défaut si manquantes)

**Dev Notes:**

**Problèmes identifiés (confirmés par utilisateur) :**

- ✅ TestNodes ne suivent pas leur parent lors déplacement → **À CORRIGER**
- ✅ Nodes se chevauchent lors création batch → **À CORRIGER**
- ⚠️ Auto-layout ne fonctionne pas → **À INVESTIGUER ET CORRIGER**
- Positions nœuds peuvent être perdues lors de sauvegarde/chargement
- localStorage positions peut être désynchronisé avec dialogue JSON

**Décisions prises (Party Mode 2026-01-23) :**

- TestNodes suivent toujours leur parent (pas de découplage manuel pour V1.0)
- Détection collision avec ajustement automatique (toggle on/off)
- Nodes peuvent être déplacés plus loin si nécessaire pour éviter collision
- Feedback visuel pendant génération : afficher nodes "vides" avant remplissage (amélioration UX)

**Références techniques :**

- `frontend/src/store/graphStore.ts::updateNodePosition()` (ligne 554-583) - À étendre pour TestNodes
- `frontend/src/store/graphStore.ts::applyAutoLayout()` (ligne 924-975) - À investiguer/corriger
- `frontend/src/store/graphStore.ts::generateFromNode()` (ligne 704-728) - À étendre avec détection collision
- `frontend/src/components/graph/GraphCanvas.tsx::handleNodesChange()` (ligne 171-189)
- Epic 0 Story 0.5 (auto-save) pour persistance automatique

**References:** NFR-R1 (Zero Blocking Bugs), Epic 0 Story 0.1 (stableID), Epic 0 Story 0.5 (auto-save)

---
