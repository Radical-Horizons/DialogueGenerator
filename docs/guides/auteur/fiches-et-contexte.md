# Fiches du GDD et contexte

GDD (document de conception du jeu) rédigé dans Notion, copié dans l'application et envoyé à l'IA pour écrire.

## L'écran Fiches du GDD

Ouvrir : **Fiches du GDD** en bas de la colonne de gauche, ou palette (CTRL+K).

- Catégories : Personnages, Lieux, Objets, Espèces, Communautés.
- Filtre : nom, épithète, occupation, type.
- Fiche ouverte : faits, sections, scènes qui l'utilisent.

Texte des fiches modifiable dans Notion seulement.

## Synchroniser une fiche

Sur la fiche ouverte, cliquer sur **Synchroniser**.

GDD↑ sur une carte ([lentille Technique](scene-et-vues.md#la-vue-graphe)) : GDD modifié depuis la génération de la réplique.

## Images des fiches

- Ajouter : **Image…**, sur la fiche ouverte, ou à côté du PNJ, du PJ ou du lieu dans la fiche de scène dépliée (PNG, JPEG, WebP ou GIF, 10 Mo au maximum).
- Retirer : **Retirer l'image**, écran Fiches, images ajoutées à la main seulement.
- Sans image ajoutée : première image de la page Notion, à la synchronisation.

Images affichées avec l'[ambiance](reglages-et-profils.md#ambiance) Pleine.

## Chercher une fiche depuis la palette

Palette (CTRL+K), 2 caractères au minimum : groupe FICHES DU GDD (nom, épithète, texte). ENTRÉE ouvre la fiche.

## Ce que le modèle saura : le tiroir Contexte

Ouvrir : **CONTEXTE** dans la barre d'état, ou palette (hors téléphone).

- **Voir le prompt complet ›** : prompt de la prochaine suite.
- **BUDGET** : Taille maximale des fiches envoyées, pour cette scène. AUTO : 40 000 tokens. Au-delà, fiches longues coupées, puis retirées.
- **+ Ajouter une fiche @** : lier une fiche à la scène.
- **COMPLET**, **EXTRAIT**… : Partie de la fiche envoyée. COMPLET : fiche entière ; EXTRAIT : champs longs coupés ; SECTIONS ou PASSAGES : choix de la recherche.
- **RAISONNEMENT** : Réflexion du modèle avant d'écrire. Plus élevé : plus lent et plus cher. Défaut du modèle : moyen. Vaut pour toutes les scènes.

Budget dépassé : fiches longues coupées par la fin, puis fiches retirées. Priorité au PNJ qui parle, au PJ et au lieu. Fiches coupées ou retirées nommées dans le tiroir.

## Optimiser le contexte

Tiroir Contexte, **OPTIMISER**. Propose de passer des fiches liées de COMPLET à EXTRAIT pour approcher du budget. Calcul sans IA (gratuit) ; rien ne change avant « Accepter ».

- **Stratégie** : types de fiches réduits en premier.
- **Avertir sous (% de tokens gardés)** : avertissement quand la proposition garde moins de tokens que ce seuil.
- **Épingler une fiche** : Fiche gardée en COMPLET pendant le calcul. Les autres peuvent passer en EXTRAIT.

Inactif après une recherche de fiches : elle choisit déjà les fiches et leurs sections.

## Pertinence du contexte

Tiroir Contexte, réplique sélectionnée. Part des mots du contexte repris dans la réplique. Un pourcentage bas n'indique pas une erreur.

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

Suggestions de types de fiches selon le type de scène (Salutation, Confrontation, Révélation). Ouvrir : tiroir Contexte ou **Actions ▾**, puis **Règles de contexte**. Aucune fiche ajoutée automatiquement. Modification : administrateur.

## Demander au GDD

Question à l'IA sur le monde du jeu : [Demander au GDD](discussion-et-questions.md#demander-au-gdd).
