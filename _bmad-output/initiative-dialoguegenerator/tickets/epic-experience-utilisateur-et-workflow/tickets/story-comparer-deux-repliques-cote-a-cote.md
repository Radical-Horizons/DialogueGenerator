---
id: 2
type: story
title: "Comparer deux répliques côte à côte"
parent: epic-experience-utilisateur-et-workflow
covers: [R2]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Generer.dc.html
  - docs/design/refonte-scene/Versions.dc.html
after: []
refined: true
hitl: false
risk: low
---

# Comparer deux répliques côte à côte

## Description

Deux branches d'une scène finissent souvent par se ressembler, ou par se contredire. Pour le voir, l'auteur doit aujourd'hui faire des allers-retours entre deux répliques. Cette story les met côte à côte.

- **Choisir :** deux cartes sélectionnées dans le Graphe, ou « Comparer avec… » depuis une carte, un bloc du Script ou la palette.
- **Lire :** locuteur, titre, réplique, réponses et mécaniques, alignés, avec les mots différents marqués.
- **Agir :** aller à l'une ou à l'autre.

Comparer les options d'une génération ou les versions d'une même réplique existe déjà et ne change pas.

## Requirements

- **R2 — Depuis le Graphe :** WHILE exactement deux répliques sont sélectionnées, la barre de sélection doit proposer « Comparer ».
- **R2 — Depuis une réplique :** WHEN l'auteur choisit « Comparer avec… » sur une carte ou un bloc du Script, l'application doit proposer les autres répliques de la scène.
- **R2 — Depuis la palette :** WHILE une réplique est sélectionnée ou lue, la palette doit proposer « Comparer avec… ».
- **R2 — Chercher :** WHEN l'auteur tape dans la liste des répliques, l'application doit la filtrer sur le titre, le locuteur et le texte.
- **R2 — Colonnes :** La comparaison doit afficher pour chaque réplique son locuteur, son titre, son texte, ses réponses et ses mécaniques.
- **R2 — Différences :** La comparaison doit marquer dans chaque colonne les mots qui n'ont pas de correspondant au même endroit du texte dans l'autre.
- **R2 — Sans ordre :** La comparaison ne doit présenter aucune des deux répliques comme l'ancienne ou la nouvelle.
- **R2 — Identiques :** IF les deux répliques ont le même contenu, THEN la comparaison doit l'écrire.
- **R2 — Aller à :** WHEN l'auteur choisit « aller à » dans une colonne, l'application doit fermer la comparaison et montrer cette réplique.
- **R2 — Retouches :** WHEN une des deux répliques change pendant la comparaison, la comparaison doit afficher son nouveau contenu.
- **R2 — Réplique supprimée :** IF une des deux répliques disparaît, THEN la comparaison doit se fermer avec un message.
- **R2 — Fermer :** WHEN l'auteur ferme la comparaison, l'application doit rendre la sélection et le focus d'avant.

## Invariants & Boundaries

- La comparaison n'écrit rien dans la scène et n'appelle pas le modèle.
- L'invité et le lecteur peuvent comparer.
- Une différence n'est jamais dite par la couleur seule.
- Hors périmètre : comparer entre deux scènes, écrire dans la comparaison, téléphone.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Trois entrées | Graphe, Script, palette | Même comparaison | E2E |
| Sélection | Une, deux, trois cartes | « Comparer » avec deux seulement | Test |
| Mots | Textes proches, dont une didascalie et deux mots échangés | Mots différents marqués des deux côtés | Test |
| Réponses | Deux réponses contre quatre | Alignées par rang, les deux seules marquées | Test |
| Pendant la comparaison | Résultat d'un lot posé, annulation, suppression | Contenu à jour, ou fermeture avec message | Test |
| Clavier | Ouverture, parcours, ÉCHAP | Focus gardé dans la fenêtre puis rendu | E2E |
| Lecture seule | Invité | Comparaison disponible | Test |

Verify: sélectionner deux cartes du Graphe, choisir « Comparer » : les deux textes s'affichent côte à côte, les mots différents marqués.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-experience-utilisateur-et-workflow/epic-experience-utilisateur-et-workflow.md, Requirements et Notes
- design — docs/design/refonte-scene/Generer.dc.html (options côte à côte) ; docs/design/refonte-scene/Versions.dc.html (différences)
- règles d'interaction — docs/design/refonte-scene/README.md, § 8 et § 11

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-12.md.
- Constat : le Script n'a pas de sélection multiple, d'où « Comparer avec… ».
- Constat : la fenêtre actuelle des options ne garde pas le focus clavier ; ne pas reprendre ce défaut, et le corriger là aussi si le code est partagé.
- Decision (2026-12-24, auteur) : la comparaison avec « la dernière version sauvegardée » sort de la story : le tiroir Versions la couvre pour le texte.
- Maquette : montrer avec le plan la comparaison en deux colonnes.
