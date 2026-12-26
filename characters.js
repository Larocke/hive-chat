// The characters: each species draws its own body. creature.js runs the timing, flying messages and speech bubble.
// Only solid shapes with hard edges and no greens, so they also survive a green screen.

export const FLOOR = 512, X = 172, TAU = Math.PI * 2, INK = '#17121f', PAPER = '#fffaf0'
// Twitch's default name colours without the greens (OBS would remove them) or the ones too dark to read.
export const COLORS = ['#ff5a4f', '#1e90ff', '#daa520', '#ff69b4', '#5fa8d8', '#a96bff', '#ff9d2e', '#ff7f50']
export const CROWD = 13 // the most viewers shown, one eye, light or bee each

// Skin, shade and highlight.
export const PALETTES = {
  Coral: ['#ff7b61', '#e0523f', '#ffa184'],
  Purple: ['#a06bff', '#7a45d6', '#c8a8ff'],
  Blue: ['#4aa8ff', '#2379cf', '#9bd0ff'],
  Honey: ['#ffc23d', '#dd9316', '#ffe08a'],
  Pink: ['#ff78b5', '#d94a8c', '#ffb3d5'],
}
export const EXTRAS = ['None', 'Hat', 'Headset', 'Bow']

export const clamp = v => Math.min(1, Math.max(0, v))
export const pop = t => { t = clamp(t); return Math.max(0, 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2) }

// Looks come from storage and from OBS, so anything unknown falls back to a default.
export function cleanLook(look) {
  const species = Object.hasOwn(SPECIES, look?.species) ? look.species : 'Monster'
  return {
    species,
    color: Object.hasOwn(PALETTES, look?.color) ? look.color : SPECIES[species].color,
    extra: EXTRAS.includes(look?.extra) ? look.extra : 'None',
  }
}

function circle(g, x, y, r) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU) }
function box(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r) }
function ink(g, width = 7) { g.lineWidth = width; g.strokeStyle = INK; g.stroke() }

function eye(g, m, x, y, r, i, color, lidColor) {
  if (r < 1) return
  g.fillStyle = '#fff'; circle(g, x, y, r); g.fill(); ink(g, 6)
  const idle = m.state === 'idle', gaze = m.state === 'thinking' && m.move ? m.now * 9 + i : idle ? m.now * .5 : -.2
  const reach = r * (idle ? .2 : .36), px = x + Math.cos(gaze) * reach, py = y + Math.sin(gaze) * reach
  g.fillStyle = color; circle(g, px, py, r * .56); g.fill()
  g.fillStyle = INK; circle(g, px, py, r * .3); g.fill()
  const blink = m.state !== 'speaking' && (m.now * .35 + i * .37) % 1 > .96, lid = blink ? 1 : idle ? .5 : 0
  if (!lid) return
  g.save(); circle(g, x, y, r); g.clip()
  g.fillStyle = lidColor; g.fillRect(x - r, y - r, r * 2, r * 2 * lid)
  g.fillStyle = INK; g.fillRect(x - r, y - r + r * 2 * lid - 4, r * 2, 4)
  g.restore()
}

// Every draw gets the canvas, its palette and the moment m:
//   state, now, t (seconds in this state), move (0 for reduced motion), viewers [{ color, born }], shrink (1 to 0 as they leave),
//   and how hard it is chewing, yelling, gulping and breathing.
// It returns where messages fly to, and the head that accessories sit on.
export const SPECIES = {
  Monster: { color: 'Coral', call: 'FEED ME, CHAT!', snores: true, draw: monster },
  Robot: { color: 'Blue', call: 'INSERT CHAT!', snores: true, draw: robot },
  Beehive: { color: 'Honey', call: 'BUZZ IN, CHAT!', snores: false, draw: beehive },
}

const EYES = [[-34, -42, 25], [26, -50, 30], [-2, -4, 17], [70, -14, 19], [-76, -10, 17], [-14, -88, 17], [62, -76, 15], [-68, -66, 14], [36, -6, 12], [-40, -2, 11], [92, -46, 11], [22, -100, 12], [-98, -40, 10], [-48, -96, 10], [100, 14, 9], [-102, 20, 9]]
const OWN_EYES = EYES.length - CROWD

