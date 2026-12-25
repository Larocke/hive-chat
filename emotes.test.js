import test from 'node:test'
import assert from 'node:assert/strict'
import { readEmotes } from './emotes.js'

const reads = (text, words, ...feelings) => assert.deepEqual(readEmotes(text), { words, feelings })

test('emotes become feelings and leave the words alone', () => {
  reads('KEKW KEKW KEKW', '', 'laughing')
  reads('he fell LUL', 'he fell', 'laughing')
  reads('so good Kappa', 'so good', 'joking')
  reads('go left', 'go left')
})
test('stretched, bracketed and joined-up emotes are still spotted', () => {
  reads('Kappaaaa', '', 'joking')
  reads('ONE MORE (LUL) AND IM OUT', 'ONE MORE AND IM OUT', 'laughing')
  reads('😂😂💀', '', 'laughing')
  reads('rip D:', 'rip', 'scared')
})
test('unknown emotes are dropped by their odd capitals, normal words are not', () => {
  reads('xqcL sodaWiggle hi', 'hi')
  reads('Go LEFT now', 'Go LEFT now')
  reads('🦆 duck', '🦆 duck')
})
