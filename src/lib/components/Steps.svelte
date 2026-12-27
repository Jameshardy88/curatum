<!-- The five steps, like parcel tracking. -->
<script lang="ts">
	import { STEPS, type State } from '#lib/types.ts';
	let { state: s }: { state: State } = $props();
</script>

<ol>
	{#each STEPS as name, i (name)}
		{@const how = i < s.step ? 'done' : i === s.step ? s.kind : 'later'}
		<li class={how}>
			<span class="dot" aria-hidden="true">{how === 'done' ? '✓' : how === 'attention' ? '!' : ''}</span>
			<span class="name">{name}<span class="sr">{how === 'done' ? ', done' : how === 'attention' ? ', stuck here' : how === 'later' ? ', not yet' : ', now'}</span></span>
		</li>
	{/each}
</ol>

<style>
	ol {
		list-style: none;
		display: flex;
		margin: 0.7rem 0 0.6rem;
		padding: 0;
	}
	li {
		flex: 1;
		position: relative;
		text-align: center;
		font-size: 0.72rem;
		color: var(--muted);
	}
	li:not(:first-child)::before {
		content: '';
		position: absolute;
		top: 10px;
		right: calc(50% + 13px);
		width: calc(100% - 26px);
		height: 2px;
		background: var(--line);
	}
	li.done:not(:first-child)::before {
		background: var(--good);
	}
	.dot {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		margin: 0 auto 0.2rem;
		border-radius: 50%;
		border: 2px solid var(--line);
		background: var(--card);
		font-size: 0.75rem;
		font-weight: 700;
		line-height: 1;
	}
	.done .dot {
		background: var(--good);
		border-color: var(--good);
		color: var(--card);
	}
	.attention .dot {
		background: var(--bad);
		border-color: var(--bad);
		color: var(--card);
	}
	.attention .name {
		color: var(--bad);
		font-weight: 600;
	}
	.moving .dot {
		border-color: var(--accent);
	}
	.moving .name {
		color: var(--ink);
		font-weight: 600;
	}
	.waiting .dot,
	.unknown .dot {
		border-color: var(--muted);
		border-style: dashed;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
