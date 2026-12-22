// One handover, from "take over" to the notes that the next AI reads.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { findChat, isInside } from './chats.js'
import { AIS, RULES, isFresh, makeNotes, mask } from './notes.js'
import { preview } from './preview.js'
import { beat, change, checkId, clean, keepChanged, newId, notesFiles, previewIsOn, readState, reason, saveNotes, saveState, setPreview, silence, tell, Told, wasChanged } from './store.js'
import { findProgram, openBrowser, openTerminal, startApart } from './system.js'

export const APP = fileURLToPath(new URL('../bin/nextshift.js', import.meta.url)).replaceAll('\\', '/')
const SHARED = ['shared', 'ready', 'opening', 'window', 'opened', 'manual']
const LIVE = { starting: 90, asking: 15, unseen: 15, shared: 15, opening: 15 } // seconds without a sign of life. Reading many chats can take a while
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const wish = id => `Use the skill nextshift. The user agreed to share the notes with the id ${id}. Run its command notes ${id} and follow what it prints.`

/** The start of a command, for PowerShell and for sh. */
export const command = app => /[$`]/.test(app) || (process.platform === 'win32' && /[\u201c-\u201f]/.test(app)) ? 'node ' + literal(app) : `node "${app}"`
// PowerShell takes the curly ones as quotes too.
const literal = text => `'${process.platform === 'win32' ? text.replace(/['\u2018-\u201b]/g, '$&$&') : text.replaceAll("'", "'\\''")}'`

/** The same start for a person, in a terminal of their own. */
const byHand = (app, s) => `${command(app)} start --to ${s.to}${s.asked ? ' --project ' + literal(s.asked) : ''}`

const NO_START = (app, s) => tell()(`The second process could not start. Nothing was shared. This works in a terminal of your own, in the current folder of this chat: ${byHand(app, s)}`, `第二个进程启动不了。没有交出任何内容。请自己开一个终端，在这个对话所在的文件夹里运行：${byHand(app, s)}`)

/** What a status means: [last line, text for the AI]. Before the yes of the user it never says anything about the chat. */
export function describe(id, s, app) {
  if (!s) return ['FAILED', 'This handover does not exist any more. Start again.']
  const node = command(app), again = `Run again until this changes: ${node} wait ${id}`
  const where = `Tell the user to open this folder in ${AIS[s.to]?.name} and to say there: nextshift notes ${id}\nProject: ${s.project}`
  switch (s.status) {
    case 'starting': return ['WAITING', again]
    case 'asking': return ['WAITING', `A page is open in the browser of the user. The user reads there what would be shared and decides. Tell the user to look at it, and do not read anything else meanwhile.\n${again}`]
    // `asked` is the project as the AI itself named it.
    case 'unseen': return ['WAITING', `The page did not open in the browser yet. If the user sees no page, ask the user to run this in a terminal of their own, in the current folder of this chat: ${byHand(app, s)}\n${again}`]
    case 'cancelled': return ['CANCELLED', 'The user did not agree. Nothing was shared. Do not try another way.']
    case 'expired': return ['EXPIRED', 'Nobody decided within 30 minutes. Nothing was shared.']
    case 'shared': return ['WAITING', `The user agreed.\n${again}`]
    case 'silent': return ['FAILED', 'The process that shows the page gives no sign of life any more. Nothing was shared until now. Start again. If its page is still open, tell the user to close it.']
    case 'unknown': return ['MANUAL', `The user agreed, but the process that opens the window gives no sign of life any more. If a new window is open in the project, the work goes on there. If not: ${where}`]
    case 'opening': return ['WAITING', `The user agreed. A new window is opening in the project.\n${again}`]
    case 'window': return ['WINDOW', `A new window was started in the project, but the AI there did not take the notes yet. Tell the user to look at it: it can ask for a sign-in or if the folder can be trusted, or show an error, for example about the usage of the account. After an error is solved, open the window again: ${node} open ${id}\nIf there is no such window: ${where}`]
    case 'opened': return ['OPENED', `The work goes on in the new window. Tell the user this and do nothing else here. Project: ${s.project}`]
    case 'manual': return ['MANUAL', `The user agreed, but no new window could be opened. ${where}`]
    case 'ready': {
      const text = received(id, s)
      return text ? ['READY', text] : ['FAILED', GONE]
    }
    default: return ['FAILED', s.why ?? 'Something went wrong.']
  }
}

