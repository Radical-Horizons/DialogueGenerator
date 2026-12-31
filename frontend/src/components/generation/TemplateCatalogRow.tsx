/**
 * Une ligne du catalogue : nom, statut et date. Son détail s'ouvre à droite ou, colonnes
 * empilées, sous elle (`children`) : plus bas dans la page, il s'ouvrirait hors de l'écran.
 */
import type { CSSProperties, ReactNode } from 'react';
import { TOUCH_TARGET_MIN_PX } from '../../constants';
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens';
import { templateModifiedAt, type CatalogueItem } from '../../utils/templateCatalog';
import { settingsHairline } from '../settings/settingsStyles';
import { templateDay } from './catalog/templateDates';

export interface TemplateCatalogRowProps {
  item: CatalogueItem;
  selected: boolean;
  stacked: boolean;
  onSelect: () => void;
  children?: ReactNode;
}

const monoStyle: CSSProperties = {
  flex: 'none',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.04em',
  color: redesignText.muted,
};

export function TemplateCatalogRow({ item, selected, stacked, onSelect, children }: TemplateCatalogRowProps) {
  const modifiedAt = templateModifiedAt(item.template);
  return (
    <li>
      <button
        type="button"
        className="dg-list-row"
        data-selected={selected}
        data-testid="template-item"
        data-template-name={item.name}
        data-template-category={item.category}
        data-catalogue-badge={item.badge}
        aria-current={!stacked && selected ? 'true' : undefined}
        aria-expanded={stacked ? selected : undefined}
        onClick={onSelect}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'baseline',
          gap: 14,
          minHeight: stacked ? TOUCH_TARGET_MIN_PX : 32,
          padding: stacked ? '13px 14px' : '7px 14px',
          border: 'none',
          borderTop: settingsHairline,
          borderRadius: 0,
          boxShadow: selected ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
          textAlign: 'left',
          fontFamily: 'inherit',
          fontSize: '13.5px',
          color: selected ? redesignText.strong : redesignText.row,
          cursor: 'pointer',
        }}
      >
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: stacked ? 'normal' : 'nowrap',
          }}
        >
          {item.name}
        </span>
        <span style={{ ...monoStyle, color: item.visibility === 'private' ? redesignAccent.text : redesignText.muted }}>
          {item.badge.toUpperCase()}
        </span>
        {modifiedAt && <span style={monoStyle}>{templateDay(modifiedAt)}</span>}
      </button>
      {children}
    </li>
  );
}
