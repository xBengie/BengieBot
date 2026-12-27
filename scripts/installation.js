import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { parseEnv } from 'node:util'
import { automaticConfig } from '../server/certificates.js'
const browser = await chromium.launch(
  process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1250, height: 940 } })
  const problems = []
  page.on('pageerror', (err) => problems.push(err.message))
  page.on('request', (req) => {
    if (!req.url().startsWith('file:')) problems.push('Netwerkverzoek buiten het lokale instelscherm.')
  })
  await page.goto(new URL('../hosting/Instellen.html', import.meta.url).href)
  await page.locator('#host').fill('mijnclub')
  await page.locator('#port').fill('30888')
  await page.locator('#app').fill('123456789012345678')
  await page.locator('#guild').fill('223456789012345678')
  assert.equal(
    await page.locator('#redirect').textContent(),
    'https://mijnclub.duckdns.org:30888/auth/discord/callback',
  )
  assert.ok(await page.locator('#copy').isDisabled())
  const invite = new URL(await page.locator('#invite').getAttribute('href'))
  assert.equal(invite.hostname, 'discord.com')
  assert.equal(invite.searchParams.get('guild_id'), '223456789012345678')
  const bits = BigInt(invite.searchParams.get('permissions'))
  assert.ok(bits & 1048576n && !(bits & 8n))
  await page.locator('#consent').check()
  const env = async () => parseEnv(await page.locator('#settings').inputValue())
  const values = await env()
  assert.equal(values.DISCORD_TOKEN, '')
  assert.equal(values.DISCORD_CLIENT_SECRET, '')
  assert.equal(values.BENGIE_DUCKDNS_TOKEN, '')
  assert.equal(
    automaticConfig(
      { ...values, BENGIE_DUCKDNS_TOKEN: 'entirely-example-token' },
      values.BENGIE_PUBLIC_URL,
      30888,
    ).method,
    'dns-01',
  )
  assert.ok(await page.locator('header img').evaluate((el) => el.naturalWidth > 0))
  for (const width of [1250, 390]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ fullPage: true, path: process.env.SCREENSHOTS + '/setup-' + width + '.png' })
  }
  await page.locator('#mode').selectOption('own')
  assert.equal(await page.locator('#consent').isChecked(), false)
  await page.locator('#host').fill('192.0.2.1')
  await page.locator('#consent').check()
  assert.equal(automaticConfig(await env(), (await env()).BENGIE_PUBLIC_URL, 30888).method, 'http-01')
  await page.locator('#mode').selectOption('proxy')
  await page.locator('#host').fill('bot.example.org')
  assert.equal((await env()).BENGIE_PUBLIC_URL, 'https://bot.example.org')
  assert.equal((await env()).BENGIE_ACCEPT_LE_TOS, undefined)
  await page.locator('#host').fill('bad.invalid/path')
  assert.equal(await page.locator('#settings').inputValue(), '')
  assert.deepEqual(problems, [])
  console.log('Offline installatiehulp geslaagd voor DuckDNS, eigen server en proxy op desktop en mobiel.')
} finally {
  await browser.close()
}
