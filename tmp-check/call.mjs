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

const say = async (n, t, s = 5) => {
  await ev(`(() => { const i = document.getElementById('ph-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(t)}); i.dispatchEvent(new Event('input', { bubbles: true })); return new Promise((r) => setTimeout(() => { i.form.requestSubmit(); r('ok'); }, 200)); })()`);
  await wait(s); log(`## ${n} "${t}" => ` + String(await ev(`document.querySelector('.ph-say')?.innerText + ' || chips ' + (document.querySelector('.ph-confirm')?.innerText ?? '-')`)).replace(/\n+/g, ' / ')); shot(n);
};
const msg = async (id, who, text) => { adb(`shell "am start -n com.example.chat/.Main --ei id ${id} --es who '${who}' --es text '${text}'"`); await wait(3); };
const back = async () => { adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(3); };
const got = () => log('chat app got: ' + adb('logcat -d -s CHATGOT:I').split('\n').filter((l) => l.includes('to ')).join(' | '));
try {
  adb('logcat -G 16M'); adb('logcat -c'); adb('shell wm density 280'); await wait(60);
  let raw = 0;
  const contact = (who, nums) => { adb('shell content insert --uri content://com.android.contacts/raw_contacts --bind account_type:n: --bind account_name:n:'); raw++;
    adb(`shell "content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:${raw} --bind mimetype:s:vnd.android.cursor.item/name --bind data1:s:'${who}'"`);
    for (const [n, t] of nums) adb(`shell "content insert --uri content://com.android.contacts/data --bind raw_contact_id:i:${raw} --bind mimetype:s:vnd.android.cursor.item/phone_v2 --bind data1:s:'${n}' --bind data2:i:${t}"`); };
  contact('Ravi Kumar', [['555-0101', 1], ['+1 650 555 0102', 2], ['(650) 555-0102', 2]]); contact('Ravi Shah', [['5550103', 2]]); contact('Mom', [['5550104', 2]]);
  log(adb('shell content query --uri content://com.android.contacts/data/phones --projection display_name:data1:data2').trim().replace(/\n/g, ' | '));
  const calls = () => log('calls: ' + (adb('shell dumpsys telecom').match(/CallsManager[\s\S]{0,40}mCalls:[\s\S]{0,300}/)?.[0] ?? '').replace(/\s+/g, ' '));
  const front = () => log('front: ' + (adb('shell dumpsys activity activities').match(/topResumedActivity=.*/)?.[0] ?? ''));
  const home = async () => { adb('shell am start -n com.ultron.phone/.MainActivity'); await wait(4); if (ws && ws.readyState !== 1) { await wait(20); await attach(); log(await click('Later')); await wait(2); } };
  await home(); await wait(22); await attach(); log(await click('Later')); await wait(2);
  await say('1-first', 'Call Mom', 5); await press('Don’t allow'); await wait(3); await say('1-again', 'Call Mom', 5); await press('Allow'); await wait(4); log(String(await ev(`document.querySelector('.ph-say')?.innerText`))); shot('2-mom');
  log(await click('Don')); await wait(3); calls();
  await say('3-which', 'call Ravi'); await say('4-kumar', 'Call Ravi Kumar'); await say('5-home', 'call Ravi Kumar at home'); await say('6-none', 'call Meera');
  await say('7-mom', 'Call Mom'); log(await click('Call')); await wait(4); await wait(4); shot('8-allow'); await press('Don’t allow'); await wait(5); shot('9-dialer'); front(); calls();
  await home(); await say('10-mom', 'Call Mom'); await say('11-yes', 'yes', 4); await press('Allow'); await wait(12); shot('12-calling'); front(); calls();
  adb('shell input keyevent 6'); await wait(3); await home(); await say('13-text', "Text Mom that I'm late, are you home?"); await wait(8); shot('14-text'); front();
} catch (e) { log('STOPPED ' + e.stack); try { shot('99-stopped'); } catch {} }
try { log('slow: ' + adb('logcat -d -b events').split('\n').filter((l) => /am_anr/.test(l)).join('\n')); } catch {}
logcat();
process.exit(0);
