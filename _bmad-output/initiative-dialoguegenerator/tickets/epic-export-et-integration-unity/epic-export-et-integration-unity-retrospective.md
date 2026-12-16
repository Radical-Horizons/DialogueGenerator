---
epic: epic-export-et-integration-unity
date: '2026-06-20'
---

# Rétrospective — Export et intégration Unity

## epic-5-retro-2026-06-20.md (v6)

# Rétrospective Epic 5 : Export et intégration Unity

**Date :** 2026-06-20  
**Facilitateur :** Bob (Scrum Master)  
**Participants :** Véronique (Project Lead), Charlie (Senior Dev), Dana (QA), Alice (Product Owner), Amelia (Dev), Quinn (QA automation)  
**Epic :** 5 — 6/6 stories done (FR49–FR54)  
**Mode :** YOLO (document généré en une passe ; validation agent + tests automatisés + smoke UI)

---

## 1. Résumé exécutif

- **Livraison :** pipeline export Unity complet — export single depuis le graphe (validation bloquante + écriture serveur ADR-006), export batch bibliothèque, validation schéma unifiée (v1.2.0 + règles GDD), preview avant export, téléchargement JSON/ZIP, logs d'export structurés.
- **Valeur utilisateur :** promesse « zéro export pourri » opérationnelle côté produit — le gate schéma bloque avant écriture ; traçabilité via logs ; parcours batch pour la bibliothèque.
- **Epic suivant :** Epic 6 (Templates et réutilisabilité) — dépend des flux génération (Epic 1) et contexte GDD (Epic 3) ; les templates produiront des dialogues qui devront passer le même validateur export.

---

## 2. Validation utilisateur (Step 1.5 — exécutée par l'agent)

| Canal | Résultat |
|-------|----------|
| pytest Epic 5 (60 tests ciblés) | **60/60 pass** |
| Vitest Epic 5 (5 fichiers) | **39/39 pass** |
| API live | Health OK · preview-export · validate-schema · GET /exports/logs |
| UI live (`/unity-dialogues`, `/graph-editor/...`) | Liste · batch preview · batch export (échec attendu) · menu Actions export · modal preview + 24 erreurs schéma |

**Constat produit :** le **flux export fonctionne** ; les dialogues réels du dépôt (`Dialogue_Unity.json`, fixture e2e mobile, etc.) **échouent la validation schéma** (choix vides, `influenceDelta`/`respectDelta` null, `condition: ""`). Dette **contenu / sérialisation**, pas régression du pipeline Epic 5.

---

## 3. Métriques de livraison

| Indicateur | Valeur |
|------------|--------|
| Stories complétées | 6/6 (100 %) |
| FR couverts | FR49–FR54 |
| NFR visés | NFR-I1 (100 % valid avant export), NFR-P3 (< 200 ms export unitaire — partiellement testé) |
| Revues code adversariales | 5.1, 5.2, 5.4, 5.5, 5.6 (correctifs HIGH appliqués) |
| Blockers documentés en stories | Bug `seq` skip écriture (5.1) · `filenameStrategy` non câblé (5.4) · logs manquants sur échec disque (5.6) |

---

## 4. Ce qui a bien marché

- **Engagements Epic 4 tenus :** traçage export → validateur (`unity_export_validation_service`) ; messages FR alignés ; batch réutilise le même verdict que `validate-schema` et `write_unity_dialogue_to_file`.
- **Extraction de hooks dédiés :** `useUnityExport`, `useUnityExportDownload`, `useBatchUnityExport`, `buildGraphApiPayload`, `graphApiErrors` — évite d'alourdir `GraphEditorHeader` malgré sa taille (~1 600 L).
- **Pattern bibliothèque vs graphe :** batch lit documents persistés ; graphe passe par validate → `save-and-write` — décision SM 5.2 claire et respectée.
- **Revues code efficaces :** bugs silencieux (toast succès sans écriture, option UI sans effet, logs absents sur OSError) attrapés avant merge.
- **Réutilisation Epic 4 :** `SchemaValidationPanel`, `handleSchemaErrorClick`, split routers graphe — pas de god-file réintroduit.
- **Logs export :** `ExportLogService` + router `exports.py` + UI `ExportLogsPanel` miroir `GenerationLogsPanel` — cohérence UX.

---

## 5. Défis et apprentissages (synthèse stories)

### Patterns récurrents

