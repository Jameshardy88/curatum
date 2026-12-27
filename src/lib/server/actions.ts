// The three buttons. Each one checks the live situation before doing anything.

import { AppError, arr, jellyfin, type Arr } from '#lib/server/apps.ts';
import { addEvent } from '#lib/server/db.ts';
import { getSnapshot, noteSearch, refreshAfterChange } from '#lib/server/snapshot.ts';
import { searchCommands } from '#lib/tracker.ts';
import type { Item, Title } from '#lib/types.ts';

async function find(titleKey: string, itemKey?: string): Promise<{ title: Title; items: Item[]; app: Arr }> {
	const title = (await getSnapshot()).titles.find((t) => t.key === titleKey);
	const items = title?.items.filter((i) => !itemKey || i.key === itemKey) ?? [];
	if (!title || !items.length) throw new AppError("That title isn't on the list any more.");
	return { title, items, app: title.type === 'film' ? 'radarr' : 'sonarr' };
}

export async function searchAgain(titleKey: string, itemKey?: string): Promise<string> {
	const { title, items, app } = await find(titleKey, itemKey);
	const commands = searchCommands(title, items);
	if (!commands.length) throw new AppError('Nothing here needs searching for any more.');
	for (const c of commands) await arr.command(app, c);
	addEvent(title.key, itemKey ? items[0].label : title.name, 'You asked for another search');
	noteSearch(items.filter((i) => i.state.code === 'notfound').map((i) => i.key));
	await refreshAfterChange().catch(() => {});
	return 'Searching now. It can take a few minutes for anything to appear.';
}

/** Deletes one unfinished download, blocks that copy, and looks for a different one. */
export async function tryAnother(titleKey: string, itemKey: string): Promise<string> {
	const { title, items, app } = await find(titleKey, itemKey);
	const { downloadId, label, state } = items[0];
	if (state.action !== 'another') throw new AppError("That download doesn't need replacing any more.");
	// The list on screen may be out of date, so look at the queue as it is right now.
	const live = downloadId ? (await arr.queue(app)).filter((q) => q.downloadId === downloadId) : [];
	if (!live.length) throw new AppError('That download has already gone. Refresh to see the latest.');
	if (live.some((q) => /^import(ing|ed)$/i.test(q.trackedDownloadState ?? '')))
		throw new AppError('That download is being moved into your library, so it was left alone.');

	await arr.blockDownload(app, live[0].id);
	addEvent(title.key, label, 'You asked for a different copy');
	const ids = (key: 'movieId' | 'episodeId') => [...new Set(live.map((q) => q[key]).filter((n): n is number => !!n))];
	try {
		await arr.command(app, app === 'radarr' ? { name: 'MoviesSearch', movieIds: ids('movieId') } : { name: 'EpisodeSearch', episodeIds: ids('episodeId') });
		noteSearch(title.items.filter((i) => i.downloadId === downloadId).map((i) => i.key));
	} catch {
		throw new AppError('The bad copy was removed, but the new search didn\'t start. Press "Search again" in a minute.');
	} finally {
		await refreshAfterChange().catch(() => {});
	}
	return 'That copy is gone and blocked. Looking for a different one now.';
}

export async function rescan(): Promise<string> {
	await jellyfin.rescan();
	return 'Jellyfin is looking for new files. Give it a few minutes.';
}
