---
id: 3
type: story
title: "Comprendre sur place un réglage, un refus ou une erreur"
parent: epic-onboarding-et-guidance
covers: [R3]
context:
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Contexte.dc.html
  - docs/design/refonte-scene/Technique.dc.html
after: [2]
refined: false
hitl: false
risk: low
---

# Comprendre sur place un réglage, un refus ou une erreur

## Description

Plusieurs écrans montrent un terme, un bouton grisé ou une erreur sans rien expliquer. L'auteur doit deviner. Cette story met l'explication à l'endroit où la question se pose.

- **Termes :** une définition courte à côté des réglages difficiles, avec un lien vers la section de l'aide.
- **Refus :** un bouton inactif donne sa raison.
- **Erreurs :** un échec dit sa cause et le geste qui le règle.

Rien n'apparaît tout seul : ni astuce après un temps d'inactivité, ni demande de confirmation avant de générer.

## Requirements

- **R3 — Contexte :** Le tiroir Contexte doit expliquer Budget, Raisonnement et Optimiser.
- **R3 — Mécaniques :** Le panneau « Mécaniques de la réplique » doit définir la condition d'entrée, le flag posé et chaque type de flag.
- **R3 — Réponses :** Le panneau des mécaniques d'une réponse doit donner l'échelle et l'effet de Respect et d'Influence.
- **R3 — Réglages :** Chaque bloc de Réglages › Modèles et budget doit porter une phrase qui dit à quoi il sert.
- **R3 — Lien vers l'aide :** WHEN l'auteur suit le lien d'une explication, l'application doit afficher la section de l'aide qui traite ce terme.
- **R3 — Clavier et toucher :** Chaque explication doit s'ouvrir à la souris, au clavier et au doigt.
- **R3 — Bouton inactif :** WHEN l'auteur active, survole ou atteint au clavier une action inactive du menu Actions, l'application doit en donner la raison.
- **R3 — Boutons à icône :** Chaque bouton sans texte de la scène doit afficher son nom au survol et au focus.
- **R3 — Aperçu du contexte :** IF l'aperçu du contexte échoue, THEN l'écran doit afficher la cause et un bouton « Réessayer ».
- **R3 — Estimation :** IF l'estimation d'un lot échoue, THEN le tiroir Lot doit afficher la cause et un bouton « Réessayer ».
- **R3 — Export refusé :** IF l'export ou sa vérification trouve une erreur liée à une réplique, THEN la liste d'erreurs affichée doit proposer « aller à » pour cette réplique.
- **R3 — Export impossible :** IF le serveur ne peut pas écrire l'export, THEN le message doit nommer une action que l'auteur peut faire.

## Invariants & Boundaries

- Aucune explication ne s'ouvre seule, ne prend le focus ni ne bloque un geste.
- Une définition n'existe qu'à un endroit : le panneau et l'aide ne se contredisent pas.
- Hors périmètre : astuces après inactivité, confirmation avant de générer, suivi des gestes de l'auteur.

## Verification

| Cas | Condition | Résultat attendu | Contrôle |
| --- | --- | --- | --- |
| Termes | Chaque terme cité dans les Requirements | Définition visible, lien vers une section existante | Test par terme |
| Modes d'accès | Souris, TAB et ENTRÉE, écran tactile | Même explication | E2E |
| Boutons inactifs | Chaque action inactive du menu Actions | Raison affichée | Test par action |
| Icônes | Tous les boutons sans texte de la scène | Nom présent au survol et au focus | Test d'inventaire |
| Pannes | Aperçu, estimation et export mis en échec | Cause et geste affichés, puis reprise réussie | Test |
| Export refusé | Erreur d'export que Santé ne signale pas déjà, depuis Santé puis depuis Actions | « aller à » mène à la réplique | E2E |

Verify: ouvrir « Mécaniques de la réplique », activer l'aide de « Flag posé » au clavier : une définition s'affiche, avec un lien qui ouvre la bonne section de l'aide.

## References

- parent — _bmad-output/initiative-dialoguegenerator/tickets/epic-onboarding-et-guidance/epic-onboarding-et-guidance.md, Requirements et Notes
- design — docs/design/refonte-scene/README.md, § 3, § 8 et § 11
- design — docs/design/refonte-scene/Contexte.dc.html ; docs/design/refonte-scene/Technique.dc.html

## Notes

- Decision (2026-12-24) : réécrite à la demande de l'auteur, les critères de janvier 2026 décrivant une application d'avant la refonte « Scène ». Critères d'origine dans _bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-11.md.
- Constat : l'infobulle actuelle ne répond qu'à la souris.
- Constat : le message d'export renvoie à un chemin de projet que l'application ne permet pas de régler.
- Constat : 11.2 fournit les sections d'aide et l'accès à l'aide au téléphone.
- Maquette : montrer avec le plan la forme de l'explication sur Contexte et Mécaniques.
