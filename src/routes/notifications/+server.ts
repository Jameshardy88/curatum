// Turning notifications on and off for one phone.
import { json } from '@sveltejs/kit';
import { isSignedIn } from '#lib/server/auth.ts';
import { getPhone, isDeliveryService, publicKey, removePhone, savePhone, sendTo } from '#lib/server/push.ts';
import type { RequestHandler } from './$types';

const short = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 1000;

export const POST: RequestHandler = async ({ request, cookies }) => {
	const say = (message: string, status: number) => json({ message }, { status });
	if (!isSignedIn(cookies)) return say('Please enter the password first.', 401);
	const body = await request.json().catch(() => undefined);
	const { act, endpoint, p256dh, auth, ready, stuck } = body ?? {};
	if (act === 'key') return json({ key: publicKey() });
	if (!short(endpoint) || !isDeliveryService(endpoint)) return say("This browser's notifications aren't supported.", 400);

	if (act === 'on') {
		if (!short(p256dh) || !short(auth)) return say("This browser's notifications aren't supported.", 400);
		savePhone({ endpoint, p256dh, auth, ready: ready === true, stuck: stuck === true });
		return json({ on: true });
	}
	if (act === 'off') {
		removePhone(endpoint);
		return json({ on: false });
	}
	const phone = getPhone(endpoint);
	if (act === 'status') return json(phone ? { on: true, ready: phone.ready, stuck: phone.stuck } : { on: false });
	if (act === 'test') {
		const sent = !!phone && (await sendTo(phone, { kind: 'ready', title: 'Curatum is working', body: "This is what a notification looks like.", url: '/', tag: 'test' }));
		return sent ? json({ sent }) : say("That didn't send. Turn notifications off and on again, then retry.", 502);
	}
	return say('Not understood.', 400);
};
