/**
 * Commandes de la palette CTRL+K (story 20.25, lot C) : publication par un composant monté,
 * affichage du raccourci (lu dans `generalShortcuts.ts`).
 */
import { useEffect, useRef } from 'react'
import { useCommandPaletteStore, type PaletteCommand } from '../../../store/commandPaletteStore'
import { GENERAL_SHORTCUTS } from '../../shared/generalShortcuts'

/** « Aller à une réplique » (publiée par « Actions ▾ ») : en tête des commandes, comme le board. */
export const GRAPH_JUMP_PALETTE_ID = 'graph.jump-to-node'

/** Raccourci affiché, en capitales mono (`ctrl+\` → `CTRL+\`). Vide si inconnu de la table. */
export function paletteShortcutLabel(shortcut: string | undefined): string {
  if (!shortcut) return ''
  return GENERAL_SHORTCUTS.some((entry) => entry.key === shortcut) ? shortcut.toUpperCase() : ''
}

/**
 * Publie `commands` sous `source` tant que le composant est monté. La liste n'est republiée
 * que si une commande apparaît, disparaît ou change de libellé ; l'action exécutée est
 * toujours celle du dernier rendu (pas de fermeture périmée).
 */
export function usePublishPaletteCommands(source: string, commands: readonly PaletteCommand[]): void {
  const latest = useRef(commands)
  latest.current = commands
  const signature = commands.map((c) => `${c.id}\u0000${c.label}\u0000${c.shortcut ?? ''}`).join('\u0001')

  useEffect(() => {
    // Rien à publier (hors scène, aucune commande disponible) : pas de source du tout.
    if (latest.current.length === 0) {
      useCommandPaletteStore.getState().withdrawCommands(source)
      return
    }
    const published = latest.current.map((command) => ({
      ...command,
      run: () => latest.current.find((c) => c.id === command.id)?.run(),
    }))
    useCommandPaletteStore.getState().publishCommands(source, published)
  }, [source, signature])

  useEffect(() => () => useCommandPaletteStore.getState().withdrawCommands(source), [source])
}

/**
 * Sélection de texte non vide, dans le champ focalisé ou dans la page : CTRL+K la laisse
 * intacte au lieu d'ouvrir la palette (la réécriture d'une sélection arrive en 20.13).
 */
export function hasTextSelection(): boolean {
  const active = document.activeElement
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    try {
      if (active.selectionStart !== null && active.selectionStart !== active.selectionEnd) return true
    } catch {
      // Champ sans sélection (type number, email…) : rien à préserver.
    }
  }
  const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
  return Boolean(selection && !selection.isCollapsed && selection.toString().length > 0)
}

/** CTRL+K : ouvre la palette, depuis un champ aussi, sauf s'il y a une sélection de texte. */
export function openScenePaletteUnlessSelection(): void {
  if (hasTextSelection()) return
  useCommandPaletteStore.getState().open()
}
