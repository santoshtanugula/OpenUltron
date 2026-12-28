import { execSync } from 'node:child_process';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const adb = (c) => execSync(`adb ${c}`, { encoding: 'utf8', timeout: 60000 });
const logcat = () => { try { writeFileSync(`${out}/logcat.txt`, execSync(`adb logcat -d -v time`, { maxBuffer: 2e8, timeout: 60000 }).toString().split('\n').filter((l) => /CHATGOT|SpeechReco|RecognitionS|ultron|AndroidRuntime|DEBUG|libc |lowmemory|lmkd|ActivityManager|ActivityTaskManager|chromium/i.test(l)).join('\n')); } catch (e) { log('logcat ' + e.message); } };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const log = (x) => { console.log(x); appendFileSync(`${out}/log.txt`, x + '\n'); };
const calm = () => { try { if (!/Application Not Responding/.test(adb('shell dumpsys window windows'))) return; adb('shell uiautomator dump /sdcard/u.xml'); const x = adb('shell cat /sdcard/u.xml'); const b = x.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); log('not responding: ' + x.match(/text="([^"]*isn[^"]*)"/)?.[1]); if (b) { adb(`shell input tap ${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`); execSync('sleep 2'); } } catch {} };
const shot = (n) => { calm(); writeFileSync(`${out}/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); };

let ws, id = 0; const open = new Map();
const attach = async () => {
  let pid = ''; for (let i = 0; i < 20 && !pid; i++) { try { pid = adb('shell pidof com.ultron.phone').trim(); } catch { log('not running yet'); if (i % 5 === 4) adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); } }
  await wait(3);
  adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json())[0];
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const j = JSON.parse(m.data); open.get(j.id)?.(j); };
  ws.onclose = () => { log('app went away'); try { log(adb('logcat -d -b crash -t 60') + adb('logcat -d -b events -t 4000').split('\n').filter((l) => /ultron/.test(l) && /am_(kill|proc_died|crash|anr|low)/.test(l)).join('\n')); } catch {} logcat(); for (const f of open.values()) f({ result: 'gone' }); };
  await ev(`window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 700)`); // the test machine has no graphics chip
};
const ev = (expression) => new Promise((r) => { open.set(++id, (j) => r(j.result?.result?.value ?? JSON.stringify(j.result))); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
const click = (t) => ev(`(() => { const b = [...document.querySelectorAll('button')].find((b) => (b.innerText || b.ariaLabel || '').trim().startsWith(${JSON.stringify(t)})); b?.click(); return b ? 'clicked' : 'missing: ${t}'; })()`);
const card = () => ev(`(document.querySelector('.ps')?.innerText ?? 'no card') + ' || ' + (document.querySelector('.ph-say')?.innerText ?? '') + ' || img ' + (document.querySelector('.ps img')?.naturalWidth ?? 0) + 'x' + (document.querySelector('.ps img')?.naturalHeight ?? 0) + (document.querySelector('.pu') ? ' SETUP' : '')`);
const look = async (n) => { log(`## ${n}: ${(await card()).replace(/\n+/g, ' / ')}`); shot(n); };
const share = (args) => log(adb(`shell "am start ${args}"`).trim().replace(/\n/g, ' | '));
const ME = '-n com.ultron.phone/.MainActivity -a android.intent.action.SEND';
const reads = async (n) => log(`page ${n}: ` + await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronshare|page').then((r) => r.page.length + ' ' + (r.page.match(/<title[^>]*>([^<]*)/) ?? [])[1], String)`));
const tap = async (t, long) => { for (let i = 0; ; i++) { try { adb('shell uiautomator dump /sdcard/u.xml'); adb('shell ls /sdcard/u.xml'); break; } catch (e) { if (i > 5) throw e; await wait(3); } } const x = adb('shell cat /sdcard/u.xml'); const m = [...x.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => n.includes(`text="${t}"`) || n.includes(`content-desc="${t}"`)); const b = m?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); if (!b) { log(`no ${t} on screen: ` + [...x.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' / ').slice(0, 400)); return; } const c = `${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`; adb(long ? `shell input swipe ${c} ${c} 900` : `shell input tap ${c}`); log('tapped ' + t); await wait(2); };
const press = async (t) => { for (let i = 0; i < 12; i++) { calm(); try { adb('shell uiautomator dump /sdcard/u.xml'); if (adb('shell cat /sdcard/u.xml').includes(`text="${t}"`)) break; } catch {} await wait(3); } await tap(t); await wait(4); };
const small = () => { adb('shell wm size reset'); adb('shell wm density reset'); };

const say = async (n, t, s = 5) => {
  await ev(`(() => { const i = document.getElementById('ph-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(t)}); i.dispatchEvent(new Event('input', { bubbles: true })); return new Promise((r) => setTimeout(() => { i.form.requestSubmit(); r('ok'); }, 200)); })()`);
  await wait(s); log(`## ${n} "${t}" => ` + String(await ev(`document.querySelector('.ph-say')?.innerText + ' || chips ' + (document.querySelector('.ph-confirm')?.innerText ?? '-')`)).replace(/\n+/g, ' / ')); shot(n);
};
const msg = async (id, who, text) => { adb(`shell "am start -n com.example.chat/.Main --ei id ${id} --es who '${who}' --es text '${text}'"`); await wait(3); };
const back = async () => { adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); };
const got = () => log('chat app got: ' + adb('logcat -d -s CHATGOT:I').split('\n').filter((l) => l.includes('to ')).join(' | '));

