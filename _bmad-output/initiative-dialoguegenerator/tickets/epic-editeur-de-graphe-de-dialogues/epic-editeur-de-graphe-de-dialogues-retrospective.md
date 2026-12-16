---
epic: epic-editeur-de-graphe-de-dialogues
date: '2026-03-13'
---

# Rétrospective — Éditeur de graphe de dialogues

## epic-2-retro-2026-03-13.md (v6)

# Rétrospective Epic 2 : Éditeur de graphe de dialogues

**Date :** 2026-03-13  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead), Charlie (Senior Dev), Dana (QA), Alice (Product Owner)  
**Epic :** 2 — 14/14 stories done

---

## 1. Résumé exécutif

- **Livraison :** 14/14 stories (100 %). Epic 2 « Éditeur de graphe de dialogues » complété : visualisation, navigation (zoom, pan, recherche, jump-to), filtres, sélection multiple, opérations batch, menu contextuel, auto-layout, undo/redo.
- **Qualité :** Conformité ADR-007 (mode controlled React Flow) maintenue sur tout l’épic. Patterns établis : virtualisation (2.1), undoSlice (2.14), raccourcis clavier, toolbar GraphEditorHeader. Pas de dette technique majeure identifiée.
- **Epic suivant :** Epic 3 (Gestion du contexte narratif GDD). Dépendances : Epic 0 et Epic 1 ; Epic 2 n’est pas un prérequis direct pour Epic 3.

---

## 2. Ce qui a bien marché

- **Réutilisation systématique :** Les stories ont toutes précisé RÉUTILISER / ÉTENDRE / CRÉER. GraphCanvas, graphStore, MiniMap, Background, connectNodes/disconnectNodes, applyAutoLayout ont été étendus sans duplication.
- **ADR-007 et post-mortem 1.17 :** Référence respectée (dimensions → store, pas de nœuds invisibles). Virtualisation (onlyRenderVisibleElements) intégrée sans casser le mode controlled.
- **Store modulaire :** Nouveau undoSlice (undoStack/redoStack, _pushUndoSnapshot dans les mutations, clearUndoHistory au load/reset) s’intègre proprement aux slices existants.
- **Lisibilité éditeur (engagement rétro Epic 1) :** Recherche (2.7), jump-to (2.8), filtres (2.9), auto-layout (2.13) et undo/redo (2.14) contribuent directement à la lisibilité et au désencombrement de l’éditeur de graphe.
- **Tests et TDD :** Stories 2.1 et 2.14 documentent tests unitaires (controlledMode, undo/redo) et contraintes de non-régression.

---

## 3. Défis et apprentissages

- **Où pousser le snapshot undo :** Décision documentée (snapshot uniquement sur onNodeDragStop pour le drag, pas à chaque frame) ; coordination entre layoutSlice et GraphCanvas pour éviter des snapshots inutiles.
- **Raccourcis clavier :** Conflit évité (Ctrl+G déjà pris par AI Generation Panel → Jump-to avec Ctrl+J) ; focus input/textarea exclu pour Ctrl+Z / Ctrl+Y pour ne pas voler le comportement natif.
- **Pas d’endpoints dédiés :** Persistance cohérente via `saveDialogue()` → `POST /save-and-write` pour positions, connexions, batch ; les stories ont évité de créer des endpoints `/position`, `/connections`, `/batch-*` redondants.

---

## 4. Suivi rétro Epic 1

| Action item Epic 1 | Statut | Commentaire |
|--------------------|--------|-------------|
| **Vision globale / cohérence des features** — Checklist SM points d’usage | Partiel | Appliqué en amont des stories Epic 2 (garde-fous, dev notes). À maintenir pour Epic 3 (features transverses GDD). |
| **Lisibilité / désencombrement éditeur graphe** | ✅ Complété | Epic 2 a livré recherche, jump-to, filtres, auto-layout, undo/redo ; lisibilité traitée comme objectif qualité. |
| **BMAD 6.0.4** | ✅ Complété | Effectué en clôture rétro Epic 1 ; processus observés sur Epic 2. |

---

## 5. Aperçu Epic 3 (préparation)

- **Epic 3 :** Gestion du contexte narratif (GDD) — parcourir entités, sélection manuelle/automatique, règles de contexte, budget tokens, sync Notion (V2.0+).
- **Dépendances :** Epic 0 (infrastructure), requis par Epic 1 (génération). Epic 2 n’est pas un blocant pour démarrer Epic 3.
- **Prérequis techniques utiles :** ContextBuilder, services GDD existants ; pas de refonte majeure de l’éditeur de graphe pour Epic 3.
- **Risques / préparation :** Vérifier les points d’usage du contexte (génération, coûts) pour appliquer l’engagement « vision globale » de la rétro Epic 1.

---

## 6. Action items Epic 2 (engagements)

| # | Engagement | Responsable |
|---|------------|-------------|
| 1 | **Vision globale (suite)** — Pour Epic 3 (contexte GDD), lister les points d’usage du contexte dans l’appli (génération, estimation coût, logs) et s’assurer que les stories les couvrent ou documentent le scope. | SM + Marc (validation) |
| 2 | **Pas de régression graphe** — Avant toute story Epic 3 touchant l’éditeur ou le store : exécuter graphStore.controlledMode.test.ts et tests E2E graphe pour valider l’absence de régression. | Dev + QA |
| 3 | **Helper E2E / datetime (report Epic 0)** — Toujours pertinent si tests E2E éditeur ou logs ; à planifier si besoin dans un épic dédié ou une story technique. | Backlog |

---

## 7. Préparation Epic 3

- **Technique :** Réutiliser ContextBuilder, ConfigurationService, structure `data/GDD_categories/` ; pas de nouveau pattern majeur identifié en sortie d’Epic 2.
- **Qualité :** Conserver les patterns Epic 2 : dev notes RÉUTILISER/ÉTENDRE/CRÉER, conformité ADR, TDD sur comportements critiques.
- **Documentation :** Garde-fous Epic 3 à compléter (checklist vérification existant) avant création des stories, comme pour Epic 2.

---

## 8. État de préparation (readiness)

- **Tests & qualité :** Tests unitaires et de non-régression documentés pour les stories clés (2.1, 2.14). Suite E2E graphe à exécuter avant de considérer l’épic fermé côté QA si pas déjà fait.
- **Déploiement :** À valider par Marc (déploiement effectif ou prévu).
- **Acceptation métier :** À valider par Marc (stakeholders informés / acceptation des livrables Epic 2).
- **Santé technique :** Codebase stable ; undo/redo et virtualisation ajoutés sans dette identifiée. Aucun blocant identifié pour démarrer Epic 3.

---

## 9. Prochaines étapes

1. **Exécuter** les actions Epic 2 (engagement vision globale pour Epic 3, non-régression graphe).
2. **Planifier** ou démarrer Epic 3 (création des stories via create-story) une fois les prérequis Epic 0/1 confirmés.
3. **Revoir** les action items en standup / prochaine planification.

---

**Rétrospective complétée le :** 2026-03-13  
**Prochaine rétrospective :** Après Epic 3  
**Statut sprint-status :** epic-2-retrospective passé à `done`.
