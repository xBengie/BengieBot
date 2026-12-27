import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  ButtonStyle,
  ChannelType,
  ComponentType,
  MessageFlags,
  OverwriteType,
  PermissionFlagsBits as Permissions,
  SlashCommandBuilder,
  TextInputStyle,
} from 'discord.js'
import { colorSchema, colorInt, embedSchema, idSchema } from './shared.js'
import { assertMemberRole } from './member-roles.js'

const optionalId = idSchema.or(z.literal(''))
const itemId = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/)
const line = (length) => z.string().trim().min(1).max(length)
const unique = (key) => (items) => new Set(items.map((item) => item[key])).size === items.length
const question = line(45)
const answer = line(1000)
const categorySchema = z.object({
  id: itemId,
  name: line(45),
  parentId: optionalId,
  questions: z.array(question).max(5),
  staffRoleIds: z.array(idSchema).max(90),
  tagRoleId: optionalId,
})
const panelShape = { enabled: z.boolean(), channelId: optionalId, embed: embedSchema }
const defaultAccent = '#f4df47'
const suggestionColors = { openColor: defaultAccent, acceptedColor: '#35b383', rejectedColor: '#dc525d' }
export const schemas = {
  tickets: z.object({
    ...panelShape,
    transcriptChannelId: optionalId,
    dm: z.boolean(),
    ticketColor: colorSchema.default(defaultAccent),
    categories: z
      .array(categorySchema)
      .max(25)
      .refine(unique('id'), 'Elke categorie moet een eigen ID hebben.'),
  }),
  roles: z.object({
    ...panelShape,
    options: z
      .array(z.object({ roleId: idSchema, label: line(80) }))
      .max(25)
      .refine(unique('roleId'), 'Je kunt een rol maar één keer toevoegen.'),
  }),
  embeds: z.object({
    enabled: z.boolean(),
    items: z
      .array(
        z.object({
          id: itemId,
          name: line(80),
          channelId: optionalId,
          embed: embedSchema,
        }),
      )
      .max(50)
      .refine(unique('id'), 'Elke embed moet een eigen ID hebben.'),
  }),
  suggestions: z.object({
    enabled: z.boolean(),
    channelId: optionalId,
    logChannelId: optionalId,
    openColor: colorSchema.default(suggestionColors.openColor),
    acceptedColor: colorSchema.default(suggestionColors.acceptedColor),
    rejectedColor: colorSchema.default(suggestionColors.rejectedColor),
  }),
}

function defaultEmbed(title, description) {
  return { title, description, color: defaultAccent, image: '', thumbnail: '', footer: '' }
}

export const defaults = {
  tickets: {
    enabled: true,
    channelId: '',
    transcriptChannelId: '',
    dm: true,
    ticketColor: defaultAccent,
    embed: defaultEmbed(
      'Hoe kunnen we je helpen?',
      'Kies een categorie om een privégesprek te starten met het team.',
    ),
    categories: [
      {
        id: 'support',
        name: 'Support',
        parentId: '',
        staffRoleIds: [],
        tagRoleId: '',
        questions: ['Waar kunnen we je mee helpen?'],
      },
    ],
  },
  roles: {
    enabled: true,
    channelId: '',
    options: [],
    embed: defaultEmbed(
      'Kies je rollen',
      'Klik op een rol om die te krijgen. Klik opnieuw om de rol te verwijderen.',
    ),
  },
  embeds: { enabled: true, items: [] },
  suggestions: { enabled: true, channelId: '', logChannelId: '', ...suggestionColors },
}

export const initial = {
  tickets: [],
  ticketSeq: 0,
  suggestions: [],
  suggestionSeq: 0,
  panels: {},
  testMemberRoles: {},
}

export const commands = [
  new SlashCommandBuilder()
    .setName('suggestie')
    .setDescription('Doe een voorstel voor de server.')
    .addStringOption((o) =>
      o.setName('tekst').setDescription('Jouw idee').setRequired(true).setMaxLength(2000),
    ),
  new SlashCommandBuilder()
    .setName('uitkomst')
    .setDescription('Neem een besluit over een suggestie.')
    .setDefaultMemberPermissions(Permissions.ManageMessages)
    .addStringOption((o) => o.setName('id').setDescription('Nummer van de suggestie').setRequired(true))
    .addStringOption((o) =>
      o
        .setName('status')
        .setDescription('Besluit')
        .setRequired(true)
        .addChoices({ name: 'Goedgekeurd', value: 'accepted' }, { name: 'Afgewezen', value: 'rejected' }),
    )
    .addStringOption((o) => o.setName('reden').setDescription('Toelichting').setMaxLength(1000)),
]

