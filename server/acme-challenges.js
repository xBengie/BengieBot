import { Resolver } from 'node:dns/promises'
import { createServer } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'

const resolver = new Resolver({ timeout: 3500, tries: 2 })
export class SetupError extends Error {}

async function duckRequest({ hostname, token }, txt, clear, signal) {
  // DuckDNS uses a GET API. Never log the URL or pass an upstream error to the console.
  const url = new URL('https://www.duckdns.org/update')
  const params = { domains: hostname.split('.')[0], token, txt }
  if (clear) params.clear = 'true'
  url.search = new URLSearchParams(params)
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  })
  if (!res.ok || (await res.text()).trim() !== 'OK')
    throw new SetupError('DuckDNS weigert de wijziging. Controleer de gekozen naam en het DuckDNS-token.')
}

async function currentTxt(name) {
  try {
    return (await resolver.resolveTxt(name)).map((parts) => parts.join('')).filter(Boolean)
  } catch (e) {
    if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return []
    throw new SetupError('DNS kon de TXT-records niet lezen. Controleer de DNS-instellingen van de host.')
  }
}

// DuckDNS has one TXT value per hostname. Use a dedicated hostname and
// leave unrelated values untouched, including a change made during issuance.
export async function proveDns(options, txt, prove, signal, deps = {}) {
  const update = deps.update ?? duckRequest
  const read = deps.read ?? currentTxt
  const delay = deps.delay ?? sleep
  const name = '_acme-challenge.' + options.hostname
  const before = await read(name)
  if (before.some((value) => value !== txt && value !== deps.lastProof))
    throw new SetupError(
      'Deze DuckDNS-naam bevat al een TXT-record. Gebruik een aparte naam zonder TXT-record.',
    )
  signal.throwIfAborted()
  // A hard restart can interrupt the update or its cleanup. Keep only the
  // last public proof for this hostname so a retry can replace our own TXT.
  deps.remember?.(txt)
  await update(options, txt, false, signal)
  try {
    for (let i = 0; i < 30; i++) {
      await delay(5000, undefined, { signal })
      if ((await read(name)).includes(txt)) {
        // Give the other authoritative servers time to catch up.
        await delay(10000, undefined, { signal })
        return await prove()
      }
    }
    throw new SetupError(
      'Het TXT-record is nog niet zichtbaar. Controleer de DuckDNS-naam en probeer later opnieuw.',
    )
  } finally {
    try {
      const now = await read(name)
      if (!now.length || now.every((v) => v === txt))
        await update(options, txt, true, AbortSignal.timeout(12000))
    } catch {
      console.warn(
        'HTTPS · Tijdelijk TXT-record niet opgeruimd. Controleer DuckDNS voor de volgende verlenging.',
      )
    }
  }
}

export async function proveHttp({ hostname, httpPort }, token, value, prove, signal) {
  if (!/^[\w-]{16,256}$/.test(token)) throw new Error('ACME-token ontbreekt.')
  const server = createServer(
    { maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 10000 },
    (req, res) => {
      res.setHeader('Connection', 'close')
      res.setHeader('Cache-Control', 'no-store')
      const name = req.headers.host?.toLowerCase()
      if (
        req.method !== 'GET' ||
        req.url !== '/.well-known/acme-challenge/' + token ||
        (name !== hostname && name !== hostname + ':80')
      )
        return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(value)
    },
  )
  server.maxConnections = 64
  server.setTimeout(8000)
  const stop = () => {
    server.close()
    server.closeAllConnections()
  }
  signal.throwIfAborted()
  try {
    await new Promise((ok, fail) => {
      server.once('error', () =>
        fail(
          new SetupError(
            'De validatiepoort is bezet of geblokkeerd. Gebruik DuckDNS of laat de hoster poort 80 koppelen.',
          ),
        ),
      )
      server.listen(httpPort, '0.0.0.0', ok)
    })
    signal.addEventListener('abort', stop, { once: true })
    signal.throwIfAborted()
    return await prove()
  } finally {
    signal.removeEventListener('abort', stop)
    stop()
  }
}
