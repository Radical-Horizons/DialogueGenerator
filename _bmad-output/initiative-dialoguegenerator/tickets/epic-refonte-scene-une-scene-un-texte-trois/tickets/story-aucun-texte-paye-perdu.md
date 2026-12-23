---
id: 29
type: story
title: "Aucun texte payé perdu"
parent: epic-refonte-scene-une-scene-un-texte-trois
covers: [R12, R13, R19, R20]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Lot.dc.html
  - docs/design/refonte-scene/Generer.dc.html
  - docs/design/refonte-scene/Etats.dc.html
  - docs/architecture/refonte-scene-architecture.md
after: []
refined: true
hitl: false
risk: high
---

# Aucun texte payé perdu

## Description

Tout texte généré et facturé arrive sous la bonne réponse, une seule fois. Il reste récupérable quand l'auteur change de scène, recharge la page, annule, interrompt ou reprend.

## Requirements

Un « emplacement » est une suite à écrire. « Sans place » désigne un texte reçu dont la réponse n'existe plus ou mène déjà ailleurs.

**Lot**

- **R20 — Reprise, réponses déplacées :** WHEN un lot reprend après un ajout, une suppression ou un déplacement de réponses, le serveur doit retrouver chaque emplacement par l'identité de sa réponse.
- **R20 — Reprise, réponse supprimée :** IF la réponse d'un emplacement restant a été supprimée, THEN le serveur doit marquer cet emplacement ignoré sans appeler le modèle.
- **R20 — Exclusion au lancement :** WHEN un lot est lancé, le lot doit exclure tout emplacement dont une génération est en cours ou dont un texte reçu attend.
- **R20 — Exclusion annoncée :** WHILE le tiroir Lot montre son estimation, le tiroir doit afficher le nombre d'emplacements exclus pour cette raison.
- **R20 — Lot en cours :** IF l'auteur demande une génération sur un emplacement encore à écrire du lot en cours, THEN l'emplacement doit la refuser en nommant le lot.
- **R20 — Changement de scène :** WHEN la réponse à un lancement, une reprise ou une interruption arrive après un changement de scène, la scène ouverte doit rester inchangée.
- **R20 — Retour dans la scène :** WHEN l'auteur rouvre la scène d'un lot, la scène doit afficher ce lot avec ses textes reçus.

**Emplacement à écrire**

- **R12 — Fin scène fermée :** WHEN une génération finit scène fermée puis que la page est rechargée, la réouverture de la scène doit rendre le texte reçu.
- **R12 — Sans place :** IF un texte reçu est sans place, THEN l'application doit le garder lisible et copiable jusqu'à ce que l'auteur l'écarte.
- **R12 — Quatre issues :** WHEN l'auteur change de scène pendant le lancement de « 4 ISSUES », chaque génération doit utiliser les données de la scène de départ.

**Options et annulation**

- **R13 — Réessayer scène fermée :** WHEN « Réessayer » finit scène fermée, la réouverture doit proposer la nouvelle option en laissant la réplique affichée inchangée.
- **R13 — Annuler une variante :** WHEN l'auteur annule après l'arrivée d'une variante, la barre d'options doit indiquer l'option dont le texte est affiché.
- **R13 — Aucune option écrasée :** WHEN l'auteur change d'option après une annulation, chaque option reçue doit garder son texte.
- **R13 — Annuler un rejet :** WHEN l'auteur rejette une réplique puis annule une fois, la réplique doit revenir reliée à sa réponse, son issue ou sa suite d'origine.

**Journal d'édition**

- **R19 — Journal illisible :** IF la lecture du journal échoue à l'ouverture, THEN l'application doit relire le journal sans action de l'auteur.
- **R19 — Séance gardée :** WHEN l'auteur quitte une scène au journal non lu, l'application doit garder les versions et options de la séance.

## Invariants & Boundaries

