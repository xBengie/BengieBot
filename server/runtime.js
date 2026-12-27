import {
  ApplicationCommandType,
  Client,
  ChannelType,
  Events,
  GatewayIntentBits as Intent,
  MessageFlags,
} from 'discord.js'
import sharp from 'sharp'

const channelTypes = new Map([
  [ChannelType.GuildText, 'text'],
  [ChannelType.GuildAnnouncement, 'text'],
  [ChannelType.GuildVoice, 'voice'],
  [ChannelType.GuildCategory, 'category'],
])

function liveCatalog(guild) {
  const channels = [],
    roles = [],
    members = []
  let bots = 0
  if (!guild) return { channels, roles, members, count: 0, bots, icon: '', name: '' }
  for (const c of guild.channels.cache.values()) {
    const type = channelTypes.get(c.type)
    if (type) channels.push({ id: c.id, name: c.name, type })
  }
  for (const r of guild.roles.cache.values()) {
    if (r.id !== guild.id && !r.managed) {
      roles.push({ id: r.id, name: r.name, color: r.hexColor, editable: r.editable })
    }
  }
  for (const m of guild.members.cache.values()) {
    if (m.user.bot) bots++
    else
      members.push({
        id: m.id,
        name: m.displayName,
        username: m.user.username,
        avatar: m.displayAvatarURL({ size: 64 }),
      })
  }
  return {
    channels,
    roles,
    members,
    count: guild.memberCount,
    bots,
    name: guild.name,
    icon: guild.iconURL({ size: 128 }) ?? '',
  }
}

async function registerCommands(guild, modules) {
  const commands = modules.flatMap((m) => m.commands ?? [])
  if (!commands.length) return
  const current = await guild.commands.fetch()
  if (!current.size) return guild.commands.set(commands)
  // Only upsert our slash commands. Other guild commands of this app stay intact.
  for (const command of commands) {
    const old = current.find((c) => c.name === command.name && c.type === ApplicationCommandType.ChatInput)
    if (!old?.equals(command.toJSON())) await guild.commands.create(command)
  }
}

function describe(error, token) {
  if (error?.code === 50013 || error?.code === 50001) {
    return 'BengieBot mist toegang of rechten. Controleer het kanaal en de rolvolgorde.'
  }
  if (error?.code === 10007) return 'Dit lid is niet meer op de server.'
  if (error?.code === 10003) return 'Het gekozen kanaal bestaat niet meer.'
  if (error?.code === 50007) return 'Dit lid kan geen privéberichten van BengieBot ontvangen.'
  if (error?.code === 50035) return 'Discord heeft een veld geweigerd. Controleer de invoer.'
  if (
    error?.constructor === Error &&
    !error.code &&
    !error.message.includes(token) &&
    !error.message.includes('://')
  ) {
    return error.message.slice(0, 350)
  }
  return 'De actie is mislukt. Controleer de verbinding, instellingen en botrechten.'
}

async function interactionError(i, message) {
  if (!i.isRepliable()) return
  const reply = { content: message, allowedMentions: { parse: [] } }
  if (i.deferred && i.ephemeral && !i.replied) return i.editReply(reply)
  const method = i.replied || i.deferred ? 'followUp' : 'reply'
  return i[method]({ ...reply, flags: MessageFlags.Ephemeral })
}

function attachEvents(ctx, modules, client, guildId) {
  // A Discord application can be in several servers. Never share settings or
  // event data across servers, even while connecting or switching contexts.
  const active = () => ctx.client === client && ctx.guild?.id === guildId && !ctx.test
  const report = (event, err) => {
    const text = describe(err, client.token)
    if (active()) ctx.log('system', 'Discord (' + event + ') · ' + text, 'error')
    return text
  }
  function dispatch(handler, value) {
    for (const mod of modules) {
      if (mod[handler])
        Promise.resolve()
          .then(() => active() && mod[handler](ctx, value))
          .catch((e) => report(handler, e))
    }
  }
  client.on(Events.GuildMemberAdd, (member) => {
    if (!active() || member.guild.id !== guildId) return
    ctx.record('joins')
    dispatch('join', member)
  })
  client.on(Events.GuildMemberUpdate, (old, member) => {
    if (active() && member.guild.id === guildId && old.pending && !member.pending)
      dispatch('screened', member)
  })
  client.on(Events.GuildMemberRemove, (member) => {
    if (!active() || member.guild.id !== guildId) return
    ctx.record('leaves')
    dispatch('leave', member)
  })
  client.on(Events.InviteCreate, (invite) => {
    if (active() && invite.guild?.id === guildId) dispatch('inviteCreate', invite)
  })
  client.on(Events.MessageCreate, (message) => {
    if (!active() || message.guildId !== guildId || message.author.bot || message.webhookId || message.system)
      return
    ctx.record('messages')
    dispatch('message', message)
  })
  client.on(Events.InteractionCreate, async (interaction) => {
    if (!active() || interaction.guildId !== guildId || interaction.user.bot) return
    try {
      for (const mod of modules) {
        if (await mod.interaction?.(ctx, interaction)) return
      }
    } catch (error) {
      const message = report('interactie', error)
      await interactionError(interaction, message).catch((e) => report('antwoord', e))
    }
  })
  client.on(Events.Error, (error) => report('verbinding', error))
  client.on(Events.ShardError, (error) => report('netwerk', error))
}

