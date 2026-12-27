import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { test } from 'node:test'
import { PermissionFlagsBits } from 'discord.js'
import express from 'express'

const guildId = '111111111111111111'
const userId = '222222222222222222'
const otherId = '333333333333333333'
const adminRole = '444444444444444444'
const managerRole = '555555555555555555'
const chatRole = '666666666666666666'
const guildUrl = 'https://discord.com/api/v10/guilds/' + guildId
const memberUrl = guildUrl + '/members/' + userId

// Keep the test self-contained. No bot process, stored configuration or live
// Discord connection is used, even on a machine configured for production.
async function loadHosting(t, adminIds) {
  const config = {
    BENGIE_SKIP_DOTENV: '1',
    BENGIE_HOSTED: '1',
    BENGIE_LOOPBACK: '1',
    BENGIE_PUBLIC_URL: 'https://bot.test',
    BENGIE_ADMIN_PASSWORD: '',
    BENGIE_TLS_CERT: '',
    BENGIE_TLS_KEY: '',
    BENGIE_ACCEPT_LE_TOS: '',
    BENGIE_DUCKDNS_TOKEN: '',
    BENGIE_HTTP_PORT: '',
    DISCORD_ADMIN_IDS: adminIds,
    DISCORD_CLIENT_ID: '777777777777777777',
    DISCORD_CLIENT_SECRET: 'mock-client-secret',
    DISCORD_TOKEN: 'mock-bot-token',
    DISCORD_GUILD_ID: guildId,
  }
  const before = new Map(Object.keys(config).map((key) => [key, process.env[key]]))
  t.after(() => {
    for (const [key, value] of before) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  Object.assign(process.env, config)
  // Configuration is read once at module load. Isolate both supported values.
  return import('../server/hosting.js?guild-access=' + adminIds)
}

function discord(t) {
  const user = { id: userId, username: 'Nina', bot: false }
  const guild = {
    id: guildId,
    owner_id: otherId,
    roles: [
      { id: guildId, name: '@everyone', permissions: '0' },
      { id: adminRole, name: 'Beheerder', permissions: String(PermissionFlagsBits.Administrator) },
      { id: managerRole, name: 'Serverbeheer', permissions: String(PermissionFlagsBits.ManageGuild) },
      { id: chatRole, name: 'Chatbeheer', permissions: String(PermissionFlagsBits.ManageMessages) },
    ],
  }
  const member = { user: { ...user }, roles: [chatRole] }
  const fixture = { guild, member, memberStatus: 200, memberChecks: 0 }
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const req = new Request(input, init)
    if (req.url === 'https://discord.com/api/oauth2/token' && req.method === 'POST') {
      return Response.json({ access_token: 'mock-user-token', token_type: 'Bearer', scope: 'identify' })
    }
    assert.equal(req.method, 'GET')
    if (req.url === 'https://discord.com/api/v10/users/@me') {
      assert.equal(req.headers.get('authorization'), 'Bearer mock-user-token')
      return Response.json(user)
    }
    assert.equal(req.headers.get('authorization'), 'Bot mock-bot-token')
    if (req.url === guildUrl) return Response.json(guild)
    if (req.url === memberUrl) {
      fixture.memberChecks++
      return Response.json(fixture.memberStatus === 200 ? member : {}, { status: fixture.memberStatus })
    }
    throw new Error('Deze test staat geen externe verzoeken toe.')
  })
  return fixture
}

function cookie(response, name) {
  return response.headers['set-cookie']?.find((c) => c.startsWith(name + '='))?.split(';')[0]
}

