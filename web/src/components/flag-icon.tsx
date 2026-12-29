'use client'

import { Globe } from 'lucide-react'
import { normalizeCountryCode } from '@/lib/flag-utils'

interface FlagIconProps {
  countryCode?: string | null
  size?: 'xs' | 'sm' | 'md'
  showFallback?: boolean
  className?: string
  title?: string
}

const SIZE_CLASSES: Record<NonNullable<FlagIconProps['size']>, string> = {
  xs: 'h-[11px] w-[15px]',
  sm: 'h-[13px] w-[18px]',
  md: 'h-[15px] w-[20px]',
}

const ICON_SIZES: Record<NonNullable<FlagIconProps['size']>, number> = {
  xs: 12,
  sm: 13,
  md: 15,
}

/**
 * Offline SVG country flag powered by bundled `flag-icons`.
 * Works reliably on Windows (unlike regional indicator emojis which render as plain letters).
 */
export function FlagIcon({
  countryCode,
  size = 'sm',
  showFallback = false,
  className = '',
  title,
}: FlagIconProps) {
  const code = normalizeCountryCode(countryCode)
  if (!code) {
    if (!showFallback) return null
    return (
      <Globe
        size={ICON_SIZES[size]}
        aria-hidden="true"
        className={`shrink-0 text-ink-faint ${className}`}
      />
    )
  }

  return (
    <span
      className={`fi fi-${code} fis-off flag-badge ${SIZE_CLASSES[size]} ${className}`}
      style={{ backgroundSize: 'cover' }}
      title={title ?? code.toUpperCase()}
      aria-hidden="true"
    />
  )
}
