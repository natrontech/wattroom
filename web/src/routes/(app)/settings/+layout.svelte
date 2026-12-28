<script lang="ts">
	// Settings has an address (#1330, ADR-0020 amended: places and settings).
	// What a rider sets once lived in five homes reached through a 16 px gear;
	// now it is one tree with a section per route, so every part of it can be
	// linked to from wherever it is needed — the voice channel's Sound panel, a
	// suggested FTP, the first-run card.
	import { withBack } from '#lib/back-link.ts';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import { buildLine } from '#lib/build-line.ts';
	import SectionTabs from '#lib/components/SectionTabs.svelte';

	let { children }: { children: import('svelte').Snippet } = $props();

	// The footer's build line (#345). Read here, not in a load(), which held
	// every settings page — Appearance and Voice included — until this
	// decorative line answered (#2845).
	let data = $state(buildLine(null));
	void api<{ commit: string; version?: string }>('/api/version').then((res) => {
		if (res.ok) data = buildLine(res.data);
	});

	const SECTIONS = [
		{ href: '/settings/profile', label: 'You' },
		{ href: '/settings/equipment', label: 'Devices' },
		{ href: '/settings/appearance', label: 'Look' },
		{ href: '/settings/data', label: 'Data' },
	];
	const current = $derived(
		SECTIONS.find((s) => page.url.pathname.startsWith(s.href)),
	);
</script>

<svelte:head>
	<title>{current ? `${current.label} · ` : ''}Settings · WattRoom</title>
</svelte:head>

<main class="page">
	<h1 class="page-title">Settings</h1>
	<div class="mt-4">
		<SectionTabs
			tabs={SECTIONS}
			current={current?.href}
			label="settings sections"
		/>
	</div>

	{@render children()}

	<footer
		class="text-muted-dim mt-12 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center [&_a:hover]:underline"
	>
		<span class="inline-flex items-center gap-1.5">
			WattRoom
			{#if data.release}
				<a href={withBack('/whats-new', page.url.pathname)}>{data.release}</a>
			{/if}
			{#if data.version && data.version !== 'dev'}
				<!-- +dirty is display-only; the commit link needs the bare sha. -->
				<a
					href="https://github.com/natrontech/wattroom/commit/{data.version.replace(
						'+dirty',
						'',
					)}"
					class="font-mono"
				>
					{data.version}
				</a>
			{:else if data.version}
				{data.version}
			{/if}
		</span>
		<a href="https://github.com/natrontech/wattroom">Open source (AGPL)</a>
		<a href="/download">Desktop app</a>
		<a href="https://natron.io">Natron Tech</a>
	</footer>
</main>
