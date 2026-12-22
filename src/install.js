// Adds nextshift to Codex and Antigravity, and takes exactly that out again.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatFiles, claudeFolder } from './chats.js'
import { home, previewIsOn, writeFile } from './store.js'
import { findProgram } from './system.js'

const SOURCE = fileURLToPath(new URL('..', import.meta.url))
const PARTS = ['bin', 'src', 'skill', 'package.json', 'LICENSE']
const OURS = '<!-- made by nextshift -->', START = '<!-- nextshift start -->', END = '<!-- nextshift end -->'
const appFolder = () => path.join(home(), 'app')
const manifestFile = () => path.join(home(), 'manifest.json')
const app = () => path.join(appFolder(), 'bin', 'nextshift.js').replaceAll('\\', '/')
const hash = data => crypto.createHash('sha256').update(data).digest('hex')
const read = file => { try { return fs.readFileSync(file) } catch (e) { if (e.code === 'ENOENT') return null; throw e } }

/** The AIs, whether they are on this computer, and the places for the skill and for the standing instructions. */
function places() {
  const user = os.homedir(), codex = process.env.CODEX_HOME || path.join(user, '.codex'), gemini = path.join(user, '.gemini')
  const other = read(path.join(codex, 'AGENTS.override.md'))
  return [
    { ai: 'Codex', there: fs.existsSync(codex) || !!findProgram('codex'), skill: path.join(user, '.agents', 'skills', 'nextshift'), rules: path.join(codex, other?.toString().trim() ? 'AGENTS.override.md' : 'AGENTS.md') },
    { ai: 'Antigravity', there: fs.existsSync(path.join(gemini, 'antigravity-cli')) || fs.existsSync(path.join(gemini, 'antigravity')) || !!findProgram('agy'), skill: path.join(gemini, 'config', 'skills', 'nextshift'), rules: path.join(gemini, 'GEMINI.md') },
  ]
}

