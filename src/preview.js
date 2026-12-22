// One page on this computer only: it shows what would go to the other AI, and nothing goes there before a yes.
import crypto from 'node:crypto'
import http from 'node:http'
import { language, tell } from './store.js'

const LIMIT = 20_000_000
/** What it means to turn the page off. The page and the terminal say the same. */
export const MEANING = [
  'Without this page, the text goes at once to the AI where you say "take over", and you do not see the text first. This counts for all projects, for Codex and for Antigravity. What you change or delete on the page counts only for that one takeover. What looks like a password is still masked, but not everything is found: a password can go along without your seeing it. If you often write passwords in your chats, keep this page. The page still opens if nextshift is not sure which project you mean, if something was masked, if it notices words like "password" or "API key" in the text, or if you changed the text of the same chat before.',
  '不再弹出这个页面以后，你在哪个 AI 里说「接手」，内容就直接交给它，你不会先看到。这对所有项目、对 Codex 和 Antigravity 都有效。你在页面上改掉或删掉的内容，只对那一次有效。像密码的地方仍会自动遮住，但不保证全部找到：没认出来的密码，可能在你没看到的时候一起交出去。如果你经常在对话里写密码，建议保留这个页面。遇到这些情况，页面仍会打开：nextshift 拿不准是哪个项目，遮住了像密码的内容，发现内容里有「密码」「API key」这类词，或者同一个对话的文字你以前改过。',
]
// Every text of the page is in the language of the installed version. `js` puts one into the script.
const page = (nonce, lang, t = tell(lang), js = (en, zh) => JSON.stringify(t(en, zh))) => `<!doctype html><html lang="${t('en', 'zh-CN')}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>nextshift</title>
<style nonce="${nonce}">
:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100vh;display:flex;flex-direction:column}main{flex:1;box-sizing:border-box;width:100%;max-width:60rem;margin:0 auto;padding:2rem 1rem}
h1{font-size:1.4rem;margin:0 0 .5rem}textarea{box-sizing:border-box;width:100%;height:55vh;font:13px/1.45 ui-monospace,Consolas,monospace;padding:.75rem}
#older{height:30vh}dl{display:grid;grid-template-columns:max-content 1fr;gap:.2rem 1rem;margin:1rem 0}dt{opacity:.7}dd{margin:0;overflow-wrap:anywhere}
.warn{border-left:4px solid #d97706;padding:.3rem .8rem;margin:.6rem 0}
footer{position:sticky;bottom:0;padding:.8rem 1rem;display:flex;flex-wrap:wrap;gap:.6rem .8rem;justify-content:center;align-items:center;background:Canvas;border-top:1px solid GrayText}
button{font:inherit;padding:.5rem 1.4rem;cursor:pointer}#share{font-weight:600}#meaning{flex-basis:100%;max-width:60rem;margin:0;overflow-wrap:anywhere}[hidden]{display:none!important}
</style>
<main><h1 id="title"></h1><p>${t('Nothing has been shared yet. Read the text, change or delete what must stay private, then decide.', '还没有交出任何内容。请先看一遍，不想给它看的可以修改或删除，然后再决定。')}</p>
<dl><dt>${t('Project', '项目')}</dt><dd id="project"></dd><dt>${t('Goes to', '交给')}</dt><dd id="company"></dd><dt>${t('Masked', '已遮住')}</dt><dd id="masked"></dd></dl>
<div id="warnings"></div><label for="notes">${t('Notes', '交接内容（USER 是你说的话，CLAUDE 是 Claude 的回答，其余英文标题是固定格式）')}</label><textarea id="notes" spellcheck="false" autocomplete="off"></textarea>
<div id="more" hidden><label for="older">${t('Older messages', '更早的消息')}</label><textarea id="older" spellcheck="false" autocomplete="off"></textarea></div></main>
<footer hidden><p id="meaning" hidden></p><label id="box" hidden><input type="checkbox" id="skip" aria-describedby="meaning"> ${t('Do not show this page again', '以后不再弹出这个页面')}</label><button id="cancel">${t('Cancel', '取消')}</button><button id="share"></button></footer>
<script nonce="${nonce}">
const $ = id => document.getElementById(id), fragment = location.hash.slice(1)
history.replaceState(null, '', '/')
// Allow a reload in this tab without leaving the key in the URL or storing any of the text.
let secret = fragment, first, back
try {
  if (secret) sessionStorage.setItem('nextshift', secret)
  else secret = sessionStorage.getItem('nextshift') || ''
} catch { /* Storage can be disabled. The original link still works. */ }
const closedMessage = ${js('This preview has closed or expired. Check the chat for the result before starting another handover.', '预览已关闭或失效。请先回到对话核对这次交接的结果，再决定是否重新开始。')}
const end = text => {
  try { if (sessionStorage.getItem('nextshift') === secret) sessionStorage.removeItem('nextshift') } catch {}
  document.querySelector('main').textContent = text
  document.querySelector('footer').hidden = true
}
const send = async (what, body) => {
  $('share').disabled = $('cancel').disabled = true
  let r
  try { r = await fetch('/' + what, { method: 'POST', headers: { 'content-type': 'application/json', 'x-nextshift': secret }, body: JSON.stringify(body) }) } catch {
    return end(${js('No answer came back. Check the chat before starting another handover.', '没有收到回应。请先回到对话核对这次交接的结果，再决定是否重新开始。')})
  }
  if (r.status === 413) { $('share').disabled = $('cancel').disabled = false; return alert(${js('The text is too long. Delete some of it. Nothing was shared.', '内容太长，请删掉一些。还没有交出任何内容。')}) }
  if (r.status === 500) return end(${js('The notes could not be saved. Nothing was shared. Is the disk full?', '交接内容存不下来，没有交出任何内容。磁盘是不是满了？')})
  if (!r.ok) return end(closedMessage)
  const done = ${js('Shared. You can close this page and go back to the chat.', '已经交给它了。可以关掉这个页面，回到对话。')}
  if (what === 'share' && body.skip) return end(done + ' ' + (r.status === 202 ? ${js('From now on it does not open each time. To get it back, run in a terminal: ', '以后不会每次都弹出了。想让它回来，在终端运行：')} + back : ${js('But your choice could not be saved: the page opens again next time.', '但你的选择没能保存，下次还会弹出。')}))
  end(what === 'share' ? done : ${js('Cancelled. Nothing was shared.', '已取消，没有交出任何内容。')})
}
fetch('/data', { headers: { 'x-nextshift': secret } }).then(r => r.ok ? r.json() : Promise.reject()).then(d => {
  $('title').textContent = ${js('Hand this over to AI?', '要交给 AI 吗？')}.replace('AI', d.ai)
  $('project').textContent = d.project; $('company').textContent = d.ai + ' (' + d.company + ')'
  $('masked').textContent = ${js('Possible passwords or keys: N. This check does not find everything.', '像密码或密钥的地方有 N 处。不保证全部找到。')}.replace('N', d.masked)
  if (!fragment) d.warnings.unshift(${js('Reloading restored the original preview. Any edits were lost. Check the text again before sharing.', '刷新后显示的是最初的预览，之前的修改已经丢失。请重新检查内容再决定是否交接。')})
  for (const w of d.warnings) { const p = document.createElement('p'); p.className = 'warn'; p.textContent = w; $('warnings').append(p) }
  $('notes').value = d.notes; $('older').value = d.older; $('more').hidden = !d.older
  first = [$('notes').value, $('older').value] // the browser can change the ends of lines: what the user did not touch is sent as null
  back = d.back
  $('box').hidden = !back
  $('meaning').textContent = ${js(...MEANING)} + ${js(' To get it back, run in a terminal: ', '想让它回来，在终端运行：')} + back
  $('skip').checked = false
  $('skip').onchange = () => { $('meaning').hidden = !$('skip').checked }
  $('share').textContent = ${js('Share with AI', '同意，交给 AI')}.replace('AI', d.ai)
  $('share').onclick = () => send('share', { notes: $('notes').value === first[0] ? null : $('notes').value, older: $('older').value === first[1] ? null : $('older').value, skip: $('skip').checked })
  $('cancel').onclick = () => send('cancel', {})
  document.querySelector('footer').hidden = false
}, () => end(closedMessage))
</script></html>`

