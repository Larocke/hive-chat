// Sends the creature's moves to stage.html inside OBS, through the WebSocket server built into OBS.
const URL = 'ws://127.0.0.1:4455', WRONG_PASSWORD = 4009
export const EVENT = 'hive-chat'

const sha = async text => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))))

// onStatus gets 'connecting', 'live', 'password', 'unreachable', 'lost' (retrying) or 'refused'.
export function connectOBS(password, onStatus) {
  let ws, ready = false, wasLive = false, stopped = false, retry

  function open() {
    ws = new WebSocket(URL)
    ws.onmessage = async ({ data }) => {
      const { op, d } = JSON.parse(data)
      if (op === 0) {
        const auth = d.authentication
        const authentication = auth && await sha(await sha(password + auth.salt) + auth.challenge)
        ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: 0, authentication } }))
      } else if (op === 2) {
        ready = wasLive = true
        onStatus('live')
      } else if (op === 7 && !d.requestStatus.result) onStatus('refused')
    }
    ws.onclose = ({ code }) => {
      ready = false
      if (stopped) return
      if (code === WRONG_PASSWORD) return onStatus('password')
      if (!wasLive) return onStatus('unreachable')
      onStatus('lost')
      retry = setTimeout(open, 5000)
    }
  }

  onStatus('connecting')
  open()
  return {
    send(move, ...args) {
      if (!ready) return
      // As one string, because OBS drops lists of plain values.
      const event_data = { move: JSON.stringify([move, ...args]) }
      ws.send(JSON.stringify({ op: 6, d: { requestType: 'CallVendorRequest', requestId: move, requestData: { vendorName: 'obs-browser', requestType: 'emit_event', requestData: { event_name: EVENT, event_data } } } }))
    },
    close() { stopped = true; clearTimeout(retry); ws.close() },
  }
}
