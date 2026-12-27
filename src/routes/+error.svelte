<script lang="ts">
	import { page } from '$app/state';
</script>

<h1>{page.status === 404 ? 'Not found' : 'Something went wrong'}</h1>
<p>{page.status === 404 ? (page.error?.message ?? '') : 'Please try again in a minute.'}</p>
<a class="button" href="/">Back to the list</a>
