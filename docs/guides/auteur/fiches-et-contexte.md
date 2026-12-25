# Fiches du GDD et contexte

GDD (document de conception du jeu) rédigé dans Notion, copié dans l'application et envoyé à l'IA pour écrire.

## L'écran Fiches du GDD

Ouvrir : **Fiches du GDD** dans le classeur, ou palette (CTRL+K).

- Catégories : Personnages, Lieux, Objets, Espèces, Communautés.
- Filtre : nom, épithète, occupation, type.
- Fiche ouverte : faits, sections, scènes qui l'utilisent.

Texte des fiches modifiable dans Notion seulement.

## Synchroniser une fiche

Sur la fiche ouverte, cliquer sur **Synchroniser** (compte requis).

GDD↑ sur une carte ([lentille Technique](scene-et-vues.md#la-vue-graphe)) : GDD modifié depuis la génération de la réplique.

## Images des fiches

- Ajouter : **Image…**, sur la fiche ouverte, ou à côté du PNJ, du PJ ou du lieu dans la fiche de scène dépliée (PNG, JPEG, WebP ou GIF, 10 Mo au maximum, compte requis).
- Retirer : **Retirer l'image**, écran Fiches, images ajoutées à la main seulement.
- Sans image ajoutée : première image de la page Notion, à la synchronisation.

Images affichées avec l'[ambiance](reglages-et-profils.md#ambiance) Pleine.

## Chercher une fiche depuis la palette

Palette (CTRL+K), 2 caractères au minimum : groupe FICHES DU GDD (nom, épithète, texte). ENTRÉE ouvre la fiche.

## Ce que le modèle saura : le tiroir Contexte

Ouvrir : **CONTEXTE** dans la barre d'état, ou palette (compte requis, hors téléphone).

- **Voir le prompt complet ›** : prompt de la prochaine suite.
- **BUDGET** : taille maximale du contexte, en tokens.
- **+ Ajouter une fiche @** : lier une fiche à la scène.
- **COMPLET** / **EXTRAIT** : fiche entière ou résumé.
- **RAISONNEMENT** : effort de réflexion du modèle.

Budget dépassé : fiches longues coupées par la fin, puis fiches retirées. Priorité au PNJ qui parle, au PJ et au lieu. Fiches coupées ou retirées nommées dans le tiroir.

## Chercher les fiches utiles {#rechercher-les-fiches-utiles}

Recherche par l'IA des passages du GDD, flags et règles utiles à la scène.

1. Remplir le **Brief** de la scène (sinon, recherche à partir des premières répliques).
2. Dans le tiroir Contexte, cliquer sur **Chercher les fiches utiles** (coût maximum affiché, environ 10 secondes).

Résultat joint à toutes les générations de la scène. Sur chaque fiche trouvée :

- Raison : cliquer pour lire les passages envoyés.
- **PASSAGES**, **SECTIONS**, **EXTRAIT** ou **COMPLET** : partie envoyée. Cliquer pour envoyer la fiche entière, ou revenir aux passages.
- **garder** : fiche conservée après une nouvelle recherche ou « Effacer ».
- **écarter** : fiche ni envoyée ni proposée. **remettre** : la reprendre.

**Refaire la recherche** : remplacer les fiches non gardées. **Effacer** : les retirer.

« RECHERCHE À REFAIRE » : brief, PNJ, PJ, lieu ou tons modifiés, ou fiche disparue du GDD. Résultat précédent toujours envoyé.

« INTROUVABLE » : fiche disparue du GDD, non envoyée.

## Citer une fiche dans le brief

Taper @ dans le brief, puis le début du nom. La fiche est ajoutée aux fiches liées.

## Règles de contexte

Suggestions de types de fiches selon le type de dialogue (Salutation, Confrontation, Révélation). Ouvrir : tiroir Contexte ou **Actions ▾**, puis **Règles de contexte**. Aucune fiche ajoutée automatiquement.

Champs des fiches envoyés à l'IA : [Notion et GDD](reglages-et-profils.md#notion-et-gdd).

## Demander au GDD

Question à l'IA sur le monde du jeu : [Demander au GDD](discussion-et-questions.md#demander-au-gdd).
