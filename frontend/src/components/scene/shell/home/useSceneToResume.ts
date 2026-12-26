/**
 * Scène à reprendre : la dernière laissée sur ce poste (`ui.sceneResume`), si elle est encore au listing. Offerte
 * seulement sans filtre actif (sous un filtre, les résultats viennent en premier) ; ↵ la reprend alors aussi, hors
 * champ, hors bouton et hors fenêtre modale.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useSceneHomeStore } from '../../../../store/sceneHomeStore'
import type { UnityDialogueMetadata } from '../../../../types/api'
import { hasActiveSceneFilters } from '../../../../utils/sceneHomeFilters'
import { readSceneResume, type SceneResume } from '../../../../utils/sceneResume'
import { isSameScene } from '../../../../utils/sceneRoute'

export interface OfferedResume {
  resume: SceneResume
  scene: UnityDialogueMetadata
  run: () => void
}

function isInteractive(el: Element): boolean {
  return (
    el.closest(
      'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [role="button"]',
    ) !== null
  )
}

export function useSceneToResume(
  scenes: UnityDialogueMetadata[] | null,
  homeRef: RefObject<HTMLElement>,
  onResumeScene?: (resume: SceneResume) => void,
) {
  const filtered = useSceneHomeStore((s) => hasActiveSceneFilters(s.filters))
  // Lue après montage : la scène qu'on vient de quitter écrit sa reprise en se démontant.
  const [resume, setResume] = useState<SceneResume | null>(null)
  useEffect(() => {
    setResume(readSceneResume())
  }, [])

  const scene = (resume && scenes?.find((s) => isSameScene(s.filename, resume.sceneId))) ?? null
  const offered: OfferedResume | null =
    resume && scene && onResumeScene && !filtered ? { resume, scene, run: () => onResumeScene(resume) } : null

  const runRef = useRef<(() => void) | null>(null)
  runRef.current = offered?.run ?? null
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const run = runRef.current
      if (!run) return
      if (document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return
      const el = document.activeElement
      const onHome = !el || el === document.body || (homeRef.current?.contains(el) && !isInteractive(el))
      if (!onHome) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [homeRef])

  return {
    /** Scène laissée, même quand un filtre la masque : sa teinte reste celle de la page. */
    resumeScene: scene,
    offered,
  }
}
