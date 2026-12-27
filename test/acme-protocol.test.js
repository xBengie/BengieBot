import assert from 'node:assert/strict'
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempDisposable, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import acme from 'acme-client'
import { issueCertificate } from '../server/certificates.js'

const nonce = () => randomBytes(24).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('base64url')
const decode = (value) => JSON.parse(Buffer.from(value, 'base64url').toString())
const placeholder = 'test-only-chain'

// Only the CA and the public proof are simulated. The actual ACME client
// creates the account key, signs the requests, polls and sends a DER CSR.
async function localOrder(t, hostname, type, method, authorizedName = hostname) {
  await using folder = await mkdtempDisposable(join(tmpdir(), 'bengiebot-acme-'))
  const identifier = { type, value: hostname }
  const token = nonce()
  const issued = new Set()
  let account, expectedProof, presented, completed, verified, csr, failure
  const server = createServer(async (req, res) => {
    function json(body, location) {
      res.writeHead(location ? 201 : 200, {
        'Content-Type': 'application/json',
        ...(location && { Location: base + location }),
      })
      res.end(JSON.stringify(body))
    }
    try {
      const fresh = nonce()
      issued.add(fresh)
      res.setHeader('Replay-Nonce', fresh)
      if (req.url === '/directory')
        return json({
          newNonce: base + '/nonce',
          newAccount: base + '/account',
          newOrder: base + '/order',
          meta: { profiles: { shortlived: 'Test' } },
        })
      if (req.url === '/nonce') {
        assert.equal(req.method, 'HEAD')
        return res.writeHead(204).end()
      }

      assert.equal(req.method, 'POST')
      let raw = ''
      for await (const chunk of req) raw += chunk
      const jws = JSON.parse(raw)
      const header = decode(jws.protected)
      const payload = jws.payload ? decode(jws.payload) : null
      assert.equal(header.url, base + req.url)
      assert.ok(issued.delete(header.nonce))
      if (req.url === '/account') {
        account = createPublicKey({ key: header.jwk, format: 'jwk' })
        const thumbprint = digest(JSON.stringify(header.jwk, Object.keys(header.jwk).sort()))
        expectedProof = token + '.' + thumbprint
      } else assert.equal(header.kid, base + '/account/1')
      assert.ok(
        verify(
          'sha256',
          Buffer.from(jws.protected + '.' + jws.payload),
          { key: account, dsaEncoding: 'ieee-p1363' },
          Buffer.from(jws.signature, 'base64url'),
        ),
      )

      switch (req.url) {
        case '/account':
          assert.equal(payload.termsOfServiceAgreed, true)
          return json({ status: 'valid' }, '/account/1')
        case '/order':
          assert.deepEqual(payload.identifiers, [identifier])
          assert.equal(payload.profile, type === 'ip' ? 'shortlived' : undefined)
          return json(
            { status: 'pending', authorizations: [base + '/auth'], finalize: base + '/finalize' },
            '/order/1',
          )
        case '/auth':
          return json({
            status: 'pending',
            identifier: { type, value: authorizedName },
            challenges: [
              { type: 'tls-alpn-01', token: nonce(), url: base + '/unused' },
              { type: method, token, url: base + '/proof' },
            ],
          })
        case '/proof':
          assert.equal(presented, method === 'dns-01' ? digest(expectedProof) : expectedProof)
          if (payload) {
            assert.deepEqual(payload, {})
            completed = true
            return json({ status: 'processing' })
          }
          assert.ok(completed)
          verified = true
          return json({ status: 'valid' })
        case '/finalize':
          assert.ok(verified)
          csr = Buffer.from(payload.csr, 'base64url')
          return json({ status: 'processing' })
        case '/order/1':
          return json(csr ? { status: 'valid', certificate: base + '/chain' } : { status: 'ready' })
        case '/chain':
          assert.ok(csr)
          return res.writeHead(200, { 'Content-Type': 'application/pem-certificate-chain' }).end(placeholder)
        default:
          assert.fail('Onverwacht ACME-pad')
      }
    } catch (error) {
      failure = error
      res.writeHead(400).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  // Disable even environment-configured proxies and refuse to follow redirects.
  const guard = acme.axios.interceptors.request.use((config) => {
    assert.equal(new URL(config.url).origin, base)
    return { ...config, proxy: false, maxRedirects: 0, timeout: 3000 }
  })
  t.after(async () => {
    acme.axios.interceptors.request.eject(guard)
    await new Promise((resolve) => server.close(resolve))
  })
  const deps = {
    client: (accountKey) =>
      new acme.Client({
        accountKey,
        directoryUrl: base + '/directory',
        backoffMin: 5,
        backoffMax: 10,
        backoffAttempts: 2,
      }),
    async http(options, challenge, proof, prove) {
      assert.equal(method, 'http-01')
      assert.equal(challenge, token)
      presented = proof
      await prove()
    },
    async dns(options, proof, prove) {
      assert.equal(method, 'dns-01')
      presented = proof
      await prove()
    },
  }
  const pending = issueCertificate({ hostname, method }, folder.path, AbortSignal.timeout(8000), deps).catch(
    (error) => {
      throw failure ?? error
    },
  )
  if (authorizedName !== hostname) {
    await assert.rejects(pending, /Onverwachte certificaataanvraag/)
    assert.equal(presented, undefined)
    assert.equal(csr, undefined)
    return
  }
  const pair = await pending
  assert.ifError(failure)
  assert.equal(pair.cert, placeholder)
  assert.ok(account.equals(createPublicKey(await readFile(join(folder.path, 'account.pem')))))
  const siteKey = createPublicKey(pair.key)
  assert.ok(!account.equals(siteKey))
  assert.ok(csr.includes(siteKey.export({ type: 'spki', format: 'der' })))
  const pem =
    '-----BEGIN CERTIFICATE REQUEST-----\n' + csr.toString('base64') + '\n-----END CERTIFICATE REQUEST-----'
  assert.deepEqual(acme.crypto.readCsrDomains(pem).altNames, [hostname])
}

test('ACME vraagt een kortlopend IP-certificaat aan met HTTP-01', (t) =>
  localOrder(t, '192.0.2.17', 'ip', 'http-01'))
test('ACME vraagt een domeincertificaat aan met DNS-01', (t) =>
  localOrder(t, 'dashboard.test', 'dns', 'dns-01'))
test('ACME weigert een andere hostnaam vóór het publiceren van een bewijs', (t) =>
  localOrder(t, 'dashboard.test', 'dns', 'http-01', 'other.test'))
