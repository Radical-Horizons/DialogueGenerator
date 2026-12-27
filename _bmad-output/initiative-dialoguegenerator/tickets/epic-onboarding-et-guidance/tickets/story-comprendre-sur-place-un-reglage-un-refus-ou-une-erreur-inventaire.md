# Story 11.3 — inventaire sourcé

Relevé du 2026-12-27 sur `31d551d82`, par lecture du code. Trois listes : **1.** réglages et termes, **2.** actions inactives
et boutons sans texte, **3.** messages d'erreur. Chaque ligne dit ce qui change, ou pourquoi rien ne change. Les textes proposés
sont les textes « après » ; ceux du plan l'emportent en cas d'écart. `FE/` = `frontend/src/`, `C/` = `frontend/src/components/`.

Corrections apportées après relecture :

- 3 § 4 : le texte de suppression retenu est celui du plan (une seule phrase, vraie même pour une scène jamais sauvegardée).
- `test_unknown_archive_is_not_found` : déjà réglé par `tests/conftest.py`, qui retire la route `static`. Rien à coder, l'entrée du travail reporté se clôt.
- 1 § 0 C (« Flag posé ») : confirmé en suivant l'écriture jusqu'au store ; le test de régression passe avant le correctif.

## 1. Réglages et termes

Méthode : lecture du code ; aucun serveur, navigateur ni test lancé. Seul calcul exécuté : le comptage du catalogue de flags.
Chemins : `FE/` = `frontend/src/`, `C/` = `frontend/src/components/`. Section d'aide = `guide#ancre` (guides `docs/guides/auteur/`).
Verdicts : **AIDE** = aide nécessaire, définition proposée ; **CORRIGER** = le libellé ou le code est en cause, une aide ne suffit pas ; **rien** = le libellé suffit ou l'explication existe.

### 0. À trancher avant d'écrire les définitions

| # | Fait | Preuve | Conséquence |
|---|---|---|---|
| A | **Respect et Influence : le GDD contredit le guide et la vue Jouer.** GDD (statut Validé) : deux jauges entre l'Éthérée et le PJ possédé (Uresaïr, Vethraak, Eonundé), « Ne pas appliquer aux PNJ secondaires ». Guide et vue Jouer : relation du PNJ qui parle avec le PJ. | `data/GDD_categories/systemes_de_jeu/Influence_Respect_PJ_possedes_*.json` ; `services/game_systems_social_diagnostics.py:16` ; `docs/guides/auteur/mecaniques.md:29-32` ; `FE/utils/playthroughReplay.ts:493-498` ; `C/scene/play/usePlayRail.ts:109-127` | Choix de sens produit. Deux définitions proposées en section 1. |
| B | **Quatre blocs de Réglages n'atteignent pas la génération des scènes** : CONTEXTE, MÉTADONNÉES, VOCABULAIRE & GUIDES, ORGANISATION DU PROMPT. Leurs valeurs ne partent que vers « Optimiser » (toutes) et « Prévisualiser le contexte » (champs et organisation). | Envois : `C/scene/shell/sceneOptimizeRequest.ts:37-42`, `FE/store/contextConfigStore.ts:203-204`, et rien d'autre. Absents de `FE/store/utils/generateNodeRequest.ts` et `FE/store/writeSlot/openingRequest.ts:27-37`. Serveur : `organization_mode="narrative"` en dur (`services/graph_prompt_context.py:184`) ou par défaut (`:249`), aucun `field_configs`, guides inclus par défaut (`core/prompt/prompt_engine.py:56`), vocabulaire omis sans config (`services/prompt_builder.py:494`). Aucune lecture de ces préférences trouvée dans `api/`, `services/`, `core/`. | Les hints actuels (« Champs des fiches envoyés au modèle… ») et `reglages-et-profils#notion-et-gdd` sont faux pour une scène. Brancher ces réglages, ou le dire ; ne pas écrire une aide qui répète l'erreur. |
| C | **« Flag posé » : un flag du catalogue en casse mixte n'est pas écrit, et le pied affiche « ENREGISTRÉ AU FIL DE LA SAISIE ».** La saisie passe en majuscules, le catalogue rend `Flag_x_y`, l'écriture exige `^[A-Z][A-Z0-9_]*$` et refuse sans message ; à la sortie du champ, le texte disparaît. | `C/scene/mechanics/LineMechanicsPopover.tsx:75-86,107-122` → `FE/utils/mechanicsCatalog.ts:119` → `FE/utils/graphMechanicPatches.ts:120` (`null`) → `FE/store/slices/nodeMechanicsSlice.ts:60` (`return false`) ; `FE/hooks/useCatalogField.ts` `settle`. Catalogue compté : 984 flags, 8 en majuscules. | Bug établi par lecture, **non reproduit à l'écran**. Le reproduire, puis le corriger ou afficher le refus ; sinon l'aide de « Flag posé » décrit un champ qui échoue pour 976 flags sur 984. |
| D | **« Optimiser » peut annoncer un budget tenu qui ne l'est pas.** Le serveur réduit aussi les PNJ et le lieu ; « Accepter » n'applique que les fiches liées. | `services/context_selection_optimizer.py:46-60` ; PNJ et lieu en `*_full` : `FE/utils/sceneSheet.ts:575-588` ; `applySelectionsToSheet`, `FE/utils/sceneSheet.ts:721-741` | La définition d'Optimiser ne promet pas de tenir le budget. |

### 1. Mécaniques d'une réponse — `C/scene/mechanics/ChoiceMechanicsPopover.tsx`

| Libellé | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| Respect | l.216-225 | rien (`aria-label`) | Entier ajouté quand la réponse est choisie ; aucune borne, 0 = absent (`graphMechanicPatches.ts:17-24` ; schéma `dialogue-format.schema.json:336-337`). Conservé à l'export (`services/unity_export_normalizer.py:38`). Vue Jouer : cumul affiché, barre bornée à ±5 (`C/scene/play/PlayRail.tsx:77-78`), rien verrouillé ni déclenché. GDD : ±1 petit, ±2 à ±3 marquant, ±5 rare, ±10 à éviter ; seuils d'aide spontanée ; ne verrouille aucun choix. | `mecaniques#trait-requis-respect-et-influence` : ni échelle ni effet ; contredit le GDD (point A) | **AIDE**. Selon le GDD : « Confiance du PJ possédé envers l'Éthérée, ajoutée quand la réponse est choisie. ±1 : petit écart ; ±2 à ±3 : marquant ; ±5 : rare. » Selon l'app actuelle : remplacer la première phrase par « Respect du PNJ qui parle envers le PJ… ». |
| Influence | l.226-235 | rien (`aria-label`) | Mêmes écriture, export et cumul. GDD : pression, permet de forcer un choix verrouillé par un trait (influence requise = écart entre valeur requise et valeur du PJ). L'app ne simule pas ce forçage. | idem | **AIDE**. Selon le GDD : « Emprise de l'Éthérée sur le PJ possédé ; permet de forcer une réponse verrouillée par un trait. ±1 : petit écart ; ±2 à ±3 : marquant ; ±5 : rare. Forçage non simulé dans la vue Jouer. » |
| Trait requis | l.200-215 | rien | Réponse verrouillée si la valeur du PJ est sous le minimum ; trait absent = 0 (`FE/utils/scenarioPlaythroughEngine.ts:73-90,333-340`). | `mecaniques#trait-requis-respect-et-influence` : exact | **AIDE**, commune avec Minimum : « Réponse verrouillée si le trait du PJ est inférieur au minimum. Échelle : −100 à 100 ; ±10 léger, ±20 marqué, ±30 identitaire, ±40 exceptionnel. » |
| Trait / Minimum | `C/shared/TraitRequirementsEditor.tsx:90,97` | rien | Schéma : entier de −100 à 100 (`dialogue-format.schema.json:330`) ; l'éditeur n'applique aucune borne. Repères : GDD Traits de caractère §9. | échelle absente du guide | rien de plus : porté par « Trait requis » |
| Test | l.186-199, 304-328 | rien ; pied « 4 ISSUES · CHACUNE SA SUITE » | Marge = caractéristique + compétence − difficulté, sans dé. ≥ 5 réussite critique ; ≥ 0 réussite ; ≤ −5 échec critique ; sinon échec (`FE/utils/skillChecks.ts:20-30` ; `models/dialogue_structure/unity_dialogue_node.py:43-45`). | `mecaniques#poser-un-test`, `#les-quatre-issues` | **AIDE** : « Score = caractéristique + compétence, sans dé. Réussite si le score atteint la difficulté ; critique à 5 points d'écart. » |
| Difficulté | `C/graph/AttributeSkillTestEditor.tsx:160` | placeholder « 8 » | Chiffres seuls, aucune borne. Échelle GDD (Caractéristiques et compétences §5). | `mecaniques#poser-un-test` : pas d'échelle | **AIDE** : « 3-4 facile, 5-6 modérée, 7-8 difficile, 9-10 très difficile, 11 et plus extrême. » |
| Caractéristique, Compétence | idem l.146, l.153 | placeholders | Valeurs du catalogue Unity | `mecaniques#poser-un-test` | rien : libellés suffisants |
| Condition (réponse) | l.236-250 | résumé « toujours visible » | Non remplie : réponse verrouillée avec sa raison dans Jouer. | `mecaniques#conditions-effets-et-flags` : exact | **AIDE** : « Flag ou réputation exigé pour choisir la réponse. Vide : toujours disponible. » |
| Condition (ancien format) | l.251-268 | lecture et retrait | Ancien champ texte | `mecaniques#conditions-effets-et-flags` : dit | rien : déjà expliqué |
| Effets | l.269-278 | rien | Appliqués dans l'ordre au choix de la réponse (`FE/utils/choiceEffects.ts:52-90`). | idem | rien : titre interne « Effets déclenchés » suffisant |
| Suite | `ChoiceLinkRows` | lien nommé | Relie ou délie la suite | `ecrire-et-generer` | rien |

### 2. Mécaniques d'une réplique — `C/scene/mechanics/LineMechanicsPopover.tsx`

| Libellé | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| Condition d'entrée | l.139-148 | résumé « toujours atteignable » | `visibilityConditions` du nœud, exportées. Jouer : signalée, sans bloquer. | `mecaniques#conditions-effets-et-flags` : « ENTRÉE : condition d'entrée », tautologie | **AIDE** : « Flag ou réputation exigé pour afficher la réplique en jeu. Vide : toujours atteignable. Vue Jouer : condition signalée, réplique jouée quand même. » |
| Flag posé | l.149-202 | placeholder `FLAG_EN_MAJUSCULES`, état au pied | Passe à vrai à l'entrée de la réplique (`playthroughReplay.ts:246-249,306-347`). Propose aussi enum et compteurs, sans filtre. | `mecaniques#conditions-effets-et-flags` : exact | **AIDE + CORRIGER (C)** : « Flag mis à vrai quand la réplique est jouée. Pour un compteur ou un flag à états, utiliser un effet de réponse. » |
| COND. / GDD↑ (carte technique) | `C/graph/nodes/textCard/TechnicalIdRow.tsx:58-75` | `title=` complets ; GDD↑ est un `span` non focalisable | Ouvre la condition / signale un GDD modifié depuis la génération | GDD↑ : `fiches-et-contexte#synchroniser-une-fiche` ; COND. : absent | rien à définir ; rendre GDD↑ lisible au clavier et au doigt |
| ENTRÉE / POSE (carte technique) | `C/scene/mechanics/LineMechanics.tsx:91-104` | `title=` sur le bouton | Mêmes champs que ci-dessus | `mecaniques#conditions-effets-et-flags` | rien : ouvre le popover qui définit |

### 3. Éditeurs partagés : conditions, effets, types de flag

| Libellé | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| Flag bool | `C/graph/conditions/ConditionEditor.tsx:406` ; `C/graph/effects/EffectEditor.tsx:113` « Bool catalogue » | placeholder « flag vrai ou faux » (`C/shared/flags/FlagIdField.tsx:21`) | Événement ponctuel (GDD Flags événementiels). Jamais posé : condition non remplie, même « doit être false » (`FE/utils/visibilityConditions.ts`). 30 au catalogue. | types absents de `mecaniques` | **AIDE** : « Vrai ou faux : un événement a eu lieu ou non. Jamais posé : condition non remplie. » |
| Flag compteur | l.407 ; « Compteur (= / += / -=) » | placeholder « compteur » | Nombre borné par le min et le max du catalogue. 87 au catalogue. | absent | **AIDE** : « Nombre qui augmente ou diminue, entre le minimum et le maximum du catalogue. » |
| Flag enum | l.408 ; « Enum (valeur cible) » | placeholder « flag à états » | Un état parmi une liste ; comparaison = ou ≠. 867 au catalogue. | absent | **AIDE** : « Un état parmi une liste fixe (exemple : une étape de quête). » |
| Trois noms pour un type | mêmes fichiers | — | « Flag bool » / « Bool catalogue » / « flag vrai ou faux » | — | **CORRIGER** : un seul nom : « Flag vrai/faux », « Flag compteur », « Flag à états » |
| Réputation : Admiration, Prestige, Crainte | `ConditionEditor.tsx:26,409` ; `EffectEditor.tsx:117` « Réputation (delta) » | rien | Perception du PJ par une communauté : affection/hostilité, considération/discrédit, peur/mépris. GDD : 1-3 mineur, 4-9 majeur, 10+ critique. Simulation bornée à ±20, ±15, ±25 (`choiceEffects.ts:8-23` ; `services/reputation_effect_bounds.py`) ; bornes non affichées. | `mecaniques` : réputation citée, ni axes ni échelle | **AIDE** : « Perception du PJ par la communauté. Admiration : affection ou hostilité ; Prestige : considération ou discrédit ; Crainte : peur ou mépris. 1-3 mineur, 4-9 majeur, 10 et plus critique. » |
| `set_bool`… | `EffectEditor.tsx:145` | — | Identifiant interne affiché | — | **CORRIGER** : libellé français |
| ET (AND) / OU (OR) | `ConditionEditor.tsx:234` | rien | Un seul opérateur pour tout le bloc, affiché entre chaque paire | absent | rien ; à corriger si l'éditeur est repris |
| « ? » des conditions | `ConditionEditor.tsx:163-181` | `title=` sur un `span` non focalisable ; renvoie à « Variables et flags » | Ce nom existe seulement dans `C/generation/DialogueFlagsPanel.tsx:24` | — | **CORRIGER** : remplacer par l'aide commune ; vérifier le nom de la fenêtre ouverte depuis la fiche de scène |
| Simulation (aperçu) | `ConditionEditor.tsx:277-353` | message sous le bloc | Évalue les conditions avec des valeurs d'essai | absent | rien |

### 4. Tiroir Contexte — `C/scene/shell/`

