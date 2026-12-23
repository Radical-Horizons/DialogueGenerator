---
type: story
title: Templates — un objet serveur unique et un statut de visibilité
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Templates — un objet serveur unique et un statut de visibilité

## Description

**Problem :** six stockages coexistent pour trois concepts. « Mes briefs (ce navigateur) »
(`localStorage`) et « Mes templates » (serveur) désignent la même chose — un point de départ
réutilisable — et ne diffèrent que par leur lieu de stockage, qui n'est pas un critère de
conception. Un brief local disparaît au changement de navigateur, sans que rien ne le dise.

**Approach :** un seul objet, sur le serveur. La distinction utile n'est pas « local vs
serveur » mais un **statut de visibilité** porté par le template : `shared` (le cas courant,
défaut) ou `private` (brouillon). Les briefs locaux existants migrent, le `localStorage` de
scène disparaît, et le catalogue de départ redevient unique.

## Notes

- Spec isolée v6 (spec-templates-objet-unique-statut-visibilite.md), migrée en story de backlog le 2026-12-16.
- Decision: close, livrée (commits 96ed59ad8, b564dbe02, 41755c2a9 ; visibilité serveur, migration des briefs et convergence présentes). Tri du 2026-12-23.
