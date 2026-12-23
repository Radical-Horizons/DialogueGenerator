---
type: initiative
title: DialogueGenerator — dialogues de RPG écrits avec l'IA, du GDD au JSON Unity
sources:
- _bmad-output/initiative-dialoguegenerator/prd/prd.md
- _bmad-output/initiative-dialoguegenerator/archive-v6/epics/requirements-inventory.md
companions:
- _bmad-output/initiative-dialoguegenerator/architecture/architecture.md
- _bmad-output/initiative-dialoguegenerator/ux-design-specification/ux-design-specification.md
- docs/design/refonte-scene/README.md
- docs/architecture/refonte-scene-architecture.md
status: in-progress
risk: medium
---

# DialogueGenerator — dialogues de RPG écrits avec l'IA, du GDD au JSON Unity

## Description

Outil de génération de dialogues de jeu de rôle : l'auteur écrit et fait écrire par un LLM des arbres de dialogue nourris du GDD (Notion), dans une scène à trois vues (Script, Graphe, Jouer), et les exporte en JSON pour Unity.

## Outcome

L'auteur produit un dialogue complet et cohérent avec le lore en quelques heures au lieu de jours ; mesure du PRD : 80 % des nœuds générés acceptés sans modification (prd/success-criteria.md).

## Requirements

R1 à R146 reprennent FR1 à FR146 (FR1–FR117 : prd/functional-requirements.md ; FR118–FR146 : requirements-inventory.md, qui fait foi pour elles). R147 à R149 portent les exigences d'architecture des épics 0, 15 et 16.

