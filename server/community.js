import { randomInt } from 'node:crypto'
import { ButtonStyle, ChannelType, ComponentType, MessageFlags, SlashCommandBuilder } from 'discord.js'
import { z } from 'zod'
import { colorInt, colorSchema, embedSchema, idSchema } from './shared.js'
import { assertMemberRole } from './member-roles.js'
import { channelAccess, rememberChannel } from './channel-access.js'

const optionalId = idSchema.or(z.literal(''))
const accent = '#f4df47'
const giveawayColors = {
  color: accent,
  successColor: '#28b77f',
  failureColor: '#e3923b',
  resultColor: accent,
}
const minimum = z.int().min(0).max(10_000)
const counter = z.object({
  channelId: optionalId,
  label: z.string().trim().min(1).max(88).includes('{count}', 'Gebruik {count} in elke kanaalnaam.'),
})
const giveawayConfig = z.object({
  enabled: z.boolean(),
  channelId: optionalId,
  minLevel: minimum,
  minInvites: minimum,
  color: colorSchema.default(giveawayColors.color),
  successColor: colorSchema.default(giveawayColors.successColor),
  failureColor: colorSchema.default(giveawayColors.failureColor),
  resultColor: colorSchema.default(giveawayColors.resultColor),
  duration: z.int().min(1).max(525_600),
  winners: z.int().min(1).max(20),
})
const launch = giveawayConfig
  .pick({
    channelId: true,
    minLevel: true,
    minInvites: true,
    duration: true,
    winners: true,
  })
  .partial()
  .extend({
    prize: z.string().trim().min(1, 'Geef een prijs op.').max(200),
  })
const counters = ['all', 'humans', 'bots']
const voiceName = z
  .string()
  .trim()
  .min(1, 'Vul een kanaalnaam in.')
  .max(100)
  .regex(/^[^\p{Cc}\u2028\u2029]+$/u, 'Gebruik één regel voor de kanaalnaam.')
const voiceOptions = z.strictObject({
  categoryId: optionalId.default(''),
  visibility: z.enum(['private', 'public']).default('private'),
})
const voicePayload = voiceOptions.extend({
  name: voiceName,
  userLimit: z.int().min(0).max(99).default(0),
})
const counterPayload = voiceOptions.extend({
  keys: z
    .array(z.enum(counters))
    .min(1)
    .max(counters.length)
    .refine((keys) => new Set(keys).size === keys.length, 'Kies elke teller maar één keer.'),
})
export const schemas = {
  welcome: z.object({ enabled: z.boolean(), channelId: optionalId, embed: embedSchema }),
  autorole: z.object({ enabled: z.boolean(), roleIds: z.array(idSchema).max(25) }),
  invites: z.object({ enabled: z.boolean(), channelId: optionalId, color: colorSchema.default(accent) }),
  levels: z.object({
    color: colorSchema.default(accent),
    enabled: z.boolean(),
    channelId: optionalId,
    xp: z.int().min(1).max(1000),
    cooldown: z.int().min(0).max(86_400),
    perLevel: z.int().min(1).max(100_000),
    rewards: z
      .array(
        z.object({
          level: z.int().min(1).max(10_000),
          name: z.string().trim().min(1).max(100),
          roleId: optionalId,
        }),
      )
      .max(50),
  }),
  stats: z
    .object({
      enabled: z.boolean(),
      all: counter,
      humans: counter,
      bots: counter,
    })
    .refine((c) => {
      const ids = counters.map((key) => c[key].channelId).filter(Boolean)
      return new Set(ids).size === ids.length
    }, 'Kies voor elke teller een ander spraakkanaal.'),
  giveaways: giveawayConfig,
}

export const defaults = {
  welcome: {
    enabled: true,
    channelId: '',
    embed: {
      title: 'Welkom bij {server}!',
      description: 'Hoi {user}, jij bent ons {count}e lid. Veel plezier!',
      color: accent,
      image: '',
      thumbnail: '',
      footer: 'BengieBot',
    },
  },
  autorole: { enabled: true, roleIds: [] },
  invites: { enabled: true, channelId: '', color: accent },
  levels: {
    color: accent,
    enabled: true,
    channelId: '',
    xp: 15,
    cooldown: 60,
    perLevel: 100,
    rewards: [{ level: 5, name: 'Actief', roleId: '' }],
  },
  stats: {
    enabled: true,
    all: { channelId: '', label: 'Alle leden: {count}' },
    humans: { channelId: '', label: 'Leden: {count}' },
    bots: { channelId: '', label: 'Bots: {count}' },
  },
  giveaways: {
    enabled: true,
    channelId: '',
    minLevel: 0,
    minInvites: 0,
    duration: 60,
    winners: 1,
    ...giveawayColors,
  },
}
export const initial = { members: {}, giveaways: [], testRoles: [], testChannels: [] }
export const commands = [
  new SlashCommandBuilder()
    .setName('level')
    .setDescription('Bekijk je chatlevel en de tien meest actieve leden.'),
  new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Bekijk je actieve uitnodigingen en de top tien.'),
]

