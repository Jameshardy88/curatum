export function ago(iso: string, now: string): string {
	const mins = Math.round((Date.parse(now) - Date.parse(iso)) / 60_000);
	const say = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'} ago`;
	if (mins < 2) return 'just now';
	if (mins < 60) return say(mins, 'minute');
	if (mins < 60 * 24) return say(Math.round(mins / 60), 'hour');
	return say(Math.round(mins / 60 / 24), 'day');
}
