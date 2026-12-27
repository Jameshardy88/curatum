// The database: one SQLite file in DATA_DIR (default ./data).
// It holds settings (including the keys for each app) and a history of each title's steps.

import Database from 'better-sqlite3';
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AppId, Item } from '#lib/types.ts';

const DATA_DIR = process.env.DATA_DIR || 'data';
mkdirSync(DATA_DIR, { recursive: true });
const file = join(DATA_DIR, 'curatum.db');

export const db = new Database(file);
try {
	chmodSync(file, 0o600); // it holds keys, so only this app should read it
} catch {
	// Some NAS folders don't allow this. Carry on.
}
db.pragma('journal_mode = WAL');

// Each entry runs once, in order. Only ever add to the end of this list.
const migrations = [
	`
	CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
	CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
	CREATE TABLE states (
		item_key TEXT PRIMARY KEY,
		code TEXT NOT NULL,
		since TEXT NOT NULL,
		seen_at TEXT NOT NULL
	);
	CREATE TABLE events (
		id INTEGER PRIMARY KEY,
		title_key TEXT NOT NULL,
		label TEXT NOT NULL,
		text TEXT NOT NULL,
		at TEXT NOT NULL
	);
	CREATE INDEX events_title ON events (title_key, id);
	`,
	`
	CREATE TABLE phones (
		endpoint TEXT PRIMARY KEY,
		p256dh TEXT NOT NULL,
		auth TEXT NOT NULL,
		ready INTEGER NOT NULL,
		stuck INTEGER NOT NULL,
		added_at TEXT NOT NULL
	);
	CREATE TABLE told (key TEXT PRIMARY KEY);
	`
];
const version = db.pragma('user_version', { simple: true }) as number;
for (let i = version; i < migrations.length; i++) {
	db.transaction(() => {
		db.exec(migrations[i]);
		db.pragma(`user_version = ${i + 1}`);
	})();
}

// ---------- Settings ----------

export function getSetting(key: string): string | undefined {
	return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
}

export function setSetting(key: string, value: string): void {
	db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
}

export interface AppConfig {
	url: string;
	/** API key, or the password for qBittorrent. */
	secret: string;
	/** Only used by qBittorrent. */
	username: string;
}

// 172.17.0.1 is Docker's fixed address for the NAS itself.
export const DEFAULT_URLS: Record<AppId, string> = {
	seerr: 'http://172.17.0.1:5055',
	prowlarr: 'http://172.17.0.1:9696',
	sonarr: 'http://172.17.0.1:8989',
	radarr: 'http://172.17.0.1:7878',
	qbittorrent: 'http://172.17.0.1:44467',
	jellyfin: 'http://172.17.0.1:8096'
};

export function getApp(id: AppId): AppConfig {
	return {
		url: getSetting(`${id}.url`) || DEFAULT_URLS[id],
		secret: getSetting(`${id}.secret`) ?? '',
		username: getSetting(`${id}.username`) ?? ''
	};
}

// ---------- History ----------

export interface StoryLine {
	label: string;
	text: string;
	at: string;
}

/**
 * Notes down anything that has changed, and returns when each item got to where it is now,
 * plus which ones have only just become ready.
 * Items that can't be checked are left alone, so an app being down doesn't reset the clock.
 */
export const recordStates = db.transaction((items: { titleKey: string; item: Item }[], at: string): { since: Map<string, string>; arrived: Set<string> } => {
	const since = new Map<string, string>();
	const arrived = new Set<string>();
	const find = db.prepare('SELECT code, since FROM states WHERE item_key = ?');
	const save = db.prepare(
		`INSERT INTO states (item_key, code, since, seen_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (item_key) DO UPDATE SET code = excluded.code, since = excluded.since, seen_at = excluded.seen_at`
	);
	const log = db.prepare('INSERT INTO events (title_key, label, text, at) VALUES (?, ?, ?, ?)');
	for (const { titleKey, item } of items) {
		if (item.state.kind === 'unknown') continue;
		const old = find.get(item.key) as { code: string; since: string } | undefined;
		const from = old?.code === item.state.code ? old.since : at;
		since.set(item.key, from);
		if (old && old.code !== 'ready' && item.state.code === 'ready') arrived.add(item.key);
		save.run(item.key, item.state.code, from, at);
		// Things already finished when first seen have no story to tell.
		if (old?.code !== item.state.code && (old || item.state.kind !== 'ready'))
			log.run(titleKey, item.label, item.state.text.replace(/^Downloading, \d+%$/, 'Started downloading'), at);
	}
	const cutoff = new Date(Date.parse(at) - 90 * 86_400_000).toISOString();
	db.prepare('DELETE FROM events WHERE at < ?').run(cutoff);
	db.prepare('DELETE FROM states WHERE seen_at < ?').run(cutoff);
	return { since, arrived };
});

export function addEvent(titleKey: string, label: string, text: string): void {
	db.prepare('INSERT INTO events (title_key, label, text, at) VALUES (?, ?, ?, ?)').run(titleKey, label, text, new Date().toISOString());
}

/** Clears a removed title's history, so it starts afresh if it's ever requested again. */
export function forgetTitle(titleKey: string, itemKeys: string[]): void {
	db.prepare('DELETE FROM events WHERE title_key = ?').run(titleKey);
	const gone = db.prepare('DELETE FROM states WHERE item_key = ?');
	const told = db.prepare('DELETE FROM told WHERE key IN (?, ?)');
	for (const k of itemKeys) {
		gone.run(k);
		told.run(`ready:${k}`, `stuck:${k}`);
	}
}

/** The latest few lines of a title's story, newest first. */
export function getStory(titleKey: string, limit = 12): StoryLine[] {
	return db.prepare('SELECT label, text, at FROM events WHERE title_key = ? ORDER BY id DESC LIMIT ?').all(titleKey, limit) as StoryLine[];
}
