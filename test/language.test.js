import test from 'node:test'
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { install, uninstall, doctor } from '../src/install.js'
import { forPerson } from '../src/cli.js'
import { openAgain } from '../src/handover.js'
import { findChat } from '../src/chats.js'
import { preview } from '../src/preview.js'
import { language, previewIsOn, setLanguage, setPreview } from '../src/store.js'

const repo = fileURLToPath(new URL('..', import.meta.url)), chinese = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/
let home
test.beforeEach(t => {
  home = fs.mkdtempSync(join(os.tmpdir(), 'nextshift & '))
  const old = new Map(['HOME', 'USERPROFILE', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PATH'].map(k => [k, process.env[k]]))
  t.after(() => {
    for (const [k, v] of old) if (v == null) delete process.env[k]; else process.env[k] = v
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
  })
  process.env.HOME = process.env.USERPROFILE = process.env.PATH = home
  delete process.env.CLAUDE_CONFIG_DIR
  delete process.env.CODEX_HOME
  assert.equal(os.homedir(), home)
  fs.mkdirSync(join(home, '.codex'))
})
const run = (...args) => cp.spawnSync(process.execPath, [join(repo, 'bin', 'nextshift.js'), ...args], { encoding: 'utf8', windowsHide: true })
async function pageText() {
  const p = await preview({ ai: 'Codex', company: 'OpenAI', project: 'p', masked: 0, warnings: [], notes: 'x', older: '' })
  const html = await (await fetch(p.url.split('#')[0])).text()
  p.stop()
  await p.decision
  return html
}
const button = (html, id) => html.match(new RegExp(`<button id="${id}">([^<]*)<`))[1]
const script = html => html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1]

test('the English page holds only English, the Chinese one has Chinese buttons', async () => {
  const en = await pageText()
  assert.doesNotMatch(en, chinese)
  assert.match(en, /<html lang="en">/)
  assert.equal(button(en, 'cancel'), 'Cancel')
  assert.match(en, /"Share with AI"\.replace\('AI', d\.ai\)/)
  setLanguage('zh')
  const zh = await pageText()
  assert.match(zh, /<html lang="zh-CN">/)
  assert.equal(button(zh, 'cancel'), '取消')
  assert.match(zh, /"同意，交给 AI"\.replace\('AI', d\.ai\)/)
  // What a person reads: no English sentence is left.
  const texts = zh.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*<\/script>|<title>.*?<\/title>/g, '').replace(/<[^>]*>/g, '\n') + [...script(zh).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]).join('\n')
  assert.doesNotMatch(texts, /[a-z]+ [a-z]+ [a-z]+/)
  for (const html of [en, zh]) assert.doesNotThrow(() => new Function(script(html)))
})
test('what it means to turn the page off is said in full, in both languages', async () => {
  const en = script(await pageText())
  for (const part of [/all projects/, /Codex and for Antigravity/, /do not see the text first/, /only for that one takeover/, /does not find everything/, /a password can go along without your seeing it.*keep this page.*not sure which project you mean, if something was masked, if it notices words like \\?"password\\?" or \\?"API key\\?"/, /changed the text of the same chat/, /No answer came back/]) assert.match(en, part)
  setLanguage('zh')
  const zh = script(await pageText())
  for (const part of [/所有项目/, /Codex 和 Antigravity 都有效/, /不会先看到/, /只对那一次有效/, /不保证全部找到/, /没认出来的密码，可能在你没看到的时候一起交出去.*建议保留这个页面.*拿不准是哪个项目，遮住了像密码的内容，发现内容里有「密码」「API key」这类词/, /你以前改过/, /没有收到回应/]) assert.match(zh, part)
})
test('the commands in the documents work in PowerShell and in sh', () => {
  for (const f of ['README.md', 'README.zh-CN.md', 'PRIVACY.md', 'PRIVACY.zh-CN.md']) {
    const text = fs.readFileSync(join(repo, f), 'utf8')
    assert.doesNotMatch(text, /\\\.?nextshift|nextshift\\/, f)
    for (const line of text.match(/node "[^"]*"/g) ?? []) assert.equal(line, 'node "$HOME/.nextshift/app/bin/nextshift.js"', f)
  }
})
test('install --language: chosen, kept by an install without it, changed by the other version, gone after uninstall', () => {
  assert.equal(install('zh')[0], 'INSTALLED')
  assert.equal(language(), 'zh')
  setPreview(false)
  const again = install()
  assert.match(again[1], /说：接手/)
  assert.deepEqual([language(), previewIsOn()], ['zh', false])
  const other = install('en')
  assert.doesNotMatch(other[1], chinese)
  assert.match(other[1], /say: take over/)
  assert.deepEqual([language(), previewIsOn()], ['en', false])
  install('zh')
  assert.match(doctor()[1], /已安装/)
  assert.match(uninstall()[1], /已卸载/)
  assert.ok(!fs.existsSync(join(home, '.nextshift')))
  assert.equal(language(), 'en')
})
test('an install that fails leaves the language as it was', t => {
  install('zh')
  const write = fs.renameSync
  const busy = t.mock.method(fs, 'renameSync', (a, b) => { if (String(b).endsWith('manifest.json')) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); return write(a, b) })
  assert.equal(install('en')[0], 'FAILED')
  busy.mock.restore()
  assert.equal(language(), 'zh')
})
test('the commands speak the language of the version, broken settings mean English', () => {
  const zh = run('install', '--language', 'zh')
  assert.equal(zh.status, 0, zh.stdout + zh.stderr)
  assert.match(zh.stdout, /安装完成\s*$/)
  assert.match(run('help').stdout, /说：接手/)
  assert.match(run('config', 'preview').stdout, /预览：开/)
  assert.match(run('config', 'language', 'en').stdout, /English/)
  for (const args of [['help'], ['config', 'preview'], ['doctor'], ['nothing'], ['start']]) assert.doesNotMatch(run(...args).stdout, chinese, args[0])
  assert.equal(run('install', '--language', 'fr').status, 1)
  assert.equal(run('install', '--language').status, 1)
  assert.equal(run('install', '--language', 'zh', '--language', 'en').status, 1)
  assert.equal(run('config', 'language', 'zh', 'x').status, 1)
  run('config', 'language', 'zh')
  assert.match(run('nothing').stdout, /失败\s*$/)
  assert.match(run('wait', 'x').stdout, /FAILED\s*$/) // for the AI
  assert.doesNotMatch(run('doctor').stdout, /^(ok|NO) /m)
  // With the page off, the check says how to get it back.
  assert.doesNotMatch(run('doctor').stdout, /config preview on/)
  setPreview(false)
  assert.match(run('doctor').stdout, /交出去之前先给你看：关.*nextshift\.js.? config preview on$/m)
  setLanguage('en')
  assert.match(run('doctor').stdout, /preview before sharing: OFF.*nextshift\.js.? config preview on$/m)
  for (const text of ['{', 'null', '[]', '{"language":"fr"}']) { fs.writeFileSync(join(home, '.nextshift', 'config.json'), text); assert.equal(language(), 'en'); assert.equal(previewIsOn(), true) }
})
test('errors and the end of a takeover in a terminal, in both languages', () => {
  for (const lang of ['en', 'zh']) {
    setLanguage(lang)
    const texts = ['opened', 'window', 'manual', 'unknown', 'cancelled', 'expired', '?'].map(status => forPerson('0123456789abcdef', { to: 'codex', project: 'p', status })[1])
    try { findChat({ cwd: home }) } catch (e) { texts.push(e.message) }
    assert.equal(texts.length, 8)
    for (const text of texts) assert.equal(chinese.test(text), lang === 'zh', text)
  }
})
test('no English text has Chinese in it, and the installer for Windows has only plain letters', () => {
  for (const f of ['install.ps1']) assert.match(fs.readFileSync(join(repo, f), 'latin1'), /^[\x00-\x7f]*$/)
  // Each line names its language: a value left over in the window from the other line must not count.
  assert.match(fs.readFileSync(join(repo, 'README.md'), 'utf8'), /^\$env:NEXTSHIFT_LANGUAGE='en'; irm /m)
  assert.match(fs.readFileSync(join(repo, 'README.zh-CN.md'), 'utf8'), /^\$env:NEXTSHIFT_LANGUAGE='zh'; irm /m)
  assert.match(fs.readFileSync(join(repo, 'README.md'), 'utf8'), /^curl .*install\.sh \| NEXTSHIFT_LANGUAGE=en sh$/m)
  assert.match(fs.readFileSync(join(repo, 'README.zh-CN.md'), 'utf8'), /^curl .*install\.sh \| NEXTSHIFT_LANGUAGE=zh sh$/m)
  for (const f of ['README.md', 'PRIVACY.md']) assert.doesNotMatch(fs.readFileSync(join(repo, f), 'utf8').replace('[中文版：说明、按钮和提示都是中文，点这里]', ''), chinese, f)
})
test('open with an id that is not known: a person reads the language of the version, an AI English', async () => {
  for (const lang of ['en', 'zh']) {
    setLanguage(lang)
    await assert.rejects(openAgain('0123456789abcdef', { person: true }), e => chinese.test(e.message) === (lang === 'zh'))
    await assert.rejects(openAgain('0123456789abcdef'), e => !chinese.test(e.message))
  }
})
if (process.platform === 'win32') test('install.ps1 without a connection: a readable text in both languages', () => {
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  for (const lang of ['en', 'zh']) {
    const code = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:NEXTSHIFT_LANGUAGE='${lang}'; & ([scriptblock]::Create((Get-Content -Raw -LiteralPath '${join(repo, 'install.ps1')}'))) -Zip 'https://127.0.0.1:9/x.zip'`
    const r = cp.spawnSync(shell, ['-NoProfile', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, env: { ...process.env, PATH: dirname(process.execPath) } })
    assert.match(r.stdout, lang === 'zh' ? /下载失败/ : /could not be downloaded/)
    assert.doesNotMatch(r.stdout + r.stderr, /CategoryInfo/)
    assert.equal(fs.existsSync(join(home, '.nextshift', 'app')), false)
  }
})
if (process.platform === 'win32') test('install.ps1 without Node.js: a readable text in both languages', () => {
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  for (const lang of ['en', 'zh']) {
    const code = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:NEXTSHIFT_LANGUAGE='${lang}'; Get-Content -Raw -LiteralPath '${join(repo, 'install.ps1')}' | iex; "left:$env:NEXTSHIFT_LANGUAGE"`
    const out = cp.spawnSync(shell, ['-NoProfile', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true }).stdout
    assert.match(out, lang === 'zh' ? /这台电脑上没有。[\s\S]*再运行这一行/ : /not on this computer[\s\S]*run this line again/)
    assert.match(out, /left:\s*$/)
  }
})
