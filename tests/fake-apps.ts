// Pretend versions of all six apps, for testing without a NAS. Nothing here is real.
// Run "npm run fake" and point Curatum at the addresses it prints.

import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export const KEY = 'pretend-key';
export const QBIT_PASSWORD = 'pretend-password';
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };

export function fakeWorld() {
	const log: { app: string; method: string; path: string; body?: any }[] = [];
	const down = new Set<string>();
	const one = (id: number, name: string, resolution: number, allowed = false, modifier = 'none') => ({ quality: { id, name, resolution, modifier }, items: [], allowed });
	/** Accepts 1080p only, like a typical setup. */
	const profile = () => ({
		id: 4, name: 'HD-1080p', upgradeAllowed: true, cutoff: 1003,
		items: [
			one(0, 'Unknown', 0), one(25, 'CAM', 0), one(28, 'DVDSCR', 480, false, 'screener'), one(1, 'SDTV', 480), one(2, 'DVD', 480),
			{ id: 1000, name: 'WEB 480p', items: [one(12, 'WEBRip-480p', 480), one(8, 'WEBDL-480p', 480)], allowed: false },
			one(4, 'HDTV-720p', 720), { id: 1003, name: 'WEB 1080p', items: [one(3, 'WEBDL-1080p', 1080, true)], allowed: true }, one(18, 'WEBDL-2160p', 2160)
		]
	});
	const profiles: Record<string, any[]> = { sonarr: [profile()], radarr: [profile()] };
	const art = (id: number) => [{ coverType: 'poster', remoteUrl: `https://image.tmdb.org/t/p/original/poster-${id}.jpg` }, { coverType: 'fanart', remoteUrl: `https://image.tmdb.org/t/p/original/fanart-${id}.jpg` }];
	const film = (id: number, title: string, more = {}) => ({
		id, title, year: 2024, qualityProfileId: 4, tmdbId: 1000 + id, titleSlug: String(1000 + id), monitored: true, hasFile: false,
		isAvailable: true, added: at(-20), digitalRelease: at(-60), images: art(id), ...more
	});
	const movies = [
		film(1, 'The Lost Legion', { hasFile: true, movieFile: { relativePath: 'The Lost Legion.mkv', dateAdded: at(-3) } }),
		film(2, 'Aqueduct'),
		film(3, 'Nine Hills', { isAvailable: false, digitalRelease: at(40) }),
		film(4, 'Colosseum Nights'),
		film(5, 'The Senator', { monitored: false }),
		film(6, 'Old Favourite', { hasFile: true, added: at(-900), movieFile: { relativePath: 'Old Favourite.mkv', dateAdded: at(-900) } }),
		film(7, 'Via Appia'),
		film(8, 'Gladiator School')
	];
	const filmQueue = [
		{ id: 71, movieId: 4, title: 'Colosseum.Nights.2024', status: 'completed', trackedDownloadStatus: 'warning', trackedDownloadState: 'importPending', downloadId: 'AAA4', size: 100, sizeleft: 0, statusMessages: [{ title: 'Colosseum.Nights.2024.www.site.com', messages: ["Caution: Found executable file with extension: '.exe'"] }] },
		{ id: 72, movieId: 7, title: 'Via.Appia.2024', status: 'downloading', trackedDownloadStatus: 'ok', trackedDownloadState: 'downloading', downloadId: 'AAA7', size: 4e9, sizeleft: 2.32e9, timeleft: '00:14:10', statusMessages: [] },
		{ id: 73, movieId: 8, title: 'Gladiator.School.2024', status: 'completed', trackedDownloadStatus: 'warning', trackedDownloadState: 'importBlocked', downloadId: 'AAA8', size: 2.7e9, sizeleft: 0, statusMessages: [{ title: 'x', messages: ['Found matching movie via grab history, but release was matched to movie by ID. Manual Import required.'] }] }
	];
	const series = [
		{ id: 1, qualityProfileId: 4, title: 'House of Marius', year: 2023, tvdbId: 501, tmdbId: 601, titleSlug: 'house-of-marius', monitored: true, added: at(-200), previousAiring: at(-3), nextAiring: at(4), images: art(20), statistics: { episodeCount: 8, episodeFileCount: 4 } },
		{ id: 2, qualityProfileId: 4, title: 'Baths and Recreation', year: 2020, tvdbId: 502, tmdbId: 602, titleSlug: 'baths', monitored: true, added: at(-400), previousAiring: at(-300), images: art(21), statistics: { episodeCount: 2, episodeFileCount: 2 } }
	];
	const ep = (id: number, s: number, e: number, more = {}) => ({ id, seasonNumber: s, episodeNumber: e, title: `Part ${e}`, airDateUtc: at(-30 + e), hasFile: false, monitored: true, ...more });
	const episodes: Record<number, unknown[]> = {
		1: [
			ep(11, 1, 1, { hasFile: true }), ep(12, 1, 2, { hasFile: true }),
			ep(21, 2, 1, { hasFile: true }), ep(22, 2, 2, { hasFile: true }), ep(23, 2, 3), ep(24, 2, 4), ep(25, 2, 5),
			ep(26, 2, 6), ep(27, 2, 7, { airDateUtc: at(4) }), ep(1, 0, 1)
		],
		2: [ep(31, 1, 1, { hasFile: true }), ep(32, 1, 2, { hasFile: true })]
	};
	const stalled = (id: number, episodeId: number) => ({ id, seriesId: 1, episodeId, seasonNumber: 2, title: 'House.of.Marius.S02', status: 'warning', trackedDownloadStatus: 'warning', trackedDownloadState: 'downloading', downloadId: 'BBB1', size: 100, sizeleft: 60, errorMessage: 'The download is stalled with no connections', statusMessages: [] });
	const tvQueue = [
		stalled(81, 23), stalled(82, 24),
		{ id: 83, seriesId: 1, episodeId: 25, seasonNumber: 2, title: 'House.of.Marius.S02E05', status: 'completed', trackedDownloadStatus: 'warning', trackedDownloadState: 'importBlocked', downloadId: 'BBB2', size: 100, sizeleft: 0, statusMessages: [{ title: 'x', messages: ['Not a valid path: /downloads?apikey=SECRET123'] }] }
	];
	const quality = { quality: { id: 3, name: 'WEBDL-1080p' }, revision: { version: 1, real: 0 } };
	/** What's inside each finished download. */
	const files: Record<string, any[]> = {
		AAA8: [
			{ path: '/downloads/gs/sample.mkv', size: 2e7, quality, rejections: [{ reason: 'Sample' }] },
			{ path: '/downloads/gs/Gladiator.School.2024.1080p.mp4', folderName: 'gs', size: 2.7e9, quality, languages: [{ id: 1, name: 'English' }], rejections: [] }
		],
		BBB2: [{ path: '/downloads/House.of.Marius.S02E05.mkv', size: 9e8, series: { id: 1 }, episodes: [{ id: 25, seasonNumber: 2, episodeNumber: 5 }], quality, rejections: [] }]
	};
	const request = (id: number, type: string, tmdbId: number, status: number, mediaStatus: number, who = 'Alex') => ({ id, type, status, createdAt: at(-id), media: { id: 900 + id, tmdbId, status: mediaStatus }, seasons: type === 'tv' ? [{ seasonNumber: 1 }] : [], requestedBy: { displayName: who } });
	const requests = [
		request(1, 'movie', 1001, 5, 5), request(2, 'movie', 1002, 2, 3, 'Sam'), request(3, 'movie', 1005, 2, 3),
		request(4, 'movie', 2001, 1, 2, 'Sam'), request(5, 'movie', 2002, 3, 1), request(6, 'movie', 2003, 5, 5),
		request(7, 'tv', 602, 5, 5)
	];
	const jellyfin: Record<string, unknown[]> = {
		Movie: [{ Id: 'f1', Name: 'The Lost Legion', ProviderIds: { Tmdb: '1001' }, Path: '/x/The Lost Legion.mkv' }],
		Series: [{ Id: 's1', Name: 'House of Marius', ProviderIds: { Tvdb: '501' } }, { Id: 's2', Name: 'Baths and Recreation', ProductionYear: 2020, ProviderIds: {} }],
		s1: [
			{ Id: 'e1', ParentIndexNumber: 1, IndexNumber: 1, IndexNumberEnd: 2 }, { Id: 'e2', ParentIndexNumber: 2, IndexNumber: 1 },
			{ Id: 'e3', ParentIndexNumber: 2, IndexNumber: 2, LocationType: 'Virtual' }
		],
		s2: [{ Id: 'e4', ParentIndexNumber: 1, IndexNumber: 1 }, { Id: 'e5', ParentIndexNumber: 1, IndexNumber: 2 }]
	};
	const torrents = [
		{ hash: 'aaa1', state: 'uploading', progress: 1, dlspeed: 0, num_seeds: 3 },
		{ hash: 'aaa7', state: 'downloading', progress: 0.42, dlspeed: 3_400_000, num_seeds: 18 },
		{ hash: 'bbb1', state: 'stalledDL', progress: 0.4, dlspeed: 0, num_seeds: 0 }
	];

	function arrReply(app: 'sonarr' | 'radarr' | 'prowlarr', req: IncomingMessage, url: URL, body = ''): Reply {
		if (req.headers['x-api-key'] !== KEY) return { status: 401 };
		const queue = app === 'sonarr' ? tvQueue : filmQueue;
		const path = url.pathname.replace(/^\/api\/v[13]/, '');
		if (path === '/health') return { body: app === 'prowlarr' ? [{ type: 'warning', source: 'IndexerStatusCheck', message: 'Indexers unavailable due to failures: Pretend Site' }] : [] };
		if (path === '/queue') return { body: { totalRecords: queue.length, records: url.searchParams.get('page') === '1' ? queue : [] } };
		if (path.startsWith('/queue/') && req.method === 'DELETE') {
			const gone = (queue as { id: number; downloadId: string }[]).find((q) => q.id === Number(path.slice(7)));
			if (!gone) return { status: 404 };
			const keep = (queue as { downloadId: string }[]).filter((q) => q.downloadId !== gone.downloadId);
			queue.splice(0, queue.length, ...(keep as never[]));
			return {};
		}
		if (path.startsWith('/history/')) return { body: path.endsWith('/movie') && url.searchParams.get('movieId') === '1' ? [{ downloadId: 'AAA1' }, { downloadId: 'AAA1' }] : [] };
		if (path === '/episode/monitor' && req.method === 'PUT') {
			const { episodeIds, monitored } = JSON.parse(body);
			for (const e of Object.values(episodes).flat() as { id: number; monitored: boolean }[]) if (episodeIds.includes(e.id)) e.monitored = monitored;
			return { status: 202, body: [] };
		}
		const doomed = req.method === 'DELETE' && path.match(/^\/(movie|series)\/(\d+)$/);
		if (doomed) {
			const list: { id: number }[] = doomed[1] === 'movie' ? movies : series;
			const i = list.findIndex((x) => x.id === Number(doomed[2]));
			if (i < 0) return { status: 404 };
			list.splice(i, 1);
			return { body: {} };
		}
		if (path === '/qualityprofile') {
			if (req.method === 'GET') return { body: profiles[app] };
			const added = { ...JSON.parse(body), id: 10 + profiles[app].length };
			profiles[app].push(added);
			return { status: 201, body: added };
		}
		if (path.endsWith('/editor') && req.method === 'PUT') {
			const { movieIds, seriesIds, qualityProfileId } = JSON.parse(body);
			for (const x of app === 'radarr' ? movies : series) if ((movieIds ?? seriesIds).includes(x.id)) x.qualityProfileId = qualityProfileId;
			return { status: 202, body: [] };
		}
		if (path === '/manualimport') return { body: files[url.searchParams.get('downloadId')!] ?? [] };
		if (path === '/rootfolder') return { body: [{ path: '/Media', freeSpace: 2.4e12 }] };
		if (path === '/command' && req.method === 'POST') return { status: 201, body: { id: 1 } };
		if (app === 'radarr' && path === '/movie') return { body: movies };
		if (app === 'sonarr' && path === '/series') return { body: series };
		if (app === 'sonarr' && path === '/episode') return { body: episodes[Number(url.searchParams.get('seriesId'))] };
		return { status: 404 };
	}

	const apps: Record<string, (req: IncomingMessage, url: URL, body: string) => Reply> = {
		sonarr: (req, url, body) => arrReply('sonarr', req, url, body),
		radarr: (req, url, body) => arrReply('radarr', req, url, body),
		prowlarr: (req, url) => arrReply('prowlarr', req, url),
		seerr(req, url) {
			if (req.headers['x-api-key'] !== KEY) return { status: 403 };
			const gone = req.method === 'DELETE' && url.pathname.match(/^\/api\/v1\/(request|media)\/(\d+)$/);
			if (gone) {
				const i = requests.findIndex((r) => (gone[1] === 'media' ? r.media.id : r.id) === Number(gone[2]));
				if (i >= 0) requests.splice(i, 1);
				return { status: 204 };
			}
			if (url.pathname === '/api/v1/request') return { body: { results: url.searchParams.get('skip') === '0' ? requests : [] } };
			if (url.pathname.startsWith('/api/v1/movie/')) return { body: { title: 'Forum Romance', releaseDate: '2025-02-14' } };
			return { status: 404 };
		},
		qbittorrent(req, url, body) {
			if (url.pathname === '/api/v2/auth/login')
				return new URLSearchParams(body).get('password') === QBIT_PASSWORD ? { body: 'Ok.', headers: { 'Set-Cookie': 'SID=abc; HttpOnly; path=/' } } : { body: 'Fails.' };
			if (req.headers.cookie !== 'SID=abc') return { status: 403 };
			if (url.pathname === '/api/v2/torrents/delete') {
				const hashes = new URLSearchParams(body).get('hashes')!.split('|');
				torrents.splice(0, torrents.length, ...torrents.filter((t) => !hashes.includes(t.hash)));
				return {};
			}
			return { body: torrents };
		},
		jellyfin(req, url) {
			if (req.headers.authorization !== `MediaBrowser Token="${KEY}"`) return { status: 401 };
			if (url.pathname === '/Library/Refresh') return { status: 204 };
			// Like the real one: films in a series are swapped for their collection unless told not to.
			if (url.searchParams.get('IncludeItemTypes') === 'Movie' && url.searchParams.get('CollapseBoxSetItems') !== 'false')
				return { body: { Items: [{ Id: 'c1', Name: 'The Legion Collection', ProviderIds: { Tmdb: '9' } }] } };
			return { body: { Items: jellyfin[url.searchParams.get('ParentId') ?? url.searchParams.get('IncludeItemTypes')!] ?? [] } };
		}
	};

	const servers: Server[] = [];
	/** Starts all six and returns their addresses. Leave out the ports to use any that are free. */
	async function start(ports: Record<string, number> = {}): Promise<Record<string, string>> {
		const urls: Record<string, string> = {};
		for (const [app, reply] of Object.entries(apps)) {
			const server = createServer((req, res) => {
				let body = '';
				req.on('data', (d) => (body += d));
				req.on('end', () => {
					if (down.has(app)) return void req.socket.destroy();
					const url = new URL(req.url!, 'http://x');
					let parsed: unknown;
					try {
						parsed = JSON.parse(body);
					} catch {
						parsed = undefined;
					}
					log.push({ app, method: req.method!, path: url.pathname + url.search, body: parsed });
					const r = reply(req, url, body);
					res.writeHead(r.status ?? 200, r.headers);
					res.end(r.body === undefined ? '' : typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
				});
			});
			await new Promise<void>((done) => server.listen(ports[app] ?? 0, '127.0.0.1', done));
			servers.push(server);
			urls[app] = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		}
		return urls;
	}
	const stop = () => servers.forEach((s) => (s.closeAllConnections(), s.close()));
	return { start, stop, log, down, files, movies, profiles, filmQueue, tvQueue, series, requests, torrents, episodes };
}

if (import.meta.filename === process.argv[1]) {
	const urls = await fakeWorld().start({ seerr: 15055, prowlarr: 19696, sonarr: 18989, radarr: 17878, qbittorrent: 14467, jellyfin: 18096 });
	console.log(urls, `\nKey for every app: ${KEY}\nqBittorrent: any username, password ${QBIT_PASSWORD}`);
}
