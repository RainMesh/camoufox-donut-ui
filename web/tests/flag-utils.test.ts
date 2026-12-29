import assert from 'node:assert/strict'
import test from 'node:test'
import {
  inferCountryFromName,
  matchLibraryProxy,
  normalizeCountryCode,
  parseQuickProxyLine,
  resolveLibraryProxyCountry,
} from '../src/lib/flag-utils'
import type { LibraryProxy } from '../src/lib/api'

test('normalizeCountryCode resolves ISO-2, ISO-3, UK, English and Chinese names', () => {
  assert.equal(normalizeCountryCode('US'), 'us')
  assert.equal(normalizeCountryCode('uk'), 'gb')
  assert.equal(normalizeCountryCode('JPN'), 'jp')
  assert.equal(normalizeCountryCode('日本'), 'jp')
  assert.equal(normalizeCountryCode('香港'), 'hk')
  assert.equal(normalizeCountryCode('United States'), 'us')
  assert.equal(normalizeCountryCode(''), null)
  assert.equal(normalizeCountryCode('unknown-place'), null)
})

test('inferCountryFromName extracts country flag from common Chinese and English node names', () => {
  assert.equal(inferCountryFromName('美国住宅-01'), 'us')
  assert.equal(inferCountryFromName('JP-Tokyo-02'), 'jp')
  assert.equal(inferCountryFromName('[HK] ISP Line'), 'hk')
  assert.equal(inferCountryFromName('新加坡原生IP'), 'sg')
  assert.equal(inferCountryFromName('Office Router 1'), null)
})

test('resolveLibraryProxyCountry prioritizes verified exit check over field and name', () => {
  const base: LibraryProxy = {
    id: 'p1',
    name: '美国住宅-01',
    type: 'socks5',
    server: '1.2.3.4:1080',
    username: 'u',
    country: 'JP',
    has_password: true,
    row_version: 1,
    last_check: {
      checked_at: '2026-01-01T00:00:00Z',
      reachable: true,
      error: null,
      latency_ms: 42,
      ip: '1.2.3.4',
      country: 'DE',
      timezone: 'Europe/Berlin',
      findings: [],
    },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
  assert.equal(resolveLibraryProxyCountry(base), 'de')
  assert.equal(resolveLibraryProxyCountry({ ...base, last_check: null }), 'jp')
  assert.equal(resolveLibraryProxyCountry({ ...base, last_check: null, country: null }), 'us')
})

test('matchLibraryProxy links profile proxy snapshot back to saved library entry', () => {
  const lib: LibraryProxy[] = [
    {
      id: 'p1',
      name: 'JP Residential',
      type: 'socks5',
      server: '10.0.0.1:1080',
      username: 'alice',
      country: 'JP',
      has_password: true,
      row_version: 1,
      last_check: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ]
  assert.equal(matchLibraryProxy({ type: 'socks5', server: '10.0.0.1:1080', username: 'alice' }, lib)?.id, 'p1')
  assert.equal(matchLibraryProxy({ type: 'socks5', server: 'socks5://10.0.0.1:1080', username: 'alice' }, lib)?.id, 'p1')
  assert.equal(matchLibraryProxy({ type: 'http', server: '10.0.0.1:1080' }, lib), null)
})

test('parseQuickProxyLine parses full URLs and colon-delimited credentials', () => {
  assert.deepEqual(parseQuickProxyLine('socks5://alice:secret@1.2.3.4:1080'), {
    type: 'socks5',
    server: '1.2.3.4:1080',
    username: 'alice',
    password: 'secret',
  })
  assert.deepEqual(parseQuickProxyLine('1.2.3.4:8080:bob:pass123'), {
    server: '1.2.3.4:8080',
    username: 'bob',
    password: 'pass123',
  })
  assert.equal(parseQuickProxyLine('1.2.3.4:8080'), null)
})
