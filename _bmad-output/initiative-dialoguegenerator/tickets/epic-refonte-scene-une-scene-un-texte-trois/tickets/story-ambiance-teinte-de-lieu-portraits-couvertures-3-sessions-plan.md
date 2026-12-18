---
title: 'Ambiance — teinte de lieu, portraits, couvertures (20.20)'
type: feature
ticket: '20'
created: '2026-12-18'
status: in-progress
baseline_revision: 'f16c81bda14cc3e92659aa0ceb7bc2511400cc46'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Ambiance.dc.html
  - docs/design/refonte-scene/Bibliotheque.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/gdd_notion_sync_builder.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R22 (FR143, A16)

**Problem:** Toutes les scènes ont le même visage : rien ne dit où elles se passent ni qui y parle, alors que la fiche de scène porte déjà lieu et distribution (20.4). Board `Ambiance`.

**Approach:** Trois lots, une session et une PR chacun, sur ce même plan. **Lot A — teintes, réglage et fiche** : la fiche de scène repliée alignée sur les boards (bandeau : titre serif de 30 px, rangée PNJ · PJ · LIEU · BRIEF), huit teintes en tokens (Nuit, Papier à clarté 0,50), teinte du lieu choisie dans la fiche, fonds du bandeau et de la zone de lecture, point du classeur, puce de lieu, pastilles d'initiales (puce 28 px, marge des répliques 44 px), réglage Ambiance Pleine / Réduite / Aucune dans Réglages › Apparence. **Lot B — images** : copie, retouche unique et WebP côté serveur, servies par l'API ; portraits en puce, en marge et sur l'accueil, filigrane du bandeau. **Lot C — accueil et graphe** : vue Couvertures / Liste mémorisée, couverture par scène, médaillon 20 px au palier « écrire », mesure NFR-P1 par le harnais de 20.2.

## Boundaries & Constraints

**Always:** Aucun texte courant teinté ; le bleu d'action reste seul pour l'action et la sélection ; une scène sans lieu ni image reste complète (point en pointillé, « lieu et portrait à renseigner ») ; Ambiance Aucune = retour exact à l'écran sans ambiance (board `Main`) ; Réduite ne télécharge aucune image ; teintes et lavis en tokens (`tokenValues.ts`, garde `hardcodedColors.test.ts`), chaque accent Papier ≥ 4,5:1 (`paperContrast.test.ts`) ; le réglage s'applique aussitôt et s'enregistre seul (copie locale + compte, comme le thème) ; la teinte vit dans la fiche (`scene.place.tint`), donc dans le fichier compagnon, jamais dans l'export Unity ; aucun filtre, masque, flou ni animation CSS en direct.

**Decisions (auteur, 2026-12-18) :** images du lot B = dépôt manuel par fiche (bouton « Image… » sur la fiche du GDD et sur la puce de la fiche de scène), complété par la synchro Notion qui copie l'image quand elle existe sans écraser un dépôt manuel ; teinte par défaut tirée du nom du lieu ; la fiche repliée est alignée sur la maquette (bandeau du board `Ambiance`, titre de 30 px) au lot A — si elle ne tient pas dans le lot A, elle devient un lot à part, jamais abandonnée.

**Never:** Pas d'image ni de requête d'image au lot A ; pas de génération d'image payante, ni à l'import ni en test ; pas de teinte au palier « lire » ni « situer » du graphe.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R22-A1 | Lieu sans teinte choisie | `place: {name: "Caravane-atelier"}` | Teinte par défaut stable tirée du nom (même lieu ⇒ même teinte, d'une scène à l'autre) | — |
| R22-A2 | Teinte choisie | `place.tint: "ardoise"` | Ardoise partout (bandeau, lecture, classeur, puce) | Valeur inconnue ⇒ teinte par défaut du nom |
| R22-A3 | Pas de lieu | `place: null` | Aucun lavis ; point du classeur en pointillé ; puce « lieu à préciser » | — |
| R22-A4 | Ambiance Aucune | réglage `aucune` | Ni lavis, ni point teinté, ni marge 44 px : écran du board `Main` | — |
| R22-A5 | Ambiance Réduite (lot A : = Pleine) | réglage `reduite` | Teinte + initiales, zéro requête d'image | — |
| R22-A6 | Changer la teinte | clic sur une des 8 pastilles de la fiche dépliée | Fiche enregistrée seule, une étape d'undo comme les autres champs de la fiche | Lecture seule / invité : pastilles absentes |

