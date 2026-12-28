# Travail reporté

Seulement les reports **ouverts**. Une entrée tient en un bloc : `- source_spec:` ou
`- source_plan:` (d'où elle vient), `summary:`, `evidence:` ; elle s'ajoute en fin de fichier.

**Clore** une entrée (livrée, sans objet, abandonnée) :

1. lui ajouter une dernière ligne `  status: done (<date ou PR>) — <preuve>` ;
2. lancer `node scripts/getPythonPath.js scripts/archive_deferred_work.py`, qui la déplace
   telle quelle dans `deferred-work-archive.md`.

Ne jamais supprimer une entrée à la main, ni réécrire une entrée ouverte pour la trier.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-des-dialogues-et-recherche/tickets/story-rechercher-des-dialogues-nom-personnage-lieu-plan.md`
  summary: Afficher un extrait surligné de la réplique quand un dialogue matche uniquement via son contenu (search_text), pas via nom/personnage.
  evidence: Revue adversarial — un résultat de recherche par réplique s'affiche sans indice visible de la raison du match ; lisibilité de la recherche, proche du panneau métadonnées 8.7.

- source_spec: `docs/design/refonte-ui-2026/etats-2a-2e.dc.html` (bloc 2b, colonne Diagnostic)
  summary: Lignes de diagnostic qualitatives (« ton demandé : tenu », « mensonge possible », « répétition détectée ») — voir la proposition ci-dessus, dont elles sont la brique 2.
  evidence: Les lignes calculables sont livrées (longueur vs cible, réponses mécaniques, flags, fiches citées / envoyées inutilement). Les jugements demandent une évaluation par modèle — le service existe (`LLMQualityJudgeService`), il n'est simplement pas branché sur les variantes de génération. Coût N× à arbitrer, et vocabulaire à trancher : « variante » est aujourd'hui le libellé d'une **action** (relancer une option seule), pas de l'objet.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Glisser à 500 répliques au-dessus de 200 ms quand le poste est chargé ; rejouer `PERF_STRICT=1 npm run test:perf:graph` poste calme sur le code final.
  evidence: 186 et 194 ms à 2 cœurs occupés, 227 et 300 ms à 15 cœurs (avant la story : 357 et 455). Plus gros poste restant à la frappe, préexistant : la fiche de scène déduite, refaite à chaque touche (~18 ms, build non minifié). Dette 2026-12-26 : la frappe est réglée (lecture du PJ dans tout le dialogue, 107 ms par touche sur 223 à 4 cœurs surchargés, 2 ms après ; `sceneDramatis.dialogue.test.ts`). Le glisser reste à juger sur un poste calme avec GPU : dans ce conteneur sans GPU, chargé à 10-13 pour 4 cœurs, le témoin de 2 répliques dépasse déjà le seuil (p95 230 à 235 ms), 500 répliques donnent 144 à 284 ms en médiane (jusqu'à 502 avec les renvois).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: Jouer ne simule pas le forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : une réponse verrouillée qui se forcerait avec assez d'influence reste verrouillée dans la partie.
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence du PJ possédé existe désormais dans le rejeu (`replayPlaythrough`, `relation`, une seule paire de jauges depuis la 11.3), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Rebrancher sur les générations de scène les quatre réglages qui n'agissent que sur « Prévisualiser le contexte » et Optimiser : champs des fiches, organisation du prompt, vocabulaire, guides narratifs."
  evidence: "Constaté le 2026-12-27. Le front ne les envoie qu'à Optimiser (`sceneOptimizeRequest.ts:37-42`), et champs et organisation à la prévisualisation (`contextConfigStore.ts:203-204`). Le serveur sait lire vocabulaire, guides et organisation pour une ouverture (`services/opening_request.py:32-41`, `services/graph_prompt_context.py:249,277-278`) ; `POST …/expand-tree` lit guides et organisation, pas le vocabulaire (`api/schemas/graph.py:550-557`, `api/routers/graph_expansion.py:317-318`), et aucun écran ne l'appelle. Pour une suite, l'organisation est en dur (`graph_prompt_context.py:184`). Aucune route de génération ne reçoit les champs choisis. En attendant, les Réglages et les guides disent que ces réglages sont sans effet sur les générations."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "« Flag posé » refuse 976 des 984 flags du catalogue : le schéma Unity n'accepte dans `consequences.flag` que des majuscules, des chiffres et _."
  evidence: "Schéma : `consequences.flag` borné à `^[A-Z][A-Z0-9_]*$`, `flagId` libre dans conditions et effets. Depuis la 11.3 le refus s'affiche avec le geste (effet de réponse, flag ajouté dans « Flags du dialogue »). Reste à trancher avec le jeu : élargir le schéma, ou écrire le flag autrement. Le format Unity était hors du périmètre."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-comprendre-sur-place-un-reglage-un-refus-ou-une-erreur-plan.md`
  summary: "Optimiser compte les fiches des PNJ et du lieu, alors que « Accepter » n'applique que les fiches liées : le budget visé peut ne pas être atteint."
  evidence: "Calcul : `sceneOptimizeRequest.ts` envoie toutes les fiches de la scène ; l'application n'écrit que `scene.linkedEntries`. La définition d'Optimiser et le guide disent « fiches liées » sans promettre le budget."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-partir-d-une-scene-d-exemple-result.md`
  summary: "Rendre inactive en lecture seule la case « Marquer comme intentionnel » d'un cycle (panneau de validation)."
  evidence: "Antérieur à la 11.4 : `GraphValidationPanelLists.tsx` (vers l. 330) et `markCycleAsIntentional` (`uiSlice.ts:269`) n'ont pas de garde. Le choix reste sur l'écran, rien ne part au serveur ; l'auteur croit l'avoir enregistré."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/tickets/story-partir-d-une-scene-d-exemple-result.md`
  summary: "Établir pourquoi `e2e/scene-help.spec.ts:219` (« Premiers pas », avec l'IA) a échoué une fois : « Garder » encore affiché 5 s après le clic."
  evidence: "Vu une fois le 2026-12-28 dans la suite scène complète (231 verts), jamais en 16 rejeux, dont 8 à dix processus de calcul. Pistes non vérifiées : enregistrement plus lent que les 5 s par défaut de l'assertion, ou clic perdu à la fin de la diffusion. Garder la trace Playwright au prochain échec avant de toucher au délai."

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-accessibilite/tickets/story-utiliser-l-application-avec-un-lecteur-d-ecran-result.md`
  summary: "Trancher le contraste de l'en-tête en mode Focus, au contraste normal."
  evidence: "Constaté par l'audit de la 14.4 : l'en-tête atténué exprès (opacité 0,4) passe sous le seuil de contraste. Le contraste élevé retire l'atténuation, et c'est dans cet état que `e2e/scene-accessibility.spec.ts` audite le mode Focus."
