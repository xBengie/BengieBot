import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempDisposable } from 'node:fs/promises'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const loopback = '127.0.0.1'
const publicUrl = new URL('https://bot.test')

// Only the proxy headers refer to a public address. Connect directly to loopback
// and never follow redirects, so no DNS lookup or external request is needed.
function proxy(port, path, { body, cookie, instance } = {}) {
  const headers = { Host: publicUrl.host, 'X-Forwarded-Proto': publicUrl.protocol.slice(0, -1) }
  if (cookie) headers.Cookie = cookie
  if (instance) headers['X-Bengie-Instance'] = instance
  if (body) {
    headers.Origin = publicUrl.origin
    headers['Content-Type'] = 'application/json'
  }
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: loopback,
      port,
      path,
      headers,
      method: body ? 'POST' : 'GET',
      agent: false,
      signal: AbortSignal.timeout(10_000),
    })
    req.once('error', reject)
    req.once('response', (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        text += chunk
      })
      res.once('error', reject)
      res.once('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
    })
    req.end(body ? JSON.stringify(body) : undefined)
  })
}

async function waitForState(port, child) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('De hostingserver is tijdens het opstarten gestopt.')
    try {
      return await proxy(port, '/api/state')
    } catch (error) {
      if (error.code !== 'ECONNREFUSED') throw error
      await delay(100)
    }
  }
  throw new Error('De hostingserver is niet binnen 30 seconden gestart.')
}

// Preload this function in the isolated server process. Never call the real
// fetch, including for unexpected methods or URLs. A fake code contains the
// original challenge so the provider can also check the PKCE verifier.
function mockDiscord() {
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    if (request.url === 'https://discord.com/api/oauth2/token' && request.method === 'POST') {
      const body = new URLSearchParams(await request.text())
      const verifier = body.get('code_verifier')
      if (
        !verifier ||
        body.get('grant_type') !== 'authorization_code' ||
        body.get('redirect_uri') !== 'https://bot.test/auth/discord/callback'
      ) {
        return Response.json({ error: 'invalid_request' }, { status: 400 })
      }
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
      const challenge = Buffer.from(digest).toString('base64url')
      const code = body.get('code')
      if (code !== 'admin_' + challenge && code !== 'guest_' + challenge) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 })
      }
      return Response.json({
        access_token: code.startsWith('admin_') ? 'mock-admin' : 'mock-guest',
        token_type: 'Bearer',
        expires_in: 300,
        scope: 'identify',
      })
    }
    if (request.url === 'https://discord.com/api/v10/users/@me' && request.method === 'GET') {
      const token = request.headers.get('authorization')
      if (token === 'Bearer mock-admin') return Response.json({ id: '222222222222222222', username: 'admin' })
      if (token === 'Bearer mock-guest') return Response.json({ id: '333333333333333333', username: 'guest' })
      return Response.json({ error: 'invalid_token' }, { status: 401 })
    }
    throw new Error('Deze test staat geen externe verzoeken toe.')
  }
}

async function withHostedServer(settings, run) {
  const listener = createServer().listen(0, loopback)
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))
  await using data = await mkdtempDisposable(join(tmpdir(), 'bengiebot-hosted-'))
  const stub = '--import=data:text/javascript,' + encodeURIComponent('(' + mockDiscord.toString() + ')()')
  const child = spawn(process.execPath, [stub, join(import.meta.dirname, '..', 'server', 'index.js')], {
    windowsHide: true,
    cwd: data.path,
    env: {
      ...process.env,
      BENGIE_HOSTED: '1',
      BENGIE_LOOPBACK: '1',
      BENGIE_SKIP_DOTENV: '1',
      BENGIE_PUBLIC_URL: publicUrl.origin,
      SERVER_PORT: String(port),
      BENGIE_DATA: data.path,
      BENGIE_TLS_CERT: '',
      BENGIE_TLS_KEY: '',
      BENGIE_ACCEPT_LE_TOS: '',
      BENGIE_DUCKDNS_TOKEN: '',
      BENGIE_HTTP_PORT: '',
      BENGIE_ADMIN_PASSWORD: '',
      DISCORD_CLIENT_ID: '',
      DISCORD_CLIENT_SECRET: '',
      DISCORD_ADMIN_IDS: '',
      DISCORD_TOKEN: '',
      DISCORD_GUILD_ID: '',
      ...settings,
    },
    stdio: 'ignore',
  })
  const stopped = once(child, 'close')
  try {
    const loggedOut = await waitForState(port, child)
    assert.equal(loggedOut.status, 401)
    const methods = JSON.parse(loggedOut.text)
    assert.equal(methods.passwordEnabled, Boolean(settings.BENGIE_ADMIN_PASSWORD))
    assert.equal(methods.discordEnabled, Boolean(settings.DISCORD_CLIENT_ID))
    await run(port)
  } finally {
    if (child.exitCode === null) child.kill()
    await stopped
  }
}

