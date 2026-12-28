---
epic: epic-onboarding-et-guidance
date: '2026-12-28'
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Rétrospective : onboarding et guidance (epic 11)

## Résumé

| Story | PR | Fichiers | État |
|---|---|---|---|
| 11.2 Aide et guides | [278](https://github.com/Radical-Horizons/DialogueGenerator/pull/278) | 80 | `done` |
| 11.3 Comprendre sur place un réglage, un refus ou une erreur | [285](https://github.com/Radical-Horizons/DialogueGenerator/pull/285) | 466 | `done` |
| 11.4 Scène d'exemple et « Dupliquer la scène » | [286](https://github.com/Radical-Horizons/DialogueGenerator/pull/286) | 136 | `done` |

- Huit autres stories abandonnées par l'auteur le 2026-12-23. `pending_tickets` : aucun.
- CI verte du premier coup sur les trois PR, aucune correction demandée après livraison.
- Sources : enveloppe et tickets de l'epic, plans et résultat des stories, `deferred-work.md`, CI des trois PR,
  transcripts des trois sessions, briefs envoyés, règles du dépôt.

À garder : approche, maquette et textes approuvés avant le code ; un test d'inventaire livré avec chaque convention
(`helpTerms.test.ts`, `IconNames.inventory.test.ts`, `inactiveActions.inventory.test.tsx`,
`test_sample_scene_inventory.py`).

## Version livrée

11.2 est en production (v1.16.1). 11.3 et 11.4 sont dans `main`, pas encore déployées.

## Améliorations de l'environnement (approuvées par l'auteur et appliquées le 2026-12-28)

1. **Contrôle automatique : pytest d'avant PR en 8 parts** (`package.json`, `--parts 8`). Source : pytest seul a pris de
   555 à 1175 s par passage pendant l'epic ; mesuré le 2026-12-28 en 8 parts : 203 s, 5207 tests verts, poste au repos.
   Le mode existait (`tests.md`), `test:premerge` ne l'utilisait pas. Durées écrites
   (« ~7 min ») corrigées en « ~11 min », somme des étapes : pytest 3 min 23 à 4 min 20, Vitest 6 à 7 min, le reste sous
   1 min 30. Lancer pytest et Vitest ensemble ne gagne rien (Vitest passe à 12 min), ni 12 workers au lieu de 4 (409 s).
2. **Règle fausse : `scene_play.md`** dit respect et influence « par locuteur » ; depuis la 11.3, c'est une seule paire de
   jauges, celle du PJ possédé. Source : `playthroughReplay.ts` (`relation`). La session 11.4 a lu cette règle et son
   correctif en attente, puis a proposé ces effets comme une relation avec le PNJ (corrigé avant le code).
3. **Règles des trois stories jamais reportées** : `ai_conversations.md`, `ui_charter.md`, `scene_home.md`,
   `graph_store.md`, `guest_first_auth.md`, `backend_api.md`. Source : trois entrées de `deferred-work.md`.
4. **Cause de 2 et 3** : le brief de `loop-stories` interdisait de toucher aux règles sans dire quoi en faire. La story
   finit désormais par une ligne `RÈGLES`, et la session principale les applique, avec accord, avant la story suivante.
5. **Style des textes** (demande de l'auteur du 2026-12-25) : absent du dépôt, à écrire dans `ui_charter.md`.
6. **Brief élagué** : paragraphe Auto-fix retiré (refusé en 11.3 et 11.4, la session principale surveille déjà la CI) ;
   tests d'avant PR en deux appels, chacun sous le délai de 10 min.

## Suivis de code (optionnels)

- « Marquer comme intentionnel » d'un cycle reste actif en lecture seule (`GraphValidationPanelLists.tsx`).
- `e2e/scene-help.spec.ts:219` raté une fois, puis 16 passages verts ; cause inconnue.
- Quatre réglages (champs des fiches, organisation du prompt, vocabulaire, guides narratifs) sans effet sur les
  générations de scène.
- « Flag posé » refuse 976 flags du catalogue sur 984 : format à trancher avec le jeu.
- Commentaire orphelin dans `store/types/graphState.ts`.

## Verdict

**Accepté, avec points ouverts.** Les trois critères « Done when » de l'epic sont livrés et prouvés ; restent les suivis
ci-dessus. L'enveloppe de l'epic décrit encore l'assistant de démarrage et les modes guidé et avancé, abandonnés : à
corriger par `bmad-agent-po` en fermant l'epic.
