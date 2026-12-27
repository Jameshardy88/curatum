import { isSignedIn } from '#lib/server/auth.ts';
import { getApp } from '#lib/server/db.ts';
import { getSnapshot } from '#lib/server/snapshot.ts';
import { APPS, type AppId } from '#lib/types.ts';
import { countTabs, publicUrl } from '#lib/view.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ cookies, url }) => {
	const s = await getSnapshot();
	return {
		signedIn: isSignedIn(cookies),
		at: s.at,
		counts: countTabs(s.titles),
		links: Object.fromEntries(APPS.map((id) => [id, publicUrl(getApp(id).url, url.hostname)])) as Record<AppId, string | undefined>
	};
};
