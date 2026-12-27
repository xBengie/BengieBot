import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as flush } from 'node:timers/promises'
import {
  ChannelType,
  Collection,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionsBitField,
} from 'discord.js'
import sharp from 'sharp'
import * as moderation from '../server/moderation.js'
import { createEngine } from '../server/engine.js'
import { createRuntime } from '../server/runtime.js'

function context(test = false) {
  const state = structuredClone({ ...moderation.initial, config: moderation.defaults })
  state.config.profile = { name: 'BengieBot', avatar: '', banner: '' }
  const activity = [],
    records = [],
    sent = []
  return {
    test,
    state,
    activity,
    records,
    sent,
    save() {},
    log: (...args) => activity.push(args),
    record: (key) => records.push(key),
    send: async (...args) => sent.push(args),
    catalog: () => ({
      members: [{ id: '101', name: 'Nina' }],
      channels: [{ id: '202', type: 'text', name: 'algemeen' }],
    }),
  }
}

// Inject a fake gateway and guild. These tests never create a Discord connection.
function gateway() {
  const calls = []
  const member = {
    id: '101',
    displayName: 'Nina',
    user: { bot: false },
    displayAvatarURL: () => 'avatar.png',
    roles: { highest: {} },
    manageable: true,
    moderatable: true,
    kickable: true,
    bannable: true,
  }
  for (const verb of ['send', 'kick', 'ban', 'timeout'])
    member[verb] = async (...args) => calls.push([verb, ...args])
  const channel = { id: '202', name: 'algemeen', type: ChannelType.GuildText }
  const guild = {
    id: '999',
    ownerId: '123',
    name: 'Bengie',
    available: true,
    memberCount: 2,
    iconURL: () => null,
    channels: { cache: new Map([[channel.id, channel]]) },
    members: {
      me: { id: '102' },
      cache: new Map([
        [member.id, member],
        ['102', { user: { bot: true } }],
      ]),
      fetch: async ({ user, force }) => {
        assert.equal(user, member.id)
        assert.equal(force, true)
        return member
      },
    },
    roles: {
      cache: new Map([
        ['999', { id: '999' }],
        ['302', { id: '302', managed: true }],
        ['301', { id: '301', name: 'Lid', hexColor: '#09f104', editable: true }],
      ]),
    },
    commands: {
      fetch: async () => new Collection(),
      set: async (list) => calls.push(['commands', list.map((c) => c.toJSON().name)]),
    },
  }
  member.guild = guild
  const client = Object.assign(new EventEmitter(), {
    token: 'mock-token',
    application: {
      description: 'Mijn Discord-app',
      async fetch() {
        return this
      },
      async edit(body) {
        calls.push(['description', body])
        this.description = body.description
        return this
      },
    },
    guilds: { cache: new Map([[guild.id, guild]]) },
    user: { id: '102', username: 'BengieBot', edit: async (changes) => calls.push(['profile', changes]) },
    isReady: () => true,
    login: async () => client.emit(Events.ClientReady, client),
    destroy: async () => calls.push(['destroy']),
  })
  return { client, guild, channel, member, calls }
}

function slash(commandName, data = {}) {
  return {
    commandName,
    member: {
      id: '100',
      user: { username: 'Beheer' },
      permissions: new PermissionsBitField(),
      roles: { cache: new Map(), highest: { comparePositionTo: () => 1 } },
    },
    isChatInputCommand: () => true,
    inCachedGuild: () => true,
    options: {
      getUser: () => ({ id: '101' }),
      getString: (key) => data[key],
      getInteger: (key) => data[key],
      getChannel: () => ({ id: '202' }),
    },
    deferReply: async (opts) => assert.equal(opts.flags, MessageFlags.Ephemeral),
    editReply: async (msg) => assert.ok(msg.content),
  }
}