function monster(g, [skin, shade, belly], m) {
  const grow = 1 + m.viewers.length * .009 * m.shrink
  const rx = (128 - m.breath + m.chew * 9 - m.yell * 8) * grow, ry = (112 + m.breath - m.chew * 9 + m.yell * 16 + m.gulp * 5) * grow, y = FLOOR - ry * .86
  const body = () => {
    g.beginPath()
    for (let i = 0; i <= 60; i++) {
      const a = i / 60 * TAU, r = 1 + m.move * (.018 * Math.sin(a * 5 + m.now * 3) + .022 * Math.sin(a * 3 - m.now * 2))
      g.lineTo(X + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r * (Math.sin(a) > 0 ? .86 : 1))
    }
    g.closePath()
  }
  for (const side of [-60, 60]) { g.fillStyle = shade; g.beginPath(); g.ellipse(X + side, FLOOR - 3, 36, 15, 0, 0, TAU); g.fill(); ink(g, 9) }
  g.fillStyle = skin; body(); g.fill(); ink(g, 9)
  g.save(); body(); g.clip(); g.fillStyle = belly; g.beginPath(); g.ellipse(X, y + ry * .95, rx * .72, ry * .5, 0, 0, TAU); g.fill(); g.restore()

  EYES.forEach(([ex, ey, r], i) => {
    const viewer = m.viewers[i - OWN_EYES]
    if (i >= OWN_EYES && !viewer) return
    eye(g, m, X + ex * grow, y + ey * ry / 112, r * (viewer ? pop((m.now - viewer.born) / .3) * m.shrink : 1), i, viewer?.color ?? COLORS[i + 1], shade)
  })

  const mouthY = y + ry * .42
  const [mw, mh] = { idle: [23, 2], listening: [27, 11 + m.gulp * 13], thinking: [30, 5 + m.chew * 3], speaking: [47, 15 + m.yell * 20] }[m.state]
  g.fillStyle = '#5a1230'; g.beginPath(); g.ellipse(X, mouthY, mw, mh, 0, 0, TAU); g.fill(); ink(g)
  if (mh > 9) for (const s of [-1, 1]) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(X + s * mw * .62, mouthY - mh * .72); g.lineTo(X + s * mw * .3, mouthY - mh * .9); g.lineTo(X + s * mw * .44, mouthY - mh * .15); g.fill() }
  return { mouth: [X, mouthY], head: { x: X, top: y - ry, y: y - 6, rx, mic: mouthY + 4 } }
}

