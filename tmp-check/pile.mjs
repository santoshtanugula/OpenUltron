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
const MODEL = process.env.MODEL;
const ASK = `window.__q = []; window.__real ??= window.fetch; window.fetch = (u, o) => { if (!String(u.url ?? u).includes('openrouter.ai')) return window.__real(u, o); return new Promise((r) => window.__q.push({ b: o.body, r: (t) => r(new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\\n\\ndata: [DONE]\\n')) })); }; 'ok'`;
let busy = false;
const serve = setInterval(async () => { if (busy || !ws) return; busy = true; try { const b = await ev(`(() => { const q = window.__q?.shift(); window.__now = q; return q ? q.b : ''; })()`); if (b && b[0] === '{' && b.includes('messages')) { const t0 = Date.now(); const m = JSON.parse(b).messages; const j = await (await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: MODEL, messages: m, stream: false, think: false, options: { temperature: 0.2 } }) })).json(); const t = j.message?.content ?? JSON.stringify(j); log(`AI ${((Date.now() - t0) / 1000).toFixed(1)}s: ${m.at(-1).content} -> ${t}`); await ev(`window.__now.r(${JSON.stringify(t)})`); } } catch (e) { log('ask ' + e.message); } busy = false; }, 400);
const at = (sel) => ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return b ? [b.x + b.width / 2, b.y + b.height / 2].map((v) => Math.round(v * devicePixelRatio)).join(' ') : ''; })()`);
const swipe = async (way, slow = 350) => { const [x, y] = String(await at('.pp-who')).split(' ').map(Number); const [, w] = (adb('shell wm size').match(/(\d+)x/) ?? []).map(Number); adb(`shell input swipe ${x} ${y} ${way === 'right' ? w - 20 : 20} ${y + 10} ${slow}`); await wait(1.2); };
const cards = async (n) => { log(`## ${n}: ` + String(await ev(`(document.querySelector('.pp')?.innerText ?? 'no pile: ' + document.querySelector('.ph-say')?.innerText) + ' || text ' + (document.querySelector('.pp textarea')?.value ?? '-')`)).replace(/\n+/g, ' / ')); shot(n); };
const written = async () => { for (let i = 0; i < 60; i++) { if (!String(await ev(`document.querySelector('.pp')?.innerText ?? ''`)).includes('Writing a reply')) return; await wait(3); } };
const pick = (i) => ev(`(() => { const b = document.querySelectorAll('.pp-pick button')[${i}]; b?.click(); return b?.innerText ?? 'no choice'; })()`);
const tell = (t) => ev(`(() => { const i = document.querySelector('.pp-words input'); if (!i) return 'no question'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(t)}); i.dispatchEvent(new Event('input', { bubbles: true })); return new Promise((r) => setTimeout(() => { i.form.requestSubmit(); r('told'); }, 300)); })()`);
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell pm grant com.example.chat android.permission.POST_NOTIFICATIONS'); await wait(60);
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); await ev(`localStorage.setItem('ultron.phone', JSON.stringify({ ...JSON.parse(localStorage.getItem('ultron.phone') ?? '{}'), openrouter: 'sk-or-made-up' })); location.reload()`); await wait(12); log(String(await ev(ASK))); log(await click('Later')); await wait(2);
  await say('1-not-allowed', 'Handle my messages', 5); adb('shell cmd notification allow_listener com.ultron.phone/com.ultron.phone.NoticeService'); await wait(3); await back(); await say('2-none', 'Handle my messages', 5);
  await msg(1, 'Asha', 'We got the house!!'); await msg(2, 'Ravi Kumar', 'Are we still on for Sunday? Bring the kids!'); await msg(3, 'Meera', 'What time will you reach the station?'); await msg(4, 'Dev', 'Ok thanks'); await msg(5, 'Shop login', 'Your code is 482913'); await msg(6, 'Priya', 'Bhai kal movie ka plan hai kya, raat ka show?');
  await back(); await say('3-start', 'Handle my messages', 4); await cards('3-start'); log(await click('Write my replies')); await wait(2); await cards('4-writing'); await written(); await wait(1); await cards('5-first');
  for (let i = 0; i < 6; i++) { // whatever the AI made of it, answer as a person would
    await written(); const t = String(await ev(`document.querySelector('.pp')?.innerText ?? ''`)); if (!/ of \d/.test(t)) break;
    await swipe('right'); if (await ev(`!!document.querySelector('.pp-hint') || !!document.querySelector('.pp-words')`)) log('a swipe without an answer sent nothing: ' + got());
    log('pick: ' + await pick(0)); log('told: ' + await tell('around 6 in the evening')); await wait(1); for (let k = 0; k < 30 && await ev(`document.querySelector('.pp-words input')?.placeholder === 'Writing it'`); k++) await wait(2); await cards(`6-card-${i}`);
    if (i === 0) { await swipe('right'); await cards('7-undo'); log('undo: ' + await click('Undo')); await wait(5); got(); }
    if (i === 2) { await swipe('left'); } else { adb(`shell input swipe ${await at('.pp-who')} ${await at('.pp-who')} 10`); await swipe('right', 900); } await wait(1); }
  await cards('8-end'); await wait(6); await cards('9-after'); got(); log(await click('Done')); await wait(2); shot('10-home');
  // answered elsewhere while the card was open; and leaving the app right after a yes
  await msg(7, 'Asha', 'Good night!'); await back(); await say('11-again', 'answer my messages', 4); await written(); await wait(1); log('pick: ' + await pick(0)); await tell('good night'); await wait(12); await swipe('right'); adb('shell input keyevent 3'); await wait(3); got(); await back(); await cards('12-left');
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
clearInterval(serve); logcat(); process.exit(0);
