<script lang="ts">
	// The crew's Home: its name, then what is on or next, who is around
	// (CrewNow) and what it pinned (CrewBoard). The live half is read from the
	// crew's voice channels; the crew itself holds nothing live.
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import CrewMark from '#lib/components/CrewMark.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import RecoveredNotice from '#lib/ride/RecoveredNotice.svelte';
	import CrewNow from './CrewNow.svelte';
	import CrewBoard from './CrewBoard.svelte';
	import { fetchCrew, learnCrewFaces, type Crew } from '#lib/crew.ts';
	import { MAIN_CREW_HINT } from '#lib/crew-flows.ts';
	import { crewMenu } from '#lib/crew-menu.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { untrack, type Snippet } from 'svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const id = $derived(page.params.id ?? '');
	let crew = $state<Crew | null>(untrack(() => data.crew));
	let error = $state<string | null>(untrack(() => data.error));
	let errorCode = $state<string | null>(untrack(() => data.errorCode));
	let loadedId = $state<string | null>(untrack(() => data.id));

	async function load(which: string) {
		const res = await fetchCrew(which);
		if (!res.ok) {
			// Only a first load fails loudly: this also runs on every lobby
			// ping, and one hiccup must not replace the page you are reading
			// with a sentence (the voice channel's shell draws the same line).
			// A not_found is no hiccup: banned, or the crew is gone, and the
			// page kept its code, its roster and a Retry that could never
			// succeed (#2880). It is the first load's answer, permanently.
			if (!crew || res.error.error === 'not_found') {
				crew = null;
				error = res.error.message;
				errorCode = res.error.error;
			}
			return;
		}
		error = null;
		crew = res.data;
	}

	$effect(() => {
		const which = id;
		if (!which || loadedId === which) return;
		if (data.id === which) {
			crew = data.crew;
			error = data.error;
			errorCode = data.errorCode;
			loadedId = which;
			return;
		}
		loadedId = which;
		crew = null;
		error = null;
		void load(which);
	});
	// A role change or a rename pings the lobby (#570); re-read on it — on
	// the ping, not on mount, where the loader's read is seconds old.
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		const loaded = untrack(() => crew);
		if (id && loaded) void load(id);
	});

	const owner = $derived(crew?.role === 'owner');
	// The crew's size, not the length of the list you may see (#1135).
	const members = $derived(crew?.members ?? crew?.people.length ?? 0);
	// The faces and statuses its surfaces read (ADR-0060).
	$effect(() => learnCrewFaces(crew?.people));
</script>

<svelte:head>
	<title>{crew?.name ?? 'Crew'} · WattRoom</title>
</svelte:head>

{#snippet head(actions: Snippet)}
	{#if crew}
		<header class="flex flex-wrap items-center gap-x-3 gap-y-4">
			<CrewMark
				name={crew.name}
				icon={crew.icon}
				imageUrl={crew.imageUrl}
				size={48}
				class="rounded-xl"
			/>
			<div class="min-w-0 flex-1">
				<h1
					class="page-title line-clamp-2 leading-tight break-words"
					title={crew.name}
				>
					{crew.name}
				</h1>
				<p class="text-muted text-sm">
					{members === 1 ? '1 person' : `${members} people`}
					{#if owner}
						· yours
					{:else if crew.role === 'admin'}
						· you admin it
					{/if}
					{#if presence.crews.length > 1 && account.me?.homeCrewId === crew.id}
						<!-- The one the sidebar opens in on every device (#2144). -->
						· <span title={MAIN_CREW_HINT}>your main crew</span>
					{/if}
				</p>
			</div>
			<!-- Settings, main crew and the way out (#1228): the menu the crew's
			     row in the sidebar has. -->
			<MoreButton
				label="More for {crew.name}"
				items={() => (crew ? crewMenu(crew) : [])}
				class="-mr-2 lg:order-last"
			/>
			<!-- A row of its own below lg (#2175), so the name keeps its width. -->
			<div class="flex basis-full gap-2 lg:basis-auto">
				{@render actions()}
			</div>
		</header>

		{#if owner && !crew.named}
			<!-- The migration's placeholder (#1151): said here, where the name
			     is one click away, until the owner replaces it. -->
			<p class="text-muted mt-3 text-sm">
				Named after you until you
				<a href="/crew/{crew.id}/settings" class="btn-link">rename it</a>.
			</p>
		{/if}

		<!-- WattRoom opens here (#2576), so a ride to rescue is said here (#2616). -->
		<RecoveredNotice />
	{/if}
{/snippet}

<main class="page">
	{#if error && errorCode === 'not_found'}
		<!-- Permanent: not a crew of yours, or none at all. A Retry here
		     answered the same sentence forever (#1677). -->
		<Banner tone="error">
			{error}
			{#snippet action()}
				<a href="/home" class="btn-link text-xs">Home</a>
			{/snippet}
		</Banner>
	{:else if error}
		<Banner tone="error">
			{error}
			{#snippet action()}
				<button onclick={() => void load(id)} class="btn-link text-xs">
					Retry
				</button>
			{/snippet}
		</Banner>
	{:else if !crew}
		<Skeleton class="h-12 w-64 max-w-full" />
		<Skeleton class="mt-6 h-56" />
	{:else}
		<CrewNow {crew} {head}>
			<CrewBoard {crew} />
		</CrewNow>
	{/if}
</main>
