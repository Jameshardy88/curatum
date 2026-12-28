// Runs the real server code against the pretend apps.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KEY, QBIT_PASSWORD, fakeWorld } from './fake-apps.ts';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'curatum-'));
const world = fakeWorld();
const db = await import('#lib/server/db.ts');
const { refresh } = await import('#lib/server/snapshot.ts');
const { importFiles, lowerQuality, normalQuality, previewImport, previewRemoval, removeTitle, searchAgain, tryAnother } = await import('#lib/server/actions.ts');
const { resetSignIns } = await import('#lib/server/apps.ts');

beforeAll(async () => {
	for (const [app, url] of Object.entries(await world.start())) {
		db.setSetting(`${app}.url`, url);
		db.setSetting(`${app}.secret`, app === 'qbittorrent' ? QBIT_PASSWORD : KEY);
	}
	db.setSetting('qbittorrent.username', 'admin');
});
afterAll(() => {
	world.stop();
	db.db.close();
});

const codes = async () => Object.fromEntries((await refresh()).titles.map((t) => [t.name, t.state.code]));

it('works out where everything is', async () => {
	const s = await refresh();
	expect(Object.fromEntries(s.health.map((h) => [h.id, h.status]))).toEqual({ seerr: 'ok', prowlarr: 'warning', sonarr: 'ok', radarr: 'ok', qbittorrent: 'ok', jellyfin: 'ok' });
	expect(s.freeBytes).toBe(2.4e12);
	expect(await codes()).toEqual({
		'The Lost Legion': 'ready', Aqueduct: 'notfound', 'Nine Hills': 'unreleased', 'Colosseum Nights': 'fake',
		'The Senator': 'unmonitored', 'Via Appia': 'downloading', 'Gladiator School': 'cantfile', 'House of Marius': 'cantfile', 'Baths and Recreation': 'ready', 'Forum Romance': 'approval'
	});
	const show = s.titles.find((t) => t.name === 'House of Marius')!;
	expect(Object.fromEntries(show.items.map((i) => [i.key.split(':')[2], i.state.code]))).toEqual({
		S1E1: 'ready', S1E2: 'ready', S2E1: 'ready', S2E2: 'filed', S2E3: 'stalled', S2E4: 'stalled', S2E5: 'cantfile', S2E6: 'notfound', S2E7: 'unreleased'
	});
	expect(JSON.stringify(s)).not.toContain('SECRET123');
	expect(JSON.stringify(s)).not.toContain(KEY);
});

it('searches for just what is missing', async () => {
	await searchAgain('tv:601');
	expect(world.log.findLast((l) => l.path === '/api/v3/command')).toMatchObject({ app: 'sonarr', body: { name: 'EpisodeSearch', episodeIds: [26] } });
	const show = (await refresh()).titles.find((t) => t.key === 'tv:601')!;
	expect(show.items.find((i) => i.key.endsWith('S2E6'))!.state.code).toBe('searching');
});

it('replaces a whole box set, and searches for every episode in it', async () => {
	await tryAnother('tv:601', 'tv:601:S2E4');
	const deletes = world.log.filter((l) => l.method === 'DELETE');
	expect(deletes.map((l) => l.path)).toEqual(['/api/v3/queue/81?removeFromClient=true&blocklist=true&skipRedownload=true']);
	expect(world.log.findLast((l) => l.path === '/api/v3/command')!.body).toEqual({ name: 'EpisodeSearch', episodeIds: [23, 24] });
	await expect(tryAnother('tv:601', 'tv:601:S2E4')).rejects.toThrow("doesn't need replacing");
});

it('never deletes a download that only needs filing, or one being moved into the library', async () => {
	await expect(tryAnother('tv:601', 'tv:601:S2E5')).rejects.toThrow("doesn't need replacing");
	await refresh();
	world.filmQueue[0].trackedDownloadState = 'importing';
	await expect(tryAnother('film:1004', 'film:1004')).rejects.toThrow('left alone');
	world.filmQueue[0].trackedDownloadState = 'importPending';
	expect(world.log.filter((l) => l.method === 'DELETE')).toHaveLength(1);
});

it('shows what is in a download, then imports exactly that', async () => {
	const { files, seen } = await previewImport('film:1008', 'film:1008');
	expect(files).toEqual([{ name: 'Gladiator.School.2024.1080p.mp4', size: 2.7e9, episodes: [], quality: 'WEBDL-1080p', worries: [] }]);
	const imports = () => world.log.filter((l) => l.body?.name === 'ManualImport');

	await expect(importFiles('film:1008', 'film:1008', 'something else')).rejects.toThrow('files have changed');
	const film = world.movies.find((m) => m.id === 8)!;
	film.hasFile = true;
	await expect(importFiles('film:1008', 'film:1008', seen)).rejects.toThrow('already has this');
	film.hasFile = false;
	world.files.AAA8.push({ path: '/downloads/gs/codec.exe', size: 5 });
	await expect(previewImport('film:1008', 'film:1008')).rejects.toThrow('harmful');
	world.files.AAA8.pop();
	expect(imports()).toHaveLength(0);

	await importFiles('film:1008', 'film:1008', seen);
	expect(imports()).toHaveLength(1);
	expect(imports()[0]).toMatchObject({ app: 'radarr', body: { importMode: 'auto', files: [{ path: '/downloads/gs/Gladiator.School.2024.1080p.mp4', movieId: 8, downloadId: 'AAA8' }] } });
	expect((await codes())['Gladiator School']).toBe('importing');
});

