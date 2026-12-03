# Epic 20 Context: Refonte « Scène » — une scène, un texte, trois vues

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Les auteurs ouvrent une **scène** au lieu de passer d'un écran à l'autre (Générer, Éditer, Graphe). La scène porte sa distribution et son contexte (fiche de scène). Elle se lit et s'écrit comme un scénario (vue SCRIPT), se structure dans un graphe dont les cartes portent le texte (vue GRAPHE) et se joue (vue JOUER). L'IA devient un geste dans le texte, la technique est à un geste et le panneau de droite disparaît. Objectif : écrire une scène entière sans quitter le texte, en voyant à tout moment ce qui reste à écrire et ce que le modèle saura. Epic validée le 2026-11-20 et **prioritaire**. Elle remplace Epic 19 et absorbe les stories utiles d'Epic 18 (le `<textarea>` in-situ reste l'unique surface d'écriture).

## Stories

- Tranche 1 : 20.1 Conversion texte ↔ blocs et export golden en CI · 20.2 Preuve de performance (cartes 360 px, flux LR, paliers de zoom) · 20.3 Tokens en variables CSS
- Tranche 1 bis (Epic 18) : 18.4 Annulation (reste à faire) · 18.8 Indicateur d'enregistrement · 18.5a Champ d'écriture seul
- Tranche 2 : 20.4 Fiche de scène · 20.5 Enveloppe (en-tête, classeur, barre de vue, barre d'état) · 20.28 Reprise du journal après plantage · 20.25 Tiroir Contexte, Fiches du GDD, palette · 20.6 Vue Script · 20.7 Graphe à cartes de texte, flux LR · 18.5b, 18.6, 18.7, 18.9, 18.11 (écriture in-situ dans la carte et le bloc) · 20.8 Tests en sorties et liens hors champ · 20.9 Lentille technique et popovers · 20.10 États transverses · 20.24 Jouer · 20.26 Accueil · 20.27 Réglages
- Tranche 3 : 20.11 Emplacement à écrire et options sur place · 20.12 Remplir et revoir en série · 20.13 Réécrire une sélection · 20.14 Diagnostics, relecture, aide clavier · 20.21 Discuter d'une réplique avec l'IA · 20.22 Demander depuis la palette · 20.15 Retrait du panneau de droite
- Tranche 4 : 20.16 Papier, taille, mesure, Focus · 20.17 Journal d'édition (versions, variantes, provenance) · 20.18 Téléphone et tactile (intègre 18.10) · 20.19 Mécanique tirée des catalogues · 20.20 Ambiance · 20.23 Notes d'intention

## Requirements & Constraints

- **Export Unity identique octet pour octet** : golden double (pytest et Vitest) sur les fixtures de `tests/fixtures/unity_dialogues/`, marqueur `p0`, rejoué à chaque PR. Une clé `scene` n'est jamais exportée.
- **Aucune perte de données** : autosave seul, sans bouton Enregistrer ni Ctrl+S. Le 409 adopte la révision serveur et relance une fois. Hors ligne, la barre d'état affiche « HORS LIGNE — MODIFICATIONS GARDÉES », ce qui n'est vrai que si le journal local de reprise est disponible.
- **Seuils de performance (ADR-008)**, mesurés en local sur le poste Windows avec `PERF_STRICT=1` et le harnais `e2e/perf-document-load.spec.ts` : p95 chargement < 3 s pour 500 nœuds, p95 frappe < 100 ms, p95 glisser < 200 ms. Pendant un zoom ou un défilement : p95 des images ≤ 16 ms et aucune tâche longue > 50 ms. N'inventer aucun autre seuil.
- **Accessibilité** : tout se fait au clavier. Contraste AA (seule exception, celle du mode Focus en 20.16). Chaque nouvel élément interactif a un nom ARIA. Lecteur d'écran de référence : NVDA sous Windows.
- **Coût** : l'estimation (`estimate-cost`) s'affiche avant tout appel LLM. Un lot ou une génération dont l'estimation dépasse le budget restant est refusé avant l'appel (429). Aucun seuil en euros.
- **Tactile** : la preuve se fait par émulation Playwright à 375 et 768 px, avec des cibles ≥ 44 px.
- **Définition de fini** : tests ciblés, lint et typecheck à zéro, T2 avant la PR, preuve UI comparée au board cité, états du board `Etats` traités (invité, erreur, chargement, vide). Aucun écran retiré sans sa ligne cochée dans README § 13. Une spec e2e cassée est migrée, jamais supprimée.
- **Aucune fonction existante ne disparaît** (décision de l'auteur) : chaque fonction de la page Générer, de la colonne Contexte, de la liste des dialogues, de la modale Options et de l'aperçu de scénario doit avoir une destination avant le retrait de son écran.
- **Invité** : lecture seule, aucun champ monté. L'interface dit pourquoi l'écriture est impossible.

## Technical Decisions

- **Document canonique inchangé** : `GET/PUT /api/v1/documents/{id}`, `revision`, `choiceId` stables, layout en artefact distinct. La génération passe toujours par `GraphPromptContextFactory` et `PromptEngine`.
- **Fiche de scène (A1)** : clé `scene` (`npcs`, `pc`, `place`, `brief`, `tones`, `authorProfileId`, `linkedEntries`, `contextBudget`). L'`entryId` d'une fiche est son `notion_page_id`. Sur disque, la fiche vit dans un fichier compagnon `Assets/Scenes/{id}.scene.json`, écrit dans la même transaction et à la même révision que le document. Une fiche absente est déduite à l'ouverture et enregistrée au premier geste. Toute génération lit la fiche, jamais `contextStore`.
- **Une seule surface d'écriture (A2, A14)** : le `<textarea>` d'Epic 18, non contrôlé, écrit champ par champ via `updateNode` transactionnel. Dès qu'un champ in-situ existe, le même champ de `NodeEditorPanel` et de `UnityDialogueEditor` passe en lecture seule et son flush ne l'écrit plus. Le drapeau `uiLayoutStore.legacyInspector` (compteur d'ouvertures) vaut vrai jusqu'à 20.9.
- **Texte ↔ blocs (A3)** : `parseDialogueLine` (`utils/dialogueLineBlocks.ts`) est réservé à l'affichage. Chaque bloc porte ses positions `start`/`end`, qui servent au clic → curseur, au diff et à la provenance. Le stockage reste la chaîne Unity, et un `*` non fermé reste du texte.
- **Chemin du Script (A4)** : `[{choiceIndex, outcome}]` vit dans l'état d'interface (et `localStorage` pour la reprise), jamais dans le document. Les compteurs sont dérivés en une passe ; un mot correspond à `/[\p{L}\p{N}_]+/gu`.
- **IA (A5)** : une primitive, plusieurs entrées : `generate-node`, `nodes/{id}/regenerate`, `rewrite-span` (nouveau), et `generate/unity-dialogue` pour la réplique d'ouverture. Toute voie qui crée un nœud encadre l'appel par `capture_llm_calls` puis annote la provenance. La connexion parent → nœud est toujours faite par le front (`connectNodes`).
- **Diagnostics (A6)** : la partie calculable est recalculée dans le front 300 ms après la dernière frappe, sans réseau. Le jugement LLM ne se fait qu'à la demande.
- **Graphe (A9, A10)** : dagre `rankdir: 'LR'`, disposition calculée sur la hauteur au palier « écrire ». Paliers contigus (écrire ≥ 75 %, lire ≥ 40 %, situer < 40 %), calculés à `onMoveEnd` dans `graphViewStore`. Les `TestNode` ne sont plus rendus : leurs 4 issues deviennent des handles de la réponse. Une « fin voulue » est une métadonnée d'éditeur, retirée à l'export. Plan B si 20.2 échoue : cartes de 280 px.
- **Thèmes (A8)** : tokens publiés en variables CSS sur `:root`, `[data-theme="papier"]` pour Papier.
- **Journal d'édition (A12)** : `GET/PUT /api/v1/documents/{id}/journal`, avec sa propre révision et son propre 409, jamais lu par l'export. À distinguer du journal local de reprise IndexedDB (`utils/graphJournal.ts`, 20.28), écrit une fois par `saveDialogue` depuis `buildSavePayload`.
- **Lots (A13)** : ils réutilisent les jobs FR87/FR88 (un seul worker), avec un travail par emplacement. Les exclusions sont calculées par le serveur ; si le front les calcule aussi, un test miroir garde les deux alignés.
- **Discussion IA (A15)** : socle back-end de la PR #103 (`/api/v1/ai-conversations`). Côté front, une seule surface : le tiroir Discussion de 380 px.
- **Raccourcis** : une table unique, `generalShortcuts.ts`. Toujours CTRL, jamais ⌘. Interdits : ALT seul, CTRL+1–9 et CTRL+N. Vues sur ALT+1/2/3, nouvelle scène sur ALT+N, palette et réécriture sur CTRL+K.

## UX & Interaction Patterns

- **Sources de vérité** : `docs/design/refonte-scene/README.md` et les boards `*.dc.html`. **La maquette prime sur la story** ; un écart se tranche avant d'écrire la spec. La spec UX de `planning-artifacts/ux-design-specification/` est caduque pour cette epic ; seule la charte reste valable.
- **Barre d'état**, dans cet ordre : ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS, plus LOT pendant un lot. Seuls PROBLÈMES, CONTEXTE, MODÈLE, LOT et l'aide se cliquent ; ÉCHAP ferme et rend le focus.
- **Tiroirs temporaires de 380 px** (Contexte, Discussion, Versions, Lot) et popovers ancrés ; jamais de panneau permanent.
- **Textarea** : un clic pose le curseur à la position cliquée et ÉCHAP sort. Les champs portant `data-store-undo` font passer CTRL+Z / CTRL+Y par l'undo du store.
- **Texte généré** : teinté jusqu'à la première retouche. Les options se parcourent sur place (`‹ 1/N ›`). Le coût s'affiche estimé avant l'appel, engagé pendant, réel après.

## Cross-Story Dependencies

- **Ordre de la tranche 2** : 20.4 → 20.5 → 20.28 → 20.25 → 20.6 → 20.7 → 18.5b → 18.6 → 18.7 → 20.8 → 18.9 → 20.9 → 18.11 → 20.10 → 20.24 → 20.26 → 20.27. La tranche 1 bis ne dépend pas de la géométrie de la carte ; 18.5b vient après 20.6 et 20.7.
- **Prérequis entre stories** : 20.1 précède 20.4, 18.5a et 20.13 (positions `start`/`end`). La barre d'état de 20.5 accueille 18.8 (enregistrement), 20.25 (contexte), 20.12 (lot) et 20.14 (problèmes). 20.28 rend vrai le « MODIFICATIONS GARDÉES » de 18.8 et 20.10.
- **Retrait de la page Générer (20.11)** : exige que 20.4, 20.25, 20.26 et 20.27 soient livrées. 20.15 attend un mois d'usage avec le compteur à zéro.
- **Fin du panneau de droite** : `legacyInspector` passe à faux avec 20.9. Les specs e2e couplées au panneau ou au `TestNode` sont migrées en 20.8, 20.9 et 20.11.
- **Tranche 4** : 20.17 vient après 20.11 et 20.21 (elle réutilise le composant de diff de 20.21) ; 20.23 après 20.17 ; 20.20 après 20.4, 20.5, 20.6 et 20.16.
- **Dépendances externes** : Epic 16 (document canonique, harnais de performance), Epic 17 (responsive, tiroirs), jobs FR87/FR88, PR #103 (fusionnée).
