// Brings a character from characters.js to life: messages fly in, one eye, light or bee appears per viewer, then it yells one line.
import { cleanLook, clamp, COLORS, CROWD, drawExtra, INK, PALETTES, PAPER, pop, SPECIES } from './characters.js'

const W = 960, H = 540
const BITE = .55, BITE_GAP = .22 // seconds a message flies, and the least time between two

const font = size => `${size}px Chango, "Arial Black", sans-serif`

export const MOVES = ['idle', 'listen', 'countdown', 'hear', 'think', 'speak', 'dress', 'follow']

export async function createCreature(canvas) {
  const g = canvas.getContext('2d')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let state = 'idle', since = 0, now = 0, endsAt = 0, line = '', hold = 0, shrinkAt = 0
  let food = [], viewers = [], heard = new Set(), look = cleanLook()

  function enter(next) { state = next; since = now }
  function outlined(text, x, y, size, fill, align) {
    g.font = font(size); g.textAlign = align; g.textBaseline = 'middle'
    g.strokeStyle = INK; g.lineWidth = Math.max(8, size * .22); g.strokeText(text, x, y)
    g.fillStyle = fill; g.fillText(text, x, y)
  }
  function fitLine(text, max, size, maxLines) {
    for (; ; size -= 2) {
      g.font = font(size)
      const lines = ['']
      for (const word of text.split(' ')) {
        const longer = `${lines.at(-1)} ${word}`.trim()
        if (g.measureText(longer).width <= max || !lines.at(-1)) lines[lines.length - 1] = longer
        else lines.push(word)
      }
      if (size <= 8 || (lines.length <= maxLines && lines.every(l => g.measureText(l).width <= max))) return { lines, size }
    }
  }
  function bubble(t) {
    const { lines, size } = fitLine(line, 520, 58, 2), row = size * 1.06
    const w = Math.max(...lines.map(l => g.measureText(l).width)) + 72, h = lines.length * row + 50, x = 338, y = 478 - h
    const scale = Math.max(.01, pop(t / .32)), box = new Path2D(), tail = new Path2D('M344 412L272 446L344 450Z')
    box.roundRect(x, y, w, h, 26)
    g.save(); g.translate(300, 440); g.scale(scale, scale); g.translate(-300, -440)
    g.lineWidth = 16; g.strokeStyle = INK; g.stroke(box); g.stroke(tail)
    g.fillStyle = PAPER; g.fill(box); g.fill(tail)
    g.fillStyle = INK; g.font = font(size); g.textAlign = 'center'; g.textBaseline = 'middle'
    lines.forEach((l, i) => g.fillText(l, x + w / 2, y + 27 + (i + .5) * row))
    g.restore()
  }

  const shorten = text => text.length > 24 ? `${text.slice(0, 23)}…` : text
  const height = n => 300 + (n * 67) % 120 // where a message starts, so they don't overlap

  function draw() {
    const t = now - since, move = calm.matches ? 0 : 1, { call, snores, draw: drawBody } = SPECIES[look.species]
    if (state === 'speaking' && t > hold) return api.idle()
    if (shrinkAt && now - shrinkAt > .35) { viewers = []; shrinkAt = 0 }

    g.clearRect(0, 0, W, H)
    g.lineJoin = g.lineCap = 'round'
    const { mouth: [mouthX, mouthY], head } = drawBody(g, PALETTES[look.color], {
      state: state === 'following' ? 'listening' : state, now, t, move, viewers,
      shrink: shrinkAt ? 1 - (now - shrinkAt) / .35 : 1,
      chew: state === 'thinking' ? Math.sin(now * 20) * move : 0,
      yell: state === 'speaking' ? Math.abs(Math.sin(t * 11)) * clamp(1.9 - t) * move : 0,
      gulp: Math.max(0, ...food.map(f => 1 - Math.abs(now - f.at - BITE) / .13)),
      breath: 3 * Math.sin(now * 2.2) * move,
    })
    drawExtra(g, look.extra, head)

    if (state === 'idle' && snores && move) for (let i = 0; i < 3; i++) {
      const p = (now * .35 + i / 3) % 1
      outlined('z', head.x + 100 + p * 46, head.top + 20 - p * 74, (12 + p * 18) * clamp((1 - p) * 5), PAPER, 'center')
    }
    if (state === 'listening') {
      outlined(call, 340, 484, 27, PAPER, 'left')
      outlined(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)), 920, 470, 68, PAPER, 'right')
    }
    food = food.filter(f => now < f.at + BITE + .13)
    for (const f of food) {
      const p = (now - f.at) / BITE
      if (p <= 0 || p >= 1) continue
      const e = p * p
      outlined(f.text, 900 + (mouthX + 20 - 900) * e, f.y + (mouthY - f.y) * e - Math.sin(p * Math.PI) * 40, 26 - 13 * e, f.color, p < .35 ? 'right' : 'center')
    }
    if (state === 'speaking') bubble(t)
  }

  const api = {
    get state() { return state },
    idle() { if (viewers.length) shrinkAt = now; food = []; enter('idle') },
    // Shows the countdown only; whoever calls this decides when listening ends.
    listen(seconds) { viewers = []; food = []; heard = new Set(); shrinkAt = 0; api.countdown(seconds); enter('listening') },
    countdown(seconds) { endsAt = performance.now() + seconds * 1000 },
    // Every viewer is counted; in a fast chat only some messages are shown flying.
    hear(user, text) {
      if (state !== 'listening') return
      const color = COLORS[heard.size % COLORS.length], last = food.at(-1)?.at ?? -1
      const flies = now - last >= BITE_GAP
      if (flies) food.push({ text: shorten(text), color, at: now, y: height(heard.size) })
      if (heard.has(user)) return
      heard.add(user)
      if (viewers.length < CROWD) viewers.push({ color, born: now + (flies ? BITE : 0) })
    },
    // Live mode: awake, with no caption or countdown, showing the people behind chat's leading idea: [{ user, text }].
    // Sent every second, so OBS catches up by itself.
    follow(people) {
      if (state !== 'following') { viewers = []; food = []; shrinkAt = 0; enter('following') }
      viewers = viewers.filter(v => people.some(p => p.user === v.user))
      for (const { user, text } of people) {
        if (viewers.length >= CROWD || viewers.some(v => v.user === user)) continue
        const color = COLORS.find(c => !viewers.some(v => v.color === c)) ?? COLORS[viewers.length % COLORS.length]
        const at = Math.max(now, (food.at(-1)?.at ?? -1) + BITE_GAP), flies = at < now + 2 // time stands still in a hidden tab, so don't let them pile up
        if (flies) food.push({ text: shorten(text), color, at, y: height(viewers.length) })
        viewers.push({ user, color, born: flies ? at + BITE : now })
      }
    },
    think() { enter('thinking') },
    speak(text) { line = text.trim().replace(/(.)\1{4,}/gu, '$1$1$1$1'); hold = 3 + line.split(' ').length * .4; enter('speaking'); return hold },
    dress(next) { look = cleanLook(next) },
  }

  await document.fonts.load(font(40)).catch(() => {}) // falls back to Arial Black offline
  let last = performance.now()
  requestAnimationFrame(function frame(ts) {
    now += Math.min(.1, Math.max(0, ts - last) / 1000); last = ts
    const width = Math.round(canvas.clientWidth * devicePixelRatio) // checked here so a canvas in a hidden tab works once shown
    if (canvas.width !== width) { canvas.width = width; canvas.height = width * H / W }
    g.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0)
    draw() // even at size 0, since this also ends the yell
    requestAnimationFrame(frame)
  })
  return api
}
