import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { connectOBS } from './obs.js'

function fakeOBS(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sockets = [], status = [], real = globalThis.WebSocket
  globalThis.WebSocket = class { sent = []; constructor() { sockets.push(this) } send(s) { this.sent.push(JSON.parse(s)) } close() {} }
  t.after(() => { globalThis.WebSocket = real })
  const obs = connectOBS('secret', s => status.push(s))
  const from = (s, op, d) => s.onmessage({ data: JSON.stringify({ op, d }) })
  return { sockets, status, obs, from, tick: s => t.mock.timers.tick(s * 1000) }
}
const b64 = s => createHash('sha256').update(s).digest('base64')

test('logs in the way OBS asks and sends moves as one string', async t => {
  const { sockets: [s], status, obs, from } = fakeOBS(t)
  obs.send('think'); assert.equal(s.sent.length, 0)
  await from(s, 0, { authentication: { salt: 'salt', challenge: 'chal' } })
  assert.equal(s.sent[0].d.authentication, b64(b64('secretsalt') + 'chal'))
  await from(s, 2, {})
  obs.send('hear', 'ann', 'go left')
  const { requestType, requestData } = s.sent[1].d
  assert.equal(requestType, 'CallVendorRequest')
  assert.equal(requestData.vendorName, 'obs-browser')
  assert.deepEqual(JSON.parse(requestData.requestData.event_data.move), ['hear', 'ann', 'go left'])
  assert.deepEqual(status, ['connecting', 'live'])
})
test('works when OBS has no password', async t => {
  const { sockets: [s], from } = fakeOBS(t)
  await from(s, 0, {}); assert.ok(!('authentication' in s.sent[0].d))
})
test('a wrong password or closed OBS is reported once, not retried', t => {
  const { sockets, status, tick } = fakeOBS(t)
  sockets[0].onclose({ code: 4009 }); tick(60)
  assert.equal(sockets.length, 1); assert.equal(status.at(-1), 'password')
})
test('restarting OBS mid-stream reconnects, closing does not', async t => {
  const { sockets, status, obs, from, tick } = fakeOBS(t)
  await from(sockets[0], 2, {}); sockets[0].onclose({ code: 1006 }); assert.equal(status.at(-1), 'lost')
  tick(5); assert.equal(sockets.length, 2)
  obs.close(); sockets[1].onclose({ code: 1000 }); tick(60); assert.equal(sockets.length, 2)
})
