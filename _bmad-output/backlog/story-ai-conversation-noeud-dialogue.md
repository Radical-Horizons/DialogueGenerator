---
type: story
title: Conversations IA — discuter avec l’IA qui a produit un nœud (back-end) + traçabilité nœud → appel LLM
covers: []
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Conversations IA — discuter avec l’IA qui a produit un nœud (back-end) + traçabilité nœud → appel LLM

## Description

**Problem:** On ne peut pas interroger l’IA qui a généré un nœud (« pourquoi ce choix ? »). Pire, le lien nœud → appel LLM est faux ou absent dès qu’une requête fait plusieurs appels (choix avec test = 4 appels, « tous les choix », jobs batch, expand-tree), et `FileLLMUsageRepository.update()` écrase **tous** les enregistrements d’un même `request_id` par celui qu’on met à jour (prompts, réponses et coûts perdus).

**Approach:** (1) Identifiant unique `call_id` par appel LLM, mise à jour par `call_id`, et capture de provenance par tâche asyncio (`ContextVar`) pour annoter chaque nœud avec l’appel qui l’a produit. (2) Demander par défaut le résumé de raisonnement lisible (`reasoning.summary="auto"`) aux modèles GPT-5.6/6.x. (3) Back-end générique de « conversations IA » persistées en SQLite, avec des sujets enfichables ; premier sujet `dialogue_node` : la conversation part d’un instantané de la génération (instructions, prompt exact, sortie exacte, résumé de réflexion) rejoué en texte, quel que soit le fournisseur.

## Notes

- Spec isolée v6 (spec-ai-conversation-noeud-dialogue.md), migrée en story de backlog le 2026-12-16.
