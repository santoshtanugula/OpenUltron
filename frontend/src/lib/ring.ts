/**
 * Ultron rings you: "ring me at 7 every weekday", "call me in 20 minutes to check the oven". The phone
 * rings like a call (Rings.kt); when you answer, Ultron talks first and then listens. No AI is needed to
 * set it, and no phone line is used.
 */
import { invoke } from '@tauri-apps/api/core';
import { brief } from './brief';
import { CLOCK, nextClock, seconds, SPAN } from './commands';

export type Ring = { id: number; at: number; days: number; about: string };
export type RingAsk = { do: 'add'; at: number; days: number; about: string } | { do: 'list' } | { do: 'drop'; time: string };

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS = 0b0111110, WEEKEND = 0b1000001, DAILY = 127;
const ONE = `(?:on )?(?:${DAYS.map((d) => `${d}s?`).join('|')})`;
const EVERY = `(?:every ?day|daily|each day|every morning|every evening|(?:every|on) weekdays?|weekdays|(?:every|on) weekends?|every (?:${DAYS.join('|')})(?:(?:,? and |, )(?:${DAYS.join('|')}))*)`;
const FILLER = /^[^\p{L}\p{M}\p{N}+]*((hey|ok|okay)\s+)?(ultron[\s,.!]+)?((please|can you|could you|will you)\s+)*|([\s,]+(please|ultron|sir))*[^\p{L}\p{M}\p{N}]*$/giu;
const ME = '(?:ring|call|phone|wake) me(?: up)?(?: with a call)?';

const mask = (s = ''): number => {
  if (!s) return 0;
  if (/weekday/i.test(s)) return WEEKDAYS;
  if (/weekend/i.test(s)) return WEEKEND;
  return DAYS.reduce((m, d, i) => (new RegExp(d, 'i').test(s) ? m | (1 << i) : m), 0) || DAILY;
};

/** What was asked, or null when it is about something else. "Wake me at 7" alone stays an alarm in your clock app. */
export function parseRing(said: string, now = new Date()): RingAsk | null {
  const text = said.trim().replace(FILLER, '').replace(/\s+/g, ' ');
  if (/^(?:when (?:will|do) you (?:ring|call|phone) me|(?:show|list|what are) (?:my |the )?(?:ultron )?calls(?: from you)?)$/i.test(text)) return { do: 'list' };
  const off = text.match(new RegExp(`^(?:(?:stop|don['’]t) (?:ring|call|phon)(?:ing|e)? me|(?:cancel|delete) (?:all )?(?:(?:of )?(?:my|the|your|these|those) )?(?:planned |morning |daily )?calls?)(?: (?:any ?more|again))?(?: at ${CLOCK})?$`, 'i'));
  if (off) return { do: 'drop', time: off[1]?.trim() ?? '' };
  const about = String.raw`(?: (?:and )?((?:to|about|for|so) .{2,90}))?`;
  let m = text.match(new RegExp(`^${ME}(?: (?:again|back))? in ${SPAN}${about}$`, 'i'));
  if (m) {
    const s = seconds(m[1], m[2]);
    return wake(text) || s < 1 || s > 7 * 86400 ? null : { do: 'add', at: now.getTime() + s * 1000, days: 0, about: (m[3] ?? '').trim() };
  }
  m = text.match(new RegExp(`^${ME}(?: (${EVERY}|tomorrow|${ONE}))?(?: at)? ${CLOCK}(?: (${EVERY}|tomorrow|${ONE}|in the morning|in the evening|tonight))?${about}$`, 'i'));
  if (!m || wake(text)) return null;
  const when = `${m[1] ?? ''} ${m[3] ?? ''}`.trim();
  const repeats = /every|daily|each|weekdays|weekends?$/i.test(when);
  const once = !repeats && DAYS.findIndex((d) => new RegExp(d, 'i').test(when));
  const later = /tomorrow/i.test(when) || typeof once === 'number' && once >= 0;
  const evening = /evening|tonight/i.test(when) && !/[ap]\.?m|noon|midnight/i.test(m[2]);
  // "every day at 7" and "tomorrow at 7" are the morning; a bare "at 7" is the next 7 on the clock.
  const from = later ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, -1) : now;
  let at = nextClock(evening ? `${m[2].trim()} pm` : m[2], from, repeats || later || /^wake/i.test(text) || /morning/i.test(when));
  if (!at) return null;
  const days = repeats ? mask(when) : 0;
  while ((typeof once === 'number' && once >= 0 && at.getDay() !== once) || (days && !((days >> at.getDay()) & 1))) at = new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1, at.getHours(), at.getMinutes());
  return { do: 'add', at: at.getTime(), days, about: (m[4] ?? '').trim() };
}
/** Only with "a call": without it the clock app's alarm is what you mean. */
const wake = (text: string) => /^wake/i.test(text) && !/with a call/i.test(text);

