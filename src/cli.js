import fs from 'node:fs'
import readline from 'node:readline/promises'
import { APP, command, describe, handOver, openAgain, startWorker, takeNotes, waitFor, work } from './handover.js'
import { doctor, install, uninstall } from './install.js'
import { AIS } from './notes.js'
import { MEANING } from './preview.js'
import { LANGUAGES, language, newId, previewIsOn, reason, saveState, setLanguage, setPreview, tell, Told } from './store.js'

const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const HELP = () => tell()(`nextshift ${VERSION}: when Claude Code stops, Codex or Antigravity goes on with your last task.

In Codex or Antigravity say:  take over

For you, in a terminal: ${command(APP)} COMMAND
  start --to codex|agy [--project NAME_OR_PATH]   take over in a new window
  install                 add the words to Codex and Antigravity
  uninstall               take everything out again
  doctor                  check the setup
  config preview on|off   show you the text before it is shared, or not
  config language en|zh   the language of the page and the messages

For the AI:
  start --agent --to codex|agy [--project NAME_OR_PATH] [--new-window]
  wait ID                 wait for the decision of the user on the page
  notes ID                the notes that the user agreed to share
  open ID                 open a new window in the project for these notes`,
`nextshift ${VERSION}：Claude Code 停下时，让 Codex 或 Antigravity 接着做你上一个任务。

在 Codex 或 Antigravity 里说：接手

你自己在终端里用：${command(APP)} 命令
  start --to codex|agy [--project 项目名或路径]   在新窗口里接手
  install                 装到 Codex 和 Antigravity
  uninstall               全部卸载
  doctor                  检查安装
  config preview on|off   交出去之前要不要先给你看
  config language en|zh   页面和提示用哪种语言

给 AI 用的命令：
  start --agent --to codex|agy [--project 项目名或路径] [--new-window]
  wait ID                 等你在页面上做决定
  notes ID                读取你同意交出去的内容
  open ID                 为这份内容在项目里再开一个新窗口`)

class Usage extends Told {}

function options(args) {
  const o = { to: null, project: null, newWindow: false, agent: false }
  for (let i = 0; i < args.length; i++) {
    const [name, ...rest] = args[i].split('='), value = () => (rest.length ? rest.join('=') : args[++i])
    if (name === '--to') o.to = value()
    else if (name === '--project') { if (!(o.project = value()?.trim())) throw new Usage(tell()('--project needs a name.', '--project 后面要写项目名。')) }
    else if (args[i] === '--new-window') o.newWindow = true
    else if (args[i] === '--agent') o.agent = true
    else throw new Usage(tell()('This option is not known.', '没有这个选项。'))
  }
  if (!Object.hasOwn(AIS, o.to ?? '')) throw new Usage(tell()('--to codex or --to agy is needed.', '要写 --to codex 或 --to agy。'))
  return o
}

/** The end of a takeover for a person who started it in a terminal. describe() has the texts for an AI. */
export function forPerson(id, s) {
  const t = tell(), ai = AIS[s?.to]?.name, node = command(APP)
  const where = t(`Project: ${s?.project}`, `项目：${s?.project}`)
  const hand = t(`Open this folder in ${ai} and say there: nextshift notes ${id}`, `请在 ${ai} 里打开这个文件夹，然后说：nextshift notes ${id}`)
  switch (s?.status) {
    case 'opened': return ['OPENED', t(`The work goes on in the new window. ${where}`, `新窗口已经接着做了。${where}`)]
    case 'window': return ['WINDOW', t(`A new window was started, but the AI there did not take the notes yet. Look at it: it can ask for a sign-in or if the folder can be trusted, or show an error. To open it again: ${node} open ${id}\nIf there is no such window: ${hand}\n${where}`, `新窗口打开了，但那里的 AI 还没有领取交接内容。请看一下那个窗口：它可能要你登录、问你是否信任这个文件夹，或者显示了错误。重新打开：${node} open ${id}\n如果没有新窗口：${hand}\n${where}`)]
    case 'manual': return ['MANUAL', t(`You agreed, but no new window could be opened. ${hand}\n${where}`, `你已经同意了，但新窗口打不开。${hand}\n${where}`)]
    case 'unknown': return ['MANUAL', t(`You agreed, but it is not sure that a new window is open. If there is none: ${hand}\n${where}`, `你已经同意了，但不确定新窗口有没有打开。如果没有：${hand}\n${where}`)]
    case 'cancelled': return ['CANCELLED', t('Cancelled. Nothing was shared.', '已取消，没有交出任何内容。')]
    case 'expired': return ['EXPIRED', t('Nobody decided within 30 minutes. Nothing was shared.', '30 分钟内没有人做决定，没有交出任何内容。')]
    default: return ['FAILED', s?.why ?? t('Something went wrong. Start again.', '出错了，请重新开始。')]
  }
}

