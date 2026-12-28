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

const hear = (t) => adb(`shell am broadcast -n 'com.example.chat/.Ears\\$Hear' --es b ${Buffer.from(t).toString('base64')}`);
const front = () => log('front: ' + (adb('shell dumpsys activity activities').match(/topResumedActivity=.*/)?.[0] ?? ''));
const alarms = () => log('alarms: ' + [...adb('shell dumpsys alarm').matchAll(/Alarm\{[^\n]*com\.ultron\.phone[^\n]*\n[^\n]*\n[^\n]*/g)].slice(0, 4).map((m) => m[0].replace(/\s+/g, ' ')).join(' ## '));
const notes = () => log('notes: ' + [...adb('shell dumpsys notification --noredact').matchAll(/NotificationRecord\([^\n]*com\.ultron\.phone[\s\S]{0,2500}?android\.title=[^\n]*\n[\s\S]{0,400}?android\.text=[^\n]*/g)].map((m) => (m[0].match(/id=(\d+)/)?.[1]) + ' ' + m[0].match(/android\.title=[^\n]*/)[0] + ' ' + m[0].match(/android\.text=[^\n]*/)[0] + (m[0].match(/flags=[^\n]*/)?.[0] ?? '').slice(0, 80)).join(' | '));
const sound = () => log('sound: ' + (adb('shell dumpsys audio').match(/players:[\s\S]{0,1200}/)?.[0] ?? '').split('\n').filter((l) => /state:started/.test(l)).join(' | ').slice(0, 400));
const chan = () => log('channel: ' + (adb('shell dumpsys notification --noredact').match(/NotificationChannel\{mId='ring'[^\n]*/)?.[0] ?? '').slice(0, 700));
const head = async () => log('says: ' + String(await ev(`document.querySelector('.ph-say')?.innerText + ' || ' + (document.querySelector('.ph-call')?.innerText ?? 'no call')`)).replace(/\n+/g, ' / '));
const again = async () => { if (ws && ws.readyState !== 1) await attach(); };
const until = async (t, s) => { for (let i = 0; i < s; i++) { if (adb('shell dumpsys activity activities').includes('RingActivity')) break; await wait(1); } };
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell pm grant com.ultron.phone android.permission.RECORD_AUDIO'); await wait(60);
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(25); await attach(); log(await click('Later')); await wait(2);
  await say('1-first', 'Ring me in 40 seconds to call the bank', 4); await press('Allow'); await wait(3); await head(); shot('2-set'); alarms(); await say('2-cancel', 'cancel all my calls', 4); alarms();
  await say('3-set', 'ring me at 7 am every weekday', 3); await say('4-set', 'ring me at 9 pm to call mom', 3); await say('5-list', 'what are my calls', 3); await say('6-cancel', 'cancel all my calls', 3); alarms();
  const state = () => adb('shell dumpsys power').match(/mWakefulness=(\w+)/)?.[1];
  const off = async () => { for (let i = 0; i < 4 && state() !== 'Asleep' && state() !== 'Dozing'; i++) { adb('shell input keyevent 223'); await wait(3); } log('screen ' + state()); };
  const on = async () => { adb('shell input keyevent 224'); await wait(1); adb('shell wm dismiss-keyguard'); await wait(2); };
  const ringing = async (s) => { for (let i = 0; i < s; i++) { if (/id=71/.test(adb('shell dumpsys notification --noredact').split('mArchive')[0])) { await wait(6); log('rings'); return; } await wait(1); } log('NO RING'); };
  const starts = () => log('starts: ' + adb('logcat -d -s ActivityTaskManager:*').split('\n').filter((l) => /RingActivity/.test(l) && /START|blocked|Displayed/.test(l)).slice(-4).map((l) => l.replace(/\[callingPackage.*/, '').slice(0, 230)).join(' ## '));
  const strip = { Answer: [194, 137], Decline: [83, 137] };
  // while another app is open: the strip
  await say('7-in-use', 'Call me in 25 seconds', 3); adb('shell am start -a android.settings.SETTINGS'); await ringing(70); shot('8-strip'); front(); adb('shell input tap ' + strip.Decline.join(' ')); await wait(4); shot('9-declined'); notes(); sound();
  adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(5); await again();
  await say('10-in-use', 'Call me in 25 seconds to check the oven', 3); adb('shell am start -a android.settings.SETTINGS'); await ringing(70); shot('11-strip'); adb('shell input tap ' + strip.Answer.join(' ')); await wait(12); await again(); await head(); front(); shot('12-talking'); log(await click('Hang up')); await wait(2); await head();
  // Ultron closed long ago, screen off, no PIN
  await say('20-closed', 'ring me in 60 seconds to take the pills', 3); adb('shell input keyevent 3'); await wait(3); adb('shell am kill com.ultron.phone'); await wait(2); try { log('running: ' + adb('shell pidof com.ultron.phone')); } catch { log('app is closed'); }
  await off(); await ringing(120); log('screen ' + state()); starts(); chan(); shot('21-closed-ring'); front(); sound(); await tap('Answer'); await wait(20); front(); ws = null; await attach(); await head(); shot('22-closed-talking'); log(await click('Hang up')); await wait(2); await head();
  // locked with a PIN, Ultron closed
  await say('30-lock', 'ring me in 60 seconds to call the bank', 3); adb('shell input keyevent 3'); await wait(3); adb('shell am kill com.ultron.phone'); adb('shell locksettings set-pin 1234'); await off(); await ringing(120); log('screen ' + state()); starts(); shot('31-locked'); front(); sound();
  await tap('Answer'); await wait(8); shot('32-pin'); front(); adb('shell input text 1234'); await wait(2); shot('33-typed'); adb('shell input keyevent 66'); await wait(20); front(); ws = null; await attach(); await head(); sound(); shot('34-talking'); await wait(60); await head(); await wait(80); log('after two quiet minutes'); await head(); shot('35-later');
  // locked again: decline, without the PIN
  await say('40-lock', 'ring me in 40 seconds', 3); await off(); await ringing(90); shot('41-locked'); await tap('Decline'); await wait(4); front(); notes(); sound(); shot('42-declined'); adb('shell locksettings clear --old 1234');
} catch (e) { log('STOPPED ' + e.stack); try { adb('shell locksettings clear --old 1234'); } catch {} try { shot('99-stopped'); } catch {} }
logcat(); process.exit(0);