const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** "at 7:00 AM tomorrow", "at 7:00 AM every weekday". */
export function sayWhen(r: { at: number; days: number }, now = new Date()): string {
  const at = new Date(r.at);
  if (r.days) {
    const named = DAYS.filter((_, i) => (r.days >> i) & 1);
    return `at ${clock(at)} ${r.days === DAILY ? 'every day' : r.days === WEEKDAYS ? 'every weekday' : r.days === WEEKEND ? 'on weekends' : `every ${named.join(' and ')}`}`;
  }
  const days = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400_000);
  return `at ${clock(at)}${days === 0 ? '' : days === 1 ? ' tomorrow' : ` on ${DAYS[at.getDay()]}`}`;
}
// "remind me about my keys" said by you is "about your keys" when Ultron says it.
const yours = (s: string) => s.replace(/\bmy\b/gi, 'your').replace(/\bmyself\b/gi, 'yourself').replace(/\bI\b/g, 'you').replace(/\bme\b/gi, 'you');

const list = async (): Promise<Ring[]> => (await invoke<{ rings?: Ring[] }>('plugin:ultronring|list')).rings ?? [];

/** Does it; resolves to what Ultron says. */
export async function runRing(ask: RingAsk): Promise<string> {
  try {
    if (ask.do === 'add') {
      const { full } = await invoke<{ full: boolean }>('plugin:ultronring|add', { at: ask.at, days: ask.days, about: ask.about });
      const said = `I’ll ring you ${sayWhen(ask)}${ask.about ? ` ${yours(ask.about)}` : ''}.`;
      if (full) return said;
      void invoke('plugin:ultronring|allow').catch(() => undefined);
      return `${said} To see me call on a locked phone, switch Ultron on in the page I just opened.`;
    }
    const rings = await list();
    if (!rings.length) return 'I have no calls planned. Say “ring me at 7 every weekday”.';
    if (ask.do === 'list') return `I’ll ring you ${rings.slice(0, 6).map((r) => `${sayWhen(r)}${r.about ? ` ${yours(r.about)}` : ''}`).join(', and ')}.`;
    const at = ask.time ? nextClock(ask.time, new Date()) : null;
    // A bare "7" fits both sevens.
    const same = (r: Ring) => { const d = new Date(r.at); return !!at && d.getMinutes() === at.getMinutes() && (d.getHours() === at.getHours() || (!/[ap]\.?m/i.test(ask.time) && d.getHours() % 12 === at.getHours() % 12)); };
    const gone = ask.time ? rings.filter(same) : rings;
    if (!gone.length) return `I have no call at ${ask.time}. I’ll ring you ${rings.map((r) => sayWhen(r)).join(', and ')}.`;
    await invoke('plugin:ultronring|drop', { ids: gone.map((r) => r.id) });
    return gone.length === 1 ? `OK, I won’t ring you ${sayWhen(gone[0])}.` : 'OK, I won’t ring you any more.';
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (/notifications/.test(m)) return 'I can’t ring you without notifications. Allow them for Ultron in Android’s settings, then ask again.';
    if (/alarms/.test(m)) return 'Android doesn’t let me ring on time. Allow “Alarms and reminders” for Ultron in Android’s settings, then ask again.';
    return 'I couldn’t set that. Please try again.';
  }
}

/** The call you just picked up: what it is about, or null when there is none. */
export const answeredRing = (): Promise<string | null> => invoke<{ about?: string }>('plugin:ultronring|answered').then((r) => r?.about ?? null, () => null);

/** What Ultron says when you pick up. In the morning, without a reason of your own, that is the morning brief. */
export async function pickUp(about: string, callMe: string, now = new Date()): Promise<string> {
  const h = now.getHours();
  const hello = `${h >= 4 && h < 12 ? 'Good morning' : 'Hello'}${callMe ? `, ${callMe}` : ''}. It’s ${clock(now)}.`;
  if (/^to /i.test(about)) return `${hello.slice(0, -1)}, time ${yours(about)}.`; // short: a small phone shows two lines
  if (about) return `${hello} You asked me to ring you ${yours(about)}.`;
  if (h < 4 || h >= 12) return `${hello} You asked me to ring. What do you need?`;
  return `${hello} ${(await brief('')).replace(/^Good \w+\. /, '')} What’s first today?`;
}

/** "Bye", "hang up": the call is over. */
export const hangsUp = (said: string): boolean =>
  /^(?:(?:ok|okay|thanks|thank you|no|alright|great)[\s,.]+)*(?:(?:good ?)?bye(?: bye)?|hang up|end (?:the )?call|that['’]?s (?:all|it)|talk (?:to you )?later|see you(?: later)?|बाय|फ़ोन रखो|फोन रखो)[\s,.!]*(?:ultron)?[\s.!]*$/iu.test(said.trim());
