# Epic 20 Context: Refonte « Scène » — une scène, un texte, trois vues

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

L'auteur ouvre une **scène** au lieu de passer d'un écran à l'autre (Générer, Éditer, Graphe). La scène porte sa distribution et son contexte (fiche de scène). Elle se lit et s'écrit comme un scénario (vue SCRIPT), se structure dans un graphe dont les cartes portent le texte (vue GRAPHE) et se joue (vue JOUER). L'IA devient un geste dans le texte, la technique est à un geste et le panneau de droite disparaît. But : écrire une scène entière sans quitter le texte, en voyant toujours ce qui reste à écrire et ce que le modèle saura. Epic validée le 2026-11-20 et **prioritaire**. Elle remplace Epic 19 et absorbe les stories utiles d'Epic 18 : le `<textarea>` in-situ reste l'unique surface d'écriture.

## Stories

- Tranche 1 : 20.1 Conversion texte ↔ blocs et export golden en CI · 20.2 Preuve de performance (cartes 360 px, flux LR, paliers de zoom) · 20.3 Tokens en variables CSS
- Tranche 1 bis (Epic 18) : 18.4 Annulation · 18.8 Indicateur d'enregistrement · 18.5a Champ d'écriture seul
- Tranche 2 : 20.4 Fiche de scène · 20.5 Enveloppe (en-tête, classeur, barre de vue, barre d'état) · 20.28 Reprise du journal après plantage · 20.25 Tiroir Contexte, Fiches du GDD, palette · 20.6 Vue Script · 20.7 Graphe à cartes de texte, flux LR · 18.5b, 18.6, 18.7, 18.9, 18.11 (écriture in-situ dans la carte et le bloc) · 20.8 Tests en sorties et liens hors champ (lot A : affichage, gestes, enregistrement ; lot B : une issue à la fois, fin voulue) · 20.9 Lentille technique et popovers · 20.10 États transverses · 20.24 Jouer · 20.26 Accueil · 20.27 Réglages
- Tranche 3 : 20.11 Emplacement à écrire et options sur place · 20.12 Remplir et revoir en série · 20.13 Réécrire une sélection · 20.14 Diagnostics, relecture, aide clavier · 20.21 Discuter d'une réplique avec l'IA · 20.22 Demander depuis la palette · 20.15 Retrait du panneau de droite
- Tranche 4 : 20.16 Papier, taille, mesure, Focus · 20.17 Journal d'édition · 20.18 Téléphone et tactile (intègre 18.10) · 20.19 Mécanique tirée des catalogues · 20.20 Ambiance · 20.23 Notes d'intention

## Requirements & Constraints

- **Export Unity identique octet pour octet.** Un golden double (pytest et Vitest) tourne sur `tests/fixtures/unity_dialogues/`, marqueur `p0`, à chaque PR. La clé `scene` n'est jamais exportée.
- **Aucune perte de données.** Tout s'enregistre seul, sans bouton Enregistrer ni Ctrl+S. Sur un 409, la révision serveur est adoptée puis l'envoi relancé une fois. « HORS LIGNE — MODIFICATIONS GARDÉES » n'est vrai que si le journal local de reprise est disponible.
- **Seuils de performance (ADR-008).** Mesure locale sur le poste Windows, `PERF_STRICT=1`, harnais `e2e/perf-document-load.spec.ts`. Seuils : p95 chargement < 3 s à 500 nœuds, p95 frappe < 100 ms, p95 glisser < 200 ms. Au zoom ou au défilement : p95 des images ≤ 16 ms et aucune tâche longue > 50 ms. N'en inventer aucun autre. 20.2 a retenu le **plan A** (cartes de 360 px). Au dernier relevé (20.8 lot A), la frappe tient ; le glisser tient poste calme (186 et 194 ms) et dépasse poste chargé (227 et 300 ms) : ne rien ajouter sur son chemin.
- **Accessibilité.** Tout se fait au clavier. Contraste AA, avec une seule exception assumée : le mode Focus. Chaque élément interactif nouveau a un nom ARIA. Lecteur de référence : NVDA. Cibles ≥ 24 px, ≥ 44 px sous 1024 px. Un état n'est jamais porté par la couleur seule.
- **Coût.** L'estimation s'affiche avant tout appel : tokens et €, fournis par `estimate-cost`. Le coût engagé et le coût réel s'affichent en $. Une estimation qui dépasse le budget restant est refusée avant l'appel (429). Aucun seuil en euros.
- **Définition de fini.** Tests ciblés, lint et typecheck à zéro, T2 avant la PR. Preuve UI comparée au board cité. États du board `Etats` traités (invité, erreur, chargement, vide). Une spec e2e cassée est migrée, jamais supprimée.
- **Aucune fonction existante ne disparaît.** Chaque écran retiré a sa ligne cochée dans le README § 13 (table « où va chaque fonction »), avec la spec e2e qui le prouve.
- **Invité.** Lecture seule, aucun champ monté ; l'interface dit pourquoi.

## Technical Decisions

- **Document canonique inchangé** : `GET/PUT /api/v1/documents/{id}`, `revision`, `choiceId` stables, layout en artefact distinct. La génération passe toujours par `GraphPromptContextFactory` + `PromptEngine`.
- **Fiche de scène (A1)** : clé `scene` (`npcs`, `pc`, `place`, `brief`, `tones`, `authorProfileId`, `linkedEntries`, `contextBudget`). L'`entryId` est le `notion_page_id` de la fiche du GDD.
  - Sur disque, la fiche vit dans `Assets/Scenes/{id}.scene.json`, écrit dans la même transaction et à la même révision que le document.
  - Une fiche absente est déduite à l'ouverture, puis enregistrée au premier geste.
  - Toute génération lit la fiche, jamais `contextStore`.
  - Une scène est enregistrée dès sa création (ALT+N).
- **Un seul écrivain du texte (A2, A14)**. Le `<textarea>` d'Epic 18 est non contrôlé et écrit champ par champ via `updateNode` transactionnel.
  - Dès qu'un champ in-situ existe, le même champ de `NodeEditorPanel` et de `UnityDialogueEditor` passe en lecture seule, et leur flush ne l'écrit plus.
  - Réplique, texte des réponses, locuteur et titre sont passés in-situ (18.5b, 18.6, 18.7), ajout et suppression d'une réponse compris.
  - Depuis 20.9 lot C, `uiLayoutStore.legacyInspector` est faux par défaut : la scène n'a plus d'inspecteur, seul `localStorage` `ui.legacyInspector = '1'` le rallume (aucun bouton). Le compteur `ui.legacyInspectorOpens` compte les éditions faites dans un inspecteur affiché, toutes routes, pour 20.15.
- **Texte ↔ blocs (A3)** : `parseDialogueLine` sert à l'affichage seulement, avec des positions `start`/`end` (clic → curseur, diff, provenance). Le stockage reste la chaîne Unity ; un `*` non fermé reste du texte.
- **Chemin suivi (A4)** : `[{choiceIndex, outcome}]` vit dans l'état d'interface (et `localStorage` pour la reprise), jamais dans le document. Script, Graphe et Jouer partagent cette source. Les compteurs se dérivent en une passe ; un mot correspond à `/[\p{L}\p{N}_]+/gu`.
- **IA (A5)** : quatre points d'entrée — `generate-node`, `nodes/{id}/regenerate`, `rewrite-span` (nouveau) et `generate/unity-dialogue` pour l'ouverture. Toute voie qui crée un nœud capte ses appels et annote la provenance. La connexion parent → nœud est faite par le front (`connectNodes`).
  - Une réplique générée dans le graphe arrive avec un titre de 3 à 5 mots, écrit dans `title` (il vient du `displayName` de l'IA) ; aucune autre réplique n'en reçoit d'office.
  - `generate-node` doit accepter une issue précise d'une réponse à test et n'écrire qu'elle (20.8 lot B) ; jusque-là il écrit toutes les issues vides. Une issue déjà écrite n'est ni écrasée ni repayée.
- **Diagnostics (A6)** : le calculable est recalculé dans le front 300 ms après la dernière frappe. Le jugement LLM ne se fait qu'à la demande.
- **Graphe (A9, A10)** : dagre `LR`, disposition calculée à la hauteur du palier « écrire ». Paliers contigus (≥ 75 %, 40–75 %, < 40 %), posés à `onMoveEnd` dans `graphViewStore`.
  - **Tests** : les 4 issues sont des handles de la réponse. Les `TestNode` ne sont plus rendus sur les cartes de la scène, mais restent dans le store (dérivés de la réponse) et à l'écran dans la section Graphe de `/`. `graphToDocument` lit les `test*Node` dans la réponse, leur source de vérité, `END` compris.
  - **Fin voulue** (20.8 lot B) : métadonnée d'éditeur sur la réponse, retirée à l'export. Elle sort des comptes « à écrire » et des lots ; un `END` posé par défaut reste « à écrire ».
- **Thèmes (A8)** : tokens en variables CSS sur `:root` ; `[data-theme="papier"]` pour Papier.
- **Journal d'édition (A12)** : `GET/PUT …/documents/{id}/journal`, avec sa propre révision et son propre 409, jamais lu par l'export. À distinguer du journal local de reprise (IndexedDB, 20.28).
- **Lots (A13)** : jobs FR87/FR88 (un seul worker), un travail par emplacement. Les exclusions sont calculées par le serveur ; un test miroir est requis si le front les calcule aussi.
- **Discussion IA (A15)** : back-end de la PR #103 (`/api/v1/ai-conversations`). Une seule surface : le tiroir Discussion.
- **Raccourcis** : une table unique, `generalShortcuts.ts`, toujours en CTRL. Interdits : ALT seul, CTRL+1–9, CTRL+N. Vues sur ALT+1/2/3, nouvelle scène sur ALT+N, palette et réécriture sur CTRL+K, lentille sur L.

## UX & Interaction Patterns

- **Sources de vérité** : `docs/design/refonte-scene/README.md` et les boards `*.dc.html`. **La maquette prime sur la story** ; un écart se tranche avant la spec. La spec UX de `planning-artifacts/ux-design-specification/` est caduque, seule sa charte reste valable.
- **Enveloppe** : en-tête de 48 px, classeur de 252 px (rail sous 1280 px), fiche compacte, barre de vue à la même place dans les trois vues. Changer de vue ne déplace ni le classeur ni la fiche.
- **Barre d'état (28 px)**, dans cet ordre : ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE · LOT (pendant un lot) ··· MOTS · LECTURE · ? RACCOURCIS. Seuls PROBLÈMES, CONTEXTE, MODÈLE, LOT et l'aide se cliquent.
- **Tiroirs et popovers** : tiroirs temporaires de 380 px (Contexte, Discussion, Versions, Lot) et popovers ancrés, jamais de panneau permanent. ÉCHAP ferme le plus proche et rend le focus.
- **Champ d'écriture** : un clic pose le curseur, toute la réplique passe en brut, ÉCHAP sort. Les champs `data-store-undo` font passer CTRL+Z / CTRL+Y par l'undo du store.
- **Paliers du graphe** : les cartes ne bougent pas d'un palier à l'autre. « Écrire » : réplique bornée à 12 lignes, réponses jamais coupées. « Lire » : la réplique remplit la place de la carte (2 lignes au moins). « Situer » : le titre s'il existe, puis la première phrase, allongée jusqu'à 40 caractères.
- **Issues de test** : une issue sans suite porte « À ÉCRIRE » et ouvre le panneau de génération, réponse déjà choisie, jusqu'à 20.11. Un test sans aucune suite tient en une ligne « 4 ISSUES · À ÉCRIRE » : il génère les 4 d'un coup, coût annoncé, et un lien tiré de son port demande quelle issue relier. Une fin voulue porte « ■ FIN ».
- **Liens lointains** : renvoi, boucle ou cible hors de la colonne suivante s'arrêtent dans la gouttière droite sur « → TITRE DE LA CARTE », bouton qui centre la cible. Aucun long fil ne traverse le graphe.
- **Texte généré** : teinté jusqu'à la première retouche. Options `‹ 1/N ›` sur place. Le coût s'affiche estimé avant, engagé pendant, réel après, au même endroit.

## Cross-Story Dependencies

- **Ordre de la tranche 2** : 20.4 → 20.5 → 20.28 → 20.25 → 20.6 → 20.7 → 18.5b → 18.6 → 18.7 → 20.8 → 18.9 → 20.9 → 18.11 → 20.10 → 20.24 → 20.26 → 20.27.
- **20.1** fournit les positions `start`/`end` à 18.5a, 20.13 et 20.21.
- **20.5** pose la barre d'état, que remplissent 18.8, 20.25, 20.12 et 20.14. Elle pose aussi la table de redirection des anciennes routes, que chaque story active.
- **20.28** rend vrai le « MODIFICATIONS GARDÉES » de 18.8 et de 20.10.
- **20.8** : le lot A a rejoué le critère glisser/frappe de 20.7 ; le lot B (une issue à la fois, fin voulue) sert aux emplacements de 20.11 et aux lots de 20.12.
- **Retrait de la page Générer (20.11)** : exige 20.4, 20.25, 20.26 et 20.27.
- **Retrait du panneau (20.15)** : exige un mois d'usage avec le compteur à zéro. Les specs e2e couplées au panneau ou au `TestNode` sont migrées en 20.8 (issues de test : fait), 20.9 et 20.11.
- **Tranche 4** : 20.17 après 20.11 et 20.21 (elle réutilise le diff de 20.21) ; 20.23 après 20.17 ; 20.20 après 20.4, 20.5, 20.6 et 20.16.
- **Externes** : Epic 16 (document canonique, harnais de perf), Epic 17 (responsive, tiroirs), jobs FR87/FR88, PR #103 (fusionnée).
