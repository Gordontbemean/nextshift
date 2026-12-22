import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import cp from 'node:child_process'
import { join } from 'node:path'
import { isInside, plain, findChat, readChat } from '../src/chats.js'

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
function dir(...parts) {
  const d = join(home, ...parts)
  fs.mkdirSync(d, { recursive: true })
  return d
}
const human = { kind: 'human' }
const user = (content, origin = human) => ({ type: 'user', origin, message: { content } })
const queued = prompt => ({ type: 'attachment', attachment: { type: 'queued_command', origin: human, prompt } })
const bot = (...content) => ({ type: 'assistant', message: { content } })
const text = text => ({ type: 'text', text })
const tool = (id, name, input = {}) => ({ type: 'tool_use', id, name, input })
const result = (tool_use_id, content) => ({ type: 'tool_result', tool_use_id, content })
function log(name, cwd, minute, ...rows) {
  const f = join(dir('.claude', 'projects', 'bucket'), name + '.jsonl')
  fs.writeFileSync(f, rows.map((r, i) => JSON.stringify({
    cwd, timestamp: new Date(Date.UTC(2026, 0, 1, 0, minute + i)).toISOString(), ...r
  })).join('\r\n'))
  return f
}
test('explicit project, nearest ancestor, then latest human across projects', () => {
  const root = dir('repo'), inner = dir('repo', 'lib'), cwd = dir('repo', 'lib', 'src')
  const other = dir('repo-old')
  const stale = log('old', inner, 1, user('old'), { ...bot(text('later')), timestamp: '2030-01-01T00:00:00Z' })
  const latest = log('local', inner, 5, user('local'), queued('no push'))
  log('middle', inner, 5, { ...user('before queue'), timestamp: '2026-01-01T00:05:30.000Z' })
  const outer = log('outer', root, 8, user('outside'))
  const global = log('global', other, 10, user('global'))
  fs.utimesSync(stale, new Date(), new Date(Date.now() + 60000))
  const pick = project => findChat({ cwd, project }).file
  assert.equal(pick(), latest)
  assert.equal(pick('repo'), outer)
  assert.equal(pick(other), global)
  assert.equal(findChat({ cwd: dir('repo-copy') }).file, global)
  assert.throws(() => pick('rep'))
})
test('duplicate names require a path and errors name no candidates', () => {
  const a = dir('privateA', 'same'), b = dir('privateB', 'same')
  log('a', a, 1, user('hidden'))
  log('b', b, 2, user('hidden'))
  assert.throws(() => findChat({ cwd: a, project: 'same' }), e => !/private|hidden/.test(e.message))
  assert.equal(findChat({ cwd: b, project: a }).folder, a)
  // Named, or around the current folder: known. Only the newest of all is a guess, but not if it is the chat of exactly this folder.
  assert.deepEqual([findChat({ cwd: b, project: a }).guessed, findChat({ cwd: a }).guessed, findChat({ cwd: dir('else') }).guessed], [undefined, false, true])
  log('c', home, 3, user('hidden'))
  assert.deepEqual([findChat({ cwd: home }).guessed, findChat({ cwd: dir('else') }).guessed], [false, true])
})
// Another version of Claude Code can save the messages in another form. Its newest chat then still counts, and the notes warn.
test('an unclear message does not make its chat newer, but a chat with only unclear ones counts by them', () => {
  const cwd = dir('outside')
  const real = log('a', dir('real'), 5, user('limit'))
  log('c', dir('mixed'), 0, { ...user('early'), timestamp: '1970-01-01T00:00:01Z' }, user('late but unclear', {}))
  assert.equal(findChat({ cwd }).file, real)
  const unknown = log('b', dir('other'), 9, user('maybe', {}))
  assert.equal(findChat({ cwd }).file, unknown)
})
test('a chat of a folder around the current one is a guess when another project begins in between', () => {
  const guess = (...at) => findChat({ cwd: dir(...at) }).guessed
  log('w', dir('work'), 1, user('x'))
  dir('work', 'public', '.git')
  dir('work', 'app')
  fs.writeFileSync(join(home, 'work', 'app', 'package.json'), '{}')
  assert.deepEqual([guess('work'), guess('work', 'notes'), guess('work', 'public', 'src'), guess('work', 'app', 'src')], [false, false, true, true])
  // One Git project with parts, and one that lies in it.
  log('m', dir('mono'), 2, user('x'))
  dir('mono', '.git')
  dir('mono', 'part', 'src')
  fs.writeFileSync(join(home, 'mono', 'part', 'package.json'), '{}')
  dir('mono', 'module', 'src')
  fs.writeFileSync(join(home, 'mono', 'module', '.git'), 'gitdir: elsewhere')
  assert.deepEqual([guess('mono', 'part', 'src'), guess('mono', 'module', 'src')], [false, true])
  // A mark on the folder around does not make the marked folder in it a part, as long as there is no Git project around both.
  fs.writeFileSync(join(home, 'work', 'CLAUDE.md'), 'rules for all')
  dir('.git') // the home folder in Git is no project
  assert.deepEqual([guess('work', 'notes'), guess('work', 'app', 'src')], [false, true])
})
test('a path of a project counts from the folder of the user, also with ~', () => {
  log('a', dir('public'), 1, user('x'))
  const b = log('b', dir('work', 'public'), 2, user('y'))
  const cwd = dir('work'), old = process.cwd()
  process.chdir(home) // the second process starts here
  try {
    for (const project of ['./public', '~/work/public', '../work/public', ' ./public ']) assert.equal(findChat({ cwd, project }).file, b, project)
    assert.equal(findChat({ cwd: join(cwd, 'public'), project: '.' }).file, b)
    assert.equal(findChat({ cwd: dir('work', 'public', 'src'), project: ' .. ' }).file, b)
    const c = log('c', home, 3, user('z'))
    assert.equal(findChat({ cwd, project: '~' }).file, c)
  } finally { process.chdir(old) }
})
test('two projects whose names differ only in large and small letters', t => {
  const top = dir('Both')
  if (process.platform === 'win32') cp.spawnSync(join(process.env.SystemRoot, 'System32', 'fsutil.exe'), ['file', 'setCaseSensitiveInfo', top, 'enable'], { windowsHide: true })
  const [one, two] = ['App', 'app'].map(x => join(top, x))
  fs.mkdirSync(one)
  // Where both are the same folder, both ways to write it are one project.
  try { fs.mkdirSync(two) } catch {
    const only = log('only', one, 1, user('x'))
    return assert.deepEqual([findChat({ cwd: home, project: two }).file, isInside(join(two, 'x'), one)], [only, true])
  }
  const a = log('a', one, 1, user('x')), b = log('b', two, 2, user('y'))
  assert.deepEqual([one, two].map(project => findChat({ cwd: home, project }).file), [a, b])
  assert.deepEqual([one, two].map(cwd => findChat({ cwd }).file), [a, b])
  assert.deepEqual([isInside(join(one, 'x'), one), isInside(join(two, 'x'), one)], [true, false])
})
test('words from another project in the same chat are named', () => {
  dir('one', '.git')
  dir('two', '.git')
  const at = (cwd, content) => ({ ...user(content), cwd })
  const c = readChat(log('m', dir('one', 'src'), 1, user('first'), at(dir('two', 'lib'), 'second')))
  assert.deepEqual([c.folder, c.elsewhere], [dir('two'), [dir('one')]])
  assert.deepEqual(readChat(log('n', home, 1, user('hello'), at(dir('two'), 'go'), at(dir('two', 'lib'), 'on'))).elsewhere, [])
  // Also one that lies inside this project. A part of the same Git project is none.
  dir('work', 'private', '.git')
  const inner = readChat(log('i', dir('work', 'private'), 1, user('Customer: Alice'), at(dir('work'), 'Fix the public site')))
  assert.deepEqual([inner.folder, inner.elsewhere], [dir('work'), [dir('work', 'private')]])
  dir('two', 'part')
  fs.writeFileSync(join(home, 'two', 'part', 'package.json'), '{}')
  assert.deepEqual(readChat(log('p', dir('two'), 1, user('x'), at(dir('two', 'part'), 'y'), at(dir('two'), 'z'))).elsewhere, [])
})
test('what the user typed after a command is not lost', () => {
  const typed = '<command-message>plan</command-message>\n<command-name>/plan</command-name>\n<command-args>Do not edit files</command-args>'
  const c = readChat(log('c', dir('repo'), 1, user('go'), { ...user(typed), origin: undefined }, { ...user('<command-name>/clear</command-name>\n<command-args></command-args>'), origin: undefined }))
  assert.deepEqual(c.said.slice(-1), [['NOT SURE', typed]])
  assert.equal(c.said.length, 2)
})
test('a chat in which only something was set is not the newest one, one with a task after a command is', () => {
  const cwd = dir('repo'), command = (name, words) => ({ ...user(`<command-name>/${name}</command-name>\n<command-message>${name}</command-message>\n<command-args>${words}</command-args>`), origin: undefined })
  const task = log('a', cwd, 1, user('Do not commit. Fix the parser.'))
  log('b', cwd, 9, command('model', 'opus'), command('effort', 'high'))
  log('d', cwd, 10, { ...command('model', 'opus'), origin: human })
  assert.equal(findChat({ cwd }).file, task)
  const plan = log('c', cwd, 20, command('plan', 'the new page'))
  assert.equal(findChat({ cwd }).file, plan)
  // Two commands in one entry: the limit in the second one stays.
  const both = [command('model', 'opus'), command('plan', 'Do not edit files')].map(r => text(r.message.content))
  assert.match(readChat(log('e', cwd, 30, { ...user(both), origin: undefined })).said[0][1], /Do not edit files/)
})
test('compare instants even across different time zone offsets', () => {
  const cwd = dir('one')
  log('a', cwd, 0, { ...user('early'), timestamp: '2026-01-01T10:00:00+02:00' })
  const later = log('b', cwd, 0, { ...user('late'), timestamp: '2026-01-01T09:00:00Z' })
  assert.equal(findChat({ cwd }).file, later)
})
test('keep limits, queued text and answers in place, distinguish uncertain words and tool output', () => {
  const first = '  不要 push\r\n保留  空格\t', q = 'AskUserQuestion'
  const f = log('mixed', dir('repo'), 0, user(first), queued('wait'),
    bot(tool('q', q), tool('x', 'Read')), user([text('before'), result('q', '只读'), text('after')]),
    user([result('x', 'not a wish')]), user('uncertain', {}), user('automatic', { kind: 'peer' }),
    { ...user('old summary'), isCompactSummary: true }, { ...user('branch'), isSidechain: true })
  fs.appendFileSync(f, '\n{"unfinished":')
  const c = readChat(f)
  assert.equal(c.summary, 'old summary')
  assert.equal(c.broken, 1)
  assert.deepEqual(c.said.map(([who, s]) => [who, s.replace(/^\[answer to a question of Claude\] /, '')]),
    [['USER', first], ['USER', 'wait'], ['USER', 'before'], ['USER', '只读'], ['USER', 'after'], ['NOT SURE', 'uncertain']])
})
test('a later answer counts even without a separate human text block', () => {
  const cwd = dir('repo')
  const f = log('ask', cwd, 1, user('work'), bot(tool('q', 'AskUserQuestion')),
    user([result('q', 'do not delete')], {}))
  log('other', cwd, 2, user('older'))
  assert.equal(findChat({ cwd }).file, f)
  assert.match(readChat(f).said.at(-1)[1], /do not delete/)
})
test('from home into a marked subproject, retain the last 25 steps only', () => {
  const sub = dir('repo', 'sub'), cwd = dir('repo', 'sub', 'src')
  dir('repo', '.git')
  fs.writeFileSync(join(sub, 'PLAN.md'), '')
  const steps = Array.from({ length: 27 }, (_, i) => tool(i, 'Read', { file_path: join(sub, 'f' + i) }))
  const c = readChat(log('steps', home, 1, user('begin'), { ...bot(...steps), cwd }))
  assert.equal(c.folder, sub)
  assert.deepEqual(c.steps.map(s => s[1]), steps.slice(2).map(s => 'f' + s.id))
})
test('an answer in an entry of unclear origin keeps its place', () => {
  const c = readChat(log('q', dir('repo'), 1, bot(tool('q', 'AskUserQuestion')), user([text('Do not edit files'), result('q', 'Lift that'), text('Continue')], {})))
  assert.deepEqual(c.said.map(([who, s]) => who + ' ' + s.split('] ').at(-1)), ['NOT SURE Do not edit files', 'USER Lift that', 'NOT SURE Continue'])
})
test('an entry without words does not make a chat newer', () => {
  const a = log('a', dir('one'), 1, user('do it'))
  log('b', dir('two'), 5, user([result('x', 'output')]))
  assert.equal(findChat({ cwd: dir('else') }).file, a)
})
test('Claude was started in a folder inside the project', () => {
  dir('A', '.git')
  const a = log('a', dir('A', 'src'), 1, user('do it'))
  log('b', dir('B'), 5, user('newer'))
  const c = findChat({ cwd: dir('A') })
  assert.deepEqual([c.file, c.folder], [a, dir('A')])
})
test('an empty answer to a question does not make a chat newer', () => {
  const a = log('a', dir('one'), 1, user('do it'))
  log('b', dir('two'), 5, bot(tool('q', 'AskUserQuestion')), user([result('q', '')], {}))
  assert.equal(findChat({ cwd: dir('else') }).file, a)
})
test('the whole Git project, whatever folder the messages came from', () => {
  dir('A', '.git')
  const src = dir('A', 'src'), tests = dir('A', 'tests')
  const two = log('a', src, 1, user('one'), { ...user('two'), cwd: tests })
  assert.equal(readChat(two).folder, dir('A'))
  assert.equal(readChat(log('u', src, 1, user('unclear', {}))).folder, dir('A'))
  dir('.git') // the home folder itself in Git: no project
  assert.equal(readChat(log('h', dir('plain'), 1, user('x'))).folder, dir('plain'))
})
test('a file that is gone, in a folder that is reached over a link, is still in the project', () => {
  const project = dir('real', 'A'), over = join(home, 'over')
  fs.symlinkSync(join(home, 'real'), over, process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(plain(join(over, 'A', 'new', 'gone.js')), plain(join(project, 'new', 'gone.js')))
  assert.ok(isInside(join(over, 'A', 'gone.js'), project))
  assert.ok(isInside(join(project, 'gone.js'), join(over, 'A')))
  assert.ok(!isInside(join(over, 'B', 'gone.js'), project))
})
test('a file that was reached over a link outside of the project: only its name in the project, not the way to it', () => {
  const project = dir('A', '.git') && dir('A')
  dir('PrivateClient')
  const over = join(home, 'PrivateClient', 'alias')
  fs.symlinkSync(project, over, process.platform === 'win32' ? 'junction' : 'dir')
  const files = [join(over, 'src', 'Gone.js'), join(home, 'PrivateClient', 'gone.js')]
  const c = readChat(log('a', project, 1, user('x'), bot(...files.map((file_path, i) => tool(i + 1, 'Edit', { file_path })))))
  assert.deepEqual(c.steps.map(s => s[1]), [join('src', 'Gone.js'), 'a file outside the project'])
})
test('files of steps count from the folder in which Claude was', () => {
  dir('A', '.git')
  const c = readChat(log('a', dir('A', 'src'), 1, user('x'), bot(tool(1, 'Read', { file_path: 'index.js' }), tool(2, 'Read', { file_path: '../README.md' }))))
  assert.deepEqual(c.steps.map(s => s[1]), [join('src', 'index.js'), 'README.md'])
})
