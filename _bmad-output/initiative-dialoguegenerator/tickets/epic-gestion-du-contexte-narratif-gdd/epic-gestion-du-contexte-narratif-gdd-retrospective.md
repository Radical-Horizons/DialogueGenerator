---
epic: epic-gestion-du-contexte-narratif-gdd
date: '2026-03-28'
---

# Rétrospective — Gestion du contexte narratif (GDD)

## epic-3-retro-2026-03-28.md (v6)

# Rétrospective Epic 3 : Gestion du contexte narratif (GDD)

**Date :** 2026-03-28  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Marc (Project Lead), Charlie (Senior Dev), Dana (QA), Alice (Product Owner), Elena (Junior Dev), Quinn (QA automation)  
**Epic :** 3 — 11/11 stories done (FR11–FR21)

---

## 1. Résumé exécutif

- **Livraison :** 11/11 stories terminées. Parcours complet : exploration des entités GDD, sélection manuelle, suggestions et règles, mesure de pertinence et transparence d’usage, synchronisation Notion incrémentale, **mise à jour GDD sans mutation automatique des dialogues** (FR19), budget tokens et optimisation de contexte.
- **Compléments après clôture fonctionnelle (sync Notion) :** **historique des synchronisations** (visibilité sur les exécutions passées) et **mode pause / reprise** des sync automatiques — meilleure maîtrise opérationnelle (dépannage, fenêtres de maintenance, réduction de bruit) sans remettre en cause le pipeline incrémental existant.
- **Périmètre produit :** Cohérence narrative renforcée — le lore est injectable, traçable, synchronisable, et les documents utilisateur restent la source de vérité face aux changements de GDD.
- **Epic suivant :** Epic 4 (validation et assurance qualité), avec dépendance explicite sur le contexte / GDD pour les contrôles lore (FR38–FR39, FR44–FR45).

---

## 2. Ce qui a bien marché

- **Garde-fous d’architecture récurrents dans les stories :** `services/` + `api/container.py` + `ConfigurationService`, pas de secrets en réponses ou logs, réutilisation de `ContextBuilder`, endpoints `/api/v1/context/*` étendus plutôt que dupliqués (ex. estimation tokens sur l’existant).
- **Intégration Notion → GDD local :** sync incrémentale (timestamps), manifeste, écriture atomique, retry avec backoff — aligné avec la contrainte « pas de corruption si échec ».
- **Opérabilité sync (ajout récent) :** historique des sync pour audit léger et debug utilisateur ; pause / reprise pour couper temporairement la planification sans désactiver toute la config — complète la story 3.8 côté « confiance et contrôle ».
- **FR19 traité comme sujet transversal :** isolation des dialogues persistés, détection d’obsolescence du contexte au-delà du seul hash de sélection, UI non bloquante, historique / diff composé avec le pipeline snapshot existant plutôt qu’une deuxième vérité.
- **Budget tokens (3.10) et optimisation (3.11) :** alignement estimation ↔ build, debounce côté UI, CTA honnête vers l’optimisation avant livraison de FR21.
- **Checklist « vérification de l’existant » dans `epic-03.md` :** renforce la continuité avec l’engagement « vision globale » de la rétro Epic 2.

---

## 3. Défis et apprentissages (synthèse des fiches stories)

**Complexité systémique**

- **Contexte + documents + sync :** les stories 3.8 et 3.9 imposent de raisonner bout en bout (fichiers GDD, manifeste, API documents, store front) — les notes de dev insistent sur l’absence de régénération implicite et sur des points de contrôle testables.
- **Empreintes et fraîcheur :** passage d’un hash de sélection à une traçabilité de contenu / manifeste pour la staleness — sujet facile à sous-estimer en planning.

**Cohérence UX / produit**

- **3.10 / 3.11 :** communication claire quand une capacité est « préparée » mais pas encore livrée (CTA désactivé + message) évite la dette d’attentes.

**Qualité et tests**

- Répétition du **quality bar** : pas d’entités GDD réelles en CI, fixtures minimales, pytest + Vitest selon les zones touchées.

**Patterns récurrents (2+ stories)**

- Réutiliser **tiktoken / ContextBuilder / estimate-tokens** plutôt que de nouveaux services parallèles.
- **Windows-first, UTF-8, `ensure_ascii=False`** où JSON sort vers Unity/GDD.

---

## 4. Suivi rétro Epic 2

| Engagement Epic 2 | Statut | Commentaire |
|-------------------|--------|-------------|
| Vision globale — points d’usage contexte (génération, coût, logs) couverts ou documentés | ✅ Majoritairement adressé | Epic 3 couvre le pipeline contexte de bout en bout ; les stories référencent génération, estimation, logs là où pertinent. |
| Pas de régression graphe avant stories touchant l’éditeur | ✅ | Livraison centrée contexte/API ; pas de signal dans les stories d’une régression graphe majeure. À maintenir pour toute story Epic 4+ qui touche le store graphe. |
| Helper E2E / datetime (report Epic 0) | ⏳ Backlog | Inchangé ; toujours candidat hors epic fonctionnel. |

---

## 5. Aperçu Epic 4 (préparation)

