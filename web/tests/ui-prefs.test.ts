import assert from 'node:assert/strict'
import test from 'node:test'
import { decodeUiPrefsFromViewConfig, encodeUiPrefsToViewConfig } from '../src/lib/ui-prefs'

test('ui-prefs round-trips locale, theme, groupedView and collapsedGroups within ViewConfig bounds', () => {
  const encoded = encodeUiPrefsToViewConfig({
    locale: 'zh-CN',
    theme: 'dark',
    groupedView: false,
    collapsedGroups: ['grp_work', '__ungrouped__', 'grp_work'],
  })
  assert.equal(encoded.status, 'all')
  assert.equal(encoded.sort_key, 'name')
  assert.equal(encoded.sort_direction, 'asc')
  assert.deepEqual(encoded.tags, [])
  assert.ok((encoded.group?.length ?? 0) <= 255)
  assert.ok(encoded.search.length <= 255)

  const decoded = decodeUiPrefsFromViewConfig(encoded)
  assert.deepEqual(decoded, {
    locale: 'zh-CN',
    theme: 'dark',
    groupedView: false,
    collapsedGroups: ['grp_work', '__ungrouped__'],
  })
})

test('ui-prefs enforces 255-char cap on collapsed group IDs without producing invalid JSON', () => {
  const many = Array.from({ length: 60 }, (_, i) => `group_id_${String(i).padStart(4, '0')}`)
  const encoded = encodeUiPrefsToViewConfig({ locale: 'en', collapsedGroups: many })
  assert.ok(encoded.search.length <= 255)
  const decoded = decodeUiPrefsFromViewConfig(encoded)
  assert.ok((decoded.collapsedGroups?.length ?? 0) > 10)
  assert.equal(decoded.locale, 'en')
})

test('ui-prefs decoder safely ignores malformed or unrelated ViewConfig payloads', () => {
  assert.deepEqual(
    decodeUiPrefsFromViewConfig({
      search: '',
      status: 'all',
      group: 'not-json',
      tags: [],
      sort_key: 'name',
      sort_direction: 'asc',
    }),
    { collapsedGroups: [] },
  )
})
