---
type: story
title: 'Graphe : déplacer un nœud de test, sauvegarder un glisser seul, disposition à l''ouverture'
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Graphe : déplacer un nœud de test, sauvegarder un glisser seul, disposition à l'ouverture

## Description

**Problem:** Un nœud de test (barre à 4 résultats) ne se déplace qu'avec son parent ; un glisser de nœud seul n'est jamais sauvegardé ; un dialogue importé sans layout (« Voknir — L'Atelier du Cartographe ») s'ouvre étiré sur 14 000 px.

**Approach:** Le layout persisté fait foi pour les barres de test qu'il positionne ; le lâcher d'un glisser seul marque le graphe à sauvegarder ; l'estimation de hauteur avant mesure porte sur l'aperçu réellement affiché.

## Notes

- Spec isolée v6 (spec-graphe-deplacement-noeud-test-disposition.md), migrée en story de backlog le 2026-12-16.
