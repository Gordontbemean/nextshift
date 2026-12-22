// Adds nextshift to Codex and Antigravity, and takes exactly that out again.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatFiles, claudeFolder, plain } from './chats.js'
import { command } from './handover.js'
import { handoverFiles, home, previewIsOn, writeFile } from './store.js'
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
const skillText = () => fs.readFileSync(path.join(SOURCE, 'skill', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n').replaceAll('{{NODE}}', command(app()))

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

/**
 * Deletes the files of one version of the program. Only files that are still as nextshift made them, and never through a link.
 * What stays belongs to the user, or is in use. Returns whether something stays.
 */
function removeApp(folder, files) {
  if (!link(folder)) for (const [x, made] of Object.entries(files && typeof files === 'object' ? files : {})) {
    const file = path.join(folder, x)
    if (!/^(?:(?:bin|src|skill)\/[\w.-]+|package\.json|LICENSE)$/.test(x) || link(file)) continue
    try { if (hash(fs.readFileSync(file)) === made) fs.rmSync(file, { maxRetries: 5, retryDelay: 200 }) } catch { /* gone, or in use */ }
  }
  emptyFolders(folder, ['bin', 'src', 'skill'])
  return fs.existsSync(folder)
}
const emptyFolders = (top, parts) => { for (const x of [...parts.map(p => path.join(top, p)), top]) try { if (!link(x)) fs.rmdirSync(x) } catch { /* not empty, or gone */ } }
const same = (a, b) => plain(a) === plain(b)

/** An unused name next to the skill for a version that the user changed. */
function keep(file) {
  for (let n = 1; ; n++) {
    const to = path.join(path.dirname(file), `SKILL-changed-by-you${n > 1 ? '-' + n : ''}.md`)
    if (!fs.lstatSync(to, { throwIfNoEntry: false })) { fs.renameSync(file, to); return to }
  }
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
  const all = places(), use = all.filter(p => p.there), old = readManifest(), problems = [], notes = []
  if (!use.length) return ['FAILED', 'Neither Codex nor Antigravity was found on this computer. Install one of them first. Nothing was changed.']
  // Look first. Nothing is written before every place is clear.
  if (path.resolve(SOURCE) === path.resolve(appFolder())) problems.push('This is the installed copy. Run "install" from the downloaded folder.')
  for (const x of ['', 'app', 'app.next', 'app.last', 'state', 'notes', 'config.json', 'manifest.json']) { const l = link(path.join(home(), x)); if (l) problems.push(`${l} is a link to another place.`) }
  if (!problems.length && !old && fs.existsSync(home())) {
    // A handover from the downloaded folder makes only its state and its notes. Settings of an unknown origin could turn the preview off.
    const ours = handoverFiles().flatMap(x => x.files)
    const strange = fs.readdirSync(home()).flatMap(x => (['state', 'notes'].includes(x) ? fs.readdirSync(path.join(home(), x)).map(y => path.join(x, y)).filter(y => !ours.includes(path.join(home(), y))) : [x]))
    if (strange.length) problems.push(`${home()} holds something that nextshift did not make: ${strange.slice(0, 3).join(', ')}`)
  }
  const plan = []
  for (const p of use) {
    const file = path.join(p.skill, 'SKILL.md'), before = old?.rules?.[p.ai], bad = [file, p.rules].map(link).filter(Boolean)
    if (bad.length) { problems.push(...bad.map(l => `${l} is a link to another place.`)); continue }
    // Codex can read another file now than at the last install (CODEX_HOME). What we know of the old one says nothing about the new one.
    const moved = !!before && (!ruleFile(before.file) || !same(before.file, p.rules)), was = moved ? null : before
    if (moved && (!ruleFile(before.file) || link(before.file))) { problems.push(`${p.ai}: the last install wrote to ${before.file ?? 'a place that is not known'}, and that is a link now or not clear. Run "uninstall" first.`); continue }
    const now = read(file)
    if (fs.existsSync(p.skill) && !(old?.skills?.[p.ai] || now?.includes(OURS))) problems.push(`${p.skill} exists, and nextshift did not make it.`)
    const data = read(p.rules), marked = data && (data.includes(START) || data.includes(END))
    const clear = data && (marked && !was ? null : without(data, was?.added))
    if (data && !clear) problems.push(`${p.rules} already has marks of nextshift that this copy did not make, or has them more than once. Take them out by hand.`)
    plan.push({ ...p, file, before: now, changed: !!now && hash(now) !== old?.skills?.[p.ai], data, clear: clear ?? Buffer.alloc(0), existed: was ? was.existed : !!data })
    if (moved) {
      const text = read(before.file), rest = text && without(text, before.added)
      if (text && !rest) problems.push(`${before.file}: the marks of nextshift are not clear. Take that part out by hand.`)
      else if (text && rest !== text) plan.at(-1).move = { file: before.file, before: text, rest }
    }
  }
  if (problems.length) return ['FAILED', [...new Set(problems), 'Nothing was changed.'].join('\n')]

  const undo = [], manifest = { made: 'nextshift', files: {}, rules: { ...old?.rules }, skills: { ...old?.skills }, folders: old?.folders ?? [] }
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
  const next = appFolder() + '.next', last = appFolder() + '.last'
  try {
    if (!fs.existsSync(home())) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); undo.push(() => fs.rmdirSync(home())) }
    // Left over from an install that was broken off.
    for (const x of [next, last]) if (fs.existsSync(x)) fs.renameSync(x, `${x}-${Date.now()}`)
    undo.push(() => fs.rmSync(next, { recursive: true, force: true }))
    for (const x of PARTS) fs.cpSync(path.join(SOURCE, x), path.join(next, x), { recursive: true })
    for (const x of PARTS.flatMap(x => (fs.statSync(path.join(next, x)).isDirectory() ? fs.readdirSync(path.join(next, x)).map(y => x + '/' + y) : [x]))) manifest.files[x] = hash(fs.readFileSync(path.join(next, x)))
    if (fs.existsSync(appFolder())) { fs.renameSync(appFolder(), last); undo.push(() => fs.renameSync(last, appFolder())) }
    undo.push(() => fs.rmSync(appFolder(), { recursive: true, force: true }))
    fs.renameSync(next, appFolder())
    for (const p of plan) {
      folder(p.skill)
      if (p.changed) {
        const kept = keep(p.file)
        undo.push(() => fs.renameSync(kept, p.file))
        notes.push(`You changed ${p.file}. Your version is kept as ${kept}.`)
      }
      put(p.file, skillText(), p.changed ? null : p.before)
      manifest.skills[p.ai] = hash(skillText())
      folder(path.dirname(p.rules))
      const crlf = p.clear.includes('\r\n'), line = crlf ? '\r\n' : '\n', at = p.clear.length
      const gap = !at ? '' : p.clear.at(-1) === 10 ? line : line + line
      const added = Buffer.from((gap + block().replaceAll('\n', line)))
      put(p.rules, Buffer.concat([p.clear, added]), p.data)
      if (p.move) put(p.move.file, p.move.rest, p.move.before)
      manifest.rules[p.ai] = { file: p.rules, added: added.toString('base64'), existed: p.existed }
    }
    const before = read(manifestFile())
    undo.push(() => (before ? fs.writeFileSync(manifestFile(), before) : fs.rmSync(manifestFile(), { force: true })))
    writeFile(manifestFile(), JSON.stringify(manifest, null, 2))
  } catch (e) {
    const left = []
    for (const back of undo.reverse()) try { back() } catch (x) { left.push(x.path ?? x.message) }
    return ['FAILED', `Something could not be written (${e.code ?? e.name}): ${e.path ?? ''}\n${left.length ? 'These places could not be put back: ' + left.join(', ') : 'Everything is as it was before.'}`]
  }
  // The new version is complete. The old one goes now, and what the user put there stays.
  if (fs.existsSync(last) && removeApp(last, old?.files)) {
    const kept = `${last}-${Date.now()}`
    let where = last
    try { fs.renameSync(last, kept); where = kept } catch { /* in use */ }
    notes.push(`You put or changed something in the folder of the old version, or it is still in use. It is in ${where}`)
  }
  const node = command(app())
  return ['INSTALLED', [...notes, `nextshift is ready for ${use.map(p => p.ai).join(' and ')}.\nOpen a new chat there and say: take over (or 接手)\nCheck it:    ${node} doctor\nTake it out: ${node} uninstall`].join('\n')]
}

