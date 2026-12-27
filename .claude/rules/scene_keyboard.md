---
description: "Clavier de la scène — carte en un arrêt de TAB, chaîne des champs, ordre du flux, focus, annonces"
paths:
  - "frontend/src/components/graph/{useCardKeyboard,cardTabOrder,enterTextCard,useCanvasEdges}*"
  - "frontend/src/components/scene/fieldChain*"
  - "frontend/src/components/scene/script/{scriptKeyboard,useScriptJumps}*"
  - "frontend/src/components/scene/shell/useSceneShortcuts*"
  - "frontend/src/utils/{cardFlowOrder,inputModality}.ts"
  - "frontend/src/hooks/useDropStaleEditRequest.ts"
  - "e2e/scene-keyboard.spec.ts"
---
# Clavier de la scène

- **Une carte est un seul arrêt de TAB** (le nœud React Flow, classe `dg-text-card`) ; ses lectures et boutons sont en `tabIndex=-1`. ENTRÉE ou ESPACE sur la carte (capture du conteneur du canvas, `useCardKeyboard`, avant React Flow) : `enterTextCard` (`components/graph/enterTextCard.ts`) sélectionne la carte seule, zoome à 100 % sous 75 % (au-dessus, recentre une carte qui n'est pas entière dans la vue) et pose `requestNodeEdit` (invité : sélection seule) ; ÉCHAP sur la carte désélectionne sans perdre le focus. Dans la carte et le bloc du Script, TAB suit la chaîne `fieldChain.ts` (`data-field-chain` sur l'hôte, `data-chain-stop` sur chaque arrêt, ouverture par l'événement DOM `dg-chain-open`) ; aux bouts : carte suivante du flux / retour à la carte, ou suite vide suivante dans le Script.
- **Demande d'édition** : une carte qui a un champ ouvert ou une demande d'édition reste au palier « écrire » quel que soit le zoom. Une demande d'édition que rien n'a servie (carte hors écran) tombe au clic ou à la molette suivants, au changement de scène, ou quand une touche sélectionne une autre carte (`useDropStaleEditRequest`, monté par `SceneShell`) ; la frappe seule ne la fait pas tomber, on tape souvent avant que le champ soit monté. Le changement de sélection du geste qui la pose ne compte pas : le clic remonte au canvas, qui sélectionne après elle. Toute création manuelle en scène passe par `enterTextCard(id, true)`.
- **Anneau** : token `focus.ring`, `:focus-visible`, et sur un champ seulement s'il a été ouvert au clavier (`utils/inputModality.ts`, `data-focus-ring`).
- **Ordre du flux** : TAB / MAJ+TAB sur la carte (même capture) suivent l'ordre du flux, calculé à la touche sur `reactFlowInstance.getNodes()/getEdges()` (`utils/cardFlowOrder.ts` : rang `breadthFirstDepths` depuis `START`, puis y, ou x en `TB`, puis id) ; `components/graph/cardTabOrder.ts` amène la carte en vue sans zoom (`bringCardIntoView`, extrait d'`enterTextCard`), réessaie le focus quelques images (une carte hors vue n'est pas dans le DOM), sort vers l'élément voisin de la page hors des couches `.react-flow__nodes/__edges/__edgelabel-renderer`. `onFocusCapture` (`useCardKeyboard`) redirige un focus clavier venu d'hors du bloc vers la carte d'entrée (dernière focalisée, sinon sélectionnée, sinon `START` ou dernière du flux) ; jamais au clic ni sur un champ. En scène, `edgesFocusable` faux et « → TITRE » en `tabIndex=-1`.
- **Flèches et annonces** (2026-12-26) : `disableKeyboardA11y` coupe le clavier de React Flow, qui poussait la carte sélectionnée aux flèches (elles déplacent la vue, comme WASD) et l'annonçait en anglais. La carte est décrite par la phrase française du canvas (`CARD_KEYS_HELP_ID`, posée sur le nœud par `TextCardNode`, « écrire » ou « sélectionner » selon les droits) ; un lien porte `ariaLabel` « Lien de … vers … » (`toRestingCanvasEdge`). Une touche de carte ajoutée se dit dans cette phrase.
