/** Fiches du GDD proposées après un `@` dans le brief. Le champ garde le focus et annonce l'option active. */
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import {
  redesignAccent,
  redesignHairline,
  redesignRadius,
  redesignShadow,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import type { MentionSuggestion } from '../../utils/briefMentions'
import { SCENE_CATEGORY_LABELS, monoLabel } from './sceneStyles'

export function BriefMentionList({
  id,
  suggestions,
  activeIndex,
  optionId,
  onHover,
  onChoose,
}: {
  id: string
  suggestions: readonly MentionSuggestion[]
  activeIndex: number
  /** Id de chaque option, que le champ annonce par `aria-activedescendant`. */
  optionId: (index: number) => string
  onHover: (index: number) => void
  onChoose: (suggestion: MentionSuggestion) => void
}) {
  const targetHeight = useSceneTargetHeight(0)
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="Fiches à citer"
      style={{
        position: 'absolute',
        top: '100%',
        left: 0,
        zIndex: layer.inlinePopover,
        width: 340,
        maxWidth: '100%',
        margin: 0,
        padding: 5,
        listStyle: 'none',
        background: redesignSurface.node,
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: redesignRadius.node,
        boxShadow: `0 18px 44px ${redesignShadow.a50}`,
      }}
    >
      {suggestions.map((suggestion, index) => (
        <li
          key={`${suggestion.category}:${suggestion.name}`}
          id={optionId(index)}
          role="option"
          aria-selected={index === activeIndex}
          // Le champ garde le focus : sans cela le clic le ferait sortir avant le choix.
          onMouseDown={(event) => {
            event.preventDefault()
            onChoose(suggestion)
          }}
          onMouseEnter={() => onHover(index)}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            minHeight: targetHeight,
            gap: 9,
            padding: '5px 9px',
            borderRadius: redesignRadius.control,
            background: index === activeIndex ? redesignAccent.selectedBg : 'transparent',
            color: redesignText.body,
            fontSize: '13px',
            cursor: 'pointer',
          }}
        >
          <span>{suggestion.name}</span>
          <span style={monoLabel}>{SCENE_CATEGORY_LABELS[suggestion.category]}</span>
        </li>
      ))}
    </ul>
  )
}
