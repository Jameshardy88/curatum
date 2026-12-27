// Shared by every button that asks the server to do something.
import { invalidateAll } from '$app/navigation';
import type { SubmitFunction } from '$app/forms';

export const toast = $state<{ text: string; bad: boolean; id: number }>({ text: '', bad: false, id: 0 });

let timer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, bad = false): void {
	Object.assign(toast, { text, bad, id: toast.id + 1 });
	clearTimeout(timer);
	timer = setTimeout(() => (toast.text = ''), bad ? 12_000 : 7_000);
}

/** For use:enhance. Shows the reply, then refreshes the page. `done` can return true to skip both. */
export const press = (start: () => void, done: (data: Record<string, unknown> | undefined) => boolean | void): SubmitFunction => () => {
	start();
	return async ({ result }) => {
		const data = result.type === 'success' || result.type === 'failure' ? result.data : undefined;
		if (done(data)) return;
		if (typeof data?.message === 'string') say(data.message, result.type === 'failure');
		else if (result.type === 'error') say('Something went wrong. Please try again.', true);
		// Refresh in place. The usual update() would jump to the main list from a title's own page.
		if (result.type !== 'error') await invalidateAll();
	};
};
