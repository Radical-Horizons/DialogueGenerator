import { theme } from '../theme'
import { uiFontRem } from './uiTypography'

export type BadgeVariant = 'neutral' | 'info'
export type BadgeSize = 'sm' | 'md'

export const badgeTypography = {
  sm: {
    fontSizeRem: uiFontRem.small,
    fontWeight: 600,
    lineHeight: 1.1,
  },
  md: {
    fontSizeRem: uiFontRem.body,
    fontWeight: 600,
    lineHeight: 1.15,
  },
} as const

export const badgeSpacing = {
  sm: {
    padding: '0.28rem 0.5rem',
    radius: '6px',
  },
  md: {
    padding: '0.35rem 0.65rem',
    radius: '8px',
  },
} as const

export const badgeVariantStyles: Record<
  BadgeVariant,
  { backgroundColor: string; color: string; border: string }
> = {
  neutral: {
    backgroundColor: theme.background.panel,
    color: theme.text.secondary,
    border: theme.border.primary,
  },
  info: {
    backgroundColor: theme.state.info.background,
    color: theme.state.info.color,
    border: theme.state.info.color,
  },
} as const

