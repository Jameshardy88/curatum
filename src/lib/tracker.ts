// Works out where each title has got to and why. Pure functions: no network, no database.

import { isLowered } from '#lib/quality.ts';
import type { Episode, ImportCandidate, JellyfinItem, Movie, QueueRecord, Raw, SeerrRequest, Series, Torrent } from '#lib/raw.ts';
import type { ImportFile, Item, Kind, State, Title } from '#lib/types.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Titles nobody requested are still shown for this long after being added or airing. */
const RECENT = 14 * DAY;

// ---------- Small helpers ----------

export function niceDate(iso: string, now: Date): string {
	const d = new Date(iso);
	return d.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: d.getUTCFullYear() === now.getUTCFullYear() ? undefined : 'numeric',
		timeZone: 'Europe/London'
	});
}

/** Sonarr writes time left as "1.02:03:04" (days, hours, minutes, seconds). */
export function niceTimeLeft(t: string | undefined): string | undefined {
	const m = t?.match(/^(?:(\d+)\.)?(\d+):(\d+):(\d+)/);
	if (!m) return undefined;
	const [days, hours, mins] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
	const say = (n: number, word: string) => `about ${n} ${word}${n === 1 ? '' : 's'} left`;
	if (days) return say(days, 'day');
	if (hours) return say(hours, 'hour');
	return mins ? say(mins, 'minute') : 'nearly done';
}

function niceSpeed(bytes: number): string {
	return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB/s` : `${Math.round(bytes / 1e3)} KB/s`;
}

/** App messages sometimes include web addresses with keys in. Never pass those on. */
export function hideKeys(s: string): string {
	return s.replace(/((?:api_?key|token|password|passkey)=)[^&\s"']+/gi, '$1hidden');
}

const plainName = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const fileName = (p: string | undefined) => p?.split(/[/\\]/).pop()?.toLowerCase();
const age = (iso: string | undefined, now: Date) => (iso ? now.getTime() - Date.parse(iso) : Infinity);

function artOf(images: Series['images']): Pick<Title, 'poster' | 'backdrop'> {
	const find = (type: string, size: string) => {
		const url = images?.find((i) => i.coverType === type)?.remoteUrl;
		return url?.startsWith('https://') ? url.replace('image.tmdb.org/t/p/original/', `image.tmdb.org/t/p/${size}/`) : undefined;
	};
	return { poster: find('poster', 'w342'), backdrop: find('fanart', 'w780') };
}

// ---------- One film or episode ----------

export function queueMessages(q: QueueRecord): string[] {
	const all = [...(q.statusMessages ?? []).flatMap((m) => m.messages ?? []), q.errorMessage ?? ''];
	return [...new Set(all.map((m) => hideKeys(m.trim())).filter(Boolean))];
}

/** The commonest filing problems, in plain English. Anything else is passed on word for word. */
function whyNotFiled(messages: string[], arr: 'sonarr' | 'radarr'): string | undefined {
	const app = arr === 'sonarr' ? 'Sonarr' : 'Radarr';
	const all = messages.join('. ');
	if (/matched to (movie|series) by id/i.test(all))
		return `${app} isn't certain this file is the right ${arr === 'sonarr' ? 'show' : 'film'}, so it wants you to check.`;
	return all || undefined;
}

const FAKE = /executable file|potentially dangerous file|\.(exe|scr|lnk|msi|bat)\b/i;

