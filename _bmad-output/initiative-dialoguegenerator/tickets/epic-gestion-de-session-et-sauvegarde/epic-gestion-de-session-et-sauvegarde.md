---
id: 10
type: epic
title: Gestion de session et sauvegarde
parent: initiative-dialoguegenerator
covers:
- R95
- R96
- R97
- R98
- R99
- R100
- R101
sources: []
companions: []
after: []
status: done
risk: low
---

# Gestion de session et sauvegarde

## Description

Les utilisateurs peuvent compter sur un travail persisté en continu et récupérer leur session après un crash. Le système gère la persistance immédiate (store → journal IndexedDB → backend, conforme ADR-006), la restauration de session, la synchronisation forcée, l'avertissement sur changements non acquittés, et l'historique basique (MVP) ou détaillé (V2.0+).

## Outcome

Les utilisateurs peuvent compter sur un travail persisté en continu et récupérer leur session après un crash. Le système gère la persistance immédiate (store → journal IndexedDB → backend, conforme ADR-006), la restauration de session, la synchronisation forcée, l'avertissement sur changements non acquittés, et l'historique basique (MVP) ou détaillé (V2.0+).

## Requirements

- R1 (parent R95): System persists user work continuously with **no explicit save action** — store on keystroke (≤100 ms), local journal (IndexedDB, `clientSeq`), then automatic push to the backend *(REWORDED 2026-10-29 — ADR-006 supersedes « every 2 minutes »)*
- R2 (parent R96): System can restore session after browser crash
- R3 (parent R97): Users can **force an immediate synchronization** of the current dialogue (`Ctrl+S`) instead of waiting for the automatic push *(REWORDED 2026-10-29 — ADR-006 forbids a « Save » button; this is its optional « Synchroniser maintenant »)*
- R4 (parent R98): Users can commit dialogue changes to Git repository (manual workflow external)
- R5 (parent R99): System can detect changes **not yet acknowledged by the backend** and warn before leaving, without presenting them as lost work *(REWORDED 2026-10-29 — under ADR-006 nothing is ever unsaved locally)*
- R6 (parent R100): Users can view previous versions of dialogue (basic history MVP) *(NEW - Basic history)*
- R7 (parent R101): Users can view edit history for dialogue (detailed V2.0+)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : System persists user work continuously with **no explicit save action** — store on keystroke (≤100 ms), local journal (IndexedDB, `clientSeq`), then automatic push to the backend *(REWORDED 2026-10-29 — ADR-006 supersedes « every 2 minutes »)*
- R2 : System can restore session after browser crash
- R4 : Users can commit dialogue changes to Git repository (manual workflow external)
- R5 : System can detect changes **not yet acknowledged by the backend** and warn before leaving, without presenting them as lost work *(REWORDED 2026-10-29 — under ADR-006 nothing is ever unsaved locally)*
- R6 : Users can view previous versions of dialogue (basic history MVP) *(NEW - Basic history)*

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-10.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-23 — tri du backlog : 10.1 et 10.4 couvertes par l'epic 20, 10.2 écartée ; R3 (Ctrl+S) sort du périmètre car contraire à C2, et R5 se lit sans avertissement au départ. Restent 10.3, 10.5, 10.6.
- Source conflict: R4 demande des commits Git, alors que les scènes ne sont pas suivies par Git et qu'un déploiement effacerait ces commits ; 10.3 devient une sauvegarde quotidienne, copiée dans un dépôt Git privé, avec récupération d'une scène.
- Source conflict: R6 suppose une version par sauvegarde, alors que l'application enregistre à chaque frappe ; 10.5 garde une version au plus toutes les 10 minutes, et avant chaque suppression, lot ou renommage.
- Source conflict: R7 (historique détaillé) serait couverte par l'auteur et les différences affichés par 10.5 ; 10.6 abandonnée.
- Decision: 2026-12-24 — ordre : 10.5, puis 10.3, dont la récupération d'une scène s'appuie sur les versions.
- Decision: 2026-12-24 — l'auteur approuve les stories réécrites, les écarts ci-dessus et l'abandon de 10.6 (R7 hors périmètre).
- Decision: 2026-12-28 — epic fermé avec l'accord de l'auteur. R1, R2 et R5 livrées par l'epic 20 (enregistrement continu, journal local), R4 par 10.3, R6 par 10.5 ; R3 et R7 hors périmètre.
