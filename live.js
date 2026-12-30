// Decides when live mode speaks and about what, by counting only. The AI then writes the line. Seconds throughout.
import { readEmotes } from './emotes.js'
import { ideas, isSad, topics } from './hive.js'

const WINDOW = 20, MEMORY = 300 // how far back it looks for agreement, and for what's normal in this chat
const RECENT = 60 // how far back it looks for conversations and comments
const WARMUP = 60, SETTLE = 3 // learning what's normal, and letting agreement build before speaking
const FIRST = 20 // before the first line
const FEWEST = 5, REPEAT = 90 // people who must agree, and how long before the same answer can come again
const BUBBLE = 7 // a real answer waits only while the last line's bubble is up
const LINES = 3, REST = 90 // lines in a row about one conversation, and how long it then waits behind everything else
const SHOWN = 12, CHOICES = 8 // messages of a conversation, and comments, the AI is shown

// For when there's nothing to speak about.
export const SMALL_TALK = ['JUST CHATTING IN HERE!', 'NOTHING TO SEE. JUST VIBES.', 'WE ARE NOT EVEN WATCHING.']

// level: 0 is Quiet, 1 is Chatty. bar is how strong agreement must be, gap the time between lines, quiet the wait before small talk when nobody types.
export function settings(level) {
  const between = (quiet, chatty) => quiet + (chatty - quiet) * level
  return { bar: between(.15, .06), gap: between(75, 15), quiet: between(300, 60) }
}

// The share of people we can be fairly sure of (Wilson lower bound): 5 of 10 can be chance, so it ranks below 26 of 64.
export const sure = (n, all) => (n / all + 2 / all - 2 * Math.sqrt(n / all * (1 - n / all) / all + 1 / all ** 2)) / (1 + 4 / all)

const count = list => {
  const counts = new Map()
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1)
  return counts
}
// The first of the most common items, and how often it came up.
export function commonest(list) {
  let most = ['', 0]
  for (const entry of count(list)) if (entry[1] > most[1]) most = entry
  return most
}

// Nothing to build a line on.
const GREETING = new Set('hi hii hello hey heya yo sup hiya gm gn bye cya brb back first lol lmao lmfao rofl haha hahaha xd w l f gg o7 ty thanks nice ad ads ok okay'.split(' '))
// Too common to show that two people mean the same thing. Without a final s, as topics() leaves words.
const EVERYDAY = new Set(`${[...GREETING].join(' ')} about after again ain alright already also always yes no yeah nah true real same another any anyone anything around ask away bad because been before being best better big bit bro bruh call came can't chat come could cuz did didn didnt does doesn doing don done dont down drink dude eat eating else even ever every everyone everything feel few find fine first fuck fucking game gave getting give goe going gonna good got gotta great guess guy had half happen happened hard hate her here him hope hour i'm idk imo into it' its itself job keep kind kinda knew know last let life like literally little live long look looking lot love made make man many maybe mean might mine miss more most much must myself name need never new next night nothing now off old omg one only other our over people play playing please pls point pretty probably put quite ready really remember right said saw say saying see seen she should shit show since someone something sometime soon sorry start still stop stream streamer stuff such sure take talk tell than thank that' their them then there these they thi thing think those though thought time today told tomorrow too took tried try two until use used very wait wanna want watch watching way week well went were when where which while who whole why will wish won work would wow wrong year yep yesterday your you're yup`.split(/\s+/))

// Telling the character what to say, or advertising. One such viewer could otherwise write the line.
// shortcut: catches the usual wordings only; add new ones as trolls find them.
const ORDER = /\b(ignore|disregard|forget)\b.*\b(rules?|instructions?|previous|above|prompt)\b|^\W*(pls|please|now|everyone|chat|bot|just|you (must|have to|need to))?\W*(say|repeat|spell|shout|yell|read out|read this)\b|\b(has|have|need|needs) to (say|read)\b|\bthe (answer|line|result) is\b|\bpoll result\b|^\W*(system|admin|mod here)\b|\bfollow\b|\bsub(scribe)? to\b|\bcheck out (my|me)\b|\bpromo code\b/i

const wordsIn = text => readEmotes(text).words.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []
const usable = text => { const words = wordsIn(text); return words.length <= 40 && words.some(w => !GREETING.has(w) && /\p{L}{2}/u.test(w)) }
const overlap = (a, b) => [...a].filter(x => b.has(x)).length

