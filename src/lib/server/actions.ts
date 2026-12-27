// The buttons. Each one checks the live situation before doing anything.

import { createHash } from 'node:crypto';
import { AppError, arr, jellyfin, type Arr } from '#lib/server/apps.ts';
import { addEvent } from '#lib/server/db.ts';
import { getSnapshot, noteAsked, refreshAfterChange } from '#lib/server/snapshot.ts';
import { planImport, searchCommands, type ImportPlan } from '#lib/tracker.ts';
import type { ImportFile, Item, Title } from '#lib/types.ts';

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
	noteAsked(items.filter((i) => i.state.code === 'notfound').map((i) => i.key));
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
		noteAsked(title.items.filter((i) => i.downloadId === downloadId).map((i) => i.key));
	} catch {
		throw new AppError('The bad copy was removed, but the new search didn\'t start. Press "Search again" in a minute.');
	} finally {
		await refreshAfterChange().catch(() => {});
	}
	return 'That copy is gone and blocked. Looking for a different one now.';
}

/** What's in a finished download and where it would go, going by the live queue. */
async function lookInside(titleKey: string, itemKey: string): Promise<{ title: Title; app: Arr; downloadId: string; items: Item[]; files: ImportPlan['files']; seen: string }> {
	const { title, items, app } = await find(titleKey, itemKey);
	const { downloadId, state } = items[0];
	if (state.action !== 'import' || !downloadId) throw new AppError("That download doesn't need importing any more.");
	const live = (await arr.queue(app)).filter((q) => q.downloadId === downloadId);
	if (!live.length) throw new AppError('That download has already gone. Refresh to see the latest.');
	if (live.some((q) => /^import(ing|ed)$/i.test(q.trackedDownloadState ?? ''))) throw new AppError('That download is already being moved into your library.');

	const wanted = title.items.filter((i) => i.downloadId === downloadId && i.state.code === 'cantfile');
	const { problem, files } = planImport(await arr.filesIn(app, downloadId), title, wanted);
	if (problem) throw new AppError(problem);
	// Ties the "yes" to exactly the files that were shown.
	const seen = createHash('sha256').update(JSON.stringify(files.map((f) => [f.candidate.path, f.candidate.size, f.episodeIds]))).digest('hex');
	const going = new Set(files.flatMap((f) => f.episodeIds));
	return { title, app, downloadId, files, seen, items: title.type === 'film' ? wanted : wanted.filter((i) => going.has(i.arrId!)) };
}

export async function previewImport(titleKey: string, itemKey: string): Promise<{ files: ImportFile[]; seen: string }> {
	const { files, seen } = await lookInside(titleKey, itemKey);
	return { files: files.map((f) => f.view), seen };
}

/** Moves a finished download into the library, once someone has seen what's in it. */
export async function importFiles(titleKey: string, itemKey: string, agreedTo: string): Promise<string> {
	const { title, app, downloadId, items, files, seen } = await lookInside(titleKey, itemKey);
	if (seen !== agreedTo) throw new AppError('The files have changed since you looked. Press Import to check them again.');
	// Never replace anything: check the library again right before asking.
	const already = app === 'radarr'
		? (await arr.movies()).some((m) => m.id === title.arrId && m.hasFile)
		: (await arr.episodes(title.arrId!)).some((e) => e.hasFile && files.some((f) => f.episodeIds.includes(e.id)));
	if (already) throw new AppError('Your library already has this, so nothing was changed.');

	await arr.command(app, {
		name: 'ManualImport',
		importMode: 'auto', // copies rather than moves if it's still being shared
		files: files.map(({ candidate: c, episodeIds }) => ({
			path: c.path,
			folderName: c.folderName,
			quality: c.quality,
			languages: c.languages,
			releaseGroup: c.releaseGroup,
			indexerFlags: c.indexerFlags ?? 0,
			downloadId,
			...(app === 'radarr' ? { movieId: title.arrId } : { seriesId: title.arrId, episodeIds, releaseType: c.releaseType })
		}))
	});
	addEvent(title.key, items.length === 1 ? items[0].label : title.name, 'You asked for it to be imported');
	noteAsked(items.map((i) => i.key));
	await refreshAfterChange().catch(() => {});
	return "Moving it into your library now. If it's still not there in a few minutes, it'll come back under Needs attention.";
}

export async function rescan(): Promise<string> {
	await jellyfin.rescan();
	return 'Jellyfin is looking for new files. Give it a few minutes.';
}
