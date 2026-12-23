---
id: 4
type: story
title: "Chercher les fiches utiles à la scène"
parent: epic-rlm-context-selector-selection
covers: [R1]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/architecture/refonte-scene-architecture.md
  - _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
after: [3]
refined: true
hitl: false
risk: medium
---

# Chercher les fiches utiles à la scène

## Description

Le tiroir Contexte reçoit un bouton « Chercher les fiches utiles ». Le modèle économique (Luna) lit la fiche de scène, fouille le GDD et choisit les fiches, les sections, les flags et les règles du jeu utiles. Toutes les générations de la scène s'en servent ensuite.

- **Une recherche par scène.** Elle est gardée avec la fiche de scène. Elle ne se relance que sur demande.
- **Pas d'interrupteur.** Sans recherche, rien ne change. « Effacer la recherche » rend le contexte d'avant.
- **Des fiches plus courtes.** Après une recherche, PNJ, PJ, lieu et fiches liées partent avec leur extrait et les sections utiles, au lieu de la fiche entière. Remettre une fiche en complet ou en retirer une vient avec 15.5.

## Requirements

« Fiches de l'auteur » : PNJ, PJ, lieu et fiches liées de la fiche de scène. « Fiches choisies » : celles que le modèle ajoute, flags et règles du jeu compris.

**Lancer**

- **R1 — Coût annoncé :** WHILE aucune recherche n'est en cours, le bouton doit afficher le coût maximal en euros donné par le serveur.
- **R1 — Matière :** WHEN l'auteur lance la recherche, l'application doit envoyer le titre, la distribution, le lieu, les tons et le brief de la fiche.
- **R1 — Sans brief :** IF le brief est vide, THEN l'application doit envoyer aussi le texte des cinq premières répliques de la scène.
- **R1 — Rien à chercher :** IF la scène n'a ni brief ni réplique, THEN le bouton doit être inactif avec la raison affichée.
- **R1 — Fiches de l'auteur :** WHEN l'auteur lance la recherche, l'application doit transmettre les fiches de l'auteur comme imposées.
- **R1 — Taille visée :** WHEN l'auteur lance la recherche, l'application doit viser le BUDGET de la fiche, plafonné à 15 000 tokens.
- **R1 — Droits :** WHILE l'utilisateur est invité ou lecteur, le tiroir ne doit proposer ni recherche ni effacement.

**Attendre**

- **R1 — Attente visible :** WHILE la recherche tourne, le tiroir doit afficher le temps écoulé et « environ 20 s ».
- **R1 — Délai :** WHILE la recherche tourne, l'application doit attendre la réponse au moins 150 secondes.
- **R1 — Écriture libre :** WHILE la recherche tourne, l'auteur doit pouvoir fermer le tiroir et continuer à écrire.
- **R1 — Interrompre :** WHEN l'auteur interrompt la recherche, la scène doit garder le contexte d'avant.
- **R1 — Interrompre la dépense :** WHEN l'auteur interrompt la recherche, le serveur ne doit lancer aucun nouvel appel au modèle.
- **R1 — Autre scène :** IF l'auteur a changé de scène à l'arrivée du résultat, THEN la scène ouverte doit rester inchangée.
- **R1 — Retour :** WHEN l'auteur rouvre la scène de départ sans avoir fermé l'application, le résultat reçu entre-temps doit s'y poser.

**Lire le résultat**

- **R1 — Liste :** WHEN la recherche aboutit, la section Fiches liées doit montrer les fiches choisies à la suite des fiches de l'auteur.
- **R1 — Raison :** WHILE une fiche choisie est affichée, sa ligne doit donner la raison du choix en français courant.
- **R1 — Détail :** WHEN l'auteur ouvre la raison, le tiroir doit montrer le passage cité et les sections envoyées.
- **R1 — Mode SECTIONS :** WHILE une fiche part avec des sections choisies par le modèle, sa ligne doit afficher « SECTIONS ».
- **R1 — Mode EXTRAIT :** WHILE une fiche part avec son seul extrait habituel, sa ligne doit afficher « EXTRAIT ».
- **R1 — Compte des fiches :** WHILE une scène porte une recherche, la barre d'état doit compter les fiches envoyées.
- **R1 — Suggestions :** WHILE une scène porte une recherche, les suggestions ne doivent proposer aucune fiche déjà choisie.
- **R1 — Bilan :** WHEN la recherche aboutit, le tiroir doit afficher son heure et son coût réel en euros.

