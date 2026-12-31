/**
 * Erreurs d'affichage : écran complet à la racine, message à la place d'une vue de la scène,
 * tiroir refermé. Le texte brut de l'erreur part au journal du serveur, jamais à l'écran.
 */
import { useState, type CSSProperties, type ReactNode } from 'react'
import { ErrorBoundary } from './ErrorBoundary'
import { toastManager } from '../../store/toastStore'
import { ChunkLoadError } from '../../utils/chunkLoadError'
import { useJournalAvailability } from '../../utils/graphJournal'
import { isServerReachable, wouldLoseText } from '../../utils/lazyWithReload'
import { reloadAfterSave } from '../../utils/newVersionNotice'
import {
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'

const screenStyle: CSSProperties = {
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 14,
  padding: 24,
  textAlign: 'center',
  background: redesignSurface.base,
  color: redesignText.body,
  fontFamily: redesignFont.sans,
}

const buttonStyle: CSSProperties = {
  minHeight: 44,
  padding: '0 18px',
  display: 'inline-flex',
  alignItems: 'center',
  borderRadius: `${redesignRadius.control}px`,
  border: `1px solid ${redesignHairline.strong}`,
  background: redesignSurface.nodeHeader,
  color: redesignText.strong,
  font: 'inherit',
  textDecoration: 'none',
  cursor: 'pointer',
}

function ErrorScreen({
  title,
  message,
  fullPage = false,
  children,
}: {
  title: string
  message: string
  fullPage?: boolean
  children: ReactNode
}) {
  return (
    <div role="alert" style={{ ...screenStyle, ...(fullPage && { minHeight: '100vh', boxSizing: 'border-box' }) }}>
      <h2 style={{ margin: 0, fontFamily: redesignFont.serif, fontWeight: 400, color: redesignText.strong }}>
        {title}
      </h2>
      <p style={{ margin: 0, maxWidth: '56ch', lineHeight: 1.6 }}>{message}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>{children}</div>
    </div>
  )
}

function ReloadButton() {
  return (
    <button type="button" style={buttonStyle} onClick={() => window.location.reload()}>
      Recharger la page
    </button>
  )
}

function AppErrorScreen() {
  const journalAvailable = useJournalAvailability((state) => state.available)
  return (
    <ErrorScreen
      fullPage
      title="L'application s'est arrêtée"
      message={
        journalAvailable
          ? "Une erreur a interrompu l'affichage. Le texte qui n'a pas pu être enregistré est gardé sur ce poste : la scène proposera de le reprendre."
          : "Une erreur a interrompu l'affichage. Les dernières secondes de saisie peuvent manquer : ce navigateur ne permet pas de les garder sur ce poste."
      }
    >
      <ReloadButton />
      {/* Pas un lien du routeur : seul un chargement complet repart d'un état sain. */}
      <a href="/scene" style={buttonStyle}>
        Toutes les scènes
      </a>
    </ErrorScreen>
  )
}

const NOT_DOWNLOADED = "Une partie de l'application n'a pas pu être téléchargée. Vérifier la connexion, puis réessayer."

/** Oublie l'échec d'un téléchargement : la prochaine ouverture le retente. */
function releaseChunk(error: Error | null): void {
  if (error instanceof ChunkLoadError) error.release()
}

/**
 * « Réessayer » d'un morceau introuvable : un navigateur garde l'échec d'un import, seule une page
 * neuve le retente à coup sûr. Serveur injoignable, ou de quoi perdre : on retente sur place, sans
 * quitter la page.
 */
function RetryDownloadButton({ retry }: { retry: () => void }) {
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    if (!(await isServerReachable())) return retry()
    await reloadAfterSave(() => (wouldLoseText() ? retry() : window.location.reload()))
  }
  return (
    <button type="button" style={buttonStyle} disabled={busy} onClick={() => void run()}>
      Réessayer
    </button>
  )
}

/** Racine : sans elle, une erreur d'affichage laisserait une page blanche. `resetKey` : l'adresse. */
export function AppErrorBoundary({ resetKey, children }: { resetKey?: string; children: ReactNode }) {
  return (
    <ErrorBoundary
      resetKey={resetKey}
      onError={releaseChunk}
      fallback={(retry, error) =>
        error instanceof ChunkLoadError ? (
          <ErrorScreen fullPage title="Cet écran n'a pas pu être chargé" message={NOT_DOWNLOADED}>
            <RetryDownloadButton retry={retry} />
            <a href="/scene" style={buttonStyle}>
              Toutes les scènes
            </a>
          </ErrorScreen>
        ) : (
          <AppErrorScreen />
        )
      }
    >
      {children}
    </ErrorBoundary>
  )
}

/**
 * Vue d'une scène (Script, Jouer, revue). Jamais autour de `GraphEditor`, qui enregistre la scène :
 * masqué dans les autres vues, son arrêt passerait inaperçu. Lui remonte à la racine.
 */
export function ViewErrorBoundary({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ErrorBoundary
      onError={releaseChunk}
      fallback={(retry, error) =>
        error instanceof ChunkLoadError ? (
          <ErrorScreen
            title="Cette vue n'a pas pu être chargée"
            message={`${NOT_DOWNLOADED} La scène reste ouverte et continue de s'enregistrer.`}
          >
            <RetryDownloadButton retry={retry} />
          </ErrorScreen>
        ) : (
          <ErrorScreen
            title={title}
            message="Une erreur a interrompu cette vue. La scène reste ouverte et continue de s'enregistrer."
          >
            <button type="button" style={buttonStyle} onClick={retry}>
              Réessayer
            </button>
            <ReloadButton />
          </ErrorScreen>
        )
      }
    >
      {children}
    </ErrorBoundary>
  )
}

/**
 * Tiroir ou fenêtre : il se ferme, le reste de l'écran continue. `inScene` : faux à l'Accueil, où aucune
 * scène ne s'enregistre. `resetKey` : son changement retente un morceau introuvable.
 */
export function DrawerErrorBoundary({
  onClose,
  inScene = true,
  resetKey,
  children,
}: {
  onClose: () => void
  inScene?: boolean
  resetKey?: string
  children: ReactNode
}) {
  return (
    <ErrorBoundary
      resetKey={resetKey}
      fallback={<></>}
      onError={(error) => {
        releaseChunk(error)
        onClose()
        toastManager.show(
          error instanceof ChunkLoadError
            ? "Ce panneau n'a pas pu être téléchargé. Vérifier la connexion, puis le rouvrir ou recharger la page."
            : `Une erreur a fermé ce panneau.${inScene ? " La scène continue de s'enregistrer." : ''}`,
          'error',
        )
      }}
    >
      {children}
    </ErrorBoundary>
  )
}
