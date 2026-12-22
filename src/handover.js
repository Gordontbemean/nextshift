// One handover, from "take over" to the notes that the next AI reads.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { findChat, isInside } from './chats.js'
import { AIS, RULES, isFresh, makeNotes, mask } from './notes.js'
import { preview } from './preview.js'
import { beat, checkId, clean, keepChanged, newId, notesFiles, previewIsOn, readState, reason, saveNotes, saveState, setPreview, silence, tell, Told, wasChanged } from './store.js'
import { findProgram, openBrowser, openTerminal } from './system.js'

export const APP = fileURLToPath(new URL('../bin/nextshift.js', import.meta.url)).replaceAll('\\', '/')
const SHARED = ['shared', 'ready', 'opening', 'window', 'opened', 'manual']
const LIVE = { starting: 90, asking: 15, unseen: 15, shared: 15, opening: 15 } // seconds without a sign of life. Reading many chats can take a while
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const wish = id => `Use the skill nextshift. The user agreed to share the notes with the id ${id}. Run its command notes ${id} and follow what it prints.`

/** The start of a command, for PowerShell and for sh. */
export const command = app => (/[$`]/.test(app) ? `node '${app.replaceAll("'", process.platform === 'win32' ? "''" : "'\\''")}'` : `node "${app}"`)
// PowerShell takes the curly ones as quotes too.
const literal = text => `'${process.platform === 'win32' ? text.replace(/['\u2018-\u201b]/g, '$&$&') : text.replaceAll("'", "'\\''")}'`

