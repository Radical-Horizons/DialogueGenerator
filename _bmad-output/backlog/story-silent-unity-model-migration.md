---
type: story
title: Migration silencieuse des modèles Unity legacy (anti-clignotement alerte)
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Migration silencieuse des modèles Unity legacy (anti-clignotement alerte)

## Description

**Problem:** Sur la page d’accueil en prod, l’alerte jaune « modèle gpt-5.4 non supporté → bascule gpt-5.6-sol » apparaît et disparaît en boucle alors que le sélecteur affiche déjà GPT-5.6 Sol. Cause : le draft/panel conserve le littéral `"gpt-5.4"` tandis que le store LLM a déjà `gpt-5.6-sol`, et les deux sources se battent.

**Approach:** Normaliser silencieusement les IDs legacy (miroir de `LEGACY_MODEL_ID_MAP` Python) dès le chargement / avant détection de correctifs, persister le modèle migré, et ne plus afficher d’alerte pour un ID remappable.

## Notes

- Spec isolée v6 (spec-silent-unity-model-migration.md), migrée en story de backlog le 2026-12-16.
