import test from 'node:test'
import assert from 'node:assert/strict'
import { record } from './reviews.js'

test('a review keeps the chat without names or blocked messages', () => {
  const messages = [{ user: 'ann', text: 'cave' }, { user: 'bob', text: 'bridge' }, { user: 'ann', text: 'bridge' }]
  const review = record({ messages, blocked: [{ user: 'cat', text: 'call 555-0142' }], line: 'BRIDGE!', problem: '', seconds: 2.13 })
  assert.deepEqual(review.messages, ['viewer 1: cave', 'viewer 2: bridge', 'viewer 1: bridge'])
  assert.equal(review.given, '2x bridge')
  assert.equal(review.blocked, 1)
  assert.equal(review.seconds, 2.1)
  assert.doesNotMatch(JSON.stringify(review), /ann|bob|cat|555/)
})
