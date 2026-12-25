// The list under index.html#debug for judging what the monster said. Kept in memory until you save it to a file.
import { tally } from './hive.js'

const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e }

// What gets saved. Viewers become numbers, and blocked messages are only counted, since they can hold personal details.
export function record({ messages, blocked, line, problem, seconds }) {
  const viewers = [...new Set(messages.map(m => m.user))]
  return {
    time: new Date().toISOString(),
    asked: '', line, problem, verdict: '', notes: '',
    seconds: +seconds.toFixed(1),
    given: tally(messages),
    blocked: blocked.length,
    messages: messages.map(m => `viewer ${viewers.indexOf(m.user) + 1}: ${m.text}`),
  }
}

export function createReviews(panel) {
  const all = []
  let unsaved = false
  const count = el('span', { role: 'status' }), save = el('button', { textContent: 'Save all reviews', onclick: download }), list = el('div')
  panel.append(el('div', { id: 'reviews' }, el('div', { className: 'bar' }, count, save), list))
  addEventListener('beforeunload', e => { if (unsaved) e.preventDefault() })
  draw()

  function draw() {
    count.textContent = all.length ? `${all.length} listen${all.length === 1 ? '' : 's'}, ${all.filter(r => r.verdict).length} judged${unsaved ? ', not saved yet' : ''}` : 'Each listen will appear here to review.'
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
    const review = record(listen), total = listen.messages.length + listen.blocked.length
    all.push(review)
    const verdicts = ['Good', 'Wrong'].map(value => el('button', { textContent: value, ariaPressed: 'false', onclick() {
      review.verdict = review.verdict === value ? '' : value
      for (const b of verdicts) b.ariaPressed = String(b.textContent === review.verdict)
      changed()
    } }))
    const typed = field => ({ oninput: e => { review[field] = e.target.value; changed() } })
    list.prepend(el('article', {},
      el('div', { className: 'top' }, el('span', { textContent: `Listen ${all.length}, ${new Date(review.time).toLocaleTimeString()}` }), el('span', { textContent: `Answered in ${review.seconds} seconds` })),
      el('p', { className: 'line', textContent: review.line }),
      ...(review.problem ? [el('div', { textContent: `Why it shrugged: ${review.problem}` })] : []),
      el('div', { className: 'verdict' }, ...verdicts),
      el('label', {}, 'What did the streamer ask?', el('input', typed('asked'))),
      el('label', {}, 'Notes', el('textarea', { rows: 2, placeholder: 'What should it have said?', ...typed('notes') })),
      el('div', {}, 'The AI was given:', el('pre', { textContent: review.given || '(nothing)' })),
      el('details', {},
        el('summary', { textContent: `All ${total} messages${review.blocked ? ` (${review.blocked} blocked, not saved)` : ''}` }),
        el('pre', { textContent: [...review.messages, ...listen.blocked.map(m => `[blocked] ${m.text}`)].join('\n') })),
    ))
    changed()
  }
}
