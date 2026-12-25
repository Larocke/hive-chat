// The hive creature: eats chat messages, grows an eye per viewer, chews, then yells one line.
// Draws only solid shapes with hard edges, so it also survives a green screen.

const W = 960, H = 540, FLOOR = 512, X = 172
const INK = '#17121f', PAPER = '#fffaf0', SKIN = '#ff7b61', SHADE = '#e0523f', BELLY = '#ffa184'
// Twitch's default name colours without the greens (OBS would remove them) or the ones too dark to read.
const COLORS = ['#ff5a4f', '#1e90ff', '#daa520', '#ff69b4', '#5fa8d8', '#a96bff', '#ff9d2e', '#ff7f50']
const EYES = [[-34, -42, 25], [26, -50, 30], [-2, -4, 17], [70, -14, 19], [-76, -10, 17], [-14, -88, 17], [62, -76, 15], [-68, -66, 14], [36, -6, 12], [-40, -2, 11], [92, -46, 11], [22, -100, 12], [-98, -40, 10], [-48, -96, 10], [100, 14, 9], [-102, 20, 9]]
const OWN_EYES = 3, BITE = .55, BITE_GAP = .22 // seconds a message flies, and the least time between two

const font = size => `${size}px Chango, "Arial Black", sans-serif`
const clamp = v => Math.min(1, Math.max(0, v))
const pop = t => { t = clamp(t); return Math.max(0, 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2) }
const TAU = Math.PI * 2

export const MOVES = ['idle', 'listen', 'countdown', 'hear', 'think', 'speak']

