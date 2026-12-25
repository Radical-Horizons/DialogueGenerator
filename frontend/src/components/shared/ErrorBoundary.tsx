/**
 * Error Boundary pour capturer les erreurs React et afficher un message d'erreur.
 */
import { Component, ErrorInfo, ReactNode } from 'react'
import { theme } from '../../theme'
import { ChunkLoadError } from '../../utils/chunkLoadError'
import { logger } from '../../utils/logging'

interface Props {
  children: ReactNode
  /** Écran de remplacement ; la fonction reçoit de quoi retenter l'affichage, et l'erreur. */
  fallback?: ReactNode | ((retry: () => void, error: Error | null) => ReactNode)
  onError?: (error: Error, errorInfo: ErrorInfo) => void
  /** Change avec l'adresse : quitter un écran qui n'a pas pu être téléchargé retente l'affichage. */
  resetKey?: string
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = {
      hasError: false,
      error: null,
    }
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logger.error("Erreur d'affichage", error, {
      context: { componentStack: errorInfo.componentStack, url: window.location.href },
    })
    this.props.onError?.(error, errorInfo)
  }

  componentDidUpdate(previousProps: Props, previousState: State): void {
    // L'erreur arrive dans le même rendu que la nouvelle adresse : seule une adresse changée APRÈS
    // l'erreur retente, sinon l'écran se relancerait sans fin.
    if (
      previousState.hasError &&
      this.state.hasError &&
      this.state.error instanceof ChunkLoadError &&
      previousProps.resetKey !== this.props.resetKey
    ) {
      this.retry()
    }
  }

  private readonly retry = (): void => this.setState({ hasError: false, error: null })

  render(): ReactNode {
    if (this.state.hasError) {
      const { fallback } = this.props
      if (fallback) {
        return typeof fallback === 'function' ? fallback(this.retry, this.state.error) : fallback
      }

      return (
        <div
          style={{
            padding: '2rem',
            backgroundColor: theme.state.error.background,
            color: theme.state.error.color,
            borderRadius: '4px',
            border: `1px solid ${theme.border.primary}`,
          }}
        >
          <h3 style={{ marginTop: 0 }}>Une erreur s'est produite</h3>
          <p>{this.state.error?.message || 'Une erreur inattendue est survenue'}</p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null })
              window.location.reload()
            }}
            style={{
              padding: '0.5rem 1rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '4px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: 'pointer',
              marginTop: '1rem',
            }}
          >
            Recharger la page
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

