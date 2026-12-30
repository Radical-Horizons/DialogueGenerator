import type { ReplyOptions } from '../../../../store/writeSlot/model'
import { theme } from '../../../../theme'
import {
  redesignAccent,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import { TEST_RESULT_EDGE_CONFIG } from '../../../../utils/graphEdgeBuilders'
import { TEXT_CARD_DRAG_HANDLE_CLASS } from '../../../../utils/textCardLayout'
import type { ZoomTier } from '../../../../utils/zoomTiers'
import { DialogueSpeakerField } from '../../../scene/DialogueSpeakerField'
import { DialogueTitleField } from '../../../scene/DialogueTitleField'
import { OptionsNav } from '../../../scene/slot/OptionsBar'
import { useEditingFields } from '../../../scene/useEditingFields'
import { HEADER_OUTCOME_COLORS, PENDING_ON_HEADER_COLOR } from '../../outcomeColors'
import { TextCardMedallion } from '../textCardAmbiance'
import { atMostOneCardSelected } from './cardGestures'
import type { TextCardData } from './cardModel'
import { monoStyle } from './cardStyles'

/**
 * Locuteur et titre du palier « écrire », écrits sur place (story 18.7). Trop longs, le titre cède
 * la place avant le nom ; en écriture, un champ qui n'a plus la place passe à la ligne au lieu
 * d'être coupé.
 */
function WriteHeaderText({
  nodeId,
  hasTitle,
  selected,
  readOnly,
  onEditingChange,
}: {
  nodeId: string
  hasTitle: boolean
  selected: boolean
  readOnly: boolean
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const { editing, onFieldEditingChange } = useEditingFields()
  const report = (field: string) => (next: boolean) => {
    onFieldEditingChange(field, next)
    onEditingChange(field, next)
  }
  return (
    <div
      data-testid="text-card-header-text"
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexWrap: editing ? 'wrap' : 'nowrap',
        whiteSpace: 'nowrap',
        color: selected ? redesignAccent.light : undefined,
      }}
    >
      <DialogueSpeakerField
        nodeId={nodeId}
        readOnly={readOnly}
        placeholder="PNJ"
        style={{ flex: '0 1 auto', minWidth: 0 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('speaker')}
      />
      {(hasTitle || !readOnly) && (
        <span aria-hidden style={{ flex: 'none', whiteSpace: 'pre' }}>
          {' · '}
        </span>
      )}
      <DialogueTitleField
        nodeId={nodeId}
        readOnly={readOnly}
        uppercase
        style={{ flex: '0 1000 auto', minWidth: 48 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('title')}
      />
    </div>
  )
}

/** En-tête de la carte, sa poignée de glisser : locuteur et titre, état, options, issues d'arrivée, alertes. */
export function CardHeader({
  nodeId,
  data,
  tier,
  selected,
  readOnly,
  canWrite,
  writing,
  options,
  onEditingChange,
}: {
  nodeId: string
  data: TextCardData
  tier: ZoomTier
  selected: boolean
  readOnly: boolean
  canWrite: boolean
  /** Un champ de la carte est ouvert. */
  writing: boolean
  /** Options générées à montrer ; `null` : aucune, ou lecture seule. */
  options: ReplyOptions | null
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const errors = data.validationErrors ?? []
  const warnings = data.validationWarnings ?? []
  return (
    <header
      data-testid="text-card-header"
      className={TEXT_CARD_DRAG_HANDLE_CLASS}
      style={{
        ...monoStyle,
        // Étiquettes et texte atténué passeraient sous 4,5:1 sur l'en-tête sélectionné de Nuit.
        ...(selected && {
          '--dg-text-label': redesignText.labelOnSelected,
          '--dg-text-muted': redesignText.mutedOnSelected,
        }),
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: tier === 'situate' ? '9px 14px' : '7px 11px',
        background: selected ? redesignSurface.nodeHeaderSelected : redesignSurface.nodeHeader,
        borderBottom: `1px solid ${redesignHairline.standard}`,
        borderRadius: `${redesignRadius.node - 1}px ${redesignRadius.node - 1}px 0 0`,
        letterSpacing: '0.09em',
        textTransform: 'uppercase',
        fontSize: tier === 'write' ? '10px' : '15px',
        lineHeight: tier === 'write' ? '16px' : '20px',
        cursor: canWrite ? 'grab' : 'default',
      }}
    >
      {selected && canWrite && (
        <span
          data-testid="text-card-grip"
          aria-hidden
          style={{ fontSize: '12px', lineHeight: 1, color: redesignText.secondary, letterSpacing: '-2px' }}
        >
          ⋮⋮
        </span>
      )}
      {tier === 'write' && <TextCardMedallion speaker={data.speaker} />}
      {tier === 'write' ? (
        <WriteHeaderText
          nodeId={nodeId}
          hasTitle={Boolean(data.title?.trim())}
          selected={selected}
          readOnly={readOnly}
          onEditingChange={onEditingChange}
        />
      ) : (
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: selected ? redesignAccent.light : undefined,
          }}
        >
          {data.speaker || 'PNJ'}
        </span>
      )}
      {writing ? (
        <span data-testid="text-card-writing" style={{ letterSpacing: '0.06em', color: redesignAccent.text }}>
          EN ÉCRITURE
        </span>
      ) : (
        data.status === 'pending' && <span style={{ letterSpacing: '0.06em', color: PENDING_ON_HEADER_COLOR }}>À valider</span>
      )}
      {options && <OptionsNav nodeId={nodeId} reply={options} variant="card" />}
      {tier === 'read' && <span>{data.choices?.length ?? 0} RÉP.</span>}
      {tier === 'read' &&
        TEST_RESULT_EDGE_CONFIG.filter(({ handleId }) => data.incomingOutcomes?.includes(handleId)).map(
          ({ handleId, shortLabel, label }) => (
            <span
              key={handleId}
              data-testid="text-card-incoming-outcome"
              title={`Suite de l'issue : ${label}`}
              style={{
                whiteSpace: 'nowrap',
                color: selected ? redesignAccent.light : HEADER_OUTCOME_COLORS[handleId],
              }}
            >
              {shortLabel}
            </span>
          )
        )}
      {errors.length > 0 && (
        <span title={errors.map((e) => e.message).join('\n')} style={{ color: theme.state.error.color }}>
          ▲ {errors.length}
        </span>
      )}
      {errors.length === 0 && warnings.length > 0 && (
        <span title={warnings.map((w) => w.message).join('\n')} style={{ color: theme.state.warning.color }}>
          ▲ {warnings.length}
        </span>
      )}
    </header>
  )
}
