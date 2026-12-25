// Decides when the hive listens and which messages count. Seconds throughout.
const LONGEST = 20, COMMAND = 15
const TAIL = 5 // viewers see the stream late, so their answers arrive after the button is let go

// onStart and onCountdown get the seconds left. onEnd gets everything heard; nothing is kept afterwards.
export function createListener({ onStart, onCountdown, onMessage, onEnd }) {
  let timer = null, startedAt = 0, endsAt = 0, messages = []

  function endIn(seconds) {
    clearTimeout(timer)
    endsAt = Date.now() + seconds * 1000
    timer = setTimeout(() => { const heard = messages; cancel(); onEnd(heard) }, seconds * 1000)
  }
  function start(seconds) {
    messages = []
    startedAt = Date.now()
    endIn(seconds)
    onStart(seconds)
  }
  function change(seconds) { endIn(seconds); onCountdown(seconds) }
  function cancel() { clearTimeout(timer); timer = null; messages = [] }

  return {
    listen: start,
    press() { timer ? change(LONGEST - (Date.now() - startedAt) / 1000) : start(LONGEST) },
    release() { if (timer && endsAt - Date.now() > TAIL * 1000) change(TAIL) },
    cancel,
    hear(message) {
      if (message.text.startsWith('!')) {
        if (!timer && message.mod && /^!hive\b/i.test(message.text)) start(COMMAND)
      } else if (timer) {
        messages.push(message)
        onMessage(message)
      }
    },
  }
}
