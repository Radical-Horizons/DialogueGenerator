---
title: '18.11 — Non-régression de l’écriture in-situ : perf, export, sélection multiple, cartes à valider'
type: bugfix
ticket: 11
created: '2026-12-11'
status: done
baseline_revision: 9cc2dcdb2f2c89f845ab63c3be35d0ed32f009f1
route: dispatch
review_loop_iteration: 0
story_key: 18-11-non-regression-perf-export-selection-multiple-noeuds-pending
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md'
- '{project-root}/docs/architecture/adr-008-perf-targets.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L’écriture dans la carte (18.5b–18.9) a laissé des angles morts : un champ ouvert reste monté quand un lasso étend la sélection et une demande d’édition en ouvre un pendant une multi-sélection ; l’export PNG/SVG capture le champ ouvert et le chrome de la scène (barrette de zoom, cadre de la carte) ; une hauteur mesurée au DOM peut encore placer une carte (cartes « jamais placées » empilées) ; la correction orthographique souligne le lore ; rien ne prouve qu’une carte à valider reste à valider après retouche, ni que les seuils de perf tiennent après l’epic 18.

**Approach:** Corriger ces fuites au plus près (champ fermé dès que la sélection devient multiple, export qui rend le focus et filtre le chrome marqué, estimation « écrire » partout en mode cartes, `spellCheck={false}`), les couvrir de tests, mesurer le harnais de perf avant / après et écrire la raison du RTL hors périmètre.

## Boundaries & Constraints

**Always:**
- Hauteur de référence d’une carte = `estimateTextCardHeight` (palier « écrire ») dans toute disposition ou placement en mode cartes ; la section Graphe de `/` garde sa hauteur mesurée (tests existants).
- Fermer un champ = le chemin existant du `blur` (commit unique, une étape d’undo) ; aucune écriture si rien n’a été tapé.
- Une carte à valider retouchée garde `status: 'pending'` ; seul « Garder » (`acceptNode`) la valide.
- Perf : harnais `playwright.perf.config.ts`, headless, `PERF_STRICT=1`, avant = build de `9cc2dcdb2`, après = cette branche, variante `scene`, étapes chargement, frappe, glisser. Poste chargé assumé : charge relevée avec chaque série.
- Un dépassement du glisser sous charge, avant ≈ après et témoin proche du seuil (cas déjà vu en 20.2 et 20.8a) est consigné tel quel, pas maquillé ; un après nettement pire que l’avant se corrige dans cette story.

**Never:** Aucun changement de rendu des paliers, de la largeur ou de la hauteur des cartes ; rien sur le chemin du glisser (ADR-008 : marge de 2 à 16 ms) ; pas de support RTL ; pas de nouvel export (format, fond, résolution inchangés).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Lasso pendant l’écriture | Réplique ouverte dans A, lasso sur dix cartes dont A | Champ fermé (texte tapé gardé, une étape d’undo), aucun `textarea` ni `input` in-situ monté | N/A |
| Demande d’édition en multi-sélection | 2 cartes sélectionnées, `requestNodeEdit(A)` | Aucun champ ouvert, la demande est consommée | N/A |
| Export pendant l’écriture | Champ ouvert, export PNG ou SVG | Image sans champ, curseur, consigne, « EN ÉCRITURE », anneau, barrette de zoom ni cadre de carte | Erreur html-to-image : toast existant |
| Carte jamais placée | Mode cartes, `measured.height` ≠ estimation | Pile calculée sur l’estimation | N/A |
| Retouche d’une carte à valider | Carte `pending`, frappe puis ÉCHAP | « À valider » et pied Garder / Régénérer / Rejeter revenus, sous le champ (en flux, jamais par-dessus) | N/A |

</frozen-after-approval>

## Code Map

