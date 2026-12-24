---
id: 4
type: story
title: "Partir d'une scène d'exemple"
parent: epic-onboarding-et-guidance
covers: [R4]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Ambiance.dc.html
after: []
refined: true
hitl: false
risk: low
---

# Partir d'une scène d'exemple

## Description

Un nouveau compte arrive sur un Accueil vide. Cette story lui donne une scène terminée à regarder, à jouer et à copier.

- **La scène :** courte, avec une distribution, un lieu, un brief, des réponses, un test à quatre issues et des fins.
- **Où :** à l'Accueil, dans un groupe « Exemple », pour tous les comptes et pour l'invité.
- **Copier :** crée une vraie scène, à soi. Le même geste, « Dupliquer », vaut pour toutes les scènes de l'auteur : il n'existe pas aujourd'hui.

## Requirements

- **R4 — Présence :** WHILE l'exemple n'est pas masqué, l'Accueil doit l'afficher à tout compte et à l'invité.
- **R4 — Première ouverture :** WHILE l'auteur n'a aucune scène et n'a pas masqué l'exemple, l'Accueil doit présenter l'exemple avec une phrase qui dit ce qu'il montre.
- **R4 — Lecture seule :** La scène d'exemple doit s'ouvrir en lecture seule pour tous, administrateur compris.
- **R4 — Jouable :** La scène d'exemple doit se jouer du début à une fin par chacune de ses réponses.
- **R4 — Copier :** WHEN un écrivain copie la scène d'exemple, l'application doit ouvrir une nouvelle scène modifiable qui lui appartient.
- **R4 — Dupliquer :** WHEN un écrivain duplique une scène qu'il peut modifier, l'application doit créer une scène au même contenu, nommée « <titre> (copie) ».
- **R4 — Contenu de la copie :** Une copie doit reprendre le dialogue, la fiche de scène et les positions.
- **R4 — Histoire de la copie :** Une copie ne doit reprendre ni versions, ni discussions, ni partages.
- **R4 — Masquer :** WHEN l'auteur masque l'exemple, l'Accueil ne doit plus l'afficher à ce compte.
- **R4 — Remettre :** WHEN l'auteur demande à revoir l'exemple dans les Réglages, l'Accueil doit l'afficher à nouveau.
- **R4 — Invité :** IF un invité ouvre l'exemple, THEN l'application ne doit proposer ni copie ni duplication.

## Invariants & Boundaries

- L'exemple n'entre ni dans les comptes de l'Accueil, ni dans les lots, ni dans l'export groupé, ni dans le renommage d'une mécanique.
- Modifier une copie ne touche jamais l'original.
- Hors périmètre : galerie d'exemples filtrable, niveaux de difficulté, annotations sur les répliques.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Compte neuf | Écrivain sans scène | Exemple présenté, ouvrable, jouable | E2E sur le vrai serveur |
| Écriture refusée | Écrivain et administrateur tentent d'enregistrer, déplacer, générer, partager ou supprimer l'exemple | Refus du serveur | Test API |
| Copie | Copie modifiée puis exportée | Export valide, original inchangé | Test API et E2E |
| Duplication | Scène avec fiche, positions, versions et partage | Les deux premiers repris, pas les deux autres | Test API |
| Exclusions | Export groupé, renommage, comptes de l'Accueil | Exemple absent | Test API |
| Masquer | Masqué, page rechargée, puis remis | Absent, puis présent | Test |

Verify: avec un compte neuf, ouvrir la scène d'exemple, la jouer, la copier : la copie s'ouvre, modifiable, et l'exemple reste intact.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/epic-onboarding-et-guidance.md, Requirements et Notes
- design — docs/design/refonte-scene/Ambiance.dc.html (Accueil en couvertures) ; docs/design/refonte-scene/README.md, § 4 et § 5

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-11.md.
- Decision (2026-12-24, auteur) : un seul exemple, bien fait, plutôt qu'une galerie.
- Decision (2026-12-24, auteur) : partir du « Passeur du gué », écrit pour les tests, à compléter d'une fiche ; le texte final est relu par l'auteur dans la PR.
- Constat : le fichier de test d'origine sert de référence à l'export : en faire une copie, ne pas le modifier.
- Constat : pour un écrivain ou un administrateur, le serveur ne sait pas aujourd'hui rendre une scène lisible sans être modifiable : règle à ajouter pour l'exemple.
