import type { Profile, ProxyConfig } from '@/lib/api'
import { normalizeCountryCode } from '@/lib/flag-utils'

export const STICKY_LIFETIMES = ['10m', '30m', '1h', '6h', '24h', '72h', '168h'] as const
export const B2PROXY_SESS_TIMES = ['5', '15', '30', '60', '120', '180'] as const

const KNOWN_UNDERSCORE_KEYS = new Set([
  'country',
  'city',
  'state',
  'region',
  'session',
  'lifetime',
  'streaming',
  'skipispstatic',
  'asn',
  'isp',
])

const KNOWN_B2PROXY_KEYS = new Set([
  'zone',
  'region',
  'st',
  'state',
  'city',
  'session',
  'sesstime',
  'asn',
  'isp',
])

export type StickyFormatStyle = 'b2proxy' | 'underscore' | 'dash-session'

export interface StickyProxyParts {
  field: 'password' | 'username'
  style: StickyFormatStyle
  base: string
  /** Provider zone for B2Proxy (e.g. `custom`). */
  zone: string
  /** Lowercase ISO-2 country code internally (formatted uppercase for B2Proxy `-region-JP`, lowercase for IPRoyal `_country-jp`). */
  country: string
  /** State/province for B2Proxy (`-st-Tokyo`). */
  state: string
  city: string
  session: string
  /** Duration string: minutes (e.g. `180`) for B2Proxy, or duration with unit (e.g. `168h`) for IPRoyal. */
  lifetime: string
  /** Extra provider parameters preserved verbatim. */
  extras: string[]
  /** Prefix/suffix used only for generic `-session-xxxx` format. */
  rawPrefix?: string
  rawSuffix?: string
  sessionLength: number
  numericSession: boolean
}

export interface ResidentialSourceTemplate {
  key: string
  format: 'b2proxy' | 'iproyal'
  type: string
  server: string
  /** Base sub-account for B2Proxy (e.g. `USER123456`) or full username for IPRoyal. */
  username: string
  /** Static password for B2Proxy or base password prefix for IPRoyal. */
  basePassword: string
  zone: string
  sampleCountry: string
  sampleState: string
  sampleCity: string
  sampleLifetime: string
  sampleExtras: string[]
  sampleProfileName: string
  profileCount: number
}

const SESSION_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const SESSION_DIGITS = '0123456789'

/**
 * Generate a session ID.
 * - `numericOnly = true` (B2Proxy): pure digits without leading zero (e.g. `12345678`).
 * - `numericOnly = false` (IPRoyal / generic): alphanumeric (e.g. `aB1cD2eF`).
 */
export function generateSessionId(length = 8, avoid?: string, numericOnly = false): string {
  const safeLen = Math.max(6, Math.min(24, length || 8))
  const alphabet = numericOnly ? SESSION_DIGITS : SESSION_ALPHABET

  for (let attempt = 0; attempt < 12; attempt += 1) {
    let out = ''
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(safeLen)
      globalThis.crypto.getRandomValues(bytes)
      for (let i = 0; i < safeLen; i += 1) {
        if (numericOnly && i === 0) {
          out += String(1 + (bytes[i] % 9))
        } else {
          out += alphabet[bytes[i] % alphabet.length]
        }
      }
    } else {
      for (let i = 0; i < safeLen; i += 1) {
        if (numericOnly && i === 0) {
          out += String(1 + Math.floor(Math.random() * 9))
        } else {
          out += alphabet[Math.floor(Math.random() * alphabet.length)]
        }
      }
    }
    if (!avoid || out !== avoid) return out
  }
  return numericOnly
    ? String(10000000 + (Date.now() % 89999999)).slice(0, safeLen)
    : `${Date.now().toString(36)}a1B2`.slice(0, safeLen)
}

/**
 * Parse B2Proxy-style username credentials such as:
 *   `USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180`
 */
