import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtempDisposable } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { automaticConfig, manageCertificates } from '../server/certificates.js'
import { proveDns, proveHttp } from '../server/acme-challenges.js'

const sitename = 'testcommunity.duckdns.org'
const site = 'https://' + sitename + ':3010'
const agreed = { BENGIE_ACCEPT_LE_TOS: '1' }
const duck = { ...agreed, BENGIE_DUCKDNS_TOKEN: 'example-ddns-token-for-local-test' }
const opts = automaticConfig(duck, site, 3010)
const signal = new AbortController().signal
const hour = 3600000
function pair(days = 6, name = sitename) {
  const git = 'C:/Program Files/Git/usr/bin/openssl.exe'
  const pem = execFileSync(
    existsSync(git) ? git : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      '-',
      '-out',
      '-',
      '-days',
      String(days),
      '-subj',
      '/CN=' + name,
      '-addext',
      'subjectAltName=DNS:' + name,
    ],
    { windowsHide: true, stdio: 'pipe', encoding: 'utf8' },
  )
  return {
    cert: pem.match(/-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/)[0],
    key: pem.match(/-----BEGIN PRIVATE KEY-----[^]+?-----END PRIVATE KEY-----/)[0],
  }
}

test('automatische HTTPS is een expliciete keuze en typefouten leiden nooit tot een andere validatiemethode', () => {
  assert.equal(automaticConfig({}, site, 3010), null)
  assert.equal(opts.method, 'dns-01')
  assert.equal(opts.hostname, sitename)
  for (const host of [
    'https://10.0.0.5:3010',
    'https://127.0.0.1',
    'https://localhost',
    'https://[::1]',
    site,
  ])
    assert.throws(() => automaticConfig(agreed, host, 3010))
  for (const opt of [
    { ...duck, BENGIE_ACCEPT_LE_TOS: '' },
    { ...agreed, BENGIE_TLS_KEY: 'a' },
    { ...duck, BENGIE_DUCKDNS_TOKEN: 'invalid' },
  ])
    assert.throws(() => automaticConfig(opt, site, 3010))
  for (const host of [
    'https://evilduckdns.org',
    'https://evil.t.duckdns.org',
    'https://1.1.1.1',
    'https://example.duckdns.org.example.com',
  ])
    assert.throws(() => automaticConfig(duck, host, 3010))
  assert.throws(() =>
    automaticConfig({ ...agreed, BENGIE_HTTP_PORT: '3010' }, 'https://example.org:3010', 3010),
  )
  assert.deepEqual(automaticConfig(agreed, 'https://192.0.2.1:3010', 3010), {
    method: 'http-01',
    hostname: '192.0.2.1',
    httpPort: 80,
  })
})

test('DuckDNS zet alleen het TXT-bewijs en ruimt het ook na een mislukte controle op', async () => {
  const actions = []
  let record = ''
  const mock = {
    async delay() {},
    async read(name) {
      assert.equal(name, '_acme-challenge.' + sitename)
      return record ? [record] : []
    },
    async update(a, txt, clear) {
      assert.equal(a, opts)
      record = clear ? '' : txt
      actions.push(clear ? 'clear' : 'set')
    },
  }
  await proveDns(
    opts,
    'test-proof',
    () => {
      assert.equal(record, 'test-proof')
      actions.push('check')
    },
    signal,
    mock,
  )
  assert.deepEqual(actions, ['set', 'check', 'clear'])
  await assert.rejects(
    proveDns(
      opts,
      'test-proof',
      () => {
        throw new Error('test-fout')
      },
      signal,
      mock,
    ),
    /test-fout/,
  )
  assert.equal(record, '')
  record = 'gebruikt door een andere app'
  await assert.rejects(
    proveDns(opts, 'test-proof', () => assert.fail(), signal, mock),
    /TXT-record/,
  )
  assert.equal(record, 'gebruikt door een andere app')
  record = ''
  await proveDns(
    opts,
    'test-proof',
    () => {
      record = ' gewijzigd'
    },
    signal,
    mock,
  )
  assert.equal(record, ' gewijzigd')
})

test('DuckDNS herstelt een onderbroken aanvraag zonder andere TXT-waarden te vervangen', async () => {
  let marker, record
  const deps = {
    async delay() {},
    async read() {
      return record ? [record] : []
    },
    remember(value) {
      marker = value
    },
    async update(_opts, txt, clear) {
      record = clear ? null : txt
      if (txt === 'eerste') throw new Error('onderbroken')
    },
  }
  await assert.rejects(proveDns(opts, 'eerste', assert.fail, signal, deps), /onderbroken/)
  assert.equal(marker, 'eerste')
  assert.equal(record, marker)
  await proveDns(opts, 'tweede', () => assert.equal(record, 'tweede'), signal, { ...deps, lastProof: marker })
  assert.equal(record, null)
  record = 'ander'
  await assert.rejects(
    proveDns(opts, 'derde', assert.fail, signal, { ...deps, lastProof: marker }),
    /TXT-record/,
  )
  assert.equal(record, 'ander')
  assert.equal(marker, 'tweede')
})

