// The tabs beside the character. index.html has the first three; the debug page adds its own.
const tabs = () => [...document.querySelectorAll('[role=tab]')]

export function openTab(tab) {
  for (const t of tabs()) {
    t.ariaSelected = String(t === tab)
    t.tabIndex = t === tab ? 0 : -1
    document.getElementById(t.getAttribute('aria-controls')).hidden = t !== tab
  }
}

export function addTab(id, title) {
  const tab = Object.assign(document.createElement('button'), { id: `${id}Tab`, role: 'tab', textContent: title })
  const panel = Object.assign(document.createElement('div'), { id: `${id}Panel`, role: 'tabpanel', hidden: true })
  tab.setAttribute('aria-controls', panel.id)
  tab.ariaSelected = 'false'
  tab.tabIndex = -1
  panel.setAttribute('aria-labelledby', tab.id)
  document.querySelector('[role=tablist]').append(tab)
  document.getElementById('tabs').append(panel)
  return { tab, panel }
}

export function startTabs() {
  const list = document.querySelector('[role=tablist]')
  list.onclick = e => { const tab = e.target.closest('[role=tab]'); if (tab) openTab(tab) }
  list.onkeydown = e => {
    const all = tabs(), at = all.indexOf(document.activeElement)
    const next = { ArrowRight: (at + 1) % all.length, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    openTab(all.at(next))
    all.at(next).focus()
  }
}
