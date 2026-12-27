import { fail } from '@sveltejs/kit';
import { importFiles, lowerQuality, normalQuality, previewImport, previewRemoval, removeTitle, rescan, searchAgain, tryAnother } from '#lib/server/actions.ts';
import { AppError } from '#lib/server/apps.ts';
import { hasPassword, isSignedIn, locked } from '#lib/server/auth.ts';
import { getSnapshot } from '#lib/server/snapshot.ts';
import { countTabs, viewCards } from '#lib/view.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

export const load: PageServerLoad = async () => {
	const s = await getSnapshot();
	return {
		health: s.health,
		freeBytes: s.freeBytes,
		titles: viewCards(s),
		// The layout has these too, but can be a little behind this page.
		counts: countTabs(s.titles),
		newHere: !hasPassword() || s.health.every((h) => h.status === 'unset')
	};
};

async function press({ cookies, request }: RequestEvent, work: (title: string, item: string, form: FormData) => Promise<string | Record<string, unknown>>) {
	if (!isSignedIn(cookies)) return locked();
	const form = await request.formData();
	try {
		const result = await work(String(form.get('title') ?? ''), String(form.get('item') ?? ''), form);
		return typeof result === 'string' ? { message: result } : result;
	} catch (e) {
		if (!(e instanceof AppError)) throw e;
		return fail(400, { message: e.message });
	}
}

export const actions: Actions = {
	search: (event) => press(event, (title, item) => searchAgain(title, item || undefined)),
	another: (event) => press(event, tryAnother),
	look: (event) => press(event, async (title, item) => ({ preview: await previewImport(title, item) })),
	import: (event) => press(event, (title, item, form) => importFiles(title, item, String(form.get('seen') ?? ''))),
	lower: (event) => press(event, lowerQuality),
	normal: (event) => press(event, normalQuality),
	removal: (event) => press(event, async (title) => ({ removal: await previewRemoval(title) })),
	remove: (event) =>
		press(event, async (title, _, form) => ({ message: await removeTitle(title, form.get('keep') === 'yes', Number(form.get('files') ?? NaN)), removed: true })),
	rescan: (event) => press(event, rescan)
};
