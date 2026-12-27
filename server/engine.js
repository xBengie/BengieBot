import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join, basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { checkRelease } from './notifications.js'
import { currentVersion, defaultFeed, newer } from './releases.js'
import * as info from './about.js'
import * as community from './community.js'
import * as panels from './panels.js'
import * as moderation from './moderation.js'
import { createRuntime } from './runtime.js'
import { planSetup, setupModule } from './module-setup.js'
import { changeVisibility } from './channel-access.js'
import { createMemberRole } from './member-roles.js'
import { embed, upload, idSchema } from './shared.js'
import { fillDemo, mockCatalog, dayKey, daysAgo } from './demo.js'

const modules = [community, panels, moderation]
const schemas = Object.assign(
  {
    updates: z
      .object({
        feedUrl: z
          .string()
          .trim()
          .max(512)
          .regex(
            /^$|^https:\/\/(github\.com|raw\.githubusercontent\.com)\/[\w./-]+$/,
            'Kies een geldige GitHub-link.',
          ),
        notifyOwner: z.boolean(),
      })
      .default({ feedUrl: defaultFeed, notifyOwner: false }),
    profile: z.object({
      name: z.string().trim().min(2).max(32),
      description: z.string().max(400).optional(),
      avatar: upload.or(z.enum(['/bengie.png', '/bengie-hoofd.png'])),
      banner: upload.or(z.literal('/banner.png')),
    }),
  },
  ...modules.map((m) => m.schemas),
)
function makeState(test) {
  const config = Object.assign(
    { profile: { name: 'BengieBot', avatar: '/bengie.png', banner: '/banner.png' } },
    ...modules.map((m) => m.defaults),
  )
  const state = structuredClone(
    Object.assign({ config, activity: [], daily: {} }, ...modules.map((m) => m.initial)),
  )
  if (test) {
    state.config.profile.description = ''
    fillDemo(state)
    state.ticketSeq = 128
    state.suggestionSeq = 1
  }
  return state
}
function persist(path, state) {
  writeFileSync(path + '.tmp', JSON.stringify(state), { mode: 0o600 })
  renameSync(path + '.tmp', path)
}