function robot(g, [skin, shade, belly], m) {
  const x = X + (m.state === 'thinking' ? Math.sin(m.now * 46) * 3 * m.move : 0)
  const lift = m.yell * 12 + m.breath * .6, top = 296 - lift, w = 222, h = 194 + lift

  const lit = { idle: m.now % 2 < .25, listening: true, thinking: m.now * 6 % 1 < .5, speaking: true }[m.state] && (m.move || m.state !== 'thinking')
  const bulb = x + 74 + m.gulp * 6
  g.beginPath(); g.moveTo(x + 62, top); g.lineTo(bulb, top - 40); ink(g, 9)
  g.fillStyle = lit ? '#ffd93d' : '#6b6478'; circle(g, bulb, top - 46, 13); g.fill(); ink(g)

  for (const side of [-62, 0, 62]) { g.fillStyle = '#6b6478'; circle(g, X + side, FLOOR - 10, 19); g.fill(); ink(g); g.fillStyle = '#cfcad8'; circle(g, X + side, FLOOR - 10, 6); g.fill() }
  for (const s of [-1, 1]) { g.fillStyle = shade; box(g, x + s * 119 - 13, top + 96 - m.yell * 26, 26, 52, 12); g.fill(); ink(g) }
  g.fillStyle = skin; box(g, x - w / 2, top, w, h, 30); g.fill(); ink(g, 9)
  g.fillStyle = belly; box(g, x - w / 2 + 14, top + 13, w - 28, 10, 5); g.fill()

  g.fillStyle = '#1b2440'; box(g, x - 90, top + 32, 180, 66, 16); g.fill(); ink(g)
  const shut = m.state === 'idle' || m.state !== 'speaking' && (m.now * .35) % 1 > .96, scan = m.state === 'thinking' ? Math.sin(m.now * 7) * 24 * m.move : 0
  for (const s of [-1, 1]) {
    const ex = x + s * 38 + scan, ey = top + 65
    g.fillStyle = '#8ff3ff'
    if (shut) box(g, ex - 17, ey - 3, 34, 7, 3)
    else if (m.state === 'speaking') { g.beginPath(); g.arc(ex, ey + 9, 18, Math.PI, TAU); g.arc(ex, ey + 9, 8, TAU, Math.PI, true); g.closePath() }
    else if (m.state === 'thinking') box(g, ex - 14, ey - 9, 28, 18, 5)
    else box(g, ex - 15, ey - 20 - m.gulp * 3, 30, 40 + m.gulp * 6, 10)
    g.fill()
  }

  // A slot for messages, which becomes a speaker.
  const mouthY = top + 124, open = { idle: 6, listening: 13 + m.gulp * 11, thinking: 8, speaking: 28 }[m.state]
  g.fillStyle = '#2a1030'; box(g, x - 56, mouthY - open / 2, 112, open, Math.min(9, open / 2)); g.fill(); ink(g)
  if (m.state === 'speaking') for (let i = 0; i < 7; i++) {
    const bar = 4 + 18 * Math.abs(Math.sin(m.now * 9 * m.move + i * 1.7)) * Math.max(.25, m.yell)
    g.fillStyle = '#ffd93d'; g.fillRect(x - 46 + i * 14, mouthY - bar / 2, 8, bar)
  }

  for (let i = 0; i < CROWD; i++) {
    const row = i < 7 ? 0 : 1, lx = x + (row ? i - 9.5 : i - 3) * 27, ly = top + 154 + row * 22, viewer = m.viewers[i]
    const on = viewer && m.now >= viewer.born && (m.state !== 'thinking' || !m.move || Math.sin(m.now * 14 + i * 2) > -.3)
    g.fillStyle = on ? viewer.color : '#3a3350'; circle(g, lx, ly, on ? Math.max(7, 9 * pop((m.now - viewer.born) / .3)) * m.shrink : 7); g.fill(); ink(g, 4)
    if (on) { g.fillStyle = '#fff'; circle(g, lx - 3, ly - 3, 2.4 * m.shrink); g.fill() }
  }
  return { mouth: [x, mouthY], head: { x: x - 10, top: top - 2, y: top + 66, rx: 112, mic: mouthY + 2 } }
}

const TIERS = [[62, 0], [88, 36], [104, 74], [110, 113], [104, 152]] // half width and drop of each ring of the hive

function bee(g, m, { x, y, color, i }) {
  g.save(); g.translate(x, y); g.rotate(-.12)
  const flap = Math.sin(m.now * 55 + i) * .35 * m.move
  for (const angle of [-.5, .25]) { g.save(); g.translate(-2, -11); g.rotate(angle + flap); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, -11, 7, 13, 0, 0, TAU); g.fill(); ink(g, 4); g.restore() }
  g.beginPath(); g.ellipse(0, 0, 21, 15, 0, 0, TAU); g.fillStyle = color; g.fill()
  g.save(); g.clip(); g.fillStyle = INK; g.fillRect(-13, -16, 6, 32); g.fillRect(-2, -16, 6, 32); g.restore()
  g.beginPath(); g.ellipse(0, 0, 21, 15, 0, 0, TAU); ink(g, 5)
  g.fillStyle = '#fff'; circle(g, 12, -4, 5.5); g.fill(); g.fillStyle = INK; circle(g, 13.5, -4, 2.8); g.fill()
  if (m.state === 'speaking') { circle(g, 14, 6, 2 + m.yell * 3); g.fill() }
  g.restore()
}

