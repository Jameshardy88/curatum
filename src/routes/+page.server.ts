import { fail } from '@sveltejs/kit';
import { importFiles, lowerQuality, normalQuality, previewImport, rescan, searchAgain, tryAnother } from '#lib/server/actions.ts';
import { AppError } from '#lib/server/apps.ts';
import { hasPassword, isSignedIn, locked } from '#lib/server/auth.ts';
import { getApp, getStories } from '#lib/server/db.ts';
import { getSnapshot } from '#lib/server/snapshot.ts';
import { APPS, type AppId } from '#lib/types.ts';
import { publicUrl, viewTitles } from '#lib/view.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const s = await getSnapshot();
	const { titles, counts } = viewTitles(s);
	const stories = getStories();
	return {
		at: s.at,
		health: s.health,
		freeBytes: s.freeBytes,
		counts,
		titles: titles.map((t) => ({ ...t, story: stories[t.key] ?? [] })),
		links: Object.fromEntries(APPS.map((id) => [id, publicUrl(getApp(id).url, url.hostname)])) as Record<AppId, string | undefined>,
		newHere: !hasPassword() || s.health.every((h) => h.status === 'unset')
	};
};

async function press({ cookies, request }: RequestEvent, work: (title: string, item: string, form: FormData) => Promise<string | Awaited<ReturnType<typeof previewImport>>>) {
	if (!isSignedIn(cookies)) return locked();
	const form = await request.formData();
	try {
		const result = await work(String(form.get('title') ?? ''), String(form.get('item') ?? ''), form);
		return typeof result === 'string' ? { message: result } : { preview: result };
	} catch (e) {
		if (!(e instanceof AppError)) throw e;
		return fail(400, { message: e.message });
	}
}

export const actions: Actions = {
	search: (event) => press(event, (title, item) => searchAgain(title, item || undefined)),
	another: (event) => press(event, tryAnother),
	look: (event) => press(event, previewImport),
	import: (event) => press(event, (title, item, form) => importFiles(title, item, String(form.get('seen') ?? ''))),
	lower: (event) => press(event, lowerQuality),
	normal: (event) => press(event, normalQuality),
	rescan: (event) => press(event, rescan)
};
