---
title: Afficher coûts LLM cumulatifs (daily, monthly) (FR74)
type: feature
ticket: 13
created: '2026-12-16'
status: done
---

# Afficher coûts LLM cumulatifs (daily, monthly) (FR74)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ**

**Note:** Cette fonctionnalité existe déjà. Le composant `UsageDashboard.tsx` et l'endpoint `/api/v1/costs/usage` sont implémentés.

As a **utilisateur générant des dialogues**,
I want **voir mes coûts LLM cumulatifs (quotidien, mensuel)**,
So that **je peux suivre mon budget global et identifier les tendances de consommation**.

**Acceptance Criteria:**

**Given** je consulte le dashboard de coûts
**When** j'ouvre la section "Coûts cumulatifs"
**Then** je vois : coût aujourd'hui (€), coût ce mois (€), coût total (tous temps)
**And** un graphique linéaire montre l'évolution des coûts sur les 30 derniers jours

**Given** je consulte les coûts cumulatifs
**When** je change la période (quotidien → mensuel → annuel)
**Then** le graphique se met à jour avec les données de la période sélectionnée
**And** les totaux sont recalculés (ex: "Janvier 2026: 45€")

**Given** je consulte les coûts par provider (OpenAI vs Mistral)
**When** j'ouvre le breakdown par provider
**Then** je vois : coût OpenAI (€), coût Mistral (€), pourcentage de chaque provider
**And** un graphique en camembert montre la répartition (ex: "OpenAI 70%, Mistral 30%")

**Given** je dépense plus que d'habitude un jour
**When** le coût quotidien dépasse la moyenne (ex: +50%)
**Then** un indicateur visuel s'affiche "Dépense élevée aujourd'hui"
**And** un tooltip explique la raison (ex: "5 générations batch aujourd'hui")

**Given** je configure un budget mensuel (Epic 0 Story 0.7)
**When** je consulte les coûts cumulatifs
**Then** un indicateur de progression s'affiche "Budget: 45€ / 100€ (45%)"
**And** une barre de progression visuelle montre l'avancement (vert <90%, orange 90-100%, rouge >100%)

**Technical Requirements (AS IMPLEMENTED — DONE) :**
- Backend : Endpoints existants : `GET /api/v1/costs/usage` (daily_costs[], total, percentage) + `GET /api/v1/llm-usage/statistics` (stats par période/modèle) dans `api/routers/costs.py` et `api/routers/llm_usage.py` — (⚠️ `/api/v1/costs/cumulative` n'existe pas)
- Services : `LLMUsageService.get_statistics()` + `CostGovernanceService.get_budget_status()` (✅ existants) — (⚠️ `CostTrackingService` n'existe pas)
- Frontend : Composant `UsageDashboard.tsx` dans `frontend/src/components/usage/` (✅ existant, affiche budget, graphique barres daily costs, stats grid, UsageHistoryTable) — (⚠️ `CumulativeCostsDashboard.tsx` n'existe pas — c'est le nom de documentation, le vrai composant est `UsageDashboard.tsx`)
- Graphique : Bar chart coûts quotidiens (mois en cours), tooltip détails — intégré dans `UsageDashboard.tsx`
- Integration : `costs.ts` API client appelle `GET /api/v1/costs/budget`, `GET /api/v1/costs/usage` ; `llmUsage.ts` appelle `GET /api/v1/llm-usage/statistics`
- Tests : (à vérifier)

**References:** FR74 (coûts cumulatifs), Epic 0 Story 0.7 (cost governance), FR76 (budgets)

---
