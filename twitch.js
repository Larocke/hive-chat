// Reads a public Twitch chat, and what the channel is streaming, without a login. Nothing is stored.
import { isSafe } from './filter.js'

// shortcut: a viewer whose name ends in "bot" is ignored too; list bots by name if that ever matters.
const BOT = /bot$|^(streamelements|streamlabs|botrixoficial)$/

// Accepts "name", "#name", "@name" or a twitch.tv link. Returns null if it can't be a channel.
export function channelName(input) {
  const name = input.trim().toLowerCase().replace(/^(https?:\/\/)?((www|m)\.)?twitch\.tv\/(popout\/)?/, '').replace(/^[#@]/, '').split(/[/?#]/)[0]
  return /^[a-z0-9_]{2,25}$/.test(name) ? name : null
}

// The channel's category and title, like "Chess: road to 2000", or '' if unknown. Never fails: it's only background for the AI.
// Twitch wants a login for this, so it comes from DecAPI, which answers in plain text, even for some of its errors.
export async function whatsOn(channel) {
  const ask = async (what, longest) => {
    try {
      const reply = await fetch(`https://decapi.me/twitch/${what}/${channel}`, { signal: AbortSignal.timeout(8000) })
      const text = reply.ok ? (await reply.text()).replace(/\s+/g, ' ').trim() : ''
      return /^(user not found|\[?error)/i.test(text) || !isSafe(text) ? '' : text.slice(0, longest)
    } catch { return '' }
  }
  return (await Promise.all([ask('game', 50), ask('title', 100)])).filter(Boolean).join(': ')
}

// Invisible characters go, except the one that joins emoji.
const visible = text => text.replace(/[\p{Cc}\p{Cf}\u{E0000}-\u{E007F}]/gu, c => c === '\u200d' ? c : '')

// What someone typed, without "/me" and the names of people being replied to.
const typed = text => visible(text.replace(/^\x01ACTION (.*)\x01$/s, '$1')).replace(/^(@\w+[,:]?\s*)+/, '').trim()

// Twitch writes a space in a tag as "\s", a semicolon as "\:" and a line break as "\r\n".
const unescaped = value => value.replace(/\\(.?)/g, (_, c) => ({ s: ' ', ':': ';', r: ' ', n: ' ' })[c] ?? c).replace(/\s+/g, ' ')

// One raw chat line -> { user, text, mod, to, quote }, or null if it isn't a viewer talking. to is who they are answering, or ''.
// quote is the message they answer, { text, streamer: whether the streamer typed it }, or null if there's none or it's unsafe or a bot's.
export function parseMessage(raw) {
  const m = raw.match(/^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #(\w+) :(.*)$/s)
  if (!m || BOT.test(m[2])) return null
  const [, tags = '', user, channel, all] = m, text = typed(all)
  const tag = name => tags.match(`(?:^|;)${name}=([^;]*)`)?.[1] ?? ''
  const author = tag('reply-parent-user-login'), answered = typed(unescaped(tag('reply-parent-msg-body')))
  // Only bots answer commands like "!watchtime", and most don't have "bot" in their name.
  if (!text || /^!\w/.test(answered) && !text.startsWith('!')) return null
  const to = author || (all.match(/(?<!\S)@(\w+)/)?.[1].toLowerCase() ?? '')
  const quote = answered && !BOT.test(author) && isSafe(answered) ? { text: answered, streamer: author === channel } : null
  return { user, text, to, quote, mod: /(?:^|[;,=])(broadcaster|moderator|lead_moderator)\//.test(tags) }
}

// What Twitch itself reports in chat: raids, announcements, subs. In a shared chat, those of the other channels
// have the msg-id "sharedchatnotice", so they are never taken for this channel's.
function notice(raw) {
  const [, tags, text = ''] = raw.match(/^@(\S+) :tmi\.twitch\.tv USERNOTICE #\w+(?: :(.*))?$/s) ?? []
  return tags ? { ...Object.fromEntries(tags.split(';').map(t => t.split('='))), text } : {}
}

// One raw chat line -> what the streamer or a mod announced, or '' if it's something else, from a bot, or unsafe.
export function parseAnnouncement(raw) {
  const { 'msg-id': id, login, text } = notice(raw)
  if (id !== 'announcement' || !login || BOT.test(login)) return ''
  const said = visible(text).replace(/\s+/g, ' ').trim()
  return isSafe(said) ? said.slice(0, 200) : ''
}

// One raw chat line -> { login, name, viewers }, or null if nobody is raiding this channel.
export function parseRaid(raw) {
  const { 'msg-id': id, 'msg-param-login': login, 'msg-param-displayName': name, 'msg-param-viewerCount': viewers } = notice(raw)
  return id === 'raid' && login ? { login, name: name?.replaceAll('\\s', ' ').trim() || login, viewers: Math.max(0, parseInt(viewers, 10) || 0) } : null
}

// onStatus gets 'connecting', 'live', 'missing' (no such channel) or 'reconnecting'. Returns a function that disconnects.
export function connect(channel, { onMessage, onRaid, onAnnouncement, onStatus }) {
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
          const message = parseMessage(raw), raid = parseRaid(raw), announced = parseAnnouncement(raw)
          if (message) onMessage(message)
          if (raid) onRaid(raid)
          if (announced) onAnnouncement(announced)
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
