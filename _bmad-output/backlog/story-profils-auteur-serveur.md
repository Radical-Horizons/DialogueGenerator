---
type: story
title: Profils d'auteur — objet serveur avec statut de visibilité
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Profils d'auteur — objet serveur avec statut de visibilité

## Description

**Problem :** le profil d'auteur est le dernier vestige du modèle démonté aux lots 1 et 2. Ses
profils nommés vivent en `localStorage` (donc perdus au changement de navigateur, sans que rien
ne le dise), son catalogue est un troisième fichier de config, et la valeur active est encore
une autre clé navigateur. Trois stockages pour un objet.

**Approach :** le même modèle que les templates, appliqué à un **objet distinct** — un profil
d'auteur n'est pas une configuration de génération, il décrit une voix. Objet serveur avec
`ownerId` et `visibility` (`shared` par défaut, `private` pour un brouillon), les profils locaux
migrent, et le catalogue des quatre voix devient un jeu de pré-built comme pour les templates.

## Notes

- Spec isolée v6 (spec-profils-auteur-serveur.md), migrée en story de backlog le 2026-12-16.
- Decision: close, livrée (commit 9f16dbbf8 ; service, routes, migration locale, tests et e2e/author-profiles.spec.ts présents), puis reprise par 20.27 lot B. Tri du 2026-12-23.
