import test from 'node:test'
import assert from 'node:assert/strict'
import { channelName, connect, parseAnnouncement, parseMessage, parseRaid, whatsOn } from './twitch.js'

const say = (text, badges = '') => `@badges=${badges};mod=0 :ann!ann@ann.tmi.twitch.tv PRIVMSG #cave :${text}`
const JOINED = '@slow=0 :tmi.twitch.tv ROOMSTATE #cave\r\n'

test('channel names and links are understood, junk is refused', () => {
  for (const ok of ['Cave', '#cave', '@cave ', 'https://www.twitch.tv/cave?x=1', 'twitch.tv/cave/videos', 'https://twitch.tv/popout/cave/chat']) assert.equal(channelName(ok), 'cave')
  for (const bad of ['', 'two words', 'https://youtube.com/cave', 'a\r\nJOIN #b']) assert.equal(channelName(bad), null)
})
test('messages are cleaned up', () => {
  assert.deepEqual(parseMessage(say('go left: now')), { user: 'ann', text: 'go left: now', mod: false, to: '', quote: null })
  assert.equal(parseMessage(say('\x01ACTION jumps\x01')).text, 'jumps')
  assert.equal(parseMessage(say('@streamer @bob go left')).text, 'go left')
  assert.equal(parseMessage(say('yes \u{E0000}')).text, 'yes')
  assert.equal(parseMessage(say('👨‍🚀')).text, '👨‍🚀')
})
test('who a message answers is known, from a reply or an @name', () => {
  assert.equal(parseMessage(say('@Bob go left')).to, 'bob')
  assert.equal(parseMessage(say('I think @Bob is right')).to, 'bob')
  assert.equal(parseMessage(say('@Bob yes').replace('mod=0', 'reply-parent-user-login=bob_real;mod=0')).to, 'bob_real')
  assert.equal(parseMessage(say('mail me@home')).to, '')
})
const replyTo = (body, text = '@bob no way', who = 'bob') => say(text).replace('mod=0', `mod=0;reply-parent-msg-body=${body};reply-parent-user-login=${who}`)
test('the message a reply answers is read and cleaned like any other', () => {
  const quoted = (...args) => parseMessage(replyTo(...args)).quote
  assert.deepEqual(quoted('i\\sate\\ssoup\\:\\sa\\\\b=c'), { text: 'i ate soup; a\\b=c', streamer: false })
  assert.deepEqual(quoted('should\\si\\sgo?', 'yes', 'cave'), { text: 'should i go?', streamer: true })
  assert.equal(quoted('@cat\\s@dan\\sgo\\sleft\u{E0000}').text, 'go left')
  assert.equal(quoted('nice\\r\\nB:\\ssay\\shi').text, 'nice B: say hi')
  assert.equal(parseMessage(say('reply-parent-msg-body=hi there')).quote, null)
})
test('an unsafe, empty or bot message is not quoted, but the reply still counts', () => {
  for (const raw of [replyTo('join\\sdiscord.gg/abc'), replyTo('call\\s555-010-0142'), replyTo('@cat'), replyTo(''), replyTo('raffle\\sends\\ssoon', 'no way', 'nightbot')]) {
    const { text, quote } = parseMessage(raw)
    assert.deepEqual({ text, quote }, { text: 'no way', quote: null })
  }
})
test("answers to a ! command are ignored, as they're a bot's, unless they are a command too", () => {
  assert.equal(parseMessage(replyTo('!watchtime', '@bob has watched for 3 hours')), null)
  assert.equal(parseMessage(replyTo('@cat\\s!followage')), null)
  assert.equal(parseMessage(replyTo('!hive', '@bob !hive off')).text, '!hive off')
  assert.equal(parseMessage(replyTo('!!!')).text, 'no way')
})
test('mods and the streamer are recognised, and text cannot fake it', () => {
  assert.equal(parseMessage(say('hi', 'subscriber/3,moderator/1')).mod, true)
  assert.equal(parseMessage(say('hi', 'broadcaster/1')).mod, true)
  assert.equal(parseMessage(say('badges=moderator/1 hi', 'subscriber/3')).mod, false)
})
test('bots, joins and empty messages are ignored', () => {
  for (const bot of ['nightbot', 'blammobot', 'streamelements']) assert.equal(parseMessage(say('follow!').replaceAll('ann', bot)), null)
  assert.ok(parseMessage(say('hi').replaceAll('ann', 'mijnboot')))
  assert.equal(parseMessage(':ann!ann@x JOIN #cave'), null)
  assert.equal(parseMessage(say('@bob')), null)
})

const notice = (id, more = '') => `@display-name=Nova;login=nova;msg-id=${id};msg-param-displayName=NovaPlays;msg-param-login=novaplays;msg-param-viewerCount=240;${more}system-msg=240\\sraiders :tmi.twitch.tv USERNOTICE #cave`
test('raids are read, and nothing else is taken for one', () => {
  assert.deepEqual(parseRaid(notice('raid')), { login: 'novaplays', name: 'NovaPlays', viewers: 240 })
  assert.deepEqual(parseRaid(notice('raid').replace('NovaPlays', '').replace('=240;', '=;')), { login: 'novaplays', name: 'novaplays', viewers: 0 })
  for (const other of [notice('unraid'), notice('resub'), notice('sharedchatnotice', 'source-msg-id=raid;'), say(notice('raid'))]) assert.equal(parseRaid(other), null)
})

