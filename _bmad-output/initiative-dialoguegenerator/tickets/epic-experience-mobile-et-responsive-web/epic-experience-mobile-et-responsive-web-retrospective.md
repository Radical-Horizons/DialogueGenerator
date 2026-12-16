---
epic: epic-experience-mobile-et-responsive-web
date: '2026-06-20'
---

# Rétrospective — Expérience mobile et responsive (web)

## epic-17-retro-2026-06-20.md (v6)

# Rétrospective Epic 17 : Expérience mobile et responsive (web)

**Date :** 2026-06-20  
**Facilitateur :** Bob (Scrum Master)  
**Project Lead :** Véronique  
**Epic :** 17 — FR118–121 (layout ≥320px, tactile, drawers narrow, typographie adaptative, PWA option, refactor toolbar)

---

## Résumé exécutif

### Métriques de livraison

| Indicateur | Valeur |
|------------|--------|
| Stories complétées | **11/11** (100 %) |
| Statut sprint | Toutes stories `done` ; rétrospective clôturée |
| FR couverts | FR118, FR119, FR120, FR121 (option) |
| NFR | NFR-P4 (réactivité UI), NFR-P5 (pas de régression charge initiale) |

### Qualité et technique

| Indicateur | Valeur |
|------------|--------|
| Vitest ciblé Epic 17 (agent) | **55/55** verts (toolbar, Dashboard responsive, fr119-touch, hook layout) |
| Validation UI agent | Parcours critiques OK (320–1280px, combobox, drawers, toolbar binaire 640px) |
| Dette ouverte | `GraphToolbarToolsRow.tsx` (~646 L) ; Playwright narrow combobox (backlog 17.7 Task 5) |
| PWA dev | SW désactivé en dev (`devOptions.enabled=false`) — attendu ; preuve install via `npm run test:e2e:pwa` |

### Résultats business

- **Objectif produit :** DialogueGenerator utilisable sur mobile/tablette (320–1023px) sans layout cassé — **atteint** pour les parcours cœur (shell, graphe, contexte, édition narrow).
- **Valeur :** Revue/édition hors bureau, démos tablette, alignement priorité « mobile nécessaire ».

---

## Ce qui s’est bien passé

### 1. Architecture responsive reproductible

- **`responsiveChrome.ts`** + **`useNarrowInlineSize`** : seuils documentés (480 / 640 / 768 / 1024), tokens comfortable/narrow partagés.
- **Deux axes explicites** : viewport (`useViewportMode`) vs conteneur (colonne, toolbar) — réduit les bugs « ça marche en fullscreen mais pas après resize panneau ».
- Skill **`.cursor/skills/dialogue-frontend/references/responsive-epic17.md`** : ancrage tests ↔ zones UI.

### 2. DialogueCombobox (Story 17.7)

