<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { form }: PageProps = $props();
</script>

<svelte:head><title>Enter password · Curatum</title></svelte:head>

<h1>Enter the password</h1>
<p class="muted">Anyone can look. The password is only needed to change things. This device will remember it for 90 days.</p>
<div role="status">{#if form?.message}<div class="banner">{form.message}</div>{/if}</div>
<form method="POST" use:enhance>
	<div class="field">
		<label for="password">Password</label>
		<input id="password" name="password" type="password" autocomplete="current-password" required />
	</div>
	<button class="primary">Continue</button>
</form>
