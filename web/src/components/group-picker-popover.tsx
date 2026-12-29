'use client'

import { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, LoaderCircle, Plus, Search } from 'lucide-react'
import { useI18n } from '@/components/i18n-provider'
import { InlinePopover } from '@/components/inline-popover'
import { getGroupDotColor } from '@/lib/flag-utils'
import type { Group } from '@/lib/api'

interface GroupPickerPopoverProps {
  currentGroupId: string | null | undefined
  groups: Group[]
  disabled?: boolean
  busy?: boolean
  onSelect: (groupId: string | null) => Promise<void> | void
  onCreateGroup?: (name: string) => Promise<Group | null>
  /** Custom trigger element if used outside the profiles table (e.g. bulk action bar). */
  triggerLabel?: string
  triggerClassName?: string
  align?: 'start' | 'end'
}

export function GroupPickerPopover({
  currentGroupId,
  groups,
  disabled = false,
  busy = false,
  onSelect,
  onCreateGroup,
  triggerLabel,
  triggerClassName,
  align = 'start',
}: GroupPickerPopoverProps) {
  const { t } = useI18n()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  const currentGroup = useMemo(
    () => (currentGroupId ? groups.find((g) => g.id === currentGroupId) ?? null : null),
    [currentGroupId, groups],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    return groups.filter((g) => g.name.toLowerCase().includes(q))
  }, [groups, query])

  const trimmedQuery = query.trim()
  const exactExists = useMemo(
    () => !!trimmedQuery && groups.some((g) => g.name.trim().toLowerCase() === trimmedQuery.toLowerCase()),
    [groups, trimmedQuery],
  )

  async function handleChoose(groupId: string | null) {
    setOpen(false)
    setQuery('')
    await onSelect(groupId)
  }

  async function handleQuickCreate() {
    if (!onCreateGroup || !trimmedQuery || creating) return
    setCreating(true)
    try {
      const created = await onCreateGroup(trimmedQuery)
      if (created) {
        setOpen(false)
        setQuery('')
        await onSelect(created.id)
      }
    } finally {
      setCreating(false)
    }
  }

  const displayName = triggerLabel ?? currentGroup?.name ?? (currentGroupId || null)

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled || busy}
        onClick={(event) => {
          event.stopPropagation()
          setOpen((v) => !v)
          setQuery('')
        }}
        className={
          triggerClassName ??
          `group/pill inline-flex max-w-[116px] items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[12.5px] transition-colors ${
            disabled
              ? 'cursor-default opacity-75'
              : 'hover:bg-raised active:scale-[0.99]'
          } ${displayName ? 'text-ink' : 'text-ink-faint'}`
        }
        title={disabled ? undefined : t('Click to change group')}
      >
        {busy ? (
          <LoaderCircle size={12} className="shrink-0 animate-spin text-ink-faint" />
        ) : currentGroupId && !triggerLabel ? (
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: getGroupDotColor(currentGroupId) }}
          />
        ) : null}
        <span className="truncate">{displayName ?? t('No group')}</span>
        {!disabled && (
          <ChevronDown
            size={12}
            className="ml-0.5 shrink-0 text-ink-faint opacity-0 transition-opacity group-hover/pill:opacity-100"
          />
        )}
      </button>

      <InlinePopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        width={244}
        align={align}
      >
        <div className="border-b border-line p-2">
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              autoFocus
              className="field field-compact pl-7 text-[12px]"
              placeholder={onCreateGroup ? t('Search or create group…') : t('Search groups…')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && trimmedQuery && !exactExists && onCreateGroup && filtered.length === 0) {
                  event.preventDefault()
                  void handleQuickCreate()
                }
              }}
            />
          </div>
        </div>

        <div className="max-h-[240px] overflow-y-auto p-1">
          <button
            type="button"
            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-raised ${
              !currentGroupId && !triggerLabel ? 'font-medium text-ink' : 'text-ink-dim'
            }`}
            onClick={() => void handleChoose(null)}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center">
              {!currentGroupId && !triggerLabel && <Check size={13} className="text-ink" />}
            </span>
            <span className="flex-1 truncate">{t('No group')}</span>
          </button>

          {filtered.length > 0 && <div className="my-1 h-px bg-line" />}

          {filtered.map((group) => {
            const active = currentGroupId === group.id && !triggerLabel
            return (
              <button
                key={group.id}
                type="button"
                className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:bg-raised ${
                  active ? 'bg-raised/70 font-medium text-ink' : 'text-ink'
                }`}
                onClick={() => void handleChoose(group.id)}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                  {active ? (
                    <Check size={13} className="text-ink" />
                  ) : (
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: getGroupDotColor(group.id) }}
                    />
                  )}
                </span>
                <span className="flex-1 truncate">{group.name}</span>
                <span className="font-mono text-[11px] text-ink-faint">{group.profile_count}</span>
              </button>
            )
          })}

          {filtered.length === 0 && !trimmedQuery && (
            <p className="px-3 py-3 text-center text-[12px] text-ink-faint">{t('No groups yet')}</p>
          )}
        </div>

        {onCreateGroup && trimmedQuery && !exactExists && (
          <div className="border-t border-line p-1">
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleQuickCreate()}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] font-medium text-ink transition-colors hover:bg-raised"
            >
              {creating ? (
                <LoaderCircle size={13} className="shrink-0 animate-spin text-ink-dim" />
              ) : (
                <Plus size={13} className="shrink-0 text-ink-dim" />
              )}
              <span className="truncate">{t('Create group "{name}"', { name: trimmedQuery })}</span>
            </button>
          </div>
        )}
      </InlinePopover>
    </>
  )
}