- Narrow sans colonne liste : **tri, recherche `/`, compteur, refresh** préservés via `useDialogueListData`.
- Intégration **Édition** et **Graphe** ; alignement toolbar/contenu (AC #4 Édition).
- Validation agent : combobox fonctionnel à 375px, liste Unity absente, desktop inchangé.

### 3. Refactor toolbar en trois temps (17.9 → 17.10 → 17.11)

- **17.9** : extraction JSX (`GraphToolbarTitleBlock`, `GraphToolbarToolsRow`, `GraphToolbarStatusRow`, `GraphToolbarUndoRedoButtons`) sans changer le comportement.
- **17.10** : hook **`useGraphToolbarLayoutMode`** — contrat binaire 640px testable.
- **17.11** : fixture **`graphEditorHeaderTestUtils.ts`** + test anti double-mount **`SaveStatusIndicator`**.
- **GraphEditorHeader** réduit à ~296 L (orchestration) — objectif lisibilité atteint.

### 4. Drawers et shell narrow (17.1–17.4)

- **`NarrowOverlayDrawer`** pour contexte GDD et éditeur nœud ; fermeture explicite validée en navigateur.
- Clavier logiciel + safe areas : `useMobileShellKeyboardComfort`, `shellSafeAreaCssVars`, meta viewport.
- Pas de scroll horizontal document aux largeurs 320 / 375 / 1280+ (preuve agent CDP).

### 5. Discipline tests et harnais agent

- Règles **`frontend_testing.mdc`** enrichies (mocks hooks mesure DOM, diagnostic blocage tests).
- PWA isolée : **`npm run test:e2e:pwa`** (build + preview), hors `test:e2e:verify`.

---

## Défis et zones de croissance

### 1. `useNarrowInlineSize` et ref montée tardive (17.7 → 17.8)

**Symptôme :** hook sur `Dashboard` alors que la ref n’existe qu’après activation d’onglet → `ResizeObserver` jamais attaché → tests bloqués ~1h.  
**Correctifs :** callback ref (17.8), extraction **`DialogueEditionTabContent`**, mocks dédiés.  
**Cause systémique :** mesurer un conteneur dont le DOM n’est pas monté au premier render.

### 2. RTL / jsdom vs preuve navigateur

- Alignement ±2px, touch réel, resize colonne : jsdom insuffisant.
- Revues récurrentes demandent **preuve UI** (`npm run dev` + checklist skill).
- **Apprentissage :** marquer explicitement dans les stories « preuve UI obligatoire » dès qu’un AC est spatial.

### 3. File List vs git (héritage Epic 16)

- Réapparu en 17.6, 17.8 — bruit en review, pas de régression fonctionnelle.
- Checklist review à renforcer.

### 4. Cibles tactiles toolbar narrow (~32px)

- Confort desktop : **44×44px** validé (agent CDP).
- Narrow toolbar : ~32px — test **`fr119-touch`** documente « cible tactile réduite » en narrow.
- **Tension produit :** FR119 strict 44px vs densité toolbar ; documenter comme choix ou planifier harmonisation.

### 5. Dette structurelle restante

- **`GraphToolbarToolsRow.tsx`** (~646 L) — hors scope 17.9–17.11 ; prochaine découpe possible en epic dette ou story 17.x+.
- Playwright narrow combobox — backlog explicite story 17.7.

---

## Suivi rétrospective Epic 16

| Action Epic 16 | Statut sur Epic 17 |
|----------------|-------------------|
| Payload SoT dans tests save | N/A (epic UI) |
| File List vs git en review | ⏳ Partiel — récidive, non bloquant |
| Helpers E2E documentés | ✅ Vitest fixtures ; PWA E2E séparé |

**Leçon Epic 16 appliée :** revues adversariales systématiques sur 17.x ; bugs layout attrapés avant merge (overflow, drawer focus, double-mount).

---

## Préparation Epic 6 (prochain backlog — flux `sprint-status`)

**Epic 6 : Templates et réutilisabilité** (FR55–63) — Epics 4–5 déjà `done`.

### Dépendances sur Epic 17

| Prérequis Epic 17 | Statut | Usage Epic 6 |
|-------------------|--------|--------------|
| Panneaux génération responsive | ✅ | Formulaires templates denses en narrow |
| Tokens `responsiveChrome` | ✅ | Réutiliser pour UI template picker |
| Combobox / drawers | ✅ | Pattern pour sélecteur template mobile |
| Toolbar / header patterns | ✅ | Cohérence chrome |

### Préparation recommandée

**Critique (avant kickoff Epic 6)**

1. **Smoke Playwright narrow combobox** — fermer backlog 17.7 Task 5 (owner : QA / Dev frontend).
2. **Checklist responsive Epic 6** — exiger tokens + `useNarrowInlineSize` dès story 6.1 (owner : SM + Dev).

**Parallèle (early stories Epic 6)**

3. **Spike UI template picker narrow** — drawer vs combobox vs modal plein écran (owner : UX / PO).
4. **Documenter choix touch 32px vs 44px** sur toolbar narrow — décision produit explicite (owner : PO).

**Nice-to-have**

5. Découpe **`GraphToolbarToolsRow`** — seulement si touché par templates graphe.

### Risques si on ignore la prep

- Formulaires templates illisibles en 320px → re-travail comme pre-Epic 17 sur export/validation.
- Régression toolbar si nouveaux boutons sans fixture partagée.

---

## Découvertes significatives

**Epic update Epic 6 : NON requis** — Epic 17 ne remet pas en cause le scope templates ; il **impose** d’appliquer les patterns responsive dès la première story UI.

**Note PWA :** installabilité = **build/preview** uniquement ; ne pas interpréter l’absence de SW en `npm run dev` comme régression.

---

## Évaluation de readiness Epic 17

| Dimension | Statut | Détail |
|-----------|--------|--------|
| Tests automatisés | ✅ | Vitest Epic 17 vert ; anti double-mount en place |
| Validation UI | ✅ | Agent : shell, drawers, combobox graphe, toolbar 640px, pas d’écran noir 320px |
| Validation humaine complète | ⏳ | Tactile réel, clavier iOS/Android, safe areas encoche — non couverts par agent |
| PWA production | ✅ | Manifest + plugin ; preuve via `test:e2e:pwa` |
| Stakeholder | ✅ | Project Lead a piloté clôture refactor 17.9–17.11 |
| Dette bloquante | ✅ | Aucune — dette `GraphToolbarToolsRow` non bloquante pour Epic 6 |

**Verdict :** Epic 17 **production-ready** pour le périmètre responsive web ; items ⏳ = renforcement qualité, pas blockers Epic 6.

---

## Action items

### Process / qualité

| # | Action | Owner | Critère de succès |
|---|--------|-------|------------------|
| P1 | Checklist review : **File List ↔ git** obligatoire | Bob (SM) | 0 écart non documenté en review sur 3 prochaines stories |
| P2 | AC spatial → **preuve UI** listée dans story (lien checklist skill) | Bob (SM) + Amelia (Dev) | Template story mis à jour ou règle `workflow.mdc` |
| P3 | **Hook mesure DOM** : règle « ref callback ou composant qui monte le nœud » | Amelia (Dev) | Section `frontend_testing.mdc` + exemple `DialogueEditionTabContent` |

### Technique

| # | Action | Owner | Priorité |
|---|--------|-------|----------|
| T1 | Playwright **narrow combobox** (17.7 Task 5) | Quinn (QA) | Haute |
| T2 | Décision PO : **32px vs 44px** toolbar narrow | John (PM) + Véronique | Moyenne |
| T3 | Backlog : extraire sous-blocs de **`GraphToolbarToolsRow`** | Amelia (Dev) | Basse |

### Documentation

| # | Action | Owner |
|---|--------|-------|
| D1 | Mettre à jour **`docs/architecture/GRAPH_EDITOR.md`** — état post-17.11 (hook, fixtures test) | Paige (Tech Writer) / Dev |
| D2 | **`epic-17.md`** : statut stories 17.9–17.11 → done (sync planning) | Bob (SM) |

### Accords d’équipe

- **Refactor large UI = 3 passes** : JSX → hook/logique → tests/hardening (validé 17.9–17.11).
- **Narrow = conteneur**, pas viewport seul — toujours `measureParentClientWidth` quand toolbar/colonne.
- **Pas de story « done »** sans preuve test exécutée (Vitest ciblé minimum).

---

## Préparation Epic 6 — tâches

| Tâche | Owner | Criticité |
|-------|-------|-----------|
| Smoke Playwright combobox narrow | Quinn | Critique |
| Spike UI sélecteur template mobile | Sally (UX) | Parallèle story 6.1 |
| Réutiliser `responsiveChrome` dans specs 6.x | Amelia | Critique |
| Vérifier panneau génération avec template chargé en 375px | Dana (QA) | Parallèle 6.3 |

---

## Enseignements clés

1. **Mesurer le bon nœud DOM** — un hook responsive sur un ancêtre qui ne monte pas ses enfants casse tout le narrow (17.7/17.8).
2. **Refactor toolbar par couches** — extraction JSX puis hook puis tests ; évite les régressions responsive massives.
3. **Fixtures partagées** — `graphEditorHeaderTestUtils` paie immédiatement (17.11, futurs changements toolbar).
4. **Epic responsive tôt** — évite de valider/templatiser sur UI desktop-only (intention PO initiale confirmée).
5. **PWA ≠ dev** — critères installabilité testés sur build, pas sur `vite dev`.

---

## Version livrée

| Champ | Valeur |
|-------|--------|
| Semver | **1.5.0** (5ᵉ merge PR epic chronologique) |
| Tag git | `v1.5.0` → commit `03729b00` (PR #39) |
| Référence | `docs/releases/semver-and-tags.md` · `epic-pr-map.md` |

---

## Prochaines étapes

1. Marquer **`epic-17-retrospective: done`** dans `sprint-status.yaml` ; **`epic-17: done`**.
2. Exécuter action **T1** (Playwright combobox) avant ou en parallèle de **6.1**.
3. Lancer **create-story** Epic 6 avec garde-fous responsive du skill dialogue-frontend.
4. Revue des action items P1–P3 au prochain standup / sprint planning.

---

**Statut :** Rétrospective Epic 17 clôturée — 2026-06-20  
**Document :** `_bmad-output/initiative-dialoguegenerator/tickets/epic-experience-mobile-et-responsive-web/epic-experience-mobile-et-responsive-web-retrospective.md`