test('testmodus voert alle acties lokaal uit en bewaart geen DM-inhoud', async () => {
  const ctx = context(true)
  const runtime = createRuntime(ctx, [moderation], () => assert.fail('Geen netwerk in testmodus'))
  await assert.rejects(runtime.start('token', '999'), /testmodus/)
  await runtime.profile()
  await moderation.action(ctx, 'dm', { userId: '101', text: 'Privé-inhoud' })
  for (const type of ['warn', 'timeout', 'kick', 'ban']) {
    const result = await moderation.action(ctx, 'moderate', {
      type,
      userId: '101',
      reason: 'Controle',
      minutes: 5,
    })
    assert.equal(result.case.type, type)
    assert.equal(result.case.minutes, type === 'timeout' ? 5 : 0)
    assert.match(result.message, /Simulatie/)
  }
  await moderation.action(ctx, 'purge', { channelId: '202', amount: 10 })
  assert.deepEqual(
    ctx.state.cases.map((c) => c.type),
    ['purge', 'ban', 'kick', 'timeout', 'warn'],
  )
  assert.deepEqual(ctx.sent, [])
  assert.doesNotMatch(JSON.stringify(ctx), /Privé-inhoud/)
})

test('ongeldige invoer, uitgeschakelde modules en een ontbrekende verbinding blokkeren acties', async () => {
  const ctx = context(true)
  for (const [key, schema] of Object.entries(moderation.schemas)) {
    assert.deepEqual(schema.parse(moderation.defaults[key]), moderation.defaults[key])
  }
  for (const minutes of [0, -1, 0.1, 40321, '5', undefined]) {
    await assert.rejects(
      moderation.action(ctx, 'moderate', { type: 'timeout', userId: '101', reason: 'Spam', minutes }),
    )
  }
  ctx.state.config.purge.max = 5
  await assert.rejects(moderation.action(ctx, 'purge', { channelId: '202', amount: 6 }), /maximaal 5/)
  await assert.rejects(moderation.action(ctx, 'purge', { channelId: '999', amount: 5 }), /tekstkanaal/)
  await assert.rejects(moderation.action(ctx, 'dm', { userId: '101', text: ' ' }))
  await assert.rejects(moderation.action(ctx, 'dm', { userId: '999', text: 'Hallo' }), /serverlid/)
  ctx.state.config.dm.enabled = false
  await assert.rejects(moderation.action(ctx, 'dm', { userId: '101', text: 'Hallo' }), /staat uit/)
  assert.equal(await moderation.action(ctx, 'ander', {}), undefined)
  await assert.rejects(moderation.action(context(), 'purge', { channelId: '202', amount: 1 }), /Verbind/)
  assert.deepEqual(ctx.state.cases, [])
})

test('gateway beperkt events tot de gekozen server, negeert botberichten en verwerkt screening', async () => {
  const ctx = context()
  const { client, guild, member, calls } = gateway()
  const events = []
  const handlers = {}
  for (const name of ['ready', 'message', 'screened', 'join', 'leave', 'inviteCreate']) {
    handlers[name] = async (c) => {
      assert.equal(c.guild, guild)
      events.push(name)
    }
  }
  const runtime = createRuntime(ctx, [handlers, moderation], (options) => {
    assert.ok(options.intents.includes(GatewayIntentBits.GuildInvites))
    assert.ok(options.intents.includes(GatewayIntentBits.MessageContent))
    return client
  })
  await runtime.start(client.token, guild.id)
  assert.deepEqual(runtime.status(), { online: true, error: '' })
  assert.deepEqual(calls, [['commands', ['warn', 'timeout', 'kick', 'ban', 'dm', 'purge']]])
  const catalog = ctx.catalog()
  assert.equal(catalog.bots, 1)
  assert.equal(catalog.count, 2)
  assert.deepEqual(
    catalog.roles.map((r) => r.id),
    ['301'],
  )
  assert.deepEqual(
    catalog.members.map((m) => m.id),
    ['101'],
  )
  assert.equal(catalog.channels[0].type, 'text')
  client.emit(Events.GuildMemberAdd, { guild: { id: 'ander' } })
  client.emit(Events.GuildMemberAdd, member)
  client.emit(Events.GuildMemberUpdate, { pending: true }, member)
  client.emit(Events.GuildMemberUpdate, { pending: false }, member)
  client.emit(Events.MessageCreate, { guildId: guild.id, author: { bot: true } })
  client.emit(Events.MessageCreate, { guildId: 'ander', author: member.user })
  client.emit(Events.MessageCreate, { guildId: guild.id, author: member.user })
  client.emit(Events.InviteCreate, { guild })
  client.emit(Events.GuildMemberRemove, member)
  await flush()
  assert.deepEqual(events, ['ready', 'join', 'screened', 'message', 'inviteCreate', 'leave'])
  assert.deepEqual(ctx.records, ['joins', 'messages', 'leaves'])
  await runtime.stop()
  client.emit(Events.GuildMemberAdd, member)
  await flush()
  assert.equal(ctx.records.length, 3)
  assert.equal(runtime.status().online, false)
  assert.equal(ctx.catalog().count, 0)
  assert.equal(calls.at(-1)[0], 'destroy')
})

