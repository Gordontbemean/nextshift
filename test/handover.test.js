import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import cp from 'node:child_process'
import { EventEmitter } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import { fileURLToPath } from 'node:url'
import { preview } from '../src/preview.js'
import { describe, handOver, takeNotes, waitFor } from '../src/handover.js'
import { newId, checkId, readState, saveState, notesFiles, previewIsOn, setPreview } from '../src/store.js'
import { openTerminal } from '../src/system.js'

let home, running
test.beforeEach(t => {
  home = fs.mkdtempSync(join(os.tmpdir(), 'nextshift & '))
  const old = new Map(['HOME', 'USERPROFILE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PATH'].map(k => [k, process.env[k]]))
  t.after(async () => {
    if (running) await Promise.allSettled([running])
    running = null
    for (const [k, v] of old) if (v == null) delete process.env[k]; else process.env[k] = v
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
  })
  process.env.HOME = process.env.USERPROFILE = process.env.PATH = home
  delete process.env.CLAUDE_CONFIG_DIR
  delete process.env.CODEX_HOME
  assert.equal(os.homedir(), home)
})

const app = fileURLToPath(new URL('../bin/nextshift.js', import.meta.url))
const privateText = /HiddenRepo|PRIVATE_WORDS|OLD_LIMIT|pw987654/
const untouched = { notes: null, older: null }
let id, repo, root, file, calls, parts
test.beforeEach(() => {
  id = newId()
  root = join(home, '.nextshift')
  repo = join(home, 'HiddenRepo & Co')
  file = join(home, '.claude', 'projects', 'bucket', 'chat.jsonl')
  fs.mkdirSync(repo)
  fs.mkdirSync(join(file, '..'), { recursive: true })
  const rows = ['OLD_LIMIT\r\nno commit', 'PRIVATE_WORDS password=pw987654\r\n' + 'x'.repeat(200000)]
  fs.writeFileSync(file, rows.map((content, i) => JSON.stringify({
    cwd: repo, timestamp: new Date(1000 + i).toISOString(), type: 'user', origin: { kind: 'human' }, message: { content }
  })).join('\n') + '\n{')
  calls = []
  parts = { wait: 0, browser: url => calls.push(url), program: () => null, terminal: (...a) => calls.push(a) }
})
function cli(...args) {
  const env = { HOME: home, USERPROFILE: home, PATH: home, SystemRoot: process.env.SystemRoot, TEMP: home, TMP: home }
  const r = cp.spawnSync(process.execPath, [app, ...args], {
    cwd: repo, env, windowsHide: true, input: 'yes\n', encoding: 'utf8', timeout: 3500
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
    req.on('error', reject).setTimeout(1500, () => req.destroy(new Error('timeout')))
    req.end(JSON.stringify(body))
  })
}
async function page(t) {
  const p = await preview({ notes: 'PRIVATE_WORDS', older: 'OLD_LIMIT', project: repo }, { timeout: 3000 })
  t.after(() => p.stop())
  return p
}
const run = (opts = {}) => handOver({ id, cwd: repo, to: 'codex', timeout: 2500, parts, ...opts })
async function live() {
  let opened
  const link = new Promise(resolve => { opened = resolve })
  parts.browser = opened
  running = run()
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
  assert.equal((await request(url, '/cancel', {})).code, 200)
  assert.equal(await done, 'cancelled')
  privateState('cancelled', 'CANCELLED')
  const r = cli('wait', id)
  assert.equal(r.last, 'CANCELLED')
  assert.doesNotMatch(r.out, privateText)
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
  const { url, done } = await live(t)
  const data = JSON.parse((await request(url, '/data')).text)
  assert.deepEqual([data.ai, data.company, data.project, data.masked], ['Codex', 'OpenAI', repo, 1])
  assert.ok(data.warnings.length)
  assert.match(data.notes, /PRIVATE_WORDS password=\[masked by nextshift\]\r\n/)
  assert.doesNotMatch(data.notes, /pw987654|RULES for you/)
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
    /language.*task.*limit/i, /wait for a yes/i, /until.*lifts/i, /permission.*does not count/i,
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
test('start with preview explicitly off runs the detached worker and still masks secrets', () => {
  setPreview(false)
  assert.equal(previewIsOn(), false)
  const r = cli('start', '--to', 'codex')
  assert.equal(r.last, 'READY')
  const workerId = r.out.match(/([a-f0-9]{16})\.md/)[1]
  assert.equal(readState(workerId).status, 'ready')
  assert.match(fs.readFileSync(notesFiles(workerId).notes, 'utf8'), /password=\[masked by nextshift\]/)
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
  const opts = to === 'agy' ? { cwd: home } : { newWindow: true }
  assert.equal(await run({ ...opts, to }), 'window')
  const prompt = calls[1][1].at(-1)
  assert.ok(prompt.includes('notes ' + id))
  assert.match(prompt, /^[\w .:,-]+$/)
  assert.doesNotMatch(prompt, privateText)
  assert.deepEqual(calls, [to, [exe, to === 'agy' ? ['-i', prompt] : [prompt], repo]])
  assert.equal(describe(id, readState(id), app)[0], 'WINDOW')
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
  assert.equal(await run({ cwd: home }), 'manual')
  const [last, msg] = describe(id, readState(id), app)
  assert.equal(last, 'MANUAL')
  assert.ok(msg.includes(repo) && msg.includes('nextshift notes ' + id))
})
test('uninstall during window launch must not recreate state', async () => {
  setPreview(false)
  parts.program = () => join(home, 'fake')
  parts.terminal = () => { fs.rmSync(root, { recursive: true }); return true }
  await run({ newWindow: true })
  assert.ok(!fs.existsSync(root))
})
if (process.platform === 'win32') test('Windows spawn contract without starting cmd', async t => {
  const original = process.env.SystemRoot, exe = join(home, 'A & B', 'agy.cmd')
  process.env.SystemRoot = home
  const mock = t.mock.method(cp, 'spawn', (...args) => {
    calls.push(args)
    const child = Object.assign(new EventEmitter(), { unref() {} })
    queueMicrotask(() => child.emit('spawn'))
    return child
  })
  try {
    syncBuiltinESMExports()
    assert.equal(await openTerminal(exe, ['-i', 'notes ' + id], repo), true)
    const [[program, args, options]] = calls
    assert.equal(program, join(home, 'System32', 'cmd.exe'))
    assert.equal(options.cwd, repo)
    assert.ok(args.at(-1).includes('"' + exe + '" -i "notes ' + id + '"'))
    assert.ok(!args.join(' ').includes(repo))
  } finally {
    mock.mock.restore()
    syncBuiltinESMExports()
    if (original == null) delete process.env.SystemRoot
    else process.env.SystemRoot = original
  }
})
