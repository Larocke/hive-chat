// Hand controls for the creature and a list for reviewing its lines, shown at index.html#debug.
import { createReviews } from './reviews.js'
import { SAMPLES } from './samples.js'

export function debug(creature, stopListening, receive) {
  const panel = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'debug' }))
  const wait = s => new Promise(r => setTimeout(r, s * 1000))
  const button = (text, onclick) => panel.append(Object.assign(document.createElement('button'), { textContent: text, onclick }))
  const line = Object.assign(document.createElement('input'), { value: 'GO INSIDE THE CAVE!', maxLength: 70, ariaLabel: 'Line to speak' })
  const cave = SAMPLES.find(s => s.name === 'What do I do here?').messages
  const say = (user, text, mod = false) => receive({ user, text, mod })
  let next = 0, run = 0
  const reset = () => { run++; stopListening() }

  button('Send a message', () => { const m = cave[next % cave.length]; say(`v${next++}`, m.text) })
  button('Flood: 100 at once', () => { for (let i = 0; i < 100; i++) say(`f${next++}`, 'KEKW') })
  const pick = document.createElement('select')
  pick.ariaLabel = 'Sample chat'
  pick.append(...SAMPLES.map(s => new Option(`${s.name} (want: ${s.want})`)))
  button('Send whole chat:', () => { const id = next++; for (const m of SAMPLES[pick.selectedIndex].messages) say(`${m.user}_${id}`, m.text) })
  panel.append(pick)
  button('!hive as a mod', () => say('some_mod', '!hive', true))
  button('!hive as a viewer', () => say('some_viewer', '!hive'))
  button('Play it all', async () => {
    reset()
    const mine = run
    creature.listen(6)
    for (const m of cave) { await wait(.42); if (mine !== run) return; creature.hear(m.user, m.text) }
    await wait(.6); if (mine !== run) return
    creature.think()
    await wait(1); if (mine !== run) return
    creature.speak(line.value || '…')
  })
  button('Idle', () => { reset(); creature.idle() })
  button('Think', () => { reset(); creature.think() })
  button('Speak:', () => { reset(); creature.speak(line.value || '…') })
  panel.append(line)

  const feed = panel.appendChild(document.createElement('pre')), recent = [], addReview = createReviews(panel)
  let total = 0, blocked = []
  function log(message, safe, listening) {
    const { user, text, mod } = message
    if (!safe && listening) blocked.push(message)
    recent.push(`${safe ? '' : '[blocked] '}${mod ? '[mod] ' : ''}${user}: ${text}`)
    if (recent.length > 12) recent.shift()
    feed.textContent = `${++total} messages received\n${recent.join('\n')}`
  }
  return {
    log,
    started() { blocked = [] },
    heard(listen) { addReview({ ...listen, blocked }) },
  }
}