test('mislukte login en interactiefouten geven nooit het token terug', async () => {
  const ctx = context()
  const { client, guild } = gateway()
  const fail = async () => {
    throw new Error('Controleer ' + client.token)
  }
  const runtime = createRuntime(ctx, [{ interaction: fail }], () => client)
  client.login = fail
  await assert.rejects(runtime.start(client.token, guild.id), /actie is mislukt/)
  assert.doesNotMatch(runtime.status().error, /mock-token/)
  assert.equal(ctx.client, null)
  const second = gateway()
  const connected = createRuntime(ctx, [{ interaction: fail }], () => second.client)
  await connected.start(second.client.token, guild.id)
  const replies = []
  second.client.emit(Events.InteractionCreate, {
    guildId: guild.id,
    user: {},
    isRepliable: () => true,
    reply: async (body) => replies.push(body),
  })
  await flush()
  assert.equal(replies[0].flags, MessageFlags.Ephemeral)
  assert.doesNotMatch(JSON.stringify([ctx.activity, replies]), /mock-token/)
  await connected.stop()
})

test('een onbekende server en ontbrekende intents stoppen de sessie zonder commando’s te publiceren', async () => {
  for (const cause of ['guild', 'intents']) {
    const ctx = context()
    const { client, guild, calls } = gateway()
    if (cause === 'intents') client.login = async () => client.emit(Events.ShardDisconnect, { code: 4014 })
    const runtime = createRuntime(ctx, [moderation], () => client)
    await assert.rejects(
      runtime.start(client.token, cause === 'guild' ? '404' : guild.id),
      cause === 'guild' ? /Server niet gevonden/ : /Server Members Intent/,
    )
    assert.equal(ctx.guild, null)
    assert.equal(runtime.status().online, false)
    assert.deepEqual(calls, [['destroy']])
  }
})

test('opnieuw verbinden werkt alleen gewijzigde slashcommando’s bij', async () => {
  const { client, guild, calls } = gateway()
  guild.commands.fetch = async () =>
    new Collection([
      ['10', { type: 1, name: 'ander-commando' }],
      ...moderation.commands.map((c) => [
        c.name,
        { name: c.name, type: 1, equals: () => c.name !== 'purge' },
      ]),
    ])
  guild.commands.create = async (command) => calls.push(['create', command.name])
  const runtime = createRuntime(context(), [moderation], () => client)
  await runtime.start(client.token, guild.id)
  assert.deepEqual(calls, [['create', 'purge']])
  await runtime.stop()
})

test('profiel converteert lokale beelden, synchroniseert wijzigingen eenmaal en spaart bestaande beelden', async () => {
  const ctx = context()
  const { client, guild, calls } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  await runtime.start(client.token, guild.id)
  const image = await sharp({ create: { width: 10, height: 8, channels: 3, background: '#126dae' } })
    .webp()
    .toBuffer()
  ctx.file = () => image
  await runtime.profile()
  assert.deepEqual(calls, [])
  Object.assign(ctx.state.config.profile, {
    avatar: '/uploads/portrait.webp',
    banner: '/uploads/banner.webp',
  })
  await runtime.profile()
  await runtime.profile()
  assert.equal(calls.length, 1)
  for (const [key, width, height] of [
    ['avatar', 512, 512],
    ['banner', 1200, 480],
  ]) {
    const uri = calls[0][1][key]
    assert.match(uri, /^data:image\/png;base64,/)
    const metadata = await sharp(Buffer.from(uri.split(',')[1], 'base64')).metadata()
    assert.equal(metadata.width, width)
    assert.equal(metadata.height, height)
  }
  ctx.state.config.profile.avatar = ''
  await runtime.profile()
  assert.deepEqual(calls[1], ['profile', { avatar: null }])
  await runtime.stop()
})

