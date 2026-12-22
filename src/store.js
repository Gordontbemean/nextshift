// The folder of nextshift: settings, status of each handover, notes that the user agreed to share.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** An error with a text of this program, which names nothing of a chat. Every other error is shown only by its code. */
export class Told extends Error {}
export const reason = (e, start) => (e instanceof Told ? e.message : `${start} (${/^[A-Z_]{2,40}$/.test(e?.code) ? e.code : 'unknown error'}).`)

export const home = () => path.join(os.homedir(), '.nextshift')
const DAY = 86_400_000

export const newId = () => crypto.randomBytes(8).toString('hex')
export function checkId(id) {
  if (!/^[0-9a-f]{16}$/.test(id ?? '')) throw new Told(tell()('This is not an id of nextshift.', '这不是 nextshift 的编号。'))
  return id
}

const FILES = { state: /^[0-9a-f]{16}\.json$/ }
export const isLink = file => !!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()

/** Windows refuses for a moment while another process uses the file. */
function patient(work) {
  for (let left = 20; ; left--) {
    try { return work() } catch (e) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
}

/** One step: nobody reads half of a file. */
export function writeFile(file, text) {
  if (isLink(path.dirname(file)) || isLink(home())) throw new Told(tell()('The folder .nextshift, or one in it, is a link to another place. nextshift writes nothing there.', '.nextshift 文件夹（或它里面的文件夹）是指向别处的链接，nextshift 不会往那里写任何东西。'))
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const next = `${file}.${process.pid}.new`
  try {
    fs.writeFileSync(next, text, { mode: 0o600 })
    patient(() => fs.renameSync(next, file))
  } finally { fs.rmSync(next, { force: true }) }
}

const stateFile = id => path.join(home(), 'state', checkId(id) + '.json')
export const saveState = (id, state) => writeFile(stateFile(id), JSON.stringify(state))
export function readState(id) {
  try { return JSON.parse(fs.readFileSync(stateFile(id), 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return null
    throw new Told(tell()('The state of this handover cannot be read.', '读不出这次交接的状态。'))
  }
}

/** The worker shows that it lives. */
export function beat(id) {
  try { fs.utimesSync(stateFile(id), new Date(), new Date()) } catch { /* taken away, or being written */ }
}
/** Seconds since the last sign of life. */
export const silence = id => (Date.now() - (fs.statSync(stateFile(id), { throwIfNoEntry: false })?.mtimeMs ?? Date.now())) / 1000

export function notesFiles(id) {
  const file = path.join(home(), 'notes', checkId(id) + '.md')
  return { notes: file, older: file.replace(/\.md$/, '-older.md') }
}
export function saveNotes(id, notes, older) {
  const to = notesFiles(id)
  try {
    if (older) writeFile(to.older, older)
    writeFile(to.notes, notes)
  } catch (e) {
    for (const file of Object.values(to)) fs.rmSync(file, { force: true })
    throw e
  }
}

const isOurs = file => { try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); return ['codex', 'agy'].includes(s.to) && typeof s.status === 'string' } catch { return false } }
/** The files of all handovers: the state, and the notes that belong to it. Another file with such a name is one of the user. */
export function handoverFiles() {
  const folder = path.join(home(), 'state'), found = []
  if ([home(), folder, path.join(home(), 'notes')].some(isLink) || !fs.existsSync(folder)) return found
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name), s = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!FILES.state.test(name) || !s?.isFile() || !isOurs(file)) continue
    const notes = Object.values(notesFiles(name.slice(0, 16))).map(f => [f, fs.lstatSync(f, { throwIfNoEntry: false })]).filter(x => x[1]?.isFile())
    // The user can have changed the notes later: the newest of the files counts.
    found.push({ time: Math.max(s.mtimeMs, ...notes.map(x => x[1].mtimeMs)), files: [...notes.map(x => x[0]), file] })
  }
  return found
}

/** Handovers without a change for seven days go away. */
export function clean(now = Date.now()) {
  for (const { time, files } of handoverFiles()) if (now - time > 7 * DAY) for (const file of files) fs.rmSync(file, { force: true })
}

const configFile = () => path.join(home(), 'config.json')
/** A file that is no JSON any more counts as empty. One that cannot be read now is an error: a change would lose the rest of it. */
function config() {
  let text
  try { text = patient(() => fs.readFileSync(configFile(), 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return {}
    throw e
  }
  try { return { ...JSON.parse(text) } } catch { return {} }
}
const setConfig = change => writeFile(configFile(), JSON.stringify({ ...config(), ...change }, null, 2) + '\n')
/** Only a clear `false` turns the preview off. A file that is broken or cannot be read means: ask. */
export const previewIsOn = () => { try { return config().preview !== false } catch { return true } }
export const setPreview = on => setConfig({ preview: on })
/** Chats of which the user changed the text on the page: one empty file for each. A change counts only once, so such a chat is never shared without a new look. */
const changedFile = chat => path.join(home(), 'changed', path.basename(chat))
export const keepChanged = chat => writeFile(changedFile(chat), '')
export const wasChanged = chat => { try { return !!fs.lstatSync(changedFile(chat), { throwIfNoEntry: false }) } catch { return true } }

/** All files that handovers made. Something else in these folders belongs to the user. */
export function ownFiles() {
  const folder = path.join(home(), 'changed'), marks = []
  if (!isLink(home()) && !isLink(folder) && fs.existsSync(folder)) for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name), s = fs.lstatSync(file, { throwIfNoEntry: false })
    if (/\.jsonl(?:\.\d+\.new)?$/.test(name) && s?.isFile() && !s.size) marks.push(file)
  }
  return [...handoverFiles().flatMap(x => x.files), ...marks]
}
/** The version that the user installed: 'en' or 'zh'. It counts for every text that a person reads. What only the AI reads is always English. */
export const LANGUAGES = ['en', 'zh']
export const language = () => { try { return config().language === 'zh' ? 'zh' : 'en' } catch { return 'en' } }
export const setLanguage = name => setConfig({ language: name })
/** const t = tell(); t('English', '中文') */
export const tell = (name = language()) => (en, zh) => (name === 'zh' ? zh : en)
