import test from 'node:test'
import assert from 'node:assert/strict'
import { isSafe } from './filter.js'

const rot13 = s => s.replace(/[a-z]/gi, c => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))

test('ordinary chat passes', () => {
  for (const ok of ['go left', '100%', 'KEKW', '1000 iq play', 'wait... what', 'Niger and Nigeria', 'spice', 'faget about it', 'raccoon', 'cocoon', 'hold e for 3 sec', '10:30', 'W', 'that was a skill issue', '😂😂', 'its 5v5 at 7', 'F F F', 'u r so good', 'gg.', 'kill the boss'])
    assert.ok(isSafe(ok), ok)
})
test('links and contact details are blocked', () => {
  for (const bad of ['free stuff https://x.y/z', 'go to scam.com', 'discord.gg/abc', 'WWW.SCAM.COM', 'me@mail.example', 'call 555-0142', '+1 (555) 010 0142'])
    assert.ok(!isSafe(bad), bad)
})
test('slurs are blocked, including stretched, spaced and disguised ones', () => {
  for (const hidden of ['avttre', 'NVTTRE'.replace('NV', 'AV'), 'lbh avttttnnn', 'a v t t r e', 'a.v.t.t.r.e', 'snttbgf', 'snt', 'ergneqf', 'xlf', 'xvyy lbhefrys'])
    assert.ok(!isSafe(rot13(hidden)), hidden)
  assert.ok(!isSafe(rot13('avttre').replace('i', '1').replace('e', '3')))
  assert.ok(!isSafe(rot13('snt').replace('a', '@')))
})
