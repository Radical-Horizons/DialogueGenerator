---
title: "Trouver l'aide depuis n'importe quel écran"
type: feature
ticket: 2
created: '2026-12-25'
status: done
baseline_revision: '9ad8c41fce0f992ed982099ca407f242d946c15f'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Palette.dc.html
  - docs/design/refonte-scene/Aide.dc.html
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/frontend.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R2

**Problem:** Aucun menu ne mène à la page d'aide, elle ne se cherche pas, et ses huit guides contiennent des phrases fausses que l'IA répète quand on lui demande de l'aide.

**Approach:** Un accès « Aide » sur chaque écran, une page qui se cherche et ramène d'où l'on vient (board `Aide`), et des guides relus phrase par phrase, avec un guide « Premiers pas » qui mène de la scène vide à l'export.

## Boundaries & Constraints

**Always:**
- La recherche de l'aide n'appelle jamais le modèle.
- Les liens déjà enregistrés dans d'anciennes conversations avec l'IA mènent toujours à la bonne section.
- Une phrase d'un guide n'est gardée que vérifiée dans le code ou à l'écran.
- Un guide ne montre que des images livrées avec l'app et des liens vers d'autres guides ; aucun HTML brut n'est rendu.
- Images : scène inventée, chargées seulement avec le guide qui les montre.
- Écriture directe, dans les guides, les messages de la page d'aide et les légendes :
  - terme usuel, pas de périphrase (« export JSON Unity », pas « le fichier que lit le jeu ») ;
  - mention courte entre parenthèses au lieu d'une phrase (« (optionnel) ») ;
  - une idée par phrase, sans effet ni opposition rhétorique ;
  - consigne à l'infinitif, avec le libellé exact du bouton ;
  - rien de ce que l'écran montre déjà.
- « Premiers pas » du board (`etat: guide-entier`) est la référence de ton de tous les guides.
- Les images des guides restent lisibles dans les thèmes Nuit et Papier.
- L'invité lit et cherche ; aucune question à l'IA ne lui est proposée, ni au téléphone.

**Never:** Vidéos, visite guidée qui surligne l'écran, FAQ séparée. Aide posée à côté d'un réglage, d'un refus ou d'une erreur (11.3). Scène d'exemple (11.4). Aucune touche nouvelle. Aucun ajout à l'ancien canvas (`DialogueNode`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R2 | Accès | Chaque écran, bureau et 375 px, écrivain et invité, mode Focus | Aide ouverte en deux gestes au plus | — |
| R2 | Retour | Ouverte depuis la vue Graphe, plusieurs guides lus, page rechargée | « ‹ Retour à la scène » : même scène, vue Graphe | Adresse tapée à la main : « ‹ Toutes les scènes » |
| R2 | Recherche | « reponse », « RÉPONSE », « réponse » ; « l'issue » avec ' ou ’ | Mêmes sections | — |
| R2 | Plusieurs mots | « test issue » | Sections qui contiennent tous les mots ; titres d'abord | — |
| R2 | Un caractère, espaces | « a », «   » | Le guide reste affiché | — |
| R2 | Résultat | Clic, ou ENTRÉE pour le premier | Section affichée et marquée ; « précédent » rend les résultats | — |
| R2 | Aucun résultat | Mot inconnu | « Aucun résultat pour « … ». » ; écrivain au bureau : « Demander à l'IA (coût estimé avant l'envoi) » ouvre le tiroir prérempli, rien n'est envoyé | — |
| R2 | Anciens liens | Les 67 ancres publiées avant la story | Section trouvée, sur le même sujet | — |
| R2 | Lien ou image refusés | URL externe, `javascript:`, fichier absent de l'app, `<img>` écrit dans un guide | Texte simple | — |
| R2 | Guides illisibles | Requête en échec | Message et « Réessayer » ; le retour reste possible | — |

</frozen-after-approval>

## Code Map

