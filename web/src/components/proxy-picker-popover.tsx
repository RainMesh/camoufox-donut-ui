'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Check, ChevronDown, Dices, ExternalLink, Home, LoaderCircle, RefreshCw, Search, Server, WifiOff } from 'lucide-react'
import { FlagIcon } from '@/components/flag-icon'
import { useI18n } from '@/components/i18n-provider'
import { InlinePopover } from '@/components/inline-popover'
import { ProxyTierBadge } from '@/components/proxy-tier-badge'
import {
  formatProtocolBadge,
  matchLibraryProxy,
  normalizeCountryCode,
  resolveLibraryProxyCountry,
} from '@/lib/flag-utils'
import {
  latencyDotClass,
  latencyToneClass,
  parseProxyTier,
  pickNewestProxyCheck,
  type ProxyTier,
} from '@/lib/proxy-tier'
import {
  extractStickyCountry,
  formatStickyLifetime,
  hasRotatableSession,
  parseStickyProxyConfig,
} from '@/lib/sticky-proxy'
import { formatProxyString, readProxyCheck, type LibraryProxy, type Profile } from '@/lib/api'

interface ProxyGridPickerPanelProps {
  libraryProxies: LibraryProxy[]
  activeProxyId?: string | null
  isDirectActive?: boolean
  showManageLink?: boolean
  checkingAll?: boolean
  onCheckAllLibrary?: () => void
  onSelect: (proxy: LibraryProxy | null) => Promise<void> | void
  onClose: () => void
}

