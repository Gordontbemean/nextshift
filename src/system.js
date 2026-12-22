// What differs between Windows, macOS and Linux: find a program, open the browser, open a terminal window.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Told } from './store.js'

const windows = process.platform === 'win32'

/** The full path of a program in PATH, or null. Never one in the current folder: a project could bring its own "codex". */
export function findProgram(name, env = process.env) {
  const list = Object.entries(env).find(([k]) => (windows ? k.toUpperCase() : k) === 'PATH')?.[1] ?? ''
  for (const raw of list.split(path.delimiter)) {
    const folder = raw.replace(/^"|"$/g, '')
    if (!path.isAbsolute(folder)) continue
    for (const end of windows ? ['.exe', '.cmd', '.bat'] : ['']) {
      const file = path.join(folder, name + end)
      try {
        if (!fs.statSync(file).isFile()) continue
        if (!windows) fs.accessSync(file, fs.constants.X_OK)
        return file
      } catch { /* look further */ }
    }
  }
  return null
}

/** Starts a program. `ends`: wait until it ended without an error. */
function run(program, args, { ends = false, ...options } = {}) {
  return new Promise(resolve => {
    let child
    try { child = spawn(program, args, { stdio: 'ignore', detached: !windows, windowsHide: true, ...options }) } catch { return resolve(false) }
    child.once('error', () => resolve(false))
    if (ends) child.once('exit', code => resolve(code === 0))
    else child.once('spawn', () => { child.unref(); resolve(true) })
  })
}

const system32 = name => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', name)

export function openBrowser(url) {
  if (windows) return run(system32('rundll32.exe'), ['url.dll,FileProtocolHandler', url])
  return run(process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [url])
}

/** The new window gets nothing of the chat that started this, for example TERM=dumb or the marks of a Codex session. */
export function cleanEnv(env = process.env) {
  const out = {}
  for (const [k, v] of Object.entries(env)) {
    if (k === 'CODEX_HOME' || !/^(CLAUDE|CODEX|AGY|ANTIGRAVITY|TERM$|TERM_|COLORTERM|NO_COLOR|PAGER|GIT_PAGER|GH_PAGER|LC_)/i.test(k)) out[k] = v
  }
  return out
}

const single = text => `'${text.replaceAll("'", `'\\''`)}'`

/**
 * Opens a terminal window in `folder` that runs `program` with these words. No option for trust, sandbox or approval.
 * The folder never goes into a command line. Returns false when no window could be started.
 */
export async function openTerminal(program, words, folder) {
  if (words.some(w => !/^[\w .:,-]+$/.test(w))) throw new Told('Only plain words can go to the new window.')
  const env = cleanEnv()
  if (windows) {
    // cmd changes % and ends the text at a quote, also inside quotes.
    if (/["%\r\n]/.test(program)) return false
    // The first cmd sees the path outside of quotes, because two quotes stand before it. The second one sees it inside.
    const line = `start "nextshift" cmd.exe /d /k ""${program.replace(/[&|<>()^]/g, '^$&')}" ${words.map(w => (/^-/.test(w) ? w : `"${w}"`)).join(' ')}"`
    return run(system32('cmd.exe'), ['/d', '/s', '/c', `"${line}"`], { cwd: folder, env, windowsVerbatimArguments: true, ends: true })
  }
  const line = `cd ${single(folder)} && ${[program, ...words].map(single).join(' ')}`
  if (process.platform === 'darwin') return run('/usr/bin/osascript', ['-e', 'on run a', '-e', 'tell application "Terminal"', '-e', 'activate', '-e', 'do script (item 1 of a)', '-e', 'end tell', '-e', 'end run', line], { env, ends: true })
  for (const [name, ...before] of [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xterm', '-e']]) {
    const terminal = findProgram(name)
    if (terminal && await run(terminal, [...before, program, ...words], { cwd: folder, env })) return true
  }
  return false
}
