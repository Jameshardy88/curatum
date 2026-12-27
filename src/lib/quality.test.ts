import { expect, it } from 'vitest';
import { fakeWorld } from '../../tests/fake-apps.ts';
import { isLowered, lowerProfile, normalName } from '#lib/quality.ts';

const usual = fakeWorld().profiles.sonarr[0];
const allowed = (items: any[]) => items.filter((i) => i.allowed).map((i) => i.name ?? i.quality.name);

it('adds decent lower qualities, but not cinema recordings or anything bigger', () => {
	const lower = lowerProfile(usual)!;
	expect(allowed(lower.items)).toEqual(['SDTV', 'DVD', 'WEB 480p', 'HDTV-720p', 'WEB 1080p']);
	expect(lower.items[5].items!.every((i) => i.allowed)).toBe(true);
	expect(lower).toMatchObject({ cutoff: 1003, upgradeAllowed: true });
	expect(lower.id).toBeUndefined();
	expect(allowed(usual.items)).toEqual(['WEB 1080p']); // the usual one is untouched
});

it('recognises its own, and knows when there is nothing to add', () => {
	const lower = { ...lowerProfile(usual)!, id: 9 } as typeof usual;
	expect(isLowered([usual, lower], 9)).toBe(true);
	expect(isLowered([usual, lower], 4)).toBe(false);
	expect(normalName(lower)).toBe('HD-1080p');
	expect(lowerProfile(lower)).toBeUndefined();
});
