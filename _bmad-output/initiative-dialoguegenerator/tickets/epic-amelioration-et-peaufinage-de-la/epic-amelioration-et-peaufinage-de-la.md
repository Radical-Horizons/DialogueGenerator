---
id: 1
type: epic
title: Amélioration et peaufinage de la génération de dialogues
parent: initiative-dialoguegenerator
covers:
- R1
- R2
- R3
- R4
- R5
- R6
- R7
- R8
- R9
- R10
- R72
- R73
- R74
- R75
- R76
- R77
- R78
- R79
sources: []
companions: []
after: []
status: done
risk: low
---

# Amélioration et peaufinage de la génération de dialogues

## Description

Améliorer l'expérience utilisateur et la robustesse de la génération de dialogues existante.

## Outcome

Améliorer l'expérience utilisateur et la robustesse de la génération de dialogues existante.

## Requirements

- R1 (parent R1): Users can generate a single dialogue node with LLM assistance based on selected GDD context
- R2 (parent R2): Users can generate batch of multiple nodes (3-8) from existing player choices
- R3 (parent R3): Users can specify generation instructions (tone, style, theme) for dialogue nodes
- R4 (parent R4): Users can accept or reject generated nodes inline in the graph editor
- R5 (parent R5): Users can manually edit generated node content (text, speaker, metadata)
- R6 (parent R6): Users can create new dialogue nodes manually (without LLM generation)
- R7 (parent R7): Users can duplicate existing nodes to create variations
- R8 (parent R8): Users can delete nodes from dialogues
- R9 (parent R9): System can auto-link generated nodes to existing graph structure
- R10 (parent R10): Users can regenerate rejected nodes with adjusted instructions
- R11 (parent R72): System can estimate LLM cost before generating nodes
- R12 (parent R73): Users can view cost breakdown per dialogue (total cost, cost per node)
- R13 (parent R74): Users can view cumulative LLM costs (daily, monthly)
- R14 (parent R75): System can enforce cost limits per user or team (V1.5+)
- R15 (parent R76): Administrators can configure cost budgets and alerts
- R16 (parent R77): System can display prompt transparency (show exact prompt sent to LLM)
- R17 (parent R78): Users can view generation logs (prompts, responses, costs)
- R18 (parent R79): System can fallback to alternate LLM provider on primary failure (OpenAI → Anthropic) *(NEW - Fallback provider)*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can generate a single dialogue node with LLM assistance based on selected GDD context
- R2 : Users can generate batch of multiple nodes (3-8) from existing player choices
- R3 : Users can specify generation instructions (tone, style, theme) for dialogue nodes
- R4 : Users can accept or reject generated nodes inline in the graph editor
- R5 : Users can manually edit generated node content (text, speaker, metadata)
- R6 : Users can create new dialogue nodes manually (without LLM generation)
- Et R7 à R18 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-01.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-amelioration-et-peaufinage-de-la-retrospective.md (v6, combinée à la migration)
