import test from 'node:test'
import assert from 'node:assert/strict'
import { createListener } from './listener.js'

function setup(t, { length = 20, extra = 0 } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const log = [], ends = []
  const listener = createListener({
    onStart: s => log.push(`start ${s}`), onCountdown: s => log.push(`left ${s}`),
    length: () => length, extra: () => extra, onMessage: () => {}, onEnd: m => ends.push(m.map(x => x.text)),
  })
  const say = (text, mod = false) => listener.hear({ user: 'ann', text, mod })
  return { listener, log, ends, say, tick: s => t.mock.timers.tick(s * 1000) }
}

test('letting go stops at once when there is no extra time', t => {
  const { listener, log, ends, say, tick } = setup(t)
  say('too early'); listener.press(); assert.equal(listener.mode, 'hold'); say('left'); tick(4); listener.release()
  assert.deepEqual(ends, [['left']]); assert.equal(listener.mode, null)
  say('too late'); tick(60); assert.equal(ends.length, 1)
  assert.deepEqual(log, ['start 60'])
})
test('extra time keeps listening after letting go', t => {
  const { listener, log, ends, say, tick } = setup(t, { extra: 5 })
  listener.press(); say('left'); tick(4); listener.release(); tick(4); say('late answer')
  assert.deepEqual(ends, []); tick(1); say('too late')
  assert.deepEqual(ends, [['left', 'late answer']])
  assert.deepEqual(log, ['start 60', 'left 5'])
})
test('holding forever stops at 60 seconds, and extra time cannot pass that', t => {
  const { listener, log, ends, tick } = setup(t, { extra: 5 })
  listener.press(); tick(57); listener.release(); tick(2.9)
  assert.equal(ends.length, 0); tick(.1); assert.equal(ends.length, 1)
  assert.deepEqual(log, ['start 60'])
  listener.press(); tick(60); listener.release(); assert.equal(ends.length, 2)
})
test('pressing again in the extra time continues the same listen without passing 60 seconds', t => {
  const { listener, log, ends, say, tick } = setup(t, { extra: 5 })
  listener.press(); say('one'); tick(2); listener.release(); tick(3); listener.press(); say('two')
  assert.equal(log.at(-1), 'left 55'); tick(55)
  assert.deepEqual(ends, [['one', 'two']])
})
test('the toggle listens for the chosen length, with no extra time', t => {
  const { listener, log, ends, say, tick } = setup(t, { length: 45, extra: 5 })
  listener.toggle(); assert.equal(listener.mode, 'timed'); say('yes'); tick(44.9); assert.deepEqual(ends, [])
  tick(.1); assert.deepEqual(ends, [['yes']]); assert.deepEqual(log, ['start 45'])
})
test('the toggle stops any listen at once', t => {
  const { listener, ends, say, tick } = setup(t, { extra: 5 })
  listener.toggle(); say('a'); tick(1); listener.toggle(); assert.deepEqual(ends, [['a']])
  listener.press(); say('b'); listener.release(); listener.toggle(); assert.deepEqual(ends, [['a'], ['b']])
  say('!hive', true); say('c'); listener.toggle(); assert.deepEqual(ends, [['a'], ['b'], ['c']])
  tick(60); assert.equal(ends.length, 3)
})
test('letting go without holding does not end a timed listen', t => {
  const { listener, ends, tick } = setup(t)
  listener.toggle(); tick(1); listener.release(); assert.equal(ends.length, 0); tick(19); assert.equal(ends.length, 1)
})
test('!hive works for mods only, lasts the chosen length and cannot restart a listen', t => {
  const { log, ends, say, tick } = setup(t, { length: 30 })
  say('!hive'); assert.deepEqual(log, [])
  say('!hivemind', true); assert.deepEqual(log, [])
  say('!HIVE what now?', true); tick(20); say('!hive', true); tick(10)
  assert.deepEqual(log, ['start 30']); assert.equal(ends.length, 1)
})
test('commands are never votes', t => {
  const { listener, ends, say } = setup(t)
  listener.press(); say('!drops'); say('!hive', true); say('yes'); listener.release()
  assert.deepEqual(ends, [['yes']])
})
test('cancelling ends quietly and forgets what was heard', t => {
  const { listener, ends, say, tick } = setup(t)
  listener.press(); say('old'); listener.cancel(); listener.release(); tick(70); assert.deepEqual(ends, [])
  listener.press(); tick(60); assert.deepEqual(ends, [[]])
})
