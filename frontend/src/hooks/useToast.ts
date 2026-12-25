import { useCallback } from 'react'
import { toastManager, type ToastAction, type ToastOptions, type ToastType, type UseToastFn } from '../store/toastStore'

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

