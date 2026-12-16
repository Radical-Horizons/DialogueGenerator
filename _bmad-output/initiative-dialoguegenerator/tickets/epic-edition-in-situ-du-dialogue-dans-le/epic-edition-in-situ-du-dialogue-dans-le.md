---
id: 18
type: epic
title: Édition in-situ du dialogue dans le nœud
parent: initiative-dialoguegenerator
covers:
- R122
- R123
- R124
- R125
- R126
- R127
- R128
sources: []
companions: []
after: []
status: done
risk: low
---

# Édition in-situ du dialogue dans le nœud

## Description

Les auteurs écrivent le dialogue dans le nœud lui-même (réplique, réponses, locuteur, titre), au clavier comme au toucher, sans passer par le panneau ; intégrée à l'epic 20 le 2026-11-20.

## Outcome

Les auteurs écrivent le dialogue dans le nœud lui-même (réplique, réponses, locuteur, titre), au clavier comme au toucher, sans passer par le panneau ; intégrée à l'epic 20 le 2026-11-20.

## Requirements

- R1 (parent R122): Users can edit a node's NPC dialogue line in-situ, in the Script block and on the graph card at the "write" zoom tier: a single click into the text places the caret at the matching position in the raw text (the whole line switches to raw text with its `*…*` on entry and back to formatted text on exit) *(NEW - Édition in-situ; Epic 20, stories 18.5a, 18.5b)*
- R2 (parent R123): Graph cards display the dialogue line without 100-character truncation, by zoom tier: up to 12 lines at "write" (internal scrolling once selected, no maximum card height, responses never cut), 2 lines at "read", title only at "locate"; the full line is always readable in the Script view *(NEW - Édition in-situ; Epic 20, story 20.7)*
- R3 (parent R124): Users can read (cards and Script blocks) and edit the text of each player response in-situ, preserving `choiceId`, order, `targetNode` and test outcomes *(NEW - Édition in-situ; Epic 20, stories 20.7 (read), 18.6 (edit))*
- R4 (parent R125): Users can edit the speaker and the node title in-situ, in the header of the card and of the Script block *(NEW - Édition in-situ; Epic 20, story 18.7)*
- R5 (parent R126): In-situ edits are persisted with no explicit save action ("edit = save"), pushed to the store within <=100ms per ADR-006; Escape leaves the field (the text is already saved) and Ctrl+Z reverts a coalesced edit unit via a transactional undo path *(NEW - Édition in-situ; Epic 20, stories 18.4, 18.5a, 18.8)*
- R6 (parent R127): As soon as an in-situ field writes, the legacy writers of the same text (`NodeEditorPanel`, `UnityDialogueEditor`) show `line`, `speaker`, `title` and `choices[].text` read-only and never write them back: one single writer, no competing flush, no last-writer-wins race *(NEW - Édition in-situ; Epic 20, story 18.5b, A14, story 20.5)*
- R7 (parent R128): In-situ editing is operable by keyboard (one Tab stop per card, Enter enters the field chain, Escape leaves it, visible focus) and by touch on tablets and phones *(NEW - Édition in-situ; Epic 20, stories 18.9 (keyboard), 20.18 (touch))*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can edit a node's NPC dialogue line in-situ, in the Script block and on the graph card at the "write" zoom tier: a single click into the text places the caret at the matching position in the raw text (the whole line switches to raw text with its `*…*` on entry and back to formatted text on exit) *(NEW - Édition in-situ; Epic 20, stories 18.5a, 18.5b)*
- R2 : Graph cards display the dialogue line without 100-character truncation, by zoom tier: up to 12 lines at "write" (internal scrolling once selected, no maximum card height, responses never cut), 2 lines at "read", title only at "locate"; the full line is always readable in the Script view *(NEW - Édition in-situ; Epic 20, story 20.7)*
- R3 : Users can read (cards and Script blocks) and edit the text of each player response in-situ, preserving `choiceId`, order, `targetNode` and test outcomes *(NEW - Édition in-situ; Epic 20, stories 20.7 (read), 18.6 (edit))*
- R4 : Users can edit the speaker and the node title in-situ, in the header of the card and of the Script block *(NEW - Édition in-situ; Epic 20, story 18.7)*
- R5 : In-situ edits are persisted with no explicit save action ("edit = save"), pushed to the store within <=100ms per ADR-006; Escape leaves the field (the text is already saved) and Ctrl+Z reverts a coalesced edit unit via a transactional undo path *(NEW - Édition in-situ; Epic 20, stories 18.4, 18.5a, 18.8)*
- R6 : As soon as an in-situ field writes, the legacy writers of the same text (`NodeEditorPanel`, `UnityDialogueEditor`) show `line`, `speaker`, `title` and `choices[].text` read-only and never write them back: one single writer, no competing flush, no last-writer-wins race *(NEW - Édition in-situ; Epic 20, story 18.5b, A14, story 20.5)*
- Et R7 à R7 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), à confirmer à la prochaine revue de l'épic.
- Decision: 2026-12-16 — les stories 18.x rangées dans le bloc epic-20 du tableau v6 restent ici, avec leur texte (migration, Q6). 18.1, 18.2, 18.3 et 18.10 sont dropped (Q4). Story 18.5 découpée en 18.5a / 18.5b : pas d'entrée.
