import { redesignState, redesignText } from '../../../../theme/redesignTokens'
import type { sceneMetaParts, SceneMetaTone } from '../sceneHomeModel'

const META_COLORS: Record<SceneMetaTone, string> = {
  body: redesignText.body,
  pending: redesignState.pending,
  muted: redesignText.muted,
}

export function MetaParts({ parts }: { parts: ReturnType<typeof sceneMetaParts> }) {
  return (
    <>
      {parts.map((part, index) => (
        <span key={part.text}>
          <span style={{ color: META_COLORS[part.tone], whiteSpace: 'nowrap' }}>{part.text}</span>
          {index < parts.length - 1 && <span style={{ color: redesignText.label }}> · </span>}
        </span>
      ))}
    </>
  )
}
