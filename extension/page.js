// The extension on Twitch's page: puts the character and one Listen button on the player, and follows whichever channel is open.
import { SPECIES } from '../characters.js'
import { createCreature, MOVES } from '../creature.js'
import { createEars } from '../ears.js'
import { aiStatus, wakeHive } from '../hive.js'
import { connect } from '../twitch.js'
import { createMind } from './mind.js'

// In px, as Twitch makes rem smaller than usual.
const STYLE = `
  :host { --ink: #17121f; --paper: #fffaf0; --coral: #ff7b61; --tint: #ffe9e3; all: initial; position: absolute; left: 0; bottom: 44px; width: min(62%, 832px); z-index: 5; pointer-events: none; font: 15px/1.45 system-ui; color: var(--ink) }
  :host([hidden]), [hidden] { display: none !important }
  * { box-sizing: border-box }
  canvas { display: block; width: 100%; aspect-ratio: 16/9 }
  button, input { font: inherit; color: inherit; pointer-events: auto }
  button { cursor: pointer }
  :focus-visible { outline: 3px solid #3566d6; outline-offset: 2px }
  #bar, #say, #settings { position: absolute; left: 35% }
  #bar { bottom: -8px; display: flex; gap: 6px }
  #bar button { height: 40px; border: 2px solid var(--ink); border-radius: 999px; background: var(--paper); font-weight: 700 }
  #listen { padding: 0 18px }
  #bar #listen:not(.on) { background: linear-gradient(90deg, var(--coral) var(--done, 100%), var(--paper) var(--done, 100%)) }
  #bar button:hover:enabled { background: var(--tint) }
  #listen:disabled { cursor: default }
  #gear { width: 40px; padding: 0; display: grid; place-items: center }
  /* While it listens, the buttons get out of the way until the mouse or keyboard comes back. */
  #bar.away { opacity: 0 }
  :host-context(.video-player:hover) #bar, #bar:focus-within { opacity: 1 }
  #say, #settings { bottom: 40px; border: 2px solid var(--ink); border-radius: 12px }
  #say { margin: 0; width: max-content; max-width: min(336px, 65%); padding: 8px 12.8px; background: var(--paper) }
  #say:empty { display: none }
  #settings { width: 288px; display: grid; gap: 12.8px; padding: 16px; background: #fff; pointer-events: auto }
  #settings div { display: flex; gap: 8px; align-items: center }
  #species button { flex: 1; min-height: 40px; padding: 0 4.8px; border: 2px solid var(--ink); border-radius: 9px; background: #fff; font-weight: 600 }
  #species [aria-pressed=true] { background: var(--ink); color: #fff }
  input { flex: 1; min-width: 0; accent-color: var(--ink) }
  #settings label.row { display: flex; justify-content: space-between; align-items: center; pointer-events: auto }
  #obs { flex: none; width: 22.4px; height: 22.4px; margin: 0 }
  iframe { width: 100%; height: 126px; border: 0; pointer-events: auto }`
const PAGE = `<style>${STYLE}</style>
  <canvas role="img" aria-label="Hive Chat's character"></canvas>
  <p id="say" role="status"></p>
  <div id="settings" hidden>
    <div id="species" role="group" aria-label="Character"></div>
    <div><label for="chatty">Quiet</label><input id="chatty" type="range" min="0" max="1" step=".25" aria-label="How often it speaks"><span>Chatty</span></div>
    <label class="row">Show in OBS <input id="obs" type="checkbox"></label>
  </div>
  <div id="bar"><button id="listen">Listen</button><button id="gear" aria-label="Hive Chat settings" aria-expanded="false"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg></button></div>`

// Twitch's own pages that look like a channel's address.
const NOT_CHANNELS = ['directory', 'downloads', 'drops', 'friends', 'inventory', 'jobs', 'login', 'messages', 'payments', 'prime', 'search', 'settings', 'signup', 'store', 'subscriptions', 'team', 'turbo', 'videos', 'wallet']

// Everything read from Twitch's page. When Twitch changes one of these, only that part stops working.
const find = selector => document.querySelector(selector), textOf = selector => find(selector)?.textContent.trim() ?? ''
const video = () => find('.video-player video')
const title = () => [textOf('[data-a-target="stream-game-link"]'), textOf('[data-a-target="stream-title"]')].filter(Boolean).join(': ').slice(0, 200)
const adPlaying = () => !!find('[data-a-target="video-ad-label"], [data-a-target="video-ad-countdown"]')
function liveChannel() {
  const name = location.pathname.match(/^\/(\w{2,25})\/?$/)?.[1].toLowerCase()
  return name && !NOT_CHANNELS.includes(name) && video() && !find('.channel-root__player--offline') ? name : null
}

const host = document.createElement('div'), root = host.attachShadow({ mode: 'open' }), $ = id => root.getElementById(id)
host.id = 'hive-chat'
host.hidden = true
root.innerHTML = PAGE
// Clicks and keys here must not also pause the video or use Twitch's shortcuts.
for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, e => e.stopPropagation())

const { species, chatty, told, showInOBS } = await chrome.storage.local.get({ species: 'Monster', chatty: .5, told: false, showInOBS: false })
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Chango&display=swap' })) // the character's lettering, as on the site
const local = await createCreature(root.querySelector('canvas'))
let onAir = null // while listening with Show in OBS on: the way to background.js, which passes every move on
const creature = { get state() { return local.state } }
for (const move of MOVES) creature[move] = (...args) => { onAir?.postMessage([move, ...args]); return local[move](...args) }
creature.dress({ species })
$('chatty').value = chatty
$('obs').checked = showInOBS

