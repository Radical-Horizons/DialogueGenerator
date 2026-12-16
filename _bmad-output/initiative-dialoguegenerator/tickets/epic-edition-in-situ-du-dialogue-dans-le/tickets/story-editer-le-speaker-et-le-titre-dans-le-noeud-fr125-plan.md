---
title: Story 18.7 — Écrire le locuteur et le titre dans la carte et le bloc, titre proposé par l'IA
type: feature
ticket: 7
created: '2026-12-10'
status: done
baseline_revision: 038b8eb342215312b5ddc3b1a5c28aa6a0aa56d4
route: dispatch
review_loop_iteration: 0
context:
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-18.md'
- '{project-root}/_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-18-6a-texte-des-reponses-dans-la-carte-et-le-bloc.md'
- '{project-root}/docs/design/refonte-scene/Carte.dc.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Dans la scène, le locuteur et le titre d'une réplique se corrigent encore dans le panneau, second écrivain de ces deux champs. Les répliques générées n'ont pas de `title` : au palier « situer », la carte ne dit pas de quoi elle parle.

**Approach:** Écrire les deux dans l'en-tête de la carte et du bloc de script, les verrouiller dans le panneau et l'onglet Éditer (A14), et faire écrire dans `title` le libellé court que l'IA renvoie déjà avec chaque réplique.

## Boundaries & Constraints