/**
 * Serves the page until the user decides. Returns { url, decision }.
 * decision: { answer: 'share', notes, older }, { answer: 'cancel' }, { answer: 'expired' } or { answer: 'error', error }.
 * `save` gets the texts before the page says that they are shared. It returns true if the page is off from now on.
 * data.back: the command that turns the page on again, or null when there is nothing to turn off.
 */
export async function preview(data, { timeout = 30 * 60_000, onSeen = () => {}, save = () => {} } = {}) {
  const secret = crypto.randomBytes(24).toString('base64url')
  const lang = language()
  let decide, address, decided = false
  const decision = new Promise(resolve => { decide = resolve })
  const server = http.createServer((q, a) => {
    const nonce = crypto.randomBytes(16).toString('base64')
    const reply = (code, type, body) => {
      a.writeHead(code, {
        connection: 'close', 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
        'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      })
      a.end(body)
    }
    // The exact address keeps out other web pages, also ones that point their own name to this computer.
    if (q.headers.host !== address || (q.headers.origin && q.headers.origin !== 'http://' + address)) return reply(403, 'text/plain', 'no')
    if (q.method === 'GET' && q.url === '/') return reply(200, 'text/html', page(nonce, lang)) // holds nothing of the chat
    const given = Buffer.from(String(q.headers['x-nextshift'] ?? '')), right = Buffer.from(secret), what = q.url.slice(1)
    if (given.length !== right.length || !crypto.timingSafeEqual(given, right)) return reply(403, 'text/plain', 'no')
    if (q.method === 'GET' && what === 'data') {
      if (decided) return reply(409, 'text/plain', 'no')
      try { onSeen() } catch (error) {
        decided = true
        reply(500, 'text/plain', 'no')
        return setTimeout(finish, 500, { answer: 'error', error })
      }
      return reply(200, 'application/json', JSON.stringify(data))
    }
    if (q.method !== 'POST' || !['share', 'cancel'].includes(what)) return reply(404, 'text/plain', 'no')
    if (q.headers.origin !== 'http://' + address || q.headers['content-type'] !== 'application/json') return reply(403, 'text/plain', 'no')
    let size = 0
    const parts = []
    q.on('data', part => { size += part.length; if (size > LIMIT) parts.length = 0; else parts.push(part) })
    q.on('end', () => {
      if (size > LIMIT) return reply(413, 'text/plain', 'no')
      let body
      try { body = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { return reply(400, 'text/plain', 'no') }
      const fine = x => x === null || typeof x === 'string'
      if (what === 'share' && !(fine(body?.notes) && fine(body?.older) && [undefined, false, true].includes(body.skip))) return reply(400, 'text/plain', 'no')
      if (decided) return reply(409, 'text/plain', 'no')
      decided = true
      let result = what === 'share' ? { answer: 'share', notes: body.notes ?? data.notes, older: body.older ?? data.older, ...(body.skip && { skip: true }) } : { answer: 'cancel' }, off = false
      if (what === 'share') try { off = save(result) === true } catch (error) { result = { answer: 'error', error } }
      reply(result.answer === 'error' ? 500 : off ? 202 : 200, 'text/plain', 'ok')
      setTimeout(finish, 500, result)
    })
  })
  const finish = result => { clearTimeout(late); server.close(); server.closeAllConnections(); decide(result) }
  const late = setTimeout(() => { if (!decided) { decided = true; finish({ answer: 'expired' }) } }, timeout)
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  } catch (e) { clearTimeout(late); throw e }
  address = `127.0.0.1:${server.address().port}`
  return { url: `http://${address}/#${secret}`, decision, stop: () => { if (!decided) { decided = true; finish({ answer: 'cancel' }) } } }
}
