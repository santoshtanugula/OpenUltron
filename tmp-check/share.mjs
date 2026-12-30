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

const answer = async (n, q) => { log(await click(q)); await wait(5); let b = ''; const t = Date.now(); for (let i = 0; i < 30; i++) { await wait(8); const now = await card(); if (now === b && !/Thinking/.test(now)) break; b = now; } log(`${Math.round((Date.now() - t) / 1000)} s`); await look(n); };
try {
  adb('logcat -G 16M'); adb('logcat -c');
  adb('push t/tmp-check/files/menu.jpg /sdcard/Download/menu.jpg');
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach();
  log(await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronbrain|gemmaget').then(() => 'started', String)`));
  let st = ''; for (let i = 0; i < 100; i++) { await wait(5); st = await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronbrain|gemmastatus').then((g) => g.state)`); if (st === 'ready' || st === 'failed') break; }
  log('gemma ' + st);
  share(`${ME} -t text/plain --es android.intent.extra.SUBJECT 'OpenUltron' --es android.intent.extra.TEXT '${LINK}'`); await wait(6);
  await answer('1-link', 'Sum it up');   share(`${ME} -t text/plain --es android.intent.extra.TEXT 'https://www.bbc.com/hindi'`); await wait(6); await reads('hindi'); await answer('3-hindi', 'Sum it up');
  await files('menu.jpg', '4-photo'); for (let i = 0; i < 8 && !/Read the text/.test(await card()); i++) await wait(5); await answer('5-photo', 'Translate'); await answer('6-read', 'Read the text');
  share(`${ME} -t text/plain --es android.intent.extra.TEXT 'Hi! Are you free for dinner on Friday at 8? Ravi'`); await wait(6); await answer('7-reply', 'Write a reply'); await answer('8-explain', 'Explain it'); await answer('9-sum', 'Sum it up');
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
logcat();
process.exit(0);
