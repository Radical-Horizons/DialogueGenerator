import type { CSSProperties, ReactNode } from 'react'
import type { BadgeSize, BadgeVariant } from '../../theme/badgeTokens'
import { badgeSpacing, badgeTypography, badgeVariantStyles } from '../../theme/badgeTokens'

export interface BadgeProps {
  variant?: BadgeVariant
  size?: BadgeSize
  children?: ReactNode
  title?: string
  style?: CSSProperties
}

export function Badge({ variant = 'neutral', size = 'sm', children, title, style }: BadgeProps) {
  const typo = badgeTypography[size]
  const spacing = badgeSpacing[size]
  const colors = badgeVariantStyles[variant]

  return (
    <div
      title={title}
      style={{
        padding: spacing.padding,
        borderRadius: spacing.radius,
        fontSize: `${typo.fontSizeRem}rem`,
        fontWeight: typo.fontWeight,
        lineHeight: typo.lineHeight,
        backgroundColor: colors.backgroundColor,
        color: colors.color,
        border: `1px solid ${colors.border}`,
        display: 'inline-flex',
        alignItems: 'center',
        whiteSpace: 'nowrap',
        boxSizing: 'border-box',
        ...style,
        fontFamily: 'inherit',
      }}
    >
      <span>{children}</span>
    </div>
  )
}
