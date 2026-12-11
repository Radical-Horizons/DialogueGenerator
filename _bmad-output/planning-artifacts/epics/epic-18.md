## Epic 18: Édition in-situ du dialogue dans le nœud

**Status:** **intégrée à Epic 20 le 2026-11-20** (prioritaire), **reséquencée le même jour** après le contrôle de readiness (`implementation-readiness-report-2026-11-20.md`, constats B1, B2, C3–C5, C16) :
- **tranche 1 bis d'Epic 20, maintenant** : 18.4 (reste à faire seulement, le regroupement par rafales est livré), 18.8, et **18.5a** (composant de champ seul, testé hors graphe) ;
- **tranche 2 d'Epic 20, après 20.6 et 20.7** : 18.5b (montage du champ dans le bloc de script et la carte, et verrouillage du panneau), 18.6, 18.7, 18.9 et 18.11, critères réécrits ci-dessous contre la carte (palier « écrire », 360 px ou 280 px plan B) et le bloc de script ;
- 18.10 rejoint la story 20.18 ; 18.1 et 18.2 sont remplacées par les cartes de texte (20.7, 20.8) ; 18.3 n'est pas codée, sa garantie devient le critère de verrouillage de 18.5b (constat B2).

Écarts tranchés par la refonte : carte de 360 px (plan B : 280 px), D3 rouverte par les paliers de zoom, pas de hauteur maximale de carte (réplique bornée à 12 lignes, réponses jamais coupées). **Là où un critère de cette epic contredit le README de la refonte (`docs/design/refonte-scene/README.md`, § 8 et board `Carte`) ou l'epic 20, ce sont ces derniers qui font foi.** Ancien statut : backlog — stories **18.1–18.11**
**Révisée le 2026-10-01** après audit d'implementation readiness ([rapport](../implementation-readiness-report-2026-10-01.md)). La première rédaction portait 8 bloquants, dont une décision de cadrage appuyée sur une bibliothèque absente du projet. Les corrections sont tracées en fin de fichier.

Les auteurs peuvent lire et écrire le dialogue complet — **réplique PNJ et réponses PJ** — directement dans le nœud sur le canvas, par **simple clic dans le texte**, sans ouvrir le panneau de droite et **sans aucune action d'enregistrement**. Le panneau de droite reste disponible pour ce qui ne tient pas dans un nœud (conditions de visibilité, effets, skill checks, métadonnées).

**FRs covered:** FR122 (édition réplique in-situ), FR123 (réplique intégrale en densité dépliée), FR124 (réponses PJ éditables en lignes), FR125 (speaker + titre in-situ), FR126 (éditer = sauvegarder), FR127 (source unique nœud ↔ panneau), FR128 (clavier + tactile)

**NFRs covered:** NFR-P1 (rendu 500+ nœuds < 1 s), NFR-P4 (interaction < 100 ms), NFR-A1 (navigation clavier), NFR-A3 (ARIA / lecteurs d'écran), **NFR-R3** (Data Loss Prevention)

> ⚠️ **NFR-R2 n'est pas « zéro perte »** — c'est *System Uptime >99 %* (`prd/non-functional-requirements.md:241`). L'exigence de non-perte est **NFR-R3 Data Loss Prevention** (`:260`). La première rédaction citait R2 six fois à tort. Aucune story de cette epic ne touche à l'uptime.

**UX-DRs covered:** UX-DR1 à UX-DR12 — **définies dans `requirements-inventory.md` § UX Design Requirements**, pas dans cette epic.

**Valeur utilisateur:** Supprimer l'aller-retour canvas → panneau droit → canvas pour l'opération la plus fréquente de l'outil : écrire une réplique et écrire les réponses qui en découlent. Le nœud cesse d'être une vignette de consultation ; il devient le lieu d'écriture.

**Dépendances:** Epic 2 (éditeur de graphe) · Epic 16 / ADR-008 (`choiceId` stables) · **Epic 14** (tokens de focus story 14.2, ARIA story 14.4 — cette epic *anticipe* Epic 14, voir D5) · **Epic 12** (aide clavier story 12.3, arbitrage `Échap`) · **Epic 17** (story 17.4 viewport dynamique, livrée). **Aucune dépendance sur Epic 19** — cette epic est livrable et utile seule.

**Référence de cadrage:** [`research/ux-edition-in-situ-articy-notion-2026-10-01.md`](../research/ux-edition-in-situ-articy-notion-2026-10-01.md) — analyse Articy:draft X et éditeurs sans mode (Notion, Confluence).

---

## Intention produit — « écriture d'abord, lecture friendly »

À ne pas confondre avec un mode « lecture d'abord ». L'intention du produit est et reste **l'écriture d'abord** ; l'effort de la refonte 2026 a porté sur la **lisibilité** du résultat, pas sur l'introduction d'une étape de consultation préalable.

Cette epic **prolonge** cette intention : elle amène l'écriture là où l'auteur regarde déjà, le canvas. La vue résumée de l'inspecteur (`GraphInspectorNodeSummary`) reste ce qu'elle est — une lecture agréable — et le formulaire complet du panneau reste la surface des champs denses.

Conséquence directe, à trancher une fois pour toutes : **`requestNodeEdit` route désormais vers l'in-situ.** Aujourd'hui, créer un nœud à la main ouvre le **panneau** en édition (`useGraphToolbarMenuItems.tsx:124` → `GraphEditor.tsx:123-133`). Avec l'in-situ, deux éditeurs seraient actifs sur le premier geste de l'auteur. Le curseur va dans le nœud ; le panneau ne s'ouvre plus automatiquement en édition. Story **18.9**.

---

## Décisions de cadrage (figées — ne pas rouvrir en story)

### D1 — Activation au **clic simple**, pas au double-clic

Le double-clic est déjà attribué **quatre** fois : focus nœud avec `fitView` animé (`useReactFlowHandlers.ts:260-262`, Epic 2 story 2.3), zoom canvas par défaut de React Flow (`zoomOnDoubleClick` non surchargé), édition du label d'arête (`edges/StableLabelSmoothStepEdge.tsx`, Epic 2 story 2.13), et ouverture du panneau d'édition (`epic-01.md:301`, story 1.5).

> ⚠️ **Correction.** La première rédaction affirmait que le double-clic ouvre l'`AIGenerationPanel`, en citant `ux-consistency-patterns.md:105`. **C'est faux dans le code** : `onNodeDoubleClick` est câblé sur `focusNode`, et rien dans le dépôt n'ouvre l'`AIGenerationPanel` au double-clic. La spec UX est périmée sur ce point. La conclusion (clic simple) tient — pour une raison pire : le double-clic est un geste d'édition de texte normal (sélectionner un mot) qui déclencherait un recentrage animé de 300 ms.

**Le clic simple n'est pas libre pour autant** — il porte déjà la sélection (`useReactFlowHandlers.ts:252-258`) et, selon `ux-consistency-patterns.md:104`, l'alimentation du panneau. Arbitrage : le clic dans le texte **sélectionne le nœud et place le curseur**, et **n'ouvre pas** le panneau en édition. Si le panneau est déjà ouvert, il suit la sélection en vue résumée.

**Nœud non sélectionné** (interaction D1 × D3) : cliquer un nœud en densité résumé le sélectionne et le déplie — le texte se reflow, la position de clic ne désigne plus rien. **Premier clic** = sélection + dépliage, curseur **en fin de réplique**. **Second clic** = placement du curseur à l'endroit cliqué. Ne pas tenter de projeter la position du premier clic sur le texte reflowé.

> ⚠️ **Remplacé le 2026-11-20 par la refonte « Scène »** (README § 8, board `Carte`, constat C3) : sur la carte au palier « écrire » et dans le bloc de script, **un clic pose le curseur** à la position correspondante dans le texte brut, projetée grâce aux positions `start`/`end` des blocs de `parse` (story 20.1). La règle des deux clics ci-dessus ne vaut plus.

**Guillemets :** `DialogueNode.tsx:604` ajoute `« … »` **au rendu**, pas dans la donnée. Ils restent **hors de la zone éditable** — gratuit avec D4.

### D2 — `Échap` **quitte** le champ ; l'annulation est une story à part entière

ADR-006 interdit le brouillon : le texte est poussé au store à la saisie. `Échap` fait le même flush que toute autre sortie de champ, puis rend le focus au nœud.

> 🔴 **Correction majeure.** La première rédaction justifiait ce refus du brouillon par *« l'annulation, c'est `Ctrl+Z` sur la pile undo existante (zundo) »*. **Les trois affirmations sont fausses**, vérifiées :
> - **`zundo` n'est pas dans ce projet** — absent de `frontend/package.json`, zéro occurrence dans `src/`. L'undo est maison : `undoSlice.ts`, `MAX_UNDO_SNAPSHOTS = 50` (`:9`).
> - **`updateNode` n'est pas une transaction** — `nodeSlice.ts:489` fait un `set()` nu + `markDirty()`, sans `runGraphTransaction` ni `_pushUndoSnapshot`. Les éditions de champ ne sont **pas** dans la pile undo, aujourd'hui comme avant cette epic.
> - **`ctrl+z` n'est pas autorisé dans les champs** — `useKeyboardShortcuts.ts:148` : `allowedInInputs = ['ctrl+s','ctrl+e','ctrl+k','ctrl+shift+f','ctrl+alt+f','escape','ctrl+/']`.
>
> Le troc proposé par D2 — « pas de brouillon en échange de `Ctrl+Z` » — portait donc sur une contrepartie inexistante. **D2 n'est valide qu'accompagnée de la story 18.4**, qui construit l'annulation. ADR-006 n'est pas en cause ; c'est la contrepartie qui manquait.

**`Échap` doit `stopPropagation`.** `escape` figure dans `allowedInInputs`, donc les handlers globaux tirent depuis un champ : sur viewport étroit, `Dashboard.tsx:475-487` replie le panneau latéral. Sans arrêt de propagation, `Échap` dans une réplique replie un panneau au lieu de sortir du champ.

### D3 — Dépliage sur **sélection unique**, sans seuil de zoom

Le nœud **résume** par défaut et **déplie** réplique intégrale + réponses quand il est **le seul nœud sélectionné**.

> ⚠️ **Correction.** La première rédaction ajoutait « ou au-delà d'un seuil de zoom » et affirmait « maquette inchangée ». Les deux posaient problème :
> - **La maquette dessine le nœud SÉLECTIONNÉ, et le dessine en résumé** (`docs/design/refonte-ui-2026/etats-2a-2e.dc.html:144-157` ; structure figée dans `README.md:109-119`). « Maquette inchangée » était faux exactement à l'état choisi comme déclencheur.
> - **Le seuil de zoom cassait trois choses** : hors sélection, tous les nœuds sont à `z = 0` et se recouvrent dans l'ordre du DOM (`elevateNodesOnSelect` ne donne `z = 1000` qu'au nœud sélectionné) ; lire le zoom depuis chaque nœud re-render tout le graphe à chaque frame ; et un pinch sur tablette replierait le nœud **en cours de saisie**.
>
> **Le seuil de zoom est supprimé.** Un seul déclencheur, la sélection unique. Le dépliage par zoom n'apportait rien que la sélection n'apporte, et coûtait trois défauts.

