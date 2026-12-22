import test from 'node:test'
import assert from 'node:assert/strict'
import cp from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { install, uninstall, doctor } from '../src/install.js'
import { forPerson } from '../src/cli.js'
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
if (process.platform === 'win32') test('install.ps1 without Node.js: a readable text in both languages', () => {
  const shell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  for (const lang of ['en', 'zh']) {
    const code = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:NEXTSHIFT_LANGUAGE='${lang}'; Get-Content -Raw -LiteralPath '${join(repo, 'install.ps1')}' | iex; "left:$env:NEXTSHIFT_LANGUAGE"`
    const out = cp.spawnSync(shell, ['-NoProfile', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true }).stdout
    assert.match(out, lang === 'zh' ? /这台电脑上没有。[\s\S]*再运行这一行/ : /not on this computer[\s\S]*run this line again/)
    assert.match(out, /left:\s*$/)
  }
})
