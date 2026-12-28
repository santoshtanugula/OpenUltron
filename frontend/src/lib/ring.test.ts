import { beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ calls: [] as [string, unknown][], rings: [] as object[], full: true, fail: '' }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (c: string, a: unknown) => {
    phone.calls.push([c.split('|')[1], a]);
    if (phone.fail) throw { message: phone.fail };
    return { full: phone.full, rings: phone.rings };
  },
}));
vi.mock('./brief', () => ({ brief: async () => 'Good morning. It’s Monday, 28 December. In Pune it’s 21 degrees and clear.' }));
import { hangsUp, parseRing, pickUp, runRing, sayWhen } from './ring';

const NOW = new Date(2026, 11, 28, 17, 0); // a Monday, 5 pm
const when = (s: string) => {
  const r = parseRing(s, NOW);
  return r?.do === 'add' ? sayWhen(r, NOW) + (r.about ? ` | ${r.about}` : '') : r;
};
beforeEach(() => Object.assign(phone, { calls: [], rings: [], full: true, fail: '' }));

it('knows when to ring', () => {
  const T: [string, string][] = [
    ['Ring me at 7', 'at 7:00 PM'],
    ['Hey Ultron, call me at 7 am please.', 'at 7:00 AM tomorrow'],
    ['ring me tomorrow at 7', 'at 7:00 AM tomorrow'],
    ['ring me at 7 tomorrow', 'at 7:00 AM tomorrow'],
    ['call me every day at 7', 'at 7:00 AM every day'],
    ['ring me every morning at 6:45', 'at 6:45 AM every day'],
    ['ring me at 7:30 am every weekday', 'at 7:30 AM every weekday'],
    ['ring me every evening at 9', 'at 9:00 PM every day'],
    ['call me on weekends at 9 am', 'at 9:00 AM on weekends'],
    ['ring me every Monday and Thursday at 8', 'at 8:00 AM every Monday and Thursday'],
    ['ring me on Friday at 4 pm to call the bank', 'at 4:00 PM on Friday | to call the bank'],
    ['ring me in 20 minutes', 'at 5:20 PM'],
    ['call me again in ten minutes', 'at 5:10 PM'],
    ['call me in 20 minutes to check the oven', 'at 5:20 PM | to check the oven'],
    ['ring me at 6 pm about my keys', 'at 6:00 PM | about my keys'],
    ['wake me up with a call at 6', 'at 6:00 AM tomorrow'],
  ];
  for (const [said, want] of T) expect(when(said), said).toBe(want);
});

it('a weekday ring starts on a weekday', () => {
  const r = parseRing('ring me every weekday at 7', new Date(2026, 11, 26, 9, 0)); // Saturday
  expect(r?.do === 'add' && new Date(r.at).getDay()).toBe(1);
});

it('leaves other calls alone', () => {
  for (const s of ['call me sir', 'call me a taxi', 'call mom at 7', 'wake me at 7', 'wake me up in 10 minutes', 'ring the bell at 7', 'call me later', 'call me maybe', 'remind me at 7 to call Asha', 'ring me at 25', 'call 98765 43210'])
    expect(parseRing(s, NOW), s).toBeNull();
});

it('lists and cancels', async () => {
  expect(parseRing('when will you call me?')).toEqual({ do: 'list' });
  expect(parseRing('stop ringing me')).toEqual({ do: 'drop', time: '' });
  expect(parseRing('don’t call me any more')).toEqual({ do: 'drop', time: '' });
  expect(parseRing('cancel my call at 7')).toEqual({ do: 'drop', time: '7' });
  for (const all of ['cancel all my calls', 'cancel all calls', 'delete all of my calls', 'cancel the daily call']) expect(parseRing(all)).toEqual({ do: 'drop', time: '' });
  expect(parseRing('cancel my call with the bank')).toBeNull();
  const at = (h: number) => new Date(2030, 0, 1, h, 0).getTime();
  phone.rings = [{ id: 1, at: at(7), days: 127, about: '' }, { id: 2, at: at(21), days: 127, about: 'to lock my door' }];
  expect(await runRing({ do: 'list' })).toBe('I’ll ring you at 7:00 AM every day, and at 9:00 PM every day to lock your door.');
  expect(await runRing({ do: 'drop', time: '7' })).toBe('OK, I won’t ring you at 7:00 AM every day.');
  expect(phone.calls[phone.calls.length - 1]).toEqual(['drop', { ids: [1] }]);
  expect(await runRing({ do: 'drop', time: '8 am' })).toMatch(/^I have no call at 8 am/);
  await runRing({ do: 'drop', time: '' });
  expect(phone.calls[phone.calls.length - 1]).toEqual(['drop', { ids: [1, 2] }]);
});

it('says what Android still needs', async () => {
  const ask = { do: 'add', at: new Date(2030, 0, 1, 7).getTime(), days: 127, about: '' } as const;
  expect(await runRing(ask)).toBe('I’ll ring you at 7:00 AM every day.');
  phone.full = false;
  expect(await runRing(ask)).toMatch(/switch Ultron on in the page/);
  phone.fail = 'notifications';
  expect(await runRing(ask)).toMatch(/^I can’t ring you without notifications/);
});

it('speaks first when you pick up', async () => {
  expect(await pickUp('', 'sir', new Date(2026, 11, 28, 7, 0))).toBe('Good morning, sir. It’s 7:00 AM. It’s Monday, 28 December. In Pune it’s 21 degrees and clear. What’s first today?');
  expect(await pickUp('to call my bank', '', NOW)).toBe('Hello. It’s 5:00 PM, time to call your bank.');
  expect(await pickUp('about my keys', '', NOW)).toBe('Hello. It’s 5:00 PM. You asked me to ring you about your keys.');
  expect(await pickUp('', 'sir', NOW)).toMatch(/What do you need\?$/);
});

it('knows a goodbye', () => {
  for (const s of ['Bye', 'ok, bye Ultron.', 'thanks, goodbye', 'hang up', 'That’s all.', 'talk to you later', 'बाय']) expect(hangsUp(s), s).toBe(true);
  for (const s of ['by the way', 'tell Asha bye', 'buy milk', 'that’s all wrong']) expect(hangsUp(s), s).toBe(false);
});
