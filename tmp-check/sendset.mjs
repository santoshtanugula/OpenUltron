import { execSync } from 'node:child_process';
import { writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const adb = (c) => execSync(`adb ${c}`, { encoding: 'utf8', timeout: 60000 });
const logcat = () => { try { writeFileSync(`${out}/logcat.txt`, execSync(`adb logcat -d -v time`, { maxBuffer: 2e8, timeout: 60000 }).toString().split('\n').filter((l) => /CHATGOT|SpeechReco|RecognitionS|ultron|AndroidRuntime|DEBUG|libc |lowmemory|lmkd|ActivityManager|ActivityTaskManager|chromium/i.test(l)).join('\n')); } catch (e) { log('logcat ' + e.message); } };
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const log = (x) => { console.log(x); appendFileSync(`${out}/log.txt`, x + '\n'); };
let teaching = false;
const calm = () => { if (teaching) return; try { if (!/Application Not Responding/.test(adb('shell dumpsys window windows'))) return; adb('shell uiautomator dump /sdcard/u.xml'); const x = adb('shell cat /sdcard/u.xml'); const b = x.match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); log('not responding: ' + x.match(/text="([^"]*isn[^"]*)"/)?.[1]); if (b) { adb(`shell input tap ${(b[0] + b[2]) >> 1} ${(b[1] + b[3]) >> 1}`); execSync('sleep 2'); } } catch {} };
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

import { deflateRawSync } from 'node:zlib'; import { spawn } from 'node:child_process';
const web = spawn('python3', ['-m', 'http.server', '8000', '-d', `t/tmp-check/files`], { stdio: 'ignore' });
const bold = () => log('big words: ' + (adb('logcat -d -s LAMP:I').match(/big (true|false)/g)?.at(-1) ?? 'never touched') + ' x' + (adb('logcat -d -s LAMP:I').match(/big (true|false)/g)?.length ?? 0));
const fresh = () => adb('shell pm clear com.example.lamp');
const bars = (n = 6) => log('bar: ' + adb('logcat -d -s UltronPilot:D').split('\n').filter((l) => l.includes('BAR')).slice(-n).map((l) => l.split('BAR ')[1]).join(' > '));
const bar = async (n, side = 'right') => { // the bar's last button; uiautomator would switch Pilot off
  const w = adb('shell dumpsys window windows').split('Window #').find((x) => /ty=ACCESSIBILITY_OVERLAY/.test(x) && /com\.ultron\.phone/.test(x)); let f = w?.match(/ frame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/)?.slice(1).map(Number);
  if (!f) { log(n + ': bar not listed, tapping where it always is'); log(adb('shell dumpsys window windows').split('Window #').filter((x) => /ultron/.test(x)).map((x) => x.slice(0, 900)).join(' @@ ')); f = [12, 40, 308, 155]; } const d = Number(adb('shell wm density').match(/(\d+)\s*$/)[1]) / 160; const y = f[3] - 30 * d;
  log(`${n} at bar ${f}`); adb(`shell input tap ${Math.round(f[2] - 36 * d)} ${Math.round(y)}`); };
const at = async (t) => { adb('shell uiautomator dump /sdcard/u.xml'); const x = adb('shell cat /sdcard/u.xml'); const m = [...x.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => [t, t + ' &amp; touch'].some((x) => n.includes(`text="${x}"`))); const b = m?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); log(`${t} is at ${b}`); return b && [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1]; };
const pilot = async (on) => { adb(`shell settings put secure enabled_accessibility_services ${on ? 'com.ultron.phone/com.ultron.phone.PilotService' : '""'}`); adb(`shell settings put secure accessibility_enabled ${on ? 1 : 0}`); await wait(3); };
const sheet = async (n) => { log(`## ${n}: ` + String(await ev(`document.querySelector('.pt')?.innerText ?? document.querySelector('.ph-say')?.innerText + ' || ' + (document.querySelector('.jv-phone')?.innerText ?? '').slice(0, 300)`)).replace(/\n+/g, ' / ')); shot(n); };
const again = async () => { if (!ws || ws.readyState !== 1) { await attach(); } };
const pack = (name, rows) => deflateRawSync(Buffer.from([['1', name].join('\u001f'), ...rows.map((r) => Array.from({ length: 10 }, (_, i) => r[i] ?? '').join('\u001f'))].join('\u001e'))).toString('base64url');
const link = async (data) => { adb(`shell "am start -a android.intent.action.VIEW -d 'ultron://task/${data}'"`); await wait(5); await again(); };
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell "echo \'chrome --disable-fre --no-default-browser-check --no-first-run\' > /data/local/tmp/chrome-command-line"'); adb('shell am set-debug-app --persistent com.android.chrome'); await wait(60);
  const S = 'com.android.settings'; const air = () => log('airplane mode is ' + adb('shell settings get global airplane_mode_on').trim());
  adb('shell am start -n com.android.settings/.Settings'); await wait(25); await tap('Network &amp; internet'); await wait(12); shot('s0'); adb('shell uiautomator dump /sdcard/u.xml'); log('page: ' + [...adb('shell cat /sdcard/u.xml').matchAll(/text="([^"]+)"/g)].map((m) => m[1]).join(' / ')); adb('shell input keyevent 3'); air();
  await pilot(true); adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); await wait(2); teaching = true;
  await link(pack('quiet plane', [['open', S], ['click', S, 'Network & internet', '', '', '', 'Network & internet'], ['click', S, 'Airplane mode', '', '', '1', 'Airplane mode']])); await sheet('s1-got'); log(await click('Keep it')); await wait(2);
  const ask = async (n, t) => { await say(n, 'quiet plane', 3); for (let i = 0; i < 30; i++) { await wait(2); if (/BAR (Switch "|I |Done|Okay)/.test(adb('logcat -d -s UltronPilot:D').split('3 of 3').at(-1))) break; } shot(n + '-bar'); bars(3); if (t) { await bar(t); } await wait(6); bars(3); air(); await again(); await sheet(n + '-end'); };
  await ask('s2'); await wait(32); air(); await ask('s3', 'Yes');
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
bars(60); logcat(); web.kill(); process.exit(0);