const noPings = { parse: [] }

function requireValue(value, message) {
  if (!value) throw new Error(message)
  return value
}

function enabled(ctx, key) {
  const config = ctx.state.config[key]
  requireValue(config.enabled, 'Deze module is uitgeschakeld.')
  return config
}

function result(ctx, key, message, data = {}) {
  ctx.log(key, message, 'success')
  return { message, ...data }
}

// Serialize concurrent votes and decisions for the same suggestion. Reject duplicate
// ticket button presses while a channel is already being created or archived.
const locks = new WeakMap()
async function exclusive(ctx, key, task, queue = false) {
  if (!locks.has(ctx)) locks.set(ctx, new Map())
  const active = locks.get(ctx)
  const pending = active.get(key)
  requireValue(!pending || queue, 'Deze actie wordt al uitgevoerd. Probeer het zo nog eens.')
  const current = pending ? pending.then(task, task) : task()
  active.set(key, current)
  try {
    return await current
  } finally {
    if (active.get(key) === current) active.delete(key)
  }
}

function memberForTest(ctx, userId) {
  const id = idSchema.parse(userId)
  return requireValue(
    ctx.catalog().members.find((m) => m.id === id),
    'Onbekend testlid.',
  )
}

function checkChannel(ctx, id, type = 'text') {
  const accepted =
    type === 'category' ? [ChannelType.GuildCategory] : [ChannelType.GuildText, ChannelType.GuildAnnouncement]
  // Avoid rebuilding the entire member catalog on every Discord interaction.
  const channel = ctx.test
    ? ctx.catalog().channels.find((c) => c.id === id)
    : ctx.guild.channels.cache.get(id)
  requireValue(
    channel && (ctx.test ? channel.type === type : accepted.includes(channel.type)),
    type === 'category' ? 'Kies een geldige Discord-categorie.' : 'Kies een geldig tekstkanaal.',
  )
  return channel
}

function button(id, label, style = ButtonStyle.Primary) {
  return { type: ComponentType.Button, custom_id: id, label, style }
}

function rows(buttons) {
  const result = []
  for (let i = 0; i < buttons.length; i += 5) {
    result.push({ type: ComponentType.ActionRow, components: buttons.slice(i, i + 5) })
  }
  return result
}

async function toggleRole(ctx, user, roleId, member) {
  const { options } = enabled(ctx, 'roles')
  const option = requireValue(
    options.find((o) => o.roleId === roleId),
    'Deze rol is niet meer beschikbaar.',
  )
  assertMemberRole(ctx, roleId)
  let added
  if (ctx.test) {
    const roles = new Set(ctx.state.testMemberRoles[user.id])
    added = !roles.delete(roleId)
    if (added) roles.add(roleId)
    ctx.state.testMemberRoles[user.id] = [...roles]
  } else {
    added = !member.roles.cache.has(roleId)
    if (added) await member.roles.add(roleId, 'Keuzerol via BengieBot')
    else await member.roles.remove(roleId, 'Keuzerol via BengieBot')
  }
  const message = 'Rol ' + option.label + (added ? ' toegevoegd.' : ' verwijderd.')
  ctx.log('roles', user.name + ' · ' + message, 'success')
  return { message, added }
}

function panelContent(ctx, key, item) {
  const server = ctx.test ? ctx.catalog() : { name: ctx.guild.name, count: ctx.guild.memberCount }
  const components = []
  if (key === 'tickets') {
    requireValue(item.categories.length, 'Maak eerst een ticketcategorie aan.')
    requireValue(item.transcriptChannelId, 'Kies eerst een transcriptkanaal.')
    checkChannel(ctx, item.transcriptChannelId)
    for (const cat of item.categories) validateCategory(ctx, cat)
    components.push(...rows(item.categories.map((c) => button('bb:open:' + c.id, c.name))))
  } else if (key === 'roles') {
    requireValue(item.options.length, 'Voeg eerst een keuzerol toe.')
    for (const option of item.options) assertMemberRole(ctx, option.roleId)
    components.push(
      ...rows(item.options.map((o) => button('bb:role:' + o.roleId, o.label, ButtonStyle.Secondary))),
    )
  }
  return {
    components,
    embeds: [ctx.embed(item.embed, { server: server.name, count: server.count })],
    files: ctx.files(item.embed),
    allowedMentions: noPings,
  }
}