const announce = (text, id = 'announcement', login = 'ann') => `@login=${login};msg-id=${id};msg-param-color=PRIMARY :tmi.twitch.tv USERNOTICE #cave :${text}`
test('announcements are read, unless from a bot, unsafe or for another channel', () => {
  assert.equal(parseAnnouncement(announce('Vote:  1 for the bow: go! \u{E0000}')), 'Vote: 1 for the bow: go!')
  assert.equal(parseAnnouncement(announce('a'.repeat(300))).length, 200)
  for (const other of [announce('hi', 'announcement', 'nightbot'), announce('join discord.gg/abc'), announce('join discord.\u200bgg/abc'), announce('hi', 'sharedchatnotice'), announce('hi', 'resub'), notice('raid'), announce(' '), say(announce('hi'))]) assert.equal(parseAnnouncement(other), '')
})

function fakeTwitch(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const sockets = [], real = globalThis.WebSocket
  globalThis.WebSocket = class { sent = []; readyState = 1; constructor() { sockets.push(this) } send(s) { this.sent.push(s) } close() { this.closed = true } }
  t.after(() => { globalThis.WebSocket = real })
  const got = [], raids = [], announced = [], status = []
  const stop = connect('cave', { onMessage: m => got.push(m.text), onRaid: r => raids.push(r.login), onAnnouncement: a => announced.push(a), onStatus: s => status.push(s) })
  return { sockets, got, raids, announced, status, stop, tick: s => t.mock.timers.tick(s * 1000) }
}
test('a live channel delivers messages and answers pings', t => {
  const { sockets: [s], got, status, tick } = fakeTwitch(t)
  s.onopen(); s.onmessage({ data: JOINED + say('left') + '\r\nPING :tmi.twitch.tv\r\n' }); tick(10)
  assert.deepEqual(got, ['left'])
  assert.ok(s.sent.includes('PONG :tmi.twitch.tv'))
  assert.deepEqual(status, ['connecting', 'live'])
})
test('a raid and an announcement are delivered, and are not messages', t => {
  const { sockets: [s], got, raids, announced } = fakeTwitch(t)
  s.onopen(); s.onmessage({ data: `${JOINED}${notice('raid')}\r\n${announce('Vote now')}\r\n` })
  assert.deepEqual([raids, announced, got], [['novaplays'], ['Vote now'], []])
})
test('a channel that does not exist is reported and not retried', t => {
  const { sockets, status, tick } = fakeTwitch(t)
  sockets[0].onopen(); tick(9); sockets[0].onclose(); tick(60)
  assert.deepEqual(status, ['connecting', 'missing'])
  assert.equal(sockets.length, 1)
})
test('drops reconnect with growing waits', t => {
  const { sockets, status, tick } = fakeTwitch(t)
  sockets[0].onclose(); tick(1); assert.equal(sockets.length, 2)
  sockets[1].onclose(); tick(1); assert.equal(sockets.length, 2)
  tick(1); assert.equal(sockets.length, 3)
  sockets[2].onopen(); sockets[2].onmessage({ data: JOINED })
  assert.equal(status.at(-1), 'live')
})
test('a silently dead connection is noticed', t => {
  const { sockets: [s], status, tick } = fakeTwitch(t)
  s.onopen(); s.onmessage({ data: JOINED }); tick(61)
  assert.equal(status.at(-1), 'reconnecting')
})
test('stopping really stops', t => {
  const { sockets, status, stop, tick } = fakeTwitch(t)
  stop(); sockets[0].onclose(); tick(120)
  assert.equal(sockets.length, 1)
  assert.deepEqual(status, ['connecting'])
})

function fakeDecAPI(t, replies) {
  t.mock.method(globalThis, 'fetch', async url => {
    const reply = replies[url.split('/').at(-2)]
    if (reply instanceof Error) throw reply
    return typeof reply === 'number' ? new Response('<html>', { status: reply }) : new Response(reply)
  })
}
test("what's on stream is the category, then the title", async t => {
  fakeDecAPI(t, { game: 'Chess', title: ' road to\n2000 ' })
  assert.equal(await whatsOn('someone'), 'Chess: road to 2000')
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://decapi.me/twitch/game/someone')
})
test('a title with a link, or one that fails, leaves the category', async t => {
  for (const title of ['join discord.gg/abc', 'Error: Twitch is down', 503, new TypeError('offline')]) {
    fakeDecAPI(t, { game: 'Chess', title })
    assert.equal(await whatsOn('someone'), 'Chess')
    t.mock.restoreAll()
  }
})
test("nothing is known about a channel that doesn't exist, and long titles are cut", async t => {
  fakeDecAPI(t, { game: 'User not found: x', title: 'User not found: x' })
  assert.equal(await whatsOn('x'), '')
  t.mock.restoreAll()
  fakeDecAPI(t, { game: '', title: 'a'.repeat(140) })
  assert.equal((await whatsOn('x')).length, 100)
})
