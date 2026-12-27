// Accepting a lower picture quality for one film or show. Pure functions.

import type { NewQualityProfile, QualityItem, QualityProfile } from '#lib/raw.ts';

/** Added to the name of the usual quality profile, which is how Curatum recognises its own. */
const SUFFIX = ' (lower quality is fine)';

export const isLowered = (profiles: QualityProfile[] | undefined, id: number | undefined) =>
	!!profiles?.find((p) => p.id === id)?.name.endsWith(SUFFIX);

export const loweredName = (p: QualityProfile) => p.name + SUFFIX;
export const normalName = (p: QualityProfile) => p.name.slice(0, -SUFFIX.length);

/** Proper copies only: no cinema recordings, preview discs, or huge untouched disc copies. */
function decent({ quality: q }: QualityItem): boolean {
	if (!q || /cam|telesync|telecine|workprint|scr|regional|unknown|raw|disk|dvd-r|remux/i.test(q.name)) return false;
	return (!q.modifier || q.modifier === 'none') && [480, 540, 576, 720, 1080].includes(q.resolution ?? 0);
}

/**
 * A copy of the usual profile that also accepts everything decent below the best it takes now.
 * Everything else stays the same, including which quality it would like best.
 * Returns undefined if that wouldn't add anything.
 */
export function lowerProfile(p: QualityProfile): NewQualityProfile | undefined {
	const best = p.items.findLastIndex((i) => i.allowed);
	let added = false;
	const items = p.items.map((item, n) => {
		if (item.allowed || n > best) return item;
		const parts = item.items?.length ? item.items : [item];
		if (!parts.every(decent)) return item;
		added = true;
		return { ...item, allowed: true, items: item.items?.map((i) => ({ ...i, allowed: true })) ?? [] };
	});
	if (!added) return undefined;
	const { id: _id, ...rest } = p;
	return { ...rest, name: loweredName(p), items };
}
