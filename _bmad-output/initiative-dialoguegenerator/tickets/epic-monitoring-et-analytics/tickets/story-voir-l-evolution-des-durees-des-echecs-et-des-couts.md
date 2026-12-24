---
id: 2
type: story
title: "Voir l'évolution des durées, des échecs et des coûts"
parent: epic-monitoring-et-analytics
covers: [R2]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Reglages.dc.html
after: [1]
refined: false
hitl: false
risk: low
---

# Voir l'évolution des durées, des échecs et des coûts

## Description

L'écran Usage et coûts ne montre dans le temps que le coût du mois en cours. Après un changement de modèle, rien ne dit si les générations sont devenues plus lentes, moins fiables ou plus chères. Cette story le montre.

- **Trois courbes par jour :** durée médiane, part d'échecs, coût.
- **Comparaison :** l'écart avec la période précédente, de même longueur.
- **Export :** les appels de la période en CSV.

Les filtres de l'écran s'appliquent aux trois.

## Requirements

- **R2 — Durée par jour :** L'écran Usage et coûts doit afficher la durée médiane de chaque jour de la période choisie.
- **R2 — Échecs par jour :** L'écran Usage et coûts doit afficher le nombre d'appels et la part d'échecs de chaque jour de la période choisie, interruptions exclues.
- **R2 — Coût par jour :** L'écran Usage et coûts doit afficher le coût de chaque jour de la période choisie.
- **R2 — Filtres :** WHEN l'auteur change la période, le modèle ou le compte, les trois graphiques doivent suivre.
- **R2 — Plusieurs modèles :** WHILE aucun modèle n'est filtré, le graphique des coûts doit distinguer les modèles.
- **R2 — Période précédente :** L'écran doit afficher l'écart de durée, d'échecs et de coût avec la période précédente de même longueur.
- **R2 — Rien avant :** IF la période précédente ne contient aucun appel, THEN l'écran doit l'écrire au lieu d'un écart.
- **R2 — Valeur exacte :** WHEN l'auteur atteint un jour à la souris ou au clavier, le graphique doit donner sa date et sa valeur.
- **R2 — Lecture en tableau :** Chaque graphique doit avoir un équivalent en tableau.
- **R2 — Export :** WHEN l'auteur exporte la période, l'application doit remettre un fichier CSV de tous les appels de la période, du modèle et du compte choisis, toutes pages comprises.
- **R2 — Jour local :** Un jour doit aller de minuit à minuit à l'heure de l'auteur.

## Invariants & Boundaries

- Tout compte connecté voit et exporte les appels de toute l'équipe ; l'invité n'a accès à rien.
- L'export ne contient ni prompt, ni texte généré, ni message d'erreur brut.
- Un jour sans appel se lit comme une absence, pas comme une durée nulle.
- Hors périmètre : prévisions, annotations, moyennes mobiles, comparaison libre de deux périodes, temps de réponse de l'API.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Séries | Appels connus sur 60 jours, deux modèles | Valeurs par jour et écarts exacts | Test API |
| Minuit | Appel à 23 h 30, heure de Paris | Compté le bon jour, été et hiver | Test |
| Jours vides | Trois jours sans appel | Trou dans la durée, zéro appel | Test |
| Filtres | Modèle puis période changés | Trois graphiques, écarts et export cohérents | E2E |
| Accès sans souris | Clavier seul | Valeurs lisibles, tableau atteignable | E2E |
| CSV | 120 appels exportés, fichier ouvert dans un tableur français | 120 lignes, accents et nombres corrects | Test et essai |

Verify: choisir les 30 derniers jours : trois graphiques par jour, l'écart avec les 30 jours d'avant, et un export CSV qui s'ouvre dans un tableur.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-monitoring-et-analytics/epic-monitoring-et-analytics.md, Requirements et Notes
- design — docs/design/refonte-scene/Reglages.dc.html ; docs/design/refonte-scene/README.md, § 10 et § 11

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-13.md.
- Constat : 13.1 fournit le filtre par compte, la médiane et le compte des interruptions.
- Constat : l'application n'a pas de bibliothèque de graphiques ; ces trois graphiques simples n'en demandent pas.
- Constat : les jours sont aujourd'hui découpés en temps universel, donc décalés d'une ou deux heures.
- Maquette : la même que 13.1.
