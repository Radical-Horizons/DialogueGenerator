---
id: 6
type: story
title: "Savoir quand refaire la recherche"
parent: epic-rlm-context-selector-selection
covers: [R1]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
after: [5]
refined: true
hitl: false
risk: low
---

# Savoir quand refaire la recherche

## Description

Une recherche gardée peut ne plus correspondre à la scène. Le tiroir Contexte le signale et dit pourquoi ; il ne relance jamais rien seul.

- **Ce qui périme une recherche :** un changement du brief, de la distribution, du lieu ou des tons, ou une fiche choisie disparue du GDD.
- **Ce qui ne la périme pas :** renommer la scène, écrire des répliques, ajouter une fiche à la main, une synchronisation Notion sans perte.
- **Preuve de l'epic :** le parcours entier est rejoué de bout en bout, puis sur trois vraies scènes avec Luna.

## Requirements

- **R1 — Recherche à refaire :** WHEN le brief, la distribution, le lieu ou les tons diffèrent de ceux de la recherche, le tiroir doit afficher « RECHERCHE À REFAIRE ».
- **R1 — Raison :** WHILE une recherche est à refaire, le tiroir doit nommer ce qui a changé.
- **R1 — Retour en arrière :** WHEN la fiche de scène retrouve les valeurs de la recherche, la mention doit disparaître.
- **R1 — Barre d'état :** WHILE une recherche est à refaire, le segment CONTEXTE de la barre d'état doit porter une marque.
- **R1 — Toujours utilisée :** WHILE une recherche est à refaire, les générations doivent continuer d'envoyer ses fiches.
- **R1 — Perte signalée :** IF une fiche choisie n'existe plus dans le GDD, THEN le tiroir doit afficher « RECHERCHE À REFAIRE » avec son nom.
- **R1 — Fiche disparue :** IF une fiche choisie n'existe plus dans le GDD, THEN sa ligne doit afficher « INTROUVABLE ».
- **R1 — Génération sans la fiche :** IF une fiche choisie n'existe plus dans le GDD, THEN la génération doit partir sans elle.
- **R1 — Section disparue :** IF aucune section choisie d'une fiche n'existe plus, THEN la génération doit envoyer l'extrait habituel de cette fiche.
- **R1 — Fiche à jour :** WHEN une fiche choisie a changé dans le GDD, la génération suivante doit envoyer son texte à jour.

## Invariants & Boundaries

- Signaler une recherche à refaire n'appelle jamais le modèle.
- Aucune recherche ne se relance seule.
- Une synchronisation qui ne retire rien aux fiches choisies ne signale rien.
- Hors périmètre : téléphone, réglage du modèle de recherche.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Chaque cause | Brief, PNJ, PJ, lieu, tons modifiés un par un | Mention et raison exactes | Test par cause |
| Retour | Valeur d'origine remise | Mention absente | Test |
| Sans effet | Titre changé, réplique écrite, fiche ajoutée à la main | Aucune mention | Test |
| Fiche disparue | Fiche choisie retirée du GDD | INTROUVABLE, génération sans erreur | Test API |
| Texte à jour | Section choisie modifiée dans le GDD | Nouveau texte dans le prompt | Test API |
| Parcours entier | Chercher, garder, écarter, générer, recharger, modifier le brief, relancer | Chaque étape visible dans l'interface et dans le prompt | E2E sur le vrai serveur, modèle joué |
| Vraies scènes | Trois scènes de l'auteur, une recherche Luna chacune, puis une même suite avec et sans recherche | Fiches utiles présentes, contexte plus court ; les textes des deux versions sont remis à l'auteur | Essais réels, 9 générations au plus |

Verify: après une recherche, changer le brief. Le tiroir dit « RECHERCHE À REFAIRE » et pourquoi. Remettre l'ancien brief : la mention disparaît.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/epic-rlm-context-selector-selection.md, Requirements et Notes
- design — docs/design/refonte-scene/Contexte.dc.html (tiroir actuel, à compléter : voir Notes)
- architecture — _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
- contrat — docs/api/api-contracts-api.md, `POST /api/v1/context/select-context`

## Notes

- Decision (2026-12-23) : réécrite ; l'affichage des échecs passe dans 15.4. Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-15.md.
- Decision (2026-12-24, auteur) : les tons comptent dans la péremption, car ils font partie de ce que lit la recherche.
- Decision (2026-12-24, auteur) : le titre ne compte pas, car le retoucher ne change pas la scène.
- Constat : 15.4 enregistre avec la recherche les valeurs du lancement ; c'est à elles que l'on compare.
- Constat : quand les sections choisies d'une fiche `full` ont toutes disparu, le rendu actuel envoie la fiche entière, pas l'extrait : à changer pour les scènes avec recherche.
- Constat : le repli serveur est livré et testé (15.3, tests/api/test_select_context.py, modèle joué tests/fixtures/scripted_selection.py). Le modèle factice de l'application rend toujours un repli : l'e2e a besoin du modèle joué côté serveur.
- Essais réels : `gpt-6-luna` pour la recherche et les générations. Une recherche compte plusieurs appels : annoncer le coût maximal avec le plan.
- Maquette : compléter docs/design/refonte-scene/Contexte.dc.html (à refaire, introuvable) et la montrer avec le plan.
