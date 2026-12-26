# Refonte « Scène » — architecture et migration

**Statut : validée le 2026-11-20, prioritaire** (epic 20, démarrée tout de suite). Compagnon technique de
[`docs/design/refonte-scene/README.md`](../design/refonte-scene/README.md). Epic proposée :
[`epic-20.md`](../../_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-20.md).

Ce document dit ce qui change **sous** l'interface pour que la refonte tienne, dans quel ordre, et ce qui ne change
pas. Les affirmations sur le code citent leur source ; ce qui reste à vérifier est marqué ⚠.

## 1. Ce qui ne change pas

- **Le document canonique Unity JSON reste la source de vérité** (ADR-008, Epic 16) : `GET/PUT /api/v1/documents/{id}`,
  `revision`, 409 réuni par fusion à trois puis relancé (A11), `choiceId` stables, layout en artefact distinct.
- **L'export Unity reste octet pour octet identique** pour un document qui ne change pas.
- **La génération** garde sa construction : `GraphPromptContextFactory` (`services/graph_prompt_context.py`) résout le
  contexte GDD une fois par requête, `PromptEngine` enveloppe chaque appel ; structured output inchangé.
- **Sauvegarde automatique** (ADR-006, préférence produit) : pas de brouillon, pas de bouton Enregistrer.
- **Les tests de non-régression existants** (308 fichiers pytest, 331 Vitest, 27 specs Playwright, comptés le
  2026-11-20 par le plan de test `_bmad-output/test-artifacts/test-design-epic-20.md`) restent la garde ; une story
  qui fait tomber un test vérifie d'abord si une fonction a disparu (règle du dépôt), et une spec e2e cassée est
  migrée, jamais supprimée.
