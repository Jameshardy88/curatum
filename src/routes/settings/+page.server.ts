import { fail, redirect } from '@sveltejs/kit';
import { resetSignIns } from '#lib/server/apps.ts';
import { MIN_LENGTH, hasPassword, isSignedIn, locked, setPassword, signIn, signOut } from '#lib/server/auth.ts';
import { getApp, setSetting } from '#lib/server/db.ts';
import { getSnapshot, refreshAfterChange } from '#lib/server/snapshot.ts';
import { APPS } from '#lib/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ cookies }) => {
	if (!hasPassword()) return { firstTime: true, apps: [] };
	if (!isSignedIn(cookies)) redirect(303, '/login?back=settings');
	const { health } = await getSnapshot();
	return {
		firstTime: false,
		// Say whether a key is saved, but never send the key itself.
		apps: APPS.map((id) => {
			const { url, username, secret } = getApp(id);
			return { url, username, saved: !!secret, health: health.find((h) => h.id === id)! };
		})
	};
};

const newPassword = (form: FormData) => {
	const password = String(form.get('password') ?? '');
	return password.length >= MIN_LENGTH ? password : undefined;
};
const tooShort = () => fail(400, { message: `Use at least ${MIN_LENGTH} characters.` });

export const actions: Actions = {
	/** Choosing the password for the first time, or changing it once signed in. */
	password: async ({ request, cookies, url }) => {
		if (hasPassword() && !isSignedIn(cookies)) return locked();
		const password = newPassword(await request.formData());
		if (!password) return tooShort();
		setPassword(password);
		signIn(cookies, url);
		return { message: 'Password saved. Other devices will need to enter it again.' };
	},
	apps: async ({ request, cookies }) => {
		if (!isSignedIn(cookies)) return locked();
		const form = await request.formData();
		const text = (name: string) => String(form.get(name) ?? '').trim();
		const urls = new Map<string, string>();
		for (const id of APPS) {
			const raw = text(`${id}.url`);
			const url = raw && !/^https?:\/\//i.test(raw) ? `http://${raw}` : raw;
			if (url && !URL.canParse(url)) return fail(400, { message: `That address doesn't look right: ${raw}` });
			urls.set(id, url);
		}
		for (const id of APPS) {
			const moved = urls.get(id) && new URL(urls.get(id)!).origin !== new URL(getApp(id).url).origin;
			setSetting(`${id}.url`, urls.get(id)!);
			const secret = text(`${id}.secret`);
			if (secret) setSetting(`${id}.secret`, secret);
			// A saved key only goes to the address it was entered for.
			else if (moved || form.has(`${id}.forget`)) setSetting(`${id}.secret`, '');
		}
		setSetting('qbittorrent.username', text('qbittorrent.username'));
		resetSignIns();
		await refreshAfterChange();
		return { message: 'Saved, and checked each app. See below for how they got on.' };
	},
	signout: ({ cookies }) => {
		signOut(cookies);
		redirect(303, '/');
	}
};
