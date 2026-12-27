import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { applyUpdate, project } from '../server/releases.js'
if (process.argv.includes('--apply')) {
  try {
    const path = resolve(process.env.BENGIE_DATA || join(process.env.LOCALAPPDATA || homedir(), 'BengieBot'))
    const version = applyUpdate(project, path)
    if (version) console.log('BengieBot bijgewerkt naar ' + version + '. Back-up bewaard in backups/.')
  } catch (e) {
    console.error('Update gestopt. ' + e.message)
    process.exitCode = 1
  }
}
