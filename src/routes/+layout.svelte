<script lang="ts">
	import '../app.css';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { toast } from '#lib/press.svelte.ts';
	import { TABS, TAB_NAMES, pickTab } from '#lib/view.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// The page's own numbers are the freshest, so the badge always matches the list.
	const counts = $derived<LayoutProps['data']['counts']>(page.data.counts ?? data.counts);

	const icons = {
		attention: 'M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
		moving: 'M12 3v12m0 0 4.5-4.5M12 15l-4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
		ready: 'M3 5h18v12H3zM8 21h8M10.5 8.5v5l4-2.5z',
		settings: 'M4 7h10m4 0h2M4 17h2m4 0h10M16 4.5v5M8 14.5v5'
	};
	const short = { attention: 'Attention', moving: 'On its way', ready: 'Ready' };
	const here = $derived(
		page.url.pathname === '/' ? pickTab(page.url.searchParams.get('tab'), counts) : page.url.pathname.startsWith('/settings') ? 'settings' : (page.data.title?.tab ?? '')
	);

	// Keep things up to date while someone is looking.
	onMount(() => {
		const update = () => {
			const typing = page.url.pathname === '/settings' || page.url.pathname === '/login';
			if (document.visibilityState === 'visible' && !typing) invalidateAll();
		};
		const timer = setInterval(update, 30_000);
		document.addEventListener('visibilitychange', update);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', update);
		};
	});
</script>

{#snippet icon(d: string)}
	<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>
{/snippet}

<nav aria-label="Main">
	<a class="brand" href="/"><img src="/icon.svg" alt="" width="36" height="36" /> Curatum</a>
	{#each TABS as t (t)}
		<a class={['item', here === t && 'on']} href="/?tab={t}" aria-current={here === t ? 'page' : undefined}>
			<span class="icon">
				{@render icon(icons[t])}
				{#if t === 'attention' && counts[t]}<span class="badge">{counts[t]}</span>{/if}
			</span>
			<span class="short">{short[t]}</span>
			<span class="long">{TAB_NAMES[t]} <span class="muted">{counts[t]}</span></span>
		</a>
	{/each}
	<a class={['item', here === 'settings' && 'on']} href="/settings" aria-current={here === 'settings' ? 'page' : undefined}>
		<span class="icon">{@render icon(icons.settings)}</span> Settings
	</a>
</nav>

<main>
	{@render children()}
</main>

<div class="toasts" role="status">
	{#if toast.text}
		{#key toast.id}
			<div class={['toast', toast.bad && 'problem']}>
				{toast.text}
				<button type="button" class="ghost" aria-label="Close message" onclick={() => (toast.text = '')}>✕</button>
			</div>
		{/key}
	{/if}
</div>

<style>
	:global(body) {
		background: linear-gradient(#2e1f52, var(--bg) 340px) no-repeat var(--bg);
		min-height: 100vh;
	}
	main {
		max-width: 1180px;
		margin: 0 auto;
		padding: max(0.9rem, env(safe-area-inset-top)) 1rem calc(5.5rem + env(safe-area-inset-bottom));
	}
	nav {
		position: fixed;
		inset: auto 0 0;
		z-index: 20;
		display: flex;
		background: rgb(31 41 55 / 0.94);
		backdrop-filter: blur(10px);
		border-top: 1px solid var(--line);
		padding-bottom: env(safe-area-inset-bottom);
	}
	.item {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.1rem;
		padding: 0.5rem 0.2rem;
		font-size: 0.72rem;
		color: var(--muted);
		text-decoration: none;
	}
	.item.on {
		color: var(--accent-light);
		font-weight: 600;
	}
	.icon {
		position: relative;
		display: block;
		height: 24px;
	}
	.badge {
		position: absolute;
		top: -5px;
		left: 14px;
		min-width: 18px;
		padding: 0 5px;
		border-radius: 999px;
		background: #dc2626;
		color: #fff;
		font-size: 0.68rem;
		font-weight: 700;
		line-height: 18px;
		text-align: center;
	}
	.brand,
	.long {
		display: none;
	}
	.toasts {
		position: fixed;
		z-index: 30;
		left: 1rem;
		right: 1rem;
		bottom: calc(5rem + env(safe-area-inset-bottom));
		max-width: 460px;
		margin: 0 auto;
	}
	.toast {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.7rem 0.4rem 0.7rem 1rem;
		border-radius: var(--radius);
		border: 1px solid #818cf8;
		background: #312e81;
		box-shadow: 0 8px 24px rgb(0 0 0 / 0.5);
	}
	.toast.problem {
		border-color: #ef4444;
		background: #7f1d1d;
	}
	@media (min-width: 900px) {
		nav {
			inset: 0 auto 0 0;
			width: 240px;
			flex-direction: column;
			gap: 0.25rem;
			padding: 1.25rem 0.75rem;
			border-top: 0;
			border-right: 1px solid var(--line);
		}
		.brand {
			display: flex;
			align-items: center;
			gap: 0.65rem;
			padding: 0 0.5rem 1.25rem;
			font-size: 1.35rem;
			font-weight: 700;
			color: var(--ink);
			text-decoration: none;
		}
		.brand img {
			border-radius: 9px;
		}
		.item {
			flex: none;
			flex-direction: row;
			gap: 0.7rem;
			padding: 0.6rem 0.75rem;
			border-radius: 8px;
			font-size: 0.95rem;
			color: var(--ink);
		}
		.item:hover {
			background: var(--raised);
		}
		.item.on {
			background: linear-gradient(90deg, #4f46e5, #7c3aed);
			color: #fff;
		}
		.item.on .muted {
			color: #ddd6fe;
		}
		.short,
		.badge {
			display: none;
		}
		.long {
			display: inline;
		}
		main {
			margin-left: 240px;
			padding: 1.5rem 2rem 3rem;
		}
		.toasts {
			bottom: 1.5rem;
		}
	}
</style>
