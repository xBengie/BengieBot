import { createServer } from 'node:http'
import { dualProtocolServer } from './dual-protocol.js'
import { automaticConfig, manageCertificates } from './certificates.js'
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import express from 'express'
import { guildVerifier, isDiscordId } from './guild-access.js'

const definitions = [
  'BENGIE_ADMIN_PASSWORD',
  'BENGIE_PUBLIC_URL',
  'BENGIE_TLS_CERT',
  'BENGIE_TLS_KEY',
  'BENGIE_ACCEPT_LE_TOS',
  'BENGIE_DUCKDNS_TOKEN',
  'BENGIE_HTTP_PORT',
  'DISCORD_TOKEN',
  'DISCORD_GUILD_ID',
  'BENGIE_HOSTED',
  'DISCORD_CLIENT_ID',
  'DISCORD_CLIENT_SECRET',
  'DISCORD_ADMIN_IDS',
]
if (process.env.BENGIE_SKIP_DOTENV !== '1' && existsSync('.env')) {
  const vars = parseEnv(readFileSync('.env', 'utf8'))
  for (const name of definitions) if (!process.env[name] && vars[name]) process.env[name] = vars[name]
}

const env = process.env
export const hosted = Boolean(env.P_SERVER_UUID || env.BENGIE_HOSTED === '1')
export const port = Number(hosted ? env.SERVER_PORT || env.PORT || 3010 : env.PORT || 3010)
export const host = hosted && env.BENGIE_LOOPBACK !== '1' ? '0.0.0.0' : '127.0.0.1'
export const website = hosted ? env.BENGIE_PUBLIC_URL?.replace(/\/$/, '') : 'http://127.0.0.1:' + port
const cert = env.BENGIE_TLS_CERT,
  key = env.BENGIE_TLS_KEY
let autoTLS
export function dashboardTLS() {
  if (!hosted) return undefined
  return {
    website,
    ...(autoTLS ? autoTLS.status() : { method: cert ? 'file' : 'proxy' }),
  }
}

const clientId = env.DISCORD_CLIENT_ID,
  clientSecret = env.DISCORD_CLIENT_SECRET?.trim(),
  guildId = env.DISCORD_GUILD_ID,
  botToken = env.DISCORD_TOKEN?.trim()
const access = env.DISCORD_ADMIN_IDS?.trim() || ''
export const guildAccess =
  hosted &&
  (access === 'manage_guild' || (!access && Boolean(clientId && clientSecret && botToken && guildId)))
const adminIds = new Set(
  (guildAccess ? '' : access)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)
const guildConfigured = isDiscordId(guildId) && Boolean(botToken)
const discordEnabled = Boolean(
  isDiscordId(clientId) &&
  clientSecret &&
  (guildAccess ? guildConfigured : adminIds.size && [...adminIds].every(isDiscordId)),
)
const passwordEnabled = Boolean(env.BENGIE_ADMIN_PASSWORD)