**Garde sélection multiple :** le dépliage n'a lieu que si **exactement un** nœud est sélectionné. Un lasso sur dix nœuds (`selectionOnDrag`, `GraphCanvas.tsx:675`) ne doit pas monter dix champs éditables.

**Géométrie chiffrée** — la première rédaction renvoyait à une « hauteur maximum documentée » qui ne l'était nulle part :

| Grandeur | Valeur | Source / justification |
|---|---|---|
| **Largeur** | **280 px**, inchangée au dépliage | `NODE_WIDTH = 280` (`DialogueNode.tsx:98`) et `component-strategy.md:12`. ⚠️ `README.md:109` annonce 220 px — **c'est le README qui est faux**, à corriger. Croissance verticale uniquement. |
| **Hauteur résumé** | inchangée | `minHeight: 120` (`DialogueNode.tsx:386-410`) |
| **Hauteur déplié** | **max 440 px**, scroll interne au-delà | Sous le `maxHeight: 500` actuel, pour préserver la marge des overlays `pending` (`:810-919`, `CONTENT_PADDING_TOP_WHEN_PENDING = 32` à `:103`) |

### D4 — `<textarea>` auto-grandissant, pas `contentEditable`

Décision d'implémentation, inscrite dans l'epic pour ne pas être rouverte en revue. Quatre raisons convergentes :

1. **Collage.** Un `contentEditable` reçoit du HTML brut (`<b>`, `<span style>`) quand on colle depuis Word. Un `<textarea>` reçoit du texte plat, gratuitement.
2. **Position du curseur.** Chaque écriture reprojette tout le graphe (`nodeSlice.ts:153,185-186`), donc chaque frappe re-render le nœud. Un `contentEditable` contrôlé perd le curseur à chaque re-render ; un `<textarea>` non contrôlé ne le perd pas.
3. **Appui long tactile.** `useGraphContextMenuLongPress.ts:72` exempte déjà `input, textarea, select…` mais **pas `[contenteditable]`** — un `<textarea>` passe sans correctif.
4. **Guillemets.** Les `« »` ajoutés au rendu (`:604`) restent naturellement hors de la zone éditable, comme D1 l'exige.

Note : `isInputDOMNode` de React Flow 11.11.4 protège les deux aussi bien (`hasAttribute('contenteditable')` testé explicitement, et `actInsideInputWithModifier: false` bloque même `Ctrl+Backspace`). Ce n'est donc pas la protection clavier qui tranche, mais les quatre points ci-dessus.

### D5 — Clavier : pattern composite ARIA. `Tab` reste à Epic 14

> **Mise à jour 2026-11-20 (constat C4).** Epic 14 n'est pas attendue : `Tab` entre nœuds (14.1) et les tokens de focus (14.2) sont livrés par la story 18.9 pour le graphe et la vue Script, et 14.1/14.2 sont absorbées pour ce périmètre. Le pattern ci-dessous reste valable.

> ⚠️ **Correction.** La première rédaction attribuait `Tab` aux champs du nœud, alors que la story 14.1 l'attribue à la navigation **entre** nœuds. Son AC de sortie invoquait « un nœud explicitement en édition » — un état que D1 et D2 suppriment précisément. Le conflit était réel et non résolu.

**Arbitrage — le nœud est un *composite widget* au sens ARIA :**

| Geste | Effet |
|---|---|
| `Tab` / `Shift+Tab` sur le canvas | Navigue **entre nœuds**. Sémantique d'Epic 14 story 14.1, **inchangée**. Un nœud = un seul arrêt de tabulation. |
| `Enter` sur un nœud focalisé | **Entre** dans la chaîne de champs, curseur en fin de réplique |
| `Tab` / `Shift+Tab` dans la chaîne | Circule entre les champs : Titre → Speaker → Réplique → Réponse 1 → … → Réponse N |
| `Échap` | **Sort** de la chaîne, focus rendu au nœud (`stopPropagation`, cf. D2) |

Ce n'est **pas** un retour au mode édition : le texte est toujours enregistré à chaque frappe, il n'y a jamais de brouillon. L'entrée explicite existe uniquement parce que `Tab` est une ressource partagée avec Epic 14 — exactement le compromis des grilles ARIA. À la souris, aucun mode : on clique dans le texte et on écrit.

**`Ctrl+Tab` est supprimé de l'epic.** Articy en a besoin parce que son champ capture `Tab` ; un `<textarea>` ne le capture pas — `Tab` y déplace le focus nativement. De plus `Ctrl+Tab` est réservé par le navigateur (changement d'onglet) et `preventDefault` ne le reprend pas de façon fiable sur Firefox. Les retours à la ligne dans la réplique se font par `Enter`, qui n'a pas d'autre rôle une fois dans la chaîne.

---

## ⚠️ GARDE-FOUS — Vérification de l'Existant (Scrum Master)

