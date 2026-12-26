# Écrire et générer

Dans une scène, le texte s'écrit là où il se lit : dans la carte du graphe ou dans le bloc du Script. L'IA est un geste dans ce texte, jamais une page à part. Tout s'enregistre seul.

## Écrire une réplique

Un clic dans le texte d'une réplique y pose le curseur : toute la réplique passe en texte brut, avec ses didascalies entre astérisques (*il recule d'un pas*). ÉCHAP sort du champ. ENTRÉE fait un retour à la ligne.

Le locuteur et le titre s'écrivent dans l'en-tête de la carte ou du bloc. Dans le champ du locuteur, ↓ et ↑ proposent les personnages de la fiche de scène ; ENTRÉE garde ce qui est tapé.

Dans une carte, TAB suit la chaîne : locuteur, titre, réplique, chaque réponse, puis « + Réponse ».

## Les réponses

« + Réponse », sous la réplique, ajoute une réponse du joueur ; le champ s'ouvre aussitôt. Au survol d'une réponse, le bouton × la supprime (un message permet d'annuler). Une réponse vidée reste en place, marquée « ▲ RÉPONSE VIDE ».

Chaque réponse mène à sa suite. Une réponse sans suite affiche « SUITE À ÉCRIRE » ; « ■ Fin », au survol, la marque comme fin voulue de la scène.

## Relier une réponse à une réplique

Dans le graphe, tirez le port d'une réponse (le rond à droite) vers une carte pour la relier. Lâché dans le vide, le port ouvre un menu : nouvelle réplique, générer, ou relier. Un lien vers une carte lointaine s'arrête dans la marge sur « → TITRE » : un clic centre la carte visée.

Sans la souris, ou depuis le Script : le « + » (ou une puce) d'une réponse ouvre ses mécaniques, avec une ligne « Suite » (une par issue si elle porte un test). « Relier à… » cherche la réplique par son titre, son locuteur, le début de son texte ou son id ; « Délier » retire le lien et laisse la réplique en place. Pour une réplique sans réponse, le même choix s'ouvre par « SUITE → ». Dans le graphe, un clic sur un fil le sélectionne et Suppr le délie. « Annuler » rend le lien.

## Mécaniques d'une réponse

Les puces d'une réponse (trait, test, respect, influence, fin) et le « + » au bout de sa rangée ouvrent le popover « Mécaniques de la réponse » : test d'attribut et de compétence, trait requis, respect, influence, conditions et effets. Tout s'écrit au fil de la saisie ; un test incomplet n'est pas enregistré, le pied le dit.

Une réponse testée a quatre issues : réussite critique, réussite, échec, échec critique. Chacune a sa propre suite.

La lentille Technique (touche L, vue Graphe) ajoute en pied de carte ENTRÉE (condition d'entrée de la réplique) et POSE (flag posé quand la réplique est jouée).

## L'emplacement à écrire

Au bout de toute réponse sans suite se trouve un emplacement à écrire : un bloc en pointillé dans le Script, une carte en pointillé dans le graphe (« À ÉCRIRE »). Deux façons de le remplir :

- **taper** : ce que vous tapez devient la réplique, sans aucun appel à l'IA ;
- **générer** : écrivez une consigne dans le champ prévu, puis CTRL+↵. La réplique s'écrit en direct ; « TRACE ▸ » déplie le résumé de réflexion quand le modèle en fournit un. ÉCHAP interrompt.

Le coût estimé s'affiche avant l'envoi ; le coût réel s'affiche à l'arrivée (« GÉNÉRÉ EN 6 S · 0,03 $ »).

Sur une réponse testée, « 4 ISSUES · À ÉCRIRE » ouvre un emplacement de groupe : une consigne commune, et CTRL+↵ génère chaque issue vide.

## Options, variantes et validation

Une réplique générée arrive « À VALIDER », avec ses options (‹ 1/4 ›). Changer d'option ne perd rien : vos retouches restent dans l'option quittée. « Variante » ou « Réessayer » demande une autre option ; « comparer côte à côte » affiche les options en colonnes.

« Garder » valide la réplique. « Rejeter » la retire, options comprises, et la réponse redevient à écrire. CTRL+Z, juste après l'arrivée, retire la réplique et ses options.

Le texte généré reste teinté tant que vous ne l'avez pas retouché.

## Réécrire une sélection

Sélectionnez un passage d'une réplique ou d'une réponse, puis CTRL+K : une carte demande une consigne et montre l'estimation. Le modèle propose trois réécritures (‹ 1/3 ›), affichées en diff mot à mot dans le texte.

- TAB accepte toute la proposition ;
- CTRL+→ accepte le changement suivant ;
- ÉCHAP refuse ;
- CTRL+Z, juste après, défait l'acceptation ou réaffiche la proposition refusée.

Sans sélection, CTRL+K ouvre la palette.

## Problèmes de la scène

Le segment PROBLÈMES de la barre d'état ouvre le popover Santé. Erreurs : réponse vide reliée, lien vers une réplique absente, réplique vide. Avertissements : réponse vide non reliée, réplique jamais atteinte. Une suite à écrire n'est jamais un problème. Chaque problème propose « écrire », « délier » ou « aller à ».

« Vérifier l'export Unity » contrôle le fichier livré au jeu. « Relire la scène » (avec son coût estimé) demande au modèle une relecture : ses notes s'affichent en marge du Script.

## Export Unity

« Actions ▾ », dans la barre de vue, propose l'export Unity : la scène est enregistrée, le fichier du jeu est contrôlé, puis « Télécharger » le donne. Refusé par le contrôle, il ne se télécharge pas : ses erreurs s'affichent, et un clic mène à la réplique. Les fins voulues et les états d'édition n'y figurent pas.
