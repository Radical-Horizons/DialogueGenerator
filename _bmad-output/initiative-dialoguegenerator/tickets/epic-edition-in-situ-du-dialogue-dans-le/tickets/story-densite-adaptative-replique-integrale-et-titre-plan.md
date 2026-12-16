---
title: Densité adaptative, réplique intégrale et titre rendu (FR123)
type: feature
ticket: 1
created: '2026-12-16'
status: dropped
---

# Densité adaptative, réplique intégrale et titre rendu (FR123)

Remplacée, non implémentée (tableau v6). Abandonnée le 2026-12-16 (migration, Q4).

## Critères de l'épic (epics v6, epic-18.md)

> **Remplacée le 2026-11-20 par les stories 20.7 et 20.8** (cartes de texte, paliers de zoom). Non implémentée ; conservée pour l'historique.

As a **auteur de dialogues**,
I want **voir la réplique PNJ en entier et le titre du nœud que je travaille, sans que le graphe entier devienne illisible**,
So that **je peux juger le texte sans ouvrir le panneau de droite ni survoler quoi que ce soit**.

**Objectif US (vérification existant):** `DialogueNode.tsx:195` tronque à 100 caractères. La hauteur est **déjà** adaptative (`:386-410` `minHeight:120` / `maxHeight:500`, zone de contenu `:600-601` en `flex:'1 1 auto'`) — il n'y a aucune hauteur fixe à défaire. Le titre (`data.title`) n'est **pas rendu** : `:133` ne l'utilise que pour l'attribut `title=` de l'infobulle du speaker (`:565`). Le rendu du titre appartient à cette story, pas à 18.7.

**Acceptance Criteria:**

**Given** un nœud non sélectionné, ou plusieurs nœuds sélectionnés
**When** le graphe est rendu
**Then** le nœud affiche la densité **résumé** conforme à la maquette 2026 — speaker, réplique abrégée, `N RÉPONSES · N flags`
**And** aucune régression visuelle par rapport à l'état actuel

**Given** un nœud **seul sélectionné** (D3)
**When** le nœud est rendu
**Then** la réplique est affichée **intégralement**, sans troncature
**And** le titre du nœud est rendu dans l'en-tête
**And** la largeur reste **280 px** et la hauteur croît jusqu'à **440 px**, puis le contenu **scrolle à l'intérieur du nœud**
**And** la molette au-dessus de la zone scrollable ne zoome **pas** le canvas (classe `nowheel`)

**Given** un nœud déplié dont les voisins sont proches
**When** il grandit
**Then** il passe au-dessus d'eux via `elevateNodesOnSelect` (z = 1000, acquis sans code) et **ne les déplace pas**
**And** au retour en résumé il reprend exactement son encombrement initial
**And** aucun re-layout automatique n'est déclenché par un changement de densité

**Given** la densité dépliée
**When** le nœud est rendu
**Then** la typographie respecte les tokens de la refonte 2026 — serif pour la réplique (`:594`), mono pour les métadonnées (`:615`) — et l'échelle d'espacement du design system

**Given** le harnais de perf de la story 16.6 (`e2e/perf-document-load.spec.ts`)
**When** je l'exécute avant et après la story sur la fixture confort (< 500 nœuds, 4 choices)
**Then** **p95 load et p95 drag ne régressent pas** au-delà des seuils de `docs/architecture/adr-008-perf-targets.md`
**And** `DialogueNode.tsx:177` ne souscrit plus `state.nodes` en entier (lecture par `useGraphStore.getState()` au moment de l'appel) — correctif d'une ligne, prérequis de toute la suite
**And** `transition: 'all 0.2s ease'` (`:405`) est remplacé par une transition sur propriétés nommées, pour éviter la rafale de `ResizeObserver` à chaque bascule de densité

**Livrables documentaires (UX-DR1, UX-DR7) :**
- Réviser `etats-2a-2e.dc.html` **bloc 2e** : le nœud `SÉLECTIONNÉ` (`:144-157`) devient la variante dépliée ; l'annotation `:251` devient « le nœud dit trois choses **au repos** ; sélectionné, il dit tout ».
- Réviser `README.md` §F (`:109-119`) : ajouter la densité dépliée, la hauteur max, **et corriger la largeur 220 → 280 px**.
- Poser une levée d'ambiguïté dans `.claude/rules/ui_redesign_2026.md`, sur le modèle de celles de `design-system-foundation.md:66-69`. **Sans elle, la règle continue d'imposer la fidélité à un écran révisé** — elle se charge automatiquement sur `frontend/src/**`.

**Dimensionnement :** 2 sessions.

**References:** FR123, NFR-P1, NFR-P4, UX-DR1, UX-DR3, UX-DR7, D3, garde-fous 1 et 8

---
