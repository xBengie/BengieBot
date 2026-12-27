import { PermissionFlagsBits } from 'discord.js'

const maxUint64 = (1n << 64n) - 1n
const management = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild

export function isDiscordId(value) {
  return typeof value === 'string' && /^[1-9]\d{14,19}$/.test(value) && BigInt(value) <= maxUint64
}

function isActiveMember(member, userId) {
  if (member?.user?.id !== userId || member.user.bot || member.user.system || member.pending) return false
  const until = member.communication_disabled_until
  if (until != null && !(typeof until === 'string' && Date.parse(until) <= Date.now())) return false
  return Array.isArray(member.roles) && member.roles.every(isDiscordId)
}

function canManage(guild, guildId, member) {
  if (
    guild?.id !== guildId ||
    guild.unavailable ||
    !isDiscordId(guild.owner_id) ||
    !Array.isArray(guild.roles)
  )
    return false
  const roles = new Map()
  for (const role of guild.roles) {
    if (!isDiscordId(role?.id) || roles.has(role.id)) return false
    if (typeof role.permissions !== 'string' || !/^\d{1,20}$/.test(role.permissions)) return false
    const bits = BigInt(role.permissions)
    if (bits > maxUint64) return false
    roles.set(role.id, bits)
  }
  // @everyone has the guild ID and is implicit in every membership.
  let permissions = 0n
  for (const id of [guildId, ...member.roles]) {
    // A role may have disappeared between requests. Never grant access on partial data.
    if (!roles.has(id)) return false
    permissions |= roles.get(id)
  }
  return guild.owner_id === member.user.id || (permissions & management) !== 0n
}

export function guildVerifier(guildId, token) {
  let inFlight = 0
  let retryAfter = 0
  async function get(path, signal) {
    const response = await fetch('https://discord.com/api/v10/guilds/' + guildId + path, {
      method: 'GET',
      headers: { Authorization: 'Bot ' + token },
      redirect: 'error',
      signal,
    })
    if (!response.ok) {
      await response.body?.cancel()
      if (response.status === 404) return null
      if (response.status === 429) {
        const delay = Math.max(1, Number(response.headers.get('retry-after')) || 5)
        retryAfter = Date.now() + delay * 1000
      }
      throw new Error('Controle van Discord-rechten mislukt.')
    }
    return response.json()
  }

  return async (userId) => {
    if (!isDiscordId(userId) || !isDiscordId(guildId) || !token) return false
    if (inFlight >= 8 || Date.now() < retryAfter) throw new Error('Discord-controle tijdelijk bezet.')
    inFlight++
    try {
      const signal = AbortSignal.timeout(7000)
      const member = await get('/members/' + userId, signal)
      if (!isActiveMember(member, userId)) return false
      return canManage(await get('', signal), guildId, member)
    } finally {
      inFlight--
    }
  }
}
