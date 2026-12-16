---
title: Story 18.5a — Champ d'écriture de la réplique, seul, testé hors graphe
type: feature
ticket: 5a
created: '2026-12-03'
status: done
baseline_revision: 8e1db97bc4dd7053f29258a0467f7a429739757f
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md'
- '{project-root}/docs/design/refonte-scene/Carte.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** l'écriture in-situ (18.5b, 18.6, 18.7) a besoin d'un champ unique, sûr et accessible ; aujourd'hui seul existe le `CardTextEditor` du prototype 20.2, contrôlé, sans projection du clic, sans libellé ni mode lecture seule.

**Approach:** un composant `DialogueLineField` livré seul (story 18.5a, `epic-18.md` l. 345-404) : la réplique en lecture (`DialogueLineText`), un clic y monte un `<textarea>` non contrôlé auto-grandissant, curseur projeté sur la chaîne brute par les positions des blocs de `parseDialogueLine` ; chaque frappe part au store. Testé en Vitest/RTL, monté nulle part.

## Boundaries & Constraints

**Always:** D4 (`<textarea>`, jamais `contentEditable`, toute la réplique en brut avec ses `*…*`) ; un seul clic pose le curseur (pas de règle des deux clics) ; aucune écriture sans frappe ; chaque frappe → `updateNode` synchrone, une seule clé changée (`data.line`), sans brouillon local ; `data-store-undo` + `nodrag nopan nowheel` ; ÉCHAP garde le texte, sort du champ, rend le focus au conteneur et `stopPropagation` ; valeurs du board `Carte` (l. 33-40) via `redesignTokens`.

**Never:** monter le champ dans `DialogueNode`, `TextCardNode` (le `CardTextEditor` du prototype reste tel quel, remplacé en 18.5b) ou le Script ; toucher au store, à l'export ou au backend ; verrouiller `NodeEditorPanel` (18.5b) ; `title` (infobulle) sur la zone de texte.

## I/O & Edge-Case Matrix

| Scénario | Entrée / état | Comportement attendu |
|---|---|---|
| Clic dans la parole | `*Il se lève.*\n\n« Oui. »`, clic après « Ou » | champ monté, curseur à `line.indexOf('Oui') + 2` |
| Clic dans une didascalie | même ligne, clic après « Il » | curseur à 3 (après `*Il`) |
| Clic hors texte (marge) | sélection hors segment | curseur en fin de réplique |
| Sortie sans frappe | monter, ÉCHAP | aucun appel à `updateNode` |
| Undo du store | taper, `undo()` | le champ montre le texte restauré, curseur par `placeCaretAfterRestore` |
| Réplique vide | `line: ''` | lecture : placeholder cliquable ; champ : `placeholder` |
| Lecture seule | `readOnly` (invité, playthrough, aperçu) | texte rendu, aucun champ, aucun curseur texte, clic sans effet |

</frozen-after-approval>

## Code Map

