---
id: 15
type: epic
title: RLM Context Selector (Sélection Automatique Contexte GDD)
parent: initiative-dialoguegenerator
covers:
- R148
sources: []
companions: []
after: []
risk: low
---

# RLM Context Selector (Sélection Automatique Contexte GDD)

## Description

La sélection manuelle de sous-sections et sous-parties de fiches GDD est cognitivement coûteuse et error-prone. Les contextes de 20k+ tokens causent "context rot" (dégradation attention, dépendances longues brouillées, rappel précis dégradé) observé en test. Cette Epic implémente un service optionnel RLM (Recursive Language Models) qui explore programmatiquement le GDD via function calling, sélectionne intelligemment les éléments pertinents (fiches, sous-sections, sous-parties), et réduit le contexte de 20k+ → 12-15k tokens (Phase 1) → 6-10k tokens (Phase 2) sans perte de pertinence.

## Outcome

La sélection manuelle de sous-sections et sous-parties de fiches GDD est cognitivement coûteuse et error-prone. Les contextes de 20k+ tokens causent "context rot" (dégradation attention, dépendances longues brouillées, rappel précis dégradé) observé en test. Cette Epic implémente un service optionnel RLM (Recursive Language Models) qui explore programmatiquement le GDD via function calling, sélectionne intelligemment les éléments pertinents (fiches, sous-sections, sous-parties), et réduit le contexte de 20k+ → 12-15k tokens (Phase 1) → 6-10k tokens (Phase 2) sans perte de pertinence.

## Requirements

- R1 (parent R148): Sélection automatique du contexte GDD par un sélecteur RLM (prd/prd-rlm-context-selector.md, ADR-005)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Sélection automatique du contexte GDD par un sélecteur RLM (prd/prd-rlm-context-selector.md, ADR-005)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-15.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-23 — tri du backlog : rien n'est construit ; 15.4 et 15.5 visent un écran retiré et sont à réécrire avant de démarrer.