- Le serveur n'écrit jamais le document d'un lot ; le front pose les textes.
- Rien de cette story n'entre dans l'export Unity.
- Une arrivée posée reste une seule étape d'annulation.
- Un texte rejeté par l'auteur ne revient jamais tout seul.
- Hors périmètre : droits d'édition et notes d'intention des lots (F10 à F12), historique après une « SUITE » (F13), options lors d'un renommage (F14).

## Verification

Chaque cas échoue sur la v1.14.4 avant d'être corrigé. Les cas marqués « vrai serveur » passent par l'API réelle avec le modèle factice, sans client factice.

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| F2, déplacement | Lot de 3 interrompu après 1 ; première réponse supprimée ; reprise | Chaque texte est sous sa réponse ; rien sous une autre | E2E, vrai serveur |
| F2, suppression | Lot de 3 interrompu après 1 ; réponse d'un emplacement restant supprimée ; reprise | Emplacement ignoré ; un appel de moins au modèle | Test API |
| F3, avant le lot | Génération en cours sur A ; lot sur A, B, C | Lot de 2 ; tiroir : 1 exclu ; A facturé une fois | E2E, vrai serveur |
| F3, pendant le lot | Lot en cours ; CTRL+↵ sur un emplacement du lot | Refus qui nomme le lot ; aucun appel | Test front |
| F4 | Génération lancée ; scène quittée ; fin ; rechargement ; réouverture | Texte rendu | E2E, vrai serveur |
| Sans place | Réponse supprimée pendant sa génération | Texte lisible et copiable, encore là après rechargement | E2E |
| F5 | « Réessayer » fini scène fermée ; réouverture | Réplique inchangée ; nouvelle option intacte | Test front |
| F6 | Variante reçue ; CTRL+Z ; ‹ puis › | Rang juste ; texte des deux options intact | Test front |
| F7, lot | Lancement dans A ; passage à B avant la réponse | B sans lot ; retour dans A : lot visible | Test front |
| F7, issues | « 4 ISSUES » dans A ; passage à B avant le deuxième envoi | Quatre requêtes construites sur A | Test front |
| F8 | Rejet puis un CTRL+Z, depuis une réponse, une issue, une suite | Réplique revenue et reliée ; lien présent après rechargement | Test front et E2E |
| F9 | Lecture du journal en échec ; réplique générée ; autre scène ; retour | Versions et options de la séance présentes, fusionnées avec celles du journal | Test front |

Contrôle en plus, à cause du risque élevé : comparer le nombre d'appels facturés au nombre de textes posés, sans place ou rejetés. Les deux nombres doivent être égaux.

Verify: dans une scène, interrompre un lot, supprimer une réponse, reprendre, changer de scène, puis recharger. Chaque texte payé est sous sa réponse ou signalé sans place.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/epic-refonte-scene-une-scene-un-texte-trois.md, Requirements R12, R13, R19, R20
- rétrospective — _bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/epic-refonte-scene-une-scene-un-texte-trois-retrospective.md, Findings F2 à F9
- design — docs/design/refonte-scene/README.md, sections 6 et 8 ; boards Lot, Generer, Etats
- architecture — docs/architecture/refonte-scene-architecture.md

## Notes

- Decision (2026-12-23) : story ajoutée après la rétrospective de l'epic 20, à la demande de l'auteur.
- Decision (2026-12-23, l'auteur) : une suite déjà en génération est exclue du lot, plutôt que de bloquer le lancement du lot.
- Decision (2026-12-23, l'auteur) : pendant un lot, une suite qu'il doit encore écrire refuse une génération isolée ; l'auteur peut toujours y taper sa réplique.
- Decision (2026-12-23, l'auteur) : un texte sans place reste visible jusqu'à ce que l'auteur l'écarte, au lieu d'être supprimé.
- Le fichier du front qui porte ces générations approche 2 000 lignes et concentre la plupart de ces pertes (F17). Le plan dit s'il le découpe d'abord.