**OBLIGATOIRE avant création de chaque story.** Toutes les lignes ci-dessous ont été vérifiées le 2026-10-01 — celles de la première rédaction étaient décalées.

1. **Troncature actuelle** : `DialogueNode.tsx:195` (`line.length > 100 ? line.substring(0, 100)…`) et rendu `:604`. Le pied mono `N RÉPONSES` est `:606-629` ; le tooltip de choix `:631-636`.
2. **Handles de choix** : identifiant `choice:${choiceId}`. **Ne doit pas changer.** Aucun couplage de la donnée à `Position.Bottom` (`graphEdgeBuilders.ts:193-195` : `e:{sourceId}:choice:{stableChoiceId}` ; `documentToGraph` reconstruit depuis `choices[]`). Le risque sur les arêtes est **faible** — la première rédaction le surestimait.
3. **Écrire sans copie périmée.** La règle n'est pas « jamais de spread » — c'est **« ne jamais écrire depuis une copie complète périmée »**. `updateNode(id, {data:{line}})` est **sûr** : `updateDialogueNodeInDocumentSoT` patche champ par champ (`nodeSlice.ts:160-169`, `if (data.line !== undefined) docNode.line = data.line`). Pour le texte d'une réponse, reconstruire `choices` depuis le tableau **courant du store** avec un seul `text` changé — `targetNode`, `choiceId` et `test*Node` sont préservés par construction. `mergeDialogueNodeFormIntoStoreData()` (`mergeNodeEditorForm.ts:18-69`) attend un `DialogueNodeData` complet et **n'est pas appelable depuis le nœud** : ne pas chercher à l'utiliser là.
4. **React Flow et le clavier** : `deleteKeyCode` est absent du bloc de props (`GraphCanvas.tsx:638-683`) et **n'a pas besoin d'être configuré** — `isInputDOMNode` protège `input`, `textarea` et `contenteditable`. Le vrai danger est maison : `useGraphToolbar.ts` enregistre `delete`, protégé par `useKeyboardShortcuts.ts:141-157` ; mais `escape` est dans `allowedInInputs` (`:148`) et tire depuis un champ.
5. **Synchro descendante absente** : `NodeEditorPanel.tsx:263` garde `reset` derrière `selectionChanged`, et l'effet d'empreinte (`:303-336`) ne hache que les champs de connexion (`mergeNodeEditorForm.ts:158-172` — `targetNode`, `test*Node`, `nextNode`, `visibilityConditions`, `choiceEffects` ; **ni `line`, ni `speaker`, ni `title`, ni `choices[].text`**). Il n'existe **aucun** chemin store → formulaire pour les champs texte à sélection constante. C'est le trou de la story 18.3.
6. **Undo absent sur les champs** : `updateNode` (`nodeSlice.ts:489`) ne pousse aucun snapshot. `cloneSnapshot` (`undoSlice.ts:18-34`) deep-clone tous les nœuds + le document + le layout, et `MAX_UNDO_SNAPSHOTS = 50` (`:9`) — une révision par flush effacerait tout l'historique structurel en 5 secondes de frappe. C'est le chantier de la story 18.4.
7. **Gestes du nœud à neutraliser** : clic droit (`DialogueNode.tsx:371-378`, `preventDefault` tue le menu natif), double-clic (`useReactFlowHandlers.ts:260-262` → `fitView` 300 ms), `title={NODE_DRAG_TOOLTIP}` (`:385`, s'affiche pendant la frappe), appui long tactile (`useGraphContextMenuLongPress.ts:72`, handlers en capture).
8. **Perf** : le re-render global **existe déjà** (`nodeSlice.ts:153,185-186` + `DialogueNode.tsx:177` qui souscrit `state.nodes` en entier). Harnais de mesure déjà livré par la story 16.6 : `e2e/perf-document-load.spec.ts`, p95 **load / drag / frappe**, seuils dans `docs/architecture/adr-008-perf-targets.md`. **Mesurer, pas affirmer.**
9. **Pas de doublon d'epic** : Epic 14 garde `Tab` entre nœuds et les tokens de focus ; Epic 17 garde le responsive global ; Epic 12 garde les raccourcis et l'aide clavier. Cette epic ne traite que l'intérieur du nœud — et **anticipe** Epic 14 sur l'ARIA des champs in-situ (à déclarer, pas à re-spécifier plus tard).

---

### Story 18.1: Densité adaptative, réplique intégrale et titre rendu (FR123)

> **Remplacée le 2026-11-20 par les stories 20.7 et 20.8** (cartes de texte, paliers de zoom). Non implémentée ; conservée pour l'historique.

As a **auteur de dialogues**,
I want **voir la réplique PNJ en entier et le titre du nœud que je travaille, sans que le graphe entier devienne illisible**,
So that **je peux juger le texte sans ouvrir le panneau de droite ni survoler quoi que ce soit**.

**Objectif US (vérification existant):** `DialogueNode.tsx:195` tronque à 100 caractères. La hauteur est **déjà** adaptative (`:386-410` `minHeight:120` / `maxHeight:500`, zone de contenu `:600-601` en `flex:'1 1 auto'`) — il n'y a aucune hauteur fixe à défaire. Le titre (`data.title`) n'est **pas rendu** : `:133` ne l'utilise que pour l'attribut `title=` de l'infobulle du speaker (`:565`). Le rendu du titre appartient à cette story, pas à 18.7.

**Acceptance Criteria:**

**Given** un nœud non sélectionné, ou plusieurs nœuds sélectionnés
**When** le graphe est rendu
**Then** le nœud affiche la densité **résumé** conforme à la maquette 2026 — speaker, réplique abrégée, `N RÉPONSES · N flags`
**And** aucune régression visuelle par rapport à l'état actuel

**Given** un nœud **seul sélectionné** (D3)
**When** le nœud est rendu
**Then** la réplique est affichée **intégralement**, sans troncature
**And** le titre du nœud est rendu dans l'en-tête
**And** la largeur reste **280 px** et la hauteur croît jusqu'à **440 px**, puis le contenu **scrolle à l'intérieur du nœud**
**And** la molette au-dessus de la zone scrollable ne zoome **pas** le canvas (classe `nowheel`)

**Given** un nœud déplié dont les voisins sont proches
**When** il grandit
**Then** il passe au-dessus d'eux via `elevateNodesOnSelect` (z = 1000, acquis sans code) et **ne les déplace pas**
**And** au retour en résumé il reprend exactement son encombrement initial
**And** aucun re-layout automatique n'est déclenché par un changement de densité

**Given** la densité dépliée
**When** le nœud est rendu
**Then** la typographie respecte les tokens de la refonte 2026 — serif pour la réplique (`:594`), mono pour les métadonnées (`:615`) — et l'échelle d'espacement du design system

**Given** le harnais de perf de la story 16.6 (`e2e/perf-document-load.spec.ts`)
**When** je l'exécute avant et après la story sur la fixture confort (< 500 nœuds, 4 choices)
**Then** **p95 load et p95 drag ne régressent pas** au-delà des seuils de `docs/architecture/adr-008-perf-targets.md`
**And** `DialogueNode.tsx:177` ne souscrit plus `state.nodes` en entier (lecture par `useGraphStore.getState()` au moment de l'appel) — correctif d'une ligne, prérequis de toute la suite
**And** `transition: 'all 0.2s ease'` (`:405`) est remplacé par une transition sur propriétés nommées, pour éviter la rafale de `ResizeObserver` à chaque bascule de densité

**Livrables documentaires (UX-DR1, UX-DR7) :**
- Réviser `etats-2a-2e.dc.html` **bloc 2e** : le nœud `SÉLECTIONNÉ` (`:144-157`) devient la variante dépliée ; l'annotation `:251` devient « le nœud dit trois choses **au repos** ; sélectionné, il dit tout ».
- Réviser `README.md` §F (`:109-119`) : ajouter la densité dépliée, la hauteur max, **et corriger la largeur 220 → 280 px**.
- Poser une levée d'ambiguïté dans `.claude/rules/ui_redesign_2026.md`, sur le modèle de celles de `design-system-foundation.md:66-69`. **Sans elle, la règle continue d'imposer la fidélité à un écran révisé** — elle se charge automatiquement sur `frontend/src/**`.

**Dimensionnement :** 2 sessions.

**References:** FR123, NFR-P1, NFR-P4, UX-DR1, UX-DR3, UX-DR7, D3, garde-fous 1 et 8

---

### Story 18.2: Réponses PJ affichées en lignes dans le nœud (FR124 — lecture)

> **Remplacée le 2026-11-20 par les stories 20.7 et 20.8** (réponses jamais coupées, un port par réponse, 4 issues en sorties). Non implémentée ; conservée pour l'historique.

As a **auteur de dialogues**,
I want **lire le texte de chaque réponse joueur directement dans le nœud déplié**,
So that **je peux juger la cohérence réplique ↔ réponses d'un seul regard, sans survoler les pastilles une par une**.

**Objectif US (vérification existant):** le texte des réponses n'est accessible qu'en **tooltip au survol d'un handle** (`DialogueNode.tsx:631-636`). Le nœud n'affiche qu'un compteur. **Lecture seule** ici ; l'édition arrive en 18.6.

**Acceptance Criteria:**

**Given** un nœud déplié avec N réponses
**When** le nœud est rendu
**Then** chaque réponse apparaît comme une **ligne** du corps du nœud, dans l'ordre de `choices[]`
**And** la distinction visuelle **réplique PNJ / réponses PJ** reste immédiatement lisible (serif vs lignes compactes, pastille orange conservée)

**Given** un nœud en densité résumé
**When** le nœud est rendu
**Then** le compteur `N RÉPONSES` est conservé tel quel

**Given** l'arbitrage **scroll interne (18.1) vs handles par ligne**
**When** la story est implémentée
**Then** une décision est prise et documentée dans le code, parmi : **(a)** seule la réplique scrolle et les lignes de réponses restent hors zone scrollable, ou **(b)** les handles restent sur le bord du nœud et seuls les *libellés* vivent sur les lignes
**And** aucun `<Handle>` ne se trouve dans une région `overflow:auto` — il serait clippé et ses `handleBounds`, mesurés au DOM, suivraient le scroll
**And** `overflow:'visible'` sur la racine (`:403`) est préservé : il est requis par les handles (`:781`, `bottom:10`) et par le lien « Voir le prompt » (`:928`)

**Given** des réponses portant conditions, effets, skill checks ou coût d'effort
**When** le nœud est déplié
**Then** ces attributs restent signalés par les **indicateurs compacts existants** (pastille, anneau d'effets `:785-787`, marqueur `COND.`) et **non** dépliés en toutes lettres
**And** leur édition reste au panneau de droite (hors périmètre de cette epic)

**Given** un nœud dont les réponses sont connectées
**When** le rendu des handles change
**Then** l'identifiant reste `choice:${choiceId}`
**And** **aucune arête n'est détachée, mal ciblée ni perdue** — test de régression sur un dialogue à branches multiples
**And** les arêtes restent attachées sans scintillement au basculement de densité

**Given** le tooltip de choix (`:631-636`) et `CHOICE_TOOLTIP_BOTTOM_PX` (`:102`)
**When** les réponses sont affichées en lignes
**Then** le sort du tooltip est tranché explicitement : supprimé, ou conservé pour la seule densité résumé
**And** le code mort éventuel est retiré

**Dimensionnement :** 1 session si l'arbitrage scroll/handles est tranché en 18.1 ; 2 sinon.

**References:** FR124, NFR-P4, ADR-008 (`choiceId`), garde-fou 2

---

### Story 18.3: Synchro descendante store → panneau sur les champs texte (FR127)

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

### Story 18.4: Annulation — `updateNode` transactionnel et coalescence d'undo (FR126)

As a **auteur de dialogues**,
I want **pouvoir défaire ce que je viens d'écrire**,
So that **l'absence de bouton Annuler ne me laisse pas sans filet**.

> 🔴 **Story nouvelle.** Elle n'existait pas dans la première rédaction, qui présupposait un mécanisme d'annulation déjà en place (« zundo »). Il n'existe pas. **D2 — le refus du brouillon — n'est valide qu'avec cette story.**

**Objectif US (vérification existant):** `updateNode` (`nodeSlice.ts:489`) fait un `set()` nu + `markDirty()`. Contrairement à `addNode` (`:459`), `deleteNode` (`:516`) et tout `edgeSlice`, il ne passe **pas** par `runGraphTransaction` et ne pousse **aucun** `_pushUndoSnapshot`. Les éditions de champ ne sont pas dans la pile undo — ni avant, ni après cette epic, sans cette story.

> ✅ **État au 2026-11-20 — le cœur est livré.** Le commit `61462f0a8` (2026-11-12) fait passer `updateNode` par `runGraphTransaction` et regroupe les frappes par rafales d'une seconde (`UNDO_COALESCE_WINDOW_MS`, `nodeSlice.ts:467`) ; c'est testé par `frontend/src/__tests__/graphStore.updateNodeUndo.test.ts`, dont « 30 s of continuous typing does not consume the undo history ». Les deux premiers critères ci-dessous sont donc **remplis** : ne pas les recoder, ne pas re-tester la coalescence.
>
> **Reste à faire (tranche 1 bis d'Epic 20, 1 session)** :
> 1. CTRL+Z et CTRL+Y **dans un champ** : `allowedInInputs` (`useKeyboardShortcuts.ts:109`) ne contient ni `ctrl+z` ni `ctrl+y` ; trancher entre les y ajouter (en vérifiant l'effet sur les `<textarea>` du panneau) et une gestion par le champ avec `stopPropagation`. Test composant : après l'undo du store, le champ affiche le texte restauré et la frappe suivante part de ce texte (pas de l'ancien DOM).
> 2. L'annonce au lecteur d'écran (NVDA sous Windows en référence) d'un undo qui restaure du texte.
> 3. La mesure du nombre de clones par minute de frappe, consignée.

**Acceptance Criteria:**

**Given** une édition de champ (réplique, speaker, titre, texte de réponse)
**When** elle est poussée au store
**Then** elle passe par `runGraphTransaction` et produit une entrée dans la pile undo

**Given** une frappe continue dans un champ
**When** les snapshots sont produits
**Then** ils sont **coalescés par inactivité** — une pause de saisie clôt l'unité d'édition, pas chaque caractère
**And** `Ctrl+Z` défait une **unité d'édition sensée**, pas un caractère
**And** 30 secondes de frappe continue ne consomment **pas** les 50 emplacements de `MAX_UNDO_SNAPSHOTS` (`undoSlice.ts:9`), donc n'effacent pas l'historique structurel — un test le vérifie

**Given** le coût de `cloneSnapshot` (`undoSlice.ts:18-34` — deep-clone de tous les nœuds, du document et du layout)
**When** la coalescence est implémentée
**Then** le nombre de clones par minute de frappe est mesuré et documenté
**And** p95 frappe (`e2e/perf-document-load.spec.ts`) ne régresse pas

**Given** le focus dans un champ in-situ
**When** je presse `Ctrl+Z`
**Then** l'undo **du store** s'applique, pas l'undo natif du navigateur sur le DOM
**And** la décision est prise et documentée : soit `ctrl+z` entre dans `allowedInInputs` (`useKeyboardShortcuts.ts:148`) — **en vérifiant alors l'effet sur les `<textarea>` du panneau** — soit le champ gère `Ctrl+Z` lui-même et stoppe la propagation

**Given** un undo qui restaure du texte
**When** il s'applique
**Then** le changement est annoncé au lecteur d'écran (UX-DR9) — un undo dans un champ sans mode est l'opération la plus désorientante pour qui ne voit pas l'écran

**Given** `Ctrl+Y` dans un champ in-situ
**When** une annulation vient d'être faite
**Then** le rétablissement du store s'applique, avec la même règle que `Ctrl+Z`

**Dimensionnement :** 2 sessions à l'origine ; **1 session** pour le reste à faire (estimation).

**References:** FR126, NFR-R3, NFR-A3, UX-DR9, ADR-006, D2, garde-fou 6, commit `61462f0a8`

---

### Story 18.5a: Champ d'écriture seul, testé hors graphe (FR122, FR126) — tranche 1 bis d'Epic 20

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

### Story 18.5b: Monter le champ dans le bloc de script et la carte, verrouiller le panneau (FR122, FR126, FR127) — tranche 2 d'Epic 20

As a **auteur de dialogues**,
I want **cliquer dans une réplique du Script ou d'une carte et écrire aussitôt**,
So that **je corrige une ligne en une seconde, sans panneau**.

**Objectif US :** après 20.6 (bloc de script) et 20.7 (carte). C'est la **première** story qui met un champ in-situ en service : elle porte donc le verrouillage qui remplace 18.3 (constat B2).

**Acceptance Criteria:**

**Given** un bloc de script, ou une carte au palier « écrire »
**When** je clique une fois dans la réplique
**Then** le champ de 18.5a se monte, curseur à la position cliquée, et je peux écrire
**And** le panneau de droite ne s'ouvre pas en édition (D1)

**Given** une carte au palier « lire » ou « situer », ou plusieurs cartes sélectionnées
**When** je clique ou fais un lasso
**Then** aucun champ n'est monté (la carte se sélectionne ; un lasso sur dix cartes ne monte aucun champ)

**Given** `NodeEditorPanel` monté (drapeau `legacyInspector` ou état actuel)
**When** un champ in-situ est en service
**Then** son champ `line` est **en lecture seule** et son flush ne l'écrit plus (`choices[].text` suit en 18.6, `speaker` et `title` en 18.7 : aucun champ ne se verrouille avant que son champ in-situ existe)
**And** un test de régression couvre les scénarios A, B, C de 18.3 (boucle d'écrasement, flush au démontage, sauvegarde depuis un formulaire périmé) : aucune saisie in-situ n'est écrasée
**And** `choices[N].targetNode` reste préservé par le flush des champs non textuels (conditions, effets, tests)

**Given** l'onglet Éditer (`UnityDialogueEditor`)
**When** un champ in-situ est en service
**Then** la même règle s'applique, au même rythme, avec le lien « écrire dans la scène » vers le Script ; retrait en 20.15

**Given** `requestNodeEdit` (« Nouveau nœud », « Écrire la première réplique » de la fiche de scène)
**When** le champ in-situ est en service
**Then** la demande route vers le champ, jamais vers un panneau verrouillé

**Given** une carte dont le texte dépasse 12 lignes
**When** le champ est monté
**Then** il défile à l'intérieur de la carte, sans en changer la largeur (360 px, ou 280 px plan B)

**Given** le survol de la zone de réplique
**When** aucun champ n'est monté
**Then** une affordance discrète apparaît (curseur texte, filet), sans dégrader la lisibilité (UX-DR2)

**Dimensionnement :** 1,5 session (estimation).

**References:** FR122, FR126, FR127, NFR-R3, ADR-006, A14, D1, story 18.5a, stories 20.6 et 20.7, scénarios A/B/C de 18.3

---

### Story 18.5: Éditer la réplique PNJ dans le nœud (FR122, FR126) — **découpée le 2026-11-20 en 18.5a et 18.5b**

> Les critères ci-dessous sont la rédaction d'origine, gardée pour l'historique. Ils sont repris et corrigés par 18.5a et 18.5b ; là où ils divergent (« densité dépliée », règle des deux clics), 18.5a et 18.5b font foi.

As a **auteur de dialogues**,
I want **cliquer dans la réplique affichée dans le nœud et écrire directement, sans bouton ni bascule**,
So that **je corrige une ligne en une seconde au lieu de traverser le panneau de droite**.

**Objectif US (vérification existant):** le nœud est aujourd'hui 100 % lecture seule — aucun `input`, aucun `contentEditable`. Toute écriture passe par `NodeEditorPanel`.

**Acceptance Criteria:**

**Given** un nœud seul sélectionné, en densité dépliée
**When** je clique une seule fois dans le texte de la réplique
**Then** le curseur se place à l'endroit cliqué et je peux écrire immédiatement
**And** aucun bouton « Modifier », aucune bascule de mode, aucun double-clic (D1)
**And** le panneau de droite **ne s'ouvre pas** en édition (D1)

**Given** un nœud non sélectionné en densité résumé
**When** je clique dans la zone de réplique
**Then** le nœud est sélectionné et déplié, curseur **en fin de réplique**
**And** un second clic place le curseur à l'endroit cliqué (D1)

**Given** que je saisis dans la réplique
**When** une frappe est enregistrée
**Then** la valeur est poussée au store dans un délai **≤ 100 ms** (ADR-006)
**And** l'écriture est un patch mono-champ (`updateNode(id, {data:{line}})`), **jamais** une copie complète du nœud (garde-fou 3)
**And** aucun brouillon local n'est conservé

**Given** le champ de saisie
**When** il est implémenté
**Then** c'est un **`<textarea>` auto-grandissant** (D4), pas un `contentEditable`
**And** coller depuis un traitement de texte insère du **texte plat**, sans balise ni style
**And** la position du curseur survit au re-render provoqué par la frappe

**Given** que je saisis
**When** je presse `Échap`
**Then** la saisie est **conservée** (déjà au store), le focus quitte le champ, le nœud reste sélectionné (D2)
**And** l'événement est `stopPropagation` : aucun panneau latéral ne se replie (`Dashboard.tsx:475-487`)

**Given** une saisie que je veux défaire
**When** je presse `Ctrl+Z`
**Then** l'undo du store restaure l'unité d'édition précédente (story 18.4)

**Given** que je sélectionne du texte à la souris
**When** je glisse le curseur
**Then** la sélection s'effectue et **le nœud ne se déplace pas** (classe `nodrag`)

**Given** que je saisis dans la réplique
**When** je presse `Backspace` ou `Suppr`
**Then** le caractère est effacé et **le nœud n'est pas supprimé** — test de régression explicite
**And** aucune configuration de `deleteKeyCode` n'est nécessaire (`isInputDOMNode` protège déjà `textarea`)

**Given** les gestes du nœud qui entrent en conflit avec l'édition de texte
**When** le pointeur est dans la zone éditable
**Then** les quatre sont neutralisés : **clic droit** rend le menu natif (copier/coller, correcteur) au lieu du menu du nœud (`DialogueNode.tsx:371-378`) ; **double-clic** sélectionne un mot sans déclencher `focusNode`/`fitView` (`useReactFlowHandlers.ts:260-262`) ; **l'infobulle** `NODE_DRAG_TOOLTIP` (`:385`) ne s'affiche pas au-dessus du texte ; **la molette** scrolle le contenu sans zoomer le canvas

**Given** le mode **playthrough reader**, le mode **preview de dialogue**, ou une session **invité**
**When** je clique dans le texte d'un nœud
**Then** **aucune édition ne s'active** et aucune affordance d'édition n'est affichée
**And** `isGuest` est rendu accessible au nœud — il est aujourd'hui calculé dans `GraphCanvas.tsx:229` et `DialogueNode` ne lit aucun `useAuthStore`

**Given** un nœud en densité résumé
**When** je survole la zone de réplique
**Then** une affordance d'édition discrète apparaît (curseur texte, filet au survol) sans dégrader la lisibilité (UX-DR2)

**Given** un champ de réplique vide
**When** il est rendu
**Then** il porte un **placeholder** disant ce qui s'y écrit (UX-DR10) — invariant « chaque surface vide dit ce qui s'y affichera » (`design-system-foundation.md:32`)

**Given** un lecteur d'écran
**When** le focus entre dans un champ in-situ
**Then** le champ porte un rôle et un nom accessibles (UX-DR8)

**Dimensionnement :** 2 à 3 sessions. **La story la plus sous-estimée de la première rédaction.** Découpage suggéré : **18.5a** champ `<textarea>` + `nodrag`/`nowheel` + les quatre gardes pointeur + modes lecture seule + `isGuest` ; **18.5b** `Échap`, `Ctrl+Z`, affordance, règle 1er/2e clic, placeholder, ARIA.

**References:** FR122, FR126, NFR-P4, NFR-R3, NFR-A3, ADR-006, UX-DR2, UX-DR8, UX-DR10, D1, D2, D4, Epic 9 (preview), `guest_first_auth`, garde-fous 3, 4 et 7

---

### Story 18.6: Éditer le texte des réponses PJ dans le nœud (FR124, FR126)

As a **auteur de dialogues**,
I want **écrire le texte de chaque réponse joueur directement sur sa ligne dans le nœud**,
So that **j'écris une réplique et ses réponses d'un seul geste, au même endroit**.

> **Tranche 2 d'Epic 20, après 18.5b.** Critères réécrits le 2026-11-20 : les réponses ne sont plus les « lignes » de 18.2 (remplacée) mais celles du bloc de script (20.6) et de la carte (20.7), jamais coupées, un port chacune.

**Acceptance Criteria:**

**Given** un bloc de script, ou une carte au palier « écrire », avec N réponses
**When** je clique une fois dans le texte d'une réponse
**Then** le champ de 18.5a s'y monte, curseur à la position cliquée, et je peux écrire, selon les mêmes règles qu'en 18.5a et 18.5b
**And** `choices[].text` passe en lecture seule dans `NodeEditorPanel` et l'onglet Éditer

**Given** la liste des réponses d'un bloc ou d'une carte
**When** je veux en ajouter ou en retirer une
**Then** « + Réponse » est sous la liste ; la suppression apparaît au survol ou au focus de la réponse, avec toast d'annulation, sans modale

**Given** que je modifie le texte d'une réponse
**When** la valeur est poussée au store
**Then** `choices` est reconstruit depuis le tableau **courant du store** avec un seul `text` changé (garde-fou 3)
**And** `choiceId` est **inchangé**, `targetNode` est **préservé** — test de régression vérifiant que l'arête sortante pointe toujours vers le même nœud
**And** l'ordre de `choices[]` est inchangé

**Given** une réponse portant un `test` (skill check)
**When** j'édite son texte
**Then** la barre de test dérivée garde son **identifiant** et ses **quatre arêtes de résultat** pendant toute la frappe (après 20.8 : les quatre handles d'issue de la réponse et leurs `test*Node`)
**And** `updateDialogueNodeDirectly` (`nodeSlice.ts:292-340`) reconstruit les TestNodes sans les recréer — conformité `.claude/rules/testnode_sync.md`
**And** un test de régression couvre la frappe continue sur un choix porteur de test

**Given** une réponse dont le texte devient vide
**When** je quitte le champ
**Then** la réponse **n'est pas supprimée** et son `choiceId` est conservé
**And** elle porte « ▲ RÉPONSE VIDE » : un avertissement, pas une erreur de saisie (board `Carte`), relié au champ par `aria-describedby` (UX-DR11)

**Given** un nœud sans réponse (`nextNode` simple)
**When** sa carte ou son bloc est rendu
**Then** aucune réponse n'est affichée

**Given** une frappe continue dans une réponse du **bloc de script**
**When** elle est poussée au store
**Then** les mêmes garanties de liens s'appliquent (`choiceId`, ordre, `targetNode`, `test*Node`) : c'est le même champ, avec le même test

**Given** un document exporté vers Unity après édition in-situ
**When** la validation de schéma s'exécute
**Then** le document reste conforme v1.1.0 et `choiceId` est présent sur chaque réponse (ADR-008)

**Modes lecture seule :** les exclusions de 18.5a s'appliquent identiquement.

**Dimensionnement :** 1 session, le composant de champ étant posé par 18.5a.

**References:** FR124, FR126, ADR-008, UX-DR11, `testnode_sync`, garde-fou 3, stories 18.5a, 18.5b, 20.6, 20.7

---

### Story 18.7: Éditer le speaker et le titre dans le nœud (FR125, FR126)

As a **auteur de dialogues**,
I want **corriger qui parle et le titre du nœud sans quitter le canvas**,
So that **renommer un locuteur ne me coûte pas un aller-retour vers le panneau**.

**Prérequis :** ~~le titre doit être rendu dans le nœud — livrable de 18.1~~. **Révisé le 2026-11-20** : 18.1 est remplacée ; le titre et le locuteur sont rendus dans l'en-tête de la carte (20.7) et du bloc de script (20.6). Tranche 2 d'Epic 20, après 18.5b.

**Acceptance Criteria:**

**Given** l'en-tête d'un bloc de script, ou d'une carte au palier « écrire »
**When** je clique sur le nom du locuteur
**Then** je peux l'éditer sur place, selon les mêmes règles qu'en 18.5a et 18.5b
**And** `speaker` et `title` passent en lecture seule dans `NodeEditorPanel` et l'onglet Éditer

**Given** l'en-tête d'un bloc de script, ou d'une carte au palier « écrire »
**When** je clique sur le titre
**Then** je peux l'éditer sur place, selon les mêmes règles qu'en 18.5a et 18.5b

**Given** une fiche de scène livrée (20.4)
**When** j'édite le locuteur
**Then** il est autocomplété depuis la distribution de la fiche (graphies rapprochées) ; une valeur hors fiche reste permise

**Given** le speaker rendu en capitales (`text-transform: uppercase`, `DialogueNode.tsx:557`)
**When** je saisis en minuscules
**Then** l'affichage reste en capitales et la **donnée conserve la casse saisie** (board `Carte`)

**Given** que je modifie le locuteur ou le titre
**When** la valeur est poussée au store
**Then** les champs non touchés sont **intacts** — `choices`, `nextNode`, `stableID`, métadonnées de génération

**Given** un speaker qui n'existe pas dans le GDD
**When** je quitte le champ
**Then** aucun avertissement n'est attendu de cette story — l'avertissement « Speaker 'X' non trouvé dans le GDD » **n'existe pas** (vérifié le 2026-10-07 : absent du frontend et du backend)
**And** il reste **à créer**, une seule fois, pour couvrir les deux chemins d'édition (panneau et in-situ) — porté par la story 1.5 d'Epic 1, pas par celle-ci

> ⚠️ **Correction du 2026-10-07.** Cette AC affirmait que l'avertissement est « conservé » sur le chemin in-situ, en citant la story 1.5. **Il n'y a rien à conserver** : la story 1.5 le décrivait comme implémenté alors qu'il ne l'a jamais été — `grep` sur `frontend/src/`, `api/`, `services/` et `core/` ne renvoie rien. La story 1.5 a été réécrite en conséquence ; l'avertissement y est acté comme reste-à-faire. Le spécifier dans Epic 18 reviendrait à le spécifier deux fois.

**Given** un speaker ou un titre long
**When** il dépasse la largeur du nœud
**Then** l'ellipse est conservée en affichage, et le champ montre la valeur complète pendant l'édition

**Given** une génération de réplique dans le graphe (suite, régénération, lot)
**When** l'IA renvoie la réplique
**Then** elle propose avec elle un titre de nœud de 3 à 5 mots, qui dit de quoi parle la réplique, écrit dans `title`
**And** ce titre s'édite comme un titre écrit à la main ; une réplique sans titre (écrite à la main ou plus ancienne) n'en reçoit aucun d'office
**And** le palier « situer » le montre au-dessus de la première phrase (board `Paliers`)

> Ajout du 2026-12-09, sur retour d'usage : au palier « situer », une carte sans titre ne disait pas de quoi elle parlait. Aujourd'hui, `UnityDialogueGenerationResponse.title` est le titre **du dialogue**, pas du nœud : le titre de nœud est un champ de sortie à ajouter au schéma de génération et à son prompt (`.claude/rules/structured_output.md`).

> **Implémentée le 2026-12-10** (`spec-18-7-locuteur-et-titre-dans-la-carte-et-le-bloc.md`). Aucun champ de sortie ajouté : l'IA renvoyait déjà un libellé court par réplique (`displayName`), désormais demandé en 3 à 5 mots et écrit dans `title` par `enrich_with_ids`. Sans libellé, pas de titre. L'onglet Éditer n'a jamais eu de champ de titre de nœud : seul le locuteur y passe en lecture, quand le dialogue a une scène.

**Dimensionnement :** 1 session, le titre étant rendu par 20.6 et 20.7.

**References:** FR125, FR126, garde-fou 3, stories 18.5a, 18.5b, 20.4, 20.6, 20.7, `epic-01.md:311-314`

---

### Story 18.8: Indicateur de synchronisation et annonce accessible (UX-DR4)

As a **auteur de dialogues**,
I want **un signal permanent et honnête me disant que mon texte est enregistré**,
So that **l'absence de bouton « Enregistrer » ne se traduise pas par un doute permanent**.

> **Tranche 1 bis d'Epic 20 (2026-11-20).** Aucune dépendance de géométrie : l'indicateur vit aujourd'hui dans l'en-tête du graphe et rejoindra la barre d'état en 20.5 sans changer de composant. Lecteur d'écran de référence : NVDA sous Windows.
>
> ⚠️ **Story fortement réduite.** La première rédaction la présentait comme un chantier neuf. **L'essentiel existe déjà** : `SaveStatusIndicator.tsx` porte `SyncStatusDisplay = 'synced' | 'offline' | 'error'`, `ackSeq` et `pendingCount` ; `graphJournal.ts` implémente le journal IndexedDB avec `snapshot.ackSeq` / `pending.seq` ; la maquette le dessine déjà (`README.md:104-105`, `etats-2a-2e.dc.html:102` → `ENREGISTRÉ · 11:24`). **Vérifier et compléter, ne pas recréer** — un second indicateur concurrent serait une régression.

**Contexte de l'arbitrage :** ADR-006 supprime le bouton Enregistrer, et c'est la bonne décision. Mais `responsive-design-accessibility.md:35` fixe la cible du projet à **WCAG 2.1 niveau A**, et **3.2.2 *On Input* est de niveau A** — pas « l'esprit » d'un critère AA optionnel. L'arbitrage reste défendable (3.2.2 interdit un *changement de contexte* sur saisie ; un autosave sans déplacement de focus n'en est pas un), mais il se paie. **Cette story est la contrepartie non négociable de D2**, avec la story 18.4.

**Acceptance Criteria:**

**Given** l'éditeur de graphe ouvert
**When** aucune modification n'est en attente
**Then** l'indicateur existant (`GraphSaveStatusIndicator`, libellés mono) affiche « ENREGISTRÉ · hh:mm », visible sans action — **composant réutilisé, pas un second**

**Given** que je viens de saisir du texte in-situ
**When** les modifications sont en cours d'envoi
**Then** il affiche « ENREGISTREMENT… », sans compte de changements (le compteur actuel ne vaut que 0 ou 1)
**And** revient à « ENREGISTRÉ · hh:mm » à l'acquittement (`ackSeq`, ADR-006) ; hors ligne, « HORS LIGNE — MODIFICATIONS GARDÉES » (board `Gestes`)

**Given** une erreur de synchronisation (hors-ligne, 409, erreur serveur)
**When** l'envoi échoue
**Then** l'indicateur passe en **erreur** distinguable, et le travail reste conservé dans le journal IndexedDB
**And** aucun texte saisi n'est perdu ni écrasé silencieusement (**NFR-R3**)

**Given** un lecteur d'écran actif
**When** l'état de synchronisation change
**Then** les états informatifs sont annoncés via `aria-live="polite"`, **agrégés** et non émis à chaque frappe
**And** l'état **erreur** est annoncé en `assertive` / `role="alert"` — conforme à `epic-14.md:316-317` et `component-strategy.md:171`, et **non en `polite`** comme le prévoyait la première rédaction

**Given** le principe produit (2026-11-11 : tout se sauvegarde seul)
**Then** aucun bouton « Synchroniser maintenant » ni « Enregistrer » n'est ajouté

**Dimensionnement :** 1 session (vérification + complétion + ARIA).

**References:** FR126, NFR-A3, NFR-R3, UX-DR4, ADR-006 (exigence porteuse réelle de l'indicateur), D2

---

### Story 18.9: Clavier — pattern composite, focus visible, curseur à la création (FR128, FR122)

As a **auteur de dialogues au clavier**,
I want **entrer dans un nœud, enchaîner ses champs, en sortir, et commencer à écrire dès qu'un nœud est créé**,
So that **écrire un nœud complet reste une séquence de frappe continue**.

**Objectif US (référence Articy):** Articy:draft X place le curseur **avant même le premier clic** et enchaîne les champs au `Tab`. C'est le gain de friction le plus élevé et le moins cher de l'epic. Mais `Tab` est chez nous une ressource partagée avec Epic 14 — d'où D5.

> **Découpage (2026-12-10) :** **lot A livré** (spec `spec-18-9-clavier-composite-focus-visible-curseur-a-la-creation.md`) — carte et bloc en widget composite, chaîne de champs, ÉCHAP, palier tenu par la carte en écriture, zoom à 100 % à l'entrée sous 75 %, curseur à la création, ESPACE (reliquat 18.7), token `focus`, aide clavier. **Lot B livré** (spec `spec-18-9b-tab-entre-cartes-ordre-du-flux.md`) — ordre de `Tab` entre cartes selon le flux (rang depuis l'ouverture, puis ordre vertical, ou horizontal en disposition « De haut en bas »), carte amenée en vue au focus sans changer de zoom, sortie du canvas vers l'élément voisin de la page et entrée sur la dernière carte focalisée (sinon la sélectionnée, sinon l'ouverture ou la dernière du flux), liens et « → TITRE » hors des arrêts de tabulation. `Tab` après « + Réponse » va à la carte suivante du flux.
>
> **Tranche 2 d'Epic 20, après 18.5b–18.7 et 20.8 ; révisée le 2026-11-20 (constats B1, C4).** « Nœud » se lit « carte » (20.7) ; « déplié » se lit « au palier écrire ». **Epic 14 n'est plus attendue** : cette story livre elle-même `Tab` entre cartes (14.1) et les tokens de focus (14.2) pour le graphe et la vue Script ; 14.1 et 14.2 sont absorbées pour ce périmètre. Aucun traitement de `Tab` entre nœuds n'existe aujourd'hui dans `frontend/src/components/graph` (vérifié par le contrôle de readiness).

**Acceptance Criteria:**

**Given** le focus sur le canvas
**When** je presse `Tab` ou `Shift+Tab`
**Then** le focus navigue **entre cartes** — **une carte = un seul arrêt de tabulation** — dans un ordre stable, documenté et testé (rang du flux gauche → droite, puis ordre vertical) ; cette story implémente ce comportement (absorbe 14.1)
**And** une carte hors du champ visible est amenée en vue quand elle reçoit le focus
**And** les champs in-situ **ne sont pas** dans l'ordre de tabulation global : ils ne piègent jamais le focus

**Given** les tokens de focus
**When** une carte, un champ ou une puce reçoit le focus
**Then** l'anneau utilise des tokens de focus ajoutés à `theme/tokenValues.ts` et lus par `redesignTokens.ts` (absorbe 14.2), visibles en Nuit comme en Papier (contraste ≥ 3:1 sur le fond adjacent), et uniquement en `:focus-visible`

**Given** la vue Script
**When** je presse `Tab` hors champ
**Then** le focus va à la suite vide suivante (20.6) ; ce sens de `Tab` n'existe qu'en Script

**Given** le focus sur un nœud (wrapper), seul sélectionné
**When** je presse `Enter`
**Then** j'entre dans la chaîne de champs, curseur en fin de réplique (D5)

**Given** le focus dans la chaîne de champs
**When** je presse `Tab` ou `Shift+Tab`
**Then** le focus circule dans l'ordre visuel de la carte (maquette : locuteur puis titre, corrigé le 2026-12-10) : **Locuteur → Titre → Réplique → Réponse 1 (et ses boutons ×, ■ FIN) → … → Réponse N → « + Réponse »** ; un champ atteint s'ouvre curseur en fin, un bouton prend le focus
**And** `Tab` depuis la réplique atteint le champ suivant — un `<textarea>` ne capture pas `Tab`, donc **aucun `Ctrl+Tab` n'est requis** (D5)
**And** `Enter` dans la réplique insère un retour à la ligne ; dans le locuteur et le titre, `Enter` sort vers la carte
**And** jamais de piège : `Tab` après « + Réponse » quitte la chaîne vers la carte suivante, `Shift+Tab` avant le locuteur revient sur la carte (décision Q2, 2026-12-10)

**Given** le focus dans la chaîne
**When** je presse `Échap`
**Then** je sors de la chaîne et le focus revient au **nœud**, pas au document
**And** l'événement est `stopPropagation` (D2)

**Given** un champ focalisé
**When** il reçoit le focus
**Then** l'indicateur de focus est **visible** et utilise les tokens de focus posés par cette story (UX-DR6)

**Given** le focus qui arrive sur une carte au palier « lire » ou « situer »
**When** j'entre dans la chaîne (`Enter`)
**Then** la carte passe au palier « écrire » **à l'entrée explicite dans la chaîne**, pas à la réception du focus sur le wrapper
**And** ce choix satisfait **WCAG 3.2.1 *On Focus* (niveau A)** : recevoir le focus ne change pas le contexte
**And** sous 75 %, l'entrée (ou la création) zoome la vue à 100 % centrée sur la carte ; ensuite, une carte qui a un champ ouvert ou une demande d'édition reste au palier « écrire » quel que soit le zoom (décision Q1, 2026-12-10, board `Paliers`)

**Given** que je crée un nœud manuellement ou par drag depuis un handle de réponse
**When** la carte apparaît
**Then** elle est seule sélectionnée, au palier « écrire », et le **curseur est déjà dans la réplique** — je peux écrire sans aucun clic
**And** `requestNodeEdit` (routé vers l'in-situ depuis 18.5b) le reste : le panneau ne s'ouvre pas en édition
**And** les tests existants de ce comportement (`graphViewStore.nodeEdit.test.ts`, `GraphEditor.combobox-17_7.test.tsx`) sont mis à jour, pas supprimés

> **Déjà livré** (commit `20e30714c`) : l'entrée « Éditer » appelle `requestNodeEdit` et l'effet de `GraphEditor` honore la demande sur le nœud déjà sélectionné. Le critère ci-dessous reste pour mémoire ; en scène, la demande va au champ de la carte, jamais au panneau.

**Given** l'entrée « Éditer » du menu contextuel d'un nœud
**When** je la clique
**Then** elle ouvre réellement l'édition, via `requestNodeEdit(id)` — aujourd'hui `NodeContextMenu.handleEdit` (`:98-101`) ne fait que `setSelectedNode(id)`, donc un menu nommé « Éditer » qui n'édite pas
**And** l'effet de `GraphEditor.tsx:129-133` est restructuré pour que la requête soit honorée **même quand le nœud est déjà sélectionné** : il ne dépend que de `[selectedNodeId]` et vide la requête lui-même, donc un clic droit sur le nœud courant est aujourd'hui un no-op
**And** `__tests__/NodeContextMenu.test.tsx` AC #2 reçoit l'assertion `requestNodeEdit` (les deux existantes restent valables)
**And** l'AC correspondante de la story 2.12 d'Epic 2 est mise à jour, pas contournée

> Pourquoi ici et pas dans la story 1.5 d'Epic 1, où le bug a été trouvé : le correctif exige de restructurer l'effet que **cette** story restructure déjà pour router `requestNodeEdit` vers l'in-situ. Le corriger en amont serait le corriger deux fois, et un simple renommage de l'entrée de menu serait défait par cette story.

**Given** l'aide clavier de la story 12.3
**When** la chaîne de champs est livrée
**Then** la dépendance est déclarée auprès d'Epic 12 et le contenu de l'aide est amendé — pas modifié en effet de bord (lot A : `generalShortcuts.ts` décrit `Tab`, `Shift+Tab`, `Enter` et `Échap` de la scène, une entrée par touche pour les deux vues)

**Dimensionnement :** 2 sessions. Le non-piégeage du focus dans un canvas React Flow est un chantier a11y à part entière, et la restructuration de l'effet `nodeEditRequest` s'y ajoute. ⚠️ L'absorption de 14.1 et 14.2 peut porter la story au-delà ; à recaler à sa création.

**References:** FR128, FR122, NFR-A1, UX-DR6, D5, Epic 14 (stories 14.1, 14.2, absorbées pour ce périmètre), Epic 12 (story 12.3), stories 18.5a, 18.5b, 20.6, 20.7

---

### Story 18.10: Édition in-situ au tactile sur viewport étroit (FR128)

As a **auteur travaillant sur tablette**,
I want **corriger une réplique ou une réponse au doigt**,
So that **je puisse éditer un dialogue hors de mon bureau**.

> **Intégrée à la story 20.18 (2026-11-20).** L'arithmétique des cibles ci-dessous (440 × 280 px) est à refaire sur la carte de la refonte ; preuve par émulation Playwright (375 px et 768 px), appareil réel vérifié par Marc en fin de tranche.
>
> ⚠️ **Story requalifiée.** La première rédaction annonçait « sans ouvrir un panneau plein écran ». **La prémisse était fausse** : sur viewport étroit, l'inspecteur n'est pas monté (`GraphEditor.tsx:533` → `{!isGraphEditorNarrow && <GraphInspector …>}`), et `NodeEditorPanel` n'est monté nulle part ailleurs dans l'écran graphe. **Il n'existe aujourd'hui aucune surface d'édition de nœud sur narrow.** Cette story n'évite donc pas un panneau — elle est le **seul** chemin d'édition sur tablette, et comble un trou laissé par Epic 17. Sa valeur est plus haute qu'annoncé, et sa priorité s'en trouve relevée.

**Acceptance Criteria:**

**Given** un viewport étroit (< seuil tablette d'Epic 17)
**When** j'appuie sur le texte d'une réplique ou d'une réponse dans un nœud déplié
**Then** l'édition s'active et le clavier logiciel s'ouvre
**And** le champ en cours reste **visible au-dessus du clavier logiciel** — réutilise le viewport dynamique de la story 17.4, livrée

**Given** un appui long de 500 ms dans la zone éditable (`CONTEXT_MENU_LONG_PRESS_MS`)
**When** je veux sélectionner un mot
**Then** la sélection native s'applique et **le menu contextuel du nœud ne s'ouvre pas**
**And** `useGraphContextMenuLongPress.ts:72` exempte la zone éditable — l'allowlist contient déjà `textarea`, ce qui rend le correctif trivial avec D4

**Given** un nœud déplié sur tactile
**When** j'évalue les zones d'appui
**Then** les cibles respectent **44×44 px**, et l'arithmétique est faite : N réponses × 44 px + en-tête + réplique doit tenir dans les 440 px de hauteur et les 280 px de largeur de D3
**And** si elle ne tient pas, une **densité tactile distincte** est spécifiée (typographie et pas d'espacement propres) plutôt qu'un compromis implicite
**And** l'espacement minimal de 8 px entre éléments est respecté (`responsive-design-accessibility.md:60`)

> Note : les 44 px d'Epic 17 sont scopés au **chrome** (`epic-17.md:63-65`). Les étendre au contenu d'un nœud est une **extension assumée** de cette story, pas une reprise de 17.2.

**Given** que je fais glisser mon doigt dans la zone de texte
**When** le geste s'applique
**Then** la sélection ou le scroll du texte s'effectue, **le nœud ne se déplace pas**, et le canvas ne pan pas

**Given** un viewport étroit
**When** j'ai fini de saisir
**Then** un moyen **évident et visible** de quitter l'édition existe (appui hors champ, bouton « Terminé » qui ferme le champ, sans rien « enregistrer » de plus), sans dépendre d'une touche `Échap`

**Dimensionnement :** 2 sessions.

**References:** FR128, UX-DR5, UX-DR12, Epic 17 (stories 17.2, 17.3, 17.4 — livrées), D3, D4

---

### Story 18.11: Non-régression — perf, export, sélection multiple, nœuds pending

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
