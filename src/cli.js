import fs from 'node:fs'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { describe, handOver, startWorker, takeNotes, waitFor } from './handover.js'
import { doctor, install, uninstall } from './install.js'
import { AIS } from './notes.js'
import { newId, previewIsOn, reason, saveState, setPreview, Told } from './store.js'

const APP = fileURLToPath(new URL('../bin/nextshift.js', import.meta.url))
const VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const HELP = `nextshift ${VERSION}: when Claude Code stops, Codex or Antigravity goes on with your last task.

In Codex or Antigravity say:  take over      or:  接手

nextshift start --to codex|agy [--project NAME_OR_PATH] [--new-window]
nextshift wait ID           wait for your decision on the page
nextshift notes ID          the notes that you agreed to share
nextshift install           add the words "take over" and 接手 to Codex and Antigravity
nextshift uninstall         take everything out again
nextshift doctor            check the setup
nextshift config preview on|off`

class Usage extends Told {}

function options(args) {
  const o = { to: null, project: null, newWindow: false }
  for (let i = 0; i < args.length; i++) {
    const [name, ...rest] = args[i].split('='), value = () => (rest.length ? rest.join('=') : args[++i])
    if (name === '--to') o.to = value()
    else if (name === '--project') { if (!(o.project = value()?.trim())) throw new Usage('--project needs a name.') }
    else if (args[i] === '--new-window') o.newWindow = true
    else throw new Usage('This option is not known.')
  }
  if (!Object.hasOwn(AIS, o.to ?? '')) throw new Usage('--to codex or --to agy is needed.')
  return o
}

const say = ([last, text]) => {
  console.log(`${text}\n${last}`)
  return ['FAILED', 'PROBLEMS'].includes(last) ? 1 : 0
}

async function config(args) {
  if (args[0] !== 'preview' || !['on', 'off', undefined].includes(args[1])) throw new Usage('Known: config preview on|off')
  if (args[1] === 'on') setPreview(true)
  if (args[1] === 'off') {
    // An AI must not turn this off for the user.
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Usage('Only you can turn the preview off, in a terminal window of your own.')
    const ask = readline.createInterface({ input: process.stdin, output: process.stdout })
    const answer = await ask.question('Without the preview your chat goes to the other AI without a question. Type yes to turn it off: ')
    ask.close()
    if (answer.trim().toLowerCase() !== 'yes') return say(['CANCELLED', 'Nothing was changed.'])
    setPreview(false)
  }
  return say(['OK', `preview: ${previewIsOn() ? 'on' : 'off'}`])
}

export async function main(args) {
  const [command, ...rest] = args
  try {
    switch (command) {
      case 'start': {
        const o = options(rest), cwd = process.cwd()
        if (!process.stdout.isTTY) {
          const id = await startWorker(APP, { ...o, cwd })
          console.log(`id: ${id}`)
          return say(describe(id, await waitFor(id), APP))
        }
        const id = newId()
        saveState(id, { to: o.to, status: 'starting' })
        // In a terminal there is no chat that could go on, so the work always goes on in a new window.
        await handOver({ ...o, id, cwd, newWindow: true, show: url => console.log(`Read and decide in your browser. If no page opens, open this address:\n${url}\n`) })
        return say(describe(id, await waitFor(id, 0), APP))
      }
      case 'worker': return void await handOver({ ...JSON.parse(rest[1]), id: rest[0] })
      case 'wait': return say(describe(rest[0], await waitFor(rest[0]), APP))
      case 'notes': return say(['READY', takeNotes(rest[0])])
      case 'install': return say(install())
      case 'uninstall': return say(uninstall())
      case 'doctor': return say(doctor())
      case 'config': return await config(rest)
      case 'version': case '--version': console.log(VERSION); return 0
      case undefined: case 'help': case '--help': case '-h': console.log(HELP); return 0
      default: throw new Usage('This command is not known. See: nextshift help')
    }
  } catch (e) {
    return say(['FAILED', reason(e, 'Something went wrong')])
  }
}
