// One handover, from "take over" to the notes that the next AI reads.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { findChat, isInside } from './chats.js'
import { AIS, RULES, isFresh, makeNotes } from './notes.js'
import { preview } from './preview.js'
import { beat, checkId, clean, newId, notesFiles, previewIsOn, readState, reason, saveNotes, saveState, silence, Told } from './store.js'
import { findProgram, openBrowser, openTerminal } from './system.js'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const wish = id => `Use the skill nextshift. The user agreed to share the notes with the id ${id}. Run its command notes ${id} and follow what it prints.`

/** What a status means: [last line, text for the AI]. Before the yes of the user it never says anything about the chat. */
export function describe(id, s, app) {
  if (!s) return ['FAILED', 'This handover does not exist any more. Start again.']
  const again = `Run again until this changes: node "${app}" wait ${id}`
  switch (s.status) {
    case 'starting': return ['WAITING', again]
    case 'asking': return ['WAITING', `A page is open in the browser of the user. The user reads there what would be shared and decides. Tell the user to look at it, and do not read anything else meanwhile.\n${again}`]
    case 'unseen': return ['WAITING', `The page did not open in the browser yet. If the user sees no page, ask the user to run this in a terminal: node "${app}" start --to ${s.to}\n${again}`]
    case 'cancelled': return ['CANCELLED', 'The user did not agree. Nothing was shared. Do not try another way.']
    case 'expired': return ['EXPIRED', 'Nobody decided within 30 minutes. Nothing was shared.']
    case 'opening': return ['WAITING', `The user agreed. A new window is opening in the project.\n${again}`]
    case 'window': return ['WINDOW', `A new window is open in the project, but the AI there did not take the notes yet. Tell the user to look at it: it can ask for a sign-in or if the folder can be trusted. Project: ${s.project}`]
    case 'opened': return ['OPENED', `The work goes on in the new window. Tell the user this and do nothing else here. Project: ${s.project}`]
    case 'manual': return ['MANUAL', `The user agreed, but no new window could be opened. Tell the user to open this folder in ${AIS[s.to].name} and to say there: nextshift notes ${id}\nProject: ${s.project}`]
    case 'ready': return ['READY', received(id, s)]
    default: return ['FAILED', s.why ?? 'Something went wrong. Nothing was shared.']
  }
}

function received(id, s) {
  const files = notesFiles(id)
  const list = [files.notes, files.older].filter(f => fs.existsSync(f))
  if (!list.includes(files.notes)) return 'The notes are gone (they stay seven days). Start again.'
  return `Project: ${s.project}\nFiles:\n${list.join('\n')}\n\n${RULES}`
}

/** `notes ID`: only after the yes of the user. */
export function takeNotes(id) {
  const s = readState(checkId(id))
  if (!s || !['ready', 'opening', 'window', 'opened', 'manual'].includes(s.status)) throw new Told('The user did not agree to share these notes.')
  if (!fs.existsSync(notesFiles(id).notes)) throw new Told('The notes are gone (they stay seven days). Start again.')
  // In a sandbox the AI may read this folder but not write to it. The notes count more than the status.
  if (s.status !== 'ready') try { saveState(id, { ...s, status: 'opened' }) } catch { /* the other side then says WINDOW */ }
  return received(id, s)
}

/**
 * Finds the chat, asks the user and hands over. Runs in a process of its own, or in the terminal of the user.
 * `show` gets the address of the page; `parts` replaces the browser and the window in tests.
 */