**Always:**
- Règles de 18.5a/18.5b : un clic sur le nom ou le titre = curseur au point cliqué, ÉCHAP sort, `data-store-undo`, « EN ÉCRITURE », palier « écrire » seulement, jamais en multi-sélection ; invité ou sans droit : lecture, aucune affordance. Champ d'une ligne : ENTRÉE sort, un collage perd ses retours à la ligne.
- L'en-tête de carte reste la zone qui se glisse : un clic sans déplacement écrit, un glisser parti du nom ou du titre déplace la carte. CTRL+CLIC dans le Script ouvre toujours le graphe.
- Locuteur : suggestions depuis la distribution de la fiche (PNJ puis PJ), rapprochées sans casse, accents ni apostrophes. Rien n'est présélectionné : ENTRÉE garde la valeur tapée, flèches ou clic prennent une suggestion. Affichage en capitales, donnée dans la casse saisie. Aucun avertissement GDD.
- Sans titre, la carte au palier « écrire » montre « Sans titre » grisé, cliquable, à qui peut écrire. Le Script garde ses replis ; ouvrir un champ n'écrit rien.
- Seul le champ touché change : `choices`, `nextNode`, `stableID` et métadonnées intacts. Une étape d'undo par champ.
- Verrou : `speaker` et `title` en lecture avec « Écrire dans la scène » dans `NodeEditorPanel`, `speaker` dans `UnityDialogueEditor` quand il a une scène ; aucun flush ne les écrit (scénarios A, B, C de 18.3).
- Génération (suite, issues de test, régénération, lot) : titre de 3 à 5 mots disant de quoi parle la réplique, écrit dans `title` seulement si l'IA l'a fourni ; jamais de repli (titre du dialogue, première phrase, étiquette d'issue). Une régénération remplace le titre avec la réplique.

**Never:** titrer d'office les répliques existantes ou manuelles ; appel LLM supplémentaire ; avertissement GDD (story 1.5) ; `DialogueNode` ; renommer un locuteur sur plusieurs répliques ; popovers (20.9).

## I/O & Edge-Case Matrix

| Scénario | État | Attendu |
|---|---|---|
| Clic sur le nom, saisie « grish tvok » | fiche avec « Grish T'vok » | suggestion proposée ; prise au clavier ou au clic, donnée « Grish T'vok » |
| Saisie « passante », ENTRÉE | hors fiche | donnée « passante », affichée PASSANTE |
| Glisser depuis le titre | palier « écrire » | la carte bouge, aucun champ |
| Titre vidé, ÉCHAP | carte | « Sans titre », rien d'autre ne change |
| Frappe dans la carte, panneau ouvert sur le même nœud, puis changement de nœud | A, B, C | panneau à jour, saisie conservée et sauvegardée |
| Issue « Échec critique » générée | l'IA renvoie « Refus du pacte » | `title` « Refus du pacte », `displayName` « Échec critique » |
| L'IA ne renvoie aucun libellé | `displayName` nul ou blanc | pas de clé `title` |

</frozen-after-approval>

## Code Map

Racine front : `frontend/src/`.

- `components/scene/InSituTextField.tsx`, `DialogueLineField.tsx`, `DialogueChoiceField.tsx` -- modèle (non contrôlé, curseur au clic, undo, erreurs) ; y ajouter le mode une ligne ou un champ frère, avec deux enveloppes locuteur et titre.
- `components/graph/nodes/TextCardNode.tsx:~784-860` -- en-tête, un seul `<span>` à scinder ; `useEditingFields`, `atMostOneCardSelected`. `nodrag` sur le champ ouvert seulement. `SituateBody` montre déjà `title`.
- `components/scene/script/ScriptBlock.tsx` -- `ScriptSpeakerHeader`, partagé avec `ScriptSlot.tsx` (reste en lecture). `utils/scriptPath.ts:105` `scriptNodeTitle` : un `displayName` affiché préremplit le champ, « Ouverture » et « Sans titre » sont des placeholders.
- `hooks/useSceneSheet.ts`, `utils/sceneDramatis.ts:190` `speakerKey` -- distribution et rapprochement. La fiche déduite suit les locuteurs du graphe : figer les suggestions à l'ouverture. `components/shared/FuzzyPickerInput.tsx` présélectionne la première ligne : ne pas reprendre ce comportement.
- `store/slices/nodeSlice.ts:508,772` -- `patchLineOnly` / `updateNode` : étendre la voie rapide à `title` et `speaker`, résultat égal à la reprojection.
- `utils/mergeNodeEditorForm.ts` -- `withStoreLine` (point unique du verrou), `textFingerprintFromNodeData`.
- `components/graph/NodeEditorPanel.tsx:~800-843`, `components/generation/UnityDialogueEditor.tsx:342,~955` -- champs à verrouiller ; `WriteInSceneLink`.
- `models/dialogue_structure/unity_dialogue_node.py:65` -- `displayName`, déjà demandé au LLM (« 2–6 mots »). `services/unity_dialogue_generation_service.py:450` `enrich_with_ids` -- point commun à toutes les générations, page Générer comprise. `generationSlice.ts` recopie déjà `title`.

## Tasks & Acceptance

**Execution:**
- [x] `nodeSlice.ts` (+ test) -- voie rapide titre et locuteur, champs voisins intacts, rafales d'undo séparées.
- [x] `components/scene/` (+ tests) -- champs d'une ligne, suggestions du locuteur (listbox accessible).
- [x] `TextCardNode.tsx`, `ScriptBlock.tsx` (+ tests) -- montage dans les en-têtes, invité, multi-sélection, paliers.
- [x] `mergeNodeEditorForm.ts`, `NodeEditorPanel.tsx`, `UnityDialogueEditor.tsx` (+ tests A, B, C) -- verrou ; les tests qui tapaient ces champs migrent, aucun n'est supprimé.
- [x] `unity_dialogue_node.py`, `unity_dialogue_generation_service.py` (+ pytest : suite, issue de test, lot, régénération, libellé absent) -- titre généré.
- [x] `e2e/` -- écrire locuteur et titre dans la carte et le bloc, recharger ; glisser depuis le titre ; migrer les specs et `helpers.ts` liés à `input[name="speaker"]` et `input[name="title"]`.
- [x] README § 8 et § 13, `CLAUDE.md`, règles `graph_editor.md` et `unity_dialogue_generation.md`, note de la story, `deferred-work.md` (entrées 18.7).

**Acceptance Criteria:**
- Given une scène rechargée après avoir changé le locuteur et le titre, then les deux sont conservés et `validate-schema` passe.
- Given une réplique générée avec un client simulé, when je passe au palier « situer », then son titre est au-dessus de la première phrase.

## Implementation Notes

- **Champs** : `InSituLineField` est un frère d'`InSituTextField` (ouverture, fermeture et « EN ÉCRITURE » partagés par `useInSituEditing`), avec deux enveloppes, `DialogueSpeakerField` et `DialogueTitleField`. Suggestions dans `utils/speakerSuggestions.ts` et `InSituSuggestionList` (portail), figées à l'ouverture. La fiche déduite suit les locuteurs du graphe : un nom remplacé partout n'est plus proposé à l'ouverture suivante.
- **Écart avec la Design Note sur le clic** : sous `NODE_DRAG_THRESHOLD_PX`, React Flow ne laisse pas toujours passer le clic. d3-drag avale le `click` dès un pixel de mouvement (vu en e2e). Le champ le rejoue si la souris est relâchée dessus sans que la carte soit `dragging` ; la sélection de la carte suit aussi.
- **Perte de texte corrigée** (préexistante, `persistenceSlice.ts`) : au retour du PUT, `performSave` remettait dans `document` la copie envoyée, même si l'auteur avait écrit entre-temps. « + Réponse » reconstruisait alors la carte depuis ce document en retard. `graph-authoring-journey.spec.ts` échouait ainsi environ une fois sur trois ; 10 passages sur 10 après correctif. Test : `graphStore.documents.test.ts`. Le même défaut sur `layout` est dans `deferred-work.md`.
- **Panneau** : plus aucun texte de réplique ne s'y écrit. Le flush avant undo du `<form>`, sans objet, est retiré. L'onglet Éditer n'a pas de champ de titre de nœud : seul le locuteur y est verrouillé.
- **Titre généré** : le libellé que l'IA renvoyait déjà (`displayName`) est demandé en 3 à 5 mots et recopié dans `title` par `enrich_with_ids`. Vu avec `DummyLLMClient` jusqu'au palier « situer » ; génération réelle non essayée.
- **e2e** : `graph-manual-node.spec.ts` et `graph-node-generation.spec.ts` lisent désormais `API_BASE`. Dans `perf-document-load.spec.ts`, la variante « historic » (non jugée) tape des chiffres dans l'influence d'une réponse, faute de champ de texte restant ; non rejouée.

## Spec Change Log

## Review Triage Log

| # | Source | Constat | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| 1 | Blind, Edge, Gap | `perf-document-load.spec.ts:843` : `typingWork` du témoin appelé sans `variant` | medium | patch | `typedIn` lit `variant.scene` sur `undefined` : la mesure de frappe en scène s'arrête en TypeError ; TS2554 confirmé. |
| 2 | Blind | `layout` encore écrasé par la copie envoyée au retour du PUT | medium | defer | Préexistant, déjà consigné par l'implémentation dans `deferred-work.md`. |
| 3 | Blind | Le formulaire du panneau ne se recale pas sur un undo de `influenceDelta` et champs voisins | medium | defer | Réel à la lecture : ni l'empreinte texte (titre, locuteur) ni celle des connexions ne couvrait ces champs avant 18.7. Préexistant. |
| 4 | Blind | Locuteur avec espace final : listé par le filtre, jamais trouvé | low | patch | `getUniqueSpeakers` coupe les espaces, `searchNodes` (`uiSlice.ts:246`) non : un `trim()` suffit. |
| 5 | Edge | Titre fait d'espaces, ou espaces de bord, conservés | low | rejeté | Les lectures traitent déjà un texte blanc comme vide ; l'ancien champ du panneau gardait aussi la saisie brute. Couper en sortant ajouterait une étape d'undo. |
| 6 | Blind | Dans le Script, un titre vidé laisse réapparaître `displayName` | low | rejeté | Exclu par l'intention figée : « Le Script garde ses replis ». |
| 7 | Blind | Carte « Sans titre » et Script avec `displayName` pour le même nœud | low | rejeté | Exclu par l'intention figée : « Sans titre » dans la carte, replis gardés dans le Script, aucun titrage des répliques existantes. |
| 8 | Blind | `displayName` périmé après correction du titre, lu par le backend | low | patch | `graph_validation_service.py:286` ne teste que la présence : faux là. `context_dropping_detector.py:228` nomme bien le nœud par l'ancien libellé. |
| 9 | Blind, Edge | Libellé de l'IA sur plusieurs lignes recopié tel quel dans `title` | low | patch | `strip()` garde les retours internes ; le champ d'une ligne collerait alors les mots. Réduire les blancs est une correction directe. |
| 10 | Blind | Longueur et étiquette d'issue non filtrées dans le titre de l'IA | maybe-false | rejeté | Aucune sortie réelle ne le montre ; un titre long se tronque à l'affichage. Se trancherait par une génération réelle, non essayée ; gravité basse. |
| 11 | Blind, Edge | Après un undo dans le champ ouvert, suggestions et surlignage périmés | medium | patch | L'effet de resynchronisation met `draft` à jour, ni `typed` ni `activeIndex` : ENTRÉE peut prendre un autre nom. |
| 12 | Blind | ESPACE n'ouvre pas la lecture `role="button"` | low | defer | Même convention que `InSituTextField.tsx:280` (18.5b) : à traiter pour tous les champs avec 18.9. |
| 13 | Blind | Locuteur en lecture de `UnityDialogueEditor` sans rôle, étiquette non reliée au champ | low | patch | `aria-labelledby` sur un `div` sans rôle ; la réponse voisine porte déjà `role="textbox"`. |
| 14 | Blind | Trois liens « Écrire dans la scène », sans cible de nœud | low | rejeté | Un lien par champ est demandé par l'intention figée ; l'absence de cible de nœud date de 18.5b. |
| 15 | Blind | `memo` sans effet sur les deux champs, abonnements en plus | maybe-false | rejeté | Aucun ralentissement montré ; seules les cartes visibles sont montées. Se trancherait par `test:perf:graph` ; gravité basse. |
| 16 | Blind | Étiquettes « Speaker » et pages de doc sur `input[name="speaker"]` | low | patch | Seul `docs/troubleshooting/e2e-adr008.md` donne un exemple devenu impossible. L'ADR cite le sélecteur comme contre-exemple ; les étiquettes sont préexistantes. |
| 17 | Edge | ENTRÉE maintenue : le champ se ferme et se rouvre en boucle | low | patch | `leave` rend le focus à la lecture, où la répétition d'ENTRÉE rouvre ; un test de `event.repeat` suffit. |
| 18 | Edge | En-tête sur deux lignes : il se replie entre l'appui et le relâchement, le clic est perdu | medium | patch | Le `blur` du `mousedown` remet `nowrap` avant le `mouseup` : le titre remonte, et tout le corps de la carte avec lui. Courant dès que nom et titre dépassent la place. |
| 19 | Gap | Repli `displayName` du bloc non vérifié là où il est branché | medium | patch | Mutation du relecteur : 396 tests verts sans `fallbackText`. |
| 20 | Gap | Écriture du locuteur sans scène (`UnityDialogueEditor`) plus vérifiée | medium | patch | Mutation du relecteur : 330 tests verts avec un `onChange` vide. |
| 21 | Gap | Effacement de l'erreur de champ (locuteur, titre) non vérifié | medium | patch | Mutation du relecteur : 481 tests verts avec l'effacement limité à `line`. |

## Design Notes

- Lecture du nom et du titre : pas de `nodrag` (React Flow laisse passer le clic sous `NODE_DRAG_THRESHOLD_PX`, un glisser n'émet pas de clic à traiter) ; la garde multi-sélection se lit au clic.
- `speakerKey` garde les apostrophes : les retirer pour rapprocher « grish tvok » de « Grish T'vok ».
- Liste de suggestions en portail (la carte vit dans un canvas mis à l'échelle), sans voler le focus du champ.
- Environnement : worktree partagé avec un `.env` qui porte une vraie clé. Tout serveur lancé reçoit `OPENAI_API_KEY` vide ; ports dédiés (3013 / 4253) ; Playwright headless seulement, jamais `preview_start` ; ne tuer aucun processus étranger ; ni commit, ni push, ni `git stash`. Tests au premier plan.

## Verification

**Commands:**
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npx playwright test e2e/scene-graph.spec.ts e2e/scene-script.spec.ts` et les specs migrées, `OPENAI_API_KEY` vide -- expected: vert

**Manual checks (if no CLI):**
- Captures headless : carte et bloc en écriture, suggestions, palier « situer » avec titre. Génération réelle non essayée (aucun appel facturé).

## Critères de l'épic (epics v6, epic-18.md)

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