const noPings = { parse: [] }

function requireEnabled(ctx, key) {
  if (!ctx.state.config[key].enabled) throw new Error('Zet deze module eerst aan.')
  if (!ctx.test && !ctx.guild) throw new Error('Verbind de bot eerst met Discord.')
}

function level(ctx, member) {
  return Math.floor((member?.xp ?? 0) / ctx.state.config.levels.perLevel)
}

function profile(ctx, member) {
  const { id, displayName } = member
  const entry = (ctx.state.members[id] ??= { id, xp: 0, invites: 0, invitedBy: '', lastXp: 0 })
  entry.name = displayName
  return entry
}

function testMember(ctx, id) {
  const member = ctx.catalog().members.find((m) => m.id === id)
  if (!member) throw new Error('Kies een bestaand testlid.')
  return { id, displayName: member.name, user: { id, username: member.name, bot: false } }
}

// Keep independent join handlers working if another channel or role is inaccessible.
async function attempt(ctx, key, task) {
  try {
    return await task()
  } catch (error) {
    ctx.log(key, error.message, 'error')
  }
}

// Discord doesn't send the invite code with GuildMemberAdd. Count a join only
// if the previous snapshot and the current one give a unique match.
function findInviter(previous, current) {
  if (!previous) return
  let inviter
  for (const [code, invite] of current) {
    const uses = previous.get(code)
    if (uses == null || !(invite.uses > uses)) continue
    if (inviter || invite.uses !== uses + 1 || !invite.inviter || invite.inviter.bot) return
    inviter = invite.inviter
  }
  return inviter
}

function draw(candidates, amount) {
  const pool = Array.from(new Set(candidates))
  const winners = []
  while (pool.length && winners.length < amount) {
    const index = randomInt(pool.length)
    winners.push(pool[index])
    pool[index] = pool.at(-1)
    pool.pop()
  }
  return winners
}

// Different members can reach the same milestone concurrently.
const creatingRoles = new WeakMap()

async function rewardRole(ctx, reward) {
  if (reward.roleId) return reward.roleId
  if (!creatingRoles.has(reward)) {
    const create = async () => {
      let role
      if (ctx.test) {
        if (ctx.state.testRoles.length >= 250) throw new Error('Het maximum van 250 testrollen is bereikt.')
        role = { id: String(randomInt(1e12, 1e13)), name: reward.name, color: '#7765ee', editable: true }
        ctx.state.testRoles.push(role)
      } else {
        role = await ctx.guild.roles.create({
          name: reward.name,
          permissions: [],
          reason: 'Beloning voor level ' + reward.level,
        })
      }
      reward.roleId = role.id
      ctx.log('levels', 'Levelrol ' + reward.name + ' aangemaakt.', 'success')
      return role.id
    }
    creatingRoles.set(
      reward,
      create().finally(() => creatingRoles.delete(reward)),
    )
  }
  return creatingRoles.get(reward)
}

async function grant(ctx, member, roleId, reason) {
  if (!ctx.test && member.roles.cache.has(roleId)) return false
  assertMemberRole(ctx, roleId)
  if (ctx.test) {
    const roles = (ctx.state.testMemberRoles[member.id] ??= [])
    if (roles.includes(roleId)) return false
    roles.push(roleId)
    ctx.save()
  } else {
    await member.roles.add(roleId, reason)
  }
  return true
}

async function awardLevels(ctx, member, currentLevel) {
  const { levels } = ctx.state.config
  const roles = []
  if (!levels.enabled || member.pending) return roles
  for (const reward of levels.rewards) {
    if (reward.level > currentLevel) continue
    await attempt(ctx, 'levels', async () => {
      const id = await rewardRole(ctx, reward)
      if (await grant(ctx, member, id, 'Beloning voor level ' + reward.level)) roles.push(id)
    })
  }
  return roles
}

export async function screened(ctx, member) {
  if (member.user.bot || member.pending) return []
  const { autorole } = ctx.state.config
  const roles = []
  if (autorole.enabled) {
    for (const id of autorole.roleIds) {
      if (await attempt(ctx, 'autorole', () => grant(ctx, member, id, 'Nieuwe deelnemer'))) roles.push(id)
    }
    if (roles.length)
      ctx.log(
        'autorole',
        member.displayName + ' kreeg ' + roles.length + ' automatische rol(len).',
        'success',
      )
  }
  return [...roles, ...(await awardLevels(ctx, member, level(ctx, ctx.state.members[member.id])))]
}