test('de simulator bewaart de beschrijving, accepteert 400 tekens en ondersteunt expliciet wissen', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-description-'))
  const engine = createEngine(dir.path)
  const bio = 'a'.repeat(400)
  const profile = engine.ctx.state.config.profile
  await engine.update('profile', { ...profile, description: bio })
  await assert.rejects(engine.update('profile', { ...profile, description: bio + 'x' }))
  const legacy = { name: 'Nieuwe naam', avatar: '', banner: '' }
  await engine.update('profile', legacy)
  await engine.act('profile.sync', { description: bio })
  assert.equal(createEngine(dir.path).view().state.config.profile.description, bio)
  assert.equal(engine.view().discordDescription, null)
  await assert.rejects(engine.act('profile.fetch'), /Verbind/)
  await engine.update('profile', { ...legacy, description: '' })
  assert.equal(createEngine(dir.path).view().state.config.profile.description, '')
  await engine.stop()
})

test('het profiel haalt de appbeschrijving op en publiceert alleen expliciete wijzigingen', async () => {
  const ctx = context()
  const { client, guild, calls } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  const profile = ctx.state.config.profile
  const publish = () =>
    runtime.profile({ description: profile.description, previousDescription: runtime.description })
  await runtime.start(client.token, guild.id)
  assert.equal(profile.description, 'Mijn Discord-app')
  await publish()
  profile.description = 'Welkom!\nHulp nodig?'
  await runtime.profile()
  assert.deepEqual(calls, [])
  await publish()
  await publish()
  assert.deepEqual(calls, [['description', { description: 'Welkom!\nHulp nodig?' }]])
  profile.description = ''
  await assert.rejects(runtime.profile({ description: '', previousDescription: 'Verouderd' }), /gewijzigd/)
  await publish()
  assert.deepEqual(calls[1], ['description', { description: '' }])
  assert.equal(runtime.description, '')
  assert.equal(ctx.state.profileSync.description, '')
  await runtime.stop()
})

test('alleen de beschrijving publiceren laat naam en beide afbeeldingen ongemoeid', async () => {
  const ctx = context()
  const { client, guild, calls } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  await runtime.start(client.token, guild.id)
  Object.assign(ctx.state.config.profile, {
    name: 'Een ontwerp',
    avatar: '/bengie.png',
    banner: '/banner.png',
    description: 'Nieuwe tekst',
  })
  await runtime.profile({
    description: 'Nieuwe tekst',
    previousDescription: runtime.description,
    descriptionOnly: true,
  })
  assert.deepEqual(calls, [['description', { description: 'Nieuwe tekst' }]])
  assert.equal(ctx.state.profileSync.avatar, undefined)
  await runtime.stop()
})
test('opnieuw verbinden volgt Discord, behoudt een lokaal ontwerp en onderscheidt botaccounts', async () => {
  const ctx = context()
  const { client, guild } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  const profile = ctx.state.config.profile
  await runtime.start(client.token, guild.id)
  await runtime.stop()
  client.application.description = 'Nieuw op Discord'
  await runtime.start(client.token, guild.id)
  assert.equal(profile.description, 'Nieuw op Discord')
  profile.description = 'Lokaal ontwerp'
  await runtime.stop()
  client.application.description = 'Extern gewijzigd'
  await runtime.start(client.token, guild.id)
  assert.equal(profile.description, 'Lokaal ontwerp')
  assert.equal(runtime.description, 'Extern gewijzigd')
  await runtime.stop()
  client.user.id = '123'
  client.application.description = 'Andere bot'
  const fetch = client.application.fetch
  client.application.fetch = async () => ({})
  await runtime.start(client.token, guild.id)
  assert.equal(runtime.description, null)
  profile.name = 'Andere naam'
  await runtime.profile()
  assert.equal(ctx.state.profileSync.description, undefined)
  client.application.fetch = fetch
  await runtime.fetchDescription()
  assert.equal(profile.description, 'Andere bot')
  await runtime.stop()
})

