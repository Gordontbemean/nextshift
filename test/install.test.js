import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join, dirname, basename } from 'node:path'
import { install, uninstall, doctor } from '../src/install.js'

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
})

const mkdir = d => fs.mkdirSync(d, { recursive: true })
const put = (f, data) => { mkdir(dirname(f)); fs.writeFileSync(f, data) }
const read = f => fs.readFileSync(f, 'utf8')
const link = (target, at) => fs.symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir')
const start = '<!-- nextshift start -->', end = '<!-- nextshift end -->'
const original = '\uFEFF原规则\r\nkeep  \t'
let codex, override, gemini, skill, other, root, app
test.beforeEach(() => {
  codex = join(home, '.codex', 'AGENTS.md')
  override = join(dirname(codex), 'AGENTS.override.md')
  gemini = join(home, '.gemini', 'GEMINI.md')
  skill = join(home, '.agents', 'skills', 'nextshift', 'SKILL.md')
  other = join(home, '.gemini', 'config', 'skills', 'nextshift', 'SKILL.md')
  root = join(home, '.nextshift')
  app = join(root, 'app', 'bin', 'nextshift.js')
})
function tree(d = home) {
  return fs.readdirSync(d).sort().map(name => {
    const f = join(d, name), s = fs.lstatSync(f)
    return [name, s.isSymbolicLink() ? fs.readlinkSync(f) : s.isDirectory() ? tree(f) : fs.readFileSync(f).toString('base64')]
  })
}
function both() {
  put(codex, original)
  mkdir(join(home, '.gemini', 'antigravity-cli'))
  put(gemini, 'keep me\n')
}
function expect(result, status) {
  assert.equal(result[0], status, result[1])
  return result[1]
}
function refused() {
  const before = tree()
  const result = install()
  assert.deepEqual(tree(), before)
  expect(result, 'FAILED')
}
test('no AI refuses cleanly, then either AI alone is sufficient', () => {
  refused()
  put(codex, '')
  expect(install(), 'INSTALLED')
  assert.ok(fs.existsSync(skill) && !fs.existsSync(other))
  expect(uninstall(), 'REMOVED')
  assert.equal(read(codex), '')
  fs.unlinkSync(codex)
  fs.rmdirSync(dirname(codex))
  mkdir(join(home, '.gemini', 'antigravity'))
  const before = tree()
  expect(install(), 'INSTALLED')
  assert.ok(fs.existsSync(other) && !fs.existsSync(skill))
  expect(uninstall(), 'REMOVED')
  assert.deepEqual(tree(), before)
})
test('both AIs, override, repeated install, doctor, byte-exact removal including settings', () => {
  both()
  put(override, original)
  put(join(home, '.claude', 'projects', 'p', 'log.jsonl'), JSON.stringify({
    type: 'user', origin: { kind: 'human' }, cwd: join(home, 'p'), timestamp: '2026-01-01T00:00:00Z', message: { content: 'ok' }
  }))
  const before = tree()
  expect(doctor(), 'PROBLEMS')
  for (let i = 0; i < 2; i++) expect(install(), 'INSTALLED')
  assert.equal(read(codex), original)
  for (const f of [override, gemini]) {
    assert.equal(read(f).split(start).length, 2)
    assert.match(read(f), /take over.*接手/)
  }
  for (const f of [skill, other]) {
    assert.ok(read(f).includes('node "' + app.replaceAll('\\', '/') + '" start --to'))
    assert.doesNotMatch(read(f), /\{\{APP\}\}/)
  }
  expect(doctor(), 'OK')
  put(join(root, 'config.json'), '{}')
  put(join(root, 'notes', '0123456789abcdef.md'), 'mine')
  expect(uninstall(), 'REMOVED')
  assert.deepEqual(tree(), before)
})
test('foreign second skill prevents any changes to either AI', () => {
  both()
  put(other, 'unrelated skill')
  refused()
})
test('late failure after both rules were written restores every original byte and folder', t => {
  both()
  const before = tree(), write = fs.writeFileSync
  let hit = false
  t.mock.method(fs, 'writeFileSync', (f, ...args) => {
    if (!hit && f === gemini) {
      write(f, ...args)
      hit = read(codex).includes(start) && read(gemini).includes(start)
      throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    }
    return write(f, ...args)
  })
  expect(install(), 'FAILED')
  assert.ok(hit)
  assert.deepEqual(tree(), before)
})
test('user edits on either side and a changed skill survive removal', () => {
  both()
  expect(install(), 'INSTALLED')
  put(codex, 'before\n' + read(codex) + 'after\n')
  put(gemini, 'prefix\n' + start + '\r\nedited\r\n' + end + '\r\nsuffix')
  const changed = read(skill) + '\ncustom text'
  put(skill, changed)
  expect(uninstall(), 'REMOVED')
  assert.equal(read(codex), 'before\n' + original + 'after\n')
  assert.equal(read(gemini), 'prefix\nsuffix')
  assert.ok(!fs.existsSync(skill))
  assert.ok(fs.readdirSync(dirname(skill)).some(n => read(join(dirname(skill), n)) === changed))
})
test('uninstall preserves a rewritten skill even if the marker was removed', () => {
  both()
  expect(install(), 'INSTALLED')
  put(skill, 'my rewrite')
  uninstall()
  assert.ok(!fs.existsSync(skill))
  assert.ok(fs.readdirSync(dirname(skill)).some(n => read(join(dirname(skill), n)) === 'my rewrite'))
})
test('two marked blocks block reinstall and leave the ambiguous file intact on uninstall', () => {
  both()
  expect(install(), 'INSTALLED')
  const twice = read(codex) + read(codex)
  put(codex, twice)
  refused()
  assert.ok(expect(uninstall(), 'PROBLEMS').includes(basename(codex)))
  assert.equal(read(codex), twice)
})
test('manifest cannot redirect cleanup or claim arbitrary bytes', () => {
  both()
  expect(install(), 'INSTALLED')
  const f = join(root, 'manifest.json'), m = JSON.parse(read(f)), keep = join(home, 'keep')
  mkdir(keep)
  m.folders.push(keep)
  m.rules.Codex.added = fs.readFileSync(codex).toString('base64')
  put(f, JSON.stringify(m))
  uninstall()
  assert.ok(fs.existsSync(keep))
  assert.ok(read(codex).startsWith(original))
})
test('a linked parent or Windows junction blocks install', () => {
  both()
  const outside = join(home, 'elsewhere')
  mkdir(outside)
  link(outside, join(home, '.agents'))
  refused()
})
test('even an existing marked skill file may be a link to another file', t => {
  both()
  const external = join(home, 'external')
  put(external, '<!-- made by nextshift -->\nprivate')
  mkdir(dirname(skill))
  try { fs.symlinkSync(external, skill, 'file') }
  catch (e) { if (e.code === 'EPERM') return t.skip('file symlinks unavailable'); throw e }
  refused()
})
// A hard link is the same file under a second name, as some tools for settings make it.
test('a hard link stays one, and its bytes come back', () => {
  both()
  const copy = join(home, 'my-copy')
  fs.linkSync(codex, copy)
  expect(install(), 'INSTALLED')
  assert.equal(read(copy), read(codex))
  expect(uninstall(), 'REMOVED')
  assert.equal(read(copy), original)
  assert.equal(fs.statSync(copy).ino, fs.statSync(codex).ino)
})
test('uninstall never removes an empty directory beyond a replaced ancestor', () => {
  both()
  expect(install(), 'INSTALLED')
  const target = join(home, 'external'), empty = join(target, 'skills', 'nextshift')
  mkdir(empty)
  fs.renameSync(join(home, '.agents'), join(home, 'saved'))
  link(target, join(home, '.agents'))
  uninstall()
  assert.ok(fs.existsSync(empty))
})
