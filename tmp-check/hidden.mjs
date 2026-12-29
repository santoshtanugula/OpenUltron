import { execSync } from 'node:child_process';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const adb = (c) => execSync(`adb ${c}`, { encoding: 'utf8', timeout: 60000 });
const logcat = () => { try { writeFileSync(`${out}/logcat.txt`, execSync(`adb logcat -d -v time`, { maxBuffer: 2e8, timeout: 60000 }).toString().split('\n').filter((l) => /ultron|AndroidRuntime|DEBUG|libc |lowmemory|lmkd|ActivityManager|ActivityTaskManager|chromium/i.test(l)).join('\n')); } catch (e) { log('logcat ' + e.message); } };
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

const say = async (n, t, s = 8) => {
  await ev(`(() => { const i = document.getElementById('ph-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(t)}); i.dispatchEvent(new Event('input', { bubbles: true })); return new Promise((r) => setTimeout(() => { i.form.requestSubmit(); r('ok'); }, 200)); })()`);
  await wait(s); log(`## ${n} "${t}" => ` + String(await ev(`document.querySelector('.ph-say')?.innerText + ' || chips ' + (document.querySelector('.ph-confirm')?.innerText ?? '-')`)).replace(/\n+/g, ' / ')); shot(n);
};
const msg = async (id, who, text) => { adb(`shell "am start -n com.example.chat/.Main --ei id ${id} --es who '${who}' --es text '${text}'"`); await wait(3); };
const back = async () => { adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); if (ws && ws.readyState !== 1) { await wait(20); await attach(); log(await click('Later')); await wait(2); } };
const got = () => log('chat app got: ' + adb('logcat -d -s CHATGOT:I').split('\n').filter((l) => l.includes('to ')).join(' | '));
const raw = async (n) => log(`raw ${n} ` + await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronnotice|list').then(JSON.stringify)`));
try {
  adb('logcat -G 16M'); adb('logcat -c'); await wait(120);
  adb('install -r t/tmp-check/chat/o/chat.apk'); adb('shell pm grant com.example.chat android.permission.POST_NOTIFICATIONS');
  adb('shell cmd notification allow_listener com.ultron.phone/com.ultron.phone.NoticeService');
  await msg(1, 'Ravi Kumar', 'Are you coming? I am at the gate'); await msg(3, 'Meera', 'Your login code is 482913');
  log('sms ' + adb('emu sms send 5551234 "Your verification code is 482913. Do not share it."').trim()); await wait(8);
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); await wait(2);
  await raw('all'); await say('1-all', 'Read my notifications', 10);
  await say('2-messages', 'Read my messages'); await say('3-meera', 'Any messages from Meera?'); await say('4-ravi', 'Any messages from Ravi?');
  await say('5-reply', 'Reply to Meera: hello'); await say('6-reply', "Reply to Ravi that I'm on my way"); log(await click('Send it')); await wait(4); got();
  log('sensitive: ' + adb('shell dumpsys notification --noredact').split('\n').filter((l) => /sensitive|mTrustedListenerUids/i.test(l)).slice(0, 12).join(' | '));
  // The phone in Hindi: the placeholder is another text there.
  adb('root'); await wait(5); adb('shell setprop persist.sys.locale hi-IN'); adb('shell stop'); await wait(4); adb('shell start'); await wait(20);
  for (let i = 0; i < 40; i++) { try { if (adb('shell getprop init.svc.bootanim').includes('stopped')) break; } catch {} await wait(5); }
  await wait(60); log('locale ' + adb('shell getprop persist.sys.locale').trim());
  await msg(3, 'Meera', 'Your login code is 482913'); await msg(4, 'Asha', 'Lunch tomorrow?');
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(30); await attach(); log(await click('Later')); await wait(2);
  await raw('hindi'); await say('7-hindi', 'Read my notifications', 10); await say('8-hindi-meera', 'Any messages from Meera?');
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
logcat(); process.exit(0);