function missingMessage(error) {
  return error.code === 10008 || error.code === 10003
}

async function deletePost(ctx, post) {
  if (ctx.test) return
  try {
    const channel = await ctx.guild.channels.fetch(post.channelId)
    await channel.messages.delete(post.messageId)
  } catch (error) {
    if (!missingMessage(error)) throw error
  }
}

async function editPost(ctx, post, payload) {
  if (ctx.test) return
  const channel = await ctx.guild.channels.fetch(post.channelId)
  return channel.messages.edit(post.messageId, { ...payload, attachments: [] })
}

async function updatePanel(ctx, ref, mode) {
  const [key, id] = ref.split(':')
  const config = ctx.state.config[key]
  const item = key === 'embeds' ? config.items.find((e) => e.id === id) : config
  const post = ctx.state.panels[ref]
  if (mode === 'remove' || (mode === 'sync' && !item)) {
    requireValue(post, 'Dit bericht is nog niet gepubliceerd.')
    await deletePost(ctx, post)
    delete ctx.state.panels[ref]
    return result(ctx, key, 'Het gepubliceerde bericht is verwijderd.')
  }
  if (mode === 'sync' && (!post || !config.enabled)) return
  enabled(ctx, key)
  requireValue(item, 'Deze embed bestaat niet meer.')
  const fingerprint = createHash('sha256').update(JSON.stringify(item)).digest('hex')
  if (mode === 'sync' && post.fingerprint === fingerprint) return
  const channel = checkChannel(ctx, item.channelId)
  const payload = panelContent(ctx, key, item)
  let messageId
  if (post?.channelId === channel.id) {
    try {
      await editPost(ctx, post, payload)
      messageId = post.messageId
    } catch (error) {
      if (!missingMessage(error)) throw error
      if (mode === 'sync') {
        delete ctx.state.panels[ref]
        ctx.log(key, 'Bericht ontbreekt in #' + channel.name + '. Publiceer het opnieuw.', 'warning')
        return
      }
    }
  }
  if (!messageId) {
    messageId = ctx.test ? String(Date.now()) : (await ctx.send(channel.id, payload)).id
    if (post && post.channelId !== channel.id) {
      try {
        await deletePost(ctx, post)
      } catch (error) {
        await deletePost(ctx, { channelId: channel.id, messageId })
        throw error
      }
    }
  }
  ctx.state.panels[ref] = { channelId: channel.id, messageId, fingerprint, updatedAt: Date.now() }
  return result(
    ctx,
    key,
    (post ? 'Bericht bijgewerkt in #' : 'Bericht geplaatst in #') + channel.name + '.',
    { messageId, embed: payload.embeds[0].toJSON(), components: payload.components },
  )
}

function renderMessage(message) {
  const body = [
    message.content,
    ...message.embeds.flatMap((e) => [
      e.title,
      e.description,
      ...e.fields.map((f) => f.name + ': ' + f.value),
      e.url,
      e.image?.url,
      e.thumbnail?.url,
      e.footer?.text,
    ]),
    ...message.attachments.map((a) => a.name + ' · ' + a.url),
    ...message.stickers.map((s) => '[Sticker: ' + s.name + ']'),
  ]
    .filter(Boolean)
    .join('\n')
  return (
    '[' +
    message.createdAt.toISOString() +
    '] ' +
    message.author.tag +
    ' (' +
    message.author.id +
    ')\n' +
    body +
    '\n'
  )
}

// Fetch newest first, keeping a stable cursor even while people are still typing.
async function history(channel) {
  const pages = []
  let before
  for (;;) {
    const messages = await channel.messages.fetch({ limit: 100, cache: false, before })
    pages.push([...messages.values()].reverse().map(renderMessage).join('\n'))
    if (messages.size < 100) break
    before = messages.last().id
  }
  return pages.reverse().join('\n')
}

