---
title: 'Story 20.5, lot B — La barre d''état complète'
type: 'feature'
created: '2026-12-03'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '4883b4b49f0023436b5aa46037d34fc32d47a2f8'
context:
  - '{project-root}/docs/design/refonte-scene/Main.dc.html'
  - '{project-root}/docs/design/refonte-scene/Problemes.dc.html'
  - '{project-root}/docs/design/refonte-scene/Etats.dc.html'
  - '{project-root}/docs/design/refonte-scene/Gestes.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La barre d'état de `/scene` (lot A) ne porte que ENREGISTRÉ et MOTS · LECTURE ; santé, contexte, coût par réplique, modèle et aide restent dans l'ancien en-tête du graphe ou nulle part.

**Approach:** Compléter `SceneStatusBar` dans l'ordre du board `Main` (l. 233-245) : ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS, avec trois popovers ancrés au-dessus de la barre, et l'état invité du board `Etats`. Deuxième des quatre lots de 20.5.

## Boundaries & Constraints

**Always:**
- Valeurs, libellés et styles des boards (boutons de barre : `border:none`, fond transparent, `font:inherit` ; popover : fond carte, filet `hair2`, rayon 10, ombre du board `Problemes`). Chiffres en mono, groupés en fr-FR.
- PROBLÈMES (bouton) : « N ERREURS » (pastille et texte erreur) s'il y a des erreurs, sinon « N AVERTISSEMENTS » (en attente), sinon « AUCUN PROBLÈME » (pastille validé) ; mêmes comptes que `GraphHealthBadge` (`summarizeGraphValidationWarnings`, cycles intentionnels exclus). Ouvre le popover « Santé de la scène » (394 px, board `Problemes`) : groupes ERREURS · N et AVERTISSEMENTS · N — CALCULÉS EN CONTINU, une ligne par problème (message, réplique concernée, lien « aller à » qui sélectionne et centre le nœud) ; vide : « Aucune erreur ni avertissement. ».
- CONTEXTE · N FICHE(S) : texte (le tiroir vient en 20.25) ; N = fiches distinctes que la génération d'une réplique enverrait (`buildSceneGeneration`).
- ≈ N TOKENS / RÉPLIQUE : texte ; `estimate-cost` (prompt + réponse) pour une suite de la réplique d'ouverture, avec la fiche de scène et le modèle de session ; relancé (debounce 400 ms) au changement de scène, de fiche ou de modèle, jamais à la frappe ni au glisser ; absent tant qu'inconnu ou en erreur.
- MODÈLE (bouton) : nom affiché du modèle de session (`llmStore`) en capitales + ▴ ; popover = liste des modèles (`menuitemradio`, coche), choisir = `setModel` + `setProvider`.
- ? RACCOURCIS (bouton, à droite) : feuille « RACCOURCIS » (board `Gestes` 05) listant les raccourcis enregistrés à l'ouverture (`getAllShortcuts`), touche en mono accent, description en 12 px.
- Un seul popover ouvert à la fois ; ÉCHAP (sans propager) ou clic dehors ou second clic le ferme et rend le focus au bouton ; `aria-expanded`, `aria-controls`, `role="dialog"` nommé.
- Invité : « LECTURE SEULE » (pastille en anneau) à la place d'ENREGISTRÉ, puis CONTEXTE en texte, puis MOTS · LECTURE ; ni PROBLÈMES, ni TOKENS, ni MODÈLE, ni ? RACCOURCIS ; aucun appel `estimate-cost`.
- Modèle de session (décidé, voir Design Notes) : les générations du graphe partent du modèle de `llmStore` au lieu de `DEFAULT_MODEL` ; les listes locales de `AIGenerationPanel` et `NodeEditorPanel` restent, initialisées par lui.
- Lot B seulement ; la story reste `in-progress`.

**Never:**
- Tiroir Contexte (20.25), relecture et « Relire la scène », « Vérifier l'export Unity », aide cherchable et touche « ? » (20.14), LOT (20.12), mode Focus (20.16), bandeau invité du haut (20.10) ; lots C et D.
- Raisonnement dans le popover MODÈLE : aucune génération du graphe ne l'envoie.
- Toucher l'export, le golden, le format des nœuds ; appel LLM facturé ; retirer la santé de la barre du graphe.

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| 3 erreurs, 2 avertissements | validation du graphe | « 3 ERREURS », popover à deux groupes |
| Avertissements seuls | — | « 2 AVERTISSEMENTS » |
| Graphe sain | — | « AUCUN PROBLÈME », popover avec phrase vide |
| « aller à » | ligne de nœud | nœud sélectionné et centré, popover fermé |
| Popover ouvert, ÉCHAP | focus dans le popover | fermé, focus sur son bouton, rien d'autre ne réagit |
| Estimation en erreur | 4xx/5xx | pas de segment TOKENS, rien d'affiché à tort |
| Changer de modèle | popover MODÈLE | libellé changé, estimation relancée |
| Invité | session guest | LECTURE SEULE · CONTEXTE ··· MOTS, aucun appel d'estimation |