async function chat(ctx, member, count = 1) {
  const { levels } = ctx.state.config
  if (!levels.enabled || member.pending || member.user.bot) return
  const record = profile(ctx, member)
  const now = Date.now()
  if (!ctx.test && now - record.lastXp < levels.cooldown * 1000) return
  const before = level(ctx, record)
  record.xp += levels.xp * count
  record.lastXp = now
  const current = level(ctx, record)
  ctx.save()
  const roles = await awardLevels(ctx, member, current)
  if (current > before) {
    ctx.log('levels', member.displayName + ' bereikte level ' + current + '.', 'success')
    if (!ctx.test && levels.channelId) {
      await ctx.send(levels.channelId, {
        content: '🎉 <@' + member.id + '> heeft **level ' + current + '** bereikt!',
        allowedMentions: { users: [member.id] },
      })
    }
  }
  return {
    message: member.displayName + ' heeft ' + record.xp + ' XP (level ' + current + ').',
    xp: record.xp,
    level: current,
    roles,
  }
}

export async function message(ctx, msg) {
  if (!msg.member || msg.author.bot || msg.webhookId || msg.system) return
  return chat(ctx, msg.member)
}

const inviteSnapshots = new WeakMap()

function refreshInvites(ctx, baseline = false) {
  const { guild } = ctx
  if (ctx.test || !guild) return
  if (!inviteSnapshots.has(guild)) inviteSnapshots.set(guild, { queue: Promise.resolve() })
  const snapshot = inviteSnapshots.get(guild)
  // Serialize lookups so two joins can't both be attributed to the same increment.
  snapshot.queue = snapshot.queue.then(async () => {
    try {
      const current = await guild.invites.fetch({ cache: false })
      const inviter = baseline ? null : findInviter(snapshot.uses, current)
      snapshot.uses = new Map(Array.from(current, ([code, invite]) => [code, invite.uses]))
      return inviter
    } catch (error) {
      snapshot.uses = undefined
      ctx.log(
        'invites',
        'Uitnodigingen ophalen mislukt. Controleer Server beheren. ' + error.message,
        'error',
      )
    }
  })
  return snapshot.queue
}

export async function inviteCreate(ctx, invite) {
  if (!ctx.state.config.invites.enabled) return
  const snapshot = inviteSnapshots.get(ctx.guild)
  if (snapshot) {
    snapshot.queue = snapshot.queue.then(() => {
      if (!snapshot.uses?.has(invite.code)) snapshot.uses?.set(invite.code, invite.uses ?? 0)
    })
    await snapshot.queue
  }
}

async function trackJoin(ctx, member, testInviter) {
  const { invites } = ctx.state.config
  if (!invites.enabled) return
  const inviter = ctx.test ? testInviter : await refreshInvites(ctx)
  const record = profile(ctx, member)
  if (!record.invitedBy && inviter && inviter.id !== member.id) {
    const referrer = profile(ctx, {
      id: inviter.id,
      displayName: inviter.displayName || inviter.username,
    })
    referrer.invites++
    record.invitedBy = referrer.id
  }
  const owner = ctx.state.members[record.invitedBy]
  ctx.log(
    'invites',
    member.displayName +
      (owner ? ' kwam binnen via ' + owner.name + '.' : ' kwam binnen via een onbekende uitnodiging.'),
  )
  if (!ctx.test && invites.channelId) {
    await ctx.send(invites.channelId, {
      content:
        '📥 <@' +
        record.id +
        '> is lid geworden.' +
        (owner
          ? ' Via <@' + owner.id + '> (' + owner.invites + ' actieve invites).'
          : ' Uitnodiger onbekend.'),
      allowedMentions: noPings,
    })
  }
}

async function welcome(ctx, member) {
  const { welcome } = ctx.state.config
  if (!welcome.enabled || !welcome.channelId) return null
  const server = ctx.test ? ctx.catalog() : ctx.guild
  const embed = ctx.embed(welcome.embed, {
    user: '<@' + member.id + '>',
    username: member.user.username,
    count: ctx.test ? server.count + 1 : server.memberCount,
    server: server.name,
  })
  if (!ctx.test) {
    await ctx.send(welcome.channelId, {
      embeds: [embed],
      files: ctx.files(welcome.embed),
      allowedMentions: noPings,
    })
  }
  ctx.log('welcome', member.displayName + ' verwelkomd.', 'success')
  const preview = embed.toJSON()
  if (ctx.test) {
    for (const key of ['thumbnail', 'image']) {
      if (welcome.embed[key]) preview[key] = { url: welcome.embed[key] }
    }
  }
  return preview
}

