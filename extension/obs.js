// The password box inside the settings. It's the extension's own page, so Twitch's page can't see what is typed.
const SAYS = {
  connecting: 'Connecting to OBS…',
  live: 'Connected to OBS.',
  password: 'OBS refused that password.',
  unreachable: "Can't reach OBS. Is it open, with its WebSocket server on?",
  lost: 'Lost OBS. Trying again…',
  refused: "Connected, but OBS has no browser source for the character.",
}
const input = document.querySelector('input'), show = status => { document.getElementById('status').textContent = SAYS[status] ?? '' }
const remembered = saved => { if (saved) input.placeholder = 'Password saved' }

document.querySelector('form').onsubmit = async e => {
  e.preventDefault()
  if (input.value) await chrome.storage.local.set({ obsPassword: input.value })
  remembered(input.value)
  input.value = ''
  chrome.runtime.sendMessage('connect')
}
chrome.storage.session.onChanged.addListener(({ obsStatus }) => { if (obsStatus) show(obsStatus.newValue) })
remembered((await chrome.storage.local.get('obsPassword')).obsPassword)
show((await chrome.storage.session.get('obsStatus')).obsStatus)
chrome.runtime.sendMessage('check')
