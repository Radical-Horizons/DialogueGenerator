# Responsive Epic 17 — référence détaillée

Référence produit : FR118–121, stories **17.1–17.11**, plans dans `_bmad-output/initiative-dialoguegenerator/tickets/epic-experience-mobile-et-responsive-web/tickets/`. Epic 17 **in-progress** jusqu’à clôture **17.11**.

## Deux axes de mesure

| Axe | Mécanisme | Usage |
|-----|-----------|--------|
| **Viewport** | `useViewportMode()` — mobile &lt;768px, tablette &lt;1024px, desktop ≥1024px | Shell mobile, scène au téléphone (`useScenePhone`) |
| **Conteneur** | `useNarrowInlineSize(seuilPx, options?)` | Colonne, toolbar, rail segmenté, modale — indépendant de la fenêtre |

Largeur d'une colonne ou d'une toolbar → conteneur. Mobile/tablette → viewport (`useSceneBinderLayout`, `useScenePhone`).

## Seuils (`responsiveChrome.ts`)

| Constante | px | Rôle |
|-----------|-----|------|
| `SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX` | 480 | Rail onglets segmentés |
| `GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX` | 640 | Toolbar narrow |
| Modales | 520 | `useNarrowInlineSize(520)` + `modalTypography` |
| Viewport desktop | 1024 | `useViewportMode` → `desktop` |
| Viewport mobile | 768 | `useViewportMode` → `mobile` |

**Tokens** : `segmentedTabTypography`, `generationPanelChrome`, `graphToolbarChrome`, `modalTypography`, `shellSafeAreaCssVars`.

**Tactile** : `TOUCH_TARGET_MIN_PX` (44) dans `constants.ts` ; `graphToolbarChrome.touchMinPx`.

**Stratégie** : bascule narrow/confort en JS + hook (pas `@container` seul) — parité runtime / Vitest.

## Patterns par zone

| Zone | Pattern |
|------|---------|
| Shell | `SceneShell` : `useSceneBinderLayout`, `useScenePhone` |
| Onglets | `Tabs` (segmentés) |
| Toolbar graphe | `GraphEditorHeader` + `useGraphToolbarLayoutMode` (17.10) ; `measureParentClientWidth: true` ; `useGraphToolbar` |
| Catalogue de templates | `generationPanelChrome` selon `isNarrow` |
| Modales | ref + `useNarrowInlineSize(520)` + `modalTypography` |
| Graphe | `GRAPH_VIEWPORT_INTERACTION_OPTIONS` — garder pan/zoom/pinch |
| Clic droit | `useGraphContextMenuLongPress` ou menu visible |
| Montage tardif | Hook dans composant qui monte le DOM ou callback ref 17.8 |
| Clavier narrow | `useShellKeyboardFocusScroller` + scroller `MainLayout` ; scène : `useKeepFieldAboveKeyboard` |
| Safe areas | `shellSafeAreaCssVars` + `App.css` (`env` via variables CSS) |
| Layout narrow | Deux layouts explicites — pas seulement `overflow: hidden` |

## Epic 17 → ancrages tests

| Story | Exigence | Ancrages |
|-------|----------|----------|
| 17.1 FR118 | Pas de scroll horizontal document | `MainLayout` |
| 17.2 FR119 | 44px, pan/zoom, équivalent clic droit | `fr119-touch.chrome.test.tsx`, `graphViewportInteraction.ts`, `useGraphContextMenuLongPress` |
| 17.3 FR120 | Drawers &lt;1024, fermeture | `NarrowOverlayDrawer` |
| 17.4 | Clavier + safe areas | `useShellKeyboardFocusScroller`, `index.html` |
| 17.5 FR121 | PWA | `npm run test:e2e:pwa` si manifest/SW |
| 17.6 | Typo/densité | `responsiveChrome.ts` |
| 17.8 | Callback ref hook | `useNarrowInlineSize.test.tsx` |
| 17.9 | Extraction UI toolbar | sous-composants ; tests toolbar existants |
| 17.10 | Hook layout binaire | `useGraphToolbarLayoutMode` + tests contrat (640px) |
| 17.11 | Hardening tests | `GraphEditorHeader.saveStatusMount.test.tsx`, fixture partagée, preuve UI |

Coordination : Epic 14 (ARIA), Epic 12 (raccourcis desktop), `graph_editor.md` + `mergeNodeFormIntoStoreData`.

## Pièges

- Graphe : `GraphEditor` reste monté hors vue Graphe (`display: none`), il charge et enregistre
- `whiteSpace: nowrap` + padding fixes → overflow horizontal

## Checklist nouveau chrome

1. Axe + seuil
2. Tokens comfortable/narrow
3. Touch 44px ou variante documentée + test
4. Libellés : `title` / ellipsis
5. Drawer/modale : fermeture + focus
6. Tests narrow + confort
7. Preuve UI si visible
