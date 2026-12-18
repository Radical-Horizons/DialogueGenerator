/**
 * Champ dont la valeur vient d'un catalogue (story 20.19, R21) : la saisie est un brouillon local,
 * seule une valeur connue s'écrit, sous sa forme du catalogue. Une saisie inconnue reste dans le
 * champ, n'est jamais écrite au store, et son refus ne s'affiche qu'une fois que plus rien au
 * catalogue ne commence ainsi, ou à la sortie du champ / ENTRÉE (`settle`).
 *
 * Le brouillon survit à l'écho de sa propre écriture (« Discret » écrit `Discrète` sans que le
 * champ saute sous les doigts) ; un changement venu d'ailleurs (undo, autre vue) le remplace.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CatalogResolution } from '../utils/mechanicsCatalog'

/**
 * `check` : le catalogue tranche ; `free` : catalogue injoignable ou vide, la saisie s'écrit telle
 * quelle (comportement d'avant) ; `wait` : catalogue en chargement, rien ne s'écrit encore.
 */
export type CatalogFieldMode = 'check' | 'free' | 'wait'

export interface UseCatalogFieldOptions {
  /** Valeur au store. */
  stored: string
  mode: CatalogFieldMode
  resolve: (raw: string) => CatalogResolution
  onCommit: (value: string) => void
  /** Transformation de la frappe avant tout (flag : majuscules). */
  transform?: (raw: string) => string
}

export interface CatalogFieldState {
  /** Ce que le champ montre. */
  shown: string
  /** Saisie en cours que rien n'a écrite (inconnue) : le pied dit « NON ENREGISTRÉ ». */
  pending: boolean
  /** Refus à afficher, avec sa suggestion. */
  refused: Extract<CatalogResolution, { known: false }> | null
  /** Valeur du store hors catalogue (sans brouillon) : signalée, jamais réécrite. */
  storedUnknown: Extract<CatalogResolution, { known: false }> | null
  change: (raw: string) => void
  /** Sortie du champ ou ENTRÉE : le refus s'affiche, une saisie connue rend la forme du catalogue. */
  settle: () => void
  /** « annuler » : le champ rend la valeur du store. */
  cancel: () => void
  /** Suggestion cliquée : écrite, brouillon fermé. */
  accept: (value: string) => void
}

export function useCatalogField({ stored, mode, resolve, onCommit, transform }: UseCatalogFieldOptions): CatalogFieldState {
  const [draft, setDraft] = useState<string | null>(null)
  const [settled, setSettled] = useState(false)
  const ownWrite = useRef<string | null>(null)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit

  useEffect(() => {
    if (ownWrite.current !== null && ownWrite.current === stored) {
      ownWrite.current = null
      return
    }
    ownWrite.current = null
    setDraft(null)
    setSettled(false)
  }, [stored])

  const write = (value: string) => {
    if (value === stored) return
    ownWrite.current = value
    commitRef.current(value)
  }

  /** Ce qu'une saisie écrirait : la valeur à écrire, ou `null` (refusée ou en attente). */
  const target = (raw: string): string | null => {
    const value = raw.trim()
    if (!value) return ''
    if (mode === 'free') return value
    if (mode === 'wait') return null
    const resolution = resolve(value)
    return resolution.known ? resolution.value : null
  }

  // Catalogue arrivé pendant la frappe : la saisie connue s'écrit sans attendre la touche suivante.
  const modeRef = useRef(mode)
  useEffect(() => {
    const previous = modeRef.current
    modeRef.current = mode
    if (previous !== 'wait' || mode === 'wait' || draft === null) return
    const value = target(draft)
    if (value !== null) write(value)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le passage de `wait` à un autre mode compte
  }, [mode])

  // Retaper la valeur déjà au store n'est pas une nouvelle saisie : elle reste « présente ».
  const fresh = draft !== null && draft.trim() !== '' && draft.trim() !== stored.trim()
  const resolution = mode === 'check' && fresh ? resolve(draft.trim()) : null
  const unknownDraft = resolution !== null && !resolution.known ? resolution : null
  const pending = unknownDraft !== null || (mode === 'wait' && fresh)
  const refused = unknownDraft && (settled || !unknownDraft.prefix) ? unknownDraft : null
  const storedResolution = mode === 'check' && !fresh && stored.trim() ? resolve(stored.trim()) : null
  const storedUnknown = storedResolution !== null && !storedResolution.known ? storedResolution : null

  return {
    shown: draft ?? stored,
    pending,
    refused,
    storedUnknown,
    change: (raw) => {
      const next = transform ? transform(raw) : raw
      setDraft(next)
      setSettled(false)
      const value = target(next)
      if (value !== null) write(value)
    },
    settle: () => {
      if (draft === null) return
      if (unknownDraft || (mode === 'wait' && fresh)) {
        setSettled(true)
        return
      }
      setDraft(null)
      setSettled(false)
    },
    cancel: () => {
      setDraft(null)
      setSettled(false)
    },
    accept: (value) => {
      setDraft(null)
      setSettled(false)
      write(value)
    },
  }
}

/**
 * Un drapeau par champ (saisie en attente, saisie refusée) réuni en un seul booléen pour l'hôte,
 * signalé seulement quand il change.
 */
export function useFieldFlags(onChange?: (any: boolean) => void): (key: string, on: boolean) => void {
  const keys = useRef(new Set<string>())
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  return useCallback((key: string, on: boolean) => {
    const before = keys.current.size > 0
    if (on) keys.current.add(key)
    else keys.current.delete(key)
    const after = keys.current.size > 0
    if (before !== after) changeRef.current?.(after)
  }, [])
}
