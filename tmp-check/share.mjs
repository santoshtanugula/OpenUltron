import { execSync } from 'node:child_process';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const adb = (c) => execSync(`adb ${c}`, { encoding: 'utf8', timeout: 60000 });
const logcat = () => { try { writeFileSync(`${out}/logcat.txt`, execSync(`adb logcat -d -v time`, { maxBuffer: 2e8, timeout: 60000 }).toString().split('\n').filter((l) => /ultron|AndroidRuntime|DEBUG|libc |lowmemory|lmkd|ActivityManager|ActivityTaskManager|chromium/i.test(l)).join('\n')); } catch (e) { log('logcat ' + e.message); } };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const log = (x) => { console.log(x); appendFileSync(`${out}/log.txt`, x + '\n'); };
const shot = (n) => writeFileSync(`${out}/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 5e7 }));

let ws, id = 0; const open = new Map();
const attach = async () => {
  let pid = ''; for (let i = 0; i < 20 && !pid; i++) { try { pid = adb('shell pidof com.ultron.phone').trim(); } catch { log('not running yet'); if (i % 5 === 4) adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); } }
  await wait(3);
  adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json())[0];
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const j = JSON.parse(m.data); open.get(j.id)?.(j); };
};
const ev = (expression) => new Promise((r) => { open.set(++id, (j) => r(j.result?.result?.value ?? JSON.stringify(j.result))); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
const click = (t) => ev(`(() => { const b = [...document.querySelectorAll('button')].find((b) => (b.innerText || b.ariaLabel || '').trim().startsWith(${JSON.stringify(t)})); b?.click(); return b ? 'clicked' : 'missing: ${t}'; })()`);
const card = () => ev(`(document.querySelector('.ps')?.innerText ?? 'no card') + ' || ' + (document.querySelector('.ph-say')?.innerText ?? '') + ' || img ' + (document.querySelector('.ps img')?.naturalWidth ?? 0) + 'x' + (document.querySelector('.ps img')?.naturalHeight ?? 0) + (document.querySelector('.pu') ? ' SETUP' : '')`);
const look = async (n) => { log(`## ${n}: ${(await card()).replace(/\n+/g, ' / ')}`); shot(n); };
const share = (args) => log(adb(`shell "am start ${args}"`).trim().replace(/\n/g, ' | '));
const ME = '-n com.ultron.phone/.MainActivity -a android.intent.action.SEND';
const reads = async (n) => log(`page ${n}: ` + await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronshare|page').then((r) => r.page.length + ' ' + (r.page.match(/<title[^>]*>([^<]*)/) ?? [])[1], String)`));
const tap = async (t, long) => { for (let i = 0; ; i++) { try { adb('shell uiautomator dump /sdcard/u.xml'); break; } catch (e) { if (i > 5) throw e; await wait(3); } } const x = adb('shell cat /sdcard/u.xml'); const m = [...x.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => n.includes(`text="${t}"`) || n.includes(`content-desc="${t}"`)); const b = m?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); if (!b) { log(`no ${t} on screen: ` + [...x.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' / ').slice(0, 400)); return; } const c = `${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`; adb(long ? `shell input swipe ${c} ${c} 900` : `shell input tap ${c}`); log('tapped ' + t); await wait(2); };
const small = () => { adb('shell wm size reset'); adb('shell wm density reset'); };
const files = async (name, n) => { adb('shell am force-stop com.google.android.documentsui'); adb('shell am start -a android.intent.action.VIEW -t vnd.android.document/root -d content://com.android.externalstorage.documents/root/primary'); await wait(8); await tap('Download'); await wait(3); if (!(adb('shell uiautomator dump /sdcard/u.xml'), adb('shell cat /sdcard/u.xml')).includes(name)) { log('files: again'); await tap('Cancel'); await wait(2); await tap('Download'); await wait(3); } await tap(name, true); await wait(1); await tap('Share'); await wait(2); await tap('Ultron'); await wait(8); await look(n); };
const LINK = 'https://github.com/codeWithNitish01/OpenUltron';
// A stand-in for the AI: it keeps what it is sent, and says a fixed line.
const FAKE = `AbortSignal.any ??= (l) => { const c = new AbortController(); for (const s of l) s.addEventListener('abort', () => c.abort(s.reason)); return c.signal; }; window.__sent = []; window.__real ??= window.fetch; window.fetch = (u, o) => { if (!String(u).includes('openrouter.ai')) return window.__real(u, o); window.__sent.push(o.body); return Promise.resolve(new Response('data: {"choices":[{"delta":{"content":"This is the stand-in AI."}}]}\\n\\ndata: [DONE]\\n')); }; 'ok'`;
const sent = async (n) => { const b = await ev(`window.__sent.at(-1) ?? ''`); writeFileSync(`${out}/${n}.json`, b); const pic = b.match(/data:image\/jpeg;base64,([^"]+)/); if (pic) writeFileSync(`${out}/${n}-sent.jpg`, Buffer.from(pic[1], 'base64')); log(`sent ${b.length}: ` + b.replace(/base64,[^"]+/, 'base64…').match(/The user shared[\s\S]{0,700}/)?.[0]); };
const key = `(() => { const l = JSON.parse(localStorage.getItem('ultron.phone') || '{}'); return Object.keys(l).join() })()`;

try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell wm size 1080x2340'); adb('shell wm density 420'); await wait(5);
  const up = () => { try { return adb('shell pidof com.ultron.phone').trim(); } catch { return ''; } };
  // does it always start again after it was stopped?
  for (let k = 0; k < 6; k++) {
    if (k % 2) share(`${ME} -t text/plain --es android.intent.extra.TEXT 'try ${k}'`); else adb('shell am start -n com.ultron.phone/.MainActivity');
    await wait(k ? 8 : 25); const a = up(); await wait(5); log(`start ${k}: ${a || 'NOT RUNNING'} ${up() || 'NOT RUNNING'}`); if (!up()) shot('start-' + k);
    adb('shell am force-stop com.ultron.phone'); await wait(2);
  }
  logcat();
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(15); await attach();
  await ev(FAKE);
  share(`${ME} -t text/plain --es android.intent.extra.TEXT 'hello there'`); await wait(4); log(await click('Sum it up')); await wait(4);
  log(await click('AI key')); await wait(1); log(await click('OpenRouter')); await wait(1); if (await ev(`!document.querySelector('.pu input')`) === true) { log('again'); log(await click('OpenRouter')); await wait(1); } shot('5-key');
  log(await ev(`(async () => { const i = document.querySelector('.pu input, .jv-drawer input'); if (!i) return 'no input: ' + (document.querySelector('.pu')?.innerText ?? ''); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'sk-or-made-up-key-for-a-test-0000000000'); i.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 500)); const b = [...document.querySelectorAll('.pu button')].map((b) => b.innerText).join(' / '); return b; })()`));
  log(await click('Add')); await wait(4); shot('5b-key');
  log(await click('Close setup')); await click('Back'); await wait(1); await click('Close setup'); await wait(1);
  adb('push t/tmp-check/files/menu.jpg /sdcard/Download/menu.jpg'); adb('push t/tmp-check/files/bill.pdf /sdcard/Download/bill.pdf');
  await files('menu.jpg', '10-photo'); log(await click('Translate')); await wait(6); await sent('photo');
  await files('bill.pdf', '11-pdf'); log(await click('What must I do')); await wait(6); await sent('pdf'); shot('11-pdf-answer');
  await ev(`window.fetch = window.__real`);
  log(await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronbrain|gemmaget').then(() => 'started', String)`));
  let st = ''; for (let i = 0; i < 40; i++) { await wait(5); st = await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronbrain|gemmastatus').then((g) => g.state)`); if (st === 'ready' || st === 'failed') break; }
  log('gemma ' + st);
  share(`${ME} -t text/plain --es android.intent.extra.SUBJECT 'OpenUltron' --es android.intent.extra.TEXT '${LINK}'`); await wait(4);
  log(await click('Sum it up'));
  let before = ''; for (let i = 0; i < 30; i++) { await wait(10); const now = await card(); if (now === before && !/Thinking/.test(now)) break; before = now; }
  await look('15-gemma'); await reads('gemma'); writeFileSync(`${out}/gemma-1.txt`, await card()); log(await click('Is it worth')); before = ''; for (let i = 0; i < 30; i++) { await wait(10); const now = await card(); if (now === before && !/Thinking/.test(now)) break; before = now; } await look('16-gemma');
  await files('menu.jpg', '17-photo'); log(await click('Translate')); before = ''; for (let i = 0; i < 24; i++) { await wait(10); const now = await card(); if (now === before && !/Thinking/.test(now)) break; before = now; } await look('18-photo-gemma');
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
logcat();
process.exit(0);
