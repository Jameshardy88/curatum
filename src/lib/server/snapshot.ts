// Collects everything from the apps and keeps the latest result in memory.
// If one app is down, the rest still work and its titles say what couldn't be checked.

import { AppError, NotSetUp, arr, jellyfin, qbittorrent, seerr } from '#lib/server/apps.ts';
import { recordStates } from '#lib/server/db.ts';
import { announce } from '#lib/server/push.ts';
import type { Episode, JellyfinItem, Raw, SeerrDetails, Series } from '#lib/raw.ts';
import { buildTitles, episodeInJellyfin, finishTitles, hideKeys, jellyfinMatches, plainWarning, seriesInScope, sitesInTrouble } from '#lib/tracker.ts';
import type { AppHealth, AppId, Snapshot } from '#lib/types.ts';

const FRESH = 25_000;
const CACHE = 10 * 60_000;

const details = new Map<string, SeerrDetails>();
// Episode lists rarely change, so finished shows aren't asked about every time.
const episodeCache = new Map<number, { stamp: string; at: number; list: Episode[] }>();
const jellyfinCache = new Map<number, { stamp: string; at: number; list: JellyfinItem[] }>();

// When someone last pressed Search again or Import, by item.
const asked = new Map<string, string>();
export const noteAsked = (itemKeys: string[]) => itemKeys.forEach((k) => asked.set(k, new Date().toISOString()));

async function eachOf<T>(list: T[], work: (t: T) => Promise<void>, atOnce = 6): Promise<void> {
	const todo = [...list];
	await Promise.all(
		Array.from({ length: atOnce }, async () => {
			for (let t = todo.shift(); t !== undefined; t = todo.shift()) await work(t);
		})
	);
}

const stampOf = (s: Series) => JSON.stringify([s.statistics?.episodeFileCount, s.statistics?.episodeCount, s.nextAiring, s.monitored]);

async function getEpisodes(s: Series): Promise<Episode[]> {
	const stamp = stampOf(s);
	const hit = episodeCache.get(s.id);
	if (hit && hit.stamp === stamp && Date.now() - hit.at < CACHE) return hit.list;
	const list = await arr.episodes(s.id);
	episodeCache.set(s.id, { stamp, at: Date.now(), list });
	return list;
}

async function getJellyfinEpisodes(s: Series, shows: JellyfinItem[], episodes: Episode[]): Promise<JellyfinItem[]> {
	const stamp = stampOf(s);
	const hit = jellyfinCache.get(s.id);
	if (hit && hit.stamp === stamp && Date.now() - hit.at < CACHE) return hit.list;
	const list = (await Promise.all(jellyfinMatches(shows, s).map((j) => jellyfin.items('Episode', j.Id)))).flat();
	// Only remember it once everything has turned up. Until then, keep looking.
	if (episodes.every((e) => !e.hasFile || episodeInJellyfin(e, list))) jellyfinCache.set(s.id, { stamp, at: Date.now(), list });
	return list;
}

