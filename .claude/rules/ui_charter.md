---
description: "Charte de l'interface — bouton, chiffres, espacements, tokens, raccourcis, modèle de dialogue, pièges de rendu"
paths:
  - "frontend/src/**/*.{tsx,css}"
  - "frontend/src/theme/**"
  - "frontend/src/hooks/{useKeyboardShortcuts,useNarrowInlineSize,useModalDrawer,useEscapeLayer}.ts"
  - "frontend/src/utils/{menuKeyboard,helpTerms,inactiveReasons,errorCodes,returnFocus,keepFocusInside,writtenReplies}.ts"
  - "frontend/src/components/scene/sceneStyles.ts"
---
# Charte de l'interface

Un écran repris d'une maquette : ouvrir son HTML et relever les valeurs, `docs/design/refonte-scene/` (scène) ou `docs/design/refonte-ui-2026/`. Où vit chaque fonction : `docs/design/refonte-scene/README.md` § 13.

- Un **seul** bouton plein par écran, par la classe `dg-btn-primary` (`#3d6ae8`, libellé blanc à 4,75:1) — jamais `redesignAccent.base`, réservé aux marques (sélection, jauge, filet d'onglet). Sinon bordure `#2e2e36`, fond transparent.
- Champs de saisie : cadre `redesignControl.inputBorder` (`#6a6a78`, 3:1), pas `#2e2e36`.
- **Aucun chiffre en sans-serif** : tokens, coûts, compteurs, horodatages, ids → mono.
- Espacements : **5 / 9 / 14 / 20 / 34 px**, rien entre.
- Rayons : 6 (contrôles) · 8 (nœuds) · 99 (chips).
- Chaque panneau vide porte une phrase disant ce qui s'y affichera.
- Tokens applicatifs : les composants importent `frontend/src/theme/redesignTokens.ts` — ne pas
  redéfinir de valeur en dur quand le token existe. Les **valeurs** sont dans
  `frontend/src/theme/tokenValues.ts`, publiées en variables CSS `--dg-…` sur `:root` : un nouveau
  token s'écrit là (une nouvelle famille s'exporte aussi dans `redesignTokens.ts`). Couleurs et
  ombre arrivent en `var(--dg-…)` : pas d'alpha concaténé, et `resolveToken` là où la valeur sort du CSS.
- **Ne pas supprimer une fonctionnalité pour « faire comme la maquette »** : lui trouver sa place (repli, pied de colonne, onglet). Quand un test tombe pendant une refonte, vérifier d'abord si une fonctionnalité a disparu.
- **Raccourcis en CTRL**, jamais ⌘ (utilisateur sous Windows). Le README du design system écrit encore ⌘ : traduire.
  Ni ALT seul (menus du navigateur sous Windows : la lentille est sur L), ni CTRL+1–9 (onglets : les vues sont sur
  ALT+1/2/3), ni CTRL+N (nouvelle fenêtre : nouvelle scène sur ALT+N).
- **Le modèle de dialogue est un arbre exponentiel** (réponses uniques, test = 4 issues, pas de « continuer ») ; ne
  jamais généraliser à partir de `voknir_latelier_du_cartographe.json`, import Notion hors modèle.
- **Un arbre qui n'est pas une scène ne passe pas par le store du graphe** : celui d'un essai A/B se lit dans sa
  fenêtre (`ABTreeReading`, chemin en état local) et ne devient éditable que par « Garder comme scène »
  (`createScene({ document, title })`). Les fiches d'une scène viennent de sa fiche seule : la palette ouvre `/fiches`, l'aperçu des Réglages lit `openSceneContext`.

## Textes visibles

Demande de l'auteur (2026-12-25), pour l'écran, les guides et les messages d'erreur : terme usuel, phrase courte, précision entre parenthèses, consigne à l'infinitif, libellé exact du bouton. Ni périphrase ni formule à effet : « (optionnel) », pas « Rien n'est obligatoire ».

## Composants

- **Comprendre sur place** (story 11.3, board `Comprendre`) : un terme s'explique par `FieldHelp` (« ? », définition dépliée, jamais au survol), texte de `utils/helpTerms.ts` repris mot pour mot dans le guide (`helpTerms.test.ts`). Un contrôle inactif passe par `InactiveAction` (`reason`), jamais par `disabled` seul ; phrases communes dans `utils/inactiveReasons.ts`. Un bouton sans mot visible porte un `aria-label`, pas de `title` (`IconNames.inventory.test.ts`). Un échec réessayable : `RetryNotice` et `failureMessage(quoi, erreur)` ; un code (`utils/errorCodes.ts`), jamais un texte, décide d'un comportement. ÉCHAP d'une couche ouverte sur un popover ou un tiroir : `useEscapeLayer`.

