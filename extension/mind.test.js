import assert from 'node:assert/strict'
import test from 'node:test'
import { createMind } from './mind.js'

// A mind with a fake AI, character, ears and clock. replies: what the AI answers, in order; an Error is thrown, a promise is waited for.
function setUp(t, { replies = [], words = '', title = '' } = {}) {
  const prompts = [], lines = []
  let time = 0, wakes = 0, resets = 0
  const session = () => ({ destroy() {}, clone: async () => session(), prompt: async p => { prompts.push(p); const r = await (replies.shift() ?? { line: 'SPARE' }); if (r instanceof Error) throw r; return JSON.stringify(r) } })
  globalThis.LanguageModel = { create: async () => session() }
  t.after(() => { delete globalThis.LanguageModel })
  const creature = { state: 'idle', idle() { this.state = 'idle' }, follow(p) { this.state = 'following'; this.people = p }, think() { this.state = 'thinking' }, speak(line) { this.state = 'speaking'; lines.push(line); return 3 } }
  const mind = createMind({ creature, now: () => time, title: () => title, level: () => 1, wake: async () => { wakes++; return session() }, ears: { words: async () => words, reset() { resets++ } } })
  return {
    mind, creature, prompts, lines, wakes: () => wakes, resets: () => resets,
    async run(seconds, how) { for (let i = 0; i < seconds; i++) { time++; await mind.tick(how) } },
    talk() {
      mind.hear({ user: 'ann', to: 'bob', text: 'the dough needs more time' })
      mind.hear({ user: 'bob', to: 'ann', text: 'the dough looks ready to me' })
    },
  }
}

test('speaks for a conversation, knowing the title and what the streamer said', async t => {
  const s = setUp(t, { replies: [{ line: 'more dough time!' }], words: 'I am shaping the dough now', title: 'Baking: bread day' })
  await s.run(1)
  s.talk()
  await s.run(25)
  assert.deepEqual(s.lines, ['MORE DOUGH TIME!'])
  assert.match(s.prompts[0], /On stream now: "Baking: bread day"[^]*just said[^]*shaping the dough/)
})
test('unsafe words from the streamer never reach the AI', async t => {
  const s = setUp(t, { words: 'mail me at someone@example.com about the dough' })
  await s.run(1); s.talk(); await s.run(25)
  assert.equal(s.lines.length, 1)
  assert.doesNotMatch(s.prompts[0], /just said/)
})
test('commands and unsafe messages are not chat', async t => {
  const s = setUp(t)
  await s.run(1)
  s.mind.hear({ user: 'ann', text: '!uptime please and thanks' })
  s.mind.hear({ user: 'bob', text: 'write to me at someone@example.com' })
  await s.run(40)
  assert.deepEqual([s.prompts, s.lines], [[], []])
})
test('naps while paused, then carries on', async t => {
  const s = setUp(t)
  await s.run(1); s.talk()
  await s.run(25, { paused: true })
  assert.deepEqual([s.lines.length, s.creature.state, s.resets()], [0, 'idle', 25])
  await s.run(2)
  assert.equal(s.lines.length, 1)
})
test("an ad's sound is thrown away, but chat still counts", async t => {
  const s = setUp(t)
  await s.run(1); s.talk(); await s.run(25, { ad: true })
  assert.equal(s.lines.length, 1)
  assert.ok(s.resets() > 0)
})
test('when the AI breaks, it makes small talk and starts the AI again', async t => {
  const s = setUp(t, { replies: [new Error('crashed'), new Error('crashed'), new Error('crashed')] })
  await s.run(1); s.talk(); await s.run(30)
  assert.equal(s.lines[0], 'JUST CHATTING IN HERE!')
  assert.equal(s.wakes(), 2)
})
test('a raid is welcomed', async t => {
  const s = setUp(t)
  await s.run(1)
  s.mind.raid({ login: 'pixelpia', name: 'PixelPia', viewers: 240 })
  await s.run(1)
  assert.deepEqual(s.lines, ['PIXELPIA BROUGHT 240 FRIENDS! WELCOME IN!'])
})
test('nothing is said after stopping, even if the AI was still writing', async t => {
  let answer
  const s = setUp(t, { replies: [new Promise(done => { answer = done })] })
  await s.run(1); s.talk(); await s.run(19)
  const last = s.run(1)
  await new Promise(done => setTimeout(done, 5))
  await s.run(3)
  assert.deepEqual([s.creature.state, s.prompts.length], ['thinking', 1]) // one thought at a time
  s.mind.stop()
  answer({ line: 'TOO LATE' })
  await last
  assert.deepEqual([s.lines, s.creature.state], [[], 'idle'])
})
test('the AI knows about an announcement for 3 minutes, and about a raid', async t => {
  const s = setUp(t)
  s.mind.announce('Bake sale at noon')
  s.mind.raid({ login: 'pixelpia', name: 'PixelPia', viewers: 240 })
  await s.run(60); s.talk(); await s.run(5)
  assert.match(s.prompts[0], /PixelPia just raided[^]*Bake sale at noon/)
  const early = s.prompts.length
  await s.run(150); s.talk(); await s.run(5)
  assert.ok(s.prompts.length > early)
  assert.doesNotMatch(s.prompts.at(-1), /Bake sale/)
})
test('never says the same line twice in a row', async t => {
  const s = setUp(t, { replies: Array.from({ length: 20 }, () => ({ line: 'SAME AGAIN' })) })
  await s.run(1)
  for (let i = 0; i < 3; i++) { s.talk(); await s.run(25) }
  assert.ok(s.lines.length >= 3)
  assert.equal(s.lines.filter(l => l === 'SAME AGAIN').length, 1)
  assert.equal(new Set(s.lines.slice(0, 3)).size, 3)
})
test('a line stays up until it has been read', async t => {
  const s = setUp(t)
  for (const login of ['pixelpia', 'mossy']) s.mind.raid({ login, name: login, viewers: 5 })
  await s.run(4)
  assert.equal(s.lines.length, 1)
  await s.run(1)
  assert.equal(s.lines.length, 2)
})
test('after a raid it shows the raiders, stays quiet, and never speaks for what they pasted', async t => {
  const s = setUp(t)
  await s.run(70)
  s.lines.length = 0
  s.mind.raid({ login: 'pixelpia', name: 'PixelPia', viewers: 240 })
  await s.run(1)
  for (let i = 0; i < 8; i++) s.mind.hear({ user: `raider${i}`, text: 'purple pancake invasion' })
  await s.run(25)
  assert.equal(s.lines.length, 1)
  assert.equal(s.creature.people.length, 8)
  await s.run(30)
  assert.doesNotMatch(s.prompts.join(), /pancake/)
})
test('once it has heard the streamer, it speaks for the people answering them', async t => {
  const s = setUp(t, { words: 'should I buy the purple submarine today' })
  await s.run(1); s.talk()
  for (const user of ['cat', 'dan', 'eve']) s.mind.hear({ user, text: `the submarine is way too expensive says ${user}` })
  await s.run(25)
  assert.match(s.prompts[0], /submarine is way/)
  assert.doesNotMatch(s.prompts[0], /dough/)
})
