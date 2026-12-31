# Réglages et profils d'auteur

Réglages, voix d'écriture, templates, usage et sauvegardes. Enregistrement automatique.

## Ouvrir les réglages

**Réglages** en bas de la colonne de gauche, CTRL+, ou palette (CTRL+K).

## Apparence

- **Thème** : Nuit, Papier, Suivre le système.
- **Contraste** : Normal, Élevé (textes et bords plus marqués), Suivre le système.
- **Ambiance** : Pleine, Réduite, Aucune.
- **Taille des répliques** : 16 à 24 px (aussi A− et A+ dans le Script).
- **Mesure de lecture** : 64, 72 ou 80 caractères par ligne.
- **Densité** : Confortable, Compacte.
- **Mouvement réduit** : Suivre le système, Toujours réduire.
- **Scène d'exemple** : Affichée, Masquée (« Le passeur du gué », à l'Accueil, sous les scènes).

Taille et mesure : Script et vue Jouer seulement.

## Ambiance

- Pleine : teinte du lieu, portraits et couvertures.
- Réduite : teinte et initiales, sans image.
- Aucune : ni teinte ni image.

Changer la teinte d'une scène : déplier la fiche de scène, ligne **Teinte** (lieu requis).

Images : [Images des fiches](fiches-et-contexte.md#images-des-fiches).

## Modèles et budget

- Modèle par défaut (aussi **MODÈLE** dans la barre d'état d'une scène).
- **BUDGET LLM** : Dépense IA du mois, remise à zéro chaque mois. Génération refusée si la dépense et le coût estimé atteignent le quota. Quota en dollars (0 : aucun plafond), réglé par l'administrateur : **Quota de l'équipe** pour tous les comptes, ou quota propre à un compte (**Suivre le quota de l'équipe** le retire). Écriture sans IA toujours possible.
- **ORGANISATION DU PROMPT** : Ordre des champs d'une fiche dans le prompt des générations.
  - **Mode d'organisation** : Par défaut : ordre de la configuration. Narratif : identité, caractérisation, voix, histoire, mécaniques. Minimal : champs essentiels seulement.
- **PROMPTS** : Emplacement des fichiers de prompt sur le serveur. Cliquer sur un chemin pour le copier.
- **USAGE IA** : Appels au modèle de toute l'équipe : durée, échecs et coût, par période, modèle et compte.
- **LOGS DE GÉNÉRATION** : Prompts envoyés, réponses reçues et coûts d'une scène.

Raisonnement : [tiroir Contexte](fiches-et-contexte.md#ce-que-le-modele-saura-le-tiroir-contexte).

## Génération des scènes

**Réglages › Modèles et budget › Génération des scènes** :

- Règles du jeu, envoyées à chaque génération.
- Prompt système (vide : prompt du serveur).
- Nombre de réponses par réplique : libre, ou 0 à 8 au maximum.
- Longueur maximale : AUTO, ou 100 à 128 000 tokens, raisonnement compris. Trop basse : réponse coupée.
- **Notes d'intention** (désactivées par défaut) : intention écrite par l'IA avant la réplique, lisible avec **Pourquoi ?**.

## Notion et GDD

- Synchronisation des fiches (administrateur, token Notion requis). Actualiser une seule fiche : [Fiches du GDD](fiches-et-contexte.md#l-ecran-fiches-du-gdd).
- **CONTEXTE** : Champs envoyés d'une fiche entière. Champs essentiels toujours envoyés. Sans effet sur un extrait ou sur des passages choisis par la recherche.
- **MÉTADONNÉES** : Métadonnées envoyées d'une fiche entière. Sans effet sur un extrait ou sur des passages choisis par la recherche.
- **VOCABULAIRE & GUIDES** : Termes et guides ajoutés au prompt des générations. Automatique : seulement les termes cités dans les fiches envoyées. Choix gardé dans ce navigateur. Synchronisation : administrateur, token Notion requis.
- **Réinitialiser** : configuration par défaut des champs, de l'organisation du prompt et de l'optimisation du contexte.

## Sauvegardes

Archive de toutes les scènes chaque nuit à 4 h (heure de Paris). Archives gardées : 14 derniers jours, et la première de chacun des 6 derniers mois.

- **Sauvegarder maintenant** : nouvelle archive.
- **Télécharger** : archive ZIP des scènes de tous les auteurs (administrateur).
- **Récupérer une scène ▾** : chercher la scène dans l'archive.

Scène supprimée : **Récupérer la scène** la remet à l'Accueil de son propriétaire, avec sa fiche et ses versions.

Scène existante : **Ajouter à ses versions**, puis la restaurer dans [Versions de la scène](scene-et-vues.md#retrouver-une-version-precedente-de-la-scene).

## Raccourcis

Liste des raccourcis et de l'endroit où ils agissent. Dans une scène : touche ? (avec recherche).

## Compte

Identifiant, mot de passe, déconnexion (cet appareil ou tous), version de l'app. Administrateur : lien **Administration** (comptes, quotas).

## Profils d'auteur

Ouvrir : colonne de gauche ou palette (CTRL+K).

**Voix d'écriture** : consignes de style envoyées à l'IA.

- Créer : **Nouvelle voix** (partagée ou privée).
- Utiliser : la choisir dans la fiche de scène.
- Voix fournie, en lecture seule : **Dupliquer en voix** pour la modifier.

**Templates** : distribution, lieu, brief et fiches liées d'une scène.

- Créer : **fiche de scène ▾**, puis **Enregistrer comme template**.
- Utiliser : **fiche de scène ▾**, puis **Appliquer un template…** Répliques, tons et profil conservés.
- Retrouver : recherche par nom, description, catégorie, personnage, lieu ou fiche liée ; puces **PARTAGÉS** et **PRIVÉS**.
- Modifier : choisir le template dans la liste, puis **Éditer**. Statut et **Supprimer** au même endroit.
- Versions : 10 au maximum, une par séance d'écriture.
- **Essai A/B** : générer et noter des dialogues à partir de deux templates.

Partagé : lisible et modifiable par toute l'équipe. Privé : visible de son auteur.

## Usage et coûts

Appels à l'IA de toute l'équipe : durées, échecs, coûts. Ouvrir : colonne de gauche ou palette (CTRL+K).

- Filtres : **DU**, **AU** (30 derniers jours par défaut), **MODÈLE**, **COMPTE**.
- **BUDGET DU MOIS** : votre compte seulement, sans effet des filtres.
- Six chiffres, avec l'écart sur la période précédente de même longueur. « 95 % DES APPELS SOUS » : 20 appels réussis au minimum.
- Graphiques par jour : durée médiane, appels et échecs, coût par modèle. ← → : jour précédent ou suivant. **Voir en tableau** : tous les jours.
- Durées par action et par modèle.
- Historique : lien vers la réplique écrite.

**Exporter en CSV** : une ligne par appel. Titres des scènes et des répliques, sans leur texte.