const GONE = 'The notes, or a part of them, are gone (they stay seven days). Start again.'
function received(id, s) {
  const files = notesFiles(id), list = s.older ? [files.older, files.notes] : [files.notes]
  if (!list.every(f => fs.existsSync(f))) return null
  return `Project: ${s.project}\nid: ${id}\nFiles, read them in this order:\n${list.join('\n')}\n\n${RULES}`
}

/** Without the yes of the user. While the page is still open, this is no refusal. */
const notAgreed = (id, s) => new Told(s && Object.hasOwn(LIVE, s.status) ? `The user did not decide yet. That is no refusal. Run: ${command(APP)} wait ${id}` : 'The user did not agree to share these notes.')

/** `notes ID`: only after the yes of the user. */
export function takeNotes(id) {
  const s = readState(checkId(id))
  if (!s || !SHARED.includes(s.status)) throw notAgreed(id, s)
  const text = received(id, s)
  if (!text) throw new Told(GONE)
  // In a sandbox the AI may read this folder but not write to it. The notes count more than the status.
  try { change(id, s => (s.status === 'ready' ? null : { ...s, status: 'opened' })) } catch { /* the other side then says WINDOW */ }
  return text
}

/*
 * Who may go on: every start gets a number, `run`, and it stands in the state. Only the process with this number may write, share or open a window. Each step looks and writes at once, see change().
 * Whoever gives a takeover up takes the number away in the same step. So a process that comes late, or only slept, does nothing more: what the AI was told stays true, and nothing happens twice.
 */

/** A new window in the project for notes that the user agreed to share. The state says what came of it. */
async function openWindow(id, run, { terminal = openTerminal, program = findProgram, wait = 60_000 } = {}) {
  const s = change(id, s => (s.run === run ? { ...s, status: 'opening' } : null))
  if (!s) return
  // "opened" comes from the AI in the window. That counts more than what is known here.
  const put = status => change(id, s => (s.run === run && s.status !== 'opened' ? { ...s, status } : null))
  const file = program(AIS[s.to].program), words = s.to === 'agy' ? ['-i', wish(id)] : [wish(id)]
  if (!file) return void put('manual')
  // A Mac can ask the user first if the window may open.
  const life = setInterval(beat, 2_000, id)
  try {
    if (!await (async () => terminal(file, words, s.project))().catch(() => false)) return void put('manual')
    for (const end = Date.now() + wait; Date.now() < end; await sleep(500)) {
      const now = readState(id)
      if (now?.run !== run || now.status === 'opened') return
    }
    put('window')
  } finally { clearInterval(life) }
}

const AGAIN = { wait: 40_000 }
/**
 * `open ID`: the AI that got READY cannot work in the project from its chat. The agreed notes stay as they are.
 * `person`: a person asked for it, in a terminal.
 */
export async function openAgain(id, { person = false, apart, ...parts } = {}) {
  const s = readState(checkId(id)), t = tell(person ? undefined : 'en'), run = newId(), here = person || !endsAll(s?.to)
  if (!s || !SHARED.includes(s.status)) throw person ? new Told(t('There is no handover with this id that you agreed to.', '没有这个编号的交接，或者你没有同意过。')) : notAgreed(id, s)
  if (!received(id, s)) throw new Told(person ? t('The notes, or a part of them, are gone (they stay seven days). Start again.', '交接内容（或其中一部分）已经不在了，只保留 7 天。请重新开始。') : GONE)
  const now = change(id, s => ({ ...s, status: 'opening', run, begun: here, job: { again: true } }))
  if (now && here) await openWindow(id, run, { ...AGAIN, ...parts })
  else if (now) { await launch(APP, id, now, { status: 'manual' }, apart); return waitFor(id) }
  return readState(id)
}

/**
 * Finds the chat, asks the user and hands over. Runs in a process of its own, or in the terminal of the user. The state is there already, with this `run`. Returns the last status.
 * `show` gets the address of the page; `parts` replaces the browser and the window in tests.
 */