export async function join(ctx, member, testInviter) {
  if (member.user.bot) return
  const [embed, roles] = await Promise.all([
    attempt(ctx, 'welcome', () => welcome(ctx, member)),
    screened(ctx, member),
    attempt(ctx, 'invites', () => trackJoin(ctx, member, testInviter)),
  ])
  return { message: member.displayName + ' is lid geworden.', roles, embed: embed ?? null }
}

function dropInvite(ctx, entry) {
  const owner = ctx.state.members[entry?.invitedBy]
  if (owner) owner.invites = Math.max(0, owner.invites - 1)
  if (entry) entry.invitedBy = ''
  return owner
}

export async function leave(ctx, member) {
  const owner = dropInvite(ctx, ctx.state.members[member.id])
  if (ctx.test) delete ctx.state.testMemberRoles[member.id]
  for (const g of ctx.state.giveaways) {
    if (g.result === null) g.participants = g.participants.filter((id) => id !== member.id)
  }
  ctx.save()
  const { invites } = ctx.state.config
  if (invites.enabled && owner) {
    ctx.log(
      'invites',
      member.displayName + ' vertrok. ' + owner.name + ' heeft nu ' + owner.invites + ' actieve invites.',
    )
    if (!ctx.test && invites.channelId) {
      await ctx.send(invites.channelId, {
        content:
          '📤 <@' +
          member.id +
          '> is vertrokken. <@' +
          owner.id +
          '> heeft nu ' +
          owner.invites +
          ' actieve invites.',
        allowedMentions: noPings,
      })
    }
  }
  return { message: member.displayName + ' heeft de server verlaten.' }
}

const updatedCounters = new WeakMap()
const partialWarning = 'De ledenlijst is onvolledig. Controleer Server Members Intent en verbind opnieuw.'

function partialMembers(ctx) {
  return !ctx.test && ctx.guild.members.cache.size < ctx.guild.memberCount
}

function counterName(label, key, { count, bots }) {
  const total = { all: count, humans: count - bots, bots }[key]
  return label.replaceAll('{count}', String(total)).slice(0, 100)
}

function checkVoiceAccess(ctx, categoryId) {
  if (!ctx.test && !ctx.guild) throw new Error('Verbind de bot eerst met Discord.')
  const me = ctx.guild?.members.me
  if (!ctx.test && !me?.permissions.has(['ViewChannel', 'Connect', 'ManageChannels', 'ManageRoles']))
    throw new Error('Geef de bot Kanalen bekijken, Verbinden, Kanalen beheren en Rollen beheren.')
  if (!categoryId) return
  const parent = ctx.test
    ? ctx.catalog().channels.find((c) => c.id === categoryId)
    : ctx.guild.channels.cache.get(categoryId)
  if (parent?.type !== (ctx.test ? 'category' : ChannelType.GuildCategory))
    throw new Error('Kies een bestaande Discord-categorie.')
  if (!ctx.test && !parent.permissionsFor(me)?.has(['ViewChannel', 'ManageChannels', 'ManageRoles']))
    throw new Error('De bot mag geen kanalen of rechten beheren in deze categorie.')
}

async function createVoice(ctx, { name, categoryId, userLimit = 0, visibility }, key) {
  const kind = key ? 'counter' : 'voice'
  let channel
  if (ctx.test) {
    const { channels } = ctx.catalog()
    if (channels.length >= 500) throw new Error('Het maximum van 500 testkanalen is bereikt.')
    let id
    do {
      id = String(randomInt(1e12, 1e13))
    } while (channels.some((c) => c.id === id))
    channel = { id, name, type: 'voice', categoryId, userLimit }
    ctx.state.testChannels ??= []
    ctx.state.testChannels.push(channel)
  } else {
    const permissionOverwrites = channelAccess(ctx, visibility, kind)
    if (key) {
      // A timeout may happen after Discord has created the channel. Record the
      // attempted name and category before posting so a retry can check for it.
      ctx.state.pendingCounters ??= {}
      ctx.state.pendingCounters[key] = { name, categoryId }
      ctx.save()
    }
    try {
      channel = await ctx.guild.channels.create({
        name,
        type: ChannelType.GuildVoice,
        userLimit,
        parent: categoryId || undefined,
        permissionOverwrites,
        reason: key ? 'BengieBot · serverstatistieken' : 'BengieBot · spraakkanaal',
      })
    } catch (error) {
      if (key && error.status >= 400 && error.status < 500) {
        delete ctx.state.pendingCounters[key]
        ctx.save()
      }
      throw new Error('Discord heeft de aanmaak niet bevestigd. Controleer de kanalen en botrechten.')
    }
    if (key) delete ctx.state.pendingCounters[key]
  }
  if (key) ctx.state.config.stats[key].channelId = channel.id
  rememberChannel(ctx, { id: channel.id, module: 'stats', kind, visibility })
  // Persist the link before creating the next channel in a batch.
  ctx.save()
  return {
    id: channel.id,
    name: channel.name,
    type: 'voice',
    categoryId,
    userLimit,
    visibility,
    ...(key && { key }),
  }
}

