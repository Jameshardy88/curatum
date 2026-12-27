import { error } from '@sveltejs/kit';
import { getStory } from '#lib/server/db.ts';
import { getSnapshot } from '#lib/server/snapshot.ts';
import { viewTitle } from '#lib/view.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const t = (await getSnapshot()).titles.find((t) => t.key === params.key);
	if (!t) error(404, "That title isn't on the list any more.");
	return { title: viewTitle(t), story: getStory(t.key) };
};
