// Finds and reads the chats that Claude Code saves on this computer. Changes nothing.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { tell, Told } from './store.js'

const windows = process.platform === 'win32'
const MARKS = ['CLAUDE.md', 'AGENTS.md', 'PLAN.md', 'PROGRESS.md', 'pyproject.toml', 'package.json']
const PROGRAMS = ['task-notification', 'peer', 'peer-send-message'] // known marks of messages that nobody typed
// What the user typed after a command, like "/plan do not edit", is no extra.
const EXTRAS = /<(command-(?!args)[a-z]+|local-command-[a-z]+)>[\s\S]*?<\/\1>|<command-args>\s*<\/command-args>|\[Request interrupted by user[^\]]*\]/g
// But some commands only set something: "/model opus" alone is no task, and a chat with nothing else is not the one to take over.
const SETS = /<command-name>\s*\/?(?:add-dir|agents|allowed-tools|branch|clear|color|config|context|continue|copy|cost|doctor|effort|exit|export|fast|fork|help|hooks|ide|keybindings|login|logout|marketplace|mcp|memory|model|new|output-style|permissions|plugins?|privacy-settings|quit|remote-control|rename|reset|resume|rewind|sandbox|settings|skills|stats|status|statusline|tasks|terminal-setup|theme|upgrade|usage|vim)\s*<\/command-name>(?:\s*<command-message>[^<]*<\/command-message>)?\s*<command-args>[\s\S]*?<\/command-args>/g
const typed = text => text.replace(SETS, '').replace(EXTRAS, '').trim()

export const claudeFolder = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')

/** The place behind all links, in the letters of the disk. */
function behind(folder) {
  let real = path.resolve(folder)
  // What is gone, or not there yet, still lies in a folder that can be reached over a link, like /var on a Mac.
  for (let here = real, rest = ''; ; rest = path.join(path.basename(here), rest), here = path.dirname(here)) {
    try { real = path.join(fs.realpathSync.native(here), rest); break } catch { if (path.dirname(here) === here) break }
  }
  return real
}
const folds = new Map()
/** Are App and app the same name in this folder? On Windows and on most Macs they are, but a disk or a folder can be set up in another way. */
function foldsCase(folder, name) {
  if (!windows && process.platform !== 'darwin') return false
  if (!folds.has(folder)) {
    const other = name.replace(/[a-z]/gi, x => (x > 'Z' ? x.toUpperCase() : x.toLowerCase()))
    if (other === name) return true
    try {
      const [a, b] = [name, other].map(x => fs.statSync(path.join(folder, x), { bigint: true, throwIfNoEntry: false }))
      if (!a) return true // gone: nothing to try it with
      folds.set(folder, !!b && a.ino === b.ino && a.dev === b.dev)
    } catch { return true }
  }
  return folds.get(folder)
}
/** One spelling for the same folder. */
export function plain(folder) {
  const real = behind(folder), { root } = path.parse(real)
  let here = root, one = windows ? root.toLowerCase() : root
  for (const name of real.slice(root.length).split(path.sep).filter(Boolean)) {
    one = path.join(one, foldsCase(here, name) ? name.toLowerCase() : name)
    here = path.join(here, name)
  }
  return one
}

export function isInside(folder, around) {
  const inner = plain(folder), outer = plain(around)
  return inner === outer || inner.startsWith(outer.endsWith(path.sep) ? outer : outer + path.sep)
}

const known = new Map()
/** The home folder, one around it, or one like Desktop: not a project. */
export function isGeneral(folder) {
  const key = os.homedir() + '\0' + folder
  if (!known.has(key)) {
    const home = os.homedir()
    const general = ['Desktop', 'Documents', 'Downloads', 'OneDrive', 'OneDrive/Desktop', 'OneDrive/Documents'].map(x => plain(path.join(home, x)))
    known.set(key, isInside(home, folder) || general.includes(plain(folder)))
  }
  return known.get(key)
}

/** The project around a folder: up to the top of its Git project, but not above a folder that is marked as a project itself. */
export function projectOf(place) {
  const up = []
  for (let here = path.resolve(place); ; here = path.dirname(here)) {
    up.push(here)
    if (fs.existsSync(path.join(here, '.git'))) break
    if (path.dirname(here) === here) return path.resolve(place)
  }
  return up.find(x => has(x, MARKS)) ?? up.at(-1)
}

const has = (folder, marks) => marks.some(m => fs.existsSync(path.join(folder, m)))
/** Is a folder in a Git project? A Git folder around everything, like the home folder, is none. */
function inGit(folder) {
  for (let here = path.resolve(folder); ; here = path.dirname(here)) {
    if (has(here, ['.git'])) return !isGeneral(here)
    if (path.dirname(here) === here) return false
  }
}
/** Is this folder a part of the project around it, or does another project begin on the way up? */
function belongs(folder, project) {
  // The parts of one Git project can have marks of their own. Without Git, a folder with a mark is a project itself.
  const marks = inGit(project) ? ['.git'] : ['.git', ...MARKS]
  for (let here = behind(folder); plain(here) !== plain(project) && path.dirname(here) !== here; here = path.dirname(here)) if (has(here, marks)) return false
  return true
}

