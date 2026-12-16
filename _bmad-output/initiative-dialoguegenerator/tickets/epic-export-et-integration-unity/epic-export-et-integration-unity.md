---
id: 5
type: epic
title: Export et intégration Unity
parent: initiative-dialoguegenerator
covers:
- R49
- R50
- R51
- R52
- R53
- R54
sources: []
companions: []
after: []
status: done
risk: low
---

# Export et intégration Unity

## Description

Les utilisateurs peuvent exporter les dialogues vers Unity JSON format avec validation 100% schema conformity. Le système valide avant export, génère logs metadata, permet preview et batch export.

## Outcome

Les utilisateurs peuvent exporter les dialogues vers Unity JSON format avec validation 100% schema conformity. Le système valide avant export, génère logs metadata, permet preview et batch export.

## Requirements

- R1 (parent R49): Users can export single dialogue to Unity JSON format
- R2 (parent R50): Users can batch export multiple dialogues to Unity JSON
- R3 (parent R51): System can validate exported JSON against Unity custom schema
- R4 (parent R52): Users can download exported JSON files
- R5 (parent R53): Users can preview export before download (JSON structure, size)
- R6 (parent R54): System can generate export logs with metadata (generation date, cost, validation status)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can export single dialogue to Unity JSON format
- R2 : Users can batch export multiple dialogues to Unity JSON
- R3 : System can validate exported JSON against Unity custom schema
- R4 : Users can download exported JSON files
- R5 : Users can preview export before download (JSON structure, size)
- R6 : System can generate export logs with metadata (generation date, cost, validation status)

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-05.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-export-et-integration-unity-retrospective.md (v6, combinée à la migration)
