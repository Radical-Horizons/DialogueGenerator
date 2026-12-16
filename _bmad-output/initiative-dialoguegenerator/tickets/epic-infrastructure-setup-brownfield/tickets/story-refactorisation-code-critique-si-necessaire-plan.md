---
title: Refactorisation code critique si nécessaire
type: refactor
ticket: 93
created: '2026-12-16'
status: done
---

# Refactorisation code critique si nécessaire

Fichier de build manquant et story absente de sprint-status.yaml v6. Close done à la migration (2026-12-16) par déduction : l'épic 0 était done et l'application est en production (docs/deployment/PRODUCTION.md, tags v1.x). À rouvrir si un point reste à faire.

## Critères de l'épic (epics v6, epic-00-9.md)

As a **développeur maintenant l'application**,
I want **un code propre, maintenable et bien organisé**,
So that **je peux ajouter de nouvelles fonctionnalités et corriger des bugs facilement**.

**Acceptance Criteria:**

**Given** je parcours le codebase
**When** j'identifie du code dupliqué ou des patterns incohérents
**Then** le code est refactorisé pour éliminer duplication
**And** les patterns sont standardisés (cohérence architecture)

**Given** je parcours les composants React
**When** j'identifie des composants trop gros (>500 lignes) ou avec trop de responsabilités
**Then** les composants sont décomposés en composants plus petits et réutilisables
**And** la logique métier est extraite dans des hooks ou services

**Given** je parcours les services backend
**When** j'identifie des services avec trop de responsabilités ou des dépendances circulaires
**Then** les services sont refactorisés pour respecter Single Responsibility Principle
**And** les dépendances sont clarifiées (pas de cycles)

**Given** je parcours les tests
**When** j'identifie des tests manquants pour code critique (services, API, composants)
**Then** les tests manquants sont ajoutés (coverage >80% pour code critique)
**And** les tests existants sont maintenus (pas de régression)

**Technical Requirements:**

- Analyse : Outil analyse code (SonarQube, ESLint, Pylint) pour identifier code smells
- Refactorisation : Respecter patterns existants (Zustand, FastAPI, React)
- Tests : Maintenir coverage >80% après refactorisation (pas de régression)
- Documentation : Mettre à jour documentation si architecture change significativement
- Review : Code review obligatoire avant merge (workflow code-review)

**Dev Notes:**

**Zones critiques à vérifier :**

- `frontend/src/components/graph/GraphEditor.tsx` (1170 lignes - potentiellement trop gros)
- `frontend/src/store/graphStore.ts` (1075 lignes - vérifier si peut être décomposé)
- Services backend avec logique métier complexe

**Critères refactorisation :**

- Composant >500 lignes → Décomposer
- Fonction >50 lignes → Extraire logique
- Code dupliqué >3 occurrences → Créer utilitaire/hook
- Tests coverage <80% pour code critique → Ajouter tests

**References:** NFR-M1 (Maintainability), Architecture Document (patterns), Epic 0 (infrastructure)

---
