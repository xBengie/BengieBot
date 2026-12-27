import assert from 'node:assert/strict'
import test from 'node:test'
import { ChannelType, Collection, MessageFlags, PermissionsBitField, PermissionFlagsBits } from 'discord.js'
import { embed } from '../server/shared.js'
import {
  action,
  changed,
  commands,
  defaults,
  initial,
  interaction,
  message,
  ready,
  schemas,
} from '../server/panels.js'

function fixture() {
  const config = structuredClone(defaults)
  config.tickets.channelId = '20'
  config.tickets.transcriptChannelId = '21'
  Object.assign(config.tickets.categories[0], {
    parentId: '23',
    questions: ['Naam?', 'Vraag?'],
    tagRoleId: '31',
    staffRoleIds: ['31'],
  })
  Object.assign(config.roles, { channelId: '20', options: [{ label: 'Gaming', roleId: '30' }] })
  Object.assign(config.suggestions, { channelId: '20', logChannelId: '22' })
  config.embeds.items.push({
    id: 'regels',
    name: 'Regels',
    channelId: '20',
    embed: { ...config.roles.embed },
  })
  const catalog = {
    members: [
      { id: '10', name: 'Luna' },
      { id: '11', name: 'Daan' },
    ],
    roles: [
      { id: '30', name: 'Gaming' },
      { id: '31', name: 'Support' },
    ],
    channels: ['publiek', 'transcript', 'besluiten', 'support'].map((name, i) => ({
      id: String(20 + i),
      name,
      type: i === 3 ? 'category' : 'text',
    })),
    name: 'Bengie',
  }
  const ctx = {
    test: true,
    state: { ...structuredClone(initial), config },
    catalog: () => catalog,
    embed,
    files: () => [],
    save() {},
    events: [],
    log(...args) {
      this.events.push(args)
    },
    send() {
      assert.fail('Simulatie heeft een Discord-bericht verstuurd')
    },
  }
  return ctx
}

// An in-memory Discord adapter exercises the production side effects without a token.
function fakeDiscord() {
  const ctx = fixture()
  ctx.test = false
  const calls = (ctx.calls = [])
  const channel = {
    id: '24',
    messages: {
      async edit(id, options) {
        calls.push(['edit', id, options])
      },
      async delete(id) {
        calls.push(['remove', id])
      },
      async fetch() {
        return new Collection()
      },
    },
    permissionsFor: () => new PermissionsBitField(PermissionFlagsBits.ReadMessageHistory),
    permissionOverwrites: {
      cache: new Collection(),
      async set(overwrites) {
        calls.push(['permissions', overwrites])
      },
    },
    async send(options) {
      calls.push(['greeting', options])
    },
    async delete() {
      calls.push(['delete'])
    },
  }
  ctx.channel = channel
  ctx.client = {
    user: { id: '40' },
    users: {
      async fetch(id) {
        return {
          async send(payload) {
            calls.push(['dm', id, payload])
          },
        }
      },
    },
  }
  ctx.guild = {
    id: '100',
    channels: {
      cache: new Collection([
        [channel.id, channel],
        ...ctx
          .catalog()
          .channels.map((c) => [
            c.id,
            { ...c, type: c.type === 'text' ? ChannelType.GuildText : ChannelType.GuildCategory },
          ]),
      ]),
      async create(options) {
        calls.push(['create', options])
        return channel
      },
      async fetch() {
        return channel
      },
    },
    roles: {
      cache: new Collection(
        ctx
          .catalog()
          .roles.map((r) => [r.id, { ...r, editable: true, permissions: new PermissionsBitField() }]),
      ),
    },
  }
  ctx.send = async (id, payload) => {
    calls.push(['send', id, payload])
    return { id: String(50 + calls.length) }
  }
  return ctx
}

function event(customId) {
  const replies = []
  return {
    customId,
    channelId: '24',
    user: { id: '10', username: 'Luna' },
    replies,
    member: { roles: { cache: new Collection() } },
    memberPermissions: new PermissionsBitField(),
    isChatInputCommand: () => false,
    isButton: () => !customId.startsWith('bb:form:'),
    isModalSubmit: () => customId.startsWith('bb:form:'),
    fields: { getTextInputValue: (key) => (key === 'q0' ? 'Luna' : 'Waar zijn de rollen?') },
    async deferReply(options) {
      replies.push(options)
    },
    async showModal(options) {
      replies.push(options)
    },
    async reply(options) {
      replies.push(options)
    },
    async editReply(options) {
      replies.push(options)
    },
    async update(options) {
      replies.push(options)
    },
  }
}