const object = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

/** The text of a message. */
export function words(content) {
  let text = content
  if (typeof content !== 'string') {
    const blocks = Array.isArray(content) ? content.map(object) : []
    const images = blocks.filter(b => b.type === 'image').length
    text = blocks.filter(b => b.type === 'text').map(b => String(b.text ?? '')).join('\n') + (images ? `\n[${images} images: only in the full chat]` : '')
  }
  return text.trim() ? text : ''
}

/** Who wrote this entry: ['USER', text], ['NOT SURE', text] when it has no known mark, or [null, '']. */
export function author(r) {
  if (r.isSidechain || r.isCompactSummary) return [null, '']
  const message = object(r.message), extra = object(r.attachment), from = object(r.origin).kind, by = object(extra.origin).kind
  const queued = r.type === 'attachment' && extra.type === 'queued_command' // typed while Claude was working
  let text = ''
  const human = r.type === 'user' ? from === 'human' : queued && by === 'human'
  if (human) text = words(queued ? extra.prompt : message.content)
  else if (r.type === 'user' && !r.isMeta && r.entrypoint !== 'sdk-cli' && !PROGRAMS.includes(from)) text = words(message.content)
  else if (queued && !PROGRAMS.includes(by) && extra.commandMode !== 'task-notification') text = words(extra.prompt)
  return typed(text) ? [human ? 'USER' : 'NOT SURE', text] : [null, '']
}

function* entries(file) {
  const all = fs.readFileSync(file)
  for (let start = 0; start < all.length;) {
    let end = all.indexOf(10, start)
    if (end < 0) end = all.length
    const line = all.toString('utf8', start, end)
    start = end + 1
    if (!line.trim()) continue
    let r = null
    try { r = JSON.parse(line) } catch { /* the last line can be half written */ }
    yield r
  }
}

/** One chat. said: [who, text] in order, steps: [tool, what, has a result], elsewhere: other projects in which something was written in it. */
export function readChat(file) {
  const c = { file, folder: null, asked: '', typed: '', saved: '', worked: '', broken: 0, said: [], summary: '', tasks: null, steps: [] }
  let first = null, start = null, worked = null, lastFolder = null
  const questions = new Set(), results = new Set(), steps = [], places = new Set()
  for (const r of entries(file)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) { c.broken++; continue }
    if (r.isSidechain) continue
    const at = Date.parse(r.timestamp), when = Number.isNaN(at) ? '' : new Date(at).toISOString(), message = object(r.message), [by, text] = author(r)
    const human = by === 'USER', unsure = by === 'NOT SURE'
    const texts = []
    // An entry of unclear origin can hold an answer to a question: that one is surely from the user. All stays in its order.
    const who = human ? 'USER' : 'NOT SURE'
    let said = text ? [[who, text]] : [], answered = false, active = r.type === 'assistant'
    if (r.type === 'user' && r.isCompactSummary) c.summary = words(message.content)
    if ((r.type === 'user' || r.type === 'assistant') && Array.isArray(message.content) && !r.isCompactSummary) {
      if (human || unsure) said = [] // answers and words in the order in which they are written
      let typed = [] // a text and its images are one message
      for (const b of message.content.map(object)) {
        if ((human || unsure) && (b.type === 'text' || b.type === 'image')) {
          if (typed.length) said.pop()
          typed.push(b)
          said.push([who, words(typed)])
        } else typed = []
        if (b.type === 'tool_result') {
          // The answer of the user to a question of Claude is no work of Claude.
          active ||= !questions.has(b.tool_use_id)
          results.add(b.tool_use_id)
          if (questions.has(b.tool_use_id) && !b.is_error && words(b.content ?? '')) {
            answered = true
            said.push(['USER', '[answer to a question of Claude] ' + words(b.content)])
          }
        } else if (b.type === 'tool_use') {
          const name = String(b.name), input = object(b.input), tasks = input.items ?? input.todos
          if (name === 'AskUserQuestion') questions.add(b.id)
          if (/(^TodoWrite|update_plan)$/.test(name)) c.tasks = Array.isArray(tasks) ? tasks.map(object) : c.tasks
          // No commands, no descriptions and no paths outside the project: they can hold something private.
          else steps.push([b.id, name, input.file_path ? path.resolve(r.cwd ?? '', String(input.file_path)) : ''])
        } else if (b.type === 'text' && r.type === 'assistant' && words(b.text ?? '')) texts.push(String(b.text))
      }
    }
    if (texts.length) c.said.push(['CLAUDE', texts.join('\n\n')])
    if (active && !human && !r.isApiErrorMessage && when > c.worked) c.worked = when // "limit reached" is no work
    // The folder in which Claude worked or the user wrote. A message of unclear origin proves neither.
    if (r.cwd && r.cwd !== worked && (human || answered || (active && !unsure)) && !isGeneral(r.cwd)) worked = r.cwd
    if (!unsure) start ??= r.cwd ?? null
    if (human || answered) first ??= r.cwd ?? null
    said = said.filter(x => x[1].trim())
    if (said.length) {
      if (r.cwd) places.add(r.cwd)
      if (human || answered || !c.typed) lastFolder = r.cwd ?? lastFolder
      if (when > c.asked) c.asked = when
      c.said.push(...said)
      if (said.some(x => x[0] === 'USER') && when > c.typed) c.typed = when
    }
    if (when > c.saved) c.saved = when
  }
  c.folder = lastFolder
  // The project is where the user wrote first. Without a message that is surely from the user: where the first entry of a known origin was.
  first ??= start
  if (first && isGeneral(first)) {
    // Claude was started in a general folder and went into the project later.
    const place = lastFolder && !isGeneral(lastFolder) ? lastFolder : worked
    if (place) c.folder = projectOf(place)
  } else if (first && (!lastFolder || isInside(lastFolder, first))) c.folder = first
  if (c.folder && !isGeneral(c.folder)) {
    // Claude can work in a folder inside the project. A Git folder around everything, like the home folder, is no project.
    const whole = projectOf(c.folder)
    if (!isGeneral(whole)) c.folder = whole
  }
  // Also one that lies inside this project, but is a project of its own.
  c.elsewhere = [...new Set([...places].filter(x => c.folder && !isGeneral(x) && !(isInside(x, c.folder) && belongs(x, c.folder))).map(projectOf))]
  const top = c.folder
  c.steps = steps.slice(-25).map(([id, name, target]) => [name, inner(target, top), results.has(id)])
  return c
}

