---
epic: epic-infrastructure-setup-brownfield
date: '2026-01-21'
---

# Rétrospective — Infrastructure & Setup (Brownfield Adjustments)

## epic-00-retro-2026-01-21.md (v6)

# Rétrospective Epic 0: Infrastructure & Setup (Brownfield Adjustments)

**Date :** 2026-01-21  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead), Charlie (Senior Dev), Dana (QA Engineer), Alice (Product Owner)  
**Durée du sprint :** 6 jours calendaires (15-21 janvier 2026), durée effective < 6 jours (distractions non-dev)

---

## 📊 Résumé Exécutif

### Métriques de Livraison

- **Stories complétées :** 12/12 stories (100%)
- **Durée :** 6 jours calendaires (15-21 janvier 2026)
- **Velocity :** ~2 stories/jour (durée effective < 6 jours)
- **Stories post-planning :** 2 stories critiques ajoutées (0.5.5, 0.10)

### Qualité et Technique

- **Blocages rencontrés :** 0 blocages majeurs
- **Technical debt items :** 3 items identifiés (tests E2E, duplication code, helper manquants)
- **Test coverage :** >80% pour code critique (unit + integration)
- **Incidents production :** 0 incidents

### Résultats Business

- **Objectifs atteints :** 12/12 stories complétées
- **Critères de succès :** ✅ Base technique fiable établie
- **Feedback utilisateur :** Stories 0.5.5 et 0.10 identifiées comme critiques post-planning

---

## 🎯 Ce Qui S'est Bien Passé

### 1. Patterns de Réutilisation Excellents

**Pattern identifié :** 8/12 stories ont étendu l'existant plutôt que créer de nouveaux fichiers

**Exemples concrets :**
- **Story 0.2** : Extension `generationStore.ts` (pas de nouveau store)
- **Story 0.3** : Extension `llm_factory.py` (pas de nouveau factory)
- **Story 0.4** : Réutilisation `generationStore.sceneSelection` (pas de duplication)
- **Story 0.5.5** : Extension `generateFromNode` (pas de nouveau endpoint)

**Impact :** Cohérence architecturale maintenue, moins de code à maintenir, patterns établis réutilisables

### 2. Code Reviews Systématiques et Efficaces

**Pattern identifié :** Toutes les stories ont bénéficié de code reviews avec corrections HIGH/MEDIUM/LOW

**Exemples concrets :**
- **Story 0.6** : 9 corrections appliquées (CRITICAL, HIGH, MEDIUM)
- **Story 0.7** : 6 corrections appliquées (HIGH, MEDIUM)
- **Story 0.8** : 10+ corrections appliquées (HIGH, MEDIUM, LOW)
- **Story 0.10** : Corrections post-review avec normalisation défensive

**Impact :** Qualité de code élevée, normalisation systématique, gestion d'erreurs robuste

### 3. Documentation Technique Créée pour Features Complexes

**Pattern identifié :** Documentation créée pour features complexes nécessitant clarification

**Exemples concrets :**
- **Story 0.10** : `docs/specifications/Unity_Dialogue_Format_4_Test_Results.md` (documentation complète format Unity)
- **Story 0.4** : Documentation patterns preset dans Dev Notes
- **Story 0.5.5** : Documentation architecture dans `GraphView.tsx` et `graphStore.ts`

**Impact :** Référence claire pour futures implémentations, réduction ambiguïtés

### 4. Tests Complets Créés pour Chaque Story

**Pattern identifié :** Toutes les stories ont créé des tests unitaires + intégration + E2E (quand applicable)

**Exemples concrets :**
- **Story 0.2** : 9 tests unitaires modal + 10 tests store + 8 tests hook + 6 tests intégration + 6 tests E2E
- **Story 0.3** : 33 tests backend + 20 tests frontend + 7 tests E2E
- **Story 0.7** : 23 tests backend (unitaires + intégration)
- **Story 0.10** : 43 tests (unitaires + intégration + E2E)

**Impact :** Couverture élevée, confiance dans les changements, régression détectée rapidement

### 5. Breakthrough Moments - Patterns Établis

**Story 0.5.5** : Pattern de génération next node avec gestion automatique des connexions
- **Impact :** Réutilisé dans plusieurs stories suivantes
- **Pattern :** Backend retourne `suggested_connections` avec `auto_apply: true`

**Story 0.2** : Pattern SSE streaming établi
- **Impact :** Réutilisé dans toutes les générations suivantes
- **Pattern :** Format SSE strict `data: {...}\n\n`

