---
id: 12
type: epic
title: Expérience utilisateur et workflow
parent: initiative-dialoguegenerator
covers:
- R109
- R110
- R111
sources: []
companions: []
after: []
status: done
risk: low
---

# Expérience utilisateur et workflow

## Description

Les utilisateurs peuvent optimiser leur workflow avec preview avant génération, comparaison side-by-side de nœuds, et raccourcis clavier pour actions courantes. Le système améliore l'efficacité et réduit la friction dans le processus de création.

## Outcome

Les utilisateurs peuvent optimiser leur workflow avec preview avant génération, comparaison side-by-side de nœuds, et raccourcis clavier pour actions courantes. Le système améliore l'efficacité et réduit la friction dans le processus de création.

## Requirements

- R1 (parent R109): Users can preview estimated node structure before LLM generation (dry-run mode) *(NEW - Preview before generation)*
- R2 (parent R110): Users can compare two dialogue nodes side-by-side *(NEW - Comparison)*
- R3 (parent R111): Users can access keyboard shortcuts for common actions (Ctrl+G generate, Ctrl+S save, Ctrl+Z undo, etc.) *(NEW - Keyboard shortcuts)*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can preview estimated node structure before LLM generation (dry-run mode) *(NEW - Preview before generation)*
- R2 : Users can compare two dialogue nodes side-by-side *(NEW - Comparison)*
- R3 : Users can access keyboard shortcuts for common actions (Ctrl+G generate, Ctrl+S save, Ctrl+Z undo, etc.) *(NEW - Keyboard shortcuts)*

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-12.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-23 — tri du backlog : 12.1 et 12.3 couvertes par l'epic 20 (R3 sans Ctrl+S, C2). Reste 12.2.
- Source conflict: R2 — la comparaison entre deux scènes et avec la « dernière sauvegarde » sort de 12.2.
- Decision: 2026-12-24 — l'auteur approuve les stories réécrites et les écarts ci-dessus.
- Decision: 2026-12-28 — epic fermé avec l'accord de l'auteur. R1 et R3 livrées par l'epic 20 (sans Ctrl+S), R2 par 12.2.
