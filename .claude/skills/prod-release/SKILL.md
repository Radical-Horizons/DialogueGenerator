---
name: prod-release
description: >-
  Passe en production DialogueGenerator : gate CI T3, bump semver (maj/min/patch
  au jugé du dev), tag vX.Y.Z, deploy npm run deploy, alimentation du canvas
  versions (diff commits depuis dernier tag prod). Use when the user asks to
  push/deploy to production, release, bump version, or update the versions canvas.
---

## Périmètre

Ce skill couvre :
- `package.json`
- `frontend/package.json`
- `api/app_version.py`
- `scripts/list-commits-since-prod.ps1`
- `scripts/sync-app-version.js`

# Prod release — deploy + version + canvas

**Principe** : une **version prod** = tag `vX.Y.Z` sur le commit déployé. Contenu = commits depuis le tag précédent.

**Convention repo** : **1 PR epic = 1 mineure** (1.1, 1.2, … — ordre de merge, pas le numéro d'epic). **main** direct = patch. Cartographie : [`references/epic-pr-map.md`](references/epic-pr-map.md).

Rule versioning : [`.claude/rules/app_versioning.md`](../../rules/app_versioning.md) · Rule déploiement : [`.claude/rules/deployment.md`](../../rules/deployment.md)

## Checklist (copier et cocher)

```
- [ ] 1. Identifier dernier tag prod + commits depuis
- [ ] 2. Décider bump majeur / mineur / patch (jugement dev)
- [ ] 3. Rédiger highlights canvas (synthèse des commits)
- [ ] 4. Bump semver + verify sur une branche release/vX.Y.Z, PR vers main, fusion (CI verte)
- [ ] 5. Gate T3 locale sur main à jour (le commit qui sera déployé)
- [ ] 6. Mettre à jour canvas VERSIONS
- [ ] 7. npm run deploy depuis main (correctif urgent : branche `hotfix/X.Y.Z` depuis le dernier tag, `npm run deploy -- -GitRemoteBranch hotfix/X.Y.Z`, et le même correctif par PR vers main)
- [ ] 8. Health prod + tag git vX.Y.Z + push tag
```

---

## 1 — Dernier passage prod et contenu de la release

**Référence prod** : tag annoté **`vX.Y.Z`** posé sur `main` **après** deploy OK (convention à partir de maintenant). Les anciens tags (`1.0`, `v1.1` deploy-only) ne comptent pas comme semver prod si ambigus — utiliser le dernier `v*.*.*` ou `package.json` + historique deploy.

```powershell
# Depuis la racine du dépôt
powershell -ExecutionPolicy Bypass -File scripts/list-commits-since-prod.ps1
powershell -ExecutionPolicy Bypass -File scripts/list-commits-since-prod.ps1 -Json
powershell -ExecutionPolicy Bypass -File scripts/list-commits-since-prod.ps1 -SinceTag v1.7.1
```

Lire **chaque** sujet de commit ; regrouper par thème. Pour les epics passées, lister les merges PR (`git log --merges --grep="Epic"`). Cartographie : [`references/epic-pr-map.md`](references/epic-pr-map.md).

Comptage manuel si besoin :

```powershell
git tag -l "v*" --sort=-v:refname
git rev-list --count v1.7.1..HEAD
git log v1.7.1..HEAD --oneline
```

---

## 2 — Choisir majeur, mineur ou patch

**Décision humaine obligatoire** — ne pas deviner depuis un seul commit.

Guide détaillé : [`references/semver-decision.md`](references/semver-decision.md)

| Niveau | Commande |
|--------|----------|
| Correctif | `npm run version:bump:patch` |
| Fonctionnalité rétro-compatible | `npm run version:bump:minor` |
| Rupture / migration lourde | `npm run version:bump:major` |

Puis :

```powershell
npm run verify:app-version
```

Sync : racine `package.json` → `frontend/package.json` + `api/app_version.py`.

---

## 3 — Alimenter le canvas versions

Canvas : **`canvases/app-versions.canvas.tsx`** (dossier projet Cursor, pas dans le dépôt git).

Gabarit et champs : [`references/canvas-version-entry.md`](references/canvas-version-entry.md)

Actions :

1. Ajouter en **tête** de `VERSIONS` l’entrée de la release (semver, `bump`, date, `commitCount`, `commitRef`, `highlights`).
2. Retirer ou vider l’entrée `unreleased` / `*-dev`.
3. Mettre `status: "current"` sur la version = `package.json` ; les précédentes en `"released"`.
4. Vérifier que le canvas compile (pas d’erreurs TypeScript dans l’IDE).

**Qualité des highlights** : phrases courtes orientées **utilisateur / intégrateur Unity**, pas jargon commit seul.

---

## 4 — Gate CI T3 (avant deploy)

Plus de branche `dev` (2026-10-29) : le bump passe par une PR
`release/vX.Y.Z` → `main` (voir étape 5). Une fois fusionnée, lancer la T3 sur `main` à
jour — c'est ce commit-là qui part en prod : `npm run test:ci:local`. Étapes une par une :
[`.claude/rules/ci_before_push.md`](../../rules/ci_before_push.md).

---

## 5 — Commit release (branche `release/vX.Y.Z`, PR vers `main`)

`git switch -c release/vX.Y.Z origin/main`, bump, commit, `gh pr create --base main`,
fusion quand la CI est verte.

Message suggéré :

```
Release vX.Y.Z: <titre court>

<bump>: <major|minor|patch> — <une phrase justification>
Deploy prod demo.auto-diffusion.net
```

Inclure si modifiés : `package.json`, `frontend/package.json`, `api/app_version.py`, `package-lock.json` si bump npm l’a touché.

Le canvas vit hors git — pas dans ce commit sauf si l’équipe le versionne ailleurs plus tard.

---

## 6 — Deploy prod

Prérequis : `.env` local OK → `npm run deploy:check`. Gestes propres à une migration : sections « Au déploiement qui… » de
`docs/deployment/PRODUCTION.md`, pour celles pas encore en production.

```powershell
npm run deploy
```

Variantes : `deploy:skip-build`, `deploy:skip-restart` — voir `deployment.md`.

La dernière étape envoie les images des fiches, le vocabulaire et les guides, hors de git : elle les lit
dans le `data/` du dossier d'où part le déploiement. Lire ses lignes (« Envoye », « Garde sur le
serveur », « Absent ou illisible sur ce poste ») ; un avertissement « NON mis a jour » donne la commande
qui la rejoue seule.

