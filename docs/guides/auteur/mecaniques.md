# Mécaniques d'une réponse

Tests, traits, relations, conditions, effets et flags. Valeurs tirées des catalogues du jeu.

## Ouvrir les mécaniques

- D'une réponse : cliquer sur **+** sous la réponse (texte requis), ou sur une de ses puces (Script, ou Graphe à partir de 75 % de zoom).
- D'une réplique : activer la [lentille Technique](scene-et-vues.md#la-vue-graphe) (L), puis cliquer sur **ENTRÉE** ou **POSE**.

## Poser un test

1. Ligne **Test** : cliquer sur **+ ajouter**.
2. Remplir **Caractéristique**, **Compétence** et **Difficulté**. « TEST INCOMPLET — NON ENREGISTRÉ » : champ manquant ou inconnu.

- **Test** : Score = caractéristique + compétence, sans dé. Réussite si le score atteint la difficulté ; critique à 5 points d'écart.
- **Difficulté** : 3-4 facile, 5-6 modérée, 7-8 difficile, 9-10 très difficile, 11 et plus extrême.

La suite déjà écrite devient l'issue Réussite.

**retirer le test** : la suite est gardée si Réussite est la seule issue écrite. Sinon, les répliques des issues restent dans la scène, sans lien.

## Les quatre issues

Quatre issues par test : échec critique, échec, réussite, réussite critique. Une suite par issue.

![Carte d'une réplique : les quatre issues à droite de la réponse testée](issues-test "Réponse testée et ses quatre issues, vue Graphe.")

- « 4 ISSUES · À ÉCRIRE » : générer les quatre issues avec une consigne commune (optionnel).
- **À ÉCRIRE** sur une issue : générer cette issue seule.
- Sans IA : dans le Script, choisir l'issue sous la réponse, puis écrire sa suite.

## Trait requis, respect et influence

- **Trait requis** : Réponse verrouillée si le trait du PJ est inférieur au minimum. Échelle : −100 à 100 ; ±10 léger, ±20 marqué, ±30 identitaire, ±40 exceptionnel.
- **Respect** : Confiance du PJ possédé envers l'Éthérée, modifiée quand la réponse est choisie. ±1 : petit écart ; ±2 à ±3 : marquant ; ±5 : rare.
- **Influence** : Emprise de l'Éthérée sur le PJ possédé, modifiée quand la réponse est choisie. Même échelle que Respect. Forçage d'une réponse non simulé dans la vue Jouer.

PJ possédé : Uresaïr, Vethraak ou Eonundé. Le PNJ qui parle n'y change rien.

## Conditions, effets et flags

- **Condition** d'une réponse : Flag ou réputation exigé pour choisir la réponse. Vide : toujours disponible.
- **Effets** d'une réponse : flags et réputation modifiés quand la réponse est choisie.
- **Condition d'entrée** d'une réplique (**ENTRÉE**) : Flag ou réputation exigé pour afficher la réplique en jeu. Vide : toujours atteignable. Vue Jouer : condition signalée, réplique jouée quand même.
- **Flag posé** d'une réplique (**POSE**) : Flag mis à vrai quand la réplique est jouée. Pour un compteur ou un flag à états, utiliser un effet de réponse.

Flag posé, au catalogue mais refusé (compteur, flag à états, ou nom que le jeu refuse) : passer par un effet de réponse, après ajout dans **Flags de la scène** (**fiche de scène ▾**).

« Condition (ancien format) » : lecture et retrait seulement.

## Types de flag

- **Flag vrai/faux** : Un événement a eu lieu ou non. Jamais posé : condition non remplie.
- **Flag compteur** : Nombre qui augmente ou diminue, entre le minimum et le maximum du catalogue.
- **Flag à états** : Un état parmi une liste fixe (exemple : une étape de quête).

## Réputation

Perception du PJ par la communauté. Admiration : affection ou hostilité ; Prestige : considération ou discrédit ; Crainte : peur ou mépris. 1-3 mineur, 4-9 majeur, 10 et plus critique.

## Valeurs hors catalogue

Accents et majuscules ignorés pendant la saisie. Une valeur inconnue n'est pas enregistrée : cliquer sur la valeur proposée (« Au catalogue : … ») ou sur **annuler**.

Une valeur hors catalogue déjà présente dans la scène est gardée et marquée sur sa puce. **Renommer…** la remplace.

## Renommer une mécanique

Hors téléphone.

1. **Actions ▾**, puis **Renommer une mécanique…**
2. Choisir le type : trait, compétence ou flag.
3. **DE** : valeur présente dans la scène. **VERS** : valeur du catalogue.
4. **PORTÉE** : **Cette scène** ou **Toutes les scènes**. Occurrences listées par scène.
5. Cliquer sur **Appliquer**.

CTRL+Z annule dans la scène ouverte seulement. Scènes en lecture seule ou modifiées depuis l'aperçu : non renommées, listées dans le bilan.
