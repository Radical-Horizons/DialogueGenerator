# Écrire et générer

Écriture dans la carte (Graphe) ou dans le bloc (Script), avec ou sans IA. Sauvegarde automatique.

## Écrire une réplique

- Cliquer dans le texte. Dans le Graphe : à partir de 75 % de zoom.
- Didascalies entre astérisques : *il recule d'un pas*
- ENTRÉE : retour à la ligne. ÉCHAP : sortir du champ.
- Locuteur et titre : dans l'en-tête de la carte ou du bloc. Champ du locuteur : ↓ et ↑ parcourent les personnages de la fiche, ENTRÉE valide.
- TAB : champ ou bouton suivant de la carte ou du bloc.

## Les réponses

- Ajouter : **+ Réponse**, sous les réponses (8 au maximum).
- Supprimer : bouton × au survol. **Annuler** pendant 6 secondes.
- Terminer la scène : **■ Fin** au survol d'une réponse sans suite. Cliquer sur la puce « ■ FIN » pour la retirer.

« ▲ RÉPONSE VIDE » : réponse sans texte. « SUITE À ÉCRIRE » : réponse sans suite.

## Relier une réponse à une réplique

- À la souris, dans le Graphe : tirer le port de la réponse (rond à droite) jusqu'à une carte.
- Port lâché dans le vide : **Créer une réplique vide**, **Relier à…** ou **Générer une réplique (IA)**.
- Ligne « Suite » des mécaniques de la réponse (une par issue pour un test) : cliquer sur **Relier à…**, puis chercher la réplique.
- Réplique sans réponse : cliquer sur **SUITE →**.

Délier : **Délier** sur la même ligne, ou cliquer sur le fil puis Suppr. La réplique reste dans la scène.

« → TITRE » en bout de fil : cliquer pour centrer la réplique visée.

## Mécaniques d'une réponse

**+** sous la réponse (texte requis) : test, trait requis, respect, influence, condition, effets.

Détails : [Mécaniques d'une réponse](mecaniques.md).

## L'emplacement à écrire

Bloc ou carte en pointillé, à la place de la prochaine réplique.

![Bloc en pointillé sous une réponse : consigne et bouton Générer la suite](emplacement "Emplacement à écrire, vue Script.")

Ouvrir l'emplacement :

- Script : cliquer sur la réponse à suivre.
- Graphe : clic droit sur la carte, puis **Générer**. **À ÉCRIRE** : sur les issues d'un test, et sur les réponses entre 40 et 75 % de zoom.

Remplir l'emplacement :

- Sans IA : cliquer sur **Écrire la réplique de** (PNJ) et taper le texte.
- Avec l'IA : remplir **CONSIGNE** (optionnel), puis cliquer sur **Générer la suite** ou **Générer** (CTRL+↵).

Coût estimé avant l'envoi, coût réel à l'arrivée. Pendant la génération : **TRACE ▸** (résumé de réflexion), **Interrompre** (ÉCHAP).

## Options, variantes et validation

Une réplique générée arrive « À VALIDER » (« PROPOSITION » dans le Script, options affichées).

- **Garder** : valider l'option affichée. Les autres options sont écartées.
- **Variante** : générer une autre option (4 au maximum).
- **Réessayer** : remplacer l'option affichée.
- **Consigne** : consigne de la prochaine variante.
- **Rejeter** : retirer l'option affichée. Sans autre option, la réplique est retirée et la suite redevient à écrire.
- ‹ › : option précédente ou suivante. Retouches gardées dans chaque option.
- **comparer les 4 côte à côte ›** : options en colonnes, dès deux options (Script).

Réplique déjà suivie : **Variante**, **Réessayer** et **Régénérer** (carte ou clic droit) détachent ses suites, après confirmation. Avec Variante et Régénérer, revenir à l'ancienne option rétablit les liens.

CTRL+Z juste après l'arrivée : réplique et options retirées.

## Versions d'une réplique

Ouvrir : pastille **VERSIONS · n** du bloc (Script), clic droit sur la carte puis **Versions**, ou palette (CTRL+K). Hors téléphone.

- Une version par génération, variante ou retouche. 20 versions gardées. Texte de la réplique seulement.
- Cliquer sur une version : différences avec le texte actuel.
- **Restaurer cette version** : annulable avec CTRL+Z. Les autres versions restent.

Versions de toute la scène : [Versions de la scène](scene-et-vues.md#retrouver-une-version-precedente-de-la-scene).

## Réécrire une sélection

Hors téléphone.

1. Sélectionner un passage d'une réplique ou d'une réponse, puis CTRL+K.
2. Écrire une consigne et valider avec ENTRÉE (trois propositions au maximum, ‹ ›).

- TAB : accepter toute la proposition.
- CTRL+→ : accepter le changement suivant.
- ÉCHAP : refuser.
- CTRL+Z : annuler l'acceptation, ou réafficher la proposition refusée.

## Comparer deux répliques

Hors téléphone.

- Graphe : sélectionner deux cartes (MAJ+clic), puis cliquer sur **Comparer**.
- Script, clic droit sur une carte ou palette : **Comparer avec…**, puis chercher la deuxième réplique.

Comparaison du titre, du locuteur, de la réplique, des mécaniques et des réponses, mots différents soulignés. La suite des réponses n'est pas comparée.

## Problèmes de la scène

Barre d'état : **n ERREURS**, **n AVERTISSEMENTS** ou **AUCUN PROBLÈME**. Cliquer pour ouvrir « SANTÉ DE LA SCÈNE ».

- Erreurs : réponse vide reliée, lien vers une réplique absente, réplique vide. Actions : **aller à**, **écrire**, **délier**.
- Avertissements : réponse vide (**écrire**), réplique jamais atteinte. **suivante** : passer à la suivante.
- **Vérifier l'export Unity** : contrôle du fichier Unity, sans téléchargement.
- **Relire la scène** (coût affiché sur le bouton) : notes de l'IA dans la Santé de la scène, et en marge du Script à partir de 1280 px de large. Notes effacées au rechargement.

## Export Unity

**Actions ▾**, puis **Export Unity** : le fichier se télécharge. **Télécharger à nouveau** le reprend.

En cas d'erreur : export arrêté, erreurs listées avec **aller à**, comme dans la Santé de la scène.

Fins voulues, versions et état « À VALIDER » absents du JSON Unity.

Plusieurs scènes à la fois : [Exporter plusieurs scènes](accueil.md#exporter-plusieurs-scenes).

## Texte reçu sans place

« TEXTE REÇU SANS PLACE » : texte généré dont la réponse a été supprimée ou reliée ailleurs pendant la génération, ou réplique déjà à quatre options.

- **Copier** : réplique et réponses.
- **Écarter** : suppression définitive.

Texte gardé dans ce navigateur, absent de la scène et de l'export.

## Hors ligne et reprise

- « HORS LIGNE — MODIFICATIONS GARDÉES » : saisie gardée dans ce navigateur, envoyée au retour du réseau.
- « HORS LIGNE — NON ENREGISTRÉ » : stockage du navigateur refusé. Garder l'onglet ouvert.
- « MODIFICATIONS NON ENREGISTRÉES RETROUVÉES », à la réouverture : cliquer sur **Reprendre** ou **Écarter**. Avec « MODIFIÉ AILLEURS DEPUIS », Reprendre [réunit les deux versions](scene-et-vues.md#ecrire-a-deux-dans-la-meme-scene). Avec « SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE DEPUIS », il remet la vôtre.
