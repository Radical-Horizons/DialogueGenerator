---
id: 3
type: epic
title: Gestion du contexte narratif (GDD)
parent: initiative-dialoguegenerator
covers:
- R11
- R12
- R13
- R14
- R15
- R16
- R17
- R18
- R19
- R20
- R21
sources: []
companions: []
after: []
status: done
risk: low
---

# Gestion du contexte narratif (GDD)

## Description

Les utilisateurs peuvent explorer, sélectionner et utiliser le Game Design Document (500+ pages) pour enrichir la génération de dialogues. Le système permet le browse des entités (personnages, lieux, régions), sélection manuelle/automatique, règles de contexte, budget tokens, et sync Notion (V2.0+).

## Outcome

Les utilisateurs peuvent explorer, sélectionner et utiliser le Game Design Document (500+ pages) pour enrichir la génération de dialogues. Le système permet le browse des entités (personnages, lieux, régions), sélection manuelle/automatique, règles de contexte, budget tokens, et sync Notion (V2.0+).

## Requirements

- R1 (parent R11): Users can browse available GDD entities (characters, locations, regions, themes)
- R2 (parent R12): Users can manually select GDD context relevant for dialogue generation
- R3 (parent R13): System can automatically suggest relevant GDD context based on configured relevance rules *(Depends on FR14-15)*
- R4 (parent R14): Users can define explicit context selection rules (lieu → region → characters → theme)
- R5 (parent R15): Users can configure context selection rules per dialogue type
- R6 (parent R16): System can measure context relevance (% GDD used in generated dialogue)
- R7 (parent R17): Users can view which GDD sections were used in node generation
- R8 (parent R18): System can sync GDD data from Notion (V2.0+)
- R9 (parent R19): Users can update GDD data without regenerating existing dialogues
- R10 (parent R20): Users can configure token budget for context selection *(NEW - Context budget management)*
- R11 (parent R21): System can optimize context to fit within token budget while maintaining relevance *(NEW)*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can browse available GDD entities (characters, locations, regions, themes)
- R2 : Users can manually select GDD context relevant for dialogue generation
- R3 : System can automatically suggest relevant GDD context based on configured relevance rules *(Depends on FR14-15)*
- R4 : Users can define explicit context selection rules (lieu → region → characters → theme)
- R5 : Users can configure context selection rules per dialogue type
- R6 : System can measure context relevance (% GDD used in generated dialogue)
- Et R7 à R11 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-03.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-gestion-du-contexte-narratif-gdd-retrospective.md (v6, combinée à la migration)
