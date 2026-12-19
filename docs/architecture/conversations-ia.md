# Conversations IA — étude de faisabilité et architecture back-end

*Étude du 2026-11-19, mesures sur `gpt-6.2-sol`. Spec d'implémentation :
`_bmad-output/backlog/story-ai-conversation-noeud-dialogue-plan.md`.*

## Verdict

**Faisable, avec une limite dure.** On peut reprendre une session avec l'IA qui a produit un
nœud et lui demander la raison de ses choix : elle repart du **contexte exact** (prompt, GDD,
instructions), de **sa réponse exacte** et du **résumé lisible de sa réflexion** quand OpenAI
le fournit. En revanche, elle **ne relit pas son raisonnement brut** : mesuré, l'API le retire
dès que la relance n'est plus une génération strictement identique. Une explication obtenue
après coup reste donc une reconstruction informée, pas un souvenir — et le modèle le dit
lui-même au lieu d'inventer.

## Ce qui existe déjà

| Élément | État avant ce chantier |
|---|---|
| Journal par appel LLM (`data/llm_usage/usage_AAAA-MM-JJ.json`) | Prompt complet + réponse brute. La réponse OpenAI renvoie aussi `instructions`, `tools`, l'appel de fonction et un item `reasoning` avec `encrypted_content` (contenu chiffré, lisible par le seul modèle). |
| Lien nœud → appel | Fiable pour un nœud seul. **Faux ou absent** dès qu'une requête fait plusieurs appels : choix avec test (4 appels), « tous les choix », jobs batch, expand-tree. |
| `FileLLMUsageRepository.update()` | **Bug** : remplace toutes les entrées d'un même `request_id` par celle qu'on met à jour — prompts, réponses et coûts des autres appels perdus. |
| Résumé lisible du raisonnement | Jamais demandé pour le graphe : `reasoning` n'est envoyé qu'avec un effort explicite. Sur les records 5.6 locaux : 0 résumé sur 26. |

## Sonde réelle

Script : `scripts/llm_probes/reasoning_replay_probe.py` (manuel, quelques centimes). Une
génération en appel de fonction forcé, effort `high`, à qui l'on demande de choisir en secret,
dans sa seule réflexion, un motif, un prix et un mot de passe ; puis des relances qui lui
posent la question. Le compteur `input_tokens` dit si le raisonnement (ici 184 tokens) a été
réinjecté.

