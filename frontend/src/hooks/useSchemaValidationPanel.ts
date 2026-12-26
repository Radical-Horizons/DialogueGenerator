/**
 * État du panneau « Validation schéma Unity » (FR48, FR51), le même dans l'éditeur et à l'Accueil.
 */
import { useCallback, useMemo, useState } from 'react'
import type { SchemaValidationIssue, ValidateSchemaResponse } from '../types/graph'
import { getErrorMessage } from '../types/errors'

export interface SchemaValidationPanelState {
  isOpen: boolean
  isLoading: boolean
  isValid: boolean
  errors: string[]
  errorCount: number
  warnings: SchemaValidationIssue[]
  structuredErrors: SchemaValidationIssue[]
}

export interface SchemaValidationPanelControls extends SchemaValidationPanelState {
  /** Ouvre le panneau en attente d'un verdict. */
  open: () => void
  show: (validation: ValidateSchemaResponse) => void
  /** Refus du serveur ou panne : ces messages tiennent lieu de verdict. */
  showErrors: (errors: string[]) => void
  /** Ouvre le panneau, puis y met le verdict rendu par `validate`. */
  run: (validate: () => Promise<ValidateSchemaResponse>) => Promise<void>
  close: () => void
}

const CLOSED: SchemaValidationPanelState = {
  isOpen: false,
  isLoading: false,
  isValid: false,
  errors: [],
  errorCount: 0,
  warnings: [],
  structuredErrors: [],
}

export function useSchemaValidationPanel(): SchemaValidationPanelControls {
  const [state, setState] = useState<SchemaValidationPanelState>(CLOSED)

  const close = useCallback(() => setState(CLOSED), [])
  const open = useCallback(() => setState({ ...CLOSED, isOpen: true, isLoading: true }), [])

  const show = useCallback((validation: ValidateSchemaResponse) => {
    setState((previous) => ({
      // Fermé pendant l'attente : seul un refus rouvre le panneau.
      isOpen: previous.isOpen || !validation.is_valid,
      isLoading: false,
      isValid: validation.is_valid,
      errors: validation.errors,
      errorCount: validation.error_count,
      warnings: validation.warnings ?? [],
      structuredErrors: validation.structured_errors ?? [],
    }))
  }, [])

  const showErrors = useCallback((errors: string[]) => {
    setState({ ...CLOSED, isOpen: true, errors, errorCount: errors.length })
  }, [])

  const run = useCallback(
    async (validate: () => Promise<ValidateSchemaResponse>) => {
      open()
      try {
        show(await validate())
      } catch (err) {
        showErrors([getErrorMessage(err)])
      }
    },
    [open, show, showErrors],
  )

  return useMemo(
    () => ({ ...state, open, show, showErrors, run, close }),
    [state, open, show, showErrors, run, close],
  )
}