- R1 (FR1): Users can generate a single dialogue node with LLM assistance based on selected GDD context
- R2 (FR2): Users can generate batch of multiple nodes (3-8) from existing player choices
- R3 (FR3): Users can specify generation instructions (tone, style, theme) for dialogue nodes
- R4 (FR4): Users can accept or reject generated nodes inline in the graph editor
- R5 (FR5): Users can manually edit generated node content (text, speaker, metadata)
- R6 (FR6): Users can create new dialogue nodes manually (without LLM generation)
- R7 (FR7): Users can duplicate existing nodes to create variations
- R8 (FR8): Users can delete nodes from dialogues
- R9 (FR9): System can auto-link generated nodes to existing graph structure
- R10 (FR10): Users can regenerate rejected nodes with adjusted instructions
- R11 (FR11): Users can browse available GDD entities (characters, locations, regions, themes)
- R12 (FR12): Users can manually select GDD context relevant for dialogue generation
- R13 (FR13): System can automatically suggest relevant GDD context based on configured relevance rules *(Depends on FR14-15)*
- R14 (FR14): Users can define explicit context selection rules (lieu → region → characters → theme)
- R15 (FR15): Users can configure context selection rules per dialogue type
- R16 (FR16): System can measure context relevance (% GDD used in generated dialogue)
- R17 (FR17): Users can view which GDD sections were used in node generation
- R18 (FR18): System can sync GDD data from Notion (V2.0+)
- R19 (FR19): Users can update GDD data without regenerating existing dialogues
- R20 (FR20): Users can configure token budget for context selection *(NEW - Context budget management)*
- R21 (FR21): System can optimize context to fit within token budget while maintaining relevance *(NEW)*
- R22 (FR22): Users can view dialogue structure as a visual graph (nodes and connections)
- R23 (FR23): Users can navigate large graphs (500+ nodes) *(Note: Performance target in NFRs)*
- R24 (FR24): Users can zoom, pan, and focus on specific graph areas
- R25 (FR25): Users can drag-and-drop nodes to reorganize graph layout
- R26 (FR26): Users can create connections between nodes manually
- R27 (FR27): Users can delete connections between nodes
- R28 (FR28): Users can search for nodes by text content or speaker name
- R29 (FR29): Users can jump to specific node by ID or name
- R30 (FR30): Users can filter graph view (show/hide node types, speakers)
- R31 (FR31): Users can select multiple nodes in graph (shift-click, lasso selection) *(NEW - Bulk selection)*
- R32 (FR32): Users can apply operations to multiple selected nodes (delete, tag, validate) *(NEW)*
- R33 (FR33): Users can access contextual actions on nodes (right-click menu) *(NEW)*
- R34 (FR34): System can auto-layout graph for readability
- R35 (FR35): Users can undo/redo graph edit operations
- R36 (FR36): System can validate node structure (required fields: DisplayName, stableID, text)
- R37 (FR37): System can detect empty nodes (missing text content)
- R38 (FR38): System can detect explicit lore contradictions (conflicting GDD facts) *(SPLIT from FR35 - Explicit contradictions)*
- R39 (FR39): System can flag potential lore inconsistencies for human review *(SPLIT from FR35 - Potential issues)*
- R40 (FR40): System can detect orphan nodes (nodes not connected to graph)
- R41 (FR41): System can detect cycles in dialogue flow
- R42 (FR42): System can assess dialogue quality with LLM judge (score 0-10, ±1 margin for variance) *(CLARIFIED - Added variance tolerance)*
- R43 (FR43): System can detect "AI slop" patterns (GPT-isms, repetition, generic phrases)
- R44 (FR44): System can detect context dropping in generated dialogue (lore explicite vs subtil) *(NEW - Context dropping detection)*
- R45 (FR45): Users can configure anti-context-dropping validation rules *(NEW)*
- R46 (FR46): Users can simulate dialogue flow to detect dead ends
- R47 (FR47): Users can view simulation coverage report (% reachable nodes, unreachable nodes)
- R48 (FR48): System can validate JSON Unity schema conformity (100%)
- R49 (FR49): Users can export single dialogue to Unity JSON format
- R50 (FR50): Users can batch export multiple dialogues to Unity JSON
- R51 (FR51): System can validate exported JSON against Unity custom schema
- R52 (FR52): Users can download exported JSON files
- R53 (FR53): Users can preview export before download (JSON structure, size)
- R54 (FR54): System can generate export logs with metadata (generation date, cost, validation status)
- R55 (FR55): Users can create custom instruction templates for dialogue generation
- R56 (FR56): Users can save, edit, and delete templates
- R57 (FR57): Users can apply templates to dialogue generation
- R58 (FR58): System can provide pre-built templates (salutations, confrontation, révélation, etc.)
- R59 (FR59): Users can configure anti-context-dropping templates (subtilité lore vs explicite) *(NEW)*
- R60 (FR60): Users can browse template marketplace (V1.5+)
- R61 (FR61): System can A/B test templates and score quality (V2.5+)
- R62 (FR62): Users can share templates with team members
- R63 (FR63): System can suggest templates based on dialogue scenario
- R64 (FR64): Users can create accounts with username/password authentication
- R65 (FR65): Users can log in and log out of the system
- R66 (FR66): Administrators can assign roles to users (Admin, Writer, Viewer)
- R67 (FR67): Writers can create, edit, and delete dialogues
- R68 (FR68): Viewers can read dialogues but cannot edit
- R69 (FR69): Users can share dialogues with specific team members
- R70 (FR70): Users can view who has access to each dialogue
- R71 (FR71): System can track user actions for audit logs (V1.5+)
- R72 (FR72): System can estimate LLM cost before generating nodes
- R73 (FR73): Users can view cost breakdown per dialogue (total cost, cost per node)
- R74 (FR74): Users can view cumulative LLM costs (daily, monthly)
- R75 (FR75): System can enforce cost limits per user or team (V1.5+)
- R76 (FR76): Administrators can configure cost budgets and alerts
- R77 (FR77): System can display prompt transparency (show exact prompt sent to LLM)
- R78 (FR78): Users can view generation logs (prompts, responses, costs)
- R79 (FR79): System can fallback to alternate LLM provider on primary failure (OpenAI → Anthropic) *(NEW - Fallback provider)*
- R80 (FR80): Users can list all dialogues in the system
- R81 (FR81): Users can search dialogues by name, character, location, or theme
- R82 (FR82): Users can filter dialogues by metadata (creation date, author, status)
- R83 (FR83): Users can sort dialogues (alphabetically, by date, by size)
- R84 (FR84): Users can create dialogue collections or folders for organization
- R85 (FR85): System can index dialogues for fast search (1000+ dialogues)
- R86 (FR86): Users can view dialogue metadata (node count, cost, last edited)
- R87 (FR87): Users can batch validate multiple dialogues *(NEW - Batch validation)*
- R88 (FR88): Users can batch generate nodes from multiple starting nodes *(NEW - Batch generation)*
- R89 (FR89): Users can define variables and flags in dialogues (V1.0+)
- R90 (FR90): Users can set conditions on node visibility (if variable X = Y, show node)
- R91 (FR91): Users can define effects triggered by player choices (set variable, unlock flag)
- R92 (FR92): Users can preview scenarios with different variable states
- R93 (FR93): System can validate variable references (detect undefined variables)
- R94 (FR94): Users can integrate game system stats (character attributes, reputation) (V3.0+)
- R95 (FR95): System persists user work continuously with **no explicit save action** — store on keystroke (≤100 ms), local journal (IndexedDB, `clientSeq`), then automatic push to the backend *(REWORDED 2026-10-29 — ADR-006 supersedes « every 2 minutes »)*
- R96 (FR96): System can restore session after browser crash
- R97 (FR97): Users can **force an immediate synchronization** of the current dialogue (`Ctrl+S`) instead of waiting for the automatic push *(REWORDED 2026-10-29 — ADR-006 forbids a « Save » button; this is its optional « Synchroniser maintenant »)*
- R98 (FR98): Users can commit dialogue changes to Git repository (manual workflow external)
- R99 (FR99): System can detect changes **not yet acknowledged by the backend** and warn before leaving, without presenting them as lost work *(REWORDED 2026-10-29 — under ADR-006 nothing is ever unsaved locally)*
- R100 (FR100): Users can view previous versions of dialogue (basic history MVP) *(NEW - Basic history)*
- R101 (FR101): Users can view edit history for dialogue (detailed V2.0+)
- R102 (FR102): New users can access wizard onboarding for first dialogue creation (V1.0+)
- R103 (FR103): Users can access in-app documentation and tutorials
- R104 (FR104): System can provide contextual help based on user actions
- R105 (FR105): Users can access sample dialogues for learning
- R106 (FR106): System can detect user skill level and adapt UI (power vs guided mode) (V1.5+)
- R107 (FR107): Power users can toggle advanced mode for full control *(NEW - Power mode explicit)*
- R108 (FR108): New users can activate guided mode with step-by-step wizard *(NEW - Guided mode explicit)*
- R109 (FR109): Users can preview estimated node structure before LLM generation (dry-run mode) *(NEW - Preview before generation)*
- R110 (FR110): Users can compare two dialogue nodes side-by-side *(NEW - Comparison)*
- R111 (FR111): Users can access keyboard shortcuts for common actions (Ctrl+G generate, Ctrl+S save, Ctrl+Z undo, etc.) *(NEW - Keyboard shortcuts)*
- R112 (FR112): Users can monitor system performance metrics (generation time, API latency)
- R113 (FR113): Users can view performance trends over time (dashboard analytics)
- R114 (FR114): Users can navigate the graph editor with keyboard (Tab, Arrow keys, Enter, Escape, and shortcuts)
- R115 (FR115): System can provide visible focus indicators for keyboard navigation
- R116 (FR116): Users can customize color contrast (WCAG AA minimum)
- R117 (FR117): System can support screen readers with ARIA labels (V2.0+)
- R118 (FR118): Users can use the application on narrow viewports (from 320px width) with an adaptive shell and without whole-app horizontal scroll *(NEW - Mobile / responsive)*
- R119 (FR119): Users can complete primary graph and chrome interactions via touch, including equivalent paths for mouse-only actions (e.g. context menu) *(NEW - Touch)*
- R120 (FR120): Users can access context selection and node detail panels on narrow viewports via mobile-appropriate patterns (drawers, full-screen panels, or explicit tabs) *(NEW - Narrow panels)*
- R121 (FR121): Users can install the web app as a PWA (home screen icon / install prompt) where the browser supports it (V1.5+) *(NEW - PWA)*
- R122 (FR122): Users can edit a node's NPC dialogue line in-situ, in the Script block and on the graph card at the "write" zoom tier: a single click into the text places the caret at the matching position in the raw text (the whole line switches to raw text with its `*…*` on entry and back to formatted text on exit) *(NEW - Édition in-situ; Epic 20, stories 18.5a, 18.5b)*
- R123 (FR123): Graph cards display the dialogue line without 100-character truncation, by zoom tier: up to 12 lines at "write" (internal scrolling once selected, no maximum card height, responses never cut); at "read", as many lines as the card's "write" height allows (at least 2); at "locate", the title if any, then the first sentence, extended up to 40 characters; the full line is always readable in the Script view *(NEW - Édition in-situ; Epic 20, story 20.7)*
- R124 (FR124): Users can read (cards and Script blocks) and edit the text of each player response in-situ, preserving `choiceId`, order, `targetNode` and test outcomes *(NEW - Édition in-situ; Epic 20, stories 20.7 (read), 18.6 (edit))*
- R125 (FR125): Users can edit the speaker and the node title in-situ, in the header of the card and of the Script block *(NEW - Édition in-situ; Epic 20, story 18.7)*
- R126 (FR126): In-situ edits are persisted with no explicit save action ("edit = save"), pushed to the store within <=100ms per ADR-006; Escape leaves the field (the text is already saved) and Ctrl+Z reverts a coalesced edit unit via a transactional undo path *(NEW - Édition in-situ; Epic 20, stories 18.4, 18.5a, 18.8)*
- R127 (FR127): As soon as an in-situ field writes, the legacy writers of the same text (`NodeEditorPanel`, `UnityDialogueEditor`) show `line`, `speaker`, `title` and `choices[].text` read-only and never write them back: one single writer, no competing flush, no last-writer-wins race *(NEW - Édition in-situ; Epic 20, story 18.5b, A14, story 20.5)*
- R128 (FR128): In-situ editing is operable by keyboard (one Tab stop per card, Enter enters the field chain, Escape leaves it, visible focus) and by touch on tablets and phones *(NEW - Édition in-situ; Epic 20, stories 18.9 (keyboard), 20.18 (touch))*
- R129 (FR129): Users can open node generation, GDD context details and game variables as overlays launched from the node itself, so that the permanent right-hand panel is no longer required to author a dialogue *(NEW - Canvas-first, Epic 19)*
- R130 (FR130): Users can collapse or remove the permanent right-hand panel and recover its width for the graph canvas, with no loss of access to any of its functions *(NEW - Canvas-first, Epic 19 — **PROVISOIRE** : "collapse" et "remove" décrivent deux produits différents ; l'exigence n'est pas testable avant arbitrage, prévu après retour d'usage d'Epic 18)*
- R131 (FR131): A scene carries a scene sheet (NPCs, PC, place, brief, tones, author profile, linked entries) stored in the document; every generation in the scene uses it *(NEW - Refonte Scène, Epic 20)*
- R132 (FR132): Script view: users read and write one path of the scene continuously, choosing the followed response and test outcome, with a path thread and counters *(NEW - Refonte Scène, Epic 20)*
- R133 (FR133): A "to write" slot sits at the end of every response without a continuation, in Script and Graph: type or generate (Ctrl+Enter), with estimated, committed and actual cost *(NEW - Refonte Scène, Epic 20)*
- R134 (FR134): Generated options are browsed in place (‹ 1/N ›): keep, retry, variant, reject; generated text stays marked until the first edit *(NEW - Refonte Scène, Epic 20)*
- R135 (FR135): Rewriting a selected passage (Ctrl+K) is shown as an inline diff: accept (Tab), word by word (Ctrl+→), reject (Escape) *(NEW - Refonte Scène, Epic 20)*
- R136 (FR136): Graph with text cards, left-to-right flow, one port per response, 4 outputs per test, off-screen links through the gutter; three contiguous zoom tiers (write ≥ 75 %, read 40–75 %, locate < 40 %) *(NEW - Refonte Scène, Epic 20)*
- R137 (FR137): Status bar: save state, problems, context, tokens per line, model, words, reading time, "? shortcuts" help, and the running batch while one runs; problems, context, model, the batch and the help open their detail in place, the other items are plain text *(NEW - Refonte Scène, Epic 20)*
- R138 (FR138): Computable diagnostics recomputed continuously and marked in place; on-demand LLM review (quality, slop, language) as margin notes *(NEW - Refonte Scène, Epic 20)*
- R139 (FR139): Paper theme, line size, reading measure and Focus mode adjustable without a save action *(NEW - Refonte Scène, Epic 20)*
- R140 (FR140): Versions of a line can be viewed as diffs and restored; variants and provenance persist across sessions *(NEW - Refonte Scène, Epic 20)*
- R141 (FR141): Users fill the empty continuations of a scope (response, line, level, scene) in batch, with total estimated cost first, then review them in sequence *(NEW - Refonte Scène, Epic 20)*
- R142 (FR142): Mechanics chips (traits, skills, flags) only accept values from the Unity catalogues, with autocompletion and global rename *(NEW - Refonte Scène, Epic 20)*
- R143 (FR143): A scene takes the tint of its place and shows its characters' portraits and a cover, without tinting body text or the action blue; a scene without images stays complete *(NEW - Refonte Scène, Epic 20)*
- R144 (FR144): On a generated line, users open a discussion with the AI that wrote it: original context and output, reasoning summary when available, questions and answers with their cost *(NEW - Refonte Scène, Epic 20; back-end PR #103)*
- R145 (FR145): From the command palette, users ask a question about the interface or the GDD and get a sourced answer in the same discussion drawer *(NEW - Refonte Scène, Epic 20)*
- R146 (FR146): Play view: users play the scene from its opening line, see why a choice is locked, force a test outcome, follow the game state and step back from a choice *(NEW - Refonte Scène, Epic 20, story 20.24; replaces the scenario preview "P")*
- R147 (ADR-001..004, ID-001..005): Fondations brownfield : streaming SSE, presets, stableID, multi-provider LLM, auto-save, cycles, gouvernance de coût, nettoyage du streaming, validation des presets (architecture v10)
- R148 (PRD RLM): Sélection automatique du contexte GDD par un sélecteur RLM (prd/prd-rlm-context-selector.md, ADR-005)
- R149 (ADR-008): Pipeline du document canonique Unity JSON : schéma v1.1.0, choiceId, document et layout côté serveur avec révisions, front source de vérité document

## Constraints

- C1 (NFR) : exigences non fonctionnelles de prd/non-functional-requirements.md.
- C2 (sauvegarde) : tout ce que l'auteur écrit s'enregistre seul ; jamais de Ctrl+S ni de bouton « Sauvegarder » (CLAUDE.md, 2026-11-11).
- C3 (guest-first) : l'invité lit sans écrire ; prod refuse `disable_auth` (.claude/rules/guest_first_auth.md).
- C4 (export Unity) : tout document exporté passe le schéma Unity et sa normalisation (validate_unity_export_document).

## Done when

- Les épics en cours sont done et leurs rétrospectives écrites.
- 80 % des nœuds générés sont acceptés sans modification (prd/success-criteria.md).
- L'export Unity passe le schéma sur tous les dialogues livrés.

## Boundaries

- Pas de base de données ni de Docker : les données sont des fichiers (data/), plus SQLite pour l'application (epic 7).
- Connexion runtime Unity live hors périmètre actuel (FR94, reste à faire).

## References

- prd — _bmad-output/initiative-dialoguegenerator/prd/prd.md
- prd — _bmad-output/initiative-dialoguegenerator/archive-v6/epics/requirements-inventory.md, FR118–FR146 et FR Coverage Map
- architecture — _bmad-output/initiative-dialoguegenerator/architecture/architecture.md (v10, historique)
- architecture — docs/architecture/refonte-scene-architecture.md (epic 20)
- design — _bmad-output/initiative-dialoguegenerator/ux-design-specification/ux-design-specification.md (remplacée pour l'epic 20)
- design — docs/design/refonte-scene/README.md (epic 20)

## Notes

- Decision: 2026-12-16 — migration BMAD 6 -> 7 (migration-1) ; plan et vérification : _bmad-output/migration-v6-v7/migration-v6-v7.md.
- Action item: Questions pré-US en français clair (options concrètes ; jargon en note technique) — owner Amelia / bmad-build, epic 7
- Action item: Validation manuelle par lots / fin d’epic (pas d’obligation par US) — owner Véronique + équipe, epic 7
- Action item: E2E finaux = parcours UI ; tests API = filet seulement — owner Dana / Playwright, epic 7
- Action item: Refresh badges share_count après share/revoke (quand listing Epic 8) — owner Charlie, epic 7
- Action item: Durcir POST métier encore joignables en guest (priorité basse) — owner Charlie, epic 7
- Action item: Prioriser bugs stabilité éditeur de graphe (test users) avant évolutions Epic 8 — owner Véronique / équipe, epic 7
- Decision: 2026-12-23 — R102, R106, R107 et R108 (wizard, détection du niveau, modes avancé et guidé) hors périmètre, décision de l'auteur ; voir l'epic 11.
