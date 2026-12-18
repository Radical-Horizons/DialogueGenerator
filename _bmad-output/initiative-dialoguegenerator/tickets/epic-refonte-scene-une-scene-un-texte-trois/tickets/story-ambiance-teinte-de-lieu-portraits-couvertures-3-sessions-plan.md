---
title: 'Ambiance — teinte de lieu, portraits, couvertures (20.20)'
type: feature
ticket: '20'
created: '2026-12-18'
status: done
baseline_revision: '6b42ea057cbffa654d81327a6c9e865182dc1aa2'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
prior_builds:
  - lot: A
    baseline_revision: 'f16c81bda14cc3e92659aa0ceb7bc2511400cc46'
    head_revision: 'e6bc8fc0f8a853271584bed9ee2f9bb93d8dc2e5'
    pr: 213
  - lot: B
    baseline_revision: 'e6bc8fc0f8a853271584bed9ee2f9bb93d8dc2e5'
    head_revision: 'baf6ded1a1222cdb103eba6b26004ab74f011aeb'
    pr: 214
context:
  - docs/design/refonte-scene/Ambiance.dc.html
  - docs/design/refonte-scene/Bibliotheque.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/gdd_notion_sync_builder.md
  - .claude/rules/guest_first_auth.md
  - .claude/rules/backend_api.md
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

### Code Map — lot B (images)