- **Fenêtre ou tiroir modal** : l'élément `aria-modal` va dans `ModalFocusTrap` (`components/shared/`), monté seulement fenêtre ouverte : ÉCHAP ferme sans atteindre ce qui est dessous, TAB reste dedans, le focus revient au bouton ; s'il a disparu, à la carte sélectionnée du Graphe, sinon au titre de la page (`utils/returnFocus.ts`, jamais de `focus()` maison à la fermeture). Travail en cours : pas d'`onClose`. Un tiroir appelle `hooks/useModalDrawer.ts`. Jamais d'écouteur ÉCHAP maison. Nouvelle fenêtre : une ligne dans `src/__tests__/modalKeyboard.test.tsx`.
- **Nom lu** : un `aria-label` contient le libellé affiché, dans le même ordre (« Fermer, ÉCHAP »). Nouvel écran, tiroir ou fenêtre : une ligne dans `e2e/scene-accessibility.spec.ts`.
- **Menu** (`role="menu"`, entrées `menuitem`) : flèches, Début et Fin par `moveMenuFocus` (`utils/menuKeyboard.ts`) ; à l'ouverture le focus va sur la première entrée, ÉCHAP et TAB ferment et le rendent au bouton. Le menu écoute la page seulement ouvert.
- **Flèche de menu** : `MenuChevron` (`components/shared/`), seule flèche d'un bouton qui ouvre un menu, une liste ou un volet (`up` : volet ouvert) ; `StyledSelect` la porte déjà. Jamais « ▾ » dans le texte d'un bouton : il se lirait dans son nom.
- **Survol, focus, désactivé** : en CSS, par les classes de `src/interactions.css` (`dg-menu-item`, `dg-list-row` et son `data-selected`, `dg-tinted-row`, `dg-label-btn`, `dg-btn-primary`, `dg-btn-danger` ; le bouton secondaire est le `<button>` nu). Jamais `element.style` dans un gestionnaire (ESLint, `lintGuards.test.ts`) : la valeur reste collée après un rendu. Une propriété tenue par la classe ne se répète pas dans `style`, qui garde les dimensions. Le bouton plein est `dg-btn-primary` (ou `dg-btn-danger`), jamais un fond `theme.button.primary` ou `redesignAccent.fill` en ligne, qui efface le survol (ESLint) ; désactivé, il pâlit comme tout `button:disabled`, sauf fermé par l'état de la scène (budget atteint, fil occupé) : `closedPrimaryStyle` (`scene/sceneStyles.ts`), gris des boards. L'anneau de focus ne se retire que par `dg-focus-panel` (panneau en `tabIndex={-1}`), `dg-bare-field` (champ dont la boîte dit le focus) ou `dg-search-field`.
- **Couches** : un `zIndex` de 10 ou plus est un nom de `theme/layers.ts` (ESLint, `layers.test.ts` pour le CSS). Une couche nouvelle se range par ce qu'elle doit couvrir. En dessous de 10, un ordre local à un bloc.
- **Taille d'un composant** : 300 lignes de code par fonction dans un `.tsx` (ESLint `max-lines-per-function`, commentaires et lignes vides hors compte). Au-delà : sortir d'abord l'état et les gestes dans un hook voisin, puis les blocs JSX qui ont un sens. Aucune exception depuis le 2026-12-26 : un composant qui dépasse se découpe, il ne reçoit pas de dérogation.

## Pièges de rendu

- **Barre d'onglets : le filet appartient au libellé, pas au bouton.** Un
  `borderBottom` posé sur le `<button role="tab">` se fait arrondir par le rayon des
  contrôles et rend un **arc** au lieu d'un filet. Le motif unique est
  `redesignTab.buttonStyle()` + `redesignTab.labelStyle()` (mono capitales,
  `letter-spacing: 0.08em`, `box-shadow: inset 0 -1px 0` sur un `<span>` interne).
  Ne pas restyler une barre à la main (vécu en août 2026).
- **`hidden` ne masque pas un élément qui porte un `display` inline.** La règle UA
  `[hidden] { display: none }` perd en spécificité. Calculer le `display`.
- **`useNarrowInlineSize` : le `ResizeObserver` vit dans un effet**, pas dans la
  callback ref. Sous `React.StrictMode` le cleanup le déconnecterait sans jamais le
  recréer — hook aveugle après le premier paint.
- **« NŒUDS » de la toolbar ≠ « RÉPLIQUES » de la liste.** Le canvas compte aussi les
  nœuds de test et de fin dérivés ; le fichier compte les nœuds écrits. Deux mesures,
  deux mots — ne pas les uniformiser sans changer la logique. « n RÉPLIQUES » d'une scène ouverte (carte du
  graphe, classeur, Versions) : `selectWrittenReplyCount` (`utils/writtenReplies.ts`), le compte du serveur.
