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

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-edition-in-situ-du-dialogue-dans-le/tickets/story-indicateur-de-synchronisation-et-annonce-plan.md`
  summary: `SceneFlagsWindow` garde son propre affichage d'état d'enregistrement (« Non enregistré », « En attente », `role="status"` relu à chaque rafale), différent de l'indicateur unique de 18.8.
  evidence: relevé en revue 18.8 ; il lit `lastSaveError` (non nul hors ligne) au lieu de `deriveGraphSaveStatus`. Préexistant. À aligner quand la barre d'état (20.5) remplace l'en-tête.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-enveloppe-en-tete-classeur-barre-de-vue-barre-d-plan.md`
  summary: Sous 1024 px, les boutons de la barre d'état (PROBLÈMES, MODÈLE, ?) restent à 20 px de haut dans une barre de 28 px, sous la cible de 44 px du README § 11 ; le rail, le tiroir, « Classeur » et la recherche en icône la tiennent.
  evidence: hors des critères du lot D, qui ne fixe 44 px que pour le classeur ; agrandir la barre change sa hauteur de 28 px (board `Main`). À trancher avec la mise en page téléphone (`Mobile`, 20.18 / 20.24).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-5a-enveloppe-scene.md`
  summary: Le menu de compte partagé (`components/layout/AccountMenu.tsx`) annonce `aria-haspopup="menu"` sans `role="menu"`/`menuitem`, ne se ferme pas à ÉCHAP, ne déplace ni ne rend le focus, a deux boutons sans `type="button"` et écoute à la fois `mousedown` et `pointerdown`.
  evidence: relevé en revue du lot A de 20.5 ; défauts copiés tels quels de `Header.tsx` (préexistants). Désormais un seul composant à corriger pour les deux en-têtes.

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-graphe-cartes-de-texte-et-flux-gauche-droite-plan.md`
  summary: À 1440 px, quand la barre d'état est pleine (état, branche déconnectée, contexte, tokens, modèle), l'aide de gestes est tronquée (« … L : TEC… »).
  evidence: capture headless du 2026-12-09, vue Graphe d'une scène, 1440 × 900 ; à revoir avec la vérification du libellé par 18.5b et 20.9.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-8a-issues-de-test-en-sorties-de-la-reponse.md`
  summary: Glisser à 500 répliques au-dessus de 200 ms quand le poste est chargé ; rejouer `PERF_STRICT=1 npm run test:perf:graph` poste calme sur le code final.
  evidence: 186 et 194 ms à 2 cœurs occupés, 227 et 300 ms à 15 cœurs (avant la story : 357 et 455). Plus gros poste restant à la frappe, préexistant : la fiche de scène déduite, refaite à chaque touche (~18 ms, build non minifié). Dette 2026-12-26 : la frappe est réglée (lecture du PJ dans tout le dialogue, 107 ms par touche sur 223 à 4 cœurs surchargés, 2 ms après ; `sceneDramatis.dialogue.test.ts`). Le glisser reste à juger sur un poste calme avec GPU : dans ce conteneur sans GPU, chargé à 10-13 pour 4 cœurs, le témoin de 2 répliques dépasse déjà le seuil (p95 230 à 235 ms), 500 répliques donnent 144 à 284 ms en médiane (jusqu'à 502 avec les renvois).

- source_spec: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-jouer-plan.md`
  summary: Entre 768 et 1023 px, les contrôles de la vue Jouer (outils de la barre de vue, champs du rail, liens d'aide, réponses non testées) restent à 22–30 px de haut, sous les 44 px du README § 11 ; au téléphone (< 768 px) le rail n'est pas monté et les cibles font 44 px.
  evidence: revue 20.24c, constat 4 ; même arbitrage que la barre d'état de 20.5d (hauteur du chrome du board `Main`).

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24b-jouer-moteur.md`
  summary: Jouer ne simule pas le forçage par l'influence (`allowInfluenceForcing`, `influenceThreshold`) : une réponse verrouillée qui se forcerait avec assez d'influence reste verrouillée dans la partie.
  evidence: hors du lot B par décision de spec (« Never ») ; l'influence par locuteur existe désormais dans le rejeu (`replayPlaythrough`, `relations`), il reste à dire quand le seuil ouvre la réponse et comment le rail le montre. Décision de l'auteur (2026-12-26) : pas maintenant, la règle du jeu est à fixer d'abord.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Scène sans `START` — Jouer part de `findPlaythroughStartNode` (racine sans arête entrante), le Script de `nodes[0]` : le chemin recopié peut s'appliquer depuis une autre ouverture (non vérifié, medium si avéré).
  evidence: semer une scène sans `START` dont `nodes[0]` n'est pas la racine, jouer 2 choix, ALT+1.

- source_spec: `_bmad-output/initiative-dialoguegenerator/archive-v6/implementation-artifacts/spec-20-24a-jouer-vue.md`
  summary: Après un renvoi vers une réplique déjà lue, le Script s'arrête (fin « return ») alors que la partie continue : les choix joués au-delà ne s'y voient pas.
  evidence: `resolveScriptPath` finit sur un nœud déjà montré ; `replayPlaythrough` n'a pas cette borne.

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-telephone-tactile-et-petits-gestes-4-sessions-integre-18-10-plan.md`
  summary: Au téléphone, la fiche de scène compacte n'est pas le bandeau de 44 px « fiche de scène ▾ » du board Mobile.
  evidence: Le board `docs/design/refonte-scene/Mobile.dc.html` montre un bandeau repliable de 44 px sous l'en-tête ; le rendu actuel garde la fiche compacte livrée en 20.4/20.5, antérieure au lot A (écart préexistant, non causé par 20.18).

- source_plan: `_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-ambiance-teinte-de-lieu-portraits-couvertures-3-sessions-plan.md`
  summary: "(préexistant) Aucun champ de la fiche de scène (lieu, teinte, brief, tons, distribution) n'est une étape d'undo : CTRL+Z ne défait pas un changement de fiche."
  evidence: "`store/slices/sceneSlice.ts` `updateScene` ne fait que `set` + `markDirty`, sans `runGraphTransaction` ; `GraphSnapshot` (`store/types/graphState.ts`) n'a pas de `scene`. Relevé à la revue du lot A de 20.20."
- source_spec: `dette 2026-12-26, lot complexité (suite)`
  summary: "La validation d'un lot de dialogues annonce un contrôle du lore qui ne trouve jamais rien : aucune écriture ne pose `gdd_lore_facts`, `context_selections` ni `generation_context` dans une scène. Chaque dialogue du rapport porte donc l'avertissement « lore non applicable »."
  evidence: "`_persisted_lore_facts` et `_lore_issues` (`services/batch_validation_service.py`) sont les seuls lecteurs ; `git grep` ne montre aucun écrivain, et aucune scène de `Assets/` ne porte ces clés. À trancher : lire la vitalité dans le GDD, comme la validation du graphe, ou retirer le contrôle avec la source `lore` du contrat et du rapport (`BatchValidationModal.tsx`)."
- source_spec: `dette 2026-12-26, lot complexité (suite)`
  summary: "(cas limite) Synchroniser une seule fiche d'une base tenue en un seul fichier JSON illisible (marques de conflit git) réécrit ce fichier avec cette seule fiche. La synchronisation complète suivante relit toute la base et la remet."
  evidence: "`read_json_file` rend sa valeur par défaut sur un fichier illisible, et `write_category_records` (`services/gdd_notion_sync_workspace.py`) fusionne avec ce vide (reproduit sur un `Flags.json` factice). Les bases découpées en dossier de fiches ne sont pas concernées."
