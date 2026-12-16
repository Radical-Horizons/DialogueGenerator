---
title: Organisation application pour mise en ligne (deployment readiness)
type: feature
ticket: 94
created: '2026-12-16'
status: done
---

# Organisation application pour mise en ligne (deployment readiness)

Fichier de build manquant et story absente de sprint-status.yaml v6. Close done à la migration (2026-12-16) par déduction : l'épic 0 était done et l'application est en production (docs/deployment/PRODUCTION.md, tags v1.x). À rouvrir si un point reste à faire.

## Critères de l'épic (epics v6, epic-00-9.md)

As a **développeur déployant l'application**,
I want **que l'application soit organisée et prête pour le déploiement en production**,
So that **je peux déployer facilement et maintenir l'application en production**.

**Acceptance Criteria:**

**Given** je prépare le déploiement
**When** je vérifie la configuration
**Then** toutes les variables d'environnement sont documentées (`.env.example` à jour)
**And** les secrets ne sont pas hardcodés dans le code

**Given** je vérifie la structure du projet
**When** je parcours les fichiers
**Then** les fichiers sensibles sont dans `.gitignore` (`.env`, logs, données utilisateur)
**And** la structure est organisée (pas de fichiers orphelins ou obsolètes)

**Given** je vérifie les dépendances
**When** je parcours `package.json` et `requirements.txt`
**Then** toutes les dépendances sont à jour (pas de vulnérabilités critiques)
**And** les versions sont verrouillées (lock files présents)

**Given** je vérifie la documentation
**When** je parcours `README.md` et `docs/`
**Then** la documentation est à jour (instructions installation, configuration, déploiement)
**And** les exemples sont fonctionnels

**Given** je prépare le build de production
**When** je lance le build
**Then** le build frontend (React) génère des assets optimisés (minification, tree-shaking)
**And** le build backend (FastAPI) est prêt pour déploiement (Docker ou serveur)

**Technical Requirements:**

- Configuration : Vérifier `.env.example` contient toutes les variables nécessaires
- Sécurité : Audit sécurité (pas de secrets hardcodés, validation inputs, CORS configuré)
- Build : Scripts build production (`npm run build`, `python -m build`)
- Déploiement : Documentation déploiement (Docker, serveur, CI/CD si applicable)
- Monitoring : Configuration logging production (niveaux logs, rotation fichiers)
- Tests : Tests E2E passent en environnement production-like

**Dev Notes:**

**Checklist déploiement :**

- Variables d'environnement documentées (`.env.example`)
- Secrets dans variables d'environnement (pas hardcodés)
- `.gitignore` à jour (exclut fichiers sensibles)
- Dépendances à jour (audit sécurité)
- Build production fonctionne (`npm run build`, backend prêt)
- Documentation à jour (`README.md`, `docs/`)
- Tests passent (unit + integration + E2E)
- Logging configuré (production-ready)
- CORS configuré (si API publique)
- Health check endpoint (`/api/v1/health`)

**References:** NFR-D1 (Deployment Readiness), Architecture Document (déploiement), Epic 0 (infrastructure)

---

## 📊 Estimation Effort

### Effort Total Estimé (Mise à jour après exploration et décisions)

- **Story 0.9.1 (Bugs comportement) :** 4-6 jours (CRITIQUE)
  - Suivi TestNodes parent : 2-3h
  - Détection collision + ajustement auto : 3-4h
  - Toggle on/off collision : 1h
  - Correction auto-layout : 2-3h
  - Tests et validation : 1 jour
- **Story 0.9.2 (Fluidité UX) :** 3-5 jours
  - Feedback visuel nodes squelettes : 4-6h
  - Interaction graphe pendant génération : 2-3h
  - Tests et validation : 1 jour
- **Story 0.9.3 (Refactorisation) :** 3-5 jours (si nécessaire)
- **Story 0.9.4 (Deployment readiness) :** 2-3 jours
- **Total :** 12-19 jours (2.5-4 semaines pour 1 développeur)

### Recommandation Sprint (Objectif 3 jours - Scope réduit)

**Sprint de préparation production (3 jours - scope ciblé) :**

- Story 0.9.1 (CRITIQUE) : 2-3 jours - Focus sur bugs bloquants
  - ✅ Suivi TestNodes parent (2-3h)
  - ✅ Détection collision + toggle (4-5h)
  - ✅ Correction auto-layout (2-3h)
  - ⏭️ Tests complets (reporté si nécessaire)
- Story 0.9.2 (HAUTE) : 1 jour - Feedback visuel prioritaire
  - ✅ Nodes squelettes pendant génération (4-6h)
  - ⏭️ Autres optimisations (reportées si nécessaire)
- Story 0.9.3 (MOYENNE) : ⏭️ Reportée si code déjà propre
- Story 0.9.4 (MOYENNE) : ⏭️ Reportée si déploiement non immédiat

**Note :** Scope ajusté pour respecter contrainte 3 jours. Stories 0.9.3 et 0.9.4 peuvent être reportées si non critiques pour MVP.

---

## 🔗 Dépendances

### Dépendances Identifiées

- **Epic 0** : Doit être terminé ou presque terminé (stories critiques done)
- **Aucune dépendance entre stories** - Stories peuvent être travaillées en parallèle

### Ordre Recommandé

1. **Story 0.9.1** (CRITIQUE) - Commencer immédiatement
2. **Story 0.9.2** - En parallèle si possible
3. **Story 0.9.3** - Après analyse code (peut être optionnel si code déjà propre)
4. **Story 0.9.4** - Avant déploiement final

---

## ✅ Definition of Done

Une story est considérée "done" quand :

- Tous les Acceptance Criteria sont satisfaits
- Code implémenté et testé (unit + integration + E2E si applicable)
- Tests passent (>80% coverage pour code critique)
- Code review effectué (workflow `code-review`)
- Documentation mise à jour si nécessaire
- Story marquée `done` dans `sprint-status.yaml`
- Aucune régression introduite (tests existants passent)

---

## 📈 Métriques de Succès

### Métriques Techniques

- **Zero Blocking Bugs** : Story 0.9.1 élimine tous les bugs comportement bloquants
- **UX Fluide** : Story 0.9.2 élimine friction et latence perceptible
- **Code Maintenable** : Story 0.9.3 améliore maintenabilité (si nécessaire)
- **Deployment Ready** : Story 0.9.4 prépare application pour production

### Métriques Business

- **Production Readiness** : Application stable et prête pour mise en ligne
- **User Satisfaction** : Expérience fluide sans frustration
- **Maintainability** : Code propre et facile à maintenir

---

**Document créé le :** 2026-01-23  
**Statut :** ✅ Epic créé, prêt pour création stories détaillées
