import { cleanLook, CROWD, EXTRAS, PALETTES, SPECIES } from './characters.js'
import { createCreature, MOVES } from './creature.js'
import { DEMOS, DEMO_SECONDS } from './demos.js'
import { canHear, createEars } from './ears.js'
import { isSafe } from './filter.js'
import { aiStatus, answer, chime, given, wakeHive, within } from './hive.js'
import { createListener } from './listener.js'
import { createLive, settings } from './live.js'
import { connectOBS, EVENT } from './obs.js'
import { createRaids, welcome } from './raids.js'
import { startTabs } from './tabs.js'
import { channelName, connect, whatsOn } from './twitch.js'

const $ = id => document.getElementById(id)
const debugging = location.hash === '#debug'
const local = await createCreature($('stage'))
const sameBrowser = new BroadcastChannel(EVENT) // lets stage.html be tried in another tab without OBS
let obs, look = cleanLook()
const cards = [] // the small characters in the Character tab, which copy every move but keep their own species
// Every move happens here and, when connected, in OBS too.
function act(move, ...args) {
  if (move === 'listen' || move === 'think') act('dress', look) // so OBS is right again after a restart
  const result = local[move](...args)
  if (move !== 'dress') for (const card of cards) card[move](...args)
  sameBrowser.postMessage([move, ...args])
  obs?.send(move, ...args)
  return result
}
const creature = Object.fromEntries(MOVES.map(move => [move, (...args) => act(move, ...args)]))
const SHRUG = '…HUH?', PATIENCE = 10000
let hive, aiState = 'checking', live = false, thinking, disconnect, demo = null, demosPlayed = 0
let channel = '', streamEdited = false, raids = createRaids(), announced = null
// What the AI is told is going on. A demo's made-up chat is about something else.
const onStream = () => demo ? '' : [$('stream').value.trim(), raids.news(seconds())].filter(Boolean).join('. ')

// What a mod last announced, for 3 minutes.
const notice = () => !demo && announced && seconds() - announced.time < 180 ? announced.text : ''
const hearNotice = text => { announced = { text, time: seconds() } }

const listener = createListener({
  length: () => +$('length').value,
  extra: () => +$('extra').value,
  onStart: seconds => { thinking?.abort(); panel?.started(); creature.listen(seconds); refresh() },
  onCountdown: creature.countdown,
  onMessage: ({ user, text }) => creature.hear(user, text),
  onEnd: messages => speakFor(messages, null, onStream(), notice()),
})

// options is for live mode: what it could speak about, best first. If none works out, it makes small talk rather than shrug.
// stream is what's on stream and news what was announced, both left out when testing an old one.
async function speakFor(messages, options = null, stream = '', news = '') {
  const mine = thinking = new AbortController(), script = hive ? null : demo, start = performance.now(), asked = seconds()
  creature.think()
  refresh()
  let line = null, problem = '', found = null, said = ''
  if (options && hive && ears.on) {
    said = await ears.words(mine.signal)
    if (!isSafe(said)) said = ''
    if (mine.signal.aborted) { if (thinking === mine) thinking = null; return }
    if (said) {
      $('heard').textContent = `Last heard: “${said}”`
      const better = brain?.check(seconds(), chatty(), said).options // now that it knows the topic, choose again
      if (better?.length) options = better
    }
  }
  const signal = AbortSignal.any([mine.signal, AbortSignal.timeout(PATIENCE)])
  try {
    if (script) {
      await wait(1)
      line = script.line
    } else if (!hive) throw new Error("Chrome's AI isn't set up")
    else if (options) {
      found = await within(signal, chime(hive, options, lately, signal, said, stream, news))
      line = found?.line ?? null
    } else line = await within(signal, answer(hive, messages, signal, '', stream, news))
  } catch (e) {
    problem = e.message
    if (hive && !mine.signal.aborted) { hive.destroy(); hive = null; checkAI() } // the AI may have crashed, so start it again
  }
  if (thinking === mine) thinking = null
  if (mine.signal.aborted) return // a newer listen took over
  const shown = line ?? (options ? nextSmallTalk() : SHRUG), used = found?.option ?? options?.[0]
  if (!script) panel?.heard({ messages: used?.messages ?? messages, given: given(used ?? { messages }, said, stream, news), line: shown, problem: problem || (line ? '' : 'nothing safe or clear to say'), seconds: (performance.now() - start) / 1000 })
  say(shown)
  if (options) {
    if (used !== options[0]) brain?.spoke(asked, options[0]) // it didn't work out, so don't try it again next second
    brain?.spoke(asked, used, found?.chosen)
    lately = [...lately, shown].slice(-5)
  } else if (!script) brain?.spoke(seconds())
  $('said').replaceChildren(`Chat says${script ? ' (prewritten, because the AI is not set up here)' : ''}: `, Object.assign(document.createElement('b'), { textContent: shown }))
}

