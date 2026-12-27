import test from 'node:test'
import assert from 'node:assert/strict'
import { ChannelType, MessageFlags, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js'
import { embed } from '../server/shared.js'
import { mockCatalog } from '../server/demo.js'
import {
  action,
  changed,
  commands,
  defaults,
  initial,
  interaction,
  inviteCreate,
  join,
  message,
  ready,
  schemas,
  screened,
  tick,
} from '../server/community.js'

function fixture() {
  const state = structuredClone({ ...initial, config: defaults, testMemberRoles: {}, channelNames: {} })
  state.config.autorole.roleIds = ['10']
  state.config.welcome.channelId = '20'
  state.config.giveaways.channelId = '20'
  const members = ['Daan', 'Lisa', 'Mila', 'Mo'].map((name, i) => ({ id: String(i + 1), name }))
  const channels = ['text', 'voice', 'voice', 'voice', 'category'].map((type, i) => ({
    id: String(i + 20),
    type,
  }))
  const logs = []
  return {
    test: true,
    state,
    logs,
    embed,
    files: () => [],
    save() {},
    log(key, text, kind) {
      logs.push({ key, text, kind })
    },
    catalog: () => ({
      name: 'Testclub',
      count: 10,
      bots: 2,
      members,
      channels: [...channels, ...(state.testChannels ?? [])].map((c) => ({
        ...c,
        name: state.channelNames[c.id] ?? c.name,
      })),
      roles: [{ id: '10', name: 'Lid' }, ...state.testRoles],
    }),
  }
}

function discordMember(id) {
  const name = 'Lid ' + id
  const roles = { cache: new Map(), add: async (roleId) => roles.cache.set(roleId, true) }
  return { id, displayName: name, user: { username: name, id }, roles }
}

// Use in-memory doubles only. No token, client or Discord connection is involved.
function withDiscordDoubles() {
  const ctx = fixture()
  const posts = []
  const invites = new Map()
  const channels = new Map()
  const members = new Map(['1', '2', '3', '4'].map((id) => [id, discordMember(id)]))
  const role = { id: '10', editable: true, permissions: new PermissionsBitField() }
  const roles = new Map([['10', role]])
  const guild = {
    id: '100',
    name: 'Testclub',
    memberCount: members.size,
    members: { cache: members },
    roles: {
      cache: roles,
      async create(options) {
        assert.deepEqual(options.permissions, [])
        const id = String(roles.size + 10)
        const created = { ...role, id }
        roles.set(id, created)
        return created
      },
    },
    invites: { fetch: async () => invites },
    channels: { cache: channels },
  }
  return Object.assign(ctx, {
    test: false,
    posts,
    guild,
    invites,
    members,
    channels,
    send: async (id, payload) => {
      posts.push({ id, payload })
      return { id: String(posts.length) }
    },
  })
}

test('Alle standaardinstellingen zijn geldig. Ongeldige drempels en dubbele tellerkanalen worden geweigerd.', async () => {
  for (const [k, schema] of Object.entries(schemas)) assert.deepEqual(schema.parse(defaults[k]), defaults[k])
  assert.deepEqual(
    commands.map((c) => c.toJSON().name),
    ['level', 'invites'],
  )
  const ctx = fixture()
  const { stats } = ctx.state.config
  stats.all.channelId = stats.humans.channelId = '21'
  assert.throws(() => schemas.stats.parse(stats), /ander spraakkanaal/)
  assert.throws(() => schemas.levels.parse({ ...defaults.levels, perLevel: 0 }))
  await assert.rejects(action(ctx, 'giveaways.start', { prize: 'Prijs', winners: -1 }))
  await assert.rejects(action(ctx, 'test.join', { userId: '1', inviterId: '1' }))
  await assert.rejects(action(ctx, 'test.message', { userId: '1', count: 1001 }))
  ctx.state.config.levels.enabled = false
  await assert.rejects(action(ctx, 'test.message', { userId: '1' }), /eerst aan/)
})

test('Join, welkomstembed, rollen en actieve invites delen dezelfde simulatie', async () => {
  const ctx = fixture()
  const joinParams = { userId: '1', inviterId: '2' }
  const result = await action(ctx, 'test.join', joinParams)
  assert.deepEqual(result.roles, ['10'])
  assert.equal(result.embed.color, 0xf4df47)
  assert.match(result.embed.title, /Testclub/)
  assert.match(result.embed.description, /<@1>.*11e lid/)
  await action(ctx, 'test.join', joinParams)
  assert.equal(ctx.state.members['2'].invites, 1)
  assert.deepEqual(ctx.state.testMemberRoles['1'], ['10'])
  await action(ctx, 'test.leave', { userId: '1' })
  assert.equal(ctx.state.members['2'].invites, 0)
  assert.equal(ctx.state.testMemberRoles['1'], undefined)
})

test('Beloningsrollen worden per level eenmaal aangemaakt en toegekend', async () => {
  const ctx = fixture()
  await action(ctx, 'levels.roles', {})
  await action(ctx, 'levels.roles', {})
  assert.equal(ctx.state.testRoles.length, 1)
  const result = await action(ctx, 'test.message', { userId: '1', count: 34 })
  assert.equal(result.xp, 510)
  assert.equal(result.level, 5)
  assert.deepEqual(result.roles, [ctx.state.testRoles[0].id])
  assert.deepEqual(ctx.state.testMemberRoles['1'], result.roles)
  const next = await action(ctx, 'test.message', { userId: '1' })
  assert.deepEqual(next.roles, [])
})

test('Chatcooldown, gelijktijdige level-ups, screening en afscherming van beheerdersrollen', async () => {
  const ctx = withDiscordDoubles()
  ctx.state.config.levels.xp = 500
  const first = ctx.members.get('1')
  const second = ctx.members.get('2')
  const chat = (member) => message(ctx, { member, author: member.user })
  await Promise.all([chat(first), chat(second), chat(first)])
  assert.equal(ctx.state.members['1'].xp, 500)
  assert.equal(ctx.guild.roles.cache.size, 2)
  assert.ok(first.roles.cache.has('11') && second.roles.cache.has('11'))
  first.pending = true
  await join(ctx, first)
  assert.ok(!first.roles.cache.has('10'))
  first.pending = false
  await screened(ctx, first)
  assert.ok(first.roles.cache.has('10'))
  ctx.guild.roles.cache.get('10').permissions = new PermissionsBitField('Administrator')
  await screened(ctx, second)
  assert.ok(!second.roles.cache.has('10'))
  assert.ok(ctx.logs.some((e) => e.key === 'autorole' && e.kind === 'error'))
  assert.equal(await action(ctx, 'test.join', { userId: '1' }), undefined)
})

test('Invites gebruiken een nulmeting, volgen nieuwe codes en raden niet bij gelijktijdige joins', async () => {
  const ctx = withDiscordDoubles()
  const inviter = ctx.members.get('1').user
  ctx.invites.set('A', { uses: 3, inviter })
  await ready(ctx)
  ctx.invites.get('A').uses++
  await join(ctx, ctx.members.get('2'))
  assert.equal(ctx.state.members['1'].invites, 1)
  ctx.invites.set('B', { uses: 0, inviter })
  await inviteCreate(ctx, { code: 'B', uses: 0 })
  ctx.invites.get('B').uses++
  await join(ctx, ctx.members.get('3'))
  assert.equal(ctx.state.members['1'].invites, 2)
  ctx.invites.get('A').uses++
  ctx.invites.get('B').uses++
  await join(ctx, ctx.members.get('4'))
  assert.equal(ctx.state.members['1'].invites, 2)
  assert.equal(ctx.state.members['4'].invitedBy, '')
  assert.equal(ctx.posts.length, 3)
})

test('Geblokkeerde uitnodigingen verhinderen welkom en automatische rol niet', async () => {
  const ctx = withDiscordDoubles()
  ctx.guild.invites.fetch = async () => {
    throw new Error('Geen toegang')
  }
  const result = await join(ctx, ctx.members.get('1'))
  assert.deepEqual(result.roles, ['10'])
  assert.ok(ctx.logs.some((l) => l.key === 'invites' && l.kind === 'error'))
  assert.equal(ctx.posts.length, 1)
})

test('Giveaway toetst eisen bij aanmelden én trekking en negeert dubbele deelname', async () => {
  const ctx = fixture()
  const { id } = await action(ctx, 'giveaways.start', { prize: 'Prijs', minLevel: 1, minInvites: 1 })
  const joinGiveaway = () => action(ctx, 'test.participate', { id, userId: '1' })
  const blocked = await joinGiveaway()
  assert.equal(blocked.ok, false)
  assert.match(blocked.message, /level 1.*invite/)
  await action(ctx, 'test.message', { userId: '1', count: 10 })
  await action(ctx, 'test.join', { userId: '2', inviterId: '1' })
  assert.equal((await joinGiveaway()).ok, true)
  assert.equal((await joinGiveaway()).ok, false)
  assert.deepEqual(ctx.state.giveaways[0].participants, ['1'])
  await action(ctx, 'test.leave', { userId: '2' })
  await action(ctx, 'giveaways.end', { id })
  assert.deepEqual(ctx.state.giveaways[0].result, [])
  await assert.rejects(action(ctx, 'giveaways.end', { id }))
})

test('Button reageert privé. Automatische trekking blijft uniek na een mislukte Discord-update.', async () => {
  const ctx = withDiscordDoubles()
  await action(ctx, 'giveaways.start', { prize: 'Prijs', winners: 2 })
  const g = ctx.state.giveaways[0]
  const button = ctx.posts[0].payload.components[0].components[0]
  for (const m of ctx.members.values()) {
    let response
    await interaction(ctx, {
      isButton: () => true,
      customId: button.custom_id,
      user: m.user,
      reply: (payload) => {
        response = payload
      },
    })
    assert.equal(response.flags, MessageFlags.Ephemeral)
    assert.match(response.embeds[0].title, /Je doet mee/)
  }
  g.endsAt = Date.now() - 1
  await tick(ctx)
  assert.equal(new Set(g.result).size, 2)
  assert.equal(g.attempts, 1)
  const winners = [...g.result]
  let published
  ctx.channels.set('20', {
    messages: {
      edit: async (id, payload) => {
        published = { id, payload }
      },
    },
  })
  g.retryAt = Date.now() - 1
  await tick(ctx)
  assert.deepEqual(g.result, winners)
  assert.equal(published.id, g.messageId)
  assert.deepEqual(published.payload.components, [])
  assert.ok(winners.every((id) => published.payload.embeds[0].description.includes('<@' + id + '>')))
})

test('Tellers tonen alle leden, mensen en bots, en werken alleen gewijzigde kanalen bij', async () => {
  const ctx = fixture()
  const { stats } = ctx.state.config
  stats.all.channelId = '21'
  stats.humans.channelId = '22'
  stats.bots.channelId = '23'
  const synced = await action(ctx, 'stats.sync', {})
  assert.deepEqual(
    synced.channels.map((c) => c.name),
    ['Alle leden: 10', 'Leden: 8', 'Bots: 2'],
  )
  assert.deepEqual((await action(ctx, 'stats.sync', {})).channels, [])
  const live = withDiscordDoubles()
  live.state.config.stats.bots.channelId = '23'
  let name
  live.channels.set('23', {
    type: ChannelType.GuildVoice,
    setName: (n) => {
      name = n
    },
  })
  await ready(live)
  assert.equal(name, 'Bots: 2')
})

test('Ontbrekende en geblokkeerde kanalen houden een andere teller niet tegen', async () => {
  const ctx = withDiscordDoubles()
  const { stats } = ctx.state.config
  stats.all.channelId = '404'
  stats.humans.channelId = '22'
  stats.bots.channelId = '23'
  let name
  ctx.channels.set('22', {
    type: ChannelType.GuildVoice,
    setName: async () => {
      throw new Error('Missing Permissions')
    },
  })
  ctx.channels.set('23', {
    type: ChannelType.GuildVoice,
    setName: (n) => {
      name = n
    },
  })
  await assert.rejects(action(ctx, 'stats.sync', {}), /Overige tellers bijgewerkt: 1/)
  assert.equal(name, 'Bots: 2')
})

const everyCounter = { keys: ['all', 'humans', 'bots'] }
function voiceGuild() {
  const ctx = withDiscordDoubles()
  const permissions = new PermissionsBitField(['ViewChannel', 'Connect', 'ManageChannels', 'ManageRoles'])
  ctx.guild.members.me = { id: '108', permissions }
  ctx.client = { user: { id: '108' } }
  ctx.channels.set('24', { type: ChannelType.GuildCategory, permissionsFor: () => permissions })
  ctx.guild.channels.fetch = async () => ctx.channels
  const created = []
  ctx.guild.channels.create = async (data) => {
    const channel = { ...data, id: String(30 + created.length), parentId: data.parent ?? null }
    created.push(channel)
    ctx.channels.set(channel.id, channel)
    return channel
  }
  return { ctx, created }
}

test('Simulator maakt alleen ontbrekende tellers, herstelt verwijderde koppelingen en bewaart de kanaallijst', async () => {
  const ctx = fixture()
  delete ctx.state.testChannels // an older saved test environment
  const { stats } = ctx.state.config
  stats.all.channelId = '21'
  stats.humans.channelId = '404'
  stats.humans.label = 'Zonder bots · {count}'
  const { channels } = await action(ctx, 'stats.create', { ...everyCounter, categoryId: '24' })
  assert.deepEqual(
    channels.map((c) => c.name),
    ['Zonder bots · 8', 'Bots: 2'],
  )
  assert.equal(stats.all.channelId, '21')
  assert.equal(ctx.state.channelNames['21'], undefined)
  for (const channel of channels) {
    assert.equal(stats[channel.key].channelId, channel.id)
    assert.equal(channel.categoryId, '24')
    assert.equal(channel.visibility, 'private')
    assert.equal(ctx.state.managedChannels[channel.id].kind, 'counter')
    assert.equal(mockCatalog(ctx.state).channels.find((c) => c.id === channel.id).name, channel.name)
  }
  assert.deepEqual((await action(ctx, 'stats.create', everyCounter)).channels, [])
  assert.equal(ctx.state.testChannels.length, 2)
  stats.humans.label = 'Mensen: {count}'
  await action(ctx, 'stats.sync', {})
  assert.equal(mockCatalog(ctx.state).channels.find((c) => c.id === stats.humans.channelId).name, 'Mensen: 8')
})

test('Losse spraakkanalen werken zonder Serverstats en valideren naam, categorie, zichtbaarheid en gebruikerslimiet', async () => {
  const ctx = fixture()
  for (const keys of [[], ['bots', 'bots'], ['robots'], 'all'])
    await assert.rejects(action(ctx, 'stats.create', { keys }))
  await assert.rejects(action(ctx, 'stats.create', { ...everyCounter, categoryId: '21' }), /categorie/)
  for (const options of [
    { name: '  ' },
    { name: 'a'.repeat(101) },
    { name: 'a\nb' },
    { categoryId: '20' },
    { visibility: 'open' },
    { userLimit: 100 },
    { userLimit: -1 },
    { userLimit: 1.5 },
    { userLimit: '2' },
  ])
    await assert.rejects(action(ctx, 'voice.create', { name: 'Praat mee', ...options }))
  ctx.state.config.stats.enabled = false
  await assert.rejects(action(ctx, 'stats.create', everyCounter), /eerst aan/)
  const { channel } = await action(ctx, 'voice.create', {
    name: ' Praat mee ',
    userLimit: 99,
    categoryId: '24',
  })
  assert.equal(channel.name, 'Praat mee')
  assert.equal(channel.userLimit, 99)
  assert.equal(channel.categoryId, '24')
  assert.equal(ctx.state.managedChannels[channel.id].visibility, 'private')
  assert.equal(ctx.state.managedChannels[channel.id].kind, 'voice')
  assert.equal(ctx.state.testChannels.length, 1)
  assert.ok(everyCounter.keys.every((k) => !ctx.state.config.stats[k].channelId))
})

test('Discord krijgt expliciete kanaalrechten, alleen bij tellers wordt verbinden voor leden geblokkeerd', async () => {
  const { ctx, created } = voiceGuild()
  await action(ctx, 'voice.create', { name: 'Samen spelen', categoryId: '24', userLimit: 6 })
  await action(ctx, 'voice.create', { name: 'Lobby', visibility: 'public' })
  await action(ctx, 'stats.create', { keys: ['bots'], visibility: 'public', categoryId: '24' })
  await action(ctx, 'stats.create', { keys: ['all'] })
  assert.equal(created.length, 4)
  assert.equal(created[0].userLimit, 6)
  assert.equal(created[0].parent, '24')
  assert.equal(created[1].userLimit, 0)
  assert.equal(created[1].parent, undefined)
  assert.equal(created[2].name, 'Bots: 2')
  assert.equal(ctx.state.config.stats.humans.channelId, '')
  for (const [i, channel] of created.entries()) {
    assert.equal(channel.type, ChannelType.GuildVoice)
    const everyone = channel.permissionOverwrites.find((item) => item.id === ctx.guild.id)
    const me = channel.permissionOverwrites.find((item) => item.id === ctx.guild.members.me.id)
    assert.ok(me.allow.includes(P.ViewChannel) && me.allow.includes(P.Connect))
    const hidden = i === 0 || i === 3
    assert.equal(everyone.deny.includes(P.ViewChannel), hidden)
    assert.equal(everyone.allow.includes(P.ViewChannel), !hidden)
    assert.equal(everyone.deny.includes(P.Connect), i >= 2)
    assert.equal(ctx.state.managedChannels[channel.id].visibility, hidden ? 'private' : 'public')
  }
})

test('Ontbrekende Discord-rechten en een onvolledige ledenlijst blokkeren aanmaak vooraf', async () => {
  for (const permission of ['Connect', 'ViewChannel', 'ManageRoles', 'ManageChannels']) {
    const { ctx, created } = voiceGuild()
    ctx.guild.members.me.permissions.remove(permission)
    await assert.rejects(action(ctx, 'voice.create', { name: 'Lobby' }), /Kanalen bekijken/)
    await assert.rejects(action(ctx, 'stats.create', everyCounter), /Kanalen bekijken/)
    assert.equal(created.length, 0)
  }
  const { ctx, created } = voiceGuild()
  ctx.channels.get('24').permissionsFor = () => new PermissionsBitField()
  await assert.rejects(action(ctx, 'stats.create', { ...everyCounter, categoryId: '24' }), /categorie/)
  ctx.guild.memberCount++
  await assert.rejects(action(ctx, 'stats.create', everyCounter), /onvolledig/)
  assert.equal(created.length, 0)
})

test('Een gedeeltelijke Discord-fout behoudt de eerste teller en opnieuw proberen maakt geen duplicaten', async () => {
  const { ctx, created } = voiceGuild()
  const create = ctx.guild.channels.create
  const saved = []
  ctx.save = () => saved.push(structuredClone(ctx.state))
  ctx.guild.channels.create = async (options) => {
    if (created.length === 1) throw Object.assign(new Error('niet tonen'), { status: 403 })
    return create(options)
  }
  await assert.rejects(action(ctx, 'stats.create', everyCounter), /Al aangemaakt en gekoppeld: 1/)
  const { id } = created[0]
  assert.equal(saved.at(-1).config.stats.all.channelId, id)
  assert.equal(saved.at(-1).managedChannels[id].kind, 'counter')
  assert.equal(ctx.state.config.stats.humans.channelId, '')
  ctx.guild.channels.create = create
  const result = await Promise.allSettled([
    action(ctx, 'stats.create', everyCounter),
    action(ctx, 'stats.create', everyCounter),
  ])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(created.length, 3)
  assert.equal((await action(ctx, 'stats.create', everyCounter)).channels.length, 0)
})

test('Een verloren Discord-antwoord noch een onvolledige cache leidt tot dubbele tellerkanalen', async () => {
  const { ctx, created } = voiceGuild()
  const create = ctx.guild.channels.create
  ctx.guild.channels.create = async (options) => {
    await create(options)
    throw new Error('Verbinding weg')
  }
  await assert.rejects(action(ctx, 'stats.create', everyCounter), /niet bevestigd/)
  ctx.guild.channels.create = create
  await assert.rejects(action(ctx, 'stats.create', everyCounter), /handmatig/)
  assert.equal(created.length, 1)
  const channel = created[0]
  ctx.state.config.stats.all.channelId = channel.id
  await changed(ctx, 'stats', defaults.stats)
  assert.deepEqual(ctx.state.pendingCounters, {})
  ctx.channels.delete(channel.id)
  ctx.guild.channels.fetch = async () => new Map([[channel.id, channel]])
  assert.equal((await action(ctx, 'stats.create', { keys: ['all'] })).channels.length, 0)
  assert.equal(created.length, 1)
})

test('Onvolledige ledenlijst stelt trekking en aangepaste tellers uit. Offline vertrek corrigeert invites.', async () => {
  const ctx = withDiscordDoubles()
  ctx.guild.memberCount++
  ctx.state.members['1'] = { id: '1', name: 'Lid 1', invites: 1 }
  ctx.state.members['7'] = { id: '7', name: 'Voormalig lid', invitedBy: '1' }
  await ready(ctx)
  assert.equal(ctx.state.members['1'].invites, 1)
  ctx.state.config.stats.bots.channelId = '23'
  await assert.rejects(action(ctx, 'stats.sync', {}), /onvolledig/)
  await action(ctx, 'giveaways.start', { prize: 'Prijs' })
  const giveaway = ctx.state.giveaways[0]
  giveaway.participants = ['5']
  giveaway.endsAt = Date.now() - 1
  await tick(ctx)
  await tick(ctx)
  assert.equal(giveaway.result, null)
  assert.equal(ctx.logs.filter((l) => l.text.includes('Trekking uitgesteld')).length, 1)
  ctx.members.set('5', discordMember('5'))
  await ready(ctx)
  assert.equal(ctx.state.members['1'].invites, 0)
  await tick(ctx)
  assert.deepEqual(giveaway.result, ['5'])
})

test('Slashcommando’s geven privé de persoonlijke score en top tien terug', async () => {
  const ctx = fixture()
  ctx.state.config.levels.color = '#001122'
  ctx.state.config.invites.color = '#90ABCD'
  await action(ctx, 'test.message', { userId: '1', count: 10 })
  await action(ctx, 'test.join', { userId: '2', inviterId: '1' })
  for (const [commandName, score] of [
    ['level', /Level 1 · 150 XP/],
    ['invites', /1 actieve invite/],
  ]) {
    let response
    await interaction(ctx, {
      isButton: () => false,
      isChatInputCommand: () => true,
      commandName,
      user: { id: '1' },
      reply: (payload) => {
        response = payload
      },
    })
    assert.equal(response.flags, MessageFlags.Ephemeral)
    assert.equal(response.embeds[0].color, commandName === 'level' ? 0x001122 : 0x90abcd)
    assert.match(response.embeds[0].description, score)
    assert.match(response.embeds[0].description, /1\. <@1>/)
  }
})

test('Ontbrekende randkleuren krijgen een standaardwaarde. Ongeldige kleuren worden geweigerd.', () => {
  for (const key of ['levels', 'invites', 'giveaways']) {
    const config = structuredClone(defaults[key])
    for (const field of Object.keys(config).filter((k) => /color$/i.test(k))) {
      delete config[field]
      assert.throws(() => schemas[key].parse({ ...config, [field]: '#1234' }))
    }
    assert.deepEqual(schemas[key].parse(config), defaults[key])
  }
})

test('Giveaway gebruikt de gekozen randkleuren bij publicatie, deelname, afwijzing en uitslag.', async () => {
  const ctx = withDiscordDoubles()
  const colors = {
    color: '#000000',
    successColor: '#22ab13',
    failureColor: '#AA0110',
    resultColor: '#060055',
  }
  Object.assign(ctx.state.config.giveaways, colors)
  const { id } = await action(ctx, 'giveaways.start', { prize: 'Prijs' })
  const post = ctx.posts[0].payload
  assert.equal(post.embeds[0].color, 0)
  const replies = []
  for (let i = 0; i < 2; i++) {
    await interaction(ctx, {
      isButton: () => true,
      customId: post.components[0].components[0].custom_id,
      user: ctx.members.get('1').user,
      reply: (payload) => replies.push(payload.embeds[0].color),
    })
  }
  assert.deepEqual(replies, [0x22ab13, 0xaa0110])
  const edits = []
  ctx.channels.set('20', { messages: { edit: async (id, payload) => edits.push(payload.embeds[0].color) } })
  ctx.state.config.giveaways.color = '#aabbcc'
  await changed(ctx, 'giveaways', colors)
  await action(ctx, 'giveaways.end', { id })
  await changed(ctx, 'giveaways', colors)
  assert.deepEqual(edits, [0xaabbcc, 0x060055])
  const simulated = fixture()
  Object.assign(simulated.state.config.giveaways, colors)
  const start = await action(simulated, 'giveaways.start', { prize: 'Prijs' })
  assert.equal(start.embed.color, 0)
  const entry = { userId: '1', id: start.id }
  assert.equal((await action(simulated, 'test.participate', entry)).embed.color, 0x22ab13)
  assert.equal((await action(simulated, 'test.participate', entry)).embed.color, 0xaa0110)
  assert.equal((await action(simulated, 'giveaways.end', entry)).embed.color, 0x060055)
})
