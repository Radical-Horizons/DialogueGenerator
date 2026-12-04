/**
 * Raccourcis globaux listés par l'aide (`Ctrl+/`) et par l'onglet « Raccourcis » des options.
 *
 * `getAllShortcuts()` ne connaît que les raccourcis des composants montés et ignore les
 * écouteurs posés à la main (`Ctrl+\` dans `Dashboard`) : cette liste garantit qu'ils
 * apparaissent partout. Chaque entrée doit correspondre à un écouteur réellement monté
 * — `Ctrl+E` y figurait alors que seul un composant jamais monté l'enregistrait.
 *
 * La palette CTRL+K (story 20.25, lot C) lit ici le raccourci de chacune de ses commandes.
 * ALT+1 et ALT+2 sont écoutées par l'enveloppe de scène (`SceneShell`), CTRL+J par le graphe ;
 * ALT+3 n'entrera ici qu'avec la vue Jouer. TAB et CTRL+CLIC sont écoutés par la vue Script
 * (`ScriptView`), seulement quand aucun contrôle n'a le focus pour TAB.
 */
export interface ShortcutHelpEntry {
  key: string
  description: string
}

export const GENERAL_SHORTCUTS: readonly ShortcutHelpEntry[] = [
  { key: 'ctrl+enter', description: 'Générer un dialogue' },
  { key: 'alt+s', description: 'Échanger les personnages (swap)' },
  { key: 'ctrl+k', description: 'Ouvrir la palette de commandes' },
  { key: '/', description: 'Filtrer dans le panneau de gauche' },
  { key: 'ctrl+,', description: 'Ouvrir les options' },
  { key: 'ctrl+\\', description: 'Entrer / sortir du mode écriture' },
  { key: 'escape', description: 'Fermer les modals/panels' },
  { key: 'alt+n', description: 'Nouvelle scène' },
  { key: 'ctrl+j', description: 'Aller à une réplique' },
  { key: 'alt+1', description: 'Vue Script de la scène' },
  { key: 'alt+2', description: 'Vue Graphe de la scène' },
  { key: 'tab', description: 'Suite vide suivante (vue Script)' },
  { key: 'ctrl+clic', description: 'Ouvrir la réplique dans le graphe (vue Script)' },
]

/**
 * Raccourcis globaux complétés par ceux des composants montés, dédupliqués par touche
 * (la liste globale l'emporte).
 */
export function collectHelpShortcuts(dynamicShortcuts: readonly ShortcutHelpEntry[]): ShortcutHelpEntry[] {
  const unique = new Map<string, ShortcutHelpEntry>()
  for (const shortcut of [...GENERAL_SHORTCUTS, ...dynamicShortcuts]) {
    if (!unique.has(shortcut.key)) unique.set(shortcut.key, shortcut)
  }
  return Array.from(unique.values())
}
