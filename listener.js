// Decides when the hive listens and which messages count. Seconds throughout.
const LONGEST = 60

// length() is how long the toggle and !hive listen. extra() is how long to go on after a hold ends, for viewers who see the stream late.
// onStart and onCountdown get the seconds left. onEnd gets everything heard; nothing is kept afterwards.
export function createListener({ length, extra, onStart, onCountdown, onMessage, onEnd }) {
  let timer = null, mode = null, held = false, startedAt = 0, endsAt = 0, messages = []

  function endIn(seconds) {
    clearTimeout(timer)
    endsAt = Date.now() + seconds * 1000
    timer = setTimeout(finish, seconds * 1000)
  }
  function start(seconds, newMode = 'timed') {
    messages = []
    mode = newMode
    startedAt = Date.now()
    endIn(seconds)
    onStart(seconds)
  }
  function change(seconds) { endIn(seconds); onCountdown(seconds) }
  function finish() { const heard = messages; cancel(); onEnd(heard) }
  function cancel() { clearTimeout(timer); timer = mode = null; held = false; messages = [] }

  return {
    get mode() { return mode }, // 'hold', 'timed' or null
    listen: seconds => start(seconds),
    toggle() { timer ? finish() : start(length()) },
    press() {
      held = true
      timer ? change(LONGEST - (Date.now() - startedAt) / 1000) : start(LONGEST, 'hold')
    },
    release() {
      if (!held) return
      held = false
      const more = extra()
      if (!more) finish()
      else if (endsAt - Date.now() > more * 1000) change(more)
    },
    cancel,
    hear(message) {
      if (message.text.startsWith('!')) {
        if (!timer && message.mod && /^!hive\b/i.test(message.text)) start(length())
      } else if (timer) {
        messages.push(message)
        onMessage(message)
      }
    },
  }
}
