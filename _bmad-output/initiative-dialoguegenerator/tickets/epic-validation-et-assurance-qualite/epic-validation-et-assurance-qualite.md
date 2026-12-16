---
id: 4
type: epic
title: Validation et assurance qualité
parent: initiative-dialoguegenerator
covers:
- R36
- R37
- R38
- R39
- R40
- R41
- R42
- R43
- R44
- R45
- R46
- R47
- R48
sources: []
companions: []
after: []
status: done
risk: low
---

# Validation et assurance qualité

## Description

Les utilisateurs peuvent valider la qualité, cohérence et conformité structurelle des dialogues avant export. Le système détecte orphans, cycles, nœuds vides, contradictions lore, "AI slop", context dropping, et fournit LLM judge scoring + simulation flow.

## Outcome

Les utilisateurs peuvent valider la qualité, cohérence et conformité structurelle des dialogues avant export. Le système détecte orphans, cycles, nœuds vides, contradictions lore, "AI slop", context dropping, et fournit LLM judge scoring + simulation flow.

## Requirements

- R1 (parent R36): System can validate node structure (required fields: DisplayName, stableID, text)
- R2 (parent R37): System can detect empty nodes (missing text content)
- R3 (parent R38): System can detect explicit lore contradictions (conflicting GDD facts) *(SPLIT from FR35 - Explicit contradictions)*
- R4 (parent R39): System can flag potential lore inconsistencies for human review *(SPLIT from FR35 - Potential issues)*
- R5 (parent R40): System can detect orphan nodes (nodes not connected to graph)
- R6 (parent R41): System can detect cycles in dialogue flow
- R7 (parent R42): System can assess dialogue quality with LLM judge (score 0-10, ±1 margin for variance) *(CLARIFIED - Added variance tolerance)*
- R8 (parent R43): System can detect "AI slop" patterns (GPT-isms, repetition, generic phrases)
- R9 (parent R44): System can detect context dropping in generated dialogue (lore explicite vs subtil) *(NEW - Context dropping detection)*
- R10 (parent R45): Users can configure anti-context-dropping validation rules *(NEW)*
- R11 (parent R46): Users can simulate dialogue flow to detect dead ends
- R12 (parent R47): Users can view simulation coverage report (% reachable nodes, unreachable nodes)
- R13 (parent R48): System can validate JSON Unity schema conformity (100%)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : System can validate node structure (required fields: DisplayName, stableID, text)
- R2 : System can detect empty nodes (missing text content)
- R3 : System can detect explicit lore contradictions (conflicting GDD facts) *(SPLIT from FR35 - Explicit contradictions)*
- R4 : System can flag potential lore inconsistencies for human review *(SPLIT from FR35 - Potential issues)*
- R5 : System can detect orphan nodes (nodes not connected to graph)
- R6 : System can detect cycles in dialogue flow
- Et R7 à R13 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-04.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-validation-et-assurance-qualite-retrospective.md (v6, combinée à la migration)
