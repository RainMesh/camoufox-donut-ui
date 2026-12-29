import type { LibraryProxy, Profile, ProxyCheckRecord } from '@/lib/api'
import { matchLibraryProxy } from '@/lib/flag-utils'
import { hasRotatableSession } from '@/lib/sticky-proxy'

export type ProxyTier = 'residential' | 'datacenter' | null

export interface ProxyTierInfo {
  tier: ProxyTier
  displayName: string
}

const RESI_PREFIX_RE = /^(?:(?:\[|【)\s*(?:住宅|家宽|家宽住宅|静态住宅|动态住宅|resi|residential)\s*(?:\]|】)|(?:住宅|家宽|resi|residential)\s*[·•:\-–—/|])\s*/i
const DC_PREFIX_RE = /^(?:(?:\[|【)\s*(?:机房|节点|中转|代理|vps|dc|datacenter)\s*(?:\]|】)|(?:机房|节点|vps|dc|datacenter)\s*[·•:\-–—/|])\s*/i

const RESI_HINT_RE = /(?:住宅|家宽|b2proxy|iproyal|bestgo\.work|smartproxy|oxylabs|brightdata|decodo|residential)/i
const LOOPBACK_SERVER_RE = /^(?:[a-z0-9+.-]+:\/\/)?(?:127\.0\.0\.1|localhost|\[::1\]):/i
const DC_NAME_HINT_RE = /(?:机房|greencloud|\bgcp\b|\baws\b|\bazure\b|\biij\b|\bvultr\b|\blinode\b|\bvps\b)/i

/**
 * Semantic color class for proxy latency (ms), calibrated to Camoufox's 5s launch timeout:
 * - < 2000ms: green (fast)
 * - 2000-3999ms: amber (moderate / typical residential)
 * - >= 4000ms: red (slow / risks 5s launch timeout)
 */
export function latencyToneClass(latencyMs: number | null | undefined): string {
  if (latencyMs == null || !Number.isFinite(latencyMs)) return 'text-ink-faint'
  if (latencyMs < 2000) return 'text-ok'
  if (latencyMs < 4000) return 'text-warn'
  return 'text-danger'
}

export function latencyDotClass(latencyMs: number | null | undefined): string {
  if (latencyMs == null || !Number.isFinite(latencyMs)) return 'bg-ok'
  if (latencyMs < 2000) return 'bg-ok'
  if (latencyMs < 4000) return 'bg-warn'
  return 'bg-danger'
}

/**
 * Pick the fresher ProxyCheckRecord between a profile's own check and its
 * matched library proxy's check so deduplicated library checks immediately
 * show up on every profile sharing that proxy.
 */
export function pickNewestProxyCheck(
  primary: ProxyCheckRecord | null | undefined,
  secondary: ProxyCheckRecord | null | undefined,
): ProxyCheckRecord | null {
  if (!primary) return secondary ?? null
  if (!secondary) return primary
  const primaryTime = Date.parse(primary.checked_at || '')
  const secondaryTime = Date.parse(secondary.checked_at || '')
  if (Number.isFinite(secondaryTime) && (!Number.isFinite(primaryTime) || secondaryTime > primaryTime)) {
    return secondary
  }
  return primary
}

export function proxyDedupeKey(
  proxy: { type?: string | null; server?: string | null; username?: string | null } | null | undefined,
): string | null {
  const server = proxy?.server?.trim().toLowerCase()
  if (!server) return null
  const type = (proxy?.type ?? 'http').trim().toLowerCase() || 'http'
  const username = (proxy?.username ?? '').trim()
  return `${type}||${server}||${username}`
}

export type DeduplicatedCheckTarget =
  | { kind: 'library'; key: string; libraryProxy: LibraryProxy; profileIds: string[] }
  | { kind: 'profile'; key: string; representative: Profile; profileIds: string[] }

/**
 * Collapse multiple profiles sharing the exact same proxy endpoint into one
 * network check per unique node, preferring the library proxy check endpoint
 * when a profile matches a saved library entry and the caller can manage it.
 */
export function buildDeduplicatedProxyTargets(
  profiles: ReadonlyArray<Profile>,
  libraryProxies: ReadonlyArray<LibraryProxy>,
  preferLibraryCheck = true,
): DeduplicatedCheckTarget[] {
  const byKey = new Map<string, DeduplicatedCheckTarget>()
  const ordered: DeduplicatedCheckTarget[] = []

  for (const profile of profiles) {
    const key = proxyDedupeKey(profile.proxy_config)
    if (!key) continue

    const matched = preferLibraryCheck
      ? matchLibraryProxy(profile.proxy_config, [...libraryProxies])
      : null

    const bucketKey = matched ? `lib:${matched.id}` : `raw:${key}`
    const existing = byKey.get(bucketKey)
    if (existing) {
      existing.profileIds.push(profile.id)
      continue
    }

    const target: DeduplicatedCheckTarget = matched
      ? { kind: 'library', key: bucketKey, libraryProxy: matched, profileIds: [profile.id] }
      : { kind: 'profile', key: bucketKey, representative: profile, profileIds: [profile.id] }

    byKey.set(bucketKey, target)
    ordered.push(target)
  }

  return ordered
}

/**
 * Identify whether a proxy is residential or datacenter and strip redundant
 * `[住宅]` / `[机房]` text prefixes so the UI can render a crisp visual badge.
 */
export function parseProxyTier(
  name: string | null | undefined,
  config?: {
    type?: string | null
    server?: string | null
    username?: string | null
    password?: string | null
  } | null,
): ProxyTierInfo {
  const rawName = (name ?? '').trim()

  if (RESI_PREFIX_RE.test(rawName)) {
    const cleaned = rawName.replace(RESI_PREFIX_RE, '').trim()
    return { tier: 'residential', displayName: cleaned || rawName }
  }

  if (DC_PREFIX_RE.test(rawName)) {
    const cleaned = rawName.replace(DC_PREFIX_RE, '').trim()
    return { tier: 'datacenter', displayName: cleaned || rawName }
  }

  const normalizedConfig = config
    ? {
        type: config.type ?? undefined,
        server: config.server ?? undefined,
        username: config.username ?? undefined,
        password: config.password ?? undefined,
      }
    : null

  if (
    hasRotatableSession(normalizedConfig) ||
    RESI_HINT_RE.test(rawName) ||
    RESI_HINT_RE.test(config?.server ?? '')
  ) {
    return { tier: 'residential', displayName: rawName }
  }

  if (
    LOOPBACK_SERVER_RE.test(config?.server ?? '') ||
    DC_NAME_HINT_RE.test(rawName)
  ) {
    return { tier: 'datacenter', displayName: rawName }
  }

  return { tier: null, displayName: rawName }
}
