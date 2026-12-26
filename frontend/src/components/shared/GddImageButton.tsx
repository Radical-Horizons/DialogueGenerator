/**
 * « Image… » d'une fiche du GDD (story 20.20 lot B) : choisit un fichier et le dépose ; le serveur
 * le retouche une fois et en tire portrait, couverture et filigrane. Un dépôt n'est jamais écrasé
 * par la synchro Notion. Écrivain seulement : l'appelant ne le rend pas pour un invité ni en lecture
 * seule. « Retirer l'image » n'apparaît que pour un dépôt manuel connu de l'index.
 */
import { useRef, useState, type CSSProperties } from 'react'
import { gddImageKey } from '../../api/gddImages'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGddImageStore } from '../../store/gddImageStore'
import { redesignControl, redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'
import { getErrorMessage } from '../../types/errors'

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'

type UploadState = { status: 'idle' } | { status: 'busy' } | { status: 'saved' } | { status: 'error'; message: string }

const buttonStyle: CSSProperties = {
  padding: '0 9px',
  borderRadius: redesignRadius.control,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.secondary,
  fontFamily: 'inherit',
  fontSize: '12px',
  cursor: 'pointer',
  flex: 'none',
}

const stateStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  color: redesignText.secondary,
}

export interface GddImageButtonProps {
  entryId: string
  /** Nom de la fiche, pour le libellé accessible. */
  name: string
  /** Propose « Retirer l'image » pour un dépôt manuel (écran Fiches). */
  allowRemove?: boolean
}

export function GddImageButton({ entryId, name, allowRemove = false }: GddImageButtonProps) {
  const actionStyle = { ...buttonStyle, minHeight: useSceneTargetHeight(24) }
  const inputRef = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<UploadState>({ status: 'idle' })
  const upload = useGddImageStore((s) => s.upload)
  const remove = useGddImageStore((s) => s.remove)
  const key = gddImageKey(entryId)
  const manual = useGddImageStore((s) => (key ? s.index[key]?.source === 'manual' : false))
  if (!key) return null

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setState({ status: 'busy' })
    try {
      await upload(entryId, file, file.name)
      setState({ status: 'saved' })
    } catch (error) {
      setState({ status: 'error', message: getErrorMessage(error) })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const onRemove = async () => {
    setState({ status: 'busy' })
    try {
      await remove(entryId)
      setState({ status: 'idle' })
    } catch (error) {
      setState({ status: 'error', message: getErrorMessage(error) })
    }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="gdd-image-input"
        aria-label={`Fichier image de ${name}`}
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <button
        type="button"
        aria-label={`Image de ${name}…`}
        disabled={state.status === 'busy'}
        onClick={() => inputRef.current?.click()}
        style={{ ...actionStyle, cursor: state.status === 'busy' ? 'progress' : 'pointer' }}
      >
        Image…
      </button>
      {allowRemove && manual ? (
        <button
          type="button"
          disabled={state.status === 'busy'}
          onClick={() => void onRemove()}
          style={actionStyle}
        >
          Retirer l’image
        </button>
      ) : null}
      <span role="status" style={stateStyle}>
        {state.status === 'busy' ? 'ENVOI…' : state.status === 'saved' ? 'IMAGE ENREGISTRÉE' : ''}
      </span>
      {state.status === 'error' ? (
        <span role="alert" style={{ fontSize: '12px', color: redesignText.secondary }}>
          {state.message}
        </span>
      ) : null}
    </span>
  )
}