export async function handOver({ id, to, project = null, cwd, newWindow = false, show = () => {}, timeout, parts = {} }) {
  const { browser = openBrowser, terminal = openTerminal, program = findProgram, wait = 60_000 } = parts
  // Uninstall takes the state away. Then nothing is written any more.
  let begun = false
  const gone = () => { try { return begun && !readState(id) } catch { return false } }
  const put = s => { if (gone()) return 'cancelled'; saveState(id, { to, ...s }); begun = true; return s.status }
  let shared = false
  try {
    begun = !!readState(id)
    const chat = findChat({ cwd, project })
    if (!fs.statSync(chat.folder, { throwIfNoEntry: false })?.isDirectory()) throw new Told('The folder of this project does not exist any more.')
    const made = makeNotes(chat, to)
    let { notes, older } = made
    if (previewIsOn()) {
      const warnings = []
      if (isFresh(chat)) warnings.push('Claude worked in this chat less than three minutes ago. Stop it there first, or two AIs change the same files. Claude 刚才还在工作，请先停下它。')
      if (chat.broken) warnings.push(`${chat.broken} entries of the chat could not be read. 有 ${chat.broken} 条记录读不出来，可能缺内容。`)
      let seen = false
      const page = await preview({ ai: AIS[to].name, company: AIS[to].company, project: chat.folder, masked: made.masked, warnings, notes, older },
        { timeout, onSeen: () => { if (!seen) { seen = true; put({ status: 'asking' }) } } })
      put({ status: 'unseen' })
      show(page.url)
      await browser(page.url)
      // Uninstall takes the state away: then this process ends too.
      const watch = setInterval(() => { beat(id); try { if (!readState(id)) page.stop() } catch { /* being written */ } }, 2_000)
      const d = await page.decision
      clearInterval(watch)
      if (d.answer !== 'share') return put({ status: d.answer === 'cancel' ? 'cancelled' : 'expired' })
      notes = d.notes
      older = d.older
    }
    if (gone()) return 'cancelled'
    saveNotes(id, notes, older)
    shared = true
    const base = { project: chat.folder }
    if (!newWindow && isInside(cwd, chat.folder)) return put({ ...base, status: 'ready' })
    const file = program(AIS[to].program)
    if (!file) return put({ ...base, status: 'manual' })
    put({ ...base, status: 'opening' })
    if (!await terminal(file, to === 'agy' ? ['-i', wish(id)] : [wish(id)], chat.folder)) return put({ ...base, status: 'manual' })
    for (const end = Date.now() + wait; Date.now() < end; await sleep(500)) {
      if (gone()) return 'cancelled'
      if (readState(id)?.status === 'opened') return 'opened'
      beat(id)
    }
    return readState(id)?.status === 'opened' ? 'opened' : put({ ...base, status: 'window' })
  } catch (e) {
    return put({ status: 'failed', why: reason(e, 'The saved chats could not be used') + (shared ? '' : ' Nothing was shared.') })
  }
}

/** Starts the worker. It lives on when the command of the AI ends. */
export function startWorker(app, { to, project, cwd, newWindow }) {
  clean()
  const id = newId()
  saveState(id, { to, status: 'starting' })
  const child = spawn(process.execPath, [app, 'worker', id, JSON.stringify({ to, project, cwd, newWindow })], { detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(app) })
  return new Promise(resolve => {
    child.once('error', () => { saveState(id, { to, status: 'failed', why: 'The second process could not start. Nothing was shared.' }); resolve(id) })
    child.once('spawn', () => { child.unref(); resolve(id) })
  })
}

/** Waits until the user decided, at most this long. */
export async function waitFor(id, ms = 45_000) {
  checkId(id)
  for (const end = Date.now() + ms; ;) {
    const s = readState(id)
    // Reading many chats can take a while. After that the worker shows a sign of life every two seconds.
    if (s && silence(id) > ({ starting: 90, asking: 15, unseen: 15, opening: 15 }[s.status] ?? Infinity)) {
      await sleep(3_000) // the computer can have been asleep
      if (silence(id) > 15) return { ...s, status: 'failed', why: 'The process that shows the page has ended. Ask the user to run the command "start" in a terminal. Nothing was shared.' }
    }
    if (!s || !['starting', 'asking', 'unseen', 'opening'].includes(s.status) || Date.now() >= end) return s
    await sleep(400)
  }
}
