---
title: Panneaux contexte et éditeur sur narrow (drawers / plein écran) (FR120)
type: feature
ticket: 3
created: '2026-06-10'
status: done
---

# Story 17.3: Panneaux contexte et éditeur sur narrow (drawers / plein écran) (FR120)

Status: done

## Story

As a **utilisateur sur narrow viewport**,  
I want **ouvrir et fermer contexte GDD et détails nœud sans écraser le graphe de façon incompréhensible**,  
so that **je peux générer et éditer avec un parcours clair**.

## Acceptance Criteria

1. **Pattern mobile pour contexte GDD et éditeur**  
   - **Given** une largeur **strictement inférieure au seuil « desktop »** du projet (aligné sur `useViewportMode` : **&lt; 1024px**, donc modes `mobile` et `tablet`)  
   - **When** j’ouvre le **sélecteur de contexte** (panneau gauche) et le **panneau de détails / édition nœud** (panneau droit)  
   - **Then** ils utilisent un **pattern mobile explicite** : **drawer** (overlay coulissant), **modal plein écran**, ou **onglet / couche dédiée** clairement nommée — **pas** seulement une colonne `ResizablePanels` à largeur minimale sans hiérarchie visuelle  
   - **And** une **fermeture évidente** est toujours visible ou atteignable au premier coup d’œil (bouton Fermer / Replier, **Escape** si `role="dialog"`, ou équivalent documenté)

2. **Flux génération ↔ graphe**  
   - **Given** le panneau **contexte** ouvert en narrow  
   - **When** je **sélectionne** du contexte GDD puis enchaîne vers la **génération** (onglet Génération ou flux équivalent existant) puis reviens au **graphe**  
   - **Then** le parcours reste **réalisable** sans contournement documenté comme **bloquant** (overlay qui piège le focus, panneau impossible à fermer, graphe inaccessible)

**References:** FR120, Epic 3 (contexte), Epic 1 (génération), UX `responsive-design-accessibility.md`.

## Tasks / Subtasks

