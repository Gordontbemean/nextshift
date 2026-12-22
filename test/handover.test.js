import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import cp from 'node:child_process'
import crypto from 'node:crypto'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'
import { preview } from '../src/preview.js'
import { command, describe, handOver, openAgain, startWorker, takeNotes, waitFor, work } from '../src/handover.js'
import { change, newId, checkId, keepChanged, language, ownFiles, readState, saveState, notesFiles, previewIsOn, setLanguage, setPreview, wasChanged } from '../src/store.js'
import { findProgram, openTerminal } from '../src/system.js'

let home, running
test.beforeEach(t => {
  home = fs.mkdtempSync(join(os.tmpdir(), 'nextshift & '))
  const old = new Map(['HOME', 'USERPROFILE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PATH'].map(k => [k, process.env[k]]))
  t.after(async () => {
    if (running) await Promise.allSettled([running])
    running = null
    for (const [k, v] of old) if (v == null) delete process.env[k]; else process.env[k] = v
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10 })
  })
  process.env.HOME = process.env.USERPROFILE = process.env.PATH = home
  delete process.env.CLAUDE_CONFIG_DIR
  delete process.env.CODEX_HOME
  assert.equal(os.homedir(), home)
})

const app = fileURLToPath(new URL('../bin/nextshift.js', import.meta.url))
const privateText = /HiddenRepo|PRIVATE_WORDS|OLD_LIMIT|ab987654/
const untouched = { notes: null, older: null }
let id, repo, root, file, calls, parts
test.beforeEach(() => {
  id = newId()
  root = join(home, '.nextshift')
  repo = join(home, 'HiddenRepo & Co')
  file = join(home, '.claude', 'projects', 'bucket', 'chat.jsonl')
  fs.mkdirSync(repo)
  fs.mkdirSync(join(file, '..'), { recursive: true })
  chat('some other ab987654')
  calls = []
  parts = { wait: 0, browser: url => calls.push(url), program: () => null, terminal: (...a) => calls.push(a) }
})
/** Two messages of the user. Together they are too long for one file. */
function chat(words) {
  const rows = ['OLD_LIMIT\r\nno commit', `PRIVATE_WORDS ${words}\r\n` + 'x'.repeat(199950)]
  fs.writeFileSync(file, rows.map((content, i) => JSON.stringify({
    cwd: repo, timestamp: new Date(1000 + i).toISOString(), type: 'user', origin: { kind: 'human' }, message: { content }
  })).join('\n') + '\n{')
}
function cli(...args) {
  const env = { HOME: home, USERPROFILE: home, PATH: home, SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home }
  const r = cp.spawnSync(process.execPath, [app, ...args], {
    cwd: repo, env, windowsHide: true, input: 'yes\n', encoding: 'utf8', timeout: 30_000
  })
  assert.ifError(r.error)
  assert.equal(r.stderr, '')
  const last = r.stdout.trimEnd().split(/\r?\n/).at(-1)
  assert.equal(r.status, ['FAILED', 'PROBLEMS'].includes(last) ? 1 : 0, r.stdout)
  return { last, out: r.stdout }
}
function request(url, path, body, overrides = {}) {
  const u = new URL(url)
  assert.equal(u.hostname, '127.0.0.1')
  const headers = { 'x-nextshift': u.hash.slice(1), ...overrides }
  if (body !== undefined) {
    headers.origin ??= u.origin
    headers['content-type'] ??= 'application/json'
  }
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: u.port, path, headers, agent: false,
      method: body === undefined ? 'GET' : 'POST' }, res => {
      let text = ''
      res.setEncoding('utf8').on('data', x => { text += x }).on('error', reject)
      res.on('end', () => resolve({ code: res.statusCode, headers: res.headers, text }))
    })
    req.on('error', reject).setTimeout(15_000, () => req.destroy(new Error('timeout')))
    req.end(JSON.stringify(body))
  })
}
async function page(t) {
  const p = await preview({ notes: 'PRIVATE_WORDS', older: 'OLD_LIMIT', project: repo }, { timeout: 30_000 })
  t.after(() => p.stop())
  return p
}
/** Like `start` in a terminal: the first state, and the rest in the same process. */
const run = (opts = {}) => {
  const number = newId()
  saveState(id, { to: opts.to ?? 'codex', asked: opts.project ?? null, status: 'starting', run: number, begun: true })
  return handOver({ id, run: number, cwd: repo, to: 'codex', timeout: 15_000, parts, ...opts })
}
async function live(opts) {
  let opened
  const link = new Promise(resolve => { opened = resolve })
  parts.browser = opened
  running = run(opts)
  const done = running
  const url = await Promise.race([link, done.then(s => { throw new Error('no preview: ' + s) })])
  return { url, done }
}
function privateState(status, last) {
  const s = readState(id), output = describe(id, s, app)
  assert.equal(s.status, status)
  assert.equal(output[0], last)
  assert.doesNotMatch(JSON.stringify([s, output, calls]), privateText)
  assert.ok(!fs.existsSync(join(root, 'notes')))
  assert.throws(() => takeNotes(id), e => !privateText.test(e.message))
}
test('HTML has no payload or secret, rejects wrong Host, token, origin and malformed decisions', async t => {
  const { url } = await page(t)
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/#[\w-]+$/)
  const html = await request(url, '/', undefined, { 'x-nextshift': '' })
  assert.equal(html.code, 200)
  assert.doesNotMatch(html.text, privateText)
  assert.ok(!html.text.includes(new URL(url).hash.slice(1)))
  assert.match(html.headers['content-security-policy'], /default-src 'none'/)
  for (const name of ['notes', 'older']) assert.match(html.text, new RegExp('<textarea id="' + name + '"'))
  for (const headers of [{ host: 'wrong.invalid' }, { 'x-nextshift': '' }, { 'x-nextshift': 'wrong' }]) {
    const r = await request(url, '/data', undefined, headers)
    assert.equal(r.code, 403)
    assert.doesNotMatch(r.text, privateText)
    assert.equal((await request(url, '/share', untouched, headers)).code, 403)
  }
  for (const path of ['/share', '/cancel']) for (const origin of ['', 'https://wrong.invalid'])
    assert.equal((await request(url, path, untouched, { origin })).code, 403)
  assert.equal((await request(url, '/share', untouched, { 'content-type': 'text/plain' })).code, 403)
  assert.equal((await request(url, '/share', { notes: 1 })).code, 400)
  assert.equal((await request(url, '/data')).code, 200)
})
test('when the first preview status cannot be written, the page and worker fail cleanly', async t => {
  const { url, done } = await live()
  const rename = fs.renameSync
  let fail = true
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (fail && to === join(root, 'state', id + '.json')) {
      fail = false
      throw Object.assign(new Error('PRIVATE_WORDS'), { code: 'EIO' })
    }
    return rename(from, to)
  })
  const response = await request(url, '/data')
  assert.equal(response.code, 500)
  assert.doesNotMatch(response.text, privateText)
  assert.equal(await done, 'failed')
  privateState('failed', 'FAILED')
  assert.match(readState(id).why, /EIO/)
})
test('a decision closes the preview immediately, even before the reply has drained', async t => {
  const { url, decision } = await page(t)
  assert.equal((await request(url, '/cancel', {})).code, 200)
  const result = await request(url, '/data').catch(() => null)
  if (result) {
    assert.equal(result.code, 409)
    assert.doesNotMatch(result.text, privateText)
  }
  assert.equal((await decision).answer, 'cancel')
})
test('reject a foreign Origin on the data read too', async t => {
  const { url } = await page(t)
  const r = await request(url, '/data', undefined, { origin: 'https://wrong.invalid' })
  assert.deepEqual([r.code, privateText.test(r.text)], [403, false])
})
test('exactly one competing decision wins, including an empty edit', async t => {
  const { url, decision } = await page(t)
  const replies = await Promise.all([request(url, '/share', { notes: '', older: 'new' }), request(url, '/cancel', {})])
  assert.deepEqual(replies.map(r => r.code).sort(), [200, 409])
  assert.deepEqual(await decision, replies[0].code === 200 ? { answer: 'share', notes: '', older: 'new' } : { answer: 'cancel' })
})
test('nothing reaches the AI or notes directory before consent or after cancel', async () => {
  const { url, done } = await live()
  privateState('unseen', 'WAITING')
  assert.equal((await request(url, '/data')).code, 200)
  privateState('asking', 'WAITING')
  assert.equal((await waitFor(id, 0)).status, 'asking')
  const denied = cli('notes', id)
  assert.equal(denied.last, 'FAILED')
  assert.doesNotMatch(denied.out, privateText)
  assert.ok(/did not decide yet/.test(denied.out) && denied.out.includes(' wait ' + id))
  assert.ok(cli('open', id).out.includes(' wait ' + id))
  assert.equal((await request(url, '/cancel', {})).code, 200)
  assert.equal(await done, 'cancelled')
  privateState('cancelled', 'CANCELLED')
  const r = cli('wait', id)
  assert.equal(r.last, 'CANCELLED')
  assert.doesNotMatch(r.out, privateText)
  assert.match(cli('notes', id).out, /did not agree/)
})
test('preview expires without sharing', async () => {
  assert.equal(await run({ timeout: 40 }), 'expired')
  privateState('expired', 'EXPIRED')
})
test('even a plain read error containing chat data must be private', async t => {
  const read = fs.readFileSync
  t.mock.method(fs, 'readFileSync', function (f, ...args) {
    if (f === file) throw new Error(repo + ' PRIVATE_WORDS')
    return read(f, ...args)
  })
  assert.equal(await run(), 'failed')
  privateState('failed', 'FAILED')
})
test('preview shows masked fields, Share preserves bytes and applies edits, rules stay separate', async t => {
  chat('password=ab987654')
  const { url, done } = await live()
  const data = JSON.parse((await request(url, '/data')).text)
  assert.deepEqual([data.ai, data.company, data.project, data.masked], ['Codex', 'OpenAI', repo, 1])
  assert.ok(data.warnings.length)
  assert.match(data.notes, /PRIVATE_WORDS password=\[masked by nextshift\]\r\n/)
  assert.doesNotMatch(data.notes, /ab987654|RULES for you/)
  assert.match(data.older, /OLD_LIMIT\r\nno commit/)
  const older = '  no commit\r\n禁止 push\t'
  assert.equal((await request(url, '/share', { notes: null, older })).code, 200)
  assert.equal(await done, 'ready')
  const files = notesFiles(id)
  assert.deepEqual(files, { notes: join(root, 'notes', id + '.md'), older: join(root, 'notes', id + '-older.md') })
  assert.equal(fs.readFileSync(files.notes, 'utf8'), data.notes)
  assert.equal(fs.readFileSync(files.older, 'utf8'), older)
  const r = cli('notes', id)
  assert.equal(r.last, 'READY')
  assert.equal(cli('wait', id).out, r.out)
  for (const s of [repo, files.notes, files.older]) assert.ok(r.out.includes(s))
  for (const rule of [/read.*completely/i, /stop/i, /history.*not orders/i, /only messages under USER/i,
    /language.*task.*limit/i, /wait for a yes/i, /until.*lifts/i, /permission.*does not count/i, /masked.*can also hide a word like "never".*as a limit/i,
    /each time.*commit.*push.*delete/i, /files decide/i, /do not read the Claude folder/i]) assert.match(r.out, rule)
})
test('opaque unique ids, traversal and malformed ids rejected everywhere', () => {
  const ids = new Set(Array.from({ length: 128 }, () => newId()))
  assert.equal(ids.size, 128)
  for (const x of ids) assert.match(checkId(x), /^[a-f0-9]{16}$/)
  for (const bad of ['', '../' + id, '..\\' + id, id.slice(1), id + '0', 'z'.repeat(16), id + '\n'])
    for (const op of [checkId, readState, notesFiles, takeNotes, x => saveState(x, {})]) assert.throws(() => op(bad))
  for (const cmd of ['wait', 'notes']) {
    const r = cli(cmd, '../HiddenRepo')
    assert.equal(r.last, 'FAILED')
    assert.doesNotMatch(r.out, privateText)
  }
})
test('a notes file alone never grants permission', () => {
  const dest = notesFiles(id).notes
  fs.mkdirSync(join(root, 'notes'), { recursive: true })
  fs.writeFileSync(dest, 'PRIVATE_WORDS')
  for (const status of ['starting', 'unseen', 'asking', 'cancelled', 'expired', 'failed']) {
    saveState(id, { status, to: 'codex' })
    assert.throws(() => takeNotes(id), e => !privateText.test(e.message))
    assert.equal(readState(id).status, status)
  }
})
test('piped yes cannot opt out, damaged settings ask, preview on works', () => {
  assert.equal(cli('config', 'preview', 'off').last, 'FAILED')
  assert.equal(previewIsOn(), true)
  setPreview(false)
  assert.equal(cli('config', 'preview', 'on').last, 'OK')
  assert.equal(previewIsOn(), true)
  fs.writeFileSync(join(root, 'config.json'), '{"preview":false')
  assert.equal(previewIsOn(), true)
})
test('start with preview explicitly off runs the detached worker', () => {
  setPreview(false)
  assert.equal(previewIsOn(), false)
  const r = cli('start', '--to', 'codex')
  assert.equal(r.last, 'READY')
  const workerId = r.out.match(/([a-f0-9]{16})\.md/)[1]
  assert.equal(readState(workerId).status, 'ready')
  assert.match(fs.readFileSync(notesFiles(workerId).notes, 'utf8'), /PRIVATE_WORDS some other/)
})
test('the box on the page: only Share turns the page off, and then the next takeover in the project has none', async () => {
  let { url, done } = await live()
  assert.equal(typeof JSON.parse((await request(url, '/data')).text).back, 'string')
  assert.equal((await request(url, '/cancel', { skip: true })).code, 200)
  assert.equal(await done, 'cancelled')
  assert.equal(previewIsOn(), true)
  for (const skip of [undefined, false]) {
    id = newId();
    ({ url, done } = await live())
    const r = await request(url, '/share', { ...untouched, skip })
    assert.deepEqual([r.code, await done, previewIsOn()], [200, 'ready', true])
  }
  id = newId();
  ({ url, done } = await live())
  for (const skip of ['yes', 1, null, {}]) assert.equal((await request(url, '/share', { ...untouched, skip })).code, 400)
  assert.equal(previewIsOn(), true)
  const r = await request(url, '/share', { ...untouched, skip: true })
  assert.deepEqual([r.code, await done, previewIsOn()], [202, 'ready', false]) // 202 tells the page that it is off now
  id = newId()
  parts.browser = link => calls.push(link)
  assert.equal(await run(), 'ready')
  assert.deepEqual(calls, [])
  assert.match(fs.readFileSync(notesFiles(id).notes, 'utf8'), /PRIVATE_WORDS some other/)
})
test('the page is off, but the project is only a guess: the page opens and nothing is shared before the yes', async () => {
  setPreview(false)
  const cwd = join(home, 'elsewhere')
  fs.mkdirSync(cwd)
  const { url, done } = await live({ cwd })
  const data = JSON.parse((await request(url, '/data')).text)
  assert.match(data.warnings.join('\n'), /had to guess[\s\S]*turned this page off/)
  assert.equal(data.back, null) // it is off already: no box
  privateState('asking', 'WAITING')
  assert.equal((await request(url, '/cancel', {})).code, 200)
  assert.equal(await done, 'cancelled')
  assert.ok(!fs.existsSync(join(root, 'notes')))
  // The user named the project: no page.
  id = newId()
  parts.browser = link => calls.push(link)
  assert.equal(await run({ cwd, project: 'HiddenRepo & Co' }), 'manual')
  assert.deepEqual(calls, [])
})
test('the page is on and the project is a guess: the page says it', async () => {
  const cwd = join(home, 'elsewhere')
  fs.mkdirSync(cwd)
  const { url, done } = await live({ cwd })
  const { warnings } = JSON.parse((await request(url, '/data')).text)
  assert.match(warnings.join('\n'), /had to guess/)
  assert.doesNotMatch(warnings.join('\n'), /turned this page off/)
  await request(url, '/cancel', {})
  assert.equal(await done, 'cancelled')
})
test('the page is off: it opens when another project begins in between, or the chat has words from two projects', async () => {
  setPreview(false)
  const inner = join(repo, 'public'), other = join(home, 'OtherRepo')
  fs.mkdirSync(join(inner, '.git'), { recursive: true })
  fs.mkdirSync(other)
  for (const [cwd, reason] of [[inner, /had to guess/], [repo, /OtherRepo/]]) {
    if (cwd === repo) fs.appendFileSync(file, '\n' + [other, repo].map((cwd, i) => JSON.stringify({ cwd, timestamp: new Date(5000 + i).toISOString(), type: 'user', origin: { kind: 'human' }, message: { content: 'PRIVATE_WORDS' } })).join('\n'))
    id = newId()
    const { url, done } = await live({ cwd }), { warnings } = JSON.parse((await request(url, '/data')).text)
    assert.match(warnings[0], reason)
    assert.match(warnings[1], /turned this page off/)
    privateState('asking', 'WAITING')
    await request(url, '/cancel', {})
    assert.equal(await done, 'cancelled')
  }
})
test('the page is off: it opens when the text speaks of a password', async () => {
  setPreview(false)
  assert.equal(await run(), 'ready')
  fs.appendFileSync(file, '\n' + JSON.stringify({ cwd: repo, timestamp: new Date(9000).toISOString(), type: 'user', origin: { kind: 'human' }, message: { content: '密码是“Summer！2026”，不要提交' } }))
  id = newId()
  const { url, done } = await live(), { warnings, notes } = JSON.parse((await request(url, '/data')).text)
  assert.match(warnings.join('\n'), /speaks of a password or a key[\s\S]*turned this page off/)
  assert.ok(notes.includes('密码是[masked by nextshift]，不要提交'))
  await request(url, '/cancel', {})
  assert.equal(await done, 'cancelled')
  assert.ok(!fs.existsSync(notesFiles(id).notes))
})
test('settings that cannot be read: the page opens, and nothing of them gets lost', t => {
  setLanguage('zh')
  setPreview(false)
  keepChanged('/a/one.jsonl')
  keepChanged('/b/two.jsonl')
  assert.deepEqual(['one', 'two', 'three'].map(x => wasChanged(`/c/${x}.jsonl`)), [true, true, false])
  const read = fs.readFileSync
  let times = 2, code = 'EBUSY'
  t.mock.method(fs, 'readFileSync', (f, ...x) => {
    if (String(f).endsWith('config.json') && times-- > 0) throw Object.assign(new Error('in use'), { code })
    return read(f, ...x)
  })
  setPreview(false) // it tries again
  assert.deepEqual([language(), previewIsOn()], ['zh', false])
  times = Infinity
  code = 'EIO'
  assert.deepEqual([previewIsOn(), language()], [true, 'en'])
  assert.throws(() => setPreview(false), { code })
  times = 0
  assert.deepEqual([language(), previewIsOn()], ['zh', false])
})
test('text that the user changed comes back only with a new look at the page, also when it is off', async () => {
  let { url, done } = await live()
  const r = await request(url, '/share', { notes: 'without the name', older: null, skip: true })
  assert.deepEqual([r.code, await done, previewIsOn()], [202, 'ready', false])
  for (const to of ['agy', 'codex']) {
    id = newId();
    ({ url, done } = await live({ to }))
    const { warnings, notes } = JSON.parse((await request(url, '/data')).text)
    assert.match(warnings.join('\n'), /changed the text of this chat[\s\S]*turned this page off/)
    assert.match(notes, /PRIVATE_WORDS/)
    await request(url, '/cancel', {})
    assert.equal(await done, 'cancelled')
    assert.ok(!fs.existsSync(notesFiles(id).notes))
  }
})
test('a change of the text that cannot be remembered: nothing is shared', async () => {
  fs.mkdirSync(root)
  fs.writeFileSync(join(root, 'changed'), 'in the way')
  const { url, done } = await live()
  assert.equal((await request(url, '/share', { notes: 'x', older: null })).code, 500)
  assert.equal(await done, 'failed')
  privateState('failed', 'FAILED')
})
test('the box cannot be saved: the notes are shared, and the page does not say that it is off', async () => {
  fs.mkdirSync(join(root, 'config.json'), { recursive: true })
  const { url, done } = await live()
  const r = await request(url, '/share', { ...untouched, skip: true })
  assert.deepEqual([r.code, await done, previewIsOn()], [200, 'ready', true])
})
test('start prints its id even when the worker cannot find the requested project', () => {
  setPreview(false)
  assert.equal(previewIsOn(), false)
  const r = cli('start', '--to', 'agy', '--project', 'HiddenRepoMissing')
  assert.equal(r.last, 'FAILED')
  assert.doesNotMatch(r.out, privateText)
  assert.match(r.out, /\b[a-f0-9]{16}\b/)
})
for (const to of ['agy', 'codex']) test(to + ' gets a fixed prompt and only fetch changes WINDOW to OPENED', async () => {
  setPreview(false)
  const exe = join(home, 'tools & more', to + '.exe')
  parts.program = name => { calls.push(name); return exe }
  const opts = to === 'agy' ? { cwd: home, project: 'HiddenRepo & Co' } : { newWindow: true }
  assert.equal(await run({ ...opts, to }), 'window')
  const prompt = calls[1][1].at(-1)
  assert.ok(prompt.includes('notes ' + id))
  assert.match(prompt, /^[\w .:,-]+$/)
  assert.doesNotMatch(prompt, privateText)
  assert.deepEqual(calls, [to, [exe, to === 'agy' ? ['-i', prompt] : [prompt], repo]])
  assert.equal(describe(id, readState(id), app)[0], 'WINDOW')
  assert.ok(describe(id, readState(id), app)[1].includes(command(app) + ' open ' + id + '\n'))
  assert.ok(takeNotes(id).includes(repo))
  assert.equal(describe(id, readState(id), app)[0], 'OPENED')
  const prior = id
  id = newId()
  calls.length = 0
  parts.terminal = (file, args) => { calls.push(args); takeNotes(id); return true }
  assert.equal(await run({ to, newWindow: true }), 'opened')
  assert.equal(calls[1].at(-1), prompt.replaceAll(prior, id))
})
test('no executable means MANUAL with the project and the notes command', async () => {
  setPreview(false)
  assert.equal(await run({ cwd: home, project: 'HiddenRepo & Co' }), 'manual')
  const [last, msg] = describe(id, readState(id), app)
  assert.equal(last, 'MANUAL')
  assert.ok(msg.includes(repo) && msg.includes('nextshift notes ' + id))
})
// On Windows, Antigravity ends every process of a command as soon as the command is over. So the system starts the second process there.
const onWindows = process.platform === 'win32', words = line => [...line.matchAll(/"([^"]*)"/g)].map(m => m[1]), jobOf = line => words(line).slice(-2)
/** Writes a state for a second process that the test plays itself, and returns its number. */
const waiting = (id, s) => { const run = newId(); saveState(id, { to: 'codex', ...s, run, begun: false }); return run }
const begin = id => waiting(id, { asked: null, status: 'starting', job: { cwd: repo, newWindow: true } }), again = id => waiting(id, { ...readState(id), status: 'opening', job: { again: true } })
const silent = id => { const old = new Date(Date.now() - 200_000); fs.utimesSync(join(root, 'state', id + '.json'), old, old) }
test('Antigravity on Windows: the system starts the second process, and its command line holds nothing of the user', async () => {
  const lines = [], apart = async line => { lines.push(line); return true }, job = { to: 'agy', project: 'HiddenRepoMissing "x" & 中文 %PATH%', cwd: repo, newWindow: true }
  const one = await startWorker(app, job, apart)
  if (!onWindows) return assert.deepEqual(lines, [])
  const s = readState(one)
  assert.deepEqual(words(lines[0]), [process.execPath, app, 'worker', one, s.run])
  assert.deepEqual([s.status, s.asked, s.job], ['starting', job.project, { cwd: repo, newWindow: true }])
  const other = await waitFor(await startWorker(app, { ...job, to: 'codex', project: 'HiddenRepoMissing' }, apart), 15_000)
  assert.deepEqual([lines.length, other.status], [1, 'failed'])
})
if (onWindows) test('the system starts nothing: the AI hears what the user can do, and a process that comes late does nothing', async () => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  let late
  const one = await startWorker(app, { to: 'agy', project: 'HiddenRepo & Co', cwd: repo, newWindow: true }, async line => { late = jobOf(line); return false }), s = readState(one)
  assert.equal(describe(one, s, app)[0], 'FAILED')
  assert.ok(s.why.includes(command(app) + " start --to agy --project 'HiddenRepo & Co'"))
  await work(...late, parts)
  assert.deepEqual([readState(one), calls, fs.existsSync(join(root, 'notes'))], [s, [], false])
  assert.equal(await run({ to: 'agy' }), 'ready')
  assert.equal((await openAgain(id, { apart: async line => { late = jobOf(line); return false } })).status, 'manual')
  await work(...late, parts)
  assert.deepEqual([readState(id).status, calls], ['manual', []])
})
if (onWindows) test('the system gave no answer in time, but the second process is at work: nobody says that it failed', async () => {
  setPreview(false)
  const one = await startWorker(app, { to: 'agy', project: null, cwd: repo }, async line => { await work(...jobOf(line), parts); return false })
  assert.equal(readState(one).status, 'ready')
  parts.program = () => join(home, 'fake')
  parts.terminal = () => { takeNotes(one); return true }
  assert.equal((await openAgain(one, { apart: async line => { await work(...jobOf(line), parts); return false } })).status, 'opened')
})
if (onWindows) test('uninstall while the system starts the second process: nothing comes back', async () => {
  const away = async () => { fs.rmSync(root, { recursive: true }); return false }
  assert.equal(await waitFor(await startWorker(app, { to: 'agy', project: null, cwd: repo }, away)), null)
  setPreview(false)
  assert.equal(await run({ to: 'agy' }), 'ready')
  assert.equal(await openAgain(id, { apart: away }), null)
  assert.ok(!fs.existsSync(root))
})
if (onWindows) test('open ID: the older window takes the notes in between, or a second open ID is faster', async () => {
  setPreview(false)
  assert.equal(await run({ to: 'agy' }), 'ready')
  parts.program = () => join(home, 'fake')
  parts.terminal = () => { calls.push('window'); takeNotes(id); return true }
  // The new window opens all the same: the user asked for it. No chat is looked for again.
  assert.equal((await openAgain(id, { apart: async line => { takeNotes(id); fs.rmSync(file); await work(...jobOf(line), parts); return true } })).status, 'opened')
  assert.deepEqual(calls, ['window'])
  const first = await openAgain(id, { apart: async slow => {
    const second = await openAgain(id, { apart: async line => { await work(...jobOf(line), parts); return true } })
    assert.equal(second.status, 'opened')
    await work(...jobOf(slow), parts)
    return false
  } })
  assert.deepEqual([first.status, calls], ['opened', ['window', 'window']])
})
test('a number is good for one process: no second window, no second page', async () => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  let number = begin(id)
  await Promise.all([work(id, number, parts), work(id, number, parts), work(id, newId(), parts)])
  assert.equal(calls.length, 1)
  number = again(id)
  await Promise.all([work(id, number, parts), work(id, number, parts), work(id, newId(), parts)])
  assert.equal(calls.length, 2)
  await work(newId(), number, parts) // taken out meanwhile
  assert.equal(calls.length, 2)
})
test('many processes at the same moment: each state is changed by one after the other, and nothing gets lost', async () => {
  const script = join(home, 'many.mjs'), n = 5, times = 40
  saveState(id, { to: 'codex', status: 'starting', run: 'x', count: 0, first: 0 })
  fs.writeFileSync(script, `import { change } from ${JSON.stringify(new URL('../src/store.js', import.meta.url).href)}
const [id, start] = process.argv.slice(2)
while (Date.now() < +start);
change(id, s => (s.begun ? null : { ...s, begun: true, first: s.first + 1 }))
for (let i = 0; i < ${times}; i++) change(id, s => ({ ...s, count: s.count + 1 }))`)
  const start = String(Date.now() + 1500), codes = await Promise.all(Array.from({ length: n }, () => new Promise(r => cp.spawn(process.execPath, [script, id, start], { env: process.env, windowsHide: true, stdio: 'inherit' }).once('close', r))))
  assert.deepEqual([codes, readState(id).first, readState(id).count], [Array(n).fill(0), 1, n * times])
  assert.deepEqual(fs.readdirSync(join(root, 'state')), [id + '.json'])
})
test('what the AI was told stays true: a process that comes late does nothing', async () => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  assert.equal(await run(), 'ready')
  const one = newId(), first = begin(one), second = again(id)
  silent(one); silent(id)
  assert.deepEqual((await Promise.all([one, id].map(x => waitFor(x, 0)))).map(s => s.status), ['failed', 'manual'])
  await Promise.all([work(one, first, parts), work(id, second, parts)])
  assert.deepEqual([readState(one).status, readState(id).status, calls], ['failed', 'manual', []])
  assert.ok(!fs.existsSync(notesFiles(one).notes))
})
test('what the AI was told stays true: a process that slept between the yes and the window opens none', async t => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  const number = begin(id), real = fs.renameSync
  t.mock.method(fs, 'renameSync', (from, to) => {
    real(from, to)
    const s = to.endsWith(id + '.json') && JSON.parse(fs.readFileSync(to, 'utf8'))
    if (s?.status === 'shared') fs.writeFileSync(to, JSON.stringify({ ...s, run: null, status: 'manual' })) // like giveUp()
  })
  await work(id, number, parts)
  assert.deepEqual([readState(id).status, calls], ['manual', []])
})
test('a process that slept does not write over what another one said in the meantime', async () => {
  const number = begin(id)
  change(id, s => ({ ...s, begun: true, status: 'asking' }))
  silent(id)
  // The worker wakes up while the other command waits a moment longer.
  const waiter = waitFor(id, 0)
  await new Promise(r => setTimeout(r, 1000))
  change(id, s => (s.run === number ? { ...s, status: 'ready' } : null))
  assert.equal((await waiter).status, 'ready')
  assert.equal(readState(id).status, 'ready')
})
test('in a sandbox nothing can be written: then the text claims nothing about later', async t => {
  const open = fs.openSync
  t.mock.method(fs, 'openSync', (file, ...more) => { if (String(file).endsWith('.lock')) throw Object.assign(new Error('x'), { code: 'EROFS' }); return open(file, ...more) })
  const last = async (status, begun) => { saveState(id, { to: 'codex', status, project: repo, run: 'x', begun }); silent(id); return describe(id, await waitFor(id, 0), app) }
  const [before, after] = [await last('asking', true), await last('opening', false)]
  assert.deepEqual([before[0], after[0]], ['FAILED', 'MANUAL'])
  assert.match(before[1], /Nothing was shared until now/)
  assert.match(after[1], /If a new window is open in the project, the work goes on there/)
})
test('what the AI was told stays true: a page that is still open closes, and Share does nothing', async () => {
  const { url, done } = await live()
  saveState(id, { to: 'codex', status: 'failed', why: 'x' })
  const r = await request(url, '/share', untouched).catch(() => null)
  assert.ok(!r || r.code === 500)
  assert.equal(await done, 'cancelled')
  await assert.rejects(request(url, '/data'))
  assert.equal(readState(id).why, 'x')
  assert.ok(!fs.existsSync(join(root, 'notes')) || !fs.readdirSync(join(root, 'notes')).length)
})
/** One number for a whole environment, so that no test writes down what is in it. PowerShell itself changes the three names. */
const sum = env => crypto.createHash('sha256').update(JSON.stringify(Object.entries(env).filter(([k]) => !/^(PATHEXT|PSModulePath|__COMPAT_LAYER)$/i.test(k)).sort((a, b) => (a[0] < b[0] ? -1 : 1)))).digest('hex')
if (onWindows) test('what the system starts gets the whole environment, and lives on when the command that asked for it is ended with all its processes', async t => {
  const out = join(home, 'out 中文 & é.json'), show = join(home, 'show.mjs'), ask = join(home, 'ask.mjs')
  fs.writeFileSync(show, `import crypto from 'node:crypto'\nimport fs from 'node:fs'\nconst sum = ${sum}, file = process.argv[2]\nsetTimeout(() => { fs.writeFileSync(file + '.new', JSON.stringify({ sum: sum(process.env), words: process.env.TEST_WORDS, cwd: process.cwd() })); fs.renameSync(file + '.new', file) }, 1500)`)
  fs.writeFileSync(ask, `import { startApart } from ${JSON.stringify(new URL('../src/system.js', import.meta.url).href)}\nconsole.log(await startApart(process.env.TEST_LINE)); setTimeout(() => {}, 30_000)`)
  const env = { ...process.env, USERPROFILE: home, HOME: home, TEST_LINE: `"${process.execPath}" "${show}" "${out}"`, TEST_WORDS: '中文 é "a" %PATH% & | 100% $x `y`', TEST_LINES: 'a\r\nb', Keys: 'x', Count: '0' }
  const child = cp.spawn(process.execPath, [ask], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] }), ended = new Promise(r => child.once('exit', r))
  t.after(() => child.kill())
  assert.equal(String(await new Promise(r => child.stdout.once('data', r))).trim(), 'true')
  assert.equal(cp.spawnSync(join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true }).status, 0)
  await ended
  assert.ok(!fs.existsSync(out))
  for (let n = 0; n < 100 && !fs.existsSync(out); n++) await new Promise(r => setTimeout(r, 100))
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { sum: sum(env), words: env.TEST_WORDS, cwd: home })
})
test('uninstall during window launch must not recreate state', async () => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  parts.terminal = () => { fs.rmSync(root, { recursive: true }); return true }
  await run({ newWindow: true })
  assert.ok(!fs.existsSync(root))
})
/** Use a minimised window by default. For unattended local checks, start the same cmd in the background. */
const quietly = t => {
  const real = cp.spawn, how = process.env.NEXTSHIFT_TEST_NO_WINDOW === '1' ? '/b' : '/min'
  t.mock.method(cp, 'spawn', (program, args, options) => real(program, args.map(x => String(x).replace('start "nextshift" cmd', 'start "nextshift" ' + how + ' cmd')), options))
  syncBuiltinESMExports()
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports() })
}
if (onWindows) test('Windows cmd: paths with & ( ) ^ and spaces, plain words, the folder, a clean environment', async t => {
  quietly(t)
  const tools = join(home, 'A & B (1)^'), folder = join(home, 'my project & 100% (a)!'), exe = join(tools, 'codex.cmd'), out = join(tools, 'out.txt')
  for (const d of [tools, folder]) fs.mkdirSync(d)
  fs.writeFileSync(exe, '@echo off\r\n>"%~dp0out.tmp" echo %*\r\n>>"%~dp0out.tmp" set\r\n>>"%~dp0out.tmp" dir /b\r\nren "%~dp0out.tmp" out.txt\r\nexit\r\n')
  fs.writeFileSync(join(folder, 'codex.cmd'), '@echo off\r\n>"%~dp0wrong.txt" echo x\r\nexit\r\n')
  process.env.PATH = [folder.slice(home.length + 1), tools].join(';')
  process.env.CODEX_TEST = 'x'
  try {
    assert.equal(findProgram('codex'), exe)
    assert.equal(await openTerminal(exe, ['-i', 'notes ' + id + ', and follow.'], folder), true)
    for (let n = 0; n < 60 && !fs.existsSync(out); n++) await new Promise(r => setTimeout(r, 100))
    const text = fs.readFileSync(out, 'utf8')
    assert.equal(text.split('\r\n')[0], '-i "notes ' + id + ', and follow."')
    assert.match(text, /^codex\.cmd\r$/m) // the list of the current folder
    assert.doesNotMatch(text, /^CODEX_TEST=/m)
    assert.ok(!fs.existsSync(join(folder, 'wrong.txt')))
    await new Promise(r => setTimeout(r, 300)) // the window closes itself
  } finally { delete process.env.CODEX_TEST }
  await assert.rejects(openTerminal(exe, ['a" & calc'], folder))
  assert.equal(await openTerminal(join(home, 'a%b', 'codex.exe'), ['x'], folder), false)
})
test('the page says shared only after the notes are saved; a failed save leaves nothing', async t => {
  const { url, done } = await live()
  const write = fs.writeFileSync
  t.mock.method(fs, 'writeFileSync', (f, ...args) => {
    if (String(f).includes(id + '.md')) throw Object.assign(new Error(repo), { code: 'ENOSPC' })
    return write(f, ...args)
  })
  assert.equal((await request(url, '/share', untouched)).code, 500)
  assert.equal(await done, 'failed')
  const s = readState(id)
  assert.match(s.why, /ENOSPC.*Nothing was shared/)
  assert.doesNotMatch(JSON.stringify(s), privateText)
  assert.deepEqual(fs.readdirSync(join(root, 'notes')), [])
})
test('open ID uses the agreed notes again, not the chat', async () => {
  const { url, done } = await live()
  await request(url, '/share', { notes: 'only this', older: '' })
  assert.equal(await done, 'ready')
  assert.deepEqual(fs.readdirSync(join(root, 'notes')), [id + '.md'])
  fs.rmSync(file)
  const s = await openAgain(id, { wait: 0, program: () => join(home, 'codex.exe'), terminal: (...a) => { calls.push(a); return true } })
  assert.equal(s.status, 'window')
  assert.equal(calls.at(-1)[2], repo)
  assert.equal(fs.readFileSync(notesFiles(id).notes, 'utf8'), 'only this')
  saveState(id, { to: 'codex', status: 'asking' })
  await assert.rejects(openAgain(id, {}))
})
test('READY only with all files, in the order older, then newer', async () => {
  setPreview(false)
  assert.equal(await run(), 'ready')
  const files = notesFiles(id), text = describe(id, readState(id), app)[1]
  assert.ok(text.indexOf(files.older) > 0 && text.indexOf(files.older) < text.indexOf(files.notes))
  fs.rmSync(files.older)
  assert.equal(describe(id, readState(id), app)[0], 'FAILED')
  assert.throws(() => takeNotes(id))
})
test('a worker that died: before the yes FAILED, after the yes never "nothing was shared"', async () => {
  const old = new Date(Date.now() - 200_000)
  for (const [status, last] of [['asking', 'FAILED'], ['shared', 'MANUAL'], ['opening', 'MANUAL']]) {
    saveState(id, { to: 'codex', status, project: repo, begun: status !== 'opening' })
    fs.utimesSync(join(root, 'state', id + '.json'), old, old)
    const [got, text] = describe(id, await waitFor(id, 0), app)
    assert.equal(got, last)
    assert.doesNotMatch(text, /nothing was shared/i)
  }
})
test('uninstall before the worker begins: it writes nothing', async () => {
  assert.equal(await handOver({ id, run: newId(), cwd: repo, to: 'codex', parts }), 'cancelled')
  assert.ok(!fs.existsSync(root))
})
test('the way without a page keeps the project that the AI named, as literal text', () => {
  const s = { to: 'codex', status: 'unseen', asked: "logs$HOME's John’s" }
  assert.ok(describe(id, s, app)[1].includes(process.platform === 'win32' ? "--project 'logs$HOME''s John’’s'" : "--project 'logs$HOME'\\''s John’s'"))
  assert.equal(command('C:/a$b/x.js'), "node 'C:/a$b/x.js'")
})
test('a path with something like a password is named on the page', async () => {
  const cwd = join(home, 'password=project991')
  fs.mkdirSync(cwd)
  fs.writeFileSync(file, JSON.stringify({ cwd, timestamp: '2026-01-01T00:00:00Z', type: 'user', origin: { kind: 'human' }, message: { content: 'go' } }))
  const { url } = await live()
  const { warnings, notes } = JSON.parse((await request(url, '/data')).text)
  assert.ok(warnings.some(w => w.includes('path')))
  assert.doesNotMatch(notes, /project991/)
  await request(url, '/cancel', {})
})
test('old notes go away at the next handover, other files stay', async () => {
  const old = new Date(Date.now() - 8 * 86400_000), folder = join(root, 'notes')
  fs.mkdirSync(folder, { recursive: true })
  saveState('0123456789abcdef', { to: 'codex', status: 'ready' })
  fs.utimesSync(join(root, 'state', '0123456789abcdef.json'), old, old)
  for (const f of ['0123456789abcdef.md', '0123456789abcdef-older.md', '2026122210300000.md']) { fs.writeFileSync(join(folder, f), ''); fs.utimesSync(join(folder, f), old, old) }
  setPreview(false)
  await run()
  assert.deepEqual(fs.readdirSync(folder).filter(f => /^(0123456789abcdef|2026122210300000)/.test(f)), ['2026122210300000.md'])
  assert.ok(!fs.existsSync(join(root, 'state', '0123456789abcdef.json')))
})
test('taken out in the middle of Share: the page does not say shared, and no notes stay', async t => {
  const { url, done } = await live()
  const rename = fs.renameSync
  t.mock.method(fs, 'renameSync', (from, to) => {
    rename(from, to)
    if (to === notesFiles(id).notes) fs.rmSync(join(root, 'state', id + '.json'))
  })
  assert.equal((await request(url, '/share', untouched)).code, 500)
  assert.equal(await done, 'cancelled')
  assert.deepEqual(fs.readdirSync(join(root, 'notes')), [])
})
test('uninstall in another process, in the middle of Share: it waits, and then everything goes away', async t => {
  const script = join(home, 'forget.mjs'), begun = join(home, 'begun'), rename = fs.renameSync
  fs.writeFileSync(script, `import fs from 'node:fs'
import { forget } from ${JSON.stringify(new URL('../src/store.js', import.meta.url).href)}
fs.writeFileSync(process.argv[3], '')
forget(process.argv[2])`)
  const { url, done } = await live()
  let ended, during
  t.mock.method(fs, 'renameSync', (from, to) => {
    rename(from, to)
    if (to !== notesFiles(id).notes || ended) return
    const child = cp.spawn(process.execPath, [script, id, begun], { env: process.env, windowsHide: true, stdio: 'inherit' })
    ended = new Promise(r => child.once('close', r))
    const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
    for (let n = 0; n < 100 && !fs.existsSync(begun); n++) wait(50)
    wait(500)
    during = [begun, notesFiles(id).notes, join(root, 'state', id + '.json')].map(f => fs.existsSync(f))
  })
  assert.equal((await request(url, '/share', untouched)).code, 200)
  await done
  assert.deepEqual([during, await ended], [[true, true, true], 0])
  assert.deepEqual(['notes', 'state'].flatMap(x => fs.readdirSync(join(root, x))), [])
})
test('a text that is too long keeps the page alive', async t => {
  const { url } = await page(t)
  assert.equal((await request(url, '/share', { notes: 'x'.repeat(20_000_001), older: '' })).code, 413)
  assert.equal((await request(url, '/share', untouched)).code, 200)
})
if (process.platform === 'win32') test('PowerShell preserves curly quotes in the installed app path', () => {
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell\\v1.0', 'powershell.exe')
  for (const folder of ["O’Brien $dev", '“demo”']) {
    const name = 'C:/' + folder + '/app.js'
    const text = '[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::Write(' + command(name).slice(5) + ')'
    const r = cp.spawnSync(shell, ['-NoProfile', '-EncodedCommand', Buffer.from(text, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true })
    assert.equal(r.stdout, name)
  }
})
if (process.platform === 'win32') test('PowerShell gives the project name back as it was', () => {
  const asked = "John’s 'a' $HOME `n ‘b‛", line = describe(id, { to: 'codex', status: 'unseen', asked }, app)[1].match(/--project (.*)$/m)[1]
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const code = Buffer.from('[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Console]::Write(' + line + ')', 'utf16le').toString('base64')
  assert.equal(cp.spawnSync(shell, ['-NoProfile', '-EncodedCommand', code], { encoding: 'utf8', windowsHide: true }).stdout, asked)
})
test('notes that the user changed yesterday stay', async () => {
  const old = new Date(Date.now() - 8 * 86400_000), mine = '0123456789abcdef', note = join(root, 'notes', mine + '.md')
  saveState(mine, { to: 'codex', status: 'ready' })
  fs.utimesSync(join(root, 'state', mine + '.json'), old, old)
  fs.mkdirSync(join(root, 'notes'))
  fs.writeFileSync(note, 'changed')
  setPreview(false)
  await run()
  assert.equal(fs.readFileSync(note, 'utf8'), 'changed')
})
