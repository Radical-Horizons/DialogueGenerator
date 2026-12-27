/**
 * Classeur replié en rail de 48 px (story 20.5, lot D ; README § 4 et § 12) : « Ouvrir le
 * classeur », « + » Nouvelle scène pour l'écrivain, et « ? » Aide en bas (story 11.2).
 */
import { redesignHairline } from '../../../theme/redesignTokens'
import { HelpLink } from '../../help/HelpLink'
import { binderIconButtonStyle } from './binderStyles'

export const SCENE_BINDER_RAIL_WIDTH = 48

export interface SceneBinderRailProps {
  onOpen: () => void
  /** Absent pour l'invité. */
  onCreateScene?: () => void
  creating?: boolean
}

export function SceneBinderRail({ onOpen, onCreateScene, creating = false }: SceneBinderRailProps) {
  return (
    <aside
      aria-label="Classeur"
      data-testid="scene-binder-rail"
      style={{
        width: SCENE_BINDER_RAIL_WIDTH,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 9,
        paddingTop: 14,
      }}
    >
      <button
        type="button"
        aria-label="Ouvrir le classeur"
        title="Ouvrir le classeur"
        aria-expanded={false}
        data-testid="scene-binder-open"
        onClick={onOpen}
        style={binderIconButtonStyle(28)}
      >
        <span aria-hidden="true">›</span>
      </button>
      {onCreateScene && (
        <button
          type="button"
          aria-label="Nouvelle scène"
          aria-keyshortcuts="Alt+N"
          title="Nouvelle scène · ALT+N"
          data-testid="scene-binder-rail-new"
          onClick={onCreateScene}
          disabled={creating}
          aria-busy={creating || undefined}
          style={{ ...binderIconButtonStyle(28), cursor: creating ? 'progress' : 'pointer' }}
        >
          +
        </button>
      )}
      <span style={{ flex: 1 }} />
      <HelpLink
        aria-label="Aide"
        title="Aide"
        data-testid="scene-binder-rail-help"
        style={{ ...binderIconButtonStyle(28), textDecoration: 'none', marginBottom: 14 }}
      >
        ?
      </HelpLink>
    </aside>
  )
}
