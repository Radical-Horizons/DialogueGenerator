# Fiches du GDD et contexte

Le GDD est le document de conception du jeu, rédigé dans Notion : personnages, lieux, objets, espèces, communautés. L'application en garde une copie, synchronisée, que le modèle lit pour écrire.

## L'écran Fiches du GDD

Le lien « Fiches du GDD » du classeur (ou la palette CTRL+K) ouvre l'écran des fiches, en cinq catégories : Personnages, Lieux, Objets, Espèces, Communautés. Le filtre cherche dans les noms ; une fiche ouverte montre ses faits, ses sections et les scènes qui l'utilisent (« utilisée dans »), en PNJ, PJ, lieu ou fiche liée.

L'écran est en lecture seule : les fiches s'écrivent dans Notion.

## Synchroniser une fiche

Une fiche modifiée dans Notion se resynchronise depuis son détail. Après une synchronisation, une carte dont la génération a utilisé une ancienne version de la fiche montre le badge GDD↑ dans la lentille Technique.

## Chercher une fiche depuis la palette

Dans la palette CTRL+K, le groupe FICHES DU GDD liste les fiches dont le nom ou le texte contient ce que vous tapez ; ENTRÉE ouvre la fiche dans l'écran Fiches.

## Ce que le modèle saura : le tiroir Contexte

Le segment CONTEXTE de la barre d'état ouvre le tiroir Contexte : les fiches envoyées au modèle pour la prochaine génération, leur poids en tokens et le budget. On peut y retirer une fiche liée, choisir COMPLET ou EXTRAIT, ajouter une fiche avec « + Ajouter une fiche @ », et voir le prompt complet de la prochaine suite.

Les fiches du PNJ qui parle, du PJ et du lieu passent en premier ; au-delà du budget, chaque fiche trop longue est coupée par la fin.

## Citer une fiche dans le brief

Dans le brief de la fiche de scène, tapez @ puis le début d'un nom : la fiche citée rejoint les fiches liées de la scène.

## Règles de contexte

Les règles de contexte (quels champs de chaque catégorie partent au modèle) se règlent dans Réglages › Notion et GDD, ou depuis le tiroir Contexte.

## Demander au GDD

Pour une question sur le monde du jeu, tapez-la dans la palette CTRL+K puis choisissez « Demander au GDD ». Le modèle répond à partir des seules fiches trouvées, et cite ses sources : un clic sur une source ouvre sa fiche.
