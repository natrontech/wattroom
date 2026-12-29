<script lang="ts">
	// The crew's Members page (#2453, ADR-0058): the room's Members place and
	// the crew settings' people half, merged. What the crew adds up to, its
	// people with their roles and medals, the weekly board while the crew keeps
	// one, the sessions it rode in the last 90 days, and your own two switches.
	// Owns the four states (errors.md); the people list owns its menus.
	import { page } from '$app/state';
	import Banner from '#lib/components/Banner.svelte';
	import RiderPrefs from '#lib/components/RiderPrefs.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import TogetherTiles from '#lib/components/TogetherTiles.svelte';
	import WeekBoard from '#lib/components/WeekBoard.svelte';
	import {
		fetchCrew,
		fetchCrewMembers,
		fetchCrewRecaps,
		learnCrewFaces,
		type Crew,
		type CrewMembers,
	} from '#lib/crew.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { pingFollower } from '#lib/stale.ts';
	import type { SessionRecap } from '#lib/protocol.ts';
	import SessionRecapCard from '#lib/session/SessionRecapCard.svelte';
	import { untrack } from 'svelte';
	import CrewPeople from './CrewPeople.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const id = $derived(page.params.id ?? '');
	let crew = $state<Crew | null>(untrack(() => data.crew));
	let members = $state<CrewMembers | null>(untrack(() => data.members));
	// The faces and statuses the board and the recaps read (ADR-0060).
	$effect(() => learnCrewFaces(members?.members));
	let recaps = $state<SessionRecap[] | null>(untrack(() => data.recaps));
	let error = $state<string | null>(untrack(() => data.error));
	let errorCode = $state<string | null>(untrack(() => data.errorCode));
	let loadedId = $state<string | null>(untrack(() => data.id));

	async function load(which: string) {
		const [c, m, r] = await Promise.all([
			fetchCrew(which),
			fetchCrewMembers(which),
			fetchCrewRecaps(which),
		]);
		const failed = !c.ok ? c : !m.ok ? m : null;
		if (failed && !failed.ok) {
			// Only a first load fails loudly: this also runs on every lobby
			// ping, and a hiccup must not replace the page with a sentence.
			if (!crew) {
				error = failed.error.message;
				errorCode = failed.error.error;
			}
			return;
		}
		error = null;
		if (c.ok) crew = c.data;
		if (m.ok) members = m.data;
		// A recap read that fails keeps what was there, or says so below.
		if (r.ok) recaps = r.data.recaps;
	}

	$effect(() => {
		const which = id;
		if (!which || loadedId === which) return;
		loadedId = which;
		crew = null;
		members = null;
		recaps = null;
		error = null;
		void load(which);
	});
	// A role, a ban or a switch elsewhere pings the lobby (#570): re-read.
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		if (id && untrack(() => crew)) void load(id);
	});

	// The people list reads the crew's shape; the Members read is the same
	// roster with medals on it, so it takes the crew's place there.
	const roster = $derived(
		crew && members
			? { ...crew, people: members.members, banned: members.banned }
			: null,
	);
	// Newest first: the most recent evening is the one a rider looks for.
	const newestFirst = $derived([...(recaps ?? [])].reverse());
	// Ninety days of a crew that rides twice a week is 26 rows.
	const FIRST = 5;
	let allSessions = $state(false);
	const count = $derived(crew?.members ?? members?.members.length ?? 0);
</script>

<svelte:head>
	<title>Members · {crew?.name ?? 'Crew'} · WattRoom</title>
</svelte:head>

<main class="page">
	{#if error && errorCode === 'not_found'}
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
	{:else if !crew || !members || !roster}
		<Skeleton class="h-9 w-48" />
		<Skeleton class="mt-8 h-64" />
	{:else}
		<header>
			<h1 class="page-title">Members</h1>
			<p class="page-sub line-clamp-2 break-words">
				<a href="/crew/{crew.id}" class="hover:text-ink hover:underline">
					{crew.name}
				</a>
				· {count === 1 ? '1 person' : `${count} people`}
			</p>
		</header>

		<div
			class="mt-8 grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-14"
		>
			<div class="grid grid-cols-1 content-start gap-8">
				<TogetherTiles
					together={members.together}
					streakWeeks={members.streakWeeks}
				/>
				<CrewPeople crew={roster} onchange={() => void load(id)} />
			</div>

			<div class="grid grid-cols-1 content-start gap-10">
				{#if members.boardEnabled}
					<WeekBoard rows={members.board ?? []} />
				{/if}

				<section>
					<h2 class="section-title">Sessions</h2>
					{#if recaps === null}
						<div class="mt-3">
							<Banner tone="error">
								The crew's sessions could not be loaded.
								{#snippet action()}
									<button
										onclick={() => void load(id)}
										class="btn-link text-xs"
									>
										Retry
									</button>
								{/snippet}
							</Banner>
						</div>
					{:else if newestFirst.length === 0}
						<p class="text-muted mt-1 text-sm">
							Each session the crew rides stays here for 90 days.
						</p>
					{:else}
						<ul class="divide-frame mt-1 divide-y">
							{#each allSessions ? newestFirst : newestFirst.slice(0, FIRST) as recap (recap.id)}
								<li><SessionRecapCard {recap} /></li>
							{/each}
						</ul>
						{#if newestFirst.length > FIRST}
							<button
								onclick={() => (allSessions = !allSessions)}
								aria-expanded={allSessions}
								class="btn-link link-standalone mt-2 text-[13px] pointer-coarse:min-h-11"
							>
								{allSessions ? 'Show fewer' : `Show all ${newestFirst.length}`}
							</button>
						{/if}
					{/if}
				</section>

				<RiderPrefs
					path="/api/crews/{crew.id}/me"
					me={members.me}
					boardEnabled={members.boardEnabled}
				/>
			</div>
		</div>
	{/if}
</main>
