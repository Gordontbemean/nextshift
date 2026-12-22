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

export const FILES = { state: /^[0-9a-f]{16}\.json$/, notes: /^[0-9a-f]{16}(?:-older)?\.md$/ }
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

/** Notes and states older than seven days go away. */
export function clean(now = Date.now()) {
  if (isLink(home())) return
  for (const place of ['notes', 'state']) {
    const folder = path.join(home(), place)
    if (isLink(folder)) continue
    for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
      if (!FILES[place].test(name)) continue
      const file = path.join(folder, name), s = fs.statSync(file, { throwIfNoEntry: false })
      if (s?.isFile() && now - s.mtimeMs > 7 * DAY) fs.rmSync(file, { force: true })
    }
  }
}

const configFile = () => path.join(home(), 'config.json')
/** Only a clear `false` turns the preview off. A broken file means: ask. */
export function previewIsOn() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')).preview !== false } catch { return true }
}
export const setPreview = on => writeFile(configFile(), JSON.stringify({ preview: on }, null, 2) + '\n')
