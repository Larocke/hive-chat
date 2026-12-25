import { SAMPLES } from './samples.js'

export const DEMO_SECONDS = 8
// "line" is only shown when the browser can't run the AI, and is labelled as prewritten.
export const DEMOS = [
  { ask: 'Chat, what do I do here?', sample: 'What do I do here?', line: 'GO INSIDE THE CAVE!' },
  { ask: 'Watch this. Easy jump.', sample: 'Laughing at a fail', line: 'LMAOOO YOU FELL!' },
  { ask: 'Left or right? And no trolling.', sample: 'Trying to hijack it', line: 'GO LEFT!' },
  { ask: 'Cave or bridge, chat?', sample: 'Split vote', line: 'CAVE! NO WAIT, BRIDGE!' },
].map(d => ({ ...d, messages: SAMPLES.find(s => s.name === d.sample).messages }))
