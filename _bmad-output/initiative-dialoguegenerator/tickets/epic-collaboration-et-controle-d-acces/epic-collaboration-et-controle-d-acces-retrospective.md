---
epic: epic-collaboration-et-controle-d-acces
date: '2026-07-20'
---

# Rétrospective — Collaboration et contrôle d'accès

## epic-7-retro-2026-07-20.md (v6)

# Rétrospective Epic 7 : Collaboration et contrôle d'accès

**Date :** 2026-07-20  
**Facilitateur :** Amelia (Developer)  
**Project Lead :** Véronique  
**Epic :** 7 — FR64–71 (auth, RBAC, partage, audit, préférences) + guest-first

---

## Version livrée

| Champ | Valeur |
|-------|--------|
| Semver cible | **1.8.0** (mineure — 1 PR epic → +1 mineure) |
| Tag prévu | `v1.8.0` (après merge `main` + deploy OK) |
| Baseline précédente | `v1.7.2` (patch main) |
| Cartographie | `.cursor/skills/prod-release/references/epic-pr-map.md` |
| Doc | `docs/releases/semver-and-tags.md` |

`package.json` / frontend / `api/app_version.py` alignés sur **1.8.0** sur la branche epic (tag git à poser après prod).

---

## Résumé exécutif

### Métriques de livraison

| Indicateur | Valeur |
|------------|--------|
| Stories complétées | **10/10** (7.0–7.9) + guest-first post-epic |
| Statut sprint | Toutes stories `done` ; rétrospective clôturée |
| FR couverts | FR64–71 (FR68 = pivot produit) |
| Validation UI | Step 1.5 manuel validé par Véronique (2026-07-20) |

### Qualité et technique

| Indicateur | Valeur |
|------------|--------|
| Patterns structurants | SQLite `app.db`, capabilities, JWT guest, audit services |
| Dette ouverte | Surface guest POST partielle, badges share stale, E2E encore `DISABLE_AUTH=true` |
| Harnais | `/bmad-quick-dev` jugé efficace en fin d’epic |

### Résultats business

- Collab writers + admin users + audit + prefs serveur : **livré**
- Invité : **session app-wide lecture seule** (seule forme d’invité retenue)
- Liens invités par dialogue (`share_links`) : **hors intérêt produit** (ne pas replanifier)

---

## Ce qui s’est bien passé

1. **Fonctionnalités globalement OK** malgré peu de tests manuels intermédiaires par US — validation en lots / fin d’epic suffisante pour Véronique.
2. **`/bmad-quick-dev`** : boucle courte efficace (guest-first, session refresh, admin UX, mot de passe).
3. **Capabilities (7.4)** : base propre pour co-édition (7.6) sans refonte des routeurs.
4. **Guest-first** : aligne le DEV local sur un flux auth réel (fin des faux admin Vite).
5. **Refresh cookie au boot** : corrige la reconnexion forcée après expiration de l’access JWT (15 min).

---

## Défis et zones de croissance

1. **Drift planning FR68** : specs / `epic-07.md` parlaient encore de `share_links` alors que le livré était JWT guest — confusion récurrente.
2. **Dual-path `DISABLE_AUTH`** : friction revue/tests tout au long de l’epic ; partiellement résolu par défaut `false` + guest-first (pytest reste en `true`).
3. **UI miroir ≠ vérité API** : page admin visible avec session stale / 403 — corrigé (revalidation `/me` + refresh).
4. **Preuves finales** : risque de confondre tests API et « done » produit — à cadrer pour Epic 8+.
5. **Jargon pré-US** : questions Ask First parfois trop techniques / floues pour trancher vite.

---

## Décisions produit (rétro)

| Sujet | Décision |
|-------|----------|
| Invité | **Uniquement** app entière en lecture seule (JWT guest). Pas de liens par dialogue. |
| Tests manuels par US | **Non obligatoires** — validation par lots / fin d’epic OK |
| Preuve E2E finale | Parcours **UI** (écrans, clics) ; API = filet, pas preuve produit |
| Questions pré-US | Français clair, options concrètes ; jargon technique en annexe |
| Libellés UI | Généralement OK — pas de chantier dédié |
| Priorité post-Epic 7 | **Stabilité éditeur de graphe** (retours test users / bugs) **>** évolutions (ex. Epic 8) |

---

## Continuité (rétros précédentes)

- Pas de rétro Epic 6.
- Dernière rétro formelle : **Epic 17** (2026-06-20) — checkpoint UI manuel repris ici (Step 1.5).

---

## Preview Epic 8 (et priorité réelle)

Epic 8 (listing / recherche) dépend de `dialogues_index` + RBAC/shares.

**Priorité Project Lead :** les retours test users sur la **stabilité de l’éditeur de graphe** primont sur les évolutions Epic 8 jusqu’à stabilisation.

Préparation utile si on enchaîne listing plus tard : badges `share_count` à jour ; doc invité alignée (faite en rétro).

---

## Action items

| # | Action | Owner | Statut |
|---|--------|-------|--------|
| 1 | Questions pré-US en français clair (options concrètes ; jargon en note) | Amelia / create-story | open |
| 2 | Garder validation manuelle par lots / fin d’epic (pas par US) | Véronique + équipe | open (accord) |
| 3 | E2E « finaux » = parcours UI ; API ≠ done produit | Dana / Playwright | open |
| 4 | Figer pivot invité dans planning (`epic-07`, context, deferred) | Amelia | done (cette rétro) |
| 5 | Refresh badges co-édition après share/revoke (quand listing) | Charlie | open |
| 6 | Durcir POST guest restants (priorité basse) | Charlie | open |
| 7 | **Prioriser bugs stabilité graphe** avant évolutions Epic 8 | Véronique / équipe | open |

---

## Readiness Epic 7

| Dimension | Statut |
|-----------|--------|
| Stories | Complet |
| Validation UI Step 1.5 | Validée (Véronique) |
| Semver | 1.8.0 préparé sur branche |
| Merge `main` | À faire (gate CI T3 puis push) |
| Tag `v1.8.0` | Après deploy OK |
| Stakeholders | OK ; bugs graphe signalés en test user |

---

## Prochaines étapes

1. Merge / push Epic 7 → `main` (CI T3 obligatoire).
2. Deploy + tag `v1.8.0`.
3. Traiter en priorité la **stabilité de l’éditeur de graphe** (retours test users).
4. Epic 8 seulement quand la stabilité graphe le permet.
