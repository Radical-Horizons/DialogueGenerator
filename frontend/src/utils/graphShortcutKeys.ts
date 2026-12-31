/**
 * Touches des raccourcis du graphe : `useGraphToolbar` les enregistre, l'aide « ? » et les
 * infobulles les affichent via `formatShortcutLabel`. Une seule source, sinon l'aide diverge
 * (elle annonçait Ctrl+F alors que la recherche était sur Ctrl+Shift+F). Ctrl+F reste au
 * navigateur.
 */
export const GRAPH_SHORTCUT_KEYS = {
  search: 'ctrl+shift+f',
  filters: 'ctrl+alt+f',
  jumpToNode: 'ctrl+j',
  aiGeneration: 'ctrl+g',
  fitView: 'ctrl+0',
} as const
