---
title: Créer templates custom d'instructions pour génération dialogue (FR55)
type: feature
ticket: 1
created: '2026-12-16'
status: done
---

# Créer templates custom d'instructions pour génération dialogue (FR55)

Fichier de build manquant : le tableau v6 la donnait « done ».

## Critères de l'épic (epics v6, epic-06.md)

As a **utilisateur créant des dialogues**,
I want **créer des templates custom d'instructions pour la génération de dialogues**,
So that **je peux réutiliser des configurations éprouvées et standardiser la qualité**.

**Acceptance Criteria:**

**Given** j'ai configuré une génération avec instructions, contexte GDD, et paramètres
**When** je clique sur "Sauvegarder comme template"
**Then** un modal s'ouvre me demandant : nom template, description, catégorie, icône emoji
**And** tous les paramètres de génération sont sauvegardés (instructions, contexte, paramètres LLM)

**Given** je crée un template custom
**When** le template est sauvegardé
**Then** le template apparaît dans ma liste de templates personnels
**And** je peux voir le template avec nom, description, aperçu (contexte inclus)

**Given** je crée un template avec contexte GDD sélectionné
**When** le template est sauvegardé
**Then** le contexte GDD est inclus dans le template (personnages, lieux, région)
**And** le template peut être chargé avec contexte pré-rempli (voir Story 6.3)

**Given** je crée un template avec paramètres LLM (provider, model, temperature)
**When** le template est sauvegardé
**Then** les paramètres LLM sont inclus dans le template
**And** le template peut être chargé avec paramètres pré-configurés

**Given** je crée plusieurs templates
**When** je consulte ma liste de templates
**Then** tous mes templates sont listés avec catégories (groupement visuel)
**And** je peux rechercher/filtrer mes templates par nom, catégorie, ou contexte

**Technical Requirements:**
- Backend : Endpoints `/api/v1/templates` (GET liste, POST créer) pour templates custom
- Service : `TemplateService` avec méthode `create_template(name, config, metadata)` pour sauvegarde
- Stockage : Fichiers JSON `data/templates/custom/*.json` + API backend (sync)
- Structure : Template inclut instructions, contexte GDD, paramètres LLM, métadonnées (nom, description, catégorie)
- Frontend : Composant `TemplateCreatorModal.tsx` avec formulaire création + aperçu
- Store : `useTemplateStore` pour liste templates + création
- Tests : Unit (création template), Integration (API templates), E2E (workflow création)

**References:** FR55 (créer templates custom), Story 6.3 (appliquer templates), Epic 0 Story 0.4 (presets système)

---
