---
title: Générer batch de nœuds depuis tous les choix existants (FR2)
type: feature
ticket: 2
created: '2026-12-16'
status: done
---

# Générer batch de nœuds depuis tous les choix existants (FR2)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ**

**Note:** Cette fonctionnalité existe déjà. Cette US sert de documentation de référence.
- ✅ Endpoint avec `generate_all_choices=True` implémenté
- ✅ Service `GraphGenerationService` avec génération parallèle
- ✅ Frontend avec bouton "✨ Générer pour tous les choix"
- ✅ Progression batch dans la modal
- ⚠️ Améliorations possibles : gestion des échecs partiels, interruption batch (peuvent être dans des US futures)

As a **utilisateur créant des dialogues dans le graphe**,
I want **générer automatiquement un nœud pour chaque choix non connecté d'un nœud parent en une seule requête**,
So that **je peux créer rapidement des branches de dialogue complètes sans générer chaque nœud individuellement**.

**Acceptance Criteria:**

**Given** j'ai un nœud avec des choix joueur (ex: "Accepter", "Refuser", "Questionner") dont certains n'ont pas de `targetNode` (ou `targetNode === "END"`)
**When** je sélectionne le nœud et clique sur "✨ Générer pour tous les choix"
**Then** un nœud est généré pour chaque choix non connecté
**And** tous les nœuds sont générés en <2 minutes (NFR-P2 batch, génération parallèle)
**And** chaque nœud est automatiquement lié au nœud parent (connexion parent→enfant via `via_choice_index`, voir Story 1.9)

**Given** je lance une génération batch
**When** la génération est en cours
**Then** la modal de progression affiche "Génération batch : X/Y nœuds" avec progression en temps réel
**And** je peux interrompre la génération batch (tous les nœuds en cours sont annulés, voir Epic 0 Story 0.8)

**Given** la génération batch réussit partiellement (ex: 5/8 nœuds générés, 3 échecs)
**When** les résultats sont affichés
**Then** les 5 nœuds réussis sont ajoutés au graphe avec auto-link
**And** un message d'erreur liste les 3 choix qui ont échoué avec raison (ex: "Choix 'Questionner' : timeout LLM")
**And** je peux régénérer individuellement les choix échoués (voir Story 1.10)

**Given** je génère un batch avec contexte GDD
**When** les nœuds sont générés
**Then** chaque nœud utilise le même contexte GDD (cohérence narrative)
**And** les nœuds sont variés (pas de répétition, chaque choix mène à un dialogue unique)
**And** chaque nœud est généré avec le contexte du choix spécifique (texte du choix inclus dans le prompt)

**Given** certains choix du nœud parent ont déjà un `targetNode` connecté
**When** je lance une génération batch
**Then** seuls les choix non connectés sont générés (pas de régénération des choix déjà connectés)
**And** un message informatif s'affiche "X choix déjà connecté(s), Y nouveau(x) nœud(s) généré(s)"

**Technical Requirements:**
- Backend : Endpoint `/api/v1/unity-dialogues/graph/generate-node` (existant) avec paramètre `generate_all_choices: bool`
  - Utilise `GraphGenerationService.generate_nodes_for_all_choices()` avec génération parallèle (asyncio.gather)
  - Filtre automatiquement les choix déjà connectés (targetNode existe et ≠ "END")
- Service : `GraphGenerationService` avec gestion erreurs par choix (échec d'un choix n'arrête pas les autres)
- Frontend : 
  - Composant `AIGenerationPanel.tsx` (existant) avec bouton "✨ Générer pour tous les choix"
  - Progression batch : `batchProgress` state avec `{current, total}` mis à jour en temps réel
- Progress : Modal `GenerationProgressModal` affiche progression batch (X/Y nœuds générés)
- Auto-link : Chaque nœud généré est connecté au parent via `suggested_connections` avec `via_choice_index` (voir Story 1.9)
- Interruption : Support interruption batch (Epic 0 Story 0.8) - annule toutes les générations en cours
- Tests : Unit (batch génération parallèle), Integration (API batch avec échecs partiels), E2E (workflow batch complet)

**Dev Notes:**
- **Génération parallèle :** Les nœuds sont générés en parallèle avec `asyncio.gather()` pour optimiser le temps de génération. Si un choix échoue, les autres continuent.
- **Filtrage automatique :** Seuls les choix sans `targetNode` (ou avec `targetNode === "END"`) sont générés. Les choix déjà connectés sont ignorés.
- **Limite de choix :** Pas de limite artificielle (3-8). Tous les choix non connectés sont générés. Si un nœud a 10 choix non connectés, 10 nœuds seront générés.
- **Sélection manuelle :** La sélection manuelle de 3-8 choix spécifiques n'est pas dans le scope. Si besoin, créer une story séparée "Story 1.2b: Générer batch avec sélection manuelle de choix".

**References:** FR2 (génération batch), NFR-P2 (LLM Generation <2min batch), Story 1.9 (auto-link), Story 1.10 (régénération), Epic 0 Story 0.8 (interruption)

---
