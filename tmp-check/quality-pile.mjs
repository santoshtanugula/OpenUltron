import { readFileSync, appendFileSync } from 'node:fs';
const f = process.argv[2] + '/quality.txt'; let ok = 0, n = 0;
for (const s of JSON.parse(readFileSync(new URL('./samples-pile.json', import.meta.url)))) { let t = ''; const t0 = Date.now(); try { t = (await (await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', body: JSON.stringify({ model: process.env.MODEL, messages: s.messages, stream: false, think: false, options: { temperature: 0.4 } }) })).json()).message?.content ?? ''; } catch (e) { t = String(e); }
  let kind = '?'; try { kind = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)).kind; } catch {} n++; const good = s.want.split('|').includes(kind); ok += good; appendFileSync(f, `${good ? 'ok ' : 'NO '} want ${s.want} got ${kind} ${((Date.now() - t0) / 1000).toFixed(1)}s | ${s.who}: ${s.text} -> ${t.replace(/\s+/g, ' ')}\n`); }
appendFileSync(f, `${ok} of ${n}\n`);