| Thème | Occurrences | Détail |
|-------|-------------|--------|
| Handlers ≤ 30 L vs croissance `dialogues.py` | 5.1–5.6 | Logique bien déléguée aux services, mais `dialogues.py` ~832 L — risque de re-monolithisation |
| Fichiers frontend « chauds » | 5.1–5.6 | Consigne répétée : **ne pas** toucher `GraphEditorHeader` pour batch/logs — respectée |
| Validateur unique | 5.1, 5.3 | Unification `validate_unity_json` + GDD flags — évite divergence preview/export/batch |
| Code review HIGH | 5.1, 5.4, 5.6 | seq, filenameStrategy, journalisation échecs |

### Complexité technique

- **Sérialisation graphe → Unity :** champs optionnels exportés comme `null` ou chaînes vides (`condition`, deltas FR94) alors que le schéma JSON les rejette — friction sur **données legacy** et fixtures e2e.
- **Preview vs export :** 5.5/5.6 ont clarifié : preview sans log ; export depuis modal = export réel loggé.
- **ZIP batch :** stdlib Python côté serveur (pas JSZip) — bon choix KISS 5.4.

### Breakthrough

- **Story 5.3** : `unity_export_validation_service` comme point d'entrée unique — base durable pour Epic 6+ et tout nouveau chemin d'export.

---

## 6. Suivi rétrospective Epic 4

| Engagement Epic 4 (2026-04-10) | Statut | Preuve Epic 5 |
|--------------------------------|--------|---------------|
| E1 — Tracer chemin export UI → API → validateur | ✅ Complété | 5.1–5.3 : validate → write ; matrice implémentée |
| E2 — Aligner messages validation / export | ✅ Complété | Messages FR unifiés via service validation + `graphApiErrors` |
| E3 — Backlog helper E2E datetime | ❌ Non adressé | Toujours hors périmètre Epic 5 |
| E4 — Revue taille `graph_*.py` | ⏳ Partiel | Split 4.14 maintenu ; **`dialogues.py`** à surveiller à la place |

---

## 7. Aperçu Epic 6 (préparation)

**Titre :** Templates et réutilisabilité (FR55–63)

**Dépendances sur Epic 5 :**

- Templates généreront des dialogues devant passer le **même validateur export** avant livraison Unity.
- Preview export (5.5) utile pour inspecter output template avant batch.
- Logs export (5.6) pour tracer exports post-génération template.

**Préparation critique :**

