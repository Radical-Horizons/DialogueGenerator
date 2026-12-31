/**
 * « Demander comment faire dans l'outil » (story 20.22) : écran ouvert et raccourcis envoyés au
 * serveur. L'écran est un identifiant fermé ; sa description vient du guide « ecrans » côté
 * serveur, jamais du client. Les raccourcis sont ceux de la table unique (`generalShortcuts.ts`),
 * restreints aux contextes de l'écran.
 */
import type { UiHelpScreen } from '../api/aiConversations'
import {
  formatShortcutLabel,
  GENERAL_SHORTCUTS,
  type ShortcutContext,
} from './generalShortcuts'

const SCENE_CONTEXTS: readonly ShortcutContext[] = ['Partout', 'Scène', 'Revue en série', 'Réécriture', 'Discussion']

const SCREEN_CONTEXTS: Record<UiHelpScreen, readonly ShortcutContext[]> = {
  'scene.script': [...SCENE_CONTEXTS, 'Script'],
  'scene.graphe': [...SCENE_CONTEXTS, 'Graphe'],
  'scene.jouer': ['Partout', 'Scène', 'Jouer'],
  accueil: ['Partout'],
  fiches: ['Partout'],
  reglages: ['Partout'],
  profils: ['Partout'],
  usage: ['Partout'],
  administration: ['Partout'],
  aide: ['Partout'],
}

/** « CTRL+K · Ouvrir la palette de commandes (Partout) », dans l'ordre de la table. */
export function askShortcutsFor(screen: UiHelpScreen): string[] {
  const contexts = new Set<ShortcutContext>(SCREEN_CONTEXTS[screen])
  return GENERAL_SHORTCUTS.filter((entry) => contexts.has(entry.context as ShortcutContext)).map(
    (entry) => `${entry.keys.map(formatShortcutLabel).join(' / ')} · ${entry.description} (${entry.context})`,
  )
}

/** Écran d'une scène selon sa vue (Script, Graphe, Jouer). */
export function sceneAskScreen(view: 'script' | 'graphe' | 'jouer'): UiHelpScreen {
  return view === 'graphe' ? 'scene.graphe' : view === 'jouer' ? 'scene.jouer' : 'scene.script'
}
