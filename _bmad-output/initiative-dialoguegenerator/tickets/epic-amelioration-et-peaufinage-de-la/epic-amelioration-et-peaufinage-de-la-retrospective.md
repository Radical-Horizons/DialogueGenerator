---
epic: epic-amelioration-et-peaufinage-de-la
date: '2026-03-06'
---

# Rétrospective — Amélioration et peaufinage de la génération de dialogues

## epic-1-retro-2026-03-06.md (v6)

# Rétrospective Epic 1 : Amélioration et peaufinage de la génération de dialogues

**Date :** 2026-03-06  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead), Charlie (Senior Dev), Dana (QA), Alice (Product Owner)  
**Epic :** 1 — 17/17 stories done

---

## Résumé exécutif

- **Livraison :** 17/17 stories (100 %). Epic longue en partie car US 11–17 ajoutées en cours de route (génération, coûts, logs, fallback, ADR-007) ; ces dernières ont été livrées assez rapidement.
- **Qualité :** Bugs identifiés et corrigés (1.4 accept/reject, 1.17 nœuds invisibles). Dette connue : schéma LLM usage (dialogue_id, node_id, prompt, response), helper E2E, datetime.
- **Epic suivant :** Epic 2 (éditeur de graphe) — dépendances Epic 0 et Epic 1 satisfaites ; ADR-007 et post-mortem 1.17 sont des références pour Epic 2.

---

## Ce qui a bien marché

- **ADR-007 (Story 1.17) :** Mode controlled React Flow en place ; post-mortem « dimensions → store » documenté pour éviter les nœuds invisibles.
- **Accept/Reject (1.4) :** Workflow pending/accepted + session recovery, base pour régénération (1.10) et batch.
- **Estimation coût (1.11) :** TokenEstimationService implémenté, CostEstimationBadge intégré (correction post-rétro : estimation disponible aux différents points de génération).
- **Code reviews :** Corrections systématiques (validation API, rollback, thème, nettoyage refs parent).

---

## Défis et apprentissages

- **Vision globale :** Certains désalignements (ex. estimation coût à un seul endroit alors que la génération existe à plusieurs endroits) ne sont visibles qu’avec une vision produit ; sans ça, l’IA ne devine pas ce qui « ne fait pas sens ».
- **UI encombrée :** Éditeur de graphe dense (nœuds, panneaux, barre d’outils, avertissements) — à traiter en Epic 2 comme objectif lisibilité.
- **Process BMAD :** Workflow globalement efficace ; ajustements faits par Marc (ex. TDD déjà corrigé côté rédaction des US). Version BMAD projet : 6.0.0-alpha.23 → mise à jour vers **6.0.4** effectuée par Marc en clôture de rétro.

---

## Suivi rétro Epic 0

| Action item Epic 0              | Statut        | Commentaire |
|---------------------------------|---------------|-------------|
| Helper E2E dialogue dans éditeur| Non fait      | Toujours pertinent si tests E2E UI éditeur |
| Détection besoins critiques     | Partiel       | Epic 1 bien délimité |
| Spike UX + wireframes complets | Partiel       | Garde-fous / dev notes renforcés |
| Extraire helpers (duplication)  | Appliqué      | Poussé par les reviews |
| Helper datetime                 | Non fait      | Pas traité en Epic 1 |
| Doc patterns E2E helpers        | Non fait      | Dépend du helper E2E |

---

## Action items Epic 1 (engagements)

| # | Engagement | Responsable |
|---|------------|-------------|
| 1 | **Vision globale / cohérence des features** — Pour les features transverses (génération, coûts, etc.), checklist SM : lister les **points d’usage** dans l’appli et vérifier que la story les couvre (ou documente le scope). | SM + Marc (validation) |
| 2 | **Lisibilité / désencombrement de l’éditeur de graphe** — En Epic 2, traiter la lisibilité comme objectif qualité : densité nœuds, panneaux, barre d’outils, avertissements. | Équipe + Marc (priorisation) |
| 3 | **BMAD 6.0.4** — Mise à jour effectuée par Marc ; à observer les améliorations sur les prochains sprints. | Marc |

---

## Préparation Epic 2

- **Epic 2 :** Éditeur de graphe (visualisation, navigation, zoom/pan, recherche, jump-to, filtres, sélection multiple, opérations batch, menu contextuel, auto-layout, undo/redo).
- **Dépendances :** Epic 0 et Epic 1 complétées. ADR-007 et post-mortem 1.17 à respecter pour toute modification canvas/nœuds.
- **Objectif qualité ajouté :** Améliorer la lisibilité et réduire l’encombrement de l’UI du graphe (aligné avec engagement #2).

---

## Notes finales

- **Rétrospective complétée le :** 2026-03-06  
- **Prochaine rétrospective :** Après Epic 2  
- **BMAD :** Projet mis à jour vers 6.0.4 ; revue des process et impacts à observer en cours d’Epic 2.
