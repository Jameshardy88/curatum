<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { onMount } from 'svelte';
	import Fix from '#lib/components/Fix.svelte';
	import Quality from '#lib/components/Quality.svelte';
	import Steps from '#lib/components/Steps.svelte';
	import { APP_NAMES } from '#lib/types.ts';
	import type { Tab } from '#lib/view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const tabs: { id: Tab; label: string; empty: string }[] = [
		{ id: 'attention', label: 'Needs attention', empty: 'Nothing needs your attention. 🎉' },
		{ id: 'moving', label: 'On its way', empty: 'Nothing on its way at the moment.' },
		{ id: 'ready', label: 'Ready to watch', empty: 'Nothing here yet.' }
	];
	let picked = $state<Tab>();
	// Start on whatever is most useful, until someone chooses.
	const tab = $derived(picked ?? tabs.find((t) => data.counts[t.id])?.id ?? 'attention');
	let search = $state('');
	const shown = $derived(
		search.trim()
			? data.titles.filter((t) => t.name.toLowerCase().includes(search.trim().toLowerCase()))
			: data.titles.filter((t) => t.tab === tab)
	);

	const marks = { ok: '✓', warning: '!', down: '✕', unset: '–' };
	const words = { ok: 'working', warning: 'working, with a warning', down: 'not working', unset: 'not set up' };
	const problems = $derived(data.health.filter((h) => h.status === 'down' || h.warnings.length));

	// The same warning often comes from several apps, so say it once.
	const messages = $derived([
		...Map.groupBy(
			data.health.flatMap((h) => [...(h.status === 'down' ? [h.message ?? 'Not working'] : []), ...h.warnings].map((text) => ({ text, app: APP_NAMES[h.id] }))),
			(m) => m.text
		)
	]);

	function ago(iso: string | undefined): string {
		if (!iso) return '';
		const mins = Math.round((Date.parse(data.at) - Date.parse(iso)) / 60_000);
		if (mins < 2) return 'just now';
		if (mins < 60) return `${mins} minutes ago`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
		const days = Math.round(hours / 24);
		return days === 1 ? '1 day ago' : `${days} days ago`;
	}
	const space = (b: number) => (b >= 1e12 ? `${(b / 1e12).toFixed(1)} TB` : `${Math.round(b / 1e9)} GB`);

	// Keep the page up to date while someone is looking at it.
	onMount(() => {
		const update = () => {
			if (document.visibilityState === 'visible') invalidateAll();
		};
		const timer = setInterval(update, 30_000);
		document.addEventListener('visibilitychange', update);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', update);
		};
	});
</script>

<svelte:head><title>Curatum</title></svelte:head>

