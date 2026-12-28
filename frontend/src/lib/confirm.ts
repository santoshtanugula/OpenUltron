/** The one thing that waits for your yes: a reply, a call. Nothing here happens without it. */
const WAIT = 60_000;
const YES = /^(?:yes|yeah|yep|sure|ok|okay|go ahead|do it|हाँ|हां|भेजो|haan|sim|sí)$/;
const NO = /^(?:no|nope|cancel|stop|don t|नहीं|नही|nahi|nahin|não)$/;

/** *yes* and *no* are on the buttons, and count when you say them. */
type Question = { yes: string; no: string; stopped: string; go: () => Promise<string> };
let waiting: (Question & { until: number }) | null = null;

export const plain = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// Not \W: that also strips Hindi letters.
export const START = /^[^\p{L}\p{M}\p{N}+]*(?:(?:hey|ok|okay)\s+)?(?:ultron[\s,.!]+)?(?:(?:please|can you|could you)\s+)*/iu;
export const END = /(?:[\s,]+(?:please|ultron|sir))*[\s.!?।]*$/iu;

export function askFirst(q: Question): void {
  waiting = { ...q, until: Date.now() + WAIT };
}
export const asking = (): [yes: string, no: string] | null => waiting && [waiting.yes, waiting.no];

/** "Stop" and "cancel" silence Ultron before anything else hears them: they are a no as well. */
export const dropQuestion = (): void => void (waiting = null);

/** Your yes or no, or null when nothing waits. Anything else you say drops it. */
export async function decide(said: string): Promise<string | null> {
  const q = waiting;
  waiting = null;
  if (!q) return null;
  const word = plain(said.replace(START, '').replace(END, '')).replace(/^yes (?=.)/, '');
  if (NO.test(word) || word === plain(q.no)) return q.stopped;
  if (!YES.test(word) && word !== plain(q.yes)) return null;
  return Date.now() > q.until ? 'That was a while ago, so I did nothing. Please ask me again.' : q.go();
}
