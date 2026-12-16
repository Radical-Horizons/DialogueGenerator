---
title: Synchro descendante store → panneau sur les champs texte (FR127)
type: feature
ticket: 3
created: '2026-12-16'
status: dropped
---

# Synchro descendante store → panneau sur les champs texte (FR127)

Remplacée, non implémentée (tableau v6). Abandonnée le 2026-12-16 (migration, Q4).

## Critères de l'épic (epics v6, epic-18.md)

> **Remplacée le 2026-11-20 (constat B2 du contrôle de readiness).** Pas de synchro descendante à construire : dès qu'un champ in-situ écrit (story 18.5b), les champs de texte de `NodeEditorPanel` et de `UnityDialogueEditor` passent en lecture seule et leur flush n'écrit plus ces champs. Les scénarios A, B, C ci-dessous restent la base du **test de régression** exigé par 18.5b. Note : le commit `61462f0a8` (2026-11-12) a déjà livré une resynchronisation panneau ← store (`NodeEditorPanel.storeTextResync.test.tsx`).

As a **auteur de dialogues**,
I want **que ce que j'écris dans le nœud ne soit jamais écrasé par le panneau de droite**,
So that **je ne perde pas de texte sans même m'en apercevoir**.

> 🔴 **Story remontée avant l'écriture.** Elle était numérotée 18.6 et placée après 18.3/18.4/18.5. L'audit a montré que livrer l'écriture in-situ avant elle, c'est mettre en production un chemin de corruption de données.

**Objectif US (le vrai diagnostic):** la première rédaction décrivait une course de 100 ms entre deux debounces. **Le défaut est structurel et permanent** : il n'existe aucun chemin store → formulaire pour les champs texte quand la sélection ne change pas. `reset` est gardé par `selectionChanged` (`NodeEditorPanel.tsx:263`) et l'effet d'empreinte (`:303-336`) ne hache que les champs de connexion (`mergeNodeEditorForm.ts:158-172`). Le garde `:199` (`if (JSON.stringify(merged) === JSON.stringify(node.data)) return`) **ne protège pas** : c'est précisément la divergence qui déclenche l'écriture.

Trois scénarios de perte, tous réels :

| # | Scénario | Mécanisme |
|---|---|---|
| **A** | **Boucle d'écrasement** | Panneau ouvert en édition sur `n1`, formulaire chargé `line="Bonjour"`. L'auteur tape « Salut » dans le nœud → le store change → le panneau re-render → `watch()` (`:221`) renvoie un nouvel objet → l'effet `:222-236` réarme son `setTimeout` → 100 ms plus tard `flushFormToStore` (`:186-201`) écrit « Bonjour » par-dessus. Et comme ça remodifie le store, la boucle repart. |
| **B** | **Flush au démontage** | L'auteur tape dans `n1`, puis clique `n2` → `GraphEditor.tsx:123-133` remet `nodeInspectorEditing = false` → le panneau **démonte** → le cleanup `:209-217` flushe le formulaire périmé sur `n1`. Aucun toast, aucune trace. L'effet `:239-300` qui gère proprement le changement de sélection ne tire pas : le composant démonte avant. |
| **C** | **La sauvegarde elle-même** | `requestFlush()` → `:365-372` → `form.handleSubmit(onSubmit)` → `onSubmit` (`:338-362`) merge les données du formulaire sur `liveNode.data`. Formulaire périmé ⇒ la sauvegarde détruit l'édition in-situ. |

**Acceptance Criteria:**

**Given** le panneau ouvert en édition sur le nœud que j'édite dans le canvas
**When** je modifie la réplique dans le nœud
**Then** le formulaire du panneau est resynchronisé depuis le store — l'empreinte de resync couvre désormais `line`, `speaker`, `title` et `choices[].text`
**And** **le scénario A ne se produit pas** : aucun flush du panneau n'écrit une valeur antérieure à ma saisie
**And** la position du curseur du champ RHF focalisé est préservée pendant la resynchronisation

**Given** une saisie in-situ non flushée et un changement de nœud sélectionné
**When** le panneau démonte (`:209-217`)
**Then** le flush de démontage est **conditionnel** : il n'écrit que si le formulaire est réellement divergent depuis le dernier resync (`formState.isDirty`)
**And** **le scénario B ne se produit pas**

**Given** une saisie in-situ suivie d'une sauvegarde explicite
**When** `onSubmit` (`:338-362`) s'exécute
**Then** il part des valeurs **courantes du store**, pas d'un formulaire périmé
**And** **le scénario C ne se produit pas**

**Given** les trois scénarios A, B et C
**When** la story est livrée
**Then** chacun est couvert par un **test de régression séquentiel nommé** (saisie panneau → focus nœud → saisie nœud → assertion)

**Given** une édition in-situ suivie d'un rechargement de la page
**When** le document est rechargé depuis le journal IndexedDB / serveur
**Then** l'édition est présente — zéro perte (**NFR-R3**, ADR-006)

**Given** un flush au changement de sélection
**When** il s'exécute
**Then** `choices[N].targetNode` est préservé (même piège que le flush historique du panneau)

**Dimensionnement :** 2 sessions. **La story la plus risquée de l'epic** — c'est une refonte du contrat d'écriture du panneau.

**References:** FR127, NFR-R3, ADR-006, ADR-007, garde-fous 3 et 5

---
