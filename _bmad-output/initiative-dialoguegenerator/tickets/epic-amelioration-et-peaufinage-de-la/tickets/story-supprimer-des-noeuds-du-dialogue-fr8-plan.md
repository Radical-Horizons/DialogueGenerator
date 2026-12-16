---
title: Supprimer des nœuds du dialogue (FR8)
type: feature
ticket: 8
created: '2026-12-16'
status: done
---

# Supprimer des nœuds du dialogue (FR8)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ**

**Note:** Cette fonctionnalité existe déjà. La méthode `deleteNode()` existe avec modal de confirmation.

As a **utilisateur créant des dialogues**,
I want **supprimer des nœuds du dialogue**,
So that **je peux nettoyer et réorganiser le graphe en supprimant les nœuds non désirés**.

**Acceptance Criteria:**

**Given** j'ai un nœud dans le graphe
**When** je sélectionne le nœud et clique sur "Supprimer" (menu contextuel ou touche Delete)
**Then** une confirmation s'affiche "Supprimer ce nœud ? Les connexions seront également supprimées"
**And** j'ai les options "Supprimer" et "Annuler"

**Given** je confirme la suppression
**When** le nœud est supprimé
**Then** le nœud disparaît du graphe
**And** toutes les connexions (entrantes et sortantes) sont également supprimées
**And** le nœud est supprimé du dialogue (persisté)

**Given** je supprime un nœud avec plusieurs connexions
**When** le nœud est supprimé
**Then** un warning s'affiche "Nœud supprimé - X connexions supprimées"
**And** les nœuds orphelins sont détectés (validation structurelle, voir Epic 4)

**Given** je supprime plusieurs nœuds en sélection multiple
**When** je sélectionne 3 nœuds et appuie sur Delete
**Then** une confirmation s'affiche "Supprimer 3 nœuds ?"
**And** tous les nœuds sélectionnés sont supprimés en une seule action

**Given** je supprime un nœud par erreur
**When** je supprime le nœud
**Then** je peux annuler avec Ctrl+Z (undo, voir FR35)
**And** le nœud et ses connexions sont restaurés

**Technical Requirements:**
- Frontend : Action "Supprimer" dans menu contextuel `DialogueNode.tsx` + touche Delete keyboard
- Zustand store : `useGraphStore` avec méthode `deleteNode(nodeId)` + confirmation modal
- Backend : Endpoint `/api/v1/dialogues/{id}/nodes/{nodeId}` (DELETE) pour suppression
- Connexions : Suppression cascade des connexions (orphans détectés par validation)
- Undo/Redo : Integration avec système undo/redo (FR35, Epic 2)
- Tests : Unit (suppression logique), Integration (API delete), E2E (workflow suppression + undo)

**References:** FR8 (suppression), FR35 (undo/redo), FR40 (orphans), Epic 4 (validation structurelle)

---