function beehive(g, [skin, shade, belly], m) {
  const thinking = m.state === 'thinking', sway = thinking ? Math.sin(m.now * 30) * 3 * m.move : 0
  const bump = m.yell * 5 + m.gulp * 4, top = 318 - bump, door = [X, 474]
  const spin = thinking ? m.t * 3 * m.move : 0, spread = thinking ? 1 + clamp(m.t / .5) * 1.17 * m.move : 1 // round the whole hive while thinking

  // out runs from 0 at the door to 1 at the bee's own spot, angle is around the hive.
  const place = (i, color, angle, rx, ry, out, circling) => {
    const front = Math.sin(angle) > 0, bob = Math.sin(m.now * 5 + i * 2) * 5 * m.move - m.yell * 13
    const x = X + Math.cos(angle) * rx, y = 440 + Math.sin(angle) * ry * (front && circling ? .2 : 1) + bob
    return { i, color, x: door[0] + (x - door[0]) * out, y: door[1] + (y - door[1]) * out, behind: circling && !front }
  }
  const bees = m.viewers.flatMap(({ color, born }, i) => {
    if (m.now < born) return []
    const outer = i % 2, n = outer ? 6 : 7, spot = (i >> 1) * (outer ? 5 : 3) % n // shuffled, so a few bees don't bunch up on one side
    const out = clamp((m.state === 'speaking' ? m.t : m.now - born) / .35) * m.shrink
    return place(i, color, Math.PI * (1.04 + .92 * (spot + .5) / n * spread) + spin, outer ? 146 : 136, outer ? 208 : 150, out, thinking)
  })
  if (m.state === 'idle' && m.t > .35) bees.push(place(0, COLORS[1], m.now * .9 * m.move - 1, 138, 165, clamp((m.t - .35) / .35), true)) // one keeps watch

  bees.filter(b => b.behind).forEach(b => bee(g, m, b))
  for (const [half, drop] of [...TIERS].reverse()) { // from the bottom up, so each overlaps the one below
    const x = X + sway * (1 - drop / 180), y = top + drop * (1 + bump / 152)
    g.fillStyle = skin; box(g, x - half, y, half * 2, 46, 23); g.fill(); ink(g, 9)
    g.fillStyle = belly; box(g, x - half + 20, y + 10, half * .7, 8, 4); g.fill()
    g.fillStyle = shade; box(g, x - half + 22, y + 32, half * 2 - 44, 6, 3); g.fill()
  }
  eye(g, m, X - 34 + sway, top + 78, 23, 0, COLORS[1], shade)
  eye(g, m, X + 32 + sway, top + 72, 27, 1, COLORS[1], shade)
  const [dw, dh] = { idle: [21, 16], listening: [26 + m.gulp * 7, 24 + m.gulp * 7], thinking: [23 + m.chew * 3, 19], speaking: [34, 25 + m.yell * 12] }[m.state]
  g.fillStyle = '#4a2208'; g.beginPath(); g.ellipse(...door, dw, dh, 0, 0, TAU); g.fill(); ink(g)
  bees.filter(b => !b.behind).forEach(b => bee(g, m, b))
  return { mouth: door, head: { x: X + sway, top, y: top + 82, rx: 104, mic: 462 } }
}

export function drawExtra(g, extra, { x, top, y, rx, mic }) {
  g.save()
  if (extra === 'Hat') {
    g.translate(x, top + 10); g.rotate(-.12)
    g.fillStyle = '#3b2a63'; box(g, -38, -66, 76, 66, 8); g.fill(); ink(g)
    g.fillStyle = '#ff69b4'; g.fillRect(-34.5, -26, 69, 16)
    g.fillStyle = '#3b2a63'; box(g, -64, -10, 128, 17, 8); g.fill(); ink(g)
  } else if (extra === 'Headset') {
    // Each line is drawn twice: a wide dark one, then a thin light one inside it.
    for (const [width, color] of [[24, INK], [11, '#f2efe6']]) { g.beginPath(); g.ellipse(x, y, rx + 4, y - top + 7, 0, Math.PI, TAU); g.lineWidth = width; g.strokeStyle = color; g.stroke() }
    for (const s of [-1, 1]) { g.fillStyle = '#ff5a4f'; box(g, x + s * (rx + 2) - 15, y - 26, 30, 56, 13); g.fill(); ink(g) }
    for (const [width, color] of [[15, INK], [6, '#f2efe6']]) { g.beginPath(); g.moveTo(x - rx, y + 32); g.quadraticCurveTo(x - rx * .9, mic, x - rx * .52, mic); g.lineWidth = width; g.strokeStyle = color; g.stroke() }
    g.fillStyle = INK; circle(g, x - rx * .5, mic, 10); g.fill()
  } else if (extra === 'Bow') {
    g.translate(x + rx * .42, top + 6); g.rotate(.3)
    for (const s of [-1, 1]) { g.fillStyle = '#ff3d7f'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 26, -36, s * 48, -26); g.quadraticCurveTo(s * 56, 0, s * 48, 26); g.quadraticCurveTo(s * 26, 36, 0, 0); g.fill(); ink(g) }
    g.fillStyle = '#ffd1e0'; circle(g, 0, 0, 12); g.fill(); ink(g)
  }
  g.restore()
}
