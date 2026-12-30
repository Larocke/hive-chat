import assert from 'node:assert/strict'
import test from 'node:test'

// Stands in for Chrome and OBS. Each test loads its own copy of the background script.
let copies = 0
async function setUp(t, saved = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const sockets = [], session = {}, on = {}, event = name => ({ addListener: f => { on[name] = f } })
  const chrome = {
    runtime: { onConnect: event('connect'), onMessage: event('message'), getPlatformInfo() { chrome.kept = (chrome.kept ?? 0) + 1 } },
    storage: { local: { get: async () => ({ species: 'Robot', showInOBS: true, obsPassword: 'secret', ...saved }) }, session: { set: s => Object.assign(session, s) }, onChanged: event('changed') },
  }
  const real = globalThis.WebSocket
  Object.assign(globalThis, { chrome, WebSocket: class { sent = []; constructor() { sockets.push(this) } send(s) { this.sent.push(JSON.parse(s)) } close() { this.closed = true } } })
  t.after(() => { delete globalThis.chrome; globalThis.WebSocket = real })
  await import(`./background.js?${copies++}`)
  const settle = async () => { for (let i = 0; i < 5; i++) await null }
  return {
    chrome, sockets, session, saved, settle,
    status: () => session.obsStatus,
    ask: async what => { on.message(what); await settle() },
    change: async (key, value) => { saved[key] = value; on.changed({ [key]: {} }); await settle() },
    live: async (s = sockets.at(-1)) => { await s.onmessage({ data: '{"op":2,"d":{}}' }); await settle() },
    moves: (s = sockets.at(-1)) => s.sent.filter(m => m.op === 6).map(m => JSON.parse(m.d.requestData.requestData.event_data.move)),
    tick: async s => { t.mock.timers.tick(s * 1000); await settle() },
    async tab() {
      const heard = {}, port = { onMessage: { addListener: f => { heard.message = f } }, onDisconnect: { addListener: f => { heard.end = f } } }
      on.connect(port); await settle()
      return { move: (...m) => heard.message(m), close: () => heard.end() }
    },
  }
}

test('passes a tab\'s moves to OBS, dressed in the chosen character', async t => {
  const s = await setUp(t), tab = await s.tab()
  await s.live()
  tab.move('speak', 'HELLO')
  assert.deepEqual(s.moves(), [['dress', { species: 'Robot' }], ['speak', 'HELLO']])
  assert.equal(s.status(), 'live')
})
test('never contacts OBS while it is switched off', async t => {
  const s = await setUp(t, { showInOBS: false })
  await s.tab(); await s.ask('check'); await s.tick(60)
  assert.deepEqual([s.sockets.length, s.status()], [0, ''])
})
test('waits for an OBS that is opened later, but only while a tab listens', async t => {
  const s = await setUp(t), tab = await s.tab()
  s.sockets[0].onclose({ code: 1006 })
  await s.tick(10)
  assert.equal(s.sockets.length, 2)
  s.sockets[1].onclose({ code: 1006 })
  tab.close()
  await s.tick(60)
  assert.equal(s.sockets.length, 2)
})
test('a wrong password is not tried again until it changes', async t => {
  const s = await setUp(t)
  await s.tab()
  s.sockets[0].onclose({ code: 4009 })
  await s.tick(60)
  assert.deepEqual([s.sockets.length, s.status()], [1, 'password'])
  await s.ask('connect')
  assert.equal(s.sockets.length, 2)
})
test('the character goes to sleep in OBS when the listening tab stops or closes', async t => {
  const s = await setUp(t), tab = await s.tab()
  await s.live(); tab.close()
  assert.deepEqual(s.moves().at(-1), ['idle'])
})
test('a tab that lost its turn can no longer move the character', async t => {
  const s = await setUp(t), old = await s.tab()
  await s.live()
  const next = await s.tab()
  next.move('speak', 'NEW TAB')
  old.move('speak', 'OLD TAB'); old.close()
  assert.deepEqual(s.moves().at(-1), ['speak', 'NEW TAB'])
  assert.equal(s.sockets.length, 1)
})
test('switching it off lets go of OBS, and opening the settings leaves a good connection alone', async t => {
  const s = await setUp(t)
  await s.tab(); await s.live()
  await s.ask('check')
  assert.equal(s.sockets.length, 1)
  await s.change('showInOBS', false)
  assert.deepEqual([s.sockets[0].closed, s.status()], [true, ''])
})
test('Chrome is kept from ending the connection during quiet stretches', async t => {
  const s = await setUp(t), tab = await s.tab()
  await s.tick(20); await s.tick(20)
  assert.equal(s.chrome.kept, 2)
  tab.close(); await s.tick(60)
  assert.equal(s.chrome.kept, 2)
})
test('the look is sent again with every thought, in case OBS refreshed its view', async t => {
  const s = await setUp(t), tab = await s.tab()
  await s.live(); tab.move('think'); await s.settle()
  assert.equal(s.moves().filter(m => m[0] === 'dress').length, 2)
})
test('opening the settings tries OBS without a tab listening, and a new password always tries again', async t => {
  const s = await setUp(t)
  await s.ask('check')
  assert.equal(s.sockets.length, 1)
  await s.live(); await s.ask('connect')
  assert.deepEqual([s.sockets.length, s.sockets[0].closed], [2, true])
})
test('two requests at once make one connection', async t => {
  const s = await setUp(t)
  await Promise.all([s.ask('connect'), s.ask('connect')])
  assert.equal(s.sockets.length, 1)
})
