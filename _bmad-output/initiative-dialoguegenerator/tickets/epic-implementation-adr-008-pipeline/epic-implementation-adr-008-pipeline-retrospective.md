---
epic: epic-implementation-adr-008-pipeline
date: '2026-03-06'
---

# Rétrospective — Implémentation ADR-008 – Pipeline document canonique Unity JSON

## epic-16-retro-2026-03-06.md (v6)

# Rétrospective Epic 16: Implémentation ADR-008 – Pipeline document canonique Unity JSON

**Date :** 2026-03-06  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead)  
**Contexte :** Rétrospective réalisée après coup (Epic 1 déjà complétée). Focus sur apprentissages et continuité, sans bloquer sur des préparations déjà dépassées.

---

## 📊 Résumé Exécutif

### Métriques de Livraison

- **Stories complétées :** 6/6 (100 %)
- **Epic :** 16 – Pipeline document canonique (schéma v1.1.0, choiceId, GET/PUT document/layout, frontend SoT, migration, tests)
- **Rétrospective :** Réalisée après livraison de l’Epic 1 (rétro « avec pincettes »)

### Qualité et Technique

- **Code reviews :** Systématiques sur toutes les stories (16.1–16.6) ; plusieurs findings HIGH/MEDIUM corrigés (SoT save 16.4, File List, tests manquants).
- **Non-régression :** Objectif zéro régression respecté ; batterie pytest + Vitest + E2E documentée (16-6-ac-coverage-matrix.md).
- **Technical debt :** Aucun item bloquant identifié ; pipeline ADR-008 en place et utilisé par l’Epic 1.

### Résultats Business

- **Objectif ADR-008 :** Une seule SoT document canonique (Unity JSON v1.1.0), pas de nodes/edges au save, IDs stables (choiceId). Atteint.
- **Préparation Epic 1 :** L’Epic 1 (génération de nœuds, coûts, logs, etc.) s’appuie sur ce pipeline ; pas de découverte bloquante.

---

## 🎯 Ce Qui S’est Bien Passé

### 1. Garde-fous ADR-008 respectés

Les stories ont suivi l’ordre prévu (16.1 → 16.2 → 16.3 → 16.4 → 16.5 → 16.6) et les garde-fous epic 16 (pas de couche de contournement, pas de nodes/edges comme SoT, refus explicite) ont été appliqués. Les code reviews ont systématiquement vérifié la conformité (rétrocompat v1.0 supprimée en 16.1, refus payload nodes/edges en 16.2, save = state.document/state.layout en 16.4).

### 2. Code reviews adversariaux utiles

Plusieurs bugs ou écarts ont été détectés en review et corrigés avant merge :
- **16.1 :** 9 issues (rétrocompat schéma v1.0 supprimée, tests, doc validation).
- **16.2 :** File List, non-régression, alias dupliqué, TODO validateur.
- **16.4 :** **CRITICAL** – save envoyait `graphToDocument(nodes, edges)` au lieu de `state.document` / `state.layout` ; addNode/connectNodes sans sync document en mode SoT. Corrigés après review.
- **16.6 :** E2E `readFixtureViaApi` inexistant remplacé par `readDialogueViaApi`, File List, fixture v1.1.0.

### 3. Tests et traçabilité

- **Golden / projection :** documentToGraph avec IDs stables (choiceId, edgeId basé sur sortie), tests dédiés.
- **E2E :** `e2e/documents-layout-adr008.spec.ts` (édition, connect/disconnect, drag+save) ; 1 test skipped (dupliquer, Story 1.7).
- **Concurrence :** tests 409 (deux PUT même revision → 200 + 409).
- **Migration :** script `migrate_choiceid.py` idempotent ; GET refuse document v1.1.0 sans choiceId (422).
- **Perf :** cibles documentées dans `docs/architecture/adr-008-perf-targets.md` ; spec E2E perf optionnel.
- **Matrice AC :** `16-6-ac-coverage-matrix.md` trace les AC 16.1–16.5 vers les tests.

### 4. Documentation d’architecture

- `docs/architecture/pipeline-unity-backend-front-architecture.md` (synthèse ADR-008).
- `docs/architecture/validation-et-mise-en-place-decisions.md` (checklist validation).
- `docs/architecture/adr-008-perf-targets.md` (cibles perf).
- `docs/troubleshooting/e2e-adr008.md` (E2E ADR-008).

