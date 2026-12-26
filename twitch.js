// Reads a public Twitch chat without a login. Nothing is stored or sent anywhere else.

// shortcut: a viewer whose name ends in "bot" is ignored too; list bots by name if that ever matters.
const BOT = /bot$|^(streamelements|streamlabs|botrixoficial)$/

// Accepts "name", "#name", "@name" or a twitch.tv link. Returns null if it can't be a channel.
export function channelName(input) {
  const name = input.trim().toLowerCase().replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\/(popout\/)?/, '').replace(/^[#@]/, '').split(/[/?#]/)[0]
  return /^[a-z0-9_]{2,25}$/.test(name) ? name : null
}

// One raw chat line -> { user, text, mod, to }, or null if it isn't a viewer talking. to is who they are answering, or ''.
export function parseMessage(raw) {
  const m = raw.match(/^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #\w+ :(.*)$/s)
  if (!m || BOT.test(m[2])) return null
  const text = m[3]
    .replace(/^\x01ACTION (.*)\x01$/s, '$1') // "/me" messages
    .replace(/[\p{Cc}\p{Cf}\u{E0000}-\u{E007F}]/gu, c => c === '\u200d' ? c : '') // invisible characters, keeping joined emoji
    .replace(/^(@\w+[,:]?\s*)+/, '') // names of people being replied to
    .trim()
  const to = m[1]?.match(/(?:^|;)reply-parent-user-login=(\w+)/)?.[1] ?? m[3].match(/(?<!\S)@(\w+)/)?.[1].toLowerCase() ?? ''
  return text ? { user: m[2], text, to, mod: /(?:^|[;,=])(broadcaster|moderator|lead_moderator)\//.test(m[1] ?? '') } : null
}

// onStatus gets 'connecting', 'live', 'missing' (no such channel) or 'reconnecting'. Returns a function that disconnects.
export function connect(channel, { onMessage, onStatus }) {
  let ws, timers = [], failures = 0, stopped = false

  function open() {
    let alive = true, gone = false
    const socket = ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')
    const lost = () => {
      if (gone || stopped) return
      gone = true
      timers.forEach(clearTimeout)
      socket.close()
      onStatus('reconnecting')
      timers = [setTimeout(open, Math.min(30, 2 ** failures++) * 1000)]
    }
    // Wi-Fi drops don't close the socket, so ask for a sign of life. clearTimeout also stops intervals.
    timers = [
      setInterval(() => { if (!alive) return lost(); alive = false; if (socket.readyState === 1) socket.send('PING :hive') }, 30000),
    ]
    socket.onopen = () => {
      socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands')
      socket.send(`NICK justinfan${Math.floor(1e4 + Math.random() * 9e4)}`)
      socket.send(`JOIN #${channel}`)
      // Twitch says nothing at all when a channel doesn't exist.
      timers.push(setTimeout(() => { stop(); onStatus('missing') }, 8000))
    }
    socket.onclose = lost
    socket.onmessage = ({ data }) => {
      if (gone || stopped) return
      alive = true
      for (const raw of data.split('\r\n')) {
        if (raw.startsWith('PING')) socket.send(raw.replace('PING', 'PONG'))
        else if (/^:tmi\.twitch\.tv RECONNECT/.test(raw)) return lost()
        else if (/^(@\S+ )?:tmi\.twitch\.tv ROOMSTATE /.test(raw)) {
          clearTimeout(timers[1])
          failures = 0
          onStatus('live')
        } else {
          const message = parseMessage(raw)
          if (message) onMessage(message)
        }
      }
    }
  }
  function stop() {
    stopped = true
    timers.forEach(clearTimeout)
    ws.close()
  }

  onStatus('connecting')
  open()
  return stop
}