const block = () => `${START}\nIf the user says only "take over", "接手" or "nextshift" (also with a project name or an id), use the skill nextshift: read its SKILL.md and follow it. Otherwise ignore this part.\n${END}\n`
const skillText = () => fs.readFileSync(path.join(SOURCE, 'skill', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n').replaceAll('{{APP}}', app())

/** Is a folder of this path a link (also a junction)? Then nextshift writes and deletes nothing there. */
function link(file) {
  const top = os.homedir()
  for (let here = file; here !== top && path.dirname(here) !== here; here = path.dirname(here)) {
    if (fs.lstatSync(here, { throwIfNoEntry: false })?.isSymbolicLink()) return here
  }
  return null
}

function readManifest() {
  try {
    const m = JSON.parse(fs.readFileSync(manifestFile(), 'utf8'))
    return m?.made === 'nextshift' ? m : null
  } catch { return null }
}

const count = (text, part) => text.split(part).length - 1

/** The bytes of a file without our block, or null when it is not clear which bytes are ours. */
export function without(data, added) {
  if (!data.includes(START) && !data.includes(END)) return data
  // Only our own part counts, whatever the manifest says.
  const bytes = Buffer.from(String(added ?? ''), 'base64'), own = bytes.toString('latin1').trim()
  if (own.startsWith(START) && own.endsWith(END) && count(own, START) === 1 && count(own, END) === 1) {
    const at = data.indexOf(bytes)
    if (at >= 0 && data.indexOf(bytes, at + 1) < 0) {
      const rest = Buffer.concat([data.subarray(0, at), data.subarray(at + bytes.length)])
      if (!rest.includes(START) && !rest.includes(END)) return rest
    }
  }
  // The user or an editor changed something around it. The two marks still show the place, if each is there once.
  const text = data.toString('latin1'), a = text.indexOf(START), b = text.indexOf(END)
  if (count(text, START) !== 1 || count(text, END) !== 1 || b < a) return null
  let end = b + END.length
  if (text.startsWith('\r\n', end)) end += 2
  else if (text[end] === '\n') end += 1
  return Buffer.concat([data.subarray(0, a), data.subarray(end)])
}

export function install() {
  const all = places(), use = all.filter(p => p.there), old = readManifest(), problems = []
  if (!use.length) return ['FAILED', 'Neither Codex nor Antigravity was found on this computer. Install one of them first. Nothing was changed.']
  // Look first. Nothing is written before every place is clear.
  if (fs.existsSync(home()) && !old && fs.readdirSync(home()).some(x => !['state', 'notes', 'config.json'].includes(x))) problems.push(`${home()} exists, and nextshift did not make it.`)
  if (path.resolve(SOURCE) === path.resolve(appFolder())) problems.push('This is the installed copy. Run "install" from the downloaded folder.')
  const plan = []
  for (const p of use) {
    for (const x of [path.join(p.skill, 'SKILL.md'), p.rules]) { const l = link(x); if (l) problems.push(`${l} is a link to another place.`) }
    const file = path.join(p.skill, 'SKILL.md'), now = read(file)
    if (fs.existsSync(p.skill) && !now?.includes(OURS)) problems.push(`${p.skill} exists, and nextshift did not make it.`)
    const data = read(p.rules), clear = data && without(data, old?.rules?.[p.ai]?.added)
    if (data && !clear) problems.push(`${p.rules} has the marks of nextshift more than once. Take them out by hand.`)
    plan.push({ ...p, file, before: now, data, clear: clear ?? Buffer.alloc(0), existed: old?.rules?.[p.ai]?.existed ?? !!data })
  }
  if (link(home())) problems.push(`${home()} is a link to another place.`)
  if (problems.length) return ['FAILED', [...new Set(problems), 'Nothing was changed.'].join('\n')]

  const undo = [], manifest = { made: 'nextshift', rules: {}, skills: {}, folders: old?.folders ?? [] }
  const folder = place => {
    const missing = []
    for (let x = place; !fs.existsSync(x); x = path.dirname(x)) missing.unshift(x)
    for (const x of missing) { fs.mkdirSync(x); undo.push(() => fs.rmdirSync(x)); manifest.folders.push(x) }
  }
  const put = (file, text, before) => {
    undo.push(() => (before === null ? fs.rmSync(file, { force: true }) : fs.writeFileSync(file, before)))
    // Not by a new file in its place: that would change who may read it.
    fs.writeFileSync(file, text)
  }
  try {
    const next = appFolder() + '.next', last = appFolder() + '.last'
    if (!fs.existsSync(home())) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); undo.push(() => fs.rmSync(home(), { recursive: true, force: true })) }
    fs.rmSync(next, { recursive: true, force: true })
    fs.rmSync(last, { recursive: true, force: true })
    undo.push(() => fs.rmSync(next, { recursive: true, force: true }))
    for (const x of PARTS) fs.cpSync(path.join(SOURCE, x), path.join(next, x), { recursive: true })
    if (fs.existsSync(appFolder())) { fs.renameSync(appFolder(), last); undo.push(() => fs.renameSync(last, appFolder())) }
    undo.push(() => fs.rmSync(appFolder(), { recursive: true, force: true }))
    fs.renameSync(next, appFolder())
    for (const p of plan) {
      folder(p.skill)
      put(p.file, skillText(), p.before)
      manifest.skills[p.ai] = hash(skillText())
      folder(path.dirname(p.rules))
      const crlf = p.clear.includes('\r\n'), line = crlf ? '\r\n' : '\n', at = p.clear.length
      const gap = !at ? '' : p.clear.at(-1) === 10 ? line : line + line
      const added = Buffer.from((gap + block().replaceAll('\n', line)))
      put(p.rules, Buffer.concat([p.clear, added]), p.data)
      manifest.rules[p.ai] = { added: added.toString('base64'), existed: p.existed }
    }
    const before = read(manifestFile())
    undo.push(() => (before ? fs.writeFileSync(manifestFile(), before) : fs.rmSync(manifestFile(), { force: true })))
    writeFile(manifestFile(), JSON.stringify(manifest, null, 2))
    fs.rmSync(last, { recursive: true, force: true })
  } catch (e) {
    const left = []
    for (const back of undo.reverse()) try { back() } catch (x) { left.push(x.path ?? x.message) }
    return ['FAILED', `Something could not be written (${e.code ?? e.name}): ${e.path ?? ''}\n${left.length ? 'These places could not be put back: ' + left.join(', ') : 'Everything is as it was before.'}`]
  }
  return ['INSTALLED', `nextshift is ready for ${use.map(p => p.ai).join(' and ')}.\nOpen a new chat there and say: take over (or 接手)\nCheck it:    node "${app()}" doctor\nTake it out: node "${app()}" uninstall`]
}

