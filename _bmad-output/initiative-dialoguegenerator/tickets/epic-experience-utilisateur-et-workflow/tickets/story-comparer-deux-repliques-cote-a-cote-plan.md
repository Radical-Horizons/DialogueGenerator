---
title: 'Comparer deux répliques côte à côte'
type: feature
ticket: 2
created: '2026-12-25'
status: done
baseline_revision: '587a2372ec0c135a345e91e647e949181c7ae15a'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Comparer.dc.html
  - docs/design/refonte-scene/Generer.dc.html
  - docs/design/refonte-scene/Versions.dc.html
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/frontend.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R2

**Problem:** Pour voir si deux branches d'une scène se répètent ou se contredisent, l'auteur fait des allers-retours entre deux répliques.

**Approach:** Une seule fenêtre à deux colonnes (board `Comparer`), ouverte depuis le Graphe, le Script ou la palette. Une rangée par critère : titre, locuteur, réplique, mécaniques, puis chaque réponse au même rang. Chaque rangée dit IDENTIQUE ou DIFFÉRENT, et les mots sans correspondant sont soulignés des deux côtés.

## Boundaries & Constraints

**Always:**
- Rien n'est écrit dans la scène ; aucun appel au modèle ni au serveur.
- L'invité et le lecteur peuvent comparer.
- Une différence n'est jamais dite par la couleur seule : soulignement, mot d'état, « SEULEMENT ICI ».
- Même marque des deux côtés ; aucun mot du registre ancien / nouveau, ajouté / retiré.