- `frontend/src/components/graph/nodes/TextCardNode.tsx` -- `atMostOneCardSelected` (l. ~422, passé en `canStartEditing` l. 480, 710, 858, 871) ; tier forcé `write` si `editing` (l. 1300) ; `PendingFooter` (l. 513-602) en flux, dernier enfant de `WriteBody` (l. 968).
- `frontend/src/components/scene/InSituTextField.tsx` -- effet `editRequested` (l. 238-249) sans garde `canStartEditing` ; `spellCheck` vrai (l. 354) ; `onBlur={() => close()}` (l. 359).
- `frontend/src/components/scene/InSituLineField.tsx` -- locuteur / titre, `<input>` sans `spellCheck` (l. 375-399) ; `onBlur` (l. 256).
- `frontend/src/utils/graphExport.ts` -- `keepInExport` ne filtre que `react-flow__controls` / `react-flow__minimap` ; `exportGraphToPNG` / `exportGraphToSVG` capturent `.react-flow`.
- `frontend/src/components/graph/GraphCanvas.tsx` -- `graph-zoom-bar` (l. 338, 1216), `graph-scene-minimap` (l. 386) : chrome de scène à exclure de l’export ; `multiSelectionKeyCode` / `selectionOnDrag` (l. 1184-1187).
- `frontend/src/store/slices/persistenceSlice.ts` -- `placeNodesBesideParents` : pile des cartes sans parent placé, `getLayoutNodeHeight(node)` (l. 205) même en mode cartes.
- `frontend/src/utils/textCardLayout.ts` -- `estimateTextCardHeight`, `textCardNodeSize` : à réutiliser.
- `e2e/scene-graph.spec.ts` -- `openSceneGraph(…, extraNodes)`, test « carte à valider : Garder » (l. 564) : base des scénarios e2e.
- `e2e/perf-document-load.spec.ts`, `playwright.perf.config.ts` -- harnais ; relevés précédents : `spec-20-8a-…md:92-110`, `spec-20-7b-…md:109`.
- Ne pas toucher : `calculateTextCardLayout` / `relayoutTextCards` (déjà sur `textCardNodeSize`), `textCardChildPosition`, `useReactFlowHandlers` (mesures DOM toujours écrites dans le store, utiles hors cartes).

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/components/graph/nodes/TextCardNode.tsx` -- quand la sélection passe à plusieurs cartes et que le focus est dans la carte, le rendre (`blur`) -- ferme le champ par son chemin normal.
- [x] `frontend/src/components/scene/InSituTextField.tsx` -- l’effet `editRequested` respecte `canStartEditing` ; `spellCheck={false}`.
- [x] `frontend/src/components/scene/InSituLineField.tsx` -- `spellCheck={false}`.
- [x] `frontend/src/utils/graphExport.ts` -- avant capture, rendre le focus d’un élément de `.react-flow` et attendre deux images ; exclure aussi `[data-export-exclude]`.
- [x] `frontend/src/components/graph/GraphCanvas.tsx` -- `data-export-exclude` sur la barrette de zoom et le cadre de la carte.
- [x] `frontend/src/store/slices/persistenceSlice.ts` -- pile des cartes non placées sur `textCardNodeSize(node).height` en mode cartes.
- [x] Tests Vitest : `TextCardNode.test.tsx` (dix cartes sélectionnées avec un champ ouvert → fermé, texte gardé ; `requestNodeEdit` en multi-sélection sans effet ; carte `pending` retouchée → `pending`, pied après le champ, sans `position: absolute`) ; `InSituTextField` / `InSituLineField` (`spellcheck="false"`) ; `graphExport.test.ts` (focus rendu avant capture, `[data-export-exclude]` filtré) ; `textCards.layout.test.ts` ou `persistenceSlice` (hauteur mesurée ≠ estimation ignorée par relayout, placement d’enfant et pile).
- [x] `e2e/scene-graph.spec.ts` -- lasso réel (MAJ + glisser : `selectionOnDrag` est inerte tant que `panOnDrag` vaut `true`) sur dix cartes avec un champ ouvert : zéro champ monté ; carte à valider retouchée : toujours « À valider » avec son pied, texte gardé après rechargement (l’état `pending` ne vit que dans le store).
- [x] `docs/architecture/refonte-scene-architecture.md` -- paragraphe « RTL hors périmètre » et sa raison (`left: n %` + `translateX(-50%)` des poignées de `DialogueNode`, ordre de la chaîne `fieldChain`, flux LR des cartes et gouttière droite tous écrits pour un sens gauche → droite).
- [x] Mesure perf avant / après, relevé (poste, navigateur, charge, médiane [min – max]) dans les Implementation Notes.

**Acceptance Criteria:**
- Given le harnais sur la fixture de 500 répliques, `PERF_STRICT=1`, when il tourne avant et après, then les p95 chargement, frappe et glisser sont consignés avec poste, navigateur et charge, et leur verdict face à 3 s / 100 ms / 200 ms est dit.
- Given la story livrée, when on lit l’architecture de la refonte, then le RTL y est hors périmètre avec sa raison.

## Implementation Notes

**Sélection multiple.** `TextCardNode` s'abonne au store, seulement tant qu'un champ de la carte est ouvert
(`editing`) : dès que `selectedNodeIds` dépasse une carte et que le focus est dans la carte, il le rend (`blur`).
Le champ se ferme par son chemin normal (`InSituTextField` : `close()` ; `InSituLineField` : à la relâche du
pointeur s'il est tenu). Aucun rendu de plus pendant un lasso : les cartes qui n'écrivent pas ne sont pas abonnées.
`InSituTextField` consomme toujours la demande d'édition, puis ne s'ouvre pas si `canStartEditing()` est faux.

**Écart avec la spec, constaté au e2e.** `selectionOnDrag` est inerte sur ce canvas : React Flow 11 calcule
`selectionKeyPressed || (selectionOnDrag && panOnDrag !== true)` et `panOnDrag` vaut `true` par défaut. Un glisser nu
déplace la vue ; le lasso réel se tire MAJ tenue (React Flow écoute MAJ même dans un champ : `actInsideInputWithModifier`).
Le e2e tire donc le lasso MAJ + glisser. Le comportement du canvas n'a pas été changé (hors périmètre). En navigateur
réel, l'appui sur le pane retire déjà le focus du champ : le e2e passe aussi sans le correctif (vérifié). Le correctif
garde les sélections multiples qui ne déplacent pas le focus (store, commande), et le test Vitest échoue sans lui.

**Carte à valider.** L'état `pending` ne vit que dans le store (il n'est pas dans le document) : le e2e vérifie
« À valider », le pied et `data-status` après la retouche, puis le texte relu par GET et après rechargement. Après
rechargement, la carte n'est plus à valider du tout, par construction (comme avant cette story).

**Export.** `releaseCanvasFocus` rend le focus d'un élément de `.react-flow` et attend deux `requestAnimationFrame`
avant `toPng` / `toSvg` ; `keepInExport` écarte aussi `[data-export-exclude]`, posé sur les deux barrettes de zoom
(scène et section Graphe de `/`) et le cadre de la carte de la scène (la `MiniMap` était déjà exclue).

**Placement.** `placeNodesBesideParents` empile les cartes sans parent placé sur `textCardNodeSize(node).height` en
mode cartes. Relayout (`relayoutTextCards`) et `textCardChildPosition` lisaient déjà l'estimation : testé avec une
hauteur mesurée de 1 500 px.

**Performance** (harnais 20.2, `PERF_STRICT=1`, `PERF_STEPS=load,typing,drag`, variante `scene`, 500 répliques,
5 passages alternés de 20 répétitions ; médiane des p95 [min – max], en ms). Poste : AMD Ryzen 9 7950X, 191 Go,
Windows 10.0.26300, RTX 5090 (ANGLE D3D11, composition GPU). Navigateur : Chrome 158.0.8127.108, headless.
Avant = build de `9cc2dcdb2` (`vite build` d'un `git archive`), après = cette branche, le 2026-12-11.

| Mesure (seuil) | Avant | Après | Verdict après |
|---|---|---|---|
| Première ouverture (< 3 000) | 2 549 [1 930 – 2 971] | 2 232 [1 932 – 3 132] | tenu |
| Ouverture suivante (< 3 000) | 1 801 [1 621 – 2 358] | 2 190 [1 650 – 2 445] | tenu |
| Frappe (< 100) | 55,4 [49,9 – 61,6] | 53,0 [40,5 – 68,7] | tenu |
| Glisser à 100 % (< 200) | 208,2 [199,8 – 225,1] | 202,6 [186,3 – 224,7] | **dépassé** |
| Glisser, vue ajustée (< 200) | 216,2 [188,5 – 409,1] | 224,8 [195,9 – 317,7] | **dépassé** |
| Témoin 2 répliques, glisser | 185,8 [182,6 – 197,6] | 185,3 [182,8 – 197,3] | — |
| Témoin 2 répliques, frappe | 18,9 | 18,1 | — |

Charge relevée (cœurs occupés, médiane [min – max]) : avant 7,3 au départ, 5,8 en frappe, 4,2 [4,1 – 6] au glisser ;
après 6 au départ, 5,2 en frappe, 4,6 [2,1 – 11,6] au glisser, GPU jusqu'à 100 % pendant un glisser.

- `PERF_STRICT=1` **rouge sur le glisser seulement**, comme en 20.2 et 20.8a sous charge : avant ≈ après (écart dans
  le bruit des deux côtés, le pire passage d'avant est plus lent) et le témoin de 2 répliques est à 185 ms, soit
  15 ms de marge sur le seuil : la latence du geste est dominée par le harnais et le poste, pas par les 500 cartes.
  Consigné tel quel, conformément à la contrainte ; rien n'a touché au chemin du glisser.
- Ouvertures et frappe tenues. Résultats bruts : `tmp/perf-20-2/run-2026-12-11T12-53-46-929Z/` (non versionné).

**Ouverture suivante 1 801 → 2 190 ms** : lue comme du bruit, pas une régression. Les plages se recouvrent presque
entièrement ([1 621 – 2 358] contre [1 650 – 2 445]), la première ouverture va dans l'autre sens (2 549 → 2 232), et
le diff ne touche aucun chemin du chargement (le placement modifié ne sert qu'aux cartes sans position). Charge au
glisser plus haute après (pic 11,6 cœurs contre 6) : la comparaison du glisser n'en est que moins défavorable à l'après.

**Après revue** : la carte rend le focus à son nœud React Flow (`focusCard`) quand la sélection devient multiple,
au lieu d'un `blur` nu ; tests ajoutés pour la garde `canStartEditing` de la demande d'édition et pour
`data-export-exclude` sur le chrome rendu.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Preuve / suite |
|---|---|---|---|---|
| 1 | blind, edge | `blur()` nu à la multi-sélection laisse le focus sur `body` | low | Réel pour une multi-sélection qui ne déplace pas le focus ; correction directe → **patch** : `focusCard()`. |
| 2 | blind | Correction orthographique encore active sur la fiche de scène, les panneaux IA | false | L'intention vise les champs in-situ ; brief et titre de scène n'en sont pas. Rejeté. |
| 3 | blind | Vue Script : demande d'édition en multi-sélection ouvre un champ | false | La multi-sélection est une sélection de cartes, invisible dans le Script ; y ouvrir le bloc demandé est le comportement voulu. Rejeté. |
| 4 | blind | Ouverture suivante +22 % non commentée | false | Plages recouvertes, première ouverture en baisse, chemin de chargement intouché ; note ajoutée. Rejeté. |
| 5 | blind, verification-gap | Aucun test que le chrome rendu porte `data-export-exclude` | medium | Gap vérifié (seul un `div` synthétique est testé) → **patch** : assertions dans `GraphCanvas.textCards` et `GraphCanvas.minimap`. |
| 6 | blind | `exportFullGraphToPNG` cadre avant de fermer le champ | false | Aucun appelant (code mort, antérieur). Rejeté. |
| 7 | blind, verification-gap | Le lasso e2e passe sans le correctif | false | Documenté ; le critère demande un test du lasso sur dix cartes, la garde du correctif est le test Vitest. Rejeté. |
| 8 | blind | Statuts BMAD incohérents, journal de changements vide | false | `in-review` en revue, `in-progress` au sprint jusqu'à la livraison : conforme au flux ; aucun retour de spec. Rejeté. |
| 9 | blind | « Garder » après retouche non testé | false | `acceptNode` ne change que `status` puis enregistre le document du store (texte retouché) : comportement correct ; écart de test mineur. Rejeté. |
| 10 | blind | Paragraphe RTL incomplet (vue TB, ancrages physiques) | low | Exact sur ce qu'il affirme ; rejeté (prose, aucune erreur). |
| 11 | blind | Test de pile : fixture non épinglée | low | Fixture sans `endNode` ; rejeté. |
| 12 | verification-gap | Garde `canStartEditing` de `editRequested` sans test qui tombe à son retrait | medium | Gap vérifié → **patch** : cas `DialogueLineField.test.tsx` (aucun champ, focus inchangé, demande servie). |
| 13 | edge | « Éditer » du menu contextuel refusé en multi-sélection | false | `handleEdit` sélectionne la carte seule avant la demande ; `atMostOneCardSelected` lit l'état courant. |
| 14 | edge | « + Réponse » en multi-sélection crée une réponse sans champ | false | `WriteBody` désactive « + Réponse » en multi-sélection. |
| 15 | edge | `InSituLineField` tenu au pointeur : capture avant fermeture | false | L'export part d'un dialogue de format : le pointeur est relâché et le champ fermé bien avant. |
| 16 | edge | `requestAnimationFrame` suspendu onglet masqué | false | La promesse reprend au retour de l'onglet ; aucun blocage définitif. |
| 17 | edge | Focus de carte perdu après export | false | L'export ne part que du menu (`useGraphToolbarMenuItems`) : le focus est hors du canvas. |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/TextCardNode.test.tsx src/utils/graphExport.test.ts src/__tests__/textCards.layout.test.ts src/components/scene --reporter=dot` -- vert
- `npx playwright test e2e/scene-graph.spec.ts` -- vert
- `PERF_STRICT=1 PERF_STEPS=load,typing,drag PERF_BEFORE_DIST=<dist de 9cc2dcdb2> npm run test:perf:graph` -- relevé consigné
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- zéro erreur