export function makeServer(app, dev) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Controleer de toegewezen serverpoort.')
  if (!hosted) return createServer(app)
  if (dev) throw new Error('Start een gehoste server zonder --dev en gebruik de gebouwde interface.')
  if (!website?.startsWith('https://') || !URL.canParse(website) || new URL(website).origin !== website)
    throw new Error(
      'Vul BENGIE_PUBLIC_URL in met de exacte HTTPS-URL zonder pad, bijvoorbeeld https://bot.example.org.',
    )
  if (guildAccess && !guildConfigured)
    throw new Error('Controleer DISCORD_GUILD_ID en DISCORD_TOKEN voor toegang via Discord-serverrechten.')
  if ((clientId || clientSecret || access) && !discordEnabled)
    throw new Error('Controleer DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET en DISCORD_ADMIN_IDS voor OAuth2.')
  if (!discordEnabled && !passwordEnabled)
    throw new Error('Configureer Discord OAuth2 of stel BENGIE_ADMIN_PASSWORD in.')
  if (
    passwordEnabled &&
    (env.BENGIE_ADMIN_PASSWORD.trim().length < 16 || env.BENGIE_ADMIN_PASSWORD.length > 512)
  )
    throw new Error('Stel BENGIE_ADMIN_PASSWORD in met 16 tot 512 tekens.')
  if (Boolean(cert) !== Boolean(key)) throw new Error('Geef zowel BENGIE_TLS_CERT als BENGIE_TLS_KEY op.')
  const automatic = automaticConfig(env, website, port)
  if (automatic) {
    const server = dualProtocolServer(app, website)
    autoTLS = manageCertificates(server, automatic)
    server.once('listening', autoTLS.start)
    server.once('close', autoTLS.stop)
    return server
  }
  if (cert && key)
    return dualProtocolServer(app, website, { cert: readFileSync(cert), key: readFileSync(key) })
  console.log('HTTPS via proxy. Laat de proxy Host behouden en X-Forwarded-Proto op https zetten.')
  return createServer(app)
}

export function originGuard(req, res, next) {
  if (hosted) {
    if (req.headers.host !== new URL(website).host || (req.headers.origin && req.headers.origin !== website))
      return res.sendStatus(403)
    if (cert || autoTLS) {
      if (!req.socket.encrypted) return res.sendStatus(403)
    } else if (req.headers['x-forwarded-proto'] !== 'https') return res.sendStatus(403)
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== website)
      return res.sendStatus(403)
    res.set('Strict-Transport-Security', 'max-age=31536000')
  } else {
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)) return res.sendStatus(403)
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return res.sendStatus(403)
  }
  next()
}

const digest = (value) => createHash('sha256').update(value, 'utf8').digest()
const cookieName = '__Host-bengie'
const cookieOpts = { path: '/', httpOnly: true, secure: true, sameSite: 'strict' }
function readCookie(req, name = cookieName) {
  return req.headers.cookie
    ?.split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(name + '='))
    ?.slice(name.length + 1)
}

export function protectDashboard(app) {
  if (!hosted) return
  const secret = passwordEnabled ? digest(env.BENGIE_ADMIN_PASSWORD) : null
  const verify = guildAccess ? guildVerifier(guildId, botToken) : null
  const sessions = new Map()
  const failures = []
  const window = 60_000
  const unauthorized = (res) =>
    res
      .status(401)
      .json({ login: true, passwordEnabled, discordEnabled, ...(guildAccess && { guildAccess }) })
  const readCache = 30_000
  function session(req, res, username, userId, checkedAt = Date.now()) {
    sessions.delete(readCookie(req))
    const id = randomBytes(32).toString('hex')
    const duration = 8 * 3600_000
    if (sessions.size >= 12) sessions.delete(sessions.keys().next().value)
    sessions.set(id, { username, userId, expiry: Date.now() + duration, nextCheck: checkedAt + readCache })
    res.cookie(cookieName, id, { ...cookieOpts, maxAge: duration })
  }
  if (discordEnabled) setupDiscordLogin(app, session, verify)
  app.post('/api/login', express.json({ limit: '4kb' }), (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (!passwordEnabled) return unauthorized(res)
    const now = Date.now()
    while (failures[0] < now - window) failures.shift()
    // A single administrator account. Bound attempts globally, independent of forwarded IPs.
    if (failures.length >= 10) {
      res.set('Retry-After', '60')
      return res.status(429).json({ error: 'Te veel pogingen. Wacht een minuut en probeer het opnieuw.' })
    }
    const password = req.body?.password
    if (typeof password !== 'string' || !timingSafeEqual(secret, digest(password))) {
      failures.push(now)
      return res.status(401).json({ error: 'Onjuist wachtwoord.' })
    }
    failures.length = 0
    session(req, res, 'Beheerder')
    res.json({ ok: true })
  })
  async function check(active) {
    const checkedAt = Date.now()
    if (!(await verify(active.userId))) return false
    active.nextCheck = checkedAt + readCache
    return true
  }
  app.use(['/api', '/uploads'], async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const id = readCookie(req)
    const active = sessions.get(id)
    if (!(active?.expiry > Date.now())) {
      sessions.delete(id)
      return unauthorized(res)
    }
    const reading = req.method === 'GET' || req.method === 'HEAD'
    if (active.userId && (!reading || active.nextCheck <= Date.now())) {
      // Share a concurrent refresh across reads only. Every write needs its own fresh decision.
      if (reading && !active.refresh)
        active.refresh = check(active).finally(() => {
          active.refresh = null
        })
      const allowed = await (reading ? active.refresh : check(active)).catch(() => false)
      if (!allowed || sessions.get(id) !== active || active.expiry <= Date.now()) {
        sessions.delete(id)
        return unauthorized(res)
      }
    }
    req.adminName = active.username
    next()
  })
  app.post('/api/logout', (req, res) => {
    sessions.delete(readCookie(req))
    res.clearCookie(cookieName, cookieOpts).json({ ok: true })
  })
}

