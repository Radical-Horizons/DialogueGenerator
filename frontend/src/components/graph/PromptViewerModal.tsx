/**
 * Fenêtre « Voir le prompt » : prompt envoyé au modèle, ou reconstruit (le titre et le message le
 * disent), par sections, avec Copier et les tokens. Cadre, ÉCHAP et piège à focus : `SceneDrawerModal`.
 */
import { memo, useCallback, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { NodePromptResponse } from '../../types/graph'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { monoCaps } from '../scene/shell/contextDrawerStyles'
import { SceneDrawerModal } from '../scene/shell/SceneDrawerModal'

export interface PromptViewerModalProps {
  isOpen: boolean
  /** Données du prompt (raw_prompt, tokens, message). */
  data: NodePromptResponse | null
  /** Erreur à afficher si chargement échoué. */
  error: string | null
  /** En cours de chargement. */
  isLoading?: boolean
  onClose: () => void
}

const preStyle: CSSProperties = {
  margin: 0,
  padding: '9px 14px',
  background: redesignSurface.canvas,
  border: `1px solid ${redesignHairline.standard}`,
  borderRadius: redesignRadius.control,
  fontFamily: redesignFont.mono,
  fontSize: '12px',
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  color: redesignText.body,
}

const noticeStyle = (color: string): CSSProperties => ({
  margin: 0,
  padding: '9px 14px',
  border: `1px solid ${color}`,
  borderRadius: redesignRadius.control,
  color: redesignText.body,
  fontSize: '13px',
  lineHeight: 1.5,
})

function formatTimestamp(ts: string): string {
  const date = new Date(ts)
  return Number.isNaN(date.getTime()) ? ts : date.toLocaleString()
}

const SECTION_MARKERS = [
  "Historique du dialogue (du début jusqu'au nœud parent):",
  'Contexte précédent:',
  'Réponse du joueur (choix à développer):',
  'Réponse du joueur:',
  'Instructions pour la suite:',
] as const

/** Sections du prompt ; ce qui précède la première (fiches, règles) en fait une aussi. */
function parsePromptSections(raw: string): Array<{ title: string; content: string }> {
  const text = raw.trim()
  const marks = SECTION_MARKERS.map((label) => ({ label, index: text.indexOf(label) }))
    .filter(({ index }) => index !== -1)
    .sort((a, b) => a.index - b.index)
  if (marks.length === 0) return [{ title: 'Prompt', content: text }]
  const sections = marks.map(({ label, index }, i) => ({
    title: label.replace(/:$/, ''),
    content: text.slice(index + label.length, marks[i + 1]?.index).trim(),
  }))
  return [{ title: 'Début du prompt', content: text.slice(0, marks[0].index).trim() }, ...sections].filter(
    ({ content }) => content,
  )
}

export const PromptViewerModal = memo(function PromptViewerModal({
  isOpen,
  data,
  error,
  isLoading = false,
  onClose,
}: PromptViewerModalProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = useCallback(async () => {
    if (!data?.raw_prompt) return
    try {
      await navigator.clipboard.writeText(data.raw_prompt)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (e) {
      console.error('Copy failed:', e)
    }
  }, [data?.raw_prompt])

  if (!isOpen) return null

  const title = !data ? 'PROMPT DE LA RÉPLIQUE' : data.is_historical ? 'PROMPT ENVOYÉ AU MODÈLE' : 'PROMPT RECONSTRUIT'
  const totalTokens =
    data?.prompt_tokens != null && data?.completion_tokens != null ? data.prompt_tokens + data.completion_tokens : null
  const meta = data
    ? [
        data.prompt_tokens != null || data.completion_tokens != null
          ? `Tokens : prompt ${data.prompt_tokens ?? '—'} · completion ${data.completion_tokens ?? '—'}`
          : null,
        totalTokens != null ? `total ${totalTokens}` : null,
        data.timestamp ? formatTimestamp(data.timestamp) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''

  return createPortal(
    <SceneDrawerModal title={title} onClose={onClose} testId="prompt-viewer">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {isLoading && <p style={{ margin: 0, fontSize: '13px', color: redesignText.secondary }}>Chargement…</p>}
        {error && (
          <p role="alert" style={noticeStyle(redesignState.error)}>
            {error}
          </p>
        )}
        {data?.message && !error && (
          <p role="status" style={noticeStyle(redesignState.pendingLine)}>
            {data.message}
          </p>
        )}
        {data?.raw_prompt && !error && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.muted }}>{meta}</span>
              <button
                type="button"
                onClick={handleCopy}
                style={{
                  height: 32,
                  padding: '0 14px',
                  border: `1px solid ${redesignControl.border}`,
                  borderRadius: redesignRadius.control,
                  background: 'transparent',
                  color: redesignText.body,
                  fontFamily: 'inherit',
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            {parsePromptSections(data.raw_prompt).map(({ title: section, content }) => (
              <div key={section} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ ...monoCaps(10, '0.08em'), textTransform: 'uppercase', whiteSpace: 'normal' }}>{section}</span>
                <pre style={preStyle}>{content}</pre>
              </div>
            ))}
          </>
        )}
      </div>
    </SceneDrawerModal>,
    document.body,
  )
})