it('imports an episode as the right episode', async () => {
	const { files, seen } = await previewImport('tv:601', 'tv:601:S2E5');
	expect(files[0].episodes).toEqual(['S2E5 Part 5']);
	await importFiles('tv:601', 'tv:601:S2E5', seen);
	expect(world.log.findLast((l) => l.body?.name === 'ManualImport')!.body.files[0]).toMatchObject({ seriesId: 1, episodeIds: [25] });
});

it('accepts lower quality for one title only, and can go back', async () => {
	const film = (id: number) => world.movies.find((m) => m.id === id)!;
	await lowerQuality('film:1002');
	expect(world.profiles.radarr).toHaveLength(2);
	expect(film(2).qualityProfileId).toBe(world.profiles.radarr[1].id);
	expect(film(3).qualityProfileId).toBe(4);
	expect(world.log.findLast((l) => l.path === '/api/v3/command')!.body).toEqual({ name: 'MoviesSearch', movieIds: [2] });
	await lowerQuality('film:1002'); // pressing twice doesn't pile up profiles
	expect(world.profiles.radarr).toHaveLength(2);
	await normalQuality('film:1002');
	expect(film(2).qualityProfileId).toBe(4);
	await lowerQuality('film:1002');
	expect(world.profiles.radarr).toHaveLength(2);
});

it('removes nothing if any app cannot be checked, or the library has changed', async () => {
	const deletes = () => world.log.filter((l) => l.method === 'DELETE' || l.path.endsWith('/delete')).length;
	const before = deletes();
	world.down.add('seerr');
	await expect(removeTitle('film:1002', false, 0)).rejects.toThrow("Nothing was removed, as Seerr couldn't be checked");
	world.down.clear();
	await expect(removeTitle('film:1001', false, 0)).rejects.toThrow('library has changed');
	await expect(removeTitle('film:1001', false, NaN)).rejects.toThrow('library has changed');
	expect(deletes()).toBe(before);
	await refresh();
});

it('gives up on missing episodes but keeps the finished ones', async () => {
	world.requests.push({ ...world.requests[6], id: 8, media: { id: 908, tmdbId: 601, status: 4 } });
	await refresh();
	expect(await previewRemoval('tv:601')).toEqual({ files: 4, downloads: 1, requests: 1, canKeep: true });
	await removeTitle('tv:601', true, 4);
	expect(world.series.some((s) => s.id === 1)).toBe(true);
	expect(world.tvQueue).toHaveLength(0);
	expect(world.requests.some((r) => r.id === 8)).toBe(false);
	// Aired and missing episodes are off. The one that isn't out yet is still wanted.
	expect(world.log.findLast((l) => l.path === '/api/v3/episode/monitor')!.body).toMatchObject({ monitored: false, episodeIds: [23, 24, 25, 26, 1] });
	const show = (await refresh()).titles.find((t) => t.key === 'tv:601');
	expect(show?.items.filter((i) => i.state.kind === 'attention').map((i) => i.state.code) ?? []).toEqual([]);
});

it('removes a title from every app, and only deletes library files it said it would', async () => {
	// Nothing in the library, so its folder is left alone.
	expect(await previewRemoval('film:1002')).toEqual({ files: 0, downloads: 0, requests: 1, canKeep: false });
	await removeTitle('film:1002', false, 0);
	expect(world.log.findLast((l) => l.method === 'DELETE')!.path).toBe('/api/v3/movie/2?deleteFiles=false&addImportExclusion=true');
	// A download in progress goes too.
	await removeTitle('film:1007', false, 0);
	expect(world.filmQueue.some((q) => q.movieId === 7)).toBe(false);
	// One that's finished: file, torrent, request and all.
	expect((await previewRemoval('film:1001')).files).toBe(1);
	await removeTitle('film:1001', false, 1);
	expect(world.log.findLast((l) => l.method === 'DELETE')!.path).toBe('/api/v3/movie/1?deleteFiles=true&addImportExclusion=true');
	expect(world.torrents.map((t) => t.hash)).not.toContain('aaa1');
	expect(world.log.at(-1)!.path).toBe('/Library/Refresh');
	// Only ever a request.
	await removeTitle('film:2001', false, 0);
	expect(world.requests.map((r) => r.id)).not.toContain(4);
	const names = Object.keys(await codes());
	for (const n of ['Aqueduct', 'Via Appia', 'The Lost Legion', 'Forum Romance']) expect(names).not.toContain(n);
	expect(names).toContain('The Senator');
});

it('carries on when apps are down', async () => {
	world.down.add('radarr').add('jellyfin');
	const s = await refresh();
	expect(s.health.filter((h) => h.status === 'down').map((h) => h.id)).toEqual(['radarr', 'jellyfin']);
	expect(s.titles.find((t) => t.key === 'film:1005')!.state).toMatchObject({ kind: 'unknown', text: "Radarr can't be checked right now" });
	expect(s.titles.find((t) => t.key === 'tv:602')!.state.code).toBe('filed-unchecked');
	world.down.clear();
	expect((await codes())['The Senator']).toBe('unmonitored');
});

it('does not keep retrying a refused qBittorrent password', async () => {
	db.setSetting('qbittorrent.secret', 'wrong');
	resetSignIns();
	const tries = () => world.log.filter((l) => l.path === '/api/v2/auth/login').length;
	const before = tries();
	await refresh();
	const s = await refresh();
	expect(tries() - before).toBe(1);
	expect(s.health.find((h) => h.id === 'qbittorrent')!.message).toBe('The username or password was refused');
});
