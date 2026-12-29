'use client'

import { useMemo, useRef, useState } from 'react'
import { Ban, Check, LoaderCircle, Plus, RotateCcw, Search, X } from 'lucide-react'
import { useI18n } from '@/components/i18n-provider'
import { InlinePopover } from '@/components/inline-popover'
import {
  MAX_PROFILE_TAGS,
  findProfileTagByBase,
  getBaseTagToneClass,
  getTagToneClass,
  parseTag,
  parseTagInputList,
  toggleTagExhausted,
  type TagCatalogEntry,
} from '@/lib/tag-utils'
import type { Profile } from '@/lib/api'

interface ProfileTagsCellProps {
  profile: Profile
  catalog: TagCatalogEntry[]
  activeFilterBases: string[]
  disabled?: boolean
  busy?: boolean
  onMutateTags: (add: string[], remove: string[]) => Promise<void> | void
  onToggleFilterTag: (baseTag: string) => void
}

export function ProfileTagsCell({
  profile,
  catalog,
  activeFilterBases,
  disabled = false,
  busy = false,
  onMutateTags,
  onToggleFilterTag,
}: ProfileTagsCellProps) {
  const { t } = useI18n()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')

  const profileTags = useMemo(() => profile.tags ?? [], [profile.tags])
  const atLimit = profileTags.length >= MAX_PROFILE_TAGS

  const boardItems = useMemo(() => {
    const map = new Map<string, TagCatalogEntry>()
    for (const entry of catalog) {
      map.set(entry.base, entry)
    }
    for (const raw of profileTags) {
      const parsed = parseTag(raw)
      if (parsed.base && !map.has(parsed.base)) {
        map.set(parsed.base, {
          base: parsed.base,
          total: 1,
          active: parsed.exhausted ? 0 : 1,
          exhausted: parsed.exhausted ? 1 : 0,
        })
      }
    }
    const all = [...map.values()]
    const q = input.trim().toLowerCase()
    if (!q) return all
    return all.filter((entry) => entry.base.includes(q))
  }, [catalog, profileTags, input])

  const pendingNewTags = useMemo(() => {
    const parsed = parseTagInputList(input)
    return parsed.filter((raw) => {
      const base = parseTag(raw).base
      return base && !findProfileTagByBase(profileTags, base)
    })
  }, [input, profileTags])

  async function handleAddInput(event?: React.FormEvent) {
    event?.preventDefault()
    if (disabled || busy) return
    const toAdd = parseTagInputList(input)
    if (toAdd.length === 0) return

    const removeList: string[] = []
    const addList: string[] = []
    for (const raw of toAdd) {
      const parsed = parseTag(raw)
      if (!parsed.base) continue
      const existing = findProfileTagByBase(profileTags, parsed.base)
      if (existing) {
        if (existing.raw !== parsed.raw) {
          removeList.push(existing.raw)
          addList.push(parsed.raw)
        }
      } else {
        addList.push(parsed.raw)
      }
    }
    if (addList.length === 0 && removeList.length === 0) {
      setInput('')
      return
    }
    setInput('')
    await onMutateTags(addList, removeList)
  }

  async function handleToggleCatalogTag(base: string) {
    if (disabled || busy) return
    const existing = findProfileTagByBase(profileTags, base)
    if (existing) {
      await onMutateTags([], [existing.raw])
    } else if (!atLimit) {
      await onMutateTags([base], [])
    }
  }

  async function handleToggleExhausted(raw: string) {
    if (disabled || busy) return
    const next = toggleTagExhausted(raw)
    if (!next || next === raw) return
    await onMutateTags([next], [raw])
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {profileTags.map((raw) => {
        const parsed = parseTag(raw)
        const isFiltered = activeFilterBases.includes(parsed.base)
        return (
          <span
            key={raw}
            className={`group/tag inline-flex max-w-[150px] items-center gap-0.5 rounded-full py-0.5 pl-1.5 pr-1 text-[11px] font-medium leading-tight transition-opacity ${getTagToneClass(raw)} ${
              isFiltered ? 'ring-2 ring-signal/50 ring-offset-1 ring-offset-canvas' : ''
            } ${disabled ? 'pr-1.5' : ''}`}
          >
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onToggleFilterTag(parsed.base)
              }}
              className="truncate text-left hover:underline"
              title={
                parsed.exhausted
                  ? t('{tag} · Used up / invalid (click to filter)', { tag: parsed.base })
                  : t('{tag} (click to filter)', { tag: parsed.base })
              }
            >
              {parsed.base}
            </button>
            {!disabled && (
              <button
                type="button"
                disabled={busy}
                onClick={(event) => {
                  event.stopPropagation()
                  void onMutateTags([], [raw])
                }}
                aria-label={t('Remove tag {tag}', { tag: parsed.base })}
                title={t('Remove tag {tag}', { tag: parsed.base })}
                className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full opacity-55 transition-opacity hover:bg-black/15 hover:opacity-100 disabled:opacity-30"
              >
                <X size={9.5} />
              </button>
            )}
          </span>
        )
      })}

      {!disabled && (
        <button
          ref={triggerRef}
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation()
            setOpen((v) => !v)
            setInput('')
          }}
          aria-label={t('Add or edit tags')}
          title={t('Add or edit tags')}
          className={
            profileTags.length === 0
              ? 'inline-flex h-[22px] items-center gap-1 rounded-full border border-dashed border-line px-2 text-[11px] text-ink-faint transition-colors hover:border-line-strong hover:bg-raised hover:text-ink disabled:opacity-45'
              : 'inline-flex h-[20px] items-center justify-center rounded-full border border-dashed border-line-strong/70 px-1.5 text-ink-faint transition-colors hover:border-ink-dim hover:bg-raised hover:text-ink disabled:opacity-45'
          }
        >
          {busy ? (
            <LoaderCircle size={10.5} className="animate-spin" />
          ) : (
            <Plus size={11} />
          )}
          {profileTags.length === 0 && <span>{t('Add tag')}</span>}
        </button>
      )}

      <InlinePopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        width={460}
        align="start"
      >
        <form onSubmit={handleAddInput} className="flex items-center gap-1.5 border-b border-line p-2">
          <div className="relative flex-1">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              autoFocus
              className="field field-compact pl-7 text-[12px]"
              placeholder={t('New tag or search (separate with / or ,)')}
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={busy || pendingNewTags.length === 0 || (atLimit && pendingNewTags.length > 0)}
            className="btn btn-primary h-8 shrink-0 px-2.5 text-[12px]"
          >
            {busy ? <LoaderCircle size={12} className="animate-spin" /> : <Plus size={12} />}
            <span>{t('Stick')}</span>
          </button>
        </form>

        <div className="max-h-[252px] overflow-y-auto p-2.5">
          {boardItems.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {boardItems.map((entry) => {
                const match = findProfileTagByBase(profileTags, entry.base)
                if (match) {
                  return (
                    <div
                      key={entry.base}
                      className={`inline-flex items-center overflow-hidden rounded-full text-[11.5px] font-medium ${getTagToneClass(match.raw)}`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleCatalogTag(entry.base)}
                        className="inline-flex items-center gap-1 py-1 pl-2.5 pr-1.5 transition-opacity hover:opacity-80 disabled:opacity-50"
                        title={t('Click to remove tag')}
                      >
                        {match.exhausted ? (
                          <Ban size={10.5} className="shrink-0" />
                        ) : (
                          <Check size={11} className="shrink-0" />
                        )}
                        <span>{entry.base}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleExhausted(match.raw)}
                        aria-label={
                          match.exhausted
                            ? t('Restore {tag} to active', { tag: entry.base })
                            : t('Mark {tag} as used up / invalid', { tag: entry.base })
                        }
                        title={
                          match.exhausted
                            ? t('Restore to active')
                            : t('Mark as used up / invalid')
                        }
                        className="flex h-full items-center border-l border-current/20 px-1.5 py-1 opacity-75 transition-opacity hover:bg-black/10 hover:opacity-100 disabled:opacity-40"
                      >
                        {match.exhausted ? <RotateCcw size={10} /> : <Ban size={10} />}
                      </button>
                    </div>
                  )
                }

                return (
                  <button
                    key={entry.base}
                    type="button"
                    disabled={busy || atLimit}
                    onClick={() => void handleToggleCatalogTag(entry.base)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/60 px-2.5 py-1 text-[11.5px] font-medium text-ink-dim transition-colors hover:border-line-strong hover:bg-raised hover:text-ink disabled:opacity-45"
                    title={atLimit ? t('Tag limit reached (20)') : t('Click to stick tag')}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${getBaseTagToneClass(entry.base)}`}
                      aria-hidden
                    />
                    <span>{entry.base}</span>
                    <span className="font-mono text-[10px] text-ink-faint">{entry.total}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="py-5 text-center text-[12px] text-ink-faint">
              {input.trim()
                ? t('Press Enter to create and stick "{tag}"', { tag: parseTagInputList(input).join(', ') || input.trim() })
                : t('No tags yet — type a site name above and press Enter')}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line bg-surface/60 px-2.5 py-1.5 text-[11px] text-ink-faint">
          <span className="font-mono">
            {profileTags.length}/{MAX_PROFILE_TAGS}
          </span>
          <span className="truncate">{t('Click tag to stick/remove · Click ⊘ to mark used up')}</span>
        </div>
      </InlinePopover>
    </div>
  )
}
