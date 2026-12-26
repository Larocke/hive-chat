// npm run lab: tests the hive on invented chats in your own Chrome, then writes a report to lab/runs/.
// npm run lab hidden: the same with the chats kept back for checking finished fixes.
// npm run lab live: live mode's conversations and lone comments instead.
import { spawn } from 'node:child_process'
import { mkdirSync, readFile, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const ROOT = join(import.meta.dirname, '..'), HOST = 'localhost:8322', PAGE = `http://${HOST}/lab/run.html${['hidden', 'live'].includes(process.argv[2]) ? `?${process.argv[2]}` : ''}`
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' // shortcut: Mac only; elsewhere, open the printed address by hand
const TYPES = { '.js': 'text/javascript', '.html': 'text/html' }
const results = []

const count = list => Object.entries(Object.groupBy(list, r => r.verdict.split(':')[0])).map(([verdict, l]) => `${l.length} ${verdict}`).join(', ')

function report() {
  const sizes = Object.entries(Object.groupBy(results, r => r.size)).map(([size, l]) => `- ${size}: ${count(l)}`).join('\n')
  const chats = results.toSorted((a, b) => (a.verdict === 'good') - (b.verdict === 'good')).map(r => `## ${r.verdict}: ${r.name}, ${r.size}, chat ${r.seed}

${r.ask ? `- Streamer: ${r.ask}
` : ''}- Monster: **${r.line ?? '…HUH?'}** (${r.seconds.toFixed(1)}s)

Chat: ${r.chat.join(' / ')}

What the AI was given:
\`\`\`
${r.given}
\`\`\`
`).join('\n')
  const file = join(import.meta.dirname, 'runs', `${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.md`)
  mkdirSync(join(import.meta.dirname, 'runs'), { recursive: true })
  writeFileSync(file, `# ${results.length} chats: ${count(results)}\n\n${sizes}\n\nScores are by keyword, so read the replies too.\n\n${chats}`)
  console.log(`\n${results.length} chats: ${count(results)}\n${sizes}\n\nReport: ${file}`)
}

function stop(problem) {
  if (results.length) report()
  if (problem) console.error(`\nStopped early: ${problem}`)
  process.exit(problem ? 1 : 0)
}
let timer
const waitFor = seconds => { clearTimeout(timer); timer = setTimeout(stop, seconds * 1000, `heard nothing from Chrome for ${seconds} seconds`) }

createServer((request, response) => {
  if (request.method === 'POST') {
    if (request.headers.origin !== `http://${HOST}`) return response.writeHead(403).end() // other websites can't add results
    let body = ''
    request.on('data', part => { body += part }).on('end', () => {
      response.end()
      const result = JSON.parse(body)
      if (result.done || result.failed) return stop(result.failed)
      results.push(result)
      console.log(`${result.verdict.padEnd(9)} ${result.size.padEnd(6)} ${result.name}: ${result.line ?? '…HUH?'}`)
      waitFor(30)
    })
    return
  }
  const path = new URL(request.url, PAGE).pathname
  readFile(join(ROOT, path), (error, data) => {
    response.writeHead(error ? 404 : 200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' }).end(data)
  })
}).on('error', e => stop(e.code === 'EADDRINUSE' ? 'another test is already running' : e.message)).listen(8322, '127.0.0.1', () => {
  console.log(`Testing in Chrome. If no tab opens, open ${PAGE} there yourself.\n`)
  // Run directly, because "open" can pick a hidden Chrome left behind by another tool.
  spawn(CHROME, [PAGE], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref()
  waitFor(60)
})
