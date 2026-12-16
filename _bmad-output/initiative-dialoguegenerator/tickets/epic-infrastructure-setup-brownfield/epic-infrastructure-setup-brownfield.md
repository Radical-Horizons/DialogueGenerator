---
id: 0
type: epic
title: Infrastructure & Setup (Brownfield Adjustments)
parent: initiative-dialoguegenerator
covers:
- R147
sources: []
companions: []
after: []
status: done
risk: low
---

# Infrastructure & Setup (Brownfield Adjustments)

## Description

DialogueGenerator est un projet **brownfield** (architecture existante React + FastAPI déjà en place). Epic 0 ne crée PAS l'infrastructure depuis zéro, mais applique les ajustements critiques identifiés dans l'Architecture.

## Outcome

DialogueGenerator est un projet **brownfield** (architecture existante React + FastAPI déjà en place). Epic 0 ne crée PAS l'infrastructure depuis zéro, mais applique les ajustements critiques identifiés dans l'Architecture.

## Requirements

- R1 (parent R147): Fondations brownfield : streaming SSE, presets, stableID, multi-provider LLM, auto-save, cycles, gouvernance de coût, nettoyage du streaming, validation des presets (architecture v10)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Fondations brownfield : streaming SSE, presets, stableID, multi-provider LLM, auto-save, cycles, gouvernance de coût, nettoyage du streaming, validation des presets (architecture v10)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-00.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-infrastructure-setup-brownfield-retrospective.md (v6, combinée à la migration)
- Source conflict: le titre « Story 0.10 » d'epic-00.md (OpenRouter) n'est pas le fichier 0-10 (tests à 4 résultats) ; ce dernier a son entrée 0.13. L'OpenRouter (0.10) a pour plan l'ancienne spec isolée spec-openrouter-aion-models.
