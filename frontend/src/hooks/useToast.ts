import { useCallback, useEffect } from 'react'
import {
  toastDurationMs,
  toastManager,
  type Toast,
  type ToastAction,
  type ToastOptions,
  type ToastType,
  type UseToastFn,
} from '../store/toastStore'

export function useToast() {
  return useCallback<UseToastFn>(
    (
      message: string,
      type: ToastType = 'info',
      duration?: number,
      actions?: ToastAction[],
      options?: ToastOptions
    ) => {
      return options
        ? toastManager.show(message, type, duration, actions, options)
        : toastManager.show(message, type, duration, actions)
    },
    []
  )
}

/** Retire le toast à la fin de sa durée. */
export function useToastExpiry(toast: Toast, onRemove: (id: string) => void): void {
  useEffect(() => {
    const duration = toastDurationMs(toast)
    const timer = setTimeout(() => {
      onRemove(toast.id)
    }, duration)

    return () => clearTimeout(timer)
  }, [toast, onRemove])
}
