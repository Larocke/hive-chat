// The Reviews tab at index.html#debug, for judging what the monster said. Kept in memory until you save it to a file.
import { tally } from './hive.js'

export const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e }

// What gets saved. Viewers become numbers, and blocked messages are only counted, since they can hold personal details.
export function record({ messages, blocked, line, problem, seconds, moment = '', given = tally(messages) }) {
  const viewers = [...new Set(messages.map(m => m.user))]
  return {
    time: new Date().toISOString(),
    moment, // in an old stream; empty for a live listen
    asked: '', line, problem, verdict: '', notes: '',
    seconds: +seconds.toFixed(1),
    given,
    blocked: blocked.length,
    messages: messages.map(m => `viewer ${viewers.indexOf(m.user) + 1}: ${m.text}`),
  }
}

// badge shows how many there are, on the tab. Returns a function that adds one and gives back its element.
export function createReviews(panel, badge) {
  const all = []
  let unsaved = false
  const count = el('p', { className: 'grow', role: 'status' }), save = el('button', { textContent: 'Save all to a file', onclick: download }), list = el('div', { id: 'reviews' })
  panel.append(el('div', { className: 'row' }, count, save), list)
  addEventListener('beforeunload', e => { if (unsaved) e.preventDefault() })
  draw()

  function draw() {
    count.textContent = all.length ? `${all.length} answer${all.length === 1 ? '' : 's'}, ${all.filter(r => r.verdict).length} judged${unsaved ? ', not saved yet' : ''}` : 'Every answer the monster gives will appear here to review.'
    badge.textContent = all.length || ''
    save.disabled = !all.length
  }
  function changed() { unsaved = true; draw() }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' }))
    el('a', { href: url, download: `reviews-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    unsaved = false
    draw()
  }

  return function add(listen) {
    const review = record(listen), total = listen.messages.length + listen.blocked.length, chip = el('span')
    all.push(review)
    const verdicts = ['Good', 'Wrong'].map(value => el('button', { textContent: value, onclick() {
      review.verdict = review.verdict === value ? '' : value
      judged()
      changed()
    } }))
    function judged() {
      for (const b of verdicts) b.ariaPressed = String(b.textContent === review.verdict)
      chip.className = `verdict ${review.verdict}`
      chip.textContent = review.verdict || 'Not judged'
    }
    judged()
    const typed = field => ({ oninput: e => { review[field] = e.target.value; changed() } })
    const writing = list.contains(document.activeElement) // don't fold up a review being written when a new one arrives
    if (!writing) for (const other of list.children) other.open = false
    const article = el('details', { className: 'review', open: !writing },
      el('summary', {}, el('b', { textContent: review.line }), chip,
        el('small', { textContent: `${review.moment ? `Old stream, ${review.moment}` : `Live, ${new Date(review.time).toLocaleTimeString()}`}. Took ${review.seconds} seconds` })),
      el('div', {},
        ...(review.problem ? [el('p', { textContent: `Why it shrugged: ${review.problem}` })] : []),
        el('div', { className: 'judge' }, ...verdicts),
        el('label', { className: 'field' }, 'What did the streamer ask?', el('input', typed('asked'))),
        el('label', { className: 'field' }, 'Notes', el('textarea', { rows: 2, placeholder: 'What should it have said?', ...typed('notes') })),
        el('div', { className: 'field' }, 'What the AI was given', el('pre', { textContent: review.given || '(nothing)' })),
        el('details', {},
          el('summary', { textContent: `${total === 1 ? 'The 1 message' : `All ${total} messages`}${review.blocked ? ` (${review.blocked} blocked, not saved)` : ''}` }),
          el('pre', { textContent: [...review.messages, ...listen.blocked.map(m => `[blocked] ${m.text}`)].join('\n') }))))
    list.prepend(article)
    changed()
    return article
  }
}
