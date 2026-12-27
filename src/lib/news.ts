// Decides what's worth a phone notification. Pure functions: no network, no database.

import type { Item, Title } from '#lib/types.ts';

export interface Message {
	kind: 'ready' | 'stuck';
	title: string;
	body: string;
	/** Where tapping it goes. */
	url: string;
	/** A newer message with the same tag replaces the older one, so they don't pile up. */
	tag: string;
}

const HOUR = 3_600_000;
/** These won't sort themselves out, so say so fairly soon. Anything else gets a day first. */
const NEEDS_A_PERSON = new Set(['approval', 'notsent', 'notinarr', 'fake', 'failed', 'novideo', 'cantfile', 'paused', 'torrenterror', 'noclient']);
/** Beyond this many titles at once, send one message to cover them all. */
const MOST = 3;

const isStuck = (i: Item, now: Date) =>
	i.state.kind === 'attention' && !!i.since && now.getTime() - Date.parse(i.since) >= (NEEDS_A_PERSON.has(i.state.code) ? HOUR : 24 * HOUR);

function together(list: Message[], kind: Message['kind'], title: string, tab: string): Message[] {
	if (list.length <= MOST) return list;
	return [{ kind, title, body: 'Tap to see them all.', url: `/?tab=${tab}`, tag: `${kind}:all` }];
}

/**
 * Works out what to say, given what has already been said.
 * `arrived` holds items that have only just become ready. `told` holds "ready:<item>" and "stuck:<item>".
 */
export function findNews(titles: Title[], arrived: Set<string>, told: Set<string>, now: Date): { messages: Message[]; tell: string[]; forget: string[] } {
	const ready: Message[] = [];
	const stuck: Message[] = [];
	const tell: string[] = [];
	const forget: string[] = [];
	for (const t of titles) {
		const isNew = (kind: string) => (i: Item) => !told.has(`${kind}:${i.key}`);
		const here = t.items.filter((i) => i.state.kind === 'ready' && arrived.has(i.key)).filter(isNew('ready'));
		const bad = t.items.filter((i) => isStuck(i, now)).filter(isNew('stuck'));
		tell.push(...here.map((i) => `ready:${i.key}`), ...bad.map((i) => `stuck:${i.key}`));
		for (const i of t.items) {
			if (i.state.kind === 'unknown') continue;
			// Once things move on, the same problem later is news again.
			if (i.state.kind !== 'attention' && told.has(`stuck:${i.key}`)) forget.push(`stuck:${i.key}`);
			if (i.state.step < 4 && told.has(`ready:${i.key}`)) forget.push(`ready:${i.key}`);
		}
		const url = `/title/${encodeURIComponent(t.key)}`;
		const isShow = (i: Item) => i.season !== undefined;
		if (here.length)
			ready.push({
				kind: 'ready', url, tag: `ready:${t.key}`, title: `${t.name} is ready to watch`,
				body: !isShow(here[0]) ? "It's in Jellyfin now." : here.length === 1 ? `${here[0].label} is in Jellyfin now.` : `${here.length} new episodes are in Jellyfin now.`
			});
		if (bad.length) {
			const same = bad.filter((i) => i.state.code === bad[0].state.code);
			const what = !isShow(bad[0]) ? '' : same.length === 1 ? `${bad[0].label}: ` : `${same.length} episodes: `;
			stuck.push({ kind: 'stuck', url, tag: `stuck:${t.key}`, title: `${t.name} needs attention`, body: `${what}${bad[0].state.text}` });
		}
	}
	return {
		messages: [
			...together(ready, 'ready', `${ready.length} things are ready to watch`, 'ready'),
			...together(stuck, 'stuck', `${stuck.length} things need attention`, 'attention')
		],
		tell, forget
	};
}