## Critères de l'épic (epics v6, epic-18.md)

As a **équipe**,
I want **que l'édition in-situ ne casse rien de ce qui marche aujourd'hui**,
So that **le gain d'ergonomie ne se paie pas en régressions ailleurs**.

> **Story nouvelle.** Elle rassemble les angles morts que l'audit a trouvés et que les stories fonctionnelles ne couvraient pas.
>
> **Tranche 2 d'Epic 20, après 18.9 ; réécrite le 2026-11-20 (constat C5).** Les critères de la première rédaction reposaient sur la densité résumé / dépliée de D3, que la refonte remplace par les paliers de zoom (architecture A9, A10).

**Acceptance Criteria:**

**Given** le harnais de la story 16.6 (`e2e/perf-document-load.spec.ts`), étendu en 20.2
**When** je l'exécute sur la fixture de 500 répliques, `PERF_STRICT=1`, sur le poste Windows de l'auteur
**Then** **p95 load < 3 s, p95 drag < 200 ms et p95 frappe < 100 ms** (palier confort de `docs/architecture/adr-008-perf-targets.md`)
**And** les mesures avant / après sont consignées (poste, navigateur) — NFR-P1 et NFR-P4 sont **mesurées, pas affirmées**

**Given** plusieurs cartes sélectionnées (`multiSelectionKeyCode="Shift"`, `selectionOnDrag`)
**When** la sélection est multiple
**Then** **aucun** champ éditable n'est monté (la question « déplier » ne se pose plus : le palier ne dépend pas de la sélection)
**And** un test couvre le lasso sur dix cartes

