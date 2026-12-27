import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PermissionsBitField } from 'discord.js'
import { createMemberRole } from '../server/member-roles.js'
import { mockCatalog } from '../server/demo.js'

const input = { name: ' Spelers ', color: '#A040fF' }

function simulator() {
  const state = {
    testRoles: [],
    testMemberRoles: {},
    channelNames: {},
    config: { autorole: { roleIds: [] } },
  }
  return {
    state,
    test: true,
    logs: [],
    saves: 0,
    catalog: () => mockCatalog(state),
    log(...args) {
      this.logs.push(args)
    },
    save() {
      this.saves++
    },
  }
}

function gateway() {
  const roles = new Map()
  const calls = []
  const guild = {
    members: { me: { permissions: new PermissionsBitField('ManageRoles') } },
    roles: {
      cache: new Map(),
      fetch: async () => roles,
      async create(options) {
        calls.push(options)
        const role = { ...options, id: String(100 + roles.size) }
        roles.set(role.id, role)
        return role
      },
    },
  }
  return { ctx: { ...simulator(), test: false, guild }, roles, calls }
}

test('De simulator bewaart de nieuwe rol zonder koppelingen, toewijzingen of extra rechten', async () => {
  const ctx = simulator()
  const { message, roleId } = await createMemberRole(ctx, input)
  assert.match(message, /Spelers/)
  assert.match(roleId, /^\d{1,20}$/)
  assert.deepEqual(
    ctx.catalog().roles.find((r) => r.id === roleId),
    {
      id: roleId,
      name: 'Spelers',
      color: input.color,
      editable: true,
      permissions: [],
      mentionable: false,
      hoist: false,
    },
  )
  assert.deepEqual(ctx.state.testMemberRoles, {})
  assert.deepEqual(ctx.state.config.autorole.roleIds, [])
  assert.equal(ctx.saves, 1)
  assert.equal(ctx.logs[0][0], 'roles')
  assert.equal(ctx.logs[0][2], 'success')
  await assert.rejects(createMemberRole(ctx, { ...input, name: 'spelers' }), /bestaat al/)
  await assert.rejects(createMemberRole(ctx, { ...input, name: ' LID ' }), /bestaat al/)
  assert.equal(ctx.state.testRoles.length, 1)
})

test('Alleen een geldige naam van 1–100 tekens en een volledige hexkleur zijn toegestaan', async () => {
  const ctx = simulator()
  for (const bad of [
    { name: '' },
    { name: '  ' },
    { name: 'x'.repeat(101) },
    { name: 'a\nb' },
    { name: ' @EVERYONE ' },
    { name: '@Here' },
    { name: 'Team @everyone' },
    { color: '#acc' },
    { color: '123456' },
    { color: '#fffzzz' },
    { color: undefined },
    { permissions: ['Administrator'] },
    { mentionable: true },
    { hoist: true },
    { userId: '123' },
  ])
    await assert.rejects(createMemberRole(ctx, { ...input, ...bad }))
  assert.equal(ctx.state.testRoles.length, 0)
  await createMemberRole(ctx, { name: 'x', color: '#000000' })
  await createMemberRole(ctx, { name: 'x'.repeat(100), color: '#ffffff' })
  while (ctx.catalog().roles.length < 250) ctx.state.testRoles.push({ name: 'Bestaande rol' })
  await assert.rejects(createMemberRole(ctx, input), /250/)
})

test('Discord ontvangt alleen de ledenrol met de ingestelde primaire kleur en nul permissies', async () => {
  const { ctx, calls } = gateway()
  const { roleId } = await createMemberRole(ctx, input)
  assert.equal(roleId, '100')
  assert.deepEqual(calls, [
    {
      name: 'Spelers',
      permissions: [],
      mentionable: false,
      hoist: false,
      colors: { primaryColor: 0xa040ff },
      reason: 'BengieBot · ledenrol via het dashboard',
    },
  ])
  assert.deepEqual(ctx.state.testRoles, [])
  assert.deepEqual(ctx.state.config.autorole.roleIds, [])
  assert.deepEqual(ctx.state.testMemberRoles, {})
  await assert.rejects(createMemberRole(ctx, { name: 'SPELERS', color: '#FFFFFF' }), /bestaat al/)
  assert.equal(calls.length, 1)
})

test('Bij ontbrekende rechten, onzekere rollenlijst of gelijknamige integratierol stopt de aanvraag', async () => {
  const { ctx, roles, calls } = gateway()
  roles.set('999', { id: '999', name: 'Spelers', managed: true })
  await assert.rejects(createMemberRole(ctx, input), /bestaat al/)
  ctx.guild.roles.fetch = async () => {
    throw new Error('testgeheim')
  }
  await assert.rejects(createMemberRole(ctx, input), /bestaande rollen niet controleren/)
  ctx.guild.members.me.permissions.remove('ManageRoles')
  await assert.rejects(createMemberRole(ctx, input), /Rollen beheren/)
  ctx.guild = null
  await assert.rejects(createMemberRole(ctx, input), /Verbind/)
  assert.deepEqual(calls, [])
  assert.doesNotMatch(JSON.stringify(ctx.logs), /testgeheim/)
})

test('Gelijktijdige aanvragen en opnieuw proberen na een verloren antwoord maken geen dubbele rol', async () => {
  const { ctx, calls } = gateway()
  const create = ctx.guild.roles.create
  ctx.guild.roles.create = async (options) => {
    await create(options)
    throw new Error('testgeheim')
  }
  const [first, second] = await Promise.allSettled([
    createMemberRole(ctx, input),
    createMemberRole(ctx, { ...input, name: 'spelers' }),
  ])
  assert.equal(first.status, 'rejected')
  assert.match(first.reason.message, /niet bevestigd/)
  assert.doesNotMatch(first.reason.message, /testgeheim/)
  assert.equal(second.status, 'rejected')
  assert.match(second.reason.message, /al aan/)
  assert.doesNotMatch(JSON.stringify(ctx.logs), /testgeheim/)
  ctx.guild.roles.create = create
  await assert.rejects(createMemberRole(ctx, input), /bestaat al/)
  assert.equal(calls.length, 1)
})
