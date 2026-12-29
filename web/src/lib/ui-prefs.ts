import { API_BASE_URL, authHeaders, type ProfileViewConfig, type SavedFilter } from '@/lib/api'
import { LANGUAGE_KEY, type Locale } from '@/lib/i18n'

export type ThemePreference = 'light' | 'dark' | 'system'

export interface UiPrefs {
  locale?: Locale
  theme?: ThemePreference
  groupedView?: boolean
  collapsedGroups?: string[]
}

/**
 * Reserved hidden SavedFilter name used to persist UI preferences (language,
 * theme, group-collapse state) in Camoufox's own SQLite database.
 *
 * Necessary because the packaged desktop app binds a random localhost port
 * (`port=0`) on every launch and runs pywebview in private mode, wiping
 * browser-only storage (`localStorage` / cookies) on every restart.
 */
export const UI_PREFS_FILTER_NAME = '__camoufox_donut_ui_prefs__'

export const UI_PREFS_EVENT = 'camoufox-donut.ui-prefs-changed'
export const THEME_STORAGE_KEY = 'camoufox-donut.theme'
export const GROUPED_VIEW_STORAGE_KEY = 'camoufox-donut.grouped-view'
export const COLLAPSED_GROUPS_STORAGE_KEY = 'camoufox-donut.collapsed-groups'

const VALID_LOCALES = new Set<Locale>(['en', 'ru', 'zh-CN'])
const VALID_THEMES = new Set<ThemePreference>(['light', 'dark', 'system'])

interface CompactMeta {
  l?: Locale
  t?: ThemePreference
  g?: 0 | 1
}

export function encodeUiPrefsToViewConfig(prefs: UiPrefs): ProfileViewConfig {
  const meta: CompactMeta = {}
  if (prefs.locale && VALID_LOCALES.has(prefs.locale)) meta.l = prefs.locale
  if (prefs.theme && VALID_THEMES.has(prefs.theme)) meta.t = prefs.theme
  if (typeof prefs.groupedView === 'boolean') meta.g = prefs.groupedView ? 1 : 0

  // Pack collapsed group IDs cleanly within ViewConfig.search's 255-char limit.
  const collapsedIds = Array.isArray(prefs.collapsedGroups)
    ? [...new Set(prefs.collapsedGroups.map((id) => id.trim()).filter(Boolean))]
    : []
  let packedCollapsed = ''
  for (const id of collapsedIds) {
    const candidate = packedCollapsed ? `${packedCollapsed},${id}` : id
    if (candidate.length > 255) break
    packedCollapsed = candidate
  }

  return {
    search: packedCollapsed,
    status: 'all',
    group: JSON.stringify(meta),
    tags: [],
    sort_key: 'name',
    sort_direction: 'asc',
  }
}

export function decodeUiPrefsFromViewConfig(config: ProfileViewConfig | null | undefined): UiPrefs {
  const result: UiPrefs = {}
  if (!config) return result

  if (typeof config.group === 'string' && config.group.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(config.group) as Record<string, unknown>
      if (typeof parsed.l === 'string' && VALID_LOCALES.has(parsed.l as Locale)) {
        result.locale = parsed.l as Locale
      }
      if (typeof parsed.t === 'string' && VALID_THEMES.has(parsed.t as ThemePreference)) {
        result.theme = parsed.t as ThemePreference
      }
      if (parsed.g === 0 || parsed.g === 1) {
        result.groupedView = parsed.g === 1
      }
    } catch {
      // Ignore malformed metadata
    }
  }

  if (typeof config.search === 'string') {
    result.collapsedGroups = config.search
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return result
}

// --- Client-side singleton store & serialized backend sync -------------------

let cachedPrefs: UiPrefs = {}
let remoteRecord: { id: string; row_version: number } | null = null
let hydrated = false
let hydratingPromise: Promise<UiPrefs> | null = null
let syncEnabled = false
const userMutated = new Set<keyof UiPrefs>()
let pendingSaveTimer: ReturnType<typeof setTimeout> | null = null
let writeInFlight = false
let needsAnotherWrite = false

