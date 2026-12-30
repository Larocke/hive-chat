// Hears the streamer, through a microphone, a shared browser tab or Twitch's own player, and has Chrome's AI write down the last few seconds.
// Only sound since the last reset is kept, SECONDS at most, and it never leaves the computer.
import { within } from './hive.js'

const RATE = 16000, SECONDS = 25, SHORTEST = 2
const QUIET = .002 // loudness of a muted microphone
const PATIENCE = 6000

const IO = {
  expectedInputs: [{ type: 'audio' }, { type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
}
// Without the last rule, the AI invents whole speeches out of game noise.
const RULES = 'You write down exactly what the streamer says in the audio. Ignore game sounds, music and game characters. Output only the words. If nobody is speaking, output only: NOTHING'

// Runs beside the page's code, so it keeps up when the page is busy or hidden. Mixes stereo down and sends 0.1 seconds at a time.
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  part = new Float32Array(${RATE / 10}); at = 0
  process([input]) {
    if (input[0]) for (let i = 0; i < input[0].length; i++) {
      this.part[this.at++] = input.reduce((sum, c) => sum + c[i], 0) / input.length
      if (this.at === this.part.length) { this.port.postMessage(this.part); this.at = 0 }
    }
    return true
  }
})`

const SOURCES = {
  tab: () => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }), // Chrome only shares a tab's sound along with its picture
  mic: () => navigator.mediaDevices.getUserMedia({ audio: true }),
}

export const loudness = samples => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
// The AI's reply as plain words, or '' if it heard nobody. It sometimes writes "(Silence)" instead of NOTHING.
export const cleaned = reply => /^\W*(nothing|silence|music|no speech)\W*$/i.test(reply) ? '' : reply.replace(/\s+/g, ' ').trim()

export const canHear = async () => 'LanguageModel' in globalThis && await LanguageModel.availability(IO).catch(() => 'unavailable') !== 'unavailable'

// onEnd is called when the sharing stops by itself, such as when the tab is closed.
export function createEars(onEnd) {
  let stream = null, context = null, ai = null, parts = [], tries = 0
  const wake = () => LanguageModel.create({ ...IO, initialPrompts: [{ role: 'system', content: RULES }] })

  function stop() {
    tries++
    stream?.getTracks().forEach(t => t.stop())
    context?.close()
    ai?.destroy()
    stream = context = ai = null
    parts = []
  }
  return {
    get on() { return !!context },
    stop,
    reset() { parts = [] },
    // Must be called from a click. from: 'tab', 'mic' or a function that gives a stream with sound. Resolves to whether it's now hearing something.
    async start(from) {
      stop()
      const mine = tries, asked = await (SOURCES[from] ?? from)()
      if (mine !== tries) { asked.getTracks().forEach(t => t.stop()); return false } // stopped, or another one picked, meanwhile
      stream = asked
      const [track] = stream.getAudioTracks()
      if (!track) { stop(); return false }
      const next = new AudioContext({ sampleRate: RATE })
      try {
        await next.audioWorklet.addModule(URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })))
        if (mine !== tries) { next.close(); return false }
        const tap = new AudioWorkletNode(next, 'tap')
        tap.port.onmessage = ({ data }) => { parts.push(data); if (parts.length > SECONDS * 10) parts.shift() }
        next.createMediaStreamSource(new MediaStream([track])).connect(tap)
      } catch (e) { next.close(); stop(); throw e }
      context = next
      track.onended = () => { if (mine === tries) { stop(); onEnd() } }
      return true
    },
    // What the streamer just said, or ''. Never fails: live mode can always speak without it.
    async words(signal) {
      if (parts.length < SHORTEST * 10) return ''
      const samples = new Float32Array(parts.length * RATE / 10), mine = tries
      parts.forEach((part, i) => samples.set(part, i * RATE / 10))
      if (loudness(samples) < QUIET) return ''
      const audio = new AudioBuffer({ length: samples.length, sampleRate: RATE }), limit = AbortSignal.any([signal, AbortSignal.timeout(PATIENCE)])
      audio.copyToChannel(samples, 0)
      try {
        return await within(limit, (async () => {
          if (!ai) { const woken = await wake(); if (mine !== tries) { woken.destroy(); return '' } ai = woken }
          const session = await ai.clone({ signal: limit })
          try {
            return cleaned(await session.prompt([{ role: 'user', content: [{ type: 'text', value: 'Write down the speech:' }, { type: 'audio', value: audio }] }], { signal: limit }))
          } finally { session.destroy() }
        })())
      } catch { return '' }
    },
  }
}