const intentError =
  'Activeer Server Members Intent en Message Content Intent in het Discord Developer Portal.'
const tokenError = 'Discord heeft het bot-token geweigerd.'

export function createRuntime(ctx, modules, makeClient = (options) => new Client(options)) {
  let error = ''
  let connected = false
  // Only a successful read in this session permits an application edit.
  let description = null
  let cancel
  if (!ctx.test) ctx.catalog = () => liveCatalog(ctx.guild)

  function status() {
    const online = Boolean(connected && ctx.guild?.available && ctx.client?.isReady())
    return { online, error: online ? '' : error }
  }

  async function stop() {
    const client = ctx.client
    connected = false
    description = null
    ctx.guild = null
    ctx.client = null
    cancel?.()
    cancel = null
    await client?.destroy()
  }

  async function start(token, guildId) {
    if (ctx.test) throw new Error('Discord blijft uitgeschakeld in de testmodus.')
    if (ctx.client) throw new Error('BengieBot is al gestart.')
    if (typeof token !== 'string' || !token.trim() || !/^\d{1,20}$/.test(guildId)) {
      throw new Error('Vul het bot-token en het server-ID in.')
    }
    error = ''
    const client = makeClient({
      intents: [
        Intent.Guilds,
        Intent.GuildMembers,
        Intent.GuildInvites,
        Intent.GuildMessages,
        Intent.MessageContent,
      ],
      allowedMentions: { parse: [], repliedUser: false },
    })
    ctx.client = client
    attachEvents(ctx, modules, client, guildId)

    const ready = Promise.withResolvers()
    const timeout = setTimeout(
      () => ready.reject(new Error('Geen antwoord van Discord binnen 30 seconden.')),
      30_000,
    )
    cancel = () => ready.reject(new Error('Verbinding geannuleerd.'))
    client.once(Events.ClientReady, ready.resolve)
    client.on(Events.ShardDisconnect, (event) => {
      if (ctx.client !== client) return
      error =
        event.code === 4014
          ? intentError
          : event.code === 4004
            ? tokenError
            : 'De verbinding met Discord is verbroken.'
      if ([4004, 4014].includes(event.code)) ready.reject(new Error(error))
    })
    client.on(Events.GuildDelete, (guild) => {
      if (ctx.client === client && guild.id === guildId) {
        error = 'BengieBot is niet meer gekoppeld aan deze server.'
        ctx.guild = null
      }
    })
    try {
      await Promise.all([client.login(token), ready.promise])
      if (ctx.client !== client) return
      const guild = client.guilds.cache.get(guildId)
      if (!guild?.available)
        throw new Error('Server niet gevonden. Controleer het server-ID en nodig de bot uit.')
      ctx.guild = guild
      await registerCommands(guild, modules)
      try {
        await fetchDescription()
      } catch (err) {
        if (ctx.client !== client) return
        ctx.log('profile', err.message, 'warning')
      }
      if (guild.members.cache.size < guild.memberCount) {
        try {
          await guild.members.fetch({ time: 25_000 })
        } catch {
          ctx.log('system', 'Ledenlijst onvolledig. Controleer Server Members Intent.', 'warning')
        }
      }
      if (ctx.client !== client) return
      for (const mod of modules) {
        try {
          await mod.ready?.(ctx)
        } catch (err) {
          ctx.log('system', describe(err, client.token), 'error')
        }
      }
      if (ctx.client === client) connected = true
    } catch (err) {
      if (ctx.client !== client) return
      if (err?.code === 'TokenInvalid' || err?.status === 401) error = tokenError
      else if (/disallowed intents|4014/i.test(err?.message)) error = intentError
      else error = describe(err, token.replace(/^(Bot|Bearer)\s*/i, ''))
      await stop()
      throw new Error(error)
    } finally {
      clearTimeout(timeout)
      if (ctx.client === client) cancel = null
    }
  }

  async function fetchDescription() {
    const client = ctx.client
    if (ctx.test || !client) throw new Error('Verbind BengieBot eerst met Discord.')
    let text
    try {
      text = (await client.application.fetch()).description
      if (typeof text !== 'string' || text.length > 400) throw new Error()
    } catch {
      if (ctx.client === client) description = null
      throw new Error('Beschrijving niet opgehaald. Probeer het opnieuw bij Botprofiel.')
    }
    if (ctx.client !== client) throw new Error('De verbinding met Discord is gewijzigd.')
    const id = client.user.id
    const previous = ctx.state.profileSync
    const profile = ctx.state.config.profile
    // Follow edits in the Developer Portal, preserving a saved local draft for this bot.
    if (
      previous?.id !== id ||
      previous.description === undefined ||
      profile.description === undefined ||
      profile.description === previous.description
    )
      profile.description = text
    ctx.state.profileSync = { ...(previous?.id === id ? previous : {}), id, description: text }
    description = text
    ctx.save()
  }

  async function profile(options = {}) {
    if (!ctx.test && !status().online) throw new Error('Verbind BengieBot eerst met Discord.')
    const user = ctx.test ? { id: 'test' } : ctx.client.user
    const config = ctx.state.config.profile
    const previous = ctx.state.profileSync?.id === user.id ? ctx.state.profileSync : {}
    // A name or image edit alone must never publish a draft or clear an existing bio.
    const publish = !ctx.test && options.description !== undefined
    if (publish) {
      if (description === null) throw new Error('Haal de huidige beschrijving eerst op bij Botprofiel.')
      if (options.description !== config.description || options.previousDescription !== description)
        throw new Error('De beschrijving is gewijzigd. Controleer het profiel en probeer het opnieuw.')
      if (config.description !== description) {
        await fetchDescription()
        if (description !== options.previousDescription && description !== options.description)
          throw new Error(
            'De tekst op Discord is gewijzigd. Vergelijk je ontwerp met de nieuwe beschrijving.',
          )
      }
    }
    // Discord's image-data API accepts PNG data URIs. The dashboard stores WebP.
    const textOnly = publish && options.descriptionOnly === true
    const changes = {}
    if (!textOnly && config.name && config.name !== user.username) changes.username = config.name
    for (const key of textOnly ? [] : ['avatar', 'banner']) {
      if (config[key] === previous[key]) continue
      if (config[key]) {
        const [width, height] = key === 'avatar' ? [512, 512] : [1200, 480]
        const bytes = await sharp(ctx.file(config[key])).resize(width, height).png().toBuffer()
        changes[key] = 'data:image/png;base64,' + bytes.toString('base64')
      } else if (previous[key]) {
        // Never clear a preexisting live image on first sync.
        changes[key] = null
      }
    }
    if (ctx.test) return
    const updateUser = Object.keys(changes).length > 0
    if (updateUser) {
      try {
        await user.edit(changes)
      } catch (err) {
        throw new Error('Discord kon het botprofiel niet bijwerken. ' + describe(err, ctx.client?.token))
      }
      ctx.state.profileSync = {
        ...(ctx.state.profileSync?.id === user.id ? ctx.state.profileSync : {}),
        id: user.id,
        avatar: config.avatar,
        banner: config.banner,
      }
      ctx.save()
    }
    if (publish && config.description !== description) {
      try {
        const app = await ctx.client.application.edit({ description: config.description })
        if (app.description !== config.description) throw new Error()
      } catch {
        throw new Error(
          (updateUser ? 'De overige profielwijzigingen zijn toegepast. ' : '') +
            'Discord kon de beschrijving niet bijwerken. Je ontwerp blijft bewaard. Probeer het later opnieuw.',
        )
      }
      description = config.description
      ctx.state.profileSync.description = description
      ctx.save()
    }
  }

  return {
    start,
    stop,
    status,
    profile,
    fetchDescription,
    get description() {
      return description
    },
  }
}
