# Premiers pas

Construction d'un dialogue en huit étapes, avec sauvegarde automatique.

Scène terminée à ouvrir, à jouer et à copier : [Scène d'exemple](accueil.md#scene-d-exemple).

## Créer la scène

1. Sur l'Accueil, cliquer sur **Nouvelle scène** (ALT+N).

## Remplir la fiche (optionnel)

1. Écrire le titre de la scène.
2. Ajouter un PNJ avec **+ Personnage**, puis choisir le **PJ**.
3. Remplir **Lieu** et **Brief** (contexte envoyé à l'IA).

## Écrire la première réplique

- Sans IA : cliquer sur **Écrire la première réplique de** (PNJ) et taper le texte.
- Avec l'IA : remplir **CONSIGNE** (optionnel), cliquer sur **Générer la première réplique** (CTRL+↵), puis sur **Garder**.
- Didascalies entre astérisques : *Il retient la barque.*

## Ajouter les réponses

1. Sous la réplique, cliquer sur **+ Réponse** et taper le texte.
2. Ajouter une deuxième réponse (8 au maximum).

![Vue Script : une réplique et ses deux réponses, suites à écrire](reponses "Réplique et réponses, vue Script.")

## Générer une suite

1. Ouvrir la vue **SCRIPT** (ALT+1).
2. Sous la première réponse, remplir **CONSIGNE** (optionnel) et cliquer sur **Générer la suite** (CTRL+↵).
3. Cliquer sur **Garder**, **Variante** (autre version) ou **Rejeter**.

Détails : [Options, variantes et validation](ecrire-et-generer.md#options-variantes-et-validation).

## Ajouter un test

1. Ouvrir la vue **GRAPHE** (ALT+2) et afficher la première réplique.
2. Sous la deuxième réponse, cliquer sur **+** (Ajouter une mécanique).
3. Ligne **Test** : cliquer sur **+ ajouter**, puis remplir **Caractéristique**, **Compétence** et **Difficulté**.
4. Sur la réponse, à côté de « 4 ISSUES », cliquer sur **À ÉCRIRE**, puis sur **Générer les issues** (4 générations).
5. Cliquer sur **Garder** pour chaque issue.

## Jouer la scène

1. Ouvrir la vue **JOUER** (ALT+3).
2. Cliquer sur une réponse ou taper son numéro.
3. Régler les scores du test dans **SCORES DES TESTS D'ICI** (0 par défaut).
4. Cliquer sur **Rejouer depuis le début** (R) pour recommencer.

## Exporter en JSON Unity

1. Cliquer sur **Actions ▾**, puis sur **Export Unity** (validation du schéma incluse).
2. Cliquer sur **Télécharger**.