function nextId(state, key, counter) {
  state[counter] = Math.max(state[counter] || 0, ...state[key].map((item) => Number(item.id))) + 1
  return String(state[counter])
}

function makeRoom(items, completedLimit) {
  // Retain every open item, pruning only completed history.
  let completed = 0
  for (let i = 0; i < items.length; i++) {
    if (items[i].status !== 'open' && ++completed > completedLimit) items.splice(i--, 1)
  }
  requireValue(items.length < completedLimit + 500, 'Rond eerst enkele openstaande verzoeken af.')
}

function category(ctx, id) {
  const config = enabled(ctx, 'tickets')
  const item = requireValue(
    config.categories.find((c) => c.id === id),
    'Deze categorie bestaat niet meer.',
  )
  validateCategory(ctx, item)
  return item
}

function validateCategory(ctx, cat) {
  if (cat.parentId) checkChannel(ctx, cat.parentId, 'category')
  for (const id of [...cat.staffRoleIds, cat.tagRoleId].filter(Boolean)) {
    const role = ctx.test ? ctx.catalog().roles.find((r) => r.id === id) : ctx.guild.roles.cache.get(id)
    requireValue(
      role && !role.managed && id !== ctx.guild?.id,
      'Kies geldige teamrollen bij ' + cat.name + '.',
    )
  }
}

function ticketPermissions(ctx, userId, staffRoleIds) {
  const allow = [
    Permissions.ViewChannel,
    Permissions.ReadMessageHistory,
    Permissions.SendMessages,
    Permissions.AttachFiles,
  ]
  return [
    { id: ctx.guild.id, type: OverwriteType.Role, deny: [Permissions.ViewChannel] },
    { id: ctx.client.user.id, type: OverwriteType.Member, allow: [...allow, Permissions.EmbedLinks] },
    { id: userId, type: OverwriteType.Member, allow },
    ...[...new Set(staffRoleIds)].map((id) => ({ id, type: OverwriteType.Role, allow })),
  ]
}

function ticketForm(cat) {
  const revision = createHash('sha256').update(JSON.stringify(cat)).digest('hex').slice(0, 16)
  return {
    custom_id: 'bb:form:' + cat.id + ':' + revision,
    title: cat.name,
    components: cat.questions.map((label, index) => ({
      type: ComponentType.Label,
      label,
      component: {
        type: ComponentType.TextInput,
        custom_id: 'q' + index,
        style: TextInputStyle.Paragraph,
        min_length: 1,
        max_length: 1000,
        required: true,
      },
    })),
  }
}

function ticketGreeting(ticket, tagRoleId, color) {
  const content = '<@' + ticket.userId + '>' + (tagRoleId ? ' <@&' + tagRoleId + '>' : '')
  return {
    content,
    allowedMentions: { parse: [], users: [ticket.userId], roles: tagRoleId ? [tagRoleId] : [] },
    embeds: [
      {
        color: colorInt(color),
        title: 'Ticket #' + ticket.id + ' · ' + ticket.categoryName,
        description: 'Het team helpt je hier zo snel mogelijk.',
        fields: ticket.questions.map((name, i) => ({ name, value: ticket.answers[i] })),
      },
    ],
    components: rows([button('bb:close:' + ticket.id, 'Ticket sluiten', ButtonStyle.Danger)]),
  }
}

