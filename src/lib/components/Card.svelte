<!-- One title in the list. Tapping it opens its page; the buttons work from here too. -->
<script lang="ts">
	import Fix from '#lib/components/Fix.svelte';
	import Remove from '#lib/components/Remove.svelte';
	import Quality from '#lib/components/Quality.svelte';
	import { STEPS, type AppId } from '#lib/types.ts';
	import type { CardView } from '#lib/view.ts';

	let { t, signedIn, links }: { t: CardView; signedIn: boolean; links: Record<AppId, string | undefined> } = $props();

	// Some wide pictures are huge, so only the ones that come in a small size are used in the list.
	const art = $derived(t.backdrop?.includes('image.tmdb.org') ? t.backdrop : undefined);
</script>

<article>
	{#if art || t.poster}<img class={['art', !art && 'blurred']} src={art ?? t.poster} alt="" loading="lazy" referrerpolicy="no-referrer" />{/if}
	<div class="inside">
		<div class="words">
			<p class="small meta">{t.year ?? ''} {t.type === 'film' ? 'Film' : 'TV'}</p>
			<h2><a href="/title/{encodeURIComponent(t.key)}">{t.name}</a></h2>
			<p class="labels">
				<span class="pill {t.state.kind}">{t.label}</span>
				{#if t.type === 'tv' && !t.single}<span class="small meta">{t.readyCount} of {t.total} ready</span>{/if}
			</p>
			<p class="small reason">{t.state.text}</p>
		</div>
		{#if t.poster}
			<img class="poster" src={t.poster} alt="" width="76" height="114" loading="lazy" referrerpolicy="no-referrer" />
		{:else}
			<div class="poster none" aria-hidden="true">{t.type === 'film' ? '🎬' : '📺'}</div>
		{/if}
	</div>
	<div class={['bar', t.state.kind]} role="img" aria-label="{t.state.step} of {STEPS.length} steps done">
		{#each STEPS as s, i (s)}
			<span class={i < t.state.step ? 'done' : i === t.state.step ? 'now' : ''}>
				{#if i === t.state.step && t.state.progress !== undefined}<i style:width="{t.state.progress}%"></i>{/if}
			</span>
		{/each}
	</div>
	<div class="buttons">
		{#if t.single || t.state.action !== 'another'}
			<Fix state={t.state} title={t} item={t.single?.key} canReplace={t.single ? !!t.single.downloadId : false} {signedIn} {links} />
		{/if}
		{#if t.canLower}<Quality title={t} {signedIn} />{/if}
		{#if t.state.kind === 'attention'}<Remove title={t} {signedIn} />{/if}
	</div>
</article>

<style>
	article {
		position: relative;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		border-radius: var(--radius);
		border: 1px solid var(--line);
		background: var(--card);
		box-shadow: var(--shadow);
	}
	article:hover {
		border-color: #6b7280;
	}
	.art {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		opacity: 0.45;
	}
	.blurred {
		filter: blur(14px);
		transform: scale(1.15);
		opacity: 0.35;
	}
	.inside {
		position: relative;
		display: flex;
		justify-content: space-between;
		gap: 0.9rem;
		flex: 1;
		padding: 0.9rem;
		background: linear-gradient(100deg, rgb(17 24 39 / 0.93) 35%, rgb(17 24 39 / 0.55));
	}
	.words {
		min-width: 0;
	}
	p {
		margin: 0;
	}
	.meta {
		color: #d1d5db;
	}
	h2 {
		margin: 0.05rem 0 0.4rem;
		font-size: 1.12rem;
		overflow-wrap: anywhere;
	}
	h2 a {
		color: #fff;
		text-decoration: none;
	}
	/* Makes the whole card tappable, not just the name. */
	h2 a::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.labels {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.reason {
		margin-top: 0.45rem;
		color: #e5e7eb;
	}
	.poster {
		flex: none;
		width: 76px;
		height: 114px;
		object-fit: cover;
		border-radius: 8px;
		box-shadow: 0 2px 8px rgb(0 0 0 / 0.5);
		background: var(--raised);
	}
	.none {
		display: grid;
		place-items: center;
		font-size: 1.8rem;
	}
	.bar {
		position: relative;
		display: flex;
		gap: 3px;
		background: var(--bg);
	}
	.bar span {
		flex: 1;
		height: 4px;
		background: #374151;
	}
	.bar .done {
		background: #22c55e;
	}
	.bar.attention .now {
		background: #ef4444;
	}
	.bar i {
		display: block;
		height: 100%;
		background: #a78bfa;
	}
	.buttons {
		position: relative;
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding: 0.7rem 0.9rem;
		background: rgb(31 41 55 / 0.92);
	}
	.buttons:not(:has(*)) {
		display: none;
	}
</style>