**Générer**

- **R1 — Même contexte partout :** WHILE une scène porte une recherche, chaque appel qui construit le contexte de cette scène doit partir des fiches et sections retenues.
- **R1 — Dépassement :** IF ce contexte dépasse le BUDGET de la fiche, THEN le tiroir doit nommer les fiches abrégées.
- **R1 — Pas de figurant :** WHILE une scène porte une recherche, une génération ne doit ajouter aucun personnage tiré au hasard.
- **R1 — Région :** WHILE une scène porte une recherche, chaque génération doit garder la région du lieu en extrait.
- **R1 — Flags et règles :** WHILE une scène porte une recherche, le prompt doit contenir les flags et les règles du jeu choisis, dans la limite du BUDGET.
- **R1 — Aperçu fidèle :** WHILE une scène porte une recherche, « Voir le prompt complet » doit montrer le contexte que recevra la génération.
- **R1 — Sans modèle :** WHEN une génération refait ce contexte, le serveur ne doit lancer aucune recherche.
- **R1 — Fiche ajoutée ensuite :** IF un PNJ, un PJ, un lieu ou une fiche liée est ajouté après la recherche, THEN sa fiche doit partir selon les règles d'une scène sans recherche.
- **R1 — Fiche retirée ensuite :** WHEN l'auteur retire de la fiche de scène un PNJ, un PJ, un lieu ou une fiche liée, les générations suivantes ne doivent plus recevoir sa fiche.

**Garder et effacer**

- **R1 — Enregistrement :** WHEN la recherche aboutit, son résultat doit s'enregistrer avec la fiche de scène.
- **R1 — Point de départ :** WHEN la recherche aboutit, l'application doit enregistrer avec elle la distribution, le lieu, les tons et le brief du lancement.
- **R1 — Rechargement :** WHEN la page est rechargée, le tiroir doit montrer la même recherche.
- **R1 — Relancer :** WHEN une nouvelle recherche aboutit, son résultat doit remplacer le précédent.
- **R1 — Effacer :** WHEN l'auteur efface la recherche, les générations suivantes doivent recevoir le contexte d'une scène sans recherche.

**Échouer sans gêner**

- **R1 — Échec :** IF la recherche échoue ou se replie, THEN la scène doit garder le contexte d'avant.
- **R1 — Message :** IF la recherche échoue ou se replie, THEN le tiroir doit nommer la cause en français courant.
- **R1 — Réessayer :** IF la recherche échoue alors que le quota LLM n'est pas atteint et qu'un modèle est disponible, THEN le tiroir doit proposer « Réessayer ».
- **R1 — Quota atteint :** IF le quota LLM est atteint, THEN le tiroir doit afficher l'avis de budget habituel.
- **R1 — Aucun ajout :** IF le modèle ne choisit aucune fiche de plus, THEN le tiroir doit le dire.

## Invariants & Boundaries

- Une scène sans recherche envoie exactement le même contexte qu'avant cette story.
- Aucune recherche ne part sans un geste de l'auteur.
- Rien de la recherche n'entre dans l'export Unity.
- Le PNJ qui parle, le PJ et le lieu restent toujours dans le contexte.
- Un seul bouton plein par écran : celui de la recherche n'en est pas un.
- Le BUDGET de la fiche de scène reste un plafond, avec les priorités actuelles.
- Hors périmètre : régler, garder et écarter une fiche (15.5), péremption (15.6), usage au téléphone, ajout à la main d'un flag ou d'une règle du jeu.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Contexte inchangé | Scènes sans recherche, sur un échantillon du vrai GDD | Prompt identique avant et après | Test automatique et comparaison, sans modèle |
| Tous les appels | Scène avec recherche : suite, lot, ouverture, expansion, variante, régénération, lot de la sélection multiple, réécriture, relecture, contrôle du lore, estimation, aperçu | Mêmes fiches et sections dans chaque contexte | Test d'inventaire |
| Budget serré | BUDGET à 10 000, recherche de 20 000 tokens avec un flag choisi | Plafond tenu, fiches abrégées nommées | Test API |
| Scène qui bouge | Lieu remplacé, PNJ retiré, fiche liée ajoutée après la recherche | Ancien lieu et PNJ absents, nouvelles fiches présentes | Test |
| Règles et flags | Un flag et une règle du jeu choisis | Présents dans le prompt et comptés | Test API |
| Taille | Uresaïr et L'Éthérée, recherche faite | Moins de 15 000 tokens pour ces deux fiches, contre 45 600 entières | Vrai GDD, sans modèle |
| Modes | Extrait imposé avec et sans ajout du modèle | SECTIONS dans un cas, EXTRAIT dans l'autre | Test |
| Interrompre | Arrêt pendant la recherche | Aucun nouvel appel au modèle côté serveur | Test API au modèle joué |
| Persistance | Recherche, rechargement | Même sélection, aucun appel de recherche | E2E |
| Effacer | Recherche puis effacement | Prompt d'avant la recherche | Test |
| Autre scène | Résultat arrivé dans une autre scène, puis retour | Scène ouverte intacte, résultat posé au retour | Test et E2E |
| Échecs | Délai dépassé, erreur du modèle, limites, réseau, aucun modèle, quota atteint | Contexte d'avant, cause affichée | Test par cause |
| Droits | Invité, lecteur | Ni bouton ni appel | Test |