function readCookie(response, name, sameSite) {
  const session = response.headers['set-cookie']?.find((value) => value.startsWith(name + '='))
  assert.ok(session, 'Geen cookie ontvangen voor ' + name)
  const [cookie, ...attributes] = session.split(/;\s*/)
  assert.ok(cookie.length > name.length + 1)
  const flags = attributes.map((attribute) => attribute.toLowerCase())
  for (const flag of ['httponly', 'secure', 'samesite=' + sameSite, 'path=/']) {
    assert.ok(flags.includes(flag), 'Cookie mist ' + flag)
  }
  assert.ok(!flags.some((flag) => flag.startsWith('domain=')))
  return cookie
}

test('Hosting vereist aanmelding en beëindigt de sessie bij uitloggen', { timeout: 90_000 }, async () => {
  const password = randomBytes(24).toString('hex')
  await withHostedServer({ BENGIE_ADMIN_PASSWORD: password }, async (port) => {
    const wrong = await proxy(port, '/api/login', { body: { password: 'ongeldig-testwachtwoord' } })
    assert.equal(wrong.status, 401)
    const login = await proxy(port, '/api/login', { body: { password } })
    assert.equal(login.status, 200)
    const cookie = readCookie(login, '__Host-bengie', 'strict')

    const authenticated = await proxy(port, '/api/state', { cookie })
    assert.equal(authenticated.status, 200)
    const { test, hosted, instance } = JSON.parse(authenticated.text)
    assert.equal(test, true)
    assert.equal(hosted, true)
    assert.ok(typeof instance === 'string' && instance.length > 0)
    const logout = await proxy(port, '/api/logout', { cookie, instance, body: {} })
    assert.equal(logout.status, 200)
    assert.equal((await proxy(port, '/api/state', { cookie })).status, 401)
  })
})

const oauth = {
  DISCORD_CLIENT_ID: '111111111111111111',
  DISCORD_CLIENT_SECRET: randomBytes(24).toString('hex'),
  DISCORD_ADMIN_IDS: '222222222222222222',
}

async function beginLogin(port, role) {
  const response = await proxy(port, '/auth/discord')
  assert.equal(response.status, 302)
  const url = new URL(response.headers.location)
  assert.equal(url.origin, 'https://discord.com')
  assert.match(url.pathname, /^\/(?:api\/)?oauth2\/authorize$/)
  const params = url.searchParams
  assert.equal(params.get('client_id'), oauth.DISCORD_CLIENT_ID)
  assert.equal(params.get('redirect_uri'), publicUrl.origin + '/auth/discord/callback')
  assert.equal(params.get('response_type'), 'code')
  assert.equal(params.get('scope'), 'identify')
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.match(params.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/)
  assert.ok(params.get('state'))
  const cookie = readCookie(response, '__Host-bengie-oauth', 'lax')
  return { cookie, state: params.get('state'), code: role + '_' + params.get('code_challenge') }
}

async function callback(port, { cookie, state, code }, expected) {
  const query = new URLSearchParams({ code, state })
  const response = await proxy(port, '/auth/discord/callback?' + query, { cookie })
  assert.equal(response.status, 302)
  assert.equal(new URL(response.headers.location, publicUrl).href, publicUrl.origin + expected)
  if (expected !== '/') {
    const cookies = response.headers['set-cookie'] ?? []
    assert.ok(!cookies.some((value) => /^__Host-bengie=[^;]+/.test(value)))
  }
  return response
}

test(
  'Discord-login koppelt de eenmalige OAuth-aanvraag aan de browser en controleert het beheerders-ID',
  { timeout: 90_000 },
  async () => {
    await withHostedServer(oauth, async (port) => {
      assert.equal((await proxy(port, '/api/login', { body: { password: '' } })).status, 401)
      const first = await beginLogin(port, 'admin')
      const second = await beginLogin(port, 'admin')
      assert.notEqual(first.state, second.state)
      // The code still matches the verifier, so only a state check rejects this callback.
      await callback(port, { ...first, state: second.state }, '/?login=failed')
      await callback(port, { ...second, cookie: undefined }, '/?login=failed')
      const guest = await beginLogin(port, 'guest')
      await callback(port, guest, '/?login=denied')
      assert.equal((await proxy(port, '/api/state')).status, 401)

      const admin = await beginLogin(port, 'admin')
      const success = await callback(port, admin, '/')
      const cookie = readCookie(success, '__Host-bengie', 'strict')
      const state = await proxy(port, '/api/state', { cookie })
      assert.equal(state.status, 200)
      assert.equal(JSON.parse(state.text).hosted, true)
      await callback(port, admin, '/?login=failed')
    })
  },
)