</frozen-after-approval>

## Code Map

- `components/scene/shell/SceneStatusBar.tsx` -- barre à compléter ; lit déjà le store pour ENREGISTRÉ et MOTS.
- `components/graph/GraphToolbarStatusRow.tsx` (48-154) -- `GraphHealthBadge` : comptes et libellés à reprendre, non modifié ; `utils/graphValidationSummary.ts` -- `summarizeGraphValidationWarnings`.
- `graphStore` : `nodes`, `edges`, `graphValidationErrors`, `intentionalCycles`, `setSelectedNode*` ; `graphViewStore.focusNode` -- « aller à ».
- `hooks/useSceneSheet.ts` -- `useSceneGeneration(parentNodeId)` (fiche → `SceneGeneration`) ; `utils/sceneSheet.ts` -- `buildSceneGeneration`, `composeSceneInstructions`.
- `components/graph/AIGenerationPanel.tsx` (214-237) -- forme de la requête `estimate-cost` à reproduire ; `api/graph.ts:92` `estimateCost` ; `serializeDialogueNodesForApi`.
- `components/generation/ModelEffortPicker.tsx` -- menu des modèles (groupes, `menuitemradio`, ancrage, ÉCHAP) : modèle du popover MODÈLE, sans le niveau d'effort.
- `store/llmStore.ts` -- modèle de session ; `AIGenerationPanel.tsx:55`, `NodeEditorPanel.tsx:170`, `GraphCanvas.tsx:396,416` -- `DEFAULT_MODEL` à remplacer par le modèle de session.
- `hooks/useKeyboardShortcuts.ts` -- `getAllShortcuts`, `formatShortcut` ; ne pas utiliser `GENERAL_SHORTCUTS` (raccourcis morts, lot C).
- `store/authStore.ts` -- prédicat invité identique à `SceneShell.tsx:145`.

## Tasks & Acceptance

**Execution:**
- [x] `components/scene/shell/StatusBarPopover.tsx` -- bouton de barre + popover ancré (ouverture exclusive, ÉCHAP, clic dehors, focus rendu).
- [x] `components/scene/shell/SceneHealthPopover.tsx` -- libellé de santé + popover ; fonction pure de résumé testée.
- [x] `components/scene/shell/SceneModelPopover.tsx`, `SceneShortcutsPopover.tsx` -- MODÈLE et ? RACCOURCIS.
- [x] `hooks/useSceneReplyEstimate.ts` -- requête d'estimation de la réplique d'ouverture + comptage des fiches ; debounce, aucun appel pour un invité.
- [x] `SceneStatusBar.tsx` -- ordre du board, état invité.
- [x] `AIGenerationPanel.tsx`, `NodeEditorPanel.tsx`, `GraphCanvas.tsx` -- modèle de session ; tests existants verts.
- [x] Vitest : matrice ci-dessus (`SceneStatusBar.test.tsx`), estimation (hook), popovers (ÉCHAP, focus, exclusivité).
- [x] `deferred-work.md` -- retirer l'entrée du lot B ; `sprint-status.yaml` : `in-progress`, commentaire mis à jour.

**Acceptance Criteria:**
- Given une scène ouverte en écrivain, then la barre porte les segments dans l'ordre du board `Main` et seuls PROBLÈMES, MODÈLE et ? RACCOURCIS se cliquent.
- Given un modèle choisi dans la barre, when on génère depuis le graphe, then la requête porte ce modèle.

## Implementation Notes

- Barre : `components/scene/shell/` (`StatusBarPopover`, `SceneHealthPopover` + `sceneHealth`, `SceneModelPopover`, `SceneShortcutsPopover`, `statusBarStyles`) ; estimation et fiches : `hooks/useSceneReplyEstimate.ts`.
- Estimation : clé = scène, ouverture, modèle et champs de la fiche ; le texte et les positions des répliques n'y entrent pas. Tokens = prompt + réponse, arrondis à la centaine au-delà de 1 000.
- « aller à » : `graphStore.jumpToNode` (sélection et centrage).
- Modèle de session : `AIGenerationPanel` et `NodeEditorPanel` gardent leur liste locale, initialisée par `llmStore` et qui le suit ; `GraphCanvas` et les lots lisent `llmStore` à l'appel.
- La feuille des raccourcis montre tout le registre, y compris les CTRL+1–4 de `App.tsx` (retrait au lot C).
- Vérification : navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px, invité et écrivain simulé (connexion `admin` refusée dans ce poste : `ADMIN_PASSWORD` du `.env`).

