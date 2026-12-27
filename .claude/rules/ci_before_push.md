---
description: "Gate obligatoire — suite CI complète avant un déploiement et avant tout push direct vers main"
---
# CI avant push `main`

- **Interdit** : `git push` vers `main` (ou commande `/commit` avec push) sans avoir exécuté et **validé** la suite équivalente à `.github/workflows/ci.yml` pour un **push** sur `main`.
- Les tests ciblés (T0/T1) ou un sous-ensemble de fichiers en échec **ne suffisent pas** avant push `main`.

## Suite obligatoire (T3 — miroir CI push main)

**`npm run test:ci:local`** : la seule définition de la suite. Elle s'arrête au premier échec, et
`tests/test_ci_workflows.py` refuse qu'un contrôle de `ci.yml` y manque. Dans l'ordre, chaque étape se
relançant seule :

1. **Style et types** : `npm run lint:python`, `npm run typecheck:python`, `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck`
2. **Backend** : `npm run test:backend:full`
3. **Frontend** : `npm run test:frontend:vitest:full`
4. **Auth E2E** : `npm run test:e2e:auth` (`e2e/auth.spec.ts` sur un serveur qui exige un vrai jeton : cold `/login`, login admin, invité limité aux scènes ouvertes, scène écrite sous un compte)
5. **PWA** : `npm run test:e2e:pwa`, qui construit l'interface, puis `npm run check:bundle`, qui pèse ce build
6. **Scène E2E** : `npm run test:e2e:scene` (modèle factice ; la CI le joue en quatre parts, en local il passe d'un bloc)

## En cas d'échec

- Corriger, relancer la/les suite(s) en échec.
- **Ne pas push** tant que toutes les étapes ne sont pas vertes.
- Citer la sortie terminal (pass/fail) dans le résumé agent.

## PR, push direct, déploiement

Depuis l'abandon de `dev` (2026-10-29), toutes les PR vont vers `main` : un T3 local
avant chaque fusion coûterait ~25 min par PR. Le partage est donc :

- **PR vers `main`** : T2 local avant d'ouvrir (`npm run test:premerge`) et CI de la PR
  verte avant de fusionner ; `ci.yml` rejoue T3 sur le push `main` qui suit.
- **Déploiement** (`/prod-release`) : T3 local **toujours**, sur le commit déployé.
- **Push direct `main`** (à éviter : rien ne l'interdit côté GitHub) : T3 **toujours** avant push.

## Relation avec `git_commit.md`

La gate CI **prime** sur « push si demandé » : une demande `/commit` avec push n'autorise pas à pousser sur `main` avec CI locale rouge ou non exécutée.
