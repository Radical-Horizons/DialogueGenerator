---
title: Vérification fluidité UX et correction friction points
type: feature
ticket: 92
created: '2026-12-16'
status: done
---

# Vérification fluidité UX et correction friction points

Fichier de build manquant et story absente de sprint-status.yaml v6. Close done à la migration (2026-12-16) par déduction : l'épic 0 était done et l'application est en production (docs/deployment/PRODUCTION.md, tags v1.x). À rouvrir si un point reste à faire.

## Critères de l'épic (epics v6, epic-00-9.md)

As a **utilisateur utilisant l'application**,
I want **une expérience fluide sans friction ni latence perceptible, avec feedback visuel pendant la génération**,
So that **je peux travailler efficacement sans frustration et voir le progrès en temps réel**.

**Acceptance Criteria:**

**Given** je génère plusieurs nœuds en batch (ex: 4 résultats de test)
**When** la génération commence
**Then** les nœuds "vides" (squelettes) sont immédiatement créés et affichés dans le graphe
**And** je peux voir leur position avant qu'ils soient remplis avec le contenu généré
**And** je peux interagir avec le graphe pendant la génération (zoom, pan, déplacer autres nœuds)

**Given** je génère un dialogue avec LLM
**When** la génération est en cours
**Then** l'interface reste réactive (pas de freeze)
**And** je peux interagir avec d'autres parties de l'interface (navigation, édition autres nœuds)
**And** un indicateur de progression montre l'avancement (SSE progress modal)

**Given** je navigue dans l'interface (dashboard → graphe → édition)
**When** je change de vue
**Then** la transition est fluide (<100ms)
**And** aucun freeze ou lag perceptible ne se produit

**Given** je charge un dialogue avec beaucoup de nœuds (100+)
**When** le graphe se charge
**Then** le chargement est progressif (nœuds apparaissent progressivement)
**And** l'interface reste réactive pendant le chargement

**Given** je sauvegarde un dialogue
**When** la sauvegarde est en cours
**Then** un indicateur visuel discret s'affiche (spinner ou badge)
**And** je peux continuer à travailler (sauvegarde en arrière-plan)

**Given** je fais une action qui déclenche une erreur réseau
**When** l'erreur se produit
**Then** un message d'erreur clair s'affiche (non-bloquant)
**And** je peux réessayer ou continuer à travailler

**Technical Requirements:**

- Frontend : Créer nodes "squelettes" immédiatement lors début génération batch
- Frontend : Mettre à jour nodes progressivement avec contenu généré (SSE streaming)
- Frontend : Permettre interaction graphe pendant génération (pas de blocage UI)
- Performance : Profiler React (React DevTools Profiler) pour identifier composants lents
- Optimisation : Lazy loading composants lourds, memoization si nécessaire
- UX : Indicateurs de chargement discrets, feedback immédiat pour actions utilisateur
- Tests : E2E (navigation fluide, génération avec feedback visuel, chargement graphe large)
- Monitoring : Ajouter métriques performance (temps chargement, latence interactions)

**Dev Notes:**

**Points de friction identifiés :**

- ⚠️ Pendant génération batch, utilisateur bloqué sans feedback visuel → **NOUVELLE AMÉLIORATION UX**
- Latence lors chargement graphe large
- Freeze possible pendant génération LLM (même avec SSE)
- Transitions entre vues peuvent être lentes

**Optimisations possibles :**

- Créer nodes "squelettes" immédiatement (ID, position, type) avant génération contenu
- Virtualisation liste nœuds si >100 nœuds
- Debounce/throttle mises à jour position nœuds
- Code splitting React (lazy load composants lourds)

**Références techniques :**

- `frontend/src/store/graphStore.ts::generateFromNode()` (ligne 586-777) - À modifier pour créer nodes squelettes
- `frontend/src/components/graph/AIGenerationPanel.tsx` - Panel génération avec feedback
- Epic 0 Story 0.2 (Progress Modal SSE) - Réutiliser pour feedback génération

**References:** NFR-U1 (User Experience Fluidity), NFR-P2 (LLM Generation <30s), Epic 0 Story 0.2 (Progress Modal SSE)

---
