<script lang="ts">
	import { page } from '$app/state';

	// errors.md: what went wrong, why, what to do. 404 gets its own copy;
	// everything else is a 500-shaped surprise with a reload as first aid.
	const notFound = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{page.status} — WattRoom</title>
</svelte:head>

<main
	class="safe-px-6 relative grid min-h-dvh place-items-center overflow-hidden"
>
	<div
		class="bg-dusk pointer-events-none absolute inset-x-0 top-0 h-[45dvh]"
		aria-hidden="true"
	></div>

	<div class="relative max-w-md pb-16 text-center">
		<p class="font-display text-neon text-8xl font-bold tracking-tight">
			{page.status}
		</p>
		{#if notFound}
			<h1 class="page-title-sm mt-4 text-balance">
				Off the front — there's no page here.
			</h1>
			<p class="text-muted mt-2">The link may be old, or its page is gone.</p>
			<div class="mt-6">
				<a href="/home" class="btn btn-primary">Back to home</a>
			</div>
		{:else}
			<h1 class="page-title-sm mt-4">We dropped the chain.</h1>
			<p class="text-muted mt-2">
				Something broke on our side. A reload usually fixes it. If it keeps
				happening, send us feedback.
			</p>
			<div class="mt-6 flex justify-center gap-3">
				<button class="btn btn-primary" onclick={() => location.reload()}>
					Reload
				</button>
				<a href="/home" class="btn btn-secondary">Back to home</a>
			</div>
		{/if}
		{#if page.error?.message && page.error.message !== 'Not Found'}
			<p class="text-muted-dim mt-6 font-mono text-xs">{page.error.message}</p>
		{/if}
	</div>
</main>
