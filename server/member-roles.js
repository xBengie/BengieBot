import { PermissionFlagsBits as Permissions } from 'discord.js'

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