function parseB2ProxyCredential(
  value: string,
  field: 'password' | 'username',
): StickyProxyParts | null {
  const firstMarker = value.match(/-(zone|region|st|state|city|session|sesstime)-/i)
  if (!firstMarker || firstMarker.index === undefined || firstMarker.index <= 0) return null

  // Must look like B2Proxy (has -zone-, -region-, -st-, or -sessTime- alongside dash params).
  if (!/-(zone|region|st|sesstime)-/i.test(value)) return null

  const base = value.slice(0, firstMarker.index)
  const tail = value.slice(firstMarker.index + 1)
  const segments = tail.split('-')

  let zone = ''
  let country = ''
  let state = ''
  let city = ''
  let session = ''
  let lifetime = ''
  const extras: string[] = []
  let matchedCount = 0

  let i = 0
  while (i < segments.length) {
    const rawKey = segments[i]
    const lowerKey = rawKey.toLowerCase()
    if (KNOWN_B2PROXY_KEYS.has(lowerKey) && i + 1 < segments.length) {
      // Collect value tokens until the next known key (handles multi-word states/cities like New-York).
      const valParts = [segments[i + 1]]
      let nextIdx = i + 2
      while (nextIdx < segments.length) {
        const candidateKey = segments[nextIdx].toLowerCase()
        if (KNOWN_B2PROXY_KEYS.has(candidateKey) && nextIdx + 1 < segments.length) {
          break
        }
        valParts.push(segments[nextIdx])
        nextIdx += 1
      }
      const val = valParts.join('-')
      matchedCount += 1

      if (lowerKey === 'zone') zone = val
      else if (lowerKey === 'region') country = val.toLowerCase()
      else if (lowerKey === 'st' || lowerKey === 'state') state = val
      else if (lowerKey === 'city') city = val
      else if (lowerKey === 'session') session = val
      else if (lowerKey === 'sesstime') lifetime = val
      else extras.push(`${rawKey}-${val}`)

      i = nextIdx
    } else {
      extras.push(rawKey)
      i += 1
    }
  }

  if (matchedCount === 0) return null

  const numericSession = session ? /^\d+$/.test(session) : true
  return {
    field,
    style: 'b2proxy',
    base,
    zone: zone || 'custom',
    country,
    state,
    city,
    session,
    lifetime,
    extras,
    sessionLength: session.length >= 6 ? session.length : 8,
    numericSession,
  }
}

/**
 * Parse sticky residential credentials across providers:
 * 1. B2Proxy username: `<base>-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180`
 * 2. IPRoyal password: `<base>_country-jp_city-tokyo_session-aB1cD2eF_lifetime-168h`
 * 3. Generic fallback: `...-session-<id>...`
 */
