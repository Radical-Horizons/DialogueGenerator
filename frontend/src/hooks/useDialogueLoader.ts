/**
 * Gestion du chargement, de l'autosave et des events liés au cycle de vie d'un dialogue.
 * Extrait de GraphEditor pour isoler la logique de persistance du rendu.
 */
import { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { shallow } from 'zustand/shallow'
import { useAuthStore } from '../store/authStore'
import { useGraphStore, type GraphState } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { failureMessage } from '../types/errors'
import { API_TIMEOUTS } from '../constants'
import type { SaveOutcome } from '../types/graph'
import type { UseToastFn } from '../store/toastStore'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { openingCardId } from '../utils/lastReply'
import { consumePendingValidationFocus } from '../utils/pendingValidationFocus'
import { isNetworkSaveError } from '../utils/graphSaveStatus'
import { saveGraphBeforeLeaving, saveGraphOnUnmount } from '../store/utils/saveGraphBeforeLeaving'
import { noteGraphEditorMounted, noteGraphEditorUnmounted } from '../store/utils/dialogueOrigin'
import { DELETED_DIALOGUE_MESSAGE, isDeletedDocumentError } from '../utils/documentSaveErrors'
import { useJournalAvailability } from '../utils/graphJournal'

/** Délai avant de relancer une sauvegarde après une erreur passagère (réseau, 5xx, 409). */
const AUTOSAVE_TRANSIENT_RETRY_MS = 3000

/** Un geste (supprimer, relier, texte généré) part presque aussitôt ; ses écritures groupées partent ensemble. */
const AUTOSAVE_GESTURE_MS = 50
/** Frappe : une pause, ou ce maximum si elle ne s'arrête pas. Le journal local couvre l'intervalle. */
export const AUTOSAVE_TYPING_PAUSE_MS = 700
export const AUTOSAVE_TYPING_MAX_MS = 3000

/** Frappe : écrite au store pendant l'événement `input` du champ. Tout autre changement est un geste. */
const isTyping = () => window.event?.type === 'input'

export const JOURNAL_UNAVAILABLE_WARNING =
  "Ce navigateur ne garde pas de copie locale de vos modifications : hors ligne, elles restent dans cet onglet tant qu'il est ouvert."

/** Une fois par session : le journal coupé ne se rallume pas avant le rechargement. */
let journalUnavailableWarned = false

/** Tests : le prochain passage du journal à indisponible avertit de nouveau. */
export function resetJournalUnavailableWarningForTests(): void {
  journalUnavailableWarned = false
}

const SCENE_NOT_SAVED = 'Scène non enregistrée'

/** Pause de saisie avant de relire la bibliothèque après un renommage. */
const TITLE_LIST_REFRESH_MS = 1000

type ApiErrorShape = {
  response?: { status?: number }
}

/**
 * Réseau, 5xx, 409, 408, 429 : relancer après un délai a un sens. Un 4xx de validation ou de
 * droits, ou une erreur locale, se reproduira à l'identique : on attend la prochaine modification.
 */
function isTransientSaveError(error: unknown): boolean {
  const status = (error as ApiErrorShape)?.response?.status
  if (typeof status === 'number') {
    return status >= 500 || status === 409 || status === 408 || status === 429
  }
  return error instanceof TypeError || isNetworkSaveError(error)
}

/** Ce qui arme ou retient l'autosave ; un `set()` qui n'y touche pas ne repousse pas l'envoi. */
function autosaveInputs(s: GraphState) {
  return {
    documentId: s.documentId,
    filename: s.dialogueMetadata.filename,
    clientSeq: s.clientSeq,
    hasUnsavedChanges: s.hasUnsavedChanges,
    isDeletingDocument: s.isDeletingDocument,
    isLoading: s.isLoading,
    isSaving: s.isSaving,
    isGenerating: s.isGenerating,
  }
}

export interface UseDialogueLoaderReturn {
  isLoadingDialogue: boolean
  activeDialogueFilename: string | null
  hasActiveDialogue: boolean
}

export interface DialogueLoaderEvents {
  /** Le dialogue affiché vient d'être supprimé (l'adresse ne doit plus le désigner). */
  onActiveDialogueDeleted?: () => void
  /** La liste des scènes est à relire : suppression, renommage, enregistrement demandé. */
  onDialogueListChanged?: () => void
}

const counted = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`

export function useDialogueLoader(
  toast: UseToastFn,
  routeDialogueId: string | null,
  events: DialogueLoaderEvents = {},
): UseDialogueLoaderReturn {
  const [isLoadingDialogue, setIsLoadingDialogue] = useState(false)
  /** Valeur courante pour handleSave (évite no-op si le state React n’est pas encore rafraîchi). */
  const isLoadingDialogueRef = useRef(isLoadingDialogue)
  isLoadingDialogueRef.current = isLoadingDialogue

  const activeDialogueFilenameRef = useRef<string | null>(null)
  const eventsRef = useRef(events)
  eventsRef.current = events
  const titleRefreshTimerRef = useRef<number | null>(null)

  const saveRetryBlockedUntilRef = useRef<number>(0)
  /** Échec non passager : pas de relance avant une nouvelle modification de ce dialogue. */
  const failedSaveRef = useRef<{ documentId: string; clientSeq: number } | null>(null)
  /** Réévalue l'autosave du montage courant ; nul une fois démonté, plus rien ne s'arme alors. */
  const rearmAutosaveRef = useRef<(() => void) | null>(null)

  // `||` et non `??` : un nom de fichier vide passe à l'id du document.
  const activeDialogueFilename = useGraphStore(
    (s) => s.dialogueMetadata.filename?.trim() || s.documentId?.trim() || null,
  )
  const hasNodes = useGraphStore((s) => s.nodes.length > 0)
  const hasActiveDialogue = !!activeDialogueFilename || hasNodes

  const notifySaveOutcome = useCallback(
    (response: SaveOutcome | undefined) => {
      if (response?.titleChanged) {
        if (titleRefreshTimerRef.current !== null) window.clearTimeout(titleRefreshTimerRef.current)
        titleRefreshTimerRef.current = window.setTimeout(() => {
          eventsRef.current.onDialogueListChanged?.()
        }, TITLE_LIST_REFRESH_MS)
      }
    },
    [],
  )
  useEffect(
    () => () => {
      if (titleRefreshTimerRef.current !== null) window.clearTimeout(titleRefreshTimerRef.current)
    },
    [],
  )

  const journalAvailable = useJournalAvailability((s) => s.available)
  useEffect(() => {
    if (journalAvailable || journalUnavailableWarned) return
    journalUnavailableWarned = true
    toast(JOURNAL_UNAVAILABLE_WARNING, 'warning', 8000)
  }, [journalAvailable, toast])

  /** Enregistre le dialogue ouvert avant d'en charger un autre ; `false` si l'enregistrement a échoué. */
  const saveBeforeLeaving = useCallback(async (): Promise<boolean> => {
    try {
      await saveGraphBeforeLeaving(notifySaveOutcome)
      return true
    } catch (err) {
      console.error('Erreur sauvegarde avant chargement:', err)
      toast(failureMessage("Scène non enregistrée, l'autre n'a pas été ouverte", err), 'error')
      return false
    }
  }, [notifySaveOutcome, toast])

  const notifySaveOutcomeRef = useRef(notifySaveOutcome)
  notifySaveOutcomeRef.current = notifySaveOutcome
  const toastRef = useRef(toast)
  toastRef.current = toast
  // Quitter la scène (palette, liens, retour arrière) démonte le graphe et son minuteur d'autosave :
  // c'est le seul point par lequel passent toutes les sorties. Ce qui reste part ici, après le PUT
  // en vol s'il y en a un ; un échec est dit par l'indicateur, la navigation est déjà faite.
  useLayoutEffect(() => {
    noteGraphEditorMounted()
    return () => noteGraphEditorUnmounted(useGraphStore.getState())
  }, [])
  useEffect(
    () => () => {
      void saveGraphOnUnmount((response) => notifySaveOutcomeRef.current(response)).catch((err) => {
        console.warn('Enregistrement en quittant la scène incomplet :', err)
        // L'indicateur de la scène est démonté : seul un toast peut encore le dire.
        toastRef.current(
          isDeletedDocumentError(err) ? DELETED_DIALOGUE_MESSAGE : failureMessage(SCENE_NOT_SAVED, err),
          'error',
        )
      })
    },
    [],
  )

  useEffect(() => {
    activeDialogueFilenameRef.current = activeDialogueFilename
  }, [activeDialogueFilename])

  const dialogueDeleted = useGraphViewStore((s) => s.dialogueDeleted)
  useEffect(() => {
    if (!dialogueDeleted) return
    useGraphViewStore.getState().clearDialogueDeleted()
    eventsRef.current.onDialogueListChanged?.()
    const state = useGraphStore.getState()
    const loaded = state.dialogueMetadata?.filename ?? state.documentId ?? null
    if (loaded && normalizeDialogueFilenameKey(loaded) === normalizeDialogueFilenameKey(dialogueDeleted)) {
      state.resetGraph()
      useTemplateSessionStore.getState().clearTemplateSession()
      eventsRef.current.onActiveDialogueDeleted?.()
    }
  }, [dialogueDeleted])

  useEffect(() => {
    // Ni sauvegarde manuelle ni avertissement (principe produit) : en quittant la page,
    // les PUT partent en `keepalive` pour survivre au déchargement, que le navigateur
    // annulerait sinon.
    const persistWithKeepalive = () => {
      const state = useGraphStore.getState()
      if (state.hasUnsavedChanges && !state.isLoading && !state.isGenerating) {
        void state
          .saveDialogue({ keepalive: true })
          .then((response) => notifySaveOutcomeRef.current(response))
          .catch((error) => {
            console.error('Sauvegarde automatique de cycle de vie:', error)
          })
      }
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') persistWithKeepalive()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', persistWithKeepalive)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', persistWithKeepalive)
    }
  }, [])

  // Invité : pas de relecture à la déconnexion, le compte retrouvera sa saisie s'il revient.
  const accountId = useAuthStore((s) => (s.user && s.user.role !== 'guest' ? s.user.id : null))
  useEffect(() => {
    if (!routeDialogueId) return
    const { loadedByUserId } = useGraphStore.getState()
    // Lue par un invité ou un autre compte : ses droits sont les siens, et sa saisie non enregistrée
    // aussi, que son journal local lui rendra.
    const isForeign = accountId !== null && loadedByUserId !== null && loadedByUserId !== accountId
    if (
      !isForeign &&
      activeDialogueFilenameRef.current?.replace(/\.json$/i, '') === routeDialogueId
    ) {
      return
    }

    const finalizeLoad = () => {
      // La scène est là : elle s'affiche et s'enregistre sans attendre la réponse de la validation.
      void useGraphStore
        .getState()
        .validateGraph()
        .catch((err) => console.error('Erreur lors de la validation automatique au chargement:', err))
      const focusNodeId = consumePendingValidationFocus()
      if (focusNodeId) {
        useGraphStore.getState().jumpToNode(focusNodeId)
      }
      setIsLoadingDialogue(false)
      const state = useGraphStore.getState()
      if (state.nodes.length > 0 && !state.selectedNodeId) {
        state.setSelectedNode(openingCardId(routeDialogueId, state.nodes) ?? state.nodes[0].id)
      }
    }

    const loadFromRoute = async () => {
      setIsLoadingDialogue(true)
      if (!isForeign && !(await saveBeforeLeaving())) {
        setIsLoadingDialogue(false)
        const graph = useGraphStore.getState()
        const displayed = graph.dialogueMetadata?.filename || graph.documentId
        if (displayed) useGraphViewStore.getState().requestRouteDialogueRevert(displayed)
        return
      }
      const loadSeq = useGraphStore.getState().incrementLoadSeq()

      try {
        await useGraphStore.getState().loadDialogueByDocumentId(routeDialogueId)

        if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
          setIsLoadingDialogue(false)
          return
        }
        useTemplateSessionStore.getState().clearTemplateSession()
        finalizeLoad()
      } catch (err) {
        if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
          setIsLoadingDialogue(false)
          return
        }
        setIsLoadingDialogue(false)
        toast(failureMessage('Scène non ouverte', err), 'error')
      }
    }

    void loadFromRoute()
  }, [routeDialogueId, accountId, saveBeforeLeaving, toast])

  // Autosave (ADR-006), abonné au store hors du rendu : `clientSeq` change à chaque frappe.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    /** Moment de l'envoi ; `null` : rien de daté (ouverture, relance), il part au délai d'un geste. */
    let dueAt: number | null = null
    /** Première frappe pas encore envoyée ; `null` si un geste attend déjà : elle partira avec lui. */
    let typingSince: number | null = null

    const schedule = () => {
      const now = Date.now()
      if (!isTyping()) {
        dueAt = now + AUTOSAVE_GESTURE_MS
        typingSince = null
      } else if (dueAt === null || typingSince !== null) {
        typingSince ??= now
        dueAt = Math.min(now + AUTOSAVE_TYPING_PAUSE_MS, typingSince + AUTOSAVE_TYPING_MAX_MS)
      }
    }
    const unschedule = () => {
      dueAt = null
      typingSince = null
    }

    // `silent` : `GraphSaveStatusAnnouncer` annonce déjà l'échec d'enregistrement.
    const handleSaveError = (err: unknown) => {
      if (isDeletedDocumentError(err)) {
        toast(DELETED_DIALOGUE_MESSAGE, 'error', undefined, undefined, { silent: true })
        return
      }
      // Hors ligne, l'indicateur dit déjà « MODIFICATIONS GARDÉES » : un toast d'erreur le contredirait.
      if (isNetworkSaveError(err)) return
      toast(failureMessage(SCENE_NOT_SAVED, err), 'error', undefined, undefined, { silent: true })
    }

    const send = (storeFilename: string) => {
      unschedule()
      const { clientSeq: attemptedSeq, saveDialogue } = useGraphStore.getState()
      saveDialogue().then((response) => {
        failedSaveRef.current = null
        notifySaveOutcome(response)
      }).catch((err) => {
        if (isTransientSaveError(err)) {
          failedSaveRef.current = null
          saveRetryBlockedUntilRef.current = Date.now() + AUTOSAVE_TRANSIENT_RETRY_MS
        } else {
          failedSaveRef.current = { documentId: storeFilename, clientSeq: attemptedSeq }
        }
        rearmAutosaveRef.current?.()
        handleSaveError(err)
      })
    }

    const arm = () => {
      clearTimeout(timer)
      const s = useGraphStore.getState()
      const storeFilename = s.dialogueMetadata.filename || s.documentId || null
      if (
        !storeFilename ||
        !s.hasUnsavedChanges ||
        s.isDeletingDocument ||
        s.isLoading ||
        s.isSaving ||
        isLoadingDialogue ||
        s.isGenerating
      ) {
        return
      }
      const failedSave = failedSaveRef.current
      if (failedSave && failedSave.documentId === storeFilename && failedSave.clientSeq === s.clientSeq) {
        return
      }
      const blockedForMs = saveRetryBlockedUntilRef.current - Date.now()
      if (blockedForMs > 0) timer = setTimeout(arm, blockedForMs)
      else timer = setTimeout(() => send(storeFilename), dueAt === null ? AUTOSAVE_GESTURE_MS : dueAt - Date.now())
    }

    // Quitter le champ, ou la fenêtre, finit la frappe : elle part avant le geste qui suit.
    const onFocusOut = () => {
      if (typingSince === null) return
      dueAt = Date.now()
      arm()
    }

    rearmAutosaveRef.current = arm
    arm()
    const unsubscribe = useGraphStore.subscribe((state, previous) => {
      if (!state.hasUnsavedChanges) unschedule()
      else if (state.clientSeq !== previous.clientSeq) schedule()
      if (!shallow(autosaveInputs(state), autosaveInputs(previous))) arm()
    })
    window.addEventListener('focusout', onFocusOut)
    return () => {
      window.removeEventListener('focusout', onFocusOut)
      unsubscribe()
      clearTimeout(timer)
      rearmAutosaveRef.current = null
    }
  }, [isLoadingDialogue, notifySaveOutcome, toast])

  const handleSave = useCallback(async () => {
    if (!activeDialogueFilename) {
      toast('Aucune scène ouverte', 'warning')
      return
    }
    // Attendre la fin du chargement (`requestSave` juste après l'ouverture d'un dialogue).
    const loadDeadline = Date.now() + 8000
    while (isLoadingDialogueRef.current && Date.now() < loadDeadline) {
      await new Promise<void>((r) => {
        window.setTimeout(r, 100)
      })
    }
    if (isLoadingDialogueRef.current) {
      toast('Chargement de la scène en cours : réessayer dans un instant', 'warning')
      return
    }

    // Laisser finir une sauvegarde API en cours (autosave ou `API_TIMEOUTS.DOCUMENT_IO`) avant celle-ci.
    const savingDeadline = Date.now() + API_TIMEOUTS.DOCUMENT_IO + 15_000
    while (useGraphStore.getState().isSaving && Date.now() < savingDeadline) {
      await new Promise<void>((r) => {
        window.setTimeout(r, 100)
      })
    }
    if (useGraphStore.getState().isSaving) {
      toast('Enregistrement déjà en cours : réessayer dans un instant', 'warning')
      return
    }

    try {
      setIsLoadingDialogue(true)
      const saveResponse = await useGraphStore.getState().saveDialogue()
      notifySaveOutcome(saveResponse)
      const state = useGraphStore.getState()
      const errors = state.validationErrors.filter((e) => e.severity === 'error')
      const warnings = state.validationErrors.filter((e) => e.severity === 'warning')
      if (errors.length === 0 && warnings.length === 0) {
        toast(`Scène enregistrée : ${saveResponse.filename} (aucun problème)`, 'success', 3000)
      } else if (errors.length > 0) {
        toast(
          `Scène enregistrée : ${saveResponse.filename} (${counted(errors.length, 'erreur')}, ${counted(warnings.length, 'avertissement')})`,
          'warning',
          4000
        )
      } else {
        toast(
          `Scène enregistrée : ${saveResponse.filename} (${counted(warnings.length, 'avertissement')})`,
          'warning',
          4000
        )
      }
      eventsRef.current.onDialogueListChanged?.()
    } catch (err) {
      const fieldErrorCount = useGraphStore.getState().documentFieldErrors.length
      if (fieldErrorCount === 0) {
        toast(failureMessage(SCENE_NOT_SAVED, err), 'error', undefined, undefined, { silent: true })
      }
    } finally {
      setIsLoadingDialogue(false)
    }
  }, [activeDialogueFilename, notifySaveOutcome, toast])

  const saveRequested = useGraphViewStore((s) => s.saveRequested)
  useEffect(() => {
    if (!saveRequested) return
    useGraphViewStore.getState().clearSaveRequest()
    void handleSave()
  }, [saveRequested, handleSave])

  return { isLoadingDialogue, activeDialogueFilename, hasActiveDialogue }
}
