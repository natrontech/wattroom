<script lang="ts">
	// The crew's Home: its name and invite, then what is live, what is next
	// and who is around (CrewNow). The live half is read from the crew's voice
	// channels; the crew itself holds nothing live.
	import { page } from '$app/state';
	import { account } from '#lib/account.svelte.ts';
	import Banner from '#lib/components/Banner.svelte';
	import CrewMark from '#lib/components/CrewMark.svelte';
	import MoreButton from '#lib/components/MoreButton.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import RecoveredNotice from '#lib/ride/RecoveredNotice.svelte';
	import CrewNow from './CrewNow.svelte';
	import CrewBoard from './CrewBoard.svelte';
	import YourWeek from './YourWeek.svelte';
	import { fetchCrew, learnCrewFaces, type Crew } from '#lib/crew.ts';
	import { MAIN_CREW_HINT, shareInviteLink } from '#lib/crew-flows.ts';
	import { crewMenu } from '#lib/crew-menu.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import { shareVerb } from '#lib/share.ts';
	import Copy from '@lucide/svelte/icons/copy';
	import { untrack } from 'svelte';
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
		<Skeleton class="h-8 w-48" />
		<Skeleton class="mt-6 h-40" />
	{:else}
		<header class="flex flex-wrap items-start gap-3">
			<CrewMark
				name={crew.name}
				icon={crew.icon}
				imageUrl={crew.imageUrl}
				size={48}
				class="rounded-xl"
			/>
			<div class="min-w-0 flex-1">
				<h1 class="page-title truncate">
					{crew.name}
				</h1>
				<p class="page-sub">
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
			<!-- A row of its own below lg (#2175), so the name keeps its width. -->
			<div
				class="flex basis-full items-center justify-between gap-1 lg:basis-auto"
			>
				{#if crew.code}
					<button
						onclick={() => crew?.code && shareInviteLink(crew.code)}
						class="btn btn-secondary btn-xs"
						title="Crew code {crew.code}: anyone with it joins {crew.name}"
					>
						<Copy size={13} />
						{shareVerb()} invite link
					</button>
				{/if}
				<!-- Settings, main crew and the way out (#1228): the menu the crew's
				     row in the sidebar has. -->
				<MoreButton
					label="More for {crew.name}"
					items={() => (crew ? crewMenu(crew) : [])}
					class="lg:-mr-2"
				/>
			</div>
		</header>

		{#if owner && !crew.named}
			<!-- The migration's placeholder (#1151): said here, where the name
			     is one click away, until the owner replaces it. -->
			<p class="text-muted mt-2 text-xs">
				Named after you until you rename it — in <a
					href="/crew/{crew.id}/settings"
					class="underline"
				>
					Settings
				</a>.
			</p>
		{/if}

		<!-- WattRoom opens here (#2576), so a ride to rescue is said here (#2616). -->
		<RecoveredNotice />
		<YourWeek />
		<CrewNow {crew} />
		<CrewBoard {crew} />
	{/if}
</main>
