# Lot et revue en série

Une scène est un arbre : chaque réponse ouvre une suite, chaque test quatre. Générer en lot remplit plusieurs suites d'un coup ; la revue en série les fait relire une à une.

## Ouvrir le tiroir Lot

CTRL+MAJ+↵ ouvre le tiroir Lot. On y arrive aussi par « Générer en lot › » dans le fil du Script, par « n SUITES À ÉCRIRE » dans la barre d'état, ou par la palette CTRL+K. Le tiroir est réservé aux comptes qui peuvent écrire la scène, hors téléphone.

## Choisir la portée

Quatre portées :

- **réponse** : la suite de la réponse visée ;
- **réplique** : toutes les suites de la réplique ;
- **niveau** : les suites du même niveau, sur une profondeur choisie ;
- **scène** : toutes les suites de la scène, sur une profondeur choisie.

La réponse et la réplique visées sont celles qui terminent la lecture (Script) ou la carte sélectionnée (Graphe). Sans elles, ces deux portées sont grisées et le lot part sur la scène.

Deux filtres sont cochés par défaut : exclure les réponses vides et exclure les répliques jamais atteintes. Chaque filtre affiche ce qu'il retire.

## Estimation et lancement

Le tiroir affiche l'estimation avant tout appel : nombre de suites, tokens, coût en euros et modèle. CTRL+↵ dans le tiroir lance le lot. Si le budget mensuel ne le permet pas, rien ne part et le tiroir dit pourquoi.

Pendant le lot, le segment LOT de la barre d'état montre la progression ; INTERROMPRE l'arrête après l'appel en cours, REPRENDRE le relance sur les suites restantes. Un lot interrompu dit à quelle heure : « Interrompu par l'auteur à 11:24. »

Chaque suite arrive dans la scène dès qu'elle est prête, « À VALIDER ». Si la scène est fermée, les suites se posent à sa réouverture.

## La revue en série

« Revoir » (tiroir, fil du Script, barre d'état ou palette) ouvre la revue en série : les répliques du lot, une à une, dans l'ordre du lot.

- G garde la réplique ;
- R la rejette (la suite redevient à écrire) ;
- J / K passent à la suivante / précédente ;
- TAB va à la suivante encore à valider ;
- ÉCHAP revient au Script.

La réplique et ses réponses se corrigent d'un clic, sans quitter la revue. Après « Rejeter », « Réécrire CTRL+K » propose une réécriture. Quand tout est relu, la revue affiche « REVUE TERMINÉE ».

Dans le Script, tant qu'une réplique du lot est à valider, TAB va à la suivante dans l'ordre du lot.

## Sélection multiple dans le graphe

MAJ + glisser dessine un lasso dans le graphe. La barre de lot qui apparaît génère, étiquette, valide ou supprime les cartes sélectionnées.
