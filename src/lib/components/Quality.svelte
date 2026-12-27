<!-- Accept a lower picture quality for one title, or go back to normal. -->
<script lang="ts">
	import { enhance } from '$app/forms';

	interface Props {
		title: { key: string; type: 'film' | 'tv'; lowered?: boolean; canLower: boolean };
		signedIn: boolean;
	}
	let { title, signedIn }: Props = $props();

	let busy = $state(false);
	let sure = $state(false);
</script>

{#if title.canLower || title.lowered}
	<div class="quality">
		{#if title.lowered}<p class="small muted">Lower quality is fine for this one.</p>{/if}
		{#if !signedIn}
			{#if title.canLower}<a class="button" href="/login">🔒 Accept lower quality</a>{/if}
		{:else if title.canLower && !sure}
			<button type="button" onclick={() => (sure = true)}>Accept lower quality</button>
		{:else}
			<form
				method="POST"
				action="/?/{title.lowered ? 'normal' : 'lower'}"
				use:enhance={() => {
					busy = true;
					return async ({ update }) => {
						await update();
						busy = sure = false;
					};
				}}
			>
				<input type="hidden" name="title" value={title.key} />
				{#if title.lowered}
					<button disabled={busy}>{busy ? 'Working on it...' : 'Back to normal quality'}</button>
				{:else}
					<p class="small">
						Accept DVD or ordinary TV quality too, and search again? Only for this {title.type === 'film' ? 'film' : 'show, including any new episodes'}.
						Blurry cinema recordings are still left out.
					</p>
					<div class="row">
						<button class="primary" disabled={busy}>{busy ? 'Working on it...' : 'Yes, lower is fine'}</button>
						<button type="button" class="ghost" disabled={busy} onclick={() => (sure = false)}>Cancel</button>
					</div>
				{/if}
			</form>
		{/if}
	</div>
{/if}

<style>
	.quality {
		margin-top: 0.6rem;
	}
	p {
		margin: 0 0 0.5rem;
	}
</style>
