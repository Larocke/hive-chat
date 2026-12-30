// Keeps the connection to OBS while a Twitch tab listens. Twitch's own page can't reach OBS, but this can.
import { connectOBS } from '../obs.js'

const AGAIN = 10000 // between tries while OBS isn't open yet
const ALIVE = 20000 // Chrome ends this script after 30 seconds without anything happening
let obs = null, status = '', tab = null, tries = 0, retry, alive

// Read by the settings, which only the extension's own pages can.
function report(now) { status = now; chrome.storage.session.set({ obsStatus: now }) }
const dress = async () => { const { species } = await chrome.storage.local.get('species'); obs?.send('dress', { species }) }

async function open() {
  const mine = ++tries
  clearTimeout(retry)
  obs?.close()
  obs = null
  const { showInOBS, obsPassword = '' } = await chrome.storage.local.get(['showInOBS', 'obsPassword'])
  if (mine !== tries) return // another one started meanwhile
  if (!showInOBS) return report('')
  obs = connectOBS(obsPassword, now => {
    if (mine !== tries) return
    report(now)
    if (now === 'live') dress()
    if (now === 'unreachable' && tab) retry = setTimeout(open, AGAIN)
  })
}

// The tab that listens sends its character's moves here.
chrome.runtime.onConnect.addListener(port => {
  tab = port
  clearInterval(alive)
  alive = setInterval(() => chrome.runtime.getPlatformInfo(), ALIVE)
  if (status !== 'live') open()
  port.onMessage.addListener(move => {
    if (port !== tab) return
    if (move[0] === 'think') dress() // so OBS is right again if its browser source was refreshed
    obs?.send(...move)
  })
  port.onDisconnect.addListener(() => {
    if (port !== tab) return // another tab took over
    tab = null
    clearInterval(alive)
    clearTimeout(retry)
    obs?.send('idle')
  })
})
// From the settings: 'check' when they open, 'connect' for a new password.
chrome.runtime.onMessage.addListener(asked => { if (asked === 'connect' || status !== 'live') open() })
chrome.storage.onChanged.addListener(changes => { if (changes.showInOBS) open() })