async function missingCounters(ctx, keys, catalog) {
  const { stats } = ctx.state.config
  const pending = ctx.state.pendingCounters ?? {}
  let channels = ctx.test ? new Map(catalog.channels.map((c) => [c.id, c])) : ctx.guild.channels.cache
  if (
    !ctx.test &&
    keys.some((key) => pending[key] || (stats[key].channelId && !channels.has(stats[key].channelId)))
  ) {
    try {
      channels = await ctx.guild.channels.fetch()
    } catch {
      throw new Error('Kon de bestaande kanalen niet controleren. Probeer het opnieuw.')
    }
  }
  return keys.filter((key) => {
    const channel = channels.get(stats[key].channelId)
    if (channel) {
      if (channel.type !== (ctx.test ? 'voice' : ChannelType.GuildVoice))
        throw new Error('Maak de ongeldige koppeling eerst leeg of kies een spraakkanaal.')
      return false
    }
    const attempt = pending[key]
    if (
      attempt &&
      [...channels.values()].some(
        (c) =>
          c.type === ChannelType.GuildVoice &&
          c.name === attempt.name &&
          (c.parentId ?? '') === attempt.categoryId,
      )
    )
      throw new Error(
        'Mogelijk is ‘' + attempt.name + '’ al aangemaakt. Controleer en koppel dit kanaal handmatig.',
      )
    return true
  })
}

const creatingCounters = new WeakSet()
async function createCounters(ctx, payload) {
  requireEnabled(ctx, 'stats')
  const { keys, ...options } = counterPayload.parse(payload)
  if (creatingCounters.has(ctx)) throw new Error('BengieBot maakt al tellerkanalen aan.')
  creatingCounters.add(ctx)
  const channels = []
  try {
    const catalog = ctx.catalog()
    const missing = await missingCounters(ctx, keys, catalog)
    if (!missing.length) return { message: 'De gekozen tellers zijn al gekoppeld.', channels }
    if (partialMembers(ctx) && missing.some((key) => key !== 'all')) throw new Error(partialWarning)
    checkVoiceAccess(ctx, options.categoryId)
    const plans = missing.map((key) => ({
      key,
      name: voiceName.parse(counterName(ctx.state.config.stats[key].label, key, catalog)),
    }))
    for (const { key, name } of plans) channels.push(await createVoice(ctx, { ...options, name }, key))
  } catch (error) {
    if (!channels.length) throw error
    const message = 'Al aangemaakt en gekoppeld: ' + channels.length + '. ' + error.message
    ctx.log('stats', message, 'warning')
    throw new Error(message)
  } finally {
    creatingCounters.delete(ctx)
  }
  const message = 'Tellerkanalen aangemaakt en gekoppeld: ' + channels.map((c) => c.name).join(' · ')
  ctx.log('stats', message, 'success')
  return { message, channels }
}

async function syncCounters(ctx, manual = false) {
  requireEnabled(ctx, 'stats')
  const { stats } = ctx.state.config
  const selected = counters.filter((key) => stats[key].channelId)
  if (!selected.length) {
    if (manual) throw new Error('Kies minstens één spraakkanaal.')
    return
  }
  if (partialMembers(ctx) && selected.some((key) => key !== 'all')) throw new Error(partialWarning)
  const catalog = ctx.catalog()
  const changes = []
  const failed = []
  for (const key of selected) {
    const { channelId, label } = stats[key]
    const ch = ctx.test
      ? catalog.channels.find((c) => c.id === channelId)
      : ctx.guild.channels.cache.get(channelId)
    if (ch?.type !== (ctx.test ? 'voice' : ChannelType.GuildVoice)) {
      failed.push(label)
      continue
    }
    const name = counterName(label, key, catalog)
    if (ch.name !== name) {
      if (ctx.test) {
        ctx.state.channelNames ??= {}
        ctx.state.channelNames[channelId] = name
      } else {
        try {
          await ch.setName(name, 'Serverstatistieken bijwerken')
        } catch {
          failed.push(label)
          continue
        }
      }
      changes.push({ id: channelId, name })
    }
  }
  if (failed.length)
    throw new Error(
      'Controleer de spraakkanalen en botrechten voor ' +
        failed.join(' · ') +
        '. Overige tellers bijgewerkt: ' +
        changes.length +
        '.',
    )
  const message = changes.length
    ? 'Tellers bijgewerkt: ' + changes.map((c) => c.name).join(' · ')
    : 'Alle tellers zijn actueel.'
  if (changes.length || manual) ctx.log('stats', message, 'success')
  return { message, channels: changes }
}