**Given** un export PNG ou SVG du graphe
**When** une carte est en écriture
**Then** l'export est produit au palier « écrire », sans anneau de focus, sans champ ni curseur
**And** `graphExport.ts` exclut l'état d'édition comme il exclut déjà `controls` et `minimap`

**Given** un auto-layout dagre ou un placement de nœud généré
**When** il est calculé
**Then** la hauteur de référence d'une carte est sa **hauteur au palier « écrire »** (A9, A10) : les cartes ne bougent pas d'un palier à l'autre (board `Paliers`)
**And** la hauteur d'une carte en cours de défilement interne ou de frappe, mesurée au DOM (`layoutSlice.ts:152-177`, préférée par `dagreLayout.ts:69-72`), ne fuit pas dans le layout ni dans `childNodeTopLeftY` (`graphNodeLayout.ts:76-85`)

**Given** une carte `pending` (générée, non acceptée)
**When** elle est en écriture
**Then** son pied « à valider » (Garder, Régénérer, Rejeter, story 20.7) ne recouvre pas la zone éditable
**And** l'édition est autorisée sur une carte pending (board `Carte`), qui reste À VALIDER après retouche

**Given** la correction orthographique du navigateur
**When** un champ in-situ est rendu
**Then** `spellcheck` est désactivé — le lore (« Uresaïr », « Valkazer ») produirait sinon un soulignement rouge permanent sur l'écran principal (la relecture de 20.14 couvre la langue)

