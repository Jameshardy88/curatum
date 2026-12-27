// Sends notifications to phones. Each phone gives us an address at its browser's delivery
// service (Google's, for Chrome). Messages are scrambled so only that phone can read them.

import * as webpush from 'web-push';
import { db, getSetting, setSetting } from '#lib/server/db.ts';
import { findNews, type Message } from '#lib/news.ts';
import type { Title } from '#lib/types.ts';

export interface Phone {
	endpoint: string;
	p256dh: string;
	auth: string;
	ready: boolean;
	stuck: boolean;
}
type Row = Omit<Phone, 'ready' | 'stuck'> & { ready: number; stuck: number };

/** Only ever send to the browsers' own delivery services, never to an address someone made up. */
const SERVICES = /^(fcm\.googleapis\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
export function isDeliveryService(endpoint: string): boolean {
	if (!URL.canParse(endpoint)) return false;
	const u = new URL(endpoint);
	return u.protocol === 'https:' && !u.port && !u.username && SERVICES.test(u.hostname);
}

/** This Curatum's own pair of keys, made once. Changing them would silence every phone. */
function keys(): { publicKey: string; privateKey: string } {
	const saved = getSetting('push.keys');
	if (saved) return JSON.parse(saved);
	const made = webpush.generateVAPIDKeys();
	setSetting('push.keys', JSON.stringify(made));
	return made;
}
export const publicKey = () => keys().publicKey;

const fromRow = (r: Row): Phone => ({ ...r, ready: !!r.ready, stuck: !!r.stuck });
const phones = () => (db.prepare('SELECT endpoint, p256dh, auth, ready, stuck FROM phones').all() as Row[]).map(fromRow);
export function getPhone(endpoint: string): Phone | undefined {
	const row = db.prepare('SELECT endpoint, p256dh, auth, ready, stuck FROM phones WHERE endpoint = ?').get(endpoint) as Row | undefined;
	return row && fromRow(row);
}
export function savePhone(p: Phone): void {
	db.prepare(
		`INSERT INTO phones (endpoint, p256dh, auth, ready, stuck, added_at) VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, ready = excluded.ready, stuck = excluded.stuck`
	).run(p.endpoint, p.p256dh, p.auth, Number(p.ready), Number(p.stuck), new Date().toISOString());
}
export const removePhone = (endpoint: string) => void db.prepare('DELETE FROM phones WHERE endpoint = ?').run(endpoint);

type Sender = (phone: Phone, text: string) => Promise<unknown>;
let sender: Sender = (p, text) =>
	webpush.sendNotification({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, text, {
		vapidDetails: { subject: 'mailto:curatum@example.com', ...keys() },
		TTL: 86_400,
		urgency: 'high',
		timeout: 10_000
	});
/** For tests, so nothing is really sent. */
export const useSender = (s: Sender) => void (sender = s);

/** Returns whether it was accepted for delivery. */
export async function sendTo(phone: Phone, message: Message): Promise<boolean> {
	try {
		await sender(phone, JSON.stringify(message));
		return true;
	} catch (e) {
		const status = (e as { statusCode?: number }).statusCode;
		// The app was uninstalled, or notifications were switched off on the phone.
		if (status === 404 || status === 410) removePhone(phone.endpoint);
		else console.error('A notification could not be sent:', status ?? (e as { code?: string }).code ?? 'unknown reason');
		return false;
	}
}

/** Tells phones about anything new. Remembers what's been said even if no phone is listening, so turning it on doesn't bring a flood. */
export async function announce(titles: Title[], arrived: Set<string>, now: Date): Promise<void> {
	const told = new Set((db.prepare('SELECT key FROM told').all() as { key: string }[]).map((r) => r.key));
	const { messages, tell, forget } = findNews(titles, arrived, told, now);
	db.transaction(() => {
		const drop = db.prepare('DELETE FROM told WHERE key = ?');
		for (const k of forget) drop.run(k);
		const add = db.prepare('INSERT OR IGNORE INTO told (key) VALUES (?)');
		for (const k of tell) add.run(k);
	})();
	await Promise.all(phones().flatMap((p) => messages.filter((m) => p[m.kind]).map((m) => sendTo(p, m))));
}
