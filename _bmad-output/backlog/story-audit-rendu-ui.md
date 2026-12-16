---
type: story
title: Corriger les défauts de rendu relevés à l’audit de l’interface
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Corriger les défauts de rendu relevés à l’audit de l’interface

## Description

**Problem:** Un audit automatisé de l'interface sur 7 configurations (380 → 1890 px, écrans 1c / 2c / 2d / 2e / Édition) remonte des défauts mesurés, dont un **bloquant** : à 1024 px le tiroir « Ce qui part au modèle » recouvre le bouton primaire sur 35 px et intercepte le clic (`elementFromPoint` au centre du bouton renvoie le tiroir) — l'action principale de l'écran est inutilisable. S'y ajoutent quatre textes sous le seuil WCAG AA, dont le libellé du bouton primaire lui-même (3,61:1) et son rappel de raccourci (2,26:1), et des débordements de 6 px en mobile.

**Approach:** Corriger chaque défaut à sa cause plutôt qu'au symptôme : réserver la hauteur du tiroir dans la colonne au lieu de déplacer le bouton, et remplacer les littéraux de couleur par les tokens déjà conformes. Chaque correction est validée par la même mesure automatisée qui l'a détectée, rejouée sur les 7 configurations.

## Notes

- Spec isolée v6 (spec-audit-rendu-ui.md), migrée en story de backlog le 2026-12-16.
