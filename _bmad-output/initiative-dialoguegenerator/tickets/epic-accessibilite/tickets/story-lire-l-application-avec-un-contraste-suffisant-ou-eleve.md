---
id: 3
type: story
title: "Lire l'application avec un contraste suffisant, ou élevé"
parent: epic-accessibilite
covers: [R3]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Papier.dc.html
  - docs/design/refonte-scene/Reglages.dc.html
after: []
refined: true
hitl: false
risk: low
---

# Lire l'application avec un contraste suffisant, ou élevé

## Description

L'application promet un contraste de texte d'au moins 4,5:1 dans ses deux thèmes. C'est vérifié pour Papier, pas pour Nuit, où plusieurs textes discrets passent dessous. Cette story tient la promesse et ajoute un niveau élevé.

- **Nuit corrigé :** les textes sous le seuil montent juste assez pour le passer, en gardant des niveaux de gris distincts ; un contrôle automatique empêche la régression.
- **Contraste élevé :** un réglage d'Apparence, pour Nuit et pour Papier.
- **Suivre le système :** le réglage de contraste de l'ordinateur est respecté.

## Requirements

- **R3 — Nuit, textes :** Tout texte actif du thème Nuit doit avoir un contraste d'au moins 4,5:1 avec son fond.
- **R3 — Nuit, traits :** Tout bord de champ et tout anneau de focus du thème Nuit doit avoir un contraste d'au moins 3:1 avec son fond.
- **R3 — Réglage :** La section Apparence doit proposer un contraste Normal, Élevé ou Suivre le système.
- **R3 — Défaut :** Sans choix de l'utilisateur, le contraste doit suivre le système.
- **R3 — Élevé, textes :** WHILE le contraste est élevé, tout texte actif doit avoir un contraste d'au moins 7:1 avec son fond.
- **R3 — Élevé, traits :** WHILE le contraste est élevé, les bords de champ, de carte et de bouton doivent avoir un contraste d'au moins 4,5:1 avec leur fond.
- **R3 — Immédiat :** WHEN l'utilisateur change le contraste, l'application doit l'appliquer sans rechargement.
- **R3 — Gardé :** WHEN l'utilisateur se reconnecte sur un autre poste, l'application doit appliquer le contraste de son compte.
- **R3 — Sans clignotement :** WHEN la page se charge sur un poste où le contraste a déjà été appliqué, le premier affichage doit le porter.
- **R3 — Suivre le système :** WHILE le réglage suit le système, l'application doit passer au contraste élevé quand l'ordinateur le demande.
- **R3 — Couleurs forcées :** WHILE Windows impose ses couleurs de contraste, la sélection, le focus et les états doivent rester visibles.
- **R3 — Invité :** L'invité doit pouvoir régler le contraste sur son poste.

## Invariants & Boundaries

- Au contraste normal, Papier reste identique ; en Nuit, seules changent les couleurs sous le seuil.
- L'atténuation du mode Focus reste volontaire au contraste normal ; elle est levée au contraste élevé.
- Les contrôles inactifs sont exemptés, comme dans la norme.
- Hors périmètre : choix libre des couleurs, nouveau thème.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Paires Nuit | Chaque texte sur chaque fond où il s'affiche | 4,5:1 au moins | Test automatique, comme pour Papier |
| Paires en élevé | Nuit et Papier | 7:1 pour les textes, 4,5:1 pour les bords | Test automatique |
| Écrans réels | Script, Graphe, Jouer, Accueil, Fiches, Réglages, dans les quatre combinaisons, ambiance Pleine et Aucune | Aucun texte sous le seuil | Mesure dans le navigateur |
| Chargement | Contraste élevé, page rechargée | Aucun passage par le contraste normal | E2E |
| Système | Préférence de contraste changée application ouverte | Bascule en direct | E2E |
| Couleurs forcées | Mode contraste de Windows simulé | Focus, sélection et états visibles | E2E, captures regardées |

Verify: Réglages › Apparence, choisir le contraste élevé : les textes s'éclaircissent aussitôt en Nuit, s'assombrissent en Papier, et le choix tient après rechargement.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-accessibilite/epic-accessibilite.md, Requirements et Notes
- design — docs/design/refonte-scene/README.md, § 10 et § 11 ; docs/design/refonte-scene/Papier.dc.html
- norme — docs/design/refonte-scene/README.md, § 11 (texte 4,5:1 dans les deux thèmes)

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-14.md.
- Decision (2026-12-24, auteur) : le choix libre des couleurs sort de la story : deux niveaux contrôlés garantissent la lisibilité, un choix libre non.
- Decision (2026-12-24, auteur) : la correction de Nuit déroge à la règle « Nuit identique au pixel » de la story 20.16, pour les seules couleurs sous le seuil.
- Mesures du 2026-12-24 en Nuit : libellés à 4,4:1 sur une carte et 3,8:1 sur son en-tête ; sur l'en-tête d'une carte sélectionnée, de 3,2 à 4,2:1 selon le texte.
- Constat : cet en-tête sélectionné demande ses propres couleurs de texte ou un fond plus sombre ; y monter les trois gris communs les rendrait identiques.
- Constat : 7:1 est atteignable dans les deux thèmes, couleurs d'erreur, d'alerte et de lien comprises.
- Maquette : ajouter le réglage à Reglages.dc.html et montrer avec le plan Nuit avant et après.
