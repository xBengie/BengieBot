import { ChannelType, PermissionFlagsBits as P } from 'discord.js'
import { z } from 'zod'
import { channelAccess, rememberChannel } from './channel-access.js'

const modules = [
  'welcome',
  'giveaways',
  'invites',
  'levels',
  'roles',
  'tickets',
  'suggestions',
  'moderation',
  'embeds',
]
const inputSchema = z
  .object({
    module: z.enum(modules),
    visibility: z.enum(['private', 'public']).default('private'),
  })
  .strict()
const running = new WeakSet()

function missing(ctx, module) {
  if (!modules.includes(module)) return []
  const config = ctx.state.config[module]
  if (!config?.enabled) return []
  const panels = ctx.state.panels ?? {}
  const jobs = []
  // Only an empty field is available. A missing Discord cache entry never
  // authorizes us to replace an ID or move a published panel on the next sync.
  function add(name, kind = 'text', field = 'channelId', items = [config]) {
    const targets = items.filter((item) => item[field] === '')
    if (targets.length) jobs.push({ name, kind, field, targets })
  }
  switch (module) {
    case 'welcome':
      add('welkom')
      break
    case 'giveaways':
      add('giveaways')
      break
    case 'invites':
      add('invite-log', 'log')
      break
    case 'levels':
      add('levels')
      break
    case 'roles':
      if (!panels.roles) add('kies-je-rollen')
      break
    case 'tickets':
      if (!panels.tickets) add('tickets')
      add('transcripten', 'log', 'transcriptChannelId')
      add('Support', 'category', 'parentId', config.categories)
      break
    case 'suggestions':
      add('suggesties')
      add('uitkomsten', 'text', 'logChannelId')
      break
    case 'moderation':
      add('mod-log', 'log', 'logChannelId')
      break
    case 'embeds':
      add(
        'info',
        'text',
        'channelId',
        config.items.filter((item) => !panels['embeds:' + item.id]),
      )
  }
  return jobs
}

export function planSetup(ctx, module) {
  return missing(ctx, module).map(({ name, kind, targets }) => ({ name, kind, count: targets.length }))
}

function simulate(ctx, name, kind) {
  const channels = (ctx.state.testChannels ??= [])
  const used = new Set([...(ctx.catalog?.().channels ?? []), ...channels].map((c) => c.id))
  let next = 1_000_000 + channels.length
  while (used.has(String(next))) next++
  const channel = { id: String(next), name, type: kind === 'category' ? 'category' : 'text' }
  channels.push(channel)
  return channel
}

async function checkAvailable(ctx, jobs) {
  if (!ctx.guild?.members?.me?.permissions?.has([P.ManageChannels, P.ViewChannel, P.ManageRoles]))
    throw new Error(
      'BengieBot heeft Kanalen beheren, Kanalen bekijken en Rollen beheren nodig om de kanalen en hun zichtbaarheid in te stellen.',
    )
  // A previous create may have reached Discord even if its response was lost.
  // Refresh once per action. A name match is never proof of ownership.
  const channels = await ctx.guild.channels.fetch()
  const normalize = (name) =>
    name
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '')
  for (const { name, kind } of jobs) {
    const types =
      kind === 'category'
        ? [ChannelType.GuildCategory]
        : [ChannelType.GuildText, ChannelType.GuildAnnouncement]
    for (const channel of channels.values()) {
      if (types.includes(channel?.type) && normalize(channel.name) === normalize(name))
        throw new Error(
          'Er bestaat al een kanaal met de naam ‘' +
            name +
            '’ of een vergelijkbare naam. Controleer de toegang en kies het bestaande kanaal in de instellingen of hernoem het in Discord.',
        )
    }
  }
}

async function create(ctx, name, kind, visibility) {
  if (ctx.test) return simulate(ctx, name, kind)
  return ctx.guild.channels.create({
    name,
    type: kind === 'category' ? ChannelType.GuildCategory : ChannelType.GuildText,
    permissionOverwrites: channelAccess(ctx, visibility, kind),
    reason: 'BengieBot · ontbrekende kanalen aanmaken via het dashboard',
  })
}

export async function setupModule(ctx, input) {
  const { module, visibility: requested } = inputSchema.parse(input)
  if (!ctx.state.config[module]?.enabled) throw new Error('Schakel de module eerst in.')
  if (running.has(ctx)) throw new Error('De bot is nog bezig met kanalen aanmaken.')
  const jobs = missing(ctx, module)
  if (!jobs.length) return { message: 'Er zijn geen ontbrekende kanalen om aan te maken.' }
  running.add(ctx)
  const created = []
  try {
    if (!ctx.test) await checkAvailable(ctx, jobs)
    for (const { name, kind, field, targets } of jobs) {
      const visibility = kind === 'text' ? requested : 'private'
      const channel = await create(ctx, name, kind, visibility)
      rememberChannel(ctx, { id: channel.id, module, kind, visibility })
      for (const item of targets) if (item[field] === '') item[field] = channel.id
      // Persist each successful link before asking Discord for another channel.
      await ctx.save()
      created.push(kind === 'category' ? name : '#' + name)
    }
    const message = 'Aangemaakt en gekoppeld · ' + created.join(', ') + '.'
    ctx.log(module, message, 'success')
    return { message }
  } catch (error) {
    if (created.length)
      ctx.log(module, 'Niet alles is gelukt. Al gekoppeld · ' + created.join(', ') + '.', 'warning')
    throw error
  } finally {
    running.delete(ctx)
  }
}
