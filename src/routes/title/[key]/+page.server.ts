import { error } from '@sveltejs/kit';
import { getStory } from '#lib/server/db.ts';
import { getSnapshot } from '#lib/server/snapshot.ts';
import { countTabs, viewTitle } from '#lib/view.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const s = await getSnapshot();
	const t = s.titles.find((t) => t.key === params.key);
	if (!t) error(404, "That title isn't on the list any more.");
	return { counts: countTabs(s.titles), title: viewTitle(t), story: getStory(t.key) };
};
