---
id: 13
type: epic
title: Monitoring et analytics
parent: initiative-dialoguegenerator
covers:
- R112
- R113
sources: []
companions: []
after: []
status: done
risk: low
---

# Monitoring et analytics

## Description

Les utilisateurs peuvent monitorer les métriques de performance du système (temps génération, latence API) et visualiser les tendances dans un dashboard analytics. Le système fournit visibilité sur la santé et performance de l'application.

## Outcome

Les utilisateurs peuvent monitorer les métriques de performance du système (temps génération, latence API) et visualiser les tendances dans un dashboard analytics. Le système fournit visibilité sur la santé et performance de l'application.

## Requirements

- R1 (parent R112): Users can monitor system performance metrics (generation time, API latency)
- R2 (parent R113): Users can view performance trends over time (dashboard analytics)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can monitor system performance metrics (generation time, API latency)
- R2 : Users can view performance trends over time (dashboard analytics)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-13.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Source conflict: R1 demande le temps de réponse de l'API à l'écran ; 13.1 ne garde que les durées de génération, utiles à l'auteur. R2 — prévisions et annotations sortent de 13.2.
- Decision: 2026-12-24 — ordre : 13.2 après 13.1, qui fournit le filtre par compte et le calcul des durées.
- Decision (2026-12-24, auteur) : pas de cloisonnement entre comptes, « on est une seule équipe, sur un seul projet ».
- Decision: 2026-12-24 — l'auteur approuve les stories réécrites et les écarts ci-dessus.
- Decision: 2026-12-28 — epic fermé avec l'accord de l'auteur. R1 livrée par 13.1, R2 par 13.2.