Backend :
- `services/help_guides.py` -- liste blanche, `parse_guide`, `section_slug`, `SCREEN_SECTIONS` : ajouter l'ordre des guides, l'ancre explicite `{#ancre}`, l'écran `aide`.
- `api/routers/help.py` -- `GET /guides` ne rend que les titres : y ajouter le texte des sections. `GET /guides/{id}` ne change pas.
- `services/ai_conversation_subjects.py` -- `UI_HELP_GUIDE_TOKENS` (9 000, tout tient aujourd'hui en 24 958 caractères) ; une section qui ne tient pas est sautée sans trace. `SCREEN_LABELS` ; `api/schemas/ai_conversations.py` `UiHelpScreen`.

Frontend (`frontend/src/`) :
- `components/help/HelpPage.tsx`, `helpModel.ts` -- à refaire sur `components/layout/AppPageShell.tsx` (palette et tiroir Demander compris), déjà en `lazyPage`.
- `components/scene/shell/SceneBinder.tsx` (`showAccountLinks` cache Usage et Réglages à l'invité), `components/{settings/SettingsSectionsColumn,fiches/FichesCategoryColumn,profiles/ProfilesSectionsColumn}.tsx`, `components/layout/Header.tsx` (Usage, Admin, connexion).
- `components/scene/palette/ScenePalette.tsx` (une seule commande pour ses hôtes), `components/shared/CommandPalette.tsx`, `components/scene/shell/SceneShortcutsPopover.tsx`, `components/settings/SettingsShortcutsSection.tsx`.
- `store/askStore.ts` `openAsk`, `utils/askScreens.ts`, `utils/paletteSearch.ts` (`foldSearchText`, `highlightSegments`), `components/scene/discussion/askLabels.ts` (`helpHref` des puces SOURCES).
- `components/graph/GraphEditor.tsx` -- `ExportDownloadBanner` et `JournalRecoveryBanner` vivent dans le volet masqué hors vue Graphe.

Données : `tests/fixtures/help_published_anchors.json` (67 ancres relevées avant tout changement). Constats sourcés fichier:ligne : `aide-11.2-faits-{scene,ecriture,reglages}.md` du dossier de notes partagé.

## Tasks & Acceptance

**Execution:**
- [x] `services/help_guides.py`, `api/routers/help.py`, `services/ai_conversation_subjects.py`, schémas + tests -- ordre, texte des sections, ancres stables, écran `aide` ; images et liens réduits à leur texte avant l'envoi à l'IA ; budget relevé, avec un test qui échoue si une section n'y tient plus.
- [x] `components/help/helpModel.ts`, `helpSearch.ts` + tests -- lecture des listes numérotées, tableaux, images, liens ; recherche pure ; tout le reste rendu en texte.
- [x] `components/help/HelpPage.tsx` et ses blocs + tests -- board `Aide` : guides, sommaire (à droite dès 1280 px, repliable en dessous), recherche dans l'adresse (`?q=`), retour, téléphone.
- [x] `components/help/HelpLink.tsx`, colonnes, classeur, en-tête, deux palettes, feuille et section des raccourcis + tests -- accès, chacun retenant l'écran quitté.
- [x] `components/graph/GraphEditor.tsx`, `SceneShell.tsx` + tests -- les deux bandeaux visibles dans les trois vues : sans cela, un export lancé du Script semble ne rien donner.
- [x] `docs/guides/auteur/` -- nouveaux guides `premiers-pas`, `accueil`, `mecaniques` ; sujets absents écrits ; toutes les phrases fausses des trois relevés corrigées ; les huit guides existants réécrits selon la règle d'écriture. `components/settings/SettingsPage.tsx` : le message à l'invité cite aussi Apparence.
- [x] `e2e/scene-help.spec.ts` + `components/help/images/` -- « Premiers pas » joué étape par étape, dont les captures, une par thème (Nuit, Papier), deviennent les images du guide ; la page montre celle du thème affiché.
- [x] `docs/design/refonte-scene/README.md` -- § 13 : où se trouve l'aide.

**Acceptance Criteria:**
- R2: WHEN un guide est ouvert, the system shall lister ses sections et marquer celle qu'on lit.
- R2: WHEN un auteur suit « Premiers pas » à la lettre sur une app vide, the system shall aboutir à une scène exportée et téléchargée. E2E au modèle factice.
- R2: WHEN un guide, un lien, une image ou une ancre d'écran ne mène nulle part, the system shall le dire par un test en échec.
- R2: WHEN la page d'aide s'ouvre à 375 px, the system shall tenir sans défilement horizontal, cibles de 44 px, champ de recherche visible sans défiler.
- R2: WHILE la page d'aide est affichée, the system shall garder titres, listes et tableaux lisibles par un lecteur d'écran, annoncer le nombre de résultats et passer les contrastes dans les deux thèmes.
- R2: WHEN le thème passe de Nuit à Papier, the system shall montrer les images du guide dans ce thème.
- R2: WHEN l'app démarre, the system shall ne charger ni guide ni image (`check:bundle`).
- R2: Les guides couvrent versions (réplique et scène), renommage d'une mécanique, apparence, ambiance, Accueil en couvertures, recherche de fiches, partage, comparaison, durées et coûts, sauvegardes, reprise hors ligne.

## Implementation Notes

**Vérifications demandées à l'accord**
- « Premiers pas » : chaque libellé, raccourci et limite cités est constaté à l'écran, dont « 8 au maximum » pour les réponses ajoutées à la main, « 0 par défaut » pour les scores et « compte requis ». Si l'écran dit autre chose, c'est le guide **et** le board `Aide` qui changent.
- Bandeaux « Télécharger » et « Reprendre / Écarter » : un test par vue (Script, Graphe, Jouer), une seule instance à la fois. Tant que la reprise attend, rien n'est écrit ni acquitté (`JournalRecoveryBanner`, tests `journalRecovery` existants inchangés et verts).
- Budget de l'IA : un test sur les guides livrés échoue si une seule section est écartée, pour chaque écran ; un autre prouve que l'estimation affichée avant l'envoi compte le texte entier des guides envoyés.

**Conception retenue**
- Constats sourcés à appliquer aux guides (phrases fausses, textes proposés, sujets absents) : `C:/Users/ecali/AppData/Roaming/Claude/side-session-notes/local_ef901667-39d5-423e-9d4c-4a32ac9c47f5/aide-11.2-faits-{scene,ecriture,reglages}.md`. Leurs textes proposés sont à réécrire selon la règle d'écriture.
- Texte de référence de « Premiers pas » : `etapes` dans `Aide.dc.html`. Le lire avant d'écrire un guide.
- Guides, dans cet ordre (constante serveur, les autres à la suite par identifiant) : `premiers-pas`, `accueil`, `scene-et-vues`, `ecrire-et-generer`, `mecaniques`, `lot-et-revue`, `discussion-et-questions`, `jouer`, `fiches-et-contexte`, `reglages-et-profils`, `ecrans`. Guide ouvert par défaut : `premiers-pas`.
- Ancre explicite `## Titre {#ancre}`, retirée du titre ; sans elle, l'ancre reste tirée du titre. Le texte d'avant la première section garde l'ancre `en-bref` et s'affiche sous le titre du guide, sans intertitre.
- `GET /guides` rend aussi `text` par section ; la page ne fait plus que cette requête. `GET /guides/{id}` reste servi.
- Retour : `HelpLink` et `useOpenHelp` posent `location.state.from` (chemin et recherche, libellé, titre de la scène et vue), recopié à chaque navigation dans l'aide. L'historique du navigateur le garde au rechargement. Un chemin qui ne commence pas par `/`, ou commence par `//`, est ignoré. Les puces SOURCES passent par la même voie.
- Libellé du retour : « ‹ Retour à la scène », « ‹ Retour aux réglages », « ‹ Retour aux fiches », « ‹ Retour aux profils », « ‹ Retour à l'usage », « ‹ Retour à l'administration », « ‹ Retour à la connexion » ; sans origine, « ‹ Toutes les scènes ».
- Recherche : `?q=`, remplacée à la frappe, empilée au choix d'un résultat. Mots repliés (accents, casse, apostrophes) par `foldSearchText`, étendu si l'apostrophe typographique n'y est pas ; extrait centré sur le premier mot trouvé, balisage retiré.
- Écran `aide` ajouté à `UiHelpScreen` (front et serveur), `SCREEN_SECTIONS`, `SCREEN_LABELS`, `SCREEN_CONTEXTS`, avec une section « Aide » dans `ecrans`.
- Images : `components/help/images/<nom>-nuit.webp` et `<nom>-papier.webp`, 960 px de large au plus, 80 Ko au plus chacune, texte alternatif et `loading="lazy"`, dimensions fixées. Captures cadrées sur l'élément décrit. Conversion PNG → WebP par Pillow (`.venv`).
- Bandeaux : `JournalRecoveryBanner` lit le store, il se monte dans `SceneShell` au-dessus de la zone de vue, à côté de `UnplacedTexts` ; `ExportDownloadBanner` garde son état dans `useGraphToolbar` et se rend par un portail dans un emplacement de `SceneShell`, comme la barre de vue. `GraphEditor` reste monté en permanence, aucune attente au-dessus de lui.
- Au classeur, « Aide » s'affiche aussi pour l'invité, hors de `showAccountLinks`, et dans le classeur replié en rail.
- `CLAUDE.md` n'est pas modifié : proposer son paragraphe 11.2 à la fin de `_bmad-output/initiative-dialoguegenerator/deferred-work.md`, sur le modèle de celui de 12.2.
- Reporter au même endroit, sans les corriger : la confirmation de suppression d'une scène dit « irréversible » alors que Sauvegardes la récupère (`utils/dialogueDeletion.ts`) ; l'export d'un compte sans droit d'écriture échouerait (déduit, non joué).

**Écarts constatés à l'implémentation**
- « Premiers pas », étape 6 : le bouton **+** est sous la réponse, pas « au bout ». Guide, `ecrire-et-generer`, `mecaniques` et board `Aide` corrigés. Tous les autres libellés, raccourcis et limites (8 réponses, scores à 0, compte requis) sont constatés par `e2e/scene-help.spec.ts`.
- Images : prises par un second test de la même spec, sur la même scène inventée (« Le passeur du lac »), et non pendant le parcours. Le parcours affiche le texte du modèle factice et un PJ du vrai GDD. Conversion : `scripts/help_images.py`.

## Plan Change Log

- 2026-12-25 : plan, maquette et ton approuvés par l'auteur (« Oui, approuve »), avec trois vérifications ajoutées ci-dessous (« Vérifications demandées à l'accord »).
- 2026-12-27 : fusion de `main` (PR 268 à 273, 276). Trois écarts avec le plan, venus de la PR 273 :
  - **Invité sans aide.** `main` réserve désormais l'Aide aux comptes (l'invité ne lit que les scènes ouvertes). Décision plus récente que cette story : elle l'emporte sur la règle « l'invité lit et cherche ». Plus aucun lien vers l'aide pour l'invité ; `/aide` répond « Cet écran demande un compte. ». Le `verify` du ticket, écrit « en invité », se joue avec un compte.
  - **Bandeaux.** `main` montre lui-même « Télécharger » et « Reprendre / Écarter » dans les trois vues (`sceneNoticeSlot`, `OpenScene`) : sa version remplace celle de la story, le test par vue reste. Ajout gardé : le bandeau d'export se ferme au changement de scène.
  - **Ancienne palette** (`CommandPalette`) supprimée dans `main` : « Ouvrir l'aide » ne vit plus que dans `ScenePalette`.
  - Guides recontrôlés phrase par phrase contre le code fusionné, dix-neuf corrections ; « compte requis » retiré partout, l'aide elle-même en demandant un.

