---
title: Spécifier instructions de génération (tone, style, theme) (FR3)
type: feature
ticket: 3
created: '2026-12-16'
status: done
---

# Spécifier instructions de génération (tone, style, theme) (FR3)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-01.md)

**Status:** ✅ **DÉJÀ IMPLÉMENTÉ** (améliorations mineures possibles)

**Note:** Cette fonctionnalité existe déjà. Les champs `userInstructions` sont disponibles dans `AIGenerationPanel.tsx` et `GenerationPanel.tsx`, et sont intégrés dans le prompt LLM.

**Améliorations mineures possibles :**
- Warning si instructions >500 mots
- Message "Instructions par défaut utilisées" si vide

As a **utilisateur générant des dialogues**,
I want **spécifier des instructions de génération (tone, style, theme) pour chaque génération**,
So that **les dialogues générés correspondent exactement à l'ambiance et au style narratif souhaités**.

**Acceptance Criteria:**

**Given** je suis sur l'écran de génération
**When** je saisis des instructions dans le champ "Instructions" (ex: "Tone: sombre, Style: poétique, Theme: trahison")
**Then** les instructions sont incluses dans le prompt LLM
**And** le nœud généré reflète ces instructions (tone sombre, style poétique, theme trahison)

**Given** j'ai sauvegardé un preset (Epic 0 Story 0.4)
**When** je charge le preset
**Then** les instructions du preset sont pré-remplies dans le champ "Instructions"
**And** je peux modifier les instructions avant génération

**Given** je spécifie des instructions vides
**When** je lance une génération
**Then** des instructions par défaut sont utilisées (tone neutre, style standard)
**And** un message informatif s'affiche "Instructions par défaut utilisées"

**Given** je spécifie des instructions très longues (>500 mots)
**When** je lance une génération
**Then** un warning s'affiche "Instructions longues - peut affecter le budget tokens"
**And** la génération continue normalement (pas de blocage)

**Technical Requirements:**
- Frontend : Champ texte `userInstructions` dans `GenerationPanel.tsx` (existant, à améliorer)
- Backend : Intégration instructions dans `PromptEngine.build_prompt()` (existant)
- Validation : Longueur max instructions (optionnel, warning si >500 mots)
- Presets : Integration avec Epic 0 Story 0.4 (presets incluent instructions)
- Tests : Unit (instructions incluses dans prompt), Integration (génération avec instructions), E2E (instructions appliquées)

**References:** FR3 (instructions génération), Epic 0 Story 0.4 (presets), FR55-63 (templates)

---
