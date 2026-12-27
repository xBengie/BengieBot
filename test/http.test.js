import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

import { startServer } from '../scripts/fixture.js'

test('HTTP-server in testmodus', { timeout: 90_000 }, async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'bengiebot-http-'))
  let server
  t.after(async () => {
    await server?.stop()
    await rm(dataDir, { recursive: true, force: true, maxRetries: 3 })
  })
  server = await startServer(dataDir)
  const { base, initial, post, get, act } = server
  const { state, catalog } = initial
  await t.test('start met voorbeeldgegevens en weigert vreemde origins en oude schermen', async () => {
    assert.equal(initial.test, true)
    assert.equal(initial.online, false)
    assert.ok(catalog.members.length && catalog.roles.length && catalog.channels.length)
    assert.ok(state.tickets.length && state.giveaways.length && state.suggestions.length)
    assert.ok(Object.keys(state.daily).length >= 7)
    const refused = await fetch(base + '/api/state', { headers: { origin: 'https://example.org' } })
    assert.equal(refused.status, 403)
    await post('reset', {}, 409, 'ongeldige-instantie')
    await post('config', { key: 'purge', config: { enabled: true, max: 101 } }, 400)
    assert.equal((await get()).state.config.purge.max, state.config.purge.max)
  })

  await t.test('het dashboard gebruikt de versie en links van /bengiebot', async () => {
    const { about } = await import('../server/about.js')
    assert.deepEqual(initial.about, about)
    assert.equal(initial.about.version, initial.release.version)
    assert.equal(initial.about.discord, 'https://discord.gg/MS8xuxSxM9')
    assert.deepEqual((await get()).about, initial.about)
  })

  const image = await sharp({ create: { width: 120, height: 48, channels: 3, background: '#ff7949' } })
    .png()
    .toBuffer()
  function form(bytes) {
    const form = new FormData()
    form.set('file', new Blob([bytes], { type: 'image/png' }), 'profiel.png')
    return form
  }
  await t.test(
    'de openbare status is minimaal en de update-API controleert versie, bron en upload',
    async () => {
      const health = await (await fetch(base + '/api/health')).json()
      assert.deepEqual(health, {
        app: 'BengieBot',
        ok: true,
        test: true,
        connected: false,
        version: initial.release.version,
      })
      assert.equal(state.config.updates.notifyOwner, false)
      const key = 'updates'
      await post('config', { key, config: { feedUrl: 'https://example.org/file', notifyOwner: true } }, 400)
      await post('config', { key, config: { feedUrl: '', notifyOwner: true } })
      const result = await act('updates.check')
      assert.match(result.result.message, /Stel eerst/)
      await post('update', form('ongeldige zip'), 400)
      await post('config', { key, config: state.config.updates })
    },
  )
  const { url } = await post('upload', form(image))
  const profile = { name: 'BengieTest', banner: url, avatar: url, description: 'Mijn testbot' }
  await t.test(
    'upload wordt gecontroleerd en omgezet naar WebP, waarna het profiel wordt getest',
    async () => {
      await post('upload', form('geen afbeelding'), 400)
      assert.match(url, /^\/uploads\/[a-f0-9-]{36}\.webp$/)
      const res = await fetch(base + url)
      assert.equal(res.status, 200)
      assert.match(res.headers.get('content-type'), /image\/webp/)
      const metadata = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
      assert.equal(metadata.format, 'webp')
      const saved = await post('config', { key: 'profile', config: profile })
      assert.deepEqual(saved.state.config.profile, profile)
      const { description, ...oldFields } = profile
      const olderClient = await post('config', { key: 'profile', config: oldFields })
      assert.equal(olderClient.state.config.profile.description, description)
      await act('profile.sync')
    },
  )

  await t.test('welkom, autorol, chatlevel en uitnodiging bepalen samen de giveaway', async () => {
    const userId = catalog.members.at(-1).id
    const newcomer = catalog.members.at(-2).id
    const {
      result: { id },
    } = await act('giveaways.start', { prize: 'Testprijs', minLevel: 1, minInvites: 1 })
    const enter = async () => (await act('test.participate', { id, userId })).result
    assert.equal((await enter()).ok, false)
    const joined = await act('test.join', { userId: newcomer, inviterId: userId })
    assert.deepEqual(joined.result.roles, state.config.autorole.roleIds)
    assert.ok(joined.result.embed.title)
    assert.equal(joined.state.members[userId].invites, 1)
    assert.equal(joined.catalog.count, catalog.count + 1)
    assert.equal((await enter()).ok, false)
    const levelled = await act('test.message', { userId, count: 10 })
    assert.ok(levelled.result.level >= 1)
    assert.equal((await enter()).ok, true)
    assert.equal((await enter()).ok, false)
    const done = await act('giveaways.end', { id })
    assert.deepEqual(done.state.giveaways.find((g) => g.id === id).result, [userId])
    const left = await act('test.leave', { userId: newcomer })
    assert.equal(left.state.members[userId].invites, 0)
    assert.equal(left.catalog.count, catalog.count)
  })

  await t.test('testticket met transcript, keuzerollen, moderatie en privéberichten', async () => {
    const userId = catalog.members.at(-1).id
    const category = state.config.tickets.categories[0]
    const ticket = await act('test.ticket', {
      userId,
      categoryId: category.id,
      answers: category.questions.map(() => 'Vraag over de server'),
    })
    const closed = await act('ticket.close', { id: ticket.state.tickets[0].id })
    assert.match(closed.result.transcript, /Vraag over de server/)
    assert.equal(closed.state.tickets[0].dmSent, true)
    await act('panel.publish', { key: 'roles' })
    const chosen = await act('test.role', { userId, roleId: state.config.roles.options[0].roleId })
    assert.equal(chosen.result.added, true)
    const warning = await act('moderate', { userId, type: 'warn', reason: 'Controle' })
    assert.equal(warning.state.cases[0].userId, userId)
    const dm = await act('dm', { userId, text: 'Geen privé-inhoud in de log' })
    assert.doesNotMatch(JSON.stringify(dm.state), /Geen privé-inhoud in de log/)
  })

  await server.stop()
  server = await startServer(dataDir)
  await t.test(
    'herstart leest opgeslagen gegevens, reset herstelt het voorbeeld en wisselt de instantie',
    async () => {
      const preserved = server.initial
      assert.notEqual(preserved.instance, initial.instance)
      assert.deepEqual(preserved.state.config.profile, profile)
      assert.equal(preserved.state.cases[0].reason, 'Controle')
      assert.equal(preserved.state.tickets[0].status, 'closed')
      await server.act('profile.sync')
      await server.post('reset', {}, 409, initial.instance)
      const reset = await server.post('reset')
      assert.notEqual(reset.instance, preserved.instance)
      assert.deepEqual(reset.state.config.profile, state.config.profile)
      assert.deepEqual(reset.state.cases, state.cases)
      assert.equal(reset.state.tickets.length, state.tickets.length)
      await server.post('config', { key: 'profile', config: profile }, 409)
      assert.deepEqual((await server.get()).state.config.profile, state.config.profile)
    },
  )
})
