import { cleanLook, EXTRAS, PALETTES, SPECIES } from './characters.js'
import { createCreature, MOVES } from './creature.js'
import { DEMOS, DEMO_SECONDS } from './demos.js'
import { isSafe } from './filter.js'
import { aiStatus, answer, wakeHive } from './hive.js'
import { createListener } from './listener.js'
import { connectOBS, EVENT } from './obs.js'
import { startTabs } from './tabs.js'
import { channelName, connect } from './twitch.js'

const $ = id => document.getElementById(id)
const debugging = location.hash === '#debug'
const local = await createCreature($('stage'))
const sameBrowser = new BroadcastChannel(EVENT) // lets stage.html be tried in another tab without OBS
let obs, look = cleanLook()
const cards = [] // the small characters in the Character tab, which copy every move but keep their own species
// Every move happens here and, when connected, in OBS too.
function act(move, ...args) {
  if (move === 'listen' || move === 'think') act('dress', look) // so OBS is right again after a restart
  local[move](...args)
  if (move !== 'dress') for (const card of cards) card[move](...args)
  sameBrowser.postMessage([move, ...args])
  obs?.send(move, ...args)
}
const creature = Object.fromEntries(MOVES.map(move => [move, (...args) => act(move, ...args)]))
const SHRUG = '…HUH?', PATIENCE = 10000
let hive, aiState = 'checking', live = false, thinking, disconnect, demo = null, demosPlayed = 0

const listener = createListener({
  length: () => +$('length').value,
  extra: () => +$('extra').value,
  onStart: seconds => { thinking?.abort(); panel?.started(); creature.listen(seconds); refresh() },
  onCountdown: creature.countdown,
  onMessage: ({ user, text }) => creature.hear(user, text),
  onEnd: speakFor,
})

async function speakFor(messages) {
  const mine = thinking = new AbortController(), script = hive ? null : demo, start = performance.now()
  creature.think()
  refresh()
  let line = null, problem = ''
  try {
    if (script) {
      await wait(1)
      line = script.line
    } else if (!hive) throw new Error("Chrome's AI isn't set up")
    else line = await answer(hive, messages, AbortSignal.any([mine.signal, AbortSignal.timeout(PATIENCE)]))
  } catch (e) {
    problem = e.message
    if (hive && !mine.signal.aborted) { hive.destroy(); hive = null; checkAI() } // the AI may have crashed, so start it again
  }
  if (mine.signal.aborted) return // a newer listen took over
  creature.speak(line ?? SHRUG)
  $('said').replaceChildren(`Chat says${script ? ' (prewritten, because the AI is not set up here)' : ''}: `, Object.assign(document.createElement('b'), { textContent: line ?? SHRUG }))
  if (!script) panel?.heard({ messages, line: line ?? SHRUG, problem: problem || (line ? '' : 'nothing safe or clear to say'), seconds: (performance.now() - start) / 1000 })
}

// Every message comes through here, real or from the debug panel.
function receive(message) {
  const safe = isSafe(message.text)
  panel?.log(message, safe, listener.mode)
  if (safe && (hive || demo || debugging)) listener.hear(message)
}

function refresh() {
  const listening = !demo && listener.mode, length = $('length').value, extra = $('extra').value
  $('toggle').disabled = demo || !debugging && !(live && hive)
  $('listen').disabled = $('toggle').disabled || listening === 'timed'
  $('toggle').textContent = listening ? 'Stop' : `Listen for ${length} seconds`
  $('toggle').classList.toggle('on', !!listening)
  $('lengthText').textContent = `${length} seconds`
  $('extraText').textContent = extra === '0' ? 'Off' : `${extra} second${extra === '1' ? '' : 's'}`
  $('demo').disabled = demo
  $('hint').textContent = hint()
  $('show').classList.toggle('scene', !live || demo) // plain green once live, for anyone capturing this window instead
}

// What to do next, so a greyed-out button is never a mystery.
function hint() {
  if (demo) return 'Playing a demo with a made-up chat.'
  if (live && hive) return 'Ask chat something, then hold the button while they answer.'
  if (debugging && !live) return 'No chat connected. You can still listen, and send messages from the Test chats tab.'
  if (aiState === 'unavailable') return "This browser can't run the AI, so it can't answer a real chat. The demo still works."
  if (aiState === 'checking') return ''
  const missing = [!hive && "set up Chrome's AI", !live && 'connect a channel'].filter(Boolean).join(' and ')
  return `To listen, ${missing} in the Your chat tab. The demo works without that.`
}

const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000))

// Replays a sample chat through the same path as a real one.
async function playDemo() {
  const mine = demo = DEMOS[demosPlayed++ % DEMOS.length]
  refresh()
  $('ask').textContent = `Streamer: ${mine.ask}`
  $('said').textContent = ''
  listener.listen(DEMO_SECONDS)
  const pace = (DEMO_SECONDS - 2) / mine.messages.length
  for (const message of mine.messages) {
    await wait(pace * (.5 + Math.random()))
    if (demo !== mine) return
    receive(message)
  }
  while (demo === mine && local.state !== 'idle') await wait(.1)
  if (demo === mine) endDemo()
}
function endDemo() {
  demo = null
  $('ask').textContent = ''
  $('demo').textContent = 'Watch another'
  refresh()
}