| Libellé | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| BUDGET (AUTO, 10 000 à 150 000) | `SceneContextDrawer.tsx:222-246` | Phrase d'état : « AUTO : tout passe tel quel. » / fiches abrégées ou retirées | Plafond du **bloc des fiches**, pas du prompt entier. AUTO = **40 000 fixes** (`constants.py:151` ; `GRAPH_AUTO_CONTEXT_TOKENS`). Gardé par scène. Dépassement : PNJ qui parle, PJ, lieu et exemples servis d'abord, le reste partagé, fiches coupées par la fin (`services/context_budget_allocator.py:20,178-233`). | `fiches-et-contexte#ce-que-le-modele-saura-le-tiroir-contexte` : règle de coupe exacte ; « taille maximale du contexte » sans AUTO | **AIDE** : « Taille maximale des fiches envoyées, pour cette scène. AUTO : 40 000 tokens. Au-delà, fiches longues coupées, puis retirées. » |
| RAISONNEMENT | l.292-309 | rien | `reasoning_effort` de toutes les générations. Réglage de ce navigateur, toutes scènes (`FE/store/llmStore.ts:29,58-64`). « Défaut du modèle » : rien d'envoyé, l'API prend « moyen » (`core/llm/openai/parameter_builder.py:180-188`). Tokens facturés en sortie ; estimation 0 à 3 000 selon le niveau (`services/token_estimation_service.py:19-28`). | même section : « effort de réflexion du modèle », sans coût ni portée | **AIDE** : « Réflexion du modèle avant d'écrire. Plus élevé : plus lent et plus cher. Défaut du modèle : moyen. Vaut pour toutes les scènes. » |
| OPTIMISER | `SceneContextTools.tsx:346,355` | rien quand il est actif ; raison affichée quand il est inactif | Calcul déterministe, sans IA ni coût : passe des fiches de COMPLET à EXTRAIT jusqu'au budget, ne retire rien (`services/context_selection_optimizer.py:113-228`). Proposition à accepter. Voir D. | **absent des guides** (cité seulement par « Réinitialiser ») | **AIDE + section à écrire** : « Propose de passer des fiches liées de COMPLET à EXTRAIT pour approcher du budget. Calcul sans IA ; rien ne change avant Accepter. » |
| COMPLET / EXTRAIT / SECTIONS / PASSAGES | `SceneContextSections.tsx:174-191` ; `contextFicheRows.ts:58-62` | `title=` du geste, pas de l'état | EXTRAIT : mêmes champs, les plus longs tronqués (`services/context_field_manager.py:466-491`), **pas un résumé** | même section : « fiche entière ou **résumé** », inexact ; `#rechercher-les-fiches-utiles` : exact | **AIDE**, une seule : « Partie de la fiche envoyée. COMPLET : fiche entière ; EXTRAIT : champs longs coupés ; SECTIONS ou PASSAGES : choix de la recherche. » Corriger le guide. |
| garder / écarter / remettre | `SceneContextSections.tsx:105-128` ; `DroppedFiches.tsx:29-32` | note sous « ÉCARTÉES » ; `title` seulement sur GARDÉE | garder : survit à une nouvelle recherche ; écarter : ni envoyée ni proposée | `fiches-et-contexte#rechercher-les-fiches-utiles` : exact | rien |
| INTROUVABLE, RECHERCHE À REFAIRE, AU PLUS x € | `LostFicheRow.tsx` ; `SceneContextSearch.tsx` | raisons écrites | — | idem | rien : déjà expliqué |
| ≈ N TOKENS | `SceneContextDrawer.tsx:203-217` | rien | Taille du prompt **entier**, à côté d'un budget qui ne vise que les fiches | « tokens » défini nulle part | rien de plus : l'aide de BUDGET dit « fiches envoyées » |
| APERÇU INDISPONIBLE | l.204-207 | aucune cause, aucun « Réessayer » | Confond « aucune réplique » et « échec » ; l'erreur est jetée (`FE/hooks/useScenePromptPreview.ts:70-72`), aucune relance exposée | absent | **CORRIGER** : garder l'erreur, exposer une relance, distinguer les deux cas |
| Voir le prompt complet › | l.191-198 | inactif sans raison | Actif quand l'aperçu est là | même section | raison à donner : « Aperçu en cours de calcul. » / « Aperçu indisponible. » |
| ESTIMATION … · 1 OPTION | l.311-324 | rien | Coût d'une suite, une seule option | `ecrire-et-generer` | rien |
| Règles de contexte | `SceneContextTools.tsx:349` ; éditeur `C/context/ContextRulesEditor.tsx` | titres des boutons, note administrateur | Suggestions de types de fiches ; rien n'est ajouté seul | `fiches-et-contexte#regles-de-contexte` : exact | rien |
| Stratégie | `C/context/optimize/OptimizationRules.tsx:16-24` | dans les options | Conservatrice : communautés, espèces, objets, lieux, personnages ; Agressive : ordre inverse | absent | rien : options suffisantes |
| Seuil avertissement proxy pré-génération (1–100) ; Proxy pré-génération : N % | `OptimizationRules.tsx:27` ; `OptimizationProposal.tsx:58` | rien | Tokens après ÷ tokens avant ; avertit sous le seuil, 50 par défaut | absent | **CORRIGER** : « Avertir sous (% de tokens gardés) » et « Tokens gardés : N % » ; aucune aide ensuite |
| « Le plafond n'est pas atteint — … » | `OptimizationProposal.tsx:51-56` | — | Le plafond est en fait **dépassé** | absent | **CORRIGER** : « Plafond toujours dépassé : retirer une épingle, augmenter le budget ou retirer des fiches. » |
| Épingler une fiche sélectionnée | `PinnedFiches.tsx:43-54` | InfoIcon, souris seule | Garde la fiche en COMPLET pendant l'optimisation | absent | texte bon ; passer au nouveau composant |
| Pertinence contexte · Score · Breakdown · Méthode | `C/context/ContextRelevancePanel.tsx:147-218` | avertissement « seuil 30 % » | Part des mots du contexte retrouvés dans la réplique (`services/context_relevance_scoring.py:19,34-50`) : mesure lexicale, pas une qualité | absent | **AIDE** : « Part des mots du contexte repris dans la réplique. Un score bas n'indique pas une erreur. » + **CORRIGER** « Breakdown » → « Par type » |
| Détails contexte (sections) · Reflétées | `C/context/ContextUsagePanel.tsx:146-178` | seuil 40 % affiché | Même mesure, par section | absent | rien de plus : même définition |

### 5. Tiroir Lot et revue — `C/scene/lot/`, libellés dans `FE/utils/sceneLotModel.ts`

| Libellé | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| PORTÉE (4 options) | `LotSetup.tsx:65-130` | sous-titre par option ; raison si inactive | `services/scene_slots.py` | `lot-et-revue#choisir-la-portee` : exact | rien |
| « n / m » d'une portée | `LotSetup.tsx:118-123` | rien | Suites retenues / avant filtres | absent | rien : les retraits se lisent dans FILTRES |
| Exclure les réponses vides / jamais atteintes | l.150-172 | sous-titres | Conforme (`scene_slots.py:317-323`) | exact | rien |
| Profondeur maximale (0, 1, 2) · « niveau du parent » | l.173-228 | « niveau du parent » | Écrit seulement les suites des répliques de niveau ≤ N ; 0 = ouverture (`scene_slots.py:326-329`). Inactive pour Réponse et Réplique, **sans raison**. | `#choisir-la-portee` : « 0, 1 ou 2 », sans définir le niveau | **AIDE** : « Limite aux suites des répliques jusqu'à ce niveau. 0 : l'ouverture ; 1 : les répliques qui la suivent. » Inactif : « Disponible pour Niveau 1 et Scène entière. » |
| ESTIMATION : suites, exclues, tokens, coût, modèle | `LotEstimate.tsx:58-86` | détails joints | Estimation serveur, sans appel au modèle | `#estimation-et-lancement` : exact | rien |
| Estimation indisponible : cause | l.87-91, 140 | cause affichée, **pas de « Réessayer »** | `refreshPreview()` existe déjà (`FE/store/sceneLot/preview.ts:31`) | absent | **CORRIGER** : ajouter le bouton |
| Garder, Rejeter, ‹ K, J › (revue en série) | `LotReviewActions.tsx:33-93` | touches écrites ; noms en `aria-label` sans `title` | — | `lot-et-revue#la-revue-en-serie` | rien à définir ; `title` à ajouter sur ‹ K et J › |
| Garder / Rejeter inactifs | idem l.19-55 | aucune raison | Réplique déjà gardée ou rejetée, ou action en cours ; l'état est affiché à côté | — | rien |

Aucun libellé « revue rapide » n'existe dans `frontend/src` ; l'écran s'appelle « Revue en série ».

### 6. Réglages › Modèles et budget — `C/settings/SettingsModelsSection.tsx`

`SettingsBlock` a déjà une prop `hint` : une phrase par bloc ne demande aucun composant.

| Bloc / champ | Où | Phrase actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| MODÈLE PAR DÉFAUT | l.56-60 | oui | Même valeur que MODÈLE de la barre d'état, gardée dans ce navigateur | `reglages-et-profils#modeles-et-budget` | rien |
| BUDGET LLM | l.68 | **aucune** ; hint du champ | Quota mensuel par compte, en USD, défaut 10 ; 0 = illimité ; avertit à 90 %, refuse à 100 % coût estimé compris (`services/cost_governance_service.py:71-101` ; `constants.py:159`) | exact, sauf l'alerte à 90 % | **AIDE (phrase)** : « Dépense IA du mois, remise à zéro chaque mois. Génération refusée si la dépense et le coût estimé atteignent le quota. » |
| Quota mensuel (USD) | `BudgetSettings.tsx:124-131` | « Plafond mensuel de vos appels LLM. Il s'enregistre seul. » | 0 = aucun plafond, non dit | dit dans le guide | compléter : « Plafond mensuel de vos appels LLM. 0 : aucun plafond. » |
| GÉNÉRATION DES SCÈNES | l.73-77 | oui | Conforme | `#generation-des-scenes` | rien |
| Règles du jeu, Prompt système, Nombre de réponses, Notes d'intention | `SceneGenerationSettings.tsx:265-424` | notes sous chaque champ | Conforme ; un prompt système réglé remplace celui du serveur | idem | rien |
| Longueur maximale (tokens) | l.384-405 | « Vide : AUTO, la longueur par défaut du modèle. Sert aussi à l'estimation du coût. » | Plafond de sortie, **raisonnement compris** (`token_estimation_service.py:71-72`) ; AUTO = 32 000 ou 64 000 (`config/llm_config.json`). Trop bas : réponse coupée. | bornes seules | **AIDE (note à compléter)** : « Vide : AUTO. Raisonnement compris : une valeur trop basse coupe la réponse. » |
| ORGANISATION DU PROMPT | l.80 | **aucune** ; InfoIcon sur le mode (l.140) et sur le bouton (l.183), souris seule | **Sans effet sur une génération de scène** (point B) : agit sur la prévisualisation et Optimiser | absent | **CORRIGER d'abord (B)**. Phrase exacte aujourd'hui : « Ordre des champs dans la prévisualisation et le calcul d'Optimiser. Les générations de scène utilisent toujours Narratif. » |
| PROMPTS | l.83 | **aucune** | Chemins des fichiers de prompt du serveur, à copier (`C/generation/PromptsTab.tsx:47-104`) | absent | **AIDE (phrase)** : « Emplacement des fichiers de prompt sur le serveur. Cliquer sur un chemin pour le copier. » |
| USAGE IA | l.86 | aucune au titre ; le tableau dit « Les appels au modèle de toute l'équipe. » (`C/usage/UsageDashboard.tsx:45`) | Durées, échecs et coût des appels, filtrés par période, modèle et compte | `#usage-et-couts` | **AIDE (phrase)** : « Appels au modèle de toute l'équipe : durée, échecs et coût, par période, modèle et compte. » |
| LOGS DE GÉNÉRATION | l.89 | texte affiché sans dialogue choisi (l.287) | Prompts, réponses et coûts d'un dialogue | absent | **AIDE (phrase)** : « Prompts envoyés, réponses reçues et coûts d'un dialogue. » |

### 7. Autres sections de Réglages

| Bloc / champ | Où | Explication actuelle | Ce que ça fait | Section d'aide | Verdict |
|---|---|---|---|---|---|
| CONTEXTE / MÉTADONNÉES | `C/settings/SettingsNotionSection.tsx:91-96` | « Champs des fiches envoyés au modèle… » | Faux pour les scènes (B) | `reglages-et-profils#notion-et-gdd` : même erreur ; `fiches-et-contexte#regles-de-contexte` aussi (l.73) | **CORRIGER (B)** |
| Marques ✕ ✓ ★ • ⓘ ○ | `C/generation/ContextFieldRow.tsx:12-75` | légende dans une InfoIcon, souris seule | Définie | absent | rien à définir ; légende à rendre accessible |
| Détecter automatiquement | `SettingsNotionSection.tsx:162-175` | InfoIcon qui répète le bouton | Vide le cache et relit les champs | absent | rien : retirer l'icône |
| VOCABULAIRE & GUIDES | l.97 ; `C/generation/vocabulary/*` | pas de phrase de bloc ; note par niveau et sous la case des guides | Sans effet sur une scène (B) : vocabulaire jamais envoyé, guides toujours envoyés | `#notion-et-gdd` : « termes et guides envoyés à l'IA », faux | **CORRIGER (B)** |
| RÉINITIALISER | l.102-106 | oui | Conforme | exact | rien |
| Périmètre des bases | `C/generation/GddNotionSyncPerimeterHelp.tsx` | complet, à la souris, au clavier et au doigt | — | `#notion-et-gdd` | rien ; seul modèle existant accessible |
| Sync, token, intervalle, archives, export | `C/generation/GddNotionSync*.tsx`, `GddNotebooklmExportBlock.tsx` | libellés longs, `title=` | Écran administrateur | `#notion-et-gdd` | rien ; trois `title` citent des noms internes (`gddNotionSyncSecondaryDatabases`, « JSON mappé », `included_categories`) |
| Apparence (tous les champs) | `C/settings/SettingsAppearanceSection.tsx:282-701` | hint par champ | Conforme aux libellés | `#apparence`, `#ambiance` | rien |
| Sauvegardes | `C/settings/BackupsSettings.tsx:115-155` | description par bloc, « Réessayer » présent | — | `#sauvegardes` | rien |

### 8. Barre d'état et lentille — `C/scene/shell/SceneStatusBar.tsx`

| Libellé | Où | Explication actuelle | Verdict |
|---|---|---|---|
| ENREGISTRÉ | `C/graph/GraphSaveStatusIndicator.tsx:39` | `title` avec détail | rien |
| PROBLÈMES | `SceneHealthPopover.tsx` | le popover détaille | rien |
| CONTEXTE · n FICHES · ▲ À REFAIRE | l.222-246 | `title` avec raisons sur À REFAIRE, souris seule | rien : le tiroir répète les raisons |
| ≈ N TOKENS / RÉPLIQUE | l.247-249 | rien ; texte non cliquable | rien : libellé suffisant |
| MODÈLE | `SceneModelPopover.tsx:95-99` | une description par modèle | rien |
| n SUITES À ÉCRIRE | `C/scene/lot/SceneLotStatus.tsx:52-70` | ouvre le Lot | rien |
| TEXTE · TECHNIQUE · TOUCHE L | `C/graph/SceneLensToggle.tsx:23-73` | nom de groupe « Lentille » | **AIDE** courte, en `title` et nom accessible : « Affiche identifiants, tags, conditions et effets. » (`scene-et-vues#la-vue-graphe` : exact, à partir de 75 % de zoom) |
| AUTRES VÉRIFICATIONS : Cycles, Flags, Lore, Contexte tronqué, Note de qualité | `C/scene/shell/health/HealthFooter.tsx:12-18` | rien avant le clic | rien : chaque lien ouvre sa vérification |

