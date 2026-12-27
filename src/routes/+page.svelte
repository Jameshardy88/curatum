<script lang="ts">
	import { page } from '$app/state';
	import Card from '#lib/components/Card.svelte';
	import { APP_NAMES } from '#lib/types.ts';
	import { TAB_NAMES, pickTab } from '#lib/view.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const tab = $derived(pickTab(page.url.searchParams.get('tab'), data.counts));
	const empty = { attention: 'Nothing needs your attention. 🎉', moving: 'Nothing on its way at the moment.', ready: 'Nothing here yet.' };
	let search = $state('');
	const looking = $derived(search.trim().toLowerCase());

	const inTab = $derived(data.titles.filter((t) => t.tab === tab));
	// With a long list of problems, it helps to go through one kind at a time.
	const reasons = $derived([...Map.groupBy(inTab, (t) => (t.state.progress === undefined ? t.label : 'Downloading'))].map(([name, list]) => ({ name, list })));
	let picked = $state<{ tab: string; name: string }>();
	const reason = $derived(picked?.tab === tab ? reasons.find((r) => r.name === picked?.name) : undefined);
	const shown = $derived(looking ? data.titles.filter((t) => t.name.toLowerCase().includes(looking)) : (reason?.list ?? inTab));

	const words = { ok: 'working', warning: 'working, with a warning', down: 'not working', unset: 'not set up' };
	const marks = { ok: '✓', warning: '!', down: '✕', unset: '–' };
	const down = $derived(data.health.filter((h) => h.status === 'down'));
	const warned = $derived(data.health.filter((h) => h.status === 'warning'));
	const names = (list: typeof data.health) => list.map((h) => APP_NAMES[h.id]).join(', ');
	// The same warning often comes from several apps, so say it once.
	const messages = $derived([
		...Map.groupBy(
			data.health.flatMap((h) => [...(h.status === 'down' ? [h.message ?? 'Not working'] : []), ...h.warnings].map((text) => ({ text, app: APP_NAMES[h.id] }))),
			(m) => m.text
		)
	]);
	const space = (b: number) => (b >= 1e12 ? `${(b / 1e12).toFixed(1)} TB` : `${Math.round(b / 1e9)} GB`);
</script>

<svelte:head><title>Curatum</title></svelte:head>

<div class="top">
	<img class="logo" src="/icon.svg" alt="" width="40" height="40" />
	<input type="search" placeholder="Find a film or show" aria-label="Find a film or show" bind:value={search} />
</div>