// Live mode. brain is null when it's off. Nothing here waits for the animation or trusts timers alone,
// since Chrome pauses one and slows the other when this page is hidden behind a game.
const SMALL_TALK = ['JUST CHATTING IN HERE!', 'NOTHING TO SEE. JUST VIBES.', 'WE ARE NOT EVEN WATCHING.']
let brain = null, unaskedThought = false, quietUntil = 0, checkedAt = 0, smallTalk = 0, lately = []
const nextSmallTalk = () => SMALL_TALK[smallTalk++ % SMALL_TALK.length]
const seconds = () => performance.now() / 1000, chatty = () => +$('chatty').value
function say(line) { quietUntil = seconds() + creature.speak(line) + .3 }

// Hearing the streamer. Optional: live mode works the same way without it, just with less to go on.
const HEARING = { mic: 'Hearing your microphone.', tab: 'Hearing the shared tab.' }
const ears = createEars(() => heardStatus('The sharing stopped, so it no longer hears the streamer.'))
function heardStatus(text) {
  $('hearing').textContent = text
  $('heard').textContent = ''
  $('deaf').hidden = !ears.on
}
async function hearFrom(source) {
  try {
    if (await ears.start(source)) heardStatus(HEARING[source])
    else if (!ears.on) heardStatus('That had no sound. Choose a tab, and turn on “Also share tab audio”.')
  } catch (e) { heardStatus(e.name === 'NotAllowedError' ? 'Not hearing the streamer, because sharing was cancelled or blocked.' : `Couldn't listen: ${e.message}`) }
}
function deafen() { if (ears.on) { ears.stop(); heardStatus('Not hearing the streamer.') } }
$('hearMic').onclick = () => hearFrom('mic')
$('hearTab').onclick = () => hearFrom('tab')
$('deaf').onclick = deafen
canHear().then(can => { if (!can) { $('hearMic').disabled = $('hearTab').disabled = true; heardStatus("This browser's AI can't listen to sound.") } })
setInterval(() => { if (!brain) ears.reset() }, 1000) // nothing is kept while live mode is off

function setLive(on) {
  if (on === !!brain) return
  brain = on ? createLive() : null
  if (!on) raids.drop()
  ears.reset()
  lately = []
  if (unaskedThought) thinking?.abort()
  if (!on && !demo && !listener.mode) creature.idle() // also takes down a line a mod didn't like
  $('meter').hidden = !on
  refresh()
  followChat()
}
async function followChat() {
  if (!brain) return
  checkedAt = seconds()
  const since = raids.settling(checkedAt)
  if (since !== null) brain.ignore(checkedAt)
  const now = brain.check(checkedAt, chatty()), agreeing = now.backers.length >= 3 && !now.warming && now.strength >= .5
  $('meter').firstElementChild.style.width = `${now.strength * 100}%`
  $('liveStatus').textContent = agreeing ? `${now.backers.length} of ${now.people} people agree: ${now.label}` : since !== null ? 'Raiders are settling in, so it waits before speaking again.' : now.talkers.length ? `${now.talkers.length} people are talking to each other.` : 'Following chat.'
  if (demo || listener.mode || thinking || checkedAt < quietUntil) return // busy with something else
  const raid = raids.next(checkedAt)
  if (raid) {
    const line = welcome(raid, brain.grieving(checkedAt))
    brain.spoke(checkedAt)
    $('said').replaceChildren('Raid: ', Object.assign(document.createElement('b'), { textContent: line }))
    return say(line)
  }
  if (since !== null) return creature.follow(brain.newcomers(since).slice(-CROWD))
  if (!now.options.length) return creature.follow((agreeing ? now.backers : now.talkers).slice(0, CROWD))
  if (now.options[0].kind === 'chatting') { brain.spoke(checkedAt, now.options[0]); return say(nextSmallTalk()) }
  unaskedThought = true
  await speakFor([], now.options, onStream(), notice())
  unaskedThought = false
}
setInterval(followChat, 1000)

