---
id: 5
type: story
title: "Retrouver et restaurer une version précédente de la scène"
parent: epic-gestion-de-session-et-sauvegarde
covers: [R6]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Versions.dc.html
after: []
refined: true
hitl: false
risk: medium
---

# Retrouver et restaurer une version précédente de la scène

## Description

Aujourd'hui, une réplique supprimée est perdue dès que la page est rechargée : l'annulation vit en mémoire et le serveur ne garde que le dernier état. Cette story garde des versions de la scène entière et permet d'y revenir.

- **Ce qu'est une version :** les répliques, les réponses, les liens, les mécaniques, le titre, la fiche de scène et les positions du graphe, à un instant donné.
- **Quand il s'en crée une :** seule, au plus une toutes les 10 minutes d'écriture, et toujours avant une suppression, un lot ou un renommage.
- **Ce que l'auteur en fait :** voir la liste, lire les différences avec la scène actuelle, donner un nom à une version, restaurer.

Le tiroir Versions actuel (story 20.17) reste ce qu'il est : les textes successifs d'une seule réplique.

## Requirements

- **R6 — Première version :** WHEN l'auteur modifie une scène sans version, le serveur doit garder l'état d'avant cette modification.
- **R6 — Au fil de l'écriture :** WHEN l'auteur modifie une scène plus de 10 minutes après la dernière version, le serveur doit garder l'état d'avant cette modification comme version.
- **R6 — Avant une suppression :** WHEN un enregistrement retire une réplique que la dernière version ne contient pas, le serveur doit garder l'état d'avant cet enregistrement.
- **R6 — Avant un lot :** WHEN un lot va poser sa première réplique, le serveur doit garder une version de la scène.
- **R6 — Avant un renommage :** WHEN le renommage d'une mécanique va modifier une scène, le serveur doit garder une version de cette scène.
- **R6 — Liste :** WHEN l'auteur ouvre « Versions de la scène », l'application doit lister les versions de la plus récente à la plus ancienne.
- **R6 — Contenu d'une ligne :** L'application doit afficher pour chaque version son heure, son auteur, son origine et son nombre de répliques.
- **R6 — Différences :** WHEN l'auteur choisit une version, l'application doit lister les répliques ajoutées, retirées et modifiées depuis cette version.
- **R6 — Détail d'une réplique :** WHEN l'auteur ouvre une réplique modifiée, l'application doit montrer ses différences mot à mot.
- **R6 — Restaurer :** WHEN l'auteur restaure une version, la scène doit reprendre le contenu entier de cette version.
- **R6 — Version d'avant restauration :** WHEN l'auteur restaure une version, le serveur doit garder d'abord l'état remplacé comme version.
- **R6 — Annuler :** WHEN l'auteur annule une restauration, la scène doit retrouver son état d'avant, fiche de scène comprise.
- **R6 — Génération en cours :** WHEN un texte généré arrive après une restauration, l'application doit le poser si sa réponse est encore à écrire, sinon le garder comme texte sans place.
- **R6 — Nommer :** WHEN l'auteur nomme une version, l'application doit afficher ce nom dans la liste.
- **R6 — Conservation :** Le serveur doit garder les 50 dernières versions sans nom de chaque scène.
- **R6 — Versions nommées :** Le serveur doit garder toute version nommée jusqu'à la suppression de la scène.
- **R6 — Lecture seule :** WHILE la scène est en lecture seule, l'application doit cacher les gestes Nommer et Restaurer.
- **R6 — Aucune version :** IF la scène n'a aucune version, THEN l'application doit afficher « Aucune version précédente ».
- **R6 — Échec :** IF une version ne peut pas être lue, THEN la scène doit rester inchangée.

## Invariants & Boundaries

- Garder une version ne ralentit pas l'enregistrement automatique et ne change pas la révision du document.
- Une version n'entre jamais dans l'export Unity.
- Aucune fenêtre de confirmation : restaurer s'annule.
- Hors périmètre : reprendre une seule réplique d'une version, retrouver une scène supprimée (story 10.3), téléphone.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Au fil de l'écriture | 25 minutes de frappe | Trois versions, aucune par frappe | Test API, horloge simulée |
| Suppression rapide | Scène neuve, trois répliques écrites puis supprimées en moins de 10 minutes, page rechargée | Restauration : les trois reviennent, avec leurs liens | E2E sur le vrai serveur |
| Annuler | Restauration puis « Annuler » | Dialogue et fiche d'avant, à l'identique | Test et E2E |
| Renommage | Mécanique renommée dans la scène ouverte et dans une autre | Une version de chacune, restaurable | Test API et E2E |
| Lot | Lot de trois suites | Une seule version, d'avant la première pose | E2E sur le vrai serveur, modèle factice |
| Génération en cours | Restauration avant la fin du lot | Aucun texte payé perdu | E2E, modèle factice |
| Conservation | 60 versions, dont une nommée parmi les plus anciennes | 50 sans nom, plus la nommée | Test API |
| Lecture seule | Invité | Liste et différences visibles, aucun geste d'écriture | Test |
| Export | Export avant et après création de versions | Fichiers identiques | Test API |
| Version illisible | Fichier de version abîmé | Message, scène inchangée | Test API |

Verify: supprimer trois répliques, recharger la page, ouvrir « Versions de la scène », restaurer la version précédente : les trois répliques reviennent ; « Annuler » les retire à nouveau.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-de-session-et-sauvegarde/epic-gestion-de-session-et-sauvegarde.md, Requirements et Notes
- design — docs/design/refonte-scene/Versions.dc.html (versions d'une réplique, dont la forme est à reprendre)
- règles d'interaction — docs/design/refonte-scene/README.md, § 8 et § 9

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-10.md.
- Decision (2026-12-24, auteur) : une version au plus toutes les 10 minutes, comme pour les templates. Une version par enregistrement ne couvrirait que quelques minutes de frappe.
- Decision (2026-12-24, auteur) : 50 versions sans nom, chiffre d'origine de la story v6.
- Constat : l'annulation actuelle ne porte ni la fiche de scène ni, en partie, le titre ; la restauration doit s'annuler en entier.
- Constat : une scène ouverte dans un autre onglet réécrit sa copie par-dessus celle du serveur. La restauration doit donc passer par la scène ouverte, pas seulement par le serveur.
- Contrôle de plus (risque moyen) : restaurer une vraie scène de l'auteur, comparer le fichier exporté à celui d'origine.
- Maquette : compléter Versions.dc.html avec la liste des versions de la scène et la montrer avec le plan.
