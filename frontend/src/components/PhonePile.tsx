/** "Handle my messages": one card per chat with a reply on it. Right sends it, left skips it (lib/pile.ts). */
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowUp, Check, Mic, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { listenOnce, stopNative } from '../lib/phone';
import { errorText } from '../lib/brain';
import type { Notice } from '../lib/notices';
import { draft, forgetStyle, learnStyle, NoBrain, sendReply, style, write, type Draft } from '../lib/pile';

const OK = 'ultron.pile.ok'; // you said yes to an AI reading them
const FAR = 90; // px: a swipe
const UNDO = 4000;

type Slot = { n: Notice; draft: Draft | null; text: string; problem: string };
type Out = { n: Notice; text: string };

export function PhonePile({ all, me, lang, reads, onNoBrain, onExit }: { all: Notice[]; me: string; lang: string; reads: string; onNoBrain: () => void; onExit: () => void }) {
  const [ok, setOk] = useState(() => localStorage.getItem(OK) === reads);
  const [slots, setSlots] = useState<Slot[]>(() => all.map((n) => ({ n, draft: null, text: '', problem: '' })));
  const [at, setAt] = useState(0);
  const [quiet, setQuiet] = useState<Notice[]>([]); // nobody waits for an answer
  const [sent, setSent] = useState(0);
  const [failed, setFailed] = useState<Out[]>([]);
  const [out, setOut] = useState<Out | null>(null); // on its way: you can still take it back
  const [drag, setDrag] = useState<{ x: number; from: number } | null>(null);
  const [gone, setGone] = useState<'' | 'left' | 'right'>('');
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState<'' | 'hear' | 'write'>('');
  const stop = useRef(new AbortController());
  const asked = useRef(new Set<string>());
  const noBrain = useRef(onNoBrain);
  noBrain.current = onNoBrain;
  const now = slots[at];

  const put = useCallback((key: string, s: Partial<Slot>) => setSlots((all) => all.map((x) => (x.n.key === key ? { ...x, ...s } : x))), []);

  useEffect(() => {
    const c = (stop.current = new AbortController());
    const seen = asked.current;
    return () => {
      c.abort();
      seen.clear();
      void stopNative();
    };
  }, []);

  // Two cards ahead: free AIs have limits, and you may stop halfway.
  useEffect(() => {
    if (!ok) return;
    const { signal } = stop.current;
    for (const s of slots.slice(at, at + 3)) {
      if (s.draft || asked.current.has(s.n.key)) continue;
      asked.current.add(s.n.key);
      draft(s.n, me, signal).then(
        (d) => {
          if (signal.aborted) return;
          if (d.kind === 'none') {
            setQuiet((q) => [...q, s.n]);
            setSlots((all) => all.filter((x) => x.n.key !== s.n.key));
          } else put(s.n.key, { draft: d, text: d.kind === 'reply' ? d.text : '' });
        },
        (e) => {
          if (signal.aborted) return;
          if (e instanceof NoBrain) return noBrain.current();
          put(s.n.key, { draft: { kind: 'ask', question: 'What should I say?' }, problem: errorText(e) });
        },
      );
    }
  }, [ok, at, slots, me, put]);

  const deliver = useCallback((o: Out) => {
    sendReply(o.n, o.text).then(
      () => (learnStyle(o.text), setSent((s) => s + 1)),
      () => setFailed((f) => [...f, o]),
    );
  }, []);
  // It leaves after a moment, or at once when you go on or leave: a yes is a yes.
  const going = useRef<{ o: Out; timer: number } | null>(null);
  const flush = useCallback(() => {
    const g = going.current;
    going.current = null;
    if (!g) return;
    clearTimeout(g.timer);
    setOut(null);
    deliver(g.o);
  }, [deliver]);
  useEffect(() => {
    const away = () => document.hidden && flush();
    document.addEventListener('visibilitychange', away);
    return () => (document.removeEventListener('visibilitychange', away), flush());
  }, [flush]);

  const next = (way: 'left' | 'right') => {
    setGone(way);
    setDrag(null);
    setTimeout(() => {
      setGone('');
      setWords('');
      setBusy('');
      setAt((i) => i + 1);
    }, 260);
  };
  const ready = !!now?.text.trim() && !gone && !busy;
  const yes = () => {
    if (!ready) return setDrag(null);
    flush();
    const o = { n: now.n, text: now.text.trim() };
    going.current = { o, timer: window.setTimeout(flush, UNDO) };
    setOut(o);
    next('right');
  };
  const no = () => now && !gone && next('left');
  const undo = () => {
    if (!going.current || gone) return;
    clearTimeout(going.current.timer);
    going.current = null;
    setOut(null);
    setAt((i) => i - 1);
  };

  const say = async (note: string) => {
    if (!now || !note.trim()) return;
    const { n } = now;
    setBusy('write');
    try {
      const text = await write(n, note.trim(), stop.current.signal);
      put(n.key, { text, problem: '' });
      setWords('');
    } catch (e) {
      if (stop.current.signal.aborted) return;
      put(n.key, { text: note.trim(), problem: `${errorText(e)} These are your own words.` });
    }
    setBusy('');
  };
  const hear = async () => {
    if (busy === 'hear') return void stopNative();
    setBusy('hear');
    const got = await listenOnce(lang).catch(() => '');
    if (stop.current.signal.aborted) return;
    setBusy('');
    if (got) (setWords(got), void say(got));
  };

  const down = (e: PointerEvent) => {
    if (gone || (e.target as HTMLElement).closest('button,input,textarea')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: 0, from: e.clientX });
  };
  const move = (e: PointerEvent) => drag && setDrag({ ...drag, x: e.clientX - drag.from });
  const up = () => {
    if (!drag) return;
    if (drag.x > FAR && ready) yes();
    else if (drag.x < -FAR) no();
    else setDrag(null);
  };

  const x = gone ? (gone === 'right' ? 520 : -520) : (drag?.x ?? 0);
  const d = now?.draft;
  const header = (
    <header>
      <h2>Your messages</h2>
      <button className="ph-ico" onClick={onExit} aria-label="Close"><X size={24} /></button>
    </header>
  );

  if (!ok)
    return (
      <section className="pp" role="dialog" aria-modal="true" aria-label="Your messages">
        <style>{CSS}</style>
        {header}
        <div className="pp-mid">
          <div className="pp-fan" aria-hidden><i /><i /><i><b>{slots.length}</b></i></div>
          <h3>{slots.length === 1 ? 'One chat waits for you' : `${slots.length} chats wait for you`}</h3>
          <p>I write a reply to each. Right sends it, left skips it. If only you know the answer, I ask.</p>
          <p className="pp-safe"><ShieldCheck size={20} aria-hidden /><span>To write them, <b>{reads}</b> reads these messages. Never your codes or bank apps. Nothing is sent without your swipe.</span></p>
        </div>
        <button className="ph-start" onClick={() => (localStorage.setItem(OK, reads), setOk(true))}>Write my replies</button>
      </section>
    );

  if (!now)
    return (
      <section className="pp" role="dialog" aria-modal="true" aria-label="Your messages">
        <style>{CSS}</style>
        {header}
        <div className="pp-mid">
          <div className="pp-done" aria-hidden><Check size={44} /></div>
          <h3>{failed.length ? 'Almost done' : 'All caught up'}</h3>
          <p>{[`${sent + (out ? 1 : 0)} sent`, slots.length - sent - failed.length - (out ? 1 : 0) > 0 && `${slots.length - sent - failed.length - (out ? 1 : 0)} skipped`].filter(Boolean).join(', ')}</p>
          {failed.map((f) => <p key={f.n.key} className="pp-bad" role="alert">Not sent to {f.n.who}: that message is no longer in your notifications. You wanted to say: “{f.text}”</p>)}
          {quiet.length > 0 && (
            <div className="pp-quiet">
              <span>No answer needed</span>
              {quiet.map((n) => (
                <button key={n.key} onClick={() => (setQuiet((q) => q.filter((o) => o !== n)), setSlots((s) => [...s, { n, draft: { kind: 'ask', question: 'What should I say?' }, text: '', problem: '' }]))}>
                  <b>{n.who}</b> {n.text}
                </button>
              ))}
            </div>
          )}
          {style().length > 0 && <button className="pp-link" onClick={(e) => (forgetStyle(), e.currentTarget.remove())}>Forget how I write</button>}
        </div>
        {out && <p className="pp-toast" role="status">Sending to {out.n.who} <button onClick={undo}><RotateCcw size={16} aria-hidden /> Undo</button></p>}
        <button className="ph-start" onClick={onExit}>Done</button>
      </section>
    );

  return (
    <section className="pp" role="dialog" aria-modal="true" aria-label="Your messages">
      <style>{CSS}</style>
      {header}
      <div className="pp-deck">
        {slots.length - at > 2 && <div className="pp-card back two" aria-hidden />}
        {slots.length - at > 1 && <div className="pp-card back" aria-hidden />}
        <article
          key={now.n.key}
          className={`pp-card ${drag ? 'held' : ''}`}
          style={{ transform: `translateX(${x}px) rotate(${x / 22}deg)`, opacity: gone ? 0 : 1 }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
        >
          <div className="pp-who">
            <span aria-hidden>{[...now.n.who][0]?.toUpperCase() ?? '?'}</span>
            <div><b>{now.n.who}</b><small>{now.n.app}</small></div>
          </div>
          <div className="pp-in">
            {(now.n.said?.length ? now.n.said.slice(-4) : [{ who: now.n.who, text: now.n.text }]).map((m, i) => (
              <p key={i} className={m.who ? '' : 'me'}>{now.n.group && m.who && <small>{m.who}</small>}{m.text}</p>
            ))}
          </div>
          <div className="pp-out">
            {now.problem && <p className="pp-bad" role="alert">{now.problem}</p>}
            {!d ? (
              <p className="pp-wait">Writing a reply</p>
            ) : (
              <>
                {d.kind === 'choose' && (
                  <div className="pp-pick" role="group" aria-label="Your answer">
                    {d.options.map((o) => <button key={o.label} aria-pressed={now.text === o.text} onClick={() => put(now.n.key, { text: o.text })}>{o.label}</button>)}
                    <button aria-pressed={false} onClick={() => put(now.n.key, { draft: { kind: 'ask', question: 'What should I say?' }, text: '' })}>Something else</button>
                  </div>
                )}
                {d.kind === 'ask' && !now.text && <p className="pp-ask">{d.question}</p>}
                {now.text || (d.kind === 'reply') ? (
                  <textarea aria-label={`Your reply to ${now.n.who}`} value={now.text} rows={Math.min(6, Math.max(2, Math.ceil(now.text.length / 26)))} onChange={(e) => put(now.n.key, { text: e.target.value })} />
                ) : d.kind === 'ask' ? (
                  <form className="pp-words" onSubmit={(e) => (e.preventDefault(), void say(words))}>
                    <input aria-label="Your answer in a few words" placeholder={busy === 'hear' ? 'Listening' : busy ? 'Writing it' : 'A few words'} value={words} disabled={busy === 'write'} onChange={(e) => setWords(e.target.value)} />
                    {words.trim() ? <button aria-label="Write it" disabled={!!busy}><ArrowUp size={22} /></button> : <button type="button" className={busy === 'hear' ? 'on' : ''} onClick={() => void hear()} aria-label={busy === 'hear' ? 'Stop listening' : 'Say it'}><Mic size={22} /></button>}
                  </form>
                ) : (
                  <p className="pp-hint">Only you know that. Pick one.</p>
                )}
              </>
            )}
          </div>
          <em className="yes" style={{ opacity: ready ? Math.min(1, Math.max(0, x / FAR)) : 0 }} aria-hidden>SEND</em>
          <em className="no" style={{ opacity: Math.min(1, Math.max(0, -x / FAR)) }} aria-hidden>SKIP</em>
        </article>
      </div>
      <p className="pp-toast" role="status">{out && <>Sending to {out.n.who} <button onClick={undo}><RotateCcw size={16} aria-hidden /> Undo</button></>}</p>
      <footer>
        <button className="pp-no" onClick={no} aria-label="Skip"><X size={30} /></button>
        <span>{at + 1} of {slots.length}</span>
        <button className="pp-yes" onClick={yes} disabled={!ready} aria-label="Send"><Check size={30} /></button>
      </footer>
    </section>
  );
}

