<script lang="ts">
	// A rider's page (ADR-0024): what crews already see — level, energy,
	// medals from crews you share, where they are — plus, for friends, the
	// rides they chose to share. Built from the /dev/profile mock (#457).
	import { refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api.ts';
	import { account } from '#lib/account.svelte.ts';
	import { backOr } from '#lib/back-link.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RidingBars from '#lib/components/RidingBars.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import { dm } from '#lib/dm/dm.svelte.ts';
	import {
		acceptRequest,
		dismissRequest,
		withdrawRequest,
	} from '#lib/friends/actions.ts';
	import { formatDay, formatDuration } from '#lib/format.ts';
	import { levelFromXp, levelWords, xpForLevel } from '#lib/level.ts';
	import { medalName } from '#lib/medals.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	import { statusEditor } from '#lib/status-line/editor.svelte.ts';
	import { fetchRider, ridePlace, rideLine, type Rider } from '#lib/rider.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import BadgeGrid from '#lib/trophies/BadgeGrid.svelte';
	import MedalGrid from '#lib/trophies/MedalGrid.svelte';
	import TrophyCase from '#lib/trophies/TrophyCase.svelte';
	import { fetchTrophies, type Trophies } from '#lib/trophies/trophies.ts';
	import Award from '@lucide/svelte/icons/award';
	import Check from '@lucide/svelte/icons/check';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Smile from '@lucide/svelte/icons/smile';
	import X from '@lucide/svelte/icons/x';
	import Radio from '@lucide/svelte/icons/radio';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Users from '@lucide/svelte/icons/users';
	import { placePath, whereabouts } from '#lib/whereabouts.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { occupantOf } from '#lib/status.ts';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	// The resolved id: the loader turns /u/me into yours (#1330).
	const id = $derived(
		page.params.id === 'me' ? (data.id ?? '') : (page.params.id ?? ''),
	);
	// The way back: the page that opened it (a crew's members, a
	// conversation, Friends), else the row it sits under — Home for your own,
	// Friends for anyone else's.
	const back = $derived(
		backOr(
			page.url.searchParams.get('back'),
			page.params.id === 'me' || id === account.me?.id
				? { href: '/home', label: 'Home' }
				: { href: '/friends', label: 'Friends' },
		),
	);
	let rider = $state<Rider | null>(untrack(() => data.rider));
	// The badges behind the level (#701, ADR-0027). Same audience as the
	// page — the endpoint's own gate is SharesChannelOrFriends — so a failure
	// here is a rider with nothing to show, never a reason to fail the page.
	let trophies = $state<Trophies | null>(untrack(() => data.trophies));
	// Except on your own page, where the case IS the page below the header:
	// a failed read there is a banner with a retry, not a page with a hole.
	let trophiesError = $state<string | null>(untrack(() => data.trophiesError));
	let error = $state<string | null>(untrack(() => data.riderError));
	// A rider who is not there, or not visible to you, is an empty state
	// with a way on — not an error whose Retry 404s forever (#1555).
	let missing = $state(untrack(() => data.riderMissing));
	let busy = $state(false);
	let loadedId = $state<string | null>(untrack(() => data.id));

	async function load(who: string) {
		if (!who) {
			// /u/me that never resolved (#1330): ask the loader again rather
			// than fetch an empty id, which the SPA answers with index.html
			// and left the page on its skeleton for good (audit 2026-09-09).
			error = null;
			await refreshAll();
			rider = data.rider;
			error = data.riderError;
			missing = data.riderMissing;
			trophies = data.trophies;
			trophiesError = data.trophiesError;
			return;
		}
		const res = await fetchRider(who);
		if (!res.ok) {
			error = res.error.message;
			missing = res.error.error === 'not_found';
			return;
		}
		error = null;
		missing = false;
		rider = res.data;
		const shelf = await fetchTrophies(who);
		trophies = shelf.ok ? shelf.data : null;
		trophiesError = shelf.ok ? null : shelf.error.message;
	}

	$effect(() => {
		const who = id;
		if (!who || loadedId === who) return;
		if (data.id === who) {
			rider = data.rider;
			trophies = data.trophies;
			trophiesError = data.trophiesError;
			error = data.riderError;
			missing = data.riderMissing;
			loadedId = who;
			return;
		}
		loadedId = who;
		rider = null;
		trophies = null;
		trophiesError = null;
		error = null;
		void load(who);
	});
	$effect(() => {
		// Presence pings (#251) re-fetch: they walked into a voice channel, or
		// out.
		// `rider` is read untracked: load() writes it, and tracking it made
		// every response schedule the next fetch — a loop at network speed
		// (#824).
		presence.version;
		const loaded = untrack(() => rider);
		if (id && loaded) void load(id);
	});

	// Where they are, in the friends list's own sentence (#2516): the crew
	// and voice channel only when you may enter it.
	const place = $derived(
		rider
			? whereabouts(
					rider.presence,
					occupantOf(crewLive.crews, rider.id)?.since,
					minuteClock.now,
				)
			: '',
	);
	// Their status line in full (ADR-0060). Your own is read from the account,
	// which a save updates before any refetch.
	const line = $derived(
		rider?.friend === 'self' ? account.me?.statusLine : rider?.statusLine,
	);

	// Add: one call, then the page re-reads itself. A refused request is a
	// toast — the page is not a form.
	async function friendAction(path: string, json?: unknown) {
		busy = true;
		const res = await api(path, { method: 'POST', json });
		busy = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		await load(id);
	}

	// Answering a request, the friends panel's own acts (#2172): this page is
	// where the panel sends you to see who is asking, and until now the only
	// answer here was yes. The undo toast comes with them.
	async function answer(act: Promise<string | null>) {
		busy = true;
		const message = await act;
		busy = false;
		if (message) {
			toasts.push(message, { tone: 'error' });
			return;
		}
		await load(id);
	}

	const level = $derived(rider ? levelFromXp(rider.totalXp) : 0);
	const toNext = $derived(rider ? xpForLevel(level + 1) - rider.totalXp : 0);
	const medalKinds = $derived(rider ? Object.entries(rider.medals) : []);
	const since = $derived(
		rider
			? new Date(rider.since).toLocaleDateString(undefined, {
					month: 'long',
					year: 'numeric',
				})
			: '',
	);
	// The figures, all time and, for a friend or yourself, this month. A month
	// with no ride in it is left out.
	const figures = $derived.by(() => {
		if (!rider) return [];
		const out = [
			{
				label: 'All time',
				stats: [
					{ label: 'Rides', value: rider.rides.toLocaleString() },
					{
						label: 'Energy',
						value: rider.totalKj.toLocaleString(),
						unit: 'kJ',
					},
					{ label: 'XP', value: rider.totalXp.toLocaleString() },
				],
			},
		];
		if (rider.month && rider.month.rides > 0)
			out.push({
				label: 'This month',
				stats: [
					{ label: 'Rides', value: rider.month.rides.toLocaleString() },
					{ label: 'Time', value: formatDuration(rider.month.seconds) },
					{
						label: 'Energy',
						value: rider.month.kj.toLocaleString(),
						unit: 'kJ',
					},
				],
			});
		return out;
	});
</script>

<svelte:head>
	<title
		>{rider ? (rider.friend === 'self' ? 'You' : rider.displayName) : 'Rider'} · WattRoom</title
	>
</svelte:head>

<main class="page">
	<BackLink {back} class="mb-3" />
	{#if missing}
		<EmptyState variant="page">
			<p class="text-ink font-medium">This rider isn't here.</p>
			<p class="mt-1 text-sm">
				The link is old, or you share no crew or friendship with them.
			</p>
			{#snippet cta()}
				<a href="/friends" class="btn btn-secondary">Open Friends</a>
			{/snippet}
		</EmptyState>
	{:else if error}
		<Banner tone="error">
			{error}
			{#snippet action()}
				<button onclick={() => void load(id)} class="btn-link text-xs">
					Retry
				</button>
			{/snippet}
		</Banner>
	{:else if !rider}
		<div class="flex items-center gap-4 sm:gap-6">
			<Skeleton class="h-20 w-20 shrink-0 rounded-full" />
			<div class="flex-1">
				<Skeleton class="h-7 w-48 max-w-full" />
				<Skeleton class="mt-3 h-4 w-32" />
			</div>
		</div>
		<Skeleton class="mt-10 h-14 w-80 max-w-full" />
	{:else}
		<header class="flex flex-wrap items-center gap-x-4 gap-y-5 sm:gap-x-6">
			<Avatar
				name={rider.displayName}
				avatarUrl={rider.avatarUrl}
				xp={rider.totalXp}
				size={80}
			/>
			<div class="min-w-0 flex-1">
				<h1
					class="page-title line-clamp-2 break-words"
					title={rider.displayName}
				>
					{rider.displayName}
				</h1>
				{#if line}
					<p class="mt-1 flex min-w-0 text-sm">
						<StatusMark {line} size={16} text />
					</p>
				{/if}
				<p class="mt-1 text-sm">
					{levelWords(level)}
					<span class="text-muted">
						· {toNext.toLocaleString()} XP to level {level + 1}
					</span>
				</p>
				<p
					class="text-muted mt-1 flex flex-wrap items-center gap-x-1.5 text-sm max-lg:flex-col max-lg:items-start"
				>
					{#if place}
						<span class="flex min-w-0 items-center gap-1.5">
							{#if rider.presence.riding}<RidingBars size={11} />{/if}
							<span class="inline-block first-letter:uppercase">{place}</span>
						</span>
						<span class="max-lg:hidden">·</span>
					{/if}
					<span>Here since {since}</span>
				</p>
			</div>
			<!-- A row of their own below lg (#2183, the crew header's lesson in
			     #2175): wrapping is not enough, because a flex item shrinks
			     before it wraps — side by side the name column was ~90 px, so
			     "Ben Okri" broke in two and the presence line ran to four. -->
			<div
				class="flex shrink-0 basis-full flex-wrap items-center gap-2 max-sm:*:flex-auto lg:basis-auto"
			>
				{#if rider.friend === 'self'}
					<!-- Your own page is where you look for your trophies (#575);
					     Home's level tile was the only way in. -->
					<a href="/settings/profile" class="btn btn-secondary">
						<Pencil size={15} /> Edit profile
					</a>
					<button onclick={statusEditor.show} class="btn btn-secondary">
						<Smile size={15} />
						{account.me?.statusLine ? 'Edit status' : 'Set a status'}
					</button>
				{:else if rider.friend === 'accepted'}
					<a
						href="/messages/dm/{rider.id}"
						onclick={() => dm.show(rider!.id, rider!.displayName)}
						class="btn btn-primary"
					>
						<MessageSquare size={15} /> Message
					</a>
				{:else if rider.friend === 'pending_in'}
					{@const them = { id: rider.id, name: rider.displayName }}
					<button
						onclick={() => void answer(acceptRequest(them))}
						disabled={busy}
						class="btn btn-primary"
					>
						<Check size={15} /> Accept friend
					</button>
					<!-- The other answer, which this page did not have: a rider
					     sent here to see who is asking could only say yes. -->
					<button
						onclick={() => void answer(dismissRequest(them))}
						disabled={busy}
						class="btn btn-ghost"
					>
						<X size={15} /> Dismiss
					</button>
				{:else if rider.friend === 'pending_out'}
					{@const them = { id: rider.id, name: rider.displayName }}
					<!-- Was a disabled button saying the state and nothing else;
					     the panel gained Withdraw in #2008 and this did not. -->
					<span class="text-muted text-sm">Waiting for their answer</span>
					<button
						onclick={() => void answer(withdrawRequest(them))}
						disabled={busy}
						class="btn btn-secondary"
					>
						<UserPlus size={15} /> Withdraw
					</button>
				{:else if rider.canAdd}
					<button
						onclick={() => friendAction('/api/friends', { userId: rider!.id })}
						disabled={busy}
						class="btn btn-primary"
					>
						<UserPlus size={15} /> Add friend
					</button>
				{/if}
				{#if rider.presence.channel && rider.friend !== 'self'}
					<!-- Your own page reached the app in #575; the way in on it
					     offered the voice channel you are already standing in. -->
					<!-- Riding: the ride is joined on Training (#1332), which
					     moves on to the session's own page once one runs. -->
					<a
						href="{placePath(rider.presence.channel)}{rider.presence.riding
							? '/training'
							: ''}"
						class="btn btn-accent"
					>
						<Radio size={15} />
						{rider.presence.riding ? 'Join the ride' : 'Walk in'}
					</a>
				{/if}
			</div>
		</header>

		<div class="mt-9 flex flex-wrap gap-x-14 gap-y-7">
			{#each figures as group (group.label)}
				<section>
					<h2 class="eyebrow">{group.label}</h2>
					<dl class="mt-3 flex flex-wrap gap-x-9 gap-y-4">
						{#each group.stats as stat (stat.label)}
							<Stat {...stat} />
						{/each}
					</dl>
				</section>
			{/each}
		</div>

		<div class="mt-12 grid gap-12 xl:grid-cols-[minmax(0,1fr)_16rem]">
			<!-- Nothing shared with you: the column goes, and the crews take its place. -->
			<div class="min-w-0 space-y-12 not-has-[*]:hidden">
				{#if rider.sharedRides}
					<section>
						<h2 class="section-title">Shared rides</h2>
						{#if rider.sharedRides.length === 0}
							<p class="text-muted mt-2 text-sm">
								{#if rider.friend === 'self'}
									Your rides are private until you share one.
									<a href="/history" class="btn-link">Open Rides</a>
								{:else}
									{rider.displayName} hasn't shared a ride yet.
								{/if}
							</p>
						{:else}
							<ul class="divide-frame mt-2 divide-y">
								{#each rider.sharedRides as ride (ride.id)}
									<li
										class="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3.5"
									>
										<div class="min-w-0 max-sm:basis-full sm:flex-1">
											<p class="line-clamp-2 font-medium break-words">
												{ride.title || ride.workoutName}
											</p>
											<p class="text-muted text-[13px]">
												<span class="inline-block first-letter:uppercase">
													{ridePlace(ride)}
												</span>
												· {formatDay(
													Date.parse(ride.startedAt),
													undefined,
													'short',
												)}
											</p>
										</div>
										<div class="text-sm sm:text-right">
											<p class="text-muted tabular-nums">{rideLine(ride)}</p>
											{#if ride.medals?.length}
												<p class="flex items-center gap-1.5 sm:justify-end">
													<Award size={14} class="text-neon shrink-0" />
													{ride.medals.map(medalName).join(', ')}
												</p>
											{/if}
										</div>
									</li>
								{/each}
							</ul>
						{/if}
					</section>
				{/if}

				<!-- The receipts behind the level (#701), on your own page only
				     (#1330): the counts, the shelf and where the XP came from. For
				     the four social badges the counts ARE the progress ADR-0027
				     keeps private — the same integers — so the server sends zeroes
				     for anyone else's case and none of this renders there (#1025). -->
				{#if rider.friend === 'self'}
					{#if trophies}
						<TrophyCase {trophies} />
					{:else if trophiesError}
						<Banner tone="error">
							{trophiesError}
							{#snippet action()}
								<button onclick={() => void load(id)} class="btn-link text-xs">
									Retry
								</button>
							{/snippet}
						</Banner>
					{/if}
				{:else}
					<!-- Theirs from the crews you share (ADR-0024); your own are in
					     the trophy case above, with its progress (ADR-0027). -->
					{#if medalKinds.length > 0}<MedalGrid medals={medalKinds} />{/if}
					{#if trophies}
						<BadgeGrid achievements={trophies.achievements} mine={false} />
					{/if}
				{/if}
			</div>

			<aside class="min-w-0 space-y-8">
				{#if rider.crewsInCommon.length > 0}
					<section>
						<h2 class="section-title">
							{rider.friend === 'self' ? 'Your crews' : 'Crews in common'}
						</h2>
						<ul class="divide-frame mt-2 divide-y">
							{#each rider.crewsInCommon as crew (crew.id)}
								<li>
									<a
										href="/crew/{crew.id}"
										class="hover:text-ink text-ink/85 flex min-h-11 items-center gap-3 py-2 text-sm font-medium"
									>
										<Users size={16} class="text-muted shrink-0" />
										<span class="line-clamp-2 min-w-0 break-words">
											{crew.name}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}

				<!-- The rules, on the page they govern (ADR-0024). -->
				<details class="border-frame border-t">
					<summary class="cursor-pointer py-3.5">
						<h2 class="inline text-sm font-medium">What a rider page shows</h2>
					</summary>
					<dl class="text-muted space-y-3 text-[13px] leading-relaxed">
						<div>
							<dt class="text-ink font-medium">Crew-mates and friends</dt>
							<dd>
								Name, level, energy, medals from crews you share, when they were
								last online, and a voice channel you may enter.
							</dd>
						</div>
						<div>
							<dt class="text-ink font-medium">Friends</dt>
							<dd>
								Shared rides, the month's totals, and that they are in a voice
								channel you cannot enter.
							</dd>
						</div>
						<div>
							<dt class="text-ink font-medium">Never</dt>
							<dd>Live watts, heart rate, weight or FTP.</dd>
						</div>
					</dl>
				</details>
			</aside>
		</div>
	{/if}
</main>
