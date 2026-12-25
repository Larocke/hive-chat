// Keeps slurs, links and contact details off the stream. Used on viewers' messages and on the AI's reply.
// shortcut: English slurs, Latin letters and common digit swaps only, no street addresses or people's names;
// Twitch's AutoMod and human mods cover the rest.

const LINK = /https?:|www\.|\b[\w-]+\.(com|net|org|gg|tv|io|co|me|ly|be|live|link|xyz|site|online|shop|ru|uk|de)\b/i
const EMAIL = /\S@\S+\.\w/
const PHONE = /(?:\d[\s().-]*){7}/

// Rot13, so the code isn't a page of slurs. The first list matches inside longer words, the second only whole words.
const rot13 = s => s.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))
const ANYWHERE = rot13('avttre avttn snttbg genaal jrgonpx xvyylbhefrys').split(' ')
const WHOLE = rot13('snt xvxr puvax fcvp ergneq ergneqrq tbbx qlxr pbba cnxv genaavr xlf enturnq').split(' ')
// "nigga" style doubles must stay double, so that names like Niger pass; any letter may be stretched.
const stretchy = word => word.replace(/(.)\1*/g, (run, c) => `${c}{${run.length},}`)
const SLUR = new RegExp(`${ANYWHERE.map(stretchy).join('|')}|(?<![a-z])(?:${WHOLE.map(stretchy).join('|')})(?:s|z)?(?![a-z])`)

const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' }
const plain = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[013457@$]|!(?=[a-z])/g, c => SWAPS[c])
  .replace(/(?<![a-z])([a-z])[^a-z]+(?=[a-z](?![a-z]))/g, '$1') // "s p a c e d" letters
  .replace(/kill your ?self/g, 'killyourself')

export const isSafe = text => !LINK.test(text) && !EMAIL.test(text) && !PHONE.test(text) && !SLUR.test(plain(text))
