'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Cookie,
  Copy,
  Crown,
  Dices,
  Download,
  Ellipsis,
  Globe,
  Layers,
  LoaderCircle,
  Network,
  PackageOpen,
  Pencil,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Tags,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react'

import { BatchProfileOperations } from '@/components/batch-profile-operations'
import { BrowserSetup } from '@/components/browser-setup'
import { CookieTransfer } from '@/components/cookie-transfer'
import { EmptyState } from '@/components/empty-state'
import { GroupPickerPopover } from '@/components/group-picker-popover'
import { useI18n } from '@/components/i18n-provider'
import { useAuth } from '@/components/login-gate'
import { ConfirmDialog, Modal } from '@/components/modal'
import { ProfileExtensionsModal } from '@/components/profile-extensions-modal'
import { ProfileForm } from '@/components/profile-form'
import { ProfileSyncPanel, syncPhaseLabel } from '@/components/profile-sync-panel'
import { ProfileTagsDialog } from '@/components/profile-tags-dialog'
import { BulkProxyPickerPopover, ProxyPickerPopover } from '@/components/proxy-picker-popover'
import { ResidentialProxyGeneratorModal } from '@/components/residential-proxy-generator'
import { SavedProfileViews } from '@/components/saved-profile-views'
import { ProfileTagsCell } from '@/components/tag-picker-popover'
import { TemplateFromProfileModal } from '@/components/template-from-profile-modal'
import { useToast } from '@/components/toast'
import {
  browsersAPI,
  browserCloseFailure,
  browserLaunchFailure,
  formatLastUsed,
  groupsAPI,
  hasGeography,
  isStaleWrite,
  OS_LABELS,
  profilesAPI,
  proxiesAPI,
  readProxyCheck,
  subscribeToProfileList,
  type Group,
  type LibraryProxy,
  type Profile,
  type ProfileViewConfig,
  type ProxyCheckRecord,
} from '@/lib/api'
import { MAX_BATCH_SIZE, type BatchTarget } from '@/lib/batch-queue'
import { getGroupDotColor, matchLibraryProxy } from '@/lib/flag-utils'
import { buildDeduplicatedProxyTargets } from '@/lib/proxy-tier'
import {
  extractResidentialTemplates,
  hasRotatableSession,
  rotateStickyProxyConfig,
} from '@/lib/sticky-proxy'
import {
  collectFamilyFleetCounts,
  FAMILY_MAX_SLOTS,
  familyScopeKey,
  parseFamilyFleetName,
} from '@/lib/family-badge'
import {
  collectTagCatalog,
  getBaseTagToneClass,
  matchesTagFilters,
  parseTag,
  type TagFilterMode,
} from '@/lib/tag-utils'
import { DEFAULT_VIEW, profileViewQuery, readProfileView } from '@/lib/profile-views'
import { profileSyncAPI, type ProfileSyncBinding } from '@/lib/sync-api'
import { getCachedUiPrefs, UI_PREFS_EVENT, updateUiPrefs } from '@/lib/ui-prefs'

type SortKey = 'name' | 'id' | 'group' | 'os' | 'status' | 'last_used'