## Review Triage Log

- `HelpPage` : résultats ouverts à la position du guide quitté — **medium**, vérifié (une seule zone défile, `shownGuideId` nul en recherche). Corrigé : tout nouveau contenu part du haut.
- `HelpPage` : « précédent » rend un guide à la position de l'autre — **medium**, vérifié. Corrigé : position notée par entrée d'historique.
- `useReadingSection` : un caractère tapé ramène le sommaire à la section 1 — **low**, vérifié. Corrigé : section recalculée d'après la position.
- `HelpGuideArticle` : introduction visée sans marque — **low**, vérifié. Corrigé : même barre, aucune section marquée au sommaire.
- `test_help_guides.py` : la table `HELP_IMAGES` n'était pas contrôlée — **medium**, vérifié. Corrigé : test des noms et des tailles.
- Guides : compte et **Connexion** absents d'une scène au téléphone — **medium**, vérifié (`PhoneSceneHeader`). Corrigé dans `scene-et-vues.md` et `ecrans.md`.
- `ecrans.md` : « Aide » d'Usage et d'Administration oublié — **low**, vérifié. Corrigé.
- « 8 au maximum » faux en mode cutscene (4) — **false** pour l'app : aucun écran n'active ce mode, seul un document importé le porte ; limite de 8 jouée à l'écran.
- `scene-help.spec.ts` : thème Papier laissé au compte si le test échoue — **medium**, vérifié. Corrigé : `finally`, enregistrement attendu.
- Relecture personnelle : « l'export s'arrête et liste les erreurs » ne vaut que pour la vue Graphe — **medium**. Guide corrigé, défaut d'écran reporté.