export async function handOver({ id, run, to, project = null, cwd, newWindow = false, show = () => {}, timeout, parts = {} }) {
  const { browser = openBrowser } = parts, t = tell()
  let shared = false
  const mine = () => { try { return readState(id)?.run === run } catch { return true } } // it can be in use for a moment
  const put = more => change(id, s => (s.run === run && s.status !== 'opened' ? { ...s, ...more } : null))?.status ?? 'cancelled'
  try {
    if (!mine()) return 'cancelled'
    clean()
    const chat = findChat({ cwd, project })
    if (!fs.statSync(chat.folder, { throwIfNoEntry: false })?.isDirectory()) throw new Told(t('The folder of this project does not exist any more.', '这个项目的文件夹已经不存在了。'))
    const { notes, older, masked, secrets } = makeNotes(chat, to)
    const save = texts => {
      const agree = () => change(id, s => {
        if (s.run !== run) return null
        if (texts.notes !== notes || texts.older !== older) keepChanged(chat.file)
        saveNotes(id, texts.notes, texts.older)
        return { ...s, project: chat.folder, older: !!texts.older, status: 'shared' }
      })
      try { if (!agree()) throw new Told('This takeover is over.') } catch (e) {
        for (const file of Object.values(notesFiles(id))) fs.rmSync(file, { force: true })
        throw e
      }
      shared = true
      // The box on the page. If this cannot be saved, the page only comes again.
      let off = false
      if (texts.skip) try { change(id, () => { setPreview(false); off = true }) } catch { /* the page then does not say that it is off */ }
      return off
    }
    // With the page off, the text goes only if it is clear that the user means it. Else the page opens all the same.
    const isOn = previewIsOn(), unclear = []
    if (chat.guessed) unclear.push(t('You named no project, and the folder where you are does not tell for certain which one you mean. So nextshift had to guess. Check if this is the right project.', '你没有说项目名，从你现在所在的文件夹也不能确定是哪个项目，所以这是 nextshift 猜的。请看一下项目对不对。'))
    if (chat.elsewhere.length) unclear.push(t(`This chat also holds messages from another project: ${chat.elsewhere.join(', ')}. They are in the text too. Check if they may go along.`, `这个对话里也有在别的项目里写的话：${chat.elsewhere.join('、')}。那些话也在下面的内容里，请看一下能不能一起交出去。`))
    if (secrets) unclear.push(t('The text speaks of a password or a key. What belongs to one cannot be told for certain: it can still be readable, or other words can be masked. Look at these places.', '内容里提到了密码或密钥。哪些字属于密码，程序没法完全确定：可能有密码没遮住，也可能误遮了别的字。请自己看一下这些地方。'))
    if (mask(chat.folder)[1]) unclear.push(t('The path of the project looks like it holds a password. The AI gets this path as it is, because it works there.', '项目路径里好像有密码。AI 要在那里工作，所以会看到完整路径。'))
    if (wasChanged(chat.file)) unclear.push(t('You changed the text of this chat at an earlier takeover. The changes were not kept: here is the whole text again.', '以前交接这个对话时，你改过文字。改动没有保留，下面又是完整的内容。'))
    if (isOn || unclear.length) {
      const warnings = isOn ? unclear : [...unclear, t('You turned this page off. It opens now because of the point above.', '你选过「以后不再弹出这个页面」。因为上面说的情况，这次还是打开了。')]
      if (isFresh(chat)) warnings.push(t('Claude worked in this chat less than three minutes ago. Stop it there first, or two AIs change the same files.', 'Claude 三分钟内还在这个对话里工作。请先停下它，不然两个 AI 会同时改同一批文件。'))
      if (chat.broken) warnings.push(t(`Entries of the chat that could not be read: ${chat.broken}. Something can be missing.`, `有 ${chat.broken} 条聊天记录读不出来，可能缺内容。`))
      let seen = false
      const page = await preview({ ai: AIS[to].name, company: AIS[to].company, project: chat.folder, masked, warnings, notes, older, back: isOn ? command(APP) + ' config preview on' : null },
        { timeout, save, onSeen: () => { if (!seen) { seen = true; put({ status: 'asking' }) } } })
      const watch = setInterval(() => { if (mine()) beat(id); else page.stop() }, 2_000)
      try {
        if (put({ status: 'unseen' }) === 'cancelled') return 'cancelled'
        show(page.url)
        await browser(page.url)
        const d = await page.decision
        if (d.answer === 'error') throw d.error
        if (d.answer !== 'share') return put({ status: d.answer === 'cancel' ? 'cancelled' : 'expired' })
      } finally { clearInterval(watch); page.stop() }
    } else save({ notes, older })
    if (!newWindow && isInside(cwd, chat.folder)) return put({ status: 'ready' })
    await openWindow(id, run, parts)
    return readState(id)?.status ?? 'cancelled'
  } catch (e) {
    // After the yes the notes are there, whatever goes wrong with the window.
    return put(shared ? { status: 'manual' } : { status: 'failed', why: reason(e, t('The saved chats could not be used', '保存的聊天用不了')) + t(' Nothing was shared.', '没有交出任何内容。') })
  }
}