- **Titre :** Validation et assurance qualité (FR36–FR48).
- **Dépendance Epic 3 :** validation lore et context dropping s’appuient sur l’accès GDD et la compréhension du contexte injecté — les fondations livrées en Epic 3 sont des prérequis logiques.
- **Risques / préparation :** s’appuyer sur `ContextBuilder` et les métadonnées de contexte déjà exposées ; éviter de dupliquer la détection « pertinence / usage » entre Epic 3 et Epic 4 — préférer réutiliser ou factoriser si les équipes voient du chevauchement (FR16/FR17 vs FR44).
- **Story 4.1** est déjà `ready-for-dev` dans `sprint-status.yaml` : le passage Epic 3 → 4 est amorcé côté tracking.

---

## 6. Discussion facilitée (extraits — format équipe)

**Bob (Scrum Master) :** « On a livré tout le périmètre FR11–FR21. Le plus délicat, c’est le couple sync Notion + “ne pas toucher aux dialogues existants” — merci d’avoir cadré ça dans les dev notes. »

**Alice (Product Owner) :** « Côté valeur, un utilisateur peut faire évoluer le lore sans perdre son graphe ; c’est exactement le message qu’on voulait pour la confiance au produit. »

**Charlie (Senior Dev) :** « Le point technique clé, c’est une seule source de vérité pour les documents et des empreintes cohérentes entre estimation et build. »

**Dana (QA) :** « Beaucoup de surface API + front ; la consigne “pas de données GDD réelles en tests” nous a évité des tests fragiles. »

**Marc (Project Lead) :** « On a aussi ajouté un historique des sync et un mode pause/reprise : ça rend la sync Notion beaucoup plus gérable en prod et en debug, sans changer le cœur du pipeline. »

---

## 7. Action items (SMART — sans estimation temporelle chiffrée)

| # | Action | Responsable | Critère de succès |
|---|--------|-------------|-------------------|
| A1 | Cartographier les points de contact entre **usage contexte** (Epic 3) et **validateurs lore / context dropping** (Epic 4) avant d’implémenter FR44+ | Architecte / Dev lead | Petit doc ou section epic-04 + liste modules à réutiliser ; pas de double logique contradictoire. |
| A2 | Maintenir la règle **non-régression graphe** pour toute story Epic 4 touchant `graphStore` / React Flow | Dev + QA | `graphStore.controlledMode` (et E2E graphe si touchés) verts avant merge. |
| A3 | Traiter le **helper E2E datetime** comme item technique backlog explicite ou story dédiée | SM + Marc | Entrée de backlog nommée ; plus « fantôme » de la rétro Epic 2. |
| A4 | Revue **sprint-status** Epic 4 : ordre des stories vs dépendances (4.1 prêt, suite en backlog) | SM | Cohérence backlog / prêts au dev documentée. |

**Dette / suivi technique (à prioriser avec le PO)**

- Surveiller la **charge** des appels `estimate-tokens` / build contexte sur grosses sélections (debounce déjà mentionné en 3.10 ; garder un œil sur les perfs en Epic 4 si validation appelle souvent le contexte).

---

## 8. Découverte significative ?

**Pas de remise en cause majeure du plan Epic 4** identifiée à partir des livrables Epic 3 : les écarts notables sont plutôt des **raffinements d’implémentation** (fichiers + manifeste vs schémas parfois « base de données » dans l’épic texte initial) déjà résolus par le code livré.

**Recommandation légère :** lors de la rédaction des stories Epic 4, **réaligner le texte des AC** sur les patterns réels (API + services fichier) pour éviter de recréer des exigences obsolètes (ex. tables SQL pour usage contexte si le produit reste file-based).

---

## 9. Readiness Epic 3

| Dimension | Évaluation |
|-----------|------------|
| Stories | 11/11 done |
| Tests | Exigences documentées par story (pytest / Vitest) ; exécution CI à confirmer côté équipe avant release si non déjà gate |
| Déploiement / prod | À confirmer par Marc (environnement, données GDD, secrets Notion) |
| Acceptation métier | À confirmer par Marc / stakeholders sur le flux sync + indicateurs stale |

---

## 10. Prochaines étapes

1. **Exécuter** les action items A1–A4 au rythme de l’équipe (priorisation PO).
2. **Poursuivre Epic 4** à partir de 4.1 sans attendre de refonte Epic 3.
3. **Revoir** les engagements en standup jusqu’à clôture des items ouverts.

---

## 11. Métadonnées workflow

- **Document généré par :** workflow BMAD `retrospective` (`_bmad/bmm/workflows/4-implementation/retrospective/workflow.yaml`).
- **Entrées principales :** `sprint-status.yaml`, stories `3-1` … `3-11`, `epic-03.md`, `epic-04.md`, `epic-2-retro-2026-03-13.md`, `project-context.md`.
- **Instruction critique respectée :** aucune estimation en heures/jours/semaines dans ce document.

---

**Rétrospective documentée le :** 2026-03-28  
**Addendum (validation Marc) :** historique des sync + pause/reprise des sync — intégré au présent document après revue `[c]`.  
**Clé sprint-status mise à jour :** `epic-3-retrospective` → `done`
