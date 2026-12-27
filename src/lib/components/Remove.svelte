<!-- Takes a title out of every app. The first press only looks, then says exactly what would go. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { press, say } from '#lib/press.svelte.ts';
	import type { Removal } from '#lib/types.ts';

	interface Props {
		title: { key: string; type: 'film' | 'tv'; name: string };
		signedIn: boolean;
		/** Go back to the list afterwards, as this title's own page will have gone. */
		leave?: boolean;
	}
	let { title, signedIn, leave = false }: Props = $props();

	let busy = $state(false);
	let found = $state<Removal>();
	const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
	const going = $derived(
		found && [found.requests && 'the request', found.downloads && count(found.downloads, 'unfinished download')].filter(Boolean).join(' and ')
	);
	const library = $derived(found && (title.type === 'film' ? 'the film in your library' : `${count(found.files, 'episode')} in your library`));
</script>

{#if !signedIn}
	<a class="button" href="/login">🔒 Remove</a>
{:else}
	<form
		method="POST"
		action="/?/{found ? 'remove' : 'removal'}"
		use:enhance={press(
			() => (busy = true),
			(data) => {
				busy = false;
				found = data?.removal as Removal | undefined;
				if (data?.removed && leave) {
					say(String(data.message));
					goto('/', { invalidateAll: true });
					return true;
				}
				return !!found;
			}
		)}
	>
		<input type="hidden" name="title" value={title.key} />
		{#if found}
			<input type="hidden" name="files" value={found.files} />
			<div class="small ask">
				<p><strong>Remove {title.name} from all your apps?</strong></p>
				{#if going}<p>This cancels {going}.</p>{/if}
				{#if found.files}<p class="bad"><strong>It also deletes {library} for good.</strong></p>{:else}<p>There's nothing in your library to lose.</p>{/if}
				<p class="muted">You can request it again later.</p>
			</div>
			<div class="row">
				{#if found.canKeep}<button class="primary" name="keep" value="yes" disabled={busy}>Keep those, stop looking for the rest</button>{/if}
				<button class="danger" disabled={busy}>{busy ? 'Working on it...' : found.files ? (title.type === 'film' ? 'Delete it and remove' : `Delete ${count(found.files, 'episode')} and remove`) : 'Yes, remove it'}</button>
				<button type="button" class="ghost" disabled={busy} onclick={() => (found = undefined)}>Cancel</button>
			</div>
		{:else}
			<button disabled={busy}>{busy ? 'Checking...' : 'Remove'}</button>
		{/if}
	</form>
{/if}

<style>
	p {
		margin: 0 0 0.4rem;
	}
	.danger {
		background: #991b1b;
		border-color: #ef4444;
		color: #fff;
	}
</style>