function readLocalCache(): UiPrefs {
  if (typeof window === 'undefined') return {}
  const prefs: UiPrefs = {}
  try {
    const loc = window.localStorage.getItem(LANGUAGE_KEY)
    if (loc && VALID_LOCALES.has(loc as Locale)) prefs.locale = loc as Locale

    const theme = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (theme && VALID_THEMES.has(theme as ThemePreference)) prefs.theme = theme as ThemePreference

    const gv = window.localStorage.getItem(GROUPED_VIEW_STORAGE_KEY)
    if (gv === '0' || gv === '1') prefs.groupedView = gv === '1'

    const rawCollapsed = window.localStorage.getItem(COLLAPSED_GROUPS_STORAGE_KEY)
    if (rawCollapsed) {
      const parsed = JSON.parse(rawCollapsed)
      if (Array.isArray(parsed)) {
        prefs.collapsedGroups = parsed.filter((item): item is string => typeof item === 'string')
      }
    }
  } catch {
    // Ignore blocked storage
  }
  return prefs
}

function writeLocalCache(prefs: UiPrefs) {
  if (typeof window === 'undefined') return
  try {
    if (prefs.locale) window.localStorage.setItem(LANGUAGE_KEY, prefs.locale)
    if (prefs.theme) window.localStorage.setItem(THEME_STORAGE_KEY, prefs.theme)
    if (typeof prefs.groupedView === 'boolean') {
      window.localStorage.setItem(GROUPED_VIEW_STORAGE_KEY, prefs.groupedView ? '1' : '0')
    }
    if (Array.isArray(prefs.collapsedGroups)) {
      window.localStorage.setItem(COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify(prefs.collapsedGroups))
    }
  } catch {
    // Ignore blocked storage
  }
}

function emitChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(UI_PREFS_EVENT))
  }
}

/** Silent fetch wrapper that never triggers global access-denied redirects. */
async function silentFetch(path: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
        ...(init?.headers ?? {}),
      },
    })
  } catch {
    return null
  }
}

async function fetchRemoteRecord(): Promise<SavedFilter | null> {
  const res = await silentFetch('/api/v1/saved-filters')
  if (!res || !res.ok) return null
  try {
    const body = (await res.json()) as { data?: { filters?: SavedFilter[] } }
    const filters = body.data?.filters ?? []
    return filters.find((item) => item.name === UI_PREFS_FILTER_NAME) ?? null
  } catch {
    return null
  }
}

async function flushRemoteSave(): Promise<void> {
  if (!syncEnabled) return
  if (writeInFlight) {
    needsAnotherWrite = true
    return
  }
  writeInFlight = true
  try {
    const config = encodeUiPrefsToViewConfig(cachedPrefs)
    if (!remoteRecord) {
      const existing = await fetchRemoteRecord()
      if (existing) {
        remoteRecord = { id: existing.id, row_version: existing.row_version }
      }
    }

    if (remoteRecord) {
      let res = await silentFetch(`/api/v1/saved-filters/${remoteRecord.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ config, row_version: remoteRecord.row_version }),
      })
      if (res && res.status === 409) {
        const latest = await fetchRemoteRecord()
        if (latest) {
          remoteRecord = { id: latest.id, row_version: latest.row_version }
          res = await silentFetch(`/api/v1/saved-filters/${remoteRecord.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ config, row_version: remoteRecord.row_version }),
          })
        }
      }
      if (res && res.ok) {
        const body = (await res.json()) as { data?: SavedFilter }
        if (body.data) {
          remoteRecord = { id: body.data.id, row_version: body.data.row_version }
        }
      }
    } else {
      const res = await silentFetch('/api/v1/saved-filters', {
        method: 'POST',
        body: JSON.stringify({ name: UI_PREFS_FILTER_NAME, config }),
      })
      if (res && res.ok) {
        const body = (await res.json()) as { data?: SavedFilter }
        if (body.data) {
          remoteRecord = { id: body.data.id, row_version: body.data.row_version }
        }
      }
    }
  } finally {
    writeInFlight = false
    if (needsAnotherWrite) {
      needsAnotherWrite = false
      void flushRemoteSave()
    }
  }
}