const ZH = { INSTALLED: '安装完成', REMOVED: '卸载完成', OK: '正常', PROBLEMS: '有问题', FAILED: '失败', CANCELLED: '已取消', OPENED: '已接手', WINDOW: '请看新窗口', MANUAL: '需要你动手', EXPIRED: '已过期' }
/** For a person: the last line is in the language of the version too. An AI always gets the English word, because the skill names it. */
const show = ([last, text], lang = language()) => {
  console.log(`${text}\n${lang === 'zh' ? ZH[last] ?? last : last}`)
  return ['FAILED', 'PROBLEMS'].includes(last) ? 1 : 0
}
const say = ([last, text]) => {
  console.log(`${text}\n${last}`)
  return ['FAILED', 'PROBLEMS'].includes(last) ? 1 : 0
}

async function config(args) {
  const t = tell()
  if (args[0] === 'language' && args.length === 2 && LANGUAGES.includes(args[1])) {
    setLanguage(args[1])
    return show(['OK', tell()('The language is English now.', '现在用中文。')])
  }
  if (args[0] !== 'preview' || args.length > 2 || !['on', 'off', undefined].includes(args[1])) throw new Usage(t('Known: config preview on|off, config language en|zh', '可以用：config preview on|off，config language en|zh'))
  if (args[1] === 'on') setPreview(true)
  if (args[1] === 'off') {
    // An AI must not turn this off for the user.
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Usage(t('Only you can turn the preview off: tick the box on the page, or run this in a terminal window of your own.', '只有你本人能让页面不再弹出：在页面上勾选，或者在你自己的终端窗口里运行这个命令。'))
    const ask = readline.createInterface({ input: process.stdin, output: process.stdout })
    const answer = await ask.question(t(...MEANING) + t('\nType yes to turn the page off: ', '\n确定以后不再弹出，请输入 yes：'))
    ask.close()
    if (answer.trim().toLowerCase() !== 'yes') return show(['CANCELLED', t('Nothing was changed.', '没有改动任何东西。')])
    setPreview(false)
  }
  return show(['OK', t(`preview: ${previewIsOn() ? 'on' : 'off'}`, `预览：${previewIsOn() ? '开' : '关'}`)])
}

const inTerminal = () => !!(process.stdin.isTTY && process.stdout.isTTY)

export async function main(args) {
  const [command, ...rest] = args
  try {
    // Handle help before dispatch. A misspelt option must never start an uninstall.
    if (rest.length === 1 && ['--help', '-h'].includes(rest[0])) { console.log(HELP()); return 0 }
    if (['uninstall', 'doctor'].includes(command) && rest.length) throw new Usage(tell()('This command takes no arguments. See: help', '这个命令不接受参数。请看：help'))
    if (['open', 'wait', 'notes'].includes(command) && rest.length !== 1) throw new Usage(tell()('Give exactly one handover id.', '请只写一个交接编号。'))
    switch (command) {
      case 'start': {
        const o = options(rest), cwd = process.cwd()
        // The address of the page opens the notes. Only a person in a terminal gets it, never the AI.
        if (o.agent || !process.stdout.isTTY || !process.stdin.isTTY) {
          const id = await startWorker(APP, { ...o, cwd })
          console.log(`id: ${id}\nThe status comes as the last line, in at most a minute. Wait for it.`)
          return say(describe(id, await waitFor(id), APP))
        }
        const id = newId(), run = newId()
        saveState(id, { to: o.to, asked: o.project, status: 'starting', run, begun: true })
        // In a terminal there is no chat that could go on, so the work always goes on in a new window.
        await handOver({ ...o, id, run, cwd, newWindow: true, show: url => console.log(tell()(`Read and decide in your browser. If no page opens, open this address:\n${url}\n`, `请在浏览器里看一遍再决定。如果页面没有打开，请打开这个地址：\n${url}\n`)) })
        return show(forPerson(id, await waitFor(id, 0)))
      }
      case 'worker': return void await work(...rest)
      case 'wait': return say(describe(rest[0], await waitFor(rest[0]), APP))
      case 'notes': return say(['READY', takeNotes(rest[0])])
      case 'open': {
        const s = await openAgain(rest[0], { person: inTerminal() })
        return inTerminal() ? show(forPerson(rest[0], s)) : say(describe(rest[0], s, APP))
      }
      case 'install': {
        const lang = rest[0] === '--language' ? rest[1] : undefined
        if (rest.length && (rest.length !== 2 || !LANGUAGES.includes(lang))) throw new Usage(tell()('Known: install --language en|zh', '可以用：install --language en|zh'))
        const result = install(lang)
        return show(result, lang)
      }
      case 'uninstall': { const lang = language(); return show(uninstall(), lang) }
      case 'doctor': return show(doctor())
      case 'config': return await config(rest)
      case 'version': case '--version': console.log(VERSION); return 0
      case undefined: case 'help': case '--help': case '-h': console.log(HELP()); return 0
      default: throw new Usage(tell()('This command is not known. See: help', '没有这个命令。请看：help'))
    }
  } catch (e) {
    return (['wait', 'notes'].includes(command) || (command === 'open' && !inTerminal()) || rest.includes('--agent') ? say : show)(['FAILED', reason(e, tell()('Something went wrong', '出错了'))])
  }
}
