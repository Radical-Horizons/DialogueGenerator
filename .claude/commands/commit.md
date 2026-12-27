---
description: Stage all, commit avec un message concis, push seulement si la gate CI T3 est verte.
argument-hint: "[message optionnel] [push]"
allowed-tools: Bash(git:*), Bash(npm:*), Bash(npx:*)
---

Stage all, commit with an explicit concise message, then push **only if CI T3 is green**.

Contexte utilisateur : $ARGUMENTS

## État courant

- Branche : !`git rev-parse --abbrev-ref HEAD`
- Statut : !`git status --short`

## Gate obligatoire (push vers `main`)

Avant tout `git push` vers `main` : `npm run test:ci:local`, la suite que la CI joue sur `main` (étapes :
`.claude/rules/ci_before_push.md`).

**Ne pas push** si elle échoue. Corriger, relancer, prouver le vert.

## Étapes

1. Exécuter la gate CI ci-dessus (si push vers `main` demandé ou branche courante = `main`).
2. `git add .` à la racine du dépôt — sauf périmètre explicite donné par l'utilisateur (« uniquement ces fichiers », liste de chemins). Détail : `.claude/rules/git_commit.md`.
3. `git commit` avec message concis (pourquoi, pas inventaire de fichiers).
4. `git push` uniquement si la gate est verte.