export function parseStickyCredential(
  raw: string | null | undefined,
  field: 'password' | 'username' = 'password',
): StickyProxyParts | null {
  if (!raw || typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null

  // 1. B2Proxy dash-key format (typically in username)
  const b2 = parseB2ProxyCredential(value, field)
  if (b2) return b2

  // 2. IPRoyal underscore-key format (typically in password)
  const firstKnown = value.match(/_(country|city|state|region|session|lifetime|streaming|skipispstatic|asn|isp)-/i)
  if (firstKnown && firstKnown.index !== undefined && firstKnown.index > 0) {
    const base = value.slice(0, firstKnown.index)
    const tail = value.slice(firstKnown.index + 1)
    const tokens = tail.split('_').filter(Boolean)

    let country = ''
    let state = ''
    let city = ''
    let session = ''
    let lifetime = ''
    const extras: string[] = []
    let matchedKnownCount = 0

    for (const token of tokens) {
      const dash = token.indexOf('-')
      if (dash <= 0) {
        extras.push(token)
        continue
      }
      const key = token.slice(0, dash).toLowerCase()
      const val = token.slice(dash + 1)
      if (!KNOWN_UNDERSCORE_KEYS.has(key)) {
        extras.push(token)
        continue
      }
      matchedKnownCount += 1
      if (key === 'country' || key === 'region') country = val.toLowerCase()
      else if (key === 'state') state = val
      else if (key === 'city') city = val
      else if (key === 'session') session = val
      else if (key === 'lifetime') lifetime = val
      else extras.push(token)
    }

    if (matchedKnownCount > 0) {
      return {
        field,
        style: 'underscore',
        base,
        zone: '',
        country,
        state,
        city,
        session,
        lifetime,
        extras,
        sessionLength: session.length >= 6 ? session.length : 8,
        numericSession: false,
      }
    }
  }

  // 3. Fallback: generic `-session-<alnum>` or `_session-<alnum>` anywhere in the string.
  const genericSession = value.match(/^(.*?)([-_]session-)([A-Za-z0-9]{4,32})(.*)$/i)
  if (genericSession) {
    const [, rawPrefix, marker, sessionVal, rawSuffix] = genericSession
    const countryMatch = value.match(/[-_](?:country|region)-([a-zA-Z]{2})(?=$|[-_])/i)
    return {
      field,
      style: 'dash-session',
      base: rawPrefix,
      zone: '',
      country: countryMatch ? countryMatch[1].toLowerCase() : '',
      state: '',
      city: '',
      session: sessionVal,
      lifetime: '',
      extras: [],
      rawPrefix: `${rawPrefix}${marker}`,
      rawSuffix,
      sessionLength: sessionVal.length >= 6 ? sessionVal.length : 8,
      numericSession: /^\d+$/.test(sessionVal),
    }
  }

  return null
}

/** Reassemble sticky credential string from structured parts. */
export function buildStickyCredential(parts: StickyProxyParts): string {
  if (parts.style === 'dash-session' && parts.rawPrefix !== undefined) {
    return `${parts.rawPrefix}${parts.session}${parts.rawSuffix ?? ''}`
  }

  if (parts.style === 'b2proxy') {
    const segments: string[] = [parts.base.trim()]
    const cleanZone = parts.zone.trim() || 'custom'
    segments.push(`zone-${cleanZone}`)

    const cc = (normalizeCountryCode(parts.country) ?? parts.country.trim()).toUpperCase()
    if (cc) segments.push(`region-${cc}`)

    const cleanState = parts.state.trim().replace(/\s+/g, '')
    if (cleanState) segments.push(`st-${cleanState}`)

    const cleanCity = parts.city.trim().replace(/\s+/g, '')
    if (cleanCity) segments.push(`city-${cleanCity}`)

    for (const extra of parts.extras) {
      if (extra.trim()) segments.push(extra.trim())
    }

    const cleanSession = parts.session.trim().replace(/[^A-Za-z0-9]/g, '')
    if (cleanSession) segments.push(`session-${cleanSession}`)

    const cleanMins = parts.lifetime.trim().replace(/[^0-9]/g, '')
    if (cleanMins) segments.push(`sessTime-${cleanMins}`)

    return segments.filter(Boolean).join('-')
  }

  const segments: string[] = [parts.base.trim()]
  const cc = normalizeCountryCode(parts.country) ?? parts.country.trim().toLowerCase()
  if (cc) segments.push(`country-${cc}`)

  const cleanState = parts.state.trim().toLowerCase().replace(/\s+/g, '')
  if (cleanState) segments.push(`state-${cleanState}`)

  const cleanCity = parts.city.trim().toLowerCase().replace(/\s+/g, '')
  if (cleanCity) segments.push(`city-${cleanCity}`)

  for (const extra of parts.extras) {
    if (extra.trim()) segments.push(extra.trim())
  }

  const cleanSession = parts.session.trim().replace(/[^A-Za-z0-9]/g, '')
  if (cleanSession) segments.push(`session-${cleanSession}`)

  const cleanLifetime = parts.lifetime.trim().replace(/\s+/g, '')
  if (cleanLifetime) segments.push(`lifetime-${cleanLifetime}`)

  return segments.filter(Boolean).join('_')
}

/** Format sticky session lifetime for human display (e.g. `180m` for B2Proxy or `168h` for IPRoyal). */
export function formatStickyLifetime(parts: StickyProxyParts): string {
  if (!parts.lifetime) return ''
  if (parts.style === 'b2proxy' && /^\d+$/.test(parts.lifetime)) {
    return `${parts.lifetime}m`
  }
  return parts.lifetime
}

/** Parse sticky session metadata from a profile's ProxyConfig (checking B2Proxy username and IPRoyal password). */
export function parseStickyProxyConfig(proxyConfig: ProxyConfig | null | undefined): StickyProxyParts | null {
  if (!proxyConfig) return null
  const fromUser = parseStickyCredential(proxyConfig.username, 'username')
  if (fromUser?.style === 'b2proxy') return fromUser
  const fromPass = parseStickyCredential(proxyConfig.password, 'password')
  if (fromPass) return fromPass
  return fromUser
}

/** True when the profile's proxy carries a rotatable sticky session parameter. */
export function hasRotatableSession(proxyConfig: ProxyConfig | null | undefined): boolean {
  const parts = parseStickyProxyConfig(proxyConfig)
  if (!parts) return false
  return (
    Boolean(parts.session) ||
    parts.style === 'b2proxy' ||
    (parts.style === 'underscore' && Boolean(parts.country || parts.lifetime))
  )
}

/** Extract an ISO-2 country code from sticky credentials if present (`-region-JP` or `_country-jp`). */
export function extractStickyCountry(proxyConfig: ProxyConfig | null | undefined): string | null {
  const parts = parseStickyProxyConfig(proxyConfig)
  if (!parts?.country) return null
  return normalizeCountryCode(parts.country)
}

/** Produce a copy of ProxyConfig with a freshly randomized session ID while preserving all other fields. */
export function rotateStickyProxyConfig(
  proxyConfig: ProxyConfig | null | undefined,
): { nextProxy: ProxyConfig; oldSession: string; newSession: string; country: string | null } | null {
  if (!proxyConfig) return null
  const parts = parseStickyProxyConfig(proxyConfig)
  if (!parts) return null

  const oldSession = parts.session
  const newSession = generateSessionId(parts.sessionLength, oldSession, parts.numericSession)
  const rebuilt = buildStickyCredential({ ...parts, session: newSession })
  const country = normalizeCountryCode(parts.country) ?? normalizeCountryCode(proxyConfig.country)

  const nextProxy: ProxyConfig = {
    ...proxyConfig,
    [parts.field]: rebuilt,
    ...(country ? { country: country.toUpperCase() } : {}),
  }

  return { nextProxy, oldSession, newSession, country }
}

/**
 * Scan loaded profiles for reusable B2Proxy and IPRoyal sticky residential gateways so users can
 * extract their base credentials with 1 click instead of logging back into the provider dashboard.
 */
export function extractResidentialTemplates(profiles: Profile[]): ResidentialSourceTemplate[] {
  const map = new Map<string, ResidentialSourceTemplate>()

  for (const profile of profiles) {
    const cfg = profile.proxy_config
    if (!cfg?.server) continue

    const type = (cfg.type || 'http').toLowerCase()
    const server = cfg.server.trim()

    // 1. B2Proxy (params in username)
    const b2 = parseStickyCredential(cfg.username, 'username')
    if (b2 && b2.style === 'b2proxy' && b2.base && cfg.password) {
      const password = cfg.password.trim()
      const key = `b2proxy|${type}|${server.toLowerCase()}|${b2.base}|${b2.zone}|${password}`
      const existing = map.get(key)
      if (existing) {
        existing.profileCount += 1
        continue
      }
      map.set(key, {
        key,
        format: 'b2proxy',
        type,
        server,
        username: b2.base,
        basePassword: password,
        zone: b2.zone || 'custom',
        sampleCountry: (b2.country || normalizeCountryCode(cfg.country) || 'jp').toUpperCase(),
        sampleState: b2.state || '',
        sampleCity: b2.city || '',
        sampleLifetime: b2.lifetime || '180',
        sampleExtras: b2.extras,
        sampleProfileName: profile.name,
        profileCount: 1,
      })
      continue
    }

    // 2. IPRoyal (params in password)
    const ipr = parseStickyCredential(cfg.password, 'password')
    if (ipr && ipr.style === 'underscore' && ipr.base) {
      const username = (cfg.username ?? '').trim()
      const key = `iproyal|${type}|${server.toLowerCase()}|${username}|${ipr.base}`
      const existing = map.get(key)
      if (existing) {
        existing.profileCount += 1
        continue
      }
      map.set(key, {
        key,
        format: 'iproyal',
        type,
        server,
        username,
        basePassword: ipr.base,
        zone: '',
        sampleCountry: ipr.country || normalizeCountryCode(cfg.country) || 'us',
        sampleState: ipr.state || '',
        sampleCity: ipr.city || '',
        sampleLifetime: ipr.lifetime || '168h',
        sampleExtras: ipr.extras,
        sampleProfileName: profile.name,
        profileCount: 1,
      })
    }
  }

  return [...map.values()].sort((a, b) => {
    if (a.format !== b.format) return a.format === 'b2proxy' ? -1 : 1
    return b.profileCount - a.profileCount || a.server.localeCompare(b.server)
  })
}
