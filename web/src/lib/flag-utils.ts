import type { LibraryProxy, ProxyConfig } from '@/lib/api'

const COUNTRY_ALIASES: Record<string, string> = {
  uk: 'gb',
  usa: 'us',
  'united states': 'us',
  'united states of america': 'us',
  america: 'us',
  美国: 'us',
  美区: 'us',
  美东: 'us',
  美西: 'us',
  'united kingdom': 'gb',
  britain: 'gb',
  england: 'gb',
  英国: 'gb',
  japan: 'jp',
  jpn: 'jp',
  tokyo: 'jp',
  osaka: 'jp',
  日本: 'jp',
  日区: 'jp',
  东京: 'jp',
  大阪: 'jp',
  'hong kong': 'hk',
  hkg: 'hk',
  香港: 'hk',
  港线: 'hk',
  taiwan: 'tw',
  twn: 'tw',
  taipei: 'tw',
  台湾: 'tw',
  台北: 'tw',
  singapore: 'sg',
  sgp: 'sg',
  新加坡: 'sg',
  狮城: 'sg',
  korea: 'kr',
  'south korea': 'kr',
  kor: 'kr',
  seoul: 'kr',
  韩国: 'kr',
  首尔: 'kr',
  germany: 'de',
  deu: 'de',
  frankfurt: 'de',
  德国: 'de',
  france: 'fr',
  fra: 'fr',
  paris: 'fr',
  法国: 'fr',
  netherlands: 'nl',
  nld: 'nl',
  amsterdam: 'nl',
  荷兰: 'nl',
  canada: 'ca',
  can: 'ca',
  toronto: 'ca',
  加拿大: 'ca',
  australia: 'au',
  aus: 'au',
  sydney: 'au',
  澳大利亚: 'au',
  澳洲: 'au',
  china: 'cn',
  chn: 'cn',
  中国: 'cn',
  vietnam: 'vn',
  vnm: 'vn',
  越南: 'vn',
  thailand: 'th',
  tha: 'th',
  泰国: 'th',
  malaysia: 'my',
  mys: 'my',
  马来西亚: 'my',
  大马: 'my',
  indonesia: 'id',
  idn: 'id',
  印尼: 'id',
  印度尼西亚: 'id',
  philippines: 'ph',
  phl: 'ph',
  菲律宾: 'ph',
  india: 'in',
  ind: 'in',
  印度: 'in',
  turkey: 'tr',
  tur: 'tr',
  土耳其: 'tr',
  russia: 'ru',
  rus: 'ru',
  俄罗斯: 'ru',
  brazil: 'br',
  bra: 'br',
  巴西: 'br',
  poland: 'pl',
  pol: 'pl',
  波兰: 'pl',
  italy: 'it',
  ita: 'it',
  意大利: 'it',
  spain: 'es',
  esp: 'es',
  西班牙: 'es',
  switzerland: 'ch',
  che: 'ch',
  瑞士: 'ch',
  sweden: 'se',
  swe: 'se',
  瑞典: 'se',
  ireland: 'ie',
  irl: 'ie',
  爱尔兰: 'ie',
  mexico: 'mx',
  mex: 'mx',
  墨西哥: 'mx',
  uae: 'ae',
  dubai: 'ae',
  阿联酋: 'ae',
  迪拜: 'ae',
  macau: 'mo',
  macao: 'mo',
  澳门: 'mo',
}

/** Valid 2-letter ISO codes frequently seen on proxy nodes, used when inferring from a proxy name. */
const KNOWN_ISO_CODES = new Set([
  'us', 'gb', 'jp', 'hk', 'tw', 'sg', 'kr', 'de', 'fr', 'nl', 'ca', 'au', 'cn',
  'vn', 'th', 'my', 'id', 'ph', 'in', 'tr', 'ru', 'br', 'pl', 'it', 'es', 'ch',
  'se', 'ie', 'mx', 'ae', 'mo', 'no', 'fi', 'dk', 'be', 'at', 'cz', 'pt', 'ro',
  'ua', 'il', 'za', 'ar', 'cl', 'co', 'nz', 'gr', 'hu', 'bg', 'sk', 'lt', 'lv',
  'ee', 'kz', 'pk', 'bd', 'eg', 'ng', 'ke', 'sa',
])

