---
id: 2
type: story
title: "Trouver l'aide depuis n'importe quel écran"
parent: epic-onboarding-et-guidance
covers: [R2]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Palette.dc.html
after: []
refined: true
hitl: false
risk: low
---

# Trouver l'aide depuis n'importe quel écran

## Description

L'application a déjà une page d'aide et huit guides, mais aucun menu n'y mène : on ne l'atteint que par les sources d'une réponse de l'IA. Cette story la rend visible, cherchable et juste.

- **Accès :** classeur, Réglages, palette et feuille des raccourcis, au téléphone et pour l'invité aussi.
- **Lecture :** un sommaire des sections, une recherche par mot sans appel au modèle, des images et des liens entre guides.
- **Contenu :** les erreurs relevées sont corrigées, les sujets absents sont écrits, et un guide « Premiers pas » mène de la scène vide à l'export.

Les guides servent aussi de source à l'IA quand on lui demande de l'aide : une erreur y devient une réponse fausse.

## Requirements

- **R2 — Partout :** Depuis chaque écran, l'aide doit s'ouvrir en deux gestes au plus.
- **R2 — Classeur :** Le classeur doit porter une entrée « Aide ».
- **R2 — Autres accès :** Les Réglages, la palette et la feuille des raccourcis doivent chacun porter un accès à l'aide.
- **R2 — Invité et téléphone :** L'aide doit s'ouvrir pour un invité et sur un écran de 375 px de large.
- **R2 — Retour :** WHEN l'auteur quitte l'aide ouverte depuis une scène, l'application doit rouvrir cette scène dans la même vue.
- **R2 — Sommaire :** La page d'aide doit lister les sections du guide ouvert.
- **R2 — Recherche :** WHEN le lecteur tape au moins 2 caractères, la page d'aide doit lister les sections qui contiennent ces mots, sans tenir compte des accents ni des majuscules.
- **R2 — Résultat :** WHEN le lecteur choisit un résultat, la page d'aide doit afficher la section trouvée.
- **R2 — Aucun résultat :** IF aucune section ne correspond, THEN la page d'aide doit le dire en citant la recherche.
- **R2 — Demander à l'IA :** WHILE le lecteur a le droit d'écrire, hors téléphone, et que la recherche est sans résultat, la page d'aide doit proposer de poser la question à l'IA.
- **R2 — Images et liens :** Un guide doit pouvoir afficher des images, des tableaux et des liens vers d'autres guides.
- **R2 — Premiers pas :** Le guide « Premiers pas » doit mener de la création d'une scène à son export en étapes numérotées.
- **R2 — Sujets absents :** Les guides doivent couvrir les versions, le renommage d'une mécanique, l'apparence, l'ambiance, l'Accueil en couvertures et la recherche de fiches.
- **R2 — Points faux :** Les guides ne doivent plus contenir aucun des points faux listés en Notes.

## Invariants & Boundaries

- La recherche de l'aide n'appelle jamais le modèle.
- Les liens déjà enregistrés dans d'anciennes conversations avec l'IA mènent toujours à la bonne section.
- Hors périmètre : vidéos, visite guidée qui surligne l'écran, FAQ séparée.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Accès | Chaque écran, bureau et 375 px, écrivain et invité | Aide atteinte en deux gestes au plus | E2E |
| Retour | Aide ouverte depuis la vue Graphe d'une scène | Même scène, vue Graphe | E2E |
| Recherche | « reponse », « RÉPONSE », « réponse » | Mêmes sections | Test |
| Sans résultat | Mot inconnu, écrivain puis invité | Message ; question à l'IA proposée à l'écrivain seul | Test |
| Anciens liens | Chaque ancre publiée avant la story | Section trouvée | Test sur la liste des ancres |
| Contenu | Guide « Premiers pas » suivi à la lettre par un lecteur qui ne connaît pas l'application | Scène créée et exportée | Parcours dans l'application, modèle factice |
| Exactitude | Chaque point faux et chaque sujet absent des Notes | Texte conforme à l'écran | Relecture contre l'application |

Verify: en invité, ouvrir « Aide » depuis l'Accueil, chercher « issue » : la section sur les tests s'affiche en un clic.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/epic-onboarding-et-guidance.md, Requirements et Notes
- design — docs/design/refonte-scene/README.md, § 8, § 11 et § 12
- guides — docs/guides/auteur/

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-11.md.
- Decision (2026-12-24, auteur) : un guide écrit et illustré remplace les tutoriels vidéo et interactifs de la story v6, qui se périmeraient à chaque changement d'écran.
- Points faux relevés le 2026-12-24 : Réglages sans la section Apparence ; invité privé de tout sauf les raccourcis ; export annoncé comme téléchargement automatique ; partage annoncé en lecture ; tiroir « Demander » annoncé à l'invité ; usage annoncé par scène.
- Constat : la page d'aide n'accueille pas aujourd'hui le tiroir « Demander ».
- Constat : les guides ont un budget de longueur quand l'IA les lit ; le vérifier après ajout.
- Maquette : la page d'aide n'a pas de board ; en proposer un avec le plan.