### 9. Composants d'aide existants

| Composant | Comportement | Usages |
|---|---|---|
| `Tooltip` (`C/shared/Tooltip.tsx:48`) | **Souris seule**, 300 ms, `position:absolute` sans portail, `pointerEvents:none` (lien impossible), ni `role` ni `aria` | `GddNotionSyncPerimeterHelp.tsx:42` |
| `InfoIcon` (`Tooltip.tsx:192`) | ⓘ dans un `span` non focalisable | `PinnedFiches.tsx:44`, `ContextFieldSelector.tsx:131`, `SettingsModelsSection.tsx:140,183`, `SettingsNotionSection.tsx:165` |
| « ? » maison | `span` + `title=` | `ConditionEditor.tsx:163-181` |
| `HelpLink` (`C/help/HelpLink.tsx`) | `Link` vers `/aide?guide=…#…` avec retour ; **rend `null` pour l'invité** | `FichesCategoryColumn:123`, `Header:167`, `ProfilesSectionsColumn:119`, `SceneBinder:314`, `SceneBinderRail:62`, `SceneShortcutsPopover:43`, `SettingsSectionsColumn:123`, `SettingsShortcutsSection:78` |
| `useOpenHelp` (`FE/hooks/useOpenHelp.ts`) | navigation avec retour | `ScenePalette:114` |

- Aucun composant `InfoTooltip`. Aucun lien d'aide n'existe aujourd'hui dans un popover ou un tiroir.
- Ancres : le guide `mecaniques` **manque dans** `tests/fixtures/help_published_anchors.json`. L'algorithme (`services/help_guides.py`) donne `poser-un-test`, `les-quatre-issues`, `trait-requis-respect-et-influence`, `conditions-effets-et-flags`. Les ajouter au JSON si l'app y renvoie.

### 10. Où poser une bulle

| Hôte | Construction | Contrainte |
|---|---|---|
| Popover des mécaniques (`C/scene/mechanics/AnchoredMechanicsPopover.tsx`) | Portail dans `document.body`, `position:fixed`, 340 px, `role=dialog` non modal. ÉCHAP écouté sur `document` en capture (l.222-228). Clic dehors sur `pointerdown` en capture (l.229-235), exception `[role="listbox"]` et rangée propriétaire. TAB bouclé, liens compris. | Bulle en portail séparé = clic dehors, le popover se ferme. ÉCHAP ferme le popover avant la bulle. Rendre la bulle **dans** la section et lui donner ÉCHAP en premier. |
| Tiroirs Contexte et Lot (`DrawerFrame.tsx`, `FE/hooks/useModalDrawer.ts`) | `<aside aria-modal>` fixe, **sans portail** ; reste de l'enveloppe `inert` ; ÉCHAP et TAB en capture, premier tiroir de la pile seulement (`pushModal`) ; focus rendu au bouton d'ouverture. Aucune gestion du clic dehors dans le hook. | Bulle dans le panneau. ÉCHAP ferme le tiroir : passer par `pushModal` ou intercepter avant. Attention au défilement interne, qui coupe un élément absolu. |
| Popovers de la barre d'état (`StatusBarPopover.tsx:92-114`) | Dans la barre, `position:absolute` ; ÉCHAP et clic dehors en capture | même règle |

Une note dépliée sous le champ (`aria-expanded` + `aria-controls`, sur le modèle de `GddNotionSyncPerimeterHelp`) évite portail, clic dehors et coupure ; ÉCHAP reste à traiter.

### 11. Ce qui se perd en naviguant vers `/aide`

La navigation démonte la scène ; popover et tiroir se ferment (`MechanicChips.tsx:118`, `FE/hooks/useDrawerHost.ts`) et ne se rouvrent pas au retour. La scène s'enregistre au démontage (`saveGraphOnUnmount`, `.claude/rules/scene_saving.md`).

| Gardé (écrit à la frappe, pas au blur) | Perdu (état local) |
|---|---|
| Respect, Influence, conditions, effets, trait et flag **connus** du catalogue | Saisie inconnue du catalogue, ou catalogue en chargement (brouillon de `useCatalogField`) |
| Test complet | Test incomplet (« TEST INCOMPLET — NON ENREGISTRÉ ») |
| Budget (fiche de scène), modèle, raisonnement (navigateur) | Proposition d'Optimiser non acceptée, fiche choisie mais pas épinglée |
| Règles d'Optimiser (`contextConfigStore`) | Recherche « + Ajouter une fiche », ligne de trait vide, rangées dépliées, position dans le popover |

Risque faible, mais réel dans les mécaniques. Options : ouvrir l'aide dans un nouvel onglet depuis un popover ou un tiroir (rien n'est perdu), ou garder la navigation et le retour existants. Une navigation dans le même onglet pendant un pied « NON ENREGISTRÉ » perd la saisie sans message.

### 12. Limites

- Aucune vérification à l'écran : le bug C et l'effet nul des réglages (B) sont établis par lecture.
- Sens de Respect et Influence côté moteur Unity non vérifié : le code du jeu n'est pas dans ce dépôt.
- Le menu Actions, l'export refusé et l'inventaire des boutons à icône (autres exigences de la story) sont hors de cet inventaire.

## 2. Actions inactives et boutons sans texte

Source : lecture du code du worktree `story-11-3-1aa2ad` (31d551d82), le 2026-12-27. Rien n'a été exécuté dans l'app :
aucun test, serveur ni navigateur. Les comportements au survol et au clavier sont déduits du code.
Chemins relatifs à `frontend/src/components/`, sauf mention. Joignabilité vérifiée par les imports depuis `main.tsx` :
407 des 408 fichiers `.tsx` sont joignables ; le dernier, `usage/usageTestUtils.tsx`, sert aux tests.

Rappel : un bouton `disabled` ne prend pas le focus et ne reçoit pas le clic. « Clavier » = atteignable au clavier quand il est inactif.
Verdicts : **DIRE** = raison à donner ; **RIEN** = rien à changer.

### A1. Menu « Actions ▾ » (priorité absolue)

Définition : `graph/useGraphToolbarMenuItems.tsx:132-238`. Rendu : `graph/GraphMenuItems.tsx:20-38` (`disabled={!item.enabled}`,
`title={item.title}`). Le `title` est une description, jamais la raison. Aucune entrée inactive n'est atteignable au clavier.
Déclencheur : `graph/GraphActionsDropdown.tsx:78`, monté par `graph/GraphEditorHeader.tsx:184-194`.

- `canEditGraph` = `hasActiveDialogue && !isLoading && !isGuest` (`graph/GraphEditor.tsx:109-111`).
- `graphWritable` = `canEditGraph && !phone` (`graph/GraphEditorHeader.tsx:62`) : c'est la valeur que le menu reçoit.
- `hasActiveDialogue` = un fichier actif ou des nœuds (`hooks/useDialogueLoader.ts:106-109`).

