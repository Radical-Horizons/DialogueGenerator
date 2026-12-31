/**
 * Détail du template choisi : statut, « Éditer », « Supprimer », puis ce qu'il porte. Un champ
 * vide ne s'affiche pas. Ce que je vois, je peux le modifier : le statut porte toute la
 * frontière, un verrou de propriété par-dessus rendait la moitié de la liste inerte.
 */
import type { CSSProperties } from 'react';
import { TOUCH_TARGET_MIN_PX } from '../../../constants';
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens';
import type { Template } from '../../../types/template';
import { templateModifiedAt, type CatalogueItem, type TemplateVisibility } from '../../../utils/templateCatalog';
import { templateCategoryKey, templateLinkedEntries, templatePlaces } from '../../../utils/templateGroups';
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../../settings/settingsStyles';
import { templateDayAndTime } from './templateDates';

export interface TemplateDetailProps {
  item: CatalogueItem;
  /** Ouvert sous sa ligne, qui porte déjà le nom ; cibles de 44 px. */
  stacked: boolean;
  onChangeVisibility: (template: Template, next: TemplateVisibility) => void;
  onEdit: (template: Template) => void;
  onDelete: (template: Template) => void;
}

const STATUSES: readonly [TemplateVisibility, string][] = [
  ['shared', 'PARTAGÉ'],
  ['private', 'PRIVÉ'],
];

const textStyle: CSSProperties = {
  margin: 0,
  fontSize: '14px',
  lineHeight: 1.55,
  color: redesignText.body,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};

export function TemplateDetail({ item, stacked, onChangeVisibility, onEdit, onDelete }: TemplateDetailProps) {
  const { template } = item;
  const modifiedAt = templateModifiedAt(template);
  const fields = [
    ['PERSONNAGES', template.configuration.characters.join(', ')],
    ['LIEU', templatePlaces(template).join(', ')],
    ['FICHES LIÉES', templateLinkedEntries(template).join(', ')],
    ['BRIEF', template.configuration.instructions.trim()],
  ].filter(([, value]) => value);
  const minHeight = stacked ? TOUCH_TARGET_MIN_PX : 32;

  return (
    <section
      data-testid="template-detail"
      data-template-name={item.name}
      aria-label={`Template ${item.name}`}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {!stacked && (
          <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 500, color: redesignText.strong, overflowWrap: 'anywhere' }}>
            {item.name}
          </h2>
        )}
        <span style={{ ...settingsMonoLabel, letterSpacing: '0.08em', lineHeight: 1.5 }}>
          {templateCategoryKey(template).toUpperCase()}
          {modifiedAt && (
            <span data-testid="template-item-modified"> · MODIFIÉ LE {templateDayAndTime(modifiedAt)}</span>
          )}
        </span>
        {item.description && (
          <p style={{ margin: '5px 0 0', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
            {item.description}
          </p>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        <span aria-hidden="true" style={settingsMonoLabel}>
          STATUT
        </span>
        <div role="group" aria-label="Statut du template" style={{ display: 'flex', gap: 5 }}>
          {STATUSES.map(([value, label]) => {
            const on = item.visibility === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                data-testid={`template-visibility-${value}`}
                onClick={() => onChangeVisibility(template, value)}
                style={{
                  minHeight: stacked ? TOUCH_TARGET_MIN_PX : 28,
                  padding: '0 9px',
                  border: `1px solid ${on ? redesignAccent.base : redesignControl.border}`,
                  borderRadius: redesignRadius.chip,
                  background: on ? redesignAccent.selectedBg : 'transparent',
                  color: on ? redesignAccent.light : redesignText.secondary,
                  fontFamily: redesignFont.mono,
                  fontSize: '10.5px',
                  letterSpacing: '0.06em',
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
        <span style={{ fontSize: '12px', color: redesignText.muted }}>
          {item.visibility === 'private' ? 'Visible de vous seul.' : "Visible et modifiable par l'équipe."}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid="template-item-edit-btn"
          className="dg-btn-primary"
          onClick={() => onEdit(template)}
          style={{ minHeight, padding: '0 20px', borderRadius: redesignRadius.control, fontSize: '13px' }}
        >
          Éditer
        </button>
        <button
          type="button"
          data-testid="template-item-delete-btn"
          onClick={() => onDelete(template)}
          style={{ ...settingsOutlineButton, minHeight, color: redesignState.error }}
        >
          Supprimer
        </button>
      </div>

      {fields.length > 0 && (
        <dl style={{ margin: 0, paddingTop: 14, borderTop: settingsHairline, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt style={{ ...settingsMonoLabel, marginBottom: 5 }}>{label}</dt>
              <dd style={textStyle}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