// Every message comes through here, real or from the debug panel.
function receive(message) {
  const safe = isSafe(message.text)
  panel?.log(message, safe, listener.mode)
  if (message.mod && /^!hive\s+off\b/i.test(message.text)) return setLive(false)
  if (brain && safe && !demo && !message.text.startsWith('!')) {
    brain.hear(message, seconds())
    if (seconds() - checkedAt > 1) followChat() // messages keep arriving on time when timers don't
  }
  if (safe && (hive || demo || debugging)) listener.hear(message)
}

function receiveRaid(raid) {
  raids.arrived(raid, seconds(), !!brain)
  followChat() // now, as timers are slow while the page is hidden
}

function refresh() {
  const listening = !demo && listener.mode, length = $('length').value, extra = $('extra').value
  $('toggle').disabled = demo || !debugging && !(live && hive)
  $('live').disabled = $('toggle').disabled && !brain
  $('live').ariaChecked = String(!!brain)
  $('live').textContent = brain ? 'On' : 'Off'
  const { gap, quiet } = settings(chatty())
  $('chatty').ariaValueText = ['Quiet', 'Fairly quiet', 'Middle', 'Fairly chatty', 'Chatty'][chatty() * 4]
  $('chattyText').textContent = `Speaks about every ${gap} seconds. If nobody types, it makes small talk after ${quiet / 60} minute${quiet === 60 ? '' : 's'}.`
  if (!brain) $('liveStatus').textContent = 'Off. When on, it listens by itself and speaks for whatever chat is saying.'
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
  if (brain) return 'Live mode is on. You can still listen yourself, and it takes over.'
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
const panel = debugging ? (await import('./debug.js')).debug(creature, () => { setLive(false); listener.cancel(); refresh() }, receive, messages => {
  thinking?.abort()
  endDemo()
  speakFor(messages)
}, receiveRaid, hearNotice) : null

function join(input) {
  const name = channelName(input)
  if (!name) { $('status').textContent = "That doesn't look like a Twitch channel name."; return }
  channel = name
  raids = createRaids()
  announced = null
  disconnect?.()
  setLive(false)
  deafen() // a shared tab was probably showing the last channel
  listener.cancel()
  thinking?.abort()
  creature.idle()
  live = false
  endDemo()
  $('channel').value = channel
  $('stream').value = ''
  $('streamBox').hidden = true
  streamEdited = false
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
      if (status === 'live') { live = true; $('streamBox').hidden = false; refresh(); lookUp() }
    },
    onMessage: message => { if (!demo) receive(message) },
    onRaid: receiveRaid,
    onAnnouncement: hearNotice,
  })
}

// What's on stream, for the AI. What you type yourself stays until you connect again.
async function lookUp() {
  const asked = channel, found = await whatsOn(asked)
  if (found && asked === channel && !streamEdited) $('stream').value = found
}
$('stream').oninput = () => { streamEdited = true }
setInterval(() => { if (live) lookUp() }, 5 * 60000)

$('join').onsubmit = e => { e.preventDefault(); join($('channel').value) }

// Hold with a mouse, a finger, or Space/Enter.
const button = $('listen'), isKey = e => e.key === ' ' || e.key === 'Enter'
button.onpointerdown = e => { if (e.button === 0) { button.setPointerCapture(e.pointerId); listener.press() } }
button.onkeydown = e => { if (isKey(e)) { e.preventDefault(); if (!e.repeat) listener.press() } }
button.onkeyup = e => { if (isKey(e)) listener.release() }
button.onpointerup = button.onpointercancel = button.onblur = listener.release
button.oncontextmenu = e => e.preventDefault() // a long press on a touchscreen
$('toggle').onclick = listener.toggle
$('live').onclick = () => setLive(!brain)

// The browser can refuse storage; the sliders then just start at their defaults.
for (const id of ['length', 'extra', 'chatty']) {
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