async function collect(): Promise<Snapshot> {
	const now = new Date();
	const health = Object.fromEntries(
		(['seerr', 'prowlarr', 'sonarr', 'radarr', 'qbittorrent', 'jellyfin'] as AppId[]).map((id) => [id, { id, status: 'ok', warnings: [] }])
	) as unknown as Record<AppId, AppHealth>;

	/** Run something for an app. If it fails, note that against the app and carry on. */
	async function attempt<T>(id: AppId, work: () => Promise<T>): Promise<T | undefined> {
		try {
			return await work();
		} catch (e) {
			if (!(e instanceof AppError)) console.error(`Problem reading ${id}:`, e instanceof Error ? hideKeys(e.message) : 'unknown');
			health[id].status = e instanceof NotSetUp ? 'unset' : 'down';
			health[id].message = e instanceof AppError ? e.message : 'Sent something unexpected';
			return undefined;
		}
	}
	const warn = (id: 'sonarr' | 'radarr' | 'prowlarr') =>
		attempt(id, async () => {
			health[id].warnings = (await arr.warnings(id)).map(hideKeys);
		});

	const [requests, tv, films, torrents, library, free] = await Promise.all([
		attempt('seerr', seerr.requests),
		attempt('sonarr', async () => {
			const [series, queue, profiles] = await Promise.all([arr.series(), arr.queue('sonarr'), arr.profiles('sonarr')]);
			return { series, queue, profiles };
		}),
		attempt('radarr', async () => {
			const [movies, queue, profiles] = await Promise.all([arr.movies(), arr.queue('radarr'), arr.profiles('radarr')]);
			return { movies, queue, profiles };
		}),
		attempt('qbittorrent', qbittorrent.torrents),
		attempt('jellyfin', async () => {
			const [films, shows] = await Promise.all([jellyfin.items('Movie'), jellyfin.items('Series')]);
			return { films, shows };
		}),
		Promise.all([attempt('sonarr', () => arr.freeBytes('sonarr')), attempt('radarr', () => arr.freeBytes('radarr'))]),
		warn('sonarr'),
		warn('radarr'),
		warn('prowlarr')
	]);

	const raw: Raw = {
		requests, details: {}, episodes: {}, jellyfinEpisodes: {}, torrents,
		series: tv?.series, tvQueue: tv?.queue ?? [], tvProfiles: tv?.profiles,
		movies: films?.movies, filmQueue: films?.queue ?? [], filmProfiles: films?.profiles,
		jellyfinFilms: library?.films, jellyfinShows: library?.shows
	};

	const shows = seriesInScope(raw, now);
	const haveEpisodes = await attempt('sonarr', async () => {
		await eachOf(shows, async (s) => void (raw.episodes[s.id] = await getEpisodes(s)));
		return true;
	});
	if (!haveEpisodes) raw.series = undefined;
	else if (library)
		await attempt('jellyfin', () =>
			eachOf(shows, async (s) => void (raw.jellyfinEpisodes[s.id] = await getJellyfinEpisodes(s, library.shows, raw.episodes[s.id])))
		);

	// Requests that aren't in Sonarr or Radarr only come with an ID, so look up their names.
	const known = { movie: new Set(raw.movies?.map((m) => m.tmdbId)), tv: new Set(raw.series?.map((s) => s.tmdbId)) };
	const nameless = (requests ?? []).filter((r) => r.status !== 3 && r.media?.tmdbId && !known[r.type].has(r.media.tmdbId));
	const wanted = [...new Set(nameless.map((r) => `${r.type}:${r.media!.tmdbId}`))].filter((k) => !details.has(k));
	await eachOf(wanted, async (k) => {
		const [type, id] = k.split(':');
		// A missing name isn't worth calling Seerr broken over.
		const d = await seerr.details(type as 'movie' | 'tv', Number(id)).catch(() => undefined);
		if (d) details.set(k, d);
	});
	raw.details = Object.fromEntries(details);

	const built = buildTitles(raw, now);
	const { since, arrived } = recordStates(built.flatMap((t) => t.items.map((item) => ({ titleKey: t.key, item }))), now.toISOString());

	const titles = finishTitles(built, (k) => since.get(k), now, (k) => asked.get(k), sitesInTrouble(Object.values(health).flatMap((h) => h.warnings)));
	// Nobody waits for this. A phone that can't be reached mustn't hold anything up.
	announce(titles, arrived, now).catch((e) => console.error('Notifications failed:', e instanceof Error ? e.message : 'unknown'));

	for (const h of Object.values(health)) if (h.status === 'ok' && h.warnings.length) h.status = 'warning';
	const freeKnown = free.filter((n): n is number => n !== undefined);
	return {
		at: now.toISOString(),
		titles,
		health: Object.values(health).map((h) => ({ ...h, warnings: h.warnings.map(plainWarning) })),
		freeBytes: freeKnown.length ? Math.min(...freeKnown) : undefined
	};
}

let latest: Snapshot | undefined;
let running: Promise<Snapshot> | undefined;

/** Ask all the apps again now. Several people looking at once share one round of questions. */
export function refresh(): Promise<Snapshot> {
	running ??= collect()
		.then((s) => (latest = s))
		.finally(() => (running = undefined));
	return running;
}

/** After changing something, wait out any check already under way (it may predate the change), then check again. */
export async function refreshAfterChange(): Promise<Snapshot> {
	await running?.catch(() => {});
	return refresh();
}

/** The latest picture. Shows slightly old news rather than keeping anyone waiting on a slow app. */
export async function getSnapshot(): Promise<Snapshot> {
	if (latest && Date.now() - Date.parse(latest.at) < FRESH) return latest;
	const next = refresh();
	if (!latest) return next;
	const old = latest;
	next.catch(() => {});
	return Promise.race([next.catch(() => old), new Promise<Snapshot>((r) => setTimeout(() => r(old), 1500))]);
}

let timer: ReturnType<typeof setInterval> | undefined;
/** Keep checking when nobody is looking, so the history has no gaps. */
export function startWatching(): void {
	timer ??= setInterval(() => refresh().catch((e) => console.error('Check failed:', e instanceof Error ? e.message : e)), 5 * 60_000);
	timer.unref();
}
