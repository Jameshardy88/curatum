import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { startWatching } from '#lib/server/snapshot.ts';

export const init: ServerInit = () => startWatching();

export const handle: Handle = async ({ event, resolve }) => {
	const res = await resolve(event);
	// Stops other websites putting Curatum inside their own page to trick someone into pressing a button.
	res.headers.set('X-Frame-Options', 'DENY');
	res.headers.set('Referrer-Policy', 'same-origin');
	return res;
};
