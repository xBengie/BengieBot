import { ButtonStyle, ComponentType } from 'discord.js'
import { newer, verifyNotice } from './releases.js'

const sources = new Set(['github.com', 'raw.githubusercontent.com'])
const redirects = new Set([
  ...sources,
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
])
const maxBytes = 64 * 1024

function githubUrl(value, previous) {
  const allowed = previous ? redirects : sources
  if (value && URL.canParse(value, previous)) {
    const url = new URL(value, previous)
    if (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      allowed.has(url.hostname)
    ) {
      return url
    }
  }
  throw new Error('Gebruik een openbare HTTPS-link op github.com of raw.githubusercontent.com.')
}

async function readNotice(response) {
  const tooLarge = 'De updatebeschrijving is groter dan 64 kB.'
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel()
    throw new Error(tooLarge)
  }
  const chunks = []
  let length = 0
  if (response.body) {
    // Limit the decoded stream too, even if Content-Length is missing or compressed.
    for await (const chunk of response.body) {
      length += chunk.byteLength
      if (length > maxBytes) throw new Error(tooLarge)
      chunks.push(chunk)
    }
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Error('De updatebeschrijving bevat geen geldige JSON.')
  }
}

async function fetchNotice(feedUrl) {
  let url = githubUrl(feedUrl)
  const signal = AbortSignal.timeout(10_000)
  for (let hop = 0; hop <= 4; hop++) {
    const response = await fetch(url.href, { redirect: 'manual', signal })
    if (response.ok) return readNotice(response)
    await response.body?.cancel()
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      throw new Error('De updatebeschrijving is niet bereikbaar (HTTP ' + response.status + ').')
    }
    url = githubUrl(response.headers.get('location'), url)
  }
  throw new Error('Te veel doorverwijzingen bij het ophalen van de updatebeschrijving.')
}

function ownerMessage(ctx, release) {
  const embed = {
    title: 'BengieBot ' + release.version + ' is beschikbaar',
    description: ('Je gebruikt nu versie ' + ctx.version + '.\n\n' + release.notes).trim().slice(0, 4096),
    color: 0xf4df47,
  }
  return {
    embeds: [embed],
    allowedMentions: { parse: [] },
    components: [
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Link,
            label: 'Update downloaden',
            url: release.url,
          },
        ],
      },
    ],
  }
}

export async function checkRelease(ctx, { manual = false, verify = verifyNotice } = {}) {
  const { state } = ctx
  const { feedUrl } = state.config.updates
  if (!feedUrl) {
    state.latestRelease = null
    ctx.save()
    return { message: 'Stel eerst een link naar de updatebeschrijving in.' }
  }
  state.lastReleaseCheck = Date.now()
  ctx.save()
  const release = verify(await fetchNotice(feedUrl))
  if (state.config.updates.feedUrl !== feedUrl)
    return { message: 'De updatebron is gewijzigd. Controleer opnieuw.' }
  state.latestRelease = newer(release.version, ctx.version) ? release : null
  ctx.save()
  if (!state.latestRelease) return { message: 'Je gebruikt de nieuwste versie van BengieBot.' }

  const payload = ownerMessage(ctx, release)
  const result = { message: payload.embeds[0].title + '.', embed: payload.embeds[0] }
  if (!state.config.updates.notifyOwner) return result
  if (state.lastNotifiedVersion && !newer(release.version, state.lastNotifiedVersion)) return result
  if (!ctx.test && !ctx.guild) {
    if (manual) result.message += ' Verbind met Discord om de eigenaar een DM te sturen.'
    return result
  }

  // Reserve the version before any Discord I/O. Concurrent checks, restarts and
  // blocked DMs must not generate repeated notifications or log entries.
  state.lastNotifiedVersion = release.version
  ctx.save()
  if (ctx.test) {
    result.message += ' DM aan de servereigenaar gesimuleerd.'
  } else {
    try {
      const owner = await ctx.guild.fetchOwner()
      await owner.send(payload)
      result.message += ' DM aan de servereigenaar verstuurd.'
    } catch {
      result.message += ' De DM aan de servereigenaar kon niet worden bezorgd.'
      ctx.log('updates', result.message, 'warning')
      return result
    }
  }
  ctx.log('updates', result.message, 'success')
  return result
}