export function queueState(q: QueueRecord, torrent: Torrent | undefined, arr: 'sonarr' | 'radarr'): State {
	const messages = queueMessages(q);
	const all = messages.join('. ');
	const detail = all || undefined;
	const tracked = (q.trackedDownloadState ?? '').toLowerCase();
	const status = (q.status ?? '').toLowerCase();
	const flagged = ['warning', 'error'].includes((q.trackedDownloadStatus ?? '').toLowerCase());
	const stuck = (code: string, step: number, text: string, more: Partial<State> = {}): State => ({
		code, kind: 'attention', step, text, detail, ...more
	});

	const cantFile = stuck('cantfile', 3, "Downloaded, but couldn't be moved into the library", {
		detail: whyNotFiled(messages, arr), action: 'import', open: arr, openQueue: true
	});

	if (FAKE.test(all)) return stuck('fake', 2, "Fake file. Don't open it", { action: 'another' });
	if (tracked.startsWith('failed') || tracked.startsWith('downloadfailed') || status === 'failed')
		return stuck('failed', 2, 'This download failed', { action: 'another' });

	if (tracked === 'importing')
		return { code: 'importing', kind: 'moving', step: 3, text: 'Moving it into the library' };
	if (tracked === 'importblocked' || (tracked === 'importpending' && (flagged || messages.length))) {
		if (/no files found are eligible/i.test(all))
			return stuck('novideo', 2, 'Downloaded, but no usable video was found in it', { action: 'another', open: arr, openQueue: true });
		return cantFile;
	}
	if (tracked === 'importpending' || status === 'completed')
		return flagged
			? cantFile
			: { code: 'importing', kind: 'moving', step: 3, text: 'Downloaded, waiting to be moved into the library' };

	const moving = (torrent?.dlspeed ?? 0) > 0;
	const tState = torrent?.state ?? '';
	if (status === 'downloadclientunavailable')
		return stuck('noclient', 2, "Can't reach qBittorrent to check this download", { open: arr });
	if (/^(error|missingfiles)$/i.test(tState))
		return stuck('torrenterror', 2, 'qBittorrent has a problem with this download', { open: 'qbittorrent' });
	if (/metadata/i.test(all) || /metaDL/i.test(tState))
		return { code: 'starting', kind: 'moving', step: 2, text: 'Starting the download', action: 'another' };
	if (!moving && (/stalled/i.test(all) || tState === 'stalledDL'))
		return {
			code: 'stalled', kind: 'waiting', step: 2, text: 'Not moving, as nobody is sharing this copy right now',
			detail: "If it doesn't pick up in a few hours, another copy should be tried automatically.", action: 'another'
		};
	if (status === 'paused' || /^(paused|stopped)DL$/.test(tState))
		return stuck('paused', 2, 'The download is paused', { open: 'qbittorrent' });
	if (status === 'delay')
		return { code: 'delay', kind: 'waiting', step: 2, text: 'Found a copy, waiting a little in case a better one appears' };
	if (flagged && !moving)
		return stuck('other', 2, messages[0] ?? 'Something is wrong with this download', { detail: messages.slice(1).join('. ') || undefined, open: arr });
	if (status === 'queued' || tState === 'queuedDL')
		return { code: 'queued', kind: 'moving', step: 2, text: 'Found a copy, waiting its turn to download' };

	const fraction = torrent?.progress ?? (q.size ? 1 - (q.sizeleft ?? 0) / q.size : 0);
	const progress = Math.max(0, Math.min(100, Math.floor(fraction * 100)));
	const bits = [
		torrent && niceSpeed(torrent.dlspeed),
		niceTimeLeft(q.timeleft),
		torrent && `${torrent.num_seeds} sharing`
	].filter(Boolean);
	return { code: 'downloading', kind: 'moving', step: 2, text: `Downloading, ${progress}%`, detail: bits.join(', ') || undefined, progress };
}

export interface Facts {
	arr: 'sonarr' | 'radarr';
	monitored: boolean;
	hasFile: boolean;
	/** Whether it's out yet. */
	released: boolean;
	releaseDate?: string;
	/** undefined when Jellyfin can't be checked. */
	inJellyfin?: boolean;
	queue?: QueueRecord;
	torrent?: Torrent;
}

