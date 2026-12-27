import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ChannelType, PermissionsBitField, PermissionFlagsBits as P } from 'discord.js'
import { defaults as community } from '../server/community.js'
import { defaults as panels } from '../server/panels.js'
import { defaults as moderation } from '../server/moderation.js'
import { planSetup, setupModule } from '../server/module-setup.js'

function fixture(test = true) {
  const config = structuredClone({ ...community, ...panels, ...moderation })
  const state = { config, panels: {} }
  const saved = []
  const calls = []
  const me = {
    id: '601',
    permissions: new PermissionsBitField([P.ManageChannels, P.ViewChannel, P.ManageRoles]),
  }
  const ctx = {
    test,
    state,
    catalog: () => ({ channels: [{ id: '1000000', name: 'welkom', type: 'text' }] }),
    save: () => saved.push(structuredClone(state)),
    log() {},
    send: () => assert.fail('Geen berichten publiceren'),
    guild: test
      ? null
      : {
          id: '600',
          members: { me },
          channels: {
            async fetch() {
              return new Map()
            },
            async create(options) {
              calls.push(options)
              return { id: String(100 + calls.length) }
            },
          },
        },
  }
  return { ctx, state, config, saved, calls }
}

test('Het plan verandert niets en bestaande namen leiden niet tot automatische koppelingen', async () => {
  const { ctx, state, config } = fixture()
  const initial = structuredClone(state)
  assert.deepEqual(planSetup(ctx, 'welcome'), [{ name: 'welkom', kind: 'text', count: 1 }])
  assert.deepEqual(planSetup(ctx, 'embeds'), [])
  assert.deepEqual(planSetup(ctx, 'dm'), [])
  assert.deepEqual(state, initial)
  config.welcome.enabled = false
  assert.deepEqual(planSetup(ctx, 'welcome'), [])
  await assert.rejects(setupModule(ctx, { module: 'welcome' }), /Schakel de module/)
  assert.equal(state.testChannels, undefined)
  config.welcome.enabled = true
  await setupModule(ctx, { module: 'welcome' })
  const [channel] = state.testChannels
  assert.notEqual(channel.id, '1000000')
  assert.equal(config.welcome.channelId, channel.id)
  assert.equal(config.welcome.enabled, true)
  assert.equal(state.managedChannels[channel.id].visibility, 'private')
  await setupModule(ctx, { module: 'welcome', visibility: 'public' })
  assert.equal(state.testChannels.length, 1)
  assert.equal(state.managedChannels[channel.id].visibility, 'private')
})

test('Bij een verloren Discord-antwoord doet de volgende poging eerst een actuele naamcontrole', async () => {
  const { ctx, config, saved } = fixture(false)
  const existing = new Map()
  let attempts = 0
  ctx.guild.channels.fetch = async () => new Map(existing)
  ctx.guild.channels.create = async () => {
    attempts++
    existing.set('444', { name: '👋・WEL-KOM', type: ChannelType.GuildText, id: '444' })
    throw new Error('Antwoord ontbreekt')
  }
  const input = { module: 'welcome' }
  await assert.rejects(setupModule(ctx, input), /Antwoord ontbreekt/)
  await assert.rejects(setupModule(ctx, input), /kies het bestaande kanaal/)
  assert.equal(attempts, 1)
  assert.equal(config.welcome.channelId, '')
  assert.equal(saved.length, 0)
})

test('De simulator houdt logkanalen privé en maakt suggestie-uitkomsten desgewenst openbaar', async () => {
  const { ctx, state, config } = fixture()
  for (const module of ['invites', 'moderation', 'suggestions', 'levels', 'roles', 'giveaways']) {
    await setupModule(ctx, { module, visibility: 'public' })
    assert.deepEqual(planSetup(ctx, module), [])
  }
  assert.equal(new Set(state.testChannels.map((c) => c.id)).size, 7)
  assert.ok(state.testChannels.every((c) => c.type === 'text'))
  for (const id of [config.invites.channelId, config.moderation.logChannelId]) {
    assert.equal(state.managedChannels[id].kind, 'log')
    assert.equal(state.managedChannels[id].visibility, 'private')
  }
  assert.equal(state.managedChannels[config.suggestions.logChannelId].visibility, 'public')
  assert.equal(state.managedChannels[config.suggestions.channelId].visibility, 'public')
})