---

## 🔧 Défis et Apprentissages

### 1. SoT frontend : document vs projection

En 16.4, le save envoyait la re-sérialisation de la projection (graphToDocument/buildLayoutFromNodes) au lieu du document et du layout en mémoire. Risque : dérive, champs perdus, incohérence avec l’ADR-008. **Apprentissage :** toute action qui persiste doit utiliser explicitement la SoT (state.document, state.layout) ; les tests doivent vérifier le payload envoyé (pas seulement « putDocument appelé »).

### 2. Synchronisation document lors des opérations graphe

addNode, connectNodes, disconnectNodes en mode document SoT ne mettaient à jour que nodes/edges, pas le document. Dérive possible jusqu’au prochain load. **Apprentissage :** en mode SoT document, toute modification du graphe (add/connect/disconnect) doit mettre à jour le document (et le layout si positions) puis recalculer la projection.

### 3. File List vs git

Plusieurs stories ont eu des fichiers modifiés (git) non listés dans la File List de la story. **Apprentissage :** confronter File List et `git status` en fin de story ; documenter les fichiers hors périmètre (cache, outputs) pour éviter le bruit.

### 4. E2E et fixtures

En 16.6, le spec E2E utilisait `readFixtureViaApi` (inexistant) ; réécriture du spec avec seed via PUT /documents et pattern aligné sur les autres specs. **Apprentissage :** réutiliser les helpers E2E existants (ex. readDialogueViaApi) et documenter les limites (ex. déconnecter partiellement couvert).

---

## 📋 Suivi Rétrospective Précédente

- **Ordre des epics :** Défini par `sprint-status.yaml` (0 → 16 → 1 → 2 → 3…), pas par une numérotation séquentielle. Il n’y a donc pas d’« Epic 15 » ni d’« Epic 17 » dans ce flux.
- **Epic 0 :** Rétro du 2026-01-21 disponible ; pas de lien direct avec l’Epic 16 (domaines différents).

---

## 🚀 Préparation « Next Epic » (indicatif)

- **Suite dans le flux :** Après l’Epic 16 vient l’Epic 1 (déjà livrée), puis 2, 3, etc. Aucune « Epic 17 » à préparer ; les prochaines epics à considérer sont celles listées dans `sprint-status.yaml`.
- **Epic 1 (déjà livrée) :** A bien consommé le pipeline ADR-008 (documents, layout, projection). Aucun retour négatif identifié dans les stories 1.x sur la base 16.

---

## ✅ Action Items et Engagements

### Process / Qualité

1. **Vérifier payload SoT dans les tests de save** – Lors de tout changement touchant au flux document/layout, s’assurer qu’un test vérifie que le payload envoyé au backend est bien `state.document` / `state.layout` (owner : Dev).
2. **File List vs git en code review** – Inclure la confrontation File List / git dans la checklist de review (owner : SM / Dev).
3. **Helpers E2E documentés** – Réutiliser et documenter les helpers E2E (readDialogueViaApi, seed via API) pour éviter les appels à des fonctions inexistantes (owner : Dev / QA).

### Technique

4. **Aucune dette bloquante** – Aucun item de dette technique identifié nécessitant un correctif avant les prochaines epics.
5. **Perf** – Les cibles ADR-008 sont documentées ; les tests perf E2E restent optionnels en CI (PERF_STRICT) ; à réévaluer si des ralentissements sont signalés.

### Documentation

6. **Pipeline et validation** – Les docs `pipeline-unity-backend-front-architecture.md` et `validation-et-mise-en-place-decisions.md` sont à jour ; les maintenir lors des évolutions du schéma ou des endpoints documents/layout.

---

## 📌 Résumé pour Marc

- **Epic 16 :** Complète, pipeline ADR-008 en place, utilisé par l’Epic 1 sans problème identifié.
- **Rétro « avec pincettes » :** Pas de session interactive (Epic 1 déjà livrée) ; focus sur apprentissages, patterns de review et actions pour la suite.
- **Prochaines étapes suggérées :** Appliquer les 3 action items process/qualité ci-dessus sur les prochaines stories ; pas de blocage pour Epic 2 ou suivantes.

---

**Statut :** Rétrospective Epic 16 clôturée.  
**Sprint-status :** `epic-16-retrospective` passé à `done`.