// This short-lived cookie must survive the top-level return from Discord.
// The actual dashboard session is separate and always SameSite=Strict.
function setupDiscordLogin(app, session, verify) {
  const pending = new Map()
  let callbacks = 0
  const redirectUri = website + '/auth/discord/callback'
  const name = '__Host-bengie-oauth'
  const cookie = { ...cookieOpts, sameSite: 'lax' }
  const nonce = () => randomBytes(32).toString('base64url')
  app.get('/auth/discord', (req, res) => {
    res.set('Cache-Control', 'no-store')
    const id = nonce(),
      state = nonce(),
      verifier = nonce()
    const ttl = 5 * 60_000
    pending.delete(readCookie(req, name))
    if (pending.size >= 256) pending.delete(pending.keys().next().value)
    pending.set(id, { state, verifier, expires: Date.now() + ttl })
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'identify',
      state,
      code_challenge_method: 'S256',
      code_challenge: digest(verifier).toString('base64url'),
    })
    res.cookie(name, id, { ...cookie, maxAge: ttl })
    res.redirect('https://discord.com/oauth2/authorize?' + params)
  })
  app.get('/auth/discord/callback', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    const id = readCookie(req, name)
    const flow = pending.get(id)
    pending.delete(id)
    res.clearCookie(name, cookie)
    const { iss, code, state } = req.query
    const fail = () => res.redirect('/?login=failed')
    if (
      !flow ||
      state !== flow.state ||
      flow.expires < Date.now() ||
      typeof code !== 'string' ||
      !code ||
      code.length > 1024
    )
      return fail()
    if (iss !== undefined && iss !== 'https://discord.com') return fail()
    if (callbacks >= 8) return fail()
    callbacks++
    try {
      const body = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code,
        code_verifier: flow.verifier,
      })
      const tokens = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
      if (!tokens.ok) return fail()
      const { access_token } = await tokens.json()
      if (!access_token) return fail()
      const profile = await fetch('https://discord.com/api/v10/users/@me', {
        headers: { Authorization: 'Bearer ' + access_token },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
      if (!profile.ok) return fail()
      const user = await profile.json()
      // The OAuth access token is never saved or returned to the frontend.
      if (!isDiscordId(user?.id) || user.bot || user.system) return res.redirect('/?login=denied')
      const checkedAt = Date.now()
      const allowed = verify ? await verify(user.id) : adminIds.has(user.id)
      if (!allowed) return res.redirect('/?login=denied')
      session(req, res, user.username || 'Discord-beheerder', verify ? user.id : undefined, checkedAt)
      res.redirect('/')
    } catch {
      return fail()
    } finally {
      callbacks--
    }
  })
}
