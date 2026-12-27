import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ButtonStyle } from 'discord.js'
import { checkRelease } from '../server/notifications.js'
import { makeNotice, verifyNotice } from '../server/releases.js'

const feedUrl = 'https://github.com/example/bengie/releases/latest/download/bengiebot.json'
const release = {
  version: '26.0.2',
  url: 'https://github.com/example/bengie/releases/download/v26.0.2/BengieBot.zip',
  notes: 'Verbeterde tickets en rollen.',
}

// Mock both boundaries. Only this fixture's notice can reach the simulated
// owner, and no test ever calls Discord or GitHub.
function fixture(t, { testMode = false, notifyOwner = true, blocked = false } = {}) {
  const logs = [],
    sent = [],
    saved = []
  const dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-notice-'))
  t.after(() => dir.remove())
  const keys = generateKeyPairSync('ed25519')
  writeFileSync(join(dir.path, 'release-public.pem'), keys.publicKey.export({ type: 'spki', format: 'pem' }))
  const signed = (data) => makeNotice(data, keys.privateKey)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(signed(release)))
  const verify = t.mock.fn((parsed) => verifyNotice(parsed, dir.path))
  const fetchOwner = t.mock.fn(async () => ({
    async send(payload) {
      sent.push(payload)
      if (blocked) throw new Error('DM geweigerd')
    },
  }))
  const state = { config: { updates: { feedUrl, notifyOwner } } }
  const ctx = {
    version: '26.0.1',
    test: testMode,
    state,
    guild: { fetchOwner },
    save() {
      saved.push(structuredClone(state))
    },
    log(key, text, kind) {
      logs.push({ key, text, kind })
    },
  }
  const check = (manual = false) => checkRelease(ctx, { manual, verify })
  return { ctx, state, check, fetch, verify, fetchOwner, sent, logs, saved, signed }
}

test('De eigenaar ontvangt één DM per nieuwe versie, ook bij gelijktijdige controles', async (t) => {
  const { sent, logs, check, state, fetchOwner, saved, fetch, signed } = fixture(t)
  const [manual] = await Promise.all([check(true), check()])
  await check(true)
  assert.equal(fetchOwner.mock.callCount(), 1)
  assert.equal(sent.length, 1)
  const [payload] = sent
  assert.deepEqual(payload.allowedMentions, { parse: [] })
  assert.deepEqual(payload.embeds[0], manual.embed)
  assert.equal(manual.embed.color, 0xf4df47)
  assert.ok(manual.embed.title.includes(release.version))
  assert.ok(manual.embed.description.includes('26.0.1'))
  assert.ok(manual.embed.description.includes(release.notes))
  const button = payload.components[0].components[0]
  assert.equal(button.style, ButtonStyle.Link)
  assert.equal(button.url, release.url)
  assert.equal(logs.length, 1)
  assert.deepEqual(state.latestRelease, release)
  assert.ok(state.lastReleaseCheck > 0)
  assert.equal(saved.at(-1).lastNotifiedVersion, release.version)
  fetch.mock.mockImplementationOnce(async () => Response.json(signed({ ...release, version: '26.1.0' })))
  await check()
  assert.equal(sent.length, 2)
  assert.equal(state.lastNotifiedVersion, '26.1.0')
})

test('Een geblokkeerde DM geeft één waarschuwing en geen herhaalde pogingen', async (t) => {
  const { check, logs, sent, state } = fixture(t, { blocked: true })
  await check()
  await check()
  await check(true)
  assert.equal(sent.length, 1)
  assert.equal(logs.length, 1)
  assert.equal(logs[0].kind, 'warning')
  assert.equal(state.lastNotifiedVersion, release.version)
})

test('Testmodus simuleert de DM. Uitgeschakelde meldingen en offline controles versturen niets.', async (t) => {
  const { check, logs, ctx, state, fetchOwner } = fixture(t, { notifyOwner: false })
  await check()
  assert.deepEqual(state.latestRelease, release)
  state.config.updates.notifyOwner = true
  ctx.guild = null
  await check(true)
  assert.ok(!state.lastNotifiedVersion)
  ctx.guild = { fetchOwner }
  ctx.test = true
  const result = await check(true)
  assert.match(result.message, /gesimuleerd/)
  await check()
  assert.equal(logs.length, 1)
  assert.equal(fetchOwner.mock.callCount(), 0)
})

test('Een actuele of nieuwere installatie wist een oude updatevermelding', async (t) => {
  const { check, ctx, state, sent } = fixture(t)
  for (const version of ['26.0.2', '26.0.10']) {
    ctx.version = version
    state.latestRelease = release
    await check()
    assert.equal(state.latestRelease, null)
  }
  assert.equal(sent.length, 0)
})

test('Verwijzingen naar GitHub-releasebestanden blijven begrensd en vereisen verificatie', async (t) => {
  const { check, fetch, state, verify } = fixture(t)
  const destination = 'https://release-assets.githubusercontent.com/github-production-release-asset/test'
  fetch.mock.mockImplementationOnce(async () => Response.redirect(destination))
  await check()
  assert.deepEqual(
    fetch.mock.calls.map((c) => c.arguments[0]),
    [feedUrl, destination],
  )
  const options = fetch.mock.calls.map((c) => c.arguments[1])
  assert.ok(options.every((o) => o.redirect === 'manual' && o.signal instanceof AbortSignal))
  assert.equal(options[0].signal, options[1].signal)
  assert.equal(verify.mock.callCount(), 1)
  assert.deepEqual(state.latestRelease, release)
})

test('Een ontbrekende bron, onbekende host of onbeveiligde doorverwijzing leidt nooit tot een DM', async (t) => {
  const { check, fetch, state, sent, verify } = fixture(t)
  state.config.updates.feedUrl = ''
  await check()
  for (const url of ['http://github.com/example', 'https://127.0.0.1/data', 'https://example.invalid/file']) {
    state.config.updates.feedUrl = url
    await assert.rejects(check())
  }
  assert.equal(fetch.mock.callCount(), 0)
  state.config.updates.feedUrl = feedUrl
  fetch.mock.mockImplementationOnce(async () => Response.redirect('http://github.com/example'))
  await assert.rejects(check())
  assert.equal(fetch.mock.callCount(), 1)
  fetch.mock.mockImplementation(async () => Response.redirect(feedUrl))
  await assert.rejects(check(), /doorverwijzingen/)
  assert.equal(verify.mock.callCount(), 0)
  assert.equal(sent.length, 0)
})

test('Onleesbare, te grote of niet-geverifieerde updategegevens worden niet verwerkt', async (t) => {
  const { check, fetch, state, sent, verify, signed } = fixture(t)
  for (const response of [
    new Response('Niet gevonden', { status: 404 }),
    new Response('geen JSON'),
    new Response('{}', { headers: { 'content-length': '9999999' } }),
    new Response('x'.repeat(65_537)),
  ]) {
    fetch.mock.mockImplementationOnce(async () => response)
    await assert.rejects(check())
  }
  assert.equal(verify.mock.callCount(), 0)
  const changed = signed(release)
  changed.payload.notes = 'Aangepast na ondertekening'
  fetch.mock.mockImplementationOnce(async () => Response.json(changed))
  await assert.rejects(check(), /ondertekend/)
  assert.equal(verify.mock.callCount(), 1)
  assert.ok(!state.latestRelease)
  assert.ok(!state.lastNotifiedVersion)
  assert.equal(sent.length, 0)
})
