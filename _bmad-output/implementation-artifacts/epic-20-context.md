# Epic 20 Context: Refonte « Scène » — une scène, un texte, trois vues

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

L'auteur n'ouvre plus « Générer », « Éditer » ou « Graphe » mais une **scène**, qui porte sa distribution et son contexte (fin du contexte GDD global) et se lit et s'écrit comme un scénario (SCRIPT), se structure dans un graphe à cartes de texte (GRAPHE) et se joue (JOUER). L'IA devient un geste dans le texte, la technique est à un geste, le panneau de droite disparaît — sans qu'aucune fonction actuelle ne se perde. Epic prioritaire ; elle intègre Epic 18 et remplace Epic 19. Sources de vérité : `docs/design/refonte-scene/` (README et boards `*.dc.html`), `docs/architecture/refonte-scene-architecture.md` (A1–A16), plan de test `_bmad-output/test-artifacts/test-design-epic-20.md`.

## Stories

- Tranche 1 (livrée) : 20.1 Texte ↔ blocs et export golden · 20.2 Preuve de performance · 20.3 Tokens en variables CSS
- Tranche 1 bis (critères dans `epic-18.md`) : 18.4 Annulation (livrée) · 18.8 Indicateur d'enregistrement (livrée) · 18.5a Champ d'écriture seul, testé hors graphe
- Tranche 2 : 20.4 Fiche de scène (livrée) · 20.5 Enveloppe (livrée) · 20.28 Reprise du journal après plantage · 20.25 Contexte, Fiches du GDD, palette · 20.6 Vue Script · 20.7 Cartes de texte · 18.5b, 18.6, 18.7 Édition in-situ · 20.8 Tests en sorties · 18.9 Clavier · 20.9 Lentille technique · 18.11 Non-régression · 20.10 États transverses · 20.24 Jouer · 20.26 Accueil · 20.27 Réglages
- Tranche 3 : 20.11 Emplacement à écrire · 20.12 Remplir en série · 20.13 Réécrire une sélection · 20.14 Diagnostics, aide clavier · 20.21 Discuter avec l'IA · 20.22 Demander depuis la palette · 20.15 Retrait du panneau
- Tranche 4 : 20.16 Papier, Focus · 20.17 Journal d'édition · 20.18 Téléphone et tactile · 20.19 Catalogues mécaniques · 20.20 Ambiance · 20.23 Notes d'intention

## Requirements & Constraints

