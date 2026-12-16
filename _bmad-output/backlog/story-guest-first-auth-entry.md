---
type: story
title: Guest-first auth entry — fin des bypass DEV
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Guest-first auth entry — fin des bypass DEV

## Description

**Problem:** En Vite DEV, `ProtectedRoute` saute l’auth et `authStore.initialize` peut injecter un faux admin ; l’utilisateur arrive « Non connecté » sans rôle guest ni JWT. Avec l’accès invité Epic 7, forcer un panneau login à l’entrée n’a plus de sens, et les bypass locaux (`DISABLE_AUTH=true` par défaut + shortcuts frontend) empêchent de valider le flux réel.

**Approach:** Entrée app = session guest automatique (JWT `POST /auth/guest`) si pas de session valide ; bouton **Connexion** → `/login` pour writer/admin ; supprimer les bypass Vite et basculer `DISABLE_AUTH` à `false` par défaut hors pytest.

## Notes

- Spec isolée v6 (spec-guest-first-auth-entry.md), migrée en story de backlog le 2026-12-16.
