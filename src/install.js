// Adds nextshift to Codex and Antigravity, and takes exactly that out again.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chatFiles, claudeFolder, plain } from './chats.js'
import { command } from './handover.js'
import { forget, handoverFiles, home, language, ownFiles, previewIsOn, setLanguage, tell, writeFile } from './store.js'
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
  const user = os.homedir(), codex = path.resolve(process.env.CODEX_HOME || path.join(user, '.codex')), gemini = path.join(user, '.gemini')
  const other = read(path.join(codex, 'AGENTS.override.md'))
  return [
    { ai: 'Codex', there: fs.existsSync(codex) || !!findProgram('codex'), skill: path.join(user, '.agents', 'skills', 'nextshift'), rules: path.join(codex, other?.toString().trim() ? 'AGENTS.override.md' : 'AGENTS.md') },
    { ai: 'Antigravity', there: fs.existsSync(path.join(gemini, 'antigravity-cli')) || fs.existsSync(path.join(gemini, 'antigravity')) || !!findProgram('agy'), skill: path.join(gemini, 'config', 'skills', 'nextshift'), rules: path.join(gemini, 'GEMINI.md') },
  ]
}

const block = () => `${START}\nIf the user says only "take over", "接手" or "nextshift" (also with a project name or an id), use the skill nextshift: read its SKILL.md and follow it. Otherwise ignore this part.\n${END}\n`
const skillText = () => fs.readFileSync(path.join(SOURCE, 'skill', 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n').replaceAll('{{NODE}}', () => command(app()))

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

/** Up to 0.1.2 a relative CODEX_HOME could be recorded as-is. Never guess a new base directory. */
function resolveOldRules(manifest, all, t) {
  const was = manifest?.rules?.Codex
  if (typeof was?.file !== 'string' || path.isAbsolute(was.file)) return null
  const file = path.resolve(was.file), folder = path.dirname(all.find(p => p.ai === 'Codex').rules)
  const added = Buffer.from(String(was.added ?? ''), 'base64')
  if (process.env.CODEX_HOME && path.dirname(file) === folder && ['AGENTS.md', 'AGENTS.override.md'].includes(path.basename(file)) &&
      !link(file) && added.toString().replaceAll('\r\n', '\n').trim() === block().trim() && read(file)?.includes(added)) {
    was.file = file // only in memory until a successful install writes its new manifest
    return null
  }
  return t('An older install used a relative CODEX_HOME. Run this command in the original installation folder with the same CODEX_HOME and the original nextshift block in place. Nothing was changed.',
    '旧版使用了相对路径的 CODEX_HOME。请在当初执行安装的目录中，使用原来的 CODEX_HOME，并确认 nextshift 的规则段落还在，再运行这条命令。没有改动任何东西。')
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
      const after = data.subarray(at + bytes.length)
      // The user wrote something after our part: then the empty line before it stays, or two lines of the user become one.
      const rest = Buffer.concat([data.subarray(0, at + (after.toString('latin1').trim() ? bytes.indexOf(START) : 0)), after])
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

/** `lang`: the version, 'en' or 'zh'. Without it, an install over an old one keeps the language. */
export function install(lang = language()) {
  const t = tell(lang)
  const all = places(), use = all.filter(p => p.there), old = readManifest(), problems = [], notes = []
  const unresolved = resolveOldRules(old, all, t)
  if (unresolved) return ['FAILED', unresolved]
  if (!use.length) return ['FAILED', t('Neither Codex nor Antigravity was found on this computer. Install one of them first. Nothing was changed.', '这台电脑上没有找到 Codex 或 Antigravity，请先装其中一个。没有改动任何东西。')]
  // Look first. Nothing is written before every place is clear.
  if (path.resolve(SOURCE) === path.resolve(appFolder())) problems.push(t('This is the installed copy. Run "install" from the downloaded folder.', '这是已经装好的那一份。请在下载的文件夹里运行 install。'))
  for (const x of ['', 'app', 'app.next', 'app.last', 'state', 'notes', 'changed', 'config.json', 'manifest.json']) { const l = link(path.join(home(), x)); if (l) problems.push(t(`${l} is a link to another place.`, `${l} 是指向别处的链接。`)) }
  if (!problems.length && !old && fs.existsSync(home())) {
    // A handover from the downloaded folder makes only these files. Settings of an unknown origin could turn the preview off.
    const ours = ownFiles()
    const strange = fs.readdirSync(home()).flatMap(x => (['state', 'notes', 'changed'].includes(x) ? fs.readdirSync(path.join(home(), x)).map(y => path.join(x, y)).filter(y => !ours.includes(path.join(home(), y))) : [x]))
    if (strange.length) problems.push(t(`${home()} holds something that nextshift did not make: ${strange.slice(0, 3).join(', ')}`, `${home()} 里有不是 nextshift 创建的东西：${strange.slice(0, 3).join('、')}`))
  }
  const plan = []
  for (const p of use) {
    const file = path.join(p.skill, 'SKILL.md'), before = old?.rules?.[p.ai], bad = [file, p.rules].map(link).filter(Boolean)
    if (bad.length) { problems.push(...bad.map(l => t(`${l} is a link to another place.`, `${l} 是指向别处的链接。`))); continue }
    // Codex can read another file now than at the last install (CODEX_HOME). What we know of the old one says nothing about the new one.
    const moved = !!before && (!ruleFile(before.file) || !same(before.file, p.rules)), was = moved ? null : before
    if (moved && (!ruleFile(before.file) || link(before.file))) { problems.push(t(`${p.ai}: the last install wrote to ${before.file ?? 'a place that is not known'}, and that is a link now or not clear. Run "uninstall" first.`, `${p.ai}：上次安装写到了 ${before.file ?? '一个不清楚的位置'}，那里现在是链接或无法确认。请先运行 uninstall。`)); continue }
    const now = read(file)
    if (fs.existsSync(p.skill) && !(old?.skills?.[p.ai] || now?.includes(OURS))) problems.push(t(`${p.skill} exists, and nextshift did not make it.`, `${p.skill} 已经存在，而且不是 nextshift 创建的。`))
    const data = read(p.rules), marked = data && (data.includes(START) || data.includes(END))
    const clear = data && (marked && !was ? null : without(data, was?.added))
    if (data && !clear) problems.push(t(`${p.rules} already has marks of nextshift, but they are not complete, are there more than once, or no install is known that made them. Take them out by hand.`, `${p.rules} 里已经有 nextshift 的标记，但标记不完整、不止一组，或者查不到对应的安装记录。请手动删掉。`))
    plan.push({ ...p, file, before: now, changed: !!now && hash(now) !== old?.skills?.[p.ai], data, clear: clear ?? Buffer.alloc(0), existed: was ? was.existed : !!data })
    if (moved) {
      const text = read(before.file), rest = text && without(text, before.added)
      if (text && !rest) problems.push(t(`${before.file}: the marks of nextshift are not clear. Take that part out by hand.`, `${before.file}：nextshift 的标记不清楚，请手动删掉那一段。`))
      else if (text && rest !== text) plan.at(-1).move = { file: before.file, before: text, rest, remove: !rest.length && before.existed === false }
    }
  }
  if (problems.length) return ['FAILED', [...new Set(problems), t('Nothing was changed.', '没有改动任何东西。')].join('\n')]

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
    for (const x of [next, last]) if (fs.existsSync(x)) {
      const kept = `${x}-${Date.now()}`
      fs.renameSync(x, kept)
      undo.push(() => fs.renameSync(kept, x))
    }
    undo.push(() => fs.rmSync(next, { recursive: true, force: true }))
    // Not with cpSync: in Node.js 22 on Windows it fails in a folder with Chinese letters.
    for (const x of PARTS.flatMap(x => (fs.statSync(path.join(SOURCE, x)).isDirectory() ? fs.readdirSync(path.join(SOURCE, x)).map(y => path.join(x, y)) : [x]))) {
      fs.mkdirSync(path.dirname(path.join(next, x)), { recursive: true })
      fs.writeFileSync(path.join(next, x), fs.readFileSync(path.join(SOURCE, x)))
    }
    for (const x of PARTS.flatMap(x => (fs.statSync(path.join(next, x)).isDirectory() ? fs.readdirSync(path.join(next, x)).map(y => x + '/' + y) : [x]))) manifest.files[x] = hash(fs.readFileSync(path.join(next, x)))
    if (fs.existsSync(appFolder())) { fs.renameSync(appFolder(), last); undo.push(() => fs.renameSync(last, appFolder())) }
    undo.push(() => fs.rmSync(appFolder(), { recursive: true, force: true }))
    fs.renameSync(next, appFolder())
    for (const p of plan) {
      folder(p.skill)
      if (p.changed) {
        const kept = keep(p.file)
        undo.push(() => fs.renameSync(kept, p.file))
        notes.push(t(`You changed ${p.file}. Your version is kept as ${kept}.`, `你改过 ${p.file}，你的版本保存为 ${kept}。`))
      }
      put(p.file, skillText(), p.changed ? null : p.before)
      manifest.skills[p.ai] = hash(skillText())
      folder(path.dirname(p.rules))
      const crlf = p.clear.includes('\r\n'), line = crlf ? '\r\n' : '\n', at = p.clear.length
      const gap = !at ? '' : p.clear.at(-1) === 10 ? line : line + line
      const added = Buffer.from((gap + block().replaceAll('\n', line)))
      put(p.rules, Buffer.concat([p.clear, added]), p.data)
      if (p.move?.remove) {
        fs.unlinkSync(p.move.file)
        undo.push(() => fs.writeFileSync(p.move.file, p.move.before))
      } else if (p.move) put(p.move.file, p.move.rest, p.move.before)
      manifest.rules[p.ai] = { file: p.rules, added: added.toString('base64'), existed: p.existed }
    }
    if (lang !== language()) {
      const file = path.join(home(), 'config.json'), was = read(file)
      undo.push(() => (was ? fs.writeFileSync(file, was) : fs.rmSync(file, { force: true })))
      setLanguage(lang)
    }
    const before = read(manifestFile())
    undo.push(() => (before ? fs.writeFileSync(manifestFile(), before) : fs.rmSync(manifestFile(), { force: true })))
    writeFile(manifestFile(), JSON.stringify(manifest, null, 2))
  } catch (e) {
    const left = []
    for (const back of undo.reverse()) try { back() } catch (x) { left.push(x.path ?? x.message) }
    return ['FAILED', t(`Something could not be written (${e.code ?? e.name}): ${e.path ?? ''}\n${left.length ? 'These places could not be put back: ' + left.join(', ') : 'Everything is as it was before.'}`, `有内容写不进去（${e.code ?? e.name}）：${e.path ?? ''}\n${left.length ? '这些地方没能恢复原样：' + left.join('、') : '一切都和安装前一样。'}`)]
  }
  // The new version is complete. The old one goes now, and what the user put there stays.
  if (fs.existsSync(last) && removeApp(last, old?.files)) {
    const kept = `${last}-${Date.now()}`
    let where = last
    try { fs.renameSync(last, kept); where = kept } catch { /* in use */ }
    notes.push(t(`You put or changed something in the folder of the old version, or it is still in use. It is in ${where}`, `旧版本的文件夹里有你放入或改过的东西，或者还在使用。它在 ${where}`))
  }
  const node = command(app())
  return ['INSTALLED', [...notes, t(`nextshift is ready for ${use.map(p => p.ai).join(' and ')}.\nOpen a new chat there and say: take over\nCheck it:    ${node} doctor\nTake it out: ${node} uninstall`, `nextshift 已经装好，可以在 ${use.map(p => p.ai).join(' 和 ')} 里用。\n在那里开一个新对话，说：接手\n检查：${node} doctor\n卸载：${node} uninstall`)].join('\n')]
}

/** A place for standing instructions that nextshift can have written to. Only the part between our marks is touched there. */
const ruleFile = file => typeof file === 'string' && path.isAbsolute(file) && ['AGENTS.md', 'AGENTS.override.md', 'GEMINI.md'].includes(path.basename(file))

export function uninstall() {
  const t = tell() // read now: the settings go too
  const m = readManifest(), notes = [], hand = []
  if (!m) return ['FAILED', t(`nextshift is not installed here, or ${manifestFile()} is damaged. Nothing was changed.`, `这里没有装 nextshift，或者 ${manifestFile()} 坏了。没有改动任何东西。`)]
  for (const x of ['', 'app', 'state', 'notes', 'changed']) { const l = link(path.join(home(), x)); if (l) return ['FAILED', t(`${l} is a link to another place. Nothing was changed.`, `${l} 是指向别处的链接。没有改动任何东西。`)] }
  const targets = places(), unresolved = resolveOldRules(m, targets, t)
  if (unresolved) return ['PROBLEMS', unresolved]
  const all = targets.filter(p => m.rules?.[p.ai] || m.skills?.[p.ai])
  for (const p of all) {
    // The place at the time of the install: CODEX_HOME can be another one now.
    const was = m.rules?.[p.ai], rules = was?.file, l = ruleFile(rules) && link(rules)
    if (!ruleFile(rules)) hand.push(t(`${p.ai}: it is not known where the part of nextshift is.`, `${p.ai}：不知道 nextshift 加的那一段在哪里。`))
    else if (l) hand.push(t(`${l} is a link now. Take the part of nextshift out of ${rules} by hand.`, `${l} 现在是链接。请手动从 ${rules} 里删掉 nextshift 那一段。`))
    else {
      const data = read(rules)
      if (data?.includes(START) || data?.includes(END)) {
        const rest = without(data, was.added)
        if (!rest) hand.push(t(`${rules}: the marks of nextshift are not clear. Take that part out by hand.`, `${rules}：nextshift 的标记不清楚，请手动删掉那一段。`))
        else if (!rest.length && was.existed === false) fs.rmSync(rules)
        else fs.writeFileSync(rules, rest)
      }
    }
    const file = path.join(p.skill, 'SKILL.md')
    if (link(file)) { if (fs.existsSync(file)) hand.push(t(`${link(file)} is a link now. Look at ${file} yourself.`, `${link(file)} 现在是链接。请自己看一下 ${file}。`)); continue }
    const now = read(file)
    if (now && m.skills?.[p.ai]) {
      if (hash(now) === m.skills[p.ai]) fs.rmSync(file)
      else { const kept = keep(file); notes.push(t(`You changed ${file}. It is kept as ${kept}.`, `你改过 ${file}，它保存为 ${kept}。`)) }
    }
  }
  // Only empty folders that nextshift made, the deepest first.
  const mine = new Set(all.flatMap(p => [p.skill, m.rules?.[p.ai]?.file].filter(Boolean).flatMap(x => { const up = []; for (let y = path.dirname(x); y !== path.dirname(y); y = path.dirname(y)) up.push(y); return [...up, p.skill] })))
  const folders = (Array.isArray(m.folders) ? m.folders : []).filter(x => mine.has(x) && x !== os.homedir())
  for (const x of folders.sort((a, b) => b.length - a.length)) try { if (!link(x)) fs.rmdirSync(x) } catch { /* not empty, or gone */ }
  for (const p of all) if (fs.existsSync(p.skill)) notes.push(t(`${p.skill} stays, because it holds something that nextshift did not make.`, `${p.skill} 留着，因为里面有不是 nextshift 创建的东西。`))
  if (hand.length) return ['PROBLEMS', [...notes, ...hand, t(`Then run this again. The program in ${home()} stays until then.`, `处理完后再运行一次。在那之前，${home()} 里的程序会留着。`)].join('\n')]
  // First the handovers: without its state a page that is still open writes nothing any more. Then the settings, and the marks last: a left over "preview off" must not count without them.
  // Then the whole program goes to another name in one step: until that works, this command can run again.
  const gone = path.join(home(), 'app.removed-' + Date.now())
  try {
    for (const { id } of handoverFiles()) forget(id)
    for (const file of [path.join(home(), 'config.json'), ...ownFiles()]) fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 200 })
    if (fs.existsSync(appFolder())) fs.renameSync(appFolder(), gone)
  } catch (e) { return ['PROBLEMS', [...notes, t(`Something is still in use (${e.code}): ${e.path ?? ''}. Close it and run this again.`, `有东西还在使用（${e.code}）：${e.path ?? ''}。关掉它，再运行一次。`)].join('\n')] }
  try { fs.rmSync(manifestFile(), { force: true, maxRetries: 5, retryDelay: 200 }) } catch { notes.push(t(`${manifestFile()} is in use. Delete it yourself.`, `${manifestFile()} 还在使用，请自己删掉。`)) }
  if (fs.existsSync(gone) && removeApp(gone, m.files)) notes.push(t(`You put or changed something in the folder of the program, or it is still in use. It is in ${gone}`, `程序文件夹里有你放入或改过的东西，或者还在使用。它在 ${gone}`))
  emptyFolders(home(), ['state', 'notes', 'changed'])
  if (fs.existsSync(home())) notes.push(t(`${home()} stays, because it holds files that nextshift did not make or could not delete.`, `${home()} 留着，因为里面有不是 nextshift 创建的文件，或删不掉的文件。`))
  return ['REMOVED', [...notes, t('nextshift is out, with its notes and settings. What Codex or Antigravity already read stays in their own chat history.', 'nextshift 已卸载，交接内容和设置也删掉了。Codex 或 Antigravity 已经读过的内容，会留在它们自己的聊天记录里。')].join('\n')]
}

