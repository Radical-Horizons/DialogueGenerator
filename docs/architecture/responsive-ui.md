# UI responsive et PWA (Epic 17)

**Statut** : livré (FR118–121, stories 17.1–17.8).  
**Source de vérité code** : `frontend/src/theme/responsiveChrome.ts`, hooks sous `frontend/src/hooks/`, shell dans `frontend/src/components/scene/shell/` et `components/layout/`.

Ce document décrit l’architecture responsive du frontend React. Pour le suivi produit détaillé, voir `_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-17.md` et les plans de `_bmad-output/initiative-dialoguegenerator/tickets/epic-experience-mobile-et-responsive-web/`.

---

## Deux axes de mesure

Le layout ne repose pas uniquement sur des media queries CSS. Deux mécanismes complémentaires pilotent le chrome :

| Axe | Mécanisme | Usage typique |
|-----|-----------|---------------|
| **Viewport** | `useViewportMode()` — mobile &lt;768px, tablette &lt;1024px, desktop ≥1024px | Classeur et tiroirs de la scène, clavier logiciel mobile, shell |
| **Conteneur** | `useNarrowInlineSize(seuilPx, options?)` — `ResizeObserver` + mesure `readLayoutWidthPx` | Canvas du graphe, modales |

**Pourquoi JS et non `@container` seul** : parité entre le navigateur et Vitest/jsdom, où les container queries et `cqw` sont peu fiables. Les tokens de `responsiveChrome.ts` restent la source unique des seuils et densités.

---

## Seuils principaux

| Constante (`responsiveChrome.ts`) | px | Rôle |
|-----------------------------------|-----|------|
| `GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX` | 640 | Chrome du canvas du graphe (minimap) |
| Modales | 520 | `useNarrowInlineSize(520)` + `modalTypography` |
| Viewport desktop | 1024 | `useViewportMode` → `desktop` |
| Viewport mobile | 768 | `useViewportMode` → `mobile` |

**Cibles tactiles** : `TOUCH_TARGET_MIN_PX` (44) dans `frontend/src/constants.ts` ; `graphToolbarChrome.touchMinPx` pour la toolbar graphe.

---

## Layout shell (`SceneShell`)

- `useSceneBinderLayout` place le classeur selon la largeur ; `useScenePhone()` (< 768px) est la seule source de l'écran téléphone de la scène.
- Tiroirs de 380 px, jamais au téléphone ; classeur en tiroir sous 1024px. Un seul ouvert à la fois, classeur compris (`store/drawerStore.ts`) ; élargir la fenêtre ferme celui du classeur.
- Clavier logiciel : la palette s'arrête au-dessus de lui (`useVisualViewportBottomInsetPx`) ; un champ de la scène s'y garde par `useKeepFieldAboveKeyboard`.
- `shellSafeAreaCssVars` + `App.css` : marges `env(safe-area-inset-*)` via variables CSS (évite `env()` inline rejeté par jsdom).

---

## Patterns par zone

| Zone | Fichiers clés | Pattern |
|------|---------------|---------|
| Écrans hors scène | `AppPageShell.tsx`, `AppSideColumn.tsx`, `AppNavFooter.tsx` (`components/layout/`) | `useAppPageSize()` : sections empilées en tête de page sous 1024 px, en-tête resserré sous 768 px |
| Toolbar graphe | `GraphEditorHeader.tsx`, `useGraphToolbar.ts` | Une seule rangée au-dessus du canvas, à toute largeur ; tailles : `graphToolbarChrome` |
| Modales | Divers | `ref` + `useNarrowInlineSize(520)` + `modalTypography` |
| Graphe tactile | `graphViewportInteraction.ts`, `useGraphContextMenuLongPress` | Pan/zoom/pinch conservés ; équivalent clic droit par appui long |
| Montage tardif DOM | `useNarrowInlineSize.ts` | **Callback ref** (story 17.8) : `ResizeObserver` s’attache quand le nœud apparaît (onglet inactif, drawer) |

---

## PWA (story 17.5)

Installabilité **sans** mode offline-first.

| Élément | Emplacement |
|---------|-------------|
| Manifeste | `frontend/public/manifest.webmanifest` (source de vérité) |
| Plugin Vite | `vite-plugin-pwa` dans `frontend/vite.config.ts` |
| Icônes | `frontend/public/icons/` (PNG 192/512 ; SVG sources via `frontend/scripts/generate-pwa-icons.mjs`) |
| Lien HTML | `frontend/index.html` — `rel="manifest"` |

**Comportement** :

- `registerType: 'autoUpdate'`, `injectRegister: 'auto'`.
- **Dev** : PWA désactivée (`devOptions.enabled: false`) pour éviter les pièges de cache.
- **Workbox** : `/api` exclu du cache (`navigateFallbackDenylist`, handler `NetworkOnly`) — le backend reste dynamique.

**Vérification** :

```bash
# Vitest (manifest, index.html, config Vite)
cd frontend && npx vitest run src/__tests__/pwa.*.test.ts --reporter=dot

# E2E installabilité (build + preview sur :4173)
npm run test:e2e:pwa
```

Config Playwright dédiée : `playwright.pwa.config.ts` (non incluse dans `npm run test:e2e:verify`).

---

## Tests et preuve

### Vitest ciblé (T1)

| Domaine | Fichiers exemple |
|---------|------------------|
| Scène, téléphone | `components/scene/shell/*.test.tsx` |
| Hook conteneur | `useNarrowInlineSize.test.tsx` |
| Toolbar graphe | `GraphEditorHeader.test.tsx` |
| Tactile FR119 | `GraphCanvas.touchLongPress.test.tsx`, `fr119-touch.chrome.test.tsx` |
| PWA | `src/__tests__/pwa.*.test.ts` |

### Preuve UI manuelle

1. `npm run dev`
2. Redimensionner à **≥320px** de large (DevTools device mode).
3. Vérifier : pas de scroll horizontal document, drawers &lt;1024px, barre du graphe sur une rangée.

Référence agents : `.claude/skills/dialogue-frontend/SKILL.md` et `.claude/rules/responsive_frontend.md`.

---

## Checklist — nouveau chrome responsive

1. Choisir l’axe (viewport vs conteneur) et le seuil — réutiliser `responsiveChrome.ts`.
2. Ajouter ou étendre les tokens `comfortable` / `narrow` (pas de magic numbers dispersés).
3. Respecter 44px tactile ou documenter une variante.
4. Libellés longs : `title` + ellipsis.
5. Drawer/modale : fermeture clavier + focus trap.
6. Test Vitest narrow + confort ; preuve navigateur si changement visible.
7. Desktop ≥1024 : ne pas régresser la mise en page.

---

## Pièges connus

- **`whiteSpace: nowrap` + padding fixes** → overflow horizontal en narrow.
- **Graphe** : `GraphEditor` reste monté hors de la vue Graphe (`display: none`) ; c'est lui qui charge et enregistre.
- **Stale closure** : dans les callbacks store, préférer `useRef` pour lire l’état courant.
