---
id: 1
type: story
title: "Savoir ce que durent les générations, et voir ses propres chiffres"
parent: epic-monitoring-et-analytics
covers: [R1]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Reglages.dc.html
after: []
refined: false
hitl: false
risk: medium
---

# Savoir ce que durent les générations, et voir ses propres chiffres

## Description

L'écran Usage et coûts donne une seule durée moyenne, tous modèles et toutes actions mêlés : elle ne dit pas lequel est lent. Il montre aussi à chacun, invité compris, les appels de tous les comptes ; le serveur donne même les prompts et les réponses d'une scène à qui en connaît l'identifiant. Cette story corrige les deux.

- **Durées :** la durée habituelle et la durée des cas lents, par modèle et par type d'action, en termes d'auteur (suite, variante, lot, réécriture, recherche de fiches…).
- **Cas lents :** les appels les plus longs, avec un lien vers la réplique produite.
- **Accès :** ses propres appels ; tout pour l'administrateur ; rien pour l'invité.

## Requirements

- **R1 — Durée habituelle :** L'écran Usage et coûts doit afficher la durée médiane des appels réussis de la période.
- **R1 — Cas lents :** L'écran Usage et coûts doit afficher la durée sous laquelle passent 95 % des appels réussis de la période.
- **R1 — Par modèle :** L'écran Usage et coûts doit donner ces deux durées et le nombre d'appels pour chaque modèle.
- **R1 — Par action :** L'écran Usage et coûts doit donner ces deux durées et le nombre d'appels pour chaque type d'action, nommé en français.
- **R1 — Type inscrit :** WHEN un appel au modèle se termine, le serveur doit inscrire son type d'action, suite, variante, lot et régénération distingués.
- **R1 — Recherche de fiches :** L'écran doit compter une recherche de fiches comme une seule action, de la durée totale de ses tours.
- **R1 — Trop peu d'appels :** IF un groupe compte moins de 20 appels réussis, THEN l'écran doit afficher sa médiane sans la durée des cas lents.
- **R1 — Tri :** WHEN l'auteur trie l'historique par durée, l'écran doit lister les appels de la période du plus long au plus court.
- **R1 — Aller à la réplique :** WHEN l'auteur ouvre un appel lié à une réplique existante, l'application doit montrer cette réplique dans sa scène.
- **R1 — Réplique disparue :** IF la réplique d'un appel n'existe plus, THEN l'écran doit l'indiquer sans lien.
- **R1 — Cause inscrite :** WHEN un appel n'aboutit pas, le serveur doit inscrire s'il a été interrompu par l'auteur ou s'il a échoué.
- **R1 — Interruptions :** L'écran doit compter les générations interrompues par l'auteur à part des échecs.
- **R1 — Ses appels :** Le serveur doit limiter l'historique et les statistiques d'un écrivain à ses propres appels.
- **R1 — Scène d'un autre :** IF un écrivain demande les prompts, les réponses ou les coûts d'une scène qu'il ne peut pas lire, THEN le serveur doit refuser.
- **R1 — Administrateur :** WHERE le compte est administrateur, l'écran doit permettre de voir tous les comptes ou un seul.
- **R1 — Invité :** IF un invité appelle une route de suivi d'usage, THEN le serveur doit refuser.
- **R1 — Entrée cachée :** WHILE l'utilisateur est invité, aucun menu, aucun panneau ni aucune palette ne doit montrer d'accès à l'usage ou aux coûts.

## Invariants & Boundaries

- Tous les chiffres de l'écran portent sur le même compte et la même période, budget et courbe du mois exceptés (13.2 remplace la courbe).
- Le calcul du budget et le contrôle des dépenses ne changent pas.
- Hors périmètre : temps de réponse de l'API, chronomètre en direct, alertes, durée des étapes d'une génération.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Calcul | Jeu d'appels aux durées connues, deux modèles, trois actions | Médianes et seuils à 95 % exacts | Test API |
| Types d'action | Une suite, une variante, un lot de deux, une recherche de trois tours | Quatre types nommés ; la recherche compte pour une | Test API, modèle factice |
| Petit groupe | 19 puis 20 appels réussis | Médiane seule, puis les deux | Test |
| Cloisonnement | Deux écrivains, un administrateur, un invité, sur chaque route de suivi d'usage | Ses appels et ses scènes ; tout ; refus | Test API |
| Interruption | Un échec, une interruption | Comptés séparément, coût des deux gardé | Test API |
| Lien | Appel lié, puis réplique supprimée | Réplique montrée ; mention sans lien | E2E |
| Anciens appels | Appels sans compte ou sans type d'action | Vus de l'administrateur, « autre » | Test API |

Verify: ouvrir Usage et coûts avec deux comptes différents : chacun voit ses seuls appels, avec la durée médiane par modèle.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-monitoring-et-analytics/epic-monitoring-et-analytics.md, Requirements et Notes
- design — docs/design/refonte-scene/Reglages.dc.html ; docs/design/refonte-scene/README.md, § 13 (Usage non redessiné)

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-13.md.
- Assumption : le temps de réponse de l'API sort de l'écran de l'auteur, qui n'en ferait rien. Il reste lisible dans les journaux du serveur.
- Constat : au 2026-12-24, l'historique et les statistiques d'usage ne sont pas filtrés par compte et sont ouverts à l'invité. Le budget et le coût par jour, eux, le sont.
- Constat : les appels gardent modèle, durée, compte, scène et réplique, mais suite, variante, lot et régénération sont inscrits sans type d'action, et une interruption ne se reconnaît qu'au texte de son message.
- Constat : les prompts et réponses d'une scène, un extrait de réponse et une écriture (marquer un appel supprimé) sont eux aussi ouverts à l'invité.
- Constat : un test de l'écran Fiches attend l'entrée Usage dans la palette de l'invité : à adapter.
- Contrôle de plus (risque moyen) : appels directs au serveur avec un jeton d'invité et un jeton d'écrivain.
- Maquette : Usage et coûts n'a pas de board ; en proposer un avec le plan, valable aussi pour 13.2.
