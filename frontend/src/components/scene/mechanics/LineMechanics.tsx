import type { CSSProperties } from 'react'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { redesignFont, redesignHairline, redesignRadius, redesignState, redesignText } from '../../../theme/redesignTokens'
import { isKnownFlag, outOfCatalogTitle } from '../../../utils/mechanicsCatalog'
import { LINE_ENTRY_ALWAYS, LINE_MECHANICS_ANCHOR } from './lineMechanicsModel'
import type { LineMechanicsControls } from './useLineMechanics'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'

const footerValueStyle: CSSProperties = {
  display: 'block',
  maxWidth: 'calc(100% + 10px)',
  height: 24,
  margin: '0 -5px',
  padding: '0 5px',
  boxSizing: 'border-box',
  border: 'none',
  borderRadius: redesignRadius.control,
  background: 'transparent',
  font: 'inherit',
  letterSpacing: 'inherit',
  lineHeight: '24px',
  color: redesignText.body,
  textAlign: 'left',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/** POSE hors catalogue : même valeur, filet d'avertissement (hauteur inchangée). */
const outOfCatalogValueStyle: CSSProperties = {
  ...footerValueStyle,
  border: `1px dashed ${redesignState.pending}`,
  lineHeight: '22px',
}

const termStyle: CSSProperties = {
  fontSize: '10px',
  letterSpacing: '0.08em',
  color: redesignText.muted,
  lineHeight: '16.5px',
}

/**
 * Pied de la carte technique (board `Graphe`) : ENTRÉE (condition d'entrée résumée, sinon
 * « toujours atteignable ») et POSE (flag posé, sinon « — »).
 */
export function LineMechanicsFooter({
  condition,
  flag,
  controls,
}: {
  /** Résumé de la condition d'entrée ; vide : toujours atteignable. */
  condition: string
  flag: string
  controls: LineMechanicsControls
}) {
  const entry = condition || LINE_ENTRY_ALWAYS
  // Catalogue des flags chargé dès la vue technique (cache de module) : le popover qui s'ouvre
  // vérifie la première frappe au lieu de la tenir en attente (story 20.19). Fermé à l'invité.
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const { flags, status } = useFlagCatalog(!isGuest)
  const declared = useGraphStore((state) => state.dialogueFlagBindings)
  // Comme les puces de trait et de test : signalé au rendu, jamais réécrit (story 20.19).
  const flagOutside =
    flag.trim() !== '' &&
    status === 'ready' &&
    flags.length > 0 &&
    !isKnownFlag(
      flag,
      flags.map((item) => item.id),
      declared.map((item) => item.flagId),
    )
  const poseLabel = `POSE : ${flag || 'aucun flag'}${flagOutside ? ` — ${outOfCatalogTitle('flag')}` : ''}`
  return (
    <dl
      data-testid="text-card-tech-footer"
      style={{
        margin: 0,
        padding: '8px 14px 10px',
        borderTop: `1px solid ${redesignHairline.standard}`,
        display: 'grid',
        gridTemplateColumns: '58px minmax(0, 1fr)',
        gap: '3px 9px',
        alignItems: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        lineHeight: 1.5,
      }}
    >
      <dt style={termStyle}>ENTRÉE</dt>
      <dd style={{ margin: 0, minWidth: 0 }}>
        {controls.anchor(LINE_MECHANICS_ANCHOR.entry, entry, `ENTRÉE : ${entry}`, footerValueStyle)}
      </dd>
      <dt style={termStyle}>POSE</dt>
      <dd style={{ margin: 0, minWidth: 0 }}>
        {controls.anchor(
          LINE_MECHANICS_ANCHOR.flag,
          flag || '—',
          poseLabel,
          flagOutside ? outOfCatalogValueStyle : footerValueStyle,
          flagOutside,
        )}
      </dd>
    </dl>
  )
}