export function uninstall() {
  const m = readManifest(), notes = []
  if (!m) return ['FAILED', `nextshift is not installed here, or ${manifestFile()} is damaged. Nothing was changed.`]
  if (link(home())) return ['FAILED', `${home()} is a link to another place. Nothing was changed.`]
  // Only fixed places. The manifest says what was added there, never where to delete.
  for (const p of places().flatMap(p => (p.ai === 'Codex' ? [p, { ...p, rules: path.join(path.dirname(p.rules), 'AGENTS.md') }, { ...p, rules: path.join(path.dirname(p.rules), 'AGENTS.override.md') }] : [p]))) {
    if (!link(p.rules)) {
      const data = read(p.rules)
      if (data?.includes(START) || data?.includes(END)) {
        const rest = without(data, m.rules?.[p.ai]?.added)
        if (!rest) notes.push(`${p.rules}: the marks of nextshift are not clear. Take that part out by hand.`)
        else if (!rest.length && m.rules?.[p.ai]?.existed === false) fs.rmSync(p.rules)
        else fs.writeFileSync(p.rules, rest)
      }
    } else if (read(p.rules)?.includes(START)) notes.push(`${p.rules} is a link now. Take the part of nextshift out by hand.`)
    const file = path.join(p.skill, 'SKILL.md'), now = link(file) ? null : read(file)
    if (now && (now.includes(OURS) || m.skills?.[p.ai])) {
      if (hash(now) === m.skills?.[p.ai]) fs.rmSync(file)
      else {
        const kept = path.join(p.skill, 'SKILL-changed-by-you.md')
        fs.renameSync(file, kept)
        notes.push(`You changed ${file}. It is kept as ${kept}.`)
      }
    }
  }
  const mine = new Set(places().flatMap(p => [p.skill, p.rules].flatMap(x => { const up = []; for (let y = x; y !== path.dirname(y); y = path.dirname(y)) up.push(y); return up })))
  const folders = [...new Set([...places().map(p => p.skill), ...(Array.isArray(m.folders) ? m.folders.filter(x => mine.has(x) && x !== os.homedir()) : [])])]
  // Only empty folders, the deepest first.
  for (const x of folders.sort((a, b) => b.length - a.length)) try { if (!link(x)) fs.rmdirSync(x) } catch { /* not empty, or gone */ }
  if (notes.some(n => n.includes('by hand'))) return ['PROBLEMS', [...notes, `Then run this again. ${home()} stays until then.`].join('\n')]
  fs.rmSync(home(), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  return ['REMOVED', [...notes, 'nextshift is out, with its notes and settings. What Codex or Antigravity already read stays in their own chat history.'].join('\n')]
}

export function doctor() {
  const lines = [], m = readManifest()
  let bad = 0
  const check = (ok, good, wrong) => { lines.push(`${ok ? 'ok ' : 'NO '} ${ok ? good : wrong}`); if (!ok) bad++ }
  check(true, `Node.js ${process.versions.node}`)
  let chats = []
  try { chats = chatFiles() } catch { /* shown below */ }
  check(chats.length, `${chats.length} saved chats of Claude Code`, `no saved chat in ${claudeFolder()}`)
  check(m && fs.existsSync(app()), 'nextshift is installed', 'nextshift is not installed: run install')
  const use = places().filter(p => p.there)
  check(use.length, `found: ${use.map(p => p.ai).join(', ')}`, 'neither Codex nor Antigravity was found')
  for (const p of use) {
    check(read(path.join(p.skill, 'SKILL.md'))?.includes(app()), `${p.ai}: the skill is there`, `${p.ai}: the skill is missing: run install`)
    check(read(p.rules)?.includes(START), `${p.ai}: the words are known`, `${p.ai}: the part in ${p.rules} is missing: run install`)
    const name = p.ai === 'Codex' ? 'codex' : 'agy'
    lines.push(findProgram(name) ? `ok  ${p.ai}: a new window can be opened` : `--  ${p.ai}: the command "${name}" was not found. nextshift works only in a chat that is already in the project`)
  }
  lines.push(`--  preview before sharing: ${previewIsOn() ? 'on' : 'OFF'}`)
  return [bad ? 'PROBLEMS' : 'OK', lines.join('\n')]
}
