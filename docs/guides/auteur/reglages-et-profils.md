# Réglages et profils d'auteur

Les réglages et les profils d'auteur s'enregistrent seuls, au fil de la saisie : il n'y a pas de bouton Enregistrer.

## Ouvrir les réglages

CTRL+, ouvre les réglages depuis la scène, l'écran Fiches ou l'Accueil ; le lien « Réglages » du classeur et la palette aussi. Les réglages demandent un compte ; un invité garde la liste des raccourcis de lecture, touche « ? ».

## Modèles et budget

Le modèle utilisé pour générer, le budget mensuel (quota en dollars) et l'effort de raisonnement. Chaque mois, la dépense repart de zéro et votre quota reste. Seul l'administrateur change un quota : le sien ici, celui de chaque auteur dans Administration › Utilisateurs. Quand le budget est atteint, aucun appel ne part : les tiroirs et emplacements le disent avant l'appel, jamais après.

Le segment MODÈLE de la barre d'état ouvre aussi ce choix.

## Génération des scènes

Dans Réglages › Modèles et budget › Génération des scènes :

- les règles du jeu, envoyées au modèle à chaque génération ;
- le prompt système (vide = celui du serveur) ;
- le nombre de réponses par réplique (libre ou plafonné de 0 à 8) ;
- la longueur maximale d'une génération (AUTO, ou de 100 à 128 000 tokens).

Ces réglages valent pour toutes les générations de scène : suite, test, lot, régénération et estimation.

## Notion et GDD

La connexion à Notion, la synchronisation des fiches et les règles de contexte (quels champs de chaque catégorie partent au modèle). Seul l'administrateur règle et lance la synchronisation ; un auteur en voit l'état, exporte le GDD et actualise une fiche avec « Synchroniser », sur l'écran Fiches.

## Sauvegardes

Toutes les scènes sont sauvegardées chaque nuit, à 4 h, sans rien faire. Réglages › Sauvegardes montre la dernière archive, l'état de la copie hors du serveur et la liste des archives gardées : les 14 derniers jours, et la première de chacun des 6 derniers mois. Un invité n'y a pas accès.

« Sauvegarder maintenant » fait une archive tout de suite ; l'écriture continue pendant ce temps. « Télécharger », réservé à l'administrateur, donne le fichier : il contient les scènes de tous les auteurs.

Pour retrouver une scène supprimée ou un état ancien, ouvrir « Récupérer une scène » sur l'archive voulue :

- une scène absente revient à l'Accueil de son propriétaire, avec sa fiche, ses positions, son journal et ses versions ;
- une scène encore présente ne change pas : son état d'alors s'ajoute à ses versions sous « Sauvegarde du … ». La restaurer se fait ensuite dans « Versions de la scène ».

## Raccourcis

La liste complète des raccourcis, cherchable. La même liste s'ouvre dans la scène avec la touche ?, hors d'un champ.

## Compte

Votre compte et la déconnexion.

## Profils d'auteur

L'écran Profils d'auteur (lien du classeur, ou palette) a deux sections :

- **Voix** : la voix d'écriture de l'auteur, que le modèle reprend ;
- **Templates** : les templates de scène (distribution, lieu, brief, fiches liées), partagés ou privés.

Un template s'applique depuis « fiche de scène ▾ › Appliquer un template… » et s'enregistre depuis « fiche de scène ▾ › Enregistrer comme template ». Chaque séance d'écriture d'un template garde une version ; une version se restaure sans perdre l'actuelle.

## Usage et coûts

L'écran Usage et coûts (palette ou classeur, et aussi dans Réglages › Modèles et budget) montre les appels au modèle de toute l'équipe : durées, échecs et coût. Quatre filtres (du, au, modèle, compte) s'appliquent à tout l'écran, sauf au budget du mois, qui est celui de votre compte. Un jour va de minuit à minuit à l'heure de votre ordinateur.

- **Six chiffres**, chacun avec son écart sur la période d'avant : le même nombre de jours, juste avant, avec les mêmes filtres. Sous 20 appels réussis, la durée « 95 % des appels sous » n'est pas donnée.
- **Trois graphiques par jour** : durée médiane, appels et échecs, coût par modèle. Passez la souris, touchez un jour, ou utilisez ← → Début Fin pour lire sa valeur. « Voir en tableau » donne la liste de tous les jours. Au-delà de trois modèles, les moins chers sont réunis sous « Autres modèles ».
- **Durées** par type d'action et par modèle, puis **l'historique** des appels, avec un lien vers la réplique écrite.

« Exporter en CSV » télécharge tous les appels de la période, une ligne par appel, dans un fichier qui s'ouvre dans un tableur français. Il donne les titres des scènes et des répliques, jamais leur texte.