async function autoSync(ctx) {
  if (!ctx.state.config.stats.enabled || (!ctx.guild && !ctx.test)) return
  // Discord throttles channel renames. Coalesce joins/leaves into periodic refreshes.
  updatedCounters.set(ctx, Date.now())
  await attempt(ctx, 'stats', () => syncCounters(ctx))
}

export async function ready(ctx) {
  if (ctx.test) return
  // Reconcile departures missed while offline only if the cache is complete.
  if (!partialMembers(ctx)) {
    for (const entry of Object.values(ctx.state.members)) {
      if (entry.invitedBy && !ctx.guild.members.cache.has(entry.id)) dropInvite(ctx, entry)
    }
    ctx.save()
  }
  if (ctx.state.config.invites.enabled) await refreshInvites(ctx, true)
  await autoSync(ctx)
}

export async function changed(ctx, key, previous) {
  if (key === 'invites' && ctx.state.config.invites.enabled && !previous?.enabled) {
    await refreshInvites(ctx, true)
  }
  if (key === 'stats') {
    // A manually selected channel resolves an earlier unconfirmed creation.
    for (const k of Object.keys(ctx.state.pendingCounters ?? {}))
      if (
        ctx.state.config.stats[k]?.channelId &&
        ctx.state.config.stats[k].channelId !== previous?.[k]?.channelId
      )
        delete ctx.state.pendingCounters[k]
    await autoSync(ctx)
  }
  if (key === 'giveaways' && !ctx.test && ctx.guild && previous?.color !== ctx.state.config.giveaways.color) {
    for (const giveaway of ctx.state.giveaways) {
      if (giveaway.result !== null || giveaway.endsAt <= Date.now()) continue
      await attempt(ctx, key, async () => {
        const channel = ctx.guild.channels.cache.get(giveaway.channelId)
        if (!channel?.messages) throw new Error('Giveawaykanaal ontbreekt.')
        await channel.messages.edit(giveaway.messageId, giveawayPost(ctx, giveaway))
      })
    }
  }
}

const giveawayPrefix = 'giveaway:'

function requirements(ctx, giveaway, id) {
  const member = ctx.state.members[id]
  const needed = []
  if (level(ctx, member) < giveaway.minLevel) needed.push('level ' + giveaway.minLevel)
  if ((member?.invites ?? 0) < giveaway.minInvites) needed.push(giveaway.minInvites + ' actieve invite(s)')
  return needed
}

function giveawayPost(ctx, g) {
  const { color, resultColor } = ctx.state.config.giveaways
  const conditions = []
  if (g.minLevel) conditions.push('Level ' + g.minLevel + ' of hoger')
  if (g.minInvites) conditions.push('Minimaal ' + g.minInvites + ' actieve invite(s)')
  const description = ['**' + g.prize + '**']
  if (g.result === null) {
    description.push('Trekking <t:' + Math.floor(g.endsAt / 1000) + ':R> · ' + g.winners + ' winnaar(s)')
    description.push(
      conditions.length
        ? '**Voorwaarden**\n' + conditions.join('\n') + '\nBij deelname én bij de trekking.'
        : 'Iedereen kan meedoen.',
    )
  } else {
    description.push(
      g.result.length
        ? 'Gefeliciteerd ' + g.result.map((id) => '<@' + id + '>').join(', ') + '!'
        : 'Er waren geen geldige deelnemers.',
    )
  }
  return {
    embeds: [
      {
        title: g.result === null ? '🎁 Giveaway' : '🎉 Giveaway afgelopen',
        description: description.join('\n\n'),
        color: colorInt(g.result === null ? color : resultColor),
      },
    ],
    components:
      g.result === null
        ? [
            {
              type: ComponentType.ActionRow,
              components: [
                {
                  type: ComponentType.Button,
                  custom_id: giveawayPrefix + g.id,
                  label: 'Meedoen',
                  style: ButtonStyle.Primary,
                },
              ],
            },
          ]
        : [],
    allowedMentions: noPings,
  }
}

