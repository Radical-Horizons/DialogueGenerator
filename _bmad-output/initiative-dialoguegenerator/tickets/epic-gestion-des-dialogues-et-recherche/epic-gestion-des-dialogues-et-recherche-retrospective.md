---
epic: epic-gestion-des-dialogues-et-recherche
date: '2026-08-04'
---

# Rétrospective — Gestion des dialogues et recherche

## epic-8-retro-2026-08-04.md (v6)

# Rétrospective Epic 8 : Gestion des dialogues et recherche

**Date :** 2026-08-04  
**Facilitateur :** Amelia (Developer)  
**Project Lead :** Véronique  
**Branche :** `dev_epic_8`  
**Epic :** 8 — FR80–88 (listing, recherche, filtres, tri, collections, FTS, métadonnées, batch validate/generate)

---

## Version livrée

| Champ | Valeur |
|-------|--------|
| Semver cible | À trancher au merge (mineure attendue si 1 PR epic → +1 mineure) |
| Baseline précédente | `v1.8.4` (carte release / état `main` avant epic) |
| Cartographie | `.claude/skills/prod-release/references/epic-pr-map.md` |
| Tip branche | `f5d02edda` (sprint-status epic done) |

Semver / tag : **après** merge `main` + gate CI T3 + deploy OK — pas anticipé ici.

---

## Résumé exécutif

### Métriques de livraison

| Indicateur | Valeur |
|------------|--------|
| Stories complétées | **9/9** (8.1–8.9) |
| Commits epic (branche) | **12** (9 feat + 2 fix + 1 chore status) |
| Empreinte approx. | ~109 fichiers, +12,7k / −166 lignes (vs parent 8.1) |
| Statut sprint | Stories + `epic-8` → `done` ; rétro clôturée |
| FR couverts | FR80–88 (périmètre **renegocié** via specs figées) |
| Audit Always final | Conforme (specs figées) ; pas d’écart bloquant ouvert |

### Qualité et technique

| Indicateur | Valeur |
|------------|--------|
| Patterns structurants | Enrichissement `UnityDialogueList` / `useDialogueListData` ; SQLite mig. 006–007 ; FTS5 ; jobs batch + stores Zustand app-level ; réemploi Epic 1/4 |
| Sécurité | Owner jobs guest via `sid` ; coût batch × N (`X-Batch-Parent-Count`) |
| Dette ouverte | Voir `deferred-work.md` (accents, FTS shadow rebuild, perf coûts listing, RTL collections, statut éditorial…) |
| Preuve | Pytest + Vitest ciblés par story ; conformité Always re-vérifiée en fin de branche |

### Résultats business

- Bibliothèque navigable : pagination, recherche (nom / speaker / réplique), filtres date+auteur, tri taille persisté, collections N-N, métadonnées coût/nœuds.
- Recherche à l’échelle : index FTS5 + hooks write/delete + reindex admin.
- Lots : validation multi-dialogues (rapport CSV/JSON, toast hors page) ; génération multi-parents (liaisons `connectNodes`, progress `i/N — j/k`).

---

## Livré story par story

| Story | FR | Livrable clé | Commit tip |
|-------|-----|--------------|------------|
| 8.1 | FR80 | Listing paginé + `node_count` / `created_at` | `3ab4c5041` |
| 8.2 | FR81 | Recherche client speakers + `search_text` (puis FTS en 8.6) | `6b51653f5` |
| 8.3 | FR82 | Filtres période + auteur (ET), owners post-RBAC | `a3a4ba3a5` |
| 8.4 | FR83 | Tri taille + `dialogueGenerator.dialogueListSort` | `fb9168ca9` |
| 8.5 | FR84 | Collections SQLite + sidebar / badges | `7ff39d341` |
| 8.6 | FR85 | FTS5, search API, admin reindex/stats | `384afaa17` |
| 8.7 | FR86 | Metadata API + panneau + tooltip liste | `09afad074` |
| 8.8 | FR87 | Batch validate sync&lt;20 / job≥20 + rapport | `923d83a89` |
| 8.9 | FR88 | Batch generate sync&lt;10 / job≥10 + retry | `57fabccec` |
| Fix | — | IDOR guest jobs + cost × N | `b212cb7d7` |
| Fix | — | Toast 8.8 hors page, progress j/k, focus nœud | `fb9544c48` |

---

## Ce qui s’est bien passé

1. **Specs figées comme contrat** — Always / Ask First / Never ont permis de renegocier le PRD (lieu/thème, filtres serveur, statut éditorial) sans dériver le MVP.
2. **Extension plutôt que duplication** — surface unique `useDialogueListData` + listing Unity ; services métier dédiés (collections, index, metadata, batch) branchés au container.
3. **Réemploi Epic 1 / 4** — validation batch = graphe + schéma + lore existants ; génération batch = orchestrateur + `connectNodes` côté front (règle produit respectée).
4. **Seuils sync / job** — pattern clair 20 (validate) / 10 (generate) ; polling app-level (miroir génération → validation) pour toast de fin hors page.
5. **Revue Always en fin de branche** — écarts détectés (toast 8.8, progress j/k, focus deep-link, sprint-status) corrigés avant clôture, pas laissés en « review » flou.
6. **Sécurité batch** — jobs isolés par owner (guest `sid`) ; estimation coût multipliée par le nombre de parents.

