import { randomUUID } from 'node:crypto'
import { ChannelType, MessageFlags, PermissionFlagsBits as Permission, SlashCommandBuilder } from 'discord.js'
import { z } from 'zod'
import { colorInt, colorSchema, idSchema } from './shared.js'

export const initial = { cases: [] }
const amount = z.int().min(1).max(100)
const enabled = z.boolean()
export const schemas = {
  moderation: z.object({
    enabled,
    logChannelId: idSchema.or(z.literal('')),
    warnDm: z.boolean(),
    warnColor: colorSchema.default('#e9a23b'),
    timeoutColor: colorSchema.default('#e9a23b'),
    kickColor: colorSchema.default('#f97316'),
    banColor: colorSchema.default('#ef4444'),
    purgeColor: colorSchema.default('#5865f2'),
  }),
  dm: z.object({ enabled, roleIds: z.array(idSchema).max(250) }),
  purge: z.object({ enabled, max: amount }),
}
export const defaults = {
  moderation: schemas.moderation.parse({ enabled: true, logChannelId: '', warnDm: true }),
  dm: { enabled: true, roleIds: [] },
  purge: { enabled: true, max: 100 },
}

const modTypes = {
  warn: { label: 'Waarschuwing', verb: 'Waarschuw', permission: Permission.ModerateMembers },
  timeout: { label: 'Time-out', verb: 'Geef een time-out aan', permission: Permission.ModerateMembers },
  kick: { label: 'Kick', verb: 'Verwijder', permission: Permission.KickMembers },
  ban: { label: 'Ban', verb: 'Verban', permission: Permission.BanMembers },
}
const maxMinutes = 28 * 24 * 60
const inputs = {
  moderate: z.object({
    type: z.enum(Object.keys(modTypes)),
    userId: idSchema,
    reason: z.string().trim().min(1).max(450),
    minutes: z.unknown().optional(),
  }),
  dm: z.object({ userId: idSchema, text: z.string().trim().min(1).max(2000) }),
  purge: z.object({ channelId: idSchema, amount }),
}

function command(name, description, permission) {
  const builder = new SlashCommandBuilder().setName(name).setDescription(description)
  if (permission) builder.setDefaultMemberPermissions(permission)
  return builder
}
const target = (option) => option.setName('lid').setDescription('Kies een serverlid').setRequired(true)
export const commands = [
  ...Object.entries(modTypes).map(([name, { verb, permission }]) => {
    const builder = command(name, verb + ' een serverlid.', permission).addUserOption(target)
    if (name === 'timeout') {
      builder.addIntegerOption((o) =>
        o
          .setName('minuten')
          .setDescription('Duur in minuten, maximaal 28 dagen')
          .setRequired(true)
          .setMinValue(1)
          .setMaxValue(maxMinutes),
      )
    }
    return builder.addStringOption((o) =>
      o
        .setName('reden')
        .setDescription('Reden voor de maatregel')
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(450),
    )
  }),
  // Additional DM roles are configurable at runtime, so enforce them at invocation.
  command('dm', 'Stuur als BengieBot een privébericht aan een serverlid.')
    .addUserOption(target)
    .addStringOption((o) =>
      o
        .setName('bericht')
        .setDescription('Privébericht')
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(2000),
    ),
  command('purge', 'Verwijder recente berichten uit een tekstkanaal.', Permission.ManageMessages)
    .addIntegerOption((o) =>
      o
        .setName('aantal')
        .setDescription('Aantal recente berichten om te controleren')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(100),
    )
    .addChannelOption((o) =>
      o
        .setName('kanaal')
        .setDescription('Standaard het huidige kanaal')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    ),
]

const privateMessage = { allowedMentions: { parse: [] } }

async function member(ctx, userId) {
  if (ctx.test) {
    const entry = ctx.catalog().members.find((m) => m.id === userId && !m.bot)
    if (!entry) throw new Error('Kies een geldig serverlid.')
    return { id: entry.id, displayName: entry.name }
  }
  const result = await ctx.guild.members.fetch({ user: userId, force: true })
  if (result.user.bot) throw new Error('Deze actie is alleen mogelijk voor menselijke leden.')
  return result
}

