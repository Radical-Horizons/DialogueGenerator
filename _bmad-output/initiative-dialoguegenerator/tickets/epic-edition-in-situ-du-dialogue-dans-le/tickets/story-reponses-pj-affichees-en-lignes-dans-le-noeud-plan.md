---
title: Réponses PJ affichées en lignes dans le nœud (FR124 — lecture)
type: feature
ticket: 2
created: '2026-12-16'
status: dropped
---

# Réponses PJ affichées en lignes dans le nœud (FR124 — lecture)

Remplacée, non implémentée (tableau v6). Abandonnée le 2026-12-16 (migration, Q4).

## Critères de l'épic (epics v6, epic-18.md)

> **Remplacée le 2026-11-20 par les stories 20.7 et 20.8** (réponses jamais coupées, un port par réponse, 4 issues en sorties). Non implémentée ; conservée pour l'historique.

As a **auteur de dialogues**,
I want **lire le texte de chaque réponse joueur directement dans le nœud déplié**,
So that **je peux juger la cohérence réplique ↔ réponses d'un seul regard, sans survoler les pastilles une par une**.

**Objectif US (vérification existant):** le texte des réponses n'est accessible qu'en **tooltip au survol d'un handle** (`DialogueNode.tsx:631-636`). Le nœud n'affiche qu'un compteur. **Lecture seule** ici ; l'édition arrive en 18.6.

**Acceptance Criteria:**

**Given** un nœud déplié avec N réponses
**When** le nœud est rendu
**Then** chaque réponse apparaît comme une **ligne** du corps du nœud, dans l'ordre de `choices[]`
**And** la distinction visuelle **réplique PNJ / réponses PJ** reste immédiatement lisible (serif vs lignes compactes, pastille orange conservée)

**Given** un nœud en densité résumé
**When** le nœud est rendu
**Then** le compteur `N RÉPONSES` est conservé tel quel

**Given** l'arbitrage **scroll interne (18.1) vs handles par ligne**
**When** la story est implémentée
**Then** une décision est prise et documentée dans le code, parmi : **(a)** seule la réplique scrolle et les lignes de réponses restent hors zone scrollable, ou **(b)** les handles restent sur le bord du nœud et seuls les *libellés* vivent sur les lignes
**And** aucun `<Handle>` ne se trouve dans une région `overflow:auto` — il serait clippé et ses `handleBounds`, mesurés au DOM, suivraient le scroll
**And** `overflow:'visible'` sur la racine (`:403`) est préservé : il est requis par les handles (`:781`, `bottom:10`) et par le lien « Voir le prompt » (`:928`)

**Given** des réponses portant conditions, effets, skill checks ou coût d'effort
**When** le nœud est déplié
**Then** ces attributs restent signalés par les **indicateurs compacts existants** (pastille, anneau d'effets `:785-787`, marqueur `COND.`) et **non** dépliés en toutes lettres
**And** leur édition reste au panneau de droite (hors périmètre de cette epic)

**Given** un nœud dont les réponses sont connectées
**When** le rendu des handles change
**Then** l'identifiant reste `choice:${choiceId}`
**And** **aucune arête n'est détachée, mal ciblée ni perdue** — test de régression sur un dialogue à branches multiples
**And** les arêtes restent attachées sans scintillement au basculement de densité

**Given** le tooltip de choix (`:631-636`) et `CHOICE_TOOLTIP_BOTTOM_PX` (`:102`)
**When** les réponses sont affichées en lignes
**Then** le sort du tooltip est tranché explicitement : supprimé, ou conservé pour la seule densité résumé
**And** le code mort éventuel est retiré

**Dimensionnement :** 1 session si l'arbitrage scroll/handles est tranché en 18.1 ; 2 sinon.

**References:** FR124, NFR-P4, ADR-008 (`choiceId`), garde-fou 2

---