## Spec Change Log

## Review Triage Log

Passe 1 — B : relecteur sans contexte, E : cas limites, V : trous de vérification.

- B1/E1/E2/V3 (libellé PROBLÈMES ≠ `GraphHealthBadge` : « N BRANCHES DÉCONNECTÉES » absent ; compte du bouton ≠ en-tête du groupe sans test) · medium · patch — reprendre `formatGraphWarningBadgeLabel`, test orphelin + inaccessibles couverts.
- V2/E17 (les lots du graphe n'envoient pas le modèle de session : `useBatchGenerateFromNodes.ts:292,410`) · medium · patch — la règle Always couvre toutes les générations du graphe.
- B3/V1 (`NodeEditorPanel` et `GraphCanvas` sans test du modèle de session) · medium · patch — test `NodeEditorPanel` (GraphCanvas lit le store à l'appel, couvert par revue).
- B2 (choix local du panneau non reporté dans la barre) · false — décision gelée : listes locales gardées, initialisées par la session ; le panneau affiche son propre choix.
- B4/V4 (estimation : ni relance à la fiche ni hook testés directement) · medium · patch — test « changer la fiche relance ».
- B5 (attentes réelles de 500 ms contre un debounce de 400 ms) · medium · patch — minuteurs simulés.
- B6 (consigne par défaut recopiée) · low · patch — une constante.
- B7 (`countContextFiches` oublie exemples de dialogue, structures, chapitres, scènes) · medium · patch.
- B8/E15 (`role="menu"` sans flèches) · low · patch — rôles retirés, `aria-pressed`.
- B9/E5 (Tab hors du popover le laisse ouvert) · low · rejeté — rare, ajoute un gardien de focus.
- B10/E3 (clic dans React Flow ne ferme pas : propagation arrêtée par d3 ; clic dehors donne le focus au bouton) · medium · patch — `pointerdown` en capture, pas de retour de focus au clic dehors.
- B11/E6/E7 (barre et popovers non responsive) · low · rejeté — lot D (responsive de l'enveloppe).
- B12 (« aller à » au même nom accessible) · low · patch.
- B13 (cycles sans « aller à ») · low · patch — repli sur `cycle_nodes[0]`.
- B14/E14 (« Aucun modèle » pendant le chargement, pas de nouvel essai) · low · rejeté — catalogue local servi au démarrage, échec rare.
- B15 (doublons et raccourcis morts dans la feuille) · low · patch pour la clé React ; raccourcis morts : lot C.
- B16 (prédicat invité recopié) · low · rejeté — deux sites, même expression, lot A.
- B17 (signature d'ids reconstruite à chaque image de glisser) · low · rejeté — O(n) sur des chaînes, sans effet mesuré à 500 répliques.
- E4 (ÉCHAP pris par une `SceneWindow` ouverte) · low · rejeté — une fenêtre modale recouvre la barre.
- E8 (popover rouvert après retour en écrivain) · low · rejeté — improbable.
- E9 (PNJ lu dans le dialogue : renommer un locuteur relance l'estimation) · false — le prompt change réellement ; la règle vise la frappe dans la réplique.
- E10 (profil d'auteur résolu après coup : second appel) · low · rejeté — dans la fenêtre de 400 ms en général, serveur en cache.
- E11 (ouverture supprimée pendant le debounce) · false — l'id d'ouverture change, donc la clé, donc un nouvel appel.
- E12/E13/V-autre (un modèle choisi sur Générer s'applique au graphe, Mistral compris) · false — c'est la décision « modèle de session », visible dans la barre.
- E16 (espion `focusNode` non restauré) · low · patch.

## Design Notes

Modèle de session : la barre montrerait sinon un modèle que le graphe n'utilise pas (`DEFAULT_MODEL` en dur dans trois composants). `llmStore` vaut `gpt-6.2-sol` par défaut, comme `DEFAULT_MODEL` : rien ne change pour qui n'y touche pas.

Estimation sur l'ouverture : le prompt d'une suite dépend surtout du contexte de la fiche, pas du parent ; suivre la sélection relancerait un `estimate-cost` (contexte GDD complet côté serveur) à chaque clic.

## Verification

**Commands:**
- `npm run test:premerge`, `npm --prefix frontend run typecheck` -- verts

**Manual checks:**
- Navigateur intégré, `dialogue-generator-dev-sans-llm`, 1440 px : chaque popover (ouvrir, ÉCHAP, focus), « aller à », choix du modèle, invité ; captures comparées aux boards ; `npm run dev:stop`.
