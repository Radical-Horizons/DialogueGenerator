---
title: Générer un nœud de dialogue single depuis un nœud parent dans le graphe (FR1)
type: feature
ticket: 1
created: '2026-12-16'
status: done
---

# Générer un nœud de dialogue single depuis un nœud parent dans le graphe (FR1)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ**

**Note:** Cette fonctionnalité existe déjà complètement. Cette US sert de documentation de référence.
- ✅ Endpoint `/api/v1/unity-dialogues/graph/generate-node` implémenté
- ✅ Composant `AIGenerationPanel.tsx` avec toutes les fonctionnalités
- ✅ Contexte parent intégré, streaming, auto-layout, auto-link

As a **utilisateur créant des dialogues dans le graphe**,
I want **générer un nœud de dialogue unique depuis un nœud parent existant avec assistance LLM**,
So that **je peux itérer rapidement sur la création de dialogues en construisant le graphe nœud par nœud**.

**Acceptance Criteria:**

**Given** j'ai un dialogue ouvert dans l'éditeur de graphe avec au moins un nœud existant
**When** je sélectionne un nœud parent et clique sur "✨ Générer nœud IA"
**Then** le modal `AIGenerationPanel` s'ouvre avec le contexte du nœud parent (speaker + line tronquée)
**And** je peux sélectionner un choix spécifique du parent ou laisser libre
**And** je peux saisir des instructions optionnelles (tone, style, theme)

**Given** j'ai configuré la génération (choix cible + instructions optionnelles)
**When** je clique sur "✨ Générer"
**Then** un nœud de dialogue est généré avec texte, speaker, et choix (si applicable)
**And** le nœud apparaît dans le graphe avec un stableID unique
**And** la génération se termine en <30 secondes (NFR-P2)

**Given** je lance une génération single depuis le graphe
**When** la génération est en cours
**Then** la modal de progression (Epic 0 Story 0.2) affiche le streaming en temps réel
**And** je peux interrompre la génération si nécessaire

**Given** la génération réussit
**When** le nœud est créé dans le graphe
**Then** le nœud est automatiquement positionné visuellement (auto-layout)
**And** le nœud est automatiquement lié au nœud parent si un choix a été sélectionné (auto-link, voir Story 1.9)
**And** je peux accepter ou rejeter le nœud (voir Story 1.4)

**Given** je spécifie des instructions de génération (tone, style, theme)
**When** le nœud est généré
**Then** le nœud respecte les instructions (tone cohérent, style demandé, theme présent)
**And** les instructions sont incluses dans le prompt LLM avec le contexte du nœud parent

**Technical Requirements:**
- Backend : Endpoint `/api/v1/unity-dialogues/graph/generate-node` (existant, à consolider)
  - Utilise `UnityDialogueOrchestrator` qui coordonne les services
  - Service : `UnityDialogueGenerationService.generate_dialogue_node()` avec Structured Output
  - Intègre le contexte du nœud parent dans le prompt (speaker + line + choix si applicable)
- LLM : Utilise provider sélectionné (OpenAI/Mistral via Epic 0 Story 0.3)
- Frontend : 
  - Composant `AIGenerationPanel.tsx` (existant, à améliorer) : Modal de génération depuis graphe
  - Composant `GenerationPanel.tsx` : Génération standalone (hors scope de cette story)
- Integration : Epic 0 Story 0.2 (Progress Modal) pour feedback streaming
- Auto-layout : Positionnement automatique du nouveau nœud dans le graphe (React Flow)
- Tests : Unit (génération nœud avec contexte parent), Integration (API génération graphe), E2E (workflow complet depuis graphe)

**Dev Notes:**
- **Différence avec génération standalone :** La génération depuis le graphe utilise le contexte du nœud parent (speaker, line, choix) pour créer une continuité narrative. La génération standalone (`GenerationPanel.tsx`) génère un nœud isolé sans contexte de graphe.
- **Architecture :** L'endpoint utilise `UnityDialogueOrchestrator` qui orchestre plusieurs services (prompt building, LLM generation, cost tracking). Ne pas appeler directement `UnityDialogueGenerationService` depuis l'endpoint.
- **Dépendances :** Story 1.4 (accept/reject) et Story 1.9 (auto-link) sont des améliorations qui s'appliquent après la génération. Cette story se concentre sur la génération elle-même.

**References:** FR1 (génération single), FR3 (instructions), NFR-P2 (LLM Generation <30s), Epic 0 Story 0.2 (Progress Modal)

---
