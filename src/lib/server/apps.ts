// Talks to each app on the NAS. Errors are turned into plain English and never include keys.

import { getApp, type AppConfig } from '#lib/server/db.ts';
import type { ArrCommand } from '#lib/tracker.ts';
import type { Episode, ImportCandidate, JellyfinItem, Movie, NewQualityProfile, QualityProfile, QueueRecord, SeerrDetails, SeerrRequest, Series, Torrent } from '#lib/raw.ts';
import { APP_NAMES, type AppId } from '#lib/types.ts';

const TIMEOUT = 10_000;

export class AppError extends Error {}
/** The app hasn't been set up in Settings yet. */
export class NotSetUp extends AppError {}

function configured(id: AppId): AppConfig {
	const c = getApp(id);
	if (!c.secret) throw new NotSetUp('Not set up yet');
	return c;
}

async function send(id: AppId, path: string, init: RequestInit & { timeout?: number } = {}): Promise<Response> {
	const { timeout = TIMEOUT, ...rest } = init;
	let res: Response;
	try {
		// Redirects aren't followed, so keys can't be passed on to somewhere else.
		res = await fetch(getApp(id).url.replace(/\/+$/, '') + path, { ...rest, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
	} catch (e) {
		throw new AppError(e instanceof Error && e.name === 'TimeoutError' ? 'Took too long to answer' : 'Not answering. Is it running, and is the address right?');
	}
	if (res.status === 401 || res.status === 403)
		throw new AppError(id === 'qbittorrent' ? 'The username or password was refused' : 'The key was refused');
	if (res.status >= 300 && res.status < 400) throw new AppError('The address looks wrong (it points somewhere else)');
	if (!res.ok) throw new AppError(`${APP_NAMES[id]} replied with an error (${res.status})`);
	return res;
}

async function json<T>(id: AppId, path: string, init?: RequestInit & { timeout?: number }): Promise<T> {
	const c = configured(id);
	const headers: Record<string, string> =
		id === 'jellyfin' ? { Authorization: `MediaBrowser Token="${c.secret}"` } : { 'X-Api-Key': c.secret };
	if (init?.body) headers['Content-Type'] = 'application/json';
	const res = await send(id, path, { ...init, headers });
	const body = await res.text().catch(() => {
		throw new AppError('Stopped answering part way through');
	});
	if (!body) return undefined as T;
	try {
		return JSON.parse(body) as T;
	} catch {
		throw new AppError(`That address answers, but it doesn't look like ${APP_NAMES[id]}`);
	}
}

/** Sonarr and Radarr share most of their addresses. */
export type Arr = 'sonarr' | 'radarr';

export const arr = {
	async queue(id: Arr): Promise<QueueRecord[]> {
		const out: QueueRecord[] = [];
		for (let page = 1; page <= 20; page++) {
			const r = await json<{ totalRecords: number; records: QueueRecord[] }>(id, `/api/v3/queue?page=${page}&pageSize=500`);
			out.push(...r.records);
			if (!r.records.length || out.length >= r.totalRecords) break;
		}
		return out;
	},
	series: () => json<Series[]>('sonarr', '/api/v3/series'),
	episodes: (seriesId: number) => json<Episode[]>('sonarr', `/api/v3/episode?seriesId=${seriesId}&includeEpisodeFile=true`),
	movies: () => json<Movie[]>('radarr', '/api/v3/movie'),
	profiles: (id: Arr) => json<QualityProfile[]>(id, '/api/v3/qualityprofile'),
	addProfile: (id: Arr, profile: NewQualityProfile) =>
		json<QualityProfile>(id, '/api/v3/qualityprofile', { method: 'POST', body: JSON.stringify(profile) }),
	/** Changes the quality rules for one title and nothing else about it. */
	setProfile: (id: Arr, titleId: number, qualityProfileId: number) =>
		json<unknown>(id, `/api/v3/${id === 'radarr' ? 'movie' : 'series'}/editor`, {
			method: 'PUT',
			body: JSON.stringify({ [id === 'radarr' ? 'movieIds' : 'seriesIds']: [titleId], qualityProfileId })
		}),
	async freeBytes(id: Arr): Promise<number | undefined> {
		const folders = await json<{ freeSpace?: number }[]>(id, '/api/v3/rootfolder');
		const free = folders.map((f) => f.freeSpace).filter((n): n is number => typeof n === 'number');
		return free.length ? Math.min(...free) : undefined;
	},
	async warnings(id: Arr | 'prowlarr'): Promise<string[]> {
		const list = await json<{ type: string; source: string; message: string }[]>(id, `/api/${id === 'prowlarr' ? 'v1' : 'v3'}/health`);
		return list.filter((h) => ['warning', 'error'].includes(h.type.toLowerCase()) && h.source !== 'UpdateCheck').map((h) => h.message);
	},
	command: (id: Arr, command: ArrCommand) => json<unknown>(id, '/api/v3/command', { method: 'POST', body: JSON.stringify(command) }),
	/** The files inside a finished download. Slow for big ones, as the app reads each file. */
	filesIn: (id: Arr, downloadId: string) =>
		json<ImportCandidate[]>(id, `/api/v3/manualimport?${new URLSearchParams({ downloadId, filterExistingFiles: 'true' })}`, { timeout: 60_000 }),
	/** The IDs of every download this title has ever used, which match torrents in qBittorrent. */
	async pastDownloads(id: Arr, titleId: number): Promise<string[]> {
		const list = await json<{ downloadId?: string }[]>(id, id === 'radarr' ? `/api/v3/history/movie?movieId=${titleId}` : `/api/v3/history/series?seriesId=${titleId}`);
		return [...new Set(list.map((h) => h.downloadId).filter((d): d is string => !!d))];
	},
	/** Deletes an unfinished download without looking for another. */
	dropDownload: (id: Arr, queueId: number) =>
		json<unknown>(id, `/api/v3/queue/${queueId}?removeFromClient=true&blocklist=false&skipRedownload=true`, { method: 'DELETE' }),
	/** Takes a title out completely, and stops automatic lists adding it back. It can still be requested again. */
	remove: (id: Arr, titleId: number, deleteFiles: boolean) =>
		json<unknown>(id, id === 'radarr' ? `/api/v3/movie/${titleId}?deleteFiles=${deleteFiles}&addImportExclusion=true` : `/api/v3/series/${titleId}?deleteFiles=${deleteFiles}&addImportListExclusion=true`, { method: 'DELETE', timeout: 60_000 }),
	stopLooking: (episodeIds: number[]) =>
		json<unknown>('sonarr', '/api/v3/episode/monitor', { method: 'PUT', body: JSON.stringify({ episodeIds, monitored: false }) }),
	/** Deletes the download, and stops that copy being picked again. The search is started separately. */
	blockDownload: (id: Arr, queueId: number) =>
		json<unknown>(id, `/api/v3/queue/${queueId}?removeFromClient=true&blocklist=true&skipRedownload=true`, { method: 'DELETE' })
};

export const seerr = {
	async requests(): Promise<SeerrRequest[]> {
		const out: SeerrRequest[] = [];
		for (let skip = 0; skip < 1000; skip += 100) {
			const r = await json<{ results: SeerrRequest[] }>('seerr', `/api/v1/request?take=100&skip=${skip}&sort=added&filter=all`);
			out.push(...r.results);
			if (r.results.length < 100) break;
		}
		return out;
	},
	removeRequest: (id: number) => json<unknown>('seerr', `/api/v1/request/${id}`, { method: 'DELETE' }),
	/** Makes Seerr forget it, so it can be requested again one day. */
	forget: (mediaId: number) => json<unknown>('seerr', `/api/v1/media/${mediaId}`, { method: 'DELETE' }),
	async details(type: 'movie' | 'tv', tmdbId: number): Promise<SeerrDetails> {
		const d = await json<{ title?: string; name?: string; releaseDate?: string; firstAirDate?: string; posterPath?: string; backdropPath?: string }>('seerr', `/api/v1/${type}/${tmdbId}`);
		return {
			name: d.title ?? d.name ?? 'Unknown title',
			year: Number((d.releaseDate ?? d.firstAirDate ?? '').slice(0, 4)) || undefined,
			poster: d.posterPath ? `https://image.tmdb.org/t/p/w342${d.posterPath}` : undefined,
			backdrop: d.backdropPath ? `https://image.tmdb.org/t/p/w780${d.backdropPath}` : undefined
		};
	}
};

export const jellyfin = {
	async items(types: string, parentId?: string): Promise<JellyfinItem[]> {
		const q = new URLSearchParams({
			Recursive: 'true', IncludeItemTypes: types, Fields: 'ProviderIds,Path', EnableImages: 'false',
			// Otherwise films in a series are swapped for one "collection" and look like they're missing.
			CollapseBoxSetItems: 'false'
		});
		if (parentId) q.set('ParentId', parentId);
		return (await json<{ Items: JellyfinItem[] }>('jellyfin', `/Items?${q}`)).Items;
	},
	rescan: () => json<unknown>('jellyfin', '/Library/Refresh', { method: 'POST' })
};

// qBittorrent uses a sign-in rather than a key. It locks you out after a few wrong
// passwords, so a refused one isn't tried again until it's changed in Settings, or an hour passes.
let cookie: { login: string; value: string } | undefined;
let refused: { login: string; at: number } | undefined;

async function qbitSignIn(login: string, c: AppConfig): Promise<string> {
	if (refused?.login === login && Date.now() - refused.at < 3_600_000) throw new AppError('The username or password was refused');
	try {
		const res = await send('qbittorrent', '/api/v2/auth/login', {
			method: 'POST',
			headers: { Referer: c.url },
			body: new URLSearchParams({ username: c.username, password: c.secret })
		});
		const sid = res.headers.getSetCookie().map((s) => s.split(';')[0]).join('; ');
		// A wrong password gets a normal reply saying "Fails."
		if ((await res.text()).startsWith('Fails')) throw new AppError('The username or password was refused');
		cookie = { login, value: sid };
		return sid;
	} catch (e) {
		if (e instanceof AppError && e.message.includes('refused')) refused = { login, at: Date.now() };
		throw e;
	}
}

export const qbittorrent = {
	async torrents(): Promise<Torrent[]> {
		return qbit(async (res) => {
			try {
				return (await res.json()) as Torrent[];
			} catch {
				throw new AppError("That address answers, but it doesn't look like qBittorrent");
			}
		}, '/api/v2/torrents/info');
	},
	/** Removes torrents along with their downloaded files. */
	remove: (hashes: string[]) =>
		qbit(async () => {}, '/api/v2/torrents/delete', { method: 'POST', body: new URLSearchParams({ hashes: hashes.join('|'), deleteFiles: 'true' }) })
};

/** Asks qBittorrent something, signing in first if needed. */
async function qbit<T>(read: (res: Response) => Promise<T>, path: string, init: RequestInit = {}): Promise<T> {
	const c = configured('qbittorrent');
	const login = JSON.stringify(c);
	const ask = async (sid: string) => read(await send('qbittorrent', path, { ...init, headers: { Cookie: sid, Referer: c.url } }));
	if (cookie?.login === login) {
		try {
			return await ask(cookie.value);
		} catch (e) {
			if (!(e instanceof AppError && e.message.includes('refused'))) throw e;
			cookie = undefined; // the sign-in ran out, so sign in again below
		}
	}
	return ask(await qbitSignIn(login, c));
}

/** Forget a refused password, so saving Settings always tries again. */
export function resetSignIns(): void {
	cookie = undefined;
	refused = undefined;
}