**Never:** Comparer entre deux scènes, écrire dans la comparaison, téléphone. Aucun changement aux options d'une génération ni au tiroir Versions. Aucun nouveau raccourci. Pas de reprise de l'ancien canvas (`DialogueNode`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R2 | Sélection | 1, 2, 3 cartes sélectionnées | « Comparer » avec 2 seulement, invité et lecteur compris | — |
| R2 | Recherche | « cicat », « GRISH », « échec » | Filtre sur titre, locuteur et texte entier, sans accents ni casse ; réplique de départ exclue | Rien trouvé : phrase qui le dit |
| R2 | Deux mots échangés | « votre anneau, votre lame » / « votre lame, votre anneau » | Les mots déplacés soulignés dans chaque colonne | — |
| R2 | Didascalie | Même mot dans `*…*` d'un côté, dit de l'autre | Marqué des deux côtés | — |
| R2 | Espaces seuls | Même texte, espaces ou retours différents | DIFFÉRENT, « ESPACES » : jamais « même contenu » | — |
| R2 | Réponses | 2 contre 4 | Alignées par rang ; 03 et 04 « SEULEMENT ICI », en face « Pas de réponse 03 » | — |
| R2 | Mécaniques | DD, trait, effet, condition ou flag différent | Puce ou valeur marquée des deux côtés | — |
| R2 | Identiques | Tout égal | « Même contenu : locuteur, titre, texte, réponses et mécaniques sont identiques. » | — |
| R2 | Retouche | Lot posé, annulation | Contenu et marques à jour, fenêtre ouverte | — |
| R2 | Suppression | Une des deux répliques disparaît | Fenêtre fermée | Message « Comparaison fermée : une des deux répliques n'existe plus. » |

</frozen-after-approval>

## Code Map

Sous `frontend/src/` :
- `utils/wordDiff.ts` -- `tokenizeWords`, table LCS privée `diffTokens` : l'exporter avec un test d'égalité, ne pas en écrire une seconde. `diffWords` et `LineDiff` (ancien / nouveau) ne changent pas.
- `utils/dialogueLineBlocks.ts` -- `parseDialogueLine`, `visibleDialogueBlocks` ; `components/shared/DialogueLineText.tsx` : plages `highlights` en UTF-16 brut, à étendre d'un style « comparaison ».
- `utils/textCardLayout.ts` `mechanicChipItems(choice, {technical:true})` ; `utils/visibilityConditions.ts`, `utils/choiceEffects.ts` ; `components/scene/mechanics/lineMechanicsModel.ts` `lineFlagOf`, `LINE_ENTRY_ALWAYS`.
- `utils/scriptPath.ts` `scriptNodeTitle`, `readNodes`, `pad2` ; `utils/paletteSearch.ts` `foldSearchText`, `highlightSegments`.
- `components/graph/BatchOperationsMenu.tsx` (barre, montée par `GraphEditorHeader.tsx:183`) ; `NodeContextMenu.tsx`, monté par `GraphCanvas.tsx` (modèle `onOpenVersions`) ; `components/scene/script/ScriptBlock.tsx` (`trailing`).
- `components/scene/shell/SceneShell.tsx` : `whyTarget`, `paletteCommands`, `discussionAllowed` (même droit : ni téléphone, ni sans scène), `openInGraph`, `openInScript`, effet sur `sceneId`.
- Modèles : `components/scene/mechanics/RenameMechanicHost.tsx`, `store/versionsDrawerStore.ts`, `components/scene/shell/sceneParts.tsx`, `components/shared/ModalFocusTrap.tsx`, `components/scene/focusSceneFallback.ts`.
- `components/scene/slot/OptionsCompareDialog.tsx` : passe déjà par `ModalFocusTrap`, mais aucun test ne le tient.

## Tasks & Acceptance

**Execution:**
- [x] `utils/wordDiff.ts`, `utils/replyComparison.ts` + tests -- modèle pur : rangées, états, plages marquées par colonne, liste filtrée -- tout ce qui se vérifie sans écran.
- [x] `store/replyComparisonStore.ts` + test -- `allowed`, première et seconde réplique, `openPicker`, `openPair`, `choose`, `close`.
- [x] `components/shared/DialogueLineText.tsx` + test -- style de marque « comparaison ».
- [x] `components/scene/compare/` (`ReplyComparisonHost`, `ReplyComparisonWindow`, liste) + tests -- fenêtre du board, lue en direct dans le store du graphe.
- [x] `sceneParts.tsx`, `SceneShell.tsx` + tests -- import différé, droit, « aller à », palette, fermeture au changement de scène.
- [x] `BatchOperationsMenu.tsx`, `NodeContextMenu.tsx`, `GraphCanvas.tsx`, `ScriptBlock.tsx` + tests -- trois entrées.
- [x] `__tests__/modalKeyboard.test.tsx` -- une ligne pour la fenêtre, une pour `OptionsCompareDialog`.
- [x] `e2e/scene-compare.spec.ts` -- trois entrées, clavier, invité.
- [x] `components/scene/shell/SceneShell.parts.test.tsx` -- la nouvelle fenêtre dans l'inventaire des morceaux différés, `preloadSceneExtras` compris.
- [x] `docs/design/refonte-scene/README.md` -- case e2e du § 13. Ne pas toucher `CLAUDE.md` ni `deferred-work.md` : la session s'en charge.

**Acceptance Criteria:**
- R2: WHEN l'auteur choisit « Comparer avec… » (menu d'une carte, bloc du Script, palette), the system shall proposer les autres répliques, puis ouvrir la même fenêtre que « Comparer ».
- R2: WHILE une réplique est sélectionnée ou lue, the system shall proposer « Comparer avec… — <titre> » dans la palette.
- R2: WHEN l'auteur choisit « aller à », the system shall fermer la fenêtre et montrer la réplique dans le Graphe s'il est ouvert, sinon dans le Script.
- R2: WHEN la fenêtre se ferme par « Fermer », ÉCHAP ou un clic sur le voile, the system shall rendre la sélection et le focus d'avant, ou le focus à la réplique si le bouton d'origine a disparu.
- R2: WHILE la fenêtre est ouverte, the system shall garder TAB dedans et ne laisser agir aucune touche de la scène.
- R2: WHEN la largeur passe sous 768 px ou que la scène change, the system shall fermer la fenêtre.
- R2: WHEN une retouche arrive (lot posé, annulation), the system shall mettre à jour texte et marques sans perdre ni le focus ni la position de défilement de la fenêtre. Test.
- R2: WHEN l'auteur ouvre, choisit, va à une réplique ou ferme, the system shall laisser intacts le document, la pile d'annulation et l'état d'enregistrement, et ne lancer aucune requête. Test.
- R2: WHEN deux répliques de plusieurs milliers de caractères sont comparées, the system shall s'ouvrir et laisser taper dans la liste sans blocage ; le calcul ne se refait que si une des deux répliques change. Test sur le nombre de calculs, pas sur une durée serrée.

