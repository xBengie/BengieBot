import { ButtonStyle, ComponentType, MessageFlags, SlashCommandBuilder } from 'discord.js'
import { currentVersion } from './releases.js'

const github = 'https://github.com/xBengie/BengieBot'
export const about = Object.freeze({
  developer: 'xBengie',
  version: currentVersion,
  download: github + '/releases/latest',
  discord: 'https://discord.gg/MS8xuxSxM9',
  github,
  guide: github + '#readme',
})

export const commands = [
  new SlashCommandBuilder()
    .setName('bengiebot')
    .setDescription('Bekijk de versie, ontwikkelaar, downloads en hulp voor BengieBot.'),
]

function link(label, url) {
  return { type: ComponentType.Button, style: ButtonStyle.Link, label, url }
}

export async function interaction(ctx, i) {
  if (i.commandName !== 'bengiebot' || !i.isChatInputCommand()) return false
  const avatar = ctx.client?.user?.displayAvatarURL?.({ size: 128 })
  const embed = {
    title: 'BengieBot',
    color: 0xf4df47,
    description:
      'BengieBot helpt je Discord-community met onder meer tickets, chatlevels en giveaways. Je stelt de modules in via het webdashboard.',
    fields: [
      { name: 'Geïnstalleerde versie', value: about.version, inline: true },
      { name: 'Ontwikkelaar', value: about.developer, inline: true },
    ],
  }
  if (avatar) embed.thumbnail = { url: avatar }
  await i.reply({
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
    embeds: [embed],
    components: [
      {
        type: ComponentType.ActionRow,
        components: [
          link('Download nieuwste versie', about.download),
          link('Discord & support', about.discord),
        ],
      },
      {
        type: ComponentType.ActionRow,
        components: [link('GitHub', about.github), link('Installatiehandleiding', about.guide)],
      },
    ],
  })
  return true
}
