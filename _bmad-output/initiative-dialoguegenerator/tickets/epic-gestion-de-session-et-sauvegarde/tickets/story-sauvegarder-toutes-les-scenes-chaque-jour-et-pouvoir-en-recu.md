---
id: 3
type: story
title: "Sauvegarder toutes les scènes chaque jour et pouvoir en récupérer une"
parent: epic-gestion-de-session-et-sauvegarde
covers: [R4]
context:
  - docs/design/refonte-scene/README.md
  - docs/deployment/PRODUCTION.md
  - docs/deployment/DATA_MAINTENANCE.md
after: [5]
refined: true
hitl: false
risk: high
---

# Sauvegarder toutes les scènes chaque jour et pouvoir en récupérer une

## Description

Aucune sauvegarde des scènes n'est décrite ni programmée dans le dépôt. Si le disque du serveur est perdu, ou si une scène est supprimée par erreur, rien ne permet de la retrouver. Cette story ajoute une sauvegarde quotidienne, sa copie hors du serveur et le moyen de s'en servir.

- **Ce qui est sauvegardé :** les scènes, leurs fiches, leurs positions, leurs journaux d'édition et leurs versions.
- **Où :** sur le serveur, hors du dossier de l'application, et dans un dépôt Git privé réservé à ces données.
- **Ce qu'on en fait :** télécharger une archive sur son poste, ou récupérer une scène précise.

Cette story remplace le bouton « Commit Git » prévu en janvier : les scènes sont bien versionnées dans Git, mais seules, chaque jour, sans message à écrire.

## Requirements

- **R4 — Chaque jour :** Le serveur doit créer une archive de toutes les scènes une fois par jour.
- **R4 — Contenu :** Une archive doit contenir pour chaque scène son dialogue, sa fiche, ses positions, son journal d'édition, ses versions et l'identifiant de son propriétaire.
- **R4 — Survie au déploiement :** WHEN l'application est redéployée, les archives existantes doivent rester présentes.
- **R4 — Hors du serveur :** WHEN une archive quotidienne est créée, le serveur doit envoyer son contenu au dépôt Git privé.
- **R4 — Envoi en échec :** IF l'envoi au dépôt privé échoue, THEN la section Sauvegardes doit afficher l'échec et sa date.
- **R4 — Conservation :** Le serveur doit garder les 14 dernières archives quotidiennes.
- **R4 — Même jour :** Une archive à la demande doit compter comme celle du jour.
- **R4 — Mois précédents :** Le serveur doit garder la première archive de chacun des 6 derniers mois, mois en cours compris.
- **R4 — Liste :** WHEN un compte connecté ouvre la section Sauvegardes des Réglages, l'application doit lister les archives avec leur date, leur taille et leur nombre de scènes.
- **R4 — À la demande :** WHEN un compte connecté demande une sauvegarde, le serveur doit créer une archive aussitôt.
- **R4 — Télécharger :** WHEN un compte connecté télécharge une archive, l'application doit remettre un seul fichier.
- **R4 — Récupérer une scène supprimée :** WHEN un compte connecté récupère une scène absente du serveur, la scène doit réapparaître à l'Accueil de son propriétaire.
- **R4 — Récupérer une scène existante :** WHEN un compte connecté récupère une scène encore présente, son état archivé doit devenir une version nommée « Sauvegarde du <date de l'archive> ».
- **R4 — Accès :** IF un invité demande une archive, THEN le serveur doit refuser.
- **R4 — Échec visible :** IF aucune archive n'existe ou si la dernière a plus de 48 heures, THEN la section Sauvegardes doit afficher une alerte.
- **R4 — Archive abîmée :** IF une archive est illisible, THEN le serveur doit refuser la récupération sans modifier aucune scène.

## Invariants & Boundaries

- Une sauvegarde ne bloque pas l'écriture et n'archive jamais un fichier à moitié écrit.
- Récupérer une scène n'écrase jamais son état actuel.
- Ni clés, ni mots de passe, ni fiches de compte dans une archive ou dans le dépôt privé ; seul l'identifiant du propriétaire y figure.
- Hors périmètre : sauvegarde du GDD (sa source est Notion), commits lancés à la main depuis l'application, retour des modifications faites dans le dépôt privé.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Contenu | Deux scènes, dont une avec fiche, journal et versions | Tous leurs fichiers dans l'archive | Test API |
| Rotation | 200 jours simulés | 14 quotidiennes et 6 mensuelles | Test, horloge simulée |
| Scène supprimée | Scène archivée puis supprimée | Récupérée avec fiche, positions, journal, versions | E2E sur le vrai serveur |
| Scène existante | Scène modifiée depuis l'archive | Contenu actuel intact, une version nommée de plus | Test API |
| Écriture en cours | Sauvegarde pendant une rafale d'enregistrements | Archive lisible, aucun enregistrement refusé | Test API |
| Accès | Invité, puis écrivain | Refus, puis accès | Test API |
| Déploiement | Dossier de l'application remis à l'état du dépôt | Archives présentes | Essai sur une copie du dossier |
| Hors du serveur | Deux jours simulés, puis dépôt injoignable | Deux états dans le dépôt, puis échec affiché, archive locale présente | Test sur un dépôt local |
| Retard | Aucune archive, puis dernière archive vieille de 3 jours | Alerte dans Réglages | Test |

Verify: lancer une sauvegarde depuis Réglages, supprimer une scène, la récupérer depuis l'archive : elle réapparaît à l'Accueil avec sa fiche et ses versions.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-gestion-de-session-et-sauvegarde/epic-gestion-de-session-et-sauvegarde.md, Requirements et Notes
- exploitation — docs/deployment/PRODUCTION.md ; docs/deployment/DATA_MAINTENANCE.md, fiche de scène
- design — docs/design/refonte-scene/Reglages.dc.html

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-10.md.
- Decision (2026-12-24, auteur) : 14 archives quotidiennes et 6 mensuelles.
- Decision (2026-12-24, auteur) : pas de cloisonnement entre comptes, « on est une seule équipe, sur un seul projet ». Tout compte peut donc télécharger une archive et récupérer une scène ; rien n'est jamais écrasé.
- Constat : le dépôt ne dit rien d'une sauvegarde chez l'hébergeur. S'il y en a une, elle rend le serveur entier, pas une seule scène : la story garde son intérêt.
- Constat : `.gitignore` exclut les dialogues, les fiches et les positions, mais pas les journaux d'édition : à ajouter.
- Decision (2026-12-24, auteur) : un dépôt Git privé comme copie extérieure. La session de la story le crée et y autorise le serveur, avec l'accord de l'auteur au moment de le faire. Séparé du dépôt de l'application, qui est public.
- Constat : le propriétaire d'une scène n'est noté que dans la base de l'application, et effacé avec la scène.
- Constat : docs/deployment/DATA_MAINTENANCE.md demande d'inclure les scènes dans « les sauvegardes du serveur », sans en décrire aucune.
- Constat : 10.5 fournit les versions, dont se sert la récupération d'une scène existante.
- Contrôle de plus (risque élevé) : récupérer une vraie scène depuis une archive téléchargée du serveur de production, sur une copie locale.
- Maquette : ajouter la section Sauvegardes à Reglages.dc.html et la montrer avec le plan.