function scheduleRemoteSave() {
  if (!syncEnabled) return
  if (pendingSaveTimer) clearTimeout(pendingSaveTimer)
  pendingSaveTimer = setTimeout(() => {
    pendingSaveTimer = null
    void flushRemoteSave()
  }, 50)
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (!syncEnabled || !pendingSaveTimer) return
    clearTimeout(pendingSaveTimer)
    pendingSaveTimer = null
    const config = encodeUiPrefsToViewConfig(cachedPrefs)
    const headers = { 'Content-Type': 'application/json', ...authHeaders() }
    try {
      if (remoteRecord) {
        void fetch(`${API_BASE_URL}/api/v1/saved-filters/${remoteRecord.id}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ config, row_version: remoteRecord.row_version }),
          keepalive: true,
        })
      } else {
        void fetch(`${API_BASE_URL}/api/v1/saved-filters`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: UI_PREFS_FILTER_NAME, config }),
          keepalive: true,
        })
      }
    } catch {
      // Best-effort flush on exit
    }
  })
}

export function getCachedUiPrefs(): UiPrefs {
  if (!hydrated && Object.keys(cachedPrefs).length === 0) {
    cachedPrefs = readLocalCache()
  }
  return cachedPrefs
}

export function updateUiPrefs(patch: Partial<UiPrefs>): void {
  const base = getCachedUiPrefs()
  const next: UiPrefs = { ...base, ...patch }
  for (const key of Object.keys(patch) as (keyof UiPrefs)[]) {
    userMutated.add(key)
  }
  cachedPrefs = next
  writeLocalCache(next)
  emitChange()
  scheduleRemoteSave()
}

/**
 * Load persisted UI preferences from the Camoufox SQLite database once after
 * authentication succeeds, and enable automatic persistence for future edits.
 */
export function hydrateUiPrefs(canPersist: boolean): Promise<UiPrefs> {
  syncEnabled = canPersist
  if (!canPersist) return Promise.resolve(getCachedUiPrefs())
  if (hydrated) return Promise.resolve(cachedPrefs)
  if (hydratingPromise) return hydratingPromise

  hydratingPromise = (async () => {
    const local = readLocalCache()
    const record = await fetchRemoteRecord()
    if (record) {
      remoteRecord = { id: record.id, row_version: record.row_version }
      const remote = decodeUiPrefsFromViewConfig(record.config)
      const merged: UiPrefs = { ...local }
      if (remote.locale !== undefined && !userMutated.has('locale')) merged.locale = remote.locale
      if (remote.theme !== undefined && !userMutated.has('theme')) merged.theme = remote.theme
      if (remote.groupedView !== undefined && !userMutated.has('groupedView')) {
        merged.groupedView = remote.groupedView
      }
      if (remote.collapsedGroups !== undefined && !userMutated.has('collapsedGroups')) {
        merged.collapsedGroups = remote.collapsedGroups
      }
      // Keep only keys the user actively mutated while hydration was in flight.
      const finalPrefs: UiPrefs = { ...merged }
      if (userMutated.has('locale')) finalPrefs.locale = cachedPrefs.locale
      if (userMutated.has('theme')) finalPrefs.theme = cachedPrefs.theme
      if (userMutated.has('groupedView')) finalPrefs.groupedView = cachedPrefs.groupedView
      if (userMutated.has('collapsedGroups')) finalPrefs.collapsedGroups = cachedPrefs.collapsedGroups
      cachedPrefs = finalPrefs
      writeLocalCache(cachedPrefs)
      hydrated = true
      emitChange()
      if (userMutated.size > 0) scheduleRemoteSave()
    } else {
      cachedPrefs = { ...local, ...cachedPrefs }
      hydrated = true
      // If local or user changes already exist, push them to SQLite so next launch remembers them.
      if (Object.keys(cachedPrefs).length > 0) {
        scheduleRemoteSave()
      }
    }
    hydratingPromise = null
    return cachedPrefs
  })()

  return hydratingPromise
}
