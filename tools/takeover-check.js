// Whole takeovers in a made-up user folder, from install to uninstall, in both languages and with difficult names.
// The chat, the "codex" and the yes of the user are made up, and no browser opens. Your own files are not touched.
// Windows uses minimised windows unless NEXTSHIFT_TEST_NO_WINDOW=1. A Mac uses Terminal if allowed.
//   node tools/takeover-check.js
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const windows = process.platform === 'win32', mac = process.platform === 'darwin'
const repo = fileURLToPath(new URL('..', import.meta.url)), sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const quote = text => `'${text.replaceAll("'", `'\\''`)}'`
let bad = 0

// Goes into the process that shows the page: the address goes to a file, not to a browser. A person has a terminal, an AI has none.
const INSIDE = `import cp from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
if (process.env.CHECK_PERSON) process.stdin.isTTY = process.stdout.isTTY = true
const real = cp.spawn, how = process.env.NEXTSHIFT_TEST_NO_WINDOW === '1' ? '/b' : '/min'
cp.spawn = (program, args, options) => {
  if (!/rundll32|xdg-open|^\\/usr\\/bin\\/open$/i.test(program)) return real(program, args.map(x => String(x).replace('start "nextshift" cmd', 'start "nextshift" ' + how + ' cmd')), options)
  fs.writeFileSync(process.env.CHECK_PAGE, args.at(-1))
  return real(process.execPath, ['-e', '0'], options)
}
syncBuiltinESMExports()`

async function check(language) {
  const zh = language === 'zh', top = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'nextshift-check-')))
  const home = path.join(top, "张三's & Co (x)"), bin = path.join(home, 'my bin & (x)'), name = windows ? "我的 项目 & test's (1) %TEMP% ^!" : '我的 项目 & test\'s "1" $HOME `x` !'
  const project = path.join(home, name), chat = path.join(home, '.claude', 'projects', 'p', 'chat.jsonl'), pageFile = path.join(top, 'page'), windowFile = path.join(top, 'window.json')
  const app = path.join(home, '.nextshift', 'app', 'bin', 'nextshift.js')
  for (const x of [project, bin, path.dirname(chat), path.join(home, '.codex')]) fs.mkdirSync(x, { recursive: true })
  fs.writeFileSync(path.join(home, '.codex', 'AGENTS.md'), '# my own rules 我的规则\r\n')
  const row = (type, content, minutes, more) => JSON.stringify({ type, message: { role: type, content }, cwd: project, isSidechain: false, sessionId: 'check', timestamp: new Date(Date.now() - minutes * 60_000).toISOString(), ...more }) + '\n'
  const human = { origin: { kind: 'human' } }
  const task = row('user', 'Write one.py. 不要 commit 🙂', 20, human) + row('assistant', [{ type: 'text', text: 'OK' }], 19), secret = row('user', 'password: hunter2secret\n只读', 18, human)
  fs.writeFileSync(chat, task + secret)

  // The made-up Codex and Antigravity take the notes like the real ones, and write down what they got and where they are.
  fs.writeFileSync(path.join(bin, 'fake.mjs'), `import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
