import { createServer as createTCP } from 'node:net'
import { createServer as createHTTP } from 'node:http'
import { createServer as createHTTPS } from 'node:https'

// Only TLS requests reach the dashboard. The cleartext handler cannot read
// sessions and always uses the configured origin, never the incoming URL.
export function dualProtocolServer(app, website, tlsOptions) {
  const origin = new URL(website)
  if (origin.protocol !== 'https:' || origin.origin !== website)
    throw new TypeError('Geef het publieke HTTPS-adres zonder pad op.')

  const { key, cert, ...options } = tlsOptions ?? {}
  let ready = false
  const secure = createHTTPS(
    {
      minVersion: 'TLSv1.2',
      handshakeTimeout: 10_000,
      headersTimeout: 15_000,
      connectionsCheckingInterval: 1000,
      ...options,
    },
    app,
  )
  secure.setTimeout(60_000)

  const plain = createHTTP({
    maxHeaderSize: 8192,
    headersTimeout: 5000,
    requestTimeout: 5000,
    connectionsCheckingInterval: 1000,
  })
  plain.maxRequestsPerSocket = 1
  function redirect(req, res) {
    const headers = {
      Connection: 'close',
      'Content-Length': '0',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    }
    if (!ready) res.writeHead(503, headers)
    else if (req.method !== 'GET' && req.method !== 'HEAD')
      res.writeHead(405, { ...headers, Allow: 'GET, HEAD' })
    else if (
      req.headers.expect ||
      req.headers.upgrade ||
      req.headers['transfer-encoding'] ||
      Number(req.headers['content-length'] || 0) !== 0
    )
      res.writeHead(400, headers)
    else res.writeHead(308, { ...headers, Location: origin.href })
    res.end()
  }
  plain.on('request', redirect)
  plain.on('checkContinue', redirect)
  plain.on('checkExpectation', redirect)

  const pending = new Set()
  const server = createTCP((socket) => {
    // This absolute deadline also covers clients sending a partial plain
    // request one byte at a time. TLS has its own handshake deadline.
    pending.add(socket)
    const deadline = setTimeout(() => socket.destroy(), 5000).unref()
    socket.once('close', () => {
      pending.delete(socket)
      clearTimeout(deadline)
    })
    socket.on('error', () => socket.destroy())
    socket.once('readable', () => {
      const first = socket.read(1)
      if (!first) return socket.destroy()
      socket.unshift(first)
      if (first[0] === 0x16) {
        if (!ready) return socket.destroy()
        pending.delete(socket)
        clearTimeout(deadline)
        secure.emit('connection', socket)
      } else if (first[0] >= 65 && first[0] <= 90) {
        plain.emit('connection', socket)
        socket.resume()
      } else socket.destroy()
    })
  })
  server.maxConnections = 256
  // Both protocol handlers share the TCP listener. Forward the lifecycle
  // event that starts Node's built-in request and header timeout checks.
  server.on('listening', () => {
    plain.emit('listening')
    secure.emit('listening')
  })
  server.on('close', () => {
    plain.close()
    secure.close()
  })
  const close = server.close.bind(server)
  server.close = (callback) => {
    close(callback)
    // Raw net.Server does not reap HTTP keep-alive connections on shutdown.
    secure.closeIdleConnections()
    for (const socket of pending) socket.destroy()
    return server
  }
  server.setSecureContext = (credentials) => {
    if (!credentials?.key || !credentials.cert)
      throw new TypeError('Een TLS-sleutel en certificaat zijn vereist.')
    secure.setSecureContext({ minVersion: 'TLSv1.2', ...options, ...credentials })
    ready = true
  }
  if (key && cert) server.setSecureContext({ key, cert })
  return server
}
