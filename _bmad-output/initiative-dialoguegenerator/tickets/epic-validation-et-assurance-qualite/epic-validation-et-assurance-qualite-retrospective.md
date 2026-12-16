---
epic: epic-validation-et-assurance-qualite
date: '2026-04-10'
---

# Rétrospective — Validation et assurance qualité

## epic-4-retro-2026-04-10.md (v6)

# Rétrospective Epic 4 : Validation et assurance qualité

**Date :** 2026-04-10  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead), Charlie (Senior Dev), Dana (QA), Alice (Product Owner), Elena (Junior Dev)  
**Epic :** 4 — 14/14 stories done (FR36–FR48 + story technique 4.14)

---

## 1. Résumé exécutif

- **Livraison :** périmètre fonctionnel complet pour la validation avant export : structure des nœuds, contenu vide, lore explicite / signaux humains pour incohérences, orphelins, cycles, juge LLM, détection d’« AI slop », context dropping configurable, simulation de flux (dead ends), rapport de couverture de simulation, **conformité schéma Unity 100 %** (FR48), puis **refactor des routeurs graphe** (4.14) pour sortir d’un god-file et sécuriser la maintenabilité.
- **Valeur utilisateur :** filet de qualité multi-couches sur le graphe — du statique au comportemental (simulation) jusqu’à la conformité du JSON Unity, sans obliger l’utilisateur à tout relire à la main.
- **Epic suivant :** Epic 5 (export Unity) — dépend explicitement d’Epic 4 (validation pré-export, notamment schéma).

---

## 2. Ce qui a bien marché

- **Réutilisation des briques existantes :** plusieurs stories s’appuient sur `GraphValidationService`, `GraphConversionService`, `validate_unity_json` / `unity_schema_validator`, plutôt que de dupliquer la logique (ex. 4.13).
- **Patterns UI réutilisables :** reproduction du couple bouton + panneau (ex. simulation de flux → validation schéma) limine la dette UX et accélère les stories tardives de l’épique.
- **Garde-fous d’architecture récurrents :** handlers minces dans les routers, logique dans `services/`, injection via `Depends` / container, pas de singleton résiduel pour les règles context dropping après vérification (4.14).
- **Story 4.14 au bon moment :** une fois les endpoints de validation / qualité stabilisés, le découpage `graph_io`, `graph_cost`, `graph_validation`, `graph_quality`, `graph_flow`, `graph_node_history`, etc. évite d’empiler encore sur un fichier monolithique.
- **Barre qualité tests :** pytest ciblé sur les endpoints + Vitest sur les panneaux critiques ; consigne « pas de données GDD réelles en CI » respectée dans les fiches.

---

## 3. Défis et apprentissages (synthèse des fiches stories)

**Surface API / graphe**

- L’épique a **concentré beaucoup de surface** sur le namespace graphe : chaque nouvelle capacité touchait routers, schémas Pydantic, store / toolbar — d’où l’intérêt du refactor 4.14.

**Complexité produit (validation « intelligente »)**

- **LLM judge, slop, context dropping :** sujets sensibles au bruit, au coût et aux faux positifs ; les stories insistent sur des paramètres configurables et des chemins de review humaine (FR39) là où c’est pertinent.

**Cohérence Unity v1.1.0**

- **choiceId**, document vs liste legacy, `ensure_ascii=False` : les dev notes de 4.13 rappellent de ne pas casser le format — critique pour la transition vers Epic 5.

**Patterns récurrents (plusieurs stories)**

- « Copier le pattern FlowSimulation » côté front ; « handler ≤ ~30 lignes + délégation service » côté back.
- Vigilance sur **fichiers déjà très longs** (`GraphEditorHeader`, ancien `graph.py`) : changements minimaux ciblés jusqu’au split.

---

## 4. Suivi rétro Epic 3


| Engagement Epic 3 (rétro 2026-03-28)                                                          | Statut                | Commentaire                                                                                                                     |
| --------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| A1 — Cartographier contacts contexte (Epic 3) vs validateurs lore / context dropping (Epic 4) | ✅ Adressé en pratique | Stories 4.3–4.5, 4.9–4.10 s’appuient sur le pipeline GDD / contexte sans recréer une deuxième vérité documentaire.              |
| A2 — Non-régression graphe pour stories touchant le store / React Flow                        | ✅ À maintenir         | Epic 4 a ajouté panneaux et outils sans signal de régression majeure dans les fiches ; la règle reste obligatoire pour Epic 5+. |
| A3 — Helper E2E datetime (backlog explicite)                                                  | ⏳ Inchangé            | Toujours candidat hors périmètre fonctionnel Epic 4.                                                                            |
| A4 — Revue sprint-status Epic 4 (ordre / dépendances)                                         | ✅                     | Les stories 4-1 … 4-14 sont suivies et terminées dans `sprint-status.yaml`.                                                     |


---

## 5. Aperçu Epic 5 (préparation)

