// One shared password for anything that changes things. Looking around doesn't need it.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { fail, type Cookies } from '@sveltejs/kit';
import { db, getSetting, setSetting } from '#lib/server/db.ts';

const COOKIE = 'curatum';
const DAYS = 90;
export const MIN_LENGTH = 8;

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export const hasPassword = () => !!getSetting('password');

export function setPassword(password: string): void {
	const salt = randomBytes(16);
	setSetting('password', `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`);
	db.prepare('DELETE FROM sessions').run(); // signs every device out
}

// Slows down guessing: after five wrong tries, wait a minute.
let wrong = 0;
let blockedUntil = 0;

export function checkPassword(password: string): 'ok' | 'wrong' | 'wait' {
	if (Date.now() < blockedUntil) return 'wait';
	const [salt, want] = (getSetting('password') ?? '').split(':');
	if (!salt || !want) return 'wrong';
	if (timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), 32), Buffer.from(want, 'hex'))) {
		wrong = 0;
		return 'ok';
	}
	if (++wrong >= 5) {
		wrong = 0;
		blockedUntil = Date.now() + 60_000;
	}
	return 'wrong';
}

export function signIn(cookies: Cookies, url: URL): void {
	const token = randomBytes(32).toString('base64url');
	const expires = new Date(Date.now() + DAYS * 86_400_000);
	db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
	db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)').run(hash(token), expires.toISOString());
	cookies.set(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: url.protocol === 'https:', expires });
}

export function signOut(cookies: Cookies): void {
	const token = cookies.get(COOKIE);
	if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
	cookies.delete(COOKIE, { path: '/' });
}

export function isSignedIn(cookies: Cookies): boolean {
	const token = cookies.get(COOKIE);
	if (!token) return false;
	return !!db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash(token), new Date().toISOString());
}

export const locked = () => fail(401, { message: 'Please enter the password first.' });