export function doctor() {
  const t = tell()
  const lines = [], m = readManifest()
  let bad = 0
  const check = (ok, good, wrong) => { lines.push(`${ok ? t('ok ', '正常') : t('NO ', '缺少')} ${ok ? good : wrong}`); if (!ok) bad++ }
  check(true, `Node.js ${process.versions.node}`)
  let chats = []
  try { chats = chatFiles() } catch { /* shown below */ }
  check(chats.length, t(`${chats.length} saved chats of Claude Code`, `找到 ${chats.length} 个保存的 Claude Code 聊天`), t(`no saved chat in ${claudeFolder()}`, `${claudeFolder()} 里保存的聊天`))
  check(m && fs.existsSync(app()), t('nextshift is installed', 'nextshift 已安装'), t('nextshift is not installed: run install', 'nextshift 的程序：请运行 install'))
  const use = places().filter(p => p.there)
  check(use.length, t(`found: ${use.map(p => p.ai).join(', ')}`, `找到：${use.map(p => p.ai).join('、')}`), t('neither Codex nor Antigravity was found', 'Codex 或 Antigravity'))
  for (const p of use) {
    check(read(path.join(p.skill, 'SKILL.md'))?.includes(command(app())), t(`${p.ai}: the skill is there`, `${p.ai}：skill 在`), t(`${p.ai}: the skill is missing: run install`, `${p.ai} 的 skill：请运行 install`))
    check(read(p.rules)?.includes(START), t(`${p.ai}: the words are known, in ${p.rules}`, `${p.ai}：认得「接手」，写在 ${p.rules}`), t(`${p.ai}: the part in ${p.rules} is missing: run install`, `${p.rules} 里给 ${p.ai} 看的那一段：请运行 install`))
    const name = p.ai === 'Codex' ? 'codex' : 'agy'
    lines.push(findProgram(name) ? t('ok  ', '正常 ') + t(`${p.ai}: the command "${name}" was found, for a new window`, `${p.ai}：找到命令 ${name}，可以开新窗口`) : '--  ' + t(`${p.ai}: the command "${name}" was not found. nextshift works only in a chat that is already in the project`, `${p.ai}：没有找到命令 ${name}。只能在已经打开该项目的对话里接手`))
  }
  lines.push('--  ' + (previewIsOn() ? t('preview before sharing: on', '交出去之前先给你看：开') : t('preview before sharing: OFF. To turn it on: ', '交出去之前先给你看：关。要打开：') + command(app()) + ' config preview on'))
  return [bad ? 'PROBLEMS' : 'OK', lines.join('\n')]
}
