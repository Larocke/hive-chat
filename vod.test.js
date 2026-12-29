import test from 'node:test'
import assert from 'node:assert/strict'
import { clock, findMoments, readChat, toSeconds } from './vod.js'

const comment = (time, name, body, badges = []) => ({ content_offset_seconds: time, commenter: { name }, message: { body, user_badges: badges } })
const crowd = (time, prefix, texts) => texts.map((text, i) => ({ time: time + i / 10, user: `${prefix}${i}`, text }))

test('a chat file is cleaned like live chat and put in order', () => {
  const comments = [
    comment(9.5, 'ann', '@bob go left'), comment(2, 'mod_guy', 'hi', [{ _id: 'moderator', version: '1' }]), comment(3, 'nightbot', 'follow!'),
    comment(4, 'cat', '!hive'), { ...comment(5, '', 'deleted account'), commenter: null }, { ...comment(6, 'dan', 'yo'), message: { body: 'yo', user_badges: null } },
  ]
  assert.deepEqual(readChat({ comments }), [
    { time: 2, user: 'mod_guy', text: 'hi', mod: true, to: '', quote: null }, { time: 6, user: 'dan', text: 'yo', mod: false, to: '', quote: null }, { time: 9.5, user: 'ann', text: 'go left', mod: false, to: 'bob', quote: null },
  ])
})
test('other files are refused', () => {
  assert.throws(() => readChat({}))
  assert.throws(() => readChat(null))
})
test('different wordings of one idea make a moment, labelled with the likeliest wording', () => {
  const [moment] = findMoments(crowd(100, 'v', ['GO LEFT!!', 'go left', 'left', 'the left door', 'KEKW', 'right']), 20)
  assert.equal(moment.label, 'go left')
  assert.equal(moment.backers, 4)
  assert.equal(moment.people, 6)
  assert.ok(moment.from <= 100 && moment.to >= 100.6)
})
test('one spammer, emotes and single letters are not agreement', () => {
  const spam = Array.from({ length: 30 }, (_, i) => ({ time: i / 10, user: 'spammer', text: 'buy' }))
  const [moment] = findMoments([...spam, ...crowd(0, 'v', ['KEKW', 'KEKW', 'KEKW', 'W', 'W', 'W', 'cave', 'cave'])], 20)
  assert.equal(moment.label, 'cave')
  assert.equal(moment.backers, 2)
})
test('blocked messages are left out', () => {
  assert.deepEqual(findMoments(crowd(0, 'v', Array(9).fill('call 555-010-0142')), 20), [])
})
test('a big crowd outranks a small one with a slightly higher share', () => {
  const big = crowd(100, 'b', [...Array(26).fill('left'), ...Array.from({ length: 38 }, (_, i) => `${1000 + i}`)])
  const small = [40, 70].flatMap(time => crowd(time, 's', [...Array(5).fill('here'), ...Array.from({ length: 5 }, (_, i) => `${2000 + i}`)]))
  const quiet = Array.from({ length: 90 }, (_, i) => crowd(200 + i * 10, `q${i}_`, Array.from({ length: 5 }, (_, j) => `${3000 + i * 5 + j}`))).flat()
  assert.deepEqual(findMoments([...small, ...big, ...quiet], 20).map(m => m.label), ['left', 'here', 'here'])
})
test('something said all day ranks below a sudden answer', () => {
  const always = Array.from({ length: 60 }, (_, i) => crowd(i * 10, `a${i}_`, ['hello', 'hello', 'hello', 'hello', 'nice hat', 'brb', 'good song'])).flat()
  const [moment] = findMoments([...always, ...crowd(301, 'v', Array(9).fill('left'))].sort((a, b) => a.time - b.time), 20)
  assert.equal(moment.label, 'left')
})
test('moments never overlap, and there are at most ten', () => {
  const chat = Array.from({ length: 40 }, (_, i) => crowd(i * 10, `g${i}_`, Array(6).fill('yes'))).flat()
  const moments = findMoments(chat, 20).sort((a, b) => a.from - b.from)
  assert.equal(moments.length, 10)
  moments.slice(1).forEach((m, i) => assert.ok(m.from >= moments[i].to))
})
test('no messages means no moments', () => {
  assert.deepEqual(findMoments([], 20), [])
})
test('times read and write the same way', () => {
  assert.equal(clock(3860.7), '1:04:20')
  assert.equal(toSeconds(' 1:04:20 '), 3860)
  assert.equal(toSeconds('4:20'), 260)
  for (const bad of ['', 'abc', '1:2:3:4', '-5']) assert.ok(Number.isNaN(toSeconds(bad)))
})