test('Eén nieuw kanaal voor ontbrekende embeds, zonder bestaande publicaties te verplaatsen', async () => {
  const { ctx, state, config } = fixture()
  config.embeds.items = ['a', 'b', 'c', 'd'].map((id) => ({ id, channelId: id === 'c' ? '404' : '' }))
  state.panels = {
    'embeds:d': { channelId: '401' },
    roles: { channelId: '402' },
    tickets: { channelId: '403' },
  }
  const previous = structuredClone(state.panels)
  assert.deepEqual(planSetup(ctx, 'embeds'), [{ name: 'info', kind: 'text', count: 2 }])
  assert.deepEqual(planSetup(ctx, 'roles'), [])
  assert.ok(!planSetup(ctx, 'tickets').some((c) => c.kind === 'text'))
  await setupModule(ctx, { module: 'embeds' })
  const [info] = state.testChannels
  assert.equal(state.testChannels.length, 1)
  assert.deepEqual(
    config.embeds.items.map((item) => item.channelId),
    [info.id, info.id, '404', ''],
  )
  assert.deepEqual(state.panels, previous)
  assert.deepEqual(planSetup(ctx, 'embeds'), [])
})

test('Tickets behouden ingestelde categorieën, ook bij een fout en een herhaalde aanvraag', async () => {
  const { ctx, config, saved, calls } = fixture(false)
  const tickets = config.tickets
  tickets.categories.push({ id: 'nieuw', parentId: '' }, { id: 'bestaand', parentId: '999' })
  const input = { module: 'tickets', visibility: 'public' }
  const create = ctx.guild.channels.create
  ctx.guild.channels.create = async (options) => {
    if (calls.length === 1) throw new Error('Onderbroken')
    return create(options)
  }
  await assert.rejects(setupModule(ctx, input), /Onderbroken/)
  assert.equal(saved.length, 1)
  assert.equal(saved[0].config.tickets.channelId, '101')
  assert.equal(saved[0].managedChannels['101'].visibility, 'public')
  assert.deepEqual(planSetup(ctx, 'tickets'), [
    { name: 'transcripten', kind: 'log', count: 1 },
    { name: 'Support', kind: 'category', count: 2 },
  ])
  ctx.guild.channels.create = create
  await setupModule(ctx, input)
  await setupModule(ctx, input)
  assert.equal(calls.length, 3)
  assert.equal(saved.length, 3)
  assert.equal(saved[1].config.tickets.transcriptChannelId, '102')
  assert.equal(saved[1].managedChannels['102'].visibility, 'private')
  assert.equal(saved[2].managedChannels['103'].visibility, 'private')
  assert.deepEqual(
    tickets.categories.map((c) => c.parentId),
    ['103', '103', '999'],
  )
  assert.equal(calls[0].type, ChannelType.GuildText)
  assert.equal(calls[2].type, ChannelType.GuildCategory)
  for (const [index, call] of calls.entries()) {
    const [everyone, bot] = call.permissionOverwrites
    assert.equal(everyone.id, '600')
    assert.deepEqual(everyone.deny, index === 0 ? [] : [P.ViewChannel])
    assert.deepEqual(everyone.allow, index === 0 ? [P.ViewChannel] : [])
    assert.equal(bot.id, '601')
    assert.ok(bot.allow.includes(P.ViewChannel))
  }
})

test('Ongeldige acties, dubbele klikken en ontbrekende rechten leiden niet tot extra Discord-kanalen', async () => {
  const { ctx, calls } = fixture(false)
  const input = { module: 'levels' }
  await assert.rejects(setupModule(ctx, { module: '__proto__' }))
  await assert.rejects(setupModule(ctx, { ...input, visibility: 'iedereen' }))
  await assert.rejects(setupModule(ctx, { ...input, name: 'anders' }))
  const { permissions } = ctx.guild.members.me
  permissions.remove(P.ManageChannels)
  await assert.rejects(setupModule(ctx, input), /Kanalen beheren/)
  assert.equal(calls.length, 0)
  permissions.add(P.ManageChannels)
  permissions.remove(P.ManageRoles)
  await assert.rejects(setupModule(ctx, input), /Rollen beheren/)
  assert.equal(calls.length, 0)
  permissions.add(P.ManageRoles)
  const first = setupModule(ctx, input)
  await assert.rejects(setupModule(ctx, input), /bezig/)
  await first
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].permissionOverwrites[0].deny, [P.ViewChannel])
})