async function dashboard(t, hosting) {
  const app = express()
  app.use(hosting.originGuard)
  hosting.protectDashboard(app)
  const writes = []
  app.get('/api/state', (req, res) => res.json({ admin: req.adminName }))
  app.post('/api/action', (req, res) => {
    writes.push(req.adminName)
    res.sendStatus(200)
  })
  const server = createServer(app).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { port } = server.address()
  // Node's HTTP client talks only to loopback and never follows the redirects.
  function local(path, session, method = 'GET') {
    const headers = { host: 'bot.test', 'x-forwarded-proto': 'https' }
    if (session) headers.cookie = session
    if (method === 'POST') headers.origin = 'https://bot.test'
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          headers,
          method,
          agent: false,
          signal: AbortSignal.timeout(5000),
        },
        (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            text += chunk
          })
          res.once('error', reject)
          res.once('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, text }))
        },
      )
      req.once('error', reject)
      req.end()
    })
  }
  async function login(expected) {
    const start = await local('/auth/discord')
    assert.equal(start.statusCode, 302)
    const { searchParams } = new URL(start.headers.location)
    assert.equal(searchParams.get('scope'), 'identify')
    const query = new URLSearchParams({ state: searchParams.get('state'), code: 'mock-code' })
    const callback = await local('/auth/discord/callback?' + query, cookie(start, '__Host-bengie-oauth'))
    assert.equal(callback.statusCode, 302)
    assert.equal(callback.headers.location, expected)
    const session = cookie(callback, '__Host-bengie')
    if (expected === '/') assert.ok(session?.split('=')[1])
    else assert.ok(!session?.split('=')[1])
    return session
  }
  return { login, local, writes }
}

for (const adminIds of ['manage_guild', '']) {
  test('Dynamische Discord-toegang met DISCORD_ADMIN_IDS=' + JSON.stringify(adminIds), async (t) => {
    const hosting = await loadHosting(t, adminIds)
    await t.test('Het inlogscherm herkent dynamische toegang zonder wachtwoord', async (t) => {
      discord(t)
      const { local } = await dashboard(t, hosting)
      const response = await local('/api/state')
      assert.equal(response.statusCode, 401)
      const methods = JSON.parse(response.text)
      assert.equal(methods.guildAccess, true)
      assert.equal(methods.discordEnabled, true)
      assert.equal(methods.passwordEnabled, false)
    })
    for (const role of ['Eigenaar', 'Administrator', 'ManageGuild']) {
      await t.test(role + ' krijgt toegang', async (t) => {
        const { member, guild } = discord(t)
        if (role === 'Eigenaar') guild.owner_id = userId
        else member.roles.push(role === 'Administrator' ? adminRole : managerRole)
        const { login, local } = await dashboard(t, hosting)
        const session = await login('/')
        assert.equal((await local('/api/state', session)).statusCode, 200)
      })
    }

    for (const [name, configure, expected] of [
      [
        'Een gast zonder rollen',
        (f) => {
          f.member.roles = []
        },
        'denied',
      ],
      [
        'Een lid met alleen chatbeheer',
        (f) => {
          f.member.roles = [chatRole]
        },
        'denied',
      ],
      [
        'Een verkeerde server',
        (f) => {
          f.guild.id = otherId
        },
        'denied',
      ],
      [
        'Een ander lid dan het ingelogde account',
        (f) => {
          f.member.user.id = otherId
        },
        'denied',
      ],
      [
        'Een bot met beheerrechten',
        (f) => {
          f.member.user.bot = true
        },
        'denied',
      ],
      [
        'Een afwezig lid',
        (f) => {
          f.memberStatus = 404
        },
        'denied',
      ],
      [
        'Een storing bij Discord',
        (f) => {
          f.memberStatus = 503
        },
        'failed',
      ],
    ]) {
      await t.test(name + ' krijgt geen sessie', async (t) => {
        const fixture = discord(t)
        fixture.member.roles = [adminRole]
        configure(fixture)
        const { login, local } = await dashboard(t, hosting)
        await login('/?login=' + expected)
        assert.equal((await local('/api/state')).statusCode, 401)
      })
    }

    await t.test(
      'Een wijziging controleert opnieuw de rol en beëindigt een ingetrokken sessie',
      async (t) => {
        const fixture = discord(t)
        fixture.member.roles = [managerRole]
        const { login, local, writes } = await dashboard(t, hosting)
        const session = await login('/')
        assert.equal((await local('/api/action', session, 'POST')).statusCode, 200)
        assert.deepEqual(writes, ['Nina'])
        const checks = fixture.memberChecks
        fixture.member.roles = [chatRole]
        assert.equal((await local('/api/action', session, 'POST')).statusCode, 401)
        assert.ok(fixture.memberChecks > checks)
        assert.deepEqual(writes, ['Nina'])
        fixture.member.roles = [managerRole]
        assert.equal((await local('/api/state', session)).statusCode, 401)
      },
    )
  })
}