test('een mislukte of verouderde opvraag overschrijft geen Discord-tekst en lekt geen token', async () => {
  const ctx = context()
  const { client, guild, calls } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  const profile = ctx.state.config.profile
  const fetch = client.application.fetch
  client.application.fetch = async () => {
    throw new Error(client.token)
  }
  await runtime.start(client.token, guild.id)
  assert.equal(runtime.status().online, true)
  assert.equal(runtime.description, null)
  assert.doesNotMatch(JSON.stringify(ctx.activity), /mock-token/)
  await runtime.profile()
  await assert.rejects(runtime.profile({ description: '', previousDescription: null }), /eerst op/)
  client.application.fetch = fetch
  await runtime.fetchDescription()
  assert.equal(profile.description, 'Mijn Discord-app')
  profile.description = 'Ontwerp'
  client.application.description = 'Van een andere beheerder'
  await assert.rejects(
    runtime.profile({ description: profile.description, previousDescription: runtime.description }),
    /Vergelijk/,
  )
  assert.equal(runtime.description, 'Van een andere beheerder')
  assert.equal(profile.description, 'Ontwerp')
  assert.deepEqual(calls, [])
  await runtime.stop()
})

test('mislukte publicatie behoudt het ontwerp en herhaalt geen geslaagde profielwijzigingen', async () => {
  const ctx = context()
  const { client, guild, calls } = gateway()
  const runtime = createRuntime(ctx, [], () => client)
  await runtime.start(client.token, guild.id)
  const edit = client.application.edit
  client.application.edit = async () => {
    throw new Error(client.token)
  }
  ctx.state.profileSync.banner = '/uploads/vorige.webp'
  ctx.state.config.profile.description = 'Een nieuwe tekst'
  const payload = { description: 'Een nieuwe tekst', previousDescription: runtime.description }
  await assert.rejects(runtime.profile(payload), (err) => {
    assert.match(err.message, /overige profielwijzigingen zijn toegepast/)
    assert.doesNotMatch(err.message, /mock-token/)
    return true
  })
  assert.equal(ctx.state.profileSync.description, 'Mijn Discord-app')
  assert.equal(ctx.state.config.profile.description, 'Een nieuwe tekst')
  client.application.edit = edit
  await runtime.profile(payload)
  assert.deepEqual(calls, [
    ['profile', { banner: null }],
    ['description', { description: 'Een nieuwe tekst' }],
  ])
  await runtime.stop()
})

test('privéberichten vereisen expliciete rol of serverbeheer en onderdrukken mentions', async () => {
  const ctx = context()
  const { guild, calls } = gateway()
  ctx.guild = guild
  const i = slash('dm', { bericht: '@everyone' })
  await assert.rejects(moderation.interaction(ctx, i), /rechten/)
  ctx.state.config.dm.roleIds = ['301']
  i.member.roles.cache.set('301', {})
  assert.equal(await moderation.interaction(ctx, i), true)
  assert.deepEqual(calls[0], ['send', { content: '@everyone', allowedMentions: { parse: [] } }])
  assert.doesNotMatch(JSON.stringify(ctx.activity), /@everyone/)
})

test('moderatie controleert Discord-rechten en hiërarchie en logt alleen uitgevoerde acties', async () => {
  const ctx = context()
  const { guild, member, calls } = gateway()
  ctx.guild = guild
  ctx.state.config.moderation.logChannelId = '211'
  const i = slash('timeout', { reden: 'Spam', minuten: 5 })
  await assert.rejects(moderation.interaction(ctx, i), /rechten/)
  i.member.permissions.add('ModerateMembers')
  i.member.roles.highest.comparePositionTo = () => 0
  await assert.rejects(moderation.interaction(ctx, i), /lagere rol/)
  i.member.roles.highest.comparePositionTo = () => 1
  member.moderatable = false
  await assert.rejects(moderation.interaction(ctx, i), /rolvolgorde/)
  assert.deepEqual(calls, [])
  assert.deepEqual(ctx.state.cases, [])
  member.moderatable = true
  await moderation.interaction(ctx, i)
  assert.equal(calls[0][0], 'timeout')
  assert.equal(calls[0][1], 300000)
  assert.equal(ctx.sent[0][0], '211')
  assert.equal(ctx.state.cases[0].moderator, 'Beheer (100)')
  member.send = async () => {
    throw new Error('Geen DM')
  }
  ctx.send = async () => {
    throw new Error('Geen kanaal')
  }
  const warning = await moderation.action(ctx, 'moderate', { type: 'warn', reason: 'Spam', userId: '101' })
  assert.match(warning.message, /niet bezorgd/)
  assert.match(warning.message, /logkanaal/)
  assert.equal(ctx.state.cases.length, 2)
  assert.equal(ctx.activity.at(-1)[2], 'warning')
})