function getPickerLayout(totalCount: number): { width: number; gridClass: string } {
  if (totalCount <= 2) {
    return { width: 320, gridClass: 'grid-cols-1' }
  }
  if (totalCount <= 4) {
    return { width: 500, gridClass: 'grid-cols-1 sm:grid-cols-2' }
  }
  return { width: 720, gridClass: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3' }
}

function ProxyGridPickerPanel({
  libraryProxies,
  activeProxyId = null,
  isDirectActive = false,
  showManageLink = false,
  checkingAll = false,
  onCheckAllLibrary,
  onSelect,
  onClose,
}: ProxyGridPickerPanelProps) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState('')
  const [countryFilter, setCountryFilter] = useState<string | null>(null)
  const [tierFilter, setTierFilter] = useState<'all' | 'residential' | 'datacenter'>('all')

  const { gridClass } = getPickerLayout(libraryProxies.length)

  const tierEntries = useMemo(
    () =>
      libraryProxies.map((proxy) => ({
        proxy,
        tierInfo: parseProxyTier(proxy.name, proxy),
      })),
    [libraryProxies],
  )

  const tierCounts = useMemo(() => {
    let residential = 0
    let datacenter = 0
    for (const { tierInfo } of tierEntries) {
      if (tierInfo.tier === 'residential') residential += 1
      else if (tierInfo.tier === 'datacenter') datacenter += 1
    }
    return { residential, datacenter }
  }, [tierEntries])

  const countryBuckets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const proxy of libraryProxies) {
      const code = resolveLibraryProxyCountry(proxy)?.toUpperCase()
      if (!code) continue
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [libraryProxies])

  const filteredProxies = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = tierEntries.filter(({ proxy, tierInfo }) => {
      if (tierFilter !== 'all' && tierInfo.tier !== tierFilter) return false
      const resolvedCountry = resolveLibraryProxyCountry(proxy)?.toUpperCase() ?? ''
      if (countryFilter && resolvedCountry !== countryFilter) return false
      if (!q) return true
      const hay = `${proxy.name} ${tierInfo.displayName} ${proxy.type} ${proxy.server} ${proxy.country ?? ''} ${resolvedCountry} ${proxy.last_check?.ip ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
    const rank = (tier: ProxyTier) => (tier === 'residential' ? 0 : tier === 'datacenter' ? 1 : 2)
    return [...list].sort((a, b) => rank(a.tierInfo.tier) - rank(b.tierInfo.tier))
  }, [tierEntries, query, countryFilter, tierFilter])

  const showFilterStrip =
    countryBuckets.length >= 2 || (tierCounts.residential > 0 && tierCounts.datacenter > 0)

  return (
    <>
      <div className="border-b border-line p-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              autoFocus
              className="field field-compact pl-7 text-[12px]"
              placeholder={t('Search name, server or country')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <button
            type="button"
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12px] transition-colors ${
              isDirectActive
                ? 'border-signal/60 bg-raised font-medium text-ink ring-1 ring-signal/20'
                : 'border-line bg-surface/60 text-ink-dim hover:border-line-strong hover:bg-raised hover:text-ink'
            }`}
            onClick={() => void onSelect(null)}
          >
            {isDirectActive ? (
              <Check size={12.5} className="shrink-0 text-ink" />
            ) : (
              <WifiOff size={12.5} className="shrink-0 text-ink-faint" />
            )}
            <span>{t('Direct connection')}</span>
          </button>
        </div>

        {showFilterStrip && (
          <div className="no-scrollbar mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
            {tierCounts.residential > 0 && tierCounts.datacenter > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setTierFilter((prev) => (prev === 'residential' ? 'all' : 'residential'))}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-all ${
                    tierFilter === 'residential'
                      ? 'proxy-tier-resi ring-1 ring-emerald-500/40'
                      : 'bg-surface text-ink-dim hover:bg-raised hover:text-ink'
                  }`}
                >
                  <Home size={10.5} className={tierFilter === 'residential' ? '' : 'text-emerald-500'} />
                  <span>{t('Residential')}</span>
                  <span className="font-mono text-[10px] opacity-75">{tierCounts.residential}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTierFilter((prev) => (prev === 'datacenter' ? 'all' : 'datacenter'))}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-all ${
                    tierFilter === 'datacenter'
                      ? 'proxy-tier-dc ring-1 ring-line-strong'
                      : 'bg-surface text-ink-dim hover:bg-raised hover:text-ink'
                  }`}
                >
                  <Server size={10.5} className="opacity-80" />
                  <span>{t('Datacenter')}</span>
                  <span className="font-mono text-[10px] opacity-75">{tierCounts.datacenter}</span>
                </button>
                {countryBuckets.length >= 2 && <span className="mx-0.5 h-3.5 w-px shrink-0 bg-line" />}
              </>
            )}

            {countryBuckets.length >= 2 && (
              <>
                <button
                  type="button"
                  onClick={() => setCountryFilter(null)}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    countryFilter === null
                      ? 'bg-signal text-signal-fg'
                      : 'bg-surface text-ink-dim hover:bg-raised hover:text-ink'
                  }`}
                >
                  <span>{t('All regions')}</span>
                  <span className="font-mono text-[10px] opacity-75">{libraryProxies.length}</span>
                </button>
                {countryBuckets.map(([code, count]) => {
                  const selected = countryFilter === code
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setCountryFilter((prev) => (prev === code ? null : code))}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'bg-signal text-signal-fg'
                          : 'bg-surface text-ink-dim hover:bg-raised hover:text-ink'
                      }`}
                    >
                      <FlagIcon countryCode={code} size="xs" />
                      <span className="font-mono">{code}</span>
                      <span className="font-mono text-[10px] opacity-75">{count}</span>
                    </button>
                  )
                })}
              </>
            )}
          </div>
        )}
      </div>

      <div className="max-h-[340px] overflow-y-auto p-2">
        {filteredProxies.length > 0 ? (
          <div className={`grid gap-1.5 ${gridClass}`}>
            {filteredProxies.map(({ proxy, tierInfo }) => {
              const active = activeProxyId === proxy.id
              const code = resolveLibraryProxyCountry(proxy)
              const pHealth = proxy.last_check ? readProxyCheck(proxy.last_check, locale) : null
              const dot = !pHealth
                ? null
                : pHealth.tone === 'ok'
                  ? 'bg-ok'
                  : pHealth.tone === 'warn'
                    ? 'bg-warn'
                    : 'bg-danger'

              const isResi = tierInfo.tier === 'residential'
              const tooltip = [
                proxy.name,
                `${formatProtocolBadge(proxy.type)} · ${proxy.server}`,
                proxy.last_check?.reachable && proxy.last_check.ip ? proxy.last_check.ip : null,
                proxy.last_check?.reachable && proxy.last_check.latency_ms != null
                  ? `${proxy.last_check.latency_ms} ms`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')

              return (
                <button
                  key={proxy.id}
                  type="button"
                  title={tooltip}
                  data-active={active ? 'true' : undefined}
                  className={`flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isResi
                      ? 'proxy-card-resi'
                      : active
                        ? 'border-signal/60 bg-raised/90 ring-1 ring-signal/20'
                        : 'border-line/80 bg-surface/40 hover:border-line-strong hover:bg-raised'
                  }`}
                  onClick={() => void onSelect(proxy)}
                >
                  <span className="mt-0.5 flex shrink-0 items-center justify-center">
                    <FlagIcon countryCode={code} size="sm" showFallback />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-center gap-1">
                      <ProxyTierBadge tier={tierInfo.tier} compact />
                      <span className="truncate text-[12px] font-medium text-ink">
                        {tierInfo.displayName}
                      </span>
                      <span className="ml-auto shrink-0 rounded bg-surface px-1 py-px font-mono text-[9px] font-medium text-ink-dim ring-1 ring-line">
                        {formatProtocolBadge(proxy.type)}
                      </span>
                      {active && <Check size={12} className="shrink-0 text-ink" />}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] text-ink-faint">
                      {proxy.last_check?.reachable && proxy.last_check.latency_ms != null ? (
                        <>
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${latencyDotClass(proxy.last_check.latency_ms)}`}
                          />
                          <span
                            className={`shrink-0 font-medium ${latencyToneClass(proxy.last_check.latency_ms)}`}
                          >
                            {`${proxy.last_check.latency_ms} ms`}
                          </span>
                          <span className="truncate opacity-75">{`· ${proxy.server}`}</span>
                        </>
                      ) : proxy.last_check && !proxy.last_check.reachable ? (
                        <>
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
                          <span className="truncate text-danger">
                            {proxy.last_check.error || pHealth?.label}
                          </span>
                        </>
                      ) : (
                        <>
                          {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />}
                          <span className="truncate">{proxy.server}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="px-3 py-6 text-center text-[12px] text-ink-faint">
            {libraryProxies.length === 0 ? t('No library proxies yet') : t('No matching proxies')}
          </p>
        )}
      </div>

      {(showManageLink || (onCheckAllLibrary && libraryProxies.length > 0)) && (
        <div className="flex items-center justify-between gap-2 border-t border-line bg-surface/60 px-2.5 py-1.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-ink-faint">
              {filteredProxies.length}/{libraryProxies.length}
            </span>
            {onCheckAllLibrary && libraryProxies.length > 0 && (
              <button
                type="button"
                disabled={checkingAll}
                onClick={onCheckAllLibrary}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-ink-dim transition-colors hover:bg-raised hover:text-ink disabled:opacity-50"
              >
                <RefreshCw size={11.5} className={checkingAll ? 'animate-spin text-ink' : ''} />
                <span>{checkingAll ? t('Checking…') : t('Check all')}</span>
              </button>
            )}
          </div>
          {showManageLink && (
            <Link
              href="/proxies/"
              onClick={onClose}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium text-ink-dim transition-colors hover:bg-raised hover:text-ink"
            >
              <span>{t('Manage proxy library')}</span>
              <ExternalLink size={12} />
            </Link>
          )}
        </div>
      )}
    </>
  )
}

interface ProxyPickerPopoverProps {
  profile: Profile
  libraryProxies: LibraryProxy[]
  disabled?: boolean
  disabledReason?: string
  busy?: boolean
  rotating?: boolean
  checking?: boolean
  checkingLibrary?: boolean
  onAssignProxy: (proxy: LibraryProxy | null) => Promise<void> | void
  onCheckProxy?: () => void
  onCheckAllLibrary?: () => void
  onRotateSession?: () => void
}

export function ProxyPickerPopover({
  profile,
  libraryProxies,
  disabled = false,
  disabledReason,
  busy = false,
  rotating = false,
  checking = false,
  checkingLibrary = false,
  onAssignProxy,
  onCheckProxy,
  onCheckAllLibrary,
  onRotateSession,
}: ProxyPickerPopoverProps) {
  const { t, locale } = useI18n()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  const matched = useMemo(
    () => matchLibraryProxy(profile.proxy_config, libraryProxies),
    [profile.proxy_config, libraryProxies],
  )

  const hasProxy = !!profile.proxy_config?.server
  const check = profile.proxy_check
  const effectiveCheck = pickNewestProxyCheck(check, matched?.last_check)
  const health = effectiveCheck ? readProxyCheck(effectiveCheck, locale) : null
  const lastExit = profile.last_browser_exit ?? null

  const stickyMeta = useMemo(
    () => parseStickyProxyConfig(profile.proxy_config),
    [profile.proxy_config],
  )
  const canRotate = hasRotatableSession(profile.proxy_config)

  const countryCode = useMemo(() => {
    return (
      normalizeCountryCode(check?.country) ??
      normalizeCountryCode(profile.proxy_config?.country) ??
      extractStickyCountry(profile.proxy_config) ??
      (matched ? resolveLibraryProxyCountry(matched) : null)
    )
  }, [check?.country, profile.proxy_config, matched])

  const displayTitle = matched
    ? matched.name
    : hasProxy
      ? profile.proxy_config?.server?.replace(/^[a-z0-9+.-]+:\/\//i, '') ?? formatProxyString(profile.proxy_config)
      : null

  const tierInfo = useMemo(
    () => (hasProxy ? parseProxyTier(displayTitle, profile.proxy_config) : { tier: null, displayName: '' }),
    [hasProxy, displayTitle, profile.proxy_config],
  )
  const isResi = tierInfo.tier === 'residential'

  const protocolLabel = hasProxy ? formatProtocolBadge(profile.proxy_config?.type ?? matched?.type) : null

  const statusDotClass = !effectiveCheck
    ? null
    : effectiveCheck.reachable
      ? latencyDotClass(effectiveCheck.latency_ms)
      : health?.tone === 'warn'
        ? 'bg-warn'
        : 'bg-danger'

  const secondaryIp = effectiveCheck?.ip ?? lastExit?.ip ?? null

  const { width: popoverWidth } = getPickerLayout(libraryProxies.length)

  async function handleSelect(proxy: LibraryProxy | null) {
    setOpen(false)
    await onAssignProxy(proxy)
  }

  return (
    <div className="flex min-w-0 max-w-[244px] items-center gap-0.5">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || busy || rotating}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((v) => !v)
        }}
        title={
          disabled && disabledReason
            ? disabledReason
            : hasProxy
              ? [
                  formatProxyString(profile.proxy_config),
                  stickyMeta?.session
                    ? `session-${stickyMeta.session}${formatStickyLifetime(stickyMeta) ? ` (${formatStickyLifetime(stickyMeta)})` : ''}`
                    : null,
                  health ? health.detail : null,
                  lastExit
                    ? `${t('Last successful launch IP')}: ${lastExit.ip}${lastExit.previous_proxy ? ` (${t('Proxy changed since this launch')})` : ''}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : lastExit
                ? `${t('Last successful launch IP')}: ${lastExit.ip}`
                : t('Click to assign proxy')
        }
        className={`group/proxy flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors ${
          isResi ? 'proxy-trigger-resi' : ''
        } ${
          disabled
            ? 'cursor-not-allowed opacity-65'
            : isResi
              ? 'active:scale-[0.99]'
              : 'hover:bg-raised active:scale-[0.99]'
        }`}
      >
        {busy ? (
          <LoaderCircle size={13} className="shrink-0 animate-spin text-ink-faint" />
        ) : hasProxy ? (
          <FlagIcon countryCode={countryCode} size="sm" showFallback />
        ) : (
          <WifiOff size={13} className="shrink-0 text-ink-faint/70" />
        )}

        <div className="min-w-0 flex-1 leading-tight">
          {hasProxy ? (
            <>
              <div className="flex items-center gap-1">
                <ProxyTierBadge tier={tierInfo.tier} compact />
                <span className="truncate text-[12.5px] font-medium text-ink">
                  {tierInfo.displayName}
                </span>
                {protocolLabel && (
                  <span className="shrink-0 rounded bg-raised px-1 py-px font-mono text-[9.5px] font-medium text-ink-dim">
                    {protocolLabel}
                  </span>
                )}
              </div>
              {checking ? (
                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-faint">
                  <LoaderCircle size={10} className="animate-spin" />
                  <span>{t('Checking…')}</span>
                </div>
              ) : effectiveCheck?.reachable && effectiveCheck.latency_ms != null ? (
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-ink-faint">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass}`} />
                  <span className={`shrink-0 font-medium ${latencyToneClass(effectiveCheck.latency_ms)}`}>
                    {`${effectiveCheck.latency_ms} ms`}
                  </span>
                  {secondaryIp && (
                    <span className="truncate opacity-75">{`· ${secondaryIp}`}</span>
                  )}
                </div>
              ) : health ? (
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-faint">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass}`} />
                  <span
                    className={`truncate font-mono ${
                      effectiveCheck && !effectiveCheck.reachable ? 'text-danger' : ''
                    }`}
                  >
                    {effectiveCheck?.reachable
                      ? secondaryIp || health.label
                      : effectiveCheck?.error || health.label}
                  </span>
                </div>
              ) : lastExit ? (
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-faint">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      lastExit.previous_proxy ? 'bg-warn' : 'bg-ok/80'
                    }`}
                  />
                  <span className="truncate font-mono">{lastExit.ip}</span>
                </div>
              ) : matched ? (
                <div className="mt-0.5 truncate font-mono text-[11px] text-ink-faint">
                  {matched.server}
                </div>
              ) : null}
            </>
          ) : (
            <span className="text-[12.5px] text-ink-faint">{t('Direct connection')}</span>
          )}
        </div>

        {!disabled && (
          <ChevronDown
            size={12}
            className="shrink-0 text-ink-faint opacity-0 transition-opacity group-hover/proxy:opacity-100"
          />
        )}
      </button>

      {hasProxy && canRotate && onRotateSession && !disabled && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onRotateSession()
          }}
          disabled={rotating || checking || busy}
          title={t('Rotate sticky session IP & check')}
          aria-label={t('Rotate sticky session IP & check')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink disabled:opacity-40"
        >
          {rotating ? <LoaderCircle size={12} className="animate-spin text-ink" /> : <Dices size={12.5} />}
        </button>
      )}

      {hasProxy && onCheckProxy && !disabled && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onCheckProxy()
          }}
          disabled={checking || rotating}
          title={t('Check proxy')}
          aria-label={t('Check proxy')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink disabled:opacity-40"
        >
          <RefreshCw size={12} className={checking ? 'animate-spin text-ink' : ''} />
        </button>
      )}

      <InlinePopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        width={popoverWidth}
        align="start"
      >
        {open && (
          <ProxyGridPickerPanel
            libraryProxies={libraryProxies}
            activeProxyId={matched?.id ?? null}
            isDirectActive={!hasProxy}
            showManageLink
            checkingAll={checkingLibrary}
            onCheckAllLibrary={onCheckAllLibrary}
            onSelect={handleSelect}
            onClose={() => setOpen(false)}
          />
        )}
      </InlinePopover>
    </div>
  )
}

interface BulkProxyPickerPopoverProps {
  libraryProxies: LibraryProxy[]
  disabled?: boolean
  busy?: boolean
  checkingLibrary?: boolean
  onCheckAllLibrary?: () => void
  onSelect: (proxy: LibraryProxy | null) => Promise<void> | void
}

export function BulkProxyPickerPopover({
  libraryProxies,
  disabled = false,
  busy = false,
  checkingLibrary = false,
  onCheckAllLibrary,
  onSelect,
}: BulkProxyPickerPopoverProps) {
  const { t } = useI18n()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  const { width: popoverWidth } = getPickerLayout(libraryProxies.length)

  async function handleChoose(proxy: LibraryProxy | null) {
    setOpen(false)
    await onSelect(proxy)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || busy}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((v) => !v)
        }}
        className="btn btn-default h-7 text-[12px]"
      >
        {busy && <LoaderCircle size={12} className="animate-spin" />}
        <span>{t('Assign proxy')}</span>
        <ChevronDown size={12} className="text-ink-faint" />
      </button>

      <InlinePopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        width={popoverWidth}
        align="start"
      >
        {open && (
          <ProxyGridPickerPanel
            libraryProxies={libraryProxies}
            checkingAll={checkingLibrary}
            onCheckAllLibrary={onCheckAllLibrary}
            onSelect={handleChoose}
            onClose={() => setOpen(false)}
          />
        )}
      </InlinePopover>
    </>
  )
}
