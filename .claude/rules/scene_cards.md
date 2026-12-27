---
description: "Cartes de texte du graphe — largeur, zones, ports, texte affiché, hauteur estimée, suppression"
paths:
  - "frontend/src/components/graph/nodes/**"
  - "frontend/src/components/graph/textCardCanvas.tsx"
  - "frontend/src/components/shared/DialogueLineText.tsx"
  - "frontend/src/utils/{dialogueLineBlocks,nodeLinePreview,textCardLayout}.ts"
  - "frontend/src/hooks/useNodeRemovalToast.ts"
  - "e2e/scene-graph.spec.ts"
---
# Cartes de texte du graphe

Le reste a sa règle, chargée sur ses fichiers : champs `scene_fields.md`, clavier `scene_keyboard.md`, réponses et liens `graph_links.md`, mécaniques et lentille `scene_mechanics.md`, positions `graph_layout.md`, canvas `graph_editor.md`.

- **Une seule sorte de carte** : `TextCardNode`, 360 px, flux gauche → droite, liens sans étiquette. Dès qu'une réponse porte un test, la carte passe à 500 px (ses 4 issues en colonne à droite du texte de la réponse, la première sur sa première ligne) : toute géométrie passe par `textCardWidth`, que lisent `textCardNodeSize`, dagre, l'emplacement à écrire et le recentrage, jamais par `TEXT_CARD_WIDTH` seul. Elle ne se glisse que par son en-tête (`dragHandle`).
- **Zones** : `TextCardNode` ne porte que ce qui vaut pour la carte entière (palier tenu, chaîne de champs, sélection, ports à remesurer) ; chaque zone vit dans `nodes/textCard/` : `CardHeader`, `WriteBody` (`CardLine`, `ChoiceRow`, `OutcomeRows`, `TechnicalIdRow`, `PendingFooter`), `ReadBody`, `SituateBody`. Un état ou un abonnement propre à une zone reste dans le composant de cette zone, sinon toute la carte se redessine. Tout bouton ajouté dans une carte est en `tabIndex=-1` : la carte entière est un seul arrêt de TAB.
- **Ports** : un changement de ports sans changement de hauteur exige `useUpdateNodeInternals` (signature dans `TextCardNode`, dont la lentille Technique fait partie : elle ne s'affiche qu'au palier « écrire »). Un nouvel état qui bouge un port entre dans cette signature.
- **Réplique affichée = `DialogueLineText`** (`components/shared/`) : narration `*…*` en italique grisé, chaque passage narration/parole à la ligne, partout en lecture (cartes, Script, Jouer, options d'une réplique, comparaison). Les champs d'édition gardent le texte brut. L'estimation de hauteur de dagre (`estimateTextCardHeight`) compte les mêmes lignes, mots entiers, et ne doit jamais sous-compter : `textCards.layout.test.ts` la tient au-dessus de hauteurs mesurées au navigateur ; tout changement de la carte (marge, police, rangée) se remesure. Découpage : `utils/dialogueLineBlocks.ts` (`parseDialogueLine`, blocs positionnés en UTF-16, aller-retour exact) ; un `*` non fermé reste du texte, d'où `formatNodeLinePreview` qui referme la didascalie coupée par sa troncature.
- **Supprimer sans question** (story 20.18 lot C, board `Gestes` n° 02) : réplique (menu de la carte, Suppr, Retour arrière, sélection multiple, orphelins de la validation) et réponse passent par `removeNodesWithUndoToast` / `showUndoToast` (`hooks/useNodeRemovalToast.ts`) : une étape d'undo (`batchDeleteNodes`), un seul toast d'annulation à la fois, `UNDO_TOAST_MS` (6 s), barre de décompte (`ToastCountdownBar`, immobile en mouvement réduit), « Annuler » qui n'agit que si l'étape est encore au sommet de la pile. Supprimer une scène garde sa confirmation. Jouer : départ de J supprimé ailleurs ⇒ `playStore.loseStart` (`startLost`), dit dans la vue jusqu'au premier geste qui bouge la partie.