async function openTicket(ctx, user, categoryId, answers) {
  const cat = category(ctx, categoryId)
  const config = ctx.state.config.tickets
  requireValue(config.transcriptChannelId, 'Kies eerst een transcriptkanaal.')
  checkChannel(ctx, config.transcriptChannelId)
  const values = z.array(answer).length(cat.questions.length).parse(answers)
  return exclusive(ctx, 'open:' + user.id, async () => {
    const tickets = ctx.state.tickets
    requireValue(
      tickets.filter((t) => t.userId === user.id && t.status === 'open').length < 3,
      'Sluit eerst één van je drie open tickets.',
    )
    makeRoom(tickets, 100)
    const id = nextId(ctx.state, 'tickets', 'ticketSeq')
    const ticket = {
      id,
      userId: user.id,
      username: user.name,
      categoryId,
      categoryName: cat.name,
      questions: [...cat.questions],
      answers: values,
      status: 'open',
      createdAt: Date.now(),
      staffRoleIds: [...cat.staffRoleIds],
    }
    const greeting = ticketGreeting(ticket, cat.tagRoleId, config.ticketColor)
    if (ctx.test) ticket.channelId = '9000' + id
    else {
      const channel = await ctx.guild.channels.create({
        type: ChannelType.GuildText,
        name: 'ticket-' + id.padStart(4, '0'),
        parent: cat.parentId || undefined,
        permissionOverwrites: ticketPermissions(ctx, user.id, cat.staffRoleIds),
        reason: 'Ticket #' + id + ' · ' + cat.name,
      })
      ticket.channelId = channel.id
      try {
        await channel.send(greeting)
      } catch (error) {
        await channel.delete('Ticket kon niet worden geopend')
        throw error
      }
    }
    tickets.unshift(ticket)
    const destination = ctx.test ? ' bij ' + cat.name : ' in <#' + ticket.channelId + '>'
    return result(ctx, 'tickets', 'Ticket #' + id + ' geopend' + destination + '.', {
      id,
      embed: greeting.embeds[0],
    })
  })
}

function ticketById(ctx, id) {
  const ticket = requireValue(
    ctx.state.tickets.find((t) => t.id === id),
    'Ticket niet gevonden.',
  )
  requireValue(ticket.status === 'open', 'Dit ticket is al gesloten.')
  return ticket
}

function transcriptHeader(ticket, closedAt) {
  return [
    'BengieBot · Ticket #' + ticket.id + ' · ' + ticket.categoryName,
    'Geopend door ' + ticket.username + ' (' + ticket.userId + ')',
    'Geopend op ' + new Date(ticket.createdAt).toISOString(),
    'Gesloten op ' + new Date(closedAt).toISOString(),
    ...ticket.questions.map((q, i) => '\n' + q + '\n' + ticket.answers[i]),
    '\nGesprek\n',
  ].join('\n')
}

// Keep each message below Discord's upload limit, with valid UTF-8 in every file.
function transcriptParts(ticket, transcript) {
  const buffer = Buffer.from(transcript)
  const parts = []
  for (let start = 0; start < buffer.length;) {
    let end = Math.min(start + 7 * 1024 * 1024, buffer.length)
    if (end < buffer.length) {
      const newline = buffer.lastIndexOf(10, end - 1)
      if (newline > start) end = newline + 1
      else while ((buffer[end] & 0xc0) === 0x80) end--
    }
    parts.push(buffer.subarray(start, end))
    start = end
  }
  return parts.map((attachment, i) => {
    const suffix = parts.length > 1 ? '-' + (i + 1) + '-van-' + parts.length : ''
    return {
      content: 'Transcript van ticket #' + ticket.id + ' · ' + ticket.categoryName,
      files: [{ attachment, name: 'ticket-' + ticket.id + suffix + '.txt' }],
      allowedMentions: noPings,
    }
  })
}

async function closeTicket(ctx, id) {
  return exclusive(ctx, 'ticket:' + id, async () => {
    const ticket = ticketById(ctx, id)
    const config = ctx.state.config.tickets
    requireValue(
      config.transcriptChannelId && config.transcriptChannelId !== ticket.channelId,
      'Kies eerst een geldig transcriptkanaal.',
    )
    const destination = checkChannel(ctx, config.transcriptChannelId)
    const closedAt = Date.now()
    let transcript = transcriptHeader(ticket, closedAt)
    let dmSent = false
    if (ctx.test) {
      transcript += 'Testmodus · Geen Discord-berichten opgehaald.'
      dmSent = config.dm
    } else {
      let channel
      try {
        channel = await ctx.guild.channels.fetch(ticket.channelId)
        requireValue(
          channel?.permissionsFor(ctx.client.user)?.has(Permissions.ReadMessageHistory),
          'Geen leesrechten voor de berichtgeschiedenis. Het ticket blijft open.',
        )
        transcript += await history(channel)
      } catch (error) {
        // A moderator may already have removed the channel manually.
        if (error.code !== 10003) throw error
        channel = null
        transcript += 'Het ticketkanaal was al verwijderd. Alleen de intake is beschikbaar.'
        ctx.log('tickets', 'Ticket #' + id + ' had geen kanaal meer. Alleen de intake is bewaard.', 'warning')
      }
      const parts = transcriptParts(ticket, transcript)
      // Do not delete the channel if archiving fails, even when DMs are enabled.
      // Discord.js mutates the attachment list on a payload during serialization.
      for (const part of parts) await ctx.send(config.transcriptChannelId, { ...part })
      if (config.dm) {
        try {
          const user = await ctx.client.users.fetch(ticket.userId)
          for (const part of parts) await user.send(part)
          dmSent = true
        } catch {
          ctx.log('tickets', 'De DM voor ticket #' + id + ' kon niet worden bezorgd.', 'warning')
        }
      }
      await channel?.delete('Ticket #' + id + ' gesloten en gearchiveerd')
    }
    const truncated = Buffer.byteLength(transcript) > 100_000
    const preview = truncated
      ? Buffer.from(transcript).subarray(0, 99_800).toString() +
        '\nVolledig transcript in #' +
        destination.name +
        '.'
      : transcript
    Object.assign(ticket, { status: 'closed', closedAt, dmSent, transcript: preview, truncated })
    const delivery = config.dm ? (dmSent ? ' en per DM' : ' (DM mislukt)') : ''
    return result(
      ctx,
      'tickets',
      'Ticket #' + id + ' gesloten. Transcript in #' + destination.name + delivery + '.',
      { transcript: preview, dmSent },
    )
  })
}

