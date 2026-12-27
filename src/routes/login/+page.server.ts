import { fail, redirect } from '@sveltejs/kit';
import { checkPassword, hasPassword, signIn } from '#lib/server/auth.ts';
import type { Actions, PageServerLoad } from './$types';

/** Only ever send people back to one of our own pages. */
const backTo = (url: URL) => (url.searchParams.get('back') === 'settings' ? '/settings' : '/');

export const load: PageServerLoad = () => {
	if (!hasPassword()) redirect(303, '/settings');
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const result = checkPassword(String((await request.formData()).get('password') ?? ''));
		if (result === 'wait') return fail(429, { message: 'Too many wrong tries. Wait a minute, then try again.' });
		if (result === 'wrong') return fail(400, { message: "That's not the right password." });
		signIn(cookies, url);
		redirect(303, backTo(url));
	}
};
