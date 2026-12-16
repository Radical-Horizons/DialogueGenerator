---
id: 2
type: epic
title: Éditeur de graphe de dialogues
parent: initiative-dialoguegenerator
covers:
- R22
- R23
- R24
- R25
- R26
- R27
- R28
- R29
- R30
- R31
- R32
- R33
- R34
- R35
sources: []
companions: []
after: []
status: done
risk: low
---

# Éditeur de graphe de dialogues

## Description

Les utilisateurs peuvent visualiser, naviguer et éditer la structure complète des dialogues dans un graphe interactif. Le système supporte des graphes larges (500+ nœuds), navigation fluide (zoom, pan, search, jump), édition (drag-and-drop, connexions), sélection multiple et actions contextuelles.

## Outcome

Les utilisateurs peuvent visualiser, naviguer et éditer la structure complète des dialogues dans un graphe interactif. Le système supporte des graphes larges (500+ nœuds), navigation fluide (zoom, pan, search, jump), édition (drag-and-drop, connexions), sélection multiple et actions contextuelles.

## Requirements

- R1 (parent R22): Users can view dialogue structure as a visual graph (nodes and connections)
- R2 (parent R23): Users can navigate large graphs (500+ nodes) *(Note: Performance target in NFRs)*
- R3 (parent R24): Users can zoom, pan, and focus on specific graph areas
- R4 (parent R25): Users can drag-and-drop nodes to reorganize graph layout
- R5 (parent R26): Users can create connections between nodes manually
- R6 (parent R27): Users can delete connections between nodes
- R7 (parent R28): Users can search for nodes by text content or speaker name
- R8 (parent R29): Users can jump to specific node by ID or name
- R9 (parent R30): Users can filter graph view (show/hide node types, speakers)
- R10 (parent R31): Users can select multiple nodes in graph (shift-click, lasso selection) *(NEW - Bulk selection)*
- R11 (parent R32): Users can apply operations to multiple selected nodes (delete, tag, validate) *(NEW)*
- R12 (parent R33): Users can access contextual actions on nodes (right-click menu) *(NEW)*
- R13 (parent R34): System can auto-layout graph for readability
- R14 (parent R35): Users can undo/redo graph edit operations

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can view dialogue structure as a visual graph (nodes and connections)
- R2 : Users can navigate large graphs (500+ nodes) *(Note: Performance target in NFRs)*
- R3 : Users can zoom, pan, and focus on specific graph areas
- R4 : Users can drag-and-drop nodes to reorganize graph layout
- R5 : Users can create connections between nodes manually
- R6 : Users can delete connections between nodes
- Et R7 à R14 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-02.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-editeur-de-graphe-de-dialogues-retrospective.md (v6, combinée à la migration)
