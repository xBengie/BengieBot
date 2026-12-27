// Exercise a local, temporary TLS server with a disposable certificate and no real Discord configuration.
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempDisposable } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
await using folder = await mkdtempDisposable(join(tmpdir(), 'bengie-https-'))
const key = join(folder.path, 'key.pem'),
  cert = join(folder.path, 'cert.pem')
const binary = 'C:/Program Files/Git/usr/bin/openssl.exe'
execFileSync(
  existsSync(binary) ? binary : 'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:prime256v1',
    '-nodes',
    '-keyout',
    key,
    '-out',
    cert,
    '-days',
    '1',
    '-subj',
    '/CN=localhost',
    '-addext',
    'subjectAltName=IP:127.0.0.1',
  ],
  { windowsHide: true, stdio: 'pipe' },
)
const net = createServer().listen(0, '127.0.0.1')
await once(net, 'listening')
const { port } = net.address()
await new Promise((r) => net.close(r))
const url = 'https://127.0.0.1:' + port
const password = randomBytes(20).toString('hex')
const child = spawn(process.execPath, ['server/index.js'], {
  windowsHide: true,
  env: {
    ...process.env,
    BENGIE_HOSTED: '1',
    BENGIE_SKIP_DOTENV: '1',
    BENGIE_LOOPBACK: '1',
    SERVER_PORT: String(port),
    BENGIE_DATA: folder.path,
    BENGIE_TLS_CERT: cert,
    BENGIE_TLS_KEY: key,
    BENGIE_ACCEPT_LE_TOS: '',
    BENGIE_DUCKDNS_TOKEN: '',
    BENGIE_HTTP_PORT: '',
    BENGIE_PUBLIC_URL: url,
    BENGIE_ADMIN_PASSWORD: password,
    DISCORD_TOKEN: '',
    DISCORD_GUILD_ID: '',
    DISCORD_CLIENT_ID: '111111111111111111',
    DISCORD_ADMIN_IDS: '222222222222222222',
    DISCORD_CLIENT_SECRET: 'fixture',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const closed = once(child, 'close')
let browser
try {
  await Promise.race([
    once(child.stdout, 'data'),
    closed.then(() => {
      throw Error('Serverstart mislukt')
    }),
  ])
  browser = await chromium.launch(
    process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' },
  )
  const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 1250, height: 840 } })
  await page.route('**/*', (route) =>
    route
      .request()
      .url()
      .startsWith(url + '/')
      ? route.continue()
      : route.abort(),
  )
  page.setDefaultTimeout(6000)
  page.on('pageerror', (err) => console.error(err.message))
  await page.goto(url)
  const input = page.getByLabel('Wachtwoord', { exact: true })
  await input.waitFor()
  await page.evaluate(() => document.fonts.ready)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: join(process.env.SCREENSHOTS, 'login.png') })
  assert.equal(await page.getByText('Inloggen met Discord').getAttribute('href'), '/auth/discord')
  await input.fill(password)
  await page.getByRole('button', { name: 'Inloggen', exact: true }).click()
  await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor()
  await page.goto(url + '/#settings')
  await page.getByRole('button', { name: 'Uitloggen', exact: true }).click()
  await input.waitFor()
  assert.equal((await page.request.get(url + '/api/state')).status(), 401)
  console.log('HTTPS, beheerderslogin en uitloggen via de browser geslaagd.')
} finally {
  await browser?.close()
  child.kill()
  await closed
}
