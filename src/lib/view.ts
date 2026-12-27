// Trims the full picture down to what the tracking screen needs.

import type { AppId, Item, Snapshot, Title } from '#lib/types.ts';

export type Tab = 'attention' | 'moving' | 'ready';
const MAX_READY = 100;

export interface Season {
	season: number;
	ready: number;
	/** Empty when the whole season is ready, as there's nothing to say about each one. */
	items: Item[];
}
export type TitleView = Omit<Title, 'items' | 'arrId'> & { tab: Tab; total: number; single?: Item; seasons: Season[]; sharing: Record<string, number>; canLower: boolean };

export function tabOf(t: Title): Tab {
	if (t.state.kind === 'attention') return 'attention';
	return t.state.kind === 'ready' || t.state.code === 'filed-unchecked' ? 'ready' : 'moving';
}

export function viewTitle({ items, arrId, ...t }: Title): TitleView {
	const single = items.length === 1 && items[0].season === undefined ? items[0] : undefined;
	const seasons = single
		? []
		: [...Map.groupBy(items, (i) => i.season ?? 0)].map(([season, list]) => {
				const ready = list.filter((i) => i.state.kind === 'ready').length;
				return { season, ready, items: ready === list.length ? [] : list };
			});
	// How many episodes are in each download, so nobody is surprised when a box set goes.
	const sharing: Record<string, number> = {};
	for (const i of items) if (i.downloadId) sharing[i.downloadId] = (sharing[i.downloadId] ?? 0) + 1;
	return { ...t, tab: tabOf({ ...t, items }), total: items.length, single, seasons: seasons.reverse(), sharing, canLower: !!arrId && !t.lowered && items.some((i) => i.state.code === 'notfound') };
}

export function viewTitles(s: Snapshot): { titles: TitleView[]; counts: Record<Tab, number> } {
	const counts: Record<Tab, number> = { attention: 0, moving: 0, ready: 0 };
	const titles: TitleView[] = [];
	for (const t of s.titles) {
		const v = viewTitle(t);
		if (++counts[v.tab] > MAX_READY && v.tab === 'ready') continue;
		titles.push(v);
	}
	return { titles, counts };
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
