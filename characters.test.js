import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanLook, COLORS, CROWD, drawExtra, EXTRAS, PALETTES, SPECIES } from './characters.js'

test('an unknown or broken look falls back to one that can be drawn', () => {
  const monster = { species: 'Monster', color: 'Coral', extra: 'None' }
  for (const bad of [undefined, null, 'Robot', {}, { species: 'constructor', color: 'toString', extra: 'length' }]) assert.deepEqual(cleanLook(bad), monster)
  assert.deepEqual(cleanLook({ species: 'Robot' }), { species: 'Robot', color: 'Blue', extra: 'None' })
  const mine = { species: 'Beehive', color: 'Pink', extra: 'Bow' }
  assert.deepEqual(cleanLook(mine), mine)
})

test('no character color is green, which a green screen would remove', () => {
  for (const color of [...COLORS, ...Object.values(PALETTES).flat()]) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
    assert.ok(g <= r || g <= b, color)
  }
})

test('every species draws in every state, with real numbers only', () => {
  const g = new Proxy({}, {
    set: () => true,
    get: (_, name) => (...args) => { for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${name}(${args})`) },
  })
  const crowd = Array.from({ length: CROWD }, (_, i) => ({ color: COLORS[i % COLORS.length], born: i }))
  for (const { draw, color } of Object.values(SPECIES)) for (const state of ['idle', 'listening', 'thinking', 'speaking']) for (const viewers of [[], crowd]) for (const move of [0, 1]) {
    const { mouth, head } = draw(g, PALETTES[color], { state, now: 9.5, t: 1, move, viewers, shrink: .5, chew: .5, yell: .5, gulp: .5, breath: 1 })
    assert.ok([...mouth, ...Object.values(head)].every(Number.isFinite))
    for (const extra of EXTRAS) drawExtra(g, extra, head)
  }
})
