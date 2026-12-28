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
status: done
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
- Decision: 2026-12-23 — 15.1 à 15.3 livrées (serveur) ; 15.4 à 15.6 réécrites pour le tiroir Contexte de la scène, dans l'ordre 15.4, 15.5, 15.6, chacune ayant besoin de la précédente. 15.4 prouve d'abord que la recherche change vraiment ce que reçoit une génération.
- Decision: 2026-12-23 — une seule recherche gardée par scène, relancée sur demande (auteur). Elle remplace l'attente avant chaque génération du PRD (NFR1.1, moins de 5 s) : une recherche dure 16,6 s en médiane.
- Decision: 2026-12-23 — ces stories priment sur le PRD là où il décrit l'ancien écran : FR1 (interrupteur à gauche de « Générer »), FR2.5 (fiches imposées entières par défaut), FR6.3 (icônes par raison, remplacées par des libellés) et FR7 (verrou et ajout forcé).
- Decision: 2026-12-28 — epic fermé avec l'accord de l'auteur. R1 livrée par 15.1 à 15.6, dans le tiroir Contexte de la scène.