export function itemState(f: Facts, now: Date): State {
	if (f.hasFile) {
		if (f.inJellyfin) return { code: 'ready', kind: 'ready', step: 5, text: 'Ready to watch' };
		if (f.inJellyfin === undefined)
			return { code: 'filed-unchecked', kind: 'unknown', step: 4, text: "In the library, but Jellyfin can't be checked right now" };
		return { code: 'filed', kind: 'moving', step: 4, text: 'In the library, waiting for Jellyfin to notice it', action: 'rescan' };
	}
	if (f.queue) return queueState(f.queue, f.torrent, f.arr);
	if (!f.monitored)
		return { code: 'unmonitored', kind: 'attention', step: 1, text: 'Nobody is looking for this one', detail: `It isn't switched on ("monitored") in ${f.arr === 'sonarr' ? 'Sonarr' : 'Radarr'}.`, open: f.arr };
	if (!f.released)
		return {
			code: 'unreleased', kind: 'waiting', step: 1,
			text: f.releaseDate && Date.parse(f.releaseDate) > now.getTime() ? `Not out yet, due ${niceDate(f.releaseDate, now)}` : 'Not out yet, no date announced'
		};
	// Give new releases a couple of days before calling it a problem.
	const fresh = age(f.releaseDate, now) < 2 * DAY;
	return { code: 'notfound', kind: fresh ? 'waiting' : 'attention', step: 1, text: 'No good copies found yet', action: 'search' };
}

/** Some things are only a problem once they've gone on too long. */
export function escalate(s: State, since: string | undefined, now: Date): State {
	const waited = since ? age(since, now) : 0;
	if (s.code === 'filed' && waited > 15 * 60_000)
		return { ...s, kind: 'attention', text: "Ready, but Jellyfin hasn't noticed it" };
	// A separate app, decluttarr, normally swaps these within hours. After a day, it needs a person.
	if (s.code === 'stalled' && waited >= DAY)
		return { ...s, kind: 'attention', text: 'Nobody has been sharing this copy for a day', detail: undefined };
	if (s.code === 'starting' && waited >= DAY)
		return { ...s, kind: 'attention', text: "This copy won't start. Probably nobody is sharing it" };
	return s;
}

// ---------- Matching things up between apps ----------

