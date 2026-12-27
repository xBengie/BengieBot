import { unzipSync } from 'fflate'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  lstatSync,
  realpathSync,
  renameSync,
} from 'node:fs'
import assert from 'node:assert/strict'
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parseArgs, parseEnv } from 'node:util'
import { downloadRelease, makeManifest, makeNotice, MAX_ZIP, project } from '../server/releases.js'

process.chdir(project)
const { values } = parseArgs({
  options: { github: { type: 'string' }, notes: { type: 'string', default: '' } },
})
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const { version } = pkg
const repo = values.github ?? pkg.bengieRepository ?? ''
if (repo) {
  assert(
    /^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9._-]+$/.test(repo) && !repo.endsWith('/.') && !repo.endsWith('/..'),
    'Geef de GitHub-repository op als eigenaar/repository.',
  )
}
assert(values.notes.length <= 1500, 'De releasetekst mag maximaal 1500 tekens bevatten.')
assert(!values.notes || repo, 'Gebruik --github eigenaar/repository bij --notes.')

function directory(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  assert(lstatSync(path).isDirectory(), 'Geen geldige map: ' + path)
}

function save(path, data) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, path)
}

function publisher() {
  const base = process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')
  const folder = resolve(base, 'BengieBot-publisher')
  const outsideProject = (path) => {
    const rel = relative(realpathSync(project), path)
    return isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)
  }
  assert(outsideProject(folder), 'Bewaar de uitgeverssleutel buiten het project.')
  directory(folder)
  assert(outsideProject(realpathSync(folder)), 'Bewaar de uitgeverssleutel buiten het project.')
  const privatePath = join(folder, 'release-private.pem')
  const publicPath = 'release-public.pem'
  const known = existsSync(publicPath)
  const missing = !existsSync(privatePath)
  if (missing && known) {
    throw new Error('De privésleutel van deze uitgever ontbreekt. Herstel de sleutel in ' + folder + '.')
  }
  if (missing) {
    const { privateKey } = generateKeyPairSync('ed25519')
    writeFileSync(privatePath, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
      flag: 'wx',
      mode: 0o600,
    })
    console.log('Bewaar een veilige back-up van ' + privatePath + '. Deel dit bestand nooit.')
  }
  assert(lstatSync(privatePath).isFile(), 'Ongeldige privésleutel.')
  const key = createPrivateKey(readFileSync(privatePath))
  assert.equal(key.asymmetricKeyType, 'ed25519', 'De uitgeverssleutel moet een Ed25519-sleutel zijn.')
  const publicPem = createPublicKey(key).export({ type: 'spki', format: 'pem' })
  if (known) {
    assert(lstatSync(publicPath).isFile(), 'Ongeldige publieke sleutel.')
    const existing = readFileSync(publicPath, 'utf8').replaceAll('\r\n', '\n')
    assert(existing === publicPem, 'De privésleutel hoort niet bij de publieke sleutel van deze installatie.')
  } else {
    writeFileSync(publicPath, publicPem, { flag: 'wx' })
  }
  return key
}

// Only ship project files. Never traverse the repository, uploads, credentials or runtime data.
const paths = [
  'package.json',
  'package-lock.json',
  'index.html',
  'vite.config.js',
  'README.md',
  'ONTWERP.md',
  'Start BengieBot.cmd',
  '.env.example',
  '.gitignore',
  '.prettierrc.json',
  'hosting/start.sh',
  'hosting/egg-bengiebot.json',
  'hosting/EGG.md',
  'hosting/IP-HTTPS.md',
  'hosting/Instellen.html',
]
for (const dir of ['server', 'test', 'scripts', 'src', 'dist/assets']) {
  assert(lstatSync(dir).isDirectory(), dir)
  for (const name of readdirSync(dir)) {
    if (
      /^[a-zA-Z0-9._-]+\.(js|jsx|css|woff2)$/.test(name) &&
      !name.startsWith('.') &&
      !name.endsWith('.local.js')
    )
      paths.push(dir + '/' + name)
  }
}
paths.push('dist/index.html')
for (const dir of ['public', 'dist', 'hosting']) assert(lstatSync(dir).isDirectory(), dir)
for (const dir of ['public', 'dist'])
  for (const asset of ['admin.svg', 'bengie.png', 'bengie-hoofd.png', 'banner.png', 'banner.svg'])
    paths.push(dir + '/' + asset)
const files = {}
for (const path of paths) {
  assert(lstatSync(path).isFile(), path)
  files[path] = readFileSync(path)
}
const sample = parseEnv(files['.env.example'].toString('utf8'))
for (const [name, value] of Object.entries(sample)) {
  if (/TOKEN|SECRET|PASSWORD|ADMIN_IDS|CLIENT_ID|GUILD_ID|TLS_KEY|ACCEPT_LE_TOS/.test(name)) {
    assert(!value, 'Laat geheime of persoonlijke velden leeg in .env.example.')
  }
}
const notices = {}
for (const dependency of [
  'fflate',
  'lucide-react',
  'react',
  'react-dom',
  'scheduler',
  '@fontsource-variable/inter',
  '@fontsource-variable/plus-jakarta-sans',
]) {
  notices['third-party/' + dependency.split('/').pop() + '.txt'] = readFileSync(
    'node_modules/' + dependency + '/LICENSE',
  )
}
const egg = JSON.parse(files['hosting/egg-bengiebot.json'])
assert.equal(egg.startup, 'sh hosting/start.sh')
assert(egg.variables.every((v) => !v.default_value))
assert(!files['hosting/start.sh'].includes(13), 'Het startscript moet LF-regelafbrekingen gebruiken.')
const key = publisher()
directory('third-party')
for (const [path, content] of Object.entries(notices)) save(path, content)
Object.assign(files, notices)
files['release-public.pem'] = readFileSync('release-public.pem')
const json = (data) => Buffer.from(JSON.stringify(data, null, 2) + '\n')
files['release-manifest.json'] = json(makeManifest(files, version, key))
save('release-manifest.json', files['release-manifest.json'])

// Use the very same verification and packing path as the dashboard download.
const zip = downloadRelease(project)
assert(zip.length <= MAX_ZIP, 'Deze release is groter dan 25 MB.')
const checked = unzipSync(zip)
assert.deepEqual(Object.keys(checked).sort(), Object.keys(files).sort())
for (const [name, bytes] of Object.entries(checked)) assert(Buffer.from(bytes).equals(files[name]), name)
directory('release')
const filename = 'BengieBot-Basis-' + version + '.zip'
const output = 'release/' + filename
save(output, zip)
if (repo) {
  const url = 'https://github.com/' + repo + '/releases/download/v' + version + '/' + filename
  const notice = makeNotice({ version, notes: values.notes, url }, key)
  save('release/bengiebot.json', json(notice))
  console.log('Ondertekende updatebeschrijving bewaard in release/bengiebot.json.')
}
console.log(
  output + ' · ' + Object.keys(files).length + ' bestanden, ' + (zip.length / 1048576).toFixed(2) + ' MB',
)
