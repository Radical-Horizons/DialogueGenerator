# Scène et vues

Une scène est un dialogue complet : sa distribution, son contexte et toutes ses répliques. On ouvre une scène, puis on la lit, l'écrit, la structure ou la joue dans l'une de ses trois vues. Rien ne s'enregistre à la main : tout ce que vous écrivez part seul, au fil de la saisie.

## Ouvrir une scène

L'Accueil liste les scènes. Un clic sur une scène l'ouvre dans la vue Graphe ; « REPRENDRE » rouvre la dernière scène dans la vue où vous l'aviez laissée, au même endroit du chemin lu.

Le classeur, à gauche, liste aussi les scènes : un clic en ouvre une autre sans repasser par l'Accueil. Sous 1280 px de large, le classeur se replie en rail ; sous 1024 px, il devient un tiroir ouvert par le bouton du haut.

Pour créer une scène : « Nouvelle scène » dans le classeur ou sur l'Accueil, ou ALT+N.

## La fiche de scène

En haut de la scène, la fiche résume ce que le modèle saura : titre, PNJ, PJ, lieu, brief, tons et profil d'auteur. Dépliée, elle s'écrit directement ; tapez @ dans le brief pour citer une fiche du GDD.

Ce qui est dans la fiche sert à toutes les générations de la scène : le PNJ qui parle est celui de la réplique précédente s'il est dans la fiche, sinon le premier PNJ de la fiche.

Le menu « fiche de scène ▾ » rassemble les versions de la scène, les flags du dialogue, « Appliquer un template… », « Enregistrer comme template », le partage, les permissions et la suppression.

## Les trois vues

La barre de vue, sous la fiche, passe d'une vue à l'autre ; elle reste à la même place dans les trois.

- **SCRIPT** (ALT+1) : la scène se lit comme un scénario, le long d'un chemin. Chaque bloc montre le locuteur, la réplique et ses réponses.
- **GRAPHE** (ALT+2) : la même scène en cartes reliées, de gauche à droite. Chaque carte porte le texte de sa réplique.
- **JOUER** (ALT+3) : la scène se joue comme dans le jeu, choix après choix, sans rien écrire dans le document.

ALT+2 sélectionne dans le graphe la dernière réplique lue dans le Script ; ALT+1 fait défiler le Script jusqu'à la carte sélectionnée.

## La vue Script

Le Script suit un chemin dans l'arbre de la scène. Sous chaque réplique, choisissez la réponse à suivre ; le Script continue sur sa suite. Le fil, à droite (ou dans la barre de vue sur un écran plus étroit), montre le chemin et les compteurs de la scène.

TAB, sans champ ouvert, va à la suite vide suivante : la prochaine réponse sans réplique, par le plus court chemin. MAJ+TAB revient à la précédente.

CTRL+CLIC sur une réplique l'ouvre dans le graphe.

## La vue Graphe

Les cartes se lisent par paliers de zoom : à 100 % (« ÉCRIRE ») tout s'écrit dans la carte ; vers 60 % (« LIRE ») le texte reste lisible ; vers 30 % (« SITUER ») on voit la structure, et les répliques jamais atteintes depuis l'ouverture sont encadrées.

Une carte se sélectionne d'un clic sur son en-tête, et se déplace en glissant cet en-tête. Au clavier, une carte est un seul arrêt de TAB : ENTRÉE ou ESPACE y entre, TAB passe à la carte suivante dans l'ordre du flux, ÉCHAP en sort.

La touche L bascule la lentille TEXTE · TECHNIQUE : la vue technique montre les identifiants, tags, conditions et effets au palier « écrire ».

« Disposer ▾ » range les cartes de gauche à droite, ou de haut en bas comme avant.

## Barre d'état

En bas de la scène, la barre d'état dit si tout est enregistré (« ENREGISTRÉ · 11:24 »), compte les problèmes, ouvre le tiroir Contexte, indique le modèle, les suites à écrire, le lot en cours, le nombre de mots et le temps de lecture. « ? RACCOURCIS » ouvre l'aide clavier ; la touche ? aussi, hors d'un champ.

## Chercher les fiches utiles

Dans le tiroir Contexte, « Chercher les fiches utiles » fait lire la fiche de scène à un modèle économique : il choisit dans le GDD les passages, flags et règles du jeu utiles à la scène. Le coût au plus est écrit à côté du bouton, et rien ne part sans ce clic. La recherche dure en général moins de 10 secondes ; vous pouvez fermer le tiroir et continuer à écrire, ou l'interrompre.

Les fiches choisies s'ajoutent à la suite des vôtres, chacune avec sa raison ; un clic sur la raison montre les passages envoyés. Toutes les générations de la scène s'en servent ensuite. « Refaire la recherche » remplace le résultat, « Effacer » rend le contexte d'avant.

## Annuler et rétablir

CTRL+Z annule, même dans un champ de la scène ; CTRL+Y ou CTRL+MAJ+Z rétablit. Les frappes d'une même rafale forment une seule étape. Supprimer une réponse affiche un message « Annuler » quelques secondes.

## Écrire à deux dans la même scène

Deux personnes qui partagent une scène en écriture, ou deux onglets, peuvent y écrire en même temps. Le texte de l'autre n'arrive pas en direct : il apparaît à votre prochain enregistrement, avec le message « LES DEUX VERSIONS SONT RÉUNIES ». Rien n'est à faire, et CTRL+Z n'annule que vos gestes.

« ÉCRIT DES DEUX CÔTÉS » signale la même réplique, ou la même réponse, écrite par les deux. Votre texte reste dans la scène ; l'autre se lit dans « Versions de la scène », sous « Avant un conflit ». « SUPPRESSION IGNORÉE » signale un texte supprimé d'un côté et réécrit de l'autre : il est gardé.

## Retrouver une version précédente de la scène

L'outil garde seul des versions de la scène entière : une toutes les 10 minutes d'écriture au plus, et une avant chaque suppression de réplique, lot, renommage de mécanique, restauration ou conflit. « Versions de la scène » les ouvre, depuis « fiche de scène ▾ », « Actions ▾ » ou la palette CTRL+K.

Choisissez une version pour lire ce qui a changé depuis : répliques retirées, ajoutées ou modifiées, mot à mot quand vous en ouvrez une. « Nommer… » lui donne un nom ; une version nommée est gardée tant que la scène existe, les autres jusqu'à 50, et 50 de plus pour les conflits.

« Restaurer cette version » remet toute la scène dans cet état : répliques, liens, titre, fiche et positions. CTRL+Z, ou « Annuler » dans le message, revient en arrière, et l'état remplacé est lui aussi gardé comme version. Une scène supprimée ne se retrouve pas ainsi, car ses versions partent avec elle : la récupérer dans Réglages › Sauvegardes.

## Mode Focus

CTRL+\ replie le classeur et la fiche pour laisser toute la place au texte. Le même raccourci les rouvre.

## Montrer une scène aux invités

Un visiteur du site, sans compte, ne voit que les scènes qu'on lui a ouvertes. « Partager », dans « fiche de scène ▾ », porte l'interrupteur « Visible par les invités » : il prend effet au clic et se referme de même. Une scène est fermée par défaut, et le redevient si elle est supprimée puis récupérée.

L'invité lit le Script, le Graphe et la vue Jouer, sans pouvoir écrire. Le brief, les fiches choisies pour l'IA, les versions et les consignes de génération ne lui sont pas envoyés. À l'Accueil, « OUVERTE AUX INVITÉS » signale vos scènes ouvertes.