export async function createCreature(canvas) {
  const g = canvas.getContext('2d')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let state = 'idle', since = 0, now = 0, endsAt = 0, line = '', hold = 0, shrinkAt = 0
  let food = [], eyes = [], heard = new Set()

  function enter(next) { state = next; since = now }
  function circle(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU) }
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
  function body(y, rx, ry) {
    const wobble = calm.matches ? 0 : 1
    g.beginPath()
    for (let i = 0; i <= 60; i++) {
      const a = i / 60 * TAU, r = 1 + wobble * (.018 * Math.sin(a * 5 + now * 3) + .022 * Math.sin(a * 3 - now * 2))
      g.lineTo(X + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r * (Math.sin(a) > 0 ? .86 : 1))
    }
    g.closePath()
  }
  function eye(x, y, r, i, color) {
    if (r < 1) return
    g.lineWidth = 6; g.strokeStyle = INK; g.fillStyle = '#fff'; circle(x, y, r); g.fill(); g.stroke()
    const gaze = state === 'thinking' && !calm.matches ? now * 9 + i : state === 'idle' ? now * .5 : -.2
    const reach = r * (state === 'idle' ? .2 : .36), px = x + Math.cos(gaze) * reach, py = y + Math.sin(gaze) * reach
    g.fillStyle = color; circle(px, py, r * .56); g.fill()
    g.fillStyle = INK; circle(px, py, r * .3); g.fill()
    const blink = state !== 'speaking' && (now * .35 + i * .37) % 1 > .96, lid = blink ? 1 : state === 'idle' ? .5 : 0
    if (!lid) return
    g.save(); circle(x, y, r); g.clip()
    g.fillStyle = SHADE; g.fillRect(x - r, y - r, r * 2, r * 2 * lid)
    g.fillStyle = INK; g.fillRect(x - r, y - r + r * 2 * lid - 4, r * 2, 4)
    g.restore()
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

  function draw() {
    const t = now - since, shake = calm.matches ? 0 : 1
    if (state === 'speaking' && t > hold) return api.idle()
    if (shrinkAt && now - shrinkAt > .35) { eyes = []; shrinkAt = 0 }
    const shrink = shrinkAt ? 1 - (now - shrinkAt) / .35 : 1

    const chew = state === 'thinking' ? Math.sin(now * 20) * shake : 0
    const yell = state === 'speaking' ? Math.abs(Math.sin(t * 11)) * clamp(1.9 - t) * shake : 0
    const gulp = Math.max(0, ...food.map(f => 1 - Math.abs(now - f.at - BITE) / .13))
    const breath = 3 * Math.sin(now * 2.2) * shake
    const grow = 1 + eyes.length * .009 * shrink
    const rx = (128 - breath + chew * 9 - yell * 8) * grow, ry = (112 + breath - chew * 9 + yell * 16 + gulp * 5) * grow, y = FLOOR - ry * .86

    g.clearRect(0, 0, W, H)
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 9
    for (const side of [-60, 60]) { g.fillStyle = SHADE; g.beginPath(); g.ellipse(X + side, FLOOR - 3, 36, 15, 0, 0, TAU); g.fill(); g.stroke() }
    g.fillStyle = SKIN; body(y, rx, ry); g.fill(); g.stroke()
    g.save(); body(y, rx, ry); g.clip(); g.fillStyle = BELLY; g.beginPath(); g.ellipse(X, y + ry * .95, rx * .72, ry * .5, 0, 0, TAU); g.fill(); g.restore()

    EYES.forEach(([ex, ey, r], i) => {
      const grown = eyes[i - OWN_EYES]
      if (i >= OWN_EYES && !grown) return
      eye(X + ex * grow, y + ey * ry / 112, r * (grown ? pop((now - grown.born) / .3) * shrink : 1), i, grown?.color ?? COLORS[i + 1])
    })

    const mouthY = y + ry * .42
    const [mw, mh] = { idle: [23, 2], listening: [27, 11 + gulp * 13], thinking: [30, 5 + chew * 3], speaking: [47, 15 + yell * 20] }[state]
    g.fillStyle = '#5a1230'; g.lineWidth = 7; g.strokeStyle = INK; g.beginPath(); g.ellipse(X, mouthY, mw, mh, 0, 0, TAU); g.fill(); g.stroke()
    if (mh > 9) for (const s of [-1, 1]) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(X + s * mw * .62, mouthY - mh * .72); g.lineTo(X + s * mw * .3, mouthY - mh * .9); g.lineTo(X + s * mw * .44, mouthY - mh * .15); g.fill() }

    if (state === 'listening') {
      outlined('FEED ME, CHAT!', 340, 484, 27, PAPER, 'left')
      outlined(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)), 920, 470, 68, PAPER, 'right')
    }
    food = food.filter(f => now < f.at + BITE + .13)
    for (const f of food) {
      const p = (now - f.at) / BITE
      if (p <= 0 || p >= 1) continue
      const e = p * p
      outlined(f.text, 900 + (X + 20 - 900) * e, f.y + (mouthY - f.y) * e - Math.sin(p * Math.PI) * 40, 26 - 13 * e, f.color, p < .35 ? 'right' : 'center')
    }
    if (state === 'speaking') bubble(t)
  }

  const api = {
    get state() { return state },
    idle() { if (eyes.length) shrinkAt = now; food = []; enter('idle') },
    // Shows the countdown only; whoever calls this decides when listening ends.
    listen(seconds) { eyes = []; food = []; heard = new Set(); shrinkAt = 0; api.countdown(seconds); enter('listening') },
    countdown(seconds) { endsAt = performance.now() + seconds * 1000 },
    // Eyes are counted for everyone; in a fast chat only some messages are shown flying.
    hear(user, text) {
      if (state !== 'listening') return
      const color = COLORS[heard.size % COLORS.length], last = food.at(-1)?.at ?? -1
      const flies = now - last >= BITE_GAP
      if (flies) food.push({ text: text.length > 24 ? `${text.slice(0, 23)}…` : text, color, at: now, y: 300 + (heard.size * 67) % 120 })
      if (heard.has(user)) return
      heard.add(user)
      if (eyes.length < EYES.length - OWN_EYES) eyes.push({ color, born: now + (flies ? BITE : 0) })
    },
    think() { enter('thinking') },
    speak(text) { line = text.trim().replace(/(.)\1{4,}/gu, '$1$1$1$1'); hold = 3 + line.split(' ').length * .4; enter('speaking') },
  }

  await document.fonts.load(font(40)).catch(() => {}) // falls back to Arial Black offline
  const fit = () => { canvas.width = canvas.clientWidth * devicePixelRatio; canvas.height = canvas.width * H / W }
  addEventListener('resize', fit); fit()
  let last = performance.now()
  requestAnimationFrame(function frame(ts) {
    now += Math.min(.1, Math.max(0, ts - last) / 1000); last = ts
    g.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0)
    draw()
    requestAnimationFrame(frame)
  })
  return api
}
