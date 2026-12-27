import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { applyUpdate, cancelUpdate, downloadRelease, makeManifest, stageUpdate } from '../server/releases.js'

const json = (value) => Buffer.from(JSON.stringify(value))
const archive = (files) => Buffer.from(zipSync(files))

// Each fixture has a freshly generated signing key. Neither the application
// directory nor any of its release artifacts or secrets enter the test.
function release(keys, version) {
  const pkg = { name: 'bengiebot', version }
  const files = {
    'package.json': json(pkg),
    'package-lock.json': json({ ...pkg, lockfileVersion: 3, packages: { '': pkg } }),
    'server/index.js': Buffer.from('// BengieBot ' + version + '\n'),
    'dist/index.html': Buffer.from('<h1>BengieBot ' + version + '</h1>'),
    'hosting/start.sh': Buffer.from('#!/bin/sh\n# BengieBot ' + version + '\n'),
    'release-public.pem': Buffer.from(keys.publicKey.export({ type: 'spki', format: 'pem' })),
  }
  return { ...files, 'release-manifest.json': json(makeManifest(files, version, keys.privateKey)) }
}

function installFixture(root, version = '26.0.1') {
  const keys = generateKeyPairSync('ed25519')
  const files = release(keys, version)
  const local = {
    '.env': Buffer.from('BENGIE_HOSTED=1\n'),
    'data/test/state.json': json({ test: true, settings: { name: 'Lokale bot' } }),
    'data/test/uploads/logo.webp': Buffer.from('testafbeelding'),
    'eigen-notities.txt': Buffer.from('Bewaar dit bestand.'),
  }
  for (const [name, content] of Object.entries({ ...files, ...local })) {
    const path = join(root, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  return {
    keys,
    files,
    local,
    staged: join(root, 'updates', 'BengieBot.zip'),
    dataDir: join(root, 'data'),
  }
}

function assertFiles(root, expected) {
  for (const [name, bytes] of Object.entries(expected)) {
    assert.deepEqual(readFileSync(join(root, name)), bytes, name)
  }
}

test('Een vertrouwde nieuwere versie wordt eerst klaargezet en behoudt lokale bestanden bij toepassing', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-update-'))
  const { path: root } = dir
  const { keys, files, local, staged, dataDir } = installFixture(root)
  const next = release(keys, '26.0.2')
  assert.equal(applyUpdate(root, dataDir), null)
  assert.equal(stageUpdate(root, archive(next)), '26.0.2')
  assert.ok(existsSync(staged))
  assertFiles(root, { ...files, ...local })
  assert.equal(applyUpdate(root, dataDir), '26.0.2')
  assertFiles(root, { ...next, ...local })
  assert.ok(!existsSync(staged))
  assert.equal(applyUpdate(root, dataDir), null)
})

test('De updater weigert gewijzigde bestanden en een ondertekening door een andere uitgever', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-update-'))
  const { path: root } = dir
  const { keys, files, local, staged, dataDir } = installFixture(root)
  const changed = release(keys, '26.0.2')
  changed['dist/index.html'] = Buffer.from('Gewijzigd na ondertekening')
  const foreign = release(generateKeyPairSync('ed25519'), '26.0.2')
  for (const invalid of [changed, foreign]) {
    assert.throws(() => stageUpdate(root, archive(invalid)))
    assert.ok(!existsSync(staged))
    assert.equal(applyUpdate(root, dataDir), null)
    assertFiles(root, { ...files, ...local })
  }
})

test('Alleen een hoger versienummer komt in aanmerking, ook bij meerdere cijfers per deel', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-update-'))
  const { path: root } = dir
  const { keys, staged } = installFixture(root, '26.0.2')
  for (const version of ['26.0.1', '26.0.2']) {
    assert.throws(() => stageUpdate(root, archive(release(keys, version))))
    assert.ok(!existsSync(staged))
  }
  assert.equal(stageUpdate(root, archive(release(keys, '26.0.10'))), '26.0.10')
})

test('De download bevat alleen de ondertekende release, zonder .env, gegevens of eigen bestanden', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-update-'))
  const { path: root } = dir
  const { files } = installFixture(root)
  const downloaded = unzipSync(downloadRelease(root))
  assert.deepEqual(Object.keys(downloaded).sort(), Object.keys(files).sort())
  for (const [name, bytes] of Object.entries(files)) {
    assert.deepEqual(Buffer.from(downloaded[name]), bytes, name)
  }
})

test('Annuleren verwijdert uitsluitend de klaargezette update', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'bengiebot-update-'))
  const { path: root } = dir
  const { keys, files, local, staged, dataDir } = installFixture(root)
  stageUpdate(root, archive(release(keys, '26.1.0')))
  assert.ok(existsSync(staged))
  cancelUpdate(root)
  assert.ok(!existsSync(staged))
  assert.equal(applyUpdate(root, dataDir), null)
  assertFiles(root, { ...files, ...local })
})
