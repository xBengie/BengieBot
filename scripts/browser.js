import { chromium } from 'playwright-core'
import { startServer } from './fixture.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'
import sharp from 'sharp'

const folder = await mkdtemp(join(tmpdir(), 'bengie-ui-'))
let server, browser
try {
  server = await startServer(folder, process.argv.includes('--dev'))
  browser = await chromium.launch(
    process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' },
  )
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const go = async (route) => {
    await page.goto(server.base + '/#' + route)
    await page.waitForFunction(
      (r) => document.querySelector('nav a.active')?.getAttribute('href') === '#' + r,
      route.split('/')[0],
    )
  }
  const click = (label) => page.getByRole('button', { name: label, exact: true }).first().click()
  const snap = async (file) => {
    if (process.env.SCREENSHOTS) {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ animations: 'disabled', path: join(process.env.SCREENSHOTS, file + '.png') })
    }
  }
  await go('dashboard')
  const { version } = server.initial.release
  assert.equal(await page.locator('.sidefoot small').innerText(), 'Versie ' + version)
  await snap('dashboard')
  await page.getByText('Nieuwe leden', { exact: true }).click()
  await page.getByLabel('Periode').selectOption('30')
  const { about } = server.initial
  assert.equal(about.version, version)
  assert.equal(about.developer, 'xBengie')
  assert.match(about.download, /^https:\/\/github\.com\/xBengie\/BengieBot\/releases\/latest\/?$/i)
  assert.equal(about.discord, 'https://discord.gg/MS8xuxSxM9')
  await click('Beheerdersmenu')
  await page.locator('.dropdown').getByRole('link', { name: 'Over BengieBot' }).click()
  await page.locator('nav a[href="#about"][aria-current="page"]').waitFor()
  const info = page.locator('.about-page')
  await info.getByRole('heading', { level: 1, name: 'Over BengieBot' }).waitFor()
  await info.getByText(about.developer, { exact: true }).waitFor()
  await info.getByText(version, { exact: true }).waitFor()
  await info.getByText('/bengiebot', { exact: true }).waitFor()
  await info.getByText('BengieBot-Basis-…zip', { exact: true }).waitFor()
  for (const [label, target] of [
    ['Download nieuwste versie', about.download],
    ['Discord & support', about.discord],
    ['GitHub', about.github],
    ['Installatiehandleiding', about.guide],
  ]) {
    const link = info.getByRole('link', { name: label, exact: true })
    assert.equal(await link.getAttribute('href'), target)
    assert.equal(await link.getAttribute('target'), '_blank')
    assert.match(await link.getAttribute('rel'), /noopener/)
  }
  await snap('about')
  await go('tickets')
  await snap('tickets')
  await go('profile')
  await page.getByText('Communitybot · v' + version, { exact: true }).waitFor()
  await snap('skin')
  assert.equal(await page.locator('.profilepic').getAttribute('src'), '/bengie.png')
  await click('Alleen hoofd')
  assert.equal(await page.locator('.profilepic').getAttribute('src'), '/bengie-hoofd.png')
  await click('Met jas')
  assert.equal(await page.locator('.profilepic').getAttribute('src'), '/bengie.png')
  const bio = page.getByLabel('Botbeschrijving', { exact: true })
  const example = 'Welkom bij BengieBot!\nOpen een ticket voor hulp.'
  assert.equal(await bio.getAttribute('maxlength'), '400')
  await bio.fill(example)
  await page.getByText(example.length + ' / 400 tekens').waitFor()
  assert.equal(await page.locator('.profile-description').textContent(), example)
  await click('Profiel testen')
  await page.getByText('Profiel getest in de simulator.').waitFor()
  const buffer = await sharp({ create: { width: 125, height: 80, channels: 3, background: '#ff7845' } })
    .png()
    .toBuffer()
  for (const label of ['Profielfoto', 'Profielbanner']) {
    await page
      .getByLabel('Upload ' + label)
      .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer })
    await page
      .locator(label === 'Profielfoto' ? '.profilepic[src^="/uploads"]' : '.banner img[src^="/uploads"]')
      .waitFor()
  }
  await click('Uitsnede aanpassen')
  await page.getByLabel('Zoom', { exact: true }).fill('1.5')
  await snap('crop')
  await click('Toepassen')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.waitForFunction(() => document.querySelector('.profilepic')?.naturalWidth === 512)
  await click('Opslaan')
  await page.locator('.savebar').waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.profilepic[src^="/uploads"]').waitFor()
  assert.equal(await bio.inputValue(), example)
  await click('Beschrijving wissen')
  assert.equal(await bio.inputValue(), '')
  assert.equal(await page.locator('.profile-description').count(), 0)
  await click('Opslaan')
  await page.locator('.savebar').waitFor({ state: 'hidden' })
  await page.reload()
  assert.equal(await bio.inputValue(), '')
  await go('welcome')
  await page.getByLabel('Titel', { exact: true }).fill('Welkom {user}')
  await click('Randkleur #53ce9e')
  assert.equal(
    await page.locator('.embed').evaluate((el) => getComputedStyle(el).borderLeftColor),
    'rgb(83, 206, 158)',
  )
  await page.getByLabel('Randkleur hexcode').fill('#A20DAD')
  await click('Opslaan')
  await page.locator('.savebar').waitFor({ state: 'hidden' })
  await click('Testen')
  await click('Lid laten toetreden')
  await page.locator('.embed').getByText('Welkom @Zara', { exact: true }).waitFor()
  assert.equal(
    await page.locator('.embed').evaluate((el) => getComputedStyle(el).borderLeftColor),
    'rgb(162, 13, 173)',
  )
  await snap('result')
  await page.getByLabel('Module', { exact: true }).selectOption('levels')
  await click('Berichten simuleren')
  await page.getByText('150 XP', { exact: true }).waitFor()
  await go('giveaways')
  await page.getByText('Embedkleuren', { exact: true }).click()
  await page.getByLabel('Deelname geweigerd hexcode').fill('#FF1166')
  await click('Opslaan en testen')
  await click('Meedoen')
  await page.locator('.embed').getByText('Nog niet genoeg').waitFor()
  assert.equal(
    await page.locator('.embed').evaluate((el) => getComputedStyle(el).borderLeftColor),
    'rgb(255, 17, 102)',
  )
  await go('embeds')
  await click('Publicatie testen')
  await page.getByText(/Getest in #info/).waitFor()
  const original = (await server.get()).state.panels['embeds:info']
  await click('Randkleur #609af6')
  await click('Opslaan')
  await page.locator('.savebar').waitFor({ state: 'hidden' })
  const updated = (await server.get()).state.panels['embeds:info']
  assert.equal(updated.messageId, original.messageId)
  assert.notEqual(updated.fingerprint, original.fingerprint)
  await go('stats')
  const createCounters = page.getByRole('button', { name: 'Tellerkanalen maken', exact: true })
  const createVoice = page.getByRole('button', { name: 'Spraakkanaal maken', exact: true })
  const voiceVisibility = page
    .locator('section.card')
    .filter({ has: createVoice })
    .getByLabel('Zichtbaarheid')
  const counterVisibility = page
    .locator('section.card')
    .filter({ has: createCounters })
    .getByLabel('Zichtbaarheid')
  const initialStats = (await server.get()).state.config.stats
  const categoryId = server.initial.catalog.channels.find((ch) => ch.type === 'category').id
  assert.equal(await createCounters.isDisabled(), true)
  const humanChannel = page.getByLabel('Leden zonder bots', { exact: true })
  const botChannel = page.getByLabel('Alleen bots', { exact: true })
  await humanChannel.selectOption('')
  await botChannel.selectOption('')
  await page.getByLabel('Kanaalnaam · Leden zonder bots').fill('Community {count}')
  const humanSwitch = page.getByRole('switch', { name: 'Leden zonder bots aanmaken' })
  const botSwitch = page.getByRole('switch', { name: 'Alleen bots aanmaken' })
  assert.equal(await humanSwitch.isChecked(), true)
  assert.equal(await botSwitch.isChecked(), true)
  assert.equal(await counterVisibility.inputValue(), 'private')
  await botSwitch.click()
  await page.getByLabel('Categorie voor tellers').selectOption(categoryId)
  await snap('stats')
  const createChannel = async (button, type, payload) => {
    const [response] = await Promise.all([page.waitForResponse(server.base + '/api/action'), button.click()])
    assert.deepEqual(response.request().postDataJSON(), { type, payload })
    const json = await response.json()
    assert.equal(response.status(), 200, json.error)
    return json
  }
  const withHumans = await createChannel(createCounters, 'stats.create', {
    keys: ['humans'],
    categoryId,
    visibility: 'private',
  })
  await humanSwitch.waitFor({ state: 'hidden' })
  assert.deepEqual(withHumans.state.config.stats.all, initialStats.all)
  assert.equal(withHumans.state.config.stats.bots.channelId, '')
  assert.equal(withHumans.state.config.stats.humans.label, 'Community {count}')
  assert.equal(await humanChannel.inputValue(), withHumans.result.channels[0].id)
  assert.equal(await createCounters.isDisabled(), true)
  await botSwitch.click()
  await counterVisibility.selectOption('public')
  const withBots = await createChannel(createCounters, 'stats.create', {
    keys: ['bots'],
    categoryId,
    visibility: 'public',
  })
  await botSwitch.waitFor({ state: 'hidden' })
  assert.equal(await botChannel.inputValue(), withBots.result.channels[0].id)
  assert.equal(await createCounters.isDisabled(), true)
  assert.equal(await createVoice.isDisabled(), true)
  assert.equal(await voiceVisibility.inputValue(), 'private')
  const voiceName = page.getByLabel('Naam spraakkanaal')
  const limit = page.getByLabel('Gebruikerslimiet')
  await voiceName.fill('  Lounge  ')
  await limit.fill('100')
  assert.equal(await createVoice.isDisabled(), true)
  await limit.fill('7')
  await page.getByLabel('Categorie voor spraakkanaal').selectOption(categoryId)
  await voiceVisibility.selectOption('public')
  const withVoice = await createChannel(createVoice, 'voice.create', {
    name: 'Lounge',
    categoryId,
    userLimit: 7,
    visibility: 'public',
  })
  assert.deepEqual(withVoice.state.config.stats, withBots.state.config.stats)
  await page.waitForFunction(() => document.querySelector('[aria-label="Naam spraakkanaal"]').value === '')
  assert.equal(await voiceVisibility.inputValue(), 'private')
  await page.reload()
  assert.equal(await humanChannel.inputValue(), withHumans.result.channels[0].id)
  assert.equal(await botChannel.inputValue(), withBots.result.channels[0].id)
  assert.equal(
    await humanChannel.locator('option[value="' + withVoice.result.channel.id + '"]').innerText(),
    'Lounge',
  )
  await go('suggestions')
  await click('Goedgekeurd #53ce9e')
  await click('Goedkeuren')
  await click('Doorgaan')
  await page.getByText('Geen open suggesties.').waitFor()
  await go('tickets')
  await click('Open (4)')
  await click('Ticket sluiten')
  await click('Doorgaan')
  await page.getByLabel('Transcript', { exact: true }).waitFor()
  assert.match(await page.getByLabel('Transcript', { exact: true }).inputValue(), /Gaming/)
  // Simulate an available release. Never stage a package in the developer's installation
  // or make a network request to a public release feed during a browser test.
  const snapshot = await server.get()
  const candidate = String(Number(version.split('.')[0]) + 1) + '.0.0'
  const release = { ...snapshot.release, pendingVersion: '', packageAvailable: true }
  const url = 'https://github.com/account/BengieBot/releases/tag/v' + candidate
  const state = { ...snapshot.state, latestRelease: { version: candidate, url, notes: 'Testupdate' } }
  const updatedView = { ...snapshot, state, release }
  const showUpdate = (route) => route.fulfill({ json: updatedView })
  await page.route(server.base + '/api/state', showUpdate)
  await go('dashboard')
  await page.getByRole('link', { name: 'BengieBot ' + candidate + ' is beschikbaar' }).click()
  await page.getByText('Updatemeldingen', { exact: true }).waitFor()
  assert.equal(
    await page.getByRole('link', { name: 'Basispakket downloaden' }).getAttribute('href'),
    '/api/release',
  )
  assert.equal(
    await page.getByRole('link', { name: 'Versie ' + candidate + ' op GitHub' }).getAttribute('href'),
    url,
  )
  const feed = page.getByLabel('Openbare GitHub-feed (optioneel)')
  const check = page.getByRole('button', { name: 'Nu controleren' })
  await feed.fill('https://example.org/bengiebot.json')
  assert.equal(await check.isDisabled(), true)
  await feed.fill('https://github.com/account/BengieBot/releases/latest/download/bengiebot.json')
  assert.equal(await check.isEnabled(), true)
  await feed.fill('')
  await snap('updates')
  const updateEndpoint = server.base + '/api/update'
  await page.route(updateEndpoint, (route) => {
    release.pendingVersion = candidate
    return route.fulfill({ json: { ...updatedView, result: { message: 'Testupdate ontvangen.' } } })
  })
  await page.route(server.base + '/api/cancel-update', (route) => {
    release.pendingVersion = ''
    return route.fulfill({ json: { ...updatedView, result: { message: 'Testupdate geannuleerd.' } } })
  })
  await page.getByLabel('Updatebestand').setInputFiles({
    name: 'testupdate.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('mock'),
  })
  const uploadRequest = page.waitForRequest(updateEndpoint)
  await click('Doorgaan')
  const upload = await uploadRequest
  assert.match(upload.headers()['content-type'], /^multipart\/form-data;/)
  assert.match(upload.postDataBuffer().toString(), /name="file"; filename="testupdate.zip"/)
  await page.getByText('Klaar voor herstart', { exact: true }).waitFor()
  await page.getByText('Versie ' + candidate, { exact: true }).waitFor()
  await click('Update annuleren')
  await click('Doorgaan')
  await page.getByRole('button', { name: 'Update uploaden' }).waitFor()
  await page.unroute(server.base + '/api/state', showUpdate)
  await click('Voorbeeldgegevens herstellen')
  await click('Doorgaan')
  await page.getByText('Voorbeeldgegevens hersteld.', { exact: true }).waitFor()
  await go('welcome')
  const welcomeChannel = page.getByLabel('Welkomstkanaal', { exact: true })
  await welcomeChannel.selectOption('')
  await click('Opslaan')
  await page.getByRole('button', { name: 'Basis instellen', exact: true }).waitFor()
  assert.equal(await page.getByLabel('Zichtbaarheid', { exact: true }).inputValue(), 'private')
  await click('Basis instellen')
  await click('Doorgaan')
  await page.getByRole('button', { name: 'Openbaar maken', exact: true }).waitFor()
  const newChannel = await welcomeChannel.inputValue()
  assert.ok(newChannel && newChannel !== server.initial.state.config.welcome.channelId)
  await click('Openbaar maken')
  await click('Doorgaan')
  await page.getByRole('button', { name: 'Privé maken', exact: true }).waitFor()
  assert.equal((await server.get()).state.managedChannels[newChannel].visibility, 'public')
  await click('Privé maken')
  await click('Doorgaan')
  await page.getByRole('button', { name: 'Openbaar maken', exact: true }).waitFor()
  await go('autorole')
  await page.getByLabel('Naam nieuwe rol').fill('Spelersgroep')
  await page.getByLabel('Rolkleur hexcode').fill('#BADDEF')
  await click('Rol aanmaken')
  const newRole = page.getByRole('button', { name: 'Spelersgroep', exact: true })
  await newRole.waitFor()
  assert.equal(await newRole.getAttribute('aria-pressed'), 'false')
  await newRole.click()
  await click('Opslaan')
  await page.locator('.savebar').waitFor({ state: 'hidden' })
  const roleResult = await server.get()
  assert.ok(
    roleResult.state.config.autorole.roleIds.includes(
      roleResult.catalog.roles.find((r) => r.name === 'Spelersgroep').id,
    ),
  )
  await go('modules')
  const toggle = page.getByRole('switch', { name: 'Welkom' })
  await toggle.click()
  await page.locator('[aria-label="Welkom"][aria-checked=false]').waitFor()
  const routes = [
    'dashboard',
    'modules',
    'settings',
    'test',
    'activity',
    'about',
    ...Object.keys(server.initial.state.config).filter((key) => key !== 'updates'),
  ]
  for (const width of [390, 1090]) {
    await page.setViewportSize({ width, height: 844 })
    for (const route of routes) {
      await go(route)
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      if (extra > 2) errors.push('Horizontale overflow ' + route + ' op ' + width + 'px: ' + extra + 'px')
      if (['dashboard', 'profile', 'about'].includes(route)) await snap(route + width)
    }
  }
  await go('settings')
  await click('Bot en dashboard stoppen')
  await click('Doorgaan')
  await page.getByText('BengieBot is gestopt').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Browsercontroles geslaagd op ' +
      routes.length +
      ' pagina’s. Links in Over BengieBot, uploads, updates, instellingen, testscenario’s, tickets en herstel gecontroleerd.',
  )
} finally {
  await browser?.close()
  await server?.stop()
  await rm(folder, { recursive: true, force: true, maxRetries: 3 })
}
