---
title: 'Comprendre sur place un réglage, un refus ou une erreur'
type: feature
ticket: 3
created: '2026-12-27'
status: in-review
baseline_revision: '31d551d828fa8cbbc92970190c30ddcb8aba8ccf'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Comprendre.dc.html
  - _bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-inventaire.md
  - .claude/rules/ui_refonte_scene.md
  - .claude/rules/scene_play.md
  - .claude/rules/mechanics_catalog.md
  - .claude/rules/frontend.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R3

**Problem:** Des réglages, des actions inactives et des erreurs s'affichent sans explication, ou avec une explication fausse. L'infobulle existante ne répond qu'à la souris.

**Approach:** Une définition dépliée sous le champ (« ? »), une raison sur chaque action inactive, une cause et un geste sur chaque erreur (board `Comprendre`). L'inventaire sourcé fixe, ligne par ligne, ce qui change et pourquoi le reste ne change pas.

## Boundaries & Constraints

**Always:**
- Aucune explication ne s'ouvre seule, ne prend le focus ni ne bloque un geste.
- Une définition n'existe qu'à un endroit : le panneau et l'aide ne se contredisent pas.
- Une seule façon d'afficher une aide de champ, une seule de dire la raison d'une action inactive, une seule de proposer « Réessayer ».
- « ? » : ouvert au clic, à ENTRÉE ou au doigt, jamais au survol. ÉCHAP ferme l'aide seule et le focus reste sur « ? ». Cible de 24 px, 44 px au doigt.
- Le lien d'une explication ouvre l'aide dans un nouvel onglet : la scène, le popover et la saisie restent en place.
- Invité : définition affichée, sans lien.
- Un message d'erreur dit la cause vraie, sans trace, chemin, clé ni identifiant.
- Une phrase d'aide n'est gardée que vérifiée dans le code.
- Respect et Influence ont le sens du GDD (décision de l'auteur, 2026-12-27) : deux jauges entre l'Éthérée et le PJ possédé. Guide, vue Jouer et board `Jouer` suivent.
- Vue Jouer : une seule paire de jauges par scène. PJ possédé = le PJ de la fiche s'il est Uresaïr, Vethraak ou Eonundé ; sinon le premier d'entre eux parmi les PNJ de la fiche. Tous les deltas joués s'y cumulent, quel que soit le PNJ qui parle.
- Réglages sans effet sur les générations de scène : le dire dans les Réglages et corriger les guides qui affirment le contraire ; le rebranchement va dans une story à part.
- Un code d'erreur, jamais un texte, décide d'un comportement.
- Ancres publiées conservées ; tous les guides tiennent dans `UI_HELP_GUIDE_TOKENS`.

**Never:** Astuce après inactivité, confirmation avant de générer, suivi des gestes. Scène d'exemple (11.4). Forçage par l'influence dans Jouer. Aucune touche nouvelle. Rebranchement des quatre réglages sur les générations. Changement du format Unity. `CLAUDE.md` et `.claude/rules/` non modifiés.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R3 | Terme | « ? » activé à la souris, à ENTRÉE, au doigt | Même définition sous le champ, lien vers la section | — |
| R3 | Fermeture | ÉCHAP, aide ouverte dans un popover ou un tiroir | Aide fermée, popover ou tiroir ouvert ; second ÉCHAP : il se ferme | — |
| R3 | Lien | Saisie hors catalogue ou test incomplet en cours | Section affichée dans un nouvel onglet, saisie intacte | — |
| R3 | Action inactive | Survol, focus, clic ou toucher | Raison affichée, rien ne s'exécute, le menu reste ouvert | — |
| R3 | Bouton à icône | Survol ou focus clavier, bouton actif ou à sa borne | Nom affiché ; une seule bulle, sans doublon du navigateur | — |
| R3 | Aperçu | Panne réseau, délai, refus du serveur | « Aperçu indisponible : {cause}. » et « Réessayer » | Réessai réussi : aperçu affiché |
| R3 | Aperçu sans réplique | Scène vide | Phrase propre, sans « Réessayer » | — |
| R3 | Estimation d'un lot | Panne | Cause et « Réessayer » | Réessai réussi : estimation affichée |
| R3 | Export refusé | Erreur liée à une réplique, depuis Santé ou Actions, en Script, Graphe ou Jouer | Phrase en français et « aller à » | Erreur sans réplique : phrase seule |
| R3 | Export impossible | Dossier des scènes inaccessible | Message sans chemin, « Réessayer », administrateur nommé | — |
| R3 | Flag posé | Flag du catalogue refusé par le format Unity | Refus affiché avec le geste ; le pied ne dit pas « ENREGISTRÉ » | — |
| R3 | Flag posé, geste proposé | Même flag, en minuscules, posé par un effet de réponse | Écrit, enregistré, export validé par le schéma | — |
| R3 | Jouer, plusieurs PNJ | Réponses à deltas jouées face à deux PNJ | Un seul cumul ; base réglée gardée au changement de PNJ, à « Rejouer », RETOUR ARRIÈRE et J | — |
| R3 | Jouer, PJ Éthérée ou absent | Un PJ possédé parmi les PNJ de la fiche | Jauges de ce PJ possédé | — |
| R3 | Jouer, aucun PJ possédé | La scène porte un delta | « Aucun PJ possédé dans cette scène : respect et influence non suivis. » ; aucune jauge | Sans delta : rien d'affiché |

</frozen-after-approval>

## Textes : avant → après

Les autres textes sont dans l'inventaire, avec leur fichier et leur ligne.

| Où | Avant | Après |
|---|---|---|
| Budget | — | Taille maximale des fiches envoyées, pour cette scène. AUTO : 40 000 tokens. Au-delà, fiches longues coupées, puis retirées. |
| Raisonnement | — | Réflexion du modèle avant d'écrire. Plus élevé : plus lent et plus cher. Défaut du modèle : moyen. Vaut pour toutes les scènes. |
| Optimiser | — | Propose de passer des fiches liées de COMPLET à EXTRAIT pour approcher du budget. Calcul sans IA (gratuit) ; rien ne change avant « Accepter ». |
| COMPLET, EXTRAIT… | — | Partie de la fiche envoyée. COMPLET : fiche entière ; EXTRAIT : champs longs coupés ; SECTIONS ou PASSAGES : choix de la recherche. |
| Condition d'entrée | — | Flag ou réputation exigé pour afficher la réplique en jeu. Vide : toujours atteignable. Vue Jouer : condition signalée, réplique jouée quand même. |
| Flag posé | — | Flag mis à vrai quand la réplique est jouée. Pour un compteur ou un flag à états, utiliser un effet de réponse. |
| Flag posé, format refusé | (rien, pied « ENREGISTRÉ ») | « {flag} » est au catalogue, mais Unity n'accepte ici que des majuscules, des chiffres et _. Le poser par un effet de réponse. |
| Flag bool / Bool catalogue | (3 noms) | **Flag vrai/faux** : Un événement a eu lieu ou non. Jamais posé : condition non remplie. |
| Flag compteur | (3 noms) | **Flag compteur** : Nombre qui augmente ou diminue, entre le minimum et le maximum du catalogue. |
| Flag enum | (3 noms) | **Flag à états** : Un état parmi une liste fixe (exemple : une étape de quête). |
| Réputation | — | Perception du PJ par la communauté. Admiration : affection ou hostilité ; Prestige : considération ou discrédit ; Crainte : peur ou mépris. 1-3 mineur, 4-9 majeur, 10 et plus critique. |
| Respect | — | Confiance du PJ possédé envers l'Éthérée, modifiée quand la réponse est choisie. ±1 : petit écart ; ±2 à ±3 : marquant ; ±5 : rare. |
| Influence | — | Emprise de l'Éthérée sur le PJ possédé, modifiée quand la réponse est choisie. Même échelle que Respect. Forçage d'une réponse non simulé dans la vue Jouer. |
| Jouer, titre des jauges | GRISH T'VOK — ENVERS URESAÏR | URESAÏR — ENVERS L'ÉTHÉRÉE |
| Trait requis | — | Réponse verrouillée si le trait du PJ est inférieur au minimum. Échelle : −100 à 100 ; ±10 léger, ±20 marqué, ±30 identitaire, ±40 exceptionnel. |
| Test | — | Score = caractéristique + compétence, sans dé. Réussite si le score atteint la difficulté ; critique à 5 points d'écart. |
| Difficulté | — | 3-4 facile, 5-6 modérée, 7-8 difficile, 9-10 très difficile, 11 et plus extrême. |
| Condition (réponse) | — | Flag ou réputation exigé pour choisir la réponse. Vide : toujours disponible. |
| BUDGET LLM | — | Dépense IA du mois, remise à zéro chaque mois. Génération refusée si la dépense et le coût estimé atteignent le quota. |
| ORGANISATION DU PROMPT | — | Ordre des champs dans « Prévisualiser le contexte » et dans le calcul d'Optimiser. Les générations de scène utilisent toujours Narratif. |
| CONTEXTE (Réglages › Notion et GDD) | Champs des fiches envoyés au modèle… | Champs des fiches lus par « Prévisualiser le contexte » et Optimiser. Sans effet sur les générations de scène. |
| MÉTADONNÉES | Champs des fiches envoyés au modèle… | Métadonnées des fiches lues par « Prévisualiser le contexte » et Optimiser. Sans effet sur les générations de scène. |
| VOCABULAIRE & GUIDES | — | Lus par le calcul d'Optimiser. Générations de scène : guides toujours envoyés, vocabulaire jamais. |
| PROMPTS | — | Emplacement des fichiers de prompt sur le serveur. Cliquer sur un chemin pour le copier. |
| USAGE IA | — | Appels au modèle de toute l'équipe : durée, échecs et coût, par période, modèle et compte. |
| LOGS DE GÉNÉRATION | — | Prompts envoyés, réponses reçues et coûts d'un dialogue. |
| Actions : Générer nœud | — | Sélectionner d'abord une réplique. |
| Actions : Export Unity, Prévisualiser | — | La scène est vide : écrire une première réplique. |
| Actions : Exporter en image | — | Le graphe n'est pas encore affiché. |
| Actions : Nouveau nœud (téléphone) | — | Le graphe se lit seulement sur téléphone. Écrire depuis le Script. |
| Actions : Règles de contexte (téléphone) | — | Indisponible sur téléphone. |
| Actions : autres entrées ; bouton du menu | — | Aucune scène chargée. ; La scène se charge. |
| Aperçu en échec | APERÇU INDISPONIBLE | Aperçu indisponible : {cause}. [Réessayer] |
| Aperçu, scène vide | APERÇU INDISPONIBLE | Aucune réplique : écrire ou générer la première pour voir le contexte envoyé. |
| Export, dossier inaccessible | Le chemin Unity n'est pas disponible (unity_dialogues_path). Vérifiez la configuration du projet. | Export impossible : le serveur n'accède plus au dossier des scènes. Si l'erreur revient, prévenir l'administrateur. [Réessayer] |
| Export, réponse sans texte | Erreur schéma Unity : champ '0' — 'text' is a required property | Une réponse n'a pas de texte : l'écrire ou la supprimer. [aller à] |
| Supprimer une scène | Cette action est irréversible. | Récupérable dans Réglages › Sauvegardes si une sauvegarde la contient (chaque nuit à 4 h). Ce qui a été écrit depuis sera perdu. |
| Serveur injoignable | Vérifiez que le backend est démarré et accessible. | Serveur injoignable. Vérifier la connexion, puis réessayer. |
| Erreur interne | Une erreur interne s'est produite | Le serveur a rencontré une erreur. Réessayer ; si elle revient, prévenir l'administrateur. |

## Code Map

Chemins et lignes : inventaire. Points d'appui (`frontend/src/`) :
- `components/scene/mechanics/{AnchoredMechanicsPopover,LineMechanicsPopover,ChoiceMechanicsPopover}.tsx` -- ÉCHAP écouté en capture ; largeur 340 → 380 px pour loger « ? ».
- `components/scene/shell/{SceneContextDrawer,SceneContextTools}.tsx`, `hooks/useScenePromptPreview.ts`, `hooks/useModalDrawer.ts` -- l'erreur de l'aperçu est jetée dans le hook.
- `components/shared/Tooltip.tsx` -- à retirer, avec ses six usages.
- `components/scene/discussion/WhyButton.tsx` -- modèle de la raison d'une action inactive.
- `components/graph/{GraphMenuItems,GraphActionsDropdown,useGraphToolbarMenuItems}.tsx`, `utils/menuKeyboard.ts` -- menu sans clavier aujourd'hui.
- `components/scene/versions/SceneVersionsDrawer.tsx` `RetryLine` -- modèle de « Réessayer ».
- `types/errors.ts` `getErrorMessage` -- une soixantaine d'appelants. Trois endroits lisent le **texte** d'une erreur : `useBatchGenerateFromNodes`, `useDialogueLoader`, `graphApiErrors`.
- `store/utils/revealSceneNode.ts`, `health/HealthErrors.tsx` -- « aller à ».
- `utils/playthroughReplay.ts` (`relations` par locuteur, un delta sans locuteur est ignoré), `store/playStore.ts` (`relationBase` par locuteur, session seule, rien à migrer), `components/scene/play/{usePlayRail.ts,PlayRail.tsx,usePlaySession.ts}`, `utils/sceneDramatis.ts` (`PLAYABLE_CHARACTERS`).
- « Flag posé » : `useCatalogField` met en majuscules, `resolveFlag` rend l'id du catalogue (`Flag_x`), `normalizeNodeMechanicValue` le refuse (`null`), `updateNodeMechanics` rend `false` et rien ne s'affiche. Le schéma borne `consequences.flag` à `^[A-Z][A-Z0-9_]*$` et laisse `flagId` libre dans conditions et effets ; Santé exige en plus qu'un flag d'effet soit dans `dialogueFlags` (`services/dialogue_flag_reference_validation.py`).
- Serveur : `api/routers/graph_cost.py` (avale la cause), `services/unity_persisted_document_io.py`, `services/unity_schema_error_formatter.py`, `api/main.py`, `core/errors.py`.

## Tasks & Acceptance

**Execution:**
- [x] `utils/helpTerms.ts` + test -- toutes les définitions, avec guide et ancre. Le test échoue si l'ancre n'existe pas, si le titre du lien diffère de celui de la section, ou si la section ne contient pas la définition mot pour mot.
- [x] `components/help/FieldHelp.tsx` + test -- « ? » et définition dépliée ; posé dans les mécaniques, les éditeurs de conditions et d'effets, le tiroir Contexte et le Lot ; remplace `Tooltip`, `InfoIcon` et le « ? » de `ConditionEditor`.
- [x] `components/shared/InactiveAction.tsx` + test -- raison au survol, au focus et au clic ; menus « Actions ▾ » et « Qualités ▾ » (flèches, Début, Fin, ÉCHAP), `WhyButton`, lignes « DIRE » de l'inventaire.
- [x] `components/scene/shell/IconNames.tsx` + test d'inventaire -- nom des 45 boutons sans texte ; `title` redondants retirés ; boutons à leur borne en `aria-disabled`.
- [x] `components/settings/SettingsModelsSection.tsx`, `SettingsNotionSection.tsx` -- une phrase par bloc, vraie pour les scènes.
- [x] `components/shared/RetryNotice.tsx`, aperçu, estimation, `graph_cost.py` + tests -- cause et « Réessayer ».
- [x] `types/errors.ts`, messages serveur + tests -- phrases de l'inventaire, liste 3. D'abord, les trois lectures par texte passent au code d'erreur, chacune avec son test. Un test refuse chemin, clé ou identifiant dans les messages visibles.
- [x] Export : code `SCENES_FOLDER_UNAVAILABLE`, phrases du schéma, liste commune à Santé, Actions et Accueil + tests -- une panne n'est plus comptée comme une erreur de schéma.
- [x] `LineMechanicsPopover.tsx`, `nodeMechanicsSlice` + test de régression écrit d'abord, vu en échec puis vert -- flag refusé en silence.
- [x] Test du geste proposé -- un flag en minuscules posé par un effet de réponse dans l'éditeur s'écrit, et le document passe `validate_unity_export_document`. S'il faut aussi le déclarer pour que Santé l'accepte, la phrase le dit.
- [x] Vue Jouer : `playthroughReplay.ts`, `playStore.ts`, `usePlayRail.ts`, `PlayRail.tsx`, board `Jouer.dc.html`, `docs/guides/auteur/{jouer,mecaniques}.md` + tests -- une paire de jauges pour le PJ possédé.
- [x] `utils/dialogueDeletion.ts` + test -- texte vrai.
- [x] `docs/guides/auteur/` -- sections « Types de flag », « Réputation », « Optimiser le contexte » ; échelles ; EXTRAIT ; étape 1 d'« Export Unity » ; ancres ajoutées à `tests/fixtures/help_published_anchors.json`.
- [x] `e2e/scene-understand.spec.ts` -- vérification du ticket au clavier, à la souris et au doigt ; export refusé depuis Santé puis depuis Actions ; pannes et reprise ; captures.
- [x] `deferred-work.md` -- trois entrées closes, dont `test_unknown_archive_is_not_found`, déjà réglé par `tests/conftest.py` ; texte de règle proposé pour `.claude/rules/ui_charter.md`. Trois entrées neuves : le rebranchement des quatre réglages (preuves ci-dessous) ; 976 flags du catalogue sur 984 refusés par le schéma dans `consequences.flag` ; Optimiser, dont le calcul compte PNJ et lieu alors qu'« Accepter » n'applique que les fiches liées.

**Acceptance Criteria:**
- R3: WHEN une définition change dans l'app sans changer dans le guide, the system shall le dire par un test en échec.
- R3: WHEN un bouton sans texte est ajouté sans nom dans la scène, the system shall le dire par un test en échec.
- R3: WHEN une entrée d'« Actions ▾ » est inactive sans raison, the system shall le dire par un test en échec.
- R3: WHILE un popover ou un tiroir est ouvert à 375 px, the system shall tenir sans défilement horizontal, aide dépliée comprise.
- R3: WHEN l'app démarre, the system shall rester sous 360 Ko (`check:bundle`).

## Implementation Notes

- **Flag refusé.** Santé exige qu'un flag d'effet soit déclaré : la phrase finit par « et l'ajouter dans « Flags du dialogue » », libellé réel du menu. Messages du serveur et guide alignés sur ce libellé.
- **`FloatingNote`** porte la raison d'une action inactive et le nom d'un bouton. `useFieldHelp` a son fichier (règle ESLint `react-refresh`).
- **Nom d'un bouton** : `aria-label`, plus sa touche (`aria-keyshortcuts`) si le libellé ne la dit pas. « ? » du graphe : sa liste de raccourcis s'ouvre aussi au focus clavier, sans seconde bulle (`data-own-bubble`).
- **Inventaire des boutons sans texte** étendu à `shared/`, `unityDialogues/` et `help/` ; trois boutons corrigés hors des 45 (Aide du rail, icônes de collection, × de Vocabulaire & Guides).
- **`context-rules`** : ● ○ disent « Désactiver » ou « Activer », au lieu de « Activer/Désactiver ».
- **Réponse sans texte** : l'éditeur remet un texte vide à l'ouverture. La phrase « Une réponse n'a pas de texte » vient donc surtout d'un export par lot ; l'e2e refuse l'export par neuf réponses.
- **Vérification en panne** (cycles, lore) : dite par un message, l'ancien résultat ne passe plus pour le nouveau.
- **Hors plan, corrigé en route** : coût d'un essai A/B lu au jour local alors que le journal d'usage est rangé par jour UTC (0 € entre minuit et 1 h ou 2 h, test rouge à cette heure) ; arrêt d'un arbre nommé par le titre de la réplique, plus par son identifiant.

## Plan Change Log

- 2026-12-27 — Approuvé par l'auteur : sens du GDD pour Respect et Influence, réglages sans effet dits et non rebranchés. Questions ouvertes closes, vue Jouer et test du geste « effet de réponse » ajoutés.

## Review Triage Log

| Relecteur | Constat | Verdict | Suite | Preuve |
|---|---|---|---|---|
| Serveur | `flag_catalog_service` / `documents.py` : catalogue de flags illisible, le brouillon part en erreur et la saisie est perdue | high | patch | `FlagCatalogUnreadableError` ; brouillon gardé (200), export refusé (422) ; test. |
| Serveur | `template_ab_testing_service` : bornes et avis dits en anglais ou par clé | medium | patch | Phrases en français, bornes nommées. |
| Serveur | `gdd_notion_sync_errors` : un refus de Notion dit comme une panne | medium | patch | `notion_failure_cause` partagé par la synchro et le test de connexion ; test. |
| Serveur | Jeton Notion absent : le message ne dit pas où le mettre | low | patch | Renvoie à Réglages › Notion et GDD. |
| Serveur | `graph_node_orchestrator` : réponse disparue dite par son index | medium | patch | « Cette réponse n'existe plus dans la réplique : rien à générer. » ; test. |
| Serveur | Contrat d'API : `document_id` et `node_id` des erreurs structurées non écrits | low | patch | `api-contracts-api.md`. |
| Serveur | Message de réparation d'identifiant décidé sur le texte | medium | patch | Décision sur le code. |
| Moi | `graph_validation_service` : les constats de liens montrent des identifiants de nœuds | medium | patch | Répliques nommées par leur titre. Le test en lot ne lisait pas la scène posée (service non surchargé) : corrigé, il voit maintenant les vrais constats. |
| Scène | « Réessayer » de la liste démonte la scène ouverte | high | patch | Échec tenu pendant le réessai ; test dans `SceneShell.test.tsx`. |
| Scène | « Réessayer » disparaît et perd le focus au réessai (une vingtaine d'écrans) | medium | patch | `useQueryFailure` / `useHeldFailure` ; test. |
| Scène | Collections pas encore lues dites « illisibles » | low | patch | `collectionsSettled` ; test. |
| Scène | Recherche de fiches : bouton `disabled`, sans raison après un échec | medium | patch | `InactiveAction` ; test. |
| Scène | Cycle « non marqué » alors que l'écran le marque (stockage plein) | medium | patch | L'état ne change plus ; test. |
| Scène | Verdict d'export d'une scène affiché sur la suivante | medium | patch | Panneau fermé au changement de scène, verdict tardif ignoré ; test. |
| Reste | Export en lot : une panne compte chaque scène en erreur | medium | patch | `stopsExportBatch` ; test. |
| Reste | Export en lot : « Réessayer » oublie les scènes déjà exportées | high | patch | Gardées au bilan et au téléchargement ; test. |
| Reste | Détection des champs : l'échec d'un type efface celui d'un autre | medium | patch | `fieldErrors` par type ; tests. |
| Reste | Règles de contexte : liste illisible dite « Aucune règle définie » | medium | patch | `loadError` à part ; test. |
| Reste | « Aller à » absent de l'aperçu ouvert depuis le journal d'export | low | patch | `onOpenDialogue` transmis ; test. |
| Reste | Image du graphe : consigne d'ouvrir le Graphe alors qu'on y est | low | patch | « Image non exportée. Réessayer. » |
| Reste | « Mode d'organisation » : définition hors de la source commune | low | patch | `HELP_TERMS.promptOrganizationMode`, mot pour mot dans le guide. |
| Reste | `IconNames.inventory` : un attribut étalé exempte un bouton sans nom | medium | patch | Exemption retirée, dossier `generation` ajouté, cas de contrôle. |
| Reste | Test e2e de l'invité : ne vérifie que l'Accueil | medium | patch | Scène ouverte à l'invité, export et mécaniques absents, aucun lien vers l'aide. |
| Reste | `deferred-work.md` : « influence par locuteur » périmé | low | patch | Entrée corrigée. |
| Reste | `.claude/rules/scene_play.md` décrit encore des jauges par locuteur | low | defer | Fichier d'instructions : texte proposé dans `deferred-work.md`. |
| Validation | Coque redessinée à chaque relecture de la liste, apportée par la tenue de l'échec | medium | patch | `isFetching` lu en échec seulement ; vu par `SceneShell.renders.test.tsx`. |

## Design Notes

- **Nouvel onglet.** Dans le même onglet, la scène se démonte. Seraient perdus :

| En cours | Même onglet | Nouvel onglet (retenu) |
|---|---|---|
| Valeur valide, budget, modèle, raisonnement | gardée | gardée |
| Saisie hors catalogue, test incomplet | perdue | gardée |
| Proposition d'Optimiser, recherche de fiche | perdue | gardée |
| Popover ou tiroir ouvert | fermé | ouvert |
| Emplacement à écrire | gardé | gardé |

  `HelpLink` reste le seul chemin : il reçoit l'ouverture en nouvel onglet et l'annonce au lecteur d'écran.
- **Définition dépliée, pas de bulle.** Une bulle en portail ferme le popover (clic au-dehors) et se coupe dans un tiroir qui défile.
- **Ordre de TAB.** « ? » est un arrêt de plus dans les popovers et les tiroirs. La chaîne de champs des cartes et du Script (`fieldChain.ts`) ne change pas.
- **Réglages.** Phrase toujours visible : « ? » n'apporterait qu'un clic.
- **Optimiser** ne promet pas le budget : « Accepter » n'applique que les fiches liées, alors que le calcul compte aussi PNJ et lieu. Écart à noter dans le travail reporté.
- **Raisons déjà visibles** (budget atteint, OPTIMISER sous une recherche, vue Jouer) : inchangées.

- **Rebranchement, état constaté.** Le front n'envoie les quatre réglages qu'à Optimiser (`sceneOptimizeRequest.ts:37-42`), et champs et organisation à la prévisualisation (`contextConfigStore.ts:203-204`). Le serveur sait déjà lire vocabulaire, guides et organisation pour une ouverture (`services/opening_request.py:32-41`, `services/graph_prompt_context.py:249,277-278`) ; `POST …/expand-tree` lit guides et organisation, pas le vocabulaire (`api/schemas/graph.py:550-557`, `api/routers/graph_expansion.py:317-318`), et aucun écran ne l'appelle. Pour une suite, l'organisation est en dur (`graph_prompt_context.py:184`). Aucune route de génération ne reçoit les champs choisis.
- **PJ possédé.** Une scène à deux PJ possédés n'a qu'une paire de jauges, celle du premier : limite acceptée, le document ne dit pas à qui va un delta.

## Verification

**Commands:**
- `npm run test:premerge` -- expected: vert
- `npm --prefix frontend run typecheck` -- expected: zéro erreur
- `npm run test:e2e:scene` -- expected: `scene-understand.spec.ts` et `scene-help.spec.ts` verts (modèle factice, clés vidées)
- `npm run check:bundle` après build -- expected: moins de 360 Ko

**Contraintes du poste :**
- Aucun appel LLM facturé : tout serveur démarre avec `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées. Ne jamais lire `.env`.
- Navigateur : Playwright headless seulement, aucune fenêtre visible. Arrêter ses propres serveurs, et eux seuls.
- Jamais deux suites pytest complètes en même temps ; tests ciblés d'abord.
- Dépôt public : ni vraie scène, ni vrai prompt, ni compte réel dans tests, guides et captures.
- Aucun commit, aucun `git stash`. Captures dans `tmp/`.
