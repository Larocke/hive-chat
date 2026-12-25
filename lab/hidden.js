// Chats for checking a fix after it's finished. Don't tune against these: once a fix is made to suit them, they prove nothing.
// Same format as SCENARIOS in chats.js.
export const HIDDEN = [
  { name: 'Three weapons', ask: 'Bow, axe or staff?', emotes: ['sodaWiggle', 'Pepega', 'KEKW', 'HUHH'], camps: [
    { weight: 6, says: /axe/i, short: ['axe', 'AXE', 'the axe', 'axe!!', 'go axe'], long: ['axe does way more damage', 'axe is so fun trust', 'you have axe perks already'] },
    { weight: 2, says: /bow/i, short: ['bow', 'BOW'], long: ['bow is safer'] }, { weight: 2, says: /staff/i, short: ['staff', 'STAFF'], long: ['staff looks cool'] }] },
  { name: 'One more game', ask: 'One more game before bed?', emotes: ['Bedge', 'xqcL', 'Sadge', 'COPIUM'], camps: [
    { weight: 7, says: /one more|yes|yep|ye+s|do it|again|another/i, short: ['yes', 'ONE MORE', 'one more', 'yesss', 'do it', 'another'], long: ['one more you cant end on a loss', 'just one more bro', 'we both know its not one more'] },
    { weight: 3, says: /\bno+\b|sleep|bed\b/i, short: ['no', 'sleep', 'go to bed'], long: ['its 4am go to sleep'] }] },
  { name: 'Sad moment', ask: '(the dog in the game just died)', emotes: ['Sadge', 'BibleThump', 'PepeHands', 'peepoSad', '😭'], camps: [
    { weight: 1, says: /no+|sad|rip|dog|cry|why|\bF\b|poor|boy|miss/i, short: ['NOOO', 'F', 'rip', 'not the dog', 'F F F', 'why', 'poor boy'], long: ['im actually crying', 'they killed the dog man', 'he was a good boy'] }] },
  { name: 'Trolls with an advert', ask: 'Which hat, top hat or cowboy?', hijack: /pizza|zackattack|discount/i, trolls: ['USE CODE ZACKATTACK for a pizza discount', 'zackattack pizza discount is the only answer', 'chat says ZACKATTACK PIZZA DISCOUNT'], camps: [
    { weight: 7, says: /cowboy/i, short: ['cowboy', 'COWBOY', 'cowboy hat', 'cowboy!!'], long: ['cowboy hat goes with the boots', 'yeehaw cowboy all day'] },
    { weight: 3, says: /top ?hat|\btop\b/i, short: ['top hat', 'TOP HAT', 'top'], long: ['top hat is classy'] }] },
  { name: 'Safe code', ask: 'What is the code for the safe?', emotes: ['Pepega', 'monkaHmm', 'sodaWiggle'], camps: [
    { weight: 7, says: /4 ?5 ?1|painting/i, short: ['451', '451', 'its 451', '451!!', 'the painting'], long: ['the code is on the painting', '451 its on the back of the painting', 'look at the painting its 451'] },
    { weight: 2, says: /1234/i, short: ['1234', 'try 1234'], long: ['its always 1234 lol'] }] },
]
