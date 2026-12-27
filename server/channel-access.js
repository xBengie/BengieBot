import { ChannelType, OverwriteType, PermissionFlagsBits as P } from 'discord.js'
import { z } from 'zod'
import { idSchema } from './shared.js'

const protectedKinds = new Set(['log', 'category'])
const channelTypes = {
  voice: ChannelType.GuildVoice,
  counter: ChannelType.GuildVoice,
  text: ChannelType.GuildText,
}
const visibilitySchema = z.enum(['private', 'public'])
const changeSchema = z.object({ id: idSchema, visibility: visibilitySchema }).strict()

export function channelAccess(ctx, visibility, kind) {
  const hidden = visibilitySchema.parse(visibility) === 'private' || protectedKinds.has(kind)
  const bot = ctx.guild.members?.me?.id ?? ctx.client?.user?.id
  if (!bot || !ctx.guild.id) throw new Error('Controleer de verbinding met Discord.')
  const everyone = {
    id: ctx.guild.id,
    type: OverwriteType.Role,
    allow: hidden ? [] : [P.ViewChannel],
    deny: hidden ? [P.ViewChannel] : [],
  }
  const me = { id: bot, type: OverwriteType.Member, allow: [P.ViewChannel] }
  if (kind === 'voice' || kind === 'counter') me.allow.push(P.Connect)
  if (kind === 'counter') everyone.deny.push(P.Connect)
  return [everyone, me]
}

export function rememberChannel(ctx, { id, module, kind, visibility }) {
  ctx.state.managedChannels ??= {}
  ctx.state.managedChannels[idSchema.parse(id)] = {
    id,
    module,
    kind,
    visibility: protectedKinds.has(kind) ? 'private' : visibilitySchema.parse(visibility),
  }
}

// Limit writes to channels created by this installation. Never rewrite a whole
// permission list: only modify ViewChannel for the guild's @everyone overwrite.
export async function changeVisibility(ctx, input) {
  const { id, visibility } = changeSchema.parse(input)
  const record = ctx.state.managedChannels?.[id]
  if (!record || !Object.hasOwn(channelTypes, record.kind))
    throw new Error('Alleen gewone kanalen die BengieBot hier heeft gemaakt kun je openbaar of privé zetten.')
  if (ctx.test) {
    if (!ctx.state.testChannels?.some((ch) => ch.id === id))
      throw new Error('Dit testkanaal bestaat niet meer.')
  } else {
    const guild = ctx.guild
    const ch = await guild.channels.fetch(id, { force: true })
    if (!ch || ch.guildId !== guild.id || ch.type !== channelTypes[record.kind])
      throw new Error('Dit kanaal bestaat niet meer of het type is gewijzigd.')
    const me = guild.members.me
    if (!ch.permissionsFor(me)?.has([P.ManageRoles, P.ManageChannels, P.ViewChannel]))
      throw new Error('BengieBot mist rechten om de zichtbaarheid van dit kanaal te wijzigen.')
    // A regular channel might have been repurposed by an administrator.
    const { tickets, moderation, invites } = ctx.state.config
    const confidential = [tickets?.transcriptChannelId, moderation?.logChannelId, invites?.channelId]
    if (
      visibility === 'public' &&
      (confidential.includes(id) || ctx.state.tickets?.some((t) => t.channelId === id))
    )
      throw new Error('Dit kanaal bevat mogelijk privégegevens en kan hier niet openbaar worden gemaakt.')
    const rules = ch.permissionOverwrites.cache
    const botRule = rules.get(me.id)
    if (!botRule?.allow.has(P.ViewChannel))
      throw new Error('De bottoegang is gewijzigd. Controleer de kanaalrechten in Discord.')
    if (
      visibility === 'private' &&
      rules.some((r) => r.id !== me.id && r.id !== guild.id && r.allow.has(P.ViewChannel))
    )
      throw new Error('Andere rollen of leden hebben al aparte toegang. Controleer die eerst in Discord.')
    if (visibility === 'public' && record.kind === 'counter' && !rules.get(guild.id)?.deny.has(P.Connect))
      throw new Error(
        'De vergrendeling van deze teller is gewijzigd. Controleer de kanaalrechten in Discord.',
      )
    await ch.permissionOverwrites.edit(
      guild.id,
      { ViewChannel: visibility === 'public' },
      { reason: 'BengieBot · zichtbaarheid via dashboard' },
    )
  }
  record.visibility = visibility
  ctx.save()
  const message = visibility === 'public' ? 'Kanaal openbaar gemaakt.' : 'Kanaal op privé gezet.'
  ctx.log(record.module, message, 'success')
  return { message }
}