function inner(target, folder) {
  if (!target || !folder) return ''
  const full = path.resolve(folder, target)
  // The way inside the project, never the way over a link from outside: that can name other folders.
  const way = path.relative(behind(folder), behind(full)) || '.'
  return isInside(full, folder) && !path.isAbsolute(way) && way.split(path.sep)[0] !== '..' ? way : 'a file outside the project'
}

/** All saved chats, the file that changed last first. */
export function chatFiles(root = claudeFolder()) {
  const place = path.join(root, 'projects'), found = []
  let folders
  try { folders = fs.readdirSync(place, { withFileTypes: true }) } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  for (const d of folders) {
    const folder = path.join(place, d.name)
    if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue
    for (const name of fs.readdirSync(folder)) {
      if (!name.endsWith('.jsonl')) continue
      const file = path.join(folder, name), s = fs.statSync(file, { throwIfNoEntry: false })
      if (s?.isFile()) found.push({ file, time: s.mtimeMs })
    }
  }
  return found.sort((a, b) => b.time - a.time)
}

/**
 * The chat in which a person wrote last: of the project with this name or path, else of the project around `cwd`, else of all.
 * guessed: nobody named the project, and the folder does not tell it for certain.
 * Throws an Error with a reason. It names no other project, because the AI can read it before the user agreed.
 */
export function findChat({ cwd = process.cwd(), project = null, root = claudeFolder() } = {}) {
  const best = new Map()
  for (const { file } of chatFiles(root)) {
    const c = readChat(file)
    if (!c.asked || !c.folder) continue // no person wrote here
    // The last message that is surely from the user decides. Only a chat without any goes by the unclear ones.
    c.order = c.typed || c.asked
    const key = plain(c.folder)
    if (!best.has(key) || c.order > best.get(key).order) best.set(key, c)
  }
  const newest = list => list.reduce((a, b) => (b.order > a.order ? b : a))
  const all = [...best.values()]
  if (!all.length) throw new Told(tell()('No chat with Claude Code is saved on this computer.', '这台电脑上没有保存的 Claude Code 聊天。'))
  if (project) {
    // A path counts from the folder of the user: this can run in a second process that is somewhere else.
    const isPath = /[\\/]|^\s*(?:\.\.?|~)\s*$/.test(project), full = isPath && plain(path.resolve(cwd, project.trim().replace(/^~(?=[\\/]|$)/, () => os.homedir())))
    // Only the full name: a part of it could open the wrong project.
    const name = project.trim().toLowerCase()
    const fits = all.filter(c => (isPath ? plain(c.folder) === full : path.basename(c.folder).toLowerCase() === name))
    if (fits.length === 1) return fits[0]
    if (fits.length) throw new Told(tell()('More than one project has this name. Give the full path of the folder.', '有不止一个项目叫这个名字，请写出文件夹的完整路径。'))
    throw new Told(tell()('No chat with Claude Code is saved for this project. Give the full name of its folder, or the whole path.', '这个项目没有保存的 Claude Code 聊天。请写文件夹的全名或完整路径。'))
  }
  // The smallest project around the current folder.
  const here = all.filter(c => !isGeneral(c.folder) && isInside(cwd, c.folder)).sort((a, b) => plain(b.folder).length - plain(a.folder).length)
  if (here.length) return { ...here[0], guessed: !belongs(cwd, here[0].folder) }
  const last = newest(all)
  return { ...last, guessed: plain(last.folder) !== plain(cwd) }
}
