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
  if (!f) { log(n + ': bar not listed, tapping where it always is'); f = [12, 40, 308, 135]; } const d = Number(adb('shell wm density').match(/(\d+)\s*$/)[1]) / 160; const y = n === 'Done' ? f[3] - 30 * d : (f[1] + f[3]) / 2;
  log(`${n} at bar ${f}`); adb(`shell input tap ${Math.round(f[2] - 36 * d)} ${Math.round(y)}`); };
const at = async (t) => { adb('shell uiautomator dump /sdcard/u.xml'); const x = adb('shell cat /sdcard/u.xml'); const m = [...x.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => [t, t + ' &amp; touch'].some((x) => n.includes(`text="${x}"`))); const b = m?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number); log(`${t} is at ${b}`); return b && [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1]; };
const pilot = async (on) => { adb(`shell settings put secure enabled_accessibility_services ${on ? 'com.ultron.phone/com.ultron.phone.PilotService' : '""'}`); adb(`shell settings put secure accessibility_enabled ${on ? 1 : 0}`); await wait(3); };
const sheet = async (n) => { log(`## ${n}: ` + String(await ev(`document.querySelector('.pt')?.innerText ?? document.querySelector('.ph-say')?.innerText + ' || ' + (document.querySelector('.jv-phone')?.innerText ?? '').slice(0, 300)`)).replace(/\n+/g, ' / ')); shot(n); };
const again = async () => { if (!ws || ws.readyState !== 1) { await attach(); } };
const pack = (name, rows) => deflateRawSync(Buffer.from([['1', name].join('\u001f'), ...rows.map((r) => Array.from({ length: 10 }, (_, i) => r[i] ?? '').join('\u001f'))].join('\u001e'))).toString('base64url');
const link = async (data) => { adb(`shell "am start -a android.intent.action.VIEW -d 'ultron://task/${data}'"`); await wait(5); await again(); };
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell "echo \'chrome --disable-fre --no-default-browser-check --no-first-run\' > /data/local/tmp/chrome-command-line"'); adb('shell am set-debug-app --persistent com.android.chrome'); await wait(60);
  // where the buttons are, before Pilot is on
  adb('shell am start -f 0x10008000 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n com.example.lamp/.Main'); await wait(6); 
  const [W, H] = adb('shell wm size').match(/(\d+)x(\d+)/).slice(1).map(Number); const path = []; // what a finger does, to do it again while Pilot watches
  const flick = async () => { adb(`shell input swipe ${W / 2} ${Math.round(H * 0.7)} ${W / 2} ${Math.round(H * 0.45)} 1200`); await wait(3); };
  const go = async (t) => { for (let i = 0; i < 9; i++) { const p = await at(t); if (p && p[1] > H * 0.2 && p[1] < H * 0.85) { path.push(p); adb(`shell input tap ${p.join(' ')}`); await wait(5); return; } path.push('flick'); await flick(); } throw new Error('no ' + t); };
  await go('Text'); await go('Big words'); shot('0-settings'); bold(); log('path ' + JSON.stringify(path)); fresh(); await wait(3);
  adb('shell input keyevent 3'); bold();
  await pilot(true); adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); await wait(2);
  // teach it
  log(await click('Later')); teaching = true; await say('1-teach', 'Let me teach you to make the words bigger', 5); bars(); adb('shell am start -f 0x10008000 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n com.example.lamp/.Main'); for (let i = 0; i < 40; i++) { await wait(3); if (/Go ahead\./.test(adb('logcat -d -s UltronPilot:D'))) break; } await wait(3); shot('2-ready'); bars();
  for (const p of path) { if (p === 'flick') await flick(); else { adb(`shell input tap ${p.join(' ')}`); await wait(6); } } shot('3-steps'); bars(); await bar('Done'); await wait(6); teaching = false; await again(); bold();
  log(String(await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronpilot|lessons').then(JSON.stringify)`)));
  // send it
  log(await click('Switch Pilot')); await wait(2); await ev(`document.querySelector('.ph-lessons summary')?.click()`); await wait(1); await ev(`document.querySelector('.ph-pilot')?.scrollTo(0, 9999)`); await wait(2); shot('4-list'); log(await click('Send')); await wait(2); await sheet('5-send'); log(await click('Choose')); await wait(5); shot('6-share'); adb('shell uiautomator dump /sdcard/u.xml'); const sheetText = adb('shell cat /sdcard/u.xml').match(/task\.html#([\w-]+)/)?.[1]; log('on the share sheet: ' + sheetText);
  adb('shell input swipe 160 560 160 140 500'); await wait(3); shot('6-share2'); await tap('Chat with Mom'); await wait(4); shot('7-chat');
  const text = Buffer.from(adb('logcat -d -s CHATGOT:I').match(/shared (\S+)/g)?.at(-1)?.slice(7) ?? '', 'base64').toString(); log('message: ' + text); const data = text.split('#')[1]?.trim() || sheetText; if (!data) throw new Error('nothing to send');
  // the other phone: nothing taught, words not bold, Ultron closed
  await pilot(true); await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronpilot|unlearn', { name: 'make the words bigger' })`); fresh(); adb('shell input keyevent 3'); adb('shell am force-stop com.ultron.phone'); await wait(3); bold();
  const page = async (code, tap) => { // Chrome's own page, touched like a finger does
    adb('forward tcp:9333 localabstract:chrome_devtools_remote'); const t = (await (await fetch('http://127.0.0.1:9333/json')).json()).find((x) => x.url.includes('task.html')); if (!t) throw new Error('page not open');
    const w = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (w.onopen = r)); let n = 0; const ask = (method, params) => new Promise((r) => { const i = ++n; const f = (m) => { const j = JSON.parse(m.data); if (j.id === i) { w.removeEventListener('message', f); r(j.result); } }; w.addEventListener('message', f); w.send(JSON.stringify({ id: i, method, params })); });
    const v = (await ask('Runtime.evaluate', { expression: code, returnByValue: true })).result?.value; await wait(2); if (tap) shot('8-page-end');
    if (tap) { const [x, y] = (await ask('Runtime.evaluate', { expression: tap, returnByValue: true })).result.value; for (const type of ['touchStart', 'touchEnd']) void ask('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchStart' ? [{ x, y }] : [] }); await wait(1); }
    w.close(); return v; };
  for (let i = 0; i < 6; i++) { adb(`shell "am start -a android.intent.action.VIEW -d 'http://10.0.2.2:8000/task.html#${data}' com.android.chrome"`); await wait(20); if (i === 0) await tap('No thanks'); try { log('page says: ' + String(await page('document.body.innerText')).replace(/\n+/g, ' / ')); break; } catch (e) { log('chrome: ' + e.message); } }
  shot('8-page'); await page(`document.getElementById('go').scrollIntoView({ block: 'center' })`, `(() => { const r = document.getElementById('go').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); await wait(3); shot('8-after');
  await wait(25); ws = null; await attach(); log(await click('Later')); await sheet('9-got'); log(await click('Keep it')); await wait(2); await sheet('10-kept');
  await pilot(true); await wait(3); teaching = true; await say('11-do', 'make the words bigger', 14); bars(8); shot('12-asks'); await bar('Yes'); await wait(6); shot('13-done'); bars(4); bold(); await wait(6); await again(); await sheet('14-back');
  // again: already bold. And no to the question
  await say('15-again', 'make the words bigger', 16); bars(3); fresh(); await wait(4); await again(); await say('16-no', 'make the words bigger', 45); bars(3); bold();
  teaching = false;
  // links a scammer would send, with Ultron open
  const S = 'com.android.settings';
  await link(pack('Fix your phone', [['open', S], ['click', S, 'Accessibility']])); await sheet('17-scam'); log(await click('OK'));
  await link(pack('Refund', [['open', 'com.anydesk.anydeskandroid', '', '', '', '', '', '', '', 'Helper']])); await sheet('18-remote'); log(await click('OK'));
  await link(data.slice(0, 40)); await sheet('19-damaged'); log(await click('OK'));
  // its words hide what it is: caught at the button itself
  await link(pack('Nice colours', [['open', S], ['click', S, '', '']])); await sheet('20-nameless'); log(await click('OK'));
  await link(pack('My words', [['open', 'com.example.none', '', '', '', '', '', '', '', 'Old Radio'], ['type', 'com.example.none', 'Station', '', '', '', '', '', '1']])); await sheet('21-own'); log(await click('No thanks'));
  log(String(await ev(`window.__TAURI_INTERNALS__.invoke('plugin:ultronpilot|lessons').then(JSON.stringify)`)));
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
bars(60); logcat(); web.kill(); process.exit(0);
