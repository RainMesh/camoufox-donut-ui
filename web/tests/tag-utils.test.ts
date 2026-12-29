import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildStoredTag,
  collectTagCatalog,
  findProfileTagByBase,
  getTagToneClass,
  getTagToneIndex,
  matchesTagFilters,
  normalizeTagInput,
  parseTag,
  parseTagInputList,
  toggleTagExhausted,
} from '../src/lib/tag-utils'

test('parseTag and toggleTagExhausted distinguish active vs ~archived tags', () => {
  assert.deepEqual(parseTag('Work'), { raw: 'work', base: 'work', exhausted: false })
  assert.deepEqual(parseTag('~Shop'), { raw: '~shop', base: 'shop', exhausted: true })
  assert.equal(toggleTagExhausted('work'), '~work')
  assert.equal(toggleTagExhausted('~work'), 'work')
  assert.equal(buildStoredTag('a'.repeat(40), true).length, 32)
})

test('parseTagInputList splits commas, Chinese commas, and slashes cleanly', () => {
  assert.deepEqual(parseTagInputList('Work/Shop/Ads, Social，~Archived'), [
    'work',
    'shop',
    'ads',
    'social',
    '~archived',
  ])
  assert.equal(normalizeTagInput('  Hello,  World  '), 'hello world')
})

test('matchesTagFilters handles include and exclude modes across active and muted tags', () => {
  const tagged = ['work', '~social']
  const partial = ['work']
  const empty: string[] = []

  // Include mode matches both active and muted variants of a tag
  assert.equal(matchesTagFilters(tagged, ['social'], 'include'), true)
  assert.equal(matchesTagFilters(tagged, ['work', 'social'], 'include'), true)
  assert.equal(matchesTagFilters(partial, ['social'], 'include'), false)

  // Exclude mode finds profiles without the selected tags
  assert.equal(matchesTagFilters(tagged, ['social'], 'exclude'), false)
  assert.equal(matchesTagFilters(partial, ['social'], 'exclude'), true)
  assert.equal(matchesTagFilters(empty, ['work', 'social'], 'exclude'), true)
  assert.equal(matchesTagFilters(partial, ['work', 'social'], 'exclude'), false)
})

test('collectTagCatalog unifies active and muted variants under one base entry', () => {
  const catalog = collectTagCatalog([
    { tags: ['work', 'shop', 'social'] },
    { tags: ['~work', 'social'] },
    { tags: ['work'] },
  ])
  assert.deepEqual(catalog, [
    { base: 'work', total: 3, active: 2, exhausted: 1 },
    { base: 'social', total: 2, active: 2, exhausted: 0 },
    { base: 'shop', total: 1, active: 1, exhausted: 0 },
  ])
})

test('tag tone colors are deterministic and muted tags use muted style', () => {
  assert.equal(getTagToneIndex('work'), getTagToneIndex('~work'))
  assert.match(getTagToneClass('work'), /^tag-sticker tag-tone-\d$/)
  assert.equal(getTagToneClass('~work'), 'tag-sticker tag-exhausted')
  assert.deepEqual(findProfileTagByBase(['~work', 'social'], 'work'), {
    raw: '~work',
    base: 'work',
    exhausted: true,
  })
})
