---
title: 'Story 20.5, lot D — Classeur en rail et en tiroir, CTRL+\, drapeau du panneau de droite'
type: 'feature'
created: '2026-12-03'
status: 'done'
baseline_commit: 'a0b1e8690ee66f38501295357d939f980e13d1e7'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/README.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L'enveloppe `/scene` (lots A–C) n'existe qu'en largeur de bureau : classeur fixe à 252 px, aucun repli, rien sous 1280 px (README § 12) ; CTRL+\ n'y fait rien ; le panneau de droite (inspecteur, `NodeEditorPanel`) n'est derrière aucun drapeau, donc son retrait (20.15) ne pourra pas se mesurer (A14).

**Approach:** Dernier lot de 20.5 : classeur repliable à la main en rail, rail par défaut entre 1024 et 1280 px, tiroir sous 1024 px ; enveloppe sans débordement à 768 et 375 px ; CTRL+\ replie classeur et fiche ; drapeau `uiLayoutStore.legacyInspector` (vrai par défaut) qui garde l'inspecteur monté dans la scène, avec un compteur local d'ouvertures de l'édition de nœud.

## Boundaries & Constraints

**Always:**
- Seuils du README § 12, sur la largeur de la fenêtre : ≥ 1280 classeur ouvert (252 px) ; 1024–1280 rail ; < 1024 tiroir. Charte et tokens `var(--dg-…)` des lots A–C.
- Rail (48 px) : bouton « Ouvrir le classeur » et « + » Nouvelle scène (écrivain seul). Bouton « Replier le classeur » en tête du classeur ouvert. Cibles ≥ 24 px, ≥ 44 px sous 1024 px.
- Repli à la main mémorisé (`localStorage`, lu en try/catch) au-dessus de 1280 px ; sous 1280, ouvrir le rail vaut pour la session et se perd au changement de palier.
- Tiroir (< 1024) : bouton « Classeur » en tête de l'en-tête ; panneau par-dessus la scène avec voile ; ÉCHAP, clic sur le voile ou choix d'une scène le ferment ; focus dans le tiroir à l'ouverture, rendu au bouton à la fermeture, piégé tant qu'il est ouvert.
- < 768 px : aucun défilement horizontal de la page. Recherche de l'en-tête réduite à une icône (nom accessible inchangé) ; barre d'état réduite à ENREGISTRÉ, PROBLÈMES, MODÈLE et « ? » ; barre de vue qui défile seule si elle déborde.
- CTRL+\ (`event.code === 'Backslash'`, aussi depuis un champ) : classeur en rail (en tiroir : fermé) et fiche masquée (décidé : un clic sur le rail ramène le classeur) ; second appui = état d'avant. Jusqu'à 20.16, qui en fait le mode Focus.
- `legacyInspector` : vrai par défaut, forçable à faux par `localStorage` `ui.legacyInspector = '0'` (sans bouton, comme `textCardsPrototype`). Faux ⇒ `GraphInspector` non monté en `mode="scene"`. Chaque passage de l'inspecteur en édition (`openNodeEditor`, toutes routes) incrémente `ui.legacyInspectorOpens` : `{ count, lastOpenedAt }` (ISO).
- Lien « OUVRIR DANS LA SCÈNE » aussi dans la barre étroite du graphe (masqué jusqu'ici, spec 5a B8).
- `npm run test:e2e:pwa` vert ; Vitest sur la matrice ; `deferred-work.md` purgé de l'entrée du lot D ; story `done`.

**Never:**
- Lecture seule de `NodeEditorPanel` / `UnityDialogueEditor` et tests A, B, C de 18.3 (décidé) : rien à coder ici ; la règle n'a d'objet qu'avec un champ in-situ en service, qui arrive en 18.5b, dont les critères (`epic-18.md`, 18.5b, 18.6, 18.7) la portent avec ses tests. L'entrée de `deferred-work.md` en sort avec un renvoi à 18.5b.
- Script, Jouer, graphe tactile (20.6, 20.24, 20.18), mode Focus complet et thème (20.16), drapeau à faux (20.9).
- Toucher `/`, `/graph-editor`, `Dashboard` (son CTRL+\ reste celui du mode écriture), l'export, un appel LLM.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Bureau | 1440 px | classeur 252 px ; « Replier » → rail ; rechargement → rail |
| Portable | 1100 px | rail ; « Ouvrir » → classeur ; passage à 1300 px → préférence mémorisée |
| Tablette | 900 px | ni classeur ni rail ; « Classeur » → tiroir ; ÉCHAP → fermé, focus sur « Classeur » |
| Téléphone | 375 px | `scrollWidth ≤ innerWidth`, en-tête et barre d'état sur une ligne |
| CTRL+\ | 1440 px, fiche visible | rail + fiche masquée ; de nouveau → classeur et fiche |
| Drapeau faux | `ui.legacyInspector='0'` | scène sans inspecteur ; `/graph-editor` inchangé |
| Compteur | « éditer » d'un nœud | `count + 1`, `lastOpenedAt` posé ; stockage indisponible → aucune erreur |

</frozen-after-approval>

## Code Map

- `frontend/src/store/uiLayoutStore.ts` -- ajouter `legacyInspector` (+ `readStoredFlag` inversé : défaut vrai) et `recordLegacyInspectorOpen()` ; ne pas toucher `writingMode`.
- `frontend/src/components/scene/shell/SceneShell.tsx` -- état de repli (`binderMode`: `open` | `rail` | `drawer`), CTRL+\ par `useKeyboardShortcuts` ou écouteur `keydown`, fiche masquée ; `useMediaQuery('(min-width: 1280px)')`, `'(min-width: 1024px)'`, `'(min-width: 768px)'` (`hooks/useMediaQuery.ts`).
- `components/scene/shell/SceneBinder.tsx` (aside 252 px, l. 76-235) -- bouton Replier ; variante rail (`SceneBinderRail`, nouveau) ; contenu réutilisé dans le tiroir.
- `components/scene/shell/SceneHeader.tsx` -- bouton « Classeur » sous 1024 ; recherche en icône sous 768.
- `components/scene/shell/SceneStatusBar.tsx` (l. 50-117) -- prop `compact` (< 768).
- `components/scene/shell/SceneViewBar.tsx` -- `overflowX: 'auto'` sur la rangée.
- `components/graph/GraphEditor.tsx` (l. 162 `openNodeEditor`, l. 634 `GraphInspector`) -- compteur ; montage conditionné en `isScene`.
- `components/graph/GraphEditorHeader.tsx` (l. 357-364, branche étroite) -- `OpenInSceneLink` / `ScenesHomeLink`.
- Réutiliser : piège à focus existant s'il y en a un (`grep useFocusTrap`), sinon celui de `StatusBarPopover.tsx`.

## Tasks & Acceptance

**Execution:**
- [x] `store/uiLayoutStore.ts` + test -- drapeau, compteur, stockage indisponible.
- [x] `components/scene/shell/` -- rail, tiroir, en-tête, barre d'état compacte, CTRL+\ ; `SceneShell.test.tsx` / `SceneStatusBar.test.tsx` par ligne de la matrice (media queries simulées).
- [x] `components/graph/GraphEditor.tsx`, `GraphEditorHeader.tsx` -- drapeau, compteur, lien étroit ; tests.
- [x] `deferred-work.md` -- retirer l'entrée du lot D ; `sprint-status.yaml` -- story `done`.

**Acceptance Criteria:**
- Given une scène ouverte à 1440, 1024, 768 et 375 px, then aucun défilement horizontal de la page et le graphe garde toute la largeur restante.
- Given le tiroir ouvert, when on tabule, then le focus reste dans le tiroir.

## Implementation Notes

- Disposition : `scene/shell/useSceneBinderLayout.ts` (paliers, repli mémorisé `ui.sceneBinderCollapsed`, ouverture de session perdue au changement de palier, CTRL+\ en état séparé qui ne touche pas la préférence). Rail : `SceneBinderRail.tsx` ; tiroir : `SceneBinderDrawer.tsx` (piège à focus écrit ici : aucun `useFocusTrap` dans le dépôt, et `StatusBarPopover` ne piège pas).
- CTRL+\ : `event.code === 'Backslash'`, ou le caractère `\` quand l'événement n'a pas de code (le navigateur intégré en envoie un sans code).
- Sous 1024 px, le bouton « Classeur » remplace la marque et le fil se raccourcit en « SCÈNES » (nom accessible inchangé) : à 768 px la marque chevauchait la recherche.
- Barre de vue qui défile (< 768) : `overflow-x: auto` coupait le menu « Actions ▾ » (position absolue) ; dans la scène il passe en position fixe sous son bouton (`GraphActionsDropdown`, prop `fixedMenu`).
- Compteur : un passage en édition compte une fois par nœud — la sélection et la demande d'édition appellent toutes deux `openNodeEditor` pour un même geste.

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- B5/E5/V-autre (compteur incrémenté sans inspecteur monté : drapeau faux ou graphe étroit) · medium · patch — fausserait la mesure de 20.15.
- B1/E7 (popovers PROBLÈMES 394 px et MODÈLE 300 px, alignés à gauche, débordent à 375 px) · medium · patch.
- E1/E2/B9 (tiroir resté ouvert sous Réglages, « + » ou la palette : son piège TAB et son ÉCHAP volent la main à la fenêtre du dessus) · medium · patch.
- E6/B9 (CTRL+\ tenu : `event.repeat` non ignoré, la disposition clignote) · low · patch — correction directe.
- B3 (CTRL+\ absent de « ? RACCOURCIS », aide générée depuis la table) · medium · patch.
- B4 (après CTRL+\ puis « Ouvrir le classeur », la fiche reste masquée sans retour visible) · medium · patch — le rail sort du repli complet.
- B6/E4/V-autre (menu Actions fixe figé quand la barre de vue défile ou la fenêtre change) · low · patch — fermeture au défilement et au redimensionnement.
- V2 (placement du menu fixe non testé : `getBoundingClientRect` nul dans jsdom) · low · patch — test avec rectangle simulé.
- B11/B14 (deux repères « Classeur » dans le tiroir ; `aria-keyshortcuts="Escape"` sur le bouton au lieu du dialogue) · low · patch — corrections directes.
- B13 (test du compteur qui laisse `nodeEditRequest` posé) · low · patch.
- B7 (borne du menu sur 220 px fixes alors que c'est un `minWidth`) · low · rejeté — les entrées tiennent dans 220 px ; mesurer ajouterait une branche pour un cas non observé.
- B8 (menu fixe aussi au-dessus de 768 px) · false · rejeté — même position sous le bouton, sans effet visible.
- B10 (fond du tiroir non `inert`, curseur virtuel d'un lecteur d'écran) · medium · defer — piège TAB livré ; `inert` sur l'enveloppe se traitera avec les tiroirs de 380 px (20.25) qui partagent le besoin.
- B12 (spec : statut, journaux vides, « Never » `/graph-editor` contre le lien étroit exigé) · false · rejeté — tenue du workflow ; le lien étroit est une exigence explicite de « Always ».
- B15 (compteur qui garde un `count` négatif ou fractionnaire saisi à la main) · low · rejeté — seule une édition manuelle du stockage le produit.
- E3 (tiroir fermé par élargissement de la fenêtre : le bouton « Classeur » disparaît, focus sur `body`) · low · rejeté — redimensionner tiroir ouvert est rare ; un repli de focus ajoute une branche.
- E8 (768–1023 px : barres non réduites, éléments rognés) · maybe-false · rejeté — à vérifier par la preuve au navigateur à 768 et 1024 px (`scrollWidth`, éléments visibles).
- V1 (aucun test automatisé de `scrollWidth ≤ innerWidth`) · medium · rejeté — la CI ne lance aucun e2e fonctionnel (epic 20, même tri que le lot A, B3) ; mesuré au navigateur intégré aux quatre largeurs.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck`, `npm run test:e2e:pwa` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm` : captures à 1440, 1024, 768, 375 px ; rail, tiroir, CTRL+\ ; `npm run dev:stop`.

**Résultats (après correctifs de revue) :** `test:premerge` vert (pytest 2 924 passés, ESLint 0, Vitest 382 fichiers / 2 593 tests), typecheck zéro, `test:e2e:pwa` 1 passé. Navigateur intégré, invité : `scrollWidth = innerWidth` à 1440, 1024, 768 et 375 px ; classeur ouvert, rail, tiroir (focus entré puis rendu à « CLASSEUR » à ÉCHAP), CTRL+\ aller-retour. Vue écrivain couverte en Vitest seulement.
