import assert from 'node:assert/strict'
import test from 'node:test'
import { cleaned, createEars, loudness } from './ears.js'

test('replies that mean nobody spoke become no words', () => {
  for (const reply of ['NOTHING', 'Nothing.', '(Silence)', '[Music]']) assert.equal(cleaned(reply), '')
  assert.equal(cleaned(' nothing beats\npancakes '), 'nothing beats pancakes')
})

// Stands in for the browser. Returns a way to play sound into the page, in parts of 0.1 seconds.
function fakeBrowser(t, prompt, { audio = true } = {}) {
  const track = { stop() { this.stopped = true } }, tap = { port: {} }, prompts = []
  const stream = { getTracks: () => [track], getAudioTracks: () => audio ? [track] : [] }
  const fakes = {
    AudioContext: class { audioWorklet = { addModule: async () => {} }; createMediaStreamSource() { return { connect() {} } } close() {} },
    AudioWorkletNode: class { constructor() { return tap } }, MediaStream: class {},
    AudioBuffer: class { constructor(o) { this.length = o.length } copyToChannel() {} },
    LanguageModel: { create: async () => ({ destroy() {}, clone: async () => ({ destroy() {}, prompt: async p => { prompts.push(p[0].content[1].value.length / 16000); return prompt() } }) }) },
  }
  Object.assign(globalThis, fakes)
  t.after(() => { for (const name in fakes) delete globalThis[name] })
  Object.defineProperty(globalThis.navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream, getDisplayMedia: async () => stream } })
  return { track, prompts, play: (seconds, level = .1) => { for (let i = 0; i < seconds * 10; i++) tap.port.onmessage({ data: new Float32Array(1600).fill(level) }) } }
}
const signal = new AbortController().signal

test('hears at most the last 25 seconds, and nothing from before a reset', async t => {
  const { play, prompts } = fakeBrowser(t, () => 'hello chat'), ears = createEars()
  assert.equal(await ears.start('mic'), true)
  play(60)
  assert.equal(await ears.words(signal), 'hello chat')
  assert.deepEqual(prompts, [25])
  ears.reset()
  assert.equal(await ears.words(signal), '')
  assert.equal(prompts.length, 1)
})
test('a muted microphone never reaches the AI', async t => {
  const { play, prompts } = fakeBrowser(t, () => 'made up'), ears = createEars()
  await ears.start('mic')
  play(20, .0005)
  assert.equal(await ears.words(signal), '')
  assert.equal(prompts.length, 0)
})
test('an AI that fails or is interrupted gives no words, not an error', async t => {
  let reply = () => { throw new Error('crashed') }
  const { play } = fakeBrowser(t, () => reply()), ears = createEars()
  await ears.start('mic')
  play(5)
  assert.equal(await ears.words(signal), '')
  reply = () => new Promise(() => {})
  assert.equal(await ears.words(AbortSignal.timeout(5)), '')
  reply = () => 'back again'
  assert.equal(await ears.words(signal), 'back again')
})
test('a tab shared without sound is refused, and sharing that ends is noticed', async t => {
  const silent = fakeBrowser(t, () => '', { audio: false })
  const deaf = createEars()
  assert.equal(await deaf.start('tab'), false)
  assert.ok(silent.track.stopped)
  let ended = 0
  const { track } = fakeBrowser(t, () => ''), ears = createEars(() => ended++)
  await ears.start('tab')
  assert.equal(ears.on, true)
  track.onended()
  assert.equal(ears.on, false)
  assert.equal(ended, 1)
})
test('loudness of silence is zero', () => assert.equal(loudness(new Float32Array(100)), 0))

test("hears Twitch's player, and says when its sound ends so it can be picked up again", async t => {
  const { track, play } = fakeBrowser(t, () => 'boss time')
  let ended = 0
  const ears = createEars(() => { ended++ })
  assert.equal(await ears.start(() => ({ getTracks: () => [track], getAudioTracks: () => [track] })), true)
  play(5)
  assert.equal(await ears.words(signal), 'boss time')
  track.onended()
  assert.deepEqual([ears.on, ended], [false, 1])
})
