import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ChannelType, Collection, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js'
import { changeVisibility, channelAccess, rememberChannel } from '../server/channel-access.js'

function fixture(kind = 'voice') {
  const changes = []
  const rules = new Collection()
  const guild = { id: '111', members: { me: { id: '222' } } }
  const ctx = { state: { config: {}, tickets: [] }, guild, save() {}, log() {} }
  const channel = {
    id: '333',
    type: kind === 'text' ? ChannelType.GuildText : ChannelType.GuildVoice,
    guildId: guild.id,
    permissionsFor: () => new PermissionsBitField([P.ViewChannel, P.ManageChannels, P.ManageRoles]),
    permissionOverwrites: {
      cache: rules,
      async edit(id, changeset) {
        changes.push([id, changeset])
      },
    },
  }
  guild.channels = { fetch: async (id) => (id === channel.id ? channel : null) }
  const entries = channelAccess(ctx, 'private', kind)
  for (const entry of entries) {
    rules.set(entry.id, {
      id: entry.id,
      allow: new PermissionsBitField(entry.allow ?? []),
      deny: new PermissionsBitField(entry.deny ?? []),
    })
  }
  rememberChannel(ctx, { id: channel.id, module: 'stats', kind, visibility: 'private' })
  return { ctx, changes, channel, rules }
}
test('een privételler houdt de bot bereikbaar en blijft vergrendeld na publicatie', async () => {
  const { ctx, changes, rules } = fixture('counter')
  assert.equal(rules.get('222').allow.has([P.ViewChannel, P.Connect]), true)
  assert.equal(rules.get('111').deny.has([P.ViewChannel, P.Connect]), true)
  await changeVisibility(ctx, { id: '333', visibility: 'public' })
  assert.deepEqual(changes, [['111', { ViewChannel: true }]])
  assert.equal(ctx.state.managedChannels['333'].visibility, 'public')
  await changeVisibility(ctx, { id: '333', visibility: 'private' })
  assert.deepEqual(changes[1], ['111', { ViewChannel: false }])
})
test('zelfs bij rechtstreeks verzoek kan een log of categorie nooit openbaar worden', async () => {
  for (const kind of ['log', 'category']) {
    const { ctx, changes } = fixture(kind)
    assert.ok(channelAccess(ctx, 'public', kind)[0].deny.includes(P.ViewChannel))
    await assert.rejects(changeVisibility(ctx, { id: '333', visibility: 'public' }))
    assert.equal(changes.length, 0)
  }
})
test('ongekende kanalen, kanalen met vertrouwelijke gegevens en aangepaste toegang blijven ongemoeid', async () => {
  const { ctx, changes, rules, channel } = fixture('text')
  const show = () => changeVisibility(ctx, { id: '333', visibility: 'public' })
  await assert.rejects(changeVisibility(ctx, { id: '444', visibility: 'private' }))
  ctx.state.config.tickets = { transcriptChannelId: '333' }
  await assert.rejects(show())
  ctx.state.config.tickets = {}
  ctx.state.tickets.push({ channelId: '333' })
  await assert.rejects(show())
  ctx.state.tickets = []
  rules.set('444', { id: '444', allow: new PermissionsBitField(P.ViewChannel) })
  await assert.rejects(changeVisibility(ctx, { id: '333', visibility: 'private' }))
  channel.guildId = '555'
  await assert.rejects(show())
  assert.deepEqual(changes, [])
})
test('de simulator kan alleen zelf aangemaakte spraak- en tekstkanalen publiceren', async () => {
  const { ctx, changes } = fixture()
  ctx.test = true
  ctx.state.testChannels = [{ id: '333', type: 'voice' }]
  await changeVisibility(ctx, { id: '333', visibility: 'public' })
  assert.equal(ctx.state.managedChannels['333'].visibility, 'public')
  assert.deepEqual(changes, [])
})
