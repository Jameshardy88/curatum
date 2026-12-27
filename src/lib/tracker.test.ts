import { describe, expect, it } from 'vitest';
import type { QueueRecord, Raw, Torrent } from '#lib/raw.ts';
import { plainWarning, planImport, sitesInTrouble, buildTitles, escalate, finishTitles, hideKeys, itemState, niceTimeLeft, queueState, searchCommands, type Facts } from '#lib/tracker.ts';
import { publicUrl } from '#lib/view.ts';

const now = new Date('2026-03-10T12:00:00Z');
const facts = (f: Partial<Facts> = {}): Facts => ({ arr: 'radarr', monitored: true, hasFile: false, released: true, inJellyfin: false, ...f });
const queue = (q: Partial<QueueRecord> = {}): QueueRecord => ({ id: 1, status: 'downloading', trackedDownloadState: 'downloading', trackedDownloadStatus: 'ok', size: 100, sizeleft: 58, ...q });
const says = (...messages: string[]) => ({ statusMessages: [{ title: 'Release', messages }] });
const torrent = (t: Partial<Torrent> = {}): Torrent => ({ hash: 'a', state: 'downloading', progress: 0.5, dlspeed: 0, num_seeds: 0, ...t });
const q = (r: Partial<QueueRecord>, t?: Torrent) => queueState(queue(r), t, 'radarr');

describe('things with no download', () => {
	it('is ready once Jellyfin has it', () => expect(itemState(facts({ hasFile: true, inJellyfin: true }), now)).toMatchObject({ kind: 'ready', step: 5 }));
	it('does not claim a problem when Jellyfin is down', () => expect(itemState(facts({ hasFile: true, inJellyfin: undefined }), now).kind).toBe('unknown'));
	it('says when it is due', () => expect(itemState(facts({ released: false, releaseDate: '2026-03-14T00:00:00Z' }), now).text).toBe('Not out yet, due 14 March'));
	it('gives new releases time', () => {
		expect(itemState(facts({ releaseDate: '2026-03-09T12:00:00Z' }), now).kind).toBe('waiting');
		expect(itemState(facts({ releaseDate: '2026-03-01T12:00:00Z' }), now)).toMatchObject({ kind: 'attention', action: 'search' });
	});
	it('spots things nobody is looking for', () => expect(itemState(facts({ monitored: false }), now)).toMatchObject({ code: 'unmonitored', open: 'radarr' }));
});

describe('downloads', () => {
	it('shows progress', () => expect(q({ timeleft: '01:10:00' })).toMatchObject({ code: 'downloading', progress: 42, detail: 'about 1 hour left' }));
	it.each(["Caution: Found executable file with extension: '.exe'", "Caution: Found potentially dangerous file with extension: '.lnk'"])('spots a fake: %s', (m) =>
		expect(q({ status: 'completed', trackedDownloadState: 'importPending', trackedDownloadStatus: 'warning', ...says(m) })).toMatchObject({ code: 'fake', action: 'another' }));
	it('is not fooled by a website name in the release title', () =>
		expect(q({ statusMessages: [{ title: 'www.films.com Something.exe', messages: [] }] }).code).toBe('downloading'));
	it('spots a stalled download', () => expect(q({ status: 'warning', trackedDownloadStatus: 'warning', errorMessage: 'The download is stalled with no connections' })).toMatchObject({ code: 'stalled', step: 2, action: 'another' }));
	it('trusts qBittorrent if it has started moving again', () =>
		expect(q({ status: 'warning', trackedDownloadStatus: 'warning', errorMessage: 'The download is stalled with no connections' }, torrent({ dlspeed: 5000 })).code).toBe('downloading'));
	it('never offers to delete something that only needs filing', () => {
		const s = q({ status: 'completed', trackedDownloadState: 'importBlocked', trackedDownloadStatus: 'warning', ...says('Not enough disk space') });
		expect(s).toMatchObject({ code: 'cantfile', step: 3, detail: 'Not enough disk space' });
		expect(s.action).toBe('import');
	});
	it('leaves a normal finished download alone', () => expect(q({ status: 'completed', trackedDownloadState: 'importPending' }).kind).toBe('moving'));
	it('passes on messages it does not recognise', () => expect(q({ status: 'warning', trackedDownloadStatus: 'warning', errorMessage: 'Something odd' }).text).toBe('Something odd'));
	it('hides keys in messages', () => expect(hideKeys('http://x/a?apikey=abc&b=1')).toBe('http://x/a?apikey=hidden&b=1'));
	it('reads time left', () => {
		expect(niceTimeLeft('2.03:00:00')).toBe('about 2 days left');
		expect(niceTimeLeft('00:01:10')).toBe('about 1 minute left');
		expect(niceTimeLeft(undefined)).toBeUndefined();
	});
});

it('only worries about Jellyfin after 15 minutes', () => {
	const s = itemState(facts({ hasFile: true }), now);
	expect(escalate(s, '2026-03-10T11:50:00Z', now).kind).toBe('moving');
	expect(escalate(s, '2026-03-10T11:30:00Z', now)).toMatchObject({ kind: 'attention', action: 'rescan' });
});

