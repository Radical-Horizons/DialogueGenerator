/**
 * État du panneau « Vérifier l'export Unity » (FR48, FR51), le même dans l'éditeur et à l'Accueil.
 * Un verdict (conforme, ou ses erreurs) et une panne sont deux états : une panne ne compte aucune erreur.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SchemaValidationIssue, ValidateSchemaResponse } from '../types/graph'
import { exportFailureMessage, issuesOfScene, schemaIssues } from '../utils/graphApiErrors'

export interface SchemaPanelFailure {
  message: string
  onRetry: () => void
}

export interface SchemaValidationPanelState {
  isOpen: boolean
  isLoading: boolean
  isValid: boolean
  issues: SchemaValidationIssue[]
  warnings: SchemaValidationIssue[]
  /** Pas de verdict : la vérification ou l'export n'a pas abouti. */
  failure: SchemaPanelFailure | null
}

export interface SchemaValidationPanelControls extends SchemaValidationPanelState {
  /** Ouvre le panneau en attente d'un verdict. */
  open: () => void
  /** @param documentId - Scène du verdict, quand le panneau sert à plusieurs (Accueil). */
  show: (validation: ValidateSchemaResponse, documentId?: string) => void
  /** Export refusé par le serveur : ses erreurs tiennent lieu de verdict. */
  showIssues: (issues: SchemaValidationIssue[]) => void
  showFailure: (failure: SchemaPanelFailure) => void
  /** Ouvre le panneau, puis y met le verdict rendu par `validate`. */
  run: (validate: () => Promise<ValidateSchemaResponse>, documentId?: string) => Promise<void>
  close: () => void
}

const CLOSED: SchemaValidationPanelState = {
  isOpen: false,
  isLoading: false,
  isValid: false,
  issues: [],
  warnings: [],
  failure: null,
}

/** @param scope - Scène ouverte, dans l'éditeur : en changer ferme le panneau, et un verdict parti d'une autre est perdu. */
export function useSchemaValidationPanel(scope: string | null = null): SchemaValidationPanelControls {
  const [state, setState] = useState<SchemaValidationPanelState>(CLOSED)
  const scopeRef = useRef(scope)
  const askedFor = useRef(scope)
  useEffect(() => {
    if (scopeRef.current === scope) return
    scopeRef.current = scope
    setState(CLOSED)
  }, [scope])
  const isLate = () => askedFor.current !== scopeRef.current

  const close = useCallback(() => setState(CLOSED), [])
  const open = useCallback(() => {
    askedFor.current = scopeRef.current
    setState({ ...CLOSED, isOpen: true, isLoading: true })
  }, [])

  const show = useCallback((validation: ValidateSchemaResponse, documentId?: string) => {
    if (isLate()) return
    setState((previous) => ({
      ...CLOSED,
      // Fermé pendant l'attente : seul un refus rouvre le panneau.
      isOpen: previous.isOpen || !validation.is_valid,
      isValid: validation.is_valid,
      issues: schemaIssues(validation, documentId),
      warnings: issuesOfScene(validation.warnings ?? [], documentId),
    }))
  }, [])

  const showIssues = useCallback((issues: SchemaValidationIssue[]) => {
    setState({ ...CLOSED, isOpen: true, issues })
  }, [])

  const showFailure = useCallback((failure: SchemaPanelFailure) => {
    if (isLate()) return
    setState({ ...CLOSED, isOpen: true, failure })
  }, [])

  const run = useCallback(
    async (validate: () => Promise<ValidateSchemaResponse>, documentId?: string) => {
      const attempt = async () => {
        open()
        try {
          show(await validate(), documentId)
        } catch (err) {
          showFailure({ message: exportFailureMessage('Vérification impossible', err), onRetry: () => void attempt() })
        }
      }
      await attempt()
    },
    [open, show, showFailure],
  )

  return useMemo(
    () => ({ ...state, open, show, showIssues, showFailure, run, close }),
    [state, open, show, showIssues, showFailure, run, close],
  )
}
