import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { request as http } from 'node:http'
import { Agent, request as https } from 'node:https'
import { connect } from 'node:net'
import { test } from 'node:test'
import { dualProtocolServer } from '../server/dual-protocol.js'

const loopback = '127.0.0.1'
const website = 'https://bot.test:30888'

// Generate disposable test credentials in memory, and verify the peer with
// the expected certificate on every connection. Nothing is written to disk.
function certificate() {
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
      '1',
      '-subj',
      '/CN=bot.test',
      '-addext',
      'subjectAltName=DNS:bot.test',
    ],
    { windowsHide: true, stdio: 'pipe', encoding: 'utf8' },
  )
  return {
    key: pem.match(/-----BEGIN PRIVATE KEY-----[^]+?-----END PRIVATE KEY-----/)[0],
    cert: pem.match(/-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/)[0],
  }
}

async function fixture(t, options) {
  const visited = []
  const server = dualProtocolServer(
    (req, res) => {
      visited.push({ url: req.url, encrypted: req.socket.encrypted, cookie: req.headers.cookie })
      res.setHeader('Set-Cookie', '__Host-bengie=test; Secure; HttpOnly; SameSite=Strict; Path=/')
      res.end('Dashboard')
    },
    website,
    options,
  )
  server.listen(0, loopback)
  await once(server, 'listening')
  t.after(() => server.listening && new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()
  function request({ method = 'GET', path = '/', ca, headers, agent = false } = {}) {
    const send = ca ? https : http
    return new Promise((resolve, reject) => {
      const req = send(
        {
          hostname: loopback,
          port,
          path,
          method,
          headers,
          agent,
          signal: AbortSignal.timeout(5000),
          ...(ca && { ca, servername: 'bot.test' }),
        },
        (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (data) => {
            text += data
          })
          res.once('error', reject)
          res.once('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
        },
      )
      req.once('error', reject)
      req.end()
    })
  }
  return { server, request, port, visited }
}

test('Alleen HTTPS bereikt het dashboard op de gedeelde poort', async (t) => {
  const keys = certificate()
  const { request, visited } = await fixture(t, keys)
  for (const method of ['GET', 'HEAD']) {
    const response = await request({
      method,
      path: '//other.test/auth/discord/callback?code=secret',
      headers: { Host: 'other.test', Cookie: 'ignored=1', 'X-Forwarded-Proto': 'https' },
    })
    assert.equal(response.status, 308)
    assert.equal(response.headers.location, website + '/')
    assert.equal(response.headers['set-cookie'], undefined)
    assert.equal(response.headers.connection, 'close')
    assert.equal(response.text, '')
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const response = await request({ method, path: '/api/action' })
    assert.equal(response.status, 405)
    assert.equal(response.headers.location, undefined)
    assert.equal(response.headers['set-cookie'], undefined)
  }
  assert.deepEqual(visited, [])
  const secure = await request({
    ca: keys.cert,
    path: '/api/state',
    headers: { cookie: '__Host-bengie=test' },
  })
  assert.equal(secure.status, 200)
  assert.equal(secure.text, 'Dashboard')
  assert.match(secure.headers['set-cookie'][0], /Secure; HttpOnly; SameSite=Strict/)
  assert.deepEqual(visited, [{ url: '/api/state', encrypted: true, cookie: '__Host-bengie=test' }])
})

test('Zonder sleutel blijft de poort dicht voor de app, vernieuwing werkt zonder herstart', async (t) => {
  const first = certificate()
  const second = certificate()
  const { request, server, visited } = await fixture(t, null)
  const waiting = await request()
  assert.equal(waiting.status, 503)
  assert.equal(waiting.headers.location, undefined)
  await assert.rejects(request({ ca: first.cert }), { code: 'ECONNRESET' })
  assert.deepEqual(visited, [])
  assert.throws(() => server.setSecureContext({ cert: first.cert }))
  assert.equal((await request()).status, 503)
  server.setSecureContext(first)
  assert.equal((await request()).status, 308)
  assert.equal((await request({ ca: first.cert })).status, 200)
  assert.throws(() => server.setSecureContext({ ...first, key: second.key }))
  assert.equal((await request({ ca: first.cert })).status, 200)
  server.setSecureContext(second)
  await assert.rejects(request({ ca: first.cert }))
  assert.equal((await request({ ca: second.cert })).status, 200)
  assert.equal(visited.length, 3)
})

test('Weiger onveilige of misleidende redirectadressen', () => {
  for (const url of [
    'http://bot.test',
    'https://user@bot.test',
    'https://bot.test/path',
    'https://bot.test?q',
  ]) {
    assert.throws(() => dualProtocolServer(() => {}, url, null))
  }
})

test('Stoppen sluit inactieve verbindingen direct', { timeout: 4000 }, async (t) => {
  const keys = certificate()
  const { server, request, port } = await fixture(t, keys)
  const agent = new Agent({ keepAlive: true })
  t.after(() => agent.destroy())
  const idle = connect(port, loopback)
  await once(idle, 'connect')
  const response = await request({ ca: keys.cert, agent })
  assert.equal(response.headers.connection, 'keep-alive')
  await new Promise((resolve) => server.close(resolve))
})

test('Onvolledige en te grote verzoeken krijgen geen toegang', { timeout: 15_000 }, async (t) => {
  const keys = certificate()
  const { request, port, visited } = await fixture(t, { cert: keys.cert })
  assert.equal((await request()).status, 503)
  assert.equal((await request({ headers: { 'X-Large': 'a'.repeat(10_000) } })).status, 431)
  await Promise.all(
    ['', 'G', 'GET / HTTP/1.1\r\n', '\x00'].map(async (partial) => {
      const socket = connect(port, loopback)
      const closed = once(socket, 'close')
      await once(socket, 'connect')
      if (partial) socket.write(partial)
      socket.resume()
      await closed
    }),
  )
  assert.deepEqual(visited, [])
  assert.equal((await request()).status, 503)
})