async function startGiveaway(ctx, payload) {
  requireEnabled(ctx, 'giveaways')
  const config = ctx.state.config.giveaways
  const { prize, channelId, duration, winners, minLevel, minInvites } = {
    ...config,
    ...launch.parse(payload),
  }
  const list = ctx.state.giveaways
  if (!ctx.catalog().channels.some((c) => c.id === channelId && c.type === 'text')) {
    throw new Error('Kies een tekstkanaal voor de giveaway.')
  }
  if (list.filter((g) => g.result === null).length >= 100) throw new Error('Er lopen al 100 giveaways.')
  const giveaway = {
    id: String(randomInt(1e13, 1e14)),
    prize,
    channelId,
    winners,
    minLevel,
    minInvites,
    createdAt: Date.now(),
    endsAt: Date.now() + duration * 60_000,
    participants: [],
    result: null,
  }
  const post = giveawayPost(ctx, giveaway)
  giveaway.messageId = ctx.test ? giveaway.id : (await ctx.send(channelId, post)).id
  list.unshift(giveaway)
  if (list.length > 200) {
    const removable = list.findLastIndex((g) => g.result !== null && !g.retryAt)
    if (removable !== -1) list.splice(removable, 1)
  }
  const message = 'Giveaway gestart: ' + prize
  ctx.log('giveaways', message, 'success')
  return { message, id: giveaway.id, embed: post.embeds[0] }
}

function participate(ctx, id, user) {
  const giveaway = ctx.state.giveaways.find((g) => g.id === id)
  const { enabled, successColor, failureColor } = ctx.state.config.giveaways
  function notice(ok, title, description) {
    return {
      ok,
      message: title + ' ' + description,
      embed: { title, description, color: colorInt(ok ? successColor : failureColor) },
    }
  }
  if (!enabled) return notice(false, 'Deelname gepauzeerd', 'Giveaways staan momenteel uit.')
  if (!giveaway || giveaway.result !== null || giveaway.endsAt <= Date.now()) {
    return notice(false, 'Giveaway afgelopen', 'Je kunt je niet meer aanmelden.')
  }
  if (giveaway.participants.includes(user.id))
    return notice(false, 'Je doet al mee!', 'Je hebt al een plek voor **' + giveaway.prize + '**.')
  const needed = requirements(ctx, giveaway, user.id)
  if (needed.length)
    return notice(
      false,
      'Nog niet genoeg',
      'Je hebt nog het volgende nodig om mee te doen: ' + needed.join(' en ') + '.',
    )
  giveaway.participants.push(user.id)
  ctx.log('giveaways', user.username + ' doet mee voor ' + giveaway.prize + '.')
  return notice(
    true,
    '🎉 Je doet mee!',
    'Je maakt kans op **' +
      giveaway.prize +
      '**.\nDe trekking is <t:' +
      Math.floor(giveaway.endsAt / 1000) +
      ':R>. Veel succes!',
  )
}

async function publishResult(ctx, g) {
  try {
    const channel = ctx.guild.channels.cache.get(g.channelId)
    if (!channel?.messages) throw new Error('Giveawaykanaal ontbreekt.')
    await channel.messages.edit(g.messageId, giveawayPost(ctx, g))
    delete g.retryAt
    ctx.save()
  } catch (error) {
    g.attempts = (g.attempts || 0) + 1
    if (g.attempts >= 5) delete g.retryAt
    else g.retryAt = Date.now() + 60_000 * g.attempts
    ctx.log(
      'giveaways',
      'Uitslag voor ' + g.prize + ' opgeslagen. Bericht bijwerken mislukt: ' + error.message,
      'error',
    )
    return false
  }
  return true
}

async function finishGiveaway(ctx, id) {
  const g = ctx.state.giveaways.find((g) => g.id === id)
  if (!g || g.result !== null) throw new Error('Geen lopende giveaway gevonden.')
  if (!ctx.test && !ctx.guild) throw new Error('Verbind de bot eerst met Discord.')
  if (partialMembers(ctx)) throw new Error('Trekking uitgesteld. ' + partialWarning)
  const pool = g.participants.filter((userId) => {
    if (!ctx.test && !ctx.guild.members.cache.has(userId)) return false
    return !requirements(ctx, g, userId).length
  })
  // Persist the draw before the edit so retries and restarts can't change winners.
  g.result = draw(pool, g.winners)
  g.endsAt = Math.min(g.endsAt, Date.now())
  if (!ctx.test) g.retryAt = Date.now() + 60_000
  const message = g.prize + ' afgelopen met ' + g.result.length + ' winnaar(s).'
  ctx.log('giveaways', message, 'success')
  if (!ctx.test && !(await publishResult(ctx, g)))
    return { message: message + ' Publiceren mislukt, zie activiteiten.' }
  return { message, embed: giveawayPost(ctx, g).embeds[0] }
}