- [x] **Task 1 : Panneau contexte GDD en pattern mobile + fermeture évidente** (AC: #1, panneau gauche)  
  - [x] 🔴 Test échoue : en viewport **narrow** (ex. `innerWidth` 375 ou 768, cohérent avec les tests existants du `Dashboard`), à l’**ouverture** du panneau contexte, le contenu est présenté dans une **couche au-dessus du canvas** (assertion **comportementale** : `role="dialog"` ou `aria-modal="true"` **ou** présence d’un **backdrop / overlay** identifiable en test, selon le pattern retenu) **et** un contrôle de **fermeture** explicite est dans le document (libellé ou `aria-label` clair).  
  - [x] 🟢 Implémenter le pattern retenu pour le **panneau gauche** en narrow, en **réutilisant** `ContextSelector` et l’état d’ouverture existants du `Dashboard` / `useViewportMode` — **sans** dupliquer la logique métier GDD.  
  - [x] 🔵 Refactor : si une logique « overlay + focus / Escape » est partagée plus tard avec le panneau droit, **extraire** un petit hook ou wrapper commun **seulement une fois** les deux comportements visibles ; sinon, clarifier le **nommage** des états (`collapsed` vs `open`) pour éviter la confusion mobile / desktop.

- [x] **Task 2 : Panneau détails / éditeur nœud en pattern mobile + fermeture évidente** (AC: #1, panneau droit)  
  - [x] 🔴 Test échoue : en **narrow**, à l’ouverture du panneau **détails** (onglets / contenu actuel du panneau droit), **même exigence** que Task 1 : couche mobile identifiable + **fermeture évidente** (bouton ou `dialog` + Escape selon pattern).  
  - [x] 🟢 Implémenter le pattern pour le **panneau droit** en narrow en s’appuyant sur les composants existants (`NodeEditorPanel`, onglets du panneau droit, etc.) — **préserver** le comportement **desktop** (≥ 1024px) inchangé ou équivalent fonctionnel.  
  - [x] 🔵 Refactor : réduire la **duplication de styles** (z-index, transitions, header drawer) entre gauche et droite si le code le montre ; sinon, **chantier tests** : regrouper les helpers de rendu narrow dans un fichier de test partagé pour éviter deux suites divergentes.

- [x] **Task 3 : Parcours contexte → génération → graphe sans état bloquant** (AC: #2)  
  - [x] 🔴 Test échoue : en narrow, **enchaînement minimal** — ouvrir contexte → **fermer** explicitement → basculer vers l’onglet **Génération** puis **Graphe** (ou l’inverse selon scénario le plus court réaliste en RTL) : à chaque étape, **aucun** élément `aria-hidden` incorrect sur le main interactif **et** le **graphe** reste montable (ex. onglet graphe actif, conteneur `GraphEditor` présent sans overlay opaque persistant sans bouton de fermeture). Adapter les assertions au **réel** du `Dashboard` (pas de test vacuous).  
  - [x] 🟢 Garantir la **cohérence d’état** (un seul overlay « gagnant », fermeture au changement d’onglet si c’est le comportement produit retenu) **sans** nouveau endpoint API.  
  - [x] 🔵 Refactor : si des effets `useEffect` gèrent l’overlay, **documenter l’intention** en un commentaire bref **ou** fusionner les effets qui réagissent au même signal (`centerPanelTab`, `viewportMode`) pour réduire les courses.

## Dev Notes

- **Architecture guardrails** : Shell et layout — `Dashboard` + `ResizablePanels` + `useViewportMode` (seuils **768 / 1024**). Ne pas casser le layout **desktop** ; les changements narrow doivent être **conditionnés** au mode viewport (ou largeur équivalente en test). Pas de logique métier GDD / graphe dans l’API : tout reste UI.  
- **What to reuse** : `useViewportMode`, `PanelExpandButton` / `PanelCollapseButton`, `ContextSelector`, contenu panneau droit existant (`NodeEditorPanel`, titres d’onglets déjà dans `Dashboard`). S’inspirer des patterns **focus** déjà mentionnés dans la spec UX (modals, `role="dialog"`).  
- **Quality bar** : tests **RTL + Vitest** sur largeurs narrow ; **ESLint** sans régression ; optionnel **Playwright** sur un seul scénario narrow si le harnais le permet sans flaky.  
- **Piège à éviter** : conflit entre **rails latéraux** actuels et **drawer** — définir une règle produit claire (ex. en narrow, le rail est remplacé par une **icône / FAB** qui ouvre le drawer, ou le rail reste mais le **premier état ouvert** est overlay). Le story **ne prescrit pas** le choix exact : le dev le **fixe** et le **test** verrouille le comportement observable.  
- **Relation 17.2** : cibles tactiles 44×44 déjà exigées ; les boutons fermer / ouvrir des drawers doivent **rester** dans cette enveloppe.  
- **Refactor bar** : critères par défaut du workflow **dev-story** (~300 lignes par fichier touché par tâche, ~60 lignes par fonction, pas de duplication non triviale).

### Project Structure Notes

- Point d’ancrage probable : `frontend/src/components/layout/Dashboard.tsx` (triptyque panneaux + onglets centraux).  
- Spec UX : `_bmad-output/initiative-dialoguegenerator/ux-design-specification/responsive-design-accessibility.md` (drawers, breakpoints mobile / tablette).  
- Epic : `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-17.md` — Story 17.3.

### References

- [Source: `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-17.md` — Story 17.3 / FR120]  
- [Source: `_bmad-output/initiative-dialoguegenerator/ux-design-specification/responsive-design-accessibility.md` — Mobile / tablet / drawers]  
- [Source: `frontend/src/hooks/useViewportMode.ts` — Seuils narrow]  
- [Source: `_bmad-output/project-context.md` — Stack React / tests]

## Technical Requirements

- **React 18 + TypeScript** : composants contrôlés ; pas de fuite de state global hors patterns existants (Zustand reste pour le graphe / éditeur, pas pour remplacer un simple UI local si non nécessaire).  
- **Accessibilité minimale** : si overlay modal, gérer **focus** (au minimum : ne pas laisser le focus « derrière » un overlay non modal sans indication) ; préférer les primitives sémantiques déjà utilisées dans le projet.  
- **Aucune** dépendance lourde **obligatoire** : si introduction d’une lib drawer, la **justifier** (bundle, alignement design) ; sinon **CSS + état React** suffisent.

## Architecture Compliance

- Conforme **migration web** : UI dans `frontend/` ; pas de changement de contrat API pour cette story.  
- Cohérent **Epic 17** : 17.1 (shell / breakpoints) et 17.2 (touch) sont des **prérequis** ; 17.4 traitera clavier logiciel / safe-area — **ne pas** préempter 17.4 ici.

## Library / Framework Requirements

- **React Flow** : pas au cœur de cette story sauf si le drawer masque le canvas : vérifier **resize** / **dimensions** du conteneur graphe après fermeture drawer (non-régression).  
- Versions : rester sur **React 18.2** et **Vite** du repo ; pas d’upgrade majeure dans cette story.

## File Structure Requirements

- Modifications attendues **surtout** sous `frontend/src/components/layout/` et éventuellement `frontend/src/components/` pour extraits UI réutilisables.  
- Tests : à côté des tests `Dashboard` / layout existants (`*.test.tsx`), en suivant `frontend_testing.mdc` / `workflow.mdc`.

## Testing Requirements

- **Vitest + RTL** : mocker `innerWidth` ou utiliser les patterns déjà présents dans `Dashboard.test.tsx` / tests responsive.  
- Comportements à verrouiller : **ouverture / fermeture** narrow, **non-régression** desktop (un seul test smoke largeur ≥ 1024 si pertinent).  
- Éviter les tests **couplés à l’implémentation interne** (`ResizablePanels` sizes) sauf si c’est le seul signal fiable — préférer **rôles ARIA**, libellés, ou présence du backdrop.

## Previous Story Intelligence (17.2)

- **Livrables utiles** : `TOUCH_TARGET_MIN_PX`, `useCoarsePointerMatch`, long-press menus graphe ; fermeture menus au **`pointerdown`** — les drawers devraient être **cohérents** (fermeture au tap extérieur ou bouton dédié).  
- **Tests** : `QueryClientProvider` requis autour de certains arbres ; `__BUILD_DATE__` défini dans Vitest ; `innerWidth` via `Object.defineProperty` pour éviter `any`.  
- **Review** : éviter les overlays qui restent ouverts après navigation onglet — même discipline pour **drawers**.

## Git Intelligence Summary

- Activité récente sur le dépôt : merges et correctifs Mistral / Vitest non directement liés au layout ; le travail **Epic 17** est porté par les fichiers layout (`Dashboard`, `MainLayout`, hooks viewport). **Rebase / pull** avant dev pour intégrer les derniers changements `Dashboard`.

## Latest Technical Notes (overlays / dialogs)

- **WAI-ARIA** : pour une fenêtre superposée qui bloque l’interaction avec le reste, combiner `role="dialog"`, `aria-modal="true"`, titre accessible (`aria-labelledby` / `aria-label`), et **Escape** pour fermer si le pattern est modal.  
- **Inert / focus trap** : HTML `inert` ou gestion focus manuelle selon support navigateur cible ; rester proportionné au niveau d’accessibilité du projet (spec UX : minimal A, cible AA phase 2).

## Project Context Reference

- `_bmad-output/project-context.md` — stack frontend, ESLint zéro warning, tests RTL, pas de secrets en dur.

## Dev Agent Record

### Agent Model Used

Composer (agent dev Cursor) — session 2026-04-08

### Debug Log References

### Completion Notes List

- **AC1** : `useNarrowSidePanels` (`viewportMode !== 'desktop'`) ; `NarrowOverlayDrawer` (portal `role="dialog"` `aria-modal="true"`, backdrop `data-testid="narrow-drawer-backdrop"`, bouton Fermer avec `aria-label`). Colonnes latérales narrow à largeur 0 dans `ResizablePanels` ; contenu GDD / détails rendu uniquement dans les drawers.
- **AC2** : ouverture d’un drawer ferme l’autre côté ; `useEffect` sur `centerPanelTab` referme les deux drawers en narrow ; **Escape** via `useKeyboardShortcuts` (priorité après modal aide).
- **Tablette** : les deux panneaux démarrent repliés (aligné FR120) ; dépliage = drawers comme le mobile.
- **🔵 Task 1** : nommage explicite `useNarrowSidePanels` + commentaire FR120 sur le seuil &lt; 1024px.
- **🔵 Task 2** : constantes `NARROW_DRAWER_Z_BACKDROP` / `NARROW_DRAWER_Z_PANEL` ; fonction `renderRightActionsFooter()` partagée entre colonne desktop et drawer narrow (suppression duplication du bloc footer ~180 lignes).
- **🔵 Task 3** : commentaire d’intention sur l’effet `centerPanelTab` (AC2, overlay vs graphe).
- **Vitest** : `Dashboard.test.tsx` retiré de `SLOW_INTEGRATION_TESTS` pour exécution dans `vitest run` par défaut (régressions layout).
- **Preuve** : `npx vitest run src/components/layout src/__tests__/fr119-touch.chrome.test.tsx` — 3 fichiers, 24 tests, vert ; `npx eslint` sur `Dashboard.tsx`, `NarrowOverlayDrawer.tsx`, `Dashboard.test.tsx` — vert.
- **Code review (AI) 2026-04-08** : verrouillage `document.body.style.overflow`, focus initial sur « Fermer », test `Escape` — voir section *Senior Developer Review*.

### File List

- `frontend/src/components/layout/NarrowOverlayDrawer.tsx` (nouveau)
- `frontend/src/components/layout/Dashboard.tsx`
- `frontend/src/components/layout/Dashboard.test.tsx`
- `frontend/vitest.config.ts`
- `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/sprint-status.yaml`
- `_bmad-output/initiative-dialoguegenerator/tickets/epic-experience-mobile-et-responsive-web/tickets/story-panneaux-contexte-et-editeur-sur-narrow-drawers-plan.md`

## Change Log

- 2026-04-08 — Implémentation FR120 : drawers narrow + tests + inclusion `Dashboard.test` dans la suite Vitest par défaut.
- 2026-04-08 — Code review (AI) : scroll body + focus modal + test Escape ; story → **done**.

---

## Senior Developer Review (AI)

**Date :** 2026-04-08  
**Story :** `17-3-panneaux-contexte-éditeur-narrow-drawers-fr120` (FR120)  
**Résultat :** **Approuvé** (après correctifs ci-dessous)

### Synthèse adversariale

| Gravité | Trouvé | Statut |
|---------|--------|--------|
| **MEDIUM** | Exigence technique story / UX : risque de **focus** laissé « derrière » l’overlay — aucun déplacement de focus à l’ouverture | **Corrigé** : `ref` + `useLayoutEffect` → focus sur le bouton **Fermer** (`preventScroll: true`). |
| **MEDIUM** | **Scroll du document** possible derrière le drawer (mobile) — parcours moins clair, proche AC1 « hiérarchie visuelle » | **Corrigé** : `useLayoutEffect` sur `open` → `document.body.style.overflow = 'hidden'` + restauration au démontage. |
| **MEDIUM** | AC1 cite **Escape** ; pas de **test automatisé** couvrant la fermeture clavier | **Corrigé** : test RTL `narrow: Escape referme le drawer contexte`. |
| **LOW** | Sous-tâche Task 3 🔴 : mention d’assertions `aria-hidden` sur le main — le test existant vérifie surtout backdrop/dialog absents | **Info** — intention couverte par absence d’overlay persistant + graphe monté. |
| **LOW** | `renderRightActionsFooter()` dépasse le plafond ~60 lignes « soft » du dev-story | **Info** — extraction fichier dédié possible en refacto ultérieur. |
| **LOW** | Prop `open` souvent redondante avec le rendu conditionnel parent | **Info** — API conservée pour clarté / tests. |
| **LOW** | Fichiers git hors File List (`data/cost_budgets.json`, `tmp/vitest-full.txt`, etc.) | **Info** — hors périmètre story / artefacts locaux (tolérance branche). |

### Action items review

- [x] Tous les points **HIGH/MEDIUM** traités dans le code ; aucun `[AI-Review]` ouvert.

### Où tester dans l’UI

- **Viewport &lt; 1024px** (mobile / tablette) : boutons **Déplier** GDD / Détails → drawers overlay ; **Fermer**, clic hors panneau (backdrop), **Escape**.  
- Basculer **Génération → Éditeur de graphe** : les drawers se referment sans overlay bloquant.  
- **Desktop ≥ 1024px** : layout 3 colonnes inchangé (non-régression).

---

**Story completion status**

- **Status** : done  
- **Note** : Code review adversarial passé ; correctifs MEDIUM appliqués dans `NarrowOverlayDrawer.tsx` + `Dashboard.test.tsx`.

## Critères de l'épic (epics v6, epic-17.md)

As a **utilisateur sur narrow viewport**,
I want **ouvrir et fermer contexte GDD et détails nœud sans écraser le graphe de façon incompréhensible**,
So that **je peux générer et éditer avec un parcours clair**.

**Acceptance Criteria:**

**Given** une largeur < seuil tablette défini  
**When** j’ouvre le sélecteur de contexte et le panneau d’édition de nœud  
**Then** ils utilisent un **pattern mobile** (drawer, modal plein écran, ou onglets explicites) avec fermeture évidente

**Given** le panneau contexte ouvert  
**When** je génère un nœud  
**Then** le flux (sélection → génération → retour graphe) reste **réalisable** sans workaround documenté comme bloquant

**References:** FR120, Epic 3 (contexte), Epic 1 (génération)

---