async function dm(ctx, { userId, text }, moderator) {
  const recipient = await member(ctx, userId)
  if (!ctx.test) {
    try {
      await recipient.send({ ...privateMessage, content: text })
    } catch (error) {
      if (error.code === 50007) throw new Error('Dit lid kan geen privéberichten van BengieBot ontvangen.')
      throw error
    }
  }
  const message =
    (ctx.test ? 'Privébericht gesimuleerd voor ' : 'Privébericht verstuurd aan ') +
    recipient.displayName +
    '.'
  ctx.log('dm', message + ' Door ' + moderator + '.', 'success')
  return { message }
}

async function record(ctx, data, message, warning = '') {
  const entry = { id: randomUUID(), at: Date.now(), ...data }
  const { cases, config } = ctx.state
  cases.unshift(entry)
  if (cases.length > 1000) cases.length = 1000
  ctx.save()

  const { logChannelId, enabled } = config.moderation
  if (enabled && logChannelId && !ctx.test) {
    const fields = [
      {
        name: entry.userId ? 'Lid' : 'Kanaal',
        value: entry.name + (entry.userId ? ' (' + entry.userId + ')' : ''),
      },
      { name: 'Door', value: entry.moderator },
      { name: 'Reden', value: entry.reason },
    ]
    if (entry.minutes) fields.push({ name: 'Duur', value: entry.minutes + ' minuten' })
    const kind = modTypes[entry.type]
    try {
      await ctx.send(logChannelId, {
        ...privateMessage,
        embeds: [
          {
            title: kind?.label ?? 'Berichten verwijderd',
            fields,
            color: colorInt(config.moderation[entry.type + 'Color']),
            timestamp: new Date(entry.at).toISOString(),
          },
        ],
      })
    } catch {
      // The action already succeeded. Do not have the operator repeat it.
      warning += ' Het logkanaal is niet bereikbaar.'
    }
  }
  const result = (ctx.test ? 'Simulatie · ' : '') + message + warning
  ctx.log(entry.type === 'purge' ? 'purge' : 'moderation', result, warning ? 'warning' : 'success')
  return { message: result, case: entry }
}

async function moderate(ctx, { userId, type, minutes, reason }, moderator, actor) {
  if (type !== 'timeout') minutes = 0
  else if (!Number.isInteger(minutes) || minutes < 1 || minutes > maxMinutes) {
    throw new Error('Geef een duur van 1 tot 40.320 minuten op.')
  }
  if (actor?.id === userId) throw new Error('Je kunt jezelf geen maatregel opleggen.')
  const recipient = await member(ctx, userId)
  const name = recipient.displayName
  let warning = ''
  if (!ctx.test) {
    if (
      recipient.id === ctx.guild.ownerId ||
      (actor &&
        actor.id !== ctx.guild.ownerId &&
        actor.roles.highest.comparePositionTo(recipient.roles.highest) <= 0)
    ) {
      throw new Error('Je kunt alleen leden met een lagere rol modereren.')
    }
    const capable = { warn: 'manageable', timeout: 'moderatable', kick: 'kickable', ban: 'bannable' }
    if (!recipient[capable[type]]) {
      throw new Error('BengieBot kan dit lid niet modereren. Controleer de botrechten en rolvolgorde.')
    }
    const auditReason = (moderator + ' • ' + reason).slice(0, 512)
    if (type === 'timeout') await recipient.timeout(minutes * 60_000, auditReason)
    if (type === 'kick') await recipient.kick(auditReason)
    if (type === 'ban') await recipient.ban({ reason: auditReason })
    if (type === 'warn' && ctx.state.config.moderation.warnDm) {
      try {
        await recipient.send({
          ...privateMessage,
          embeds: [
            {
              title: 'Waarschuwing van ' + ctx.guild.name,
              description: reason,
              color: colorInt(ctx.state.config.moderation.warnColor),
            },
          ],
        })
      } catch {
        warning = ' Waarschuwing geregistreerd, maar het privébericht is niet bezorgd.'
      }
    }
  }
  return record(
    ctx,
    { type, userId, name, reason, minutes, moderator },
    modTypes[type].label + ' voor ' + name + (minutes ? ' (' + minutes + ' min)' : '') + '.',
    warning,
  )
}