function sameTitle(j: JellyfinItem, t: Series | Movie): boolean {
	const ids = Object.fromEntries(Object.entries(j.ProviderIds ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
	const tvdb = 'tvdbId' in t ? t.tvdbId : undefined;
	return (
		(!!t.tmdbId && ids.tmdb === String(t.tmdbId)) ||
		(!!tvdb && ids.tvdb === String(tvdb)) ||
		(!!t.imdbId && ids.imdb === t.imdbId) ||
		(!!t.year && j.ProductionYear === t.year && plainName(j.Name) === plainName(t.title))
	);
}

/** The same show can be in two Jellyfin libraries, so this returns every match. */
export const jellyfinMatches = (list: JellyfinItem[], t: Series | Movie) => list.filter((j) => sameTitle(j, t));

function filmInJellyfin(m: Movie, films: JellyfinItem[]): boolean {
	const file = fileName(m.movieFile?.relativePath);
	return films.some((j) => j.LocationType !== 'Virtual' && (sameTitle(j, m) || (!!file && fileName(j.Path) === file)));
}

export function episodeInJellyfin(e: Episode, list: JellyfinItem[]): boolean {
	const file = fileName(e.episodeFile?.relativePath);
	return list.some((j) => {
		if (j.LocationType === 'Virtual') return false; // a placeholder for an episode it doesn't have
		if (file && fileName(j.Path) === file) return true;
		if (j.ParentIndexNumber !== e.seasonNumber || j.IndexNumber === undefined) return false;
		return e.episodeNumber >= j.IndexNumber && e.episodeNumber <= (j.IndexNumberEnd ?? j.IndexNumber);
	});
}

function torrentFor(q: QueueRecord | undefined, torrents: Torrent[] | undefined): Torrent | undefined {
	const id = q?.downloadId?.toLowerCase();
	return id ? torrents?.find((t) => t.hash.toLowerCase() === id || t.infohash_v1?.toLowerCase() === id) : undefined;
}

export const requestMatches = (r: SeerrRequest, t: Series | Movie) => {
	const tvdb = 'tvdbId' in t ? t.tvdbId : undefined;
	return (!!t.tmdbId && r.media?.tmdbId === t.tmdbId) || (!!tvdb && r.media?.tvdbId === tvdb);
};

/** Declined requests are finished with, so they're left out. */
const liveRequests = (raw: Raw, type: SeerrRequest['type']) =>
	(raw.requests ?? []).filter((r) => r.type === type && r.status !== 3);

/** Which shows are worth looking at episode by episode. */
export function seriesInScope(raw: Pick<Raw, 'series' | 'requests' | 'tvQueue'>, now: Date): Series[] {
	const requests = (raw.requests ?? []).filter((r) => r.type === 'tv' && r.status !== 3);
	return (raw.series ?? []).filter((s) => {
		const st = s.statistics;
		return (
			requests.some((r) => requestMatches(r, s)) ||
			raw.tvQueue.some((q) => q.seriesId === s.id) ||
			(s.monitored &&
				((!!st && st.episodeCount > st.episodeFileCount) ||
					age(s.added, now) < RECENT ||
					age(s.previousAiring, now) < RECENT))
		);
	});
}

// ---------- Whole titles ----------

const PENDING: State = { code: 'approval', kind: 'attention', step: 0, text: 'Waiting for approval', open: 'seerr' };
const ORDER: Kind[] = ['attention', 'moving', 'unknown', 'waiting', 'ready'];

function requestInfo(requests: SeerrRequest[], fallbackDate?: string) {
	const dates = requests.map((r) => r.createdAt).filter((d): d is string => !!d).sort();
	return {
		requestedBy: [...new Set(requests.map((r) => r.requestedBy?.displayName).filter((n): n is string => !!n))],
		addedAt: dates.at(-1) ?? fallbackDate
	};
}

function filmRelease(m: Movie, now: Date): { released: boolean; releaseDate?: string } {
	const home = [m.digitalRelease, m.physicalRelease].filter((d): d is string => !!d).sort()[0];
	// Radarr decides when it's fair to start looking. Fall back on the dates if it doesn't say.
	const released = m.isAvailable ?? age(home, now) >= 0;
	return { released, releaseDate: home ?? (released ? m.inCinemas : undefined) };
}

function filmTitle(m: Movie, requests: SeerrRequest[], raw: Raw, now: Date): Title {
	const key = `film:${m.tmdbId || `r${m.id}`}`;
	const queue = raw.filmQueue.find((q) => q.movieId === m.id);
	let state = itemState(
		{
			arr: 'radarr', monitored: m.monitored, hasFile: m.hasFile, ...filmRelease(m, now), queue,
			torrent: torrentFor(queue, raw.torrents),
			inJellyfin: raw.jellyfinFilms && filmInJellyfin(m, raw.jellyfinFilms)
		},
		now
	);
	if (!m.hasFile && !queue && requests.some((r) => r.status === 1)) state = PENDING;
	return {
		key, type: 'film', name: m.title, year: m.year, ...artOf(m.images), arrId: m.id, slug: m.titleSlug,
		lowered: isLowered(raw.filmProfiles, m.qualityProfileId),
		...requestInfo(requests, m.added),
		items: [{ key, label: m.title, arrId: m.id, downloadId: queue?.downloadId, state }],
		state, readyCount: 0
	};
}

function showTitle(s: Series, requests: SeerrRequest[], raw: Raw, now: Date): Title {
	const key = `tv:${s.tmdbId || requests[0]?.media?.tmdbId || `tvdb${s.tvdbId}`}`;
	const asked = new Set(requests.flatMap((r) => r.seasons ?? []).map((x) => x.seasonNumber));
	const inJelly = raw.jellyfinShows && raw.jellyfinEpisodes[s.id];
	const items: Item[] = [];
	for (const e of raw.episodes[s.id] ?? []) {
		const queue = raw.tvQueue.find((q) => q.episodeId === e.id);
		const monitored = s.monitored && e.monitored;
		// Specials, and episodes nobody asked for, would only be clutter.
		if (!queue && !e.hasFile && (e.seasonNumber === 0 || (!monitored && !asked.has(e.seasonNumber)))) continue;
		if (!queue && e.seasonNumber === 0) continue;
		const label = `S${e.seasonNumber}E${e.episodeNumber}`;
		items.push({
			key: `${key}:${label}`, label: e.title ? `${label} ${e.title}` : label,
			season: e.seasonNumber, episode: e.episodeNumber, arrId: e.id, downloadId: queue?.downloadId,
			state: itemState(
				{
					arr: 'sonarr', monitored, hasFile: e.hasFile, queue, torrent: torrentFor(queue, raw.torrents),
					released: !!e.airDateUtc && Date.parse(e.airDateUtc) <= now.getTime(), releaseDate: e.airDateUtc,
					inJellyfin: inJelly && episodeInJellyfin(e, inJelly)
				},
				now
			)
		});
	}
	items.sort((a, b) => a.season! - b.season! || a.episode! - b.episode!);
	return {
		key, type: 'tv', name: s.title, year: s.year, ...artOf(s.images), arrId: s.id, slug: s.titleSlug,
		lowered: isLowered(raw.tvProfiles, s.qualityProfileId),
		...requestInfo(requests, s.added), items,
		// Replaced by summarise(), except when it's waiting for approval.
		state: requests.some((r) => r.status === 1) ? PENDING : { code: 'none', kind: 'waiting', step: 1, text: 'No episodes announced yet' },
		readyCount: 0
	};
}

/** A request that isn't in Sonarr or Radarr. Returns undefined if there's nothing to show. */
function requestOnlyTitle(requests: SeerrRequest[], raw: Raw): Title | undefined {
	const r = requests[0];
	const tmdb = r.media?.tmdbId;
	if (!tmdb) return undefined;
	const type = r.type === 'movie' ? 'film' : 'tv';
	const [arr, arrName] = type === 'film' ? (['radarr', 'Radarr'] as const) : (['sonarr', 'Sonarr'] as const);
	const arrUp = type === 'film' ? raw.movies : raw.series;
	const status = r.media?.status ?? 1;

	let state: State;
	if (requests.some((x) => x.status === 1)) state = PENDING;
	else if (requests.some((x) => x.status === 4))
		state = { code: 'notsent', kind: 'attention', step: 0, text: `Seerr couldn't pass this on to ${arrName}`, open: 'seerr' };
	else if (!arrUp) state = { code: `${arr}-unchecked`, kind: 'unknown', step: 1, text: `${arrName} can't be checked right now` };
	// Finished requests that have since been removed are old news.
	else if (requests.every((x) => x.status === 5) || status >= 5) return undefined;
	else state = { code: 'notinarr', kind: 'attention', step: 0, text: `${arrName} doesn't have this one. It may have been removed`, open: 'seerr' };

	const d = raw.details[`${r.type}:${tmdb}`];
	const key = `${type}:${tmdb}`;
	const name = d?.name ?? (type === 'film' ? 'A film' : 'A TV show');
	return {
		key, type, name, year: d?.year, poster: d?.poster, backdrop: d?.backdrop, ...requestInfo(requests),
		items: [{ key, label: name, state }], state, readyCount: 0
	};
}

/** Join everything up into a list of titles. Follow with finishTitles(). */
export function buildTitles(raw: Raw, now: Date): Title[] {
	const titles: Title[] = [];
	const used = new Set<SeerrRequest>();
	const take = (list: SeerrRequest[], t: Series | Movie) => {
		const mine = list.filter((r) => requestMatches(r, t));
		mine.forEach((r) => used.add(r));
		return mine;
	};

	const filmRequests = liveRequests(raw, 'movie');
	for (const m of raw.movies ?? []) {
		const requests = take(filmRequests, m);
		const queued = raw.filmQueue.some((q) => q.movieId === m.id);
		const recent = age(m.movieFile?.dateAdded, now) < RECENT;
		if (requests.length || (queued && !m.hasFile) || (m.monitored && !m.hasFile) || recent)
			titles.push(filmTitle(m, requests, raw, now));
	}

	const tvRequests = liveRequests(raw, 'tv');
	for (const s of seriesInScope(raw, now)) titles.push(showTitle(s, take(tvRequests, s), raw, now));

	const left = new Map<string, SeerrRequest[]>();
	for (const r of [...filmRequests, ...tvRequests]) {
		if (used.has(r)) continue;
		const k = `${r.type}:${r.media?.tmdbId}`;
		left.set(k, [...(left.get(k) ?? []), r]);
	}
	for (const requests of left.values()) {
		const t = requestOnlyTitle(requests, raw);
		if (t) titles.push(t);
	}
	return titles;
}

/** Boil a title's episodes down to one line. */
export function summarise(t: Title): Title {
	const readyCount = t.items.filter((i) => i.state.kind === 'ready').length;
	if (t.type === 'film' || !t.items.length || (t.items.length === 1 && t.items[0].key === t.key))
		return { ...t, state: t.items[0]?.state ?? t.state, since: t.items[0]?.since, readyCount };

	// Episodes still to come don't stop a show being ready to watch.
	const out = t.items.filter((i) => i.state.code !== 'unreleased');
	if (t.state.code !== 'approval' && out.length && out.every((i) => i.state.kind === 'ready')) {
		const next = t.items.find((i) => i.state.code === 'unreleased');
		return { ...t, readyCount, since: undefined, state: { code: 'ready', kind: 'ready', step: 5, text: 'Ready to watch', detail: next && `Next episode: ${next.state.text.replace(/^Not out yet, /, '')}` } };
	}

	const worst = [...t.items].sort((a, b) => ORDER.indexOf(a.state.kind) - ORDER.indexOf(b.state.kind))[0];
	if (t.state.code === 'approval' && worst.state.kind !== 'attention') return { ...t, readyCount };
	const same = t.items.filter((i) => i.state.code === worst.state.code && i.state.kind === worst.state.kind);
	const { text, progress: _progress, ...rest } = worst.state;
	// "Downloading, 42%" is only true of one episode.
	const line = worst.state.code === 'downloading' && same.length > 1 ? 'Downloading' : text;
	const who = same.length === 1 ? `S${worst.season}E${worst.episode}` : `${same.length} episodes`;
	return {
		...t, readyCount, since: worst.since,
		state: worst.state.code === 'unreleased'
			? worst.state
			: { ...rest, progress: same.length === 1 ? worst.state.progress : undefined, detail: same.every((i) => i.state.detail === rest.detail) ? rest.detail : undefined, text: `${who}: ${line}` }
	};
}

/** A search takes a few minutes, so don't call it a problem again straight after someone asks for one. */
const SEARCH_TIME = 10 * 60_000;
const IMPORT_TIME = 3 * 60_000;
const SITES_TROUBLE = "None of your torrent sites are working right now, which is probably why.";

/** True only when every site is down. One being down is normal, and doesn't explain much. */
export const sitesInTrouble = (warnings: string[]) => warnings.some((w) => /all (\S+ )*indexers are unavailable|no indexers/i.test(w));

/** Puts the commonest app warnings into plain English. Anything else is passed on word for word. */
export function plainWarning(w: string): string {
	const sites = w.match(/^indexers unavailable due to failures.*?: (.+)$/i)?.[1].replaceAll(' (Prowlarr)', '');
	if (sites) return `Not working at the moment: ${sites}. Any other torrent sites you have are still being searched.`;
	if (/^all (\S+ )*indexers are unavailable/i.test(w)) return 'None of your torrent sites are working at the moment, so nothing new can be found.';
	const gone = w.match(/^(?:series|movies?) (.+?) (?:was|were) removed from (\w+)/i);
	if (gone) return `No longer listed on ${gone[2]}, where the details come from: ${gone[1].replace(/ \((?:tvdb|tmdb)id \d+\)/g, '')}. It may have moved to a different listing. New episodes or details won't be picked up until that's sorted.`;
	return w;
}

export function finishTitles(
	titles: Title[],
	since: (itemKey: string) => string | undefined,
	now: Date,
	/** When someone last pressed a button for an item. */
	askedAt: (itemKey: string) => string | undefined = () => undefined,
	/** Whether the torrent sites are having trouble, which can be why nothing is found. */
	sitesTrouble = false
): Title[] {
	return titles
		.map((t) =>
			summarise({
				...t,
				items: t.items.map((i) => {
					const s = since(i.key);
					const asked = age(askedAt(i.key), now);
					let state = escalate(i.state, s, now);
					if (state.code === 'notfound' && asked < SEARCH_TIME) state = { code: 'searching', kind: 'moving', step: 1, text: 'Looking for a copy now' };
					else if (state.code === 'cantfile' && asked < IMPORT_TIME) state = { code: 'importing', kind: 'moving', step: 3, text: 'Moving it into the library' };
					else if (state.code === 'notfound') {
						if (t.lowered) state = { ...state, text: 'No copies found yet, even at lower quality' };
						if (sitesTrouble) state = { ...state, detail: SITES_TROUBLE };
					}
					return { ...i, since: s, state };
				})
			})
		)
		.sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
}

// ---------- Moving a finished download into the library ----------

const VIDEO = /\.(mkv|mp4|m4v|avi|mov|wmv|ts|m2ts|webm|mpe?g)$/i;
const DANGEROUS = /\.(exe|scr|lnk|msi|bat|cmd|com|vbs|js|ps1|iso)$/i;

export interface ImportPlan {
	/** Set if it isn't safe or possible to do this here. */
	problem?: string;
	files: { candidate: ImportCandidate; episodeIds: number[]; view: ImportFile }[];
}

/**
 * Decides which files in a download to move into the library, and as what.
 * Skips anything the library already has, so nothing there is ever replaced.
 */
export function planImport(found: ImportCandidate[], title: Pick<Title, 'type' | 'arrId'>, wanted: Item[]): ImportPlan {
	const app = title.type === 'film' ? 'Radarr' : 'Sonarr';
	const no = (problem: string): ImportPlan => ({ problem, files: [] });
	if (found.some((c) => DANGEROUS.test(c.path))) return no("This download has a file in it that could be harmful, so it's been left alone. Don't open it.");
	const videos = found.filter((c) => VIDEO.test(c.path)).sort((a, b) => b.size - a.size);
	if (!videos.length) return no(`${app} can't find a video in this download.`);

	const plan: ImportPlan = { files: [] };
	const done = new Set<number>();
	const add = (candidate: ImportCandidate, items: Item[]) =>
		plan.files.push({
			candidate,
			episodeIds: title.type === 'film' ? [] : items.map((i) => i.arrId!),
			view: {
				name: candidate.path.split(/[/\\]/).pop()!,
				size: candidate.size,
				episodes: title.type === 'film' ? [] : items.map((i) => i.label),
				quality: candidate.quality?.quality?.name,
				worries: [...new Set((candidate.rejections ?? []).map((r) => hideKeys(r.reason)))]
			}
		});

	if (title.type === 'film') {
		const best = videos[0]; // the rest are samples and extras
		if (best.movie && best.movie.id !== title.arrId) return no(`Radarr thinks this is a different film${best.movie.title ? ` (${best.movie.title})` : ''}. Sort this one out in Radarr.`);
		add(best, wanted);
		return plan;
	}
	for (const v of videos) {
		if (v.series && v.series.id !== title.arrId) continue;
		let items = wanted.filter((i) => v.episodes?.some((e) => e.id === i.arrId));
		// If Sonarr can't tell, but there's only one file and one episode, it must be that.
		if (!v.episodes?.length && videos.length === 1 && wanted.length === 1) items = wanted;
		if (!items.length || (v.episodes ?? []).some((e) => !items.some((i) => i.arrId === e.id)) || items.some((i) => done.has(i.arrId!))) continue;
		items.forEach((i) => done.add(i.arrId!));
		add(v, items);
	}
	return plan.files.length ? plan : no("Sonarr can't tell which episodes these files are. Sort this one out in Sonarr.");
}

// ---------- Searching ----------

export interface ArrCommand {
	name: string;
	[k: string]: unknown;
}

/** One search per season where several are missing (it finds box sets, and is kinder to the torrent sites). */
export function searchCommands(t: Title, items: Item[] = t.items): ArrCommand[] {
	const missing = items.filter((i) => i.state.code === 'notfound' && i.arrId);
	if (!missing.length) return [];
	if (t.type === 'film') return [{ name: 'MoviesSearch', movieIds: missing.map((i) => i.arrId) }];
	const bySeason = Map.groupBy(missing, (i) => i.season!);
	const commands: ArrCommand[] = [];
	const single: number[] = [];
	for (const [seasonNumber, list] of bySeason) {
		if (list.length >= 3) commands.push({ name: 'SeasonSearch', seriesId: t.arrId, seasonNumber });
		else single.push(...list.map((i) => i.arrId!));
	}
	if (single.length) commands.push({ name: 'EpisodeSearch', episodeIds: single });
	return commands;
}
