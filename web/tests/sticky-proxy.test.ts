import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildStickyCredential,
  extractResidentialTemplates,
  extractStickyCountry,
  formatStickyLifetime,
  generateSessionId,
  hasRotatableSession,
  parseStickyCredential,
  rotateStickyProxyConfig,
} from '../src/lib/sticky-proxy'
import { parseQuickProxyLine } from '../src/lib/flag-utils'
import type { Profile } from '../src/lib/api'

test('parseStickyCredential parses B2Proxy username with zone, region, state, session and sessTime', () => {
  const raw = 'USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180'
  const parsed = parseStickyCredential(raw, 'username')
  assert.ok(parsed)
  assert.equal(parsed.style, 'b2proxy')
  assert.equal(parsed.field, 'username')
  assert.equal(parsed.base, 'USER123456')
  assert.equal(parsed.zone, 'custom')
  assert.equal(parsed.country, 'jp')
  assert.equal(parsed.state, 'Tokyo')
  assert.equal(parsed.session, '12345678')
  assert.equal(parsed.lifetime, '180')
  assert.equal(parsed.numericSession, true)
  assert.equal(formatStickyLifetime(parsed), '180m')
  assert.equal(buildStickyCredential(parsed), raw)
})

test('rotateStickyProxyConfig rotates B2Proxy username session to fresh 8-digit number preserving all fields', () => {
  const cfg = {
    type: 'http',
    server: 'global.rrp.bestgo.work:10000',
    username: 'USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180',
    password: 'demoPass99',
  }
  assert.equal(hasRotatableSession(cfg), true)
  assert.equal(extractStickyCountry(cfg), 'jp')

  const rotated = rotateStickyProxyConfig(cfg)
  assert.ok(rotated)
  assert.equal(rotated.oldSession, '12345678')
  assert.notEqual(rotated.newSession, '12345678')
  assert.match(rotated.newSession, /^[1-9]\d{7}$/)
  assert.equal(rotated.country, 'jp')
  assert.equal(
    rotated.nextProxy.username,
    `USER123456-zone-custom-region-JP-st-Tokyo-session-${rotated.newSession}-sessTime-180`,
  )
  assert.equal(rotated.nextProxy.password, 'demoPass99')
  assert.equal(rotated.nextProxy.country, 'JP')
})

test('parseStickyCredential preserves multi-word state names in B2Proxy format', () => {
  const raw = 'USER999-zone-custom-region-US-st-New-York-session-12345678-sessTime-60'
  const parsed = parseStickyCredential(raw, 'username')
  assert.ok(parsed)
  assert.equal(parsed.style, 'b2proxy')
  assert.equal(parsed.state, 'New-York')
  assert.equal(parsed.country, 'us')
  assert.equal(parsed.session, '12345678')
  assert.equal(parsed.lifetime, '60')
  assert.equal(buildStickyCredential(parsed), raw)
})

test('parseStickyCredential still parses IPRoyal password format cleanly', () => {
  const parsed = parseStickyCredential('BasePass1234_country-jp_city-tokyo_session-aB1cD2eF_lifetime-168h')
  assert.ok(parsed)
  assert.equal(parsed.style, 'underscore')
  assert.equal(parsed.base, 'BasePass1234')
  assert.equal(parsed.country, 'jp')
  assert.equal(parsed.city, 'tokyo')
  assert.equal(parsed.session, 'aB1cD2eF')
  assert.equal(parsed.lifetime, '168h')
  assert.equal(
    buildStickyCredential(parsed),
    'BasePass1234_country-jp_city-tokyo_session-aB1cD2eF_lifetime-168h',
  )
})

test('extractResidentialTemplates extracts B2Proxy templates ahead of IPRoyal templates', () => {
  const profiles: Profile[] = [
    {
      id: 'p1',
      name: 'B2 Acc 1',
      status: 'active',
      browser_settings: { os: 'windows', screen: '1920x1080' },
      proxy_config: {
        type: 'http',
        server: 'global.rrp.bestgo.work:10000',
        username: 'USER123456-zone-custom-region-JP-st-Tokyo-session-11111111-sessTime-180',
        password: 'pw1',
      },
      created_at: '2026-12-01T00:00:00Z',
      row_version: 1,
    },
    {
      id: 'p2',
      name: 'B2 Acc 2',
      status: 'active',
      browser_settings: { os: 'windows', screen: '1920x1080' },
      proxy_config: {
        type: 'http',
        server: 'global.rrp.bestgo.work:10000',
        username: 'USER123456-zone-custom-region-US-st-California-session-22222222-sessTime-60',
        password: 'pw1',
      },
      created_at: '2026-12-01T00:00:00Z',
      row_version: 1,
    },
  ]
  const templates = extractResidentialTemplates(profiles)
  assert.equal(templates.length, 1)
  assert.equal(templates[0].format, 'b2proxy')
  assert.equal(templates[0].username, 'USER123456')
  assert.equal(templates[0].basePassword, 'pw1')
  assert.equal(templates[0].zone, 'custom')
  assert.equal(templates[0].profileCount, 2)
})

test('parseQuickProxyLine parses B2Proxy curl test command and hostname:port:user:pass', () => {
  const fromCurl = parseQuickProxyLine(
    'curl -L -x global.rrp.bestgo.work:10000 -U "USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180:demoPass" ipinfo.io',
  )
  assert.deepEqual(fromCurl, {
    type: 'http',
    server: 'global.rrp.bestgo.work:10000',
    username: 'USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180',
    password: 'demoPass',
  })

  const fromColon = parseQuickProxyLine(
    'global.rrp.bestgo.work:10000:USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180:demoPass',
  )
  assert.deepEqual(fromColon, {
    server: 'global.rrp.bestgo.work:10000',
    username: 'USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180',
    password: 'demoPass',
  })
})

test('generateSessionId supports numeric-only B2Proxy IDs and alphanumeric IDs', () => {
  const numId = generateSessionId(8, '12345678', true)
  assert.match(numId, /^[1-9]\d{7}$/)
  assert.notEqual(numId, '12345678')

  const alnumId = generateSessionId(8, 'aB1cD2eF', false)
  assert.match(alnumId, /^[A-Za-z0-9]{8}$/)
  assert.notEqual(alnumId, 'aB1cD2eF')
})