export const COMMON_COUNTRIES: { code: string; label: string; zhLabel: string }[] = [
  { code: 'US', label: 'United States', zhLabel: '美国' },
  { code: 'JP', label: 'Japan', zhLabel: '日本' },
  { code: 'HK', label: 'Hong Kong', zhLabel: '香港' },
  { code: 'SG', label: 'Singapore', zhLabel: '新加坡' },
  { code: 'TW', label: 'Taiwan', zhLabel: '台湾' },
  { code: 'GB', label: 'United Kingdom', zhLabel: '英国' },
  { code: 'DE', label: 'Germany', zhLabel: '德国' },
  { code: 'KR', label: 'South Korea', zhLabel: '韩国' },
  { code: 'FR', label: 'France', zhLabel: '法国' },
  { code: 'NL', label: 'Netherlands', zhLabel: '荷兰' },
  { code: 'CA', label: 'Canada', zhLabel: '加拿大' },
  { code: 'AU', label: 'Australia', zhLabel: '澳大利亚' },
  { code: 'MY', label: 'Malaysia', zhLabel: '马来西亚' },
  { code: 'TH', label: 'Thailand', zhLabel: '泰国' },
  { code: 'VN', label: 'Vietnam', zhLabel: '越南' },
  { code: 'ID', label: 'Indonesia', zhLabel: '印尼' },
  { code: 'PH', label: 'Philippines', zhLabel: '菲律宾' },
  { code: 'IN', label: 'India', zhLabel: '印度' },
  { code: 'TR', label: 'Turkey', zhLabel: '土耳其' },
  { code: 'BR', label: 'Brazil', zhLabel: '巴西' },
  { code: 'IT', label: 'Italy', zhLabel: '意大利' },
  { code: 'ES', label: 'Spain', zhLabel: '西班牙' },
  { code: 'PL', label: 'Poland', zhLabel: '波兰' },
  { code: 'RU', label: 'Russia', zhLabel: '俄罗斯' },
  { code: 'AE', label: 'UAE', zhLabel: '阿联酋' },
]

/**
 * Normalize a country field (ISO-2, ISO-3, UK, English or Chinese name)
 * into a lowercase ISO 3166-1 alpha-2 code for `flag-icons`.
 */
export function normalizeCountryCode(value?: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()

  if (lower in COUNTRY_ALIASES) {
    return COUNTRY_ALIASES[lower]
  }
  if (/^[a-z]{2}$/.test(lower)) {
    return lower === 'uk' ? 'gb' : lower
  }
  return null
}

/**
 * Best-effort fallback to infer a country flag from a proxy display name
 * (e.g. "美国住宅-01", "JP-Tokyo", "[HK] ISP") when neither last_check nor
 * the explicit country field has been set yet.
 */
export function inferCountryFromName(name?: string | null): string | null {
  if (!name) return null
  const trimmed = name.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()

  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) {
    // Only match multi-char aliases or non-ASCII (Chinese) names inside arbitrary strings.
    if (/[^\x00-\x7f]/.test(alias) && trimmed.includes(alias)) {
      return code
    }
    if (alias.length >= 4 && lower.includes(alias)) {
      return code
    }
  }

  // Match an isolated 2-letter code at the start or inside brackets, e.g. "US-1", "[JP] node", "HK 02"
  const tokenMatch = trimmed.match(/(?:^|[\[\(\s_-])([A-Za-z]{2})(?=$|[\]\)\s_\-\d])/)
  if (tokenMatch) {
    const candidate = tokenMatch[1].toLowerCase()
    const normalized = candidate === 'uk' ? 'gb' : candidate
    if (KNOWN_ISO_CODES.has(normalized)) {
      return normalized
    }
  }

  return null
}

/** Resolve the best country code for a library proxy (verified exit IP > explicit field > sticky username > inferred from name). */
export function resolveLibraryProxyCountry(proxy: LibraryProxy): string | null {
  const fromUsername = proxy.username?.match(/[-_](?:region|country)-([a-zA-Z]{2})(?=$|[-_])/i)?.[1]
  return (
    normalizeCountryCode(proxy.last_check?.country) ??
    normalizeCountryCode(proxy.country) ??
    normalizeCountryCode(fromUsername) ??
    inferCountryFromName(proxy.name)
  )
}

