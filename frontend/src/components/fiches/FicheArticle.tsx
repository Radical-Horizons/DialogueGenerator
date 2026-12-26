/**
 * Fiche en lecture seule (board `Fiches`, colonne centrale) : état Notion, synchro, faits,
 * « UTILISÉE DANS », sections bornées à 520 px et historique local replié.
 * Story 20.20 lot B : portrait de 96 px en tête quand la fiche a une image (Ambiance Pleine) ;
 * « Image… » (et « Retirer l'image » pour un dépôt manuel connu de l'index) pour un écrivain,
 * quelle que soit l'ambiance.
 */
import { redesignText } from '../../theme/redesignTokens'
import type { GddFicheDetail, GddFicheSummary } from '../../types/gddFiches'
import { GddEntityHistoryViewer } from '../context/GddEntityHistoryViewer'
import { FicheDigits } from './FicheDigits'
import { FicheHeading } from './FicheHeading'
import { FicheSections } from './FicheSections'
import { FicheSyncLine, type FicheSyncLineProps } from './FicheSyncLine'
import { FicheUses } from './FicheUses'
import { fichesMonoLabel } from './fichesStyles'

export interface FicheArticleProps extends Omit<FicheSyncLineProps, 'fiche'> {
  /** Résumé de la liste : affiché tout de suite, le détail complète. */
  summary: GddFicheSummary
  detail: GddFicheDetail | null
  detailError: boolean
  categoryKey: string
  singular: string
  /** Écrivain (jamais l'invité) : déposer ou retirer l'image de la fiche. */
  canEditImage: boolean
}

export function FicheArticle({
  summary,
  detail,
  detailError,
  categoryKey,
  singular,
  canEditImage,
  ...sync
}: FicheArticleProps) {
  const fiche = detail ?? summary
  return (
    <article
      data-testid="fiche-article"
      style={{ maxWidth: 620, margin: '0 auto', padding: '34px 0 60px' }}
    >
      <FicheHeading fiche={fiche} singular={singular} aliases={detail?.aliases} canEditImage={canEditImage} />
      <FicheSyncLine fiche={fiche} {...sync} />

      {detail && detail.facts.length > 0 && (
        <dl
          style={{
            margin: '20px 0 0',
            display: 'grid',
            gridTemplateColumns: '128px minmax(0, 1fr)',
            gap: '9px 14px',
            fontSize: '13.5px',
            lineHeight: 1.45,
          }}
        >
          {detail.facts.map((fact) => (
            <div key={fact.label} style={{ display: 'contents' }}>
              <dt style={{ ...fichesMonoLabel, letterSpacing: '0.1em', lineHeight: '20px' }}>{fact.label}</dt>
              <dd style={{ margin: 0, color: redesignText.body, overflowWrap: 'anywhere' }}>
                <FicheDigits text={fact.value} monoSize="12.5px" />
              </dd>
            </div>
          ))}
        </dl>
      )}

      <FicheUses uses={fiche.uses} />

      {detailError && (
        <p role="alert" style={{ marginTop: 34, fontSize: '13px', color: redesignText.secondary }}>
          Le contenu de la fiche n'a pas pu être lu.
        </p>
      )}
      {!detail && !detailError && (
        <p style={{ marginTop: 34, fontSize: '13px', color: redesignText.secondary }}>Lecture de la fiche…</p>
      )}
      {detail && detail.sections.length === 0 && (
        <p style={{ marginTop: 34, fontSize: '13px', lineHeight: 1.55, color: redesignText.secondary }}>
          Cette fiche n'a pas encore de contenu. Les sections de la fiche Notion s'afficheront ici.
        </p>
      )}
      {detail && detail.sections.length > 0 && <FicheSections sections={detail.sections} />}

      {detail && (
        <GddEntityHistoryViewer
          key={`${fiche.id}:${fiche.synced_at ?? ''}`}
          categoryStem={categoryKey}
          entityName={detail.name}
        />
      )}
    </article>
  )
}
