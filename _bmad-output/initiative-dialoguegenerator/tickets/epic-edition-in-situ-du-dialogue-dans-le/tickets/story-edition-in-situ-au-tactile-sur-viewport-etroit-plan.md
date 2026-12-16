---
title: Édition in-situ au tactile sur viewport étroit (FR128)
type: feature
ticket: 10
created: '2026-12-16'
status: dropped
---

# Édition in-situ au tactile sur viewport étroit (FR128)

Remplacée, non implémentée (tableau v6). Abandonnée le 2026-12-16 (migration, Q4).

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur travaillant sur tablette**,
I want **corriger une réplique ou une réponse au doigt**,
So that **je puisse éditer un dialogue hors de mon bureau**.

> **Intégrée à la story 20.18 (2026-11-20).** L'arithmétique des cibles ci-dessous (440 × 280 px) est à refaire sur la carte de la refonte ; preuve par émulation Playwright (375 px et 768 px), appareil réel vérifié par Marc en fin de tranche.
>
> ⚠️ **Story requalifiée.** La première rédaction annonçait « sans ouvrir un panneau plein écran ». **La prémisse était fausse** : sur viewport étroit, l'inspecteur n'est pas monté (`GraphEditor.tsx:533` → `{!isGraphEditorNarrow && <GraphInspector …>}`), et `NodeEditorPanel` n'est monté nulle part ailleurs dans l'écran graphe. **Il n'existe aujourd'hui aucune surface d'édition de nœud sur narrow.** Cette story n'évite donc pas un panneau — elle est le **seul** chemin d'édition sur tablette, et comble un trou laissé par Epic 17. Sa valeur est plus haute qu'annoncé, et sa priorité s'en trouve relevée.

**Acceptance Criteria:**

**Given** un viewport étroit (< seuil tablette d'Epic 17)
**When** j'appuie sur le texte d'une réplique ou d'une réponse dans un nœud déplié
**Then** l'édition s'active et le clavier logiciel s'ouvre
**And** le champ en cours reste **visible au-dessus du clavier logiciel** — réutilise le viewport dynamique de la story 17.4, livrée

**Given** un appui long de 500 ms dans la zone éditable (`CONTEXT_MENU_LONG_PRESS_MS`)
**When** je veux sélectionner un mot
**Then** la sélection native s'applique et **le menu contextuel du nœud ne s'ouvre pas**
**And** `useGraphContextMenuLongPress.ts:72` exempte la zone éditable — l'allowlist contient déjà `textarea`, ce qui rend le correctif trivial avec D4

**Given** un nœud déplié sur tactile
**When** j'évalue les zones d'appui
**Then** les cibles respectent **44×44 px**, et l'arithmétique est faite : N réponses × 44 px + en-tête + réplique doit tenir dans les 440 px de hauteur et les 280 px de largeur de D3
**And** si elle ne tient pas, une **densité tactile distincte** est spécifiée (typographie et pas d'espacement propres) plutôt qu'un compromis implicite
**And** l'espacement minimal de 8 px entre éléments est respecté (`responsive-design-accessibility.md:60`)

> Note : les 44 px d'Epic 17 sont scopés au **chrome** (`epic-17.md:63-65`). Les étendre au contenu d'un nœud est une **extension assumée** de cette story, pas une reprise de 17.2.

**Given** que je fais glisser mon doigt dans la zone de texte
**When** le geste s'applique
**Then** la sélection ou le scroll du texte s'effectue, **le nœud ne se déplace pas**, et le canvas ne pan pas

**Given** un viewport étroit
**When** j'ai fini de saisir
**Then** un moyen **évident et visible** de quitter l'édition existe (appui hors champ, bouton « Terminé » qui ferme le champ, sans rien « enregistrer » de plus), sans dépendre d'une touche `Échap`

**Dimensionnement :** 2 sessions.

**References:** FR128, UX-DR5, UX-DR12, Epic 17 (stories 17.2, 17.3, 17.4 — livrées), D3, D4

---
