// The extra tabs shown at index.html#debug: old streams, test chats and reviews of what the monster said.
import { createReviews, el } from './reviews.js'
import { SAMPLES } from './samples.js'
import { addTab, openTab } from './tabs.js'
import { createVod } from './vod.js'

// test(messages) has the monster answer messages right away, without a listen.
export function debug(creature, stopListening, receive, test) {
  const wait = s => new Promise(r => setTimeout(r, s * 1000))
  const button = (textContent, onclick, className = '') => el('button', { textContent, onclick, className })
  const line = el('input', { value: 'GO INSIDE THE CAVE!', maxLength: 70, ariaLabel: 'Line to speak', className: 'grow' })
  const cave = SAMPLES.find(s => s.name === 'What do I do here?').messages
  const say = (user, text, mod = false) => receive({ user, text, mod })
  let next = 0, run = 0, blocked = [], moment = '', latest
  const reset = () => { run++; stopListening() }

  createVod(addTab('old', 'Old stream').panel, document.getElementById('length'), (messages, unsafe, when) => {
    reset()
    blocked = unsafe
    moment = when
    test(messages)
  })

  const pick = el('select')
  pick.append(...SAMPLES.map(s => new Option(`${s.name} (want: ${s.want})`)))
  const feed = el('pre', { textContent: 'Nothing yet.' }), recent = []
  let total = 0
  addTab('samples', 'Test chats').panel.append(
    el('section', {}, el('h2', { textContent: 'Send messages' }),
      el('p', { className: 'soft', textContent: 'Start a listen or live mode first. These go through the same path as real chat.' }),
      el('label', { className: 'field' }, 'Sample chat', pick),
      el('div', { className: 'row' },
        button('Send whole chat', () => { const id = next++; for (const m of SAMPLES[pick.selectedIndex].messages) say(`${m.user}_${id}`, m.text) }, 'main'),
        button('Send one message', () => { const m = cave[next % cave.length]; say(`v${next++}`, m.text) }),
        button('Send 100 at once', () => { for (let i = 0; i < 100; i++) say(`f${next++}`, 'KEKW') }))),
    el('section', {}, el('h2', { textContent: 'Type !hive in chat' }),
      el('div', { className: 'row' }, button('As a mod', () => say('some_mod', '!hive', true)), button('As a viewer', () => say('some_viewer', '!hive')))),
    el('section', {}, el('h2', { textContent: 'Move the monster' }),
      el('div', { className: 'row' },
        button('Idle', () => { reset(); creature.idle() }),
        button('Think', () => { reset(); creature.think() }),
        button('Play it all', async () => {
          reset()
          const mine = run
          creature.listen(6)
          for (const m of cave) { await wait(.42); if (mine !== run) return; creature.hear(m.user, m.text) }
          await wait(.6); if (mine !== run) return
          creature.think()
          await wait(1); if (mine !== run) return
          creature.speak(line.value || '…')
        })),
      el('div', { className: 'row' }, line, button('Speak', () => { reset(); creature.speak(line.value || '…') }))),
    el('section', {}, el('h2', { textContent: 'Latest messages' }), feed))

  const reviews = addTab('reviews', 'Reviews'), badge = el('span', { className: 'count' })
  reviews.tab.append(badge)
  const addReview = createReviews(reviews.panel, badge)
  const show = button('Review this answer', () => { openTab(reviews.tab); latest.open = true; latest.querySelector('summary').focus() })
  show.hidden = true
  document.getElementById('result').append(show)

  return {
    log(message, safe, listening) {
      const { user, text, mod } = message
      if (!safe && listening) blocked.push(message)
      recent.push(`${safe ? '' : '[blocked] '}${mod ? '[mod] ' : ''}${user}: ${text}`)
      if (recent.length > 12) recent.shift()
      feed.textContent = `${++total} messages received\n${recent.join('\n')}`
    },
    started() { blocked = []; moment = ''; show.hidden = true },
    heard(listen) { latest = addReview({ ...listen, blocked, moment }); blocked = []; moment = ''; show.hidden = false },
  }
}