async function syncAccess(ctx, ticket) {
  const cat = ctx.state.config.tickets.categories.find((c) => c.id === ticket.categoryId)
  const roles = cat?.staffRoleIds || []
  if (JSON.stringify(roles) === JSON.stringify(ticket.staffRoleIds)) return
  if (!ctx.test) {
    if (cat) validateCategory(ctx, { ...cat, parentId: '', tagRoleId: '' })
    const channel = await ctx.guild.channels.fetch(ticket.channelId)
    await channel.permissionOverwrites.set(
      ticketPermissions(ctx, ticket.userId, roles),
      'Toegang gewijzigd via BengieBot',
    )
  }
  ticket.staffRoleIds = [...roles]
  ctx.save()
}

const outcomes = {
  open: 'Open voor stemmen',
  accepted: 'Goedgekeurd',
  rejected: 'Afgewezen',
}

function suggestionContent(ctx, item) {
  const color = ctx.state.config.suggestions[item.status + 'Color']
  const fields = [
    { name: 'Voor', value: String(item.up.length), inline: true },
    { name: 'Tegen', value: String(item.down.length), inline: true },
  ]
  if (item.reason) fields.push({ name: 'Toelichting', value: item.reason })
  return {
    embeds: [
      {
        color: colorInt(color),
        title: 'Suggestie #' + item.id + ' · ' + outcomes[item.status],
        description: item.text,
        fields,
        footer: { text: 'Door ' + item.username },
        timestamp: new Date(item.createdAt).toISOString(),
      },
    ],
    components:
      item.status === 'open'
        ? rows([
            button('bb:up:' + item.id, 'Voor', ButtonStyle.Success),
            button('bb:down:' + item.id, 'Tegen', ButtonStyle.Danger),
          ])
        : [],
    allowedMentions: noPings,
  }
}

async function suggest(ctx, user, text, sourceId) {
  const { channelId } = enabled(ctx, 'suggestions')
  checkChannel(ctx, channelId)
  const content = line(sourceId ? 4000 : 2000).parse(text)
  makeRoom(ctx.state.suggestions, 250)
  const id = nextId(ctx.state, 'suggestions', 'suggestionSeq')
  const item = {
    id,
    userId: user.id,
    username: user.name,
    text: content,
    createdAt: Date.now(),
    channelId,
    status: 'open',
    up: [],
    down: [],
  }
  const payload = suggestionContent(ctx, item)
  if (sourceId) payload.reply = { messageReference: sourceId, failIfNotExists: false }
  item.messageId = ctx.test ? '8000' + id : (await ctx.send(channelId, payload)).id
  ctx.state.suggestions.unshift(item)
  return result(ctx, 'suggestions', 'Suggestie #' + item.id + ' geplaatst.', { id, embed: payload.embeds[0] })
}

function openSuggestion(ctx, id) {
  enabled(ctx, 'suggestions')
  const item = requireValue(
    ctx.state.suggestions.find((s) => s.id === id),
    'Suggestie niet gevonden.',
  )
  requireValue(item.status === 'open', 'Over deze suggestie is al besloten.')
  return item
}

