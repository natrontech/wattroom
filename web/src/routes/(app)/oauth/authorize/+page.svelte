<script lang="ts">
	// The consent page an app such as Claude sends a rider to (OAuth 2.1,
	// docs/spec/coach.md). The server checks the request twice: here, to say
	// which app asks for what, and again on Allow, from the same query, so
	// nothing shown can differ from what is granted.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import Logo from '#lib/brand/Logo.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';

	interface Consent {
		app: { name: string; host: string; verified: boolean; local: boolean };
		write: boolean;
	}

	const query = page.url.search;
	let consent = $state<Consent | null>(null);
	let error = $state<string | null>(null);
	let write = $state(true);
	let busy = $state(false);
	// Where a broken request goes back to, with its error for the app.
	let back = $state<string | null>(null);

	onMount(async () => {
		const res = await api<Consent | { redirect: string; message: string }>(
			`/api/oauth/authorize${query}`,
		);
		if (!res.ok) {
			error = res.error.message;
			return;
		}
		// A request the app got wrong: said here, with the way back to the
		// app, never followed unasked (an open redirect otherwise).
		if ('redirect' in res.data) {
			error = res.data.message;
			back = res.data.redirect;
			return;
		}
		consent = res.data;
		write = res.data.write;
	});

	async function decide(allow: boolean) {
		busy = true;
		const res = await api<{ redirect: string }>('/api/oauth/authorize', {
			method: 'POST',
			json: { query, allow, write },
		});
		if (!res.ok) {
			busy = false;
			error = res.error.message;
			return;
		}
		location.href = res.data.redirect;
	}
</script>

<svelte:head><title>Connect an app · WattRoom</title></svelte:head>

<main
	class="bg-surface text-ink safe-px-6 grid min-h-dvh place-items-center py-10"
>
	<div class="shell-card bg-surface-raised/80 w-full max-w-md px-8 py-10">
		<Logo size={40} wordmark />
		{#if error}
			<div class="mt-8"><Banner tone="error">{error}</Banner></div>
			{#if back}
				<a href={back} class="btn btn-secondary mt-6 w-full">Back to the app</a>
			{:else}
				<a href="/home" class="btn btn-secondary mt-6 w-full">
					Back to WattRoom
				</a>
			{/if}
		{:else if !consent}
			<Skeleton class="mt-8 h-11" rows={3} />
		{:else}
			{@const app = consent.app}
			<h1 class="font-display mt-8 text-2xl leading-tight font-bold">
				Connect {app.name}?
			</h1>
			<p class="text-muted mt-2 text-sm">
				{app.verified ? 'Identified by' : 'Sends you back to'}
				<span class="text-ink font-semibold">{app.host}</span>.
			</p>
			{#if app.local}
				<div class="mt-4">
					<Banner tone="warn">
						It hands the connection to a program on this computer. Allow it only
						if you just started this from Claude Code or another app you run.
					</Banner>
				</div>
			{/if}

			<p class="mt-6 text-sm">
				It reads your rides, FTP, training load and plan, and the sessions your
				crews share with you.
			</p>
			{#if consent.write}
				<label class="mt-4 flex items-start gap-3 text-sm">
					<input type="checkbox" bind:checked={write} class="mt-1 size-5" />
					<span>
						<span class="font-semibold">Let it plan</span>
						<span class="text-muted mt-1 block text-xs">
							It saves workouts to your shelf and puts them on your plan when
							you ask. A crew session it schedules is mailed to your crew, in
							your name.
						</span>
					</span>
				</label>
			{/if}
			<p class="text-muted mt-6 text-xs">
				What it reads goes to {app.name} under its own terms. Disconnect it any time
				on Settings › Data.
			</p>
			<div class="mt-8 grid grid-cols-2 gap-3">
				<button
					class="btn btn-secondary btn-lg"
					disabled={busy}
					onclick={() => void decide(false)}
				>
					Cancel
				</button>
				<button
					class="btn btn-primary btn-lg"
					disabled={busy}
					onclick={() => void decide(true)}
				>
					Allow
				</button>
			</div>
		{/if}
	</div>
</main>