## Implementation Notes

- « aller à » depuis le Script vers une réplique qu'aucun chemin n'atteint ouvre le Graphe, seul à pouvoir la montrer.
- Textes qui ne diffèrent que par leurs astérisques : DIFFÉRENT, « ASTÉRISQUES », sur le modèle d'« ESPACES ».
- Mécaniques que ni la carte ni le Script ne résument (repos long, cinématique, note du flag) : montrées seulement si elles diffèrent, telles qu'écrites.

## Plan Change Log

- 2026-12-25, à l'approbation : trois critères ajoutés avec leurs tests (retouche sans perdre focus ni défilement, rien d'écrit ni demandé, longues répliques).

## Review Triage Log

| Lentille | Constat | Verdict | Suite | Preuve |
|---|---|---|---|---|
| quick | `choices[].skillCheck` jamais comparé : deux tests FR94 différents donnent « Même contenu » | medium | patch | Le schéma le porte, `scenarioPlaythroughEngine.ts` le joue, `chipsOf` ne lit que `test` |
| quick | Condition `faction_title` : `titleId` tu dès que `flagId` est posé, donc jamais comparé | low | patch | `formatConditionAtomSummary` ; le schéma admet les deux champs ensemble ; correction d'une ligne |
| quick | Liste : chaque frappe replie de nouveau tous les textes | medium | patch | `highlightSegments` appelle `foldSearchText` sur la source, alors que `ReplyCandidate.folded` l'a déjà |
| quick | Identifiants et note du flag mis en capitales, `-2` devenu `−2` | medium | patch | `capitals()` appliqué à `REPLY_EXTRAS` et à `consequences.description` |
| session | Trait, effet et condition différents : sans test, malgré la matrice | medium | patch | Le test ne faisait varier que le DD ; quatre cas ajoutés, verts |

## Design Notes

- « Au même endroit » = alignement par plus longue suite commune : deux mots échangés n'y tiennent pas tous les deux, au moins un reste souligné de chaque côté. Un jeton vaut par son texte **et** sa nature (narration ou parole). Les espaces ne sont soulignés qu'entre deux mots marqués du même bloc.
- La suite d'une réponse (où elle mène) n'est pas comparée : dans un arbre, deux copies mènent toujours ailleurs. La phrase « Même contenu » nomme donc ce qu'elle couvre.
- Une réponse présente d'un seul côté n'a pas ses mots soulignés : « SEULEMENT ICI » suffit et se lit mieux.
- « Comparer » ne s'affiche que pour deux répliques ; les autres boutons de la barre gardent leurs droits.

## Verification

**Commands:**
- `npx vitest run <fichiers touchés>` puis `npm run test:premerge` -- expected: tout vert
- `npm --prefix frontend run typecheck` ; `npm --prefix frontend run build` ; `npm run check:bundle` -- expected: zéro erreur, plafond tenu
- `npm run test:e2e:scene -- e2e/scene-compare.spec.ts` (modèle factice, clés vidées) -- expected: vert

**Contraintes d'exécution :**
- Aucun appel facturé : tout serveur lancé a `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées (`npm run test:e2e:scene` le fait). Ne jamais lire `.env`.
- Playwright headless seulement, jamais `preview_start` ni navigateur visible. N'arrêter que les processus lancés ici.
- Textes de test inventés. Poste chargé : aucune mesure qui suppose un PC au repos. Pas de `git stash`, pas de commit, pas de push.

**Manual checks (if no CLI):**
- Captures headless comparées au board `Comparer`, thèmes Nuit et Papier.
