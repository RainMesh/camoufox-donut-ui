'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Home,
  ListOrdered,
  LoaderCircle,
  Lock,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react'

import { BatchProxyChecks } from '@/components/batch-proxy-checks'
import { EmptyState } from '@/components/empty-state'
import { FlagIcon } from '@/components/flag-icon'
import { useI18n } from '@/components/i18n-provider'
import { Modal } from '@/components/modal'
import { ProxyAssignment } from '@/components/proxy-assignment'
import { ProxyForm } from '@/components/proxy-form'
import { ProxyImport } from '@/components/proxy-import'
import { ProxySequenceAssignment } from '@/components/proxy-sequence-assignment'
import { ProxyTierBadge } from '@/components/proxy-tier-badge'
import { ResidentialProxyGeneratorModal } from '@/components/residential-proxy-generator'
import { useToast } from '@/components/toast'
import {
  isStaleWrite,
  profilesAPI,
  proxiesAPI,
  readProxyCheck,
  type LibraryProxy,
  type Profile,
} from '@/lib/api'
import {
  formatProtocolBadge,
  matchLibraryProxy,
  resolveLibraryProxyCountry,
} from '@/lib/flag-utils'
import { parseProxyTier, type ProxyTier } from '@/lib/proxy-tier'

export default function ProxiesPage() {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [proxies, setProxies] = useState<LibraryProxy[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [countryFilter, setCountryFilter] = useState<string | null>(null)
  const [tierFilter, setTierFilter] = useState<'all' | 'residential' | 'datacenter'>('all')
  const [protocolFilter, setProtocolFilter] = useState<string>('all')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [form, setForm] = useState<{ proxy: LibraryProxy | null } | null>(null)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [sequenceOpen, setSequenceOpen] = useState(false)
  const [assigning, setAssigning] = useState<LibraryProxy | null>(null)
  const [deleting, setDeleting] = useState<LibraryProxy | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteStale, setDeleteStale] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [batchTargets, setBatchTargets] = useState<LibraryProxy[] | null>(null)
  const mounted = useRef(true)
  const [checking, setChecking] = useState<Set<string>>(new Set())

  const loadProfilesUsage = useCallback(async () => {
    try {
      const collected: Profile[] = []
      for (let page = 1; page <= 50; page += 1) {
        const res = await profilesAPI.getProfiles({ page, per_page: 100 })
        collected.push(...res.profiles)
        if (!res.has_next) break
      }
      if (mounted.current) setProfiles(collected)
    } catch {
      // Usage count is supplemental context.
    }
  }, [])

  const load = useCallback(async () => {
    try {
      const data = await proxiesAPI.list()
      if (!mounted.current) return data
      setProxies(data)
      setError(null)
      return data
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : String(err))
      return null
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
    void loadProfilesUsage()
    return () => {
      mounted.current = false
    }
  }, [load, loadProfilesUsage])

  const usageByProxy = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const profile of profiles) {
      if (!profile.proxy_config?.server) continue
      const matched = matchLibraryProxy(profile.proxy_config, proxies)
      if (!matched) continue
      const list = map.get(matched.id) ?? []
      list.push(profile.name)
      map.set(matched.id, list)
    }
    return map
  }, [profiles, proxies])

  const countryFacets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const proxy of proxies) {
      const code = resolveLibraryProxyCountry(proxy)
      if (code) counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [proxies])

  const tierCounts = useMemo(() => {
    let residential = 0
    let datacenter = 0
    for (const proxy of proxies) {
      const { tier } = parseProxyTier(proxy.name, proxy)
      if (tier === 'residential') residential += 1
      else if (tier === 'datacenter') datacenter += 1
    }
    return { residential, datacenter }
  }, [proxies])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = proxies.filter((proxy) => {
      const tierInfo = parseProxyTier(proxy.name, proxy)
      if (tierFilter !== 'all' && tierInfo.tier !== tierFilter) return false
      const resolvedCode = resolveLibraryProxyCountry(proxy)
      if (countryFilter && resolvedCode !== countryFilter) return false
      if (protocolFilter !== 'all' && proxy.type.toLowerCase() !== protocolFilter) return false
      if (!q) return true
      const hay = `${proxy.name} ${tierInfo.displayName} ${proxy.type} ${proxy.server} ${proxy.country ?? ''} ${resolvedCode ?? ''} ${proxy.last_check?.ip ?? ''}`.toLowerCase()
      return hay.includes(q)
    })
    const rank = (tier: ProxyTier) => (tier === 'residential' ? 0 : tier === 'datacenter' ? 1 : 2)
    return [...list].sort(
      (a, b) => rank(parseProxyTier(a.name, a).tier) - rank(parseProxyTier(b.name, b).tier),
    )
  }, [proxies, search, countryFilter, tierFilter, protocolFilter])

  function upsert(proxy: LibraryProxy) {
    if (!mounted.current) return
    setProxies((current) =>
      current.some((item) => item.id === proxy.id)
        ? current.map((item) => (item.id === proxy.id ? proxy : item))
        : [proxy, ...current],
    )
  }

  const selectedProxies = proxies.filter((proxy) => selected.has(proxy.id))
  const batchCandidates = selectedProxies.length ? selectedProxies : shown
  const allShownSelected = shown.length > 0 && shown.every((proxy) => selected.has(proxy.id))

  function markChecking(id: string, active: boolean) {
    if (!mounted.current) return
    setChecking((current) => {
      const next = new Set(current)
      if (active) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleShown() {
    setSelected((current) => {
      const next = new Set(current)
      for (const proxy of shown) {
        if (allShownSelected) next.delete(proxy.id)
        else next.add(proxy.id)
      }
      return next
    })
  }

  async function copyServer(proxy: LibraryProxy) {
    try {
      await navigator.clipboard.writeText(`${proxy.type}://${proxy.server}`)
      setCopiedId(proxy.id)
      setTimeout(() => {
        if (mounted.current) setCopiedId((curr) => (curr === proxy.id ? null : curr))
      }, 1500)
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  async function check(proxy: LibraryProxy) {
    if (checking.has(proxy.id)) return
    setChecking((current) => new Set(current).add(proxy.id))
    try {
      const checked = await proxiesAPI.check(proxy.id)
      upsert(checked)
      const health = checked.last_check ? readProxyCheck(checked.last_check, locale) : null
      toast(
        health?.tone === 'danger' ? 'error' : 'ok',
        t('Proxy check completed'),
        `${proxy.name}: ${health?.label ?? t('Not checked')}`,
      )
    } catch (err) {
      toast('error', t('Could not check proxy'), t(err instanceof Error ? err.message : String(err)))
      await load()
    } finally {
      setChecking((current) => {
        const next = new Set(current)
        next.delete(proxy.id)
        return next
      })
    }
  }

  async function reloadDraft() {
    const data = await load()
    if (!data || !form?.proxy) return
    const proxy = data.find((item) => item.id === form.proxy?.id)
    if (proxy) setForm({ proxy })
    else {
      setForm(null)
      toast('error', t('This library proxy no longer exists.'))
    }
  }

  async function remove() {
    if (!deleting || deleteBusy || deleteStale) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      await proxiesAPI.remove(deleting.id, deleting.row_version)
      setProxies((current) => current.filter((proxy) => proxy.id !== deleting.id))
      setSelected((current) => {
        const next = new Set(current)
        next.delete(deleting.id)
        return next
      })
      toast('ok', t('Library proxy deleted'), deleting.name)
      setDeleting(null)
    } catch (err) {
      setDeleteStale(isStaleWrite(err))
      setDeleteError(
        isStaleWrite(err)
          ? t('This proxy changed elsewhere. Reload and review it before deleting.')
          : t(err instanceof Error ? err.message : String(err)),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  async function reloadDelete() {
    const data = await load()
    if (!data || !deleting) return
    const latest = data.find((item) => item.id === deleting.id)
    setDeleting(latest ?? null)
    setDeleteError(null)
    setDeleteStale(false)
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 flex min-h-[54px] flex-wrap items-center gap-2.5 border-b border-line bg-canvas/90 px-5 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <h1 className="text-[15px] font-semibold tracking-tight text-ink">{t('Proxy library')}</h1>
          <span className="rounded-full bg-raised px-2 py-0.5 font-mono text-[11px] font-medium text-ink-dim">
            {shown.length}
          </span>
        </div>

        <div className="relative ml-1 min-w-[180px] flex-1 max-w-[280px]">
          <Search
            size={13}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            className="field field-compact pl-8 pr-7 text-[12.5px]"
            aria-label={t('Search library proxies')}
            placeholder={t('Search name, server or country')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={t('Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-faint hover:text-ink"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <select
          className="field field-compact w-[116px] text-[12.5px]"
          value={protocolFilter}
          onChange={(event) => setProtocolFilter(event.target.value)}
          aria-label={t('Filter by protocol')}
        >
          <option value="all">{t('All protocols')}</option>
          <option value="socks5">SOCKS5</option>
          <option value="http">HTTP</option>
          <option value="https">HTTPS</option>
          <option value="socks4">SOCKS4</option>
        </select>

        <div className="ml-auto flex max-w-full flex-wrap items-center gap-1.5">
          <button
            className="btn btn-default h-[32px] text-[12.5px]"
            disabled={loading || !!error || !batchCandidates.length || checking.size > 0 || !!batchTargets}
            onClick={() => setBatchTargets([...batchCandidates])}
          >
            <RefreshCw size={12.5} aria-hidden="true" />
            {selectedProxies.length > 0
              ? t('Check ({count})', { count: selectedProxies.length })
              : t('Batch check')}
          </button>
          <button
            className="btn btn-default h-[32px] text-[12.5px]"
            onClick={() => setSequenceOpen(true)}
            title={t('Assign proxy list')}
          >
            <ListOrdered size={13} aria-hidden="true" />
            {t('Assign proxy list')}
          </button>
          <button
            className="btn btn-default h-[32px] text-[12.5px]"
            onClick={() => setGeneratorOpen(true)}
            title={t('Residential sticky proxy generator')}
          >
            <Sparkles size={12.5} aria-hidden="true" />
            {t('Residential generator')}
          </button>
          <button
            className="btn btn-default h-[32px] text-[12.5px]"
            onClick={() => setImporting(true)}
          >
            <Upload size={12.5} aria-hidden="true" />
            {t('Import')}
          </button>
          <button
            className="btn btn-primary h-[32px] text-[12.5px]"
            onClick={() => setForm({ proxy: null })}
          >
            <Plus size={14} strokeWidth={2.25} aria-hidden="true" />
            {t('New proxy')}
          </button>
        </div>
      </header>

      {/* Tier & Country Quick-Filter Chips with Offline SVG Flags */}
      {(countryFacets.length > 0 || (tierCounts.residential > 0 && tierCounts.datacenter > 0)) && (
        <div
          aria-label={t('Filter by country')}
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-line bg-surface/50 px-5 py-2"
        >
          {tierCounts.residential > 0 && tierCounts.datacenter > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setTierFilter((prev) => (prev === 'residential' ? 'all' : 'residential'))
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-all ${
                  tierFilter === 'residential'
                    ? 'proxy-tier-resi ring-1 ring-emerald-500/40'
                    : 'text-ink-dim hover:bg-raised hover:text-ink'
                }`}
              >
                <Home size={11.5} className={tierFilter === 'residential' ? '' : 'text-emerald-500'} />
                <span>{t('Residential')}</span>
                <span className="font-mono text-[11px] opacity-75">{tierCounts.residential}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setTierFilter((prev) => (prev === 'datacenter' ? 'all' : 'datacenter'))
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-all ${
                  tierFilter === 'datacenter'
                    ? 'proxy-tier-dc ring-1 ring-line-strong'
                    : 'text-ink-dim hover:bg-raised hover:text-ink'
                }`}
              >
                <Server size={11.5} className="opacity-80" />
                <span>{t('Datacenter')}</span>
                <span className="font-mono text-[11px] opacity-75">{tierCounts.datacenter}</span>
              </button>
              {countryFacets.length > 0 && <span className="mx-1 h-4 w-px shrink-0 bg-line" />}
            </>
          )}

          <button
            type="button"
            onClick={() => setCountryFilter(null)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              countryFilter === null
                ? 'bg-signal text-signal-fg shadow-xs'
                : 'text-ink-dim hover:bg-raised hover:text-ink'
            }`}
          >
            <span>{t('All regions')}</span>
            <span className={`font-mono text-[11px] ${countryFilter === null ? 'opacity-75' : 'text-ink-faint'}`}>
              {proxies.length}
            </span>
          </button>

          {countryFacets.map(([code, count]) => {
            const active = countryFilter === code
            return (
              <button
                key={code}
                type="button"
                onClick={() => setCountryFilter(active ? null : code)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'bg-signal text-signal-fg shadow-xs'
                    : 'text-ink-dim hover:bg-raised hover:text-ink'
                }`}
              >
                <FlagIcon countryCode={code} size="xs" />
                <span className="font-mono uppercase">{code}</span>
                <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-ink-faint'}`}>
                  {count}
                </span>
              </button>
            )
          })}

          {(countryFilter !== null || tierFilter !== 'all' || protocolFilter !== 'all' || search.trim()) && (
            <button
              type="button"
              onClick={() => {
                setCountryFilter(null)
                setTierFilter('all')
                setProtocolFilter('all')
                setSearch('')
              }}
              className="ml-auto shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-ink-dim hover:bg-raised hover:text-ink"
            >
              {t('Clear filters')}
            </button>
          )}
        </div>
      )}

      {/* Selection Bar (only visible when rows are checked) */}
      {selectedProxies.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-raised/70 px-5 py-2">
          <span className="rounded-full bg-signal px-2.5 py-0.5 text-[11.5px] font-medium text-signal-fg">
            {t('Selected proxies: {count}', { count: selectedProxies.length })}
          </span>
          <button
            className="btn btn-default h-7 text-[12px]"
            disabled={checking.size > 0 || !!batchTargets}
            onClick={() => setBatchTargets([...selectedProxies])}
          >
            <RefreshCw size={12} />
            {t('Batch check')}
          </button>
          <button
            className="btn btn-ghost ml-auto h-7 text-[12px]"
            onClick={() => setSelected(new Set())}
          >
            {t('Clear selection')}
          </button>
        </div>
      )}

      {error ? (
        <EmptyState
          icon={<Network size={18} />}
          title={t('Cannot load proxy library')}
          body={t(error)}
          action={
            <button className="btn btn-default" onClick={load}>
              {t('Retry')}
            </button>
          }
        />
      ) : loading ? (
        <p className="px-5 py-8 text-ink-faint" role="status">
          {t('Loading…')}
        </p>
      ) : !proxies.length ? (
        <EmptyState
          icon={<Network size={18} />}
          title={t('No library proxies yet')}
          body={t(
            'Add a named proxy or import a list. Profiles can still use their own manually configured proxies.',
          )}
          action={
            <div className="flex items-center gap-2">
              <button className="btn btn-default" onClick={() => setImporting(true)}>
                <Upload size={13} />
                {t('Import')}
              </button>
              <button className="btn btn-primary" onClick={() => setForm({ proxy: null })}>
                <Plus size={14} />
                {t('Create a proxy')}
              </button>
            </div>
          }
        />
      ) : !shown.length ? (
        <EmptyState
          icon={<Search size={18} />}
          title={t('No matching proxies')}
          body={t('Try a different name, server or country.')}
          action={
            <button
              className="btn btn-default"
              onClick={() => {
                setSearch('')
                setCountryFilter(null)
                setTierFilter('all')
                setProtocolFilter('all')
              }}
            >
              {t('Clear filters')}
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto px-5 py-3">
          <table className="donut-table min-w-[820px] text-left">
            <thead>
              <tr>
                <th className="w-10 pl-3 pr-2">
                  <input
                    type="checkbox"
                    className="accent-signal"
                    aria-label={t('Select all visible proxies')}
                    checked={allShownSelected}
                    ref={(node) => {
                      if (node) {
                        node.indeterminate =
                          !allShownSelected && shown.some((proxy) => selected.has(proxy.id))
                      }
                    }}
                    onChange={toggleShown}
                  />
                </th>
                <th className="px-3">{t('Name')}</th>
                <th className="w-[106px] px-3">{t('Protocol')}</th>
                <th className="px-3">{t('Server')}</th>
                <th className="px-3">{t('Status')}</th>
                <th className="w-[104px] whitespace-nowrap px-3 text-center">{t('Profiles')}</th>
                <th className="w-[152px] pl-3 pr-3 text-right">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((proxy, index) => {
                const health = proxy.last_check ? readProxyCheck(proxy.last_check, locale) : null
                const busy = checking.has(proxy.id)
                const countryCode = resolveLibraryProxyCountry(proxy)
                const tierInfo = parseProxyTier(proxy.name, proxy)
                const isResi = tierInfo.tier === 'residential'
                const usedBy = usageByProxy.get(proxy.id) ?? []
                const isSelected = selected.has(proxy.id)
                const hasAuth = !!proxy.username || proxy.has_password
                const authTooltip = proxy.username
                  ? `${proxy.username}${proxy.has_password ? ` · ${t('Password stored')}` : ''}`
                  : proxy.has_password
                    ? t('Password stored')
                    : ''

                const statusDot = !health
                  ? 'bg-ink-faint/50'
                  : health.tone === 'ok'
                    ? 'bg-ok'
                    : health.tone === 'danger'
                      ? 'bg-danger'
                      : 'bg-warn'

                const statusToneClass = !health
                  ? 'text-ink-faint'
                  : health.tone === 'ok'
                    ? 'text-ok'
                    : health.tone === 'danger'
                      ? 'text-danger'
                      : 'text-warn'

                const checkTooltip = health
                  ? [
                      health.label,
                      proxy.last_check?.ip ? `IP: ${proxy.last_check.ip}` : null,
                      proxy.last_check?.country ? `${t('Country')}: ${proxy.last_check.country}` : null,
                      proxy.last_check?.checked_at
                        ? new Date(proxy.last_check.checked_at).toLocaleString(locale)
                        : null,
                      health.detail,
                    ]
                      .filter(Boolean)
                      .join('\n')
                  : t('Not checked')

                return (
                  <tr
                    key={proxy.id}
                    data-selected={isSelected ? 'true' : undefined}
                    className="row-in group"
                    style={{ animationDelay: `${Math.min(index, 12) * 10}ms` }}
                  >
                    <td className="relative py-2.5 pl-3 pr-2">
                      {isResi && (
                        <span
                          className="absolute bottom-1.5 left-0.5 top-1.5 w-[3px] rounded-full bg-emerald-400"
                          aria-hidden
                        />
                      )}
                      <input
                        type="checkbox"
                        className="accent-signal"
                        aria-label={t('Select proxy {name}', { name: proxy.name })}
                        checked={isSelected}
                        onChange={() => toggleSelected(proxy.id)}
                      />
                    </td>

                    <td className="max-w-[260px] px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <FlagIcon countryCode={countryCode} size="md" showFallback />
                        <div className="min-w-0 leading-tight">
                          <div className="flex items-center gap-1.5">
                            <ProxyTierBadge tier={tierInfo.tier} />
                            <button
                              type="button"
                              onClick={() => setForm({ proxy })}
                              className="block max-w-full truncate text-left text-[13px] font-medium text-ink hover:underline"
                            >
                              {tierInfo.displayName}
                            </button>
                          </div>
                          {countryCode && (
                            <span className="font-mono text-[10.5px] uppercase text-ink-faint">
                              {countryCode}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="rounded-md bg-raised px-2 py-0.5 font-mono text-[11px] font-medium text-ink-dim">
                          {formatProtocolBadge(proxy.type)}
                        </span>
                        {hasAuth && (
                          <span
                            title={authTooltip}
                            className="inline-flex text-ink-faint"
                            aria-label={authTooltip}
                          >
                            <Lock size={12} />
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="max-w-[240px] px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="truncate font-mono text-[12px] text-ink-dim"
                          title={`${proxy.type}://${proxy.server}`}
                        >
                          {proxy.server}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyServer(proxy)}
                          title={t('Copy proxy address')}
                          aria-label={t('Copy proxy address')}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-faint opacity-0 transition-opacity hover:bg-raised hover:text-ink group-hover:opacity-100"
                        >
                          {copiedId === proxy.id ? (
                            <Check size={12} className="text-ok" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                    </td>

                    <td className="max-w-[220px] px-3 py-2.5">
                      {busy ? (
                        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-dim">
                          <LoaderCircle size={12} className="animate-spin" />
                          {t('Checking…')}
                        </span>
                      ) : health ? (
                        <div className="leading-tight" title={checkTooltip}>
                          <div className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${statusToneClass}`}>
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot}`} />
                            <span className="truncate">
                              {proxy.last_check?.reachable && proxy.last_check.latency_ms != null
                                ? `${proxy.last_check.latency_ms} ms`
                                : health.label}
                            </span>
                          </div>
                          {proxy.last_check?.ip && (
                            <div className="mt-0.5 truncate font-mono text-[11px] text-ink-faint">
                              {proxy.last_check.ip}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint">
                          <span className="h-1.5 w-1.5 rounded-full bg-ink-faint/40" />
                          {t('Not checked')}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-center">
                      <span
                        className={`inline-flex min-w-[24px] items-center justify-center rounded-full px-2 py-0.5 font-mono text-[11.5px] ${
                          usedBy.length > 0
                            ? 'bg-raised font-medium text-ink'
                            : 'text-ink-faint'
                        }`}
                        title={usedBy.length > 0 ? usedBy.join(', ') : undefined}
                      >
                        {usedBy.length}
                      </span>
                    </td>

                    <td className="py-2.5 pl-2 pr-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          className="btn btn-ghost h-7 w-7 p-0"
                          onClick={() => check(proxy)}
                          disabled={busy}
                          title={t('Check {name}', { name: proxy.name })}
                          aria-label={t('Check {name}', { name: proxy.name })}
                        >
                          {busy ? (
                            <LoaderCircle size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
                          ) : (
                            <RefreshCw size={13} aria-hidden="true" />
                          )}
                        </button>
                        <button
                          className="btn btn-ghost h-7 w-7 p-0"
                          disabled={busy}
                          onClick={() => setAssigning(proxy)}
                          title={t('Assign {name}', { name: proxy.name })}
                          aria-label={t('Assign {name}', { name: proxy.name })}
                        >
                          <UserPlus size={13} aria-hidden="true" />
                        </button>
                        <button
                          className="btn btn-ghost h-7 w-7 p-0"
                          disabled={busy}
                          title={t('Edit {name}', { name: proxy.name })}
                          aria-label={t('Edit {name}', { name: proxy.name })}
                          onClick={() => setForm({ proxy })}
                        >
                          <Pencil size={13} aria-hidden="true" />
                        </button>
                        <button
                          className="btn btn-ghost h-7 w-7 p-0 hover:text-danger"
                          disabled={busy}
                          title={t('Delete {name}', { name: proxy.name })}
                          aria-label={t('Delete {name}', { name: proxy.name })}
                          onClick={() => {
                            setDeleteError(null)
                            setDeleteStale(false)
                            setDeleting(proxy)
                          }}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {batchTargets && (
        <BatchProxyChecks
          targets={batchTargets}
          onClose={() => {
            setBatchTargets(null)
            if (!checking.size) void load()
          }}
          onChecked={upsert}
          onChecking={markChecking}
        />
      )}
      {form && (
        <ProxyForm
          key={`${form.proxy?.id ?? 'new'}:${form.proxy?.row_version ?? 0}`}
          proxy={form.proxy}
          onClose={() => setForm(null)}
          onReload={reloadDraft}
          onSaved={(proxy) => {
            upsert(proxy)
            setForm(null)
            toast('ok', t('Library proxy saved'), proxy.name)
          }}
        />
      )}
      {importing && <ProxyImport onClose={() => setImporting(false)} onImported={load} />}
      <ResidentialProxyGeneratorModal
        open={generatorOpen}
        profiles={profiles}
        onClose={() => setGeneratorOpen(false)}
        onCreated={(created, checkNow) => {
          setProxies((current) => [...created, ...current])
          if (checkNow && created.length > 0) {
            setBatchTargets(created)
          }
        }}
      />
      {sequenceOpen && (
        <ProxySequenceAssignment
          onClose={() => {
            setSequenceOpen(false)
            void loadProfilesUsage()
          }}
        />
      )}
      {assigning && (
        <ProxyAssignment
          proxy={assigning}
          onClose={() => {
            setAssigning(null)
            void load()
            void loadProfilesUsage()
          }}
        />
      )}

      <Modal
        open={!!deleting}
        title={t('Delete library proxy')}
        width={460}
        onClose={() => {
          if (!deleteBusy) setDeleting(null)
        }}
        footer={
          <>
            <button
              className="btn btn-default"
              onClick={() => setDeleting(null)}
              disabled={deleteBusy}
            >
              {t('Cancel')}
            </button>
            <button
              className="btn btn-danger"
              onClick={remove}
              disabled={deleteBusy || deleteStale}
            >
              {deleteBusy ? t('Deleting…') : t('Delete')}
            </button>
          </>
        }
      >
        <p>{t('Delete "{name}" from the library?', { name: deleting?.name })}</p>
        <p className="mt-1 break-all font-mono text-ink-dim">
          {deleting && `${deleting.type}://${deleting.server}`}
        </p>
        <p className="mt-3 text-ink-dim">
          {t(
            'Existing profiles keep their copied proxy settings. Only this reusable library entry is removed.',
          )}
        </p>
        {deleteError && (
          <div className="mt-3" role="alert">
            <p className="text-danger">{deleteError}</p>
            {deleteStale && (
              <button className="btn btn-default mt-2" onClick={reloadDelete}>
                {t('Reload saved proxy')}
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
