<script lang="ts">
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<header>
	<a class="brand" href="/">
		<img src="/icon.svg" alt="" width="30" height="30" />
		Curatum
	</a>
	<a href="/settings">Settings</a>
</header>

<main>
	{@render children()}
</main>

<style>
	header,
	main {
		max-width: 820px;
		margin: 0 auto;
		padding: 0.75rem 1rem;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-top: max(0.75rem, env(safe-area-inset-top));
	}

	header a {
		text-decoration: none;
	}

	main {
		padding-top: 0;
		padding-bottom: 3rem;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		font-weight: 700;
		font-size: 1.2rem;
		color: var(--ink);
	}

	.brand img {
		border-radius: 7px;
	}
</style>