**Story 0.3** : Abstraction multi-provider LLM
- **Impact :** Permet extension facile vers nouveaux providers (OpenRouter mentionné)
- **Pattern :** Interface `ILLMClient` + Factory pattern

---

## ⚠️ Ce Qui N'a Pas Bien Fonctionné

### 1. Tests E2E UI - Helper Manquant pour Charger Dialogue dans Éditeur

**Problème identifié :** 4 stories ont des tests E2E UI skip (0.6, 0.9, 0.10, 0.11)

**Cause racine :** Les tests UI nécessitent qu'un dialogue soit chargé dans l'éditeur de graphe, mais il n'y a pas de helper E2E pour créer/charger un dialogue via l'API backend et l'afficher dans le frontend. Les tests E2E API fonctionnent (backend + frontend + JSON conforme), mais les tests UI nécessitent un dialogue chargé dans l'éditeur.

**Clarification :** Un test E2E est valide s'il simule le backend, le frontend et produit un dialogue .json conforme au schéma. Unity est hors scope. Les tests skip sont des tests UI spécifiques nécessitant un dialogue chargé dans l'éditeur.

**Impact :** Couverture E2E UI partielle, tests UI non validés automatiquement

**Action item :** Créer helper E2E pour créer/charger un dialogue via l'API (`POST /api/v1/dialogues/generate/unity-dialogue` ou `POST /api/v1/dialogues/unity/export`) et le charger dans l'éditeur de graphe

**Exemple de helper nécessaire :**
```typescript
// Helper à créer dans e2e/helpers/unity-dialogues.ts
export async function createAndLoadDialogueInEditor(page: Page, dialogueData: UnityDialogueNode[]) {
  // 1. Créer dialogue via API POST /api/v1/dialogues/generate/unity-dialogue
  // 2. Exporter dialogue via API POST /api/v1/dialogues/unity/export
  // 3. Naviguer vers l'onglet Dialogues dans le frontend
  // 4. Cliquer sur le dialogue créé
  // 5. Attendre que le graphe soit chargé dans l'éditeur
  // 6. Vérifier que les nœuds sont visibles
}
```

### 2. Duplication Code - Refactorings Post-Review

**Problème identifié :** Plusieurs stories ont nécessité refactoring post-review pour éliminer duplication

**Exemples concrets :**
- **Story 0.8** : Duplication fermeture EventSource → fonction helper `closeEventSource()`
- **Story 0.6** : Duplication code calcul durée → fonction helper `_calculate_duration()`
- **Story 0.7** : Duplication code calcul durée → fonction helper (3 endroits)

**Impact :** Code review rallongé, maintenance plus difficile, risque d'incohérences

**Action item :** Être plus vigilant sur la duplication lors des reviews, extraire helpers dès la première duplication détectée

### 3. Stories Post-Planning - Besoins Critiques Non Détectés

**Problème identifié :** 2 stories critiques créées post-planning (0.5.5, 0.10)

**Cause racine :** Besoins réels et critiques non cernés lors du planning initial

**Impact :** Planning initial incomplet, stories ajoutées en cours de sprint

**Action item :** Améliorer la détection des besoins critiques au prochain planning (spike stories, user interviews, validation avec utilisateurs)

**Stories post-planning :**
- **Story 0.5.5** : Génération next node avec gestion automatique des connexions (demande critique de Marc)
- **Story 0.10** : Tests avec 4 résultats (échec critique, échec, réussite, réussite critique) (demande critique de Marc)

### 4. Gestion Erreurs Datetime - Plusieurs Corrections Nécessaires

**Problème identifié :** Story 0.8 a nécessité plusieurs corrections pour gestion erreurs `datetime.fromisoformat()`

**Cause racine :** `datetime.fromisoformat()` peut échouer avec formats variés, pas de fallback initial

**Impact :** Code review rallongé, corrections multiples nécessaires

**Action item :** Créer helper utilitaire `safe_parse_datetime()` avec fallback pour tous les usages futurs

### 5. Gestion UX/UI - Ajustements Fin de Sprint et Procédure BMAD Partielle

**Problème identifié :** Beaucoup d'ajustements d'interface finalisés en fin de sprint (Stories 0.11, 0.12). Procédure BMAD de création d'interface lancée en cours de sprint mais centrée uniquement sur le graphe, n'a pas tout exploré.

