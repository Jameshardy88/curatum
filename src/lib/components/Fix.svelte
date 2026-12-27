<!-- The buttons that put something right. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { APP_NAMES, type AppId, type State } from '#lib/types.ts';
	import { linkFor } from '#lib/view.ts';

	interface Props {
		state: State;
		title: { key: string; type: 'film' | 'tv'; slug?: string };
		/** Which episode. Leave out to mean the whole title. */
		item?: string;
		/** How many episodes are in this download. */
		sharing?: number;
		canReplace?: boolean;
		signedIn: boolean;
		links: Record<AppId, string | undefined>;
	}
	let { state: s, title, item, sharing = 1, canReplace = true, signedIn, links }: Props = $props();

	let busy = $state(false);
	let sure = $state(false);
	const names = { search: 'Search again', another: 'Try another copy', rescan: 'Rescan Jellyfin' };
	const action = $derived(s.action === 'another' && !canReplace ? undefined : s.action);
	const href = $derived(s.open && linkFor(s.open, links[s.open], title));
</script>

{#if action || href}
	<div class="row fix">
		{#if action && !signedIn}
			<a class="button" href="/login">🔒 {names[action]}</a>
		{:else if action === 'another' && !sure}
			<button type="button" onclick={() => (sure = true)}>{names[action]}</button>
		{:else if action}
			<form
				method="POST"
				action="/?/{action}"
				use:enhance={() => {
					busy = true;
					return async ({ update }) => {
						await update();
						busy = sure = false;
					};
				}}
			>
				<input type="hidden" name="title" value={title.key} />
				<input type="hidden" name="item" value={item ?? ''} />
				{#if action === 'another'}
					<p class="small ask">
						Delete this download and look for a different one?
						{#if sharing > 1}It's a box set, so this covers <strong>{sharing} episodes</strong>.{/if}
					</p>
					<div class="row">
						<button class="primary" disabled={busy}>{busy ? 'Working on it...' : 'Yes, try another'}</button>
						<button type="button" class="ghost" disabled={busy} onclick={() => (sure = false)}>Cancel</button>
					</div>
				{:else}
					<button disabled={busy}>{busy ? 'Working on it...' : names[action]}</button>
				{/if}
			</form>
		{/if}
		{#if href && s.open}
			<a class="button" {href} target="_blank" rel="noopener noreferrer">Open {APP_NAMES[s.open]}</a>
		{/if}
	</div>
{/if}

<style>
	.fix {
		margin-top: 0.6rem;
	}
	.ask {
		margin: 0 0 0.5rem;
	}
</style>
