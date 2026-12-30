// Live mode for one channel on Twitch's own page: takes in chat, raids and sound, and has the character speak.
import { CROWD } from '../characters.js'
import { isSafe } from '../filter.js'
import { chime, within } from '../hive.js'
import { createLive, SMALL_TALK } from '../live.js'
import { createRaids, welcome } from '../raids.js'

const PATIENCE = 10000, NOTICE = 180 // how long the AI may take, in ms, and how long an announcement matters, in seconds

// wake() resolves to a started AI, and is called again if that one breaks. title() is what's on stream, level() how chatty to be.
export function createMind({ creature, ears, wake, title, level, now = () => performance.now() / 1000 }) {
  const brain = createLive(), raids = createRaids(), stopping = new AbortController()
  let hive = null, waking = false, thinking = false, quietUntil = 0, announced = null, lately = [], smallTalk = 0
  const say = line => { quietUntil = now() + creature.speak(line) + .3 }
  const nextSmallTalk = () => SMALL_TALK[smallTalk++ % SMALL_TALK.length]

  async function wakeUp() {
    waking = true
    try { hive = await wake() } catch {} // tries again at the next tick
    waking = false
  }

  async function speakFor(options) {
    const asked = now(), stream = [title(), raids.news(asked)].filter(Boolean).join('. ')
    const notice = announced && asked - announced.time < NOTICE ? announced.text : ''
    let said = await ears.words(stopping.signal), found = null
    if (!isSafe(said)) said = ''
    const better = said && brain.check(now(), level(), said).options // now that it knows the topic, choose again
    if (better?.length) options = better
    const signal = AbortSignal.any([stopping.signal, AbortSignal.timeout(PATIENCE)])
    try { found = await within(signal, chime(hive, options, lately, signal, said, stream, notice)) } catch {
      if (!stopping.signal.aborted) { hive.destroy(); hive = null } // the AI may have crashed, so start it again
    }
    if (stopping.signal.aborted) return
    const line = found?.line ?? nextSmallTalk()
    say(line)
    if (found?.option !== options[0]) brain.spoke(asked, options[0]) // it didn't work out, so don't try it again next second
    if (found) brain.spoke(asked, found.option, found.chosen)
    lately = [...lately, line].slice(-5)
  }

  return {
    hear(message) { if (isSafe(message.text) && !message.text.startsWith('!')) brain.hear(message, now()) },
    raid(raid) { raids.arrived(raid, now()) },
    announce(text) { announced = { text, time: now() } },
    // Call about once a second. paused: the video isn't playing. ad: its sound isn't the streamer's.
    async tick({ paused = false, ad = false } = {}) {
      const time = now()
      if (paused || ad) ears.reset()
      if (stopping.signal.aborted || thinking || time < quietUntil) return
      if (paused) { if (creature.state !== 'idle') creature.idle(); return }
      if (!hive && !waking) wakeUp()
      const since = raids.settling(time)
      if (since !== null) brain.ignore(time)
      const { options, backers, talkers, warming, strength } = brain.check(time, level())
      const raid = raids.next(time)
      if (raid) { brain.spoke(time); return say(welcome(raid, brain.grieving(time))) }
      if (since !== null) return creature.follow(brain.newcomers(since).slice(-CROWD))
      if (options[0]?.kind === 'chatting') { brain.spoke(time, options[0]); return say(nextSmallTalk()) }
      if (!options.length || !hive) return creature.follow((backers.length >= 3 && !warming && strength >= .5 ? backers : talkers).slice(0, CROWD))
      thinking = true
      creature.think()
      await speakFor(options)
      thinking = false
    },
    stop() { stopping.abort(); hive?.destroy(); hive = null; creature.idle() },
  }
}