const ticketInput = { userId: '10', categoryId: 'support', answers: ['Luna', 'Waar zijn de rollen?'] }
async function openForm(ctx) {
  const click = event('bb:open:support')
  await interaction(ctx, click)
  return event(click.replies[0].custom_id)
}

test('Alle standaardinstellingen en slashcommando’s zijn geldig', () => {
  for (const [key, config] of Object.entries(defaults)) schemas[key].parse(config)
  assert.deepEqual(
    commands.map((c) => c.toJSON().name),
    ['suggestie', 'uitkomst'],
  )
  const tickets = fixture().state.config.tickets
  tickets.categories[0].questions = Array(6).fill('Te veel?')
  assert.throws(() => schemas.tickets.parse(tickets))
})

test('Ontbrekende randkleuren krijgen de huisstijl en ongeldige invoer wordt geweigerd', () => {
  const { tickets, roles, suggestions } = structuredClone(defaults)
  assert.equal(tickets.embed.color, '#f4df47')
  assert.equal(roles.embed.color, '#f4df47')
  delete tickets.ticketColor
  for (const key of ['openColor', 'acceptedColor', 'rejectedColor']) delete suggestions[key]
  assert.equal(schemas.tickets.parse(tickets).ticketColor, '#f4df47')
  assert.deepEqual(schemas.suggestions.parse(suggestions), {
    ...suggestions,
    openColor: '#f4df47',
    acceptedColor: '#35b383',
    rejectedColor: '#dc525d',
  })
  assert.throws(() => schemas.tickets.parse({ ...tickets, ticketColor: 'abc' }))
  assert.throws(() => schemas.suggestions.parse({ ...suggestions, acceptedColor: '#11223344' }))
})

test('Het ticketgesprek heeft een eigen randkleur naast die van het paneel', async () => {
  const ctx = fixture()
  ctx.state.config.tickets.embed.color = '#6611ff'
  ctx.state.config.tickets.ticketColor = '#0011Aa'
  const panel = await action(ctx, 'panel.publish', { key: 'tickets' })
  const ticket = await action(ctx, 'test.ticket', ticketInput)
  assert.equal(panel.embed.color, 0x6611ff)
  assert.equal(ticket.embed.color, 0x0011aa)
  const live = fakeDiscord()
  live.state.config.tickets.ticketColor = '#000000'
  await interaction(live, await openForm(live))
  assert.equal(live.calls[1][1].embeds[0].color, 0)
})

test('Suggesties gebruiken eigen randkleuren bij het plaatsen, stemmen en besluiten', async () => {
  const ctx = fixture()
  const colors = { openColor: '#204060', acceptedColor: '#40aa80', rejectedColor: '#cc4b30' }
  Object.assign(ctx.state.config.suggestions, colors)
  const suggestion = await action(ctx, 'test.suggest', { userId: '10', text: 'Spelavond?' })
  assert.equal(suggestion.embed.color, 0x204060)
  const vote = await action(ctx, 'test.vote', { id: suggestion.id, userId: '11', vote: 'up' })
  assert.equal(vote.embed.color, 0x204060)
  const decision = await action(ctx, 'suggestion.resolve', { id: suggestion.id, status: 'accepted' })
  assert.equal(decision.embed.color, 0x40aa80)

  const live = fakeDiscord()
  Object.assign(live.state.config.suggestions, colors)
  await message(live, { id: '301', channelId: '20', content: 'Idee', author: { id: '11', username: 'Daan' } })
  live.state.config.suggestions.openColor = '#5511aa'
  await interaction(live, event('bb:up:1'))
  await action(live, 'suggestion.resolve', { id: '1', status: 'rejected' })
  assert.deepEqual(
    live.calls.map((call) => call[2].embeds[0].color),
    [0x204060, 0x5511aa, 0xcc4b30, 0xcc4b30],
  )
})

