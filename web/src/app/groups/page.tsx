'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Layers, Pencil, Plus, Search, Trash2, X } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { useI18n } from '@/components/i18n-provider'
import { ConfirmDialog, Modal } from '@/components/modal'
import { useToast } from '@/components/toast'
import { groupsAPI, type Group } from '@/lib/api'
import { getGroupDotColor } from '@/lib/flag-utils'

export default function GroupsPage() {
  const { t } = useI18n()
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Group | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Group | null>(null)

  const toast = useToast()

  const load = useCallback(async () => {
    try {
      setError(null)
      const response = await groupsAPI.list()
      setGroups(response.groups)
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? groups.filter((group) =>
          `${group.name} ${group.id} ${group.description ?? ''}`.toLowerCase().includes(q),
        )
      : groups
    return [...list].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    )
  }, [groups, search])

  function openCreate() {
    setEditing(null)
    setName('')
    setDescription('')
    setFormOpen(true)
  }

  function openEdit(group: Group) {
    setEditing(group)
    setName(group.name)
    setDescription(group.description ?? '')
    setFormOpen(true)
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      toast('error', t('Name is required'))
      return
    }
    setSaving(true)
    try {
      if (editing) {
        await groupsAPI.update(editing.id, { name: name.trim(), description: description.trim() })
        toast('ok', t('Group updated'), name.trim())
      } else {
        await groupsAPI.create({ name: name.trim(), description: description.trim() })
        toast('ok', t('Group created'), name.trim())
      }
      setFormOpen(false)
      load()
    } catch (err) {
      toast('error', editing ? t('Could not update group') : t('Could not create group'), String(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!deleting) return
    const group = deleting
    setDeleting(null)
    try {
      await groupsAPI.remove(group.id)
      toast('ok', t('Group deleted'), group.name)
      load()
    } catch (err) {
      toast('error', t('Could not delete group'), String(err))
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 flex min-h-[54px] flex-wrap items-center gap-2.5 border-b border-line bg-canvas/90 px-5 py-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <h1 className="text-[15px] font-semibold tracking-tight text-ink">{t('Groups')}</h1>
          <span className="rounded-full bg-raised px-2 py-0.5 font-mono text-[11px] font-medium text-ink-dim">
            {shown.length}
          </span>
        </div>

        <div className="relative ml-1 min-w-[180px] flex-1 max-w-[260px]">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            className="field field-compact pl-8 pr-7 text-[12.5px]"
            placeholder={t('Search groups…')}
            aria-label={t('Search groups…')}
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

        <button className="btn btn-primary ml-auto h-[32px] text-[12.5px]" onClick={openCreate}>
          <Plus size={14} strokeWidth={2.25} />
          {t('New group')}
        </button>
      </header>

      {error ? (
        <EmptyState
          icon={<Layers size={18} />}
          title={t('Cannot reach the API')}
          body={error}
          action={
            <button className="btn btn-default" onClick={load}>
              {t('Retry')}
            </button>
          }
        />
      ) : loading ? (
        <p className="px-5 py-8 text-ink-faint">{t('Loading…')}</p>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Layers size={18} />}
          title={t('No groups yet')}
          body={t(
            'Groups organise profiles by purpose or client. Assign a profile to a group when you create or edit it.',
          )}
          action={
            <button className="btn btn-primary" onClick={openCreate}>
              <Plus size={14} strokeWidth={2.5} />
              {t('Create a group')}
            </button>
          }
        />
      ) : !shown.length ? (
        <EmptyState
          icon={<Search size={18} />}
          title={t('No matches')}
          body={t('Try a different group name.')}
          action={
            <button className="btn btn-default" onClick={() => setSearch('')}>
              {t('Clear search')}
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto px-5 py-3">
          <table className="donut-table min-w-[640px] text-left">
            <thead>
              <tr>
                <th className="pl-4 pr-3">{t('Name')}</th>
                <th className="px-3">{t('Description')}</th>
                <th className="w-[140px] px-3">{t('Profiles')}</th>
                <th className="w-[100px] pl-3 pr-3 text-right">{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((group, index) => (
                <tr
                  key={group.id}
                  className="row-in group"
                  style={{ animationDelay: `${Math.min(index, 12) * 10}ms` }}
                >
                  <td className="py-2.5 pl-4 pr-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: getGroupDotColor(group.id) }}
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="truncate text-[13px] font-medium text-ink">{group.name}</div>
                        <div className="font-mono text-[10.5px] text-ink-faint">{group.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-[12.5px] text-ink-dim">
                    {group.description || '—'}
                  </td>
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/?group=${encodeURIComponent(group.id)}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-raised px-2.5 py-0.5 text-[12px] font-medium text-ink-dim transition-colors hover:bg-line hover:text-ink"
                    >
                      <span className="font-mono">{group.profile_count}</span>
                      <ArrowRight size={11} />
                    </Link>
                  </td>
                  <td className="py-2.5 pl-2 pr-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        className="btn btn-ghost h-7 w-7 p-0"
                        title={t('Edit {name}', { name: group.name })}
                        aria-label={t('Edit {name}', { name: group.name })}
                        onClick={() => openEdit(group)}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        className="btn btn-ghost h-7 w-7 p-0 hover:text-danger"
                        title={t('Delete {name}', { name: group.name })}
                        aria-label={t('Delete {name}', { name: group.name })}
                        onClick={() => setDeleting(group)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        title={editing ? t('Edit group') : t('New group')}
        onClose={() => setFormOpen(false)}
        width={440}
        footer={
          <>
            <button className="btn btn-default" onClick={() => setFormOpen(false)}>
              {t('Cancel')}
            </button>
            <button type="submit" form="group-form" className="btn btn-primary" disabled={saving}>
              {editing ? t('Save changes') : t('Create group')}
            </button>
          </>
        }
      >
        <form id="group-form" onSubmit={save} className="flex flex-col gap-3">
          <div>
            <label className="field-label" htmlFor="group-name">
              {t('Name')}
            </label>
            <input
              id="group-name"
              className="field"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('Client A')}
              data-modal-autofocus
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="group-desc">
              {t('Description')}
            </label>
            <textarea
              id="group-desc"
              className="field resize-y"
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title={t('Delete group')}
        body={
          deleting
            ? t('"{name}" will be removed. Its {count} profile(s) are kept and become ungrouped.', {
                name: deleting.name,
                count: deleting.profile_count,
              })
            : ''
        }
        confirmLabel={t('Delete')}
        destructive
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
