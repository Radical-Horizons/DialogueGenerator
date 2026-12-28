---
title: "Utiliser l'application avec un lecteur d'écran"
ticket: 4
status: done
interactive: true
review: "medium"
baseline_revision: "6e3d0b7e4cafd02a90d70495ce4704ccdfebfed3"
---

## Résultat

Un seul lot. À l'écran, seul le lien « Aller au contenu » apparaît, quand il a le focus.

- **Une seule voix** : `store/announcerStore.ts` et `components/shared/Announcer.tsx`, montée à la racine, hors de ce qu'un tiroir rend `inert`. Les zones `status` / `alert` qui répétaient le même événement sont retirées.
- **Bug corrigé** : la fin d'une génération n'était jamais lue (la zone disparaissait avec l'emplacement) et un toast lisait aussi son CSS. Test rouge sur l'ancien code (4 échecs), vert ensuite.
- **Noms** : cartes, répliques, réponses, consignes du Graphe en français ; le nom lu contient toujours le libellé affiché.
- **Structure** : un `h1` par page, un `h2` par réplique du Script, « Aller au contenu ».
- **Focus** : `utils/returnFocus.ts` rend le focus au contrôle d'ouverture ; `ModalFocusTrap` posé sur sept fenêtres du Graphe qui ne le retenaient pas.
- **Audit** : `e2e/scene-accessibility.spec.ts` (`@axe-core/playwright`), joué par la CI avec la suite scène.

## Verification & AC Proof

Chemins relatifs à `frontend/src/`, sauf `e2e/`. Tout a été joué le 2026-12-28.

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
| --- | --- | --- | --- |
| R4 — Cartes | `utils/textCardLayout.ts:403`, `components/graph/nodes/TextCardNode.tsx:159` | `utils/textCardName.test.ts` ; « parcours sans écran » | « Ouverture, Personnage A, 4 réponses », « Sans titre, … », « réplique vide » |
| R4 — Consignes en français | `components/graph/GraphCanvas.tsx:240` | « parcours sans écran » | description lue : « ENTRÉE : écrire la réplique. TAB : carte suivante. … » |
| R4 — Contrôles | noms des boutons, champs et cases | audit axe de tous les écrans, `IconNames.inventory.test.ts` | aucun contrôle sans nom ; 121 cases de Réglages en étaient dépourvues |
| R4 — Messages | `store/toastStore.ts` | `e2e/scene-announcements.spec.ts` « toast : lu une fois » | lu une fois |
| R4 — Génération | `store/writeSlot/announcements.ts` | `scene-announcements` (tiroir fermé, tiroir ouvert, interrompue, en échec) ; `writeSlotStore.jobs.test.ts` | début et fin une fois chacun ; aucun morceau lu |
| R4 — Enregistrement | `components/graph/GraphSaveStatusAnnouncer.tsx`, `hooks/useSaveStateAnnouncement.ts` | `GraphSaveStatusAnnouncer.test.tsx` | échec et reprise lus ; sauvegarde ordinaire muette |
| R4 — Lot | `store/sceneLot/announcements.ts` | `sceneLotStore.follow.test.ts` | fin, erreurs, interruption : une annonce chacune, même interrompu pendant la pose d'une réplique |
| R4 — Titres | `SceneHeader.tsx`, `AppPageShell.tsx`, `LoginForm.tsx`, `UsageDashboard.tsx` | `auditScreen` compte les `h1` | un seul par page |
| R4 — Répliques | `components/scene/script/ScriptBlock.tsx:420` | « Script lu par ses titres » | un `h2` par réplique, dans l'ordre |
| R4 — Sauter au contenu | `components/shared/SkipLink.tsx` | « premier TAB de chaque page » ; « Script : TAB va à la suite à écrire » | premier arrêt partout, sauf Script, où il reste le premier élément |
| R4 — Fenêtres | `components/shared/ModalFocusTrap.tsx`, `hooks/useModalDrawer.ts` | `modalKeyboard.test.tsx` ; E2E « Fenêtres modales » | TAB et MAJ+TAB restent dedans |
| R4 — Fermeture | `utils/returnFocus.ts` | mêmes tests | focus rendu au contrôle d'ouverture |
| R4 — Contrôle disparu | `utils/returnFocus.ts`, `components/graph/focusSelectedCard.ts` | mêmes tests | carte sélectionnée dans le Graphe, sinon titre de la page |
| R4 — Audit | `e2e/helpers/axe.ts` | `e2e/scene-accessibility.spec.ts` | aucun défaut grave ou critique hors l'exception écrite |
| Invariant — écran inchangé | signe A− / A+ passé en CSS, `lineHeight` des titres de prompt gardé | captures, relecture | seul le lien change ; pas de comparaison d'images automatique |
| Invariant — ordre de TAB | `cardTabOrder.ts` inchangé pour TAB | `e2e/scene-keyboard.spec.ts` | vert |
| Invariant — exceptions nommées | `e2e/helpers/axe.ts` | audit | une exception, avec sa raison |
| Cas — Fenêtres (E2E) | — | comparaison de répliques et d'options, confirmation, mot de passe, aperçu d'export, validation par lot, éditeur de template, aperçu Notion, menus « Actions ▾ » et « fiche de scène ▾ » | focus gardé puis rendu, audit propre |
| Cas — Parcours sans écran | — | « parcours sans écran : ouvrir, lire, écrire, relier, générer, jouer, exporter » | vert, par les seuls noms et annonces |
| Cas — NVDA | — | — | NOT VERIFIED : NVDA n'est pas installé sur ce poste |

Commandes finales : `lint:python`, `typecheck:python`, pytest `not slow` (5207 réussis, 1 ignoré), ESLint, `tsc`, Vitest (5471 réussis, 1 ignoré), `test:e2e:auth` (14), `test:e2e:pwa` (3), `check:bundle` (339,8 Ko pour 360). Specs scène jouées par groupes : une seule en échec au dernier passage, corrigée et rejouée (8 réussis). `scene-backup`, `scene-conflict`, `scene-context-drawer` et `scene-health` ont réussi avant les correctifs de relecture et ne sont pas rejouées en local : la CI les joue.

`scene-accessibility` prend environ 2 min 40 à elle seule en CI.

Correctif après le premier passage de la CI : le test « … confirmation, aperçu Notion » dépendait de la `NOTION_API_KEY` du poste, parce que la simulation posait `token_configured` à la racine et non dans `config`. Rejoué avec la clé vidée : échec sans le correctif, puis 18 réussis (`scene-accessibility` et `scene-announcements` entières). `playwright.config.ts` vide désormais cette clé avec le modèle factice, comme en CI.

## Parcours NVDA à faire par l'auteur

L'écoute reste à faire. Prévoir une dizaine de minutes, dans Chrome, sur une scène de travail dupliquée. NVDA ajoute ses propres mots (« bouton », « titre niveau 2 ») autour des textes ci-dessous.

| # | Geste | Texte attendu |
| --- | --- | --- |
| 1 | Ouvrir l'Accueil, presser TAB | « Aller au contenu » |
| 2 | ENTRÉE, puis H jusqu'au titre ; ouvrir la scène dans la liste | le titre de la scène, en titre de niveau 1 |
| 3 | ALT+1 (Script), puis 2 plusieurs fois | « Réplique Ouverture de … », puis la réplique suivante |
| 4 | Aller sur une réplique | « Réplique de … : <texte>, Entrée pour écrire » |
| 5 | ENTRÉE, écrire un mot, ÉCHAP | le champ « Réplique de … », puis le retour au bouton ; aucune annonce de sauvegarde |
| 6 | Aller sur une réponse | « Réponse 1 : <texte>, Entrée pour écrire » |
| 7 | ALT+2 (Graphe), TAB jusqu'à une carte | « <titre>, <locuteur>, 2 réponses », puis les consignes « ENTRÉE : écrire la réplique. TAB : carte suivante. … » |
| 8 | Sur une suite à écrire, lancer la génération (CTRL+ENTRÉE) | « Génération en cours », puis « Réplique générée », une fois chacun |
| 9 | Refaire l'étape 8 et ouvrir aussitôt le tiroir Contexte | les deux mêmes annonces, tiroir ouvert |
| 10 | Couper le serveur, écrire un mot, attendre deux secondes, puis le relancer | « Hors ligne — modifications gardées », puis « Enregistré à … » |
| 11 | ALT+3 (Jouer), choisir une réponse | la réplique suivante et son locuteur |

L'étape 9 est la plus utile : les tests vérifient la zone d'annonce, pas la voix de NVDA quand une fenêtre modale est ouverte.

## Rulings

- Ruling: dans le Graphe, contrôle d'ouverture disparu, le focus va à la carte sélectionnée, et au titre seulement sans carte sélectionnée - décision de l'auteur, écart voulu au ticket - coût si faux : une ligne (`registerFocusFallback`).
- Ruling: le nom lu dit « Réponse 1 », l'écran garde « 01 » - décision de l'auteur - coût si faux : un libellé.
- Ruling: la carte a le rôle `group` au lieu de `button` - un lecteur d'écran ne lit pas le contenu d'un bouton ; l'exception `nested-interactive` prévue devient inutile et n'est pas écrite - coût si faux : une ligne dans `TextCardNode`, plus l'exception.
- Ruling: le nom lu contient le libellé affiché (« Fermer, ÉCHAP », « Disposer : choisir la direction ») - règle axe `label-content-name-mismatch`, commande vocale - coût si faux : des noms à raccourcir.
- Ruling: le mode Focus n'est audité qu'en contraste élevé - il atténue exprès l'en-tête (opacité 0,4) au contraste normal, et n'est pas dans la liste du ticket - coût si faux : revoir cette atténuation.
- Ruling: « Aller à un nœud » amène le focus sur la carte choisie, même si le contrôle d'ouverture existe encore - sinon ENTRÉE ouvrirait la carte quittée - coût si faux : une ligne.
- Ruling: quand un geste échoue faute d'enregistrement (garder une réplique, ouvrir une autre scène), deux phrases sont lues : l'état d'enregistrement avec sa raison, et la conséquence du geste - ce sont deux faits, et la seconde seule dit que le geste n'a pas eu lieu - coût si faux : rendre le toast muet.

## Review

Niveau `medium`, trois relecteurs indépendants (annonces ; focus et fenêtres ; noms et contrats croisés). Verdict : la structure tient, défauts corrigés en une passe, tests rouges d'abord pour les cinq plus subtils.

Corrigé : budget déjà atteint muet à l'ouverture d'un emplacement ; annonces doublées (lancement de lot refusé, export réussi, restauration de template, création de voix, réessai d'un job oublié, lot interrompu pendant une pose) ; option rejetée muette ; fermeture de « Filtres » qui volait le focus ; « Aller à un nœud » qui le laissait sur la carte quittée ; « Génération batch » qui s'ouvrait sur « Annuler » ; hauteur de ligne d'un titre de prompt ; repli mort de la comparaison ; assertions E2E qui trouvaient le toast et sa copie lue.

Écarté :
- « Créer un nœud vide » perdrait le curseur : non reproduit, `e2e/scene-keyboard.spec.ts` passe sur le code relu. Le réessai de focus a quand même été rendu plus tolérant.
- Doublon à l'échec d'ouverture d'une autre scène : voir le dernier Ruling.

Non couvert : écoute réelle avec NVDA.