export async function tick(ctx) {
  if (!ctx.test && !ctx.guild) return
  const now = Date.now()
  for (const giveaway of ctx.state.giveaways) {
    if (giveaway.result === null && giveaway.endsAt <= now) {
      if (partialMembers(ctx)) {
        if (!giveaway.waitingForMembers) {
          giveaway.waitingForMembers = true
          ctx.log('giveaways', 'Trekking uitgesteld. ' + partialWarning, 'warning')
        }
        continue
      }
      delete giveaway.waitingForMembers
      await finishGiveaway(ctx, giveaway.id)
    } else if (!ctx.test && giveaway.retryAt <= now) await publishResult(ctx, giveaway)
  }
  if (!ctx.test && now - (updatedCounters.get(ctx) || 0) >= 6 * 60_000) await autoSync(ctx)
}

function leaderboard(ctx, command, id) {
  const isLevel = command === 'level'
  const key = isLevel ? 'levels' : 'invites'
  requireEnabled(ctx, key)
  const metric = isLevel ? 'xp' : 'invites'
  const own = ctx.state.members[id]
  const score = (member) =>
    isLevel
      ? 'Level ' + level(ctx, member) + ' · ' + (member?.xp ?? 0) + ' XP'
      : (member?.invites ?? 0) + ' actieve invite(s)'
  const top = Object.values(ctx.state.members)
    .filter((m) => m[metric] > 0)
    .sort((a, b) => b[metric] - a[metric])
    .slice(0, 10)
  return {
    title: isLevel ? '🏆 Chatlevels' : '💌 Uitnodigingen',
    color: colorInt(ctx.state.config[key].color),
    description:
      '**Jij** · ' +
      score(own) +
      '\n\n**Top 10**\n' +
      (top.map((member, i) => i + 1 + '. <@' + member.id + '> · ' + score(member)).join('\n') ||
        'Nog geen gegevens.'),
  }
}

export async function interaction(ctx, i) {
  let embed
  if (i.isButton() && i.customId.startsWith(giveawayPrefix)) {
    embed = participate(ctx, i.customId.slice(giveawayPrefix.length), i.user).embed
  } else if (i.isChatInputCommand() && ['level', 'invites'].includes(i.commandName)) {
    embed = leaderboard(ctx, i.commandName, i.user.id)
  } else return false
  await i.reply({ embeds: [embed], allowedMentions: noPings, flags: MessageFlags.Ephemeral })
  return true
}

const memberPayload = z.object({ userId: idSchema })
const joinPayload = memberPayload.extend({ inviterId: optionalId.optional() })
const chatPayload = memberPayload.extend({ count: z.int().min(1).max(1000).default(1) })
const entryPayload = memberPayload.extend({ id: idSchema })

export async function action(ctx, type, payload) {
  switch (type) {
    case 'levels.roles': {
      requireEnabled(ctx, 'levels')
      const missing = ctx.state.config.levels.rewards.filter((r) => !r.roleId)
      for (const reward of missing) await rewardRole(ctx, reward)
      return {
        message: missing.length
          ? 'Levelrollen aangemaakt: ' + missing.length + '.'
          : 'Alle beloningen zijn al gekoppeld.',
      }
    }
    case 'stats.sync':
      return syncCounters(ctx, true)
    case 'stats.create':
      return createCounters(ctx, payload)
    case 'voice.create': {
      const options = voicePayload.parse(payload)
      checkVoiceAccess(ctx, options.categoryId)
      const channel = await createVoice(ctx, options)
      const message = 'Spraakkanaal ‘' + channel.name + '’ aangemaakt.'
      ctx.log('stats', message, 'success')
      return { message, channel }
    }
    case 'giveaways.start':
      return startGiveaway(ctx, payload)
    case 'giveaways.end':
      return finishGiveaway(ctx, idSchema.parse(payload.id))
  }
  if (!ctx.test) return
  switch (type) {
    case 'test.join': {
      const { userId, inviterId } = joinPayload.parse(payload)
      if (userId === inviterId) throw new Error('Een lid kan zichzelf niet uitnodigen.')
      return join(ctx, testMember(ctx, userId), inviterId ? testMember(ctx, inviterId) : undefined)
    }
    case 'test.leave':
      return leave(ctx, testMember(ctx, memberPayload.parse(payload).userId))
    case 'test.message': {
      requireEnabled(ctx, 'levels')
      const { userId, count } = chatPayload.parse(payload)
      return chat(ctx, testMember(ctx, userId), count)
    }
    case 'test.participate': {
      const { userId, id } = entryPayload.parse(payload)
      return participate(ctx, id, testMember(ctx, userId).user)
    }
  }
}
