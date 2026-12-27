---
description: Refonte UI 2026 — prototypes HTML de référence, où les lire et comment s'en servir
paths:
  - "docs/design/refonte-ui-2026/**"
  - "frontend/src/components/scene/slot/{OptionsCompareDialog,optionsModel}*"
---
# Refonte UI 2026 — la maquette est dans le dépôt

> ⚠️ **Remplacée écran par écran par la refonte « Scène »** (validée le 2026-11-20, Epic 20 prioritaire). Pour tout
> écran repris par une story de l'epic 20, la source de vérité est `docs/design/refonte-scene/README.md`, ses boards
> et la règle `.claude/rules/ui_refonte_scene.md`. Cette maquette ne vaut plus que pour sa charte (couleurs, polices,
> filets, un seul bouton bleu) et pour les écrans qu'aucune story livrée de l'epic 20 n'a encore repris.

## Source de vérité

`docs/design/refonte-ui-2026/` :

| Fichier | Écran |
|---|---|
| `accueil-1c.dc.html` | **1c** — page de génération au repos (cible retenue) |
| `etats-2a-2e.dc.html` | **2a** génération · **2b** résultat · **2c** mode écriture · **2d** 1024 px · **2e** éditeur de graphe |
| `comparaison-2b.dc.html` | **2b** vue « côte à côte » des options (colonnes alignées par rangée) |
| `README.md` | Handoff : layout, tokens, ordre d'implémentation, points ouverts |
| `support.js` | Runtime requis pour ouvrir les `.dc.html` dans un navigateur |

Les explorations **1a** et **1b** ont été **retirées** : elles n'ont jamais été la cible. Si un
ancien fichier les contient encore, il est périmé.

## Design system

Artifact « DialogueGenerator » (<https://claude.ai/artifact/REQGGaEUwUPLt2tgStXdjv>, type Design System) :
brand book, jetons avec usage, 16 composants, écrans, correspondance avec le code. Il décrit le code
à `dev@122dc29a7` (version 6, 27 sept. 2026) ; pour le relire : Artifact `read` sur `project/README.md`. Point d'entrée BMAD :
`_bmad-output/initiative-dialoguegenerator/ux-design-specification/design-system-foundation.md` (écarts connus
entre le code et le système). En cas de divergence, le code et la maquette HTML priment : corriger
l'artifact ensuite, par fichier (`project/tokens.json` entier).

## Règle d'or : lire le HTML avant de coder

Les valeurs exactes — couleurs, `font-size`, `padding`, largeurs de colonne, `letter-spacing` —
sont dans les attributs `style` des blocs `#1c` et `2a`–`2e`. **Ouvrir le fichier et relever la
valeur**, ne pas l'approximer depuis le README ni depuis une capture.

⚠️ Erreur déjà commise (août 2026) : trois passes de « restylage » de l'ancien formulaire avant
d'ouvrir le HTML fourni. Résultat — polices de repli au lieu d'Instrument Serif/Sans, structure
inchangée, et un utilisateur qui ne voyait aucune amélioration. Le HTML était disponible depuis
le début.

## Consulter les prototypes

```bash
npm run design:refs
```

puis http://localhost:8972/accueil-1c.dc.html et http://localhost:8972/etats-2a-2e.dc.html.

## Fidélité attendue

**Haute.** Couleurs, tailles, espacements, largeurs et libellés se reprennent tels quels. Seules
libertés : données factices (noms, chiffres de tokens) et placement des nœuds dans le canvas.

Charte et invariants d'interface, valables hors de la maquette : `.claude/rules/ui_charter.md`.

## État d'avancement

Branche `refonte-ui-2026`. **Les cinq écrans de la maquette sont implémentés** : 1c, 2a,
2b, 2c, 2d, 2e. Reste ouvert seulement ce qui est listé dans
`_bmad-output/initiative-dialoguegenerator/deferred-work.md`.

Où vivent les fonctions de ces écrans aujourd'hui : `docs/design/refonte-scene/README.md` § 13. Un seul écran de la
maquette sert encore tel quel : **2b**, la vue côte à côte des options d'une réplique (`OptionsCompareDialog`).

## Diagnostic : uniquement du calculable

La colonne Diagnostic de 2b n'affiche que ce qui se dérive du JSON produit et du
contexte envoyé (longueur, réponses, flags, fiches citées). Les jugements de la
maquette — « ton demandé : tenu », « mensonge possible : oui » — exigeraient un
second appel LLM. Ne pas les simuler par heuristique.