**Given** l'internationalisation
**When** la story est livrée
**Then** le RTL est **explicitement hors périmètre** de cette epic, et la raison est écrite — `left: ${leftPercent}%` + `translateX(-50%)` (`:780-782`) et la chaîne de champs s'inverseraient

**Dimensionnement :** 1 à 2 sessions (1,5 retenue dans le chemin critique d'Epic 20).

**References:** NFR-P1, NFR-P4, story 16.6, story 20.2, architecture A9 et A10, garde-fou 8

---

## Séquençage

> ⚠️ **Remplacé le 2026-11-20** par le séquençage d'Epic 20 (`epic-20.md`, tranches 1 bis et 2) : 18.4 (reste), 18.8 et 18.5a maintenant ; 18.5b, 18.6, 18.7, 18.9 et 18.11 après 20.6 et 20.7 ; 18.1, 18.2, 18.3 remplacées ; 18.10 dans 20.18. Le schéma ci-dessous est la rédaction d'origine.

```
18.1  Densité adaptative + réplique intégrale + titre rendu
  └─ 18.2  Réponses PJ en lignes (arbitrage scroll/handles tranché en 18.1)

18.3  Synchro descendante panneau ↔ store      ← AVANT toute écriture
18.4  Undo transactionnel + coalescence         ← AVANT toute écriture
  └─ 18.5  Écriture de la réplique
       ├─ 18.6  Écriture des réponses
       └─ 18.7  Speaker + titre  (exige 18.1)

18.8  Indicateur de synchronisation (largement déjà fait)
18.9  Clavier — pattern composite
  └─ 18.10 Tactile sur narrow
18.11 Non-régression
```

**18.3 et 18.4 précèdent l'écriture.** C'est la correction la plus importante de cette révision : la première rédaction les plaçait après, ce qui aurait mis en production un chemin de corruption de données (18.3) et une édition non annulable (18.4).

**Dimensionnement total : ~16 sessions** pour 11 stories. La première rédaction annonçait 9 stories sans estimation ; l'audit les chiffrait à ~15 sessions.

---

## Couverture — vérification

| Exigence | Story(ies) |
|---|---|
| FR122 — édition réplique in-situ | 18.5, 18.9 |
| FR123 — réplique intégrale en densité dépliée | 18.1 |
| FR124 — réponses PJ en lignes, éditables | 18.2 (lecture), 18.6 (édition) |
| FR125 — speaker + titre in-situ | 18.7 (rendu du titre : 18.1) |
| FR126 — éditer = sauvegarder | 18.4, 18.5, 18.6, 18.7, 18.8 |
| FR127 — source unique nœud ↔ panneau | 18.3 |
| FR128 — clavier + tactile | 18.9, 18.10 |
| NFR-P1 / NFR-P4 | 18.1, 18.11 (**mesurées** via story 16.6) |
| NFR-A1 | 18.9 |
| NFR-A3 | 18.4, 18.5, 18.8 |
| **NFR-R3** (Data Loss Prevention) | 18.3, 18.5, 18.8 |
| UX-DR1 — révision de la spec UX | 18.1 (périmètre élargi, voir ci-dessous) |
| UX-DR2 — affordance d'édition | 18.5 |
| UX-DR3 — tokens refonte 2026 | 18.1 |
| UX-DR4 — états de synchronisation | 18.8 |
| UX-DR5 — cible tactile 44 px | 18.10 |
| UX-DR6 — focus et tabulation | 18.9 |
| UX-DR7 — révision de la maquette 2026 | 18.1 |
| UX-DR8 — ARIA des zones éditables | 18.5 |
| UX-DR9 — annonce de l'undo | 18.4 |
| UX-DR10 — placeholder d'état vide | 18.5 |
| UX-DR11 — `aria-invalid` / `aria-describedby` | 18.6 |
| UX-DR12 — espacement minimal 8 px | 18.10 |

Aucune exigence orpheline. Aucune story ne dépend d'une story ultérieure.

### UX-DR1 — périmètre réel de la révision documentaire

La première rédaction ne visait qu'un paragraphe d'un seul fichier. **22 affirmations contredisent l'epic dans 9 shards.** Inventaire à traiter dans la story 18.1 :

| Fichier | Lignes | Nature |
|---|---|---|
| `ux-pattern-analysis-inspiration.md` | `:100-102`, `:182-184` | « Panel droit pour édition » — hors du § déjà annoté |
| `ux-pattern-analysis-inspiration.md` | **`:154-156`, `:217-219`** | **Anti-patterns « Panel unique pour édition, pas de duplication centre/droite » — interdisent explicitement FR127. Opposables en revue.** |
| `ux-consistency-patterns.md` | `:64`, `:76`, `:82`, `:104`, `:105` | Panneau = surface d'édition ; auto-save 2 min ; `Enter` pour submit ; clic et double-clic nœud |
| `design-direction-decision.md` | `:126`, `:139`, `:179`, `:181`, `:188`, `:222`, `:230`, `:248` | Bouton « Sauvegarder » ; dialogue tronqué ; `Escape` ferme ; progressive disclosure vers le panneau |
| `user-journey-flows.md` | `:20`, `:44`, `:60`, `:140`, `:156` | Double-clic = raccourci de génération ; édition via le panneau |
| `core-user-experience.md` | **`:31`, `:33`** | **« pas de tactile », « pas de contraintes d'accessibilité mobile » — déjà faux depuis Epic 17 livrée** |
| `visual-design-foundation.md` | `:260` | « Inline Editing (panel contextuel) » |
| `executive-summary.md` | `:31`, `:34-35`, `:53`, **`:54`** | « uniquement le panel droit » ; **« réduire la redondance d'information entre panneaux » — anti-FR127** |
| `component-strategy.md` | `:12` | 280 px — à **confirmer** contre `README.md:109` (220 px, faux) |
| `design-system-foundation.md` | `:63` | Inspecteur 2e : à reformuler en « écriture d'abord, lecture friendly » et articuler avec l'in-situ |

---

## Journal de révision — 2026-10-01

Corrections apportées après l'audit d'implementation readiness. Les huit bloquants sont traités.

| # | Bloquant | Traitement |
|---|---|---|
| B1 | D2 appuyée sur `zundo`, absent du projet | **Story 18.4 créée** (undo transactionnel + coalescence), placée avant l'écriture. D2 réécrite avec la correction visible. |
| B2 | Dernier-écrivain-gagne structurel | **Story 18.3 remontée** avant l'écriture, AC réécrites sur les trois scénarios A/B/C réels. |
| B3 | Re-render global déjà existant | AC de mesure en 18.1 et 18.11, correctif `DialogueNode.tsx:177` explicite, D4 (`<textarea>`) pour la position du curseur. |
| B4 | Maquette dessine le nœud sélectionné en résumé | **Seuil de zoom supprimé** de D3 ; géométrie chiffrée ; révision de la maquette, du README §F et de `ui_redesign_2026.md` en livrables de 18.1 (UX-DR7). |
| B5 | « Lecture d'abord » abolie en silence | **Requalifié** : l'intention produit est « écriture d'abord, lecture friendly ». L'epic la prolonge. `requestNodeEdit` → in-situ, tranché en 18.9, tests existants mis à jour. |
| B6 | Deux anti-patterns UX interdisent FR127 | Inscrits dans l'inventaire UX-DR1 ci-dessus, à réviser en 18.1. |
| B7 | Conflit de `Tab` avec Epic 14 | **D5 créée** : pattern composite ARIA. `Tab` reste à Epic 14 ; `Enter` entre, `Échap` sort. `Ctrl+Tab` supprimé. |
| B8 | Appui long tactile → menu contextuel | AC explicite en 18.10 ; D4 (`<textarea>`) rend le correctif trivial. |

Majeurs également traités : NFR-R2 → **NFR-R3** (six emplacements) · perf **mesurée** via le harnais de la story 16.6 au lieu d'être affirmée · **UX-DR1–12 définies** dans `requirements-inventory.md` · NFR-A1 contredite → signalée comme correctif à porter sur NFR-A1, pas sur D2 · géométrie chiffrée (280 / 440 px) · garde-fou 3 reformulé (« ne jamais écrire depuis une copie périmée ») · numéros de ligne rafraîchis et vérifiés · dépendances Epic 12 / 14 / 17 déclarées · `isGuest`, titre non rendu, TestNode, étiquette d'arête, export PNG, sélection multiple, nœuds pending, `spellcheck`, RTL : chacun porte désormais une AC.

**Hors périmètre de cette révision, à traiter ailleurs :** les AC de la story 1.5 (`epic-01.md:290`, `:301`, `:306`, `:321-323`) sont non conformes à ADR-006 — bouton « Sauvegarder », `Ctrl+S`, `Échap` qui jette les modifications — tout en étant marquées « DÉJÀ IMPLÉMENTÉ ». Deux des trois contradictions sont **antérieures** à cette epic. FR5 se garde (elle est agnostique de canal ; FR122/124/125 la raffinent) ; ses AC se réécrivent dans Epic 1.