/** A place for standing instructions that nextshift can have written to. Only the part between our marks is touched there. */
const ruleFile = file => typeof file === 'string' && path.isAbsolute(file) && ['AGENTS.md', 'AGENTS.override.md', 'GEMINI.md'].includes(path.basename(file))

export function uninstall() {
  const m = readManifest(), notes = [], hand = []
  if (!m) return ['FAILED', `nextshift is not installed here, or ${manifestFile()} is damaged. Nothing was changed.`]
  for (const x of ['', 'app', 'state', 'notes']) { const l = link(path.join(home(), x)); if (l) return ['FAILED', `${l} is a link to another place. Nothing was changed.`] }
  const all = places().filter(p => m.rules?.[p.ai] || m.skills?.[p.ai])
  for (const p of all) {
    // The place at the time of the install: CODEX_HOME can be another one now.
    const was = m.rules?.[p.ai], rules = was?.file, l = ruleFile(rules) && link(rules)
    if (!ruleFile(rules)) hand.push(`${p.ai}: it is not known where the part of nextshift is.`)
    else if (l) hand.push(`${l} is a link now. Take the part of nextshift out of ${rules} by hand.`)
    else {
      const data = read(rules)
      if (data?.includes(START) || data?.includes(END)) {
        const rest = without(data, was.added)
        if (!rest) hand.push(`${rules}: the marks of nextshift are not clear. Take that part out by hand.`)
        else if (!rest.length && was.existed === false) fs.rmSync(rules)
        else fs.writeFileSync(rules, rest)
      }
    }
    const file = path.join(p.skill, 'SKILL.md')
    if (link(file)) { if (fs.existsSync(file)) hand.push(`${link(file)} is a link now. Look at ${file} yourself.`); continue }
    const now = read(file)
    if (now && m.skills?.[p.ai]) {
      if (hash(now) === m.skills[p.ai]) fs.rmSync(file)
      else notes.push(`You changed ${file}. It is kept as ${keep(file)}.`)
    }
  }
  // Only empty folders that nextshift made, the deepest first.
  const mine = new Set(all.flatMap(p => [p.skill, m.rules?.[p.ai]?.file].filter(Boolean).flatMap(x => { const up = []; for (let y = path.dirname(x); y !== path.dirname(y); y = path.dirname(y)) up.push(y); return [...up, p.skill] })))
  const folders = (Array.isArray(m.folders) ? m.folders : []).filter(x => mine.has(x) && x !== os.homedir())
  for (const x of folders.sort((a, b) => b.length - a.length)) try { if (!link(x)) fs.rmdirSync(x) } catch { /* not empty, or gone */ }
  if (hand.length) return ['PROBLEMS', [...notes, ...hand, `Then run this again. The program in ${home()} stays until then.`].join('\n')]
  // First the notes and the settings: a left over "preview off" must not count for a later install. Then the whole program goes to another name in one step: until that works, this command can run again.
  const gone = path.join(home(), 'app.removed-' + Date.now())
  try {
    for (const file of [...handoverFiles().flatMap(x => x.files), path.join(home(), 'config.json')]) fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 200 })
    if (fs.existsSync(appFolder())) fs.renameSync(appFolder(), gone)
  } catch (e) { return ['PROBLEMS', [...notes, `Something is still in use (${e.code}): ${e.path ?? ''}. Close it and run this again.`].join('\n')] }
  try { fs.rmSync(manifestFile(), { force: true, maxRetries: 5, retryDelay: 200 }) } catch { notes.push(`${manifestFile()} is in use. Delete it yourself.`) }
  if (fs.existsSync(gone) && removeApp(gone, m.files)) notes.push(`You put or changed something in the folder of the program, or it is still in use. It is in ${gone}`)
  emptyFolders(home(), ['state', 'notes'])
  if (fs.existsSync(home())) notes.push(`${home()} stays, because it holds files that nextshift did not make or could not delete.`)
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
    check(read(p.rules)?.includes(START), `${p.ai}: the words are known, in ${p.rules}`, `${p.ai}: the part in ${p.rules} is missing: run install`)
    const name = p.ai === 'Codex' ? 'codex' : 'agy'
    lines.push(findProgram(name) ? `ok  ${p.ai}: the command "${name}" was found, for a new window` : `--  ${p.ai}: the command "${name}" was not found. nextshift works only in a chat that is already in the project`)
  }
  lines.push(`--  preview before sharing: ${previewIsOn() ? 'on' : 'OFF'}`)
  return [bad ? 'PROBLEMS' : 'OK', lines.join('\n')]
}