**Contexte :**
- **15 wireframes Excalidraw créés** (principalement centrés sur l'éditeur de graphe)
- **Stories UI en fin de sprint :** 0.11 (Header refactoring), 0.12 (Generation Panel harmonisation)
- **Procédure BMAD :** `create-excalidraw-wireframe` utilisée mais scope limité au graphe
- **Complexité UI :** Beaucoup d'UI existante, beaucoup d'info, beaucoup à ajouter

**Impact :** 
- Ajustements UI concentrés en fin de sprint (risque de rush)
- Procédure BMAD n'a pas exploré toutes les zones UI (génération, contexte, presets, etc.)
- Manque de vision globale de l'interface avant implémentation

**Action item :** Améliorer la gestion UX/UI pour les prochains sprints :
1. **Spike UX en début de sprint** : Identifier toutes les zones UI à modifier/créer
2. **Procédure BMAD complète** : Utiliser `create-excalidraw-wireframe` pour explorer TOUTES les zones UI (pas seulement le graphe)
3. **Wireframes avant implémentation** : Créer wireframes pour toutes les zones UI avant de commencer les stories
4. **Documentation UI centralisée** : Maintenir une documentation UI centralisée (`docs/ui/`) avec wireframes et décisions UX

---

## 📈 Patterns de Velocity

### Temps de Complétion par Type de Story

**Stories infrastructure (0.1-0.4) :** Complexité moyenne, quelques corrections post-review
- Story 0.1 : ~1 jour (ready-for-dev, implémentation rapide)
- Story 0.2 : ~1 jour (implémentation + fixes post-implémentation)
- Story 0.3 : ~1 jour (implémentation + fixes E2E validation)
- Story 0.4 : ~1 jour (implémentation + fixes validation)

**Stories validation/governance (0.6-0.8) :** Complexité élevée, plusieurs itérations de review
- Story 0.6 : ~1 jour (implémentation + 9 corrections review)
- Story 0.7 : ~1 jour (implémentation + 6 corrections review)
- Story 0.8 : ~1 jour (implémentation + 10+ corrections review)

**Stories UI (0.11-0.12) :** Complexité faible, implémentation rapide, mais concentrées en fin de sprint
- Story 0.11 : ~0.5 jour (refactorisation UI - Header, consolidation actions)
- Story 0.12 : ~0.5 jour (harmonisation UI - Generation Panel, sliders, tooltips)
- **Note :** Ajustements UI concentrés en fin de sprint, procédure BMAD partielle (graphe uniquement)

**Stories post-planning (0.5.5, 0.10) :** Complexité élevée, implémentation complète
- Story 0.5.5 : ~1 jour (génération next node avec connexions automatiques)
- Story 0.10 : ~1 jour (4 résultats de test avec TestNode)

### Tendances Identifiées

- **Stories infrastructure :** Velocity constante, peu de surprises
- **Stories validation/governance :** Velocity plus lente due aux itérations de review
- **Stories UI :** Velocity rapide, peu de corrections nécessaires
- **Stories post-planning :** Velocity normale malgré ajout en cours de sprint

---

## 🔄 Collaboration d'Équipe

### Points Forts

- **Code reviews systématiques :** Toutes les stories ont bénéficié de reviews approfondies
- **Documentation technique :** Documentation créée pour features complexes
- **Tests complets :** Tests créés pour chaque story (unit + integration + E2E)
- **Communication :** Feedback clair et actionnable dans les reviews

### Points d'Amélioration

- **Détection besoins critiques :** Améliorer la détection des besoins réels au planning
- **Duplication code :** Être plus vigilant sur la duplication lors des reviews
- **Tests E2E :** Créer helpers pour charger données Unity dans tests E2E

---

## 🎓 Leçons Apprises

### 1. Réutilisation vs Création - Pattern Gagnant

**Leçon :** Étendre l'existant plutôt que créer de nouveaux fichiers améliore la cohérence architecturale

**Application future :** Toujours vérifier l'existant avant de créer, documenter la décision (réutiliser vs créer)

### 2. Code Reviews Systématiques - Qualité Élevée

**Leçon :** Code reviews systématiques avec corrections HIGH/MEDIUM/LOW améliorent significativement la qualité

**Application future :** Maintenir le processus de review, prioriser corrections HIGH/MEDIUM

### 3. Documentation Technique - Réduction Ambiguïtés

**Leçon :** Documentation créée pour features complexes réduit les ambiguïtés et améliore la maintenabilité

**Application future :** Créer documentation pour features complexes (>100 lignes, logique métier complexe)

### 4. Tests E2E - Helpers Manquants

**Leçon :** Tests E2E nécessitent helpers pour charger données Unity, sinon tests skip

**Application future :** Créer helpers E2E réutilisables pour charger données Unity, personnages, lieux

### 5. Stories Post-Planning - Besoins Critiques

**Leçon :** Besoins réels et critiques peuvent ne pas être détectés lors du planning initial

**Application future :** Améliorer la détection des besoins critiques (spike stories, user interviews, validation)

### 6. Gestion UX/UI - Spike UX et Wireframes Complets

**Leçon :** Avec beaucoup d'UI existante, beaucoup d'info et beaucoup à ajouter, il faut une vision globale avant implémentation. La procédure BMAD doit explorer TOUTES les zones UI, pas seulement une zone spécifique (ex: graphe).

**Application future :** 
- Spike UX en début de sprint pour identifier toutes les zones UI
- Procédure BMAD complète pour toutes les zones UI (génération, contexte, presets, graphe, etc.)
- Wireframes avant implémentation pour éviter ajustements en fin de sprint
- Documentation UI centralisée (`docs/ui/`) avec wireframes et décisions UX

---

## 🚧 Technical Debt

### Items Identifiés

1. **Tests E2E UI - Helper Manquant (PRIORITÉ HAUTE)**
   - **Description :** Helper E2E manquant pour créer/charger un dialogue via l'API et l'afficher dans l'éditeur de graphe
   - **Impact :** Couverture E2E UI partielle, tests UI non validés automatiquement
   - **Effort estimé :** 2-4 heures
   - **Action item :** Créer `e2e/helpers/unity-dialogues.ts` avec fonction `createAndLoadDialogueInEditor()` qui crée un dialogue via l'API backend et le charge dans le frontend

2. **Duplication Code - Helpers Manquants (PRIORITÉ MOYENNE)**
   - **Description :** Plusieurs helpers manquants (fermeture EventSource, calcul durée, etc.)
   - **Impact :** Code review rallongé, maintenance plus difficile
   - **Effort estimé :** 1-2 heures
   - **Action item :** Extraire helpers dès la première duplication détectée

3. **Gestion Erreurs Datetime - Helper Manquant (PRIORITÉ BASSE)**
   - **Description :** Helper utilitaire `safe_parse_datetime()` manquant
   - **Impact :** Gestion erreurs datetime incohérente
   - **Effort estimé :** 1 heure
   - **Action item :** Créer `utils/datetime_helpers.py` avec `safe_parse_datetime()`

4. **Gestion UX/UI - Procédure BMAD Partielle (PRIORITÉ MOYENNE)**
   - **Description :** Procédure BMAD `create-excalidraw-wireframe` utilisée mais scope limité au graphe, n'a pas exploré toutes les zones UI
   - **Impact :** Ajustements UI concentrés en fin de sprint, manque de vision globale
   - **Effort estimé :** 2-4 heures (spike UX + wireframes complets)
   - **Action item :** Améliorer processus UX/UI : spike UX en début de sprint, procédure BMAD complète pour toutes les zones UI, wireframes avant implémentation

---

## 📋 Action Items pour Epic 1

### Priorité HAUTE

1. **Créer helper E2E pour créer/charger dialogue dans éditeur**
   - **Responsable :** Dev team
   - **Deadline :** Avant début Epic 1
   - **Description :** Créer `e2e/helpers/unity-dialogues.ts` avec fonction `createAndLoadDialogueInEditor(page, dialogueData)` qui crée un dialogue via l'API backend (`POST /api/v1/dialogues/generate/unity-dialogue` ou `POST /api/v1/dialogues/unity/export`) et le charge dans l'éditeur de graphe frontend
   - **Critères de succès :** Tests E2E UI peuvent créer/charger automatiquement dialogues dans l'éditeur (backend + frontend + JSON conforme, Unity hors scope)

2. **Améliorer détection besoins critiques au planning**
   - **Responsable :** Scrum Master + Product Owner
   - **Deadline :** Planning Epic 1
   - **Description :** Ajouter spike stories, user interviews, validation avec utilisateurs
   - **Critères de succès :** Moins de stories post-planning, besoins critiques détectés en amont

3. **Améliorer gestion UX/UI - Spike UX et Wireframes Complets**
   - **Responsable :** Product Owner + Dev team
   - **Deadline :** Début Epic 1 (spike UX avant stories UI)
   - **Description :** 
     - **Spike UX en début de sprint** : Identifier toutes les zones UI à modifier/créer (génération, contexte, presets, graphe, etc.)
     - **Procédure BMAD complète** : Utiliser `create-excalidraw-wireframe` pour explorer TOUTES les zones UI (pas seulement le graphe)
     - **Wireframes avant implémentation** : Créer wireframes pour toutes les zones UI avant de commencer les stories
     - **Documentation UI centralisée** : Créer `docs/ui/` avec wireframes et décisions UX
   - **Critères de succès :** Wireframes complets pour toutes les zones UI avant implémentation, moins d'ajustements UI en fin de sprint

### Priorité MOYENNE

4. **Extraire helpers dès duplication détectée**
   - **Responsable :** Dev team
   - **Deadline :** En continu
   - **Description :** Être plus vigilant sur la duplication lors des reviews, extraire helpers immédiatement
   - **Critères de succès :** Moins de refactorings post-review pour duplication

5. **Créer helper utilitaire datetime**
   - **Responsable :** Dev team
   - **Deadline :** Avant Epic 1 Story 1.1
   - **Description :** Créer `utils/datetime_helpers.py` avec `safe_parse_datetime()`
   - **Critères de succès :** Tous les usages `datetime.fromisoformat()` utilisent le helper

### Priorité BASSE

6. **Documenter patterns E2E helpers**
   - **Responsable :** Dev team
   - **Deadline :** Après création helpers
   - **Description :** Documenter dans `docs/testing/e2e-helpers.md`
   - **Critères de succès :** Documentation complète des helpers E2E disponibles

---

## 🎯 Préparation Epic 1

### Dépendances Epic 0 → Epic 1

**Epic 1 dépend de :**
- ✅ Story 0.1 : Graph Editor stableID (base technique graphe)
- ✅ Story 0.2 : Progress Modal SSE (feedback génération)
- ✅ Story 0.3 : Multi-Provider LLM (génération dialogues)
- ✅ Story 0.4 : Presets système (réduction friction)
- ✅ Story 0.5 : Auto-save (robustesse)
- ✅ Story 0.6 : Validation cycles (validation structurelle)
- ✅ Story 0.7 : Cost governance (protection financière)
- ✅ Story 0.8 : Streaming cleanup (robustesse)
- ✅ Story 0.9 : Preset validation (robustesse presets)
- ✅ Story 0.5.5 : Génération next node (génération dialogues)
- ✅ Story 0.10 : Tests 4 résultats (format Unity)

**Toutes les dépendances sont complétées ✅**

### Préparation Technique Nécessaire

1. **Helper E2E Unity dialogues** (action item #1)
2. **Helper datetime** (action item #4)
3. **Documentation patterns E2E** (action item #5)

### Gaps Identifiés

- **Aucun gap technique majeur identifié**
- **Helper E2E Unity dialogues** : Amélioration souhaitable mais pas bloquant

---

## ✅ Engagement Équipe

### Commitments pour Epic 1

1. **Marc (Project Lead) :** Valider besoins critiques au planning Epic 1 + Faciliter spike UX en début de sprint
2. **Dev team :** Créer helpers E2E et datetime avant début Epic 1 + Participer à spike UX et création wireframes
3. **Scrum Master :** Faciliter détection besoins critiques au planning + Organiser spike UX en début de sprint
4. **QA Engineer :** Utiliser helpers E2E pour compléter tests skip
5. **Product Owner :** Identifier toutes les zones UI à modifier/créer dans spike UX + Valider wireframes avant implémentation

---

## 📝 Notes Finales

**Bob (Scrum Master) :** "Epic 0 est un succès. 12/12 stories complétées, base technique solide établie. Les patterns de réutilisation et les code reviews systématiques ont été des atouts majeurs. Les action items identifiés sont clairs et actionnables pour Epic 1."

**Marc (Project Lead) :** "Le sprint s'est bien passé malgré les distractions. Les stories 0.5.5 et 0.10 post-planning étaient critiques et ont été livrées. Je reprends le travail la semaine prochaine, donc le rythme ralentira."

**Charlie (Senior Dev) :** "La qualité du code est élevée grâce aux reviews systématiques. Les patterns établis (SSE streaming, multi-provider LLM, génération next node) seront réutilisables pour Epic 1."

**Dana (QA Engineer) :** "Les tests E2E API sont complets (backend + frontend + JSON conforme), mais les helpers E2E UI manquants limitent la couverture E2E UI. Les tests skip nécessitent un dialogue chargé dans l'éditeur. L'action item #1 est prioritaire pour compléter les tests UI."

**Marc (Project Lead) :** "Point important sur la gestion UX/UI : beaucoup d'ajustements en fin de sprint, et la procédure BMAD n'a exploré que le graphe. Avec beaucoup d'UI existante, beaucoup d'info et beaucoup à ajouter, il faut améliorer le processus pour les prochains sprints. L'action item #3 (spike UX + wireframes complets) est critique."

---

**Rétrospective complétée le :** 2026-01-21  
**Prochaine rétrospective :** Après Epic 1
