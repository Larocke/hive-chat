import test from 'node:test'
import assert from 'node:assert/strict'
import { createListener } from './listener.js'

function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const log = [], ends = []
  const listener = createListener({
    onStart: s => log.push(`start ${s}`), onCountdown: s => log.push(`left ${s}`),
    onMessage: () => {}, onEnd: m => ends.push(m.map(x => x.text)),
  })
  const say = (text, mod = false) => listener.hear({ user: 'ann', text, mod })
  return { listener, log, ends, say, tick: s => t.mock.timers.tick(s * 1000) }
}

test('holding listens until 5 seconds after letting go', t => {
  const { listener, log, ends, say, tick } = setup(t)
  say('too early'); listener.press(); say('left'); tick(4); listener.release(); tick(4); say('late answer')
  assert.deepEqual(ends, []); tick(1); say('too late')
  assert.deepEqual(ends, [['left', 'late answer']])
  assert.deepEqual(log, ['start 20', 'left 5'])
})
test('holding forever stops at 20 seconds, and letting go late adds nothing', t => {
  const { listener, log, ends, tick } = setup(t)
  listener.press(); tick(17); listener.release(); tick(2.9)
  assert.equal(ends.length, 0); tick(.1); assert.equal(ends.length, 1)
  assert.deepEqual(log, ['start 20'])
  listener.press(); tick(20); listener.release(); assert.equal(ends.length, 2)
})
test('pressing again continues the same listen without passing 20 seconds', t => {
  const { listener, log, ends, say, tick } = setup(t)
  listener.press(); say('one'); tick(2); listener.release(); tick(3); listener.press(); say('two')
  assert.equal(log.at(-1), 'left 15'); tick(15)
  assert.deepEqual(ends, [['one', 'two']])
})
test('!hive works for mods only, lasts 15 seconds and cannot restart a listen', t => {
  const { log, ends, say, tick } = setup(t)
  say('!hive'); assert.deepEqual(log, [])
  say('!hivemind', true); assert.deepEqual(log, [])
  say('!HIVE what now?', true); tick(10); say('!hive', true); tick(5)
  assert.deepEqual(log, ['start 15']); assert.equal(ends.length, 1)
})
test('commands are never votes', t => {
  const { listener, ends, say, tick } = setup(t)
  listener.press(); say('!drops'); say('!hive', true); say('yes'); tick(20)
  assert.deepEqual(ends, [['yes']])
})
test('cancelling ends quietly and forgets what was heard', t => {
  const { listener, ends, say, tick } = setup(t)
  listener.press(); say('old'); listener.cancel(); tick(30); assert.deepEqual(ends, [])
  listener.press(); tick(20); assert.deepEqual(ends, [[]])
})
