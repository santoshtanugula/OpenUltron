import { beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ list: { state: 'ready', items: [] as object[] }, sent: [] as object[], calls: [] as string[], gone: false }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (c: string, a?: object) => {
    phone.calls.push(c.split('|')[1]);
    if (c.endsWith('list')) return phone.list;
    if (c.endsWith('reply')) {
      if (phone.gone) throw new Error('gone');
      phone.sent.push(a!);
    }
  },
}));
import { asking, decide, dropQuestion } from './confirm';
import { noticeAsk, noticeCommand as ask, readOut } from './notices';
const noticeCommand = async (said: string) => (await decide(said)) ?? ask(said);

const n = (x: object) => ({ key: 'k', app: 'WhatsApp', who: 'Ravi Kumar', text: 'I am outside', code: false, chat: true, canReply: true, ...x });
const MAIL = n({ key: 'm', app: 'Gmail', who: 'City Power', text: 'Your bill is ready https://x.org/b', chat: false, canReply: false });
beforeEach(() => Object.assign(phone, { list: { state: 'ready', items: [n({}), MAIL] }, sent: [], calls: [], gone: false }));

it.each([
  ['Read my notifications.', { do: 'read', chats: false, from: '' }],
  ['Hey Ultron, can you read out my new messages please?', { do: 'read', chats: true, from: '' }],
  ['Any messages from Ravi?', { do: 'read', chats: true, from: 'Ravi' }],
  ['do I have any new notifications', { do: 'read', chats: false, from: '' }],
  ['read my WhatsApp messages', { do: 'read', chats: true, from: 'WhatsApp' }],
  ['check my text messages', { do: 'read', chats: true, from: '' }],
  ['read the notifications from Gmail', { do: 'read', chats: false, from: 'Gmail' }],
  ['Did Ravi text me?', { do: 'read', chats: true, from: 'Ravi' }],
  ['What did I miss?', { do: 'read', chats: false, from: '' }],
  ["Reply to Ravi that I'm on my way", { do: 'reply', to: 'Ravi', text: "I'm on my way" }],
  ['Ultron, reply to Ravi: can you call me please?', { do: 'reply', to: 'Ravi', text: 'can you call me please?' }],
  ['reply to Ravi Kumar: see you at 8', { do: 'reply', to: 'Ravi Kumar', text: 'see you at 8' }],
])('understands: %s', (said, want) => expect(noticeAsk(said)).toEqual(want));

it.each(['read the text', 'open notification settings', 'send a message to Ravi', 'what is a notification', 'write a message', 'did you write this', 'read my mind', 'yes'])('leaves alone: %s', (said) => expect(noticeAsk(said)).toBeNull());

it('leaves it to a linked PC, unless you say on my phone', () => {
  expect(noticeAsk('read my messages', true)).toBeNull();
  expect(noticeAsk('read my messages on my phone', true)).toEqual({ do: 'read', chats: true, from: '' });
});

it('reads them out, the newest first', () => {
  expect(readOut([n({}), MAIL], { chats: false, from: '' })).toBe('2 notifications. WhatsApp: Ravi Kumar says, I am outside. Gmail: City Power, Your bill is ready a link.');
  expect(readOut([n({}), MAIL], { chats: true, from: '' })).toBe('One message. WhatsApp: Ravi Kumar says, I am outside.');
  expect(readOut([n({ who: 'Travis' })], { chats: true, from: 'ravi' })).toBe('No new messages from ravi.');
  expect(readOut([n({ app: 'Messages', who: 'VM-BANK', text: '', code: true })], { chats: false, from: '' })).toBe("One notification. Messages: a code. I don't read those aloud.");
  expect(readOut(Array.from({ length: 7 }, () => MAIL), { chats: false, from: '' })).toMatch(/^7 notifications\..* And 2 more\./);
  expect(readOut([n({ text: 'word '.repeat(100) })], { chats: false, from: '' }).length).toBeLessThan(260);
});

it('opens Android’s page when it is not allowed yet', async () => {
  phone.list = { state: 'off', items: [] };
  expect(await noticeCommand('read my notifications')).toContain('Allow Ultron');
  expect(phone.calls).toEqual(['list', 'allow']);
});

it('replies only after a yes', async () => {
  expect(await noticeCommand("reply to Ravi that I'm on my way")).toBe('To Ravi Kumar on WhatsApp: “I\'m on my way” Shall I send it?');
  expect([phone.sent, asking()]).toEqual([[], ['Send it', 'Don’t send']]);
  expect(await noticeCommand('Yes, send it.')).toBe('Sent to Ravi Kumar.');
  expect([phone.sent, asking()]).toEqual([[{ key: 'k', text: "I'm on my way" }], null]);
  expect(await noticeCommand('yes')).toBeNull(); // once
  await noticeCommand('reply to Ravi: ठीक है');
  expect(await noticeCommand('हाँ')).toBe('Sent to Ravi Kumar.');
});

it('does not send on a no, on something else, or much later', async () => {
  for (const [said, answer] of [['No', 'Not sent.'], ['Don’t send', 'Not sent.'], ['volume 40', null]] as const) {
    await noticeCommand('reply to Ravi: hello');
    expect(await noticeCommand(said)).toBe(answer);
    expect(await noticeCommand('yes')).toBeNull();
  }
  await noticeCommand('reply to Ravi: hello');
  dropQuestion(); // "stop", while listening
  expect(await noticeCommand('yes')).toBeNull();
  await noticeCommand('reply to Ravi: hello');
  vi.useFakeTimers({ now: Date.now() + 61_000 });
  expect(await noticeCommand('yes')).toContain('a while ago');
  vi.useRealTimers();
  expect(phone.sent).toEqual([]);
});

it('says so when it can’t', async () => {
  expect(await noticeCommand('reply to City Power: thanks')).toContain('I see none from City Power');
  phone.list.items = [n({}), n({ key: 'j', who: 'Ravi Shah' })];
  expect(await noticeCommand('reply to Ravi: hello')).toBe('Which one: Ravi Kumar, or Ravi Shah? Say the reply again with the full name.');
  phone.list.items = [n({})];
  phone.gone = true;
  await noticeCommand('reply to Ravi: hello');
  expect(await noticeCommand('send it')).toContain("couldn't send it");
});