1. **Normalisation sérialisation export** — omettre ou normaliser `influenceDelta`/`respectDelta` null, choix vides `__idx_*`, conditions vides — sinon templates amplifient le taux d'échec validation.
2. **Story ou spike migration** dialogues legacy `Assets/Dialogue/*.json` vers schéma v1.2.0 (hors Epic 6 fonctionnel mais bloque l'usage réel).
3. **Ne pas étendre `dialogues.py`** — nouveaux endpoints templates dans router dédié (pattern `exports.py`).
4. **Réutiliser** `ExportPreviewModal` / validation document pour QA templates.

**Risque significatif :** Epic 6 sans (1) laisse l'utilisateur croire que « l'export est cassé » alors que le gate fonctionne sur du contenu non conforme.

---

## 8. Découverte significative

**Oui — mise à jour plan recommandée (non bloquante pour démarrer Epic 6, bloquante pour promesse « 0 % invalid exports » en prod).**

| Découverte | Impact |
|------------|--------|
| Dialogues persistés legacy non conformes schéma v1.2.0 | Export batch et single **bloquent correctement** — UX « tout échoue » sur bibliothèque réelle |
| Sérialiseur émet `null`/"" rejetés par JSON Schema | Faux négatifs sur dialogues **édités dans le graphe** (fixture e2e mobile : 24 erreurs) |
| NFR-P3 non mesuré en CI | Risque perf non détectée sur gros dialogues |

**Recommandation :** ajouter une story **5.x ou 4.x follow-up** « normalisation export + migration legacy » **avant** ou **en parallèle** des premières stories Epic 6.

---

## 9. Action items (SMART)

### Process / qualité

| # | Action | Owner | Succès |
|---|--------|-------|--------|
| A1 | Ajouter test NFR-P3 latence export < 200 ms (fixture < 100 nœuds) | Amelia / Dev | Test pytest vert en CI |
| A2 | Créer item tracking helper E2E datetime (report Epic 4 E3) | Bob (SM) | Story ou ticket nommé |
| A3 | Revue taille `api/routers/dialogues.py` — extraire handlers restants si > 900 L | Charlie | Aucun handler > 30 L ; module ≤ guideline |

### Technique / dette

| # | Action | Owner | Succès |
|---|--------|-------|--------|
| T1 | **Normaliser sérialisation export** (null deltas, choix vides, conditions) | Amelia | Fixture e2e mobile passe validation ; pytest régression |
| T2 | **Script ou story migration** JSON legacy `Assets/Dialogue/` | Charlie + PO | ≥ 1 dialogue prod exportable end-to-end |
| T3 | Couvrir pytest `choiceEffects`, `nodeType`, exclusion `testNode` (review 5.1 LOW) | Quinn | 3 tests ajoutés verts |
| T4 | Documenter matrice « preview / export / batch / log » pour nouveaux devs | Paige (tech writer) | Section dans `docs/guides/` ou README_API |

### Epic 6 prep

| # | Action | Owner | Succès |
|---|--------|-------|--------|
| P1 | Spike template → export → validate (1 template fictif) | Amelia | Parcours documenté sans nouveau validateur |
| P2 | Epic 6 story 6.1 : garde-fou « réutiliser pipeline export Epic 5 » dans Dev Notes | Bob (SM) | Checklist create-story |

**Accords d'équipe**

- Tout nouveau chemin d'export appelle **`unity_export_validation_service`** — pas de second validateur.
- UI export/logs reste dans **bibliothèque + hooks**, pas dans `GraphEditorHeader`.
- Preview **ne logue pas** ; export réel **logue toujours** (succès ou échec).

---

## 10. Readiness Epic 5

| Dimension | Statut | Notes |
|-----------|--------|-------|
| Stories sprint-status | ✅ 6/6 `done` | |
| Tests automatisés | ✅ | 60 pytest + 39 Vitest Epic 5 ; smoke UI agent |
| Pipeline export (code) | ✅ | Validation bloquante, batch partiel, logs, download |
| Données production réelles | ⚠️ | Bibliothèque locale majoritairement **non exportable** (schéma) |
| NFR-P3 CI | ⚠️ | Non mesuré (action A1) |
| Acceptation métier | ✅ (agent) | Flux conformes aux AC ; dette contenu documentée |

**Verdict :** Epic 5 **complet fonctionnellement** (stories + AC). Readiness **production contenu** conditionnée à T1/T2.

---

## 11. Enseignements clés

1. **Un validateur, plusieurs portes** — centraliser tôt évite les bugs « preview OK / export KO ».
2. **Code review sur flux silencieux** — `seq`, filenameStrategy, logs OSError : des succès UI mensongers.
3. **Le gate expose la dette contenu** — Epic 5 révèle que les JSON sur disque ne sont pas prêts Unity ; c'est une victoire du gate, pas un échec de l'epic.
4. **Hooks > header** — la discipline « ne pas toucher GraphEditorHeader » a permis de livrer 6 stories sans refactor massif.

---

## 12. Version livrée

| Champ | Valeur |
|-------|--------|
| Semver | **1.7.0** (7ᵉ merge PR epic chronologique — numéro epic 5 ≠ 1.5) |
| Tag git | `v1.7.0` → commit `2c5a1ed8` (PR #46) |
| Prod courante | **1.7.1** (`v1.7.1` → `2dcf3a24`) — patches main post-merge |
| Référence | `.cursor/rules/app_versioning.mdc` · `docs/releases/semver-and-tags.md` |

---

## 13. Prochaines étapes

1. Exécuter **T1** (normalisation sérialisation) en priorité PO — débloque usage réel bibliothèque.
2. Mettre à jour `sprint-status` : `epic-5-retrospective` → `done`.
3. Démarrer **Epic 6** story 6.1 avec garde-fous export (P1/P2).
4. Revoir action items A1–T4 en standup jusqu'à clôture.

---

## 14. Métadonnées workflow

- **Workflow :** `_bmad/bmm/workflows/4-implementation/retrospective/workflow.yaml`
- **Entrées :** stories 5-1…5-6, `epic-05.md`, `epic-4-retro-2026-04-10.md`, `epic-06.md`, `sprint-status.yaml`, preuves test agent 2026-06-20
- **Checkpoint 1.5 :** délégué à l'agent sur instruction Véronique (« teste toi-même »)
- **Aucune estimation temporelle** dans ce document (règle workflow)

---

**Clé sprint-status :** `epic-5-retrospective` → `done`
