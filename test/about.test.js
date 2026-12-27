import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ButtonStyle, ComponentType, MessageFlags } from 'discord.js'
import { about, commands, interaction } from '../server/about.js'
import { currentVersion } from '../server/releases.js'

test('/bengiebot is zonder beheerrechten en zonder parameters beschikbaar', () => {
  const [command] = commands.map((builder) => builder.toJSON())
  assert.equal(command.name, 'bengiebot')
  assert.deepEqual(command.options, [])
  assert.ok(command.default_member_permissions == null)
})

test('/bengiebot geeft een privéantwoord met de versie, ontwikkelaar en vier openbare links', async () => {
  const replies = []
  const avatar = 'https://cdn.discordapp.com/avatars/1/avatar.png'
  const ctx = {
    state: { config: {} },
    client: { user: { displayAvatarURL: () => avatar } },
  }
  const request = {
    isChatInputCommand: () => true,
    commandName: 'bengiebot',
    reply: async (payload) => replies.push(payload),
  }
  assert.equal(await interaction(ctx, request), true)
  assert.equal(replies.length, 1)
  const [response] = replies
  assert.equal(response.flags, MessageFlags.Ephemeral)
  assert.deepEqual(response.allowedMentions, { parse: [] })
  assert.equal(response.embeds.length, 1)
  const [embed] = response.embeds
  assert.equal(embed.color, 0xf4df47)
  assert.equal(embed.title, 'BengieBot')
  assert.equal(embed.thumbnail.url, avatar)
  assert.deepEqual(
    embed.fields.map((field) => field.value),
    [currentVersion, 'xBengie'],
  )
  assert.equal(about.version, currentVersion)
  assert.equal(about.developer, 'xBengie')
  assert.ok(response.components.every((row) => row.type === ComponentType.ActionRow))
  const buttons = response.components.flatMap((row) => row.components)
  assert.ok(buttons.every((b) => b.type === ComponentType.Button && b.style === ButtonStyle.Link))
  assert.deepEqual(
    buttons.map(({ label, url }) => [label, url]),
    [
      ['Download nieuwste versie', 'https://github.com/xBengie/BengieBot/releases/latest'],
      ['Discord & support', 'https://discord.gg/MS8xuxSxM9'],
      ['GitHub', 'https://github.com/xBengie/BengieBot'],
      ['Installatiehandleiding', 'https://github.com/xBengie/BengieBot#readme'],
    ],
  )
})

test('Andere commando’s en knopinteracties worden aan hun eigen module overgelaten', async () => {
  const reply = async () => assert.fail('Onverwacht antwoord')
  assert.equal(await interaction({}, { commandName: 'level', isChatInputCommand: () => true, reply }), false)
  assert.equal(
    await interaction({}, { commandName: 'bengiebot', isChatInputCommand: () => false, reply }),
    false,
  )
})
