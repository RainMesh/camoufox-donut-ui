'use client'

import { useEffect, useMemo, useState } from 'react'
import { Dices, Eye, EyeOff, LoaderCircle, Sparkles } from 'lucide-react'
import { FlagIcon } from '@/components/flag-icon'
import { useI18n } from '@/components/i18n-provider'
import { Modal } from '@/components/modal'
import { useToast } from '@/components/toast'
import { profilesAPI, proxiesAPI, type LibraryProxy, type Profile } from '@/lib/api'
import { COMMON_COUNTRIES, normalizeCountryCode, parseQuickProxyLine } from '@/lib/flag-utils'
import {
  B2PROXY_SESS_TIMES,
  buildStickyCredential,
  extractResidentialTemplates,
  generateSessionId,
  parseStickyCredential,
  parseStickyProxyConfig,
  STICKY_LIFETIMES,
  type ResidentialSourceTemplate,
} from '@/lib/sticky-proxy'

interface Props {
  open: boolean
  profiles?: Profile[]
  initialProfile?: Profile | null
  showCheckAfterToggle?: boolean
  onClose: () => void
  onCreated: (created: LibraryProxy[], checkNow: boolean) => void
}

function buildDefaultPrefix(
  server: string,
  country: string,
  location: string,
  format: 'b2proxy' | 'iproyal',
): string {
  const host = server.split(':')[0].toLowerCase()
  const provider =
    host.includes('bestgo') || host.includes('b2proxy')
      ? 'B2Proxy'
      : host.includes('iproyal')
        ? 'IPRoyal'
        : host.includes('brightdata') || host.includes('luminati')
          ? 'BrightData'
          : host.includes('oxylabs')
            ? 'Oxylabs'
            : host.includes('smartproxy') || host.includes('decodo')
              ? 'Decodo'
              : format === 'b2proxy'
                ? 'B2Proxy'
                : 'Resi'
  const cc = (normalizeCountryCode(country) ?? country.trim()).toUpperCase()
  const cleanLoc = location.trim()
  return [provider, cc || null, cleanLoc ? cleanLoc[0].toUpperCase() + cleanLoc.slice(1) : null]
    .filter(Boolean)
    .join('-')
}

