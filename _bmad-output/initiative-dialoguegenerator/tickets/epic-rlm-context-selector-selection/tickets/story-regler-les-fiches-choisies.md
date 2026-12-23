---
id: 5
type: story
title: "Régler les fiches choisies"
parent: epic-rlm-context-selector-selection
covers: [R1]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
after: [4]
refined: true
hitl: false
risk: low
---

# Régler les fiches choisies

## Description

L'auteur a le dernier mot sur le contexte tiré d'une recherche. Il remet une fiche en complet, garde celles qui comptent et écarte les mauvaises. Une nouvelle recherche respecte ces choix et dit ce qui a changé.

- **Mettre en complet** vaut pour toute fiche, PNJ, PJ et lieu compris.
- **Garder** remplace le verrou d'origine : la fiche reste, quelle que soit la recherche suivante.
- **Écarter** : le modèle ne la proposera plus pour cette scène.
- **Ajouter à la main** existe déjà (« + Ajouter une fiche @ ») : une fiche ajoutée est une fiche de l'auteur, toujours transmise.

## Requirements

« Fiches de l'auteur » : PNJ, PJ, lieu et fiches liées de la fiche de scène.

- **R1 — Fiche entière :** WHEN l'auteur passe une fiche de SECTIONS à COMPLET, les générations suivantes doivent recevoir la fiche entière.
- **R1 — Retour aux sections :** WHEN l'auteur repasse cette fiche en SECTIONS, les générations suivantes doivent recevoir les sections de la recherche.
- **R1 — Complet et relance :** WHEN une nouvelle recherche aboutit, une fiche mise en COMPLET depuis la première recherche doit rester en COMPLET.
- **R1 — Garder :** WHEN l'auteur garde une fiche choisie, sa ligne doit afficher « GARDÉE ».
- **R1 — Gardée et relance :** WHEN une nouvelle recherche aboutit, le contexte doit contenir chaque fiche gardée.
- **R1 — Raison conservée :** WHEN une nouvelle recherche aboutit, une fiche gardée doit conserver la raison de son premier choix.
- **R1 — Gardée et effacement :** WHEN l'auteur efface la recherche, les fiches gardées doivent rester dans le contexte avec leurs sections.
- **R1 — Ne plus garder :** WHEN l'auteur ne garde plus une fiche, la recherche suivante doit pouvoir la laisser de côté.
- **R1 — Écarter :** WHEN l'auteur retire une fiche choisie, la fiche doit passer dans une liste « ÉCARTÉES · n ».
- **R1 — Écartée et relance :** WHEN une nouvelle recherche aboutit, le contexte ne doit contenir aucune fiche écartée.
- **R1 — Remettre :** WHEN l'auteur remet une fiche écartée, la fiche doit revenir comme fiche gardée, avec ses sections.
- **R1 — Écartées et effacement :** WHEN l'auteur efface la recherche, la liste des fiches écartées doit rester.
- **R1 — Ajout d'une écartée :** WHEN l'auteur ajoute à la main une fiche écartée, la fiche doit quitter la liste des écartées.
- **R1 — Distribution :** IF une fiche écartée devient PNJ, PJ ou lieu de la scène, THEN la fiche doit quitter la liste des écartées.
- **R1 — Ce qui a changé :** WHEN une nouvelle recherche aboutit, le tiroir doit nommer les fiches ajoutées et les fiches parties.
- **R1 — Enregistrement :** WHEN l'auteur garde, écarte ou remet une fiche, ce choix doit s'enregistrer avec la fiche de scène.
- **R1 — Droits :** WHILE l'utilisateur est invité ou lecteur, le tiroir ne doit proposer aucun de ces gestes.

## Invariants & Boundaries

- PNJ, PJ, lieu et région du lieu ne s'écartent pas : ils viennent de la fiche de scène.
- « Effacer » de 15.4 rend le contexte d'une scène sans recherche, plus les fiches gardées.
- Une fiche n'est jamais gardée et écartée à la fois.
- Régler, garder, écarter et remettre n'appellent jamais le modèle.
- Ces choix valent pour une scène, pas pour tout le projet.
- Une scène sans recherche ni fiche gardée envoie le même contexte qu'avant l'epic.
- Hors périmètre : ajout à la main d'un flag ou d'une règle du jeu jamais proposés par la recherche.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Fiche entière | PNJ passé en COMPLET, relance, puis retour | Entier, toujours entier, puis sections | Test et E2E |
| Garder | Fiche gardée, le modèle ne la choisit plus | Présente dans le prompt | Test API au modèle joué, E2E |
| Garder une règle | Règle du jeu gardée, recherche effacée | Toujours dans le prompt | Test API |
| Écarter | Fiche écartée que le modèle citerait encore | Absente du prompt et de la sélection | Test API au modèle joué |
| Remettre | Fiche écartée puis remise | De nouveau dans le prompt, sans appel au modèle | Test |
| Conflit | Fiche écartée ajoutée à la main ou à la distribution, puis relance | Recherche acceptée, fiche présente | Test |
| Différence | Relance avec deux fiches en plus et une en moins | Les trois noms affichés | Test |
| Persistance | Garder, écarter, recharger | Mêmes choix | E2E |

Verify: garder une fiche, en écarter une autre, relancer la recherche. La première est toujours là ; la seconde ne revient pas et reste listée avec « remettre ».

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/epic-rlm-context-selector-selection.md, Requirements et Notes
- design — docs/design/refonte-scene/Contexte.dc.html (tiroir actuel, à compléter : voir Notes)
- architecture — _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
- contrat — docs/api/api-contracts-api.md, `POST /api/v1/context/select-context`

## Notes

- Decision (2026-12-23) : réécrite avec 15.4 ; critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-15.md.
- Decision (2026-12-24, auteur) : « Garder » et « Écarter » remplacent « Lock » et « Override » du PRD (FR7).
- Decision (2026-12-24, auteur) : une fiche gardée survit à l'effacement de la recherche.
- Decision (2026-12-24, auteur) : une fiche écartée puis remise devient gardée, puisque l'auteur la réclame.
- Constat : aujourd'hui PNJ, PJ et lieu n'ont aucune commande de mode dans le tiroir.
- Constat : une fiche gardée repart comme imposée, et la route change alors sa raison ; conserver celle d'origine côté fiche de scène.
- Constat : la route accepte déjà des fiches imposées, leur mode et des fiches exclues ; elle refuse une fiche à la fois imposée et exclue.
- Maquette : compléter docs/design/refonte-scene/Contexte.dc.html (COMPLET sur PNJ, PJ et lieu, GARDÉE, liste ÉCARTÉES, bilan d'une relance) et la montrer avec le plan.