- **RTL hors périmètre** (epic 18 et refonte Scène, tranché en story 18.11). Le graphe et la scène sont écrits pour un
  sens de lecture gauche → droite, à plusieurs étages qu'aucune propriété CSS logique ne retournerait :
  - les poignées de réponse de `DialogueNode` se placent en `left: ${leftPercent}%` puis
    `transform: translateX(-50%)`, en coordonnées physiques ;
  - la chaîne de champs (`components/scene/fieldChain.ts`) suit l'ordre du DOM : TAB va de l'en-tête à la réplique
    puis aux réponses, et au bout de la carte à la suivante du flux (`utils/cardFlowOrder.ts`, rang puis y) ;
  - le flux des cartes est calculé de gauche à droite (`calculateTextCardLayout`, `textCardChildPosition`,
    `nodesLRDirection` = `LR` par défaut), les ports de sortie sont à droite de la carte, l'entrée à gauche, et un lien
    lointain s'arrête dans la gouttière droite (« → TITRE »).

  Un passage en RTL demanderait de retourner ces trois étages ensemble, et de vérifier `DialogueLineText` (didascalies
  `*…*`) en écriture bidirectionnelle : c'est un chantier à part entière, sans demande produit aujourd'hui (le jeu et
  son lore s'écrivent en français).

## 2. Décisions proposées

### A1 — La scène porte sa distribution et son contexte

**Problème.** Le contexte de génération vivait dans un store global (colonne Contexte GDD) partagé par
toutes les scènes. Conséquence vécue le 2026-11-19 : une suite du graphe de Voknir générée avec le PNJ d'une autre
scène ; contournement par `resolveGraphGenerationDramatis` (`frontend/src/utils/sceneDramatis.ts`), qui *devine* le
PNJ et le PJ à partir du graphe.

**Décision.** Le document porte une **fiche de scène** en tête :

```json
{
  "schemaVersion": "…",
  "title": "Rencontre avec le forgeron itinérant",
  "scene": {
    "npcs": [{ "entryId": "1b46e4d2-1b45-8081-992e-febbfed44a5d", "name": "Grish T'vok" }],
    "pc": { "entryId": "…", "name": "Uresaïr" }, "place": null,
    "brief": "…", "tones": ["tension", "intime"], "authorProfileId": "…",
    "linkedEntries": [{ "category": "items", "name": "…", "mode": "full", "entryId": "…" }],
    "contextBudget": "auto"
  },
  "dialogueFlags": [], "nodes": []
}
```

- **Identifiant stable** : `entryId` = le `notion_page_id` de la fiche du GDD (présent dans chaque fichier, ex.
  `personnages/Grish_T_vok_1b46e4d2-….json`) ; `name` n'est qu'un libellé. Le `speaker` des nœuds reste une chaîne
  (format Unity) ; à la migration, ses graphies sont rapprochées de la fiche (le forgeron en a deux, `T'vok` et
  `T’vok`, plus un locuteur vide sur une réplique ajoutée à la main) et proposées à l'auteur, jamais réécrites sans lui.
- `linkedEntries` (story 20.4) : `category` est la clé de base de `ContextSelection` (`characters`, `locations`,
  `items`…), `mode` vaut `full` ou `excerpt` (absent pour les catégories sans mode), `name` est obligatoire : le serveur
  de génération résout les fiches par leur nom.
- Additif : un document sans `scene` reste valide ; à l'ouverture, la fiche est **déduite** du seul dialogue
  (`deduceSceneSheet`), montrée pour correction, puis enregistrée au premier geste de l'auteur ou à la première
  génération (migration paresseuse).
- **Une scène est enregistrée dès sa création** (ALT+N crée le document avant toute génération). Effet de bord voulu :
  la première réplique générée est rattachée à son appel LLM, ce qui lève la limite « nœud START de Générer sans
  dialogue » de la PR #103 (`docs/architecture/conversations-ia.md`).
- Toute génération (premier nœud, suite, lot, réécriture) lit la fiche. Aucun appel de génération ne lit de sélection globale.
- **Export : `scene` est retirée.** Vérifié le 2026-11-20 sur le contrat publié
  (`docs/JsonDocUnity/Documentation/dialogue-format.schema.json`) : la racine n'a pas d'`additionalProperties`, donc
  une clé de tête en plus y est permise, alors que tous les objets imbriqués l'interdisent. Le chargeur C# n'est pas
  dans ce dépôt ; plutôt que de parier sur lui, l'export retire `scene` comme il retire déjà les métadonnées éditeur
  des nœuds, par ses trois chemins (front `graphToDocument`, invité `useUnityExport.ts`, Python `save-and-write` et
  lot). Coût nul, export identique (fixtures 20.1).
- **Sur disque : `scene` vit dans un fichier compagnon, pas dans le document.** Vérifié le 2026-11-20 :
  `PUT /api/v1/documents/{id}` (`api/routers/documents.py`, `resolve_document_base`) écrit par
  `DocumentPersistenceService.write_document` dans `get_unity_dialogues_path()`, qui vaut toujours
  `<racine>/Assets/Dialogue/` (`services/configuration_service.py`, `DEFAULT_UNITY_DIALOGUES_PATH`) ; ce dossier est
  un dossier réel (plus un lien), et `docs/deployment/DATA_MAINTENANCE.md` dit que ses fichiers « doivent être copiés
  manuellement vers le projet Unity ». Selon cette procédure, le fichier persisté **est** celui qui part dans le jeu
  (le chargeur C# n'étant pas dans le dépôt, c'est la seule preuve disponible) : retirer `scene` à l'export ne
  protégerait que le téléchargement. Décision : la fiche est rangée dans
  `Assets/Scenes/{id}.scene.json` (frère de `Assets/Layouts/`, hors du dossier listé par la bibliothèque), écrite dans
  la même transaction que le document (même instantané, même restauration, même révision) ; l'API la remet dans la
  réponse de `GET`, et la retire du corps de `PUT` avant d'écrire le document. Le contrat HTTP porte donc `scene` ;
  le fichier Unity jamais. Story 20.4.

### A2 — Une seule surface d'édition, qui écrit directement dans le store

**Problème.** Le même nœud s'édite dans l'onglet Éditer (`UnityDialogueEditor`), le formulaire du panneau
(`NodeEditorPanel`, react-hook-form) et le résultat de génération. Le formulaire est une copie tampon qu'il faut
« flusher » au changement de sélection : `targetNode` écrasé, choix hérités par un nœud neuf (2026-11-12), titre
effacé (2026-11-12) — trois bugs de la même famille (`.claude/rules/graph_editor.md`).

**Décision.** Le **champ d'Epic 18** (`<textarea>` non contrôlé, D4) devient l'unique surface d'écriture, utilisé
dans la carte du graphe **et** dans le bloc de script. Il écrit champ par champ via `updateNode` transactionnel
(story 18.4). Quand la vue Script et la vue Graphe sont livrées, `NodeEditorPanel` et `UnityDialogueEditor` sont
retirés, et avec eux le protocole flush/confirmFlush.

**Mesure (story 18.4).** Une minute de frappe à 5 caractères/s, pause de 1,5 s toutes les 10 s : **6 snapshots** (un par rafale, 263 frappes) ; chaque undo/redo fait en plus deux copies complètes (le snapshot de la pile opposée et la copie JSON des données restaurées) ; la pile structurelle n'est pas vidée (`graphStore.undoCloneBudget.test.ts`). CTRL+Z / CTRL+Y dans un champ marqué `data-store-undo` passent par l'undo du store, jamais par l'undo natif.

### A3 — Texte structuré à l'affichage, texte brut à l'écriture

**Problème.** Les conventions vivent dans la chaîne : `*…*` pour les didascalies, `*[Vous …]*` pour les actions du PJ,
préfixes « (Test d'intimidation DD9) ». Le correctif v1.10.1 (« `* [Vous …]*` recollé ») montre la fragilité.

**Décision.** Une **couche de conversion pure** `line → blocs` (`didascalie`, `réplique`, segments en ligne), pour
**l'affichage seulement** :
- l'affichage (carte, script, jouer) rend les blocs ;
- **l'écriture reste le `<textarea>` d'Epic 18 (D4), un par réplique** : à l'entrée dans une réplique, **toute la
  réplique** passe en texte brut avec ses `*…*` ; à la sortie, elle redevient mise en forme. Pas d'éditeur de blocs,
  pas de champ par paragraphe : sélection, flèches, collage et annulation restent ceux d'un `<textarea>` (option
  écartée : « seul le paragraphe actif en brut », qui aurait exigé un éditeur de blocs — sélection entre paragraphes,
  collage multi-paragraphes, coalescence d'annulation — et contredit D4) ;
- **aucun changement de stockage** : la chaîne Unity reste la donnée ;
- chaque bloc porte ses positions `start` / `end` dans la chaîne source : clic → curseur dans le texte brut (18.5a),
  diff de réécriture (20.13), provenance par plage (A12) ;
- `parseDialogueLine` (`frontend/src/utils/dialogueLineBlocks.ts`) a remplacé `splitDialogueLine` (story 20.1), qui
  n'était pas réversible (`trim()` par segment) et gardait en narration la suite d'un `*` non fermé ;
  `DialogueLineText` et l'estimation de hauteur de dagre passent sur `parseDialogueLine`, et un `*` non fermé reste du
  texte ;
- test aller-retour `serialize(parse(x)) === x` exécuté **en CI** sur des fixtures committées
  (`tests/fixtures/unity_dialogues/`, à créer en story 20.1 : 4 dialogues copiés de `Assets/Dialogue/`, dont l'import
  Notion de Voknir pour ses conventions hors modèle, plus `data/interactions/rencontre_dans_la_nef_centrale_unity.json`
  déjà versionné), et en contrôle supplémentaire local sur les 36 dialogues de `Assets/Dialogue/` (dossier ignoré par
  git, présent seulement sur le poste de l'auteur).

### A4 — La vue Script est une projection, pas une donnée

Le Script affiche le chemin suivi (`[{choiceIndex, outcome}]`), stocké dans l'état d'interface (par scène, gardé en
`localStorage` pour la reprise depuis l'Accueil), jamais dans le document. Les compteurs du fil (répliques, mots, suites à écrire, réponses
vides) se dérivent du document en une passe.

### A5 — Une primitive d'IA, trois points d'entrée

| Point d'entrée | Endpoint | Existant ? |
|---|---|---|
| Emplacement à écrire (suite) | `POST /api/v1/unity-dialogues/graph/generate-node` | oui |
| Régénérer une réplique, variante | `POST /api/v1/unity-dialogues/graph/generate-node/jobs` (`variant`) | oui |
| CTRL+K sur une sélection (réécrire un passage) | `POST /api/v1/unity-dialogues/graph/rewrite-span` (nouveau) | **non** — même `GraphPromptContextFactory`, sortie = un passage, pas un nœud |
| Réplique d'ouverture d'une scène vide (premier emplacement, board `Fiche`) | `POST /api/v1/dialogues/generate/unity-dialogue` | oui, mais à compléter : `generate-node` exige un `parent_node_id` ; cet endpoint, celui de la page Générer, doit lire la fiche de scène et rattacher le nœud créé à son appel (`capture_llm_calls`, `annotate_generated_nodes`), ce qu'il ne fait pas aujourd'hui (story 20.11) |

Toutes passent par l'estimation (`…/graph/estimate-cost`) avant l'appel et affichent le coût engagé pendant. La connexion
parent → nouveau nœud reste faite par le front (`connectNodes` dans `generationSlice`), jamais déléguée à l'API.

Ajouts décidés le 2026-11-28 : dans l'emplacement, le texte tapé est la réplique et la consigne a un champ distinct ;
`generate-node` sait n'écrire qu'une issue d'une réponse à test (20.8 lot B) ; le graphe diffuse texte et trace en direct,
avec interruption (20.11).

### A6 — Diagnostics continus

- **Calculables** (avertissements : réponse vide, nœud jamais atteint ; suites et issues à écrire en simples
  compteurs) : recalculés dans le front sur changement du document, avec un délai de 300 ms, sans appel réseau → popover « PROBLÈMES » et marques en place.
- **Validation serveur** (schéma Unity, lore) : à l'enregistrement, comme aujourd'hui (`structured_errors`).
- **Jugement LLM** (une relecture : qualité et langue, ancrée sur le passage ; le slop heuristique s'y joint sans
  coût) : à la demande seulement (« Relecture »),
  résultats en notes de marge et dans un groupe « RELECTURE » séparé du popover, daté de la dernière passe. Aucun
  jugement simulé par heuristique (règle « diagnostic : uniquement du calculable ») ; une faute n'est pas un
  avertissement permanent.

### A7 — Mécanique tirée des catalogues

Traits, compétences et flags proviennent de `FlagCatalog.csv`, `SkillCatalog.csv`, `TraitCatalog.csv`
(`data/UnityData/`) : autocomplétion dans les popovers des puces, valeur inconnue refusée, renommage partout.

### A8 — Thèmes par variables CSS

Les tokens (valeurs dans `theme/tokenValues.ts`, lus par `redesignTokens.ts`) sont publiés en variables CSS sur
`:root` (`[data-theme="papier"]` pour Papier) ; les styles inline lisent `var(--…)` pour les couleurs et l'ombre,
le reste demeure littéral (story 20.3). Coût : migration mécanique des fichiers déjà sur `redesignTokens` (88 par grep,
tests compris, au 2026-11-20) ; les 197 encore sur `theme.ts` suivent écran par écran. Bénéfice annexe : `:hover`, `:focus-visible` et media queries
redeviennent possibles sans contournement.

### A9 — Graphe : flux gauche → droite, cartes 360 px, tests en sorties

- `dagre` passe en `rankdir: 'LR'` ; la disposition se calcule sur la hauteur au palier « écrire » (les cartes ne
  bougent pas d'un palier à l'autre, A10).
- Une « fin voulue » est une métadonnée d'éditeur sur la réponse, retirée à l'export ; `END` posé par défaut reste une
  suite à écrire.
- Les `TestNode` cessent d'être rendus (ils sont déjà dérivés, `testNodeSync.ts`) : leurs 4 issues deviennent des
  handles de la réponse ; l'export n'en dépend pas.
- Migration : une redisposition par dialogue à la première ouverture, positions précédentes conservées dans le layout
  (retour possible).

### A10 — Zoom par paliers sans re-rendu par image

Trois paliers **contigus** (écrire ≥ 75 %, lire ≥ 40 % et < 75 %, situer < 40 % ; la première rédaction laissait
75–100 % sans palier) calculés **à `onMoveEnd`** et posés dans `graphViewStore` ; les cartes lisent le palier par
sélecteur. La carte en écriture est exclue du changement de palier.
⚠ À prouver en story 20.2, dans l'application React Flow réelle derrière un drapeau, avant la livraison : p95 load
< 3 s sur 500 nœuds, redisposition LR comprise à la première ouverture (ADR-008, palier confort, `PERF_STRICT=1`,
poste Windows de l'auteur) ; pendant un zoom, p95 des images ≤ 16 ms et aucune tâche longue > 50 ms (trace
Performance, navigateur et machine nommés).

### A12 — Journal d'édition : ce qui n'est pas du dialogue

**Problème.** Provenance du texte généré (« jusqu'à la première retouche »), variantes `‹ 2/3 ›`, versions retouchées à
la main, notes de relecture ignorées : rien de cela n'est du dialogue Unity, et rien n'a de place aujourd'hui (seuls
`status`, `regenerationHistory`, `lastGenerationInstructions` vivent déjà dans les nœuds comme métadonnées éditeur).

**Décision.** Un **journal d'édition** par dialogue, artefact distinct comme le layout (ADR-008) :
`Journal/<dialogueId>.journal.json` (+ `.journal.meta` pour la révision) à côté de `Layouts/`
(`ConfigurationService.get_unity_journal_path`), lu et écrit par `GET/PUT /api/v1/documents/{id}/journal`, supprimé
avec le document. Le
journal a **son propre compteur `revision`** et son propre 409 (même protocole que le document : révision serveur
adoptée, une relance) : écrire une version ne fait jamais monter la révision du document, donc ne provoque aucun
conflit sur le texte.

Forme livrée (20.17, `frontend/src/types/editJournal.ts`) :

```json
{ "journal": { "entries": {
  "node-3836…": {
    "versions":   [{ "id": "…", "at": "…", "by": "llm|auteur",
                     "kind": "originale|generee|retouchee|regeneree|restauree",
                     "model": "gpt-6.2-sol", "instruction": "…", "optionRank": 1, "optionCount": 4,
                     "rewrite": true, "restoredFrom": "…", "text": "…" }],
    "summarized": [{ "at": "…", "text": "…" }],
    "variants":   { "source": { … }, "options": [ … ], "shown": 0 },
    "provenance": { "line": "…", "choices": { … }, "durationMs": 1200, "costUsd": 0.01 },
    "dismissed":  [{ "rule": "quality", "nodeId": "…", "field": "line", "choiceId": null, "span": "comme une …" }]
  } } },
  "revision": 12 }
```

- `variants` et `provenance` sont l'état de `writeSlotStore` (options `‹ n/N ›`, teinte « généré ») recopié tel quel
  et rendu à l'ouverture de la scène : la provenance reste celle de la réplique entière, pas par plage (hors périmètre
  de 20.17). `originale` est le texte d'avant la première version journalisée (réplique écrite avant le journal),
  ajoutée une seule fois pour que rien ne se perde. Une ancienne `regenerationHistory` du nœud se montre en
  « Régénérée · TEXTE NON CONSERVÉ », sans diff ni restauration.

- Jamais lu par l'export Unity (aucun changement d'export) ; les champs éditeur déjà présents dans les nœuds y migrent
  à terme, en option.
- Une version naît à la sortie du champ si le texte a changé, et à chaque génération, régénération et restauration.
- Plafond : 20 versions par réplique, les plus anciennes résumées (texte seul).
- Restaurer = une étape d'undo et une version « Restaurée » de plus ; aucune version n'est retirée.

### A12 bis — Versions de la scène entière (story 10.5)

**Problème.** Le journal d'A12 suit une réplique qui existe encore : une réplique supprimée est perdue dès que la page
est rechargée, l'annulation vivant en mémoire.

**Décision.** Le serveur garde l'état **d'avant** un enregistrement (document, fiche, positions) dans
`Versions/<dialogueId>.versions/` (`services/scene_version_service.py`), pendant le PUT lui-même et sous le même verrou :
aucun aller-retour de plus, révision du document inchangée, échec journalisé sans faire échouer l'enregistrement.

- Une version au plus par 10 minutes d'écriture ; toujours une avant une suppression, si la dernière version ne contient
  pas la réplique retirée avec ce texte. Un état identique au dernier gardé n'en crée pas. 50 sans nom, les nommées toutes.
- Après un 409 (A11), l'état remplacé se garde aussi : `conflict` à chaque fois, sans délai, si le même champ a été écrit
  des deux côtés ; `merge` au rythme des 10 minutes sinon. À deux dans la même réplique il y a un conflit par frappe : un
  conflit de moins de 10 minutes dont le suivant, du même auteur, porte tout le texte est remplacé par lui. Les conflits
  ont leur propre plafond de 50 : une rafale ne chasse ni l'historique, ni le texte d'une autre réplique.
- Le serveur ne distingue pas une pose de lot d'une frappe : le front enregistre ce qui attend (`savePendingEdits`), revoit
  sa cible, marque à la première pose réelle (`markVersionOrigin`), et l'enregistrement suivant porte `versionOrigin` (`lot`, `rename`, `restore`, ou `conflict` et `merge` après un 409). Un lot déjà entamé ne le porte plus.
- Restaurer passe par la scène ouverte (`restoreSceneVersionInScene`) : une étape d'annulation, puis l'enregistrement
  ordinaire ; aucune écriture serveur. Cette étape porte aussi titre, fiche et boucles voulues (`GraphSnapshot.header`),
  qu'une étape ordinaire ne fait jamais revenir.
- Différences calculées dans le front (`utils/sceneVersionDiff.ts`), les deux côtés passés par la même conversion.
- Jamais lu par l'export ; supprimé avec la scène. Retrouver une scène supprimée relève de 10.3.

### A13 — Lots : réutiliser les jobs existants

Le tiroir Lot (`Lot.dc.html`) s'appuie sur les jobs de lot persistés (`data/batch_jobs/*.json`, FR87/FR88) : un seul
worker, un job interrompu au redémarrage. Ajouts (20.12) : le job travaille par emplacement (parent, réponse, issue),
sans plancher, reprend les seuls emplacements restants, applique ses résultats au fil de l'eau (À VALIDER) et se
retrouve au rechargement ; portée par niveau ou par
scène, exclusions (réponses vides, répliques jamais atteintes), coût total estimé avant (`estimate-cost` × N),
progression dans la barre d'état, revue en série des « à valider ».

**Textes payés (20.29).** Un emplacement s'identifie par parent, clé de réponse et issue ; le rang ne sert qu'à
l'affichage. L'aperçu et le lancement reçoivent les emplacements que le front occupe déjà (`busy_slots`) et les
excluent. Tout résultat est soit posé, soit gardé en attente sur le poste, soit montré « sans place » jusqu'à ce que
l'auteur l'écarte : le nombre d'appels égale toujours textes posés + en attente + sans place + rejetés. Ces textes
vivent dans `localStorage`, jamais dans le document, le journal ni l'export.

### A14 — Réversibilité du retrait du panneau

Pendant la tranche 2, `GraphInspector` et `NodeEditorPanel` restent montables derrière un drapeau
(`uiLayoutStore.legacyInspector`) avec un compteur local d'ouvertures. Le drapeau est posé par 20.5 ; sa valeur par
défaut reste **vraie** tant que la carte et le bloc ne portent pas l'écriture du texte (18.5b, 18.6, 18.7) et la
technique (popovers de 20.9), puis passe à **faux** avec 20.9 — sinon un auteur n'aurait plus de surface d'écriture
entre 20.5 et 18.5b. Le retrait définitif (story 20.15) n'a lieu qu'après un mois d'usage avec un compteur à zéro, ou
sur décision de l'auteur.

**État (décision de l'auteur)** : le panneau, l'onglet Éditer et la section Graphe de `/` sont supprimés, avec le
drapeau. `/?section=edition|graph` mène à la scène.

**Un seul écrivain du texte** (constat B2 du contrôle de readiness, garantie qui remplace la story 18.3) : chaque champ
de `NodeEditorPanel` passe en lecture seule, et son flush ne l'écrit plus, quand son champ in-situ entre en service —
`line` (18.5b), `choices[].text` (18.6), `speaker` et `title` (18.7) ; un test de régression couvre les scénarios A,
B, C de 18.3.

### A15 — Conversations avec l'IA : intégration front (PR #103)

**Socle.** La PR #103 livre le back-end : `POST/GET/DELETE /api/v1/ai-conversations`, `POST …/{id}/messages`, sujets
enfichables (`dialogue_node` d'abord), instantané de la génération (contexte, sortie, résumé de réflexion quand OpenAI
le fournit), nœud tel qu'il est aujourd'hui, budget, 40 messages, tours en série ; un invité ne peut ni ouvrir ni
lire une discussion (`require_non_guest`, discussions privées à leur auteur), et ouvrir une discussion exige le droit
de modifier le dialogue (403 sinon) : le tiroir rend ces deux cas verrouillés (états `invite` et `lecture` du board
`Discussion.dc.html`). Limite
mesurée : l'IA ne relit pas son raisonnement brut ; une explication après coup est une reconstruction.

**Décision front.** Une seule surface, le **tiroir Discussion** (tiroir temporaire de 380 px, même famille que
Contexte, Versions et Lot ; ÉCHAP ferme ; jamais de panneau permanent), avec trois entrées :

| Entrée | Sujet | Où | Story |
|---|---|---|---|
| « Pourquoi ? » sur une réplique générée | `dialogue_node` (livré) | marge du bloc (Script), pied de carte (Graphe), palette | 20.21 |
| « Demander » depuis la palette | `ui_help`, `gdd_query` (résolveurs à écrire) | CTRL+K « Rechercher, aller à, demander… » | 20.22 |
| « Signaler un problème » | `code_assist` | menu « ? » | **hors epic** : epic à part (agent de code isolé, PR, revue humaine, jamais d'exécution depuis l'API de prod) |

Ordre du tiroir pour une réplique : (1) ce qui a été généré, en diff avec la réplique actuelle (composant de diff
construit par 20.21 sur les positions de `parse`, puis réutilisé par Versions, A12, en 20.17), modèle et date ; (2) le résumé de réflexion, replié, quand il existe ; (3) la ligne fixe sur la limite de
reconstruction ; (4) le fil de messages, chaque réponse avec son coût réel (`cost_usd`) ; (5) le champ, verrouillé
pendant un tour. Une réplique qui a des discussions porte une marque « ◆ n » dans sa marge
(`GET /api/v1/ai-conversations?dialogue_id=…&node_id=…`) ; le tiroir Versions les liste (20.17). Les conversations
restent côté serveur (SQLite de la PR #103), pas dans le journal d'édition.

**Savoir d'avance qu'une réplique a un appel rattaché** (« Pourquoi ? » actif ou grisé) : vérifié le 2026-11-20,
`GET /api/v1/llm-usage/dialogue/{dialogue_id}/costs` renvoie, en un appel par scène, `breakdown[]` avec `node_id`,
`success` et `deleted` par génération enregistrée. C'est le signal a priori. Il ne prouve pas que la trace soit
rejouable (prompt ou réponse non conservés, record antérieur au suivi par appel et ambigu) : l'autorité reste le
`404 generation_trace_not_found` de `POST /api/v1/ai-conversations`. États d'erreur à rendre : `409 conversation_full`
(40 messages), `404 generation_trace_not_found`, `429 QUOTA_EXCEEDED`, `502 llm_error`
(`api/routers/ai_conversations.py`). Board : `docs/design/refonte-scene/Discussion.dc.html`.

**Notes d'intention (option C de l'étude).** Seule source d'un « pourquoi » fiable, mais elle change le contrat de
génération. Décision : expérience mesurée d'abord (story 20.23, juge à l'aveugle sur 20 suites) ; si la qualité tient,
l'intention est rangée dans le journal d'édition (A12), jamais exportée, et montrée en tête du tiroir. Livré en 20.23 :
interrupteur serveur `intent_notes_default` (coupé par défaut sur décision de l'auteur après l'expérience du 2026-12-19, surchargeable par requête), `intentions` rendu à côté
des nœuds de `generate-node`, version du journal qui la porte, bloc « INTENTION DÉCLARÉE À LA GÉNÉRATION » du tiroir ;
expérience `scripts/llm_probes/intent_notes_experiment.py`, défaut posé selon la règle (avec ≥ sans − 0,3 / 10).
Détail : `docs/architecture/conversations-ia.md` § Notes d'intention.

### A16 — Ambiance : teintes de lieu et images

- **Teintes** : une table de huit ambiances (même clarté et même saturation en OKLCH, hors de la zone du bleu
  d'action), choisie par lieu dans la fiche de scène ; publiée en variables CSS (A8), déclinée en Papier à clarté 0,50.
  Elles ne touchent que les fonds (bandeau, zone de lecture), les points et les puces de lieu, jamais le texte courant.
- **Images** : portraits et illustrations de lieu copiés à la synchro Notion (les URL de fichiers Notion expirent),
  retouchés une seule fois à l'import (même désaturation et assombrissement pour toutes, fondus intégrés), stockés avec
  les fiches en WebP (portrait 192 px, couverture 960 × 540, 200 Ko au plus) et servis par l'API avec cache long.
  Aucun filtre, masque, flou ni animation CSS en direct.
- **Couverture** : une illustration propre à la scène prime sur celle du lieu. La source des images reste à décider
  (peu de fiches Notion en portent).
- **Repli** : sans portrait, pastille de couleur avec initiales ; sans lieu illustré, portrait du PNJ sur la teinte du
  lieu ; sans rien, « lieu et portrait à renseigner ».
- **Graphe** : médaillon de 20 px au palier « écrire » seulement ; rien aux paliers « lire » et « situer ».
- Maquettes : board `docs/design/refonte-scene/Ambiance.dc.html`, repris sur le canvas de la refonte
  <https://claude.ai/artifact/VynbrAeNhQULRXhbnVnTDW>.

### A11 (pari) — Document collaboratif (Yjs)

Gains : sauvegarde, annulation par auteur, hors ligne et co-édition sans 409. Coût : refonte de la persistance. **Ne
se justifie que si plusieurs auteurs écrivent la même scène en même temps** ; à rouvrir après la tranche 2 si la
co-édition actuelle (partage, permissions) montre ce besoin.

**État au 2026-12-26 : non retenu, le besoin de sûreté est couvert sans Yjs.** Au 409, le front réunit les deux
versions (fusion à trois sur la base du dernier état acquitté : répliques par id puis par champ, réponses par
`choiceId`, positions par carte ; `frontend/src/utils/sceneMerge.ts`) et l'annulation ne reprend que les gestes de
l'auteur. Si les deux côtés ont écrit le même champ, la saisie locale reste et le serveur garde l'autre état comme
version de la scène (« Avant un conflit »). Détail : `.claude/rules/scene_saving.md`.

Ce qui manquerait encore, et rouvrirait ce pari : voir l'autre écrire en direct (sa version n'arrive qu'à
l'enregistrement suivant d'ici), savoir qui est présent, fusionner deux retouches **dans** une même réplique (le champ
est l'unité), réunir deux saisies hors ligne de plusieurs jours sans relire les versions.

## 3. Ordre et dépendances

```
Tranche 1 — fondation, tout de suite                                             ≈ 5 sessions   20.1–20.3
  A3 conversion + fixtures CI · preuve de perf A10 · A8 variables CSS
Tranche 1 bis — fondation d'écriture (stories d'Epic 18), en parallèle           ≈ 3,5 sessions 18.4 (reste), 18.8, 18.5a
  annulation dans le champ · indicateur d'enregistrement · composant de champ seul (A2, A3)
Tranche 2 — la scène                                                             ≈ 37 sessions  20.4–20.10, 20.24–20.27,
  A1 fiche → enveloppe → Contexte/Fiches/palette → A4 Script → A9 cartes et flux LR    18.5b, 18.6, 18.7, 18.9, 18.11
  → champ monté, réponses, en-têtes → tests en sorties → clavier → lentille et popovers → états → Jouer → Accueil → Réglages
  A14 panneau derrière un drapeau, un seul écrivain du texte dès 18.5b
Tranche 3 — l'IA dans le texte                                                    ≈ 20 sessions  20.11–20.15, 20.21, 20.22
  A5 emplacement et options · A13 lots · rewrite-span · A6 diagnostics · A15 discussions · retrait du panneau
Tranche 4 — confort                                                              ≈ 14,5 sessions 20.16–20.20, 20.23
  Papier, Focus · A12 journal · téléphone et tactile · A7 catalogues · A16 ambiance · notes d'intention
Chemin critique : tranche 1 → 2 → 3 → 4 ≈ 77 sessions (tranche 1 bis en parallèle de la tranche 1 ; détail et
écart avec les 57 de la première rédaction : epic-20.md, « Chemin critique et tailles »).
```

## 4. Risques et parades

| Risque | Parade |
|---|---|
| L'export Unity change sans qu'on le voie | Test golden en CI sur les fixtures committées (4 scènes) avant / après chaque tranche, comparaison octet par octet ; contrôle local en plus sur les 36 dialogues de `Assets/Dialogue/` (non versionnés) |
| Perte de fonction en retirant un écran | Table « où va chaque fonction » (README § 13), vérifiée par story ; un test e2e par parcours ; panneau derrière un drapeau (A14) |
| Perf du graphe avec des cartes plus hautes | Preuve 20.2 avant engagement (seuils ADR-008, voir A10) ; `onlyRenderVisibleElements` conservé ; **plan B** : cartes 280 px et dépliage à la sélection (Epic 18 D3), le texte complet restant dans la vue Script |
| Conflit TAB (suite vide en Script, navigation entre cartes en Graphe, diff de réécriture) | TAB n'a le sens « suite vide » qu'en vue Script ; la navigation entre cartes est livrée par 18.9 (Epic 14.1 absorbée) ; pendant un diff (20.13), TAB et CTRL+→ appartiennent au diff ; aide clavier générée depuis une seule table |
| Raccourcis captés par le navigateur sous Windows (ALT seul, CTRL+1–9, CTRL+N) | Choix L, ALT+1/2/3, ALT+N ; vérification Chrome, Edge, Firefox et PWA en critère d'acceptation |
| Fiche de scène mal déduite, graphies de locuteur multiples | Déduction et rapprochement visibles et corrigeables dans la fiche ; jamais silencieux |
| Journal d'édition qui grossit | Plafond de 20 versions par réplique, résumé au-delà |

## 5. Comment on saura que c'est gagné

| Mesure | Aujourd'hui (2026-11-19) | Cible |
|---|---|---|
| Largeur du graphe à 1 440 px | ≈ 720 px (mesuré sur capture) | 1 188 px classeur ouvert, 1 384 px replié |
| Texte lisible dans le graphe sans ouvrir de panneau | tronqué (« carav… ») | réplique sur 12 lignes au palier « écrire », sur toute la place de la carte au palier « lire », première phrase au palier « situer », entière en défilant ou en vue Script |
| Répliques jamais atteintes visibles | non (8 sur 19 dans la scène du forgeron) | encadrées au palier « situer », comptées dans PROBLÈMES |
| Clics pour corriger une réponse depuis le graphe | sélectionner, « éditer », trouver le champ, taper (≥ 3) | 1 clic dans le texte |
| Décompte affiché pour 19 répliques | « 67 NŒUDS » | « 19 RÉPLIQUES » |
| Suites à écrire visibles | non | compteur + TAB |

## 6. Sources

- Inventaire de l'interface et captures « avant » : session du 2026-11-19 (captures dans `docs/design/refonte-scene/captures/`).
- Recherche sur les éditeurs (articy:draft X, Arcweave, Yarn Spinner, tldraw, Heptabase, React Flow) et sur les
  outils d'écriture (iA Writer, Ulysses, Scrivener, Final Draft, Highland 2, Inky, inklewriter, Cursor, Copilot,
  Notion AI, Sudowrite, Linear, Raycast, Superhuman, NN/g, WCAG) : synthèse et URL dans
  [`_bmad-output/initiative-dialoguegenerator/research/ux-refonte-scene-2026-11-19.md`](../../_bmad-output/initiative-dialoguegenerator/research/ux-refonte-scene-2026-11-19.md).
- Cadrage antérieur : [`research/ux-edition-in-situ-articy-notion-2026-10-01.md`](../../_bmad-output/initiative-dialoguegenerator/research/ux-edition-in-situ-articy-notion-2026-10-01.md), Epics 18 et 19.
