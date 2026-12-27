<!-- Notifications for the phone this is being looked at on. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { say } from '#lib/press.svelte.ts';

	let where = $state<'checking' | 'insecure' | 'unsupported' | 'blocked' | 'off' | 'on'>('checking');
	let busy = $state(false);
	let ready = $state(true);
	let stuck = $state(true);
	let sub: PushSubscription | undefined;

	async function ask(act: string, more: Record<string, unknown> = {}) {
		const res = await fetch('/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ act, endpoint: sub?.endpoint, ...more }) });
		const data = await res.json().catch(() => ({}));
		if (!res.ok) throw new Error(data.message ?? 'Something went wrong. Please try again.');
		return data;
	}

	onMount(async () => {
		if (!isSecureContext) return void (where = 'insecure');
		if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) return void (where = 'unsupported');
		if (Notification.permission === 'denied') return void (where = 'blocked');
		try {
			const reg = await navigator.serviceWorker.getRegistration('/');
			sub = (await reg?.pushManager.getSubscription()) ?? undefined;
			const now = sub ? await ask('status') : { on: false };
			if (now.on) ({ ready, stuck } = now);
			where = now.on ? 'on' : 'off';
		} catch {
			where = 'off';
		}
	});

	async function work(job: () => Promise<void>) {
		busy = true;
		try {
			await job();
		} catch (e) {
			say(e instanceof Error && e.name === 'Error' ? e.message : "Your phone couldn't set up notifications. Please try again.", true);
		} finally {
			busy = false;
		}
	}

	const save = () => {
		const k = sub!.toJSON().keys!;
		return ask('on', { p256dh: k.p256dh, auth: k.auth, ready, stuck });
	};

	const turnOn = () =>
		work(async () => {
			const answer = await Notification.requestPermission();
			if (answer === 'denied') return void (where = 'blocked');
			if (answer !== 'granted') return;
			await navigator.serviceWorker.register('/sw.js');
			const reg = await navigator.serviceWorker.ready;
			// Start clean, in case Curatum has been set up again since last time.
			await (await reg.pushManager.getSubscription())?.unsubscribe();
			const { key } = await ask('key');
			sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
			await save();
			where = 'on';
			say('Notifications are on for this phone.');
		});

	const turnOff = () =>
		work(async () => {
			await ask('off');
			await sub?.unsubscribe();
			sub = undefined;
			where = 'off';
			say('Notifications are off for this phone.');
		});

	const test = () =>
		work(async () => {
			await ask('test');
			say('Sent. It should appear in a few seconds.');
		});
</script>

<section class="card">
	<h2>Notifications on this phone</h2>
	{#if where === 'insecure'}
		<p>These only work from Curatum's secure address, the one starting with <strong>https</strong>. Open the installed app and try there.</p>
	{:else if where === 'unsupported'}
		<p>This browser can't show notifications. On an iPhone, add Curatum to your Home Screen first and open it from there.</p>
	{:else if where === 'blocked'}
		<p>Notifications are blocked for Curatum. Press and hold its icon, tap App info, then Notifications, and switch them on. Then come back here.</p>
	{:else if where !== 'checking'}
		<p class="muted small">Each phone chooses for itself.</p>
		<label><input type="checkbox" bind:checked={ready} disabled={busy} onchange={() => where === 'on' && work(async () => void (await save()))} /> When something is ready to watch</label>
		<label><input type="checkbox" bind:checked={stuck} disabled={busy} onchange={() => where === 'on' && work(async () => void (await save()))} /> When something has been stuck for a while</label>
		<div class="row">
			{#if where === 'on'}
				<button type="button" disabled={busy} onclick={test}>Send a test</button>
				<button type="button" class="ghost" disabled={busy} onclick={turnOff}>Turn off</button>
			{:else}
				<button type="button" class="primary" disabled={busy} onclick={turnOn}>{busy ? 'Setting up...' : 'Turn on notifications'}</button>
			{/if}
		</div>
	{/if}
</section>

<style>
	section {
		padding: 1rem;
		margin-bottom: 1.5rem;
	}
	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.15rem;
	}
	p {
		margin: 0 0 0.6rem;
	}
	label {
		display: block;
		padding: 0.35rem 0;
	}
	.row {
		margin-top: 0.7rem;
	}
</style>
