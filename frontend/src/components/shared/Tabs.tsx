/** Onglets segmentés : un rail de pilules au-dessus du contenu de l'onglet actif. */
import type { CSSProperties, ReactNode } from 'react'
import { theme } from '../../theme'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import {
  SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX,
  segmentedTabTypography,
} from '../../theme/responsiveChrome'

export interface Tab {
  id: string
  label: string
  content: ReactNode
}

export interface TabsProps {
  tabs: Tab[]
  activeTabId: string
  onTabChange: (tabId: string) => void
  /** Styles du conteneur de contenu (zone sous les onglets). */
  contentStyle?: CSSProperties
}

export function Tabs({ tabs, activeTabId, onTabChange, contentStyle }: TabsProps) {
  const { ref: barRef, isNarrow } = useNarrowInlineSize(SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX)
  const typography = isNarrow ? segmentedTabTypography.narrow : segmentedTabTypography.comfortable

  return (
    <div
      ref={barRef}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexShrink: 0,
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          gap: `${typography.rowGapRem}rem`,
          padding: typography.rowPadding,
          backgroundColor: theme.background.tertiary,
          borderBottom: `1px solid ${theme.border.primary}`,
          flexWrap: 'nowrap',
          overflowX: 'auto',
          containerType: 'inline-size',
        }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              title={tab.label}
              className="dg-segment"
              data-active={isActive}
              style={{
                minHeight: typography.tabMinHeightPx,
                minWidth: isNarrow ? TOUCH_TARGET_MIN_PX : typography.tabMinHeightPx,
                boxSizing: 'border-box',
                padding: typography.buttonPadding,
                borderRadius: '8px',
                border: 'none',
                fontSize: `${typography.fontSizeRem}rem`,
                flex: '1 1 0',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  display: 'block',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                  maxWidth: '100%',
                }}
              >
                {tab.label}
              </span>
            </button>
          )
        })}
      </div>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          height: '100%',
          backgroundColor: theme.background.panel,
          boxShadow: theme.shadow.cardInset,
          overflow: 'auto',
          ...contentStyle,
        }}
      >
        {tabs.find((tab) => tab.id === activeTabId)?.content}
      </div>
    </div>
  )
}
