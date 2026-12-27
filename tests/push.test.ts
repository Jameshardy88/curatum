import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Title } from '#lib/types.ts';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'curatum-push-'));
const { recordStates } = await import('#lib/server/db.ts');
const { announce, getPhone, isDeliveryService, publicKey, savePhone, sendTo, useSender } = await import('#lib/server/push.ts');

const film = (n: number, ready: boolean): Title => {
	const state = ready ? { code: 'ready', kind: 'ready' as const, step: 5, text: '' } : { code: 'downloading', kind: 'moving' as const, step: 2, text: '' };
	return { key: `film:${n}`, type: 'film', name: `Film ${n}`, requestedBy: [], state, readyCount: 0, items: [{ key: `film:${n}`, label: `Film ${n}`, state }] };
};
const phone = (n: string, ready = true) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, p256dh: 'x', auth: 'y', ready, stuck: true });
const round = (titles: Title[]) => announce(titles, recordStates(titles.map((t) => ({ titleKey: t.key, item: t.items[0] })), new Date().toISOString()).arrived, new Date());

it('sends each piece of news once, only to phones that want it, with no backlog', async () => {
	const sent: string[] = [];
	useSender(async (p, text) => void sent.push(`${p.endpoint.split('/').at(-1)}: ${JSON.parse(text).title}`));
	await round([film(1, false), film(2, false)]);
	await round([film(1, true), film(2, false)]); // nobody is listening yet
	savePhone(phone('a'));
	savePhone(phone('b', false));
	await round([film(1, true), film(2, false)]);
	expect(sent).toEqual([]);
	await round([film(1, true), film(2, true)]);
	await round([film(1, true), film(2, true)]);
	expect(sent).toEqual(['a: Film 2 is ready to watch']);
});

it('forgets a phone that has gone, but not one that is briefly unreachable', async () => {
	const m = { kind: 'ready' as const, title: '', body: '', url: '/', tag: '' };
	const fail = (statusCode: number) => useSender(async () => Promise.reject(Object.assign(new Error('no'), { statusCode })));
	fail(503);
	expect(await sendTo(phone('a'), m)).toBe(false);
	expect(getPhone(phone('a').endpoint)).toBeTruthy();
	fail(410);
	await sendTo(phone('a'), m);
	expect(getPhone(phone('a').endpoint)).toBeUndefined();
});

it('keeps the same keys, and only sends to real delivery services', () => {
	expect(publicKey()).toBe(publicKey());
	for (const good of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-ln2p.notify.windows.com/w/?x'])
		expect(isDeliveryService(good), good).toBe(true);
	for (const bad of ['http://fcm.googleapis.com/x', 'https://172.17.0.1/x', 'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8443/x', 'https://evil.com/fcm.googleapis.com', 'https://notify.windows.com.evil.com', 'nonsense'])
		expect(isDeliveryService(bad), bad).toBe(false);
});
