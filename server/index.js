import express from 'express'
import {
  makeServer,
  hosted,
  host,
  port,
  website,
  originGuard,
  protectDashboard,
  guildAccess,
  dashboardTLS,
} from './hosting.js'
import multer from 'multer'
import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { upload as uploadSchema } from './shared.js'
import {
  project,
  releaseInfo,
  stageUpdate,
  downloadRelease,
  cancelUpdate,
  MAX_ZIP,
  currentVersion,
} from './releases.js'
import { createEngine } from './engine.js'
import { about } from './about.js'

const dataDir = resolve(
  process.env.BENGIE_DATA || (hosted ? 'data' : join(process.env.LOCALAPPDATA || homedir(), 'BengieBot')),
)
const dev = process.argv.includes('--dev')
const app = express()
const server = makeServer(app, dev)
let engine = createEngine(dataDir)
let busy = false
const savedConnection = Boolean(process.env.DISCORD_TOKEN && process.env.DISCORD_GUILD_ID)
let release = releaseInfo(project)
const dashboard = (req) => ({
  ...engine.view(),
  about,
  release,
  hosted,
  guildAccess,
  https: dashboardTLS(),
  adminName: req.adminName,
  savedConnection,
})
app.disable('x-powered-by')
app.use(originGuard)
app.use((req, res, next) => {
  res
    .set('X-Content-Type-Options', 'nosniff')
    .set('X-Frame-Options', 'DENY')
    .set('Referrer-Policy', 'no-referrer')
  if (!dev)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    )
  next()
})
app.get('/api/health', (req, res) => {
  const { test, online } = engine.status()
  res
    .set('Cache-Control', 'no-store')
    .json({ app: 'BengieBot', version: currentVersion, ok: true, test, connected: !test && Boolean(online) })
})
protectDashboard(app)
app.use(['/api', '/uploads'], (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.headers['sec-fetch-site'] === 'cross-site') return res.sendStatus(403)
  if (req.method !== 'GET' && req.headers['x-bengie-instance'] !== engine.status().instance)
    return res.status(409).json({ error: 'De omgeving is gewijzigd. Vernieuw het scherm.' })
  next()
})
app.use(express.json({ limit: '2mb' }))
app.get('/api/release', (req, res) => {
  if (!release.packageAvailable) throw new Error('Bouw eerst een ondertekend pakket.')
  const zip = downloadRelease(project)
  res.attachment('BengieBot-Basis-' + currentVersion + '.zip').send(zip)
})
app.post(
  '/api/update',
  multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ZIP, files: 1, fields: 0 } }).single(
    'file',
  ),
  (req, res, next) => next(),
)
app.get('/api/state', (req, res) => res.json(dashboard(req)))
app.get('/uploads/:name', (req, res) => {
  if (!/^[a-f0-9-]{36}\.webp$/.test(req.params.name)) return res.sendStatus(404)
  res.sendFile(req.params.name, { root: engine.uploads, cacheControl: false })
})
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 1 },
})
app.post('/api/upload', upload.single('file'), async (req, res) => {
  const buffer = req.file?.buffer
  if (!buffer) throw new Error('Kies een afbeelding.')
  const img = sharp(buffer, { limitInputPixels: 32_000_000 })
  const meta = await img.metadata().catch(() => ({}))
  if (!['png', 'jpeg', 'webp', 'gif'].includes(meta.format))
    throw new Error('Gebruik een geldige PNG, JPG, WebP of GIF van maximaal 32 megapixels.')
  const name = randomUUID() + '.webp'
  const out = await img
    .rotate()
    .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer()
  if (req.headers['x-bengie-instance'] !== engine.status().instance)
    throw new Error('De omgeving is gewijzigd.')
  await writeFile(join(engine.uploads, name), out, { mode: 0o600 })
  res.json({ url: '/uploads/' + name })
})
app.post('/api/crop', async (req, res) => {
  const unit = z.number().min(0).max(1)
  const { url, banner, x, y, zoom } = z
    .object({
      url: uploadSchema,
      banner: z.boolean(),
      x: unit,
      y: unit,
      zoom: z.number().min(1).max(4),
    })
    .parse(req.body)
  const image = sharp(engine.ctx.file(url))
  const { width, height } = await image.metadata()
  const ratio = banner ? 2.5 : 1
  const w = Math.max(1, Math.round(Math.min(width, height * ratio) / zoom))
  const h = Math.max(1, Math.round(Math.min(height, width / ratio) / zoom))
  const out = await image
    .extract({ width: w, height: h, left: Math.round((width - w) * x), top: Math.round((height - h) * y) })
    .resize(banner ? 1200 : 512, banner ? 480 : 512, { fit: 'fill' })
    .webp({ quality: 93 })
    .toBuffer()
  if (req.headers['x-bengie-instance'] !== engine.status().instance)
    throw new Error('De omgeving is gewijzigd.')
  const name = randomUUID() + '.webp'
  await writeFile(join(engine.uploads, name), out, { mode: 0o600 })
  res.json({ url: '/uploads/' + name })
})
async function switchToLive(token, guildId) {
  if (!engine.status().test) throw new Error('Verbreek eerst de huidige verbinding.')
  if (!/^\d{15,20}$/.test(guildId) || typeof token !== 'string' || !token.trim())
    throw new Error('Vul je bot-token en een geldig server-ID in.')
  const next = createEngine(dataDir, guildId)
  try {
    await next.start(token.trim())
  } catch (e) {
    await next.stop()
    throw e
  }
  await engine.stop()
  engine = next
  return { message: 'Verbonden met Discord.' }
}
app.post('/api/:method', async (req, res) => {
  if (req.headers['x-bengie-instance'] !== engine.status().instance)
    return res.status(409).json({ error: 'De omgeving is gewijzigd. Vernieuw het scherm.' })
  if (busy)
    return res.status(409).json({ error: 'Er wordt nog een actie uitgevoerd. Probeer het zo opnieuw.' })
  busy = true
  try {
    const body = req.body || {}
    let result
    switch (req.params.method) {
      case 'update': {
        const version = stageUpdate(project, req.file?.buffer)
        release = releaseInfo(project)
        result = { message: 'Versie ' + version + ' staat klaar. Herstart BengieBot om te installeren.' }
        break
      }
      case 'cancel-update':
        cancelUpdate(project)
        release = releaseInfo(project)
        result = { message: 'Klaargezette update geannuleerd.' }
        break
      case 'shutdown': {
        if (hosted) throw new Error('Stop de server via Pterodactyl.')
        res.on('finish', () => setTimeout(shutdown, 150))
        res.json({ stopped: true })
        return
      }
      case 'reconnect':
        if (!savedConnection) throw new Error('Geen botverbinding ingesteld op de server.')
        result = await switchToLive(process.env.DISCORD_TOKEN, process.env.DISCORD_GUILD_ID)
        break
      case 'connect':
        if (guildAccess) throw new Error('Gebruik de ingestelde Discord-verbinding van deze server.')
        result = await switchToLive(body.token, body.guildId)
        break
      case 'disconnect':
      case 'reset': {
        const reset = req.params.method === 'reset'
        if (reset && !engine.status().test) throw new Error('Alleen testgegevens kunnen worden hersteld.')
        await engine.stop()
        engine = createEngine(dataDir, '', reset)
        await engine.start()
        result = { message: reset ? 'Voorbeeldgegevens hersteld.' : 'Testmodus actief.' }
        break
      }
      case 'config':
        result = await engine.update(body.key, body.config)
        break
      case 'action':
        result = await engine.act(body.type, body.payload || {}, req.adminName)
        break
      default:
        throw new Error('Onbekend verzoek.')
    }
    res.json({ ...dashboard(req), result })
  } finally {
    busy = false
  }
})
app.use('/api', (req, res) => res.sendStatus(404))
if (dev) {
  const vite = await import('vite')
  const frontend = await vite.createServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  })
  app.use(frontend.middlewares)
} else {
  app.use(express.static(resolve(import.meta.dirname, '../dist')))
}
app.use((err, req, res, next) => {
  let message = err.message
  if (err instanceof z.ZodError) {
    const i = err.issues[0]
    const hint =
      i.code === 'too_small'
        ? 'Waarde te kort of te laag. Minimum ' + i.minimum
        : i.code === 'too_big'
          ? 'Waarde te lang of te hoog. Maximum ' + i.maximum
          : i.message
    message = [i.path.join(' › '), hint].filter(Boolean).join(' · ')
  } else if (err instanceof multer.MulterError)
    message =
      req.path === '/api/update'
        ? 'Kies een zip van maximaal 25 MB.'
        : 'Upload één afbeelding van maximaal 8 MB.'
  else if (err instanceof SyntaxError || err.code === 'ENOENT')
    message = 'Ongeldig verzoek of bestand niet gevonden.'
  else if (err.status === 403 || err.code === 50013)
    message = 'De bot mist Discord-rechten voor deze actie. Controleer ook de volgorde van de rollen.'
  res.status(400).json({ error: String(message || 'Actie mislukt.').slice(0, 350) })
})
await engine.start()
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE')
    console.error('Poort ' + port + ' is al bezet. Sluit de andere instantie of kies een andere PORT.')
  else console.error(err.message)
  process.exit(1)
})
server.listen(port, host, () => console.log('BengieBot klaar · ' + currentVersion + ' · ' + website))
if (savedConnection) {
  busy = true
  try {
    await switchToLive(process.env.DISCORD_TOKEN, process.env.DISCORD_GUILD_ID)
  } catch {
    console.error(
      'Discord kon niet verbinden. Controleer het token, server-ID en de intents. Testmodus actief.',
    )
  } finally {
    busy = false
  }
}
const timer = setInterval(() => {
  if (!busy) engine.tick().catch(() => console.error('Periodieke update mislukt.'))
}, 30_000)
async function shutdown() {
  clearInterval(timer)
  server.close()
  await engine.stop()
  process.exit(0)
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