const r = spawnSync(process.execPath, [${JSON.stringify(app)}, 'notes', process.argv.slice(2).join(' ').match(/notes ([0-9a-f]{16})/)[1]], { encoding: 'utf8', windowsHide: true })
fs.writeFileSync(${JSON.stringify(windowFile + '.new')}, JSON.stringify({ cwd: process.cwd(), out: r.stdout + r.stderr }))
fs.renameSync(${JSON.stringify(windowFile + '.new')}, ${JSON.stringify(windowFile)})`)
  if (windows) for (const x of ['codex', 'agy']) fs.writeFileSync(path.join(bin, x + '.cmd'), '@echo off\r\nnode "%~dp0fake.mjs" %*\r\nexit\r\n')
  else {
    const program = (file, text) => fs.writeFileSync(path.join(bin, file), '#!/bin/sh\n' + text, { mode: 0o755 })
    for (const x of ['codex', 'agy']) program(x, `export HOME=${quote(home)}\nexec ${quote(process.execPath)} ${quote(path.join(bin, 'fake.mjs'))} "$@"\n`)
    program('x-terminal-emulator', '[ "$1" = -e ] && shift\nexec "$@"\n') // for Linux
  }
  const env = { ...process.env, HOME: home, USERPROFILE: home, CHECK_PAGE: pageFile }
  for (const k of Object.keys(env)) if (/^(CODEX_HOME|CLAUDE_CONFIG_DIR|NEXTSHIFT_LANGUAGE|NODE_OPTIONS)$/i.test(k)) delete env[k]
  const PATH = Object.keys(env).find(k => /^path$/i.test(k)) ?? 'PATH'
  env[PATH] = bin + path.delimiter + env[PATH]

  const say = (what, ok, more) => { console.log(`${language}  ${ok ? 'OK    ' : 'FAILED'}  ${what}`); if (!ok) { bad++; console.log(typeof more === 'string' ? more : JSON.stringify(more)) } }
  const run = (file, ...args) => { const r = spawnSync(process.execPath, [file, ...args], { env, cwd: home, encoding: 'utf8', windowsHide: true }); return { out: r.stdout + r.stderr, last: r.stdout.trim().split('\n').at(-1) } }
  const list = () => fs.readdirSync(home, { recursive: true }).filter(x => !x.startsWith('AppData')).sort().map(x => { const f = path.join(home, x); return x + (fs.statSync(f).isFile() ? ' ' + fs.readFileSync(f).toString('base64') : '') }).join('\n')

  /** One takeover. `answer(data)` gives the address and the body for the page. `cut`: the command is ended by force with all its processes as soon as the page is there, like Antigravity does it on Windows. */
  async function takeover(cwd, args, { person = false, to = 'codex', cut = false, answer = () => ['/cancel', {}] } = {}) {
    for (const f of [pageFile, windowFile]) fs.rmSync(f, { force: true })
    let out = '', data = null, code = null, command, ended = false
    const go = (...words) => {
      const child = spawn(process.execPath, [app, ...words], { cwd, windowsHide: true, detached: cut && !windows, env: { ...env, ...(person && { CHECK_PERSON: '1' }), NODE_OPTIONS: '--import=data:text/javascript,' + encodeURIComponent(INSIDE) } })
      command = child
      child.stdout.on('data', x => { out += x })
      child.stderr.on('data', x => { out += x })
      return new Promise(resolve => child.once('close', resolve))
    }
    const done = go('start', ...(person ? [] : ['--agent']), '--to', to, ...args).then(() => { ended = true })
    while (!ended && !fs.existsSync(pageFile)) await sleep(100)
    if (fs.existsSync(pageFile)) {
      await sleep(200)
      if (cut) {
        if (ended) throw new Error('the command was over before it could be ended')
        if (!windows) process.kill(-command.pid, 'SIGKILL')
        else if (spawnSync(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/pid', String(command.pid), '/t', '/f'], { windowsHide: true }).status !== 0) throw new Error('taskkill did not end the command')
        await done
      }
      const url = new URL(fs.readFileSync(pageFile, 'utf8')), headers = { 'x-nextshift': url.hash.slice(1) }
      data = await (await fetch(url.origin + '/data', { headers })).json()
      const [way, body] = answer(data)
      code = (await fetch(url.origin + way, { method: 'POST', headers: { ...headers, origin: url.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status
    }
    await done
    const id = out.match(/^id: (\w+)/m)?.[1]
    if (cut) await go('wait', id)
    while (!person && out.trim().endsWith('WAITING')) await go('wait', id)
    for (let n = 0; n < 50 && /OPENED|已接手/.test(out) && !fs.existsSync(windowFile); n++) await sleep(100)
    const files = [...out.matchAll(/^.*[\\/]notes[\\/]\w+(?:-older)?\.md\r?$/gm)].map(m => m[0].trim())
    return { data, code, out, last: out.trim().split('\n').at(-1).trim(), text: files.map(f => fs.readFileSync(f, 'utf8')).join('\n'), window: fs.existsSync(windowFile) ? JSON.parse(fs.readFileSync(windowFile, 'utf8')) : null }
  }
  const share = (more = {}) => () => ['/share', { notes: null, older: null, ...more }]
  const kept = () => { const f = path.join(home, '.nextshift', 'notes'); return fs.existsSync(f) ? fs.readdirSync(f).length : 0 }

  const before = list()
  let r = run(path.join(repo, 'bin', 'nextshift.js'), 'install', '--language', language)
  say('install', r.last === (zh ? '安装完成' : 'INSTALLED'), r.out)
  r = run(app, 'doctor')
  say('doctor finds the command for a new window', r.last === (zh ? '正常' : 'OK') && ['codex', 'agy'].every(x => r.out.includes(zh ? `找到命令 ${x}` : `command "${x}" was found`)), r.out)

  r = await takeover(project, [])
  say('Cancel on the page: nothing is shared', r.last === 'CANCELLED' && r.data?.project === project && !kept() && !/one\.py|hunter2/.test(r.out), r)
  r = await takeover(project, [], { answer: share() })
  say('Share: the AI gets the notes, with the limit and without the password', r.last === 'READY' && r.code === 200 && /one\.py[^]*不要 commit 🙂/.test(r.text) && !/hunter2/.test(r.text + r.out + JSON.stringify(r.data)), r)

  // The computers of GitHub have nobody who could allow it.
  const noWindow = last => mac && process.env.CI && r.last === last && console.log(`${language}  --      this Mac did not let nextshift open a window in Terminal`) === undefined
  r = await takeover(home, ['--project', name], { to: 'agy', cut: true, answer: share() })
  if (!noWindow('MANUAL')) say('Antigravity: the page and the new window live on after the command that opened them', r.last === 'OPENED' && r.code === 200 && r.window?.cwd === project && /READY/.test(r.window.out), r)

  fs.writeFileSync(chat, task)
  r = await takeover(home, ['--project', name], { person: true, answer: share({ skip: true }) })
  if (!noWindow(zh ? '需要你动手' : 'MANUAL')) say('a new window in the right folder takes the notes', r.last === (zh ? '已接手' : 'OPENED') && r.code === 202 && r.window?.cwd === project && /READY/.test(r.window.out), r)

  r = await takeover(project, [])
  say('the page is off: the AI gets the notes at once', r.last === 'READY' && !r.data && /不要 commit/.test(r.text), r)
  r = await takeover(home, [], { person: true })
  say('off, but the project is a guess: the page opens', r.data?.back === null && r.data.warnings.length > 1 && r.last === (zh ? '已取消' : 'CANCELLED') && !r.window, r)
  fs.writeFileSync(chat, task + secret)
  r = await takeover(project, [], { answer: d => ['/share', { notes: d.notes.replace('one.py', 'two.py'), older: null }] })
  say('off, but the text speaks of a password: the page opens, and a change on it counts', r.last === 'READY' && r.data?.warnings.length === 2 && /two\.py/.test(r.text) && /只读/.test(r.text) && !/one\.py|hunter2/.test(r.text), r)
  fs.writeFileSync(chat, task)
  r = await takeover(project, [])
  say('off, but the text was changed before: the page opens', r.last === 'CANCELLED' && r.data?.warnings.length === 2 && /one\.py/.test(r.data.notes), r)
  r = run(app, 'config', 'preview', 'on')
  const on = await takeover(project, [])
  say('the page is on again', r.last === (zh ? '正常' : 'OK') && !!on.data?.back && on.last === 'CANCELLED', [r, on])

  fs.writeFileSync(chat, task + secret)
  r = run(app, 'uninstall')
  say('uninstall: everything is as before', r.last === (zh ? '卸载完成' : 'REMOVED') && list() === before, r.out)
  fs.rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}

await Promise.all(['en', 'zh'].map(check))
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exitCode = bad ? 1 : 0
