import { createHash, sign, verify, randomUUID } from 'node:crypto'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve, relative, isAbsolute } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { z } from 'zod'

export const project = resolve(import.meta.dirname, '..')
export const MAX_ZIP = 25 * 1024 * 1024
const publicPath = 'release-public.pem',
  manifestPath = 'release-manifest.json',
  stagePath = 'updates/BengieBot.zip'
const json = (data) => JSON.parse(Buffer.from(data).toString('utf8'))
const hash = (data) => createHash('sha256').update(data).digest('hex')
const versionRule = z.string().regex(/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/)
const pkg = (root) => json(readFileSync(join(root, 'package.json')))
export const currentVersion = versionRule.parse(pkg(project).version)
const repo = pkg(project).bengieRepository
export const defaultFeed = repo
  ? 'https://github.com/' + repo + '/releases/latest/download/bengiebot.json'
  : ''
export function newer(candidate, installed) {
  const a = versionRule.parse(candidate).split('.').map(Number),
    b = versionRule.parse(installed).split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}
function requireValue(ok, message) {
  if (!ok) throw new Error(message)
}
function safe(root, name) {
  requireValue(
    !name.includes('..') && !isAbsolute(name) && /^(?:[a-zA-Z0-9._ -]+\/)*[a-zA-Z0-9._ -]+$/.test(name),
    'Ongeldig bestandspad.',
  )
  const source = resolve(root)
  let path = source
  for (const part of name.split('/')) {
    requireValue(!/[. ]$/.test(part), 'Ongeldig bestandspad.')
    path = join(path, part)
    if (existsSync(path))
      requireValue(!lstatSync(path).isSymbolicLink(), 'Symbolische koppeling niet toegestaan.')
  }
  requireValue(!relative(source, path).startsWith('..'), 'Pad buiten de installatie.')
  return path
}
const allowed = (name) =>
  /^(?:package(-lock)?\.json|index\.html|vite\.config\.js|Start BengieBot\.cmd|README\.md|ONTWERP\.md|\.env\.example|\.gitignore|\.prettierrc\.json|release-public\.pem|release-manifest\.json|(?:test|server|src|scripts|hosting|public|third-party|dist|dist\/assets)\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.(?:js|jsx|html|json|css|svg|png|woff2|sh|txt|md))$/.test(
    name,
  ) && !name.includes('..')
