import { isIPv4 } from 'node:net'
import { X509Certificate, createPrivateKey, randomUUID } from 'node:crypto'
import { createSecureContext } from 'node:tls'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { proveDns, proveHttp, SetupError } from './acme-challenges.js'

const hour = 3600000
const domain = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
export function automaticConfig(env, website, port) {
  const consent = env.BENGIE_ACCEPT_LE_TOS?.trim()
  const token = env.BENGIE_DUCKDNS_TOKEN?.trim()
  if (!consent || consent === '0') {
    if (token)
      throw new Error('Controleer de voorwaarden van Let’s Encrypt voor je BENGIE_ACCEPT_LE_TOS=1 instelt.')
    return null
  }
  if (consent !== '1' || env.BENGIE_TLS_CERT || env.BENGIE_TLS_KEY)
    throw new Error(
      'Gebruik voor automatische HTTPS uitsluitend BENGIE_ACCEPT_LE_TOS=1 en laat de TLS-bestandspaden leeg.',
    )
  const hostname = new URL(website).hostname
  if (token) {
    if (
      !domain.test(hostname) ||
      !/^[a-z0-9-]+\.duckdns\.org$/.test(hostname) ||
      !/^[a-zA-Z0-9_-]{16,128}$/.test(token)
    )
      throw new Error(
        'Controleer BENGIE_DUCKDNS_TOKEN en gebruik https://jouwnaam.duckdns.org:poort als publieke URL.',
      )
    return { hostname, method: 'dns-01', token }
  }
  if (hostname.endsWith('.duckdns.org')) throw new Error('Vul voor deze hostnaam BENGIE_DUCKDNS_TOKEN in.')
  if (isIPv4(hostname)) {
    const [a, b] = hostname.split('.').map(Number)
    if (
      [0, 10, 127].includes(a) ||
      a >= 224 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    )
      throw new Error('Kies voor Let’s Encrypt een publiek IPv4-adres.')
  } else if (!domain.test(hostname) || /\.(localhost|local|internal|invalid|test|example)$/.test(hostname)) {
    throw new Error('Kies voor Let’s Encrypt een publieke hostnaam of een publiek IPv4-adres.')
  }
  const httpPort = Number(env.BENGIE_HTTP_PORT || 80)
  if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535 || httpPort === port)
    throw new Error(
      'Kies voor HTTP-validatie een vrije tweede poort die via publieke poort 80 bereikbaar is.',
    )
  return { hostname, method: 'http-01', httpPort }
}

function save(path, data) {
  const temp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, data, { flag: 'wx', mode: 0o600 })
  renameSync(temp, path)
}

function read(path) {
  if (!existsSync(path)) return null
  const info = lstatSync(path)
  if (!info.isFile() || info.size > 96000) throw new SetupError('Controleer de bestanden in .bengie-tls/.')
  return readFileSync(path, 'utf8')
}

async function newClient(accountKey) {
  const { default: acme } = await import('acme-client')
  acme.axios.defaults.timeout = 15000
  acme.axios.defaults.maxRedirects = 0
  acme.axios.defaults.acmeSettings.retryMaxAttempts = 1
  return new acme.Client({ directoryUrl: acme.directory.letsencrypt.production, accountKey })
}

export async function issueCertificate(options, directory, signal, deps = {}) {
  const { default: acme } = await import('acme-client')
  const file = join(directory, 'account.pem')
  let accountKey = read(file)
  if (!accountKey) {
    accountKey = await acme.crypto.createPrivateEcdsaKey()
    save(file, accountKey)
  }
  const { hostname, method } = options
  const ip = isIPv4(hostname)
  const client = await (deps.client ?? newClient)(accountKey)
  const identifier = { type: ip ? 'ip' : 'dns', value: hostname }
  signal.throwIfAborted()
  await client.createAccount({ termsOfServiceAgreed: true })
  const order = await client.createOrder({ identifiers: [identifier], ...(ip && { profile: 'shortlived' }) })
  const authorizations = await client.getAuthorizations(order)
  const [auth] = authorizations
  if (
    authorizations.length !== 1 ||
    auth?.identifier?.type !== identifier.type ||
    auth.identifier.value !== hostname ||
    auth.wildcard
  )
    throw new Error('Onverwachte certificaataanvraag.')
  if (auth.status !== 'valid') {
    const challenge = auth.challenges.find((c) => c.type === method)
    if (!challenge) throw new Error('Geen geschikte validatiemethode.')
    const proof = await client.getChallengeKeyAuthorization(challenge)
    const prove = async () => {
      signal.throwIfAborted()
      await client.completeChallenge(challenge)
      await client.waitForValidStatus(challenge)
    }
    if (method === 'dns-01') {
      const marker = join(directory, hostname + '.proof')
      await (deps.dns ?? proveDns)(options, proof, prove, signal, {
        lastProof: read(marker),
        remember: (value) => save(marker, value),
      })
    } else await (deps.http ?? proveHttp)(options, challenge.token, proof, prove, signal)
  }
  signal.throwIfAborted()
  await client.waitForValidStatus(order)
  const [key, csr] = await acme.crypto.createCsr(
    { altNames: [hostname] },
    await acme.crypto.createPrivateEcdsaKey(),
  )
  const finalized = await client.finalizeOrder(order, csr)
  const cert = await client.getCertificate(finalized)
  return { key: key.toString(), cert: cert.toString() }
}

