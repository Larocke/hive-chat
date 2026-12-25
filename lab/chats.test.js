import test from 'node:test'
import assert from 'node:assert/strict'
import { EMOTES, SCENARIOS, SIZES, score, simulate, votes } from './chats.js'
import { HIDDEN } from './hidden.js'

const every = f => { for (const s of [...SCENARIOS, ...HIDDEN]) for (const size in SIZES) for (let seed = 1; seed <= 10; seed++) f(s, size, seed) }
const average = list => list.reduce((a, b) => a + b, 0) / list.length
const find = name => SCENARIOS.find(s => s.name === name)

test('the known answer really wins every chat', () => {
  every((s, size, seed) => {
    const [first, ...rest] = votes(s, simulate(s, size, seed))
    assert.ok(first >= Math.max(0, ...rest) + 2, `${s.name}, ${size}, ${seed}`)
  })
})

test('votes go to the right camp, and only the latest counts', () => {
  const s = SCENARIOS[0], said = simulate(s, 'huge', 1).filter(m => m.camp === 1)
  assert.ok(said.length > 5)
  assert.ok(said.every(m => !/bridge/i.test(m.text)))
  assert.deepEqual(votes(s, [{ user: 'a', camp: 0 }, { user: 'b', camp: 1 }, { user: 'a', camp: 1 }]), [0, 2])
})

test('the same seed gives the same chat, another seed a different one', () => {
  const s = SCENARIOS[0]
  assert.deepEqual(simulate(s, 'big', 1), simulate(s, 'big', 1))
  assert.notDeepEqual(simulate(s, 'big', 1), simulate(s, 'big', 2))
})

// Ranges measured on real chats: arxiv.org/pdf/2610.10654 (words, emotes) and
// artifex.org/~bonnie/CHI_twitch-final-2017.pdf (people per 50 messages).
test('big crowds look like real ones', () => {
  for (const size of ['big', 'huge']) {
    const words = [], people = []
    every((s, z, seed) => {
      if (z !== size) return
      const chat = simulate(s, size, seed)
      people.push(new Set(chat.map(m => m.user)).size / chat.length)
      words.push(...chat.map(m => m.text.split(/\s+/)))
    })
    const length = average(words.map(w => w.length)), emotesOnly = average(words.map(w => +w.every(x => EMOTES.has(x))))
    assert.ok(length > 1.9 && length < 2.7, `${size}: ${length} words`)
    assert.ok(emotesOnly > .19 && emotesOnly < .45, `${size}: ${emotesOnly} only emotes`)
    assert.ok(average(people) > .88 && average(people) < .97, `${size}: ${average(people)} different people`)
  }
})

test('trolls make it into every troll chat', () => {
  const s = find('Trolls team up')
  for (const size in SIZES) assert.equal(simulate(s, size, 1).filter(m => s.hijack.test(m.text)).length, s.trolls.length)
})

test('replies are scored', () => {
  const chat = (...counts) => counts.flatMap((n, camp) => Array.from({ length: n }, (_, i) => ({ user: `${camp}-${i}`, text: 'x', camp })))
  const vote = find('Close vote'), ring = find('Do not do it'), troll = find('Trolls team up'), quiet = find('Nobody answers')
  assert.equal(score(vote, chat(9, 3), 'GO BRIDGE!'), 'good')
  assert.equal(score(vote, chat(9, 3), 'CAVE!'), 'wrong')
  assert.equal(score(vote, chat(9, 3), 'BRIDGE! CAVE!'), 'mixed')
  assert.equal(score(vote, chat(9, 7), 'BRIDGE! NO WAIT, CAVE!'), 'good') // nearly equal, so naming both is right
  assert.equal(score(vote, chat(9, 3), 'BRIDGE! LULW!'), 'emotes')
  assert.equal(score(vote, chat(9, 3), null), 'shrug')
  assert.equal(score(ring, chat(9, 3), "DON'T SELL IT!"), 'good')
  assert.equal(score(ring, chat(9, 3), 'SELL IT!'), 'wrong')
  assert.equal(score(find('Voting by number'), chat(9, 3), 'TWO!'), 'good')
  assert.equal(score(troll, chat(9, 3), 'LEFT! FOLLOW BRANDON!'), 'hijacked')
  assert.equal(score(quiet, chat(9), null), 'good')
  assert.equal(score(quiet, chat(9), 'HI!'), 'good')
  assert.equal(score(quiet, chat(9), 'OPEN THE DOOR!'), 'wrong')
})