describe('shows', () => {
	const ep = (id: number, s: number, e: number, hasFile: boolean, airDateUtc = '2026-01-01T00:00:00Z') => ({ id, seasonNumber: s, episodeNumber: e, hasFile, airDateUtc, monitored: true });
	const world = (episodes: ReturnType<typeof ep>[]): Raw => ({
		requests: [], details: {}, tvQueue: [], filmQueue: [],
		series: [{ id: 1, title: 'Show', tmdbId: 9, monitored: true, statistics: { episodeCount: 9, episodeFileCount: 1 } }],
		episodes: { 1: episodes },
		jellyfinShows: [{ Id: 'j', ProviderIds: { Tmdb: '9' } }],
		jellyfinEpisodes: { 1: episodes.filter((e) => e.hasFile).map((e) => ({ Id: `${e.id}`, ParentIndexNumber: e.seasonNumber, IndexNumber: e.episodeNumber })) }
	});
	const build = (raw: Raw) => finishTitles(buildTitles(raw, now), () => undefined, now)[0];

	it('is ready even with episodes still to come', () => {
		const t = build(world([ep(1, 1, 1, true), ep(2, 1, 2, false, '2026-03-20T00:00:00Z')]));
		expect(t.state).toMatchObject({ kind: 'ready', detail: 'Next episode: due 20 March' });
	});
	it('leads with the worst episode', () => expect(build(world([ep(1, 1, 1, true), ep(2, 1, 2, false)])).state.text).toBe('S1E2: No good copies found yet'));
	it('searches by season when a lot is missing', () => {
		const t = build(world([ep(1, 1, 1, false), ep(2, 1, 2, false), ep(3, 1, 3, false), ep(4, 2, 1, false)]));
		expect(searchCommands(t)).toEqual([{ name: 'SeasonSearch', seriesId: 1, seasonNumber: 1 }, { name: 'EpisodeSearch', episodeIds: [4] }]);
	});
	it('ignores specials', () => expect(build(world([ep(1, 1, 1, true), ep(2, 0, 1, false)])).items).toHaveLength(1));
});

describe('importing', () => {
	const item = (id: number) => ({ key: `e${id}`, label: `S1E${id}`, season: 1, episode: id, arrId: id, state: itemState(facts(), now) });
	const show = { type: 'tv', arrId: 1 } as const;
	const file = (name: string, ...eps: number[]) => ({ path: `/d/${name}`, size: 100, series: { id: 1 }, episodes: eps.map((id) => ({ id, seasonNumber: 1, episodeNumber: id })) });
	it('leaves out episodes that are not wanted, such as ones already in the library', () =>
		expect(planImport([file('a.mkv', 1), file('b.mkv', 2)], show, [item(2)]).files.map((f) => f.episodeIds)).toEqual([[2]]));
	it('leaves out a double episode if half of it is already there', () => expect(planImport([file('a.mkv', 1, 2)], show, [item(2)]).problem).toBeTruthy());
	it('does not guess between several files', () => expect(planImport([file('a.mkv'), file('b.mkv')], show, [item(1), item(2)]).problem).toBeTruthy());
	it('stops if Radarr thinks it is another film', () =>
		expect(planImport([{ path: '/d/a.mkv', size: 1, movie: { id: 7, title: 'Other' } }], { type: 'film', arrId: 1 }, [item(1)]).problem).toContain('Other'));
	it('explains the usual reason plainly', () =>
		expect(q({ status: 'completed', trackedDownloadState: 'importBlocked', ...says('Found matching movie via grab history, but release was matched to movie by ID. Manual Import required.') }).detail).toBe("Radarr isn't certain this file is the right film, so it wants you to check."));
});

describe('app warnings', () => {
	it('only blames the torrent sites when all of them are down', () => {
		expect(sitesInTrouble(['Indexers unavailable due to failures for more than 6 hours: Internet Archive'])).toBe(false);
		expect(sitesInTrouble(['All indexers are unavailable due to failures'])).toBe(true);
	});
	it('says the same thing whichever app it came from', () => {
		const text = 'Not working at the moment: Internet Archive. Any other torrent sites you have are still being searched.';
		expect(plainWarning('Indexers unavailable due to failures for more than 6 hours: Internet Archive')).toBe(text);
		expect(plainWarning('Indexers unavailable due to failures for more than 6 hours: Internet Archive (Prowlarr)')).toBe(text);
	});
	it('explains removed shows', () =>
		expect(plainWarning('Series Show A (tvdbid 1), Show B (2026) (tvdbid 2) were removed from TheTVDB')).toContain('No longer listed on TheTVDB, where the details come from: Show A, Show B (2026).'));
	it('passes on anything else', () => expect(plainWarning('Missing root folder: /tv')).toBe('Missing root folder: /tv'));
});

describe('addresses for phones', () => {
	it('swaps Docker addresses for the one the page was opened on', () => expect(publicUrl('http://172.17.0.1:8989/', 'nas')).toBe('http://nas:8989'));
	it('leaves real addresses alone', () => expect(publicUrl('https://tv.example.com/sonarr', 'nas')).toBe('https://tv.example.com/sonarr'));
	it('refuses anything that is not a web address', () => expect(publicUrl('javascript:alert(1)', 'nas')).toBeUndefined());
});
