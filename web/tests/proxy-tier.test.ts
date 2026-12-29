import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDeduplicatedProxyTargets,
  latencyDotClass,
  latencyToneClass,
  parseProxyTier,
  pickNewestProxyCheck,
  proxyDedupeKey,
} from '../src/lib/proxy-tier'
import type { LibraryProxy, Profile, ProxyCheckRecord } from '../src/lib/api'

test('parseProxyTier strips [住宅] and [机房] prefixes into visual tiers', () => {
  assert.deepEqual(parseProxyTier('[住宅] 日本东京'), {
    tier: 'residential',
    displayName: '日本东京',
  })
  assert.deepEqual(parseProxyTier('[住宅] 美国西岸'), {
    tier: 'residential',
    displayName: '美国西岸',
  })
  assert.deepEqual(parseProxyTier('[机房] 节点-US-01'), {
    tier: 'datacenter',
    displayName: '节点-US-01',
  })
  assert.deepEqual(parseProxyTier('住宅 · 德国'), {
    tier: 'residential',
    displayName: '德国',
  })
})

test('parseProxyTier falls back to sticky/server heuristics for unprefixed profiles', () => {
  assert.deepEqual(
    parseProxyTier('proxy.example.com:10000', {
      type: 'http',
      server: 'proxy.example.com:10000',
      username: 'USER123456-zone-custom-region-JP-st-Tokyo-session-12345678-sessTime-180',
    }),
    { tier: 'residential', displayName: 'proxy.example.com:10000' },
  )
  assert.deepEqual(
    parseProxyTier('127.0.0.1:7891', { server: '127.0.0.1:7891' }),
    { tier: 'datacenter', displayName: '127.0.0.1:7891' },
  )
  assert.deepEqual(parseProxyTier('Custom Node', { server: '1.2.3.4:8080' }), {
    tier: null,
    displayName: 'Custom Node',
  })
  assert.deepEqual(parseProxyTier('Tokyo-VPS', { server: '127.0.0.1:7893' }), {
    tier: 'datacenter',
    displayName: 'Tokyo-VPS',
  })
})

test('latencyToneClass and latencyDotClass classify fast, moderate, and slow latencies', () => {
  assert.equal(latencyToneClass(453), 'text-ok')
  assert.equal(latencyToneClass(1999), 'text-ok')
  assert.equal(latencyToneClass(2000), 'text-warn')
  assert.equal(latencyToneClass(3609), 'text-warn')
  assert.equal(latencyToneClass(4200), 'text-danger')
  assert.equal(latencyToneClass(null), 'text-ink-faint')
  assert.equal(latencyDotClass(453), 'bg-ok')
  assert.equal(latencyDotClass(3296), 'bg-warn')
  assert.equal(latencyDotClass(4500), 'bg-danger')
})

test('pickNewestProxyCheck chooses whichever check timestamp is newer', () => {
  const older: ProxyCheckRecord = {
    checked_at: '2026-12-28T06:00:00Z',
    reachable: true,
    error: null,
    latency_ms: 1800,
    ip: '198.51.100.10',
    country: 'JP',
    timezone: 'Asia/Tokyo',
    findings: [],
  }
  const newer: ProxyCheckRecord = {
    ...older,
    checked_at: '2026-12-29T01:30:00Z',
    latency_ms: 453,
  }
  assert.equal(pickNewestProxyCheck(older, newer)?.latency_ms, 453)
  assert.equal(pickNewestProxyCheck(newer, older)?.latency_ms, 453)
  assert.equal(pickNewestProxyCheck(null, older)?.latency_ms, 1800)
  assert.equal(pickNewestProxyCheck(newer, null)?.latency_ms, 453)
})

test('buildDeduplicatedProxyTargets collapses shared proxies into one check per unique node', () => {
  const libProxies: LibraryProxy[] = [
    {
      id: 'lib_node_01',
      name: '[机房] 节点-JP-01',
      type: 'http',
      server: '127.0.0.1:7891',
      username: null,
      country: 'JP',
      has_password: false,
      row_version: 1,
      last_check: null,
      created_at: '2026-12-09T00:00:00Z',
      updated_at: '2026-12-09T00:00:00Z',
    },
  ]
  const mkProfile = (id: string, server: string, username: string | null = null): Profile => ({
    id,
    name: id,
    status: 'active',
    browser_settings: { os: 'windows', screen: '1920x1080' },
    proxy_config: { type: 'http', server, username },
    created_at: '2026-12-01T00:00:00Z',
    row_version: 1,
  })

  const targets = buildDeduplicatedProxyTargets(
    [
      mkProfile('p1', '127.0.0.1:7891'),
      mkProfile('p2', '127.0.0.1:7891'),
      mkProfile('p3', '127.0.0.1:7891'),
      mkProfile('p4', 'proxy.example.com:10000', 'USER-session-11111111'),
      mkProfile('p5', 'proxy.example.com:10000', 'USER-session-11111111'),
      mkProfile('p6', 'proxy.example.com:10000', 'USER-session-22222222'),
    ],
    libProxies,
    true,
  )

  assert.equal(targets.length, 3)
  assert.equal(targets[0].kind, 'library')
  assert.deepEqual(targets[0].profileIds, ['p1', 'p2', 'p3'])
  assert.equal(targets[1].kind, 'profile')
  assert.deepEqual(targets[1].profileIds, ['p4', 'p5'])
  assert.equal(targets[2].kind, 'profile')
  assert.deepEqual(targets[2].profileIds, ['p6'])
  assert.equal(proxyDedupeKey({ type: 'HTTP', server: ' 127.0.0.1:7891 ' }), 'http||127.0.0.1:7891||')
})
