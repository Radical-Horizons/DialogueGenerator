---
id: 16
type: epic
title: Implémentation ADR-008 – Pipeline document canonique Unity JSON
parent: initiative-dialoguegenerator
covers:
- R149
sources: []
companions: []
after: []
status: done
risk: low
---

# Implémentation ADR-008 – Pipeline document canonique Unity JSON

## Description

Le pipeline actuel a une SoT en mémoire = nodes/edges (store) et une conversion backend (JSON → graphe au load, graphe → JSON au save). L’objectif est **une seule implémentation cohérente** : document canonique = Unity Dialogue JSON partout ; backend propriétaire ; frontend envoie le document (pas nodes/edges) ; identités stables (choiceId). Pas de livrable intermédiaire qui laisse le système en état hybride.

## Outcome

Le pipeline actuel a une SoT en mémoire = nodes/edges (store) et une conversion backend (JSON → graphe au load, graphe → JSON au save). L’objectif est **une seule implémentation cohérente** : document canonique = Unity Dialogue JSON partout ; backend propriétaire ; frontend envoie le document (pas nodes/edges) ; identités stables (choiceId). Pas de livrable intermédiaire qui laisse le système en état hybride.

## Requirements

- R1 (parent R149): Pipeline du document canonique Unity JSON : schéma v1.1.0, choiceId, document et layout côté serveur avec révisions, front source de vérité document

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Pipeline du document canonique Unity JSON : schéma v1.1.0, choiceId, document et layout côté serveur avec révisions, front source de vérité document

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-16.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-implementation-adr-008-pipeline-retrospective.md (v6, combinée à la migration)
