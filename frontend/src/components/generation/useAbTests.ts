/** Essais A/B : l'historique, l'essai ouvert et son parent, lancer, relancer, noter. Un essai en cours est relu chaque seconde. */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getAbTestApi,
  listAbTestsApi,
  patchAbTestFeedbackApi,
  rerunAbTestApi,
  startAbTestApi,
} from '../../api/templates'
import { MAX_TRANSIENT_POLL_FAILURES, isTransientPollError } from '../../store/batchJobPolling'
import { failureMessage, getErrorMessage } from '../../types/errors'
import type { ABTestCreateRequest, ABTestHistoryItem, ABTestResult } from '../../types/template'
import { isAbTestActive } from '../../utils/abTestCharts'
import { useToast } from '../shared'

/** Réglage d'un essai, tel qu'il part au serveur. */
export type ABTestSettings = Required<ABTestCreateRequest>

export type AbTests = ReturnType<typeof useAbTests>

export function useAbTests(isOpen: boolean) {
  const toast = useToast()
  const [history, setHistory] = useState<ABTestHistoryItem[]>([])
  const [result, setResult] = useState<ABTestResult | null>(null)
  const [parentResult, setParentResult] = useState<ABTestResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const loadSeq = useRef(0)

  const stopPoll = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  const loadHistory = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const next = await listAbTestsApi()
      if (seq !== loadSeq.current) {
        return
      }
      setHistory(next)
      setHistoryError(null)
    } catch (caught) {
      if (seq !== loadSeq.current) {
        return
      }
      setHistoryError(failureMessage('Historique A/B illisible', caught))
    }
  }, [])

  const loadTest = useCallback(async (testId: string) => {
    const next = await getAbTestApi(testId)
    setResult(next)
    if (next.parentTestId) {
      try {
        setParentResult(await getAbTestApi(next.parentTestId))
      } catch {
        setParentResult(null)
      }
    } else {
      setParentResult(null)
    }
    return next
  }, [])

  useEffect(() => {
    if (!isOpen) {
      stopPoll()
      return
    }
    setError(null)
    void loadHistory()
    return stopPoll
  }, [isOpen, loadHistory])

  const startPolling = (testId: string) => {
    stopPoll()
    let failures = 0
    pollRef.current = setInterval(() => {
      void (async () => {
        try {
          const next = await loadTest(testId)
          failures = 0
          if (!isAbTestActive(next.status)) {
            stopPoll()
            await loadHistory()
          }
        } catch (caught) {
          failures += 1
          // Serveur qui redémarre : l'essai se relira « interrompu » dès son retour.
          if (isTransientPollError(caught) && failures <= MAX_TRANSIENT_POLL_FAILURES) return
          stopPoll()
          setError(failureMessage("Suivi de l'essai interrompu", caught))
        }
      })()
    }, 1000)
  }

  const launch = async (request: ABTestSettings) => {
    setBusy(true)
    setError(null)
    try {
      const created = await startAbTestApi(request)
      await loadTest(created.testId)
      startPolling(created.testId)
    } catch (caught) {
      setError(getErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  const rate = async (generationId: string, thumb: 'up' | 'down' | 'none') => {
    if (!result) {
      return
    }
    try {
      const updated = await patchAbTestFeedbackApi(result.testId, { generationId, thumb })
      setResult(updated)
    } catch (caught) {
      toast(failureMessage('Avis non enregistré', caught), 'error')
    }
  }

  const rerun = async () => {
    if (!result) {
      return
    }
    setBusy(true)
    try {
      const created = await rerunAbTestApi(result.testId)
      await loadTest(created.testId)
      startPolling(created.testId)
    } catch (caught) {
      toast(failureMessage('Essai non relancé', caught), 'error')
    } finally {
      setBusy(false)
    }
  }

  /** Ouvre un essai de l'historique, et le suit s'il tourne encore. */
  const open = async (testId: string) => {
    try {
      const next = await loadTest(testId)
      if (isAbTestActive(next.status)) startPolling(testId)
    } catch (caught) {
      toast(failureMessage('Essai non ouvert', caught), 'error')
    }
  }

  return { history, historyError, loadHistory, result, parentResult, busy, error, launch, rerun, rate, open }
}
