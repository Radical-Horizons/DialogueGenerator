---
type: story
title: Refonte UI DialogueGenerator — streaming inline + résultat restylé (2a/2b)
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Refonte UI DialogueGenerator — streaming inline + résultat restylé (2a/2b)

## Description

**Problem:** La modale de progression (`GenerationProgressModal`) bloque l'écran pendant le streaming de génération, et le résultat unique produit ensuite (onglet « Dialogue généré » de `Dashboard.tsx`) n'est pas restylé selon la grammaire déjà livrée en phases 1-3 (filets, mono, accent unique).

**Approach:** Dissoudre la modale dans l'écran — le streaming se joue inline, même arbre DOM, sans backdrop. Restyler le résultat unique existant selon l'écran 2b du handoff (filet accent, diagnostic à droite, bouton « Garder ») **sans fabriquer de comparaison multi-options** : cette fonctionnalité (4 générations alternées du même nœud) n'existe nulle part aujourd'hui — backend one-shot, aucun state N-variantes en frontend — et sa construction impliquerait un multiplicateur de coût LLM non validé.

## Notes

- Spec isolée v6 (spec-refonte-ui-phases-4-8.md), migrée en story de backlog le 2026-12-16.
- Dropped: l'écran visé (page Générer, streaming inline) a été retiré par 20.11 lot D ; remplacé par l'emplacement à écrire. Tri du 2026-12-23.