- **Titre :** Export et intégration Unity (FR49–FR54).
- **Dépendances sur Epic 4 :** export avec validation schéma préalable (référence explicite à 4.13 dans epic-05) ; les validations structurelles et de flux réduisent le risque d’export invalide.
- **Risques / préparation :** vérifier que les **chemins d’export** (client + API) invoquent bien les validateurs là où le produit promet un gate ; aligner les messages d’échec export avec ceux déjà présents dans l’éditeur (cohérence utilisateur).
- **Dette résiduelle :** `graph_node_history` légèrement au-dessus du seuil guideline — acceptable documenté ; surveiller si de nouveaux handlers doivent être factorisés vers `graph_router_helpers.py`.

---

## 6. Discussion facilitée (extraits — format équipe)

**Bob (Scrum Master) :** « On a fermé 14 stories, dont une grosse dette technique. C’est un epic dense côté API. »

**Alice (Product Owner) :** « La valeur, c’est qu’un auteur peut voir structure, lore, qualité perçue et schéma Unity avant de livrer — ça supporte directement la promesse “zéro export pourri”. »

**Charlie (Senior Dev) :** « Le split des routers était nécessaire. On ne pouvait pas continuer à merger dans un seul fichier sans payer en review et en conflits. »

**Dana (QA) :** « Beaucoup de comportements testables au niveau endpoint + composants isolés — ça nous a évité de dépendre de graphes géants en CI. »

**Marc (Project Lead) :** « On valide l’épique 4 comme complet fonctionnellement ; la suite logique est l’export Unity avec les mêmes garde-fous. »

---

## 7. Action items (SMART — sans estimation temporelle chiffrée)


| #   | Action                                                                                                           | Responsable          | Critère de succès                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| E1  | **Tracer le chemin export** (UI → API) et confirmer où la validation schéma / structure est appelée ou manquante | Dev lead + PO        | Matrice courte : étape utilisateur → endpoint → validateur ; trous documentés ou comblés. |
| E2  | **Aligner les messages** bloquants / informatifs entre validation dans l’éditeur et export Epic 5                | Dev + UX léger       | Même vocabulaire (ex. choiceId, schéma Unity) pour erreurs équivalentes.                  |
| E3  | **Formaliser le backlog** pour le helper E2E datetime (rétro Epic 2 / 3) si toujours d’actualité                 | SM + Marc            | Item nommé dans le tracking ou story créée.                                               |
| E4  | Après premières stories Epic 5, **revue de taille** des modules `api/routers/graph_*.py`                         | Architecte / Charlie | Aucun fichier ne repart en croissance incontrôlée ; extraction si > guideline.            |


**Accords d’équipe**

- Conserver les **handlers minces** et la **réutilisation** des validateurs Unity existants.
- Toute nouvelle règle de validation « LLM » reste **configurable** et **traçable** pour la QA.

---

## 8. Découverte significative ?

**Pas de remise en cause majeure du plan Epic 5** à partir des livrables Epic 4 : les apprentissages renforcent surtout la **cohérence export ↔ validation** et la **maintenabilité des routers**.

**Recommandation :** lors de l’implémentation de 5.1–5.3, traiter **l’export batch** avec les mêmes principes de non-duplication de validation que pour le graphe unitaire.

---

## 9. Readiness Epic 4


| Dimension          | Évaluation                                                                          |
| ------------------ | ----------------------------------------------------------------------------------- |
| Stories            | 14/14 marquées `done` dans `sprint-status.yaml`                                     |
| Statut epic        | À passer `done` en même temps que la rétro (toutes les stories terminées)           |
| Tests              | Exigences par story (pytest / Vitest) ; exécution gate merge selon processus équipe |
| Déploiement / prod | À confirmer par Marc (environnement, données GDD)                                   |
| Acceptation métier | À confirmer sur le parcours validation complet dans l’éditeur                       |


---

## 10. Prochaines étapes

1. **Exécuter** E1–E4 selon priorisation PO.
2. **Démarrer Epic 5** (5.1 en tête logique) en réutilisant les validateurs et messages Epic 4.
3. **Revoir** les action items en standup jusqu’à clôture.

---

## 11. Métadonnées workflow

- **Document généré par :** workflow BMAD `retrospective` (`_bmad/bmm/workflows/4-implementation/retrospective/workflow.yaml`).
- **Mode d’exécution :** YOLO (simulation expert) — document produit en une passe ; validation humaine recommandée sur les action items et la readiness.
- **Entrées principales :** `sprint-status.yaml`, stories `4-1` … `4-14`, `epic-04.md`, `epic-05.md`, `epic-3-retro-2026-03-28.md`, `project-context.md`.
- **Instruction critique respectée :** aucune estimation en heures/jours/semaines dans ce document.

---

**Clé sprint-status à mettre à jour :** `epic-4-retrospective` → `done` ; `epic-4` → `done` (transition manuelle conforme aux définitions du fichier).
