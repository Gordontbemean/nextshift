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
  if (!/^[0-9a-f]{16}$/.test(id ?? '')) throw new Told('This is not an id of nextshift.')
  return id
}

const FILES = { state: /^[0-9a-f]{16}\.json$/ }
export const isLink = file => !!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()

/** One step: nobody reads half of a file. */
export function writeFile(file, text) {
  if (isLink(path.dirname(file)) || isLink(home())) throw new Told('The folder .nextshift, or one in it, is a link to another place. nextshift writes nothing there.')
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const next = `${file}.${process.pid}.new`
  try {
    fs.writeFileSync(next, text, { mode: 0o600 })
    for (let left = 20; ; left--) {
      try { fs.renameSync(next, file); break } catch (e) {
        // Windows refuses while another process reads the file.
        if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
      }
    }
  } finally { fs.rmSync(next, { force: true }) }
}

const stateFile = id => path.join(home(), 'state', checkId(id) + '.json')
export const saveState = (id, state) => writeFile(stateFile(id), JSON.stringify(state))
export function readState(id) {
  try { return JSON.parse(fs.readFileSync(stateFile(id), 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return null
    throw new Told('The state of this handover cannot be read.')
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
/** Only a clear `false` turns the preview off. A broken file means: ask. */
export function previewIsOn() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')).preview !== false } catch { return true }
}
export const setPreview = on => writeFile(configFile(), JSON.stringify({ preview: on }, null, 2) + '\n')