Verify: sur une scène avec un brief, lancer la recherche, lire les fiches choisies et leur raison, ouvrir « Voir le prompt complet » et y retrouver leurs sections, puis recharger la page. La même sélection est là, sans nouvel appel au modèle.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-rlm-context-selector-selection/epic-rlm-context-selector-selection.md, Requirements et Notes
- design — docs/design/refonte-scene/Contexte.dc.html (tiroir actuel, à compléter : voir Notes)
- architecture — _bmad-output/initiative-dialoguegenerator/architecture/adr-005-rlm-context-selector.md
- contrat — docs/api/api-contracts-api.md, `POST /api/v1/context/select-context`

## Notes

- Decision (2026-12-23) : réécrite pour le tiroir Contexte de la scène ; critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-15.md.
- Decision (2026-12-23) : une seule recherche gardée par scène, relancée sur demande (auteur).
- Decision (2026-12-24, auteur) : un bouton remplace l'interrupteur « Auto Selection », car une recherche gardée n'a plus rien à activer à chaque génération.
- Decision (2026-12-24, auteur) : une recherche réduit aussi les fiches de l'auteur à leurs sections utiles, y compris celles affichées en COMPLET. Suite de la décision de 15.3 sur les fiches imposées.
- Decision (2026-12-24, auteur) : avec une recherche, le personnage tiré au hasard à chaque génération disparaît ; sans recherche, il reste.
- Decision (2026-12-24, auteur) : « Optimiser » est inactif, raison affichée, tant que la scène porte une recherche ; les suggestions restent.
- Maquette : aucun board ne montre ces états. Compléter d'abord docs/design/refonte-scene/Contexte.dc.html (au repos, en cours, résultat, raison ouverte, échec), et montrer ce rendu avec le plan, avant tout code.
- Constat (2026-12-23) : aujourd'hui une génération de scène n'accepte que des noms de fiches en complet ou en extrait. Ni les sections choisies, ni les flags, ni les règles du jeu ne passent. C'est le plus gros du travail et le premier à prouver.
- Constat : le rendu gratuit existe (`render_selected_elements`, 15.3). Le lieu de la fiche est rangé en région et sous-lieu avant une génération : à préserver.
- Constat : le serveur écrit les sections de tout extrait imposé, même sans ajout du modèle ; garder à part les sections ajoutées pour distinguer SECTIONS et EXTRAIT.
- Constat : au-delà du BUDGET (40 000 tokens en AUTO), les générations abrègent les fiches ; PNJ qui parle, PJ et lieux passent d'abord, flags et règles ensuite.
- Constat : la route n'a pas d'annulation ; une requête coupée par le navigateur continuerait sans doute jusqu'à 120 s côté serveur.
- Constat : l'ouverture d'une scène vide n'ajoute pas la région du lieu aujourd'hui, contrairement aux suites.
- Constat : la réponse de la route donne des tokens, pas de coût. Coût maximal et coût réel en euros sont à ajouter côté serveur ; aucun taux dans le front.
- Mesures de 15.3 : 7,9 à 28,3 s par recherche, médiane 16,6 s, 0,007 $ en moyenne, 0,042 $ au plus. Le client coupe à 30 s par défaut.
- Risque moyen : la story touche au contexte de toutes les générations. Contrôle en plus : comparer les prompts de vraies scènes sans recherche, avant et après.
