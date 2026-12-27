<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import Fix from '#lib/components/Fix.svelte';
	import Quality from '#lib/components/Quality.svelte';
	import Remove from '#lib/components/Remove.svelte';
	import Steps from '#lib/components/Steps.svelte';
	import { ago } from '#lib/ago.ts';
	import { TAB_NAMES, labelOf } from '#lib/view.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const t = $derived(data.title);

	// Going back keeps your place in a long list.
	let cameFromList = false;
	afterNavigate(({ from }) => {
		if (from?.url.pathname === '/') cameFromList = true;
	});
	function back(e: MouseEvent) {
		if (!cameFromList) return;
		e.preventDefault();
		history.back();
	}
</script>

<svelte:head><title>{t.name} · Curatum</title></svelte:head>

{#if t.backdrop || t.poster}
	<div class="art" aria-hidden="true"><img class={[!t.backdrop && 'blurred']} src={t.backdrop ?? t.poster} alt="" referrerpolicy="no-referrer" /></div>
{/if}

<a class="back" href="/?tab={t.tab}" onclick={back}>← {TAB_NAMES[t.tab]}</a>

<header>
	{#if t.poster}
		<img class="poster" src={t.poster} alt="" width="130" height="195" referrerpolicy="no-referrer" />
	{:else}
		<div class="poster none" aria-hidden="true">{t.type === 'film' ? '🎬' : '📺'}</div>
	{/if}
	<div>
		<span class="pill {t.state.kind}">{t.label}</span>
		<h1>{t.name} {#if t.year}<span class="year">({t.year})</span>{/if}</h1>
		<p class="small meta">
			{t.type === 'film' ? 'Film' : t.single ? 'TV' : `TV, ${t.readyCount} of ${t.total} episodes ready`}
			{#if t.requestedBy.length}<br />Requested by {t.requestedBy.join(' and ')}{/if}
		</p>
	</div>
</header>

<section class="card">
	<h2 class={t.state.kind === 'attention' ? 'bad' : t.state.kind === 'ready' ? 'good' : ''}>{t.state.text}</h2>
	{#if t.state.detail}<p class="detail">{t.state.detail}</p>{/if}
	{#if t.since && t.state.kind !== 'ready'}<p class="muted small">First noticed {ago(t.since, data.at)}</p>{/if}
	{#if t.state.progress !== undefined}<progress max="100" value={t.state.progress}>{t.state.progress}%</progress>{/if}
	<Steps state={t.state} />
	<div class="buttons">
		{#if t.single || t.state.action !== 'another'}
			<Fix state={t.state} title={t} item={t.single?.key} canReplace={t.single ? !!t.single.downloadId : false} signedIn={data.signedIn} links={data.links} />
		{/if}
		<Quality title={t} signedIn={data.signedIn} />
		<Remove title={t} signedIn={data.signedIn} leave />
	</div>
</section>

{#if t.seasons.length}
	<h2>Seasons</h2>
	{#each t.seasons as s (s.season)}
		{@const name = s.season ? `Season ${s.season}` : 'Specials'}
		{#if s.items.length}
			<details class="card season" open={t.seasons.length === 1 || s.items.some((i) => i.state.action === 'another' && i.state.kind === 'attention')}>
				<summary><strong>{name}</strong> <span class="pill {s.items.some((i) => i.state.kind === 'attention') ? 'attention' : 'moving'}">{s.ready} of {s.total} ready</span></summary>
				<ul>
					{#each s.items as i (i.key)}
						<li>
							<div class="spread"><span>{i.label}</span> <span class="pill {i.state.kind}">{labelOf(i.state)}</span></div>
							{#if i.state.kind !== 'ready'}
								<p class="small meta">{i.state.text}</p>
								{#if i.state.detail}<p class="muted small detail">{i.state.detail}</p>{/if}
								<Fix state={i.state} title={t} item={i.key} canReplace={!!i.downloadId} sharing={i.downloadId ? t.sharing[i.downloadId] : 1} signedIn={data.signedIn} links={data.links} />
							{/if}
						</li>
					{/each}
				</ul>
			</details>
		{:else}
			<div class="card season done"><strong>{name}</strong> <span class="pill ready">All {s.total} ready</span></div>
		{/if}
	{/each}
{/if}

{#if data.story.length}
	<h2>What's happened so far</h2>
	<ul class="card story small">
		{#each data.story as line, i (i)}
			<li><span class="muted">{ago(line.at, data.at)}</span> {t.single ? line.text : `${line.label}: ${line.text}`}</li>
		{/each}
	</ul>
{/if}

<style>
	.art {
		position: absolute;
		inset: 0 0 auto;
		height: 430px;
		overflow: hidden;
		z-index: -1;
	}
	.art::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(rgb(17 24 39 / 0.45), var(--bg));
	}
	.art img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.art .blurred {
		filter: blur(24px);
		transform: scale(1.2);
	}
	@media (min-width: 900px) {
		.art {
			left: 240px;
		}
	}
	.back {
		display: inline-block;
		padding: 0.4rem 0;
		color: #fff;
		text-decoration: none;
		text-shadow: 0 1px 3px rgb(0 0 0 / 0.8);
	}
	header {
		display: flex;
		align-items: flex-end;
		gap: 1rem;
		margin: 3rem 0 1.2rem;
	}
	.poster {
		flex: none;
		width: 130px;
		height: 195px;
		object-fit: cover;
		border-radius: var(--radius);
		background: var(--card);
		box-shadow: 0 6px 20px rgb(0 0 0 / 0.6);
	}
	.none {
		display: grid;
		place-items: center;
		font-size: 2.6rem;
	}
	h1 {
		font-size: 1.5rem;
		margin: 0.5rem 0 0.3rem;
		overflow-wrap: anywhere;
	}
	.year {
		font-weight: 400;
		color: #d1d5db;
	}
	h2 {
		font-size: 1.15rem;
		margin: 1.5rem 0 0.6rem;
	}
	section {
		padding: 1rem;
	}
	section h2 {
		margin: 0;
	}
	p {
		margin: 0.25rem 0 0;
	}
	.meta {
		color: #d1d5db;
	}
	.detail {
		overflow-wrap: anywhere;
	}
	progress {
		width: 100%;
		height: 8px;
		margin-top: 0.7rem;
		accent-color: #a78bfa;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
	.season {
		margin-bottom: 0.6rem;
	}
	.season summary,
	.done {
		padding: 0.8rem 1rem;
	}
	.season summary {
		cursor: pointer;
	}
	.season .pill {
		margin-left: 0.4rem;
	}
	.season ul,
	.story {
		list-style: none;
		margin: 0;
		padding: 0 1rem;
	}
	.season li {
		padding: 0.7rem 0;
		border-top: 1px solid var(--line);
	}
	.season li :global(.fix) {
		margin-top: 0.5rem;
	}
	.spread {
		flex-wrap: nowrap;
	}
	.story {
		padding: 0.7rem 1rem;
	}
	.story li {
		padding: 0.2rem 0;
	}
</style>
