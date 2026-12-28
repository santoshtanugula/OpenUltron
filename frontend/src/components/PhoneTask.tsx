/** A task as a link: what you send, and what someone sent you. Both show every step first (Handed.kt checks them). */
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, CornerDownLeft, Hand, Keyboard, ShieldAlert, ShieldCheck, ToggleRight, X } from 'lucide-react';
import { keepTask, sendTask, type Handed, type Lesson } from '../lib/teach';
import { useBack } from './PhoneHud';

const icon = (say: string) => (say.startsWith('Open ') ? AppWindow : say.startsWith('Type ') ? Keyboard : say.startsWith('Switch ') ? ToggleRight : /^(Go back|Press)/.test(say) ? CornerDownLeft : Hand);

function Step({ say, children }: { say: string; children?: ReactNode }) {
  const Icon = icon(say);
  return (
    <li>
      <i aria-hidden><Icon size={18} /></i>
      <div><span>{say}</span>{children}</div>
    </li>
  );
}

/** Before it leaves: every step as they will see it, and who writes the words it types. */
export function SendTask({ task, onClose }: { task: Lesson; onClose: () => void }) {
  // What you search for is the point of a task. Anything else you typed may be private.
  const [own, setOwn] = useState(() => task.types.filter((t) => !t.search).map((t) => t.step));
  const [problem, setProblem] = useState('');
  useBack(true, onClose);
  const send = () => void sendTask(task.name, own).then((p) => (p ? setProblem(p) : onClose()));
  return createPortal(
    <div className="jv-phone ph-scrim pt" onClick={onClose}>
      <style>{CSS}</style>
      <section className="ph-sheet ph-pilot" role="dialog" aria-modal="true" aria-labelledby="pt-title" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2 id="pt-title">Send “{task.name}”</h2>
          <button className="ph-ico" onClick={onClose} aria-label="Close"><X size={22} /></button>
        </header>
        <p>They see these steps, and nothing else from your phone.</p>
        <ol>
          {task.steps.map((say, i) => {
            const typed = task.types.some((t) => t.step === i);
            const theirs = own.includes(i);
            return (
              <Step key={i} say={theirs ? 'Type their own words' : say}>
                {typed && (
                  <label className="pt-own">
                    <input type="checkbox" checked={theirs} onChange={() => setOwn(theirs ? own.filter((s) => s !== i) : [...own, i])} /> Let them write this
                  </label>
                )}
              </Step>
            );
          })}
        </ol>
        {problem && <p className="pt-stop" role="alert">{problem}</p>}
        <button className="ph-start" onClick={send}>Choose who gets it</button>
      </section>
    </div>,
    document.body,
  );
}

/** Someone sent you a task: every step, before Ultron keeps it. Nothing runs from here. */
export function HandedTask({ task, onClose }: { task: Handed | { problem: string }; onClose: (kept: string) => void }) {
  const good = 'problem' in task ? null : task;
  const [name, setName] = useState(good?.name ?? '');
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [problem, setProblem] = useState('');
  useBack(true, () => onClose(''));
  const mine = good?.steps.flatMap((s, i) => (s.own ? [i] : [])) ?? [];
  const ready = !!name.trim() && mine.every((i) => texts[i]?.trim());
  const keep = () => void keepTask(name.trim(), mine.map((i) => texts[i])).then((p) => (p ? setProblem(p) : onClose(name.trim())));
  return (
    <div className="ph-scrim pt" onClick={() => onClose('')}>
      <style>{CSS}</style>
      <section className="ph-sheet ph-pilot" role="dialog" aria-modal="true" aria-labelledby="pt-title" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2 id="pt-title">{good ? 'Someone sent you a task' : 'Ultron won’t take this task'}</h2>
          <button className="ph-ico" onClick={() => onClose('')} aria-label="Close"><X size={22} /></button>
        </header>
        {'problem' in task ? (
          <>
            <div className="pt-shield bad"><ShieldAlert size={34} aria-hidden /></div>
            <p>{task.problem}</p>
            <button className="ph-start" onClick={() => onClose('')}>OK</button>
          </>
        ) : (
          <>
            <label className="pt-name">You’ll say<input value={name} maxLength={60} onChange={(e) => (setName(e.target.value), setProblem(''))} /></label>
            <p>and Ultron will do this:</p>
            <ol>
              {task.steps.map((s, i) => (
                <Step key={i} say={s.say}>
                  {s.own && <input className="pt-text" aria-label={`Your words for ${s.into}`} placeholder={`Your words for “${s.into}”`} value={texts[i] ?? ''} onChange={(e) => (setTexts({ ...texts, [i]: e.target.value }), setProblem(''))} />}
                  {s.note === 'asks' && <small>Asks you first, every time</small>}
                  {s.note === 'address' && <small className="warn">This is a web address. Do you know it?</small>}
                </Step>
              ))}
            </ol>
            {task.missing.length > 0 && <p className="pt-stop">Not on this phone: {task.missing.join(', ')}. Install it first, from Google Play.</p>}
            <p className="pt-safe"><ShieldCheck size={20} aria-hidden />Nothing runs now. Is a caller telling you to do this? Don’t: hang up. Keep it only if you know who sent it.</p>
            {problem && <p className="pt-stop" role="alert">{problem}</p>}
            <div className="ph-give">
              <button onClick={() => onClose('')}>No thanks</button>
              <button className="pt-keep" disabled={!ready} onClick={keep}>Keep it</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

const CSS = `
.pt.ph-scrim{z-index:60;color:var(--text)}
.pt ol{list-style:none;margin:0 16px;padding:4px 14px;border:1px solid var(--edge);border-radius:20px;background:var(--glass)}
.pt li{display:flex;gap:12px;padding:12px 0;font-size:16px;line-height:1.4}.pt li+li{border-top:1px solid var(--edge)}
.pt li i{flex:none;width:32px;height:32px;margin-top:-4px;border-radius:50%;display:grid;place-items:center;background:rgba(255,154,90,.14);color:var(--warm)}
.pt li div{flex:1;min-width:0}.pt li span{overflow-wrap:anywhere}
.pt small{display:block;margin-top:3px;font-size:14px;color:var(--muted)}.pt small.warn{color:#ffc46b}
.pt-own{display:flex;align-items:center;gap:10px;min-height:44px;font-size:14px;color:var(--muted)}.pt-own input{width:20px;height:20px;accent-color:var(--warm)}
.pt input.pt-text,.pt-name input{width:100%;box-sizing:border-box;height:48px;padding:0 14px;border:1px solid var(--edge);border-radius:14px;background:rgba(255,255,255,.06);color:var(--text);font:16px "Geist Variable",sans-serif}.pt input.pt-text{margin-top:8px}
.pt input:focus-visible{outline:2px solid var(--warm);outline-offset:1px}
.pt-name{display:grid;gap:8px;padding:0 16px;font-size:14px;color:var(--muted)}.pt-name input{font-size:18px;font-weight:500}
.pt .pt-safe{display:flex;gap:10px;font-size:14px;color:var(--muted)}.pt-safe svg{flex:none;color:#7ddba0}
.pt .pt-stop{font-size:15px;color:#ffc46b}
.pt .ph-give .pt-keep{background:var(--text);color:#1a0505;border-color:transparent;font-weight:600}.pt .pt-keep:disabled{opacity:.4}
.pt-shield{margin:4px auto;width:72px;height:72px;border-radius:50%;display:grid;place-items:center}.pt-shield.bad{background:rgba(255,196,107,.14);color:#ffc46b}
`;
