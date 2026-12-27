/**
 * Échelle des couches : ce qui passe devant quoi, du fond vers l'avant. Seul endroit où un `zIndex`
 * de 10 ou plus s'écrit (ESLint et `layers.test.ts`) ; en dessous, un ordre local à un bloc.
 *
 * Constantes, pas tokens CSS : la superposition ne change ni avec le thème ni avec la densité. Les
 * écarts laissent la place d'un nom de plus ; une couche nouvelle se range par ce qu'elle doit
 * couvrir, jamais par un nombre au-dessus du dernier.
 */
export const layer = {
  /** Contrôle posé sur le canvas : recherche du graphe, sorties de la carte de fin. */
  canvasControl: 10,
  /** Popover ancré dans son bloc : note d'intention, filtres de l'accueil, « Pourquoi ? ». */
  inlinePopover: 20,
  /** Toasts d'une scène : devant sa page, derrière ses tiroirs. */
  sceneNotice: 30,
  /** Panneau latéral d'un écran étroit et son voile. */
  narrowDrawerScrim: 200,
  narrowDrawer: 210,
  /** Tiroirs de la scène. */
  drawer: 900,
  /** Popover d'une barre et fenêtres de la fiche de scène : ils s'ouvrent aussi depuis un tiroir. */
  popover: 1000,
  /** Fenêtres de lot (génération, validation) : sous l'aperçu d'export qu'elles ouvrent. */
  batchDialog: 1900,
  modal: 2000,
  /** Fenêtre ouverte depuis une autre : aperçu et restauration d'une synchro. */
  nestedModal: 2100,
  /** Mécaniques ancrées à une réponse, puis les listes qui s'y ouvrent, puis la fiche agrandie. */
  anchoredPopover: 7000,
  fieldMenu: 8000,
  enlargedPreview: 9000,
  /** Toasts, infobulles, bannière de nouvelle version. */
  notice: 10000,
  /** Confirmations, menus contextuels et dialogues du graphe : devant un toast. */
  dialog: 10001,
  /** « Comparer les options », et la question « Détacher la suite ? » qui en part. */
  comparison: 10002,
  comparisonConfirm: 10003,
  /** Passages d'une fiche retrouvés dans le texte généré. */
  sectionUsage: 10020,
  /** Menu contextuel de l'accueil, infobulle des raccourcis du graphe. */
  contextMenu: 10050,
  /** Palette CTRL+K et comparaison plein écran de deux répliques. */
  palette: 10100,
  /** Outils flottants du graphe, menus de sa barre (utilisables outil ouvert), coûts du dialogue. */
  toolPanel: 11000,
  toolMenu: 11100,
  toolDialog: 11500,
  /** Listes de choix d'un champ et fenêtres du tiroir Contexte : devant tout ce qui les ouvre. */
  top: 12000,
  /** Raison d'une action inactive, nom d'un bouton à icône : devant le menu ou la liste où ils s'ouvrent. */
  reason: 12100,
} as const