- `frontend/src/utils/dialogueLineBlocks.ts` -- `parseDialogueLine` : blocs `{kind, start, end, textStart, textEnd, text}` en UTF-16 ; `block.text === line.slice(textStart, textEnd)`.
- `frontend/src/components/shared/DialogueLineText.tsx` -- rendu en lecture, un `<span data-segment>` par bloc visible ; y ajouter `data-text-start={block.textStart}` pour la projection (seul changement).
- `frontend/src/components/graph/nodes/TextCardNode.tsx:89-158` -- `CardTextEditor` : modèle pour la synchro store → DOM (`shownLineRef`/`typedLineRef`, `placeCaretAfterRestore`), l'auto-hauteur et ÉCHAP. Ne pas modifier.
- `frontend/src/store/slices/nodeSlice.ts:659` -- `updateNode` : sans `document`+`layout`, `updateDialogueNodeDirectly` remplace `data` entier (l. 297) ; écrire donc `{data: {...dataCourante, line}}` lu par `getState()` à la frappe (une seule clé changée, `changedFieldKeys` l. 509 ; regroupement d'undo de 18.4 préservé). Garde-fou 3 : jamais d'une copie périmée.
- `frontend/src/hooks/useKeyboardShortcuts.ts:95-140` -- `STORE_UNDO_ATTRIBUTE`, registre global sur `window` ; `escape` y tire depuis un champ, `delete` y est bloqué dans un `textarea`.
- `frontend/src/utils/restoredCaret.ts` -- `placeCaretAfterRestore`.
- `frontend/src/theme/redesignTokens.ts` / `tokenValues.ts` -- `redesignText.dialogue`/`muted`, `redesignAccent.base`/`text`, `redesignFont.serif`/`mono`, `redesignRadius.control`.

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/components/shared/DialogueLineText.tsx` -- attribut `data-text-start` sur chaque segment -- ancre de projection du clic.
- [x] `frontend/src/components/scene/DialogueLineField.tsx` -- props `nodeId`, `readOnly`, `label?`, `maxHeight?`, `onEditingChange?(editing)` ; lit `line` dans `useGraphStore` par sélecteur ; lecture ↔ écriture ; projection du clic (`window.getSelection()` → segment `[data-text-start]` → `textStart + offset`) ; mention « TEXTE BRUT · ÉCHAP POUR SORTIR » liée par `aria-describedby` ; `onContextMenu` et `onDoubleClick` stoppés pour garder le menu natif et la sélection de mot -- le composant unique d'écriture (A2).
- [x] `frontend/src/components/scene/DialogueLineField.test.tsx` -- matrice I/O ; espion `updateNode` (0 appel sans frappe, 1 par frappe avec la seule clé `data.line`, `choices[].targetNode` préservé) ; ÉCHAP (texte gardé, focus au conteneur, écouteur `window` non appelé) ; Backspace/Suppr avec un raccourci `delete` enregistré par `useKeyboardShortcuts` : jamais appelé ; CTRL+Z/CTRL+Y via `undo()`/`redo()` du store ; collage texte plat ; rôle et nom accessibles ; `onEditingChange` ; aucun `title`.

**Acceptance Criteria:**
- Given le composant monté dans un test, when on clique une fois dans le texte rendu, then le `<textarea>` a le focus, toute la réplique brute, et le curseur à la position projetée.
- Given une frappe, when elle a lieu, then le store contient la nouvelle réplique avant la fin du gestionnaire (≤ 100 ms, ADR-006), sans autre champ modifié.
- Given `readOnly`, when on clique, then aucun champ n'est monté.

## Implementation Notes

- 2026-12-03 : les trois tâches sont faites. T2 vert (pytest 2919 tests, Vitest 367 fichiers et 2447 tests), lint et typecheck à zéro.
- Choix laissés ouverts par la spec : le collage passe par `setRangeText` en `text/plain`, CRLF ramené à LF. Entrée et F2 ouvrent le champ depuis la lecture. Le fond du champ est `redesignSurface.panel`, aucun token ne valant `#1a1a20`. Lecture et écriture partagent la même boîte, pour que le texte ne bouge pas. Un clic avec Maj est laissé à l'hôte.
- Limite connue : la projection du clic suppose que le navigateur a replié la sélection au point cliqué quand l'événement `click` arrive. C'est le cas dans Chromium et Firefox, mais jsdom n'est pas un navigateur : la preuve en navigateur revient à 18.5b, qui montera le champ.

## Spec Change Log

## Review Triage Log

Passe 1 (2026-12-03). Sources : BH, relecture à l'aveugle ; ECH, cas limites ; VG, trous de vérification.

| # | Source | Constat | Verdict | Preuve / route |
|---|---|---|---|---|
| 1 | VG | Le test CTRL+Z tape en fin de texte : `caretAfterRestore` vaut alors `line.length`, là où jsdom met déjà le curseur | medium | Vrai : retirer `placeCaretAfterRestore` laisse le test vert. Patch : taper au milieu |
| 2 | VG, BH | Maj+clic, F2 et l'ancre posée sur l'élément ne sont pas testés | low | Vrai. Patch : tests Maj+clic et F2 ; l'ancre sur l'élément reste couverte par la fin de réplique |
| 3 | VG, ECH, BH | `readOnly` qui passe à vrai pendant l'écriture laisse `editing` vrai ; le champ revient ensuite sans focus | medium | Confirmé : rien ne remet `editing` à faux. Patch |
| 4 | VG, ECH | Réplique faite d'espaces : la lecture est vide, sans texte indicatif | low | `visibleDialogueBlocks` ne renvoie rien. Patch |
| 5 | ECH | Réplique stockée avec CRLF : la valeur du textarea diverge au montage | low | Rejeté : aucun CR dans les données (mesure de 20-1) ; il faudrait une garde de plus |
| 6 | ECH, BH | Une sélection à la souris en lecture ouvre le champ et perd la sélection | medium | Dans un navigateur, la sélection à la souris se termine par un `click`. Patch : reporter la plage |
| 7 | ECH | Démonté en pleine écriture, le composant n'envoie pas `onEditingChange(false)` | low | Rejeté : c'est l'hôte qui démonte, il le sait déjà |
| 8 | ECH | ÉCHAP pendant une composition IME ferme le champ | low | Rejeté : cas rare, il faudrait une garde de plus |
| 9 | ECH | Nœud supprimé pendant la frappe : les frappes se perdent | low | Rejeté : l'hôte démonte le champ avec le nœud |
| 10 | ECH, BH | Changer `nodeId` avec le champ ouvert fait écrire dans l'autre nœud | medium | Confirmé : `editing` survit au changement de `nodeId`. Patch |
| 11 | ECH | Largeur du conteneur modifiée sans changer le texte : hauteur périmée | low | Rejeté : il faudrait un `ResizeObserver`, et rien ne monte le composant aujourd'hui |
| 12 | ECH | Collage sans `text/plain` : rien ne se passe | false | Un textarea ne colle rien d'autre que du texte ; ignorer est le comportement natif |
| 13 | BH | Après ÉCHAP, le focus va au conteneur sans gestionnaire de touches : Entrée ne rouvre pas le champ | medium | Confirmé : `onReadKeyDown` est sur la `div` intérieure. Patch : rendre le focus à l'élément de lecture |
| 14 | BH | `aria-label` sur une `div` sans rôle | low | ARIA ne permet pas `aria-label` sur un élément générique. Patch : `role="button"` |
| 15 | BH | Réplique vide en lecture seule : boîte vide | low | Contredit la règle « un état vide parle ». Patch : « Réplique vide » |
| 16 | BH | Un clic dans la marge envoie le curseur en fin de réplique | false | C'est le comportement voulu (matrice, ligne « Clic hors texte ») |
| 17 | BH | Avec `maxHeight`, la lecture défilée ouvre le champ remonté en haut | medium | Vrai avec `preventScroll` : le curseur sort de la vue. Patch : reporter `scrollTop` |
| 18 | BH | Le test « curseur survit au re-render » ne provoque aucun re-render | medium | Le sélecteur rend la même chaîne, donc le composant mémoïsé ne se re-rend pas. Patch |
| 19 | BH | Composition IME : `updateNode` à chaque état intermédiaire | low | Rejeté : ces frappes sont regroupées dans la même étape d'annulation (18.4), sans dommage |
| 20 | BH | Test `data-text-start` sans espaces de bordure | low | Patch : un cas avec espaces |
| 21 | BH | Valeurs de style en dur, hors de l'échelle d'espacement | false | Valeurs du board `Carte` (l. 35 et 40), qui prime sur la charte |
| 22 | BH | Mention en capitales dans le source, lue lettre à lettre | low | Patch : casse de phrase et `textTransform` |
| 23 | BH | `React.ClipboardEvent` global ; commentaire « seul écrivain » faux avant 18.5b | low | Patch, correction directe |

## Design Notes

Projection : au clic, la sélection native est déjà repliée au point cliqué. `anchorNode` → `closest('[data-text-start]')` ; l'offset est l'`anchorOffset` du nœud texte (le segment n'a qu'un nœud texte, `block.text`), donc `caret = textStart + anchorOffset`, retours à la ligne internes compris. Sinon : fin de réplique. Les espaces de bordure et les `*` ne sont pas rendus : un clic en fin de segment tombe sur `textEnd`, avant le `*` fermant.

Hôte : `onEditingChange` permet à la carte (18.5b) d'afficher « EN ÉCRITURE » ; le composant n'affiche que la mention sous le champ.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/scene/DialogueLineField.test.tsx src/components/shared/DialogueLineText.test.tsx src/components/graph/nodes --reporter=dot` -- vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur
- `npm run test:premerge` -- vert avant la PR

## Critères de l'épic (epics v6, epic-18.md)

As a **auteur de dialogues**,
I want **un champ d'écriture unique, sûr et accessible, avant de le poser dans la carte et dans le Script**,
So that **l'écriture in-situ se construise sans attendre la nouvelle géométrie de la carte**.

**Objectif US :** découpage du 2026-11-20 (readiness, B1 et C3). Le composant est livré **seul**, testé en Vitest/RTL hors graphe ; il n'est monté ni dans `DialogueNode` ni dans le Script (c'est 18.5b, en tranche 2). Après 20.1, dont il utilise `parse` et les positions `start`/`end`. Le README de la refonte (§ 7 « Champ d'écriture », § 8) et le board `Carte` font foi.

**Acceptance Criteria:**

**Given** le composant
**When** il est implémenté
**Then** c'est un **`<textarea>` auto-grandissant non contrôlé** (D4), pas un `contentEditable`
**And** coller depuis un traitement de texte insère du **texte plat**
**And** la position du curseur survit au re-render provoqué par la frappe

**Given** une réplique mise en forme (blocs de `parse`, didascalies `*…*`)
**When** on entre dans le champ
**Then** **toute la réplique** passe en texte brut avec ses `*…*` (D4, README § 7 et § 8, architecture A3)
**And** à la sortie, elle redevient mise en forme (`DialogueLineText` sur `parse`)
**And** quitter le champ **sans frappe** n'écrit rien (aucun `updateNode` : test avec espion, P0 du plan de test)

**Given** un clic à un endroit du texte rendu
**When** le champ se monte
**Then** **un seul clic** pose le curseur à la position correspondante dans le texte brut, projetée par les positions `start`/`end` des blocs de `parse` (story 20.1) — retours à la ligne des didascalies compris
**And** le champ monté dit « TEXTE BRUT · ÉCHAP POUR SORTIR » et la carte « EN ÉCRITURE » (board `Carte`)
**And** la règle des deux clics de D1 ne s'applique pas (README § 8 et board `Carte` font foi)

**Given** une frappe
**When** elle est enregistrée
**Then** la valeur part au store en **≤ 100 ms** (ADR-006) par un patch mono-champ (`updateNode(id, {data:{line}})`, garde-fou 3), sans brouillon local

**Given** `Échap` dans le champ
**When** il est pressé
**Then** la saisie est conservée, le focus quitte le champ et revient à son conteneur, et l'événement est `stopPropagation` (D2)

**Given** `Ctrl+Z` / `Ctrl+Y` dans le champ
**When** ils sont pressés
**Then** l'annulation et le rétablissement du store s'appliquent (story 18.4), et le champ affiche le texte restauré

**Given** le pointeur dans le champ
**When** on sélectionne, fait un clic droit, double-clique, survole ou tourne la molette
**Then** la sélection ne déplace rien (`nodrag`), la molette fait défiler sans zoomer (`nowheel`), le clic droit ouvre le menu natif, le double-clic sélectionne un mot, aucune infobulle ne s'affiche au-dessus du texte (garde-fou 7)
**And** `Backspace` / `Suppr` effacent un caractère, jamais le nœud — test de régression explicite

**Given** une session invité, le mode playthrough ou l'aperçu de dialogue
**When** le composant est rendu
**Then** aucun champ n'est monté : le texte est rendu en lecture, sans affordance d'édition (`isGuest` passé en propriété)

**Given** un champ vide
**When** il est rendu
**Then** il porte un placeholder qui dit ce qui s'y écrit (UX-DR10)

**Given** un lecteur d'écran (NVDA sous Windows)
**When** le focus entre dans le champ
**Then** il porte un rôle et un nom accessibles (UX-DR8)

**Dimensionnement :** 1,5 session (estimation).

**References:** FR122, FR126, NFR-P4, NFR-R3, NFR-A3, ADR-006, UX-DR8, UX-DR10, D2, D4, story 20.1, README refonte § 7, § 8, board `Carte`, garde-fous 3, 4 et 7

---
