// Decides which raids get a welcome in live mode, when, and with what line. Seconds throughout.
import { isSafe } from './filter.js'

const TOO_LATE = 60, AGAIN = 600 // the longest a welcome waits, and how long before the same raider gets another
const HOLD = 30, KNOWN = 300 // how long live mode stays quiet after a welcome, and how long the AI is told about the raid

// Prewritten, so it's instant and the name and number are always right. sad: chat is sharing bad news, so no shouting.
export function welcome({ name, viewers }, sad = false) {
  const who = isSafe(name) ? name.toUpperCase() : '', many = viewers.toLocaleString('en')
  if (sad) return who ? `WELCOME, ${who} AND FRIENDS.` : 'WELCOME, RAIDERS.'
  if (!viewers) return who ? `${who} IS RAIDING! WELCOME IN!` : 'RAIDERS! WELCOME IN!'
  const hello = viewers >= 1000 ? 'MAKE ROOM!' : viewers >= 10 ? 'WELCOME IN!' : 'HI HI!'
  if (!who) return `${many} RAIDER${viewers === 1 ? '' : 'S'}! ${hello}`
  return `${who} BROUGHT ${many} FRIEND${viewers === 1 ? '' : 'S'}! ${hello}`
}

export function createRaids() {
  let waiting = [], last = null
  const welcomed = new Map() // login -> when the welcome was, and when the raid came
  return {
    // greet is false when live mode is off: the AI still hears about the raid, but there's no welcome.
    arrived(raid, time, greet = true) {
      last = { raid, time }
      if (greet && time - (welcomed.get(raid.login)?.time ?? -Infinity) >= AGAIN && !waiting.some(w => w.raid.login === raid.login)) waiting.push({ raid, came: time })
    },
    // Call when nothing else is going on. Gives the raid to welcome now, or null.
    next(time) {
      waiting = waiting.filter(w => time - w.came <= TOO_LATE)
      const next = waiting.shift()
      if (!next) return null
      welcomed.set(next.raid.login, { time, came: next.came })
      return next.raid
    },
    drop() { waiting = [] },
    // While raiders are pouring in, when the first of them came. Otherwise null.
    settling: time => [...welcomed.values()].find(w => time - w.time < HOLD)?.came ?? null,
    // The latest raid, in words for the AI, or '' once it's old news.
    news(time) {
      if (!last || time - last.time >= KNOWN) return ''
      const { name, viewers } = last.raid
      return `${isSafe(name) ? name : 'Another channel'} just raided with ${viewers} viewer${viewers === 1 ? '' : 's'}`
    },
  }
}