export function ResidentialProxyGeneratorModal({
  open,
  profiles: propProfiles,
  initialProfile = null,
  showCheckAfterToggle = true,
  onClose,
  onCreated,
}: Props) {
  const { t, locale } = useI18n()
  const toast = useToast()

  const [loadedProfiles, setLoadedProfiles] = useState<Profile[]>([])
  const [format, setFormat] = useState<'b2proxy' | 'iproyal'>('b2proxy')
  const [type, setType] = useState('http')
  const [server, setServer] = useState('')
  const [username, setUsername] = useState('')
  const [basePassword, setBasePassword] = useState('')
  const [zone, setZone] = useState('custom')
  const [showPassword, setShowPassword] = useState(false)
  const [country, setCountry] = useState('JP')
  const [stateOrCity, setStateOrCity] = useState('Tokyo')
  const [lifetime, setLifetime] = useState('180')
  const [extras, setExtras] = useState<string[]>([])
  const [count, setCount] = useState(1)
  const [namePrefix, setNamePrefix] = useState('')
  const [customNameTouched, setCustomNameTouched] = useState(false)
  const [checkAfter, setCheckAfter] = useState(true)
  const [seed, setSeed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const effectiveProfiles = propProfiles ?? loadedProfiles

  useEffect(() => {
    if (!open || propProfiles) return
    let active = true
    ;(async () => {
      try {
        const collected: Profile[] = []
        for (let page = 1; page <= 20; page += 1) {
          const res = await profilesAPI.getProfiles({ page, per_page: 100 })
          collected.push(...res.profiles)
          if (!res.has_next) break
        }
        if (active) setLoadedProfiles(collected)
      } catch {
        // Optional helper context
      }
    })()
    return () => {
      active = false
    }
  }, [open, propProfiles])

  const templates = useMemo(
    () => extractResidentialTemplates(effectiveProfiles),
    [effectiveProfiles],
  )

  function applyTemplate(tpl: ResidentialSourceTemplate) {
    const loc = tpl.format === 'b2proxy' ? tpl.sampleState || tpl.sampleCity : tpl.sampleCity || tpl.sampleState
    setFormat(tpl.format)
    setType(tpl.type)
    setServer(tpl.server)
    setUsername(tpl.username)
    setBasePassword(tpl.basePassword)
    setZone(tpl.zone || 'custom')
    setCountry(tpl.format === 'b2proxy' ? (tpl.sampleCountry || 'JP').toUpperCase() : (tpl.sampleCountry || 'jp').toLowerCase())
    setStateOrCity(loc || '')
    setLifetime(tpl.sampleLifetime || (tpl.format === 'b2proxy' ? '180' : '168h'))
    setExtras(tpl.sampleExtras)
    setCustomNameTouched(false)
    setNamePrefix(buildDefaultPrefix(tpl.server, tpl.sampleCountry || 'JP', loc || '', tpl.format))
    setError(null)
  }

  function switchFormat(next: 'b2proxy' | 'iproyal') {
    if (next === format) return
    setFormat(next)
    setCustomNameTouched(false)
    if (next === 'b2proxy') {
      setCountry((c) => (c || 'JP').toUpperCase())
      setLifetime((l) => (/^\d+$/.test(l) ? l : '180'))
      if (!zone) setZone('custom')
    } else {
      setCountry((c) => (c || 'jp').toLowerCase())
      setLifetime((l) => (/^\d+[mh]$/.test(l) ? l : '168h'))
    }
    setSeed((s) => s + 1)
  }

  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null)
    setProgress(null)
    setShowPassword(false)
    setCount(1)
    setSeed((s) => s + 1)

    if (initialProfile?.proxy_config?.server) {
      const cfg = initialProfile.proxy_config
      const parsed = parseStickyProxyConfig(cfg)
      const nextFormat: 'b2proxy' | 'iproyal' = parsed?.style === 'underscore' ? 'iproyal' : 'b2proxy'
      const nextType = (cfg.type || 'http').toLowerCase()
      const nextServer = (cfg.server ?? '').trim()
      const rawCountry =
        parsed?.country ||
        normalizeCountryCode(initialProfile.proxy_check?.country) ||
        normalizeCountryCode(cfg.country) ||
        'jp'
      const nextCountry = nextFormat === 'b2proxy' ? rawCountry.toUpperCase() : rawCountry.toLowerCase()
      const nextLoc = nextFormat === 'b2proxy' ? (parsed?.state || parsed?.city || '') : (parsed?.city || '')

      setFormat(nextFormat)
      setType(nextType)
      setServer(nextServer)
      if (nextFormat === 'b2proxy') {
        setUsername(parsed?.style === 'b2proxy' ? parsed.base : cfg.username ?? '')
        setBasePassword(cfg.password ?? '')
        setZone(parsed?.zone || 'custom')
        setLifetime(parsed?.lifetime || '180')
      } else {
        setUsername(cfg.username ?? '')
        setBasePassword(parsed?.style === 'underscore' ? parsed.base : cfg.password ?? '')
        setLifetime(parsed?.lifetime || '168h')
      }
      setCountry(nextCountry)
      setStateOrCity(nextLoc)
      setExtras(parsed?.extras ?? [])
      setCustomNameTouched(false)
      setNamePrefix(buildDefaultPrefix(nextServer, nextCountry, nextLoc, nextFormat))
      return
    }

    if (templates.length > 0 && !server) {
      applyTemplate(templates[0])
    }
  }, [open, initialProfile, templates, server])

  const safeCount = Math.max(1, Math.min(20, Number.isFinite(count) ? Math.floor(count) : 1))
  const effectivePrefix = customNameTouched
    ? namePrefix.trim() || 'Residential'
    : buildDefaultPrefix(
        server || (format === 'b2proxy' ? 'global.rrp.bestgo.work:10000' : 'geo.iproyal.com:12321'),
        country,
        stateOrCity,
        format,
      )

  const previewItems = useMemo(() => {
    void seed
    const isNumeric = format === 'b2proxy'
    const used = new Set<string>()
    return Array.from({ length: safeCount }, (_, index) => {
      let sid = generateSessionId(8, undefined, isNumeric)
      while (used.has(sid)) sid = generateSessionId(8, undefined, isNumeric)
      used.add(sid)
      const label =
        safeCount === 1
          ? `${effectivePrefix}-${sid.slice(0, 4)}`
          : `${effectivePrefix}-${String(index + 1).padStart(2, '0')}`
      return { name: label, session: sid }
    })
  }, [safeCount, effectivePrefix, format, seed])

  function applyStickyUserOrPass(parsedUser: string | undefined, parsedPass: string | undefined) {
    if (parsedUser !== undefined) {
      const b2 = parseStickyCredential(parsedUser, 'username')
      if (b2?.style === 'b2proxy') {
        setFormat('b2proxy')
        setUsername(b2.base)
        setZone(b2.zone || 'custom')
        if (b2.country) setCountry(b2.country.toUpperCase())
        if (b2.state || b2.city) setStateOrCity(b2.state || b2.city)
        if (b2.lifetime) setLifetime(b2.lifetime)
        setExtras(b2.extras)
        if (parsedPass !== undefined) setBasePassword(parsedPass)
        setCustomNameTouched(false)
        return
      }
      setUsername(parsedUser)
    }

    if (parsedPass !== undefined) {
      const ipr = parseStickyCredential(parsedPass, 'password')
      if (ipr?.style === 'underscore') {
        setFormat('iproyal')
        setBasePassword(ipr.base)
        if (ipr.country) setCountry(ipr.country.toLowerCase())
        if (ipr.city) setStateOrCity(ipr.city)
        if (ipr.lifetime) setLifetime(ipr.lifetime)
        setExtras(ipr.extras)
        setCustomNameTouched(false)
        return
      }
      setBasePassword(parsedPass)
    }
  }

  function handleServerPaste(value: string) {
    const parsedLine = parseQuickProxyLine(value)
    if (parsedLine && (parsedLine.type || parsedLine.username || parsedLine.password)) {
      if (parsedLine.type) setType(parsedLine.type)
      setServer(parsedLine.server)
      applyStickyUserOrPass(parsedLine.username, parsedLine.password)
      return
    }
    setServer(value)
  }

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!server.trim()) {
      setError(t('Enter a name and proxy server.'))
      return
    }
    if (!username.trim() || !basePassword.trim()) {
      setError(t('Username and base password are required for sticky residential proxies.'))
      return
    }

    setBusy(true)
    setError(null)
    setProgress({ done: 0, total: previewItems.length })

    const created: LibraryProxy[] = []
    const cc = (normalizeCountryCode(country) ?? country.trim()).toUpperCase() || null

    try {
      for (const item of previewItems) {
        let finalUsername = username.trim()
        let finalPassword = basePassword.trim()

        if (format === 'b2proxy') {
          finalUsername = buildStickyCredential({
            field: 'username',
            style: 'b2proxy',
            base: username.trim(),
            zone: zone.trim() || 'custom',
            country,
            state: stateOrCity,
            city: '',
            session: item.session,
            lifetime,
            extras,
            sessionLength: 8,
            numericSession: true,
          })
        } else {
          finalPassword = buildStickyCredential({
            field: 'password',
            style: 'underscore',
            base: basePassword.trim(),
            zone: '',
            country,
            state: '',
            city: stateOrCity,
            session: item.session,
            lifetime,
            extras,
            sessionLength: 8,
            numericSession: false,
          })
        }

        const saved = await proxiesAPI.create({
          name: item.name,
          type,
          server: server.trim(),
          username: finalUsername,
          password: finalPassword,
          country: cc,
        })
        created.push(saved)
        setProgress({ done: created.length, total: previewItems.length })
      }

      toast(
        'ok',
        created.length === 1
          ? t('Saved 1 residential proxy to library')
          : t('Saved {count} residential proxies to library', { count: created.length }),
      )
      onCreated(created, showCheckAfterToggle && checkAfter)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      if (created.length > 0) {
        onCreated(created, false)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title={t('Residential sticky proxy generator')}
      subtitle={t('Reuse your gateway credentials to create fresh sticky residential session nodes.')}
      width={600}
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <>
          <button type="button" className="btn btn-default" disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="submit"
            form="residential-generator-form"
            className="btn btn-primary"
            disabled={busy || !server.trim() || !username.trim() || !basePassword.trim()}
          >
            {busy ? (
              <>
                <LoaderCircle size={13} className="animate-spin" />
                {progress
                  ? t('Creating ({done}/{total})…', { done: progress.done, total: progress.total })
                  : t('Saving…')}
              </>
            ) : safeCount === 1 ? (
              t('Save 1 node to library')
            ) : (
              t('Generate {count} nodes', { count: safeCount })
            )}
          </button>
        </>
      }
    >
      <form id="residential-generator-form" onSubmit={handleGenerate} className="flex flex-col gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-surface p-1 ring-1 ring-line">
          <button
            type="button"
            onClick={() => switchFormat('b2proxy')}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              format === 'b2proxy'
                ? 'bg-canvas text-ink shadow-xs ring-1 ring-line'
                : 'text-ink-dim hover:text-ink'
            }`}
          >
            {t('B2Proxy format (username session)')}
          </button>
          <button
            type="button"
            onClick={() => switchFormat('iproyal')}
            className={`flex-1 rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              format === 'iproyal'
                ? 'bg-canvas text-ink shadow-xs ring-1 ring-line'
                : 'text-ink-dim hover:text-ink'
            }`}
          >
            {t('IPRoyal format (password session)')}
          </button>
        </div>

        {templates.length > 0 && (
          <div className="rounded-lg border border-line bg-surface/70 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <Sparkles size={13} className="text-ink-dim" />
              <span>{t('Quick-fill from existing profiles')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors ${
                    format === tpl.format &&
                    server === tpl.server &&
                    username === tpl.username &&
                    basePassword === tpl.basePassword
                      ? 'border-signal bg-canvas font-medium text-ink shadow-xs'
                      : 'border-line bg-canvas/80 text-ink-dim hover:bg-raised hover:text-ink'
                  }`}
                >
                  <FlagIcon countryCode={tpl.sampleCountry} size="xs" showFallback />
                  <span className="font-mono text-[11.5px]">{tpl.server}</span>
                  <span className="text-[11px] text-ink-faint">· {tpl.username}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-[110px_1fr] gap-3">
          <div>
            <label className="field-label" htmlFor="rg-type">
              {t('Type')}
            </label>
            <select
              id="rg-type"
              className="field"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="rg-server">
              {t('Server')}
            </label>
            <input
              id="rg-server"
              className="field font-mono"
              value={server}
              onChange={(e) => handleServerPaste(e.target.value)}
              placeholder={
                format === 'b2proxy' ? 'global.rrp.bestgo.work:10000' : 'geo.iproyal.com:12321'
              }
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label" htmlFor="rg-user">
              {format === 'b2proxy' ? t('Sub-account') : t('Username')}
            </label>
            <input
              id="rg-user"
              className="field font-mono text-[12.5px]"
              value={username}
              onChange={(e) => applyStickyUserOrPass(e.target.value, undefined)}
              placeholder={format === 'b2proxy' ? 'USER123456' : ''}
              autoComplete="off"
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="rg-basepass">
              {format === 'b2proxy' ? t('Password') : t('Base password')}
            </label>
            <div className="relative flex items-center">
              <input
                id="rg-basepass"
                type={showPassword ? 'text' : 'password'}
                className="field pr-9 font-mono text-[12px]"
                value={basePassword}
                onChange={(e) => applyStickyUserOrPass(undefined, e.target.value)}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-md text-ink-faint hover:bg-raised hover:text-ink"
                aria-label={showPassword ? t('Hide password') : t('Show password')}
              >
                {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="field-label" htmlFor="rg-country">
              {t('Country')}
            </label>
            <div className="relative flex items-center">
              <div className="pointer-events-none absolute left-2.5 flex items-center">
                <FlagIcon countryCode={country} size="sm" showFallback />
              </div>
              <input
                id="rg-country"
                list="rg-country-options"
                className="field pl-9 uppercase"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="JP"
              />
              <datalist id="rg-country-options">
                {COMMON_COUNTRIES.map((item) => (
                  <option
                    key={item.code}
                    value={format === 'b2proxy' ? item.code : item.code.toLowerCase()}
                    label={locale === 'zh-CN' ? `${item.code} - ${item.zhLabel}` : `${item.code} - ${item.label}`}
                  />
                ))}
              </datalist>
            </div>
          </div>
          <div>
            <label className="field-label" htmlFor="rg-city">
              {format === 'b2proxy' ? t('State / Region (optional)') : t('City (optional)')}
            </label>
            <input
              id="rg-city"
              className="field"
              value={stateOrCity}
              onChange={(e) => setStateOrCity(e.target.value)}
              placeholder={format === 'b2proxy' ? 'Tokyo' : 'tokyo'}
            />
          </div>
        </div>

        <div className="grid grid-cols-[1fr_110px] gap-3">
          <div>
            <label className="field-label" htmlFor="rg-prefix">
              {t('Name prefix')}
            </label>
            <input
              id="rg-prefix"
              className="field"
              value={customNameTouched ? namePrefix : effectivePrefix}
              onChange={(e) => {
                setCustomNameTouched(true)
                setNamePrefix(e.target.value)
              }}
              placeholder={format === 'b2proxy' ? 'B2Proxy-JP-Tokyo' : 'IPRoyal-JP-Tokyo'}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="rg-count">
              {t('Node count')}
            </label>
            <input
              id="rg-count"
              type="number"
              min={1}
              max={20}
              className="field font-mono"
              value={count}
              onChange={(e) => setCount(Number(e.target.value) || 1)}
            />
          </div>
        </div>

        <div>
          <span className="field-label">
            {format === 'b2proxy' ? t('IP duration (minutes)') : t('Session lifetime')}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {format === 'b2proxy'
              ? B2PROXY_SESS_TIMES.map((mins) => {
                  const active = lifetime === mins
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setLifetime(mins)}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11.5px] font-medium transition-colors ${
                        active
                          ? 'bg-signal text-signal-fg'
                          : 'bg-surface text-ink-dim ring-1 ring-line hover:bg-raised hover:text-ink'
                      }`}
                    >
                      {`${mins}m`}
                    </button>
                  )
                })
              : STICKY_LIFETIMES.map((dur) => {
                  const active = lifetime.toLowerCase() === dur
                  return (
                    <button
                      key={dur}
                      type="button"
                      onClick={() => setLifetime(dur)}
                      className={`rounded-full px-2.5 py-1 font-mono text-[11.5px] font-medium transition-colors ${
                        active
                          ? 'bg-signal text-signal-fg'
                          : 'bg-surface text-ink-dim ring-1 ring-line hover:bg-raised hover:text-ink'
                      }`}
                    >
                      {dur}
                    </button>
                  )
                })}
            <input
              className="field field-compact ml-1 w-[74px] font-mono text-[12px]"
              type={format === 'b2proxy' ? 'number' : 'text'}
              min={format === 'b2proxy' ? 5 : undefined}
              max={format === 'b2proxy' ? 180 : undefined}
              value={lifetime}
              onChange={(e) => setLifetime(e.target.value)}
              aria-label={format === 'b2proxy' ? t('IP duration (minutes)') : t('Session lifetime')}
              placeholder={format === 'b2proxy' ? '180' : '168h'}
            />
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface/60 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[12px] font-medium text-ink">
              {t('Generated sessions preview ({count})', { count: previewItems.length })}
            </span>
            <button
              type="button"
              onClick={() => setSeed((s) => s + 1)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-ink-dim hover:bg-raised hover:text-ink"
            >
              <Dices size={12.5} />
              {t('Re-roll sessions')}
            </button>
          </div>
          <div className="flex max-h-[120px] flex-col gap-1 overflow-y-auto">
            {previewItems.map((item) => (
              <div
                key={item.session}
                className="flex items-center justify-between gap-2 rounded-md bg-canvas px-2.5 py-1 text-[12px] ring-1 ring-line"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FlagIcon countryCode={country} size="xs" showFallback />
                  <span className="truncate font-medium text-ink">{item.name}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                  {`session-${item.session}${
                    lifetime
                      ? ` · ${format === 'b2proxy' && /^\d+$/.test(lifetime) ? `${lifetime}m` : lifetime}`
                      : ''
                  }`}
                </span>
              </div>
            ))}
          </div>
        </div>

        {showCheckAfterToggle && (
          <label className="flex items-center gap-2 text-[12.5px] text-ink-dim">
            <input
              type="checkbox"
              className="accent-signal"
              checked={checkAfter}
              onChange={(e) => setCheckAfter(e.target.checked)}
            />
            <span>{t('Check generated proxies immediately after saving')}</span>
          </label>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-danger-shade px-3 py-2 text-[12.5px] text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}
