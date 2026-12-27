import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'

// Keep the test process independent of running dev servers and saved credentials.
export async function startServer(dataDir, dev = false) {
  const listener = createServer().listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  await new Promise((resolve) => listener.close(resolve))
  const base = 'http://127.0.0.1:' + port
  const child = spawn(
    process.execPath,
    [join(import.meta.dirname, '..', 'server', 'index.js'), ...(dev ? ['--dev'] : [])],
    {
      windowsHide: true,
      env: {
        ...process.env,
        BENGIE_SKIP_DOTENV: '1',
        P_SERVER_UUID: '',
        BENGIE_HOSTED: '',
        PORT: String(port),
        BENGIE_DATA: dataDir,
        DISCORD_TOKEN: '',
        DISCORD_GUILD_ID: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  const stopped = once(child, 'close')
  async function stop() {
    if (child.exitCode === null && !child.killed) child.kill()
    await stopped
  }
  try {
    const ready = Promise.withResolvers()
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      if (output.includes(base)) ready.resolve()
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    child.once('close', () => ready.reject(new Error('Server gestopt. ' + output)))
    const timeout = setTimeout(() => ready.reject(new Error('Server niet gestart. ' + output)), 30_000)
    await ready.promise.finally(() => clearTimeout(timeout))
    const get = async () => {
      const res = await fetch(base + '/api/state')
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      return res.json()
    }
    const initial = await get()
    async function post(path, payload = {}, status = 200, instance = initial.instance) {
      const form = payload instanceof FormData
      const headers = { 'x-bengie-instance': instance }
      if (!form) headers['content-type'] = 'application/json'
      const response = await fetch(base + '/api/' + path, {
        method: 'POST',
        headers,
        body: form ? payload : JSON.stringify(payload),
      })
      const body = await response.json()
      assert.equal(response.status, status, body.error ?? path)
      return body
    }
    const act = (type, payload) => post('action', { type, payload })
    return { stop, base, initial, get, post, act }
  } catch (error) {
    await stop()
    throw error
  }
}