Health après deploy :

```powershell
(Invoke-WebRequest -Uri "https://demo.auto-diffusion.net/health").Content | ConvertFrom-Json
# champ app_version attendu ≈ package.json / api/app_version.py
# /health/detailed : réservé admin (Bearer JWT) — utile pour ops, pas pour le check release
```

---

## 7 — Tag prod (après health OK)

```powershell
git tag -a vX.Y.Z -m "Production deploy vX.Y.Z"
git push origin vX.Y.Z
```

Le tag marque le **dernier passage prod** pour la prochaine release (étape 1).

---

## 8 — Prochain cycle

Dès qu’il y a des commits sur `main` non déployés, remettre une entrée `unreleased` en tête du canvas (semver `-dev` prévue, `commitCount` à jour) pour préparer la prochaine prod.

---

## Erreurs fréquentes

| Problème | Action |
|----------|--------|
| `package.json` ≠ prod health version | redeploy après bump + verify |
| Aucun tag `v*.*.*` | compter depuis `main` au premier deploy semver ou tagger rétroactivement |
| Canvas introuvable | glob `**/canvases/app-versions.canvas.tsx` sous `.cursor/projects/` |
| Deploy sans bump | interdit si des commits user-facing depuis dernière prod — bump + canvas d’abord |

## Preuve agent

Rapporter : tag depuis, nombre de commits, bump choisi + justification, version finale, résultat T3, code health prod, tag poussé.