function inspect(credentials, hostname, now) {
  const x = new X509Certificate(credentials.cert)
  const match = isIPv4(hostname)
    ? x.checkIP(hostname)
    : x.checkHost(hostname, { wildcards: false, subject: 'never' })
  const start = x.validFromDate.getTime(),
    end = x.validToDate.getTime()
  if (!match || start > now || !x.checkPrivateKey(createPrivateKey(credentials.key)))
    throw new Error('Ongeldig TLS-paar.')
  if (end <= now) return null
  createSecureContext({ key: credentials.key, cert: credentials.cert })
  return { end, renew: end - (end - start) / 3 }
}

// Keep one private keypair per site. The account and certificates live outside
// dist/, the simulator, stored bot data, backups made by the updater and releases.
export function manageCertificates(server, options, deps = {}) {
  const { hostname, method } = options
  const dir = resolve(deps.directory ?? '.bengie-tls')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!lstatSync(dir).isDirectory()) throw new SetupError('Gebruik een aparte map .bengie-tls/.')
  chmodSync(dir, 0o700)
  const file = join(dir, hostname + '.json')
  const clock = deps.clock ?? Date.now
  const obtain = deps.issue ?? issueCertificate
  const controller = new AbortController()
  let valid = null,
    timer,
    running,
    warning = '',
    failures = 0
  function load(pair, store) {
    const next = inspect(pair, hostname, clock())
    if (!next || (store && next.renew <= clock())) throw new Error('Certificaat moet vernieuwd worden.')
    const credentials = { key: pair.key, cert: pair.cert }
    if (store) save(file, JSON.stringify(credentials))
    server.setSecureContext(credentials)
    valid = next
  }
  const cached = read(file)
  if (cached) {
    try {
      load(JSON.parse(cached), false)
    } catch {
      console.warn(
        'HTTPS · Het opgeslagen certificaat is verlopen of onbruikbaar. Een nieuw certificaat wordt aangevraagd.',
      )
    }
  }
  function status() {
    return { method, expires: valid?.end ?? null, renew: valid?.renew ?? null, warning }
  }
  async function check() {
    if (controller.signal.aborted || valid?.renew > clock()) return
    try {
      console.log('HTTPS · Certificaat aanvragen voor ' + hostname + ' via ' + method + '.')
      const pair = await obtain(options, dir, controller.signal)
      if (controller.signal.aborted) return
      load(pair, true)
      failures = 0
      warning = ''
      console.log(
        'HTTPS · Certificaat actief voor ' + hostname + ' tot ' + new Date(valid.end).toISOString() + '.',
      )
    } catch (e) {
      if (controller.signal.aborted) return
      failures++
      warning =
        e instanceof SetupError
          ? e.message
          : method === 'dns-01'
            ? 'Controleer je DuckDNS-naam, token, DNS-bereikbaarheid en schrijftoegang tot .bengie-tls/.'
            : 'Controleer de openbare hostnaam of het IP, de route vanaf poort 80 en schrijftoegang tot .bengie-tls/.'
      console.warn('HTTPS · ' + warning + ' BengieBot probeert het automatisch opnieuw.')
    }
  }
  function start() {
    if (controller.signal.aborted || running) return running
    clearTimeout(timer)
    running = check().finally(() => {
      running = null
      if (controller.signal.aborted) return
      const delay = failures ? Math.min(6 * hour, 15 * 60000 * 2 ** (failures - 1)) : hour
      timer = setTimeout(start, delay).unref()
    })
    return running
  }
  function stop() {
    controller.abort()
    clearTimeout(timer)
  }
  return { start, status, stop }
}