{#if data.newHere}
	<div class="banner"><strong>Welcome.</strong> Curatum needs connecting to your apps first. <a href="/settings">Go to Settings</a></div>
{/if}
{#if form && 'message' in form}<noscript><div class="banner">{form.message}</div></noscript>{/if}

<details class="apps">
	<summary class="small">
		<span class={['light', down.length ? 'down' : warned.length ? 'warning' : 'ok']} aria-hidden="true"></span>
		{down.length ? `${names(down)} not working` : warned.length ? `Apps working, ${messages.length} ${messages.length === 1 ? 'warning' : 'warnings'}` : 'All apps working'}
		{#if data.freeBytes !== undefined}<span class={data.freeBytes < 50e9 ? 'low' : 'muted'}>· {space(data.freeBytes)} free</span>{/if}
	</summary>
	<ul class="chips">
		{#each data.health as h (h.id)}
			<li class={h.status}><span aria-hidden="true">{marks[h.status]}</span> {APP_NAMES[h.id]}<span class="sr">: {words[h.status]}</span></li>
		{/each}
	</ul>
	{#if messages.length}
		<ul class="messages small">
			{#each messages as [text, from] (text)}
				<li><strong>{[...new Set(from.map((m) => m.app))].join(', ')}:</strong> {text}</li>
			{/each}
		</ul>
	{/if}
</details>

<h1>{looking ? 'Search' : TAB_NAMES[tab]} <span class="muted">{looking ? shown.length : data.counts[tab]}</span></h1>

{#if !looking && tab !== 'ready' && reasons.length > 1}
	<div class="filters">
		<button type="button" aria-pressed={!reason} onclick={() => (picked = undefined)}>All</button>
		{#each reasons as r (r.name)}
			<button type="button" aria-pressed={reason?.name === r.name} onclick={() => (picked = { tab, name: r.name })}>{r.name} <span class="muted">{r.list.length}</span></button>
		{/each}
	</div>
{/if}

{#if !shown.length}
	<p class="empty muted">{looking ? 'Nothing matches that.' : empty[tab]}</p>
{:else if tab === 'ready' && !looking}
	<ul class="posters">
		{#each shown as t (t.key)}
			<li>
				<a href="/title/{encodeURIComponent(t.key)}">
					{#if t.poster}<img src={t.poster} alt="" loading="lazy" referrerpolicy="no-referrer" />{:else}<span class="none" aria-hidden="true">{t.type === 'film' ? '🎬' : '📺'}</span>{/if}
					<span class={['type', t.type]}>{t.type === 'film' ? 'Film' : 'TV'}</span>
					<span class="tick" aria-hidden="true">✓</span>
					<span class="name">{t.name}</span>
				</a>
			</li>
		{/each}
	</ul>
{:else}
	<div class="cards">
		{#each shown as t (t.key)}<Card {t} signedIn={data.signedIn} links={data.links} />{/each}
	</div>
{/if}

<style>
	.top {
		display: flex;
		align-items: center;
		gap: 0.7rem;
	}
	.logo {
		border-radius: 10px;
	}
	@media (min-width: 900px) {
		.logo {
			display: none; /* it's in the side menu */
		}
	}
	.top input {
		border-radius: 999px;
		padding-left: 1.1rem;
		background: rgb(17 24 39 / 0.75);
		border-color: #4b5563;
	}
	.apps {
		margin: 0.7rem 0 1.1rem;
	}
	.apps summary {
		cursor: pointer;
		padding: 0.3rem 0;
	}
	.light {
		display: inline-block;
		width: 9px;
		height: 9px;
		margin: 0 0.25rem;
		border-radius: 50%;
		background: #22c55e;
	}
	.light.warning {
		background: #eab308;
	}
	.light.down {
		background: #ef4444;
	}
	.low {
		color: var(--warn);
	}
	.chips {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.4rem 0;
		padding: 0;
	}
	.chips li {
		font-size: 0.82rem;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		border: 1px solid var(--line);
		background: var(--card);
	}
	.chips .ok span:first-child {
		color: var(--good);
	}
	.chips .warning {
		border-color: #eab308;
	}
	.chips .down {
		border-color: #ef4444;
		color: var(--bad);
	}
	.chips .unset {
		color: var(--muted);
	}
	.messages {
		margin: 0.5rem 0;
		padding-left: 1.2rem;
		overflow-wrap: anywhere;
	}
	h1 {
		font-size: 1.45rem;
		margin-bottom: 0.8rem;
	}
	h1 .muted {
		font-weight: 400;
	}
	.filters {
		display: flex;
		gap: 0.4rem;
		margin: 0 -1rem 0.9rem;
		padding: 0.2rem 1rem;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.filters button {
		flex: none;
		min-height: 36px;
		border-radius: 999px;
		font-size: 0.85rem;
	}
	.filters button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
	}
	.filters button[aria-pressed='true'] .muted {
		color: #ddd6fe;
	}
	.cards {
		display: grid;
		gap: 0.9rem;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
	}
	.posters {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.8rem;
		grid-template-columns: repeat(auto-fill, minmax(105px, 1fr));
	}
	@media (min-width: 700px) {
		.posters {
			grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		}
	}
	.posters a {
		position: relative;
		display: block;
		aspect-ratio: 2 / 3;
		overflow: hidden;
		border-radius: var(--radius);
		border: 1px solid var(--line);
		background: var(--card);
		color: #fff;
		text-decoration: none;
	}
	.posters a:hover {
		border-color: var(--accent-light);
	}
	.posters img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.none {
		display: grid;
		place-items: center;
		height: 80%;
		font-size: 2.2rem;
	}
	.type {
		position: absolute;
		top: 6px;
		left: 6px;
		padding: 0.05rem 0.5rem;
		border-radius: 999px;
		font-size: 0.68rem;
		font-weight: 600;
		background: #2563eb;
	}
	.type.tv {
		background: #7c3aed;
	}
	.tick {
		position: absolute;
		top: 6px;
		right: 6px;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: #16a34a;
		font-size: 0.72rem;
		font-weight: 700;
	}
	.name {
		position: absolute;
		inset: auto 0 0;
		padding: 1.6rem 0.5rem 0.45rem;
		font-size: 0.8rem;
		font-weight: 600;
		line-height: 1.2;
		background: linear-gradient(transparent, rgb(17 24 39 / 0.95) 55%);
	}
	.empty {
		text-align: center;
		padding: 2.5rem 1rem;
	}
</style>
