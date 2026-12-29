// The extra tabs shown at index.html#debug: old streams, test chats and reviews of what the monster said.
import { createReviews, el } from './reviews.js'
import { SAMPLES } from './samples.js'
import { addTab, openTab } from './tabs.js'
import { parseAnnouncement, parseMessage } from './twitch.js'
import { createVod } from './vod.js'

// test(messages) has the monster answer messages right away, without a listen. raid(raid) is a raid arriving,
// announce(text) a mod's announcement.
export function debug(creature, stopListening, receive, test, raid, announce) {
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

  // A made-up raid, whose raiders paste their message for 20 seconds.
  const raidBy = async (name, viewers) => {
    const id = next++, fans = Math.min(viewers, 40)
    raid({ login: `raider${id}`, name, viewers })
    for (let i = 0; i < fans; i++) { await wait(20 / fans); say(`fan${i}_${id}`, `${name} RAID!!`) }
  }

  // A made-up announcement, read the way a real one is, then chat's replies over 8 seconds.
  const told = el('p', { role: 'status', textContent: 'Nothing announced yet.' })
  const announceBy = async (login, text, replies = []) => {
    const heard = parseAnnouncement(`@login=${login};msg-id=announcement :tmi.twitch.tv USERNOTICE #x :${text}`), id = next++
    if (heard) announce(heard)
    told.textContent = heard ? `The AI knows for 3 minutes: “${heard}”` : `Ignored: “${text}”`
    for (const [i, reply] of replies.entries()) { await wait(8 / replies.length); say(`fan${i}_${id}`, reply) }
  }

  // Made-up replies, read the way real ones are: [who types, what, to whom, the older message they answer].
  const knows = el('p', { role: 'status', textContent: 'No replies yet.' })
  const replies = async (...list) => {
    const id = next++, found = []
    for (const [user, text, to, older] of list) {
      const message = parseMessage(`@reply-parent-msg-body=${older.replaceAll(' ', '\\s')};reply-parent-user-login=${to === 'streamer' ? 'streamer' : `${to}_${id}`} :${user}_${id}!x PRIVMSG #streamer :@${to} ${text}`)
      found.push(!message ? `Ignored: “${text}”` : `“${text}” answers ${message.quote ? `“${message.quote.text}”` : 'something the AI is not told'}`)
      knows.textContent = found.join('. ')
      if (message) receive(message)
      await wait(1)
    }
  }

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
    el('section', {}, el('h2', { textContent: 'Get raided' }),
      el('p', { className: 'soft', textContent: 'Turn live mode on first.' }),
      el('div', { className: 'row' },
        button('By 8', () => raidBy('CozyCass', 8)),
        button('By 4,200', () => raidBy('BigBen', 4200)),
        button('By an unsafe name', () => raidBy('call5551234567', 30)),
        button('By two at once', () => { raidBy('NovaPlays', 240); raidBy('CozyCass', 35) }))),
    el('section', {}, el('h2', { textContent: 'Make an announcement' }),
      el('p', { className: 'soft', textContent: 'Start a listen first. Chat answers the vote and the sad news by itself.' }),
      el('div', { className: 'row' },
        button('Vote', () => announceBy('some_mod', 'Vote now: 1 for the bow, 2 for the sword', ['2', '2', '1', '2!!', '222', '2', 'lol', '2 all the way', '1', '2', '2', '2 2'])),
        button('Sad news', () => announceBy('some_mod', "Short stream today, Sam's dog passed away last night", ['so sorry', 'hugs', 'sorry sam', 'F', 'so sorry for your loss', 'take care'])),
        button('With a link', () => announceBy('some_mod', 'Join us at discord.gg/example')),
        button('From a bot', () => announceBy('nightbot', 'The raffle ends in 5 seconds'))), told),
    el('section', {}, el('h2', { textContent: 'Reply to an older message' }),
      el('p', { className: 'soft', textContent: 'Turn live mode on first. It speaks after about 20 seconds. The review shows what the AI was given.' }),
      el('div', { className: 'row' },
        button('Two people talking', () => replies(['bob', 'thats older than me', 'ann', 'my goldfish turned 22 today'], ['ann', 'he will outlive us all', 'bob', 'thats older than me'], ['bob', 'throw him a party', 'ann', 'he will outlive us all'])),
        button('One reply', () => replies(['cat', 'what did you do for food', 'dan', 'i was stuck in an elevator for nine hours'])),
        button('To the streamer', () => replies(['cat', 'your mom is going to kill you', 'streamer', 'thinking about getting a face tattoo'])),
        button('To sad news', () => replies(['bob', 'thinking of you', 'ann', 'my grandma is in the hospital'], ['ann', 'thanks, the stream helps', 'bob', 'thinking of you'])),
        button('To an unsafe message', () => replies(['cat', 'that is wild honestly', 'dan', 'call me at 555-010-0142'])),
        button("A bot's answer", () => replies(['helper', 'cat has watched for 3 hours', 'cat', '!watchtime']))), knows),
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