test('Ticketsimulatie controleert verplichte vragen en bewaart het transcript', async () => {
  const ctx = fixture()
  await assert.rejects(action(ctx, 'test.ticket', { ...ticketInput, answers: ['Luna'] }))
  const { id } = await action(ctx, 'test.ticket', ticketInput)
  const result = await action(ctx, 'ticket.close', { id })
  assert.match(result.transcript, /Vraag\?\nWaar zijn de rollen\?/)
  assert.equal(result.dmSent, true)
  assert.equal(ctx.state.tickets[0].transcript, result.transcript)
  await assert.rejects(action(ctx, 'ticket.close', { id }), /gesloten/)
  ctx.state.config.tickets.dm = false
  const second = await action(ctx, 'test.ticket', ticketInput)
  assert.equal((await action(ctx, 'ticket.close', { id: second.id })).dmSent, false)
  ctx.state.config.tickets.enabled = false
  await assert.rejects(action(ctx, 'test.ticket', ticketInput), /uitgeschakeld/)
})

test('Ticket krijgt een vragenlijst, besloten kanaal, juiste ping en bijgewerkte toegang', async () => {
  const ctx = fakeDiscord()
  const click = event('bb:open:support')
  await interaction(ctx, click)
  assert.equal(click.replies[0].components.length, 2)
  const form = event(click.replies[0].custom_id)
  await interaction(ctx, form)
  assert.equal(form.replies[0].flags, MessageFlags.Ephemeral)
  const [, { permissionOverwrites, parent }] = ctx.calls[0]
  assert.equal(parent, '23')
  assert.deepEqual(
    permissionOverwrites.map((o) => o.id),
    ['100', '40', '10', '31'],
  )
  assert.equal(permissionOverwrites[0].deny[0], PermissionFlagsBits.ViewChannel)
  assert.deepEqual(ctx.calls[1][1].allowedMentions, { parse: [], users: ['10'], roles: ['31'] })
  ctx.state.config.tickets.categories[0].staffRoleIds = []
  await changed(ctx, 'tickets')
  assert.deepEqual(
    ctx.calls[2][1].map((o) => o.id),
    ['100', '40', '10'],
  )

  const stranger = event('bb:close:1')
  stranger.user.id = '11'
  await assert.rejects(interaction(ctx, stranger), /mag dit ticket niet/)
  const owner = event('bb:close:1')
  await interaction(ctx, owner)
  assert.equal(owner.replies[0].components[0].components[0].custom_id, 'bb:confirm:1')
  assert.equal(ctx.state.tickets[0].status, 'open')
})

test('Transcript volgt paginering, tijdsvolgorde en archivering vóór verwijdering', async () => {
  const ctx = fakeDiscord()
  await interaction(ctx, await openForm(ctx))
  const message = (n) => [
    String(n),
    {
      id: String(n),
      author: { tag: 'Luna', id: '10' },
      createdAt: new Date(n * 1000),
      content: 'regel-' + n + '.',
      embeds: [],
      attachments: new Collection(),
      stickers: new Collection(),
    },
  ]
  ctx.channel.messages.fetch = async ({ before }) => {
    if (!before) return new Collection(Array.from({ length: 100 }, (_, i) => message(101 - i)))
    assert.equal(before, '2')
    return new Collection([message(1)])
  }
  await interaction(ctx, event('bb:confirm:1'))
  assert.deepEqual(
    ctx.calls.map((c) => c[0]),
    ['create', 'greeting', 'send', 'dm', 'delete'],
  )
  assert.equal(ctx.calls[2][1], '21')
  assert.equal(ctx.calls[3][1], '10')
  const transcript = ctx.calls[2][2].files[0].attachment.toString()
  assert.match(transcript, /regel-1\..*regel-2\..*regel-101\./s)
  assert.equal(transcript, ctx.calls[3][2].files[0].attachment.toString())
})

test('Mislukt archief houdt ticket open, gesloten DM blokkeert het archief niet', async () => {
  const ctx = fakeDiscord()
  await interaction(ctx, await openForm(ctx))
  const send = ctx.send
  ctx.send = async () => {
    throw new Error('Geen toegang')
  }
  await assert.rejects(action(ctx, 'ticket.close', { id: '1' }), /Geen toegang/)
  assert.equal(ctx.state.tickets[0].status, 'open')
  assert.equal(
    ctx.calls.some((c) => c[0] === 'delete'),
    false,
  )
  ctx.send = send
  ctx.client.users.fetch = async () => {
    throw new Error('DM uit')
  }
  const output = await action(ctx, 'ticket.close', { id: '1' })
  assert.equal(output.dmSent, false)
  assert.match(output.message, /DM mislukt/)
  assert.equal(ctx.state.tickets[0].status, 'closed')
})