let wanted = false, starting = false, downloading = false, channel = null, mind = null, disconnect = null, checkedAt = 0, heardVideo = null, asking = false
const ears = createEars(() => {}) // the sound ends whenever Twitch swaps the video, so listen() picks it up again
const tabs = new BroadcastChannel('hive-chat-listening')
tabs.onmessage = () => stop() // another Twitch tab started listening

function show(message = '') {
  $('say').textContent = message
  $('listen').textContent = starting ? 'Starting…' : wanted ? 'Stop' : 'Listen'
  $('listen').disabled = starting
  $('listen').classList.toggle('on', wanted && !starting)
  $('listen').style.removeProperty('--done')
  $('bar').classList.toggle('away', wanted && !starting)
}
const wake = () => wakeHive(done => {
  if (!starting || !downloading || done >= 1) return
  $('listen').style.setProperty('--done', `${done * 100}%`)
  $('listen').textContent = `${Math.round(done * 100)}%`
})

function leave() {
  mind?.stop()
  disconnect?.()
  ears.stop()
  mind = disconnect = channel = heardVideo = null
}
function stop() {
  if (!wanted) return
  wanted = starting = false
  leave()
  goOnAir(false)
  show()
}
function goOnAir(on) {
  if (on === !!onAir) return
  if (!on) { onAir.disconnect(); onAir = null; return }
  onAir = chrome.runtime.connect()
  onAir.onDisconnect.addListener(() => { onAir = null }) // follow() opens it again
}
async function start() {
  wanted = starting = true
  openSettings(false)
  tabs.postMessage('')
  try {
    downloading = await aiStatus() !== 'available'
    show(!downloading ? '' : 'Getting ready. This happens once and can take a while. Keep watching, it starts by itself.')
    const first = await wake()
    first.destroy() // each channel starts its own, which is instant from here on
    if (!wanted) return
    starting = false
    show()
    follow()
  } catch (e) {
    wanted = starting = false
    show(`Chrome's AI couldn't start: ${e.message}`)
  }
}

function join(name) {
  leave()
  channel = name
  const mine = mind = createMind({ creature, ears, wake, title, level: () => +$('chatty').value })
  disconnect = connect(name, {
    onStatus() {},
    onMessage(message) {
      if ($('obs').checked && message.mod && /^!hive\s+off\b/i.test(message.text)) return stop() // it's on their stream, so mods can take it down
      mine.hear(message)
      if (performance.now() - checkedAt > 1000) follow() // messages keep arriving on time when a hidden tab's timers don't
    },
    onRaid: mine.raid,
    onAnnouncement: mine.announce,
  })
}
async function listen() {
  const player = video()
  if (asking || player.paused || ears.on && player === heardVideo) return
  asking = true
  heardVideo = player
  await ears.start(() => player.captureStream()).catch(() => {}) // it still has chat, and tries again in a second
  asking = false
}

// Once a second: stay on the player, go where the viewer goes, and let the mind think.
function follow() {
  checkedAt = performance.now()
  const here = liveChannel(), player = find('.video-player__container') ?? find('.video-player')
  host.hidden = !here || !able
  if (here && host.parentElement !== player) player.append(host) // inside the part that goes full screen; Twitch may also redraw it
  if (!wanted || starting) return
  if (!here) return stop()
  goOnAir($('obs').checked)
  if (here !== channel) join(here)
  listen()
  mind.tick({ paused: video().paused, ad: adPlaying() })
}

function openSettings(open) {
  $('settings').hidden = !open
  $('gear').ariaExpanded = String(open)
  if (open) $('say').textContent = ''
  showPassword()
}
$('listen').onclick = () => wanted ? stop() : start()
$('gear').onclick = () => openSettings($('settings').hidden)
root.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('settings').hidden) { openSettings(false); $('gear').focus() } })
$('chatty').onchange = () => chrome.storage.local.set({ chatty: +$('chatty').value })
// The password box is a page of its own, there only while it can be seen.
function showPassword() {
  root.querySelector('iframe')?.remove()
  if ($('obs').checked && !$('settings').hidden) $('settings').append(Object.assign(document.createElement('iframe'), { title: 'OBS password', src: chrome.runtime.getURL('extension/obs.html') }))
}
$('obs').onchange = () => chrome.storage.local.set({ showInOBS: $('obs').checked })
chrome.storage.local.onChanged.addListener(({ showInOBS }) => { // here or in another tab
  if (!showInOBS) return
  $('obs').checked = showInOBS.newValue
  showPassword()
})
for (const name of Object.keys(SPECIES)) {
  $('species').append(Object.assign(document.createElement('button'), { textContent: name, ariaPressed: String(name === species), onclick: e => {
    creature.dress({ species: name })
    for (const button of $('species').children) button.ariaPressed = String(button === e.target)
    chrome.storage.local.set({ species: name })
  } }))
}

let able = true
if (await aiStatus() === 'unavailable') {
  able = !told // says so on one page, then never bothers this viewer again
  $('bar').hidden = true
  show("This computer can't run Chrome's AI, so I can't listen here.")
  chrome.storage.local.set({ told: true })
}
follow()
setInterval(follow, 1000)