async function vote(ctx, userId, id, direction) {
  return exclusive(
    ctx,
    'suggestion:' + id,
    async () => {
      const item = openSuggestion(ctx, id)
      const undo = item[direction].includes(userId)
      const next = {
        ...item,
        up: item.up.filter((v) => v !== userId),
        down: item.down.filter((v) => v !== userId),
      }
      if (!undo) next[direction].push(userId)
      const content = suggestionContent(ctx, next)
      await editPost(ctx, item, content)
      Object.assign(item, next)
      ctx.save()
      return {
        message: undo ? 'Je stem is ingetrokken.' : 'Je stem is opgeslagen.',
        embed: content.embeds[0],
      }
    },
    true,
  )
}

async function resolveSuggestion(ctx, payload) {
  const { id, status, reason } = z
    .object({
      id: idSchema,
      status: z.enum(['accepted', 'rejected']),
      reason: z.string().trim().max(1000).default(''),
    })
    .parse(payload)
  return exclusive(
    ctx,
    'suggestion:' + id,
    async () => {
      const item = openSuggestion(ctx, id)
      const { logChannelId } = ctx.state.config.suggestions
      requireValue(logChannelId, 'Kies eerst een uitkomstkanaal.')
      checkChannel(ctx, logChannelId)
      const next = { ...item, status, reason, resolvedAt: Date.now() }
      const content = suggestionContent(ctx, next)
      try {
        await editPost(ctx, item, content)
      } catch (error) {
        // The proposal may have been deleted, but the decision still belongs in the log.
        if (!missingMessage(error)) throw error
      }
      if (!ctx.test) {
        try {
          await ctx.send(logChannelId, content)
        } catch (error) {
          await editPost(ctx, item, suggestionContent(ctx, item)).catch(() =>
            ctx.log('suggestions', 'Herstellen van suggestie #' + id + ' is mislukt.', 'error'),
          )
          throw error
        }
      }
      Object.assign(item, next)
      return result(ctx, 'suggestions', 'Suggestie #' + id + ' ' + outcomes[status].toLowerCase() + '.', {
        embed: content.embeds[0],
      })
    },
    true,
  )
}

export async function message(ctx, msg) {
  const config = ctx.state.config.suggestions
  if (
    !config.enabled ||
    msg.channelId !== config.channelId ||
    msg.author.bot ||
    msg.webhookId ||
    !msg.content.trim()
  )
    return
  await suggest(
    ctx,
    { id: msg.author.id, name: msg.member?.displayName || msg.author.username },
    msg.content,
    msg.id,
  )
}

function assertCanClose(ctx, i, id) {
  const ticket = ticketById(ctx, id)
  const category = ctx.state.config.tickets.categories.find((c) => c.id === ticket.categoryId)
  const staff = category?.staffRoleIds.some((role) => i.member.roles.cache.has(role))
  requireValue(
    i.channelId === ticket.channelId &&
      (ticket.userId === i.user.id || staff || i.memberPermissions.has(Permissions.ManageChannels)),
    'Je mag dit ticket niet sluiten.',
  )
}

async function privateAction(i, task) {
  await i.deferReply({ flags: MessageFlags.Ephemeral })
  const { message } = await task()
  await i.editReply({ content: message, allowedMentions: noPings })
}

