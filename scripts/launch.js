import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'

const url = 'http://127.0.0.1:' + Number(process.env.PORT || 3010)
async function running() {
  try {
    const r = await fetch(url + '/api/health', { signal: AbortSignal.timeout(1000), redirect: 'error' })
    return (await r.json()).app === 'BengieBot'
  } catch {
    return false
  }
}
function open() {
  console.log('Open ' + url)
  if (process.platform === 'win32' && !process.env.BENGIE_NO_BROWSER) {
    const browser = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore', detached: true })
    browser.on('error', () => console.log('Open de link hierboven in je browser.'))
    browser.unref()
  }
}
if (await running()) {
  console.log('BengieBot is al gestart.')
  open()
} else if (process.argv.includes('--check')) {
  process.exitCode = 1
} else {
  const child = spawn(process.execPath, ['server/index.js'], { stdio: 'inherit', windowsHide: true })
  const done = once(child, 'exit')
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await sleep(250)
    if (await running()) {
      open()
      console.log('Laat dit venster open. Druk op Ctrl+C om BengieBot te stoppen.')
      break
    }
  }
  const [code] = await done
  process.exitCode = code || 0
}
