---
id: 7
type: epic
title: Collaboration et contrôle d'accès
parent: initiative-dialoguegenerator
covers:
- R64
- R65
- R66
- R67
- R68
- R69
- R70
- R71
sources: []
companions: []
after: []
status: done
risk: low
---

# Collaboration et contrôle d'accès

## Description

Les utilisateurs authentifiés (Admin, Writer) travaillent en équipe avec JWT, RBAC et partage de dialogues. Les **invités sans compte** accèdent en **lecture seule à toute l’application** (session JWT `role=guest`, pas de compte SQLite). Une **base SQLite locale** (`data/app.db`) centralise identités, préférences, index dialogues, partages et audit.

## Outcome

Les utilisateurs authentifiés (Admin, Writer) travaillent en équipe avec JWT, RBAC et partage de dialogues. Les **invités sans compte** accèdent en **lecture seule à toute l’application** (session JWT `role=guest`, pas de compte SQLite). Une **base SQLite locale** (`data/app.db`) centralise identités, préférences, index dialogues, partages et audit.

## Requirements

- R1 (parent R64): Users can create accounts with username/password authentication
- R2 (parent R65): Users can log in and log out of the system
- R3 (parent R66): Administrators can assign roles to users (Admin, Writer, Viewer)
- R4 (parent R67): Writers can create, edit, and delete dialogues
- R5 (parent R68): Viewers can read dialogues but cannot edit
- R6 (parent R69): Users can share dialogues with specific team members
- R7 (parent R70): Users can view who has access to each dialogue
- R8 (parent R71): System can track user actions for audit logs (V1.5+)

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can create accounts with username/password authentication
- R2 : Users can log in and log out of the system
- R3 : Administrators can assign roles to users (Admin, Writer, Viewer)
- R4 : Writers can create, edit, and delete dialogues
- R5 : Viewers can read dialogues but cannot edit
- R6 : Users can share dialogues with specific team members
- Et R7 à R8 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-07.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Retrospective: epic-collaboration-et-controle-d-acces-retrospective.md (v6, combinée à la migration)
