---
title: Auto-link des nœuds générés au graphe existant (FR9)
type: feature
ticket: 9
created: '2026-12-16'
status: done
---

# Auto-link des nœuds générés au graphe existant (FR9)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ**

**Note:** Cette fonctionnalité existe déjà. Les connexions automatiques sont créées via `suggested_connections` dans l'API de génération.

As a **utilisateur générant des dialogues**,
I want **que les nœuds générés soient automatiquement liés à la structure du graphe existante**,
So that **je n'ai pas à créer manuellement les connexions après chaque génération**.

**Acceptance Criteria:**

**Given** je génère un nœud depuis un nœud parent existant
**When** le nœud est généré
**Then** une connexion automatique est créée du nœud parent vers le nouveau nœud
**And** la connexion est visible dans le graphe (flèche parent→enfant)

**Given** je génère un batch de nœuds depuis des choix joueur
**When** les nœuds sont générés
**Then** chaque nœud est automatiquement lié au nœud parent (connexion depuis le choix vers le nouveau nœud)
**And** chaque connexion utilise le texte du choix comme label (ex: "Accepter" → nœud généré)

**Given** je génère un nœud "Continue" (suite d'un dialogue existant)
**When** le nœud est généré
**Then** le nœud est automatiquement lié au nœud cible spécifié (targetNode mis à jour)
**And** la connexion est créée dans le bon sens (parent→nouveau nœud)

**Given** je génère un nœud sans contexte parent (génération standalone)
**When** le nœud est généré
**Then** le nœud est créé sans connexion automatique (nœud isolé)
**And** je peux créer manuellement des connexions vers ce nœud

**Given** je génère un nœud qui crée un cycle (A → B → C → A)
**When** le nœud est généré
**Then** le cycle est détecté par la validation (Epic 0 Story 0.6)
**And** un warning s'affiche "Cycle détecté" (non-bloquant)
**And** la connexion est créée quand même (cycles autorisés pour dialogues récursifs)

**Technical Requirements:**
- Backend : Service `UnityDialogueGenerationService` avec méthode `autoLinkNode(parentNodeId, newNodeId, choiceText?)`
- Frontend : Hook `useAutoLink` dans `GenerationPanel.tsx` qui crée connexion après génération
- Zustand store : `useGraphStore` avec méthode `createConnection(fromNodeId, toNodeId, label?)`
- Connexions : Format React Flow edge avec `source`, `target`, `label` (texte choix)
- Validation : Integration avec Epic 0 Story 0.6 (détection cycles)
- Tests : Unit (auto-link logique), Integration (connexion créée), E2E (workflow auto-link complet)

**References:** FR9 (auto-link), Story 1.1 (génération single), Story 1.2 (génération batch), Epic 0 Story 0.6 (validation cycles)

---
