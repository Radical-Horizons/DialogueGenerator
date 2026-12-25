/**
 * Palette CTRL+K de la scène et ses commandes. Toujours monté : `ScenePalette` se ferme quand elle est
 * démontée. C'est lui, et non l'enveloppe, qui lit la scène pour nommer les commandes.
 */
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import type { UiHelpScreen } from '../../../api/aiConversations'
import { ScenePalette } from '../palette/ScenePalette'
import { useScenePaletteCommands, type ScenePaletteCommandsOptions } from './useScenePaletteCommands'

export interface ScenePaletteHostProps extends Omit<ScenePaletteCommandsOptions, 'open'> {
  askScreen: UiHelpScreen
}

export function ScenePaletteHost({ askScreen, ...options }: ScenePaletteHostProps) {
  const open = useCommandPaletteStore((s) => s.isOpen)
  const { commands, trailingCommands } = useScenePaletteCommands({ ...options, open })
  return (
    <ScenePalette
      openSceneId={options.sceneOpen ? options.sceneId : null}
      commands={commands}
      trailingCommands={trailingCommands}
      askScreen={askScreen}
    />
  )
}
