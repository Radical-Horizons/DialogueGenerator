---
id: 14
type: epic
title: Accessibilité
parent: initiative-dialoguegenerator
covers:
- R114
- R115
- R116
- R117
sources: []
companions: []
after: []
status: done
risk: low
---

# Accessibilité

## Description

Les utilisateurs peuvent naviguer l'éditeur de graphe entièrement au clavier avec indicateurs de focus visibles. Le système supporte personnalisation contraste couleurs (WCAG AA), et lecteurs d'écran avec ARIA labels (V2.0+).

## Outcome

Les utilisateurs peuvent naviguer l'éditeur de graphe entièrement au clavier avec indicateurs de focus visibles. Le système supporte personnalisation contraste couleurs (WCAG AA), et lecteurs d'écran avec ARIA labels (V2.0+).

## Requirements

- R1 (parent R114): Users can navigate the graph editor with keyboard (Tab, Arrow keys, Enter, Escape, and shortcuts)
- R2 (parent R115): System can provide visible focus indicators for keyboard navigation
- R3 (parent R116): Users can customize color contrast (WCAG AA minimum)
- R4 (parent R117): System can support screen readers with ARIA labels (V2.0+)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can navigate the graph editor with keyboard (Tab, Arrow keys, Enter, Escape, and shortcuts)
- R2 : System can provide visible focus indicators for keyboard navigation
- R3 : Users can customize color contrast (WCAG AA minimum)
- R4 : System can support screen readers with ARIA labels (V2.0+)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-14.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-23 — tri du backlog : 14.1 et 14.2 couvertes par 18.9 et 20.14. Restent 14.3 et 14.4, en partie livrées.
- Source conflict: R3 demande un contraste personnalisable ; 14.3 offre deux niveaux contrôlés, sans choix libre des couleurs.
- Decision: 2026-12-24 — ordre : 14.4 après 14.3, sans quoi l'audit automatique échouerait sur les contrastes de Nuit.
- Decision: 2026-12-24 — l'auteur approuve les stories réécrites et les écarts ci-dessus.
- Decision: 2026-12-28 — epic fermé avec l'accord de l'auteur. R1 et R2 livrées par 18.9 et 20.14, R3 par 14.3, R4 par 14.4. L'écoute avec NVDA reste à faire par l'auteur (parcours dans le résultat de 14.4).
