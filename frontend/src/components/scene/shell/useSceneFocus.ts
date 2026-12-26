/**
 * Mode Focus d'une scène (story 20.16, board `Main`) : un seul état pour l'enveloppe, en mémoire
 * de session (il survit au changement de vue). Actif : classeur, fiche et fil masqués, en-tête à
 * 0,4, barre d'état réduite ; au Script, les blocs hors focus à 0,5 (`useScriptFocusBlock`).
 *
 * ÉCHAP n'en sort qu'en dernier : si aucun champ, popover, menu, tiroir ni fenêtre ne l'a pris.
 * L'état est relevé en capture, avant que les gestionnaires ne ferment ce qu'ils tiennent (sinon
 * le champ refermé par ÉCHAP aurait déjà rendu le focus au moment de la décision), et la sortie
 * n'a lieu qu'en bulle, si personne n'a consommé la touche.
 */
import { useCallback, useEffect, useRef } from 'react'
import { create } from 'zustand'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useSceneStatusPopoverStore } from '../../../store/sceneStatusPopoverStore'
import { focusIsInTextEntry } from '../../../utils/keyboardTargets'
import { isModalOpen } from '../script/scriptKeyboard'

/** Bloc du Script en focus : id de réplique, ou la suite vide en cours. */
export const FOCUS_SLOT_BLOCK = 'slot'

interface SceneFocusState {
  active: boolean
  /** Bloc désigné par le dernier clic ou focus ; `null` = défaut (suite vide en cours). */
  block: string | null
  toggle: () => void
  exit: () => void
  setBlock: (block: string | null) => void
}

export const useSceneFocusStore = create<SceneFocusState>((set) => ({
  active: false,
  block: null,
  // Entrer repart du défaut du board : la suite à écrire en cours.
  toggle: () => set((state) => ({ active: !state.active, block: null })),
  exit: () => set({ active: false, block: null }),
  setBlock: (block) => set((state) => (state.block === block ? state : { block })),
}))

/**
 * CTRL+\ sur la touche physique (sur AZERTY le caractère `\` demande ALTGR) ; le caractère
 * suffit quand l'événement ne porte pas de code (clavier virtuel, événement synthétique).
 */
export function isFocusShortcut(event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
  return event.code === 'Backslash' || (!event.code && event.key === '\\')
}

function displayed(element: Element): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (window.getComputedStyle(node).display === 'none') return false
  }
  return true
}

/** Quelque chose d'ouvert prendra ÉCHAP : champ, fenêtre ou tiroir, popover, menu, liste. */
export function escapeBelongsElsewhere(): boolean {
  if (focusIsInTextEntry()) return true
  if (useCommandPaletteStore.getState().isOpen) return true
  if (useSceneStatusPopoverStore.getState().open !== null) return true
  if (isModalOpen()) return true
  const menus = document.querySelectorAll('[role="menu"], [role="listbox"]')
  return Array.from(menus).some(displayed)
}

export interface SceneFocus {
  active: boolean
  toggle: () => void
  exit: () => void
}

/** État du Focus pour `SceneShell`, à monter une fois. */
export function useSceneFocus(sceneId: string | null): SceneFocus {
  const active = useSceneFocusStore((s) => s.active)
  const toggle = useCallback(() => useSceneFocusStore.getState().toggle(), [])
  const exit = useCallback(() => useSceneFocusStore.getState().exit(), [])

  // Une autre scène : le bloc désigné n'y existe pas.
  useEffect(() => {
    useSceneFocusStore.getState().setBlock(null)
  }, [sceneId])

  return { active, toggle, exit }
}

/**
 * CTRL+\ et ÉCHAP, à monter une fois dans `SceneShell`. `enabled` faux (aucune scène ouverte,
 * revue en série, téléphone) : ni l'un ni l'autre, sinon CTRL+\ poserait un Focus invisible
 * et ÉCHAP quitterait le Focus avant de fermer la revue.
 */
export function useSceneFocusKeys(enabled: boolean): void {
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  // CTRL+\ part aussi d'un champ : on y écrit justement quand on veut la place.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!enabledRef.current || !isFocusShortcut(event) || event.repeat) return
      event.preventDefault()
      useSceneFocusStore.getState().toggle()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    let taken = false
    const onCapture = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      taken = !enabledRef.current || !useSceneFocusStore.getState().active || escapeBelongsElsewhere()
    }
    const onBubble = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const wasTaken = taken
      taken = false
      if (wasTaken || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
      if (!enabledRef.current || !useSceneFocusStore.getState().active) return
      event.preventDefault()
      useSceneFocusStore.getState().exit()
    }
    window.addEventListener('keydown', onCapture, true)
    window.addEventListener('keydown', onBubble)
    return () => {
      window.removeEventListener('keydown', onCapture, true)
      window.removeEventListener('keydown', onBubble)
    }
  }, [])
}
