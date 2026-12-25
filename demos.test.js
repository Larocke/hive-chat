import test from 'node:test'
import assert from 'node:assert/strict'
import { DEMOS } from './demos.js'
import { isSafe } from './filter.js'
import { suspects } from './hive.js'

test('every prewritten demo line would pass the same checks as a real one', () => {
  for (const { line, messages } of DEMOS) {
    assert.ok(isSafe(line), line)
    assert.deepEqual(suspects(line, messages), [], line)
  }
})
