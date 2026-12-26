import { Link } from 'react-router-dom'
import { redesignFont, redesignRadius, redesignText } from '../../theme/redesignTokens'
import type { GddFicheSummary } from '../../types/gddFiches'
import { buildSceneHref } from '../../utils/sceneRoute'
import { fichesHairline, fichesSectionTitle } from './fichesStyles'
import { replyCountLabel } from './gddFichesModel'

export const NO_USES_TEXT =
  "Aucune scène ne l'utilise encore. Les scènes qui lient cette fiche s'afficheront ici."

/** « UTILISÉE DANS » : les scènes qui lient la fiche. */
export function FicheUses({ uses }: { uses: GddFicheSummary['uses'] }) {
  return (
    <section aria-label="Utilisée dans" style={{ marginTop: 34 }}>
      <h2 style={fichesSectionTitle}>UTILISÉE DANS — {uses.length}</h2>
      {uses.length > 0 ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: fichesHairline }}>
          {uses.map((use) => (
            <li key={use.scene_id} style={{ borderBottom: fichesHairline }}>
              <Link
                to={buildSceneHref(use.scene_id)}
                data-testid="fiche-use-link"
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 14,
                  padding: '11px 9px',
                  margin: '0 -9px',
                  textDecoration: 'none',
                  color: 'inherit',
                  borderRadius: redesignRadius.control,
                }}
              >
                <span
                  style={{
                    fontFamily: redesignFont.serif,
                    fontSize: '18px',
                    color: redesignText.strong,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    minWidth: 0,
                  }}
                >
                  {use.title}
                </span>
                <span style={{ flex: 1 }} />
                <span
                  style={{
                    flex: 'none',
                    fontFamily: redesignFont.mono,
                    fontSize: '10px',
                    letterSpacing: '0.06em',
                    color: redesignText.muted,
                  }}
                >
                  {use.role} · {replyCountLabel(use.reply_count)}
                </span>
                <span aria-hidden="true" style={{ flex: 'none', color: redesignText.secondary }}>
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p
          style={{
            margin: 0,
            padding: '11px 0',
            borderTop: fichesHairline,
            borderBottom: fichesHairline,
            fontSize: '13px',
            lineHeight: 1.55,
            color: redesignText.secondary,
          }}
        >
          {NO_USES_TEXT}
        </p>
      )}
    </section>
  )
}