/** What a status means: [last line, text for the AI]. Before the yes of the user it never says anything about the chat. */
export function describe(id, s, app) {
  if (!s) return ['FAILED', 'This handover does not exist any more. Start again.']
  const node = command(app), again = `Run again until this changes: ${node} wait ${id}`
  const where = `Tell the user to open this folder in ${AIS[s.to]?.name} and to say there: nextshift notes ${id}\nProject: ${s.project}`
  switch (s.status) {
    case 'starting': return ['WAITING', again]
    case 'asking': return ['WAITING', `A page is open in the browser of the user. The user reads there what would be shared and decides. Tell the user to look at it, and do not read anything else meanwhile.\n${again}`]
    // `asked` is the project as the AI itself named it.
    case 'unseen': return ['WAITING', `The page did not open in the browser yet. If the user sees no page, ask the user to run this in a terminal of their own, in the current folder of this chat: ${node} start --to ${s.to}${s.asked ? ' --project ' + literal(s.asked) : ''}\n${again}`]
    case 'cancelled': return ['CANCELLED', 'The user did not agree. Nothing was shared. Do not try another way.']
    case 'expired': return ['EXPIRED', 'Nobody decided within 30 minutes. Nothing was shared.']
    case 'shared': return ['WAITING', `The user agreed.\n${again}`]
    case 'unknown': return ['MANUAL', `The user agreed, but the process that opens the window has ended. If a new window is open in the project, the work goes on there. If not: ${where}`]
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

/** `notes ID`: only after the yes of the user. */
export function takeNotes(id) {
  const s = readState(checkId(id))
  if (!s || !SHARED.includes(s.status)) throw new Told('The user did not agree to share these notes.')
  const text = received(id, s)
  if (!text) throw new Told(GONE)
  // In a sandbox the AI may read this folder but not write to it. The notes count more than the status.
  if (s.status !== 'ready') try { saveState(id, { ...s, status: 'opened' }) } catch { /* the other side then says WINDOW */ }
  return text
}

/** A new window in the project for notes that the user agreed to share. Returns the status. */
async function openWindow(id, s, { terminal = openTerminal, program = findProgram, wait = 60_000 } = {}) {
  // Uninstall takes the state away. Then nothing is written any more.
  const put = status => { if (!readState(id)) return 'cancelled'; saveState(id, { ...s, status }); return status }
  const file = program(AIS[s.to].program)
  if (!file) return put('manual')
  if (put('opening') !== 'opening') return 'cancelled'
  const words = s.to === 'agy' ? ['-i', wish(id)] : [wish(id)]
  if (!await terminal(file, words, s.project)) return readState(id)?.status === 'opened' ? 'opened' : put('manual')
  for (const end = Date.now() + wait; Date.now() < end; await sleep(500)) {
    const now = readState(id)
    if (!now) return 'cancelled'
    if (now.status === 'opened') return 'opened'
    beat(id)
  }
  return readState(id)?.status === 'opened' ? 'opened' : put('window')
}

/** `open ID`: the AI that got READY cannot work in the project from its chat. The agreed notes stay as they are. */
export async function openAgain(id, { person = false, ...parts } = {}) {
  const s = readState(checkId(id)), t = tell(person ? undefined : 'en')
  if (!s || !SHARED.includes(s.status)) throw new Told(person ? t('There is no handover with this id that you agreed to.', '没有这个编号的交接，或者你没有同意过。') : 'The user did not agree to share these notes.')
  if (!received(id, s)) throw new Told(person ? t('The notes, or a part of them, are gone (they stay seven days). Start again.', '交接内容（或其中一部分）已经不在了，只保留 7 天。请重新开始。') : GONE)
  await openWindow(id, s, { wait: 40_000, ...parts })
  return readState(id)
}

/**
 * Finds the chat, asks the user and hands over. Runs in a process of its own, or in the terminal of the user.
 * `known`: the state was written before; if it is gone, the user took nextshift out.
 * `show` gets the address of the page; `parts` replaces the browser and the window in tests.
 */
export async function handOver({ id, to, project = null, cwd, newWindow = false, known = false, show = () => {}, timeout, parts = {} }) {
  const { browser = openBrowser } = parts, t = tell()
  let begun = known, shared = false
  const gone = () => { try { return begun && !readState(id) } catch { return false } }
  const put = s => { if (gone()) return 'cancelled'; saveState(id, { to, asked: project, ...s }); begun = true; return s.status }
  try {
    if (gone()) return 'cancelled'
    begun ||= !!readState(id)
    clean()
    const chat = findChat({ cwd, project })
    if (!fs.statSync(chat.folder, { throwIfNoEntry: false })?.isDirectory()) throw new Told(t('The folder of this project does not exist any more.', '这个项目的文件夹已经不存在了。'))
    const { notes, older, masked, secrets } = makeNotes(chat, to)
    const agreed = { to, project: chat.folder }
    const save = texts => {
      if (gone()) throw new Told('nextshift was taken out meanwhile.')
      if (texts.notes !== notes || texts.older !== older) keepChanged(chat.file)
      saveNotes(id, texts.notes, texts.older)
      agreed.older = !!texts.older
      try { if (put({ ...agreed, status: 'shared' }) !== 'shared') throw new Told('nextshift was taken out meanwhile.') } catch (e) {
        for (const file of Object.values(notesFiles(id))) fs.rmSync(file, { force: true })
        throw e
      }
      shared = true
      // The box on the page. If this cannot be saved, the page only comes again.
      if (texts.skip) try { setPreview(false); return true } catch { return false }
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
      if (put({ status: 'unseen' }) === 'cancelled') { page.stop(); return 'cancelled' }
      show(page.url)
      await browser(page.url)
      const watch = setInterval(() => { beat(id); try { if (!readState(id)) page.stop() } catch { /* being written */ } }, 2_000)
      const d = await page.decision
      clearInterval(watch)
      if (d.answer === 'error') throw d.error
      if (d.answer !== 'share') return put({ status: d.answer === 'cancel' ? 'cancelled' : 'expired' })
    } else save({ notes, older })
    if (!newWindow && isInside(cwd, chat.folder)) return put({ ...agreed, status: 'ready' })
    return await openWindow(id, agreed, parts)
  } catch (e) {
    // After the yes the notes are there, whatever goes wrong with the window.
    const why = reason(e, shared ? 'The new window could not be opened' : t('The saved chats could not be used', '保存的聊天用不了'))
    return put(shared ? { ...readState(id), status: 'manual' } : { status: 'failed', why: why + t(' Nothing was shared.', '没有交出任何内容。') })
  }
}

/** Starts the worker. It lives on when the command of the AI ends. */
export function startWorker(app, { to, project, cwd, newWindow }) {
  const id = newId()
  saveState(id, { to, asked: project, status: 'starting' })
  const child = spawn(process.execPath, [app, 'worker', id, JSON.stringify({ to, project, cwd, newWindow })], { detached: true, stdio: 'ignore', windowsHide: true, cwd: os.homedir() })
  return new Promise(resolve => {
    child.once('error', () => { saveState(id, { to, status: 'failed', why: tell()('The second process could not start. Nothing was shared.', '第二个进程启动不了。没有交出任何内容。') }); resolve(id) })
    child.once('spawn', () => { child.unref(); resolve(id) })
  })
}

/** Waits until the user decided, at most this long. */
export async function waitFor(id, ms = 45_000) {
  checkId(id)
  for (const end = Date.now() + ms; ;) {
    let s = readState(id)
    if (s && silence(id) > (LIVE[s.status] ?? Infinity)) {
      await sleep(3_000) // the computer can have been asleep
      s = readState(id)
      if (s && silence(id) > (LIVE[s.status] ?? Infinity)) {
        // Then the notes are there. No window was tried yet, or it is not known.
        if (s.status === 'shared') return { ...s, status: 'manual' }
        if (s.status === 'opening') return { ...s, status: 'unknown' }
        return { ...s, status: 'failed', why: tell()('The process that shows the page ended before the user decided. Start again.', '还没做决定，显示页面的进程就结束了。请重新开始。') }
      }
    }
    if (!s || !Object.hasOwn(LIVE, s.status) || Date.now() >= end) return s
    await sleep(400)
  }
}
