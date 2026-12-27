// The buttons. Each one checks the live situation before doing anything.

import { createHash } from 'node:crypto';
import { AppError, NotSetUp, arr, jellyfin, qbittorrent, seerr, type Arr } from '#lib/server/apps.ts';
import { addEvent, forgetTitle } from '#lib/server/db.ts';
import { getSnapshot, noteAsked, refreshAfterChange } from '#lib/server/snapshot.ts';
import { isLowered, lowerProfile, loweredName, normalName } from '#lib/quality.ts';
import { planImport, requestMatches, searchCommands, type ImportPlan } from '#lib/tracker.ts';
import { APP_NAMES, type AppId, type ImportFile, type Item, type Removal, type Title } from '#lib/types.ts';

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

/** Which quality rules a title is using right now. */
async function profileNow(title: Title, app: Arr) {
	const [profiles, list] = await Promise.all([arr.profiles(app), app === 'radarr' ? arr.movies() : arr.series()]);
	const id = list.find((x) => x.id === title.arrId)?.qualityProfileId;
	const current = profiles.find((p) => p.id === id);
	if (!current) throw new AppError("Couldn't find the quality settings for this one.");
	return { profiles, current };
}

/** Accepts a lower picture quality for this title only, then searches again. */
export async function lowerQuality(titleKey: string): Promise<string> {
	const { title, items, app } = await find(titleKey);
	const { profiles, current } = await profileNow(title, app);
	if (!isLowered(profiles, current.id)) {
		const lower = lowerProfile(current);
		if (!lower) throw new AppError("This already accepts lower quality, so that isn't what's stopping it. There may just be no copies about.");
		const target = profiles.find((p) => p.name === loweredName(current)) ?? (await arr.addProfile(app, lower));
		await arr.setProfile(app, title.arrId!, target.id);
		addEvent(title.key, title.name, 'You said lower quality is fine');
	}
	const commands = searchCommands(title, items);
	try {
		for (const c of commands) await arr.command(app, c);
		noteAsked(items.filter((i) => i.state.code === 'notfound').map((i) => i.key));
	} catch {
		throw new AppError('Lower quality is now allowed, but the search didn\'t start. Press "Search again" in a minute.');
	} finally {
		await refreshAfterChange().catch(() => {});
	}
	return 'Lower quality is fine for this one now. Searching again, which can take a few minutes.';
}

