<!-- The buttons that put something right. -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { APP_NAMES, type AppId, type ImportFile, type State } from '#lib/types.ts';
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
	let preview = $state<{ files: ImportFile[]; seen: string }>();
	const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`);
	const names = { search: 'Search again', another: 'Try another copy', rescan: 'Rescan Jellyfin', import: 'Import' };
	const action = $derived((s.action === 'another' || s.action === 'import') && !canReplace ? undefined : s.action);
	const href = $derived(s.open && linkFor(s.open, links[s.open], title, s.openQueue));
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
				action="/?/{action === 'import' && !preview ? 'look' : action}"
				use:enhance={() => {
					busy = true;
					return async ({ result, update }) => {
						const found = result.type === 'success' ? (result.data?.preview as typeof preview) : undefined;
						// Looking inside a download only shows what's there. Nothing has changed yet.
						if (found) preview = found;
						else {
							await update();
							preview = undefined;
						}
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
				{:else if action === 'import' && preview}
					<input type="hidden" name="seen" value={preview.seen} />
					<p class="small ask">Is this the right {title.type === 'film' ? 'film' : 'show'}? It will be moved into your library.</p>
					<ul class="files small">
						{#each preview.files as f (f.name)}
							<li>
								<strong>{f.name}</strong><br />
								{size(f.size)}{f.quality ? `, ${f.quality}` : ''}{f.episodes.length ? `, going in as ${f.episodes.join(' and ')}` : ''}
								{#each f.worries as w (w)}<br /><span class="worry">Worth checking: {w}</span>{/each}
							</li>
						{/each}
					</ul>
					<div class="row">
						<button class="primary" disabled={busy}>{busy ? 'Working on it...' : 'Yes, import'}</button>
						<button type="button" class="ghost" disabled={busy} onclick={() => (preview = undefined)}>Cancel</button>
					</div>
				{:else if action === 'import'}
					<button disabled={busy}>{busy ? 'Looking inside...' : names[action]}</button>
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
	.files {
		margin: 0 0 0.6rem;
		padding-left: 1.1rem;
		overflow-wrap: anywhere;
	}
	.worry {
		color: var(--warn);
	}
</style>