async function purge(ctx, { channelId, amount }, moderator, actor) {
  const max = ctx.state.config.purge.max
  if (amount > max) throw new Error('Per keer kun je maximaal ' + max + ' berichten verwijderen.')
  let channel
  let deleted = amount
  if (ctx.test) {
    channel = ctx.catalog().channels.find((c) => c.id === channelId && c.type === 'text')
    if (!channel) throw new Error('Kies een tekstkanaal.')
  } else {
    channel = ctx.guild.channels.cache.get(channelId)
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
      throw new Error('Kies een tekstkanaal van deze server.')
    }
    const required = [Permission.ViewChannel, Permission.ReadMessageHistory, Permission.ManageMessages]
    if (actor && !channel.permissionsFor(actor)?.has(required)) {
      throw new Error('Je mag geen berichten beheren in het gekozen kanaal.')
    }
    if (!channel.permissionsFor(ctx.guild.members.me)?.has(required)) {
      throw new Error('BengieBot mist lees- of beheerrechten in dit kanaal.')
    }
    const recent = await channel.messages.fetch({ limit: amount })
    const removed = await channel.bulkDelete(
      recent.filter((message) => !message.pinned && message.deletable),
      true,
    )
    deleted = removed.size
  }
  const name = '#' + channel.name
  const reason = deleted + ' van ' + amount + ' berichten verwijderd'
  return record(
    ctx,
    { type: 'purge', userId: '', name, reason, minutes: 0, moderator },
    reason + ' in ' + name + '.',
  )
}

async function execute(ctx, type, payload, actor, adminName) {
  const key = type === 'moderate' ? 'moderation' : type
  const config = ctx.state.config[key]
  if (!config.enabled) throw new Error('Deze module staat uit.')
  if (!ctx.test && !ctx.guild) throw new Error('Verbind BengieBot eerst met Discord.')
  const result = inputs[type].safeParse(payload)
  if (!result.success) throw new Error('Controleer de ingevulde velden en probeer het opnieuw.')
  const input = result.data
  if (actor) {
    const permission = type === 'moderate' ? modTypes[input.type].permission : Permission.ManageGuild
    if (
      type !== 'purge' &&
      !actor.permissions.has(permission) &&
      !(type === 'dm' && config.roleIds.some((id) => actor.roles.cache.has(id)))
    ) {
      throw new Error('Je hebt onvoldoende rechten voor dit commando.')
    }
  }
  const moderator = actor
    ? actor.user.username + ' (' + actor.id + ')'
    : adminName
      ? 'Webinterface · ' + adminName
      : 'Webinterface'
  if (type === 'dm') return dm(ctx, input, moderator)
  if (type === 'purge') return purge(ctx, input, moderator, actor)
  return moderate(ctx, input, moderator, actor)
}

export async function action(ctx, type, payload, adminName) {
  if (Object.hasOwn(inputs, type)) return execute(ctx, type, payload, null, adminName)
}

export async function interaction(ctx, i) {
  if (!i.isChatInputCommand() || !commands.some((c) => c.name === i.commandName)) return
  if (!i.inCachedGuild() || !i.member) throw new Error('Dit commando werkt alleen op de gekoppelde server.')
  await i.deferReply({ flags: MessageFlags.Ephemeral })
  const { commandName, options } = i
  let result
  if (commandName === 'purge') {
    result = await execute(
      ctx,
      'purge',
      {
        channelId: options.getChannel('kanaal')?.id ?? i.channelId,
        amount: options.getInteger('aantal', true),
      },
      i.member,
    )
  } else {
    const userId = options.getUser('lid', true).id
    result =
      commandName === 'dm'
        ? await execute(ctx, 'dm', { userId, text: options.getString('bericht', true) }, i.member)
        : await execute(
            ctx,
            'moderate',
            {
              userId,
              type: commandName,
              reason: options.getString('reden', true),
              minutes: options.getInteger('minuten'),
            },
            i.member,
          )
  }
  await i.editReply({ ...privateMessage, content: result.message })
  return true
}