/** On Windows, Antigravity ends every process of a command as soon as the command is over, also a window that it opened. There the system has to start the second process. */
const endsAll = to => process.platform === 'win32' && to === 'agy'

/** Starts the second process for this state. It lives on when the command of the AI ends. If it does not start, `otherwise` stands in the state, and it cannot begin later. */
async function launch(app, id, { to, run }, otherwise, apart = startApart) {
  const args = [app, 'worker', id, run]
  const started = endsAll(to) ? await apart([process.execPath, ...args].map(x => `"${x}"`).join(' ')) : await new Promise(resolve => {
    const child = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: true, cwd: os.homedir() })
    child.once('error', () => resolve(false))
    child.once('spawn', () => { child.unref(); resolve(true) })
  })
  // Without an answer it can be at work all the same. Then nothing changes.
  if (started) beat(id); else change(id, s => (s.run === run && !s.begun ? { ...s, run: null, ...otherwise } : null))
}

/** Starts a handover in a second process. */
export async function startWorker(app, { to, project, cwd, newWindow }, apart) {
  const id = newId(), s = { to, asked: project, status: 'starting', run: newId(), job: { cwd, newWindow } }
  saveState(id, s)
  await launch(app, id, s, { status: 'failed', why: NO_START(app, s) }, apart)
  return id
}

/** What the second process does. The state says what that is. `parts` as in handOver(). */
export async function work(id, run, parts) {
  let job
  const s = change(id, s => { if (s.run !== run || s.begun) return null; job = s.job; return { ...s, begun: true, job: undefined } })
  if (!s) return
  if (job.again) await openWindow(id, run, { ...AGAIN, ...parts })
  else await handOver({ ...job, id, run, to: s.to, project: s.asked, parts })
}

const quiet = (id, s) => !!s && silence(id) > (LIVE[s.status] ?? Infinity)
/** The second process gives no sign of life. Returns what the AI hears now, or null if there was a sign after all. */
function giveUp(id) {
  let s = readState(id)
  try {
    const now = change(id, x => {
      s = x
      // It can have opened the window already. Then nobody knows more than that.
      if (!quiet(id, x) || (x.status === 'opening' && x.begun)) return null
      if (SHARED.includes(x.status)) return { ...x, run: null, status: 'manual' }
      return { ...x, run: null, status: 'failed', why: x.begun ? tell()('The process that shows the page ended before the user decided. Start again.', '还没做决定，显示页面的进程就结束了。请重新开始。') : NO_START(APP, x) }
    })
    if (now || !quiet(id, s)) return now
  } catch { /* In a sandbox nothing can be written, so the other process may still go on. */ }
  return { ...s, status: SHARED.includes(s.status) ? 'unknown' : 'silent' }
}

/** Waits until the user decided, at most this long. */
export async function waitFor(id, ms = 45_000) {
  checkId(id)
  for (const end = Date.now() + ms; ;) {
    let s = readState(id)
    if (quiet(id, s)) {
      await sleep(3_000) // the computer can have been asleep
      const now = giveUp(id)
      if (now) return now
      // A decision or uninstall may have happened while we waited, even at the deadline.
      s = readState(id)
    }
    if (!s || !Object.hasOwn(LIVE, s.status) || Date.now() >= end) return s
    await sleep(400)
  }
}
