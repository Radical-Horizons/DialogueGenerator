/**
 * Store Zustand de la palette (recherche globale).
 *
 * `isOpen` sert aux deux palettes : l'ancienne (`MainLayout`) et celle de la scène et de
 * l'écran Fiches (story 20.25, lot C). Celle-ci liste aussi les commandes **publiées** par
 * les composants montés (ex. « Actions ▾ » du graphe) : une source → sa liste, retirée au
 * démontage du composant qui l'a publiée.
 */
import { create } from 'zustand'

/** Une commande de la palette. `shortcut` : clé de `generalShortcuts.ts` (`ctrl+j`). */
export interface PaletteCommand {
  id: string
  label: string
  /** Texte gris à droite du libellé. */
  sub?: string
  shortcut?: string
  run: () => void
}

interface CommandPaletteState {
  isOpen: boolean
  open: () => void
  close: () => void
  toggle: () => void
  commandSources: Readonly<Record<string, readonly PaletteCommand[]>>
  publishCommands: (source: string, commands: readonly PaletteCommand[]) => void
  withdrawCommands: (source: string) => void
}

export const useCommandPaletteStore = create<CommandPaletteState>((set) => ({
  isOpen: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  toggle: () => set((state) => ({ isOpen: !state.isOpen })),
  commandSources: {},
  publishCommands: (source, commands) =>
    set((state) => ({ commandSources: { ...state.commandSources, [source]: commands } })),
  withdrawCommands: (source) =>
    set((state) => {
      if (!(source in state.commandSources)) return state
      const next = { ...state.commandSources }
      delete next[source]
      return { commandSources: next }
    }),
}))