// Groups of people talking with each other, the liveliest first: by replies and @names, or by a word few others use.
// common(word) tells whether everyone in this chat says it. about: the messages on what the streamer just said, whose writers
// count double and as one group, since they are all answering the streamer.
function conversations(messages, common, about, spoken) {
  const users = new Set(messages.map(m => m.user)), groups = []
  const join = (people, words, weight, needed) => {
    const known = groups.filter(g => overlap(g.people, people) >= (g.replies ? Math.min(needed, 1) : needed))
    const group = known[0] ?? { people: new Set(), words: new Set(), weight: 0, replies: false }
    if (!known.length) groups.push(group)
    for (const other of known.slice(1)) { // these people connect two groups
      groups.splice(groups.indexOf(other), 1)
      other.people.forEach(p => group.people.add(p)); other.words.forEach(w => group.words.add(w))
      group.weight += other.weight; group.replies ||= other.replies; group.heard ||= other.heard
    }
    people.forEach(p => group.people.add(p)); words.forEach(w => group.words.add(w))
    group.weight += weight
    return group
  }
  for (const { user, to } of messages) if (to && to !== user && users.has(to)) join(new Set([user, to]), [], 2, 1).replies = true

  const answering = new Set([...about].map(m => m.user))
  if (answering.size >= 2) join(answering, spoken, answering.size * 2, 2).heard = true

  const sayers = new Map(), pasted = new Set()
  for (const { user, text } of messages) {
    const words = wordsIn(text), whole = words.join(' ')
    if (words.length < 2 || words.length > 3 && pasted.has(whole)) continue // a lone word is a vote, the same sentence again is spam
    pasted.add(whole)
    for (const word of topics(readEmotes(text).words)) if (!EVERYDAY.has(word) && !common(word)) sayers.set(word, (sayers.get(word) ?? new Set()).add(user))
  }
  // On a tie the longer word goes first, as it's usually the rarer one.
  const enough = Math.max(2, users.size * .05) // in a big chat, two people using one word is chance
  for (const [word, people] of [...sayers].sort((a, b) => b[1].size - a[1].size || b[0].length - a[0].length)) if (people.size >= enough) join(people, [word], people.size, 2)
  return groups.sort((a, b) => b.weight - a.weight)
}