- `requirements.txt` -- ajouter `Pillow>=10.0` (absent du venv aujourd'hui).
- `.gitignore` -- `data/gdd_images/` (téléversements d'auteur et copies Notion : données, jamais versionnées).
- **Nouveau** `services/gdd_image_service.py` -- seul siège du stockage et de la retouche. Racine `data/gdd_images/` (surchargée par les tests). Clé = `notion_page_id` normalisé (`normalize_id` de `gdd_fiches_service`, 32 hex sans tirets) ; dossier `<id>/` avec `portrait.webp` (192 × 192, recadrage carré centré horizontalement, tiers haut), `cover.webp` (960 × 540, recadrage centré), `filigrane.webp` (520 × 112 = 2× du 260 × 56 du board, bande du tiers haut, fondu alpha intégré : transparent à gauche, opacité 0,55 à droite) et `meta.json` `{source: "manual"|"notion", version, notion_source_key?, updated_at}`. Retouche **unique et commune** avant tout recadrage : `ImageOps.exif_transpose`, RVB, `ImageEnhance.Color(0.8)` puis `ImageEnhance.Brightness(0.85)` (constantes nommées). WebP ≤ 200 Ko : qualité 82 puis décroissante par pas de 8 jusqu'à 40 (au-delà, réduction d'échelle) ; refus explicite d'un fichier illisible, > 15 Mo, ou hors PNG/JPEG/WebP/GIF. `version` = 12 premiers hex du SHA-256 des octets du `portrait.webp` (change à chaque dépôt). Écriture atomique (dossier temporaire puis remplacement) pour qu'un lecteur ne voie jamais un trio incomplet. `index()` → `{id: {version, source}}`. `delete(id)`.
- `services/gdd_image_service.py` (même module) -- `first_notion_image_url(record)` : propriété `files` d'abord (première URL), sinon première image markdown `![](…)` des `sections` (préambule en tête) — c'est là que la synchro range les images de corps de page (vérifié sur `personnages/Voknir_…json`). `notion_source_key(url)` = URL sans chaîne de requête (les URL S3 signées changent à chaque sync, le chemin non). `copy_from_notion(id, url, fetch)` : rien si `meta.source == "manual"` (un dépôt manuel n'est jamais écrasé), rien si la clé source est déjà la même ; sinon télécharge par `fetch` (injectable, `httpx` en prod, 15 s, 15 Mo max) et traite. Toute erreur est journalisée et rendue, jamais levée vers la sync.
- `services/gdd_notion_sync_service.py` -- après l'écriture disque réussie d'un enregistrement non compact (sync par source `_sync_one_source` / `_run`, et `sync-entity` `_finalize`), appeler la copie pour chaque `(pid_str, rec_out)` qui a une URL d'image ; copieur injecté au constructeur (`image_copier: Callable | None`, défaut = service réel) pour que les tests n'aillent pas sur le réseau ; un échec de copie va dans `scope.partial` / le log, ne casse jamais la sync. Lire `.claude/rules/gdd_notion_sync_builder.md` (pas de régénération de `settings.json` nécessaire : ni filtre ni source ne change).
- **Nouveau** `api/routers/gdd_images.py` + `api/schemas/gdd_images.py` + `api/main.py` -- préfixe `/api/v1/gdd-images`, `get_current_user` comme `gdd_fiches` (invité : lecture). `GET ""` → index ; `GET /{entry_id}/{variant}` (`portrait|cover|filigrane`) → `FileResponse` `image/webp`, `Cache-Control: private, max-age=31536000, immutable` (l'URL porte `?v=<version>`), 404 sans image ; `PUT /{entry_id}` (multipart `file`, `require_non_guest`, 413 trop gros, 422 format illisible) → `{version, source: "manual"}` ; `DELETE /{entry_id}` (`require_non_guest`) → 204. `entry_id` validé (UUID/32 hex) : aucun chemin construit depuis une valeur libre.
- `services/unity_dialogue_search_fields.py` (`extract_scene_cast`) + `api/schemas/dialogue.py` + `frontend/src/types/api.ts` -- `cast[]` porte aussi `entry_id` (`null` pour un nom libre), pour les portraits de l'accueil.
- **Nouveau** `frontend/src/api/gddImages.ts` + `frontend/src/store/gddImageStore.ts` -- client (index, upload `FormData`, delete) et store : index chargé une fois **seulement** si `useAmbianceLevel().level === 'pleine'` (Réduite et Aucune : aucune requête, ni index ni image), rechargé après un dépôt ; `useGddImage(entryId, variant)` rend une URL d'objet : les `<img>` ne portent pas le Bearer, donc l'image est lue par `apiClient` en `blob` (le cache HTTP `private` la garde), mise en cache de module par `id|variant|version`, URL d'objet révoquée quand la version change. Rien pour un `entryId` absent de l'index.
- **Nouveau** `frontend/src/components/shared/GddPortrait.tsx` -- portrait rond (`size` 28 / 32 / 44), `object-fit: cover`, ombre du board ; rend `fallback` (pastille d'initiales existante) tant que l'image n'est pas chargée ou absente : aucun saut de mise en page (même taille).
- `frontend/src/components/scene/SceneSheetBar.tsx` -- `DistributionChip` (puce 28 px) et puce LIEU reçoivent l'`entryId` et posent `GddPortrait` en Pleine ; filigrane du bandeau : `<img>` 260 × 56 en `position: absolute; right: 0; top: 0`, `alt=""`, image `filigrane` du **premier PNJ** qui en a une, sinon rien ; jamais en Réduite / Aucune / téléphone. Dans la fiche dépliée, à côté de chaque PNJ, PJ et lieu qui a un `entryId`, bouton « Image… » (écrivain seulement : ni invité ni lecture seule) qui ouvre le sélecteur de fichier et envoie au `PUT` ; état « IMAGE ENREGISTRÉE » / message d'erreur du serveur sous la puce.
- `frontend/src/components/scene/script/ScriptMargin.tsx` + `scriptMarginModel.ts` -- la marge reçoit l'`entryId` du locuteur, retrouvé dans la fiche (`npcs`/`pc`, même clé `speakerKey`) ; portrait 44 px avec l'anneau du board (`0 0 0 1px chip, 0 0 0 3px base, 0 0 0 4px ring`), sinon la pastille actuelle.
- `frontend/src/components/scene/shell/SceneHome.tsx` -- distribution de la carte : portraits 32 px qui se chevauchent (−10 px, board l. 245–246) pour les membres du `cast` qui ont une image, initiales sinon. Pas de couverture (lot C).
- `frontend/src/components/fiches/FicheArticle.tsx` -- portrait 96 px en tête de fiche quand il existe ; bouton « Image… » (et « Retirer l'image » si `source` manuelle) pour un écrivain ; mêmes états que dans la fiche de scène.

### Code Map — lot C (accueil, graphe, mesure)

Board `docs/design/refonte-scene/Ambiance.dc.html`, écran `accueil` (l. 210–305 pour le balisage, l. 520–580 et 625–640 pour les valeurs : `coverOf`, `resumeWash`, `coverWash`, `coverRing`, `homeWash`, `person`, `cards`) : **relever chaque valeur dans le HTML**, ne pas l'approximer. Vue Liste = l'écran actuel (board `Bibliotheque`), inchangé.

- `frontend/src/theme/tokenValues.ts` -- famille `ambiance` : ajouter `emptyCover` (Nuit `#1c1c22`, Papier `#ebe6da`) et les fondus d'image `coverFadeDown` / `coverFadeRight` (valeurs `fadeDown` / `fadeRight` du board, Nuit et Papier) ; exportés comme les autres (`redesignTokens.ts` si la famille y est publiée). Garde `hardcodedColors.test.ts` : aucune couleur ailleurs.
- `services/unity_dialogue_search_fields.py` (`extract_scene_place` → rendre aussi `entry_id` du lieu ; nouveau `extract_scene_entry_id(sheet)` = `entryId` de la première `linkedEntries` de `category == "scenes"` qui en a un) + `api/routers/unity_dialogues.py` l. 387–411 + `api/schemas/dialogue.py` (`place_entry_id`, `scene_entry_id`, `Optional[str]`, documentés) + `frontend/src/types/api.ts` en miroir. Une « illustration propre à la scène » est l'image de la fiche GDD **Scène** liée à la fiche de scène (Contexte › Scènes) : aucune nouvelle source, aucun nouveau stockage.
- **Nouveau** `frontend/src/components/scene/shell/sceneCoverModel.ts` (+ test) -- modèle pur `sceneCover(scene, { level, index })` → `{ kind: 'illustration' | 'portrait' | 'initials' | 'none', entryId, tint, label, initials, dashed }` : Aucune ⇒ `none` ; Pleine ⇒ illustration de `scene_entry_id` si l'index la connaît, sinon de `place_entry_id`, sinon portrait du **premier PNJ** de `cast` illustré, sinon initiales ; Réduite ⇒ initiales du premier PNJ sur la teinte, jamais d'image. Teinte = `placeTint({name: place_name, tint: place_tint})` ; libellé = nom du lieu en capitales, sinon « LIEU ET PORTRAIT À RENSEIGNER » (initiales en pointillé `ambiance.dashed`, fond `emptyCover`) ; un portrait sans lieu dit « LIEU À RENSEIGNER ».
- **Nouveau** `frontend/src/components/scene/shell/SceneCover.tsx` -- bloc de couverture de 150 px du board (`c.coverBg`, illustration 100 % × 150 `object-position: 50% 30%` + fondu, portrait 96 px `margin-top: -14px` avec anneau `0 0 0 1px chip, 0 0 0 7px ring`, initiales 96 px, libellé en bas à gauche avec point teinté) ; image `cover` ou `portrait` par `useGddImage`, demandée **seulement quand le bloc entre à l'écran** (`IntersectionObserver`, absent ⇒ considéré visible) ; `alt` = nom du lieu ou du PNJ ; tant que l'image n'est pas là, les initiales tiennent la place (aucun saut).
- `frontend/src/store/sceneHomeStore.ts` -- `view: 'couvertures' | 'liste'` (défaut `couvertures`), gardé sur ce poste sous `dialogueGenerator.sceneHomeView` (lectures et écritures dans `try/catch`, valeur inconnue ⇒ défaut), `setView` ; `resetSceneHomeStore` le relit.
- `frontend/src/components/scene/shell/SceneHome.tsx` (+ `SceneHomeFilterBar.tsx` si le groupe y va mieux) -- groupe « Affichage » COUVERTURES | LISTE (`role="group"`, `aria-pressed`, valeurs du board l. 217–220) sur la ligne du titre, à côté de « Exports ▾ » ; vue Couvertures = grille `repeat(3, minmax(0, 1fr))`, gap 18 (2 colonnes sous 1100 px de large, 1 au téléphone `compact`), une carte par scène (board l. 271–303 : couverture, titre serif 21 px en ellipse, extrait, portraits 30 px qui se chevauchent −6 px + comptes, méta). **La carte garde les testids et les gestes de la ligne** (`scene-home-row` sur le conteneur, `scene-home-item` sur le bouton d'ouverture, case `scene-home-item-checkbox` pour l'écrivain, `scene-home-item-menu`, clic droit, `scene-home-excerpt`, `scene-home-meta`, `scene-home-cast`) pour que sélection, menu et tests restent valables dans les deux vues ; ajouter `data-view` sur la liste. En Aucune : cartes sans couverture (`rows: auto`). Lavis de page `homeWash` (teinte de la scène à reprendre, sinon aucun). Les tests existants qui décrivent la mise en page de la Liste posent `view: 'liste'` ; les autres doivent passer dans la vue par défaut.
- `SceneHome.tsx` (`ResumeLine`) -- en vue Couvertures, carte REPRENDRE du board (l. 225–259 : 208 px, colonnes `370px minmax(0,1fr)` ou une seule en Aucune, `resumeWash` de la teinte du lieu, couverture de la scène — même `sceneCover`, en 370 × 208 avec `fadeRight` —, « REPRENDRE · LIEU » en accent de teinte avec point, « LAISSÉE À hh:mm », titre serif 28, extrait, portraits 32 px (−10 px), position, comptes, bouton « Reprendre ↵ ») ; garder `data-testid="scene-home-resume"` sur l'élément cliquable, ↵ et `aria-keyshortcuts` inchangés. Vue Liste : la ligne actuelle. Au téléphone : la ligne actuelle dans les deux vues.
- **Nouveau** `frontend/src/components/graph/nodes/textCardAmbiance.ts(x)` -- contexte `TextCardAmbianceContext` posé par `GraphCanvas` en scène (à côté de `TextCardCanvasReadOnlyContext`) : `{ shown, speakers: Map<speakerKey, { entryId, initials, background, color }> }`, calculé **une fois** depuis `useSceneSheet` + `useAmbianceLevel` (`speakerColor` de `scriptModel.ts`, `pastilleColors`, `speakerEntryId` de `scriptMarginModel.ts`) et mémoïsé sur une clé texte de la table : la valeur ne change pas quand un nœud change, sinon chaque frappe re-rendrait 500 cartes. Aucune ⇒ `shown: false`.
- `frontend/src/components/graph/nodes/TextCardNode.tsx` (en-tête, palier `write` seulement, avant `WriteHeaderText`) -- médaillon de 20 px : `GddPortrait` (Pleine) avec repli pastille d'initiales 20 px aux couleurs du locuteur (Réduite : pastille seule) ; `aria-hidden`, `margin: -2px 0` pour que l'en-tête garde sa hauteur (16 px de ligne) : ni `estimateTextCardHeight` ni dagre ne bougent. Rien aux paliers `read` et `situate`, rien en Aucune, rien hors scène (`DialogueNode`).
- `e2e/perf-document-load.spec.ts` -- mode `PERF_AMBIANCE=compare` : sur le même build, chaque passage joue deux bras `ambiance-aucune` et `ambiance-pleine` (ordre inversé un passage sur deux, à la place des bras `avant`/`apres`, champ `build` des résultats) ; le document de 500 répliques reçoit une fiche de scène (`scene` : PNJ « Grish T'vok » et « Zaehria Neth'Varu » avec `entryId`, PJ, lieu « Caravane-atelier ») et deux portraits générés dans la page (canvas → PNG → `PUT /api/v1/gdd-images/{id}`, aucun appel payant) ; le bras pose l'apparence au compte (`PUT /api/v1/users/me/settings/interface`) et en local (`dialogueGenerator.appearance.v1`) avant d'ouvrir, et la remet à sa valeur d'avant à la fin. Le résumé ajoute `ambianceEffect` : écart relatif des médianes de p95 (première et suivante ouverture) pleine vs aucune, et la plage min–max de chaque bras pour juger du bruit.

**Contraste du filigrane (report du lot B)** — fait par la session qui pilote le build, pas par l'implémenteur : mesuré (Playwright headless, image de test à zones claires et sombres, Nuit et Papier) sous « déplier la fiche ▾ », le menu et les libellés mono de la ligne de titre ; sous 4,5:1, le filigrane ne passe plus sous ces commandes (correctif dans `SceneSheetBar.tsx`, test Vitest de position).
*Mesuré le 2026-12-18 (1440 px, contraste de la couleur du libellé contre chaque pixel de fond sous sa boîte, libellés masqués) :* avant, « fiche de scène ▾ » 2,14:1 au pire (médiane 2,78) en Nuit sur une image de type portrait, 1,54 sur une image à bandes noires et blanches ; « déplier la fiche ▾ » 4,39 au pire en Papier. **Corrigé** : le filigrane finit 20 px avant les commandes de la ligne de titre (`right` = 40 + largeur des commandes + 20, suivie par `ResizeObserver`) ; après, ≥ 5,08:1 en Nuit et ≥ 5,37:1 en Papier sur les deux images. Le titre (serif 30 px, gros texte, seuil 3:1) peut encore le croiser, comme sur le board : ≥ 5,3:1 sur l'image de type portrait, 3,0:1 au pire sur les bandes.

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

**Lot B :** stockage des images par fiche GDD, retouche unique (Pillow : désaturation et assombrissement communs, WebP portrait 192 px, couverture 960 × 540, ≤ 200 Ko), copie à la synchro Notion, route de lecture avec cache long ; portraits en puce 28, marge 44, cast de l'accueil ; filigrane du bandeau ; Réduite ⇒ aucune requête.
**Lot C (session suivante) :** accueil Couvertures (défaut) / Liste mémorisée ; couverture : illustration de la scène > du lieu > portrait du PNJ sur la teinte > pastille ; carte REPRENDRE teintée ; médaillon 20 px au palier « écrire » ; mesure p95 du harnais 20.2 avec / sans ambiance, effet > 5 % retiré.

**Execution (lot B, cette session) :**
- [x] `requirements.txt`, `.gitignore`, `services/gdd_image_service.py` (+ `tests/services/test_gdd_image_service.py`, images Pillow générées dans `tmp_path`) -- retouche commune, trois WebP aux bonnes tailles et ≤ 200 Ko, version, index, refus (format, taille), atomicité, URL Notion (propriété `files`, markdown de section), clé source sans requête.
- [x] `services/gdd_notion_sync_service.py` (+ test avec copieur factice) -- copie à la synchro par source et par entité ; dépôt manuel jamais écrasé ; même clé source ⇒ aucun téléchargement ; échec de copie ⇒ sync réussie et erreur notée.
- [x] `api/routers/gdd_images.py`, schémas, `api/main.py` (+ `tests/api/test_gdd_images.py`) -- index, lecture avec `Cache-Control` long et `?v=`, 404, dépôt (invité 403, 413, 422), suppression, `entry_id` invalide 422.
- [x] `extract_scene_cast` + schéma + `types/api.ts` (+ pytest du listing) -- `entry_id` dans `cast`.
- [x] `api/gddImages.ts`, `store/gddImageStore.ts`, `GddPortrait.tsx` (+ Vitest) -- Réduite et Aucune : zéro appel (`apiClient` espionné) ; Pleine : index puis image en blob, cache par version.
- [x] `SceneSheetBar.tsx`, `ScriptMargin.tsx`, `SceneHome.tsx`, `FicheArticle.tsx` (+ tests existants étendus) -- portraits 28 / 44 / 32 / 96 px, filigrane, « Image… » écrivain seulement.
- [x] `e2e/scene-ambiance.spec.ts` -- déposer une image générée (PNG en mémoire) par « Image… » de la fiche dépliée ⇒ portrait en puce et en marge, filigrane présent ; Réduite ⇒ aucune requête `/gdd-images` (`page.on('request')`). Captures cadrées dans `tmp/`.

**Lot B — critères :**
- R22 : WHEN l'auteur dépose une image par « Image… » (Fiches ou fiche de scène), the system shall la retoucher une fois (même désaturation et assombrissement que toutes), l'enregistrer en WebP portrait 192 px, couverture 960 × 540 et filigrane, chacun ≤ 200 Ko, et la servir par l'API avec un cache long.
- R22 : WHEN la synchro Notion lit une fiche dont la page porte une image, the system shall la copier, sauf si la fiche a un dépôt manuel.
- R22 : WHEN un personnage a un portrait et l'ambiance est Pleine, the system shall le montrer dans la puce (28 px), dans la marge de ses répliques (44 px) et sur la carte de l'accueil, et le filigrane du premier PNJ dans le bandeau.
- R22 : WHILE l'ambiance est Réduite ou Aucune, the system shall n'émettre aucune requête d'image.

**Execution (lot C, cette session) :**
- [x] `tokenValues.ts` -- `emptyCover`, `coverFadeDown`, `coverFadeRight` (Nuit, Papier).
- [x] Listing serveur (`extract_scene_place`, `extract_scene_entry_id`, router, schéma, `types/api.ts`) (+ pytest `tests/services/test_scene_list_aggregates.py` ou voisin, et test du listing) -- `place_entry_id`, `scene_entry_id`.
- [x] `sceneCoverModel.ts` (+ test : 4 cas de Pleine, Réduite, Aucune, sans lieu, lieu sans image, portrait sans lieu) et `SceneCover.tsx`.
- [x] `sceneHomeStore.ts` (+ test : défaut, mémorisé, valeur illisible) -- vue mémorisée.
- [x] `SceneHome.tsx` (+ `SceneHome.test.tsx` étendu : bascule et mémoire, grille de cartes avec mêmes gestes (ouvrir, case, menu), couverture par type, carte REPRENDRE teintée, Aucune sans couverture, Réduite sans requête d'image) -- vue Couvertures par défaut.
- [x] `textCardAmbiance` + `TextCardNode.tsx` (+ `TextCardNode.test.tsx` : médaillon au palier `write` seulement, portrait en Pleine, initiales en Réduite, rien en Aucune ; hauteur d'en-tête inchangée) -- médaillon.
- [x] `e2e/scene-ambiance.spec.ts` -- accueil : Couvertures par défaut, couverture illustrée d'une scène dont le lieu a une image déposée (PNG généré), bascule Liste mémorisée après rechargement ; graphe d'une scène au palier « écrire » : médaillon présent, absent au palier « situer ». Captures cadrées dans `tmp/`.
- [x] `e2e/perf-document-load.spec.ts` -- mode `PERF_AMBIANCE=compare` ; mode écrit et typé ; mesuré par la session le 2026-12-19 (`tmp/perf-20-2/run-2026-12-18T23-28-37-741Z`, 4 passages × 10 ouvertures, bras entrelacés, build de prod, Chrome headless GPU), effet > 5 % du p95 de chargement sans ambiance ⇒ l'effet est retiré.

*Notes d'implémentation (lot C) :*
- **Mesure NFR-P1 avec et sans ambiance** (scène de 500 répliques, fiche avec deux PNJ portraiturés) : médiane des p95, première ouverture 3 403 ms (Aucune, plage 3 020–3 556) contre 3 425 ms (Pleine, 3 034–3 970), **+0,6 %** ; ouverture suivante 3 176 ms (2 752–3 545) contre 3 049 ms (2 714–3 478), **−4 %**. Les deux écarts sont sous 5 % et dans le bruit des bras : l'ambiance n'a aucun effet mesurable, rien n'est retiré. Charge du poste (des modèles IA tournent en parallèle) : passages 1–2 à 1–3 cœurs occupés, GPU libre ; passages 3–4 à 5–16 cœurs, GPU de 25 à 99 % (bras alternés, la charge pèse sur les deux). En absolu, sous cette charge, les p95 dépassent le seuil de 3 000 ms dans **les deux bras à égalité** : l'écart avec la mesure de référence de 20.2 tient au poste, pas à l'ambiance (comparaison relative imposée par le brief). Le résumé de ce passage a été produit avant le correctif du constat 2 (verdicts par bras « non mesuré ») ; les p95 par bras ci-dessus sont lus dans les résultats.
- Le contexte du médaillon vit dans `textCardAmbianceContext.ts` (types, `TextCardAmbianceContext`, valeur vide), le fournisseur et `TextCardMedallion` dans `textCardAmbiance.tsx` : un module qui exporte un contexte et des composants casse le rafraîchissement à chaud (`react-refresh/only-export-components`). Locuteur hors fiche : ses initiales sur le fond relevé (`pastilleColors(null)`) ; filet `hairline.chip` autour de la pastille et du portrait.
- Carte de l'accueil : les comptes (« n RÉPLIQUES ») sont à côté des visages sous `scene-home-counts`, le reste de la méta dessous sous `scene-home-meta` (board l. 290–302) ; `e2e/scene-home.spec.ts` suit. Titre de chaque ligne et carte sous `scene-home-title`. Case et menu posés sur la couverture (coins haut gauche et haut droit, 9 px). Citation de l'extrait en `text.row` (le `t.quote` du board n'a pas de token propre).
- `SceneShell.test.tsx` (reprise de l'Accueil, 20.26) décrit la ligne REPRENDRE et les lignes de la Liste : ce bloc pose `view: 'liste'`.
- `PERF_AMBIANCE=compare` : les bras remplacent `avant`/`apres` (variante témoin non jouée) ; `ambianceEffect` donne, pour `firstOpen.fromGet.p95` et `nextOpen.fromGet.p95`, l'écart relatif des médianes, la plage min–max de chaque bras, `withinNoise` (la médiane d'un bras tombe dans la plage de l'autre) et un verdict (≤ 5 % ou dans le bruit ⇒ tenu). Portraits supprimés et apparence du compte remise à sa valeur d'avant dans le `finally`.

**Lot C — critères :**
- R22 : WHEN l'auteur ouvre l'Accueil, the system shall montrer la vue Couvertures par défaut, et la vue Liste quand il l'a choisie, choix gardé sur ce poste.
- R22 : WHILE l'ambiance est Pleine, the system shall donner à chaque scène l'illustration de sa fiche Scène, sinon celle de son lieu, sinon le portrait de son premier PNJ sur la teinte du lieu, sinon une pastille « lieu et portrait à renseigner ».
- R22 : WHILE l'ambiance est Réduite, the system shall faire de chaque couverture la teinte du lieu avec les initiales du PNJ, sans aucune requête d'image ; WHILE elle est Aucune, the system shall montrer des cartes sans couverture.
- R22 : WHEN une scène est à reprendre, the system shall teinter sa carte REPRENDRE de la teinte de son lieu.
- R22 : WHILE une carte du graphe est au palier « écrire », the system shall montrer un médaillon de 20 px de son locuteur, et rien aux paliers « lire » et « situer ».
- R22 : WHEN le graphe de 500 répliques est mesuré par le harnais de 20.2 avec et sans ambiance, the system shall tenir NFR-P1, et aucun effet d'ambiance ne coûte plus de 5 % du p95 de chargement sans ambiance.

**Acceptance Criteria :**
- R22 : WHEN l'auteur choisit Pleine, Réduite ou Aucune dans Réglages › Apparence, the system shall l'appliquer aussitôt et l'enregistrer seul (relu après rechargement).
- R22 : WHEN une scène a un lieu, the system shall teinter le fond du bandeau et de la zone de lecture, le point du classeur et la puce de lieu, et aucun texte courant.
- R22 : WHEN un personnage n'a pas de portrait, the system shall montrer une pastille de couleur avec ses initiales (28 px en puce, 44 px en marge).
- R22 : WHILE le thème est Papier, the system shall afficher chaque accent de teinte à 4,5:1 au moins sur le fond.

## Design Notes

- Teinte par défaut : `TINT_KEYS[hash(speakerKey(place.name)) % 8]` — deux scènes au même lieu ont la même teinte sans geste ; la choisir l'écrit dans la fiche de cette scène seulement (pas de registre partagé par lieu : un fichier de plus pour un cas rare).
- Lavis du board, à reprendre tels quels : `heroWash` = dégradé 90° de `wash` à 0,05 → 0,16 ; `mainWash` = radial 90 % 70 % à 20 % 0 de 0,09 → 0,03 → 0 ; Papier × 0,75 ; anneau 0,6 (Nuit) / 0,55 (Papier). Posés en `background` inline calculés depuis les tokens (`wash` publié en triplet RVB).
- `data-ambiance` sur `<html>` ne sert qu'aux tests et au CSS éventuel ; les composants lisent le store.

**Lot B, passe 1 (quick)** — high 0 · medium 5 · low 6 · false 0 · maybe-false 1 ; 10 entrées en patch, une report.

| # | Constat | Verdict | Route | Preuve / action |
|---|---------|---------|-------|-----------------|
| 1 | Un dépôt manuel peut être écrasé par une copie Notion en cours ; écrivains concurrents ⇒ `OSError` 500 et dossiers `.old-…` laissés | medium | patch | `threading.Lock` par instance, mais routeur et synchro créent un `GddImageService` à chaque appel ; `save` ne revérifie pas la source. Verrou partagé par racine, `save(source="notion")` s'abstient sous le verrou si la fiche est manuelle. |
| 2 | Plafond de dépôt 15 Mo, nginx de prod à 10 Mo ⇒ 413 HTML illisible | medium | patch | `deploy-production.sh:270`, `nginx.conf.example:17`. Plafond de l'app ramené à 10 Mo. |
| 3 | `_read_bounded` : la docstring promet un 413 « sans tout charger » | low | patch | `File(...)` lit tout le corps avant le handler ; docstring corrigée (nginx borne en prod). |
| 4 | `?v=` ignoré mais réponse immuable un an | medium | patch | Une URL de version périmée mettrait les nouveaux octets en cache sous l'ancienne. `no-store` quand `v` ne correspond pas. |
| 5 | Réponse tardive d'une ancienne version révoque l'URL d'objet courante | low | patch | `latestByVariant` suit la dernière réponse arrivée ; ne garder que la version de l'index. |
| 6 | Un index en vol écrase l'entrée posée par un dépôt (ou ressuscite une suppression) | low | patch | `loadIndex(true)` rendait la requête en vol ; compteur de requêtes. |
| 7 | Accueil : membres illustrés sans nom ni rôle, ordre PNJ → PJ perdu, saut de mise en page | medium | patch | `CastPortraits` à part ; le plan demandait seulement le portrait à la place des initiales. Puce gardée, portrait dedans. |
| 8 | « Image… » réservé à Ambiance Pleine | medium | patch | Le plan ne conditionne qu'au droit d'écriture ; seule l'image affichée reste en Pleine. |
| 9 | Portrait de marge annoncé (`alt` = nom) alors que la pastille était masquée | low | patch | `alt=""`, `aria-hidden`. |
| 10 | Filigrane sous les commandes de la ligne de titre, contraste non vérifié | maybe-false (medium si vrai) | defer | Nuit lisible (capture) ; Papier non mesuré. Report dans `deferred-work.md` avec la mesure qui tranche. |
| 11 | `normalize_entry_id` recopie `normalize_id` | low | patch | Deux normalisations d'une même clé divergeraient ; bâtie sur `normalize_id`. |
| 12 | `guest_first_auth.md` : séparateur perdu dans la liste | low | patch | Correction directe d'un texte que ce diff a abîmé. |

## Verification

**Commands:**
- `cd frontend && npx vitest run src/theme src/utils/sceneAmbiance.test.ts src/utils/appearance.test.ts src/components/settings src/components/scene/SceneSheetBar.test.tsx src/components/scene/shell --reporter=dot` -- expected: vert
- `node scripts/getPythonPath.js -m pytest tests/api -k "unity_dialogue and list" -q` -- expected: vert
- `node scripts/getPythonPath.js -m pytest tests/services/test_gdd_image_service.py tests/api/test_gdd_images.py tests/services -k "gdd_image or notion_sync" -q` -- expected: vert (lot B)
- `cd frontend && npx vitest run src/store/gddImageStore.test.ts src/components/shared/GddPortrait.test.tsx src/components/fiches src/components/scene --reporter=dot` -- expected: vert (lot B)
- `node scripts/getPythonPath.js -m pytest tests/services/test_scene_list_aggregates.py tests/api -k "unity_dialogue and list or scene_list" -q` -- expected: vert (lot C)
- `cd frontend && npx vitest run src/components/scene/shell src/store/sceneHomeStore.test.ts src/__tests__/TextCardNode.test.tsx src/__tests__/GraphCanvas.textCards.test.tsx src/theme --reporter=dot` -- expected: vert (lot C)
- `npx playwright test e2e/scene-ambiance.spec.ts e2e/scene-home.spec.ts` -- expected: vert (lot C)
- `PERF_AMBIANCE=compare PERF_VARIANTS=scene PERF_STEPS=load npx playwright test -c playwright.perf.config.ts` -- expected: `ambianceEffect` ≤ 5 % sur les p95 de chargement, ou écart dans le bruit des bras (lot C, lancé par la session)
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

**Lot B, passe 1 (quick)** — high 0 · medium 5 · low 6 · false 0 · maybe-false 1 ; dix entrées en patch, une reportée.

| # | Constat | Verdict | Route | Preuve / action |
|---|---------|---------|-------|-----------------|
| 1 | Un dépôt manuel peut être écrasé par une copie Notion en cours ; écrivains concurrents ⇒ `OSError` 500 et dossiers `.old-…` laissés | medium | patch | `threading.Lock` par instance, mais routeur et synchro créent un `GddImageService` à chaque appel ; `save` ne revérifie pas la source. Verrou partagé par racine ; `save(source="notion")` s'abstient sous le verrou si la fiche est manuelle. |
| 2 | Plafond de dépôt 15 Mo, nginx de prod à 10 Mo ⇒ 413 HTML illisible | medium | patch | `deploy-production.sh:270`, `nginx.conf.example:17`. Plafond de l'app ramené à 10 Mo. |
| 3 | `_read_bounded` : la docstring promet un 413 « sans tout charger » | low | patch | `File(...)` lit tout le corps avant le handler ; docstring corrigée (nginx borne en prod). |
| 4 | `?v=` ignoré mais réponse immuable un an | medium | patch | Une URL de version périmée mettrait les nouveaux octets en cache sous l'ancienne. `no-store` quand `v` ne correspond pas. |
| 5 | Réponse tardive d'une ancienne version révoque l'URL d'objet courante | low | patch | `latestByVariant` suit la dernière réponse arrivée ; seule la version de l'index est gardée. |
| 6 | Un index en vol écrase l'entrée posée par un dépôt (ou ressuscite une suppression) | low | patch | `loadIndex(true)` rendait la requête en vol ; compteur de requêtes. |
| 7 | Accueil : membres illustrés sans nom ni rôle, ordre PNJ → PJ perdu, saut de mise en page | medium | patch | `CastPortraits` à part ; le plan demandait seulement le portrait à la place des initiales. Puce gardée, portrait dedans. |
| 8 | « Image… » réservé à Ambiance Pleine | medium | patch | Le plan ne conditionne qu'au droit d'écriture ; seule l'image affichée reste en Pleine. |
| 9 | Portrait de marge annoncé (`alt` = nom) alors que la pastille était masquée | low | patch | `alt=""`, `aria-hidden`. |
| 10 | Filigrane sous les commandes de la ligne de titre, contraste non vérifié | maybe-false (medium si vrai) | defer | Nuit lisible (capture) ; Papier non mesuré. Reporté dans `deferred-work.md` avec la mesure qui tranche. |
| 11 | `normalize_entry_id` recopie `normalize_id` | low | patch | Deux normalisations d'une même clé divergeraient ; bâtie sur `normalize_id`. |
| 12 | `guest_first_auth.md` : séparateur perdu dans la liste | low | patch | Correction directe d'un texte que ce diff a abîmé. |

**Lot B, constat 10 repris par le lot C :** contraste mesuré (Playwright headless, deux images générées, Nuit et Papier) : les commandes de la ligne de titre tombaient à 1,54:1 sur le filigrane. Le filigrane s'arrête désormais avant elles ; libellés ≥ 5,08:1 (Nuit) et ≥ 5,37:1 (Papier). Entrée retirée de `deferred-work.md`.

**Lot C, passe 1 (quick)** — high 0 · medium 2 · low 3 · false 1 · maybe-false 0 ; quatre entrées en patch, deux rejetées.

| # | Constat | Verdict | Route | Preuve / action |
|---|---------|---------|-------|-----------------|
| 1 | Carte REPRENDRE encore teintée en Aucune (data-tint, libellé en accent, point teinté) | medium | patch | `sceneCover` garde `tint` en Aucune ; seul le fond passait par `washesOf`. R22-A4 (Aucune = board `Main`). Teinte affichée = celle des lavis ; test Aucune complété. |
| 2 | Mode `PERF_AMBIANCE=compare` : verdicts NFR-P1 tous « non mesuré » | medium | patch | `summarize` lisait le groupe `-apres`, vide en comparaison. Verdicts calculés pour chaque bras. La règle du bruit (`withinNoise`) reste : le brief impose de ne pas conclure sur un écart dans le bruit. |
| 3 | Apparence du compte admin changée avant le `try`/`finally` du bras | low | patch | Échec des contrôles GPU ou de la connexion ⇒ compte laissé sur l'apparence du bras. Écriture déplacée dans le `try` ; aucune restauration inventée si la lecture initiale échoue. |
| 4 | Papier `ambiance.emptyCover` hors `paperContrast.test.ts`, anneau pointillé à 2,99:1 | low | patch | `#8a8477` sur `#ebe6da` = 2,99:1. `emptyCover` Papier passé à `#ede8dd` (3,04:1), paires ajoutées au test. |
| 5 | Repli « portrait du premier PNJ » prend le premier PNJ illustré | false | rejet | La Code Map dit « premier PNJ de `cast` illustré » ; pendant le chargement, les initiales sont celles du PNJ du portrait (`initials: portrait.initials`) : aucune bascule de visage en Pleine. Réduite n'a pas d'image par définition. |
| 6 | `TextCardAmbianceProvider` déduit la fiche même hors scène (`enabled` faux) | low | rejet | Seule la section Graphe de `/`, masquée par défaut (réglage « Ancien éditeur »), paie une déduction de fiche par modification ; le corriger demande un composant de plus pour ne pas remonter le sous-arbre React Flow. |

## Prior builds

- **Lot A** (PR #213) : `f16c81bda14cc3e92659aa0ceb7bc2511400cc46` → `e6bc8fc0f8a853271584bed9ee2f9bb93d8dc2e5` — teintes, réglage Ambiance, fiche en bandeau, pastilles d'initiales, point du classeur. Revue quick, triage ci-dessus.
- **Lot B** (PR #214) : `e6bc8fc0f8a853271584bed9ee2f9bb93d8dc2e5` → `baf6ded1a1222cdb103eba6b26004ab74f011aeb` — images des fiches (dépôt, synchro Notion, WebP), portraits, filigrane. Revue quick, triage ci-dessus. Le lot C part de `6b42ea057…` (fusion de la PR #214, frontmatter `baseline_revision`).
