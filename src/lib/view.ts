// Trims the full picture down to what the tracking screen needs.

import type { AppId, Item, Kind, Snapshot, State, Title } from '#lib/types.ts';

export const TABS = ['attention', 'moving', 'ready'] as const;
export type Tab = (typeof TABS)[number];
export const TAB_NAMES: Record<Tab, string> = { attention: 'Needs attention', moving: 'On its way', ready: 'Ready to watch' };
const MAX_READY = 100;

export interface Season {
	season: number;
	ready: number;
	total: number;
	/** Empty when the whole season is ready, as there's nothing to say about each one. */
	items: Item[];
}

/** What a card in the list needs. */
export type CardView = Omit<Title, 'items' | 'arrId'> & {
	tab: Tab;
	total: number;
	/** The one thing in it, for films and anything without episodes. */
	single?: Item;
	/** A word or two for the coloured label. */
	label: string;
	canLower: boolean;
};
/** What a title's own page needs. */
export type TitleView = CardView & { seasons: Season[]; sharing: Record<string, number> };

export function tabOf(t: Pick<Title, 'state'>): Tab {
	if (t.state.kind === 'attention') return 'attention';
	return t.state.kind === 'ready' || t.state.code === 'filed-unchecked' ? 'ready' : 'moving';
}

/** The tab asked for, or else the most useful one with something in it. */
export const pickTab = (asked: string | null, counts: Record<Tab, number>): Tab =>
	TABS.find((t) => t === asked) ?? TABS.find((t) => counts[t]) ?? 'attention';

const LABELS: Record<string, string> = {
	approval: 'Needs approval', notsent: 'Not sent', notinarr: 'Missing', unmonitored: 'Not looking', unreleased: 'Not out yet',
	notfound: 'Not found', searching: 'Searching', starting: 'Starting', queued: 'Queued', delay: 'Waiting', downloading: 'Downloading',
	stalled: 'Stalled', paused: 'Paused', fake: 'Fake file', failed: 'Failed', novideo: 'No video', cantfile: 'Needs import',
	importing: 'Importing', filed: 'Not in Jellyfin', ready: 'Ready', none: 'Nothing yet'
};
const KINDS: Record<Kind, string> = { attention: 'Problem', moving: 'On its way', waiting: 'Waiting', unknown: "Can't check", ready: 'Ready' };

export function labelOf(s: State): string {
	return s.progress !== undefined ? `${s.progress}%` : (LABELS[s.code] ?? KINDS[s.kind]);
}

export function viewCard({ items, arrId, ...t }: Title): CardView {
	return {
		...t,
		tab: tabOf(t),
		total: items.length,
		single: items.length === 1 && items[0].season === undefined ? items[0] : undefined,
		label: labelOf(t.state),
		canLower: !!arrId && !t.lowered && items.some((i) => i.state.code === 'notfound')
	};
}

export function viewTitle(t: Title): TitleView {
	const card = viewCard(t);
	const seasons = card.single
		? []
		: [...Map.groupBy(t.items, (i) => i.season ?? 0)].map(([season, list]) => {
				const ready = list.filter((i) => i.state.kind === 'ready').length;
				return { season, ready, total: list.length, items: ready === list.length ? [] : list };
			});
	// How many episodes are in each download, so nobody is surprised when a box set goes.
	const sharing: Record<string, number> = {};
	for (const i of t.items) if (i.downloadId) sharing[i.downloadId] = (sharing[i.downloadId] ?? 0) + 1;
	return { ...card, seasons: seasons.reverse(), sharing };
}

export function countTabs(titles: Title[]): Record<Tab, number> {
	const counts: Record<Tab, number> = { attention: 0, moving: 0, ready: 0 };
	for (const t of titles) counts[tabOf(t)]++;
	return counts;
}

export function viewCards(s: Snapshot): CardView[] {
	let ready = 0;
	return s.titles.map(viewCard).filter((t) => t.tab !== 'ready' || ++ready <= MAX_READY);
}

/**
 * Where to open an app from a phone. Curatum reaches the apps through Docker's own address,
 * which phones can't use, so this swaps in the address Curatum itself was opened on.
 */
export function publicUrl(appUrl: string, pageHost: string): string | undefined {
	try {
		const u = new URL(appUrl);
		if (!/^https?:$/.test(u.protocol)) return undefined;
		if (/^(172\.1[6-9]\.|172\.2\d\.|172\.3[01]\.|127\.|localhost$|host\.docker\.internal$)/.test(u.hostname) || !u.hostname.includes('.'))
			u.hostname = pageHost;
		return u.origin + u.pathname.replace(/\/+$/, '');
	} catch {
		return undefined;
	}
}

export function linkFor(open: AppId, base: string | undefined, t: Pick<Title, 'slug' | 'type'>, queue = false): string | undefined {
	if (!base) return undefined;
	if (open === 'seerr') return `${base}/requests`;
	if (queue && (open === 'sonarr' || open === 'radarr')) return `${base}/activity/queue`;
	if (open === 'sonarr' && t.slug) return `${base}/series/${encodeURIComponent(t.slug)}`;
	if (open === 'radarr' && t.slug) return `${base}/movie/${encodeURIComponent(t.slug)}`;
	return base;
}
