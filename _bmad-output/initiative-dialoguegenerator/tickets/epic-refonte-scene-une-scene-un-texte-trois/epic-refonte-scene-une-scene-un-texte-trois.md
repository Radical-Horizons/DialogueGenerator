---
id: 20
type: epic
title: Refonte « Scène » — une scène, un texte, trois vues
parent: initiative-dialoguegenerator
covers:
- R122
- R123
- R124
- R125
- R126
- R127
- R128
- R129
- R130
- R131
- R132
- R133
- R134
- R135
- R136
- R137
- R138
- R139
- R140
- R141
- R142
- R143
- R144
- R145
- R146
sources: []
companions:
- docs/design/refonte-scene/README.md
- docs/architecture/refonte-scene-architecture.md
- .claude/rules/ui_refonte_scene.md
after: []
status: done
risk: medium
---

# Refonte « Scène » — une scène, un texte, trois vues

## Description

Les auteurs ouvrent une **scène** plutôt qu'une section. La scène porte sa distribution et son contexte, se lit et s'écrit comme un scénario (SCRIPT), se structure dans un graphe dont les cartes portent le texte (GRAPHE), et se joue (JOUER). L'IA est un geste dans le texte ; la technique est à un geste ; le panneau de droite disparaît.

## Outcome

Les auteurs ouvrent une **scène** plutôt qu'une section. La scène porte sa distribution et son contexte, se lit et s'écrit comme un scénario (SCRIPT), se structure dans un graphe dont les cartes portent le texte (GRAPHE), et se joue (JOUER). L'IA est un geste dans le texte ; la technique est à un geste ; le panneau de droite disparaît.

## Requirements