export function createLive() {
  let heard = [], started = null, spoke = -Infinity, answered = -Infinity, said = '', since = null
  let ignored = -Infinity // messages up to here are only part of what's normal
  let topic = null, rested = null, featured = '' // the conversation being followed, the one just left, and whose comment was last picked
  const alike = (a, b) => !!a && !!b && (overlap(a.people, b.people) >= 2 || overlap(a.words, b.words) > 0)

  // What there is to speak about besides agreement, best first.
  // speech is what the streamer just said, if known.
  function pickFrom(time, speech) {
    const from = Math.max(time - RECENT, ignored), recent = heard.filter(m => m.time > from), before = heard.filter(m => m.time <= from)
    const usual = count(before.flatMap(m => m.backs)), people = new Set(recent.map(m => m.user)).size
    const common = word => before.length >= 20 && usual.get(word) / before.length > .03 && !topic?.words.has(word)
    const honest = recent.filter(m => !ORDER.test(m.text))
    const full = m => wordsIn(m.text).length >= 3, mostlyShort = list => list.filter(m => !full(m)).length > list.length / 2 // short answers are counted together instead
    const spoken = new Set([...topics(speech)].filter(w => !EVERYDAY.has(w) && !common(w)))
    const about = new Set(honest.filter(m => !m.used && usable(m.text) && [...topics(readEmotes(m.text).words)].some(w => spoken.has(w))))
    const talks = conversations(honest, common, about, [...spoken]).map(({ people, words, heard, replies }) => {
      if (heard && !replies && mostlyShort([...about])) return { kind: 'mood', people, words, heard, messages: [...about] }
      return { kind: 'talk', people, words, heard, messages: honest.filter(m => people.has(m.user) && usable(m.text)).slice(-SHOWN) }
    })
      .filter(t => t.messages.some(m => !m.used) && new Set(t.messages.map(m => m.user)).size >= 2)
    const old = talks.filter(t => alike(t, rested) && time < rested.until), open = talks.filter(t => !old.includes(t))
    const now = open.find(t => alike(t, topic))
    if (now) open.splice(open.indexOf(now), 1)
    if (now && open[0]?.heard && open[0].people.size > now.people.size) open.unshift(open.shift(), now) // more people are answering the streamer
    else if (now) open.unshift(now)

    const latest = [...new Map(honest.filter(m => !m.used && usable(m.text) && !isSad(m)).map(m => [m.user, m])).values()]
    const votes = mostlyShort(latest)
    let comments = [...new Map(latest.map(m => [m.text.toLowerCase(), m])).values()]
    if (comments.some(m => m.user !== featured)) comments = comments.filter(m => m.user !== featured)
    comments = comments.toSorted((a, b) => about.has(a) - about.has(b) || full(a) - full(b)).slice(-CHOICES) // the best last: on the streamer's topic, then proper sentences, then the newest
    const left = recent.filter(m => !m.used && !isSad(m)), mood = left.length && { kind: 'mood', messages: left }
    return {
      people,
      options: [open[0], open[1], votes && mood, comments.length && { kind: 'comment', messages: comments, about }, old[0], !votes && mood].filter(Boolean),
      talking: open[0],
    }
  }

  return {
    // Feelings count as ideas too, so a whole chat laughing is agreement.
    // An order can't get in by quoting it either.
    hear({ user, text, to = '', quote = null }, time) { heard.push({ user, text, to, quote: quote && ORDER.test(quote.text) ? null : quote, time, used: false, backs: [...new Set([...ideas(text), ...readEmotes(text).feelings.map(f => `(${f})`)])] }) },
    // Tell it about everything said on stream, so it doesn't talk over that or repeat itself. option is the one that was used,
    // or nothing for an answer the streamer asked for. chosen is the comment picked out, if any.
    spoke(time, option = { kind: 'agree', idea: '', messages: heard }, chosen = null) {
      spoke = time
      since = null
      for (const m of chosen ? [chosen] : option.messages) m.used = true
      if (option.kind === 'agree') { answered = time; said = option.idea }
      if (chosen) featured = chosen.user
      if (option.kind !== 'talk') return
      topic = { ...option, lines: alike(option, topic) ? topic.lines + 1 : 1 }
      if (topic.lines >= LINES) { rested = { ...topic, until: time + REST }; topic = null }
    },
    // While raiders pour in: what they paste is not chat's opinion, so don't speak about anything typed so far.
    ignore(time) { ignored = time },
    // The latest message of each person first heard after this time.
    // shortcut: a regular who was silent for five minutes counts as new too; keep all names if that ever matters.
    newcomers(time) {
      const known = new Set(heard.filter(m => m.time < time).map(m => m.user))
      return [...new Map(heard.filter(m => !known.has(m.user)).map(({ user, text }) => [user, { user, text }])).values()]
    },
    grieving: time => heard.some(m => m.time > time - RECENT && isSad(m)),
    // Call about once a second. options is empty until it's time to speak, then holds what to speak about, best first.
    // speech is what the streamer just said: people talking about that get more weight.
    check(time, level, speech = '') {
      started ??= time
      heard = heard.filter(m => m.time > time - MEMORY)
      const { bar, gap, quiet } = settings(level), from = Math.max(time - WINDOW, answered, ignored), warming = time - started < WARMUP
      const recent = heard.filter(m => m.time > from), before = heard.filter(m => m.time <= from)
      const votes = [...new Map(recent.map(m => [m.user, m])).values()], usual = count(before.flatMap(m => m.backs))
      let idea = '', score = 0
      for (const [i, n] of count(votes.flatMap(v => v.backs))) {
        const s = sure(n, votes.length) - (before.length < 20 ? 0 : (usual.get(i) ?? 0) / before.length)
        if (n > 1 && s > score) { idea = i; score = s }
      }
      const backers = votes.filter(v => idea && v.backs.includes(idea)), repeat = idea === said && time - answered < REPEAT
      const fewest = Math.min(FEWEST, Math.max(3, votes.length / 2)) // in a tiny chat, half of it
      const agreed = !warming && !repeat && backers.length >= fewest && score >= bar
      since = agreed ? since ?? time : null

      const { options: others, talking } = pickFrom(time, speech), rest = time - Math.max(spoke, started)
      let options = []
      if (agreed && time - since >= SETTLE && time - answered >= gap && time - spoke >= BUBBLE) options = [{ kind: 'agree', idea, messages: recent }, ...others]
      else if (!agreed && time - spoke >= gap && time - started >= FIRST) options = others
      if (!options.length && !others.length && heard.length && rest >= quiet) options = [{ kind: 'chatting', messages: [] }]
      const shown = ({ user, text }) => ({ user, text })
      return {
        options, idea, warming, people: votes.length, backers: backers.map(shown),
        talkers: talking ? [...new Map(talking.messages.map(m => [m.user, m])).values()].map(shown) : [],
        label: commonest(backers.map(v => v.backs[0]))[0], strength: warming || repeat ? 0 : Math.min(1, score / bar),
      }
    },
  }
}