function signed(payload, privateKey) {
  const signature = sign(null, Buffer.from(JSON.stringify(payload)), privateKey).toString('base64')
  return { payload, signature }
}
function verifySignature(root, document, kind) {
  const { payload, signature } = document
  const key = readFileSync(safe(root, publicPath))
  requireValue(
    payload?.kind === kind &&
      typeof signature === 'string' &&
      verify(null, Buffer.from(JSON.stringify(payload)), key, Buffer.from(signature, 'base64')),
    'Deze release is niet door de vertrouwde uitgever ondertekend.',
  )
  versionRule.parse(payload.version)
  return payload
}
export function makeManifest(files, version, privateKey) {
  const digests = {}
  for (const [name, bytes] of Object.entries(files)) {
    requireValue(allowed(name) && name !== manifestPath, 'Onverwacht releasebestand: ' + name)
    digests[name] = hash(bytes)
  }
  return signed({ kind: 'bengiebot-basis', version: versionRule.parse(version), files: digests }, privateKey)
}
const notice = z.object({
  version: versionRule,
  notes: z.string().max(1500),
  url: z.string().url().startsWith('https://github.com/').max(512),
})
export function makeNotice(data, privateKey) {
  return signed({ kind: 'bengiebot-nieuws', ...notice.parse(data) }, privateKey)
}
export function verifyNotice(document, root = project) {
  return notice.parse(verifySignature(root, document, 'bengiebot-nieuws'))
}
function checkFiles(root, document, get) {
  const { version, files } = verifySignature(root, document, 'bengiebot-basis')
  for (const name of [
    'package.json',
    'package-lock.json',
    'dist/index.html',
    'server/index.js',
    'hosting/start.sh',
    publicPath,
  ])
    requireValue(files[name], 'Onvolledig pakket.')
  const verified = {}
  for (const [name, digest] of Object.entries(files)) {
    requireValue(allowed(name) && name !== manifestPath, 'Onverwacht bestand in de update.')
    const bytes = get(name)
    requireValue(bytes && hash(bytes) === digest, 'Bestand ontbreekt of is gewijzigd: ' + name)
    verified[name] = bytes
  }
  requireValue(
    hash(verified[publicPath]) === hash(readFileSync(safe(root, publicPath))),
    'Wijziging van uitgever geweigerd.',
  )
  const p = json(verified['package.json'])
  requireValue(p.name === 'bengiebot' && p.version === version, 'Versienummer klopt niet met pakket.')
  return { version, verified }
}
function inspect(root, bytes) {
  requireValue(bytes?.length && bytes.length <= MAX_ZIP, 'Kies een geldige zip van maximaal 25 MB.')
  const names = new Set()
  let total = 0
  let entries
  try {
    entries = unzipSync(bytes, {
      filter: (entry) => {
        const key = entry.name.toLowerCase()
        total += entry.originalSize
        requireValue(
          allowed(entry.name) &&
            !names.has(key) &&
            names.size < 512 &&
            total < 80 * 1024 * 1024 &&
            entry.originalSize < 20 * 1024 * 1024,
          'Onveilige zip.',
        )
        names.add(key)
        return true
      },
    })
  } catch {
    throw new Error('Gebruik de originele, ongewijzigde BengieBot-zip.')
  }
  requireValue(entries[manifestPath], 'Dit bestand is geen ondertekende BengieBot-release.')
  const { version, verified } = checkFiles(root, json(entries[manifestPath]), (name) => entries[name])
  requireValue(Object.keys(verified).length + 1 === names.size, 'De zip bevat niet-ondertekende bestanden.')
  requireValue(newer(version, pkg(root).version), 'Dit is geen nieuwere versie van BengieBot.')
  return { version, files: { ...verified, [manifestPath]: entries[manifestPath] } }
}
export function downloadRelease(root) {
  const manifest = readFileSync(safe(root, manifestPath))
  const { verified } = checkFiles(root, json(manifest), (name) => readFileSync(safe(root, name)))
  return Buffer.from(zipSync({ ...verified, [manifestPath]: manifest }, { level: 4 }))
}
function put(path, bytes) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, path)
}
export function stageUpdate(root, bytes) {
  const path = safe(root, stagePath)
  requireValue(!existsSync(path), 'Er staat al een update klaar.')
  const { version } = inspect(root, bytes)
  put(path, bytes)
  return version
}
export function cancelUpdate(root) {
  const path = safe(root, stagePath)
  if (existsSync(path)) unlinkSync(path)
}
export function releaseInfo(root) {
  const pending = safe(root, stagePath)
  const latest = safe(root, 'updates/last.json')
  let pendingVersion = '',
    lastUpdate = ''
  if (existsSync(pending)) {
    try {
      requireValue(lstatSync(pending).size <= MAX_ZIP, 'Ongeldig pakket.')
      pendingVersion = inspect(root, readFileSync(pending)).version
    } catch {
      pendingVersion = 'ongeldig pakket'
    }
  }
  if (existsSync(latest)) lastUpdate = json(readFileSync(latest)).date
  return {
    version: pkg(root).version,
    packageAvailable: existsSync(join(root, manifestPath)),
    pendingVersion,
    lastUpdate,
  }
}
export function applyUpdate(root, dataDir) {
  const path = safe(root, stagePath)
  if (!existsSync(path)) return null
  requireValue(lstatSync(path).size <= MAX_ZIP, 'Updatebestand groter dan 25 MB.')
  const { version, files } = inspect(root, readFileSync(path))
  const previous = pkg(root).version
  const date = new Date().toISOString()
  const backup = safe(
    root,
    'backups/' + previous + '-' + date.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8),
  )
  const changed = []
  mkdirSync(backup, { recursive: true, mode: 0o700 })
  if (dataDir && existsSync(dataDir)) {
    const rel = relative(resolve(dataDir), backup)
    requireValue(rel.startsWith('..') || isAbsolute(rel), 'Gebruik een aparte gegevensmap.')
    cpSync(dataDir, join(backup, 'data'), { recursive: true })
  }
  for (const name of Object.keys(files)) {
    const target = safe(root, name)
    if (existsSync(target)) put(join(backup, 'app', name), readFileSync(target))
  }
  try {
    for (const [name, bytes] of Object.entries(files)) {
      const target = safe(root, name)
      if (existsSync(target) && hash(readFileSync(target)) === hash(bytes)) continue
      put(target, bytes)
      changed.push(name)
    }
    put(safe(root, 'updates/last.json'), JSON.stringify({ previous, version, date }))
    unlinkSync(path)
  } catch (error) {
    for (const name of changed.reverse()) {
      const target = safe(root, name),
        old = join(backup, 'app', name)
      if (existsSync(old)) put(target, readFileSync(old))
      else unlinkSync(target)
    }
    throw error
  }
  return version
}