import { spawnSync } from 'node:child_process';
const EARS = `(() => { window.__lines ??= []; window.__heard = []; const real = window.ipc; if (window.__earsOn) return 'ears on'; window.__earsOn = 1; const mine = { postMessage: (d) => { let m; try { m = JSON.parse(d); } catch {} if (m?.cmd !== 'plugin:ultronvoice|listen') return real.postMessage(d); window.__heard.push(m.payload?.lang + ' names ' + m.payload?.names); setTimeout(() => window.__TAURI_INTERNALS__.runCallback(m.callback, { text: window.__lines.shift() ?? '' }), 2500); } }; try { window.ipc = mine; } catch {} return window.ipc === mine ? 'ears on' : 'ears not on'; })()`;
const hear = (t) => ev(`(window.__lines ??= []).push(${JSON.stringify(t)})`);
const heardLog = async () => log('phone: ' + await ev(`(window.__heard ?? []).join(' | ')`));
// The AI: Google's Gemma on the test machine, asked by this script for the page.
const MODEL = process.env.MODEL;
const ASK = `window.__q = []; window.__real ??= window.fetch; window.fetch = (u, o) => { if (!String(u.url ?? u).includes('openrouter.ai')) return window.__real(u, o); return new Promise((r) => window.__q.push({ b: o.body, r: (t) => r(new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\\n\\ndata: [DONE]\\n')) })); }; 'ok'`;
let busy = false;
const serve = setInterval(async () => { if (busy || !ws) return; busy = true; try { const b = await ev(`(() => { const q = window.__q?.shift(); window.__now = q; return q ? q.b : ''; })()`); if (b && b[0] === '{' && b.includes('messages')) { const t0 = Date.now(); const m = JSON.parse(b).messages; const j = await (await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: MODEL, messages: m, stream: false, think: false, options: { temperature: 0.2 } }) })).json(); const t = j.message?.content ?? JSON.stringify(j); log(`AI ${((Date.now() - t0) / 1000).toFixed(1)}s: ${m.at(-1).content} -> ${t}`); await ev(`window.__now.r(${JSON.stringify(t)})`); } } catch (e) { log('ask ' + e.message); } busy = false; }, 400);
const halves = async (n) => { log(`## ${n}: ` + String(await ev(`[...document.querySelectorAll('.pi-half')].map((h) => h.className.replace('pi-half ', '') + ': ' + h.querySelector('.pi-text').innerText + ' <' + (h.querySelector('.pi-mic').ariaLabel) + '>').join(' || ') + ' || note ' + (document.querySelector('.pi-note')?.innerText ?? '-')`)).replace(/\n+/g, ' / ')); shot(n); };
const by = (label) => ev(`(() => { const b = [...document.querySelectorAll('.pi button')].find((b) => (b.ariaLabel || b.innerText).startsWith(${JSON.stringify(label)})); b?.click(); return b ? 'clicked ${label}' : 'missing ${label}'; })()`);
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell pm grant com.ultron.phone android.permission.RECORD_AUDIO'); await wait(60);
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); await wait(2);
  log('voices: ' + await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronvoice|voices', { langs: ['en-US','hi-IN','te-IN','ta-IN','kn-IN','ml-IN','mr-IN','bn-IN','gu-IN','pa-IN','ur-PK','es-ES','fr-FR','ja-JP','zh-CN','ar-SA','sk-SK'] }).then((r) => r.langs.join(), String)`));
  await ev(`(() => { const l = JSON.parse(localStorage.getItem('ultron.phone') || '{}'); localStorage.setItem('ultron.phone', JSON.stringify({ ...l, openrouter: 'sk-or-made-up-key-for-a-test-0000000000' })); return 'ok'; })()`);
  adb('shell am force-stop com.ultron.phone'); await wait(2); adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); log(await ev(ASK)); log(await ev(EARS)); await wait(1); shot('0-home');
  await say('1-open', 'Hindi interpreter', 6); await halves('2-ready');
  await hear('Two tickets to Jaipur, please. How much is it?'); await hear('दो टिकट के आठ सौ चालीस रुपये हुए। गाड़ी प्लेटफार्म नंबर तीन से जाएगी।'); await hear('Thank you. Where can I get some tea?');
  log(await by('Speak English')); await wait(1.5); await halves('3-listening'); await wait(3); await halves('4-thinking');
  for (let i = 5; i < 12; i++) { await wait(8); await halves(i + '-talk'); }
  await heardLog(); await wait(10); await halves('12-quiet');
  log(await by('Their language')); await wait(2); shot('13-pick'); log(await by('தமிழ்')); await wait(2); await halves('14-tamil');
  await hear('My son is allergic to peanuts. Is there any in this dish?'); log(await by('Speak English')); await wait(25); await halves('15-tamil'); await wait(10);
  log(await by('Speak English')); await wait(1); adb('shell input keyevent 3'); await wait(4); adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); await halves('16-came-back');
  adb('shell input keyevent 4'); await wait(3); log('after back: ' + await ev(`document.querySelectorAll('.pi').length + ' ' + document.querySelector('.ph-say')?.innerText`)); shot('17-closed');
  await heardLog();
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
clearInterval(serve); logcat(); process.exit(0);
