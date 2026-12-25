import { redesignAccent, redesignFont, redesignHairline, redesignText } from '../../../../theme/redesignTokens'
import { formatSceneLeftAt, type SceneResume } from '../../../../utils/sceneResume'
import { withMonoDigits } from './withMonoDigits'

export function ResumeLine({
  resume,
  title,
  onResume,
  compact,
}: {
  resume: SceneResume
  title: string
  onResume: () => void
  compact: boolean
}) {
  const leftAt = formatSceneLeftAt(resume.at)
  return (
    <button
      type="button"
      data-testid="scene-home-resume"
      onClick={onResume}
      aria-keyshortcuts="Enter"
      style={{
        width: '100%',
        // Au téléphone, la position passe sous « REPRENDRE » au lieu d'être tronquée.
        height: compact ? 'auto' : 44,
        minHeight: 44,
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: compact ? 'wrap' : 'nowrap',
        alignItems: 'center',
        columnGap: 14,
        rowGap: 5,
        padding: compact ? '9px 14px' : '0 14px',
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: 8,
        background: 'transparent',
        color: 'inherit',
        fontFamily: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: redesignAccent.base }}
      />
      <span
        style={{
          flex: 'none',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.12em',
          color: redesignText.label,
        }}
      >
        REPRENDRE
      </span>
      <span
        style={{
          minWidth: 0,
          ...(compact ? { order: 1, flexBasis: '100%' } : {}),
          fontSize: '13.5px',
          color: redesignText.secondary,
          whiteSpace: compact ? 'normal' : 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ color: redesignText.strong }}>{title}</span> — {withMonoDigits(resume.position)}
      </span>
      <span style={{ flex: 1 }} />
      {leftAt && (
        <span
          style={{
            flex: 'none',
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: redesignText.muted,
          }}
        >
          {leftAt}
        </span>
      )}
      <span aria-hidden="true" style={{ flex: 'none', fontSize: '15px', color: redesignText.secondary }}>
        ›
      </span>
    </button>
  )
}