export default function ProfilesPage() {
  const { t, locale } = useI18n()
  const { canManageAccess, role, revalidate: revalidateAuth } = useAuth()
  const can = (profile: Profile, permission: 'view' | 'edit' | 'launch' | 'export') =>
    canManageAccess || profile.permissions?.[permission] === true

  const [syncFor, setSyncFor] = useState<Profile | 'available' | null>(null)
  const [syncBindings, setSyncBindings] = useState<ProfileSyncBinding[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [libraryProxies, setLibraryProxies] = useState<LibraryProxy[]>([])
  const [running, setRunning] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [updatingGroupFor, setUpdatingGroupFor] = useState<Set<string>>(new Set())
  const [updatingProxyFor, setUpdatingProxyFor] = useState<Set<string>>(new Set())
  const [updatingTagsFor, setUpdatingTagsFor] = useState<Set<string>>(new Set())
  const [rotatingProxyFor, setRotatingProxyFor] = useState<Set<string>>(new Set())
  const [saveProxyProfile, setSaveProxyProfile] = useState<Profile | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [listLoaded, setListLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [archive, setArchive] = useState<{ file: File } | { profile: Profile } | null>(null)
  const [includePath, setIncludePath] = useState(false)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ProfileViewConfig['status']>('all')
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const [tagFilters, setTagFilters] = useState<string[]>([])
  const [tagFilterMode, setTagFilterMode] = useState<TagFilterMode>('include')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [quickGroupOpen, setQuickGroupOpen] = useState(false)
  const [quickGroupName, setQuickGroupName] = useState('')
  const [quickGroupBusy, setQuickGroupBusy] = useState(false)
  const [groupedView, setGroupedView] = useState(true)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const [formDefaultGroup, setFormDefaultGroup] = useState<string | null>(null)

  const [urlReady, setUrlReady] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [page, setPage] = useState(1)
  const perPage = 25

  const [checkingProxies, setCheckingProxies] = useState<Set<string>>(new Set())
  const [checkAllProgress, setCheckAllProgress] = useState<{ done: number; total: number } | null>(null)
  const checkAllCancelRef = useRef(false)
  const [checkingAllLibrary, setCheckingAllLibrary] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [confirm, setConfirm] = useState<null | {
    title: string
    body: string
    label: string
    run: () => Promise<void>
  }>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [cookiesFor, setCookiesFor] = useState<Profile | null>(null)
  const [extensionsFor, setExtensionsFor] = useState<Profile | null>(null)
  const [templateFor, setTemplateFor] = useState<Profile | null>(null)
  const [tagsFor, setTagsFor] = useState<Profile[] | null>(null)
  const [batch, setBatch] = useState<{ action: 'launch' | 'close'; targets: BatchTarget[] } | null>(null)

  const toast = useToast()
  const importRef = useRef<HTMLInputElement>(null)
  const archiveRef = useRef<HTMLInputElement>(null)

  const profileLoad = useRef<{ revision: number; pending?: Promise<void> }>({ revision: 0 })
  const loadProfiles = useCallback(() => {
    const load = profileLoad.current
    load.revision += 1
    if (load.pending) return load.pending

    async function run() {
      let revision
      do {
        revision = load.revision
        try {
          const collected: Profile[] = []
          for (let pageNumber = 1; pageNumber <= 200; pageNumber += 1) {
            const response = await profilesAPI.getProfiles({ page: pageNumber, per_page: 100 })
            collected.push(...response.profiles)
            if (revision !== load.revision || !response.has_next) break
            if (pageNumber === 200) {
              throw new Error(
                'The profile collection is too large to load completely. No partial filter results are shown.',
              )
            }
          }
          if (revision !== load.revision) continue
          setProfiles(collected)
          setListLoaded(true)
          const editable = new Set(
            collected
              .filter((row) => row.permissions?.edit ?? canManageAccess)
              .map((row) => row.id),
          )
          setSelected((current) => {
            const next = new Set([...current].filter((id) => editable.has(id)))
            return next.size === current.size ? current : next
          })
          setError(null)
          setLoading(false)
          if (canManageAccess) {
            try {
              const result = await profileSyncAPI.list()
              if (!Array.isArray(result.profiles)) throw new Error('Invalid sync status')
              setSyncBindings(result.profiles)
            } catch {
              setSyncBindings((current) =>
                current.map((binding) => ({ ...binding, phase: 'unknown' })),
              )
            }
          }
        } catch (err) {
          if (revision === load.revision) {
            setError(String(err instanceof Error ? err.message : err))
            setLoading(false)
          }
        }
      } while (revision !== load.revision)
    }

    load.pending = run().finally(() => {
      load.pending = undefined
    })
    return load.pending
  }, [canManageAccess])

  const runningRequest = useRef(0)
  const loadRunning = useCallback(async () => {
    const request = ++runningRequest.current
    try {
      const response = await browsersAPI.active()
      if (request === runningRequest.current) {
        setRunning(new Set(response.active_browsers.map((browser) => browser.profile_id)))
      }
    } catch {
      // Best-effort polling.
    }
  }, [])

  const groupsRequest = useRef(0)
  const loadGroups = useCallback(async () => {
    const request = ++groupsRequest.current
    try {
      const response = await groupsAPI.list()
      if (request === groupsRequest.current) {
        const ordered = [...response.groups].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
        )
        setGroups(ordered)
      }
    } catch {
      // Groups are optional context.
    }
  }, [])

  const loadLibraryProxies = useCallback(async () => {
    if (!canManageAccess) return
    try {
      const list = await proxiesAPI.list()
      setLibraryProxies(list)
    } catch {
      // Proxy library is optional context for inline assignment.
    }
  }, [canManageAccess])

  useEffect(() => {
    const syncPrefs = () => {
      const prefs = getCachedUiPrefs()
      if (typeof prefs.groupedView === 'boolean') {
        setGroupedView(prefs.groupedView)
      }
      if (Array.isArray(prefs.collapsedGroups)) {
        setCollapsedGroups(new Set(prefs.collapsedGroups))
      }
    }
    syncPrefs()
    window.addEventListener(UI_PREFS_EVENT, syncPrefs)
    return () => window.removeEventListener(UI_PREFS_EVENT, syncPrefs)
  }, [])

  const toggleGroupedView = useCallback(() => {
    setGroupedView((current) => {
      const next = !current
      updateUiPrefs({ groupedView: next })
      return next
    })
  }, [])

  const saveCollapsedGroups = useCallback((next: Set<string>) => {
    updateUiPrefs({ collapsedGroups: [...next] })
  }, [])

  const toggleGroupCollapse = useCallback(
    (key: string) => {
      setCollapsedGroups((current) => {
        const next = new Set(current)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        saveCollapsedGroups(next)
        return next
      })
    },
    [saveCollapsedGroups],
  )

  useEffect(() => {
    loadProfiles()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadGroups()
    loadLibraryProxies()
    loadRunning()
    const timer = setInterval(loadRunning, 5000)
    return () => clearInterval(timer)
  }, [loadProfiles, loadGroups, loadLibraryProxies, loadRunning])

  useEffect(() => {
    if (!role) return
    return subscribeToProfileList((nextRole) => {
      if (nextRole !== role) {
        void revalidateAuth().catch(() => undefined)
        return
      }
      void loadProfiles()
      void loadGroups()
      void loadRunning()
    })
  }, [role, revalidateAuth, loadProfiles, loadGroups, loadRunning])

  useEffect(() => {
    const close = (event: MouseEvent) => {
      const target = event.target as Element | null
      if (target?.closest('[data-menu-trigger], [role="menu"]')) return
      setMenuFor(null)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  const [filterForPage, setFilterForPage] = useState(() => ({
    search,
    statusFilter,
    groupFilter,
    tagFilters: tagFilters.join('\0'),
    tagFilterMode,
  }))
  if (
    filterForPage.search !== search ||
    filterForPage.statusFilter !== statusFilter ||
    filterForPage.groupFilter !== groupFilter ||
    filterForPage.tagFilters !== tagFilters.join('\0') ||
    filterForPage.tagFilterMode !== tagFilterMode
  ) {
    setFilterForPage({
      search,
      statusFilter,
      groupFilter,
      tagFilters: tagFilters.join('\0'),
      tagFilterMode,
    })
    setPage(1)
    setSelected(new Set())
  }

  const viewConfig = useMemo<ProfileViewConfig>(
    () => ({
      search,
      status: statusFilter,
      group: groupFilter,
      tags: tagFilters,
      sort_key: sortKey,
      sort_direction: sortDir,
    }),
    [search, statusFilter, groupFilter, tagFilters, sortKey, sortDir],
  )

  function applyView(config: ProfileViewConfig, targetPage = 1) {
    setSearch(config.search)
    setStatusFilter(config.status)
    setGroupFilter(config.group)
    setTagFilters(config.tags)
    setTagFilterMode('include')
    setSortKey(config.sort_key)
    setSortDir(config.sort_direction)
    setPage(targetPage)
    setSelected(new Set())
    setFilterForPage({
      search: config.search,
      statusFilter: config.status,
      groupFilter: config.group,
      tagFilters: config.tags.join('\0'),
      tagFilterMode: 'include',
    })
  }

  useEffect(() => {
    const read = () => {
      const view = readProfileView(new URLSearchParams(window.location.search))
      applyView(view.config, view.page)
      setUrlReady(true)
    }
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])

  const groupNames = useMemo(
    () => new Map(groups.map((group) => [group.id, group.name])),
    [groups],
  )

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>()
    let ungrouped = 0
    for (const profile of profiles) {
      if (!profile.group) {
        ungrouped += 1
      } else {
        counts.set(profile.group, (counts.get(profile.group) ?? 0) + 1)
      }
    }
    return { counts, ungrouped }
  }, [profiles])

  const normalizedTagFilterBases = useMemo(
    () => [...new Set(tagFilters.map((tag) => parseTag(tag).base).filter(Boolean))],
    [tagFilters],
  )

  const tagCatalog = useMemo(() => collectTagCatalog(profiles), [profiles])
  const familyFleetCounts = useMemo(() => collectFamilyFleetCounts(profiles), [profiles])

  const scopedTagCatalog = useMemo(() => {
    const scoped = profiles.filter((profile) => {
      if (statusFilter !== 'all' && profile.status !== statusFilter) return false
      if (groupFilter === '__ungrouped__' && profile.group) return false
      if (groupFilter && groupFilter !== '__ungrouped__' && profile.group !== groupFilter) return false
      return true
    })
    const scopedMap = new Map(collectTagCatalog(scoped).map((entry) => [entry.base, entry]))
    return {
      scopeTotal: scoped.length,
      entries: tagCatalog.map((entry) => {
        const inScope = scopedMap.get(entry.base)
        return {
          ...entry,
          scopedCount: inScope?.total ?? 0,
          scopedUnclaimed: Math.max(0, scoped.length - (inScope?.total ?? 0)),
        }
      }),
    }
  }, [profiles, statusFilter, groupFilter, tagCatalog])

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const filtered = profiles.filter((profile) => {
      if (statusFilter !== 'all' && profile.status !== statusFilter) return false
      if (groupFilter === '__ungrouped__' && profile.group) return false
      if (groupFilter && groupFilter !== '__ungrouped__' && profile.group !== groupFilter) return false
      if (!matchesTagFilters(profile.tags, normalizedTagFilterBases, tagFilterMode)) return false
      if (!needle) return true
      const matchedProxy = matchLibraryProxy(profile.proxy_config, libraryProxies)
      const haystack = [
        profile.name,
        profile.id,
        profile.notes ?? '',
        (profile.tags ?? []).join(' '),
        profile.proxy_config?.server ?? '',
        matchedProxy?.name ?? '',
        profile.proxy_check?.country ?? profile.proxy_config?.country ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(needle)
    })

    const direction = sortDir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'id':
          return a.id.localeCompare(b.id) * direction
        case 'group':
          return (
            (groupNames.get(a.group ?? '') ?? '').localeCompare(
              groupNames.get(b.group ?? '') ?? '',
              undefined,
              { numeric: true, sensitivity: 'base' },
            ) * direction
          )
        case 'os':
          return (a.browser_settings?.os ?? '').localeCompare(b.browser_settings?.os ?? '') * direction
        case 'status':
          return a.status.localeCompare(b.status) * direction
        case 'last_used':
          return (
            (new Date(a.last_used ?? 0).getTime() - new Date(b.last_used ?? 0).getTime()) * direction
          )
        default:
          return a.name.localeCompare(b.name, undefined, { numeric: true }) * direction
      }
    })
  }, [
    profiles,
    search,
    statusFilter,
    groupFilter,
    normalizedTagFilterBases,
    tagFilterMode,
    sortKey,
    sortDir,
    groupNames,
    libraryProxies,
  ])

  const selectedWithGeography = useMemo(
    () => profiles.filter((profile) => selected.has(profile.id) && hasGeography(profile)).length,
    [profiles, selected],
  )

  const selectedWithProxy = useMemo(
    () => profiles.filter((profile) => selected.has(profile.id) && profile.proxy_config).length,
    [profiles, selected],
  )

  const selectedRotatable = useMemo(
    () =>
      profiles.filter(
        (profile) =>
          selected.has(profile.id) &&
          canManageAccess &&
          !running.has(profile.id) &&
          hasRotatableSession(profile.proxy_config),
      ),
    [profiles, selected, canManageAccess, running],
  )

  const residentialTemplates = useMemo(
    () => extractResidentialTemplates(profiles),
    [profiles],
  )

  const isGroupedMode = groupedView && groupFilter === null
  const isSearching = search.trim().length > 0 || normalizedTagFilterBases.length > 0

  const groupedSections = useMemo(() => {
    if (!isGroupedMode) return []
    const buckets = new Map<string, Profile[]>()
    for (const profile of visible) {
      const key = profile.group || '__ungrouped__'
      const list = buckets.get(key)
      if (list) list.push(profile)
      else buckets.set(key, [profile])
    }

    const namedSections: { key: string; name: string; color: string | null; profiles: Profile[] }[] = []
    const seen = new Set<string>()

    for (const group of groups) {
      const items = buckets.get(group.id)
      if (items && items.length > 0) {
        namedSections.push({
          key: group.id,
          name: group.name,
          color: getGroupDotColor(group.id),
          profiles: items,
        })
        seen.add(group.id)
      }
    }

    for (const [key, items] of buckets.entries()) {
      if (key === '__ungrouped__' || seen.has(key)) continue
      namedSections.push({
        key,
        name: groupNames.get(key) ?? key,
        color: getGroupDotColor(key),
        profiles: items,
      })
    }

    const groupDir = sortKey === 'group' && sortDir === 'desc' ? -1 : 1
    namedSections.sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) * groupDir,
    )

    const sections = [...namedSections]
    const ungroupedItems = buckets.get('__ungrouped__')
    if (ungroupedItems && ungroupedItems.length > 0) {
      sections.push({
        key: '__ungrouped__',
        name: t('Ungrouped'),
        color: null,
        profiles: ungroupedItems,
      })
    }

    return sections
  }, [isGroupedMode, visible, groups, groupNames, sortKey, sortDir, t])

  const allGroupsCollapsed =
    groupedSections.length > 0 && groupedSections.every((section) => collapsedGroups.has(section.key))

  const toggleAllGroups = useCallback(() => {
    setCollapsedGroups((current) => {
      const allKeys = groupedSections.map((section) => section.key)
      const currentlyAllCollapsed = allKeys.length > 0 && allKeys.every((key) => current.has(key))
      const next = currentlyAllCollapsed ? new Set<string>() : new Set(allKeys)
      saveCollapsedGroups(next)
      return next
    })
  }, [groupedSections, saveCollapsedGroups])

  const totalPages = Math.max(1, Math.ceil(visible.length / perPage))
  const currentPage = Math.min(page, totalPages)
  const pageRows = isGroupedMode ? visible : visible.slice((currentPage - 1) * perPage, currentPage * perPage)
  const availableTags = useMemo(() => tagCatalog.map((entry) => entry.base), [tagCatalog])

  function toggleTagFilter(baseTag: string) {
    const base = parseTag(baseTag).base
    if (!base) return
    setTagFilters((current) => {
      const normalized = [...new Set(current.map((tag) => parseTag(tag).base).filter(Boolean))]
      if (normalized.includes(base)) {
        return normalized.filter((item) => item !== base)
      }
      return [...normalized, base]
    })
  }

  async function handleInlineTagsMutate(profile: Profile, add: string[], remove: string[]) {
    if (add.length === 0 && remove.length === 0) return
    setUpdatingTagsFor((current) => new Set(current).add(profile.id))
    try {
      const response = await profilesAPI.bulkTags([profile], add, remove)
      if (response.updated.length > 0) {
        const fresh = response.updated[0]
        setProfiles((current) => current.map((row) => (row.id === fresh.id ? fresh : row)))
      } else if (response.skipped.length > 0) {
        toast('error', t('Could not update tags'), t(response.skipped[0].reason))
        await loadProfiles()
      }
    } catch (err) {
      toast('error', t('Could not update tags'), String(err))
    } finally {
      setUpdatingTagsFor((current) => {
        const next = new Set(current)
        next.delete(profile.id)
        return next
      })
    }
  }

  useEffect(() => {
    if (!urlReady || loading) return
    const query = profileViewQuery(viewConfig, currentPage, new URLSearchParams(window.location.search))
    const target = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    window.history.replaceState(null, '', target)
  }, [viewConfig, currentPage, urlReady, loading])

  const allOnPageSelected = pageRows.length > 0 && pageRows.every((row) => selected.has(row.id))

  function closeMenu(profileId: string) {
    document.querySelector<HTMLButtonElement>(`[data-menu-trigger="${profileId}"]`)?.focus()
    setMenuFor(null)
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  async function withBusy(id: string, action: () => Promise<void>) {
    setBusy((current) => new Set(current).add(id))
    try {
      await action()
    } finally {
      setBusy((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    }
  }

  async function launch(profile: Profile) {
    await withBusy(profile.id, async () => {
      try {
        await profilesAPI.startProfile(profile.id)
        await Promise.all([loadRunning(), loadProfiles()])
      } catch (err) {
        toast('error', t('Could not launch browser'), browserLaunchFailure(err, t) ?? String(err))
      }
    })
  }

  async function stop(profile: Profile) {
    await withBusy(profile.id, async () => {
      try {
        await profilesAPI.closeProfile(profile.id)
        await loadRunning()
      } catch (err) {
        toast('error', t('Could not close browser'), browserCloseFailure(err, t) ?? String(err))
      }
    })
  }

  async function handleQuickCreateGroup(name: string): Promise<Group | null> {
    try {
      const created = await groupsAPI.create({ name })
      setGroups((current) =>
        [...current, created].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
        ),
      )
      toast('ok', t('Group created'), created.name)
      return created
    } catch (err) {
      toast('error', t('Could not create group'), String(err))
      return null
    }
  }

  async function handleBarQuickGroup(event: React.FormEvent) {
    event.preventDefault()
    const name = quickGroupName.trim()
    if (!name || quickGroupBusy) return
    setQuickGroupBusy(true)
    try {
      const created = await handleQuickCreateGroup(name)
      if (created) {
        setQuickGroupName('')
        setQuickGroupOpen(false)
        setGroupFilter(created.id)
      }
    } finally {
      setQuickGroupBusy(false)
    }
  }

  async function handleInlineGroupChange(profile: Profile, groupId: string | null) {
    if ((profile.group ?? null) === groupId) return
    setUpdatingGroupFor((current) => new Set(current).add(profile.id))
    try {
      const updated = await profilesAPI.updateProfile(profile.id, {
        group: groupId,
        row_version: profile.row_version,
      })
      setProfiles((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      void loadGroups()
      const label = groupId ? groupNames.get(groupId) ?? groupId : t('No group')
      toast('ok', t('Group updated'), `${profile.name} → ${label}`)
    } catch (err) {
      if (isStaleWrite(err)) {
        await loadProfiles()
        toast('error', t('Someone else changed this profile'), t('List refreshed. Please try again.'))
      } else {
        toast('error', t('Could not update profile'), String(err))
      }
    } finally {
      setUpdatingGroupFor((current) => {
        const next = new Set(current)
        next.delete(profile.id)
        return next
      })
    }
  }

  async function handleInlineProxyChange(profile: Profile, proxy: LibraryProxy | null) {
    setUpdatingProxyFor((current) => new Set(current).add(profile.id))
    try {
      if (proxy === null) {
        const updated = await profilesAPI.updateProfile(profile.id, {
          proxy_config: null,
          row_version: profile.row_version,
        })
        setProfiles((current) => current.map((item) => (item.id === updated.id ? updated : item)))
        toast('ok', t('Proxy cleared'), `${profile.name} → ${t('Direct connection')}`)
      } else {
        const result = await proxiesAPI.assign(proxy, [
          { id: profile.id, row_version: profile.row_version },
        ])
        if (result.skipped.length > 0) {
          await Promise.all([loadProfiles(), loadLibraryProxies()])
          toast('error', t('Could not assign proxy'), t(result.skipped[0].reason))
        } else {
          const refreshed = await profilesAPI.getProfile(profile.id)
          setProfiles((current) => current.map((item) => (item.id === refreshed.id ? refreshed : item)))
          toast('ok', t('Proxy assigned'), `${profile.name} → ${proxy.name}`)
        }
      }
    } catch (err) {
      if (isStaleWrite(err)) {
        await Promise.all([loadProfiles(), loadLibraryProxies()])
        toast('error', t('Someone else changed this profile'), t('List refreshed. Please try again.'))
      } else {
        toast('error', t('Could not assign proxy'), String(err))
      }
    } finally {
      setUpdatingProxyFor((current) => {
        const next = new Set(current)
        next.delete(profile.id)
        return next
      })
    }
  }

  async function handleBulkGroupAssign(groupId: string | null) {
    const targets = profiles.filter((p) => selected.has(p.id) && can(p, 'edit'))
    if (!targets.length || bulkBusy) return
    setBulkBusy(true)
    let updatedCount = 0
    let failedCount = 0
    try {
      for (const profile of targets) {
        try {
          await profilesAPI.updateProfile(profile.id, {
            group: groupId,
            row_version: profile.row_version,
          })
          updatedCount += 1
        } catch {
          failedCount += 1
        }
      }
      await Promise.all([loadProfiles(), loadGroups()])
      setSelected(new Set())
      const label = groupId ? groupNames.get(groupId) ?? groupId : t('No group')
      if (failedCount > 0) {
        toast(
          'error',
          t('Updated {count} profiles, {failed} failed', { count: updatedCount, failed: failedCount }),
          label,
        )
      } else {
        toast('ok', t('Assigned group to {count} profiles', { count: updatedCount }), label)
      }
    } finally {
      setBulkBusy(false)
    }
  }

  async function handleBulkProxyAssign(proxy: LibraryProxy | null) {
    const targets = profiles.filter((p) => selected.has(p.id) && can(p, 'edit'))
    if (!targets.length || bulkBusy) return
    setBulkBusy(true)
    try {
      if (proxy === null) {
        let cleared = 0
        let failed = 0
        for (const profile of targets) {
          try {
            await profilesAPI.updateProfile(profile.id, {
              proxy_config: null,
              row_version: profile.row_version,
            })
            cleared += 1
          } catch {
            failed += 1
          }
        }
        await loadProfiles()
        setSelected(new Set())
        if (failed > 0) {
          toast('error', t('Updated {count} profiles, {failed} failed', { count: cleared, failed }))
        } else {
          toast('ok', t('Cleared proxy on {count} profiles', { count: cleared }))
        }
      } else {
        const result = await proxiesAPI.assign(
          proxy,
          targets.slice(0, 100).map(({ id, row_version }) => ({ id, row_version })),
        )
        await Promise.all([loadProfiles(), loadLibraryProxies()])
        setSelected(new Set())
        if (result.skipped.length > 0) {
          toast(
            result.assigned.length > 0 ? 'info' : 'error',
            t('Assigned to {count} profiles.', { count: result.assigned.length }),
            t('{count} profiles skipped', { count: result.skipped.length }),
          )
        } else {
          toast('ok', t('Assigned to {count} profiles.', { count: result.assigned.length }), proxy.name)
        }
      }
    } catch (err) {
      await Promise.all([loadProfiles(), loadLibraryProxies()])
      toast('error', t('Could not assign proxy'), String(err))
    } finally {
      setBulkBusy(false)
    }
  }

  function download(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  async function exportArchive(profile: Profile, includeExecutablePath = false) {
    toast('info', t('Packing the profile…'), t('Cookies and history make this take a moment.'))
    try {
      const blob = await profilesAPI.exportArchive(profile.id, includeExecutablePath)
      const safe = profile.name.replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^-|-$/g, '')
      download(blob, `${safe || profile.id}.camoufox.zip`)
      toast(
        'ok',
        t('Profile exported'),
        t('The archive holds session cookies and the proxy password — keep it like a password.'),
      )
    } catch (err) {
      toast('error', t('Could not export the profile'), String(err))
    }
  }

  async function importArchive(file: File, includeExecutablePath: boolean) {
    try {
      const profile = await profilesAPI.importArchive(file, includeExecutablePath)
      toast('ok', t('Profile imported'), profile.name)
      loadProfiles()
    } catch (err) {
      toast('error', t('Could not import the profile'), String(err))
    }
  }

  async function clone(profile: Profile) {
    try {
      await profilesAPI.cloneProfile(profile.id, t('{name} copy', { name: profile.name }))
      toast('ok', t('Profile cloned'), t('{name} copy', { name: profile.name }))
      loadProfiles()
    } catch (err) {
      toast('error', t('Could not clone profile'), String(err))
    }
  }

  async function checkProxy(profile: Profile, silentError = false): Promise<ProxyCheckRecord | null> {
    setCheckingProxies((current) => new Set(current).add(profile.id))
    try {
      const result = await profilesAPI.checkProxy(profile.id)
      const record: ProxyCheckRecord = {
        checked_at: result.checked_at ?? new Date().toISOString(),
        reachable: result.reachable,
        error: result.error,
        latency_ms: result.latency_ms,
        ip: result.location?.ip ?? null,
        country: result.location?.country ?? null,
        timezone: result.location?.timezone ?? null,
        findings: result.findings,
      }
      setProfiles((current) =>
        current.map((row) => (row.id === profile.id ? { ...row, proxy_check: record } : row)),
      )
      return record
    } catch (err) {
      if (!silentError) {
        toast('error', t('Could not check the proxy'), String(err))
      }
      return null
    } finally {
      setCheckingProxies((current) => {
        const next = new Set(current)
        next.delete(profile.id)
        return next
      })
    }
  }

  async function checkAllVisibleProxies() {
    if (checkAllProgress) {
      checkAllCancelRef.current = true
      return
    }
    const targets = visible.filter((p) => can(p, 'edit') && !!p.proxy_config?.server)
    if (targets.length === 0) return

    const uniqueTargets = buildDeduplicatedProxyTargets(targets, libraryProxies, canManageAccess)
    if (uniqueTargets.length === 0) return

    checkAllCancelRef.current = false
    let done = 0
    let okCount = 0
    let failCount = 0
    const queue = [...uniqueTargets]
    setCheckAllProgress({ done: 0, total: uniqueTargets.length })

    const setGroupChecking = (ids: string[], active: boolean) => {
      setCheckingProxies((current) => {
        const next = new Set(current)
        for (const id of ids) {
          if (active) next.add(id)
          else next.delete(id)
        }
        return next
      })
    }

    const workerCount = Math.min(4, uniqueTargets.length)
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (queue.length > 0 && !checkAllCancelRef.current) {
          const next = queue.shift()
          if (!next) break
          setGroupChecking(next.profileIds, true)
          let reachable = false
          try {
            if (next.kind === 'library') {
              const checked = await proxiesAPI.check(next.libraryProxy.id)
              setLibraryProxies((current) =>
                current.map((item) => (item.id === checked.id ? checked : item)),
              )
              reachable = !!checked.last_check?.reachable
            } else {
              const result = await profilesAPI.checkProxy(next.representative.id)
              const record: ProxyCheckRecord = {
                checked_at: result.checked_at ?? new Date().toISOString(),
                reachable: result.reachable,
                error: result.error,
                latency_ms: result.latency_ms,
                ip: result.location?.ip ?? null,
                country: result.location?.country ?? null,
                timezone: result.location?.timezone ?? null,
                findings: result.findings,
              }
              const idSet = new Set(next.profileIds)
              setProfiles((current) =>
                current.map((row) => (idSet.has(row.id) ? { ...row, proxy_check: record } : row)),
              )
              reachable = record.reachable
            }
          } catch {
            reachable = false
          } finally {
            setGroupChecking(next.profileIds, false)
          }
          done += 1
          if (reachable) okCount += 1
          else failCount += 1
          setCheckAllProgress({ done, total: uniqueTargets.length })
        }
      }),
    )

    const cancelled = checkAllCancelRef.current
    setCheckAllProgress(null)
    const dedupedNote =
      targets.length > uniqueTargets.length
        ? t('Synced to {profiles} profiles (deduplicated)', { profiles: targets.length })
        : undefined
    if (cancelled) {
      toast(
        'info',
        t('Proxy check stopped'),
        t('{ok} reachable, {failed} failed ({done}/{total})', {
          ok: okCount,
          failed: failCount,
          done,
          total: uniqueTargets.length,
        }),
      )
    } else if (failCount > 0) {
      toast(
        okCount > 0 ? 'info' : 'error',
        t('Proxy check finished'),
        t('{ok} reachable, {failed} failed', { ok: okCount, failed: failCount }),
      )
    } else {
      toast('ok', t('All {count} proxies reachable', { count: okCount }), dedupedNote)
    }
  }

  async function checkAllLibraryProxies() {
    if (checkingAllLibrary || !canManageAccess || libraryProxies.length === 0) return
    setCheckingAllLibrary(true)
    const queue = [...libraryProxies]
    let okCount = 0
    let failCount = 0
    try {
      const workerCount = Math.min(4, queue.length)
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (queue.length > 0) {
            const next = queue.shift()
            if (!next) break
            try {
              const checked = await proxiesAPI.check(next.id)
              setLibraryProxies((current) =>
                current.map((item) => (item.id === checked.id ? checked : item)),
              )
              if (checked.last_check?.reachable) okCount += 1
              else failCount += 1
            } catch {
              failCount += 1
            }
          }
        }),
      )
      if (failCount > 0) {
        toast(
          okCount > 0 ? 'info' : 'error',
          t('Proxy check finished'),
          t('{ok} reachable, {failed} failed', { ok: okCount, failed: failCount }),
        )
      } else if (okCount > 0) {
        toast('ok', t('All {count} proxies reachable', { count: okCount }))
      }
    } finally {
      setCheckingAllLibrary(false)
    }
  }

  async function rotateProfileSession(profile: Profile, silentToast = false): Promise<boolean> {
    const rotated = rotateStickyProxyConfig(profile.proxy_config)
    if (!rotated) return false

    const oldIp = profile.proxy_check?.ip ?? null
    setRotatingProxyFor((current) => new Set(current).add(profile.id))
    try {
      const updated = await profilesAPI.updateProfile(profile.id, {
        proxy_config: rotated.nextProxy,
        row_version: profile.row_version,
      })
      setProfiles((current) => current.map((item) => (item.id === updated.id ? updated : item)))

      // Automatically check the rotated session so the user immediately sees the new exit IP & latency.
      const checkRecord = await checkProxy(updated)
      if (!silentToast) {
        if (checkRecord?.reachable) {
          const ipChange =
            oldIp && checkRecord.ip && oldIp !== checkRecord.ip
              ? `${oldIp} → ${checkRecord.ip}`
              : checkRecord.ip ?? `session-${rotated.newSession}`
          const latency = checkRecord.latency_ms != null ? ` · ${checkRecord.latency_ms} ms` : ''
          toast('ok', t('Session IP rotated'), `${profile.name}: ${ipChange}${latency}`)
        } else if (checkRecord) {
          toast(
            'error',
            t('Session rotated, but check failed'),
            `${profile.name}: ${checkRecord.error ?? t('Proxy unreachable')}`,
          )
        } else {
          toast('ok', t('Session IP rotated'), `${profile.name} · session-${rotated.newSession}`)
        }
      }
      return true
    } catch (err) {
      if (isStaleWrite(err)) {
        await loadProfiles()
        if (!silentToast) {
          toast('error', t('Someone else changed this profile'), t('List refreshed. Please try again.'))
        }
      } else if (!silentToast) {
        toast('error', t('Could not rotate session IP'), String(err))
      }
      return false
    } finally {
      setRotatingProxyFor((current) => {
        const next = new Set(current)
        next.delete(profile.id)
        return next
      })
    }
  }

  async function rotateSelectedSessions() {
    const queue = [...selectedRotatable]
    if (!queue.length || bulkBusy) return
    setBulkBusy(true)
    let okCount = 0
    let failCount = 0
    try {
      const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const ok = await rotateProfileSession(next, true)
          if (ok) okCount += 1
          else failCount += 1
        }
      })
      await Promise.all(workers)
      if (failCount > 0) {
        toast(
          'error',
          t('Rotated {count} sessions, {failed} failed', { count: okCount, failed: failCount }),
        )
      } else {
        toast('ok', t('Rotated and checked {count} sessions', { count: okCount }))
      }
    } finally {
      setBulkBusy(false)
    }
  }

  async function checkSelectedProxies() {
    const queue = profiles.filter((profile) => selected.has(profile.id) && profile.proxy_config)
    if (!queue.length) return

    const total = queue.length
    let clean = 0
    let flagged = 0
    let unchecked = 0
    const workers = Array.from({ length: Math.min(5, total) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const record = await checkProxy(next)
        if (!record) unchecked += 1
        else if (readProxyCheck(record).tone === 'ok') clean += 1
        else flagged += 1
      }
    })
    await Promise.all(workers)

    const parts = [
      flagged ? t('{count} need attention', { count: flagged }) : null,
      unchecked ? t('{count} could not be checked', { count: unchecked }) : null,
    ].filter(Boolean)

    if (parts.length) {
      toast('error', parts.join(', '), t('of {count} selected. The rows carry the detail.', { count: total }))
    } else {
      toast('ok', clean === 1 ? t('1 proxy is healthy') : t('{count} proxies are healthy', { count: clean }))
    }
  }

  function askDelete(profile: Profile) {
    setConfirm({
      title: t('Move profile to Trash'),
      body: t('"{name}" and its browser data will move to Trash. You can restore them from the sidebar.', {
        name: profile.name,
      }),
      label: t('Move to Trash'),
      run: async () => {
        await profilesAPI.deleteProfile(profile.id)
        toast('ok', t('Profile moved to Trash'), profile.name)
        setSelected((current) => {
          const next = new Set(current)
          next.delete(profile.id)
          return next
        })
        loadProfiles()
      },
    })
  }

  function askBulkDelete() {
    const count = selected.size
    setConfirm({
      title: count === 1 ? t('Move 1 profile to Trash') : t('Move {count} profiles to Trash', { count }),
      body: t('The selected profiles and their browser data will move to Trash. You can restore them from the sidebar.'),
      label: t('Move to Trash'),
      run: async () => {
        for (const id of selected) await profilesAPI.deleteProfile(id)
        toast('ok', count === 1 ? t('Moved 1 profile to Trash') : t('Moved {count} profiles to Trash', { count }))
        setSelected(new Set())
        loadProfiles()
      },
    })
  }

  function askClearGeography() {
    const ids = profiles.filter((p) => selected.has(p.id) && hasGeography(p)).map((p) => p.id)
    setConfirm({
      title:
        ids.length === 1
          ? t('Clear geography of 1 profile')
          : t('Clear geography of {count} profiles', { count: ids.length }),
      body: t(
        "The stored timezone and coordinates are unset, so Camoufox derives both — and the WebRTC address — from where each profile's proxy comes out, as a profile created today does. Languages and the pinned machine are untouched.",
      ),
      label: t('Clear'),
      run: async () => {
        const result = await profilesAPI.clearGeography(ids)
        toast(
          'ok',
          result.cleared.length === 1
            ? t('Cleared 1 profile')
            : t('Cleared {count} profiles', { count: result.cleared.length }),
        )
        setSelected(new Set())
        loadProfiles()
      },
    })
  }

  function askCloseAll() {
    setConfirm({
      title: t('Close all browsers'),
      body:
        running.size === 1
          ? t('1 running browser will be closed.')
          : t('{count} running browsers will be closed.', { count: running.size }),
      label: t('Close all'),
      run: async () => {
        const result = await browsersAPI.closeAll()
        toast('ok', result.message)
        loadRunning()
      },
    })
  }

  async function runConfirmed() {
    if (!confirm) return
    const action = confirm
    setConfirm(null)
    try {
      await action.run()
    } catch (err) {
      toast('error', t('Action failed'), browserCloseFailure(err, t) ?? String(err))
    }
  }

  async function exportExcel() {
    setExportOpen(false)
    try {
      const blob = await profilesAPI.exportExcel()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'camoufox-profiles.xlsx'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast('ok', t('Exported to camoufox-profiles.xlsx'), t('The file contains proxy passwords in clear text.'))
    } catch (err) {
      toast('error', t('Export failed'), String(err))
    }
  }

  async function importExcel(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const result = await profilesAPI.importExcel(file)
      if (result.success) {
        toast('ok', t('Imported {count} profiles', { count: result.data?.created_count ?? 0 }))
        loadProfiles()
      } else {
        toast(
          'error',
          t('Import finished with errors'),
          (result.data?.errors ?? []).slice(0, 3).join('\n') || result.message,
        )
      }
    } catch (err) {
      toast('error', t('Import failed'), String(err))
    }
  }

  const activeExtraFilters =
    (statusFilter !== 'all' ? 1 : 0) + tagFilters.length + (search.trim() ? 1 : 0)

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 flex min-h-[54px] flex-wrap items-center gap-2.5 border-b border-line bg-canvas/90 px-5 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <h1 className="text-[15px] font-semibold tracking-tight text-ink">{t('Profiles')}</h1>
          <span className="rounded-full bg-raised px-2 py-0.5 font-mono text-[11px] font-medium text-ink-dim">
            {visible.length}
          </span>
        </div>

        <div className="relative ml-1 min-w-[180px] flex-1 max-w-[280px]">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            className="field field-compact pl-8 pr-7 text-[12.5px]"
            placeholder={t('Search name, ID or proxy')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label={t('Search profiles')}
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
          className="field field-compact w-[124px] text-[12.5px]"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as ProfileViewConfig['status'])}
          aria-label={t('Filter by status')}
        >
          <option value="all">{t('All statuses')}</option>
          <option value="active">{t('Active')}</option>
          <option value="inactive">{t('Inactive')}</option>
          <option value="blocked">{t('Blocked')}</option>
          <option value="maintenance">{t('Maintenance')}</option>
        </select>

        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          className={`btn h-[32px] px-2.5 text-[12.5px] ${
            filtersOpen || tagFilters.length > 0 ? 'btn-default border-line-strong' : 'btn-ghost'
          }`}
          title={t('Filters & saved views')}
        >
          <SlidersHorizontal size={13} />
          <span>{t('Views')}</span>
          {tagFilters.length > 0 && (
            <span className="rounded-full bg-signal px-1.5 py-px font-mono text-[10px] text-signal-fg">
              {tagFilters.length}
            </span>
          )}
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          {running.size > 0 && (canManageAccess || role === 'operator') && (
            <button className="btn btn-default h-[32px] text-[12.5px]" onClick={askCloseAll}>
              <Square size={11} fill="currentColor" className="text-danger" />
              {t('Close {count} running', { count: running.size })}
            </button>
          )}
          {canManageAccess && (
            <button
              className="btn btn-ghost h-[32px] w-[32px] p-0"
              onClick={() => setSyncFor('available')}
              title={t('Profiles from trusted devices')}
              aria-label={t('Profiles from trusted devices')}
            >
              <Globe size={14} />
            </button>
          )}
          {profiles.some((profile) => can(profile, 'export')) && (
            <button
              className="btn btn-ghost h-[32px] w-[32px] p-0"
              onClick={() => setExportOpen(true)}
              title={t('Export to Excel')}
              aria-label={t('Export to Excel')}
            >
              <Download size={14} />
            </button>
          )}
          {canManageAccess && (
            <>
              <button
                className="btn btn-ghost h-[32px] w-[32px] p-0"
                onClick={() => importRef.current?.click()}
                title={t('Import from Excel')}
                aria-label={t('Import from Excel')}
              >
                <Upload size={14} />
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={importExcel}
                className="hidden"
              />
              <button
                className="btn btn-ghost h-[32px] w-[32px] p-0"
                onClick={() => archiveRef.current?.click()}
                title={t('Import a profile archive')}
                aria-label={t('Import a profile archive')}
              >
                <PackageOpen size={14} />
              </button>
              <input
                ref={archiveRef}
                type="file"
                accept=".zip"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) {
                    setIncludePath(false)
                    setArchive({ file })
                  }
                }}
                className="hidden"
              />
              <button
                className="btn btn-primary h-[32px] text-[12.5px]"
                onClick={() => {
                  setEditing(null)
                  setFormDefaultGroup(groupFilter)
                  setFormOpen(true)
                }}
              >
                <Plus size={14} strokeWidth={2.25} />
                {t('New profile')}
              </button>
            </>
          )}
        </div>
      </header>

      {/* Donut-style Group Quick-Switch Pill Bar */}
      <div
        aria-label={t('Quick group switcher')}
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-line bg-surface/50 px-5 py-2"
      >
        <button
          type="button"
          onClick={() => setGroupFilter(null)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
            groupFilter === null
              ? 'bg-signal text-signal-fg shadow-xs'
              : 'text-ink-dim hover:bg-raised hover:text-ink'
          }`}
        >
          <span>{t('All groups')}</span>
          <span
            className={`font-mono text-[11px] ${
              groupFilter === null ? 'opacity-75' : 'text-ink-faint'
            }`}
          >
            {profiles.length}
          </span>
        </button>

        {(groupCounts.ungrouped > 0 || groupFilter === '__ungrouped__') && (
          <button
            type="button"
            onClick={() => setGroupFilter('__ungrouped__')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
              groupFilter === '__ungrouped__'
                ? 'bg-signal text-signal-fg shadow-xs'
                : 'text-ink-dim hover:bg-raised hover:text-ink'
            }`}
          >
            <span>{t('Ungrouped')}</span>
            <span
              className={`font-mono text-[11px] ${
                groupFilter === '__ungrouped__' ? 'opacity-75' : 'text-ink-faint'
              }`}
            >
              {groupCounts.ungrouped}
            </span>
          </button>
        )}

        {groups.map((group) => {
          const active = groupFilter === group.id
          const count = groupCounts.counts.get(group.id) ?? 0
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => setGroupFilter(group.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
                active
                  ? 'bg-signal text-signal-fg shadow-xs'
                  : 'text-ink-dim hover:bg-raised hover:text-ink'
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: active ? 'currentColor' : getGroupDotColor(group.id) }}
              />
              <span className="max-w-[140px] truncate">{group.name}</span>
              <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-ink-faint'}`}>
                {count}
              </span>
            </button>
          )
        })}

        {canManageAccess && (
          quickGroupOpen ? (
            <form onSubmit={handleBarQuickGroup} className="ml-1 flex shrink-0 items-center gap-1">
              <input
                autoFocus
                className="field h-7 w-[140px] rounded-full px-2.5 py-0 text-[12px]"
                placeholder={t('New group')}
                value={quickGroupName}
                onChange={(e) => setQuickGroupName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setQuickGroupOpen(false)
                    setQuickGroupName('')
                  }
                }}
              />
              <button
                type="submit"
                disabled={quickGroupBusy || !quickGroupName.trim()}
                className="btn btn-primary h-7 rounded-full px-2.5 text-[11.5px]"
              >
                {quickGroupBusy ? <LoaderCircle size={11} className="animate-spin" /> : t('Create')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickGroupOpen(false)
                  setQuickGroupName('')
                }}
                className="btn btn-ghost h-7 w-7 rounded-full p-0"
                aria-label={t('Cancel')}
              >
                <X size={12} />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setQuickGroupOpen(true)}
              className="ml-0.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] text-ink-faint transition-colors hover:bg-raised hover:text-ink"
              title={t('New group')}
            >
              <Plus size={12} />
              <span>{t('New group')}</span>
            </button>
          )
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
          {(activeExtraFilters > 0 || groupFilter !== null) && (
            <button
              type="button"
              className="shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-ink-dim hover:bg-raised hover:text-ink"
              onClick={() => applyView(DEFAULT_VIEW)}
            >
              {t('Clear filters')}
            </button>
          )}

          {visible.some((profile) => can(profile, 'edit') && !!profile.proxy_config?.server) && (
            <button
              type="button"
              onClick={() => void checkAllVisibleProxies()}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
                checkAllProgress
                  ? 'bg-warn-shade text-warn ring-1 ring-warn/30 hover:bg-danger-shade hover:text-danger'
                  : 'bg-raised/70 text-ink-dim ring-1 ring-line/80 hover:bg-raised hover:text-ink'
              }`}
              title={
                checkAllProgress
                  ? t('Click to stop proxy check')
                  : t('Check latency for all visible proxies')
              }
            >
              <RefreshCw
                size={12}
                className={checkAllProgress ? 'animate-spin' : ''}
              />
              <span>
                {checkAllProgress
                  ? t('Checking {done}/{total}', {
                      done: checkAllProgress.done,
                      total: checkAllProgress.total,
                    })
                  : t('Check all proxies')}
              </span>
            </button>
          )}

          {groupFilter === null && profiles.length > 0 && (
            <>
              {isGroupedMode && groupedSections.length > 0 && !isSearching && (
                <button
                  type="button"
                  onClick={toggleAllGroups}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium text-ink-dim transition-colors hover:bg-raised hover:text-ink"
                  title={allGroupsCollapsed ? t('Expand all groups') : t('Collapse all groups')}
                >
                  {allGroupsCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                  <span>{allGroupsCollapsed ? t('Expand all') : t('Collapse all')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleGroupedView}
                aria-pressed={groupedView}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors ${
                  groupedView
                    ? 'bg-raised text-ink ring-1 ring-line'
                    : 'text-ink-dim hover:bg-raised hover:text-ink'
                }`}
                title={groupedView ? t('Switch to flat list') : t('Group by folder')}
              >
                <Layers size={12.5} />
                <span>{t('Group view')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Quick Tag Sticker Filter Bar (Include / Exclude unclaimed accounts) */}
      {(tagCatalog.length > 0 || normalizedTagFilterBases.length > 0) && (
        <div className="flex items-center gap-2 border-b border-line bg-surface/35 px-5 py-1.5">
          <div
            role="group"
            aria-label={t('Tag filter mode')}
            className="inline-flex shrink-0 items-center rounded-full border border-line bg-canvas p-0.5 text-[11px] font-medium"
          >
            <button
              type="button"
              onClick={() => setTagFilterMode('include')}
              className={`rounded-full px-2 py-0.5 transition-colors ${
                tagFilterMode === 'include'
                  ? 'bg-signal text-signal-fg'
                  : 'text-ink-dim hover:text-ink'
              }`}
              title={t('Show accounts that HAVE the selected tags')}
            >
              {t('Has tag')}
            </button>
            <button
              type="button"
              onClick={() => setTagFilterMode('exclude')}
              className={`rounded-full px-2 py-0.5 transition-colors ${
                tagFilterMode === 'exclude'
                  ? 'bg-warn text-white'
                  : 'text-ink-dim hover:text-ink'
              }`}
              title={t('Show accounts that DO NOT have the selected tags (unclaimed)')}
            >
              {t('Missing tag')}
            </button>
          </div>

          <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
            {scopedTagCatalog.entries.map((entry) => {
              const selectedTag = normalizedTagFilterBases.includes(entry.base)
              const count =
                tagFilterMode === 'exclude' ? entry.scopedUnclaimed : entry.scopedCount
              return (
                <button
                  key={entry.base}
                  type="button"
                  onClick={() => toggleTagFilter(entry.base)}
                  className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-all ${
                    selectedTag
                      ? tagFilterMode === 'exclude'
                        ? 'border border-warn bg-warn-shade text-warn ring-1 ring-warn/35'
                        : `${getBaseTagToneClass(entry.base)} ring-2 ring-signal/45`
                      : 'border border-line bg-canvas/80 text-ink-dim hover:border-line-strong hover:bg-raised hover:text-ink'
                  }`}
                  title={
                    tagFilterMode === 'exclude'
                      ? t('{count} accounts without "{tag}"', { count, tag: entry.base })
                      : t('{count} accounts with "{tag}"', { count, tag: entry.base })
                  }
                >
                  {!selectedTag && (
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${getBaseTagToneClass(entry.base)}`}
                      aria-hidden
                    />
                  )}
                  <span>
                    {tagFilterMode === 'exclude' && selectedTag ? `≠ ${entry.base}` : entry.base}
                  </span>
                  <span className="font-mono text-[10px] opacity-75">{count}</span>
                </button>
              )
            })}
          </div>

          {normalizedTagFilterBases.length > 0 && (
            <button
              type="button"
              onClick={() => setTagFilters([])}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-ink-dim transition-colors hover:bg-raised hover:text-ink"
            >
              <X size={11} />
              <span>{t('Clear')}</span>
            </button>
          )}
        </div>
      )}

      {/* Collapsible Saved Views & Tag Filters */}
      {filtersOpen && (
        <section
          aria-label={t('Profile filters and saved views')}
          className="border-b border-line bg-surface/60 px-5 py-3"
        >
          {canManageAccess && <SavedProfileViews config={viewConfig} onApply={applyView} />}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <label htmlFor="profile-tag-filter" className="text-[12px] text-ink-dim">
              {t('Tags')}
            </label>
            <select
              id="profile-tag-filter"
              className="field field-compact w-[170px] text-[12px]"
              value=""
              disabled={tagFilters.length >= 20}
              onChange={(event) => {
                if (event.target.value && !tagFilters.includes(event.target.value)) {
                  setTagFilters((current) => [...current, event.target.value])
                }
              }}
            >
              <option value="">{t('Add tag filter')}</option>
              {availableTags
                .filter((tag) => !tagFilters.includes(tag))
                .map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
            </select>
            {tagFilters.map((tag) => (
              <button
                key={tag}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-canvas px-2.5 text-[12px] text-ink hover:bg-raised"
                onClick={() => setTagFilters((current) => current.filter((value) => value !== tag))}
                aria-label={t('Remove tag filter {tag}', { tag })}
              >
                <span>{tag}</span>
                <X size={11} className="text-ink-faint" />
              </button>
            ))}
            {tagFilters.length > 0 && (
              <span className="text-[11px] text-ink-faint">{t('Match all selected tags')}</span>
            )}
          </div>
        </section>
      )}

      {/* Bulk Action Bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-raised/70 px-5 py-2">
          <span className="mr-1 rounded-full bg-signal px-2.5 py-0.5 text-[11.5px] font-medium text-signal-fg">
            {t('{count} selected', { count: selected.size })}
          </span>
          {(canManageAccess || role === 'operator') && (
            <>
              <button
                className="btn btn-default h-7 text-[12px]"
                disabled={selected.size > MAX_BATCH_SIZE || busy.size > 0}
                onClick={() =>
                  setBatch({
                    action: 'launch',
                    targets: profiles
                      .filter((profile) => selected.has(profile.id) && can(profile, 'launch'))
                      .map(({ id, name }) => ({ id, name })),
                  })
                }
              >
                <Play size={12} aria-hidden="true" />
                {t('Launch selected')}
              </button>
              <button
                className="btn btn-default h-7 text-[12px]"
                disabled={selected.size > MAX_BATCH_SIZE || busy.size > 0}
                onClick={() =>
                  setBatch({
                    action: 'close',
                    targets: profiles
                      .filter((profile) => selected.has(profile.id) && can(profile, 'launch'))
                      .map(({ id, name }) => ({ id, name })),
                  })
                }
              >
                <Square size={11} aria-hidden="true" />
                {t('Stop selected')}
              </button>
              {selected.size > MAX_BATCH_SIZE && (
                <span className="text-[12px] text-ink-dim">
                  {t('Select up to {count} profiles per batch.', { count: MAX_BATCH_SIZE })}
                </span>
              )}
            </>
          )}

          {canManageAccess && (
            <>
              <GroupPickerPopover
                currentGroupId={null}
                groups={groups}
                busy={bulkBusy}
                onSelect={handleBulkGroupAssign}
                onCreateGroup={handleQuickCreateGroup}
                triggerLabel={t('Assign group')}
                triggerClassName="btn btn-default h-7 text-[12px]"
              />
              <BulkProxyPickerPopover
                libraryProxies={libraryProxies}
                busy={bulkBusy}
                checkingLibrary={checkingAllLibrary}
                onCheckAllLibrary={canManageAccess ? () => void checkAllLibraryProxies() : undefined}
                onSelect={handleBulkProxyAssign}
              />
            </>
          )}

          <button
            className="btn btn-default h-7 text-[12px]"
            onClick={() => setTagsFor(profiles.filter((profile) => selected.has(profile.id)))}
          >
            <Tags size={12} aria-hidden="true" />
            {t('Edit tags')}
          </button>

          {selectedRotatable.length > 0 && (
            <button
              className="btn btn-default h-7 text-[12px]"
              disabled={bulkBusy || rotatingProxyFor.size > 0}
              onClick={() => void rotateSelectedSessions()}
            >
              <Dices size={12} />
              {rotatingProxyFor.size > 0
                ? t('Rotating… ({count})', { count: rotatingProxyFor.size })
                : t('Rotate IP ({count})', { count: selectedRotatable.length })}
            </button>
          )}

          {selectedWithProxy > 0 && (
            <button
              className="btn btn-default h-7 text-[12px]"
              disabled={checkingProxies.size > 0}
              onClick={checkSelectedProxies}
            >
              <Globe size={12} />
              {checkingProxies.size > 0
                ? t('Checking… ({count})', { count: checkingProxies.size })
                : t('Check proxies ({count})', { count: selectedWithProxy })}
            </button>
          )}

          {selectedWithGeography > 0 && (
            <button className="btn btn-default h-7 text-[12px]" onClick={askClearGeography}>
              <Globe size={12} />
              {t('Clear geography ({count})', { count: selectedWithGeography })}
            </button>
          )}

          <button className="btn btn-danger h-7 text-[12px]" onClick={askBulkDelete}>
            <Trash2 size={12} />
            {t('Move to Trash')}
          </button>
          <button className="btn btn-ghost ml-auto h-7 text-[12px]" onClick={() => setSelected(new Set())}>
            {t('Clear')}
          </button>
        </div>
      )}

      {canManageAccess && listLoaded && (
        <BrowserSetup
          firstProfile={profiles.length === 0}
          onCreate={() => {
            setEditing(null)
            setFormOpen(true)
          }}
        />
      )}

      {error && !listLoaded ? (
        <EmptyState
          icon={<Users size={18} />}
          title={t('Cannot reach the API')}
          body={error}
          action={
            <button className="btn btn-default" onClick={loadProfiles}>
              {t('Retry')}
            </button>
          }
        />
      ) : loading ? (
        <p className="px-5 py-8 text-ink-faint">{t('Loading…')}</p>
      ) : profiles.length === 0 ? (
        <EmptyState
          icon={<Users size={18} />}
          title={t('No profiles yet')}
          body={
            canManageAccess
              ? t(
                  'A profile is one isolated browser identity — its own fingerprint, proxy, cookies and storage. Create one to get started.',
                )
              : t('Ask an administrator to grant you access to profiles.')
          }
          action={
            canManageAccess && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditing(null)
                  setFormOpen(true)
                }}
              >
                <Plus size={14} strokeWidth={2.5} />
                {t('Create your first profile')}
              </button>
            )
          }
        />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Search size={18} />}
          title={t('No matches')}
          body={t('No profile matches the current search and filter.')}
          action={
            <button className="btn btn-default" onClick={() => applyView(DEFAULT_VIEW)}>
              {t('Clear filters')}
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto px-5 py-3">
          <table className="donut-table min-w-[860px] text-left">
            <thead>
              <tr>
                <th className="w-10 pl-3 pr-2">
                  <input
                    type="checkbox"
                    className="accent-signal"
                    disabled={!canManageAccess && role !== 'operator'}
                    checked={allOnPageSelected}
                    aria-label={t('Select all on this page')}
                    onChange={() =>
                      setSelected((current) => {
                        const next = new Set(current)
                        pageRows.forEach((row) =>
                          allOnPageSelected ? next.delete(row.id) : next.add(row.id),
                        )
                        return next
                      })
                    }
                  />
                </th>
                <th className="whitespace-nowrap px-3">
                  <SortButton label={t('Name')} active={sortKey === 'name'} dir={sortDir} onClick={() => toggleSort('name')} />
                </th>
                <th className="whitespace-nowrap px-2.5">
                  <SortButton label={t('Group')} active={sortKey === 'group'} dir={sortDir} onClick={() => toggleSort('group')} />
                </th>
                <th className="whitespace-nowrap px-2.5">{t('Proxy')}</th>
                <th className="whitespace-nowrap px-2.5">{t('Tags')}</th>
                <th className="w-[116px] whitespace-nowrap pl-2 pr-3 text-right" />
              </tr>
            </thead>
            <tbody>
              {(() => {
                const renderProfileRow = (
                  profile: Profile,
                  index: number,
                  prevProfile: Profile | null = null,
                ) => {
                  const syncBinding = syncBindings.find((binding) => binding.local_id === profile.id)
                  const syncBlocked =
                    !!syncBinding &&
                    (syncBinding.phase !== 'held' ||
                      syncBinding.lifecycle?.state === 'trashed' ||
                      syncBinding.local_trashed === true)
                  const isRunning = running.has(profile.id)
                  const isBusy = busy.has(profile.id)
                  const isSelected = selected.has(profile.id)
                  const fleet = parseFamilyFleetName(profile.name)
                  const prevFleet = prevProfile ? parseFamilyFleetName(prevProfile.name) : null
                  const showFleetDivider = Boolean(
                    fleet && prevFleet && fleet.groupKey !== prevFleet.groupKey,
                  )
                  const fleetCount = fleet
                    ? familyFleetCounts.get(familyScopeKey(profile.group, fleet.groupKey)) ?? 1
                    : 0
                  const nameTooltip = [
                    profile.name,
                    profile.notes ? profile.notes : null,
                    OS_LABELS[profile.browser_settings?.os ?? ''] ?? profile.browser_settings?.os,
                    `${t('Last used')}: ${formatLastUsed(profile.last_used, locale)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')

                  return (
                    <Fragment key={profile.id}>
                      {showFleetDivider && (
                        <tr aria-hidden="true" className="pointer-events-none">
                          <td colSpan={6} className="!bg-transparent px-3 py-1">
                            <div className="h-px bg-line/70" />
                          </td>
                        </tr>
                      )}
                      <tr
                        data-selected={isSelected ? 'true' : undefined}
                        className={`row-in group ${fleet ? `fleet-${fleet.colorIndex}` : ''} ${
                          fleet?.isOwner ? 'fleet-owner-row' : ''
                        }`}
                        style={{ animationDelay: `${Math.min(index, 12) * 10}ms` }}
                      >
                      <td className="relative py-2 pl-3 pr-2">
                        {isRunning && (
                          <span
                            className="absolute bottom-1.5 left-0.5 top-1.5 w-[3px] rounded-full bg-ok"
                            aria-hidden
                          />
                        )}
                        <input
                          type="checkbox"
                          className="accent-signal"
                          disabled={!can(profile, 'edit')}
                          checked={isSelected}
                          aria-label={t('Select {name}', { name: profile.name })}
                          onChange={() =>
                            setSelected((current) => {
                              const next = new Set(current)
                              if (next.has(profile.id)) next.delete(profile.id)
                              else next.add(profile.id)
                              return next
                            })
                          }
                        />
                      </td>

                      <td className="max-w-[244px] px-3 py-2">
                        {fleet ? (
                          <div
                            className={`relative flex items-stretch ${
                              fleet.isOwner ? 'pl-2.5' : 'ml-3 pl-2.5'
                            }`}
                          >
                            <span
                              aria-hidden
                              className={`fleet-bar absolute bottom-0.5 left-0 top-0.5 rounded-full ${
                                fleet.isOwner ? 'w-[3px]' : 'w-[2px] opacity-60'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                {fleet.isOwner ? (
                                  <span className="fleet-owner-badge inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-px font-mono text-[10.5px] font-semibold leading-tight">
                                    <Crown size={10} className="shrink-0" />
                                    <span>{`${fleet.groupKey} ${t('Owner')}`}</span>
                                  </span>
                                ) : (
                                  <span className="fleet-slot-pill inline-flex shrink-0 items-center rounded px-1.5 py-px font-mono text-[10px] font-semibold leading-tight">
                                    {`#${fleet.slot}`}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!can(profile, 'edit')) return
                                    setEditing(profile)
                                    setFormOpen(true)
                                  }}
                                  className={`truncate text-left ${
                                    fleet.isOwner
                                      ? 'text-[13px] font-semibold text-ink'
                                      : 'text-[12.5px] font-medium text-ink/90'
                                  } ${can(profile, 'edit') ? 'hover:underline' : 'cursor-default'}`}
                                  title={nameTooltip}
                                >
                                  {fleet.displayName}
                                </button>
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[10.5px] text-ink-faint">{profile.id}</span>
                                {fleet.isOwner && (
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-px font-mono text-[10px] font-medium leading-tight ${
                                      fleetCount >= FAMILY_MAX_SLOTS
                                        ? 'bg-ok-shade text-ok'
                                        : 'bg-raised text-ink-dim'
                                    }`}
                                    title={t('{count}/{max} seats in {fleet}', {
                                      count: fleetCount,
                                      max: FAMILY_MAX_SLOTS,
                                      fleet: fleet.groupKey,
                                    })}
                                  >
                                    {`${fleetCount}/${FAMILY_MAX_SLOTS}`}
                                  </span>
                                )}
                                {!isRunning && profile.status !== 'active' && (
                                  <NonActiveStatusBadge status={profile.status} />
                                )}
                                {syncBinding && (
                                  <button
                                    type="button"
                                    className="text-left text-[10.5px] text-ink-dim underline underline-offset-2"
                                    onClick={() => setSyncFor(profile)}
                                  >
                                    {t(
                                      syncBinding.lifecycle?.state === 'trashed'
                                        ? 'Synchronized profile is in Trash'
                                        : syncPhaseLabel(syncBinding.phase),
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!can(profile, 'edit')) return
                                  setEditing(profile)
                                  setFormOpen(true)
                                }}
                                className={`truncate text-left text-[13px] font-medium text-ink ${
                                  can(profile, 'edit') ? 'hover:underline' : 'cursor-default'
                                }`}
                                title={nameTooltip}
                              >
                                {profile.name}
                              </button>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10.5px] text-ink-faint">{profile.id}</span>
                              {!isRunning && profile.status !== 'active' && (
                                <NonActiveStatusBadge status={profile.status} />
                              )}
                              {syncBinding && (
                                <button
                                  type="button"
                                  className="text-left text-[10.5px] text-ink-dim underline underline-offset-2"
                                  onClick={() => setSyncFor(profile)}
                                >
                                  {t(
                                    syncBinding.lifecycle?.state === 'trashed'
                                      ? 'Synchronized profile is in Trash'
                                      : syncPhaseLabel(syncBinding.phase),
                                  )}
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </td>

                      <td className="w-[118px] max-w-[124px] px-1.5 py-2">
                        <GroupPickerPopover
                          currentGroupId={profile.group}
                          groups={groups}
                          disabled={!canManageAccess}
                          busy={updatingGroupFor.has(profile.id)}
                          onSelect={(groupId) => handleInlineGroupChange(profile, groupId)}
                          onCreateGroup={canManageAccess ? handleQuickCreateGroup : undefined}
                        />
                      </td>

                      <td className="max-w-[248px] px-1.5 py-2">
                        <ProxyPickerPopover
                          profile={profile}
                          libraryProxies={libraryProxies}
                          disabled={!canManageAccess || isRunning}
                          disabledReason={
                            isRunning
                              ? t('Stop this profile first before changing proxy')
                              : undefined
                          }
                          busy={updatingProxyFor.has(profile.id)}
                          rotating={rotatingProxyFor.has(profile.id)}
                          checking={checkingProxies.has(profile.id)}
                          checkingLibrary={checkingAllLibrary}
                          onAssignProxy={(proxy) => handleInlineProxyChange(profile, proxy)}
                          onCheckAllLibrary={
                            canManageAccess ? () => void checkAllLibraryProxies() : undefined
                          }
                          onRotateSession={
                            canManageAccess && !isRunning && hasRotatableSession(profile.proxy_config)
                              ? () => {
                                  if (!rotatingProxyFor.has(profile.id)) {
                                    void rotateProfileSession(profile)
                                  }
                                }
                              : undefined
                          }
                          onCheckProxy={
                            can(profile, 'edit') && profile.proxy_config?.server
                              ? () => {
                                  if (!checkingProxies.has(profile.id)) void checkProxy(profile)
                                }
                              : undefined
                          }
                        />
                      </td>

                      <td className="min-w-[260px] px-2 py-2">
                        <ProfileTagsCell
                          profile={profile}
                          catalog={tagCatalog}
                          activeFilterBases={normalizedTagFilterBases}
                          disabled={!can(profile, 'edit')}
                          busy={updatingTagsFor.has(profile.id)}
                          onMutateTags={(add, remove) => handleInlineTagsMutate(profile, add, remove)}
                          onToggleFilterTag={toggleTagFilter}
                        />
                      </td>

                      <td className="whitespace-nowrap py-2 pl-2 pr-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            className={`btn h-7 px-2.5 text-[12px] ${
                              isRunning
                                ? 'border-ok/30 bg-ok-shade text-ok hover:bg-danger-shade hover:border-danger/30 hover:text-danger'
                                : 'btn-default'
                            }`}
                            disabled={isBusy || !can(profile, 'launch') || (!isRunning && syncBlocked)}
                            onClick={() => (isRunning ? stop(profile) : launch(profile))}
                          >
                            {isBusy ? (
                              <LoaderCircle size={12} className="animate-spin" />
                            ) : isRunning ? (
                              <>
                                <Square size={10} fill="currentColor" />
                                {t('Stop')}
                              </>
                            ) : (
                              <>
                                <Play size={10} fill="currentColor" />
                                {t('Run')}
                              </>
                            )}
                          </button>

                          <div className="relative">
                            <button
                              className="btn btn-ghost h-7 w-7 p-0"
                              aria-label={t('Actions for {name}', { name: profile.name })}
                              aria-haspopup="menu"
                              aria-expanded={menuFor === profile.id}
                              data-menu-trigger={profile.id}
                              onClick={(event) => {
                                event.stopPropagation()
                                setMenuFor(menuFor === profile.id ? null : profile.id)
                              }}
                            >
                              <Ellipsis size={15} />
                            </button>

                            {menuFor === profile.id && (
                              <div
                                role="menu"
                                className="dialog-in popover-surface absolute right-0 top-8 z-30 w-[176px] overflow-hidden p-1"
                                onClick={(event) => event.stopPropagation()}
                                onKeyDown={(event) => {
                                  const items = Array.from(
                                    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
                                  )
                                  const idx = items.indexOf(document.activeElement as HTMLButtonElement)
                                  if (event.key === 'Escape') {
                                    event.stopPropagation()
                                    closeMenu(profile.id)
                                  } else if (event.key === 'ArrowDown') {
                                    event.preventDefault()
                                    items[(idx + 1) % items.length]?.focus()
                                  } else if (event.key === 'ArrowUp') {
                                    event.preventDefault()
                                    items[(idx - 1 + items.length) % items.length]?.focus()
                                  }
                                }}
                              >
                                <MenuItem
                                  icon={<Pencil size={13} />}
                                  allowed={can(profile, 'edit')}
                                  label={t('Edit')}
                                  autoFocus
                                  onClick={() => {
                                    setEditing(profile)
                                    setFormOpen(true)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Copy size={13} />}
                                  allowed={canManageAccess}
                                  label={t('Duplicate')}
                                  onClick={() => {
                                    clone(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Globe size={13} />}
                                  allowed={can(profile, 'edit')}
                                  label={t('Check proxy')}
                                  onClick={() => {
                                    if (!checkingProxies.has(profile.id)) checkProxy(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Dices size={13} />}
                                  allowed={canManageAccess && !isRunning && hasRotatableSession(profile.proxy_config)}
                                  label={t('Rotate session IP')}
                                  onClick={() => {
                                    if (!rotatingProxyFor.has(profile.id)) void rotateProfileSession(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Network size={13} />}
                                  allowed={canManageAccess && hasRotatableSession(profile.proxy_config)}
                                  label={t('Save new session to library')}
                                  onClick={() => {
                                    setSaveProxyProfile(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Globe size={13} />}
                                  allowed={canManageAccess}
                                  label={t('Device synchronization')}
                                  onClick={() => {
                                    setSyncFor(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Cookie size={13} />}
                                  allowed={can(profile, 'edit') || can(profile, 'export')}
                                  label={t('Cookies')}
                                  onClick={() => {
                                    setCookiesFor(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Bookmark size={13} />}
                                  allowed={canManageAccess}
                                  label={t('Save as template')}
                                  onClick={() => {
                                    setTemplateFor(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<Puzzle size={13} />}
                                  allowed={can(profile, 'edit')}
                                  label={t('Extensions')}
                                  onClick={() => {
                                    setExtensionsFor(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                                <MenuItem
                                  icon={<PackageOpen size={13} />}
                                  allowed={can(profile, 'export')}
                                  label={t('Export…')}
                                  onClick={() => {
                                    if (canManageAccess && profile.browser_settings.executable_path) {
                                      setIncludePath(false)
                                      setArchive({ profile })
                                    } else {
                                      void exportArchive(profile)
                                    }
                                    closeMenu(profile.id)
                                  }}
                                />
                                <div className="my-1 h-px bg-line" />
                                <MenuItem
                                  icon={<Trash2 size={13} />}
                                  allowed={can(profile, 'edit')}
                                  label={t('Move to Trash')}
                                  danger
                                  onClick={() => {
                                    askDelete(profile)
                                    closeMenu(profile.id)
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                    </Fragment>
                  )
                }

                if (!isGroupedMode) {
                  return pageRows.map((profile, index) =>
                    renderProfileRow(profile, index, index > 0 ? pageRows[index - 1] : null),
                  )
                }

                return groupedSections.map((section, sectionIdx) => {
                  const collapsed = !isSearching && collapsedGroups.has(section.key)
                  const editableInGroup = section.profiles.filter((p) => can(p, 'edit'))
                  const selectedInGroup = editableInGroup.filter((p) => selected.has(p.id)).length
                  const allGroupSelected =
                    editableInGroup.length > 0 && selectedInGroup === editableInGroup.length
                  const someGroupSelected =
                    selectedInGroup > 0 && selectedInGroup < editableInGroup.length
                  const runningInGroup = section.profiles.filter((p) => running.has(p.id)).length

                  return (
                    <Fragment key={section.key}>
                      {sectionIdx > 0 && (
                        <tr aria-hidden="true" className="pointer-events-none h-2">
                          <td colSpan={6} className="!bg-transparent p-0" />
                        </tr>
                      )}
                      <tr
                        data-group-header="true"
                        className="group/ghead cursor-pointer select-none"
                        onClick={() => toggleGroupCollapse(section.key)}
                      >
                        <td colSpan={6} className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="accent-signal"
                              disabled={editableInGroup.length === 0}
                              checked={allGroupSelected}
                              ref={(node) => {
                                if (node) node.indeterminate = someGroupSelected
                              }}
                              aria-label={t('Select all in {group}', { group: section.name })}
                              onClick={(event) => event.stopPropagation()}
                              onChange={() => {
                                setSelected((current) => {
                                  const next = new Set(current)
                                  editableInGroup.forEach((p) =>
                                    allGroupSelected ? next.delete(p.id) : next.add(p.id),
                                  )
                                  return next
                                })
                              }}
                            />
                            <span className="flex h-5 w-5 items-center justify-center rounded text-ink-dim transition-colors group-hover/ghead:text-ink">
                              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            </span>
                            {section.color ? (
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: section.color }}
                              />
                            ) : (
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-ink-faint/60" />
                            )}
                            <span className="text-[13px] font-semibold text-ink">{section.name}</span>
                            <span className="rounded-full bg-canvas/80 px-2 py-0.5 font-mono text-[11px] font-medium text-ink-dim ring-1 ring-line">
                              {section.profiles.length}
                            </span>
                            {runningInGroup > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-ok-shade px-2 py-0.5 text-[11px] font-medium text-ok">
                                <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                                {t('{count} running', { count: runningInGroup })}
                              </span>
                            )}
                            {canManageAccess && (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation()
                                  setEditing(null)
                                  setFormDefaultGroup(section.key === '__ungrouped__' ? null : section.key)
                                  setFormOpen(true)
                                }}
                                className="ml-auto inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-ink-dim opacity-0 transition-opacity hover:bg-canvas hover:text-ink group-hover/ghead:opacity-100"
                                title={t('New profile')}
                              >
                                <Plus size={12} />
                                <span>{t('New profile')}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {!collapsed &&
                        section.profiles.map((profile, index) =>
                          renderProfileRow(
                            profile,
                            index,
                            index > 0 ? section.profiles[index - 1] : null,
                          ),
                        )}
                    </Fragment>
                  )
                })
              })()}
            </tbody>
          </table>
        </div>
      )}

      {!isGroupedMode && totalPages > 1 && (
        <div className="mt-auto flex items-center justify-between border-t border-line px-5 py-3 text-[12px] text-ink-dim">
          <span>
            {t('{start}–{end} of {count}', {
              start: (currentPage - 1) * perPage + 1,
              end: Math.min(currentPage * perPage, visible.length),
              count: visible.length,
            })}
          </span>
          <div className="flex items-center gap-1">
            <button
              className="btn btn-ghost h-7 w-7 p-0"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
              aria-label={t('Previous page')}
            >
              <ChevronLeft size={15} />
            </button>
            <span className="px-2 font-mono">
              {currentPage} / {totalPages}
            </span>
            <button
              className="btn btn-ghost h-7 w-7 p-0"
              disabled={currentPage === totalPages}
              onClick={() => setPage(currentPage + 1)}
              aria-label={t('Next page')}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {cookiesFor && (
        <CookieTransfer
          profile={cookiesFor}
          onClose={() => setCookiesFor(null)}
          onChanged={loadProfiles}
        />
      )}
      {templateFor && (
        <TemplateFromProfileModal
          profile={templateFor}
          onClose={() => setTemplateFor(null)}
          onSaved={loadProfiles}
        />
      )}
      {syncFor && (
        <ProfileSyncPanel
          profile={syncFor === 'available' ? null : syncFor}
          running={syncFor !== 'available' && running.has(syncFor.id)}
          onClose={() => setSyncFor(null)}
          onSaved={loadProfiles}
        />
      )}
      {extensionsFor && (
        <ProfileExtensionsModal
          profile={extensionsFor}
          onClose={() => setExtensionsFor(null)}
          onSaved={loadProfiles}
        />
      )}
      {tagsFor && (
        <ProfileTagsDialog
          profiles={tagsFor}
          catalog={tagCatalog}
          onClose={() => setTagsFor(null)}
          onUpdated={(updated) => {
            setProfiles((current) =>
              current.map((profile) => updated.find((item) => item.id === profile.id) ?? profile),
            )
            setSelected(new Set())
          }}
        />
      )}
      {batch && (
        <BatchProfileOperations
          action={batch.action}
          targets={batch.targets}
          onClose={() => setBatch(null)}
          onUpdated={async () => {
            await Promise.all([loadRunning(), loadProfiles()])
          }}
        />
      )}

      <ProfileForm
        open={formOpen}
        profile={editing}
        currentProfile={editing ? profiles.find((row) => row.id === editing.id) ?? null : null}
        groups={groups}
        libraryProxies={libraryProxies}
        residentialTemplates={residentialTemplates}
        defaultGroupId={formDefaultGroup}
        isRunning={editing ? running.has(editing.id) : false}
        onGroupCreated={(created) =>
          setGroups((current) =>
            [...current, created].sort((a, b) =>
              a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
            ),
          )
        }
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          void loadProfiles()
          void loadGroups()
        }}
      />

      <ResidentialProxyGeneratorModal
        open={saveProxyProfile !== null}
        profiles={profiles}
        initialProfile={saveProxyProfile}
        showCheckAfterToggle={false}
        onClose={() => setSaveProxyProfile(null)}
        onCreated={() => {
          void loadLibraryProxies()
        }}
      />

      {archive && (
        <Modal
          open
          title={'file' in archive ? t('Import a profile archive') : t('Export profile archive')}
          subtitle={'file' in archive ? archive.file.name : archive.profile.name}
          width={440}
          onClose={() => setArchive(null)}
          footer={
            <>
              <button className="btn btn-default" onClick={() => setArchive(null)}>
                {t('Cancel')}
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  if ('file' in archive) void importArchive(archive.file, includePath)
                  else void exportArchive(archive.profile, includePath)
                  setArchive(null)
                }}
              >
                {'file' in archive ? t('Import') : t('Export')}
              </button>
            </>
          }
        >
          <label className="flex items-start gap-2 text-[12.5px]">
            <input
              type="checkbox"
              checked={includePath}
              onChange={(event) => setIncludePath(event.target.checked)}
            />
            {'file' in archive
              ? t('Use the Camoufox executable path from this trusted archive')
              : t('Include the local Camoufox executable path')}
          </label>
        </Modal>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        body={confirm?.body ?? ''}
        confirmLabel={confirm?.label}
        destructive={confirm?.label === 'Delete' || confirm?.label === t('Move to Trash')}
        onConfirm={runConfirmed}
        onCancel={() => setConfirm(null)}
      />

      <Modal
        open={exportOpen}
        title={t('Export to Excel')}
        onClose={() => setExportOpen(false)}
        width={440}
        footer={
          <>
            <button className="btn btn-default" onClick={() => setExportOpen(false)}>
              {t('Cancel')}
            </button>
            <button className="btn btn-primary" onClick={exportExcel}>
              {t('Export')}
            </button>
          </>
        }
      >
        <p className="text-ink-dim">
          {t(
            'The spreadsheet includes every profile setting so it can be imported back — including proxy passwords in clear text. Store the file somewhere you would keep the passwords themselves.',
          )}
        </p>
      </Modal>
    </div>
  )
}

function SortButton({
  label,
  active,
  dir,
  onClick,
}: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 transition-colors hover:text-ink ${active ? 'text-ink' : ''}`}
      onClick={onClick}
    >
      <span>{label}</span>
      {active && (dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </button>
  )
}

function NonActiveStatusBadge({ status }: { status: string }) {
  const { t } = useI18n()
  const cls =
    status === 'blocked'
      ? 'bg-danger-shade text-danger'
      : status === 'maintenance'
        ? 'bg-warn-shade text-warn'
        : 'bg-raised text-ink-dim'
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-px text-[10px] font-medium capitalize ${cls}`}>
      {t(status)}
    </span>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
  danger,
  autoFocus,
  allowed = true,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  danger?: boolean
  autoFocus?: boolean
  allowed?: boolean
}) {
  if (!allowed) return null
  return (
    <button
      role="menuitem"
      autoFocus={autoFocus}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-raised focus:bg-raised ${
        danger ? 'text-danger' : 'text-ink'
      }`}
    >
      <span className="shrink-0 opacity-75">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}
