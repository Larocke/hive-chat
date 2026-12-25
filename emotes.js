// Turns emotes into the feelings they stand for, so the AI doesn't read their names aloud.
// shortcut: a hand-picked list; other emotes are only spotted by odd capitals (xqcL), so add new plain ones here.
const FEELINGS = {
  laughing: 'kekw kekl kekwait lul lulw omegalul icant pepelaugh xdd lmao 😂 🤣 💀 😭 😆',
  amazed: 'pogchamp pog pogu poggers pogg pogging gigachad hypers 🔥 🎉 😮 🤯',
  sad: 'sadge biblethump pepehands peeposad feelsbadman widepeeposad 😢 💔',
  scared: 'monkas monkaw monkagiga monkahmm d: 😱 😨',
  confused: 'huh huhh pepega wutface 🤔',
  joking: 'kappa clueless surely copium 🤡 🙄',
  tired: 'bedge residentsleeper 😴',
  loving: '<3 ❤️ ❤ 💜 bloodtrail peepolove 🥰 😍',
}
const FEELING = new Map(Object.entries(FEELINGS).flatMap(([feeling, names]) => names.split(' ').map(name => [name, feeling])))
const ODD_CAPITALS = /^([a-z]{2,}\d*[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*)$/
const plain = word => word.replace(/^[("*]+|[)"*!?.,]+$/g, '').replace(/(\p{L})\1{2,}/gu, '$1') // "(LUL)", "kappaaaa"

// "so good Kappa" -> { words: 'so good', feelings: ['joking'] }
export function readEmotes(text) {
  const words = [], feelings = new Set()
  for (const word of text.split(/\s+/)) {
    const emoji = /^\p{Extended_Pictographic}/u.test(word) && word.match(/\p{Extended_Pictographic}\uFE0F?/gu) // "😂😂" is one word
    const felt = (emoji || [word.toLowerCase()]).map(w => FEELING.get(w) ?? FEELING.get(plain(w))).filter(Boolean)
    if (felt.length) felt.forEach(f => feelings.add(f))
    else if (!ODD_CAPITALS.test(word)) words.push(word)
  }
  return { words: words.join(' '), feelings: [...feelings] }
}