test('DuckDNS verstuurt het token uitsluitend naar het officiële TXT-eindpunt en volgt geen redirects', async (t) => {
  let value = ''
  const calls = []
  t.mock.method(global, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://www.duckdns.org')
    assert.equal(url.pathname, '/update')
    assert.equal(url.searchParams.get('domains'), 'testcommunity')
    assert.equal(url.searchParams.get('token'), opts.token)
    assert.equal(url.searchParams.get('txt'), 'challenge')
    assert.equal(url.searchParams.has('ip'), false)
    assert.equal(init.redirect, 'error')
    value = url.searchParams.get('clear') === 'true' ? '' : 'challenge'
    calls.push(value)
    return new Response('OK\n')
  })
  await proveDns(opts, 'challenge', () => {}, signal, {
    delay: async () => {},
    read: async () => (value ? [value] : []),
  })
  assert.deepEqual(calls, ['challenge', ''])
})

test('de tijdelijke HTTP-validatie serveert alleen het juiste bewijs en sluit na fouten', async () => {
  const s = createServer().listen(0, '127.0.0.1')
  await once(s, 'listening')
  const httpPort = s.address().port
  await new Promise((resolve) => s.close(resolve))
  const token = 'challenge-test-token-027'
  const path = '/.well-known/acme-challenge/' + token
  const get = (url, host = sitename, method = 'GET') =>
    new Promise((resolve, reject) => {
      const req = request(
        { hostname: '127.0.0.1', port: httpPort, headers: { Host: host }, path: url, method, agent: false },
        (res) => {
          let body = ''
          res.on('data', (d) => (body += d))
          res.on('end', () => resolve([res.statusCode, body]))
        },
      )
      req.once('error', reject)
      req.end()
    })
  await assert.rejects(
    proveHttp(
      { hostname: sitename, httpPort },
      token,
      'proof',
      async () => {
        assert.deepEqual(await get(path), [200, 'proof'])
        for (const args of [[path, 'bad.name'], ['/api/state'], [path + 'x'], [path, sitename, 'POST']])
          assert.deepEqual(await get(...args), [404, ''])
        throw new Error('mislukte verificatie')
      },
      signal,
    ),
    /mislukte verificatie/,
  )
  await assert.rejects(get(path), { code: 'ECONNREFUSED' })
})

test('certificaat hergebruiken, bij twee derde vernieuwen en bij fouten het werkende paar behouden', async (t) => {
  await using temp = await mkdtempDisposable(join(tmpdir(), 'bengie-certs-'))
  const one = pair(),
    two = pair(12),
    wrong = pair(12, 'other.duckdns.org')
  let now = Date.now(),
    issued = 0
  const active = []
  const server = { setSecureContext: ({ cert }) => active.push(cert) }
  const deps = {
    directory: temp.path,
    clock: () => now,
    issue: async () => {
      issued++
      if (issued === 1) return one
      if (issued === 2) throw Error(opts.token)
      if (issued === 3) return wrong
      if (issued === 4) return { cert: two.cert, key: one.key }
      return two
    },
  }
  const warnings = []
  t.mock.method(console, 'warn', (msg) => warnings.push(msg))
  const first = manageCertificates(server, opts, deps)
  await Promise.all([first.start(), first.start()])
  assert.equal(issued, 1)
  first.stop()
  const second = manageCertificates(server, opts, deps)
  t.after(() => second.stop())
  await second.start()
  assert.equal(issued, 1)
  assert.equal(active.length, 2)
  const expiry = second.status().expires
  now += 4 * 24 * hour + hour
  for (let n = 0; n < 3; n++) {
    await second.start()
    assert.equal(second.status().expires, expiry)
    assert.equal(active.length, 2)
    assert.equal(JSON.stringify(second.status()).includes(opts.token), false)
    assert.equal(JSON.parse(readFileSync(join(temp.path, sitename + '.json'))).cert, one.cert)
  }
  assert.equal(warnings.length, 3)
  assert.ok(!warnings.join('').includes(opts.token))
  await second.start()
  assert.equal(active.length, 3)
  assert.equal(active.at(-1), two.cert)
  assert.ok(second.status().expires > expiry)
  assert.equal(second.status().warning, '')
})
