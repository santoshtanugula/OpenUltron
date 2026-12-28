/** Tasks you teach Ultron on the phone: you do it once, PilotService.kt does it again. No AI is involved. */
import { invoke } from '@tauri-apps/api/core';
import { errorText } from './brain';

export type Lesson = {
  name: string;
  steps: string[];
  given: boolean; // someone sent it to you
  types: { step: number; search: boolean }[]; // the steps that type something
};
/** A task in a link you opened. own: that step's text is yours to write; into = the box it goes in. */
export type Handed = { name: string; missing: string[]; steps: { say: string; note: '' | 'asks' | 'address'; own: boolean; into: string }[] };
export type Task = { do: 'learn' | 'replay' | 'unlearn'; name: string } | { do: 'list' };

export const lessons = (): Promise<Lesson[]> =>
  invoke<{ lessons: Lesson[] }>('plugin:ultronpilot|lessons').then((r) => r.lessons, () => []);
export const unlearn = (name: string) => invoke('plugin:ultronpilot|unlearn', { name }).catch(() => undefined);


/** Sends the task as a link, with Android's share sheet. own = the steps whose text the other one writes. Resolves to a problem, or ''. */
export const sendTask = (name: string, own: number[]): Promise<string> =>
  invoke('plugin:ultronpilot|send', { name, own }).then(() => '', (e) => ((s) => (s.includes(' ') ? s : 'That didn’t work. Please try again.'))(errorText(e)));
/** The task in the link that opened Ultron, once. null: no link did. */
export const handed = (): Promise<Handed | { problem: string } | null> =>
  invoke<Handed | { problem: string } | Record<string, never>>('plugin:ultronpilot|handed').then((h) => ('name' in h || 'problem' in h ? (h as Handed) : null), () => null);
/** Keeps it. Resolves to a problem, or ''. */
export const keepTask = (name: string, texts: string[]): Promise<string> => invoke('plugin:ultronpilot|keep', { name, texts }).then(() => '', (e) => errorText(e));

const CALL = /^[^\p{L}\p{M}\p{N}]*((hey|ok|okay)\s+)?(ultron[\s,.!]+)?((please|can you|could you)\s+)*|([\s,]+(please|ultron|sir))*[^\p{L}\p{M}\p{N}]*$/giu;
const plain = (s: string) => s.replace(CALL, '').trim();
const key = (s: string) => plain(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const TEACH = /^(?:(?:let me|i(?:['’]ll| will| want to)) (?:teach|show) you|teach you|watch me)(?: how)?(?: to)? (.{2,60})$/iu;
const SHOW = /^let me show you (?!how )/i; // "let me show you my dog" is for the camera
const LIST = /^(?:what (?:have i taught you|tasks (?:do you know|have i taught you))|(?:show|list) (?:my |the )?(?:taught )?tasks)$/i;

/** What *said* asks of the taught tasks, or null when it is about something else. */
export function parseTask(said: string, known: string[]): Task | null {
  const text = plain(said);
  if (LIST.test(text)) return { do: 'list' };
  const teach = !SHOW.test(text) && !/\bmy voice\b/i.test(text) && text.match(TEACH);
  if (teach) return { do: 'learn', name: teach[1].trim() };
  const find = (s: string) => known.find((n) => key(n) === key(s));
  const forget = text.match(/^forget (?:how to |the task )?(.+)$/i);
  const gone = forget && find(forget[1]);
  if (gone) return { do: 'unlearn', name: gone };
  // Its own words, or "do …". Never something similar: the wrong task could send the wrong thing.
  const name = find(text) ?? find(text.replace(/^(?:do|run|start|repeat)(?: the task)? /i, ''));
  return name ? { do: 'replay', name } : null;
}

/** Does it; resolves to what Ultron says. */
export async function runTask(task: Task, known: Lesson[], signal: AbortSignal): Promise<string> {
  if (task.do === 'list')
    return known.length ? `You taught me: ${known.map((l) => l.name).join(', ')}.` : 'Nothing yet. Say “Let me teach you to…” and do it once, I’ll watch.';
  if (task.do === 'unlearn') {
    await unlearn(task.name);
    return `Forgotten: ${task.name}.`;
  }
  const halt = () => void invoke('plugin:ultronpilot|halt').catch(() => undefined);
  signal.addEventListener('abort', halt);
  try {
    return (await invoke<{ said: string }>(`plugin:ultronpilot|${task.do}`, { name: task.name })).said;
  } catch (e) {
    return errorText(e) === 'off' ? 'Pilot is switched off in Android’s Accessibility settings.' : 'That didn’t work. Please try again.';
  } finally {
    signal.removeEventListener('abort', halt);
  }
}
