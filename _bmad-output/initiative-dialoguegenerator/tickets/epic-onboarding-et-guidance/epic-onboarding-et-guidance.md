---
id: 11
type: epic
title: Onboarding et guidance
parent: initiative-dialoguegenerator
covers:
- R102
- R103
- R104
- R105
- R106
- R107
- R108
sources: []
companions: []
after: []
risk: low
---

# Onboarding et guidance

## Description

Les nouveaux utilisateurs peuvent accéder à un wizard d'onboarding pour leur première création de dialogue. Le système fournit documentation in-app, tutoriels, aide contextuelle, dialogues d'exemple, et détection du niveau de compétence pour adapter l'UI (mode guidé vs mode avancé). Inclut variantes optimisées pour persona Mathieu (détection automatique, wizard simplifié 4 étapes, assistance contextuelle renforcée, validation premier run <30min).

## Outcome

Les nouveaux utilisateurs peuvent accéder à un wizard d'onboarding pour leur première création de dialogue. Le système fournit documentation in-app, tutoriels, aide contextuelle, dialogues d'exemple, et détection du niveau de compétence pour adapter l'UI (mode guidé vs mode avancé). Inclut variantes optimisées pour persona Mathieu (détection automatique, wizard simplifié 4 étapes, assistance contextuelle renforcée, validation premier run <30min).

## Requirements

- R1 (parent R102): New users can access wizard onboarding for first dialogue creation (V1.0+)
- R2 (parent R103): Users can access in-app documentation and tutorials
- R3 (parent R104): System can provide contextual help based on user actions
- R4 (parent R105): Users can access sample dialogues for learning
- R5 (parent R106): System can detect user skill level and adapt UI (power vs guided mode) (V1.5+)
- R6 (parent R107): Power users can toggle advanced mode for full control *(NEW - Power mode explicit)*
- R7 (parent R108): New users can activate guided mode with step-by-step wizard *(NEW - Guided mode explicit)*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R2 : Users can access in-app documentation and tutorials
- R3 : System can provide contextual help based on user actions
- R4 : Users can access sample dialogues for learning

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-11.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-23 — l'auteur écarte le wizard, les modes guidé et avancé et le parcours débutant (11.1, 11.5 à 11.11) : R1, R5, R6 et R7 sortent du périmètre et du « Done when ». Restent 11.2, 11.3, 11.4 (R2, R3, R4).
- Source conflict: R2 (tutoriels) — un guide écrit « Premiers pas » remplace vidéos et visites guidées ; R3 (aide selon les gestes) — l'explication se demande, elle ne surgit pas ; R4 (dialogues d'exemple) — une seule scène complète au lieu d'une galerie.
- Decision: 2026-12-24 — ordre : 11.3 après 11.2, qui écrit les sections d'aide où mènent ses liens.
- Decision: 2026-12-24 — l'auteur approuve les stories réécrites et les écarts ci-dessus.
