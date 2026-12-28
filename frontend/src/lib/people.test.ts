import { beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ state: 'ready', people: [] as object[], did: [] as unknown[], dialed: true }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (c: string, a: object) => {
    const what = c.split('|')[1];
    if (what === 'find') return { state: phone.state, people: phone.state === 'ready' ? phone.people : [] };
    phone.did.push([what, a]);
    return { dialed: phone.dialed };
  },
}));
import { asking, decide } from './confirm';
import { peopleAsk, peopleCommand } from './people';

const c = (name: string, number: string, kind = 'mobile', main = false) => ({ name, number, kind, main });
beforeEach(() => Object.assign(phone, { state: 'ready', did: [], dialed: true, people: [c('Ravi Kumar', '100200300', 'home'), c('Ravi Kumar', '100200301'), c('Ravi Kumar', '100200302', 'work')] }));

it.each([
  ['Call Mom', { name: 'Mom', kind: '' }],
  ['Hey Ultron, please call Ravi Kumar now.', { name: 'Ravi Kumar', kind: '' }],
  ['call my brother', { name: 'brother', kind: '' }],
  ['call Ravi at work', { name: 'Ravi', kind: 'work' }],
  ["phone Ravi's office", { name: 'Ravi', kind: 'work' }],
  ['Call Ravi on his mobile', { name: 'Ravi', kind: 'mobile' }],
  ['call माँ', { name: 'माँ', kind: '' }],
  ["Text Ravi that I'm late", { name: 'Ravi', kind: '', text: "I'm late" }],
  ['send a text to Ravi Kumar: are you there?', { name: 'Ravi Kumar', kind: '', text: 'are you there?' }],
])('understands: %s', (said, want) => expect(peopleAsk(said)).toEqual(want));

it.each(['call me boss', 'call it a day', 'call the police station near me', 'call +91 98765 43210', 'call', 'text me', 'read the text', 'open the phone app', 'call Ravi and tell him that I will be late today'])('leaves alone: %s', (said) => expect(peopleAsk(said)).toBeNull());

it('leaves it to a linked PC, unless you say on my phone', () => {
  expect(peopleAsk('call Mom', true)).toBeNull();
  expect(peopleAsk('call Mom on my phone', true)).toEqual({ name: 'Mom', kind: '' });
});

it('calls only after a yes', async () => {
  expect(await peopleCommand('call Ravi')).toBe('Shall I call Ravi Kumar, mobile?');
  expect([phone.did, asking()]).toEqual([[], ['Call', 'Don’t call']]);
  expect(await decide('Yes')).toBe('Calling Ravi Kumar.');
  expect(phone.did).toEqual([['call', { number: '100200301' }]]);
  expect(await decide('yes')).toBeNull();
  phone.did = [];
  for (const no of ['no', 'Don’t call', 'volume 40']) {
    await peopleCommand('call Ravi');
    await decide(no);
  }
  expect(phone.did).toEqual([]);
});

it('takes the number you mean', async () => {
  expect(await peopleCommand('call Ravi at work')).toBe('Shall I call Ravi Kumar, work?');
  phone.people = [c('Ravi Kumar', '1002003', 'home', true), c('Ravi Kumar', '1002004')];
  expect(await peopleCommand('call Ravi')).toBe('Shall I call Ravi Kumar, home?');
  expect(await peopleCommand('call Ravi at work')).toBe('Ravi Kumar has no work number in your contacts.');
});

it('asks which one, and prefers the whole name', async () => {
  phone.people = [c('Ravi', '1002003'), c('Ravi Kumar', '1002004'), c('Ravi Shah', '1002005')];
  expect(await peopleCommand('call Ravi')).toBe('Shall I call Ravi?');
  phone.people = phone.people.slice(1);
  expect(await peopleCommand('call Ravi')).toBe('Which one: Ravi Kumar, or Ravi Shah? Say it again with the full name.');
});

it('says so when it can’t', async () => {
  phone.dialed = false;
  await peopleCommand('call Ravi');
  expect(await decide('call')).toBe("Press call when you're ready.");
  phone.people = [];
  expect(await peopleCommand('call Meera')).toBe('I find no Meera in your contacts.');
  phone.state = 'off';
  expect(await peopleCommand('call Meera')).toContain('I need your contacts');
});

it('leaves a text for you to send', async () => {
  expect(await peopleCommand("text Ravi that I'm late")).toBe("Here is your text to Ravi Kumar. Press send when you're ready.");
  expect(phone.did).toEqual([['text', { number: '100200301', text: "I'm late" }]]);
});