| Entrée | Ligne | Inactive quand | Raison aujourd'hui | Verdict et texte proposé |
|---|---|---|---|---|
| (déclencheur) Actions ▾ | Dropdown:78 | scène en chargement ou absente ; menu absent pour l'invité | aucune (`title` « Actions sur le graphe ») | DIRE : « La scène se charge. » |
| Nouveau nœud | 134 | `!graphWritable` : téléphone | aucune | DIRE : « Le graphe se lit seulement sur téléphone. Écrire depuis le Script. » |
| Générer nœud | 141 | `!graphWritable` ou aucune sélection | aucune | DIRE : « Sélectionner d'abord une réplique. » ; téléphone : même texte que Nouveau nœud |
| Générer nœud, actif mais refusé au clic | `graph/sceneWriteSlots.ts:85` | nœud de fin, réponses déjà écrites | toast « Rien à écrire sur cette réplique » (`scene/slot/slotModel.ts:37`) | DIRE plus précisément : « Toutes les réponses ont déjà une suite. » / « Cette réplique termine la scène. » |
| Aller à un nœud (Ctrl+J) | 149 | jamais | sans objet | RIEN |
| Exporter en image (PNG/SVG) | 157 | canvas pas prêt ; entrée omise en Script et en Jouer | aucune ; `title` « Exporter le graphe en image (PNG ou SVG) » | DIRE : « Le graphe n'est pas encore affiché. » |
| Export Unity | 165 | `!hasNodes` | aucune ; `title` « Exporter le dialogue au format Unity JSON » | DIRE : « La scène est vide : écrire une première réplique. » |
| Prévisualiser export | 175 | `!hasNodes` | aucune ; `title` « Prévisualiser l'export Unity avant téléchargement » | DIRE : même texte |
| Filtres | 184 | `!hasActiveDialogue` | aucune | DIRE : « Aucune scène chargée. » (cas transitoire) |
| Simulation flow | 191 | `!hasActiveDialogue` | aucune | idem |
| Systèmes de jeu | 197 | `!hasActiveDialogue` | aucune ; `title` « Afficher les systèmes de jeu utilisables dans les dialogues (FR94) » | idem ; retirer « (FR94) » du `title` |
| Règles de contexte | 205 | `!graphWritable` : téléphone | aucune ; `title` « Règles de sélection du contexte GDD (fenêtre) » | DIRE : « Indisponible sur téléphone. » |
| Renommer une mécanique… | 215 | jamais : absente sans droit ou au téléphone | sans objet | RIEN (absente plutôt qu'inactive) |
| Versions de la scène | 226 | `!hasActiveDialogue` ; absente au téléphone | aucune | « Aucune scène chargée. » |

Manques du menu lui-même :
- Aucun clavier : pas de focus à l'ouverture, pas d'ÉCHAP, pas de flèches. Il se ferme au clic dehors (`hooks/useGraphToolbar.ts:199-207`).
- `moveMenuFocus` (`utils/menuKeyboard.ts:4`) existe et n'y est pas branché. Il saute `[disabled]` ; une entrée `aria-disabled` y serait atteignable.
- `GraphMenuItem {id,label,enabled,testId,title,ariaLabel,run}` n'a pas de champ pour la raison : ajouter `disabledReason`.
- « Qualités ▾ » partage le composant (`useGraphToolbarMenuItems.tsx:240-280` : Qualité LLM, Anti-slop IA, Contexte tronqué,
  Validation schéma, Preview scénario, Coûts ; tous `hasActiveDialogue`). Son déclencheur est grisé au téléphone sans raison : DIRE « Indisponible sur téléphone. »

### A2. Palette CTRL+K

`graph/useGraphToolbarMenuItems.tsx:92-101` retire les commandes inactives ; `scene/shell/useScenePaletteCommands.ts` n'ajoute que les commandes permises.
Aucune ligne inactive : RIEN. Effet à connaître : « Générer nœud » sans sélection disparaît de la palette, sans explication.

### A3. Barre de vue, barre du graphe, vue Jouer

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Clavier | Verdict |
|---|---|---|---|---|---|
| Nœud | `graph/GraphToolbarFocusNodeButton.tsx:13` | aucune sélection | `title` = description | non | DIRE : « Sélectionner d'abord une réplique. » |
| Disposer ▾ | `graph/GraphToolbarLayoutDropdown.tsx:37` | téléphone, chargement | aucune | non | DIRE : « Le graphe se lit seulement sur téléphone. » |
| ↶ Revenir d'un choix | `scene/play/PlayBarSlots.tsx:46`, `scene/play/PlayCompact.tsx:67` | début de partie | aucune, clic muet | oui (`aria-disabled`) | DIRE : « Aucun choix à annuler : la partie commence ici. » |
| Tagger, Valider, Générer batch, Supprimer sélection | `graph/BatchOperationsMenu.tsx:106,164,182,201` | téléphone, chargement ; Générer aussi pendant un lot | aucune ; « Génération… » en cours | non | DIRE au téléphone : même texte que Disposer |
| Jouer, Rech. | `graph/GraphToolbarPlaythroughButton.tsx:10`, `graph/GraphToolbarToolsRow.tsx:38` | chargement | aucune | non | RIEN : transitoire |
| ↶ ↷ | `graph/GraphToolbarUndoRedoButtons.tsx:37,48` | rien à annuler ou à rétablir | `title` = nom | non | RIEN sur la raison ; voir B pour le nom |
| A− A+ | `scene/shell/SceneViewBar.tsx:71,81` | borne atteinte | `title` avec la taille en PX | non | RIEN sur la raison ; voir B |
| ← → de la recherche | `graph/GraphSearchBar.tsx:183,202` | aucun résultat | compteur à côté | non | RIEN |
| Réponse verrouillée | `scene/play/PlayChoices.tsx:158` | condition non remplie | texte visible, `aria-describedby` | oui | RIEN : modèle correct |

### A4. Menus de carte et de fiche

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Clavier | Verdict |
|---|---|---|---|---|---|
| Voir le prompt | `graph/NodeContextMenu.tsx:179` | aucune génération | `title` « Aucune génération enregistrée pour cette réplique. » (`hooks/useNodePrompt.ts:21`) | non | DIRE : même texte, par la façon unique |
| Dupliquer | `graph/NodeContextMenu.tsx:197` | nœud non dialogue | `title` « Disponible uniquement pour les nœuds de dialogue » | non | DIRE : même texte, par la façon unique |
| Régénérer, Versions, Comparer | `graph/NodeContextMenu.tsx` | jamais : absents | sans objet | | RIEN |
| Menu du fond | `graph/PaneContextMenu.tsx` | jamais | sans objet | | RIEN |
| Supprimer (fiche de scène) | `scene/SceneSheetMenu.tsx:252` | suppression en cours | libellé « Suppression… » | non | RIEN |

### A5. Emplacement à écrire et options

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Réessayer (barre d'options) | `scene/slot/OptionsBar.tsx:282` | variante en cours ou budget atteint | aucune | DIRE : « Une variante s'écrit déjà. » / « Budget mensuel atteint. » |
| Variante (barre d'options) | `scene/slot/OptionsBar.tsx:293` | occupé, plafond, maximum d'options | `title` et texte visible (`optionsModel.ts:21-41`) | RIEN ; à corriger : dans le cas occupé, `aria-describedby` vise un id non rendu |
| Variante (fenêtre des options) | `generation/GenerationOptionsColumns.tsx:329` | `!canRelaunch` (`scene/slot/OptionsCompareDialog.tsx:121`) | `title` = description | DIRE : reprendre `variantBlockedReason` |
| Générer | `scene/slot/WriteSlot.tsx:532` | lecture seule, clé absente, budget | texte visible `:612` ou `BudgetReachedNotice` `:422` | RIEN |
| Réessayer, Garder, Interrompre | `scene/slot/WriteSlot.tsx:679,689,699` | budget, rien reçu, interruption en cours | notice à côté ou action en cours | RIEN |
| Consigne ; ‹ › | `scene/slot/OptionsBar.tsx:316` ; `:82,106` | en cours ; bornes | compteur à côté | RIEN |
| Pied d'une réplique en attente | `graph/nodes/textCard/PendingFooter.tsx:102,112,123,133` | action en cours | évident | RIEN |

### A6. Lot de génération

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Profondeur maximale (case et 0/1/2) | `scene/lot/LotSetup.tsx:174,196` | portée réponse ou réplique (`utils/sceneLotModel.ts:288`) | aucune | DIRE : « La profondeur vaut pour un niveau ou toute la scène. » |
| Bouton de remplacement de Générer | `scene/lot/LotEstimate.tsx:121` | rien à générer, calcul, échec | son libellé est la raison | RIEN pour la raison ; **ajouter « Réessayer »** près de l'erreur `:87` (demandé par la story) |
| Générer n suites | `scene/lot/LotEstimate.tsx:106` | lancement, calcul, erreur d'aperçu | erreur visible `:87` | RIEN |
| Portées réponse et réplique | `scene/lot/LotSetup.tsx:104` | aucune ancre | « AUCUNE RÉPONSE SÉLECTIONNÉE » / « AUCUNE RÉPLIQUE SÉLECTIONNÉE » | RIEN |
| Garder, Rejeter, réécriture | `scene/lot/LotReviewActions.tsx:33,45,57` | déjà tranché, en cours | statut visible (`LotReviewItem.tsx:68`) | RIEN |
| Interrompre, Abandonner, Reprendre | `LotProgress.tsx:149,181`, `SceneLotStatus.tsx:154`, `LotReviewHeader.tsx:58` | en cours | évident | RIEN |

### A7. Tiroirs Contexte, Discussion, Versions, Santé

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Voir le prompt complet › | `scene/shell/SceneContextDrawer.tsx:191` | aperçu en calcul ou en échec | aucune ; « APERÇU INDISPONIBLE » plus bas (`:206`) | DIRE : « L'aperçu se calcule. » / « Aperçu indisponible : réessayer. » ; **aucun « Réessayer » dans ce tiroir** (demandé par la story) |
| Sauvegarder (règle de contexte) | `context/ContextRulesEditor.tsx:479` | nom vide, aucun type suggéré (`:156`) | aucune | DIRE : « Nommer la règle et choisir au moins un type suggéré. » |
| Lancer la recherche | `scene/shell/SceneContextSearch.tsx:246` | ni brief ni réplique | « Rien à chercher : la scène n'a ni brief ni réplique. » | RIEN ; après un échec sans matière, la raison manque |
| OPTIMISER | `scene/shell/SceneContextTools.tsx:47` | recherche active | « Optimiser est inactif : la recherche choisit déjà les fiches et leurs sections. » (`:70`) | RIEN |
| Accepter (optimisation) | `context/optimize/OptimizationProposal.tsx:88` | plafond non atteint ; erreur (`ContextOptimizeModal.tsx:77`) | alerte visible pour le plafond ; affichage de l'erreur non vérifié | RIEN |
| Ajouter (fiche épinglée) ; ↑ ↓ | `context/optimize/PinnedFiches.tsx:64` ; `ContextRulesEditor.tsx:100,109` | aucun choix ; bornes | champ à côté | RIEN |
| Envoyer ; questions proposées | `scene/discussion/discussionParts.tsx:500` ; `DiscussionDrawer.tsx:365` | budget, limite, réponse en cours, champ vide | notice et ligne de coût à côté | RIEN |
| Pourquoi ? | `scene/discussion/WhyButton.tsx:51` | aucune génération rattachée | note ouverte au clic | Au clic seulement : ajouter survol et focus |
| Restaurer, Nommer, Voir le prompt | `scene/versions/VersionsDrawer.tsx:161,352`, `SceneVersionsDrawer.tsx:624,638` | version en cours, identique, illisible | texte visible à côté | RIEN |
| Vérifier l'export, Relire | `scene/shell/health/HealthFooter.tsx:50`, `ReviewRun.tsx:30` | en cours | évident | RIEN ; **les erreurs d'export (`HealthFooter.tsx:74-87`) sont du texte sans « aller à »** (demandé par la story) |

### A8. Mécaniques et panneaux de qualité

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Appliquer (renommage) | `scene/mechanics/RenameMechanicWindow.tsx:426` | cible vide, identique, rien de modifiable, aperçu en attente (`:237`) | partielle (`:357`, `:391`) | DIRE : « Choisir la nouvelle mécanique. » / « Choisir une mécanique différente. » / « Toutes les scènes concernées sont en lecture seule. » |
| Ajouter (catalogue de flags) | `generation/flags/FlagCatalogPicker.tsx:97` | `bindingForFlag` ne renvoie rien pour ce flag | aucune | DIRE : « Type de flag non pris en charge : bool, compteur ou enum seulement. » (`utils/dialogueFlagBindings.ts:53`) |
| Simuler le flux | `graph/FlowSimulationPanel.tsx:126` | scène vide, en cours | aucune si vide | DIRE : « La scène est vide : écrire une première réplique. » |
| Détecter slop | `graph/GraphAiSlopPanel.tsx:178` | idem | idem | DIRE : idem |
| Détecter context dropping | `graph/GraphContextDroppingPanel.tsx:138` | idem | idem | DIRE : idem |
| Évaluer la qualité | `graph/GraphQualityLlmPanel.tsx:85` | idem | idem | DIRE : idem |
| Cas sans réplique | `graph/GraphContextDroppingCaseList.tsx:23` | aucun `node_id` | aucune | DIRE : « Cas général : aucune réplique liée. » |
| Supprimer la sélection (orphelins) | `graph/GraphValidationPanel.tsx:240` | 0 orphelin sélectionné | compteur dans le libellé | RIEN |
| Règles anti-context-dropping | `graph/ContextDroppingRulesEditor.tsx:171-410` | non administrateur | `AdminOnlyNote` visible | RIEN |
| Haut, Bas ; lignes de flag | `graph/effects/EffectEditor.tsx:146,154` ; `generation/flags/FlagBindingRow.tsx:54,76,99` | bornes ; lecture seule | évident | RIEN |

### A9. Accueil et scènes

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Valider, Aperçu, Exporter | `scene/shell/SceneHomeSelectionBar.tsx:128,137,146` | une autre action est en cours | aucune | DIRE : « Une validation ou un export est en cours. » |
| Ajouter à une collection | `scene/shell/SceneHomeSelectionBar.tsx:166` | aucune collection, lecture en échec, ajout en cours | aucune : le select désactivé cache son option explicative | DIRE : « Aucune collection : en créer une depuis le filtre Collection. » / « Collections illisibles : recharger la page. » |
| Compression ZIP | `unityDialogues/DownloadExportOptionsPanel.tsx:51` | fichiers JSON séparés | aucune | DIRE : « Réservé à l'archive ZIP. » |
| Exporter (aperçu) | `unityDialogues/ExportPreviewModal.tsx:325` | schéma invalide | refus visible | RIEN |
| Inviter ; Révoquer | `unityDialogues/DialogueSharingModal.tsx:161` | champ vide ; en cours | champ à côté | RIEN |
| Nouvelle scène | `scene/shell/home/NewSceneButton.tsx:5`, `scene/shell/SceneBinder.tsx:159`, `SceneBinderRail.tsx:47` | création en cours | évident | RIEN |
| Distribution (PJ, Lieu) | `scene/SceneSheetDistribution.tsx:124,156` | lecture seule | bandeau de la scène (non vérifié) | RIEN |

### A10. Réglages, templates, profils

| Libellé | Fichier:ligne | Inactif quand | Raison aujourd'hui | Verdict |
|---|---|---|---|---|
| Rétablir | `settings/SceneGenerationSettings.tsx:278,304` | déjà la valeur par défaut | aucune | DIRE : « Déjà la valeur par défaut. » |
| Lancer (essai A/B) | `generation/ABTestForm.tsx:111` | templates absents ou identiques, nombre hors 1-5, profondeur hors 1-4 (`:25-34`) | aucune | DIRE : « Choisir deux templates différents. » / « Nombre d'essais : 1 à 5. » / « Profondeur : 1 à 4. » |
| Case verrouillée d'un champ | `generation/ContextFieldRow.tsx:135` | champ essentiel | `title` « Champ essentiel (toujours sélectionné) » | DIRE : même texte, par la façon unique |
| Synchroniser, Sync complète | `generation/GddNotionSyncRunActions.tsx:64,79` | en cours, périmètre non chargé, token absent | `title` pour le périmètre, note visible pour le token | RIEN |
| Reprise ; bases | `GddNotionSyncCheckpointPanel.tsx`, `GddNotionSyncDatabaseList.tsx:153,162` | mêmes causes | aucune sur place | DIRE : « Synchronisation en cours. » / « Token Notion absent. » |
| Exports NotebookLM | `generation/GddNotebooklmExportBlock.tsx:31,48` | synchronisation en cours | aucune | DIRE : « Synchronisation en cours. » |
| Prévisualiser le contexte | `settings/SettingsModelsSection.tsx:171` | aucune scène ouverte | « Aucune scène ouverte : ouvrez une scène, puis revenez ici pour prévisualiser son contexte. » | RIEN ; relier par `aria-describedby` |
| Créer (template) | `generation/TemplateCreatorModal.tsx:139` | nom vide, règles en chargement (`useTemplateCreation.ts:74`) | champ à côté | RIEN |
| Exports de logs, CSV | `usage/GenerationLogsPanel.tsx:184,192`, `usage/UsageDashboard.tsx:105` | aucune donnée | état vide visible | RIEN |
| Sauvegardes, compte, voix, admin, connexion, pagination, images de fiche, bandeaux d'export | `settings/`, `profiles/`, `admin/`, `auth/`, `shared/GddImageButton.tsx` | action en cours ou champ vide | évident | RIEN |

### A11. Message d'export impossible

`frontend/src/utils/graphApiErrors.ts:10` : « Le chemin Unity n’est pas disponible (unity_dialogues_path). Vérifiez la configuration du projet. »
Ce chemin ne se règle pas dans l'app. Proposition, à valider selon ce que l'export permet encore dans ce cas :
« Export impossible : dossier Unity absent sur le serveur. Demander à l'administrateur de le régler. »

### A12. Mécanismes existants

| Mécanisme | Fichier:ligne | Fonctionnement | Usages | Limites |
|---|---|---|---|---|
| Note de `WhyButton` | `scene/discussion/WhyButton.tsx:46-117` | `aria-disabled`, `aria-describedby`, note `role="note"` au clic, fermée au blur | 1 | ni survol, ni focus, ni ÉCHAP, ni portail |
| `CatalogRefusal` | `shared/CatalogRefusal.tsx:56` | alerte sous un champ, suggestion, annulation | AttributeSkillTestEditor, LineMechanicsPopover, RenameMechanicWindow, FlagIdField, TraitRequirementsEditor | refus de saisie, pas d'une action |
| `BudgetReachedNotice` | `graph/BudgetReachedNotice.tsx:18` (`quota`, `now?`) | texte visible, lien pour l'administrateur | discussionParts:429, LotEstimate:99, LotProgress:142, SceneContextSearch:145, WriteSlot:422 | propre au budget |
| Texte visible + `aria-describedby` | SceneContextTools, SceneContextSearch, OptionsBar, PlayChoices | raison toujours visible | 4 | demande de la place |
| `title` natif | NodeContextMenu, ContextFieldRow, GddNotionSyncRunActions, OptionsBar | survol à la souris | 4 | rien au clavier ni au toucher |
| Toast au clic | `sceneWriteSlots.ts:85`, `hooks/useUnityExport.ts:40,48`, `hooks/useGraphToolbar.ts:233` | après le clic | 3 | loin du bouton, action non grisée |
| `Tooltip`, `InfoIcon` | `shared/Tooltip.tsx:40,192` | survol, 300 ms | PinnedFiches, ContextFieldSelector, GddNotionSyncPerimeterHelp, SettingsModelsSection, SettingsNotionSection | souris seule, ni rôle ni portail |
| Bulle des raccourcis | `graph/GraphToolbarShortcutsButton.tsx:110-137` | `role="tooltip"`, `aria-describedby`, portail | 1 | survol seul |

**Façon unique proposée** : extraire la note de `WhyButton` en composant commun, par exemple `shared/InactiveAction` avec `reason: string | null`.
- `reason` non nul : `aria-disabled="true"`, clic neutralisé, `aria-describedby` vers la note.
- Note ouverte au clic, au survol et au focus clavier ; fermée au blur, à la sortie du pointeur et à ÉCHAP. Elle ne prend jamais le focus.
- Rendu en portail, au-dessus de `toolMenu` (11100) et `top` (12000) de `theme/layers.ts`.
- `interactions.css` grise `.dg-menu-item:disabled` seulement : ajouter `[aria-disabled='true']`.
- Les raisons déjà visibles en permanence (budget, OPTIMISER, vue Jouer) restent telles quelles.

Tests à adapter : `__tests__/GraphEditorHeader.test.tsx:100` et `GraphEditorHeader.toolMenus.test.tsx:123` attendent `toBeDisabled()` sur des entrées d'Actions ;
`GraphEditorHeader.undoRedo.test.tsx:17,18,32` de même sur ↶ ↷ si elles passent en `aria-disabled`.

### B. Boutons sans texte de la scène ouverte

Comptage par emplacement dans le code (un bouton répété dans une liste compte une fois) :
**38** dans `scene/` et `graph/` (11 coquille, 12 graphe, 15 reste de la scène), plus **7** de `context/` montés dans la scène : **45**.
15 des 38 ont un `title`, 23 n'en ont pas. Un seul n'a pas d'`aria-label` : le « ? » du graphe.
**Nom visible au focus clavier : aucun.** Au survol : seulement ceux qui ont un `title`, par la bulle native.

| Fichier:ligne | Symbole | `aria-label` | `title` |
|---|---|---|---|
| `scene/shell/SceneHeader.tsx:81` (lien, téléphone) | ‹ | Toutes les scènes | non |
| `scene/shell/SceneHeader.tsx:105` (téléphone) | ⋯ | Plus d'actions | non |
| `scene/shell/SceneHeader.tsx:143` (compact) | loupe | `{label} CTRL+K` | oui |
| `scene/shell/SceneBinder.tsx:159` | + | Nouvelle scène | oui |
| `scene/shell/SceneBinder.tsx:174` | ‹ ou × | `collapseLabel` | oui |
| `scene/shell/SceneBinderRail.tsx:35` | › | Ouvrir le classeur | oui |
| `scene/shell/SceneBinderRail.tsx:47` | + | Nouvelle scène | oui |
| `scene/shell/SceneToastRegion.tsx:128` | × | Fermer | non |
| `scene/shell/SceneViewBar.tsx:71` | A− | Réduire le texte | oui |
| `scene/shell/SceneViewBar.tsx:81` | A+ | Agrandir le texte | oui |
| `scene/shell/SceneShortcutsPopover.tsx:35` (tactile) | ? | ? RACCOURCIS | non |
| `graph/GraphToolbarUndoRedoButtons.tsx:37` | ↶ | Annuler CTRL+Z | oui |
| `graph/GraphToolbarUndoRedoButtons.tsx:48` | ↷ | Rétablir CTRL+Y | oui |
| `graph/GraphToolbarShortcutsButton.tsx:81` | ? | **absent** | Raccourcis du graphe |
| `graph/GraphSearchBar.tsx:183` | ← | Résultat précédent | non |
| `graph/GraphSearchBar.tsx:202` | → | Résultat suivant | non |
| `graph/SceneCanvasChrome.tsx:86` | − | Dézoomer | non |
| `graph/SceneCanvasChrome.tsx:95` | + | Zoomer | non |
| `graph/GraphToolFloatingShell.tsx:267` (panneaux d'outils) | × ou ✕ | `closeAriaLabel` | non |
| `graph/DialogueCostModal.tsx:72` | × | Fermer | oui |
| `graph/ContextDroppingRulesEditor.tsx:286` | ✕ | Supprimer règle pour… | non |
| `graph/ContextDroppingRulesEditor.tsx:379` | ✕ | Supprimer… | non |
| `graph/nodes/textCard/ChoiceRow.tsx:289` | × | Supprimer la réponse n | oui |
| `scene/script/ScriptResponses.tsx:386` | × | Supprimer la réponse n | oui |
| `scene/mechanics/MechanicChips.tsx:241` (rendu `:156`) | + | Ajouter une mécanique | oui |
| `scene/PlaceTintPicker.tsx:54` | pastille | nom de la teinte | oui |
| `scene/play/PlayCompact.tsx:67` | ↶ | Revenir d'un choix | non |
| `scene/play/PlayCompact.tsx:76` | ↺ | Rejouer la partie | non |
| `scene/play/PlayRail.tsx:169` | › | Replier l'état de la partie | non |
| `scene/rewrite/RewriteCard.tsx:169` | ‹ | `REWRITE_LABELS.previous` | non |
| `scene/rewrite/RewriteCard.tsx:175` | › | `REWRITE_LABELS.following` | non |
| `scene/SceneRemoveButton.tsx:13` (SceneLinkedEntries:87, SceneSheetDistribution:106) | × | `label` | non |
| `scene/SceneToneChips.tsx:104` | + | Ajouter un ton | non |
| `scene/slot/OptionsBar.tsx:82` | ‹ | Option précédente | non |
| `scene/slot/OptionsBar.tsx:106` | › | Option suivante | non |
| `scene/slot/OptionsBar.tsx:124` | trait | Afficher l’option n | non |
| `scene/lot/LotReviewActions.tsx:74` | ‹ K | Réplique précédente, touche K | non |
| `scene/lot/LotReviewActions.tsx:84` | J › | Réplique suivante, touche J | non |
| `context/ContextRulesEditor.tsx:92` | ● ou ○ | Activer/Désactiver… | oui |
| `context/ContextRulesEditor.tsx:100` | ↑ | Monter… | oui |
| `context/ContextRulesEditor.tsx:109` | ↓ | Descendre… | oui |
| `context/ContextRulesEditor.tsx:118` | ✕ | Supprimer… | oui |
| `context/ContextRulesEditor.tsx:438` | ✕ | Supprimer condition n | non |
| `context/ContextSuggestionsPanel.tsx:115` | ✓ | Accepter… | non |
| `context/ContextSuggestionsPanel.tsx:122` | ✕ | Ignorer… | non |

Cas limites non comptés : numéro de réponse du Script (`scene/script/ScriptResponses.tsx:309`, « Suivre la réponse n ») et profondeur 0/1/2 (`scene/lot/LotSetup.tsx:196`).
Hors scène ouverte : `SceneRow.tsx:213` ⋯, `CollectionDialogs.tsx:299`, `ExportLogsPanel.tsx:135`, `PasswordInput.tsx:84`, `VocabularyGuidesTab.tsx:81` (× **sans `aria-label`**).
Globaux, donc visibles aussi dans une scène : `shared/Toast.tsx:185` et `shared/NewVersionBanner.tsx:81` (×, sans `title`).

#### Point d'insertion proposé

Un écouteur unique, monté dans `scene/shell/SceneShell.tsx` (racine `scene-shell`, `:187`), et une seule bulle en portail.
- Écoute `pointerover` et `focusin` sur `document`, en capture : menus, popovers et fenêtres sont rendus dans `document.body`.
- Cible : un bouton ou lien dont le texte visible n'a aucun mot d'au moins deux lettres et qui porte un `aria-label`. Le nom affiché est l'`aria-label`.
- Au focus : seulement si `lastInteractionWasKeyboard()` (`utils/inputModality.ts`). ÉCHAP ferme. `pointer-events: none`. Rien au toucher.
- La même bulle peut servir à la raison d'une action inactive.

Risques :
1. Double bulle avec le `title` natif : retirer les `title` des boutons concernés. Des tests lisent `title` (`SceneStatusBar.test.tsx:511,526`, `Badge.test.tsx:12`, `DialogueLineField.test.tsx:406`, `e2e/scene-search-journey.spec.ts:124,186,204`) ; aucun ne vise un bouton de ce tableau.
2. Un bouton `disabled` ne prend pas le focus : ↶ ↷, A− A+, ‹ ›, ← → resteraient muets au clavier à leurs bornes. Les passer en `aria-disabled`, avec clic neutralisé.
3. Boutons de carte en `tabIndex=-1`, atteints par la chaîne de champs (`scene/fieldChain.ts`, qui ignore `disabled`) : à vérifier dans l'app.
4. Zoom du canvas et défilement : position par `getBoundingClientRect`, fermeture au déplacement.
5. Survol fréquent sur React Flow : sortir tôt si la cible n'est pas dans un bouton.
6. Le « ? » du graphe a déjà sa bulle : lui donner un `aria-label` et l'exclure, ou retirer sa bulle propre.

Alternative : un composant `IconButton` commun. Plus explicite, mais environ 25 fichiers à modifier et un oubli reste possible.
Test d'inventaire dans les deux cas : parcourir l'AST de `scene/`, `graph/` et `context/`, et refuser un bouton sans mot visible ni `aria-label`.

## 3. Messages d'erreur

Relevé du 2026-12-27 sur la branche `claude/story-11-3-1aa2ad`, par lecture du code. Rien n'a été vu dans l'application :
ni serveur, ni navigateur. Seuls les messages du schéma Unity ont été obtenus en exécutant le validateur (~23 documents).

- Chemins relatifs à la racine ; `FE/` = `frontend/src/`.
- **C** = dit la cause vraie, **G** = donne un geste, **I** = montre un détail interne (trace, `str(e)`, chemin, clé, champ JSON, code). `gEM` = `getErrorMessage`.
- « rien » = à garder. Les lignes marquées (déduit) n'ont pas été reproduites.
- Montage vérifié par le graphe d'imports depuis `main.tsx` : tous les composants cités sont atteints. **Exclu car jamais appelé** : `handleSave` de `FE/hooks/useDialogueLoader.ts:373-432` (`requestSave` n'a aucun appelant ; textes « Dialogue sauvegardé… », « Sauvegarde déjà en cours… », « Chargement du dialogue en cours… »).

### 0. Ce qui abîme le plus de messages d'un coup

| # | Endroit | Effet | À changer |
|---|---|---|---|
| T1 | `FE/types/errors.ts:86-103` | Ajoute à tout message les `details` texte en « clé: valeur » : `field: unity_dialogues_path`, `document_id: …`, `job_id: …`, champs Pydantic avec texte anglais. **Aussi en production.** | Ne plus les ajouter |
| T2 | `FE/types/errors.ts:121-144` | En développement : `[Type: …]`, ` - str(e)`, `[Code: …]` | Les envoyer à la console |
| T3 | `FE/types/errors.ts:57, 155, 166` | « Vérifiez que le backend est démarré et accessible. » : geste impossible pour un auteur | « Serveur injoignable. Vérifier la connexion, puis réessayer. » |
| T4 | `FE/types/errors.ts:44, 48` | « Délai d'attente dépassé. La requête a pris trop de temps (sauvegarde volumineuse ou serveur occupé) — réessayez dans un instant. » : parle de sauvegarde pour toute requête | « Le serveur n'a pas répondu à temps. Réessayer dans un instant. » |
| T5 | `FE/types/errors.ts:9-12` | `dialogue_access_denied` = « Vous n'avez pas la permission de modifier ce dialogue. », même pour une lecture, un export ou une suppression | « Droits insuffisants sur cette scène. Demander l'accès à son propriétaire. » |
| T6 | `FE/types/errors.ts:62-64` | `detail` brut : « Not Found », « Method Not Allowed » (404/405 de routage) | Passer par la phrase de repli |
| T7 | `FE/types/errors.ts:159` | « {repli} (erreur 502) » | Repli seul + « Réessayer dans un instant. » |
| T8 | `FE/types/errors.ts:160, 168` | `error.message` brut (bug JS, texte d'axios) | Repli |
| T9 | `core/errors.py:9`, `api/main.py:256-258, 301-303, 358` | « Une erreur interne s'est produite » remplace en production **tous** les messages des 500 `INTERNAL_ERROR` : ni cause, ni geste | « Le serveur a rencontré une erreur. Réessayer ; si elle revient, prévenir l'administrateur. » |
| T10 | `api/main.py:164-216` | « Erreur de validation des données » + champs Pydantic en anglais (via T1) | « Demande refusée : une valeur n'est pas acceptée. » ; garder les champs dans `details` pour les formulaires qui les lisent (`useUserAccounts`) |
| T11 | `api/exceptions.py:144-146` | « {Type} introuvable (ID : {id}) » | « {Type} introuvable. » ; l'ID reste dans le journal |
| T12 | `api/main.py:255` | `HTTPException(detail=str(exc))` recopie des exceptions internes (voir §11) | Phrases écrites |

### 1. Contexte et estimation d'une réplique

| Texte | Où | Déclencheur | C | G | I | Verdict |
|---|---|---|---|---|---|---|
| APERÇU INDISPONIBLE | `FE/components/scene/shell/SceneContextDrawer.tsx:204-207` ; erreur perdue dans `FE/hooks/useScenePromptPreview.ts:62-65, 70-72` | Toute panne de `POST /graph/prompt-preview` (`api/routers/graph_cost.py:311-363`) : 403 invité, 500 pour **toute** autre exception, réseau, délai. **Même texte** quand la scène n'a aucune réplique (`!preview.targetId`) | non | non | non | **à changer** : « Aperçu indisponible : {cause}. » + bouton « Réessayer ». Sans réplique : « Aucune réplique : écrire ou générer la première pour voir le contexte envoyé. » (pas une panne, pas de Réessayer) |
| Estimation « — », « Voir le prompt complet » grisé sans raison | même fichier `:322, 194` | idem | non | non | non | **à changer** : suit la ligne ci-dessus ; `title` « Aperçu indisponible » |
| « Aperçu du prompt indisponible » + `str(e)` en dev, remplacé par T9 en production | `api/routers/graph_cost.py:353-363` | `except Exception` avale aussi `AuthorFacingError` et `ValueError` | non | non | dev | **à changer** : laisser passer `AuthorFacingError`/`HTTPException`, garder un 500 pour le reste. Sinon le front ne peut rien dire de mieux que T9 |
| « Erreur lors de l'estimation de coût » + `str(e)` en dev | `api/routers/graph_cost.py:197-208` | idem, `estimate-cost` | non | non | dev | **à changer** : même geste ; l'emplacement et la barre d'état se contentent de ne rien afficher |
| « Prévisualisation impossible : {gEM} » | `FE/components/settings/SettingsModelsSection.tsx:127` | `POST /context/preview` (500) | selon T | non | dev | rien (le bouton Prévisualiser reste ; corrigé par T1 à T9) |

### 2. Lots

| Texte | Où | Déclencheur | C | G | I | Verdict |
|---|---|---|---|---|---|---|
| « Estimation indisponible : {message} » + bouton grisé « Estimation indisponible » | `FE/components/scene/lot/LotEstimate.tsx:87-91, 140` ; `FE/store/sceneLot/preview.ts:56-59` | `POST` d'aperçu en 4xx/5xx, réseau, délai | selon T | **non** | T | **à changer** : garder la phrase, ajouter « Réessayer » (`refreshPreview` existe déjà dans le store) |
| « Lot : SceneLot introuvable (ID : …) » | `api/routers/scene_lots.py:106, 407` | 404 : lot expiré ou d'un autre compte | non | non | **oui** | **à changer** : `_RESOURCE = "Lot"` → « Lot introuvable. » |
| « Un autre auteur a un lot en cours sur cette scène : attendez qu'il finisse. » | `scene_lots.py:440` | 409 | oui | oui | non | rien |
| « Cette scène a déjà un lot : reprenez-le ou abandonnez-le. » / « Ce lot est déjà en cours de traitement » | `scene_lots.py:457, 423` | 409 ; le front adopte le lot (`launches.ts:46-58`) | oui | oui | non | rien |
| « Ce lot a été abandonné : il ne se reprend plus. » | `scene_lots.py:666` | 409 | oui | non | `job_id` via T1 | rien (T1) |
| « Ce lot appartient à un autre dialogue. » | `:673` | 422 | oui | non | `job_id`, `dialogue_id` via T1 | rien (T1) |
| « La portée réponse ou réplique demande un parent (parent_node_id). » / « …l'index de la réponse (choice_index). » | `:563, 568` | 422, ne vient que d'un bug du front | non | non | **oui** | **à changer** : « Choisir une réplique pour cette portée. » / « Choisir une réponse pour cette portée. » |
| « Aucun emplacement à écrire. » | `:690` | 422 | oui | non | non | rien (le bouton est déjà fermé) |
| « Maximum {n} emplacements par lot » | `:693` | 422 | oui | non | non | **à changer** : « Lot trop grand : {n} suites au plus. Réduire la portée ou la profondeur. » |
| « Des emplacements sont déjà écrits ou inconnus : relancez l'aperçu. » / « Ces suites sont déjà en cours de génération : relancez l'aperçu. » | `:701, 708` | 422 ; le front relance l'aperçu tout seul (`launches.ts:67`) | oui | faux geste | non | **à changer** : « Des suites ont été écrites entre-temps. Le compte est refait : relancer le lot. » |
| « Un parent du lot n'a pas de requête de génération. » | `:718` | 422, bug du front | non | non | jargon | **à changer** : « Le lot n'a pas pu être préparé. Relancer l'estimation. » |
| « Arrêté sur une erreur : {message} » + « Reprise : … » | `FE/utils/sceneLotModel.ts:338` ; `scene_lots.py:539` | Panne du lot ; phrase de `describe_generation_error` | oui | oui (Reprendre) | non | rien |
| Erreur d'une suite : phrase, sinon **nom de la classe d'exception** | `scene_lots.py:523` | `message or type(exc).__name__` : le repli ne sert jamais, le message n'est jamais vide | oui | non | non en pratique | rien |
| `pollError` = gEM | `FE/components/scene/lot/LotProgress.tsx:144` ; `launches.ts:116, 131` | Interrompre / abandonner / suivre en échec | selon T | non | T | **à changer** : préfixer « Lot non interrompu : » / « Lot non abandonné : » |
| « Réplique non validée : elle reste À VALIDER. » | `FE/utils/sceneLotModel.ts:162` | `keepOption` n'a pas pu enregistrer | non | non | non | **à changer** : « Réplique non validée : la scène n'a pas pu être enregistrée. Réessayer. » |
| Budget : `BudgetReachedNotice` | `FE/components/graph/BudgetReachedNotice.tsx:18` | 429 `QUOTA_EXCEEDED` | oui | oui | non | rien, **modèle à suivre** |

#### Lot « Générer depuis la sélection » (menu de sélection du Graphe)

| Texte | Où | C | G | I | Verdict |
|---|---|---|---|---|---|
| « L'annulation n'a pas atteint le serveur : le lot continue. » | `FE/store/batchNodeGenerationJobStore.ts:118` | oui | non | non | **à changer** : ajouter « Réessayer l'annulation. » |
| « Lot introuvable : expiré ou supprimé côté serveur » | `FE/store/batchJobPolling.ts:28` | oui | non | non | **à changer** : « Lot introuvable : le serveur ne le garde qu'une heure. Relancer le lot. » |
| « {message}\nSes répliques ne sont pas perdues : le serveur les garde une heure. » + « Reprendre le suivi » | `batchNodeGenerationJobStore.ts:171-176` | oui | oui | non | rien |
| « Génération interrompue par un redémarrage du serveur (…). « Reprendre » relance les restants. » | `:194` | oui | oui | non | rien |
| « Erreur génération batch » | `:227` | non | non | jargon | **à changer** : « Le lot s'est arrêté sur une erreur. Relancer les répliques restantes. » |
| « Moins de 2 parents sélectionnés » / « Sélectionnez au moins 2 nœuds » | `FE/hooks/useBatchGenerateFromNodes.ts:430, 484` | oui | oui (2e) | non | **à changer** (1re) : « Sélectionner au moins 2 répliques. » |
| « Lot terminé pour « X » : rouvrez ce dialogue… », « Le lot de « X » attend… », « Un lot lancé plus tôt… », « Lot arrêté : vous avez quitté le dialogue… » | `:154, 409, 419, 384` | oui | oui | non | rien |
| « Nœud introuvable » (ligne de rapport) | `:289` | oui | non | non | rien |
| « Utilisez la boucle client generate-node pour N < {n} » | `api/routers/graph_generation.py:475` | non | non | **oui** | **à changer** : « Lot trop petit pour ce mode. » (jamais vu tant que le front choisit bien) |
| « Aucun choix disponible… », « Tous les choix sont déjà connectés. Aucun nœud à générer. », « Index de choix invalide: {n}. » | `services/graph_node_orchestrator.py:454, 535, 559, 683` | oui | non | non sauf `:683` | **rien**, attention : `useBatchGenerateFromNodes.ts:361-364` reconnaît « déjà connectés », « aucun choix », « aucun nœud à générer » **dans le texte**. Ne pas les reformuler sans y mettre un code |

### 3. Export Unity

| Texte | Où | Déclencheur | C | G | I | Verdict |
|---|---|---|---|---|---|---|
| « Le chemin Unity dialogues n'est pas configuré.\n\nfield: unity_dialogues_path » | `services/unity_persisted_document_io.py:31-37`, `api/utils/document_paths.py:28` ; affiché par `useUnityExport.ts:51`, Santé, et **toute** lecture ou écriture de scène | `configuration_service.py:240-272` rend `None` : dossier `Assets/Dialogue` absent et non créable, pas un dossier, non inscriptible ou non lisible. Aucun réglage n'existe | **faux** | **non** | **oui** | **à changer**, message et code (`SCENES_FOLDER_UNAVAILABLE`) : « Le serveur n'accède plus au dossier des scènes. Réessayer dans un instant ; si l'erreur revient, prévenir l'administrateur. » Pour l'export : « Export impossible : le serveur… » |
| « Le chemin Unity n'est pas disponible (unity_dialogues_path). Vérifiez la configuration du projet. » | `FE/utils/graphApiErrors.ts:9-10`, `useBatchUnityExport.ts:127` ; détection par le texte `:44` | idem, lot de l'Accueil ; suivi d'un second toast « Export batch annulé » | faux | **impossible** | **oui** | **à changer** : même phrase ; détecter par le code, et ne plus dire « annulé » |
| « Chemin Unity non configuré » | `api/routers/graph_node_history.py:45` | avalé par le front (repli « Le prompt enregistré n'a pas pu être lu ») | – | – | – | rien (invisible) |
| « Erreurs de validation détectées — corriger avant export » | `FE/utils/graphApiErrors.ts:6-7` ; `useUnityExport.ts:48`, `useDialogueBatchActions.ts:192` | schéma refusé | non | vague | non | **à changer** : « Export refusé : {n} erreur(s) à corriger, listées dans le panneau. » |
| « Aucun nœud à exporter » | `useUnityExport.ts:40` | scène vide | oui | non | non | **à changer** : « Scène vide : écrire au moins une réplique avant d'exporter. » |
| « Erreur schéma Unity : champ 'x' — {anglais jsonschema} » | `services/unity_schema_error_formatter.py:64-96`, `services/unity_schema_validator.py:30-51` | tout écart au schéma ; exemples réels plus bas | non | non | **oui** | **à changer**, voir la table des phrases |
| « Erreur schéma Unity : champ requis 'choiceId' manquant (…) » | même fichier | ne sort jamais à l'export (identifiants ajoutés) | – | – | oui | rien (inatteignable) |
| « Format attendu : Attribut+Compétence:DD (ex. Sociabilité+Rhétorique:8)… Valeur reçue : « … » … » | `:19-53` | test mal formé | oui | oui | non | rien |
| « RepPalier est calculé à la volée… ne le stockez pas dans dialogueFlags. » | validateur | flag réservé | oui | oui | nom JSON | **à changer** : « RepPalier est calculé par le jeu : le retirer des flags de la scène. » |
| « ✗ N erreurs détectées », « N erreurs de schéma détectées » | `SchemaValidationPanel.tsx:64-68, 119` | verdict | oui | non | non | rien pour le compte ; voir les deux lignes suivantes |
| Une **panne** s'affiche « 1 erreur de schéma détectée » | `FE/hooks/useSchemaValidationPanel.ts:62-70` | réseau, 5xx, 403 pendant « Validation schéma » | **faux** | non | T | **à changer** : état « Vérification impossible : {cause}. » + « Réessayer », sans compte d'erreurs |
| Ligne cliquable, `title` « Cliquer pour localiser le nœud » | `SchemaValidationIssueList.tsx:39-50`, `useGraphToolbar.ts:456-474` | `<li onClick>` : ni bouton ni clavier ; `focusNode` seul, sans effet visible en Script et Jouer | – | cassé | – | **à changer** : bouton « aller à » si `node_id`, par `revealSceneNode` |
| « EXPORT : VÉRIFICATION IMPOSSIBLE » + gEM | `FE/components/scene/shell/sceneHealth.ts:49`, `health/HealthFooter.tsx:85-89` | panne | oui | le bouton « Vérifier l'export Unity » reste | T | rien (T1 à T9) |
| Liste de 5 messages bruts dans Santé | `HealthFooter.tsx:72-84` | schéma refusé ; `checkUnityExport.ts:16` jette `structured_errors` | non | **pas d'« aller à »** | oui | **à changer** : lignes `ProblemRow` + « aller à » |
| « Le dialogue Unity contient des erreurs de validation » + liste | `services/unity_export_rendering.py:106`, `dialogue_exports.py:95` | téléchargement d'un dialogue refusé, sans `node_id` | oui | non | oui | **à changer** : rendre aussi `structured_errors` (avec `document_id`) dans `details` |
| « Archive refusée : {n} dialogue(s) avec des erreurs de validation » | `services/unity_dialogue_download_service.py:119` | ZIP | oui | non | liste « id : anglais » | **à changer** : « Archive refusée : {n} scène(s) à corriger. » |
| « Fichier JSON illisible : {exc} » | `services/unity_export_rendering.py:83` | fichier abîmé | oui | non | **trace JSON anglaise** | **à changer** : « Le fichier de cette scène est abîmé. Récupérer la scène dans Réglages › Sauvegardes. » |
| « Scène introuvable (ID : …) » | `dialogue_exports.py:91` | 404 | oui | non | id | T11 |
| « Vous n'avez pas la permission de modifier ce dialogue. » | `dialogue_exports.py:72-75` | 403 d'une lecture ou d'un export | **faux** | non | non | T5 |
| « Erreur lors de l'export Unity » | `dialogue_exports.py:106` | 500 | non | non | non | T9 |
| « Scène {id} introuvable » ; « Erreur de lecture disque: {exc} » ; `str(exc)` | `services/batch_export_service.py:46-51` | lot | oui | non | **chemin du fichier** | **à changer** : « Scène introuvable : elle a été supprimée. » ; « Le fichier de cette scène ne se lit pas sur le serveur. Réessayer ; si l'erreur revient, prévenir l'administrateur. » |
| « Sélectionnez au moins un dialogue à exporter » / « …à valider » | `useBatchUnityExport.ts:87`, `useBatchDialogueValidation.ts:93` | sélection vide | oui | oui | non | rien |
| « Export batch terminé : … prêts à télécharger, N échecs » en toast **success** | `FE/utils/batchExportLabels.ts:4-18`, `useBatchUnityExport.ts:149` | fin de lot | non | non | non | **à changer** : ton « warning » dès un échec ; « N scènes refusées : voir la liste. » |
| « {id} : {première erreur} » | `graphApiErrors.ts:43-49` | barre de sélection | non | non | oui | **à changer** : titre de la scène, bouton « aller à » (`openFromValidationReport` sait ouvrir une scène sur un nœud) |
| Erreur d'aperçu dans la fenêtre **et** en toast | `useBatchExportPreview.ts:31-33` | toute panne | T | non | T | **à changer** : fenêtre seule |
| « Refusé par le schéma Unity : N erreurs » | `ExportPreviewModal.tsx:57-70` | aperçu de lot ; lignes de texte seulement | oui | non | oui | **à changer** : « aller à » |
| « Erreur téléchargement : … » | `useDialogueBatchActions.ts:195` | panne | T | non | T | **à changer** : « Téléchargement impossible : {cause}. » |
| « Validation batch annulée », « Validation : N OK, N erreur(s) », « Validation interrompue par un redémarrage du serveur. Relancez-la… » | `useBatchDialogueValidation.ts:129-146`, `batchValidationJobStore.ts:101-127` | validation par lot | oui | oui (3e) | non | rien |
| « Erreur polling validation batch », « Erreur validation batch » | `batchValidationJobStore.ts:87, 120` | panne du suivi | non | non | jargon | **à changer** : « Validation interrompue : le serveur ne répond plus. La relancer. » |
| « Erreur : {gEM} » | `ExportLogsPanel.tsx:125`, `:71` | journal d'export | T | non | T | **à changer** : « Journal d'export illisible : {cause}. » + « Réessayer » |
| Détail d'un export : `errors[]`, « Warnings GDD », « Dialogue ID », `validation_status` | `ExportLogsPanel.tsx:213-250` | anciens messages gardés tels quels | non | non | oui | **rien** : journal daté ; les nouveaux messages y entreront |
| « Aucun dialogue sélectionné », « Erreur lors de l'export PNG: … », « …SVG: … », « Erreur lors de l'auto-layout: … » | `useGraphToolbar.ts:225-265`, `utils/graphExport.ts:55, 95` (« Élément ReactFlow introuvable dans le DOM ») | image du graphe | non | non | **oui** | **à changer** : « Image non exportée. Ouvrir le Graphe, puis réessayer. » ; « Rangement impossible. Réessayer. » |
| « Impossible de charger le schéma » | `UnitySchemaReferencePanel.tsx:32` | panne | non | non | T | rien (secondaire) |

#### Messages réels du schéma et phrases proposées

Écrire la phrase à partir de `error.validator` + dernier segment du chemin. La réplique est déjà nommée par la ligne et « aller à ».

| Obtenu | Proposé |
|---|---|
| champ 'nodes' — [] should be non-empty | Scène vide : écrire au moins une réplique. |
| champ '0' — 'text' is a required property | Une réponse n'a pas de texte : l'écrire ou la supprimer. |
| champ 'condition' — 'startState == 1' does not match '^(NOT )?…$' | Condition non reconnue : « startState == 1 ». Choisir un flag du catalogue, avec NOT devant pour l'inverse. |
| champ 'minValue' — 500 is greater than the maximum of 100 | Valeur trop grande : 500, 100 au plus. |
| champ '0' — {'kind': 'flag_bool', …} is not valid under any of the given schemas | Une condition ou un effet de réponse est incomplet : le refaire dans Mécaniques. |
| tout autre validateur | Une valeur de cette réplique n'est pas acceptée par Unity ({libellé du champ}). |

### 4. Suppression et récupération

| Texte | Où | C | G | I | Verdict |
|---|---|---|---|---|---|
| « Supprimer le dialogue « X » ? [Les modifications non sauvegardées seront perdues.] Cette action est irréversible. » | `FE/utils/dialogueDeletion.ts:5-8` ; appelé par `SceneSheetMenu.tsx:167` et `DialogueListContextMenu.tsx:93` ; test `SceneSheetMenu.test.tsx:498` | **faux** | non | non | **à changer** : « Supprimer le dialogue « X » ? Récupérable dans Réglages › Sauvegardes, dans l'état de la dernière sauvegarde (chaque nuit à 4 h). Ce qui a été écrit depuis sera perdu. » ; si aucune archive ne contient la scène : « Aucune sauvegarde ne la contient encore : elle sera perdue. » Récupération : `services/scene_recovery_service.py:187`, tout compte non invité ; archives 14 jours + 6 mois |
| « Suppression impossible : {gEM} » | `SceneSheetMenu.tsx:174`, `SceneHome.tsx:304` | T | non | T | rien (T1, T5, T9) |
| 403 à la suppression | `api/routers/documents.py:94` | faux (« modifier ») | non | non | T5 ; phrase propre : « Seul le propriétaire de la scène ou un administrateur peut la supprimer. » |
| « Le template « X » sera retiré définitivement. » | `TemplateCatalog.tsx:189` | presque | non | non | **rien** pour l'auteur : l'archive le contient, mais seul l'administrateur peut l'en tirer à la main |
| « La voix « X » sera retirée définitivement. Une scène qui la choisit génèrera sans profil. » | `VoiceEditor.tsx:349` | idem | – | non | rien |
| « Supprimer le modèle « id » ? » | `LlmModelsPanel.tsx:126` | oui | – | id | rien (administration) |

### 5. Enregistrer, ouvrir, créer une scène

| Texte | Où | Déclencheur | C | G | I | Verdict |
|---|---|---|---|---|---|---|
| ÉCHEC D'ENREGISTREMENT + détail (`lastSaveError`, sinon « Le serveur a refusé l'enregistrement. ») | `FE/utils/graphSaveStatus.ts:34-50, 75-82`, `saveErrors.ts:42-52` | PUT refusé | selon T | non | T | **à changer** le repli : « Enregistrement refusé par le serveur. Modifier la scène relance l'enregistrement ; si l'échec revient, prévenir l'administrateur. » (un refus n'est pas relancé seul, `useDialogueLoader.ts:320-360`) |
| HORS LIGNE — MODIFICATIONS GARDÉES / — NON ENREGISTRÉ, et leurs détails | `graphSaveStatus.ts:37-47` | coupure | oui | oui | non | rien |
| « Ce navigateur ne garde pas de copie locale de vos modifications : … » | `useDialogueLoader.ts:26-27` | IndexedDB coupé | oui | non | non | rien |
| « Ce dialogue a été supprimé : les modifications du graphe ne sont plus enregistrées. Ouvrez un autre dialogue. » | `documentSaveErrors.ts:1` | 404 au PUT | oui | incomplet | non | **à changer** : « Cette scène a été supprimée : rien ne s'enregistre plus. La récupérer dans Réglages › Sauvegardes, ou en ouvrir une autre. » |
| « Sauvegarde automatique échouée: {gEM} » | `useDialogueLoader.ts:165, 309-312` | PUT refusé | T | non | T | **à changer** : « Scène non enregistrée : {cause}. » |
| « Sauvegarde automatique suspendue (serveur inaccessible) » | `useDialogueLoader.ts:310` ; repérée par le **texte** de gEM (`:299-301`, « connexion au serveur », « connecter au serveur ») | presque jamais, `isNetworkSaveError` sort avant | oui | non | non | **à changer avec T3** : tester l'erreur, pas la phrase, sinon la nouvelle phrase casse ce test |
| « Impossible de sauvegarder avant changement: {gEM} » | `useDialogueLoader.ts:143` | ouvrir une autre scène avec un PUT refusé | T | non | T | **à changer** : « Scène non enregistrée, l'autre n'a pas été ouverte : {cause}. » |
| gEM seul au chargement | `useDialogueLoader.ts:279` | GET du document en échec | T | non | T | **à changer** : « Scène non ouverte : {cause}. » |
| « Scène illisible (ID : {id}) : son fichier n'est pas un dialogue JSON » + `str(e)` | `api/routers/documents.py:200` | fichier abîmé | oui | non | **oui** | **à changer** : « Le fichier de cette scène est abîmé. Récupérer la scène dans Réglages › Sauvegardes. » (déduit : possible pour un compte non invité) |
| « Le fichier de cette scène est illisible. » | `api/main.py:335` | métadonnées illisibles | oui | non | non | **à changer** : même phrase |
| « Erreur lors de la lecture/l'écriture/la suppression du document », « …du layout », « …du journal d'édition » | `documents.py:207, 262, 339, 521, 605, 764, 824` | 500 | non | non | dev | T9 |
| « Seul le document canonique est accepté (schemaVersion, nodes)… », « La fiche de scène (scene) doit être un objet ou null. », `refused.message` | `documents.py:651, 665, 683` | bug du front | non | non | **oui** | **à changer** : « Enregistrement refusé : la scène envoyée est incomplète. Recharger la page. » |
| « Cette scène est introuvable ou a été supprimée. » / invité : « …, ou demande un compte. » | `SceneShell.tsx:54-56` | adresse morte | oui | non | non | **à changer** (1re) : ajouter « La chercher dans Réglages › Sauvegardes si elle a été supprimée. » |
| « Les scènes n'ont pas pu être lues. » (deux fois) | `SceneHome.tsx:253-257`, `SceneBinder.tsx:202-206` | liste en échec | non | **non** | non | **à changer** : « Les scènes n'ont pas pu être lues : {cause}. » + « Réessayer » |
| « La saisie en cours n'a pas pu être enregistrée : aucune scène n'a été créée. » | `useNewScene.ts:32` | PUT préalable refusé | oui | non | non | **à changer** : ajouter « Attendre l'enregistrement, puis réessayer. » |
| « Création refusée : ce compte ne peut pas créer de scène. » | `useNewScene.ts:30` | 403 | oui | non | non | rien |
| « Création impossible : {gEM} » | `useNewScene.ts:73` | autre | T | non | T | rien (T) |
| « Impossible de sauvegarder l'acceptation. Réessayez. » | `pendingReplySlice.ts:35` | PUT en échec | non | oui | non | **à changer** : « Réplique non gardée : la scène n'a pas pu être enregistrée. Réessayer. » |
| « L'acceptation du nœud {id} dans « X » n'a pas pu être enregistrée. » | `:38` | scène quittée | oui | non | id | **à changer** : « Une réplique gardée dans « X » n'a pas pu être enregistrée. Rouvrir la scène et la garder à nouveau. » |
| « N nœuds supprimé(s), N échec(s): id (nœud introuvable) » | `useBatchOperations.ts:46-51` | suppression partielle | oui | non | ids | **à changer** : « N répliques supprimées ; N n'étaient plus dans la scène. » |
| « Erreur lors de la validation: {gEM} » | `useBatchOperations.ts:91` | panne | T | non | T | **à changer** : « Validation impossible : {cause}. » |
| `alert` « Impossible de sauvegarder le marquage intentionnel: l'espace de stockage est plein. » | `uiSlice.ts:275, 300` | localStorage plein | oui | non | non | **à changer** : « Cycle non marqué : le stockage du navigateur est plein. Vider les données du site, puis réessayer. » (déduit) ; toast au lieu d'`alert` |
| Santé › Lore, Cycles : **échec muet** | `useSceneCheckRequest.ts:25-29` (`void validate…()`), `GraphValidationPanel.tsx:146-162` | panne de validation | non | non | non | **à changer** : toast « Vérification impossible : {cause}. » |
| MODIFICATIONS NON ENREGISTRÉES RETROUVÉES… | `JournalRecoveryBanner.tsx` | journal local | oui | oui | non | rien |
| Écrans d'arrêt et de téléchargement manqué | `AppErrorBoundary.tsx:77-202` | bug, réseau | oui | oui | non | rien |

### 6. Générer, réécrire, relire, discuter, rechercher

| Texte | Où | C | G | I | Verdict |
|---|---|---|---|---|---|
| Phrases du modèle (délai, saturé, indisponible, refusé, coupée, inutilisable) | `core/llm/errors.py:27, 81-90`, `services/generation_stream.py:44-50, 535-560` | oui | oui (sauf délai) | non | rien |
| « Tous les providers LLM sont indisponibles » | `core/llm/errors.py:102` | masquée par `provider_failure` (déduit) | – | anglais | rien |
| « ÉCHEC · {raison} » + message + « Réessayer » | `WriteSlot.tsx:640-690`, `slotModel.ts:13-24` | oui | oui | non | rien |
| REQUÊTE REFUSÉE + gEM ; gEM seul sous l'emplacement | `writeSlot/jobs.ts:237, 240` | T | oui | T | rien (T) |
| « Connexion au serveur perdue. » | `writeSlot/jobs.ts:44` | oui | oui (Réessayer) | non | rien |
| « La réponse visée a changé : rien n'a été généré. » | `writeSlot/model.ts:166` | oui | non | non | rien |
| « Cette suite est déjà en cours de génération : rien n'est relancé. » | `:169` | oui | – | non | rien |
| « Rien à écrire sur cette réplique » | `slotModel.ts:38` | oui | non | non | rien (information) |
| « Génération refusée : ce dialogue ne vous est pas ouvert en écriture. » | `graph_router_helpers.py:62` ; masquée par T5 hors `modelRequestError` | oui | non | non | rien |
| Issue ou choix : « …(target_outcome) ou passez par generate-node. », « …passe par generate-node. » | `graph_generation_stream.py:109-115` | non | non | **oui** | **à changer** : « Choisir l'issue à écrire. » / « Générer les réponses une par une. » (ne vient que d'un bug du front) |
| « Erreur lors de la génération de nœud » + `str(e)` dev | `graph_generation.py:433` | non | non | dev | T9 |
| « Modèle non supporté pour la génération Unity (structured output requis). Modèles autorisés: … », « max_completion_tokens doit être au minimum… », « max_context_tokens… » | `services/opening_request.py:76-151` ; sortent par T10 + T1 | oui | non | **noms de champs, anglais** | **à changer** : « Ce modèle ne sait pas écrire de réplique. En choisir un autre dans Réglages › Modèles. » ; « Longueur maximale : entre 100 et {n} tokens (Réglages). » |
| « Au moins un personnage doit être sélectionné pour générer un dialogue Unity » | `opening_request.py:136` | oui | oui | non | rien |
| « Quand 'Nombre max de choix' est vide (libre), le nœud doit avoir entre 2 et 8 choix, mais… », « Nœud 'x': … », « Aucune variante générée par le LLM » | `unity_dialogue_generation_service.py:226-368`, `unity_node_validation_service.py:44-95` | oui | non | jargon | **à changer** : « Le modèle a rendu {n} réponse(s) au lieu de {attendu}. Réessayer. » / « Le modèle n'a rien rendu. Réessayer. » |
| « {Sujet} a échoué. », « Connexion perdue : … La demande a pu être facturée. », « Le modèle n'a pas répondu à temps. … », « Budget atteint : … n'est pas partie. » | `conversationErrors.ts:33-42` | oui sauf 1re | bouton à côté sauf Réécrire et budget | non | rien ; la carte Réécrire garde « ↵ RELANCER » |
| « Erreur lors de la vérification du budget. La génération a été bloquée pour protéger votre budget. » | `cost_governance.py:35` | oui | non | dev | **à changer** : « Budget illisible : rien n'a été lancé. Réessayer ; si l'erreur revient, prévenir l'administrateur. » |
| « Budget dépassé (x%) : attendez le mois prochain ou demandez à l'administrateur de relever votre quota » | `cost_governance_service.py:85` | oui | oui | non | rien |
| Repli « Monthly quota reached » | `cost_governance.py:168`, `graph_router_helpers.py:120` | – | – | anglais | **à changer** : « Budget mensuel atteint. » (inatteignable aujourd'hui) |
| « Trop de requêtes. Limite : N requêtes par N secondes. » | `rate_limiter.py:87` | oui | non | non | **à changer** : « Trop de demandes en même temps. Réessayer dans {N} secondes. » |
| Recherche de fiches : 5 raisons de repli | `FE/store/sceneSearchStore.ts:62-68` | oui | le bouton de recherche reste | non | rien |
| « Vous ne pouvez pas lancer de recherche. » | `sceneSearchStore.ts:100` | non | non | non | **à changer** : « Recherche refusée : le droit de modifier la scène est nécessaire. Le demander à son propriétaire. » |
| BUDGET MENSUEL ATTEINT · 100 % (quota illisible) | `SceneContextSearch.tsx:140` | oui | non | non | rien |
| « Les fiches n'ont pas pu être vérifiées. », « Le contexte n'a pas pu être construit. » | `context_select.py:98, 139` | non (T9 en production) | non | non | T9 |
| « Scène vide : rien à relire. » | `graph_scene_review.py:76` | oui | – | non | rien |
| ReviewError = phrase de `modelRequestError` | `ReviewRun.tsx:56-68` | oui | bouton Relire à côté | non | rien |
| Discussion et Demander : ÉCHEC · PAS DE RÉPONSE, LIMITE ATTEINTE, POURQUOI ? INDISPONIBLE, lecture seule | `discussionLabels.ts:18-55`, `askLabels.ts:49-59` | oui | oui | non | rien |
| « Les extraits n'ont pas pu être préparés. Rien n'a été envoyé. » | `askLabels.ts:51`, `AskDrawer.tsx:190` | non | non | non | **à changer** : ajouter « Réessayer » |
| « Type de sujet inconnu : 'x' », « Écran inconnu : 'x' », « Modèle inconnu ou non configuré : 'x' », « Le filtre node_id exige dialogue_id. » | `ai_conversation_service.py:206, 252`, `ai_conversation_subjects.py:288`, `ai_conversations.py:255` | non | non | **repr** | **à changer** (modèle seul) : « Modèle « x » indisponible. En choisir un autre dans Réglages › Modèles. » ; les autres : bug du front, rien |
| Profil d'auteur introuvable / sans texte / indisponible : « la génération part sans profil. » | `sceneProfileStore.ts:41-45, 111`, `SceneProfileField.tsx:29-37` | oui | non | non | rien ; « Profils indisponibles pour le moment. » (`:32`) → « Profils illisibles : la génération partira sans profil. » **à changer** |
| Textes sans place | `unplacedLabels.ts:5-14` | oui | oui (Copier) | non | rien |
| « Aucun prompt enregistré… » / « Le prompt enregistré n'a pas pu être lu. … » | `useNodePrompt.ts:24-25` | oui | – | non | rien |

#### Panneaux de vérification du Graphe

| Texte | Où | Verdict |
|---|---|---|
| gEM seul, bouton de lancement au-dessus | `GraphAiSlopPanel.tsx:80`, `GraphContextDroppingPanel.tsx:60`, `GraphQualityLlmPanel.tsx:53`, `FlowSimulationPanel.tsx:100` | rien (T1 à T9 ; le geste est le bouton) |
| « Erreur : {gEM} » | `ContextDroppingRulesEditor.tsx:63, 76, 144` | **à changer** : « Règles non lues / non enregistrées : {cause}. » |
| « Échec de l'évaluation qualité LLM : {exc} » | `graph_quality.py:331` | **à changer** : retirer `{exc}` ; en production T9 le masque déjà |
| « Fichier de règles illisible : {exc} », « Erreur lors de la sauvegarde des règles : {exc} » | `api/routers/validation_rules.py:44, 70` (422, **donc non masqué en production**) ; `{exc}` vient de `context_dropping_rules_service.py:70`, qui cite le **chemin du fichier** | **à changer** : « Règles illisibles sur le serveur. Prévenir l'administrateur. » / « Règles non enregistrées. Réessayer. » |
| « Catalogue systèmes indisponible : édition locale toujours possible avec la preview simulée. » | `GameSystemsIntegrationPanel.tsx:27` | **à changer** : « Catalogue des systèmes illisible : seul l'exemple est affiché. Rouvrir le panneau pour réessayer. » (déduit) |
| « Nœud dialogue introuvable. », « Choix invalide. » | `scenarioPlaythroughEngine.ts:380, 397` | rien (état impossible) |

### 7. Mécaniques et catalogues

| Texte | Où | Verdict |
|---|---|---|
| « « x » n'est pas au {catalogue} : saisie refusée. » + suggestion + annuler | `FE/utils/mechanicsCatalog.ts:136-146`, `shared/CatalogRefusal.tsx` | rien, cause + geste |
| « Catalogue indisponible, saisie libre active : {error} » | `TraitRequirementsEditor.tsx:265` | rien |
| « Catalogue indisponible » (repli) ; « Erreur : » des flags | `catalogResource.ts:56`, `DialogueFlagsPanel.tsx:32` | rien (T) |
| « Erreur de format CSV: {e} », « Colonnes manquantes dans le CSV: … » | `flag_catalog_service.py:162, 218`, `trait_catalog_service.py:67, 96` ; repris en 500, masqués en production | rien |
| « « x » n'est pas au catalogue : renommage refusé. » | `mechanics_rename.py:111` (+ `to: …`, `suggestion: …` par T1) | rien (T1) |
| Aperçu et résultat du renommage : gEM | `RenameMechanicWindow.tsx:207, 276` | rien (T) |
| Refus serveur : « {path}: delta réputation hors bornes… », « dialogueFlags[i]: flagId requis. », « Flag inconnu dans le catalogue: x », « effet invalide: {exc} » | `choice_effect_validation.py`, `dialogue_flag_validation.py`, `flag_catalog_index.py`, `visibility_condition_validation.py` | **à changer** quand ils arrivent à l'écran (`validationReport` au PUT ou export) : retirer `path`, `flagId`, `dialogueFlags[i]` ; ex. « Flag « x » absent du catalogue : le remplacer dans Flags de la scène. » |

### 8. Versions

| Texte | Où | Verdict |
|---|---|---|
| VERSIONS INDISPONIBLES · RÉESSAYER ; VERSION INDISPONIBLE · RÉESSAYER ; ▲ VERSION ILLISIBLE | `sceneVersionsLabels.ts:24-31`, `versionsLabels.ts:34-36` | rien |
| « Le nom n'a pas été gardé : {gEM} », « Rien n'a été restauré, la scène n'a pas changé : {gEM} » | `:55-56` | rien (T) |
| « elle a changé ou ne peut pas s'écrire pour l'instant. » | `:57` | **à changer** : « elle a changé entre-temps ou n'est pas enregistrée. Attendre ENREGISTRÉ, puis réessayer. » |
| « Le fichier de cette version est abîmé ou absent. » | `documents.py:423` | rien |

### 9. Accueil : partage, visibilité, collections, fiche d'information

| Texte | Où | Verdict |
|---|---|---|
| gEM seul | `DialogueSharingModal.tsx:44, 80, 94`, `DialoguePermissionsPanel.tsx:44, 109`, `GuestVisibilityField.tsx:23, 41`, `DialogueMetadataPanel.tsx:127`, `CollectionDialogs.tsx:81, 237`, `useDialogueBatchActions.ts:246` | T pour la cause ; **à changer** pour le chargement (partages, permissions, métadonnées) : « … illisibles : {cause}. » + « Réessayer » |
| « Gestion des partages refusée pour {id} », « Lecture des permissions refusée pour {id} », « Partage introuvable: {id}/{user_id} » | `dialogue_sharing_service.py:113, 181, 307`, recopiés par `dialogue_shares.py:64-70` | **à changer** : « Seul le propriétaire peut partager cette scène. » ; « …voir les droits de cette scène. » ; « Ce partage a déjà été retiré. » |
| « Utilisateur introuvable: x », « Impossible de partager un dialogue avec son propriétaire » | `:256, 268` | rien (cause claire) |
| « Partage déjà existant pour {id}/{user_id} » | `dialogue_shares_repository.py:152` | **à changer** : « Cette scène est déjà partagée avec ce compte. » |
| « Dialogue non indexé: {id} », « Document dialogue introuvable: {id} », « Accès refusé au dialogue {id} » | `dialogue_metadata_service.py:119, 159`, `dialogue_access.py:154-186` | **à changer** : « Scène introuvable. » ; « Droits insuffisants sur cette scène. » |
| « Le nom de collection est vide », « Collection introuvable » | `collection_service.py` | rien |
| « Dialogue introuvable: {['id', …]} » | `collections_repository.py:196` | **à changer** : « Une scène de la sélection n'existe plus. Refaire la sélection. » |

### 10. Réglages, compte, administration, usage

| Texte | Où | Verdict |
|---|---|---|
| « Sauvegardes indisponibles : … » + Réessayer ; « Sauvegarde impossible : {raison}. » ; alertes | `BackupsSettings.tsx:88-94, 225`, `backupsModel.ts:71-139`, `scene_backup_service.py:58-63` | rien |
| Liste des scènes d'une archive : gEM seul | `BackupsSettings.tsx:389-391` | **à changer** : « Scènes de cette sauvegarde illisibles : {cause}. » + « Réessayer » |
| « Téléchargement impossible : … », échec de récupération sous la ligne | `:330, 445` | rien (bouton à côté) |
| « Cette archive est illisible. … », « Le contenu archivé de cette scène est illisible. … » | `scene_backups.py:69, 180` | **à changer** : ajouter « Choisir une autre sauvegarde. » |
| « Erreur : {gEM} » du budget | `BudgetSettings.tsx:73` | **à changer** : « Budget illisible : {cause}. » + « Réessayer » |
| Quota, limites de génération | `QuotaField.tsx:75`, `SceneGenerationSettings.tsx:192, 373, 400` | rien |
| « Erreur lors du chargement des logs. » | `SettingsModelsSection.tsx:279` | **à changer** : « L'affichage des logs s'est arrêté. Choisir un autre dialogue ou recharger la page. » |
| Liste des dialogues des logs : échec muet, liste vide | `SettingsModelsSection.tsx:237-242` | **à changer** : dire « Scènes illisibles : {cause}. » |
| « Erreur : {gEM} » ; « Erreur : {error_message} » d'un appel | `GenerationLogsPanel.tsx:140, 287` | **à changer** (1re) : « Logs illisibles : {cause}. » ; 2e : rien, journal (réservé par `llm_usage.py:203`) |
| « Impossible de charger les coûts : {String(error)} » (deux fois) | `DialogueCostBreakdown.tsx:144, 267` → « AxiosError: Request failed with status code 500 » | **à changer** : « Coûts illisibles : {gEM}. » |
| « Export impossible : … », « Erreur : {gEM} » | `UsageDashboard.tsx:120, 126` | 1re rien ; **à changer** (2e) : « Usage illisible : {cause}. » + « Réessayer » |
| « Déconnexion impossible : les sessions restent ouvertes. » | `SettingsAccountSection.tsx:30` : repli seulement, gEM le remplace dès que le serveur parle | **à changer** : préfixer au lieu de replier |
| Mot de passe : confirmation, « Mot de passe actuel incorrect. », règles | `ChangePasswordModal.tsx`, `password_policy.py:25-41` | rien ; **à changer** : « …dépasse 72 octets UTF-8 » (et « …de bcrypt ») → « Mot de passe trop long : le raccourcir (72 caractères au plus, moins avec des accents). » ; « caractère NUL », « séquence Unicode non valide » → « Mot de passe : caractère non accepté. » |
| Connexion : gEM | `LoginForm.tsx:58, 68` | rien (« Nom d'utilisateur ou mot de passe incorrect » ; T3) |
| « Session invité indisponible. Connectez-vous avec un compte. », « Initialisation de session impossible. Connectez-vous. » | `authStore.ts:103, 291` | rien |
| « Token invalide ou expiré », « Refresh token manquant », « Refresh token invalide… » | `api/routers/auth.py:178-374` | **à changer** : « Session expirée. Se reconnecter. » |
| « Admin role required » | `api/dependencies.py:242, 250` | **à changer** : « Réservé aux administrateurs. » |
| « Mode invité : action non autorisée » | `dependencies.py:271` | **à changer** : « Lecture seule en invité. Se connecter pour modifier. » |
| Modèles, comptes : « Une erreur est survenue. Réessayez. », « Erreur de validation. » | `LlmModelsPanel.tsx:24-35`, `useUserAccounts.ts:15-26` | **à changer** : « Erreur de validation. » sort aussi sans réponse du serveur → passer par gEM |
| « input_price_per_1M et output_price_per_1M doivent être fournis ensemble. », « display_name ne peut pas être vide. », « …client_type=openrouter. » | `config.py:274-431` | **à changer** : « Donner les deux prix, entrée et sortie. » ; « Donner un nom au modèle. » ; « Seuls les modèles OpenRouter s'ajoutent ici. » |
| « Username déjà utilisé », « Le username… » | `users.py:38`, `schemas/users.py:30-34` | **à changer** : « Nom d'utilisateur déjà pris. », « Le nom d'utilisateur… » |
| Journaux d'audit | `AuditLogsPanel.tsx:33-49, 137` | rien, sauf « Impossible de charger les journaux d'audit. » affiché aussi pour l'export (`:162`) : **à changer** « Export impossible. » |
| Index de recherche | `SearchIndexPanel.tsx:26, 51, 102` | rien (administration ; T) |
| « Erreur lors du chargement des chemins » | `PromptsTab.tsx:24` | **à changer** : « Chemins illisibles. Rouvrir l'onglet pour réessayer. » |
| « Une erreur s'est produite lors du chargement {…}. Rechargez la page pour réessayer. » | `SettingsNotionSection.tsx:31-36` | rien |
| « Erreur: {error} » (champs de contexte) ; détection en échec muette | `ContextFieldSelector.tsx:79`, `SettingsNotionSection.tsx:45-60` | **à changer** : « Champs non détectés : {cause}. Relancer la détection. » |
| Règles de contexte : « Erreur lors du toggle », « Erreur lors du réordonnancement »… (replis) | `contextRulesStore.ts:37-89` | **à changer** : « Règle non modifiée. Réessayer. », « Ordre non enregistré. Réessayer. » |

#### Profils, templates, essais A/B

| Texte | Où | Verdict |
|---|---|---|
| gEM seul à la création d'une voix ; « Une partie des voix n'a pas pu être lue : … » | `VoicesSection.tsx:136, 159, 200` | **à changer** : « Voix non créée : {cause}. » ; ajouter « Réessayer » à la lecture |
| Enregistrement et suppression d'une voix | `VoiceEditor.tsx:135, 219` | rien (T) |
| « Échec {action} : {code HTTP} » | `FE/store/templateStore.ts:15-23` | **à changer** : gEM + geste ; le code HTTP est montré |
| « Template {id} not found », « Prebuilt {slug} not found », « Invalid prebuilt catalog » | `services/template_service.py:141-399` | **à changer** : « Template introuvable : il a été supprimé. » |
| « Objet {id} introuvable », « Modification refusée pour {id} », « Suppression refusée pour {id} » | `services/owned_item_access.py:153-167` par `api/utils/owned_item_errors.py:14, 34` | **à changer** : « Seul l'auteur de cet élément peut le modifier. » / « …le supprimer. » |
| « Impossible de charger les suggestions », « Impossible de charger l'historique A/B », « Impossible d'enregistrer le pouce », « Impossible de relancer le test » | `TemplateSuggestionsModal.tsx:63`, `useAbTests.ts:50, 126, 140` | **à changer** : la cause est jetée (`catch {}`) → « Suggestions illisibles : {cause}. » + « Réessayer », etc. |
| Lancement d'un essai : texte dans la fenêtre **et** en toast | `useAbTests.ts:110-112` | **à changer** : fenêtre seule |
| « generationsPerTemplate doit être entre… », « maxDepth doit être entre… », « thumb doit être up, down ou none » | `template_ab_testing_service.py:134-332` | **à changer** : « Entre {a} et {b} générations par template. », « Profondeur entre {a} et {b}. » |
| « Restauration impossible » ; « Template non enregistré : … », « Template non appliqué : … », « Absent du GDD, repris tel quel : … » | `useTemplateEditor.ts:175, 284`, `SceneTemplateApplyWindow.tsx:82-88` | rien, sauf « Restauration impossible » : **à changer**, « Version non restaurée : {cause}. » |

### 11. Fiches, GDD, Notion, aide

| Texte | Où | Verdict |
|---|---|---|
| « Les fiches du GDD n'ont pas pu être lues. », « Le contenu de la fiche n'a pas pu être lu. » | `GddFichesPage.tsx:234`, `FicheArticle.tsx:70` | **à changer** : cause + « Réessayer » |
| « La synchronisation n'a pas abouti : {message} » | `GddFichesPage.tsx:122, 134` | rien pour la phrase ; le message peut être technique (ligne « Sync Notion ») |
| « Notion a renvoyé une autre fiche ({nom}) : … » | `:129` | rien |
| « Guides illisibles. » + Réessayer | `HelpPage.tsx:187` | rien |
| « Guide introuvable. » | `HelpPage.tsx:206` | **à changer** : « Guide introuvable. En choisir un dans la liste. » |
| Images : « Image de plus de 10 Mo. », « Format non pris en charge : PNG, JPEG, WebP ou GIF seulement. », « Fichier illisible : ce n'est pas une image. » | `gdd_image_service.py:202-283` | rien |
| « Id de fiche invalide (UUID Notion attendu). » | `gdd_images.py:57` | **à changer** : « Cette fiche ne peut pas recevoir d'image : la synchroniser depuis Notion d'abord. » (déduit) |
| « Sync Notion échouée — {str(exc)} » | `gdd_notion_sync_service.py:440, 447`, `useGddNotionSyncUi.ts:57-68` | **à changer** : `str(exc)` d'httpx (adresse, code). « Synchronisation échouée : Notion ne répond pas. Réessayer. » ; détail au journal. L'écran sert surtout l'administrateur |
| « Sync Notion échouée — token non configuré » ; « jeton Notion refusé (401) : remplacez-le dans Réglages › Notion et GDD » ; « aucun token Notion sur ce serveur… » | `:395`, `gdd_notion_sync_errors.py:42`, `GddNotionSyncRunActions.tsx:46` | rien (cause + geste) |
| Erreurs partielles : « HTTP 404 — Notion API: object_not_found — … » | `gdd_notion_sync_errors.py:74-85`, `GddNotionSyncServerStatus.tsx:33-42` | rien : détail replié, utile à l'administrateur |
| « sources[i].notion_id requis », « resume=true nécessite full=true »… ; « Échec lecture GDD — {exc} », « Échec restauration — {exc} » | `gdd_notion_sync_config_store.py:109-145`, `gdd_notion_sync.py:185-220, 394, 443` | les deux dernières **à changer** : retirer `{exc}` (déjà masquées en production) ; les autres : non atteignables depuis l'écran, rien |
| « Impossible de charger la configuration Notion sync », « …le statut de synchronisation », « …lire le checkpoint… », « …l'historique des sauvegardes », « Abandon du checkpoint impossible », « Nettoyage impossible » | `useGddNotionSync*.ts`, `GddNotionSyncCheckpointPanel.tsx:148-190` | rien (administration ; replis, T) |
| Export NotebookLM : « max_chars_per_part… », « max_files… » | `gdd_notebooklm_export.py:716-899` | **à changer** si le message arrive à l'écran : « Export trop gros : réduire le nombre de bases. » |
| Usage du contexte, pertinence, historique d'une fiche : gEM ; « Données d'usage introuvables pour un des nœuds. » | `ContextUsagePanel.tsx:71`, `ContextRelevancePanel.tsx:86`, `ContextComparisonView.tsx:61-63`, `GddEntityHistoryViewer.tsx:36` | rien (T) |

### 12. Le meilleur point pour « cause + geste »

1. Une seule lecture de l'enveloppe : `serverError` (`conversationErrors.ts:16`) ; supprimer `serverRefusal` (`sceneLot/request.ts:28`), les lecteurs locaux de `LlmModelsPanel`, `useUserAccounts`, `AuditLogsPanel`, `ChangePasswordModal`, `templateStore`.
2. `getErrorMessage` (~60 fichiers) rend `{cause}` : réseau, délai, table code → phrase, message serveur, repli. Plus de `details`.
3. Le geste « Réessayer » est un bouton, pas une phrase. `RetryLine` de `SceneVersionsDrawer.tsx:344` est le modèle à sortir en composant partagé (message + `onRetry`).
4. `modelRequestError` garde son rôle (la demande a pu être facturée) et s'appuie sur 1 et 2.
5. Côté serveur : `describe_generation_error` est déjà le bon modèle ; T9, T10, T11 et le code `SCENES_FOLDER_UNAVAILABLE` suffisent au reste.

**Pièges** : deux endroits lisent le **texte** d'une erreur. `useBatchGenerateFromNodes.ts:361-364` (« déjà connectés »…) et `useDialogueLoader.ts:299-301` (« connexion au serveur »). `isUnityPathUnavailableError` (`graphApiErrors.ts:30-45`) aussi (« chemin unity »).