{#if data.newHere}
	<div class="banner">
		<strong>Welcome.</strong> Curatum needs connecting to your apps first. <a href="/settings">Go to Settings</a>
	</div>
{/if}

<ul class="health" aria-label="Your apps">
	{#each data.health as h (h.id)}
		<li class={h.status}>
			<span aria-hidden="true">{marks[h.status]}</span>
			{APP_NAMES[h.id]}<span class="sr">: {words[h.status]}</span>
		</li>
	{/each}
	{#if data.freeBytes !== undefined}
		<li class={data.freeBytes < 50e9 ? 'warning' : 'plain'}>{space(data.freeBytes)} free</li>
	{/if}
</ul>

{#if problems.length}
	<details class="problems small">
		<summary>What's wrong with {problems.map((h) => APP_NAMES[h.id]).join(', ')}?</summary>
		<ul>
			{#each messages as [text, from] (text)}
				<li><strong>{[...new Set(from.map((m) => m.app))].join(', ')}:</strong> {text}</li>
			{/each}
		</ul>
	</details>
{/if}

<div role="status" class="toast">
	{#if form?.message}<div class="banner">{form.message}</div>{/if}
</div>

<div class="tabs">
	{#each tabs as t (t.id)}
		<button type="button" aria-pressed={!search.trim() && tab === t.id} onclick={() => ((picked = t.id), (search = ''))}>
			{t.label} <span class="count">{data.counts[t.id]}</span>
		</button>
	{/each}
</div>
<input type="search" placeholder="Find a film or show" aria-label="Find a film or show" bind:value={search} />

{#each shown as t (t.key)}
	<article class="card">
		<div class="top">
			{#if t.poster}
				<img src={t.poster} alt="" width="62" height="93" loading="lazy" referrerpolicy="no-referrer" />
			{:else}
				<div class="noposter" aria-hidden="true">{t.type === 'film' ? '🎬' : '📺'}</div>
			{/if}
			<div class="words">
				<h2>{t.name} {#if t.year}<span class="muted year">{t.year}</span>{/if}</h2>
				<p class="muted small">
					{t.type === 'film' ? 'Film' : `TV, ${t.readyCount} of ${t.total} episodes ready`}
					{#if t.requestedBy.length}· requested by {t.requestedBy.join(' and ')}{/if}
				</p>
				<p class="reason" class:bad={t.state.kind === 'attention'} class:good={t.state.kind === 'ready'}>{t.state.text}</p>
				{#if t.state.detail}<p class="muted small detail">{t.state.detail}</p>{/if}
				{#if t.since && t.state.kind !== 'ready'}<p class="muted small">First noticed {ago(t.since)}</p>{/if}
			</div>
		</div>
		{#if t.state.progress !== undefined}
			<progress max="100" value={t.state.progress}>{t.state.progress}%</progress>
		{/if}
		<Steps state={t.state} />

		{#if t.single}
			<Fix state={t.state} title={t} item={t.single.key} canReplace={!!t.single.downloadId} signedIn={data.signedIn} links={data.links} />
		{:else if t.state.action !== 'another'}
			<Fix state={t.state} title={t} signedIn={data.signedIn} links={data.links} />
		{/if}

		<Quality title={t} signedIn={data.signedIn} />

		{#if t.seasons.length}
			<details open={t.state.action === 'another' || undefined}>
				<summary>Episodes</summary>
				{#each t.seasons as s (s.season)}
					<h3>{s.season ? `Season ${s.season}` : 'Specials'} <span class="muted small">{s.items.length ? `${s.ready} of ${s.items.length} ready` : `all ${s.ready} ready ✓`}</span></h3>
					<ul class="episodes">
						{#each s.items as i (i.key)}
							<li>
								<div>{i.label}</div>
								<div class="small" class:bad={i.state.kind === 'attention'} class:good={i.state.kind === 'ready'} class:muted={!['attention', 'ready'].includes(i.state.kind)}>
									{i.state.text}
								</div>
								{#if i.state.detail}<div class="muted small detail">{i.state.detail}</div>{/if}
								<Fix state={i.state} title={t} item={i.key} canReplace={!!i.downloadId} sharing={i.downloadId ? t.sharing[i.downloadId] : 1} signedIn={data.signedIn} links={data.links} />
							</li>
						{/each}
					</ul>
				{/each}
			</details>
		{/if}
		{#if t.story.length}
			<details>
				<summary>What's happened so far</summary>
				<ul class="story small">
					{#each t.story as line, i (i)}
						<li><span class="muted">{ago(line.at)}</span> {#if !t.single}{line.label}: {/if}{line.text}</li>
					{/each}
				</ul>
			</details>
		{/if}
	</article>
{:else}
	<p class="empty muted">{search.trim() ? 'Nothing matches that.' : tabs.find((t) => t.id === tab)?.empty}</p>
{/each}

<style>
	.health {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0 0 0.75rem;
		padding: 0;
	}
	.health li {
		font-size: 0.82rem;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--card);
	}
	.health li span:first-child {
		font-weight: 700;
	}
	.health .ok span:first-child {
		color: var(--good);
	}
	.health .warning {
		border-color: var(--warn);
	}
	.health .warning span:first-child {
		color: var(--warn);
	}
	.health .down {
		border-color: var(--bad);
		color: var(--bad);
	}
	.health .unset {
		color: var(--muted);
	}
	.problems {
		margin-bottom: 0.75rem;
	}
	.problems ul {
		margin: 0.4rem 0;
		padding-left: 1.2rem;
		overflow-wrap: anywhere;
	}
	.toast {
		position: sticky;
		top: 0.5rem;
		z-index: 5;
	}
	.toast .banner {
		border: 1px solid var(--accent);
	}
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-bottom: 0.75rem;
	}
	.tabs button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink);
	}
	@media (max-width: 480px) {
		.tabs button {
			flex: 1;
			flex-direction: column;
			gap: 0;
			padding: 0.4rem;
			font-size: 0.82rem;
			border-radius: 14px;
		}
	}
	.count {
		font-weight: 700;
	}
	article {
		padding: 1rem;
		margin-top: 0.9rem;
	}
	.top {
		display: flex;
		gap: 0.9rem;
	}
	.top img,
	.noposter {
		width: 62px;
		height: 93px;
		flex: none;
		object-fit: cover;
		border-radius: 8px;
		background: var(--soft);
	}
	.noposter {
		display: grid;
		place-items: center;
		font-size: 1.6rem;
	}
	.words {
		min-width: 0;
	}
	.words p {
		margin: 0.15rem 0 0;
	}
	h2 {
		font-size: 1.1rem;
		margin: 0;
	}
	h3 {
		font-size: 0.95rem;
		margin: 0.9rem 0 0.2rem;
	}
	.year {
		font-weight: 400;
		font-size: 0.95rem;
	}
	.words .reason {
		font-weight: 600;
		margin-top: 0.4rem;
	}
	.good {
		color: var(--good);
	}
	.detail {
		overflow-wrap: anywhere;
	}
	progress {
		width: 100%;
		height: 8px;
		margin-top: 0.7rem;
		accent-color: var(--accent);
	}
	details {
		margin-top: 0.6rem;
	}
	summary {
		cursor: pointer;
		padding: 0.3rem 0;
	}
	.episodes,
	.story {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.episodes li {
		padding: 0.55rem 0;
		border-top: 1px solid var(--line);
	}
	.story li {
		padding: 0.15rem 0;
	}
	.empty {
		text-align: center;
		padding: 2.5rem 1rem;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
