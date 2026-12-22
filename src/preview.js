// One page on this computer only: it shows what would go to the other AI, and nothing goes there before a yes.
import crypto from 'node:crypto'
import http from 'node:http'
import { language, tell } from './store.js'

const LIMIT = 20_000_000
// Every text of the page is in the language of the installed version. `js` puts one into the script.
const page = (nonce, lang, t = tell(lang), js = (en, zh) => JSON.stringify(t(en, zh))) => `<!doctype html><html lang="${t('en', 'zh-CN')}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>nextshift</title>
<style nonce="${nonce}">
:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem 6rem}
h1{font-size:1.4rem;margin:0 0 .5rem}textarea{box-sizing:border-box;width:100%;height:55vh;font:13px/1.45 ui-monospace,Consolas,monospace;padding:.75rem}
#older{height:30vh}dl{display:grid;grid-template-columns:max-content 1fr;gap:.2rem 1rem;margin:1rem 0}dt{opacity:.7}dd{margin:0;overflow-wrap:anywhere}
.warn{border-left:4px solid #d97706;padding:.3rem .8rem;margin:.6rem 0}
footer{position:fixed;inset:auto 0 0;padding:.8rem 1rem;display:flex;gap:.8rem;justify-content:center;background:Canvas;border-top:1px solid GrayText}
button{font:inherit;padding:.5rem 1.4rem;cursor:pointer}#share{font-weight:600}[hidden]{display:none}
</style>
<main><h1 id="title"></h1><p>${t('Nothing has been shared yet. Read the text, change or delete what must stay private, then decide.', '还没有交出任何内容。请先看一遍，不想给它看的可以修改或删除，然后再决定。')}</p>
<dl><dt>${t('Project', '项目')}</dt><dd id="project"></dd><dt>${t('Goes to', '交给')}</dt><dd id="company"></dd><dt>${t('Masked', '已遮住')}</dt><dd id="masked"></dd></dl>
<div id="warnings"></div><label for="notes">${t('Notes', '交接内容（USER 是你说的话，CLAUDE 是 Claude 的回答，其余英文标题是固定格式）')}</label><textarea id="notes" spellcheck="false" autocomplete="off"></textarea>
<div id="more" hidden><label for="older">${t('Older messages', '更早的消息')}</label><textarea id="older" spellcheck="false" autocomplete="off"></textarea></div></main>
<footer><button id="cancel">${t('Cancel', '取消')}</button><button id="share"></button></footer>
<script nonce="${nonce}">
const $ = id => document.getElementById(id), secret = location.hash.slice(1)
history.replaceState(null, '', '/')
let first
const end = text => { document.querySelector('main').textContent = text; document.querySelector('footer').hidden = true }
const send = async (what, body) => {
  $('share').disabled = $('cancel').disabled = true
  try {
    const r = await fetch('/' + what, { method: 'POST', headers: { 'content-type': 'application/json', 'x-nextshift': secret }, body: JSON.stringify(body) })
    if (r.status === 413) { $('share').disabled = $('cancel').disabled = false; return alert(${js('The text is too long. Delete some of it. Nothing was shared.', '内容太长，请删掉一些。还没有交出任何内容。')}) }
    if (r.status === 500) return end(${js('The notes could not be saved. Nothing was shared. Is the disk full?', '交接内容存不下来，没有交出任何内容。磁盘是不是满了？')})
    if (!r.ok) throw 0
    end(what === 'share' ? ${js('Shared. You can close this page and go back to the chat.', '已经交给它了。可以关掉这个页面，回到对话。')} : ${js('Cancelled. Nothing was shared.', '已取消，没有交出任何内容。')})
  } catch { end(${js('This page is no longer valid. Nothing was shared from here. Start again in the chat.', '页面已失效，没有从这里交出任何内容。请回到对话重新开始。')}) }
}
fetch('/data', { headers: { 'x-nextshift': secret } }).then(r => r.ok ? r.json() : Promise.reject()).then(d => {
  $('title').textContent = ${js('Hand this over to AI?', '要交给 AI 吗？')}.replace('AI', d.ai)
  $('project').textContent = d.project; $('company').textContent = d.ai + ' (' + d.company + ')'
  $('masked').textContent = ${js('Possible passwords or keys: N. This check does not find everything.', '像密码或密钥的地方有 N 处。不保证全部找到。')}.replace('N', d.masked)
  for (const w of d.warnings) { const p = document.createElement('p'); p.className = 'warn'; p.textContent = w; $('warnings').append(p) }
  $('notes').value = d.notes; $('older').value = d.older; $('more').hidden = !d.older
  first = [$('notes').value, $('older').value] // the browser can change the ends of lines: what the user did not touch is sent as null
  $('share').textContent = ${js('Share with AI', '同意，交给 AI')}.replace('AI', d.ai)
  $('share').onclick = () => send('share', { notes: $('notes').value === first[0] ? null : $('notes').value, older: $('older').value === first[1] ? null : $('older').value })
  $('cancel').onclick = () => send('cancel', {})
}, () => end(${js('This page is no longer valid.', '页面已失效。')}))
</script></html>`

/**
 * Serves the page until the user decides. Returns { url, decision }.
 * decision: { answer: 'share', notes, older }, { answer: 'cancel' }, { answer: 'expired' } or { answer: 'error', error }.
 * `save` gets the texts before the page says that they are shared.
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
    if (q.method === 'GET' && what === 'data') { onSeen(); return reply(200, 'application/json', JSON.stringify(data)) }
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
      if (what === 'share' && !(fine(body?.notes) && fine(body?.older))) return reply(400, 'text/plain', 'no')
      if (decided) return reply(409, 'text/plain', 'no')
      decided = true
      let result = what === 'share' ? { answer: 'share', notes: body.notes ?? data.notes, older: body.older ?? data.older } : { answer: 'cancel' }
      if (what === 'share') try { save(result) } catch (error) { result = { answer: 'error', error } }
      reply(result.answer === 'error' ? 500 : 200, 'text/plain', 'ok')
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
