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

const FILES = { state: /^[0-9a-f]{16}\.json$/, half: /^[0-9a-f]{16}\.json\.\d+\.new$/, lock: /^[0-9a-f]{16}\.lock$/ }
/** What stands at this place, or undefined. */
const look = file => patient(() => fs.lstatSync(file, { throwIfNoEntry: false }))
export const isLink = file => !!look(file)?.isSymbolicLink()
/** Seconds since the last change. A file that is being taken away or cannot be looked at counts as new. */
const age = file => { try { return (Date.now() - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now())) / 1000 } catch { return 0 } }

const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
/** Windows refuses for a moment while another process uses the file, writes it anew or takes it away. */
function patient(work) {
  for (let left = 20; ; left--) {
    try { return work() } catch (e) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
      pause(50)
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
/** Only for a new handover. After that, change() writes the state. */
export const saveState = (id, state) => writeFile(stateFile(id), JSON.stringify(state))
export function readState(id) {
  try { return JSON.parse(patient(() => fs.readFileSync(stateFile(id), 'utf8'))) } catch (e) {
    if (e.code === 'ENOENT') return null
    throw new Told(tell()('The state of this handover cannot be read.', '读不出这次交接的状态。'))
  }
}

/**
 * Only one process at a time works on a handover. The others wait, at most five seconds. Returns what `work` returns, or null if nextshift was taken out.
 * `dead`: a lock that is older (in seconds) belongs to a process that was ended in the middle.
 */
function locked(id, work, dead = Infinity) {
  const lock = path.join(home(), 'state', checkId(id) + '.lock')
  for (const end = Date.now() + 5_000; ;) {
    try { fs.closeSync(patient(() => fs.openSync(lock, 'wx', 0o600))); break } catch (e) {
      if (e.code === 'ENOENT') return null
      if (e.code !== 'EEXIST') throw e
      if (age(lock) > dead) patient(() => fs.rmSync(lock, { force: true }))
      else if (Date.now() > end) throw Object.assign(new Error('in use'), { code: 'EBUSY' })
      else pause(10)
    }
  }
  try { return work() } finally { patient(() => fs.rmSync(lock, { force: true })) }
}
/**
 * Changes a state in one step, so nothing that another process writes gets lost. `next(state)` gives the new one, or null to leave it as it is.
 * Returns the new state, or null if nothing was changed. A state that is gone stays gone.
 */
export function change(id, next) {
  if (!readState(id)) return null
  return locked(id, () => {
    const s = readState(id), now = s && next(s)
    // `next` can take a while: look again.
    if (!now || !readState(id)) return null
    saveState(id, now)
    return now
  })
}

/** The worker shows that it lives. */
export function beat(id) {
  try { fs.utimesSync(stateFile(id), new Date(), new Date()) } catch { /* taken away, or being written */ }
}
/** Seconds since the last sign of life. */
export const silence = id => age(stateFile(id))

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

const isOurs = file => { try { const s = JSON.parse(patient(() => fs.readFileSync(file, 'utf8'))); return ['codex', 'agy'].includes(s.to) && typeof s.status === 'string' } catch { return false } }
/** The files of all handovers: the state, and the notes that belong to it. Another file with such a name is one of the user. */
export function handoverFiles() {
  const folder = path.join(home(), 'state'), found = []
  if ([home(), folder, path.join(home(), 'notes')].some(isLink) || !fs.existsSync(folder)) return found
  const names = fs.readdirSync(folder)
  for (const name of names) {
    const file = path.join(folder, name), s = look(file)
    if (!FILES.state.test(name) || !s?.isFile() || !isOurs(file)) continue
    const id = name.slice(0, 16), half = names.filter(x => FILES.half.test(x) && x.startsWith(id)).map(x => path.join(folder, x))
    const notes = Object.values(notesFiles(id)).map(f => [f, look(f)]).filter(x => x[1]?.isFile())
    // The user can have changed the notes later: the newest of the files counts.
    found.push({ id, time: Math.max(s.mtimeMs, ...notes.map(x => x[1].mtimeMs)), files: [...notes.map(x => x[0]), ...half, file] })
  }
  return found
}

/** Takes a handover away. Nobody else writes meanwhile, and after that nobody finds it. `before`: only if nothing in it is newer. */
export function forget(id, before = Infinity) {
  locked(id, () => {
    const found = handoverFiles().find(x => x.id === id)
    if (found && found.time < before) for (const file of found.files) fs.rmSync(file, { force: true, maxRetries: 5, retryDelay: 200 })
  }, 60)
}
/** Handovers without a change for seven days go away. */
export function clean(now = Date.now()) {
  for (const { id, time } of handoverFiles()) if (now - time > 7 * DAY) forget(id, now - 7 * DAY)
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
export const wasChanged = chat => { try { return !!look(changedFile(chat)) } catch { return true } }

/** All files that handovers made. Something else in these folders belongs to the user. */
export function ownFiles() {
  const empty = (name, pattern) => {
    const folder = path.join(home(), name)
    if (isLink(home()) || isLink(folder) || !fs.existsSync(folder)) return []
    return fs.readdirSync(folder).filter(x => pattern.test(x)).map(x => path.join(folder, x)).filter(f => { const s = look(f); return s?.isFile() && !s.size })
  }
  return [...handoverFiles().flatMap(x => x.files), ...empty('state', FILES.lock), ...empty('changed', /\.jsonl(?:\.\d+\.new)?$/)]
}
/** The version that the user installed: 'en' or 'zh'. It counts for every text that a person reads. What only the AI reads is always English. */
export const LANGUAGES = ['en', 'zh']
export const language = () => { try { return config().language === 'zh' ? 'zh' : 'en' } catch { return 'en' } }
export const setLanguage = name => setConfig({ language: name })
/** const t = tell(); t('English', '中文') */
export const tell = (name = language()) => (en, zh) => (name === 'zh' ? zh : en)