## Design Notes

- Risque monté de `low` à `medium` : une phrase fausse dans un guide devient une réponse fausse de l'IA.
- La recherche se fait dans la page, sur les guides chargés en une fois (environ 60 Ko de texte) : résultats à la frappe, sans route de recherche à tenir.
- Budget de l'IA : 9 000 → environ 14 000 tokens, à ajuster au volume final. Avec GPT-6.1 Terra, moins de 0,01 $ de plus par question. L'autre choix, laisser 9 000, ferait disparaître des sections sans le dire.
- Les anciens titres gardent leur ancre ; « Mécaniques d'une réponse » reste dans « Écrire et générer », en résumé avec un lien vers le guide neuf.
- Les images sont importées par Vite depuis une table (nom, taille, version Nuit et version Papier) : c'est elle, et non le texte du guide, qui décide de ce qui s'affiche.
- Un lien ou une image non reconnus se réduisent à leur texte : `[texte](https://…)` s'affiche « texte ».

## Verification

**Commands:**
- `npx vitest run src/components/help …` ; `pytest tests/api/test_help_guides.py tests/services/test_ai_conversation_subjects.py` -- expected: vert
- `npm run test:e2e:scene -- e2e/scene-help.spec.ts` (modèle factice, clés vidées) -- expected: vert
- `npm run test:premerge` ; `npm --prefix frontend run typecheck` ; `npm --prefix frontend run build` ; `npm run check:bundle` -- expected: vert, plafond tenu

**Contraintes d'exécution :**
- Aucun appel facturé : tout serveur lancé a `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées. Ne jamais lire `.env`.
- Playwright headless seulement, jamais `preview_start` ni navigateur visible. N'arrêter que les processus lancés ici. Pas de `git stash` nu, pas de force-push.
- Guides, tests et captures : scène inventée, ni vrai prompt ni compte réel.

**Manual checks (if no CLI):**
- Captures headless comparées au board `Aide`, Nuit et Papier.
- Relecture finale de chaque guide contre l'app lancée, puis contre la règle d'écriture.
- Images des guides regardées dans les deux thèmes.