const CSS = `
.pp{position:absolute!important;inset:0;z-index:6;display:flex;flex-direction:column;overflow:hidden;padding:max(env(safe-area-inset-top),12px) 0 max(env(safe-area-inset-bottom),20px);background:radial-gradient(120% 50% at 50% 108%,#5a1a10 0,#1c0706 55%,#0b0303);animation:jv-fade .2s;color:var(--text)}
.pp header{flex:none;display:flex;align-items:center;justify-content:space-between;padding:6px 10px 6px 20px}.pp h2{margin:0;font:500 20px "Geist Variable",sans-serif}
.pp h3{margin:0;font:400 30px/1.2 "Geist Variable",sans-serif;text-wrap:balance}
.pp-mid{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:16px;padding:0 26px 20px;text-align:center;font-size:17px;line-height:1.5}.pp-mid p{margin:0}
.pp-safe{display:flex;gap:10px;padding:14px 16px;border:1px solid var(--edge);border-radius:18px;background:var(--glass);text-align:left;font-size:15px;color:var(--muted)}.pp-safe b{color:var(--text);font-weight:500}.pp-safe svg{flex:none;color:#7ddba0}
.pp-fan{position:relative;width:120px;height:140px;margin-bottom:8px}.pp-fan i{position:absolute;inset:0;border:1px solid var(--edge);border-radius:24px;background:#260e0c;transform:rotate(-12deg)}.pp-fan i+i{transform:rotate(-4deg);background:#321210}.pp-fan i+i+i{transform:rotate(6deg);background:#fff3f0;display:grid;place-items:center}.pp-fan b{color:#7d1a10;font:600 52px "Geist Variable",sans-serif}
.pp-done{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:#1fa855;color:#fff;animation:ph-up .5s var(--spring)}
.pp-quiet{align-self:stretch;display:grid;gap:8px;margin-top:8px;text-align:left}.pp-quiet>span{font-size:14px;color:var(--muted)}.pp-quiet button{min-height:48px;padding:12px 16px;border:1px solid var(--edge);border-radius:16px;background:var(--glass);color:var(--muted);font:400 15px/1.4 "Geist Variable",sans-serif;text-align:left;overflow-wrap:anywhere}.pp-quiet b{color:var(--text);font-weight:500}
.pp-link{min-height:44px;border:0;background:none;color:var(--muted);font:400 14px "Geist Variable",sans-serif;text-decoration:underline}
.pp-deck{flex:1;min-height:0;position:relative;margin:10px 20px 0}
.pp-card{position:absolute;inset:0;display:flex;flex-direction:column;border:1px solid var(--edge);border-radius:32px;background:#1f0b0a;box-shadow:0 24px 60px rgba(0,0,0,.5);transition:transform .26s ease-out,opacity .26s;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.pp-card.held{transition:none}.pp-card.back{transform:rotate(-3deg) scale(.98);opacity:.6}.pp-card.two{transform:rotate(-7deg) scale(.96);opacity:.35}
.pp-who{flex:none;display:flex;align-items:center;gap:14px;padding:22px 22px 12px;font-size:19px}.pp-who span{flex:none;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:#ffd9cf;color:#7d1a10;font-weight:600}.pp-who div{min-width:0}.pp-who b{display:block;font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pp-who small{font-size:14px;color:var(--muted)}
.pp-in{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;justify-content:safe center;gap:10px;padding:4px 22px 14px}
.pp-in p{align-self:flex-start;max-width:88%;margin:0;font-size:21px;line-height:1.35;color:#eed6d1;overflow-wrap:anywhere;white-space:pre-wrap}.pp-in p small{display:block;font-size:13px;color:var(--muted)}.pp-in p.me{align-self:flex-end;padding:8px 14px;border-radius:16px 16px 4px 16px;background:rgba(255,255,255,.08);font-size:16px;color:var(--muted)}
.pp-out{flex:none;max-height:62%;overflow-y:auto;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:0 16px 16px}.pp-out p{margin:0}
.pp-out textarea{display:block;width:100%;box-sizing:border-box;padding:16px 18px;border:0;border-radius:24px 24px 6px 24px;background:#fff3f0;color:#2a1210;font:480 19px/1.35 "Geist Variable",sans-serif;resize:none;field-sizing:content;max-height:34dvh}
.pp-out textarea:focus-visible,.pp button:focus-visible,.pp-words:focus-within{outline:2px solid var(--warm);outline-offset:2px}
.pp-wait{padding:22px 18px;border-radius:24px 24px 6px 24px;color:var(--muted);background:linear-gradient(100deg,rgba(255,255,255,.05) 40%,rgba(255,255,255,.14) 50%,rgba(255,255,255,.05) 60%) 0/250% 100%;animation:ph-flow 1.6s linear infinite}
.pp-ask{padding:0 6px;font-size:18px;line-height:1.35;color:var(--warm)}.pp-hint{padding:4px 6px 8px;font-size:15px;color:var(--muted)}
.pp-pick{display:flex;flex-wrap:wrap;gap:8px}.pp-pick button{flex:1 1 auto;min-height:48px;padding:0 18px;border:1px solid var(--edge);border-radius:24px;background:var(--glass);color:var(--text);font:500 16px "Geist Variable",sans-serif}.pp-pick [aria-pressed=true]{border-color:transparent;background:var(--warm);color:#2a0d05}
.pp-words{display:flex;align-items:center;padding:6px;border:1px solid var(--edge);border-radius:30px;background:rgba(255,255,255,.06)}.pp-words input{flex:1;min-width:0;height:44px;padding:0 14px;border:0;background:none;color:var(--text);font:400 17px "Geist Variable",sans-serif;outline:none!important}.pp-words input::placeholder{color:var(--muted);opacity:1}
.pp-words button{flex:none;width:48px;height:48px;border:0;border-radius:50%;display:grid;place-items:center;background:var(--text);color:#1a0505}.pp-words button.on{background:var(--acc);color:#fff}
.pp-bad{font-size:15px;color:#ffc46b;overflow-wrap:anywhere}
.pp-card em{position:absolute;top:84px;padding:4px 14px;border:4px solid;border-radius:12px;font:700 28px "Geist Variable",sans-serif;pointer-events:none;background:#1f0b0a}.pp-card .yes{left:22px;color:#45d483;transform:rotate(-9deg)}.pp-card .no{right:20px;color:#ffb0a4;transform:rotate(9deg)}
.pp-toast{flex:none;display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;margin:6px 0 0;font-size:15px;color:var(--muted)}.pp-toast button{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 10px;border:0;background:none;color:var(--warm);font:500 15px "Geist Variable",sans-serif}
.pp footer{flex:none;display:flex;align-items:center;justify-content:center;gap:34px;padding-top:4px;font-size:16px;color:var(--muted)}.pp footer span{min-width:76px;text-align:center}
.pp-no,.pp-yes{width:68px;height:68px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--edge);background:#2a1412;color:var(--text)}.pp-yes{border:0;background:#1fa855;color:#fff;transition:opacity .2s}.pp-yes:disabled{opacity:.3}
@media (max-height:700px){.pp-who{padding:14px 18px 8px}.pp-no,.pp-yes{width:56px;height:56px}.pp h3{font-size:24px}.pp-fan{transform:scale(.7);margin:-20px 0}}
@media (prefers-reduced-motion:reduce){.pp-card,.pp-wait,.pp-done{transition:none;animation:none}}
`;