</frozen-after-approval>

## Code Map

- `frontend/src/theme/tokenValues.ts` -- ajouter une famille `ambiance` (8 teintes : `accent` Nuit/Papier, `wash` RVB) aux deux jeux ; valeurs du board (`TINTS` d'`Ambiance.dc.html` : braise `#f0ad7f`/`#8e5224`…). Ne pas toucher aux autres familles.
- `frontend/src/theme/paperContrast.test.ts` -- ajouter les 8 accents Papier sur `surface.base` (≥ 4,5:1).
- `frontend/src/utils/appearance.ts` + `store/appearanceStore.ts` -- champ `ambiance: 'pleine'|'reduite'|'aucune'` (défaut `pleine`), lu par `parseAppearance`, posé sur `<html>` (`data-ambiance`) ; même voie d'enregistrement (local + `interface.appearance`).
- `frontend/src/components/settings/SettingsAppearanceSection.tsx` -- section « Ambiance » : radiogroup de 3 cartes (libellés, descriptions et poids du board `reglage`), résumé de la colonne « NUIT · AMBIANCE PLEINE ».
- `frontend/src/utils/sceneSheet.ts` -- `SceneRef` garde déjà les champs inconnus (`asRef` les étale) : `place.tint` y vit. Nouveau module pur `utils/sceneAmbiance.ts` : `placeTint(sheet)` (choisie, sinon hachage du nom normalisé `speakerKey`), `ambianceWashes(tint, theme)`.
- `frontend/src/components/scene/SceneSheetBar.tsx` -- lavis `heroWash` sur la `section` (aujourd'hui `redesignSurface.base`), puce de lieu avec point et nom de teinte, `DistributionChip` à 28 px d'initiales en Pleine/Réduite ; dans la fiche dépliée, rangée de 8 pastilles (radiogroup) sous le champ lieu.
- `frontend/src/components/scene/shell/SceneShell.tsx` (`<main>` l. 758) -- lavis `mainWash` de la zone de lecture.
- `frontend/src/components/scene/script/ScriptBlock.tsx` -- colonne de marge 44 px (gap 20) avec pastille d'initiales du locuteur, anneau teinté ; absente en Aucune ou au téléphone.
- `frontend/src/components/scene/shell/SceneBinder.tsx` -- point 7 px par scène (teinte, pointillé sans lieu) ; lit `place_tint` du listing.
- `services/unity_dialogue_search_fields.py` (`extract_scene_cast`) + `api/schemas/dialogue.py` + `api/routers/unity_dialogues.py` l. 404 -- ajouter `place_name` / `place_tint` au listing depuis `read_scene_sheet` ; `frontend/src/types/api.ts` en miroir.
- `frontend/src/components/scene/shell/SceneStatusBar.tsx` -- segment « AMBIANCE PLEINE · BRAISE ».
- Réutiliser `utils/entityInitials.ts`, `sceneStyles.ts` (`chipColor`) ; ne pas réécrire `parseSceneSheet`.

## Tasks & Acceptance

**Execution (lot A, cette session) :**
- [x] `frontend/src/theme/tokenValues.ts`, `paperContrast.test.ts` -- famille `ambiance` et contrastes -- tokens seuls, A8.
- [x] `frontend/src/utils/sceneAmbiance.ts` (+ test) -- teinte d'une fiche, défaut par hachage, lavis par thème -- modèle pur, testable.
- [x] `frontend/src/utils/appearance.ts`, `store/appearanceStore.ts`, `SettingsAppearanceSection.tsx` (+ tests) -- réglage Ambiance -- R22-A4/A5.
- [x] `SceneSheetBar.tsx` (+ test) -- fiche repliée en bandeau du board `Ambiance` (padding 18/40/14, titre serif 30 px, rangée de puces de 30 px : PNJ, PJ, LIEU avec point et nom de teinte, filet, BRIEF en ellipse ; états « Déduite », « Lecture seule », « n à vérifier », déplier et menu gardés sur la ligne du titre), lavis teinté, 8 pastilles de teinte dans la fiche dépliée -- R22-A1/A2/A6 et décision maquette.
- [x] `SceneShell.tsx`, `ScriptBlock.tsx` -- lavis de lecture, marge 44 px d'initiales -- R22-A4.
- [x] Listing serveur + `SceneBinder.tsx` (+ pytest, Vitest) -- point du classeur -- R22-A3.
- [x] `SceneStatusBar.tsx` -- segment AMBIANCE.
- [x] `e2e/scene-ambiance.spec.ts` -- choisir une teinte dans la fiche, la voir au classeur ; Réglages › Ambiance Aucune ⇒ plus de lavis.

*Lot A livré (2026-12-18), décisions prises en route :* Ambiance Aucune = l'écran exact du board `Main` (ni lavis, ni colonne de points, puces 26/18, ni marge, ni segment AMBIANCE), comme le veut R22 ; le board `Ambiance` qui montre « AMBIANCE AUCUNE » en barre d'état est corrigé par cette règle. Le bouton garde son libellé « déplier la fiche ▾ » (5 tests et specs l'utilisent) au lieu de « fiche de scène ▾ », qui est déjà le nom du menu. Réduite se comporte comme Pleine tant qu'il n'y a pas d'image (lot B). Sur le lavis du bandeau, `text.label` et `text.muted` tombent sous 4,5:1 (Nuit ≈ 3,8 / 4,1 à 0,16 ; Papier 4,32 à 0,12) : tant que le lavis est posé, la fiche remappe ces deux variables sur `text.secondary` (≥ 5:1, test `paperContrast`). Sans lieu, la puce LIEU garde sa place avec un point pointillé (`ambiance.dashed`, valeurs du board) et « à préciser ». Une teinte choisie suit la frappe en fin de nom (`keepsPlaceTint`) ; un autre lieu la perd. Le classeur suit la fiche de la scène ouverte en direct, les autres scènes au prochain listing. Couleurs des marges : `scriptMarginModel.ts`.

**Lot B (session suivante) :** stockage des images par fiche GDD, retouche unique (Pillow : désaturation et assombrissement communs, WebP portrait 192 px, couverture 960 × 540, ≤ 200 Ko), copie à la synchro Notion, route de lecture avec cache long ; portraits en puce 28, marge 44, cast de l'accueil ; filigrane du bandeau ; Réduite ⇒ aucune requête.
**Lot C (session suivante) :** accueil Couvertures (défaut) / Liste mémorisée ; couverture : illustration de la scène > du lieu > portrait du PNJ sur la teinte > pastille ; carte REPRENDRE teintée ; médaillon 20 px au palier « écrire » ; mesure p95 du harnais 20.2 avec / sans ambiance, effet > 5 % retiré.

**Acceptance Criteria :**
- R22 : WHEN l'auteur choisit Pleine, Réduite ou Aucune dans Réglages › Apparence, the system shall l'appliquer aussitôt et l'enregistrer seul (relu après rechargement).
- R22 : WHEN une scène a un lieu, the system shall teinter le fond du bandeau et de la zone de lecture, le point du classeur et la puce de lieu, et aucun texte courant.
- R22 : WHEN un personnage n'a pas de portrait, the system shall montrer une pastille de couleur avec ses initiales (28 px en puce, 44 px en marge).
- R22 : WHILE le thème est Papier, the system shall afficher chaque accent de teinte à 4,5:1 au moins sur le fond.

## Design Notes

- Teinte par défaut : `TINT_KEYS[hash(speakerKey(place.name)) % 8]` — deux scènes au même lieu ont la même teinte sans geste ; la choisir l'écrit dans la fiche de cette scène seulement (pas de registre partagé par lieu : un fichier de plus pour un cas rare).
- Lavis du board, à reprendre tels quels : `heroWash` = dégradé 90° de `wash` à 0,05 → 0,16 ; `mainWash` = radial 90 % 70 % à 20 % 0 de 0,09 → 0,03 → 0 ; Papier × 0,75 ; anneau 0,6 (Nuit) / 0,55 (Papier). Posés en `background` inline calculés depuis les tokens (`wash` publié en triplet RVB).
- `data-ambiance` sur `<html>` ne sert qu'aux tests et au CSS éventuel ; les composants lisent le store.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/theme src/utils/sceneAmbiance.test.ts src/utils/appearance.test.ts src/components/settings src/components/scene/SceneSheetBar.test.tsx src/components/scene/shell --reporter=dot` -- expected: vert
- `node scripts/getPythonPath.js -m pytest tests/api -k "unity_dialogue and list" -q` -- expected: vert
- `npm --prefix frontend run typecheck` et `npm --prefix frontend run lint` -- expected: zéro erreur
- `npm run test:premerge` -- expected: vert
- `npx playwright test e2e/scene-ambiance.spec.ts` -- expected: vert, captures dans `tmp/`

## Review Triage Log

**Lot A, passe 1 (quick)** — high 0 · medium 3 · low 3 · false 1 · maybe-false 0 ; patches appliqués (commit `141e7153b`), un report.

| # | Constat | Verdict | Route | Preuve / action |
|---|---------|---------|-------|-----------------|
| 1 | R22-A6 : choisir une teinte n'est pas une étape d'undo | low (préexistant) | defer | `sceneSlice.updateScene` ne passe par aucune transaction ; `GraphSnapshot` n'a pas `scene` : aucun champ de la fiche n'a d'undo, la ligne de la matrice le supposait à tort. Reporté dans `deferred-work.md`. |
| 2 | Libellés mono (états à droite du titre) sur le pic du lavis Papier : 4,32:1 | medium | patch | Libellés en `text.label` sur 0,12 ; remappage `--dg-text-label`/`--dg-text-muted` → `text.secondary` tant que le lavis est posé, test 8 teintes au pic (≥ 5:1). |
| 3 | Nuit : `text.label` 3,8–4,3:1 sur le lavis du bandeau, aucun test Nuit | medium | patch | Même cause de fond que 2, mais thème distinct ; même correctif, le test couvre Nuit à 0,16. |
| 4 | R22-A3 : pas de puce « lieu à préciser » sans lieu | low | patch | Puce LIEU avec point pointillé et « à préciser » en Pleine/Réduite ; Aucune inchangée. |
| 5 | Pointillé du classeur hors board, Papier ≈ 2:1 (< 3:1 trait) | medium | patch | Token `ambiance.dashed` (Nuit `#5a5a66`, Papier `#8a8477`, 3,32:1). |
| 6 | Une teinte choisie survit au passage à un autre lieu (R22-A1) | low | patch | `keepsPlaceTint` : gardée seulement si un nom normalisé prolonge l'autre. |
| 7 | « Nouvelle scène · chaque champ s'écrit sur place » perdu fiche repliée | low | patch | Rendu aussi sur la ligne du titre repliée, testé. |
| 8 | La spec e2e ne prend pas de capture | false | rejet | Les captures sont prises hors spec, cadrées, dans `tmp/20-20-lotA-*.png` (spec temporaire non versionnée). |
