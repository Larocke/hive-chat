import assert from 'node:assert/strict'
import test from 'node:test'
import { createRaids, welcome } from './raids.js'

const raid = (login, viewers = 50) => ({ login, name: login, viewers })

test('welcomes by size, without unsafe names, and calmly after sad news', () => {
  assert.equal(welcome(raid('nova', 240)), 'NOVA BROUGHT 240 FRIENDS! WELCOME IN!')
  assert.equal(welcome(raid('nova', 1)), 'NOVA BROUGHT 1 FRIEND! HI HI!')
  assert.equal(welcome(raid('nova', 4200)), 'NOVA BROUGHT 4,200 FRIENDS! MAKE ROOM!')
  assert.equal(welcome(raid('nova', 0)), 'NOVA IS RAIDING! WELCOME IN!')
  assert.equal(welcome(raid('call5551234567', 30)), '30 RAIDERS! WELCOME IN!')
  assert.equal(welcome(raid('nova'), true), 'WELCOME, NOVA AND FRIENDS.')
  assert.equal(welcome(raid('call5551234567'), true), 'WELCOME, RAIDERS.')
})
test('welcomes each raid once, in order', () => {
  const raids = createRaids()
  raids.arrived(raid('a'), 0); raids.arrived(raid('b'), 1); raids.arrived(raid('a'), 2)
  assert.equal(raids.next(5).login, 'a')
  assert.equal(raids.next(12).login, 'b')
  assert.equal(raids.next(13), null)
  raids.arrived(raid('a'), 604)
  assert.equal(raids.next(604), null)
  raids.arrived(raid('a'), 605)
  assert.equal(raids.next(605).login, 'a')
})
test('a welcome that is over a minute late is skipped, and does not count as one', () => {
  const raids = createRaids()
  raids.arrived(raid('a'), 0); raids.arrived(raid('b'), 30)
  assert.equal(raids.next(61).login, 'b')
  raids.arrived(raid('a'), 70)
  assert.equal(raids.next(70).login, 'a')
})
test('nothing is welcomed that came while live mode was off, or was waiting when it stopped', () => {
  const raids = createRaids()
  raids.arrived(raid('a'), 0, false); raids.arrived(raid('b'), 0); raids.drop()
  assert.equal(raids.next(1), null)
  assert.equal(raids.news(1), 'b just raided with 50 viewers')
})
test('settles for 30 seconds after the last welcome', () => {
  const raids = createRaids()
  assert.equal(raids.settling(0), null)
  raids.arrived(raid('a'), 0); raids.arrived(raid('b'), 2); raids.next(10); raids.next(17)
  assert.equal(raids.settling(39), 0)
  assert.equal(raids.settling(40), 2)
  assert.equal(raids.settling(47), null)
})
test('the AI is told for 5 minutes, without an unsafe name', () => {
  const raids = createRaids()
  assert.equal(raids.news(0), '')
  raids.arrived(raid('call5551234567', 1), 0)
  assert.equal(raids.news(299), 'Another channel just raided with 1 viewer')
  assert.equal(raids.news(300), '')
})
