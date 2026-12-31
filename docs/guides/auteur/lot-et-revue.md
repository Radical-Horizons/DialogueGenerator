# Lot et revue en série

Génération de plusieurs suites à la fois, puis relecture une à une. Hors téléphone.

## Ouvrir le tiroir Lot

- CTRL+MAJ+↵
- **Générer en lot ›** : fil du Script.
- **n SUITES À ÉCRIRE** : barre d'état.
- Palette (CTRL+K).

## Choisir la portée

- **Réponse sélectionnée** : sa suite.
- **Réplique sélectionnée** : toutes ses suites.
- **Niveau 1** : suites des répliques qui suivent l'ouverture.
- **Scène entière** : toutes les suites de la scène.

Réponse et réplique sélectionnées : fin du chemin lu (Script), ou carte sélectionnée et sa première réponse sans suite (Graphe).

Filtres :

- Réponses vides exclues (par défaut).
- Répliques jamais atteintes exclues (par défaut).
- **Profondeur maximale** (optionnel) : 0, 1 ou 2, pour Niveau 1 et Scène entière. Limite aux suites des répliques jusqu'à ce niveau. 0 : l'ouverture ; 1 : les répliques qui la suivent.

## Estimation et lancement

1. Vérifier l'estimation : suites, tokens, coût en euros, modèle.
2. Lancer le lot (CTRL+↵).

Suivi dans la barre d'état : **INTERROMPRE** (après la génération en cours), **REPRENDRE** (suites restantes).

Chaque suite arrive « À VALIDER ». Scène fermée : suites ajoutées à la réouverture.

Budget mensuel insuffisant : lot refusé, aucun appel.

## La revue en série

Ouvrir : **Revoir en série ›** (tiroir Lot, lot interrompu ou terminé), **REVOIR** (barre d'état, lot terminé), fil du Script ou palette.

| Touche | Action |
|---|---|
| G | Garder |
| R | Rejeter la réplique et toutes ses options |
| J / K | Suivante / précédente |
| TAB | Suivante à valider |
| CTRL+K | Réécrire la sélection, ou toute la réplique |
| ÉCHAP | Revenir au Script |

Corriger une réplique ou une réponse : cliquer dans son texte.

## Sélection multiple dans le graphe

1. MAJ+glisser autour des cartes, ou MAJ+clic sur chaque carte.
2. Choisir une action :

- **Ajouter une étiquette** : À réviser, Validé, Brouillon ou À relire.
- **Valider la sélection** : liste des problèmes des cartes. L'état « À VALIDER » ne change pas.
- **Générer en lot** : suites des réponses libres des cartes sélectionnées.
- **Supprimer la sélection** : **Annuler** pendant 6 secondes.
- **Comparer** : exactement deux répliques.