/** Goes back to the usual quality rules. Anything already downloaded stays. */
export async function normalQuality(titleKey: string): Promise<string> {
	const { title, app } = await find(titleKey);
	const { profiles, current } = await profileNow(title, app);
	if (isLowered(profiles, current.id)) {
		const usual = profiles.find((p) => p.name === normalName(current));
		if (!usual) throw new AppError(`The usual quality setting (${normalName(current)}) has gone. Choose one in ${app === 'radarr' ? 'Radarr' : 'Sonarr'}.`);
		await arr.setProfile(app, title.arrId!, usual.id);
		addEvent(title.key, title.name, 'You went back to normal quality');
		await refreshAfterChange().catch(() => {});
	}
	return 'Back to normal quality. Anything already downloaded stays.';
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

/** Everything the apps hold on a title right now. Only looks. If any app can't be checked, it stops here. */
async function everythingAbout(titleKey: string) {
	const { title, items, app } = await find(titleKey);
	const id = title.arrId;
	async function check<T>(name: AppId, work: () => Promise<T>, empty: T): Promise<T> {
		try {
			return await work();
		} catch (e) {
			if (e instanceof NotSetUp) return empty;
			if (e instanceof AppError) throw new AppError(`Nothing was removed, as ${APP_NAMES[name]} couldn't be checked. ${e.message}.`);
			throw e;
		}
	}
	const [allRequests, queue, movies, series, episodes, past, torrents] = await Promise.all([
		check('seerr', seerr.requests, []),
		check(app, () => arr.queue(app), []),
		check(app, async () => (id && app === 'radarr' ? arr.movies() : []), []),
		check(app, async () => (id && app === 'sonarr' ? arr.series() : []), []),
		check(app, async () => (id && app === 'sonarr' ? arr.episodes(id) : []), []),
		check(app, async () => (id ? arr.pastDownloads(app, id) : []), []),
		check('qbittorrent', qbittorrent.torrents, [])
	]);
	const live = app === 'radarr' ? movies.find((m) => m.id === id) : series.find((s) => s.id === id);
	if (id && !live) throw new AppError('That has already gone. Refresh to see the latest.');

	const tmdb = titleKey.match(/^(?:film|tv):(\d+)$/)?.[1];
	const requests = allRequests.filter(
		(r) => r.type === (title.type === 'film' ? 'movie' : 'tv') && ((live && requestMatches(r, live)) || (!!tmdb && r.media?.tmdbId === Number(tmdb)))
	);
	const isOurs = (q: (typeof queue)[number]) => !!id && (app === 'radarr' ? q.movieId : q.seriesId) === id;
	const mine = queue.filter(isOurs);
	if (mine.some((q) => /^importing$/i.test(q.trackedDownloadState ?? '')))
		throw new AppError('Part of this is being moved into your library right now. Try again in a few minutes.');
	// Some downloads hold several films. Leave those alone if another title is still waiting on them.
	const shared = new Set(queue.filter((q) => !isOurs(q)).map((q) => q.downloadId));
	// One download can have a line for every episode, so take one line from each.
	const downloads = [...Map.groupBy(mine.filter((q) => !shared.has(q.downloadId)), (q) => q.downloadId ?? String(q.id)).values()];
	const hashes = new Set(past.filter((d) => !shared.has(d)).map((d) => d.toLowerCase()));
	return {
		title, items, app, requests, downloads, episodes,
		files: app === 'radarr' ? movies.filter((m) => m.id === id && m.hasFile).length : episodes.filter((e) => e.hasFile).length,
		torrents: torrents.filter((t) => hashes.has(t.hash.toLowerCase()) || (!!t.infohash_v1 && hashes.has(t.infohash_v1.toLowerCase())))
	};
}

export async function previewRemoval(titleKey: string): Promise<Removal> {
	const { app, files, downloads, requests, episodes } = await everythingAbout(titleKey);
	return { files, downloads: downloads.length, requests: requests.length, canKeep: app === 'sonarr' && files > 0 && episodes.some((e) => !e.hasFile) };
}

/**
 * Takes a title out of every app. With `keep`, finished episodes stay and only the missing ones are given up on.
 * `agreedFiles` is how many library files the person was told about, so nothing extra is ever deleted.
 */
export async function removeTitle(titleKey: string, keep: boolean, agreedFiles: number): Promise<string> {
	const { title, items, app, requests, downloads, torrents, files, episodes } = await everythingAbout(titleKey);
	if (files !== agreedFiles) throw new AppError('Your library has changed since you looked, so nothing was removed. Press Remove to check again.');
	if (keep && (app !== 'sonarr' || !files)) throw new AppError("There's nothing finished to keep for this one.");

	const have = new Set(episodes.filter((e) => e.hasFile).map((e) => e.id));
	const now = Date.now();
	try {
		for (const lines of downloads) if (!keep || !lines.some((q) => have.has(q.episodeId!))) await arr.dropDownload(app, lines[0].id);
		if (!keep && torrents.length) await qbittorrent.remove(torrents.map((t) => t.hash));
		if (keep) {
			// Episodes that aren't out yet are still wanted.
			const missing = episodes.filter((e) => !e.hasFile && e.monitored && !!e.airDateUtc && Date.parse(e.airDateUtc) <= now).map((e) => e.id);
			if (missing.length) await arr.stopLooking(missing);
		}
		for (const r of requests) await seerr.removeRequest(r.id);
		if (!keep) for (const id of new Set(requests.map((r) => r.media?.id).filter((n): n is number => !!n))) await seerr.forget(id);
		// Only touch the folder when there are finished files the person agreed to lose.
		if (!keep && title.arrId) await arr.remove(app, title.arrId, files > 0);
	} catch (e) {
		if (!(e instanceof AppError)) throw e;
		throw new AppError(`Only part of this was removed, as something stopped answering. Press Remove again in a minute. (${e.message})`);
	} finally {
		await refreshAfterChange().catch(() => {});
	}
	if (keep) {
		addEvent(title.key, title.name, 'You stopped looking for the missing episodes');
		return `Stopped looking for the rest of ${title.name}. The episodes you have are still there.`;
	}
	forgetTitle(title.key, items.map((i) => i.key));
	if (files) await jellyfin.rescan().catch(() => {});
	return `${title.name} has been removed.${files ? ' Jellyfin may take a few minutes to catch up.' : ''}`;
}

export async function rescan(): Promise<string> {
	await jellyfin.rescan();
	return 'Jellyfin is looking for new files. Give it a few minutes.';
}
