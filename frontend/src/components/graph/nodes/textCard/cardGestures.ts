import type { SyntheticEvent } from 'react'
import { useGraphStore } from '../../../../store/graphStore'

/**
 * Un clic n'écrit que si au plus une carte était sélectionnée (elle ou une autre : passer d'une
 * carte à l'autre reste un seul clic, D1) ; jamais pendant une multi-sélection.
 */
export const atMostOneCardSelected = () => useGraphStore.getState().selectedNodeIds.length <= 1

export const stopPropagation = (event: SyntheticEvent) => event.stopPropagation()