- R1 (parent R122): Users can edit a node's NPC dialogue line in-situ, in the Script block and on the graph card at the "write" zoom tier: a single click into the text places the caret at the matching position in the raw text (the whole line switches to raw text with its `*…*` on entry and back to formatted text on exit) *(NEW - Édition in-situ; Epic 20, stories 18.5a, 18.5b)*
- R2 (parent R123): Graph cards display the dialogue line without 100-character truncation, by zoom tier: up to 12 lines at "write" (internal scrolling once selected, no maximum card height, responses never cut); at "read", as many lines as the card's "write" height allows (at least 2); at "locate", the title if any, then the first sentence, extended up to 40 characters; the full line is always readable in the Script view *(NEW - Édition in-situ; Epic 20, story 20.7)*
- R3 (parent R124): Users can read (cards and Script blocks) and edit the text of each player response in-situ, preserving `choiceId`, order, `targetNode` and test outcomes *(NEW - Édition in-situ; Epic 20, stories 20.7 (read), 18.6 (edit))*
- R4 (parent R125): Users can edit the speaker and the node title in-situ, in the header of the card and of the Script block *(NEW - Édition in-situ; Epic 20, story 18.7)*
- R5 (parent R126): In-situ edits are persisted with no explicit save action ("edit = save"), pushed to the store within <=100ms per ADR-006; Escape leaves the field (the text is already saved) and Ctrl+Z reverts a coalesced edit unit via a transactional undo path *(NEW - Édition in-situ; Epic 20, stories 18.4, 18.5a, 18.8)*
- R6 (parent R127): As soon as an in-situ field writes, the legacy writers of the same text (`NodeEditorPanel`, `UnityDialogueEditor`) show `line`, `speaker`, `title` and `choices[].text` read-only and never write them back: one single writer, no competing flush, no last-writer-wins race *(NEW - Édition in-situ; Epic 20, story 18.5b, A14, story 20.5)*
- R7 (parent R128): In-situ editing is operable by keyboard (one Tab stop per card, Enter enters the field chain, Escape leaves it, visible focus) and by touch on tablets and phones *(NEW - Édition in-situ; Epic 20, stories 18.9 (keyboard), 20.18 (touch))*
- R8 (parent R129): Users can open node generation, GDD context details and game variables as overlays launched from the node itself, so that the permanent right-hand panel is no longer required to author a dialogue *(NEW - Canvas-first, Epic 19)*
- R9 (parent R130): Users can collapse or remove the permanent right-hand panel and recover its width for the graph canvas, with no loss of access to any of its functions *(NEW - Canvas-first, Epic 19 — **PROVISOIRE** : "collapse" et "remove" décrivent deux produits différents ; l'exigence n'est pas testable avant arbitrage, prévu après retour d'usage d'Epic 18)*
- R10 (parent R131): A scene carries a scene sheet (NPCs, PC, place, brief, tones, author profile, linked entries) stored in the document; every generation in the scene uses it *(NEW - Refonte Scène, Epic 20)*
- R11 (parent R132): Script view: users read and write one path of the scene continuously, choosing the followed response and test outcome, with a path thread and counters *(NEW - Refonte Scène, Epic 20)*
- R12 (parent R133): A "to write" slot sits at the end of every response without a continuation, in Script and Graph: type or generate (Ctrl+Enter), with estimated, committed and actual cost *(NEW - Refonte Scène, Epic 20)*
- R13 (parent R134): Generated options are browsed in place (‹ 1/N ›): keep, retry, variant, reject; generated text stays marked until the first edit *(NEW - Refonte Scène, Epic 20)*
- R14 (parent R135): Rewriting a selected passage (Ctrl+K) is shown as an inline diff: accept (Tab), word by word (Ctrl+→), reject (Escape) *(NEW - Refonte Scène, Epic 20)*
- R15 (parent R136): Graph with text cards, left-to-right flow, one port per response, 4 outputs per test, off-screen links through the gutter; three contiguous zoom tiers (write ≥ 75 %, read 40–75 %, locate < 40 %) *(NEW - Refonte Scène, Epic 20)*
- R16 (parent R137): Status bar: save state, problems, context, tokens per line, model, words, reading time, "? shortcuts" help, and the running batch while one runs; problems, context, model, the batch and the help open their detail in place, the other items are plain text *(NEW - Refonte Scène, Epic 20)*
- R17 (parent R138): Computable diagnostics recomputed continuously and marked in place; on-demand LLM review (quality, slop, language) as margin notes *(NEW - Refonte Scène, Epic 20)*
- R18 (parent R139): Paper theme, line size, reading measure and Focus mode adjustable without a save action *(NEW - Refonte Scène, Epic 20)*
- R19 (parent R140): Versions of a line can be viewed as diffs and restored; variants and provenance persist across sessions *(NEW - Refonte Scène, Epic 20)*
- R20 (parent R141): Users fill the empty continuations of a scope (response, line, level, scene) in batch, with total estimated cost first, then review them in sequence *(NEW - Refonte Scène, Epic 20)*
- R21 (parent R142): Mechanics chips (traits, skills, flags) only accept values from the Unity catalogues, with autocompletion and global rename *(NEW - Refonte Scène, Epic 20)*
- R22 (parent R143): A scene takes the tint of its place and shows its characters' portraits and a cover, without tinting body text or the action blue; a scene without images stays complete *(NEW - Refonte Scène, Epic 20)*
- R23 (parent R144): On a generated line, users open a discussion with the AI that wrote it: original context and output, reasoning summary when available, questions and answers with their cost *(NEW - Refonte Scène, Epic 20; back-end PR #103)*
- R24 (parent R145): From the command palette, users ask a question about the interface or the GDD and get a sourced answer in the same discussion drawer *(NEW - Refonte Scène, Epic 20)*
- R25 (parent R146): Play view: users play the scene from its opening line, see why a choice is locked, force a test outcome, follow the game state and step back from a choice *(NEW - Refonte Scène, Epic 20, story 20.24; replaces the scenario preview "P")*

## Constraints

- Celles de l'initiative (C1–C4).

## Done when

- R1 : Users can edit a node's NPC dialogue line in-situ, in the Script block and on the graph card at the "write" zoom tier: a single click into the text places the caret at the matching position in the raw text (the whole line switches to raw text with its `*…*` on entry and back to formatted text on exit) *(NEW - Édition in-situ; Epic 20, stories 18.5a, 18.5b)*
- R2 : Graph cards display the dialogue line without 100-character truncation, by zoom tier: up to 12 lines at "write" (internal scrolling once selected, no maximum card height, responses never cut); at "read", as many lines as the card's "write" height allows (at least 2); at "locate", the title if any, then the first sentence, extended up to 40 characters; the full line is always readable in the Script view *(NEW - Édition in-situ; Epic 20, story 20.7)*
- R3 : Users can read (cards and Script blocks) and edit the text of each player response in-situ, preserving `choiceId`, order, `targetNode` and test outcomes *(NEW - Édition in-situ; Epic 20, stories 20.7 (read), 18.6 (edit))*
- R4 : Users can edit the speaker and the node title in-situ, in the header of the card and of the Script block *(NEW - Édition in-situ; Epic 20, story 18.7)*
- R5 : In-situ edits are persisted with no explicit save action ("edit = save"), pushed to the store within <=100ms per ADR-006; Escape leaves the field (the text is already saved) and Ctrl+Z reverts a coalesced edit unit via a transactional undo path *(NEW - Édition in-situ; Epic 20, stories 18.4, 18.5a, 18.8)*
- R6 : As soon as an in-situ field writes, the legacy writers of the same text (`NodeEditorPanel`, `UnityDialogueEditor`) show `line`, `speaker`, `title` and `choices[].text` read-only and never write them back: one single writer, no competing flush, no last-writer-wins race *(NEW - Édition in-situ; Epic 20, story 18.5b, A14, story 20.5)*
- Et R7 à R25 : chacune tracée par au moins une entrée terminée.

## References

- parent — _bmad-output/initiative-dialoguegenerator/initiative-dialoguegenerator.md, Requirements
- source v6 — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-20.md
- design — docs/design/refonte-scene/README.md
- architecture — docs/architecture/refonte-scene-architecture.md
- rule — .claude/rules/ui_refonte_scene.md

## Notes

- Assumption: « Done when » dérivé des exigences à la migration (2026-12-16), confirmé par l'auteur le 2026-12-23.
- Decision (2026-12-23) : story 20.29 « Aucun texte payé perdu » ajoutée après la rétrospective ; elle réunit les constats F2 à F9, qui touchent le même code et se vérifient ensemble. L'epic ne se clôt pas avant elle.
- Decision (2026-12-23) : R2 mise au texte de la décision du 2026-12-09 (README du design, § 15) — plus de texte aux paliers « lire » et « situer ».
- Decision (2026-12-23) : R16 alignée sur la maquette (`Main.dc.html`) — tokens, mots et temps de lecture restent du simple texte.
- Decision (2026-12-23) : epic clos par l'auteur, critères confirmés (`epic-refonte-scene-criteres-de-fin.md`). Points ouverts : aucun essai sur un vrai téléphone ; aucune génération réelle sur le serveur de production ; constats F11 et F15 à F18 de la rétrospective ; reports encore ouverts de `deferred-work.md`.
