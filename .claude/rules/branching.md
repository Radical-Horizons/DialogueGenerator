---
description: "Flux de branches — une seule branche longue, `main` (non protégée sur GitHub) ; tout passe par une PR vers `main`"
---
# Flux de branches

## La règle en une ligne

**Toute PR cible `main`.** Il n'y a plus de branche `dev` (abandonnée le 2026-10-29,
décision de l'utilisateur : simplifier le process).

## Les deux niveaux

| Branche | Rôle | Qui y écrit |
|---|---|---|
| `main` | Intégration. On n'y pousse pas directement, par convention. | Uniquement des PR |
| `<sujet>` / `epic/<n>-<slug>` | Un chantier ou une epic, **partant de `main`** | Les commits de la session |

**Ce qui tourne en production, c'est le dernier tag `vX.Y.Z`**, pas `main`. Fusionner une
PR ne déploie rien ; le déploiement est une action à part, à la demande de l'utilisateur
(`/prod-release`). `git log <dernier tag>..origin/main` donne ce qui attend la prod.

## Obligations agent

- Une branche de travail part de `main` à jour : `git fetch origin && git switch -c <sujet> origin/main`.
- `gh pr create --base main --head <branche>`.
- Le grain de branche est le **chantier ou l'epic**, pas la sous-tâche.
- Le dépôt a `delete_branch_on_merge` : la branche de travail disparaît de GitHub à la
  fusion. C'est voulu ; ne pas réutiliser son nom pour la suite.
- Une branche qui vit longtemps diverge et rend la revue illusoire (`refonte-ui-2026` a
  compté 54 commits d'avance) : fusionner par tranches livrables.
- ⚠️ `main` n'a **aucune** protection GitHub (choix de l'utilisateur, à ne pas proposer de
  changer) : aucun contrôle n'est requis, donc `gh pr merge --auto` fusionne **sur-le-champ**,
  sans attendre la CI. Vécu le 2026-11-11 (PR #85). Lire `gh pr checks` et ne fusionner
  qu'une fois tout vert.

## Gate de tests

| Moment | Attendu |
|---|---|
| Avant d'ouvrir une PR | **T2** — `npm run test:premerge` vert, plus typecheck si le frontend bouge et la preuve UI si le changement est visible |
| Avant de fusionner | CI de la PR **verte** (`ci.yml` : T2 + e2e auth, PWA et scène ; documentation seule : `docs.yml`) |
| Après la fusion | `ci.yml` rejoue **T3** sur le push `main` |
| Avant un déploiement | **T3** local complet — `.claude/rules/ci_before_push.md` et `/prod-release` |

Seule dérogation au T2 local : un diff limité à `.claude/**`, `CLAUDE.md`, `AGENTS.md`, `README*`,
les pages de `docs/` ou `_bmad-output/**`. Lancer alors `pytest tests/test_docs_links.py
tests/test_claude_rules_frontmatter.py` (quelques secondes), qui refusent un renvoi mort ou une règle
inerte ; `docs.yml` les rejoue sur une PR de documentation seule.

### Pourquoi T2 avant d'ouvrir la PR

pytest `not slow` part en 8 processus (`--parts 8`) : 3 min 23 le 2026-12-28 pour 5207 tests, contre
9 à 19 min en un seul pendant l'epic 11. S'y ajoutent ESLint et Vitest. C'est le prix d'une PR qui
arrive verte ; la CI reste le second filet, pas le premier.

## Vérifier avant de pousser

```bash
git rev-parse --abbrev-ref HEAD          # pas main
git rev-list --count origin/main..HEAD   # ce que la PR apportera
```
