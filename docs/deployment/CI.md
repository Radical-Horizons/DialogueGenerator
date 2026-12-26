# CI (GitHub Actions)

La CI est déclenchée sur **pull request** vers `main`, sur **push** vers `main`, et via **`workflow_dispatch`** (relais explicite — voir ci-dessous).

## Workflow

- **Fichier** : `.github/workflows/ci.yml`
- **Jobs** (dépendances verrouillées ; versions de Python et de Node dans le workflow) :
  - **Frontend lint** : ESLint à zéro erreur, `tsc`, vulnérabilités des paquets livrés
  - **Backend** : `ruff check` (fautes F et E9, complexité C901 sous le seuil de `ruff.toml`) et `mypy` (bloquants), vulnérabilités (informatif), pytest
  - **Frontend** : Vitest, en deux parts
  - **PWA** : build, poids du premier écran, `npm run test:e2e:pwa`
  - **Auth E2E** : `npm run test:e2e:auth`
  - **Scene E2E** : `npm run test:e2e:scene` au modèle factice, en quatre parts

## Tiers de tests (T2 / T3)

| Événement | Backend | Frontend |
|-----------|---------|----------|
| **PR** (tier T2) | `pytest tests/ -m "not slow"` | `npx vitest run` (sans `VITEST_FULL`) |
| **Push main** (tier T3) | `pytest tests/` (suite complète) | `VITEST_FULL=1 npx vitest run` |

Référence locale : `.claude/commands/test-tiers.md`, `npm run test:premerge` (T2), `npm run test:ci:local` (T3, tous les jobs).

Les steps de test sont conditionnés par `github.event_name != 'push'` pour le tier T2 (pas uniquement `pull_request`), afin que les runs relancés via `workflow_dispatch` exécutent bien les tests.

## Concurrence

```yaml
concurrency:
  group: ci-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
```

Sur une PR, seul le **dernier push** est conservé (runs précédents annulés). Sur `main`, aucune annulation — la suite T3 est la porte de release.

## Relais `workflow_dispatch`

Un push effectué avec `GITHUB_TOKEN` (ex. merge automatique `main` dans une PR, ou `pr-merge-main-prefer-head-data.yml`) **ne déclenche pas** de nouveau workflow. Les workflows concernés relancent explicitement la CI :

```bash
gh workflow run ci.yml --ref <branche>
```

Ne pas retirer le déclencheur `workflow_dispatch` de `ci.yml` ni ces relais — sinon le commit réellement mergé ne serait jamais testé.

## `paths-ignore` et PR doc-only

La CI est **ignorée** quand une PR ne modifie **que** :

- `data/GDD_categories/**`, `data/Vision.json`
- les pages de `docs/` et les maquettes de `docs/design/` (pas le schéma de `docs/resources/` ni les
  exemples de configuration, lus par le code ou par des tests)
- `_bmad-output/**` (arbre de tickets BMAD 7, plans, archives v6)
- `*.md` à la racine (pas `**/*.md` — évite d’ignorer `.claude/**/*.md`)

Hors GDD, `docs.yml` contrôle alors les liens, les pages citées et les règles du harnais. Une PR mixte code + doc lance bien la CI. `main` n'est pas protégée : aucun contrôle n'est requis pour fusionner, c'est à celui qui fusionne de lire `gh pr checks`.

## Autres workflows PR

| Workflow | Déclencheur | Rôle |
|----------|-------------|------|
| `docs.yml` | PR vers `main` qui touche la documentation | `tests/test_docs_links.py` et `tests/test_claude_rules_frontmatter.py`, sans charger l'application |
| `pr-merge-main-prefer-head-data.yml` | Push sur PR vers `main` | Ne pousse qu'en cas de conflit `data/` avec `main` (arbitré pour la PR), puis relance la CI |
| `pr-diff-gdd-split.yml` | Ouverture / push d'une PR qui touche le GDD | Commente le diff séparé GDD vs code |

Détails et invariants : `.claude/rules/github_automation.md`.

## Variables d'environnement en CI

Valeurs factices pour exécuter les tests sans secrets :

- `ENVIRONMENT=development`
- `JWT_SECRET_KEY=ci-dummy-secret`
- `OPENAI_API_KEY=sk-dummy` (littéral factice — backend utilise `DummyLLMClient`)
- `PROMETHEUS_ENABLED=false` (backend — évite les conflits métriques en tests)

Pas de secrets GitHub requis pour cette CI. **Aucune clé API payante** (Anthropic, etc.) n’est consommée en CI.

## Dépendances Python verrouillées

La CI, `npm run setup` et le déploiement installent des versions exactes, vérifiées par empreinte :
`requirements-dev.lock` (tests) et `requirements.lock` (production). Seuls `requirements.txt` et
`requirements-dev.txt` s'écrivent à la main ; après un changement, `npm run deps:lock` (demande `uv`).
`npm run deps:lock -- --upgrade` monte toutes les versions permises : à faire dans une PR à part.

## Health check

Le endpoint `/health` est couvert par les tests API (`tests/api/test_health.py` et `tests/api/test_health_check.py`). `tests/test_gunicorn_config.py`, joué par le job Backend, lance le vrai gunicorn avec `gunicorn.conf.py` en mode production et attend `healthy`.

## Checklist PR graphe

Pour les PR touchant l’éditeur de graphe, voir [PR checklist graph](../pr-checklist-graph.md).
