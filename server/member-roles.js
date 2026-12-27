import { randomInt } from 'node:crypto'
import { PermissionFlagsBits as Permissions } from 'discord.js'
import { z } from 'zod'
import { colorInt, colorSchema } from './shared.js'

const memberRole = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Geef de rol een naam.')
    .max(100)
    .regex(/^[^\p{Cc}\u2028\u2029]+$/u, 'Gebruik één regel voor de rolnaam.')
    .refine(
      (name) => !/@(?:everyone|here)\b/i.test(name.normalize('NFKC')),
      'Kies een naam zonder @everyone of @here.',
    ),
  color: colorSchema,
})
const roleKey = (name) => name.normalize('NFKC').trim().toLowerCase()
const creating = new WeakMap()

async function discordRoles(ctx) {
  if (!ctx.guild) throw new Error('Verbind de bot eerst met Discord.')
  if (!ctx.guild.members.me?.permissions.has(Permissions.ManageRoles))
    throw new Error('Geef BengieBot de bevoegdheid Rollen beheren.')
  try {
    // Include managed roles and roles created after the last gateway update.
    return [...(await ctx.guild.roles.fetch()).values()]
  } catch {
    throw new Error('BengieBot kon de bestaande rollen niet controleren. Probeer het opnieuw.')
  }
}

export async function createMemberRole(ctx, input) {
  const { name, color } = memberRole.parse(input)
  const key = roleKey(name)
  const pending = creating.get(ctx) ?? new Set()
  if (pending.has(key)) throw new Error('BengieBot maakt deze rol al aan.')
  creating.set(ctx, pending)
  pending.add(key)
  try {
    const roles = ctx.test ? ctx.catalog().roles : await discordRoles(ctx)
    if (roles.some((role) => roleKey(role.name) === key))
      throw new Error('Er bestaat al een rol met deze naam. Kies een andere naam.')

    const options = { name, permissions: [], mentionable: false, hoist: false }
    let roleId
    if (ctx.test) {
      if (roles.length >= 250) throw new Error('Het maximum van 250 testrollen is bereikt.')
      do {
        roleId = String(randomInt(1e12, 1e13))
      } while (roles.some((role) => role.id === roleId))
      ctx.state.testRoles.push({ ...options, id: roleId, color, editable: true })
      ctx.save()
    } else {
      try {
        const role = await ctx.guild.roles.create({
          ...options,
          colors: { primaryColor: colorInt(color) },
          reason: 'BengieBot · ledenrol via het dashboard',
        })
        roleId = role.id
      } catch {
        const message = 'Discord heeft de aanmaak niet bevestigd. Controleer de rollen en botrechten.'
        ctx.log('roles', message, 'warning')
        throw new Error(message)
      }
    }
    ctx.log('roles', 'Ledenrol aangemaakt · ' + roleId, 'success')
    return { message: 'Rol ‘' + name + '’ aangemaakt.', roleId }
  } finally {
    pending.delete(key)
  }
}

const elevated = [
  Permissions.Administrator,
  Permissions.ManageGuild,
  Permissions.ManageRoles,
  Permissions.ManageChannels,
  Permissions.KickMembers,
  Permissions.BanMembers,
  Permissions.ModerateMembers,
  Permissions.ManageWebhooks,
  Permissions.ManageMessages,
  Permissions.ManageThreads,
  Permissions.ManageGuildExpressions,
  Permissions.ManageEvents,
  Permissions.ViewAuditLog,
  Permissions.MentionEveryone,
  Permissions.ManageNicknames,
  Permissions.MoveMembers,
  Permissions.DeafenMembers,
  Permissions.MuteMembers,
]

// Check on each assignment. A previously harmless role may now grant staff access.
export function assertMemberRole(ctx, roleId) {
  const { tickets, dm } = ctx.state.config
  if (tickets?.categories?.some((c) => c.staffRoleIds.includes(roleId)) || dm?.roleIds?.includes(roleId)) {
    throw new Error('Je kunt geen teamrol aan leden uitdelen.')
  }
  if (ctx.test) {
    if (!ctx.catalog().roles.some((r) => r.id === roleId)) throw new Error('Deze rol bestaat niet meer.')
    return
  }
  const role = ctx.guild.roles.cache.get(roleId)
  if (!role || role.id === ctx.guild.id || role.managed || !role.editable) {
    throw new Error('Kies een rol die BengieBot mag beheren.')
  }
  const message = 'Rollen met beheerrechten kunnen niet aan leden worden uitgedeeld.'
  if (role.permissions.any(elevated)) throw new Error(message)
  for (const channel of ctx.guild.channels.cache.values()) {
    if (channel.permissionOverwrites?.cache.get(roleId)?.allow.any(elevated)) throw new Error(message)
  }
}