/** Match a profile's copied proxy_config back to its entry in the proxy library for richer display. */
export function matchLibraryProxy(
  proxyConfig: ProxyConfig | null | undefined,
  libraryProxies: LibraryProxy[],
): LibraryProxy | null {
  if (!proxyConfig?.server) return null
  const rawServer = proxyConfig.server.trim().toLowerCase()
  // Strip protocol prefix if stored in legacy form like socks5://host:port
  const strippedServer = rawServer.replace(/^[a-z0-9+.-]+:\/\//i, '').replace(/^[^@]+@/, '')
  const cfgType = (proxyConfig.type || 'http').toLowerCase()
  const cfgUser = (proxyConfig.username ?? '').trim()

  let looseMatch: LibraryProxy | null = null
  for (const item of libraryProxies) {
    const itemServer = item.server.trim().toLowerCase()
    const itemType = (item.type || 'http').toLowerCase()
    if (itemServer !== strippedServer && itemServer !== rawServer) continue
    if (itemType === cfgType && (item.username ?? '').trim() === cfgUser) {
      return item
    }
    if (!looseMatch && itemType === cfgType) {
      looseMatch = item
    }
  }
  return looseMatch
}

/** Format a proxy protocol cleanly for pill badges. */
export function formatProtocolBadge(type?: string | null): string {
  const t = (type || 'http').trim().toUpperCase()
  return t || 'HTTP'
}

/** Soft deterministic accent dot colors for groups. */
const GROUP_DOT_COLORS = [
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#6366f1', // indigo
  '#f97316', // orange
]

export function getGroupDotColor(groupId: string): string {
  let hash = 0
  for (let i = 0; i < groupId.length; i += 1) {
    hash = (hash * 31 + groupId.charCodeAt(i)) | 0
  }
  return GROUP_DOT_COLORS[Math.abs(hash) % GROUP_DOT_COLORS.length]
}

/**
 * Parse a single-line proxy string (or curl test command) pasted into forms for fast entry.
 * Supports:
 * - curl -x host:port -U "user:pass" ...
 * - protocol://user:pass@host:port
 * - protocol://host:port
 * - host:port:user:pass
 * - user:pass@host:port
 */
export function parseQuickProxyLine(raw: string): {
  type?: string
  server: string
  username?: string
  password?: string
} | null {
  const text = raw.trim()
  if (!text) return null

  // Support pasting B2Proxy's `curl -L -x host:port -U "user:pass" ipinfo.io` command directly.
  if (/^curl\s+/i.test(text)) {
    const proxyMatch = text.match(/(?:-x|--proxy)\s+["']?([^\s"']+)["']?/i)
    const authMatch = text.match(/(?:-U|--proxy-user)\s+["']?([^"'\s]+)["']?/i)
    if (proxyMatch) {
      let type = 'http'
      let server = proxyMatch[1]
      const scheme = server.match(/^(https?|socks4a?|socks5h?):\/\/(.+)$/i)
      if (scheme) {
        type = scheme[1].toLowerCase()
        if (type === 'socks5h') type = 'socks5'
        if (type === 'socks4a') type = 'socks4'
        server = scheme[2].replace(/\/+$/, '')
      }
      if (authMatch) {
        const colon = authMatch[1].indexOf(':')
        if (colon !== -1) {
          return {
            type,
            server,
            username: authMatch[1].slice(0, colon),
            password: authMatch[1].slice(colon + 1),
          }
        }
        return { type, server, username: authMatch[1] }
      }
      return { type, server }
    }
  }

  const schemeMatch = text.match(/^(https?|socks4a?|socks5h?):\/\/(.+)$/i)
  if (schemeMatch) {
    let type = schemeMatch[1].toLowerCase()
    if (type === 'socks5h') type = 'socks5'
    if (type === 'socks4a') type = 'socks4'
    const rest = schemeMatch[2].replace(/\/+$/, '')
    const atIndex = rest.lastIndexOf('@')
    if (atIndex !== -1) {
      const creds = rest.slice(0, atIndex)
      const server = rest.slice(atIndex + 1)
      const colon = creds.indexOf(':')
      if (colon !== -1) {
        return {
          type,
          server,
          username: decodeURIComponent(creds.slice(0, colon)),
          password: decodeURIComponent(creds.slice(colon + 1)),
        }
      }
      return { type, server, username: decodeURIComponent(creds) }
    }
    return { type, server: rest }
  }

  // user:pass@host:port
  const atIndex = text.lastIndexOf('@')
  if (atIndex !== -1) {
    const creds = text.slice(0, atIndex)
    const server = text.slice(atIndex + 1)
    const colon = creds.indexOf(':')
    if (colon !== -1) {
      return {
        server,
        username: creds.slice(0, colon),
        password: creds.slice(colon + 1),
      }
    }
    return { server, username: creds }
  }

  // host:port:user:pass (4 colon-separated parts, port is numeric)
  const parts = text.split(':')
  if (parts.length === 4 && /^\d+$/.test(parts[1])) {
    return {
      server: `${parts[0]}:${parts[1]}`,
      username: parts[2],
      password: parts[3],
    }
  }

  return null
}