| Relance | Tokens d'entrée | Raisonnement réinjecté | Réponse du modèle |
|---|---|---|---|
| Rejeu sans état, même config, `tool_choice: "none"` | 364 | non | « Je ne m'en souviens pas… je ne vais pas les inventer » |
| **Rejeu sans état, config strictement identique** (appel forcé) | **550** (+184) | **oui** | rappelle `generate_interaction` : pas de réponse en texte possible |
| `previous_response_id`, `tool_choice: "none"` | 364 | non | idem, aucune trace |
| `previous_response_id`, question dans la sortie d'outil, `"auto"` | 357 | non | répète la réplique |
| Question portée par un outil de réponse (boucle d'outils) | = historique visible | non | « je ne peux pas restituer ma réflexion privée » |
| `function_call` rejoué **sans** son item `reasoning` | — | — | **400** : l'item de raisonnement est obligatoire |

Autres constats :

- Le résumé lisible (`reasoning.summary: "auto"`) est revenu **1 fois sur 5** sur l'ensemble des
  sondes (518 caractères, en anglais). Il dit bien ce que le modèle a choisi (« un garde qui
  surveille la forge »). Les quatre modèles GPT-6 (`astra`, `sol`, `terra`, `luna`) acceptent le
  paramètre sans erreur ; à effort par défaut et sur une consigne simple, 6.1/6.2 ne raisonnent
  parfois pas du tout (0 token) et ne produisent donc aucun résumé.
- La doc OpenAI annonce que GPT-5.6+ réinjecte le raisonnement des tours précédents
  (`reasoning.context: "all_turns"`, présent par défaut dans nos réponses). La mesure montre
  que ce n'est vrai que si le préfixe (instructions, outils, `tool_choice`) ne bouge pas.
- Les réponses sont conservées 30 jours chez OpenAI (`store: true` par défaut) : un chaînage
  par `previous_response_id` expirerait de toute façon.

## Options

| Option | Ce que l'IA retrouve | Verdict |
|---|---|---|
| A. Rejeu natif (items chiffrés ou `previous_response_id`) | Rien de plus que B en conversation (mesuré) ; 30 jours max ; OpenAI seulement | Écartée |
| **B. Rejeu textuel de l'instantané + résumé lisible** | Contexte exact, réponse exacte, résumé de réflexion si fourni ; tous fournisseurs | **Retenue, livrée** |
| C. « Notes d'intention » capturées à la génération (champ dans la sortie structurée, non exporté vers Unity) | La seule justification produite **avec** le raisonnement en contexte, fiable à 100 % | **Livrée (20.23), activée par défaut** depuis l'expérience appariée du 2026-12-19 (−0,21 / 10, seuil −0,3) : ~100–200 tokens de sortie par nœud (≈ 0,001–0,002 $ en 6.2 Sol), peut peser sur la qualité. Voir « Notes d'intention » ci-dessous |
| D. Explication demandée juste après la génération, même config | Impossible : la config identique force un nouvel appel `generate_interaction` (ligne 2 de la sonde) | Écartée |

## Architecture livrée (back-end)

**Traçabilité** — chaque appel LLM reçoit un `call_id` unique ; `update()` cible ce `call_id`.
La provenance passe par deux `ContextVar` (`services/llm_call_provenance.py`) : le router ouvre
un dict partagé `node_id → call_id`, et chaque site qui crée des nœuds capture, **dans sa propre
tâche asyncio**, l'appel qui les a produits. Les routers annotent ensuite chaque nœud sur son
record (generate-node, regenerate, job batch au fil des parents, expand-tree), en une écriture
groupée hors boucle d'événements, et **seulement si l'utilisateur peut modifier le dialogue
visé** : sinon un autre rédacteur pourrait planter la génération que rejouerait votre
conversation.

**Réflexions lisibles** — les modèles GPT-5.6/6.x reçoivent `reasoning.summary: "auto"` par
défaut (l'effort reste au défaut de l'API).

**Conversations** — SQLite (`ai_conversations`, `ai_conversation_messages`), service
`AIConversationService` à **sujets enfichables** (un résolveur par `kind`), API :

| Route | Rôle |
|---|---|
| `POST /api/v1/ai-conversations` | Crée une conversation sur un sujet (`{"kind": "dialogue_node", "dialogue_id", "node_id"}`) |
| `GET /api/v1/ai-conversations` | Liste les conversations de l'utilisateur (filtres sujet) |
| `GET /api/v1/ai-conversations/{id}` | Détail : trace de génération (sortie, résumé de réflexion) + messages |
| `POST /api/v1/ai-conversations/{id}/messages` | Pose une question, renvoie la réponse |
| `POST /api/v1/ai-conversations/preview` | Trace et estimation du premier tour, sans rien créer ni appeler (20.21) |
| `POST /api/v1/ai-conversations/{id}/estimate` | Estimation du prochain tour, sans appel (20.21) |
| `DELETE /api/v1/ai-conversations/{id}` | Supprime |

À la création, la génération est **copiée** dans la conversation (instantané), avec le nœud
**tel qu'il est aujourd'hui** dans le dialogue quand il est lisible : l'IA voit ce que l'auteur
a retouché. Une régénération du nœud ou la rotation des journaux ne change pas une discussion
en cours. L'accès au dialogue est revérifié à chaque lecture et à chaque message ; une
conversation est privée à son auteur ; un invité ne peut pas écrire. Le modèle est celui de la
génération (repli configuré compris) ; un modèle demandé inconnu est refusé (422), un modèle
retiré depuis est remplacé par le modèle par défaut. Les tours d'une même conversation passent
un par un.

## Vérification de bout en bout (réelle, 2026-11-19)

Génération réelle en sortie structurée sur `gpt-6.2-sol` (contenu synthétique, ~7,6 k tokens),
relue par le parseur de trace, puis conversation de deux tours par le service, l'auteur ayant
retouché la réplique entre-temps :

| Étape | Tokens d'entrée | Relus en cache | Coût |
|---|---|---|---|
| Génération | 7 588 | — | 0,0226 $ |
| Tour 1 | 5 377 | 0 (écrits en cache, 1,25 ×) | 0,0167 $ |
| Tour 2 | 5 731 | 5 355 | 0,0042 $ |

Le tour rejoué coûte moins que la génération (plus de schéma d'outil) ; le premier tour ne
relit rien de la génération (instructions et outils diffèrent), les suivants relisent presque
tout. Pour un vrai nœud du graphe (~12–13 k tokens), compter ≈ 0,03 $ le premier tour puis
≈ 0,005 $ les suivants. Plafond : 40 messages par conversation ; contrôle de budget avant
chaque appel.

Qualité observée : le modèle distingue ce qui « venait directement des fiches » de ce qu'il
reconstruit, et compare sa réplique à celle que l'auteur a retouchée. Aucun résumé de
réflexion n'est revenu sur cette génération.

## Limites connues

- Le nœud START créé par « Générer » n'est relié à aucun dialogue (le dialogue n'existe pas
  encore au moment de l'appel) : pas de conversation possible sur lui tant que le front ne
  transmet pas le lien à la première sauvegarde.
- Un nœud généré avant que le dialogue ait un nom de fichier, ou sur un dialogue que
  l'utilisateur ne peut pas modifier, n'est pas annoté (pas de conversation possible).
- Les records antérieurs à ce chantier gardent leurs liens faux pour les requêtes multi-appels
  (pas de réparation rétroactive possible : les données écrasées sont perdues). Quand un tel
  record pourrait être la copie d'un nœud frère, la conversation est refusée (404) plutôt que
  d'expliquer le mauvais nœud.
- Le résumé de réflexion est souvent en anglais et pas toujours fourni.

## Extensions envisagées (même socle, un résolveur de sujet chacune)

| Sujet | Graine de conversation | Point d'attention |
|---|---|---|
| Recherche GDD (`gdd_query`) | **Livré en 20.22** (section ci-dessous) ; à terme, outils de recherche appelables par le modèle | Budget de tokens, fraîcheur du cache GDD |
| Questions sur l'interface (`ui_help`) | **Livré en 20.22** (section ci-dessous) | Aucun accès au code nécessaire |
| Assistance qui corrige le code (`code_assist`) | La conversation produit un **ticket** (constat, reproduction) confié à un agent de code **isolé** (worktree ou agent cloud) qui ouvre une PR | Jamais d'exécution de code ni d'accès aux secrets depuis l'API de prod ; jamais de push direct ; revue humaine obligatoire |

## Front livré (story 20.21)

Pas de panneau sur le nœud : le **tiroir Discussion** de la scène (380 px, ÉCHAP ferme, un seul
tiroir à la fois avec Contexte et Lot ; absent au téléphone), décision A15 de
[`refonte-scene-architecture.md`](refonte-scene-architecture.md), board
`docs/design/refonte-scene/Discussion.dc.html`.

- **Entrées** : « Pourquoi ? » dans l'en-tête d'un bloc du Script (après le titre) et au pied d'une
  carte au palier « écrire » (rangée de « + Réponse », hors de l'ordre de TAB de la page, arrêt de la chaîne de la carte comme « + Réponse »), commande de palette
  « Pourquoi cette réplique ? » (réplique sélectionnée, sinon dernière lue). Actif quand
  l'historique d'usage du dialogue (`GET /llm-usage/dialogue/{id}/costs`, relu à chaque arrivée de
  génération et quand une réplique apparaît dans le graphe) cite la réplique par un appel qui l'a
  écrite (`node_generation` de chaque ligne, faux pour une réécriture de sélection) ; grisé sinon, la raison en note au clic. « ◆ n » = discussions
  déjà ouvertes sur la réplique.
- **Ouverture** : la dernière discussion de la réplique si elle existe, sinon `preview` (rien n'est
  créé tant que l'auteur n'a rien demandé) ; la conversation naît au premier envoi.
- **Trace** : diff mot à mot génération → réplique actuelle (`LineDiff`, `utils/wordDiff.ts`), option
  gardée, résumé de réflexion (`lang="en"`), rappel « l'IA relit son contexte… ».
- **Tour** : CTRL+↵, champ verrouillé jusqu'à la réponse ; estimation (€) relue 400 ms après la
  frappe par `…/estimate` ; 40 messages ⇒ « Nouvelle discussion ». Erreurs : 403 ⇒ lecture seule,
  404 ⇒ trace introuvable (aussi à la création), 409 ⇒ plein, 429 `QUOTA_EXCEEDED` ⇒ bandeau de
  budget, autre ⇒ « Réessayer » avec la question remise. Fermer le tiroir n'interrompt pas un tour :
  rouvert, il garde le champ verrouillé et reçoit la réponse.
- **Invité / lecteur** : le tiroir s'ouvre verrouillé, aucun appel.
- Code : `store/discussionStore.ts`, `hooks/useDiscussionAvailability.ts`,
  `components/scene/discussion/`, client `api/aiConversations.ts`. E2E sur client factice :
  `e2e/scene-discussion.spec.ts`, `e2e/helpers/discussion.ts`.

## Questions au GDD et sur l'outil (story 20.22)

Deux sujets de plus sur le même socle, ouverts depuis la palette CTRL+K (groupe DEMANDER en tête
dès qu'une question de 2 caractères ou plus est tapée, jamais avec `>` ni au téléphone) dans le
tiroir « Demander » (`AskDrawer`, mêmes composants que la Discussion : `discussionParts.tsx`).

- **`gdd_query {kind, question}`** (`GddQuerySubjectResolver`, `services/ai_conversation_subjects.py`) :
  fiches trouvées par `GddFichesService.find_for_question` (nom ou épithète contenu dans la
  question d'abord, puis mots de 4 lettres ou plus hors mots vides, score par occurrences ; 5 au
  plus), extraits = texte de la fiche tel que l'écran Fiches le montre (`fiche_extracts`), budget
  de 6 000 tokens partagé entre les fiches. Pas `ContextBuilder` : singleton qui porte le
  « dialogue précédent » d'une génération en cours, et une source citée doit ouvrir le texte lu.
- **`ui_help {kind, question, screen, shortcuts[]}`** (`UiHelpSubjectResolver`) : `screen` est un id
  fermé (`scene.script`, `scene.graphe`, `scene.jouer`, `accueil`, `fiches`, `reglages`, `profils`),
  sa description vient du guide `ecrans`, jamais du client ; `shortcuts` (80 au plus, 160
  caractères chacun) vient de `generalShortcuts.ts` (`utils/askScreens.ts`). Seuls les guides de
  la liste blanche `docs/guides/auteur/*.md` sont lus (`services/help_guides.py`, id
  `^[a-z0-9][a-z0-9-]{0,63}$` et présent dans le dossier) : section de l'écran d'abord, puis par
  pertinence, budget de 9 000 tokens.
- **Sources** : extraits numérotés `[n]` dans la note de l'application ; la consigne exige une
  dernière ligne `SOURCES : 1, 3` (ou `aucune`). Le serveur la retire de la réponse affichée
  (`split_cited_sources`, à la lecture : le contenu enregistré garde la ligne brute) et rend
  `sources[]` sur le message ; numéros inconnus ignorés, jamais de source inventée. Une fiche mène
  à `/fiches?cat=…&fiche=…`, une section de guide à `/aide?guide=…#section` (`HelpPage`,
  `GET /api/v1/help/guides[/{id}]`, invité compris, 404 hors liste blanche).
- **Coût et appels** : rien avant CTRL+↵ / Envoyer ; aperçu (`preview`, extraits et estimation en
  €) relu 400 ms après la frappe tant que la conversation n'existe pas ; elle naît au premier
  envoi avec la question telle que tapée, ses extraits figés. Modèle : `default_model` (pas de
  génération d'origine). Invité : `403` sur les 4 routes d'écriture, tiroir verrouillé côté front.
- Code : `store/askStore.ts`, `store/utils/conversationErrors.ts` (erreurs partagées avec la
  Discussion), `components/scene/discussion/AskDrawer*.tsx`, `openAsk.ts`, `components/help/`. E2E
  sur client factice : `e2e/scene-ask.spec.ts`, `e2e/helpers/ask.ts`.

## Notes d'intention (option C, story 20.23)

- **Contrat** : interrupteur serveur `intent_notes_default` (`config/llm_config.json`, `false` : décision de l'auteur après l'expérience du 2026-12-19, voir plus bas),
  surchargeable par requête (`intent_notes` de `GraphGenerationSettings`). Le front l'envoie toujours,
  depuis la case « Notes d'intention » de Réglages › Modèles et budget (coupée par défaut, rangée avec
  les autres réglages de génération du compte) ; seul `generate-node` (jobs et lots de scène compris)
  le lit. Coupé,
  le schéma de sortie est **exactement** celui d'avant (`UnityDialogueGenerationResponse`). Ouvert,
  `UnityDialogueGenerationWithIntentResponse` demande `title`, puis `intention` (1 à 3 phrases,
  60 mots au plus, écrite **avant** la réplique), puis `node`.
- **Où elle va** : jamais dans le nœud, le document, l'export ni le layout (goldens 20.1
  inchangés). Le router ouvre `intent_notes(...)` (`services/generation_intention.py`, une
  `ContextVar` comme la provenance) ; chaque site qui crée des nœuds par LLM y range
  `node_id → intention` (`record_node_intention`) ; la réponse de `generate-node` (donc l'événement
  `complete` du job diffusé et chaque résultat de lot de scène) porte `intentions` à côté des
  nœuds. Le front la range dans le journal d'édition (version `generee` / `regeneree`, et l'option
  affichée la fait suivre) et le tiroir Discussion la lit dans la trace
  (`generation.intention`, tirée de `output_text`) : bloc « INTENTION DÉCLARÉE À LA GÉNÉRATION » en
  tête, absent sans intention. Ni le tiroir Versions, ni l'emplacement, ni les cartes ne la montrent.
- **Non couverts** (restent sans intention même interrupteur ouvert) : lot FR88 de la sélection
  multiple (`/batch-generate`), `expand-tree` (`api/routers/graph_expansion.py`), régénération d'un
  nœud (`api/routers/graph_node_history.py`) et ouverture d'une scène vide (`/dialogues/generate/jobs`).
- **Expérience** : `scripts/llm_probes/intent_notes_experiment.py`. 20 réponses déjà reliées de
  vraies scènes (4 par scène au plus, graine fixe, scènes à fiche d'abord ; fixtures `e2e-*`,
  `voknir_latelier_du_cartographe` et `Dialogue_Unity` écartées d'office), chacune seul lien vers
  sa réplique (ni `START`, ni le parent, ni renvoi ou carrefour), régénérées comme si la réponse
  était vide, sans `dialogue_id`, avec les seuls nœuds encore atteints depuis `START` ; même requête
  pour les deux bras (seul `intent_notes` change), requête de scène approximée (PNJ du parent s'il
  est dans la fiche, sinon le premier ; PJ, fiches liées, lieu, brief, tons ; consigne
  `composeSceneInstructions(brief, GRAPH_DEFAULT_REPLY_INSTRUCTION)` ; sans fiche : PNJ = locuteur
  du parent, sans PJ, compté dans le rapport). Juge `gpt-6.2-sol` en processus (sortie structurée), un appel
  par cible qui note X et Y de 0 à 10 (étiquettes tirées au sort, intention retirée, prompt complet
  du candidat fourni, prompt système de juge propre), rejoué en ordre inversé ; note = moyenne des
  deux passes. Toute erreur en cours de route arrête le run et écrit le rapport partiel. `--dry-run` (défaut)
  : cibles et estimation, aucun appel ; `--run --max-usd N` : plafond vérifié avant chaque appel,
  estimation au-dessus du plafond ⇒ rien ne part. Rapport : moyennes, écart, écart-type de la
  différence, 5 paires à relire, coût réel. Génération et juge sur `gpt-6-luna` par défaut (tests en lot,
  `.claude/rules/llm.md`) ; l'expérience du 2026-12-19 a été faite en `gpt-6.2-sol`.
- **Règle** : `intent_notes_default` passe à `true` si et seulement si
  moyenne avec ≥ moyenne sans − 0,3 (sur 10).
- **Résultat (2026-12-19)** : rapport complet, 5 paires à relire comprises,
  `docs/Studies/notes-d-intention-2026-12-19.md`. 20 cibles sur 20 jugées (7 scènes de la
  bibliothèque, aucune à fiche : toutes au repli PNJ = locuteur du parent, sans PJ) ; moyenne sans
  intention 7,42 / 10, avec 7,21 / 10, écart −0,21 (écart-type de la différence 0,77 ; 7 cibles
  meilleures avec, 12 moins bonnes, 1 égale) ; coût réel 1,98 $ (plafond 5 $). La règle active
  `intent_notes_default`. À lire avec prudence : l'écart est dans le bruit (erreur type ≈ 0,17),
  et la règle passe de peu. Le pire cas (−2,0, scellement de la carte de
  Voknir) montre une intention qui pousse le modèle à accomplir l'action au lieu de laisser le choix
  au joueur ; à surveiller dans l'usage réel.
- **Décision de l'auteur (2026-12-19)** : `intent_notes_default` reste à `false`, malgré la règle.
  L'intention n'apporte rien quand on écrit une ou quelques répliques ; elle servirait plutôt pour un
  long dialogue, ou avec un modèle moins capable qui peine à mener de front scénarisation et
  écriture. Ni l'un ni l'autre n'a été mesuré : l'activer pour ces cas demanderait sa propre expérience
  (même script, sur des lots ou avec un modèle nettement plus petit que la famille GPT-6). La surcharge par requête (`intent_notes`) reste.