- **Export Unity identique octet pour octet** pour un document inchangé : golden pytest et Vitest (`p0`, chaque PR) sur `tests/fixtures/unity_dialogues/` ; une correction d'export part dans une PR à part qui régénère le golden. Les métadonnées d'éditeur (`scene`, fin voulue…) sont retirées par les trois chemins d'export.
- **Aucune perte de saisie** : sauvegarde au fil de la frappe, jamais de bouton Enregistrer ; 409 = révision serveur adoptée puis une relance. « HORS LIGNE — MODIFICATIONS GARDÉES » (18.8) doit rester vrai après plantage ou fermeture : le journal local garde tout ce que l'autosave enregistre (nœuds, arêtes, fiche de scène, flags), sa reprise n'est jamais silencieuse (reprendre ou écarter, conflit montré si le serveur a avancé), rien n'est journalisé pour un invité ou en lecture seule, et IndexedDB indisponible se dit une fois et retire la promesse hors ligne.
- **Seuils** (poste Windows de l'auteur, `PERF_STRICT=1`, harnais `e2e/perf-document-load.spec.ts`) : p95 load < 3 s sous 500 nœuds, frappe < 100 ms, glisser < 200 ms ; zoom : p95 images ≤ 16 ms, aucune tâche longue > 50 ms. N'en inventer aucun autre.
- **Coût** : estimation (tokens et €) avant tout appel LLM, dépense engagée et réelle en $ ; aucun appel sans geste explicite ; estimation au-delà du budget restant = refus avant l'appel (429). Pas de seuil en euros pour les lots.
- **Accessibilité** : tout au clavier, contraste AA, nom accessible pour tout élément interactif nouveau (référence NVDA) ; cibles ≥ 24 px, ≥ 44 px sous 1024 px ; un état n'est jamais porté par la couleur seule.
- **Invité** : lecture seule, aucun champ monté, l'interface dit pourquoi.
- **Fini** : tests ciblés verts, lint et typecheck à zéro, T2 avant PR ; preuve UI comparée au board cité ; états du board `Etats` traités ; aucun écran retiré sans sa ligne cochée au README § 13 ; spec e2e cassée migrée, jamais supprimée. La CI ne lance aucun e2e fonctionnel : les invariants de données se testent en Vitest/pytest.
- **Maquette > story** : en cas d'écart, la maquette prime sauf si manifestement moins bonne (le dire) ; un écart se tranche avant la spec.

## Technical Decisions

- **Inchangé** : document canonique Unity JSON (`revision`, `choiceId`, layout distinct), `GraphPromptContextFactory` + `PromptEngine`, structured output.
- **Fiche de scène (A1, livrée)** : clé `scene` dans le contrat HTTP, rangée sur disque dans `Assets/Scenes/{id}.scene.json` (même transaction, même révision), jamais dans `Assets/Dialogue/{id}.json`. Toute génération lit la fiche, plus les sélections globales de `contextStore`. Aucun `speaker` réécrit sans l'auteur.
- **Un seul écrivain du texte (A2, A14)** : un `<textarea>` non contrôlé unique (D4, toute la réplique en brut à l'entrée), monté dans la carte et le bloc de script, écrivant via `updateNode` transactionnel ; champs `data-store-undo`. Dès 18.5b, `NodeEditorPanel` et `UnityDialogueEditor` passent en lecture seule champ par champ (`line` 18.5b, `choices[].text` 18.6, `speaker`/`title` 18.7). Panneau derrière `uiLayoutStore.legacyInspector`, vrai jusqu'à 20.9.
- **Texte ↔ blocs (A3, livré)** : `parseDialogueLine` pour l'affichage seul, chaîne stockée inchangée ; positions `start`/`end` pour curseur, diff, provenance.
- **Script (A4)** : projection d'un chemin `[{choiceIndex, outcome}]` tenu en état d'interface (et `localStorage` pour la reprise), jamais dans le document ; compteurs dérivés en une passe ; mot = `/[\p{L}\p{N}_]+/gu`.
- **IA (A5)** : `generate-node`, `regenerate`, `rewrite-span` (nouveau), `generate/unity-dialogue` pour l'ouverture ; toute génération passe par `estimate-cost` ; connexion parent → nœud faite par le front ; provenance par `capture_llm_calls` + `annotate_generated_nodes`.
- **Graphe (A9, A10)** : dagre `LR` (positions précédentes gardées dans le layout), `TestNode` non rendus (4 issues = handles de la réponse), paliers calculés à `onMoveEnd` dans `graphViewStore`, disposition sur la hauteur au palier « écrire ».
- **Diagnostics (A6)** : calculables dans le front (300 ms, sans réseau) ; jugement LLM à la demande seulement.
- **Journal de reprise locale (ADR-006)** : IndexedDB, `frontend/src/utils/graphJournal.ts` ; aujourd'hui écrit mais jamais relu (`readDocument` sans appelant) et réécrit en entier à chaque modification — viser au plus une écriture par lot d'autosave (mesure sur Voknir, 48 répliques). Reprendre = modification ordinaire (annulable, enregistrée par l'autosave). Tests Vitest avec `fake-indexeddb`. À ne pas confondre avec le journal d'édition (A12).
- **Journal d'édition (A12)** : artefact distinct avec sa propre `revision`, jamais lu par l'export. **Lots (A13)** : jobs FR87/FR88 étendus par emplacement.
- **Thèmes (A8, livré)** : `theme/tokenValues.ts` publiés en `var(--…)` ; Papier = second jeu de valeurs.

## UX & Interaction Patterns

- Enveloppe : en-tête 48 px, classeur 252 px (rail < 1280 px), fiche compacte en une ligne et dépliable, vues SCRIPT · GRAPHE · JOUER à place fixe, barre d'état 28 px (ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE · LOT ··· MOTS · LECTURE · ? RACCOURCIS).
- Carte 360 px : réplique bornée à 12 lignes, réponses jamais coupées, un port par réponse ; paliers écrire ≥ 75 %, lire ≥ 40 % et < 75 %, situer < 40 % ; la carte en écriture reste au palier « écrire ».
- Tiroirs 380 px (Contexte, Versions, Lot, Discussion) et popovers ancrés : ÉCHAP ferme et rend le focus ; aucun panneau permanent.
- Charte maintenue (couleurs, polices, filets, un seul bouton plein bleu) ; aucun chiffre inventé ; on compte des répliques, pas des nœuds.
- Raccourcis en CTRL (jamais ⌘) : ALT+1/2/3 vues, ALT+N nouvelle scène, L lentille, CTRL+K palette ou réécriture sur sélection, CTRL+↵ générer, CTRL+\ Focus ; aucune touche seule ne tire depuis un `<textarea>`.
- Valeurs exactes dans les `style` des boards (config `design-refonte-scene`, port 8973). La spec UX et l'architecture v10 de `planning-artifacts/` ne s'appliquent pas (seule la charte de `design-system-foundation.md` reste).

## Cross-Story Dependencies

- Ordre tranche 2 : 20.4 → 20.5 → 20.28 → 20.25 → 20.6 → 20.7 → 18.5b → 18.6 → 18.7 → 20.8 → 18.9 → 20.9 → 18.11 → 20.10 → 20.24 → 20.26 → 20.27. 18.5a (après 20.1) précède 18.5b, qui attend 20.6 et 20.7.
- 20.2 a retenu le **plan A (360 px)**, mesuré sans nœuds de test : 20.7 reprend ses optimisations et son protocole (`spec-20-2-preuve-performance-cartes-360.md`) ; glisser et frappe se jugent après 20.8.
- 20.28 (ajoutée le 2026-12-03) précède 20.25 ; elle s'appuie sur l'autosave et l'indicateur 18.8 et doit couvrir la fiche de scène de 20.4.
- 20.5 crée la scène côté serveur dès ALT+N et pose la table de redirection des anciennes routes, activée par 20.7, 20.11, 20.15 et 20.26.
- 20.25, 20.26 et 20.27 précèdent 20.11, qui retire la page Générer ; tranche 3 après 20.6, 20.8, 20.25, 20.26 et 20.27. 20.15 attend un mois sans recours au panneau (ou décision de l'auteur) et 20.26.
- Composant de diff construit en 20.21, réutilisé par 20.17 ; 20.23 après 20.17 ; 20.20 après 20.4, 20.5, 20.6 et 20.16.
