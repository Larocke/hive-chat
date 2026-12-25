// Tests the monster on an old stream, at index.html#debug. Reads a chat file saved with TwitchDownloader, which never leaves the computer.
import { isSafe } from './filter.js'
import { ideas } from './hive.js'
import { el } from './reviews.js'
import { parseMessage } from './twitch.js'

// TwitchDownloader's JSON -> [{ time, user, text, mod }], oldest first and cleaned like live chat. Throws on any other file.
export function readChat(file) {
  return file.comments.flatMap(({ content_offset_seconds: time, commenter, message }) => {
    if (!commenter) return [] // a deleted account
    const badges = (message.user_badges ?? []).map(b => `${b._id}/${b.version}`).join(',')
    const m = parseMessage(`@badges=${badges} :${commenter.name}!x PRIVMSG #x :${message.body}`)
    return m && !m.text.startsWith('!') ? [{ time, ...m }] : [] // a listen skips commands too
  }).sort((a, b) => a.time - b.time)
}

// The share of people we can be fairly sure of (Wilson lower bound): 5 of 10 can be chance, so it ranks below 26 of 64.
const sure = (n, all) => (n / all + 2 / all - 2 * Math.sqrt(n / all * (1 - n / all) / all + 1 / all ** 2)) / (1 + 4 / all)
const STEP = 5, MOST = 10, FEWEST = 5

// The stretches of this many seconds where the most people backed one idea, best first. One vote per person, as in a real listen.
// Words chat says all day rank low, because each idea is compared with its usual share of the whole stream.
export function findMoments(chat, seconds) {
  const safe = chat.filter(m => isSafe(m.text)).map(m => ({ ...m, ideas: ideas(m.text) })), windows = [], usually = new Map()
  let first = 0, last = 0
  for (let from = 0; from <= safe.at(-1)?.time; from += STEP) {
    while (safe[first]?.time < from) first++
    while (safe[last]?.time < from + seconds) last++
    const votes = [...new Map(safe.slice(first, last).map(m => [m.user, m.ideas])).values()]
    const [idea, backers] = commonest(votes.flat())
    for (const i of votes.flat()) usually.set(i, (usually.get(i) ?? 0) + 1)
    if (votes.length) windows.push({ idea, from, to: from + seconds, backers, people: votes.length, label: commonest(votes.filter(v => v.includes(idea)).map(v => v[0]))[0] })
  }
  const everyone = windows.reduce((sum, w) => sum + w.people, 0), rank = w => sure(w.backers, w.people) - usually.get(w.idea) / everyone
  const usual = windows.map(w => w.people).sort((a, b) => a - b)[windows.length >> 1], best = []
  const busy = windows.filter(w => w.backers > 1 && w.people >= Math.max(FEWEST, usual))
  for (const w of busy.sort((a, b) => rank(b) - rank(a))) {
    if (best.length < MOST && best.every(b => w.to <= b.from || w.from >= b.to)) best.push(w)
  }
  return best
}
function commonest(list) {
  const counts = new Map()
  let most = ['', 0]
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1)
  for (const entry of counts) if (entry[1] > most[1]) most = entry
  return most
}

const two = n => String(n).padStart(2, '0')
export const clock = t => `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(Math.floor(t % 60))}`
export const toSeconds = text => /^\d+(:\d{1,2}){0,2}$/.test(text.trim()) ? text.trim().split(':').reduce((total, n) => total * 60 + +n, 0) : NaN

// test(messages, blocked, moment) is called with everything said in the chosen period.
export function createVod(panel, length, test) {
  let chat = [], video = null
  const about = el('p', { role: 'status', className: 'soft', textContent: "Save a stream's chat with TwitchDownloader as a .json file, then open it here. It stays on your computer." })
  const status = el('span', { role: 'status', className: 'soft' }), window = el('p', { className: 'soft' }), list = el('ul', { id: 'moments' })
  const from = el('input', { oninput: typed }), to = el('input', { oninput: typed })
  const watch = el('a', { textContent: 'Watch it on Twitch', target: '_blank', rel: 'noopener' }), run = el('button', { textContent: 'Test this period', className: 'main', onclick: send })
  const found = [
    el('section', { hidden: true }, el('h2', { textContent: 'When chat agreed most' }), window, list),
    el('section', { hidden: true }, el('h2', { textContent: 'Period to test' }),
      el('div', { className: 'times' }, el('label', { className: 'field' }, 'From', from), el('label', { className: 'field' }, 'To', to)),
      el('div', { className: 'row' }, run, watch, status)),
  ]
  panel.append(el('section', {}, el('h2', { textContent: 'Chat file' }), el('input', { type: 'file', accept: '.json', ariaLabel: 'Chat file from an old stream', onchange: open }), about), ...found)
  length.addEventListener('change', () => { if (!found[0].hidden) draw() })

  async function open(e) {
    const file = e.target.files[0]
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      chat = readChat(data)
      video = /^\d+$/.test(data.video?.id) ? data.video.id : null
    } catch { about.textContent = "That isn't a chat file saved as JSON by TwitchDownloader."; return }
    about.textContent = `${clock(chat.at(-1)?.time ?? 0)} long, ${chat.length.toLocaleString()} messages`
    for (const section of found) section.hidden = false
    draw()
  }
  function draw() {
    window.textContent = `Each moment is ${length.value} seconds long, set by Listen length.`
    const buttons = findMoments(chat, +length.value).map(m => {
      const share = `${Math.round(m.backers / m.people * 100)}%`, bar = el('i')
      bar.style.setProperty('--share', share)
      const button = el('button', { ariaPressed: 'false', onclick() { buttons.forEach(b => { b.ariaPressed = String(b === button) }); choose(m.from, m.to) } },
        el('span', { textContent: clock(m.from) }), el('b', { textContent: m.label }), el('span', { className: 'share' }, share, bar),
        el('small', { textContent: `${m.backers} of ${m.people} people` }))
      return button
    })
    list.replaceChildren(...buttons.length ? buttons.map(b => el('li', {}, b)) : [el('li', { textContent: 'No busy moments found.' })])
    buttons.length ? buttons[0].click() : choose(0, +length.value)
  }
  function choose(start, end) { from.value = clock(start); to.value = clock(end); check() }
  function typed() { list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false'); check() }
  function said() {
    const start = toSeconds(from.value), end = toSeconds(to.value)
    return start < end ? chat.filter(m => m.time >= start && m.time < end) : null
  }
  function check() {
    const messages = said()
    run.disabled = !messages
    status.textContent = messages ? `${messages.length} messages` : 'Use times like 1:04:20, with From before To.'
    watch.hidden = !video || !messages
    if (messages) watch.href = `https://www.twitch.tv/videos/${video}?t=${Math.max(0, toSeconds(from.value) - 30)}s` // early enough to hear the question
  }
  function send() {
    const messages = said()
    test(messages.filter(m => isSafe(m.text)), messages.filter(m => !isSafe(m.text)), `${from.value} to ${to.value}${video ? ` in VOD ${video}` : ''}`)
  }
}