export function createEngine(dataDir, guildId = '', reset = false) {
  const test = !guildId
  if (!test) idSchema.parse(guildId)
  const folder = join(dataDir, guildId || 'test')
  const uploads = join(folder, 'uploads')
  mkdirSync(uploads, { recursive: true })
  const path = join(folder, 'state.json')
  const state = !reset && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : makeState(test)
  for (const [key, schema] of Object.entries(schemas)) state.config[key] = schema.parse(state.config[key])
  if (state.latestRelease && !newer(state.latestRelease.version, currentVersion)) state.latestRelease = null
  const file = (url) => {
    if (url === '/bengie.png' || url === '/bengie-hoofd.png' || url === '/banner.png')
      return readFileSync(join(import.meta.dirname, '../public', basename(url)))
    if (!upload.parse(url)) throw new Error('Afbeelding ontbreekt.')
    return readFileSync(join(uploads, basename(url)))
  }
  const save = () => persist(path, state)
  function log(key, text, kind = 'info') {
    state.activity.unshift({ key, text: String(text).slice(0, 500), kind, at: Date.now() })
    state.activity.length = Math.min(300, state.activity.length)
    save()
  }
  let pending
  function record(key, amount = 1) {
    const day = dayKey()
    if (!state.daily[day]) {
      state.daily[day] = { messages: 0, joins: 0, leaves: 0 }
      const limit = daysAgo(90)
      for (const date in state.daily) if (date < limit) delete state.daily[date]
    }
    state.daily[day][key] += amount
    pending ??= setTimeout(() => {
      pending = null
      save()
    }, 3000)
  }
  const ctx = {
    version: currentVersion,
    state,
    test,
    client: null,
    guild: null,
    save,
    log,
    record,
    file,
    embed,
    catalog: () => mockCatalog(state),
    files: (cfg) =>
      [...new Set([cfg.image, cfg.thumbnail])]
        .filter((u) => u?.startsWith('/uploads/'))
        .map((u) => ({ attachment: file(u), name: basename(u) })),
    async send(channelId, options) {
      if (test) throw new Error('Discord is uitgeschakeld in de testmodus.')
      const channel = ctx.guild?.channels.cache.get(channelId)
      if (!channel?.isSendable()) throw new Error('Selecteer een bereikbaar tekstkanaal.')
      return channel.send({ allowedMentions: { parse: [] }, ...options })
    },
  }
  // The information command stays available independently of module settings.
  const runtime = createRuntime(ctx, [info, ...modules])
  const instance = randomUUID()
  const status = () => ({ test, guildId, instance, ...runtime.status() })
  let ticking = null
  return {
    ctx,
    runtime,
    uploads,
    status,
    view: () => ({
      ...status(),
      state,
      catalog: ctx.catalog(),
      discordDescription: runtime.description,
      setupPlans: Object.fromEntries(
        Object.keys(state.config).map((module) => [module, planSetup(ctx, module)]),
      ),
    }),
    async start(token) {
      if (test) for (const m of modules) await m.ready?.(ctx)
      else await runtime.start(token, guildId)
      save()
    },
    async stop() {
      await ticking
      clearTimeout(pending)
      await runtime.stop()
      save()
    },
    async tick() {
      if (ticking || (!test && !runtime.status().online)) return
      ticking = (async () => {
        for (const m of modules) {
          try {
            await m.tick?.(ctx)
          } catch (e) {
            log('system', e.message, 'error')
          }
        }
        if (
          !test &&
          state.config.updates.feedUrl &&
          Date.now() - (state.lastReleaseCheck || 0) >= 6 * 3600000
        ) {
          try {
            await checkRelease(ctx)
          } catch (e) {
            log('updates', e.message, 'warning')
          }
        }
      })()
      try {
        await ticking
      } finally {
        ticking = null
      }
    },
    async update(key, input) {
      if (typeof key !== 'string' || !Object.hasOwn(schemas, key)) throw new Error('Onbekende module.')
      const config = schemas[key].parse(input)
      const prev = state.config[key]
      // Older dashboard versions do not include the description in a profile edit.
      if (key === 'profile' && config.description === undefined) config.description = prev.description
      if (key === 'updates' && prev.feedUrl !== config.feedUrl) {
        state.latestRelease = null
        state.lastReleaseCheck = 0
      }
      state.config[key] = config
      save()
      for (const m of modules) await m.changed?.(ctx, key, prev)
      const names = {
        updates: 'Updatemeldingen',
        profile: 'Botprofiel',
        welcome: 'Welkom',
        giveaways: 'Giveaways',
        invites: 'Invites',
        levels: 'Chatlevels',
        autorole: 'Automatische rollen',
        stats: 'Serverstats',
        dm: 'Privéberichten',
        roles: 'Keuzerollen',
        tickets: 'Tickets',
        suggestions: 'Suggesties',
        embeds: 'Embeds',
        moderation: 'Moderatie',
        purge: 'Purge',
      }
      log(key, names[key] + ' bijgewerkt', 'success')
      return { message: 'Wijzigingen opgeslagen.' }
    },
    async act(type, payload, adminName) {
      if (typeof type !== 'string' || (!test && type.startsWith('test.')))
        throw new Error('Ongeldige actie voor deze omgeving.')
      if (type === 'updates.check') return checkRelease(ctx, { manual: true })
      if (!test && !runtime.status().online) throw new Error('Verbind de bot eerst met Discord.')
      if (type === 'module.setup') return setupModule(ctx, payload)
      if (type === 'channel.visibility') return changeVisibility(ctx, payload)
      if (type === 'role.create') return createMemberRole(ctx, payload)
      if (type === 'profile.fetch') {
        await runtime.fetchDescription()
        return { message: 'Beschrijving opgehaald van Discord.' }
      }
      if (type === 'profile.sync') {
        await runtime.profile(payload)
        log('profile', test ? 'Profiel getest' : 'Discord-profiel bijgewerkt', 'success')
        return { message: test ? 'Profiel getest in de simulator.' : 'Discord-profiel bijgewerkt.' }
      }
      for (const m of modules) {
        const result = await m.action(ctx, type, payload, adminName)
        if (result !== undefined) {
          if (type === 'test.join') {
            state.demoCount++
            record('joins')
          }
          if (type === 'test.leave') {
            state.demoCount--
            record('leaves')
          }
          if (type === 'test.message') record('messages', Number(payload.count || 1))
          if (test && type === 'stats.sync')
            for (const c of result.channels || []) state.channelNames[c.id] = c.name
          save()
          return result
        }
      }
      throw new Error('Onbekende actie.')
    },
  }
}
