/**
 * Gestion du chargement, de l'autosave et des events liés au cycle de vie d'un dialogue.
 * Extrait de GraphEditor pour isoler la logique de persistance du rendu.
 */
import { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { shallow } from 'zustand/shallow'
import { useGraphStore, type GraphState } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import * as unityDialoguesAPI from '../api/unityDialogues'
import { getErrorMessage } from '../types/errors'
import { API_TIMEOUTS } from '../constants'
import type { SaveGraphResponse } from '../types/graph'
import type { UseToastFn } from '../store/toastStore'
import { toastManager } from '../store/toastStore'
import { dialogueDocumentId, normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'
import { isQuietMerge, mergeNotice, sceneMergeNotice } from '../utils/mergeNotice'
import type { MergeReport } from '../utils/sceneMerge'
import { consumePendingValidationFocus } from '../utils/pendingValidationFocus'
import { isNetworkSaveError } from '../utils/graphSaveStatus'
import { saveGraphBeforeLeaving, saveGraphOnUnmount } from '../store/utils/saveGraphBeforeLeaving'
import { noteGraphEditorMounted, noteGraphEditorUnmounted, openDialogueId } from '../store/utils/dialogueOrigin'
import { DELETED_DIALOGUE_MESSAGE, isDeletedDocumentError } from '../utils/documentSaveErrors'
import { useJournalAvailability } from '../utils/graphJournal'

interface RouteTarget {
  normalizedDialogueId: string
  decodedDialogueId: string
}

/** Délai avant de relancer une sauvegarde après une erreur passagère (réseau, 5xx, 409). */
const AUTOSAVE_TRANSIENT_RETRY_MS = 3000

export const JOURNAL_UNAVAILABLE_WARNING =
  "Ce navigateur ne garde pas de copie locale de vos modifications : hors ligne, elles restent dans cet onglet tant qu'il est ouvert."

/** Une fois par session : le journal coupé ne se rallume pas avant le rechargement. */
let journalUnavailableWarned = false

/** Tests : le prochain passage du journal à indisponible avertit de nouveau. */
export function resetJournalUnavailableWarningForTests(): void {
  journalUnavailableWarned = false
}

/** Pause de saisie avant de relire la bibliothèque après un renommage. */
const TITLE_LIST_REFRESH_MS = 1000

const MISSING_CHOICE_ID_INFO =
  'Choix sans identifiant stable — ouvert quand même. La prochaine sauvegarde les écrira.'

/** Écrire à deux réunit les versions à chaque pause de frappe : sans rien à relire, une annonce suffit. */
const QUIET_MERGE_NOTICE_MS = 60_000

type ApiErrorShape = {
  response?: { status?: number; data?: { error?: { code?: string } } }
}

function isNotFoundError(error: unknown): boolean {
  return (error as ApiErrorShape)?.response?.status === 404
}

function isMissingChoiceIdError(error: unknown): boolean {
  const response = (error as ApiErrorShape)?.response
  const status = response?.status
  return (
    (status === 422 || status === 400) &&
    response?.data?.error?.code === 'missing_choice_id'
  )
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

function shouldFallbackToUnityRaw(error: unknown): boolean {
  return isNotFoundError(error) || isMissingChoiceIdError(error)
}

/** Ce qui arme ou retient l'autosave ; un `set()` qui n'y touche pas ne repousse pas l'envoi. */
function autosaveInputs(s: GraphState) {
  return {
    documentId: s.documentId,
    filename: s.dialogueMetadata.filename,
    nodeCount: s.nodes.length,
    clientSeq: s.clientSeq,
    hasUnsavedChanges: s.hasUnsavedChanges,
    sceneDirty: s.sceneDirty,
    titleDirty: s.titleDirty,
    flagsDirty: s.flagsDirty,
    isDeletingDocument: s.isDeletingDocument,
    isLoading: s.isLoading,
    isSaving: s.isSaving,
    isGenerating: s.isGenerating,
  }
}

/** Lecture du fichier brut : le graphe quitté reste « en chargement », aucune arrivée ne s'y pose. */
async function readRawDialogue(filename: string) {
  const loadSeq = useGraphStore.getState().activeLoadSeq
  useGraphStore.setState({ isLoading: true })
  try {
    return await unityDialoguesAPI.getUnityDialogue(filename)
  } catch (error) {
    if (useGraphStore.getState().activeLoadSeq === loadSeq) useGraphStore.setState({ isLoading: false })
    throw error
  }
}

async function tryLoadCanonicalDocuments(docIdsToTry: string[]): Promise<{ loaded: boolean; missingChoiceId: boolean }> {
  let missingChoiceId = false
  for (const documentId of docIdsToTry) {
    try {
      await useGraphStore.getState().loadDialogueByDocumentId(documentId)
      return { loaded: true, missingChoiceId: false }
    } catch (error) {
      if (isMissingChoiceIdError(error)) {
        missingChoiceId = true
        continue
      }
      if (!shouldFallbackToUnityRaw(error)) throw error
    }
  }
  return { loaded: false, missingChoiceId }
}

function announceMerge(
  merge: MergeReport,
  { filename, title }: SaveGraphResponse,
  toast: UseToastFn,
  quietAnnouncedAt: { current: number },
): void {
  if (isQuietMerge(merge)) {
    if (Date.now() - quietAnnouncedAt.current < QUIET_MERGE_NOTICE_MS) return
    quietAnnouncedAt.current = Date.now()
  }
  // Enregistrement résolu une fois la scène quittée : elle se nomme, dans un toast ordinaire.
  if (toastManager.hasSceneRegion() && openDialogueId(useGraphStore.getState()) === filename) {
    toast(sceneMergeNotice(merge), 'info', undefined, undefined, { placement: 'scene', mono: true })
  } else {
    toast(mergeNotice(merge, title ?? dialogueDocumentId(filename)), 'info')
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

export function useDialogueLoader(
  toast: UseToastFn,
  routeTarget: RouteTarget | null,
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
  const quietMergeAnnouncedAtRef = useRef(-Infinity)
  const lastNetworkErrorRef = useRef<{ message: string; timestamp: number } | null>(null)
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
    (response: SaveGraphResponse | undefined) => {
      if (response?.merge) announceMerge(response.merge, response, toast, quietMergeAnnouncedAtRef)
      if (response?.titleChanged) {
        if (titleRefreshTimerRef.current !== null) window.clearTimeout(titleRefreshTimerRef.current)
        titleRefreshTimerRef.current = window.setTimeout(() => {
          eventsRef.current.onDialogueListChanged?.()
        }, TITLE_LIST_REFRESH_MS)
      }
    },
    [toast],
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
      toast(`Impossible de sauvegarder avant changement: ${getErrorMessage(err)}`, 'error')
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
          isDeletedDocumentError(err) ? DELETED_DIALOGUE_MESSAGE : `Sauvegarde automatique échouée: ${getErrorMessage(err)}`,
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

  useEffect(() => {
    if (!routeTarget) return
    if (
      activeDialogueFilenameRef.current?.replace(/\.json$/i, '') ===
      routeTarget.normalizedDialogueId
    ) {
      return
    }

    const finalizeLoad = async (loadSeq: number) => {
      try {
        await useGraphStore.getState().validateGraph()
      } catch (err) {
        console.error('Erreur lors de la validation automatique au chargement:', err)
      }
      if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
        setIsLoadingDialogue(false)
        return
      }
      const focusNodeId = consumePendingValidationFocus()
      if (focusNodeId) {
        useGraphStore.getState().jumpToNode(focusNodeId)
      }
      setIsLoadingDialogue(false)
      const state = useGraphStore.getState()
      if (state.nodes.length > 0 && !state.selectedNodeId) {
        state.setSelectedNode(state.nodes[0].id)
      }
    }

    const loadFromRoute = async () => {
      setIsLoadingDialogue(true)
      if (!(await saveBeforeLeaving())) {
        setIsLoadingDialogue(false)
        const graph = useGraphStore.getState()
        const displayed = graph.dialogueMetadata?.filename || graph.documentId
        if (displayed) useGraphViewStore.getState().requestRouteDialogueRevert(displayed)
        return
      }
      const loadSeq = useGraphStore.getState().incrementLoadSeq()

      try {
        const docIdsToTry = /\.json$/i.test(routeTarget.decodedDialogueId)
          ? [routeTarget.normalizedDialogueId, routeTarget.decodedDialogueId]
          : [routeTarget.normalizedDialogueId, `${routeTarget.normalizedDialogueId}.json`]
        const { loaded, missingChoiceId } = await tryLoadCanonicalDocuments(docIdsToTry)

        if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
          setIsLoadingDialogue(false)
          return
        }

        if (!loaded) {
          const filename = /\.json$/i.test(routeTarget.decodedDialogueId)
            ? routeTarget.decodedDialogueId
            : `${routeTarget.normalizedDialogueId}.json`
          const response = await readRawDialogue(filename)

          if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
            setIsLoadingDialogue(false)
            return
          }

          const stem = filename.replace(/\.json$/i, '') || filename
          await useGraphStore.getState().loadDialogueFromRawJson(response.json_content, stem)
        }

        if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
          setIsLoadingDialogue(false)
          return
        }
        useTemplateSessionStore.getState().clearTemplateSession()
        if (missingChoiceId && !loaded) {
          toast(MISSING_CHOICE_ID_INFO, 'info')
        }
        await finalizeLoad(loadSeq)
      } catch (err) {
        if (useGraphStore.getState().activeLoadSeq !== loadSeq) {
          setIsLoadingDialogue(false)
          return
        }
        setIsLoadingDialogue(false)
        toast(getErrorMessage(err), 'error')
      }
    }

    void loadFromRoute()
  }, [routeTarget, saveBeforeLeaving, toast])

  // Micro-batch de 50 ms (ADR-006), très fréquent pour ne pas perdre d’éditions au changement
  // d’onglet. Abonné au store hors du rendu : `clientSeq` change à chaque frappe.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    const handleSaveError = (err: unknown) => {
      if (isDeletedDocumentError(err)) {
        toast(DELETED_DIALOGUE_MESSAGE, 'error')
        return
      }
      // Hors ligne, l'indicateur dit déjà « MODIFICATIONS GARDÉES » : un toast d'erreur le contredirait.
      if (isNetworkSaveError(err)) return
      const errorMessage = getErrorMessage(err)
      const isNetworkError =
        errorMessage.includes('connexion au serveur') ||
        errorMessage.includes('connecter au serveur')
      const now = Date.now()
      const shouldShowToast =
        !isNetworkError ||
        !lastNetworkErrorRef.current ||
        lastNetworkErrorRef.current.message !== errorMessage ||
        now - lastNetworkErrorRef.current.timestamp > 10000
      if (!shouldShowToast) return
      toast(
        isNetworkError
          ? 'Sauvegarde automatique suspendue (serveur inaccessible)'
          : `Sauvegarde automatique échouée: ${errorMessage}`,
        'error',
        isNetworkError ? 5000 : undefined,
      )
      if (isNetworkError) {
        lastNetworkErrorRef.current = { message: errorMessage, timestamp: now }
      }
    }

    const send = (storeFilename: string) => {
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
        // Un graphe vide ne s'écrit pas, sauf si la fiche, le titre ou les flags ont changé.
        (s.nodes.length === 0 && !s.sceneDirty && !s.titleDirty && !s.flagsDirty) ||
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
      timer = blockedForMs > 0 ? setTimeout(arm, blockedForMs) : setTimeout(() => send(storeFilename), 50)
    }

    rearmAutosaveRef.current = arm
    arm()
    const unsubscribe = useGraphStore.subscribe((state, previous) => {
      if (!shallow(autosaveInputs(state), autosaveInputs(previous))) arm()
    })
    return () => {
      unsubscribe()
      clearTimeout(timer)
      rearmAutosaveRef.current = null
    }
  }, [isLoadingDialogue, notifySaveOutcome, toast])

  const handleSave = useCallback(async () => {
    if (!activeDialogueFilename) {
      toast('Aucun dialogue sélectionné', 'warning')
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
      toast('Chargement du dialogue en cours — réessayez dans un instant', 'warning')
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
      toast('Sauvegarde déjà en cours — réessayez dans un instant', 'warning')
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
        toast(`Dialogue sauvegardé: ${saveResponse.filename} - Graphe valide`, 'success', 3000)
      } else if (errors.length > 0) {
        toast(
          `Dialogue sauvegardé: ${saveResponse.filename} - ${errors.length} erreur(s) et ${warnings.length} avertissement(s)`,
          'warning',
          4000
        )
      } else {
        toast(
          `Dialogue sauvegardé: ${saveResponse.filename} - ${warnings.length} avertissement(s)`,
          'warning',
          4000
        )
      }
      eventsRef.current.onDialogueListChanged?.()
    } catch (err) {
      const fieldErrorCount = useGraphStore.getState().documentFieldErrors.length
      if (fieldErrorCount === 0) {
        toast(`Erreur lors de la sauvegarde: ${getErrorMessage(err)}`, 'error')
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