---

## Défis et zones de croissance

1. **Drift PRD vs specs** — `epic-08.md` / `epic-8-context` parlent encore pagination+filtres+tri **serveur**, lieu/thème, SSE obligatoire. Le livré suit les specs figées (client + FTS quand `q`, polling). Risque de confusion pour une future revue PRD-only.
2. **Jobs async vs cycle de vie UI** — premier passage 8.8 : polling dans le hook de la liste → toast perdu à la navigation. Pattern store app-level à généraliser dès le premier job UI.
3. **Deep-link multi-éditeurs** — focus branché d’abord pour le graphe (`useDialogueLoader`) alors que le CTA bibliothèque ouvre l’éditeur Unity linéaire. Toujours vérifier le **chemin réel** d’ouverture.
4. **Process sprint-status** — plusieurs stories restées en `review` après implémentation `done` dans les specs ; alignement tardif.
5. **Perf listing / coûts** — `get_all_dialogues_costs` encore global (deferred) : OK MVP, frein potentiel à 1000+ dialogues.
6. **FTS rebuild** — pas de shadow/swap ni reset `running` stale au boot (deferred) : acceptable mono-processus, fragile en crash mid-rebuild.

---

## Décisions produit (rétro)

| Sujet | Décision |
|-------|----------|
| Lieu / thème dans la recherche | **Hors MVP** — absents du JSON Unity (Never 8.2 / 8.6) |
| Filtre statut éditorial | **Hors MVP** — pas de source persistée (différé 8.3 / 8.7) |
| Filtres date/auteur / tri taille | **Client-side** sur corpus listé ; FTS serveur seulement si `q` non vide |
| Jobs longs | **Polling** (pas SSE obligatoire) + toast via store app-level |
| Preuve « done » | Conformité **specs figées Always** + tests ciblés ; validation UI par lots / fin d’epic (héritage Epic 7) |
| Connexions génération batch | **Toujours** `connectNodes` front — jamais délégué à l’API |

---

## Continuité (rétros précédentes)

- **Epic 7** (2026-07-20) : priorité « stabilité graphe avant Epic 8 » — Epic 8 a été mené ensuite ; dépendances RBAC / `dialogues_index` / guest utilisées intensément (owners, jobs, permissions panneau 8.7).
- Action items Epic 7 encore ouverts (badges share stale, POST guest restants, E2E guest-first) : non bloquants pour clôturer Epic 8, à garder en backlog transverse.

---

## Preview prochain epic

Selon `epic-list.md` : **Epic 9 — Variables et intégration systèmes de jeu** (FR89–94).

Préparation utile depuis Epic 8 :

- Bibliothèque + métadonnées + batch validate = bons points d’entrée pour exposer / auditer variables & systèmes.
- Dettes FTS / coûts listing à traiter si on pousse un corpus 1000+ avant d’ajouter de la charge UI.
- Aligner ou annoter `epic-08.md` / `epic-8-context` pour éviter un drift PRD → stories futures.

---

## Action items

| # | Action | Owner | Statut |
|---|--------|-------|--------|
| 1 | Annoter / aligner `epic-08.md` + `epic-8-context` sur le livré (client filters, FTS, pas lieu/thème) | Amelia / tech-writer | open |
| 2 | Pattern obligatoire : job UI long → store app-level + `toastManager` dès la première story | Amelia / create-story | open |
| 3 | Traiter dette FTS rebuild (shadow/swap ou reset `running` au boot) avant scale 1000+ | Charlie | open (deferred) |
| 4 | Coûts listing : requête ciblée par `document_ids` | Charlie | open (deferred) |
| 5 | Recherche insensible aux accents (valeur FR jeu) | Charlie | open (deferred) |
| 6 | Statut éditorial dialogue (schéma + UI) si produit le priorise | Véronique → story dédiée | open (Ask First) |
| 7 | Merge `dev_epic_8` → `main` (CI T3) puis semver / deploy | Véronique / équipe | open |
| 8 | Rétrospective Epic 8 : validation UI par lots si pas déjà faite | Véronique | open |

---

## Readiness Epic 8

| Dimension | Statut |
|-----------|--------|
| Stories Always | Complet |
| Sprint-status | `epic-8` + 8.1–8.9 `done` |
| Audit specs figées | Vert |
| Validation UI Step 1.5 | À confirmer par Project Lead (lots / fin d’epic) |
| Merge `main` | À faire |
| Semver / tag | Après deploy |
| Stakeholders | OK technique ; dette documentée dans deferred-work |

---

## Prochaines étapes

1. Validation UI par lots (bibliothèque + batch validate + batch generate) si pas encore faite.
2. Merge / push `dev_epic_8` → `main` (gate CI T3).
3. Bump semver + deploy + mise à jour `epic-pr-map`.
4. Trancher priorité : dettes Epic 8 (FTS/coûts/accents) vs démarrage Epic 9 vs stabilité graphe restante.
5. Optionnel : action item #1 (alignement docs planning Epic 8).
