/**
 * "Call Mom" and "Text Ravi that I'm late", without an AI: your contacts stay on the phone (PeoplePlugin.kt).
 * A call starts only after your yes. A text opens in your messages app, and you press send there.
 */
import { invoke } from '@tauri-apps/api/core';
import { askFirst, END, plain, START } from './confirm';

type Contact = { name: string; number: string; kind: string; main: boolean };
type Ask = { name: string; kind: string; text?: string };

const ON_PHONE = /\s+(?:on|from|with) (?:my|the|this) phone$/i;
// "Call me boss" and "call it a day" are not about a person.
const WHO = String.raw`(?!(?:me|it|this|that|these|those|him|her|them|us|you|a|an|the|for|in|on|back|off|out|up)\b)(?:my )?([\p{L}\p{M}][\p{L}\p{M}\p{N} .'-]{0,39}?)`;
const KIND = String.raw`(?:'s)?(?: (?:on|at|on (?:his|her|their)|(?:his|her|their))? ?(mobile|cell|home|work|office)(?: (?:phone|number))?)?`;
const CALL = new RegExp(`^(?:call|dial|phone|ring|make a (?:phone )?call to) ${WHO}${KIND}(?: now)?$`, 'iu');
const TEXT = new RegExp(`^(?:text|sms|send (?:a |an )?(?:text(?: message)?|sms) to) ${WHO}(?:\\s*[:,]\\s*|\\s+(?:that|saying|and say)\\s+)(.{1,500})$`, 'iu');

/** Who you want to call or text, or null: then it is something else. *linked*: the PC answers, unless you say "on my phone". */
export function peopleAsk(said: string, linked = false): Ask | null {
  const all = said.replace(/’/g, "'").trim().replace(START, '');
  const words = all.replace(END, '');
  if (linked && !ON_PHONE.test(words)) return null;
  const call = words.replace(ON_PHONE, '').match(CALL);
  if (call) return call[1].trim().split(/\s+/).length > 4 ? null : { name: call[1].trim(), kind: (call[2] ?? '').toLowerCase().replace('cell', 'mobile').replace('office', 'work') };
  // Your words as you said them: a "?" at the end belongs to the text.
  const text = (linked ? words.replace(ON_PHONE, '') : all).match(TEXT);
  return text && { name: text[1].trim(), kind: '', text: text[2] };
}

/** The people called that: the whole name first, then a word of it, then what the phone's own search found. */
export function pick(found: Contact[], name: string): string[] {
  const want = plain(name);
  const people = [...new Set(found.map((c) => c.name))];
  const same = people.filter((p) => plain(p) === want);
  const word = people.filter((p) => ` ${plain(p)} `.includes(` ${want} `));
  return same.length ? same : word.length ? word : people;
}

/** Does it: what Ultron says, or null when it was about something else. */
export async function peopleCommand(said: string, linked = false): Promise<string | null> {
  const ask = peopleAsk(said, linked);
  if (!ask) return null;
  const got = await invoke<{ state: string; people: Contact[] }>('plugin:ultronpeople|find', { name: ask.name }).catch(() => null);
  if (!got) return null;
  if (got.state !== 'ready') return 'I need your contacts for that. You can allow them in Android’s settings for Ultron, or say the number instead.';
  const names = pick(got.people, ask.name);
  if (!names.length) return `I find no ${ask.name} in your contacts.`;
  if (names.length > 1) return `Which one: ${names.slice(0, 4).join(', or ')}? Say it again with the full name.`;
  const theirs = got.people.filter((c) => c.name === names[0]);
  const to = ask.kind ? theirs.find((c) => c.kind === ask.kind) : (theirs.find((c) => c.main) ?? theirs.find((c) => c.kind === 'mobile') ?? theirs[0]);
  if (!to) return `${names[0]} has no ${ask.kind} number in your contacts.`;
  if (ask.text !== undefined) {
    const opened = await invoke('plugin:ultronpeople|text', { number: to.number, text: ask.text }).then(() => true, () => false);
    return opened ? `Here is your text to ${to.name}. Press send when you're ready.` : 'I found no messages app on this phone.';
  }
  askFirst({
    yes: 'Call',
    no: 'Don’t call',
    stopped: 'No call.',
    go: () =>
      invoke<{ dialed: boolean }>('plugin:ultronpeople|call', { number: to.number }).then(
        (r) => (r.dialed ? `Calling ${to.name}.` : "Press call when you're ready."),
        () => 'This phone can’t make calls.',
      ),
  });
  return `Shall I call ${to.name}${theirs.length > 1 && to.kind ? `, ${to.kind}` : ''}?`;
}