test('Lange transcripten hebben leesbare delen voor Discord en een begrensd lokaal voorbeeld', async () => {
  const ctx = fakeDiscord()
  await interaction(ctx, await openForm(ctx))
  const content = '🧡'.repeat(1_900_000)
  ctx.channel.messages.fetch = async () =>
    new Collection([
      [
        '1',
        {
          author: { tag: 'Luna', id: '10' },
          createdAt: new Date(),
          content,
          embeds: [],
          attachments: new Collection(),
          stickers: new Collection(),
        },
      ],
    ])
  const output = await action(ctx, 'ticket.close', { id: '1' })
  const parts = ctx.calls.filter((c) => c[0] === 'send').map((c) => c[2].files[0].attachment)
  assert.ok(parts.length > 1)
  assert.ok(parts.every((part) => part.length <= 7 * 1024 * 1024))
  assert.ok(
    parts
      .map((part) => new TextDecoder('utf-8', { fatal: true }).decode(part))
      .join('')
      .includes(content),
  )
  assert.ok(ctx.state.tickets[0].truncated)
  assert.ok(Buffer.byteLength(output.transcript) <= 100_000)
})

test('Al verwijderd ticketkanaal behoudt de intake en blijft af te sluiten', async () => {
  const ctx = fakeDiscord()
  await interaction(ctx, await openForm(ctx))
  ctx.guild.channels.fetch = async () => {
    throw Object.assign(new Error('Unknown Channel'), { code: 10003 })
  }
  const output = await action(ctx, 'ticket.close', { id: '1' })
  assert.match(output.transcript, /Waar zijn de rollen\?/)
  assert.match(output.transcript, /al verwijderd/)
  assert.equal(
    ctx.calls.some((c) => c[0] === 'delete'),
    false,
  )
})

test('Ingevulde tickets gaan niet naar een onverwacht team na een tussentijdse configuratiewijziging', async () => {
  const ctx = fakeDiscord()
  const form = await openForm(ctx)
  ctx.state.config.tickets.categories[0].staffRoleIds = ['30']
  await assert.rejects(interaction(ctx, form), /gewijzigd/)
  assert.equal(ctx.calls.length, 0)
})

test('Keuzerollen wisselen, met behoud van andere rollen en bescherming van teamrollen', async () => {
  const ctx = fixture()
  ctx.state.testMemberRoles['10'] = ['32']
  const payload = { userId: '10', roleId: '30' }
  assert.equal((await action(ctx, 'test.role', payload)).added, true)
  assert.deepEqual(ctx.state.testMemberRoles['10'], ['32', '30'])
  assert.equal((await action(ctx, 'test.role', payload)).added, false)
  assert.deepEqual(ctx.state.testMemberRoles['10'], ['32'])
  ctx.state.config.tickets.categories[0].staffRoleIds.push('30')
  await assert.rejects(action(ctx, 'test.role', payload), /teamrol/)
})

test('Live keuzerol weigert een beheerrol, ook na publicatie', async () => {
  const ctx = fakeDiscord()
  await action(ctx, 'panel.publish', { key: 'roles' })
  const click = event('bb:role:30')
  click.member.roles.add = async (id) => assert.equal(id, '30')
  await interaction(ctx, click)
  assert.match(click.replies.at(-1).content, /toegevoegd/)
  ctx.guild.roles.cache.get('30').permissions.add(PermissionFlagsBits.ManageMessages)
  await assert.rejects(interaction(ctx, event('bb:role:30')), /beheerrechten/)
})

