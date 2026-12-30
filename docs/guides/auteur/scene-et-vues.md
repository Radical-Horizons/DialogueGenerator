# Scène et vues

Une scène : une fiche, un dialogue, trois vues. Sauvegarde automatique.

## Ouvrir une scène

- Accueil : cliquer sur la scène. Détails : [L'Accueil des scènes](accueil.md).
- Classeur, à gauche : cliquer sur la scène (vue en cours conservée).
- Palette (CTRL+K) : taper le titre.

Créer une scène : **Nouvelle scène** sur l'Accueil, **+** dans le classeur ou ALT+N. Partir d'une scène existante : [Dupliquer une scène](accueil.md#dupliquer-une-scene).

Classeur : replié sous 1280 px de large, bouton **CLASSEUR** sous 1024 px, « ⋯ » au téléphone.

## La fiche de scène

Titre, PNJ, PJ, lieu, teinte, brief, tons, profil d'auteur et fiches liées : contexte de toutes les générations. **déplier la fiche ▾** pour la modifier. @ dans le brief : citer une fiche du GDD.

Locuteur d'une suite générée : PNJ de la réplique précédente s'il est dans la fiche, sinon premier PNJ de la fiche.

**fiche de scène ▾** : versions, flags, templates, métadonnées, partage, permissions, duplication, suppression.

## Partager une scène

1. **fiche de scène ▾**, puis **Partager** (propriétaire ou administrateur).
2. Saisir le nom d'utilisateur et cliquer sur **Inviter**.

Co-éditeur : lecture et écriture, sans suppression ni partage. **Révoquer** : retirer l'accès. Pas de partage en lecture seule. Seule scène en lecture seule pour tous : la [scène d'exemple](accueil.md#scene-d-exemple).

**Permissions** : propriétaire et co-éditeurs de la scène.

## Les trois vues

- **SCRIPT** (ALT+1) : dialogue le long d'un chemin.
- **GRAPHE** (ALT+2) : toutes les répliques en cartes reliées.
- **JOUER** (ALT+3) : [partie réponse par réponse](jouer.md).

Script vers Graphe : dernière réplique lue sélectionnée. Graphe vers Script : défilement jusqu'à la carte sélectionnée.

## La vue Script

- Cliquer sur une réponse : afficher sa suite.
- TAB, hors d'un champ : suite vide suivante, ou réplique suivante à valider après un lot. MAJ+TAB : précédente.
- CTRL+clic sur une réplique : l'ouvrir dans le Graphe.
- Fil, à droite : chemin lu et compteurs.

## La vue Graphe

Une carte par réplique. Issues d'un test : à droite de la réponse.

| Zoom | Affichage |
|---|---|
| ÉCRIRE, à partir de 75 % | Texte et réponses modifiables |
| LIRE, de 40 à 75 % | Texte lisible |
| SITUER, sous 40 % | Structure, répliques jamais atteintes encadrées |

- Sélectionner ou déplacer une carte : cliquer sur l'en-tête, ou le glisser.
- Clavier : ENTRÉE entre dans la carte, TAB passe à la suivante, ÉCHAP désélectionne.
- **TEXTE · TECHNIQUE** (L) : identifiants, étiquettes, conditions et effets, à partir de 75 % de zoom.
- **Disposer ▾** : de gauche à droite ou de haut en bas, espacement.

Au téléphone : lecture seule.

## Barre d'état

De gauche à droite : enregistrement, problèmes, contexte, modèle, suites à écrire, lot en cours, mots, temps de lecture, raccourcis (?).

Cliquer sur un segment pour l'ouvrir.

## Chercher les fiches utiles

Recherche par l'IA des passages du GDD utiles à la scène, dans le tiroir **CONTEXTE** (coût maximum affiché, environ 10 secondes).

Détails : [Chercher les fiches utiles](fiches-et-contexte.md#rechercher-les-fiches-utiles).

## Annuler et rétablir

CTRL+Z : annuler, y compris dans un champ. CTRL+Y ou CTRL+MAJ+Z : rétablir. Frappes rapprochées : une seule étape.

Supprimer une réplique ou une réponse : sans confirmation, **Annuler** pendant 6 secondes.

Fiche de scène : annulable, sauf le titre.

## Écrire à deux dans la même scène

Écriture possible à deux personnes, ou dans deux onglets. Texte de l'autre reçu au prochain enregistrement, avec un message :

- « LES DEUX VERSIONS SONT RÉUNIES » : aucune action requise.
- « ÉCRIT DES DEUX CÔTÉS » : même texte modifié par les deux. Votre texte est gardé ; celui de l'autre est dans **Versions de la scène**, « Avant un conflit ».
- « SUPPRESSION IGNORÉE » : texte supprimé d'un côté, modifié de l'autre. Il est gardé.

CTRL+Z : annule vos modifications seulement.

## Retrouver une version précédente de la scène

Ouvrir : **Versions de la scène**, dans **fiche de scène ▾**, **Actions ▾** ou la palette. Hors téléphone.

- Versions automatiques : une toutes les 10 minutes d'écriture au maximum, et une avant chaque suppression de réplique, lot, renommage de mécanique, restauration, fusion ou conflit.
- Versions gardées : 50, plus 50 pour les conflits et toutes les versions nommées (**Nommer…**).
- Cliquer sur une version : répliques ajoutées, retirées ou modifiées depuis.
- **Restaurer cette version** : répliques, liens, titre, fiche et positions. Annulable avec CTRL+Z.

Scène supprimée : [Sauvegardes](reglages-et-profils.md#sauvegardes).

## Mode Focus

CTRL+\ ou **Focus** dans la barre du Script : classeur, fiche et fil masqués. ÉCHAP ou CTRL+\ pour sortir. Hors téléphone.

## Montrer une scène aux invités {#invite-et-lecture-seule}

1. **fiche de scène ▾**, puis **Partager** (propriétaire ou administrateur).
2. Activer **Visible par les invités** (désactivé par défaut).

Invité : visiteur sans compte. Lecture des vues Script, Graphe et Jouer. Brief, fiches liées, versions et consignes de génération masqués.

« OUVERTE AUX INVITÉS » : scènes ouvertes, sur l'Accueil (propriétaire et administrateur). Scène supprimée puis récupérée : de nouveau fermée.