async function wake() {
  $('setupButton').disabled = true
  try {
    hive = await wakeHive(p => { $('ai').textContent = `Downloading Chrome's AI: ${Math.round(p * 100)}%` })
    $('setup').hidden = true
    $('ai').textContent = 'Ready.'
  } catch (e) {
    aiState = 'failed'
    $('setup').hidden = $('setupButton').disabled = false
    $('ai').textContent = `Chrome's AI couldn't start: ${e.message}`
  }
  refresh()
}
async function checkAI() {
  aiState = 'checking'
  refresh()
  const status = await aiStatus()
  if (status === 'available') return wake()
  aiState = status
  refresh()
  $('setup').hidden = status === 'unavailable'
  $('ai').textContent = status === 'unavailable'
    ? "This browser can't run the AI. Use Google Chrome on a computer with 22 GB free, and 16 GB of memory or a good graphics card."
    : 'Chrome needs to download its AI once. It can take a while.'
}
const panel = debugging ? (await import('./debug.js')).debug(creature, () => { listener.cancel(); refresh() }, receive, messages => {
  thinking?.abort()
  endDemo()
  speakFor(messages)
}) : null

function join(input) {
  const channel = channelName(input)
  if (!channel) { $('status').textContent = "That doesn't look like a Twitch channel name."; return }
  disconnect?.()
  listener.cancel()
  thinking?.abort()
  creature.idle()
  live = false
  endDemo()
  $('channel').value = channel
  history.replaceState(null, '', `?channel=${channel}${location.hash}`) // so the page can be bookmarked
  const says = {
    connecting: `Connecting to ${channel}…`,
    live: `Connected to ${channel}'s chat.`,
    missing: `There's no Twitch channel called ${channel}.`,
    reconnecting: `Lost ${channel}'s chat. Reconnecting…`,
  }
  disconnect = connect(channel, {
    onStatus: status => {
      $('status').textContent = says[status]
      if (status === 'live') { live = true; refresh() }
    },
    onMessage: message => { if (!demo) receive(message) },
  })
}

$('join').onsubmit = e => { e.preventDefault(); join($('channel').value) }

// Hold with a mouse, a finger, or Space/Enter.
const button = $('listen'), isKey = e => e.key === ' ' || e.key === 'Enter'
button.onpointerdown = e => { if (e.button === 0) { button.setPointerCapture(e.pointerId); listener.press() } }
button.onkeydown = e => { if (isKey(e)) { e.preventDefault(); if (!e.repeat) listener.press() } }
button.onkeyup = e => { if (isKey(e)) listener.release() }
button.onpointerup = button.onpointercancel = button.onblur = listener.release
button.oncontextmenu = e => e.preventDefault() // a long press on a touchscreen
$('toggle').onclick = listener.toggle

// The browser can refuse storage; the sliders then just start at their defaults.
for (const id of ['length', 'extra']) {
  try { $(id).value = localStorage.getItem(id) ?? $(id).value } catch {}
  $(id).oninput = () => { try { localStorage.setItem(id, $(id).value) } catch {} refresh() }
}

// The Character tab.
const toggles = []
function choose(change) {
  look = cleanLook({ ...look, ...change })
  try { localStorage.setItem('look', JSON.stringify(look)) } catch {}
  showLook()
}
function showLook() {
  act('dress', look)
  for (const { button, key, name } of toggles) button.ariaPressed = String(look[key] === name)
}
function addChoice(box, key, name, change = { [key]: name }) {
  const button = Object.assign(document.createElement('button'), { textContent: name, onclick: () => choose(change) })
  toggles.push({ button, key, name })
  $(box).append(button)
  return button
}
for (const [name, { color }] of Object.entries(SPECIES)) {
  const button = addChoice('species', 'species', name, { species: name, color })
  const canvas = document.createElement('canvas'), frame = document.createElement('i')
  frame.append(canvas)
  button.replaceChildren(frame, Object.assign(document.createElement('span'), { textContent: name }))
  createCreature(canvas).then(card => { card.dress({ species: name }); cards.push(card) })
}
for (const [name, [skin]] of Object.entries(PALETTES)) {
  const button = addChoice('color', 'color', name)
  button.textContent = ''
  button.ariaLabel = button.title = name
  button.style.setProperty('--color', skin)
}
for (const name of EXTRAS) addChoice('accessory', 'extra', name)
try { look = cleanLook(JSON.parse(localStorage.getItem('look'))) } catch {}
showLook()

$('stageUrl').value = new URL('stage.html', location.href.split(/[?#]/)[0]).href
$('stageUrl').onfocus = e => e.target.select()
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('stageUrl').value) } catch { return $('stageUrl').focus() } // selected, ready to copy by hand
  $('copy').textContent = 'Copied'
  await wait(2)
  $('copy').textContent = 'Copy'
}
$('obs').onsubmit = e => {
  e.preventDefault()
  const says = {
    connecting: 'Connecting to OBS…',
    live: 'Connected to OBS. Watch a demo to see the creature there.',
    password: 'OBS refused that password.',
    unreachable: "Couldn't reach OBS. Is it open, with its WebSocket server enabled? If Chrome asks about local network access, allow it.",
    lost: 'Lost OBS. Trying again every few seconds…',
    refused: 'OBS is connected, but its browser source is missing or refused the message.',
  }
  obs?.close()
  obs = connectOBS($('obsPassword').value, status => {
    $('obsStatus').textContent = says[status]
    if (status === 'live') obs.send('dress', look)
  })
}
$('demo').onclick = playDemo
startTabs()
$('setupButton').onclick = wake
await checkAI()
const saved = new URLSearchParams(location.search).get('channel')
if (saved) join(saved)
