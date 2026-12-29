'use client'

import { Home, Server } from 'lucide-react'
import { useI18n } from '@/components/i18n-provider'
import type { ProxyTier } from '@/lib/proxy-tier'

export function ProxyTierBadge({
  tier,
  compact = false,
}: {
  tier: ProxyTier
  compact?: boolean
}) {
  const { t } = useI18n()
  if (!tier) return null

  if (tier === 'residential') {
    return (
      <span
        className={`proxy-tier-resi inline-flex shrink-0 items-center gap-0.5 rounded font-semibold leading-tight ${
          compact ? 'px-1 py-px text-[9.5px]' : 'px-1.5 py-0.5 text-[10px]'
        }`}
      >
        <Home size={compact ? 9 : 10} strokeWidth={2.25} className="shrink-0" aria-hidden />
        <span>{t('Residential')}</span>
      </span>
    )
  }

  return (
    <span
      className={`proxy-tier-dc inline-flex shrink-0 items-center gap-0.5 rounded font-medium leading-tight ${
        compact ? 'px-1 py-px text-[9.5px]' : 'px-1.5 py-0.5 text-[10px]'
      }`}
    >
      <Server size={compact ? 9 : 10} strokeWidth={2} className="shrink-0" aria-hidden />
      <span>{t('Datacenter')}</span>
    </span>
  )
}