test('bestaande instellingen behouden hun moderatiekleuren en ongeldige kleuren worden geweigerd', () => {
  const saved = { enabled: true, logChannelId: '211', warnDm: false }
  const colors = {
    warnColor: '#e9a23b',
    timeoutColor: '#e9a23b',
    kickColor: '#f97316',
    banColor: '#ef4444',
    purgeColor: '#5865f2',
  }
  assert.deepEqual(moderation.schemas.moderation.parse(saved), { ...saved, ...colors })
  for (const key of Object.keys(colors)) {
    assert.equal(moderation.schemas.moderation.safeParse({ ...saved, [key]: '#GGHHII' }).success, false)
  }
})

test('elke moderatielog krijgt zijn eigen randkleur en de waarschuwings-DM volgt die instelling', async () => {
  const ctx = context()
  const { guild, channel, calls } = gateway()
  ctx.guild = guild
  ctx.state.config.moderation = moderation.schemas.moderation.parse({
    enabled: true,
    logChannelId: '211',
    warnDm: true,
    warnColor: '#0190ab',
    timeoutColor: '#000000',
    kickColor: '#fefefe',
    banColor: '#880043',
    purgeColor: '#13579b',
  })
  for (const type of ['warn', 'timeout', 'kick', 'ban']) {
    await moderation.action(ctx, 'moderate', { type, userId: '101', reason: 'Controle', minutes: 5 })
  }
  channel.permissionsFor = () => new PermissionsBitField(['Administrator'])
  channel.messages = { fetch: async () => new Collection() }
  channel.bulkDelete = async (messages) => messages
  await moderation.action(ctx, 'purge', { channelId: channel.id, amount: 1 })
  assert.deepEqual(
    ctx.sent.map(([, message]) => message.embeds[0].color),
    [0x0190ab, 0x000000, 0xfefefe, 0x880043, 0x13579b],
  )
  assert.equal(calls[0][0], 'send')
  assert.equal(calls[0][1].embeds[0].color, 0x0190ab)
})

test('kick en ban hebben gescheiden bevoegdheden en nooit een beheerder zelf als doel', async () => {
  const ctx = context()
  const { guild, calls } = gateway()
  ctx.guild = guild
  const i = slash('kick', { reden: 'Spam' })
  i.member.permissions.add('KickMembers')
  i.member.id = '101'
  await assert.rejects(moderation.interaction(ctx, i), /jezelf/)
  i.member.id = '100'
  await moderation.interaction(ctx, i)
  i.commandName = 'ban'
  await assert.rejects(moderation.interaction(ctx, i), /rechten/)
  i.member.permissions.add('BanMembers')
  await moderation.interaction(ctx, i)
  assert.deepEqual(calls, [
    ['kick', 'Beheer (100) • Spam'],
    ['ban', { reason: 'Beheer (100) • Spam' }],
  ])
  assert.deepEqual(
    ctx.state.cases.map((c) => c.type),
    ['ban', 'kick'],
  )
})

test('purge controleert doelkanaalrechten en slaat vastgezette en oude berichten over', async () => {
  const ctx = context()
  const { guild, channel } = gateway()
  ctx.guild = guild
  const i = slash('purge', { aantal: 3 })
  channel.permissionsFor = (m) => m.permissions ?? new PermissionsBitField(['Administrator'])
  await assert.rejects(moderation.interaction(ctx, i), /gekozen kanaal/)
  i.member.permissions.add('ManageMessages', 'ViewChannel', 'ReadMessageHistory')
  channel.messages = {
    fetch: async ({ limit }) => {
      assert.equal(limit, 3)
      return new Collection([
        ['1', { deletable: true }],
        ['2', { pinned: true, deletable: true }],
        ['3', { deletable: false }],
      ])
    },
  }
  channel.bulkDelete = async (messages, skipOld) => {
    assert.equal(skipOld, true)
    assert.deepEqual([...messages.keys()], ['1'])
    return messages
  }
  await moderation.interaction(ctx, i)
  assert.equal(ctx.state.cases[0].reason, '1 van 3 berichten verwijderd')
})