test('Embeds worden alleen na eerste publicatie automatisch bijgewerkt en verplaatst', async () => {
  const ctx = fakeDiscord()
  const item = ctx.state.config.embeds.items[0]
  await ready(ctx)
  assert.equal(ctx.calls.length, 0)
  const { messageId } = await action(ctx, 'panel.publish', { key: 'embeds', id: item.id })
  item.embed.title = 'Nieuwe regels'
  await changed(ctx, 'embeds')
  assert.equal(ctx.calls[1][0], 'edit')
  assert.equal(ctx.calls[1][1], messageId)
  assert.equal(ctx.calls[1][2].embeds[0].toJSON().title, 'Nieuwe regels')
  await ready(ctx)
  assert.equal(ctx.calls.length, 2)
  item.channelId = '22'
  await changed(ctx, 'embeds')
  assert.equal(ctx.calls[2][1], '22')
  assert.deepEqual(ctx.calls[3], ['remove', messageId])
  await action(ctx, 'panel.remove', { key: 'embeds', id: item.id })
  assert.deepEqual(ctx.state.panels, {})
})

test('Suggesties tellen één stem per lid, wisselen van keuze en sluiten na afloop', async () => {
  const ctx = fixture()
  const { id } = await action(ctx, 'test.suggest', { userId: '10', text: 'Spelavond?' })
  const vote = { userId: '11', id }
  await action(ctx, 'test.vote', { ...vote, vote: 'up' })
  await action(ctx, 'test.vote', { ...vote, vote: 'down' })
  const item = ctx.state.suggestions[0]
  assert.deepEqual(item.up, [])
  assert.deepEqual(item.down, ['11'])
  await action(ctx, 'test.vote', { ...vote, vote: 'down' })
  assert.deepEqual(item.down, [])
  await action(ctx, 'suggestion.resolve', { id, status: 'accepted', reason: 'Op vrijdag!' })
  assert.equal(item.reason, 'Op vrijdag!')
  await assert.rejects(action(ctx, 'test.vote', { ...vote, vote: 'up' }), /besloten/)
})

test('Een suggestie uit het kanaal krijgt knoppen en een uitkomst in het log', async () => {
  const ctx = fakeDiscord()
  const msg = { id: '300', channelId: '20', content: 'Spelavond?', author: { id: '10', username: 'Luna' } }
  await message(ctx, { ...msg, channelId: '21' })
  await message(ctx, { ...msg, author: { bot: true } })
  await message(ctx, msg)
  assert.equal(ctx.calls.length, 1)
  assert.equal(ctx.calls[0][2].reply.messageReference, '300')
  assert.equal(ctx.calls[0][2].components[0].components.length, 2)
  await interaction(ctx, event('bb:up:1'))
  assert.equal(ctx.calls[1][2].embeds[0].fields[0].value, '1')
  await action(ctx, 'suggestion.resolve', { id: '1', status: 'rejected' })
  assert.deepEqual(ctx.calls[2][2].components, [])
  assert.equal(ctx.calls[3][1], '22')
  assert.match(ctx.calls[3][2].embeds[0].title, /Afgewezen/)
})

test('Gelijktijdige stemmen blijven allebei bewaard bij een besluit', async () => {
  const ctx = fixture()
  const { id } = await action(ctx, 'test.suggest', { userId: '10', text: 'Nieuwe kanalen?' })
  await Promise.all([
    action(ctx, 'test.vote', { id, userId: '10', vote: 'up' }),
    action(ctx, 'test.vote', { id, userId: '11', vote: 'up' }),
    action(ctx, 'suggestion.resolve', { id, status: 'accepted' }),
  ])
  assert.deepEqual(ctx.state.suggestions[0].up, ['10', '11'])
  assert.equal(ctx.state.suggestions[0].status, 'accepted')
})

test('Beslissen via /uitkomst vereist rechten in het oorspronkelijke kanaal', async () => {
  const ctx = fakeDiscord()
  const slash = (commandName, options) => ({
    ...event(''),
    commandName,
    isChatInputCommand: () => true,
    options: { getString: (key) => options[key] },
  })
  await interaction(ctx, slash('suggestie', { tekst: 'Extra rol?' }))
  const decision = slash('uitkomst', { id: '1', status: 'accepted', reden: 'Goed plan' })
  decision.memberPermissions.add(PermissionFlagsBits.ManageMessages)
  const original = ctx.guild.channels.cache.get('20')
  original.permissionsFor = () => new PermissionsBitField()
  await assert.rejects(interaction(ctx, decision), /suggestiekanaal/)
  assert.equal(ctx.state.suggestions[0].status, 'open')
  original.permissionsFor = () => new PermissionsBitField(PermissionFlagsBits.ManageMessages)
  await interaction(ctx, decision)
  assert.equal(ctx.state.suggestions[0].reason, 'Goed plan')
})
