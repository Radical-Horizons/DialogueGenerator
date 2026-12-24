---
id: 4
type: story
title: "Utiliser l'application avec un lecteur d'écran"
parent: epic-accessibilite
covers: [R4]
context:
  - docs/design/refonte-scene/README.md
after: []
refined: false
hitl: false
risk: medium
---

# Utiliser l'application avec un lecteur d'écran

## Description

Une bonne partie du chemin est faite : le Script se lit comme un texte, les cartes se parcourent au clavier, les générations et l'enregistrement sont annoncés. Il reste des trous, et rien ne vérifie l'ensemble. Cette story les comble.

- **Noms :** chaque carte, bouton et champ dit ce qu'il est, en français.
- **Annonces :** les messages de l'application sont lus, sans flot pendant une génération.
- **Structure :** un titre principal par page, des zones repérables, un lien pour sauter au contenu.
- **Garde :** un audit automatique des écrans principaux, joué avec les tests.

## Requirements

- **R4 — Cartes :** Chaque carte du Graphe doit avoir un nom qui donne le locuteur, le titre et le nombre de réponses.
- **R4 — Consignes en français :** Les consignes de clavier du Graphe lues par un lecteur d'écran doivent être en français.
- **R4 — Contrôles :** Chaque bouton, lien et champ doit avoir un nom.
- **R4 — Messages :** WHEN l'application affiche un message temporaire, un lecteur d'écran doit le lire.
- **R4 — Génération :** WHILE une réplique s'écrit, l'application doit annoncer le début et la fin, sans lire chaque morceau reçu.
- **R4 — Lot :** WHILE un lot tourne, l'application doit annoncer sa fin, ses erreurs et son interruption.
- **R4 — Titres :** Chaque page doit avoir un seul titre principal.
- **R4 — Répliques :** Un lecteur d'écran doit pouvoir passer d'une réplique du Script à la suivante par les titres.
- **R4 — Sauter au contenu :** WHEN l'utilisateur presse TAB en arrivant sur une page, le premier arrêt doit être « Aller au contenu ».
- **R4 — Fenêtres :** WHILE une fenêtre modale est ouverte, le focus clavier doit rester dedans.
- **R4 — Fermeture :** WHEN une fenêtre modale se ferme, le focus doit revenir au contrôle qui l'a ouverte.
- **R4 — Audit :** L'audit automatique des écrans principaux ne doit relever aucun problème grave ou critique hors exceptions écrites.

## Invariants & Boundaries

- Rien ne change à l'écran, sauf le lien « Aller au contenu » quand il a le focus.
- L'ordre de TAB du Graphe et du Script (stories 18.9 et 20.14) ne change pas.
- Chaque exception de l'audit est nommée, avec sa raison.
- Hors périmètre : anciens écrans masqués par défaut, glisser une carte au lecteur d'écran.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Audit | Accueil, Script, Graphe, Jouer, Fiches, Réglages, Profils, Usage, Aide, connexion ; tiroirs et fenêtres ouverts | Aucun problème grave ou critique hors exceptions | Audit automatique dans la suite E2E |
| Noms | Carte avec et sans titre, réplique vide | Nom utile dans les trois cas | Test |
| Annonces | Génération, lot, erreur, annulation, enregistrement | Une annonce par événement | Test des zones d'annonce |
| Fenêtres | Comparaison d'options, Partager, Permissions, menu du compte | Focus gardé puis rendu | E2E |
| Parcours sans écran | Ouvrir, lire, écrire, relier, générer, jouer, exporter | Faisable avec les seuls noms et annonces | Parcours sur l'arbre d'accessibilité, puis NVDA si disponible |

Verify: avec un lecteur d'écran et sans regarder : ouvrir une scène, lire une réplique, en écrire une, suivre une réponse, enregistrer.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-accessibilite/epic-accessibilite.md, Requirements et Notes
- règles — docs/design/refonte-scene/README.md, § 8 et § 11

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-14.md.
- Assumption : la mention « V2.0+ » tombe : le clavier et une partie des annonces sont livrés.
- Constat : une carte est un bouton qui contient d'autres boutons ; l'audit le signalera sans doute. C'est l'exception attendue, voulue par la story 18.9.
- Constat : aucun outil d'audit n'est installé ; en ajouter un aux dépendances de développement.
- Contrôle de plus (risque moyen) : écoute d'un parcours complet avec NVDA, gratuit sous Windows.
