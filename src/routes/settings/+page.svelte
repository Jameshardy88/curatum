<script lang="ts">
	import { enhance } from '$app/forms';
	import Notifications from '#lib/components/Notifications.svelte';
	import { APP_NAMES, type AppId } from '#lib/types.ts';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	let busy = $state(false);

	const where: Record<AppId, string> = {
		seerr: 'In Seerr: Settings, General, API Key.',
		prowlarr: 'In Prowlarr: Settings, General, API Key.',
		sonarr: 'In Sonarr: Settings, General, API Key.',
		radarr: 'In Radarr: Settings, General, API Key.',
		qbittorrent: 'The username and password you use to open qBittorrent.',
		jellyfin: 'In Jellyfin: Dashboard, API Keys, then the + button. Call it Curatum.'
	};
	const says = { ok: '✓ Connected', warning: '✓ Connected, with a warning', down: '✕ Not working', unset: 'Not set up yet' };
</script>

<svelte:head><title>Settings · Curatum</title></svelte:head>

<h1>Settings</h1>
<div role="status">{#if form?.message}<div class="banner">{form.message}</div>{/if}</div>

{#if data.firstTime}
	<p>First, choose a password. It protects these settings and the buttons that change things. Anyone at home can still look without it.</p>
	<form method="POST" action="?/password" use:enhance>
		<div class="field">
			<label for="password">New password <span class="hint">at least 8 characters</span></label>
			<input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required />
		</div>
		<button class="primary">Save password</button>
	</form>
{:else}
	<Notifications />
	<h2>Your apps</h2>
	<p class="muted">Each app has a key that lets Curatum talk to it. Copy each one in below. Keys stay on your NAS and are never shown again here.</p>
	<form
		method="POST"
		action="?/apps"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				busy = false;
				scrollTo({ top: 0 });
			};
		}}
	>
		{#each data.apps as { url, username, saved, health } (health.id)}
			{@const id = health.id}
			<fieldset class="card">
				<legend>{APP_NAMES[id]}</legend>
				<p class="small" class:bad={health.status === 'down'}>{says[health.status]}{health.status === 'down' ? `: ${health.message}` : ''}</p>
				{#if id === 'qbittorrent'}
					<div class="field">
						<label for="{id}.username">Username</label>
						<input id="{id}.username" name="{id}.username" value={username} autocomplete="off" autocapitalize="none" />
					</div>
				{/if}
				<div class="field">
					<label for="{id}.secret">{id === 'qbittorrent' ? 'Password' : 'Key'} <span class="hint">{where[id]}</span></label>
					<input id="{id}.secret" name="{id}.secret" type="password" autocomplete="new-password" placeholder={saved ? 'Saved. Leave empty to keep it' : ''} />
				</div>
				<div class="field">
					<label for="{id}.url">Address <span class="hint">Usually fine as it is. If you change it, enter the {id === 'qbittorrent' ? 'password' : 'key'} again.</span></label>
					<input id="{id}.url" name="{id}.url" value={url} inputmode="url" autocapitalize="none" />
				</div>
				{#if saved}<label class="small"><input type="checkbox" name="{id}.forget" /> Disconnect {APP_NAMES[id]}</label>{/if}
			</fieldset>
		{/each}
		<button class="primary" disabled={busy}>{busy ? 'Checking each app...' : 'Save and check'}</button>
	</form>

	<h2>Password</h2>
	<form method="POST" action="?/password" use:enhance>
		<div class="field">
			<label for="password">New password <span class="hint">at least 8 characters</span></label>
			<input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required />
		</div>
		<button>Change password</button>
	</form>
	<form method="POST" action="?/signout" class="out"><button class="ghost">Sign out on this device</button></form>
{/if}

<style>
	fieldset {
		padding: 0.5rem 1rem 1rem;
		margin: 0 0 1rem;
	}
	legend {
		font-weight: 700;
		padding: 0 0.3rem;
	}
	fieldset p {
		margin: 0 0 0.6rem;
	}
	h2 {
		margin-top: 2rem;
		font-size: 1.2rem;
	}
	.out {
		margin-top: 1rem;
	}
</style>
