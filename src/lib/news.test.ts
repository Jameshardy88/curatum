import { expect, it } from 'vitest';
import { findNews } from './news.ts';
import { escalate, queueState } from './tracker.ts';
import type { Item, State, Title } from './types.ts';

const now = new Date('2026-06-10T12:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const state = (code: string, kind: State['kind'], step = 1): State => ({ code, kind, step, text: `Text for ${code}` });
const READY = state('ready', 'ready', 5);
const film = (n: number, s: State, since = ago(0)): Title => ({ key: `film:${n}`, type: 'film', name: `Film ${n}`, requestedBy: [], state: s, readyCount: 0, items: [{ key: `film:${n}`, label: `Film ${n}`, state: s, since }] });
const show = (items: [number, State, string?][]): Title => ({ key: 'tv:1', type: 'tv', name: 'Show', requestedBy: [], state: READY, readyCount: 0, items: items.map(([e, s, since]): Item => ({ key: `tv:1:S1E${e}`, label: `S1E${e}`, season: 1, episode: e, state: s, since: since ?? ago(0) })) });
const find = (titles: Title[], arrived: string[] = [], told: string[] = []) => findNews(titles, new Set(arrived), new Set(told), now);

it('says when something has just become ready, once', () => {
	const r = find([film(1, READY), film(2, READY)], ['film:1']);
	expect(r.messages).toEqual([{ kind: 'ready', title: 'Film 1 is ready to watch', body: "It's in Jellyfin now.", url: '/title/film%3A1', tag: 'ready:film:1' }]);
	expect(find([film(1, READY)], ['film:1'], r.tell).messages).toEqual([]);
});

it('covers several episodes in one message', () => {
	const r = find([show([[1, READY], [2, READY], [3, state('notfound', 'attention')]])], ['tv:1:S1E1', 'tv:1:S1E2']);
	expect(r.messages.map((m) => m.body)).toEqual(['2 new episodes are in Jellyfin now.']);
});

it('waits an hour for things only a person can fix, and a day for the rest', () => {
	const fake = state('fake', 'attention', 2);
	const missing = state('notfound', 'attention');
	expect(find([film(1, fake, ago(0.9)), film(2, missing, ago(23))]).messages).toEqual([]);
	const r = find([film(1, fake, ago(1.1)), show([[1, missing, ago(25)], [2, missing, ago(25)]])]);
	expect(r.messages.map((m) => [m.title, m.body])).toEqual([['Film 1 needs attention', 'Text for fake'], ['Show needs attention', '2 episodes: Text for notfound']]);
	expect(find([film(1, fake, ago(9))], [], r.tell).messages).toEqual([]);
});

it('treats a problem as news again once it has cleared up, but not while an app is down', () => {
	expect(find([film(1, state('downloading', 'moving', 2))], [], ['stuck:film:1']).forget).toEqual(['stuck:film:1']);
	expect(find([film(1, state('radarr-unchecked', 'unknown'))], [], ['stuck:film:1', 'ready:film:1']).forget).toEqual([]);
});

it('rolls lots of titles into one message', () => {
	const r = find([1, 2, 3, 4].map((n) => film(n, READY)), ['film:1', 'film:2', 'film:3', 'film:4']);
	expect(r.messages).toHaveLength(1);
	expect(r.messages[0]).toMatchObject({ title: '4 things are ready to watch', url: '/?tab=ready' });
	expect(r.tell).toHaveLength(4);
});

it('gives a stalled download a day to be swapped automatically, then says so once', () => {
	const stalled = queueState({ id: 1, status: 'warning', trackedDownloadStatus: 'warning', errorMessage: 'The download is stalled with no connections' }, undefined, 'radarr');
	const after = (hours: number) => film(1, escalate(stalled, ago(hours), now), ago(hours));
	expect(after(23).state.kind).toBe('waiting');
	expect(find([after(23)]).messages).toEqual([]);
	expect(after(24).state).toMatchObject({ kind: 'attention', action: 'another' });
	expect(find([after(24)]).messages.map((m) => m.body)).toEqual(['Nobody has been sharing this copy for a day']);
});
