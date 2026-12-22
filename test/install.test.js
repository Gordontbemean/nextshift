import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { join, dirname, basename } from 'node:path'
import { install, uninstall, doctor } from '../src/install.js'

let home
test.beforeEach(t => {
  home = fs.mkdtempSync(join(os.tmpdir(), '张三 nextshift & '))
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
    assert.ok(read(f).includes('node "' + app.replaceAll('\\', '/') + '" start --agent --to'))
    assert.doesNotMatch(read(f), /\{\{/)
  }
  expect(doctor(), 'OK')
  put(join(root, 'config.json'), '{}')
  put(join(root, 'notes', '0123456789abcdef.md'), 'x')
  put(join(root, 'state', '0123456789abcdef.json'), '{"to":"codex","status":"ready"}')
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
  assert.equal(read(codex), 'before\n' + original + '\r\n\r\nafter\n') // never two lines of the user in one
  assert.equal(read(gemini), 'prefix\nsuffix')
  assert.ok(!fs.existsSync(skill))
  assert.ok(fs.readdirSync(dirname(skill)).some(n => read(join(dirname(skill), n)) === changed))
})
test('text that the user wrote after our part stays a line of its own, also after more installs', () => {
  put(codex, '# Global')
  expect(install(), 'INSTALLED')
  fs.appendFileSync(codex, 'Do not commit.\n')
  for (let n = 0; n < 3; n++) expect(install(), 'INSTALLED')
  expect(uninstall(), 'REMOVED')
  assert.equal(read(codex), '# Global\n\nDo not commit.\n')
  // Only an empty line at the end, as some editors write it: nothing of ours stays.
  put(codex, '# Global')
  expect(install(), 'INSTALLED')
  fs.appendFileSync(codex, '\n')
  expect(uninstall(), 'REMOVED')
  assert.equal(read(codex), '# Global\n')
})
test('a user folder with $& in its name', () => {
  process.env.HOME = process.env.USERPROFILE = join(home, 'A$&B $$ C')
  mkdir(join(os.homedir(), '.codex'))
  expect(install(), 'INSTALLED')
  const text = read(join(os.homedir(), '.agents', 'skills', 'nextshift', 'SKILL.md'))
  assert.ok(text.includes('A$&B $$ C/.nextshift/app/bin/nextshift.js'), text)
  assert.doesNotMatch(text, /\{\{NODE/)
  expect(uninstall(), 'REMOVED')
})
if (process.platform === 'win32') test('doctor recognises the installed PowerShell command in a home with a dollar sign and apostrophe', () => {
  const user = join(home, "O'Brien $Dev")
  process.env.HOME = process.env.USERPROFILE = user
  mkdir(join(user, '.codex'))
  put(join(user, '.claude', 'projects', 'p', 'a.jsonl'), '{}')
  expect(install(), 'INSTALLED')
  expect(doctor(), 'OK')
  expect(uninstall(), 'REMOVED')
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
  m.folders.push(root)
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
test('files that nextshift did not make: refused before, kept after', () => {
  both()
  for (const f of ['notes/family.txt', 'changed/family.txt', 'config.json', 'other']) {
    put(join(root, f), '{"preview":false}')
    refused()
    fs.rmSync(root, { recursive: true })
  }
  put(join(root, 'notes', '2026122210300000.md'), 'my own')
  refused()
  fs.rmSync(root, { recursive: true })
  put(join(root, 'notes', '0123456789abcdef.md'), 'from a try before the install')
  put(join(root, 'state', '0123456789abcdef.json'), '{"to":"codex","status":"ready"}')
  put(join(root, 'changed', 'a-chat.jsonl'), '')
  expect(install(), 'INSTALLED')
  for (const f of [join(root, 'notes', '2026122210300000.md'), join(root, 'app', 'src', 'mine.js'), join(root, 'app', 'src', 'notes.js')]) put(f, 'mine')
  assert.match(expect(uninstall(), 'REMOVED'), /stays/)
  const mine = Buffer.from('mine').toString('base64'), left = tree(root)
  assert.match(left[0][0], /^app\.removed-/)
  assert.deepEqual([left[0][1], left[1]], [[['src', [['mine.js', mine], ['notes.js', mine]]]], ['notes', [['2026122210300000.md', mine]]]])
  assert.equal(left.length, 2)
})
test('settings that cannot be deleted: uninstall stops before it forgets which chats were changed', t => {
  both()
  expect(install(), 'INSTALLED')
  const mark = join(root, 'changed', 'a.jsonl'), config = join(root, 'config.json'), mine = join(root, 'changed', 'family.txt'), rm = fs.rmSync
  put(mark, '')
  put(mine, '')
  put(config, '{"preview":false}')
  let inUse = true
  t.mock.method(fs, 'rmSync', (f, o) => {
    if (inUse && f === config) throw Object.assign(new Error('in use'), { code: 'EBUSY', path: f })
    return rm(f, o)
  })
  expect(uninstall(), 'PROBLEMS')
  assert.ok(fs.existsSync(mark))
  inUse = false
  assert.match(expect(uninstall(), 'REMOVED'), /stays/)
  assert.deepEqual([mark, config, mine].map(f => fs.existsSync(f)), [false, false, true]) // an empty file of the user is not ours
})
test('uninstall names the folder of the skill if a file of the user is still in it', () => {
  both()
  expect(install(), 'INSTALLED')
  assert.doesNotMatch(expect(uninstall(), 'REMOVED'), /did not make/)
  expect(install(), 'INSTALLED')
  put(join(dirname(skill), 'mine.txt'), 'mine')
  assert.ok(expect(uninstall(), 'REMOVED').includes(dirname(skill)))
  assert.equal(read(join(dirname(skill), 'mine.txt')), 'mine')
})
test('changed skills are kept at every install and never replace each other', () => {
  both()
  expect(install(), 'INSTALLED')
  for (const x of ['one', 'two']) {
    fs.appendFileSync(skill, x)
    assert.match(expect(install(), 'INSTALLED'), /kept as/)
  }
  fs.appendFileSync(skill, 'three')
  expect(uninstall(), 'REMOVED')
  const kept = fs.readdirSync(dirname(skill)).map(f => read(join(dirname(skill), f)))
  assert.deepEqual(kept.map(x => x.trimEnd().split('\n').at(-1).replace(/.*(one|two|three)$/, '$1')).sort(), ['one', 'three', 'two'])
})
test('marks from somebody else are not ours', () => {
  both()
  put(codex, 'pre\n' + start + '\nmine\n' + end + '\npost')
  refused()
})
test('the old version cannot be deleted completely: the new one works and the message says it', t => {
  both()
  expect(install(), 'INSTALLED')
  const rm = fs.rmSync
  t.mock.method(fs, 'rmSync', (f, ...args) => {
    if (String(f).includes('app.last') && String(f).includes('cli.js')) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
    return rm(f, ...args)
  })
  assert.match(expect(install(), 'INSTALLED'), /app\.last/)
  assert.ok(read(app).length && read(join(root, 'app', 'src', 'cli.js')).length)
})
test('another CODEX_HOME at uninstall and at the next install', () => {
  both()
  const custom = join(home, 'custom'), rules = join(custom, 'AGENTS.md')
  put(rules, original)
  process.env.CODEX_HOME = custom
  expect(install(), 'INSTALLED')
  assert.ok(read(rules).includes(start))
  delete process.env.CODEX_HOME
  expect(install(), 'INSTALLED')
  assert.equal(read(rules), original)
  process.env.CODEX_HOME = custom
  expect(uninstall(), 'REMOVED')
  assert.equal(read(codex), original)
  assert.equal(read(rules), original)
})
test('relative CODEX_HOME: reinstall and uninstall from another folder use the original file', () => {
  const cwd = process.cwd()
  const custom = join(home, 'custom'), rules = join(custom, 'AGENTS.md')
  put(rules, original)
  try {
    process.chdir(home)
    process.env.CODEX_HOME = './custom'
    expect(install(), 'INSTALLED')
    assert.ok(read(rules).includes(start))
    expect(install(), 'INSTALLED')
  } finally { process.chdir(cwd) }
  delete process.env.CODEX_HOME
  expect(uninstall(), 'REMOVED')
  assert.equal(read(rules), original)
})
test('moving to AGENTS.override.md only removes an empty rule file made by nextshift', () => {
  mkdir(dirname(codex))
  for (const before of [null, '', original]) {
    if (before !== null) put(codex, before)
    expect(install(), 'INSTALLED')
    put(override, original)
    expect(install(), 'INSTALLED')
    assert.ok(read(override).includes(start))
    expect(uninstall(), 'REMOVED')
    assert.equal(fs.existsSync(codex) ? read(codex) : null, before)
    assert.equal(read(override), original)
    fs.unlinkSync(override)
  }
})
test('a failed upgrade restores a rule file removed during migration', t => {
  mkdir(dirname(codex))
  expect(install(), 'INSTALLED')
  put(override, original)
  const before = tree(), rename = fs.renameSync
  const fail = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === join(root, 'manifest.json')) throw Object.assign(new Error('full'), { code: 'ENOSPC' })
    return rename(from, to)
  })
  expect(install(), 'FAILED')
  fail.mock.restore()
  assert.deepEqual(tree(), before)
})
test('an older relative manifest is recovered only in the original folder with the recorded block', () => {
  const cwd = process.cwd(), rules = join(home, 'custom', 'AGENTS.md')
  put(rules, original)
  const before = tree()
  try {
    process.chdir(home)
    process.env.CODEX_HOME = './custom'
    for (const action of ['install', 'uninstall']) {
      expect(install(), 'INSTALLED')
      const file = join(root, 'manifest.json'), m = JSON.parse(read(file))
      m.rules.Codex.file = join('custom', 'AGENTS.md') // v0.1.2
      put(file, JSON.stringify(m))
      if (action === 'install') {
        expect(install(), 'INSTALLED')
        assert.equal(JSON.parse(read(file)).rules.Codex.file, rules)
      }
      expect(uninstall(), 'REMOVED')
      assert.deepEqual(tree(), before)
    }
  } finally { process.chdir(cwd) }
})
test('an old relative manifest never cleans up a different directory or a different block', () => {
  const cwd = process.cwd(), rules = join(home, 'custom', 'AGENTS.md')
  process.env.CODEX_HOME = join(home, 'custom')
  put(rules, original)
  expect(install(), 'INSTALLED')
  const file = join(root, 'manifest.json'), m = JSON.parse(read(file))
  m.rules.Codex.file = join('custom', 'AGENTS.md')
  put(file, JSON.stringify(m))
  const wrong = join(home, 'other')
  put(join(wrong, 'custom', 'AGENTS.md'), start + '\nprivate\n' + end)
  try {
    process.chdir(wrong)
    for (const other of [wrong, home]) {
      process.env.CODEX_HOME = join(other, 'custom')
      const before = tree()
      expect(install(), 'FAILED')
      expect(uninstall(), 'PROBLEMS')
      assert.deepEqual(tree(), before)
    }
  } finally { process.chdir(cwd) }
})
test('a failed upgrade restores the names and contents of unfinished installs', t => {
  both()
  expect(install(), 'INSTALLED')
  for (const d of ['app.next', 'app.last']) put(join(root, d, 'save.txt'), d)
  const before = tree(), rename = fs.renameSync
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === join(root, 'manifest.json')) throw Object.assign(new Error('full'), { code: 'ENOSPC' })
    return rename(from, to)
  })
  expect(install(), 'FAILED')
  assert.deepEqual(tree(), before)
})
test('a junction inside .nextshift blocks install and uninstall', () => {
  both()
  const target = join(home, 'photos')
  put(join(target, '0123456789abcdef.md'), 'mine')
  mkdir(root)
  link(target, join(root, 'notes'))
  refused()
  if (process.platform === 'win32') fs.rmdirSync(join(root, 'notes')); else fs.unlinkSync(join(root, 'notes'))
  expect(install(), 'INSTALLED')
  link(target, join(root, 'notes'))
  expect(uninstall(), 'FAILED')
  assert.equal(read(join(target, '0123456789abcdef.md')), 'mine')
})
test('marks from somebody else in the new CODEX_HOME are not ours either', () => {
  both()
  expect(install(), 'INSTALLED')
  process.env.CODEX_HOME = join(home, 'other')
  put(join(home, 'other', 'AGENTS.md'), start + '\nmine\n' + end)
  refused()
})
test('the old CODEX_HOME became a link: no install that forgets it', () => {
  both()
  process.env.CODEX_HOME = join(home, 'config')
  put(join(home, 'config', 'AGENTS.md'), original)
  expect(install(), 'INSTALLED')
  fs.renameSync(join(home, 'config'), join(home, 'moved'))
  link(join(home, 'moved'), join(home, 'config'))
  delete process.env.CODEX_HOME
  refused()
  assert.match(expect(uninstall(), 'PROBLEMS'), /by hand/)
})
if (process.platform === 'win32') test('the same CODEX_HOME in other letters keeps its part', () => {
  put(join(home, 'Config', 'AGENTS.md'), original)
  for (const x of ['Config', 'config']) {
    process.env.CODEX_HOME = join(home, x)
    expect(install(), 'INSTALLED')
    assert.equal(read(join(home, 'Config', 'AGENTS.md')).split(start).length, 2)
  }
  expect(uninstall(), 'REMOVED')
  assert.equal(read(join(home, 'Config', 'AGENTS.md')), original)
})
test('a junction inside the program: nothing behind it is deleted', () => {
  for (const again of [install, uninstall]) {
    both()
    expect(install(), 'INSTALLED')
    const outside = join(home, 'my-scripts'), src = join(root, 'app', 'src')
    mkdir(outside)
    for (const f of fs.readdirSync(src)) fs.copyFileSync(join(src, f), join(outside, f))
    fs.rmSync(src, { recursive: true })
    link(outside, src)
    const before = tree(outside)
    again()
    assert.deepEqual(tree(outside), before)
    fs.rmSync(home, { recursive: true })
  }
})
test('the program is in use at uninstall: it can run again', t => {
  both()
  expect(install(), 'INSTALLED')
  const before = tree(join(root, 'app')), rename = fs.renameSync
  const busy = t.mock.method(fs, 'renameSync', (a, b) => { if (a === join(root, 'app')) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rename(a, b) })
  expect(uninstall(), 'PROBLEMS')
  assert.deepEqual(tree(join(root, 'app')), before)
  busy.mock.restore()
  expect(uninstall(), 'REMOVED')
  assert.ok(!fs.existsSync(root))
})
test('the settings are in use at uninstall: no REMOVED, and it can run again', t => {
  both()
  expect(install(), 'INSTALLED')
  put(join(root, 'config.json'), '{"preview":false}')
  const rm = fs.rmSync
  const busy = t.mock.method(fs, 'rmSync', (f, ...args) => { if (basename(String(f)) === 'config.json') throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return rm(f, ...args) })
  expect(uninstall(), 'PROBLEMS')
  assert.ok(fs.existsSync(app))
  busy.mock.restore()
  expect(uninstall(), 'REMOVED')
  assert.ok(!fs.existsSync(root))
})
