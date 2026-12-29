<script lang="ts">
	import { page } from '$app/state';
	import { backOr } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { headline, type Release } from '#lib/changelog.ts';
	import { changelog } from '#lib/changelog.svelte.ts';
	import Fold from '#lib/nav/Fold.svelte';
	import ReleaseNotes, { said } from '#lib/nav/ReleaseNotes.svelte';

	// What's new (#345): the changelog the running build shipped with. Reading
	// it acknowledges the current version, so the home notice stops nagging.
	void changelog.load().then(() => changelog.dismiss());

	// Opened from the release sheet or Settings' build line, which pass
	// where they were; a bare link goes back Home.
	const back = $derived(
		backOr(page.url.searchParams.get('back'), {
			href: '/home',
			label: 'Home',
		}),
	);

	/** Releases read in full; the ones before them are a row each, by month. */
	const LATEST = 5;
	const latest = $derived(changelog.releases?.slice(0, LATEST) ?? []);
	const months = $derived.by(() => {
		const out: { key: string; releases: Release[] }[] = [];
		for (const release of changelog.releases?.slice(LATEST) ?? []) {
			const key = release.date!.slice(0, 7); // a released one has its date
			if (out.at(-1)?.key !== key) out.push({ key, releases: [] });
			out.at(-1)!.releases.push(release);
		}
		return out;
	});

	const day = (iso: string, options: Intl.DateTimeFormatOptions) =>
		new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, options);
	const opening = (r: Release) =>
		headline(said(r.sections.flatMap((s) => s.items)[0] ?? ''));
</script>

<svelte:head><title>What's new · WattRoom</title></svelte:head>

<main class="page">
	<BackLink {back} class="mb-3" />
	<h1 class="page-title">What's new</h1>
	<p class="page-sub">
		{#if changelog.version}
			You are running {changelog.version}.
		{:else}
			This is a development build, newer than the releases below.
		{/if}
	</p>

	{#if changelog.failed}
		<div class="mt-8">
			<Banner tone="warn">
				The changelog could not be loaded. Try again, or reload the page.
				{#snippet action()}
					<button
						onclick={() => void changelog.load()}
						class="btn-link text-xs"
					>
						Retry
					</button>
				{/snippet}
			</Banner>
		</div>
	{:else if changelog.releases === null}
		<div class="mt-8 space-y-3"><Skeleton /><Skeleton /><Skeleton /></div>
	{:else if changelog.releases.length === 0}
		<div class="mt-8">
			<EmptyState>This build is from before the first release.</EmptyState>
		</div>
	{:else}
		<div class="divide-frame mt-8 max-w-4xl divide-y">
			{#each latest as release (release.version)}
				<section
					class="grid gap-x-8 gap-y-4 py-8 first:pt-0 lg:grid-cols-[10rem_1fr]"
				>
					<div>
						<h2 class="section-title">{release.version}</h2>
						<p class="text-muted text-sm">
							{day(release.date!, {
								day: 'numeric',
								month: 'long',
								year: 'numeric',
							})}
						</p>
					</div>
					<ReleaseNotes sections={release.sections} limit={5} />
				</section>
			{/each}
		</div>

		{#if months.length}
			<section class="mt-6 max-w-4xl">
				<h2 class="section-title">Older releases</h2>
				<div class="divide-frame border-frame mt-3 divide-y border-y">
					{#each months as month (month.key)}
						<Fold
							open={latest[0].date!.startsWith(month.key)}
							class="hover:bg-ink/4 py-3.5 font-medium"
						>
							{#snippet summary()}
								<span class="flex-1">
									{day(`${month.key}-01`, { month: 'long', year: 'numeric' })}
								</span>
								<span class="text-muted font-normal">
									{month.releases.length} release{month.releases.length === 1
										? ''
										: 's'}
								</span>
							{/snippet}
							<div class="divide-frame divide-y pb-3 pl-4 sm:pl-5">
								{#each month.releases as release (release.version)}
									<Fold class="hover:bg-ink/4 gap-3">
										{#snippet summary()}
											<span class="w-20 shrink-0 font-medium tabular-nums">
												{release.version}
											</span>
											<span class="text-muted min-w-0 flex-1 truncate">
												{opening(release)}
											</span>
											<span class="text-muted shrink-0 text-xs max-sm:hidden">
												{day(release.date!, { day: 'numeric', month: 'short' })}
											</span>
										{/snippet}
										<div class="py-3 pl-4 sm:pl-5">
											<ReleaseNotes sections={release.sections} />
										</div>
									</Fold>
								{/each}
							</div>
						</Fold>
					{/each}
				</div>
			</section>
		{/if}
	{/if}
</main>
