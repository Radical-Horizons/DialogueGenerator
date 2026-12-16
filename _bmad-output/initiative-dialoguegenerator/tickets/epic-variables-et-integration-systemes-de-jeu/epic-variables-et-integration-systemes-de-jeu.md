---
id: 9
type: epic
title: Variables et intégration systèmes de jeu
parent: initiative-dialoguegenerator
covers:
- R89
- R90
- R91
- R92
- R93
- R94
sources: []
companions: []
after: []
status: done
risk: low
---

# Variables et intégration systèmes de jeu

## Description

Les utilisateurs peuvent définir des variables et flags dans les dialogues pour créer des branches conditionnelles dynamiques. Le système permet conditions de visibilité, effets déclenchés par choix joueur, preview de scénarios, validation références, et intégration stats de jeu (V3.0+).

## Outcome

Les utilisateurs peuvent définir des variables et flags dans les dialogues pour créer des branches conditionnelles dynamiques. Le système permet conditions de visibilité, effets déclenchés par choix joueur, preview de scénarios, validation références, et intégration stats de jeu (V3.0+).

## Requirements

- R1 (parent R89): Users can define variables and flags in dialogues (V1.0+)
- R2 (parent R90): Users can set conditions on node visibility (if variable X = Y, show node)
- R3 (parent R91): Users can define effects triggered by player choices (set variable, unlock flag)
- R4 (parent R92): Users can preview scenarios with different variable states
- R5 (parent R93): System can validate variable references (detect undefined variables)
- R6 (parent R94): Users can integrate game system stats (character attributes, reputation) (V3.0+)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can define variables and flags in dialogues (V1.0+)
- R2 : Users can set conditions on node visibility (if variable X = Y, show node)
- R3 : Users can define effects triggered by player choices (set variable, unlock flag)
- R4 : Users can preview scenarios with different variable states
- R5 : System can validate variable references (detect undefined variables)
- R6 : Users can integrate game system stats (character attributes, reputation) (V3.0+)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-09.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: marquée done dans sprint-status.yaml v6, mais aucun fichier de rétro n'existait.
