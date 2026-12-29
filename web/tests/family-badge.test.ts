import assert from 'node:assert/strict'
import test from 'node:test'
import {
  collectFamilyFleetCounts,
  familyScopeKey,
  parseFamilyFleetName,
} from '../src/lib/family-badge'

test('parseFamilyFleetName parses owner and member rows cleanly', () => {
  assert.deepEqual(parseFamilyFleetName('G1-0 ★ alice'), {
    prefix: 'G',
    groupNum: 1,
    groupKey: 'G1',
    slot: 0,
    isOwner: true,
    displayName: 'alice',
    colorIndex: 0,
  })
  assert.deepEqual(parseFamilyFleetName('G3-2 · charlie'), {
    prefix: 'G',
    groupNum: 3,
    groupKey: 'G3',
    slot: 2,
    isOwner: false,
    displayName: 'charlie',
    colorIndex: 2,
  })
  assert.equal(parseFamilyFleetName('G04-1 · dave')?.groupKey, 'G4')
  assert.equal(parseFamilyFleetName('standalone-account'), null)
  assert.equal(parseFamilyFleetName('Forum:@demo(user@example.com)'), null)
})

test('collectFamilyFleetCounts aggregates occupancy per folder and fleet', () => {
  const counts = collectFamilyFleetCounts([
    { name: 'G1-0 ★ alice', group: 'g_old' },
    { name: 'G1-1 · bob', group: 'g_old' },
    { name: 'G1-2 · carol', group: 'g_old' },
    { name: 'G2-0 ★ dave', group: 'g_old' },
    { name: 'G1-0 ★ eve', group: 'g_new' },
  ])
  assert.equal(counts.get(familyScopeKey('g_old', 'G1')), 3)
  assert.equal(counts.get(familyScopeKey('g_old', 'G2')), 1)
  assert.equal(counts.get(familyScopeKey('g_new', 'G1')), 1)
})