export async function interaction(ctx, i) {
  const user = { id: i.user.id, name: i.member?.displayName || i.user.username }
  if (i.isChatInputCommand()) {
    if (i.commandName === 'suggestie') {
      await privateAction(i, () => suggest(ctx, user, i.options.getString('tekst')))
    } else if (i.commandName === 'uitkomst') {
      const id = i.options.getString('id')
      const item = openSuggestion(ctx, id)
      const source = ctx.guild.channels.cache.get(item.channelId)
      const allowed = source
        ? source.permissionsFor(i.member)?.has(Permissions.ManageMessages)
        : i.memberPermissions.has(Permissions.ManageGuild)
      requireValue(allowed, 'Je mag geen berichten beheren in het suggestiekanaal.')
      await privateAction(i, () =>
        resolveSuggestion(ctx, {
          id,
          status: i.options.getString('status'),
          reason: i.options.getString('reden') || '',
        }),
      )
    } else return false
    return true
  }
  if (!(i.isButton() || i.isModalSubmit()) || !i.customId.startsWith('bb:')) return false
  const [, type, id] = i.customId.split(':')
  switch (type) {
    case 'open': {
      const cat = category(ctx, id)
      if (cat.questions.length) await i.showModal(ticketForm(cat))
      else await privateAction(i, () => openTicket(ctx, user, id, []))
      break
    }
    case 'form': {
      const cat = category(ctx, id)
      requireValue(
        i.customId === ticketForm(cat).custom_id,
        'De categorie is gewijzigd. Open het ticketformulier opnieuw.',
      )
      const answers = cat.questions.map((_, idx) => i.fields.getTextInputValue('q' + idx))
      await privateAction(i, () => openTicket(ctx, user, id, answers))
      break
    }
    case 'close':
      assertCanClose(ctx, i, id)
      await i.reply({
        content: 'Het gesprek wordt gearchiveerd en het kanaal wordt verwijderd. Doorgaan?',
        components: rows([button('bb:confirm:' + id, 'Definitief sluiten', ButtonStyle.Danger)]),
        flags: MessageFlags.Ephemeral,
      })
      break
    case 'confirm':
      assertCanClose(ctx, i, id)
      await i.update({ content: 'Het transcript wordt opgeslagen…', components: [] })
      await closeTicket(ctx, id)
      break
    case 'role':
      await privateAction(i, () => toggleRole(ctx, user, id, i.member))
      break
    case 'up':
    case 'down':
      await privateAction(i, () => vote(ctx, user.id, id, type))
      break
    default:
      return false
  }
  return true
}

export async function action(ctx, type, payload) {
  switch (type) {
    case 'panel.publish':
    case 'panel.remove': {
      const key = z.enum(['tickets', 'roles', 'embeds']).parse(payload.key)
      const ref = key === 'embeds' ? key + ':' + itemId.parse(payload.id) : key
      return updatePanel(ctx, ref, type === 'panel.publish' ? 'publish' : 'remove')
    }
    case 'ticket.close':
      return closeTicket(ctx, idSchema.parse(payload.id))
    case 'suggestion.resolve':
      return resolveSuggestion(ctx, payload)
  }
  if (!ctx.test) return
  switch (type) {
    case 'test.ticket':
      return openTicket(
        ctx,
        memberForTest(ctx, payload.userId),
        itemId.parse(payload.categoryId),
        payload.answers,
      )
    case 'test.role':
      return toggleRole(ctx, memberForTest(ctx, payload.userId), idSchema.parse(payload.roleId))
    case 'test.suggest':
      return suggest(ctx, memberForTest(ctx, payload.userId), payload.text)
    case 'test.vote':
      return vote(
        ctx,
        memberForTest(ctx, payload.userId).id,
        idSchema.parse(payload.id),
        z.enum(['up', 'down']).parse(payload.vote),
      )
  }
}

// Reconcile previously published messages after edits or an interrupted save. Never
// post a new, unpublished configuration just because the bot starts up.
export async function changed(ctx, key) {
  if (!['roles', 'embeds', 'tickets'].includes(key) || (!ctx.test && !ctx.guild)) return
  const failures = []
  if (key === 'tickets') {
    for (const ticket of ctx.state.tickets.filter((t) => t.status === 'open')) {
      try {
        await syncAccess(ctx, ticket)
      } catch (error) {
        failures.push('Toegang tot ticket #' + ticket.id + ' kon niet worden bijgewerkt.')
      }
    }
  }
  for (const ref of Object.keys(ctx.state.panels)) {
    if (ref.split(':')[0] !== key) continue
    try {
      await updatePanel(ctx, ref, 'sync')
    } catch (error) {
      failures.push(
        error.constructor === Error ? error.message : 'Controleer de rechten voor het gepubliceerde bericht.',
      )
    }
  }
  if (failures.length) {
    const message = 'Instellingen bewaard, synchronisatie mislukt. ' + failures[0]
    ctx.log(key, message, 'error')
    throw new Error(message)
  }
}

export async function ready(ctx) {
  for (const key of ['tickets', 'roles', 'embeds']) {
    // changed() already logs what failed. Still attempt the other panels.
    await changed(ctx, key).catch(() => {})
  }
}
