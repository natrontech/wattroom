<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import Radio from '@lucide/svelte/icons/radio';
	import User from '@lucide/svelte/icons/user';
	import { account, unchosen } from '#lib/account.svelte.ts';
	import { api } from '#lib/api.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { friends, friendsAround } from '#lib/friends/friends.svelte.ts';
	import FriendsAround from '#lib/friends/FriendsAround.svelte';
	import { aroundNow, namedInCards } from '#lib/home/around-now.ts';
	import { page } from '$app/state';
	import StartOrJoin from '#lib/home/StartOrJoin.svelte';
	import AroundNow from '#lib/home/AroundNow.svelte';
	import FirstRun from '#lib/home/FirstRun.svelte';
	import RecentRides from '#lib/home/RecentRides.svelte';
	import ThisWeek from '#lib/home/ThisWeek.svelte';
	import TodayRide from '#lib/home/TodayRide.svelte';
	import { homeLead, todayRows, type HomeLead } from '#lib/home/today.ts';
	import { localDay, myPlan } from '#lib/workout/plan.svelte.ts';
	import type { ServerRide } from '#lib/ride/list.ts';
	import Modal from '#lib/components/Modal.svelte';
	import { leadsWithJoining } from '#lib/nav/crews.ts';
	import { levelFromXp } from '#lib/level.ts';
	import Stat from '#lib/components/Stat.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import RecoveredNotice from '#lib/ride/RecoveredNotice.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import RideDoors from '#lib/ride/RideDoors.svelte';
	import { theRide } from '#lib/ride/the-ride.svelte.ts';
	import { myDevices } from '#lib/session/my-devices.svelte.ts';
	import { doorsFor } from '#lib/crew-lounge.ts';
	import { goto } from '$app/navigation';
	import { rideName } from '#lib/road/profile.ts';
	import { joinSessionPath } from '#lib/channel/address.ts';

	// Home (#212): the between-rides overview — who is around, what is
	// planned, your friends, your week. ADR-0020 folded /sessions in here;
	// the sidebar is the list of crews and their channels. It reads top-down:
	// the ride to start, the one raised thing here, then the set-up card while
	// steps remain, the week beside who is around and your rides, and you.

	void account.arrive();

	let rides = $state<ServerRide[] | null>(null);
	let ridesError = $state<string | null>(null);
	// A failed read is said here, once, with a Retry (errors.md): the rides
	// read used to fail silently into "0 rides this week", and a failed
	// crew read into "start your first" (audit 2026-09-09). The crews' live
	// read too, while it has nothing on screen: the doors and Around right
	// now each said it again under their own Retry, beside this banner.
	const liveError = $derived(
		crewLive.crews.length === 0 ? crewLive.error : null,
	);
	const error = $derived(ridesError ?? presence.error ?? liveError);

	// The shell's presence store is the crew list, re-fetched on every lobby
	// ping (#251). Home used to fetch it again, so each ping cost two
	// identical requests. A first read that failed is not an empty list: the
	// page waits with the banner.
	const ready = $derived(
		presence.loaded && !(presence.error && presence.crews.length === 0),
	);
	$effect(() => {
		if (!account.loaded || !account.me) return;
		void loadRides();
	});
	async function loadRides() {
		const res = await api<{ rides: ServerRide[] }>('/api/rides');
		if (res.ok) {
			rides = res.data.rides;
			ridesError = null;
		} else ridesError = res.error.message;
	}
	function retry() {
		if (presence.error) presence.reload();
		if (ridesError) void loadRides();
		if (liveError) void crewLive.reload();
	}

	// ── You, in numbers ───────────────────────────────────────────────────────
	// FTP and level are the two numbers riders check on the way in; the level
	// is lifetime, FTP is what tonight's targets scale from.
	const xp = $derived(account.me?.totalXp ?? 0);
	// The number nobody chose must not read as one somebody measured (#1484).
	// An account is created holding 200 W and 75 kg, and this page printed
	// them in the same display type, with the same authority, as a
	// ramp-measured FTP — under which every FTP-relative target, the
	// execution score, the XP bonus, the category and the load were scaled
	// (docs/SPEC.md). While the source says nobody chose it, the first-run
	// card above asks for it and the number stays away: beside the ask it said
	// the same 200 W a third time.
	const guessedFtp = $derived(!!account.me && unchosen(account.me.ftpSource));
	const ftpTile = $derived(!!account.me && !guessedFtp);
	// Nothing to count before the first ride.
	const counted = $derived(xp > 0 || (rides?.length ?? 0) > 0);
	// w/kg is two guesses divided by each other — a fiction with a decimal
	// point. It waits until at least one of the pair is the rider's own.
	const wkgNow = $derived(
		account.me &&
			account.me.weightKg > 0 &&
			!(unchosen(account.me.ftpSource) && unchosen(account.me.weightSource))
			? (account.me.ftpWatts / account.me.weightKg).toFixed(1)
			: null,
	);

	// Friends who are around right now — the channels above answer "where", this
	// answers "who" (ADR-0012: presence, never watts).
	// The friends the app already keeps (#1740): this page used to fetch its
	// own copy on every ping — and filter it on a status the server never
	// sends, so the row never rendered for anyone.
	// Named once (#2882 L6-11): a friend standing in a voice channel is in its
	// card in Around right now, so the chips are the friends who are not.
	const inCards = $derived(
		namedInCards(aroundNow(crewLive.crews, account.me?.id ?? '')),
	);
	const friendsOnline = $derived(
		friendsAround(friends.list ?? []).filter((f) => !inCards.has(f.id)),
	);

	const recent = $derived((rides ?? []).slice(0, 3));
	// Sent to a door and not through it: the one predicate the button's word,
	// this dialog's name and the sheet's order all read (#2176, #2184). Gated
	// on `presence.loaded` so none of the three says "join" while the list is
	// still out.
	const joinFirst = $derived(
		presence.loaded &&
			leadsWithJoining(presence.crews, account.me?.pendingInvite),
	);

	// The rider's own crew, for the first-run card (#1333); null until the
	// crew list has landed, so the card never flashes for a rider who has
	// no crew to set up.
	const ownCrew = $derived.by(() => {
		if (!ready) return null;
		const crews = presence.crews;
		// The one founded for you (#1928), before any you were handed.
		return (
			crews.find((c) => c.founded) ??
			crews.find((c) => c.role === 'owner') ??
			null
		);
	});
	// "Start a crew" opens the same sheet the crew switcher does (#1199,
	// #1333, #2480).
	let opening = $state(false);
	const crewless = $derived(ready && presence.crews.length === 0);
	// Planning happens on a crew's Schedule (#2440), and every member plans:
	// the crews you are in are where the button goes, the main one first
	// (#2144). None yet: start or join one first (#2511).
	const plannable = $derived.by(() => {
		const main = account.me?.homeCrewId;
		return [...presence.crews].sort((a, b) =>
			a.id === main ? -1 : b.id === main ? 1 : 0,
		);
	});
	const firstCrew = $derived(plannable[0]);

	const greeting = $derived.by(() => {
		const h = new Date().getHours();
		return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
	});
	const minutesIn = (sec: number) => {
		const min = Math.round(sec / 60);
		return min < 1
			? 'just starting'
			: `${min} minute${min === 1 ? '' : 's'} in`;
	};
	// A session of one of your crews (#2450), one under way before one still on
	// its start line: the sidebar's read, which is live on every page.
	const running = $derived.by(() => {
		const all = crewLive.crews.flatMap((crew) =>
			(crew.sessions ?? []).map((session) => ({ crew, session })),
		);
		return all.find(({ session }) => session.phase !== 'idle') ?? all[0];
	});
	// The two doors (#3274): alone, or where the crew can drop in. With no
	// lounge to offer, the alone door stands by itself.
	const doors = $derived(doorsFor(crewLive));
	// What the rider planned for today (#4615), done once a ride of it is in.
	// Until the rides are read it reads as not ridden yet.
	const plan = myPlan();
	void plan.fresh();
	const today = $derived(
		todayRows(plan.rides, rides ?? [], localDay(new Date())),
	);
	// One ride leads, with the page's one filled button (TARGETS home 4).
	const filled = $derived(
		homeLead({
			riding: !!running,
			today,
			crewless,
			doors: !!doors,
			ready,
		}),
	);
	// Until the plan and the rides are read, what leads is not known: a button
	// that turned into another one under the finger starts the wrong ride.
	const settled = $derived(
		!!running || !!error || (ready && plan.loaded && rides !== null),
	);
	const skin = (which: HomeLead) =>
		filled === which ? 'btn-primary' : 'btn-secondary';

	// A deep link to the forms — the directory's empty state, a shared
	// /home#crews — opens them once the page is up (#1199).
	$effect(() => {
		// The sheet asks the crew list which form leads; before that it
		// stays shut. #sessions the same way (#1862): the old /sessions
		// redirect landed on the top, because the section it named was behind
		// the same fetch when the hash was applied.
		if (!ready) return;
		if (page.url.hash === '#crews') opening = true;
		else if (page.url.hash === '#sessions')
			queueMicrotask(() =>
				document.getElementById('sessions')?.scrollIntoView({ block: 'start' }),
			);
	});
</script>

<svelte:head><title>Home · WattRoom</title></svelte:head>

<!-- Only for a rider with no crew yet, or one carrying an invite (#2144,
     #2184): everyone else has "Start or join a crew" in the crew switcher.
     Filled before the first crew (ADR-0010). -->
{#snippet crewButton()}
	<button onclick={() => (opening = true)} class="btn btn-lg {skin('crew')}">
		<Plus size={15} />
		{joinFirst ? 'Join a crew' : 'Start a crew'}
	</button>
{/snippet}

<!-- The alone door, by the doors' own name, where there is no lounge to offer
     beside it. -->
{#snippet ride()}
	{#if doors}
		<RideDoors
			onAlone={() => void goto('/ride?alone')}
			lead={filled === 'door'}
			quiet
			class="min-w-0"
		/>
	{:else}
		<a href="/ride?alone" class="btn btn-lg {skin('alone')}">
			<User size={15} /> Ride alone
		</a>
	{/if}
{/snippet}

<main class="page">
	<h1 class="text-muted text-base">
		{greeting}, {account.me?.displayName?.split(' ')[0] ?? 'rider'}.
	</h1>
	<!-- The ride leads (Shell Rethink): the one that is on, the one planned for
	     today (#4615), or the doors — except before the first crew, when the
	     crew is the one thing to do (ADR-0010). -->
	<div class="mt-3" data-testid="home-actions">
		{#if !settled}
			<div class="lead-card px-4 py-6 sm:px-6">
				<Skeleton class="h-4 w-28" />
				<Skeleton class="mt-3 h-10 w-64 max-w-full" />
				<Skeleton class="mt-6 h-11 w-44" />
			</div>
		{:else if filled === 'today'}
			<TodayRide rows={today} lead />
		{:else}
			<div class="lead-card px-4 py-6 sm:px-6">
				{#if running}
					{@const session = running.session}
					<p class="text-muted num flex items-center gap-2 text-sm">
						<span class="bg-ok size-2 rounded-full"></span>
						{session.phase === 'idle'
							? 'On the start line'
							: `Riding now · ${minutesIn(session.elapsed)}`} · {running.crew
							.name}
					</p>
					<h2 class="lead-title">
						{session.workout ? rideName(session.workout) : 'A session'}
					</h2>
					<!-- A ride is joined where the numbers are (#1332): the session's
					     own page, which joins no voice by itself. -->
					<a
						href={joinSessionPath(running.crew.id, session.id)}
						class="btn btn-primary btn-lg mt-6 max-sm:w-full sm:min-w-44"
					>
						<Radio size={15} /> Join the ride
					</a>
				{:else if filled === 'crew'}
					<p class="text-muted text-sm">No crew yet</p>
					<h2 class="lead-title">Ride with a crew</h2>
					<div class="mt-6 flex gap-2 max-sm:flex-col">
						{@render crewButton()}
						{@render ride()}
					</div>
				{:else}
					<p class="text-muted text-sm">
						{today.length > 0
							? 'Today’s ride is done'
							: 'Nothing planned today'}
					</p>
					<h2 class="lead-title">Just ride</h2>
					<div class="mt-6 flex max-sm:flex-col">
						{@render ride()}
					</div>
				{/if}
			</div>
			{#if today.length > 0}
				<TodayRide rows={today} lead={false} />
			{/if}
		{/if}
		<div class="mt-2 flex flex-wrap items-center gap-x-5 text-sm">
			{#if filled === 'today' || filled === 'join'}
				<a
					href="/ride"
					class="btn-link link-standalone pointer-coarse:min-h-11"
				>
					Ride something else
				</a>
			{:else}
				<a
					href="/workouts"
					class="btn-link link-standalone pointer-coarse:min-h-11"
				>
					Pick a workout
				</a>
			{/if}
			{#if joinFirst && !crewless}
				<button
					onclick={() => (opening = true)}
					class="btn-link link-standalone pointer-coarse:min-h-11"
				>
					Join a crew
				</button>
			{/if}
			<!-- Where a missing trainer stops the ride: said under Ride, one
			     click from pairing, before the rider finds out on /ride. Not
			     mid-ride: Devices pairs none then, the ride itself does. -->
			{#if myDevices.canPair && !theRide.live && (myDevices.trainer === 'idle' || myDevices.trainer === 'failed')}
				<p class="text-muted" data-testid="home-pair">
					No trainer paired.
					<a
						href="/settings/equipment"
						class="btn-link link-standalone pointer-coarse:min-h-11"
					>
						Pair it
					</a>
				</p>
			{/if}
		</div>
	</div>

	<!-- Its steps read the crew list and the rides; before both have landed
	     it listed steps the rider had already done (#2848). -->
	{#if ready && rides !== null}
		<FirstRun crew={ownCrew} ridden={xp > 0 || recent.length > 0} />
	{/if}

	{#if error}
		<div class="mt-6">
			<Banner tone="error">
				{error}
				{#snippet action()}
					<button onclick={retry} class="btn-link text-xs">Retry</button>
				{/snippet}
			</Banner>
		</div>
	{/if}

	<RecoveredNotice />

	{#if !ready}
		<!-- Waiting, not failed: beside the banner a skeleton promised a read
		     that had already ended. -->
		{#if !error}
			<div class="mt-8 grid gap-10 xl:grid-cols-2">
				{#each { length: 2 } as _, i (i)}
					<div>
						<Skeleton class="h-4 w-48" />
						<Skeleton class="mt-2 h-3 w-28" />
					</div>
				{/each}
			</div>
		{/if}
	{:else}
		<!-- Two equal columns on a wide screen (#417, #3688): what is planned
		     on the left; who is around, then what you rode, on the right. One
		     column below xl, in that order. -->
		<div class="mt-8 grid gap-10 xl:grid-cols-2">
			<!-- This week: every planned session, across every crew you are
			     in, by its day (ADR-0020 — /sessions retired into this;
			     #3689). Planning and saying you are in both happen on the
			     Schedule of the crew whose session it is. -->
			<div class="min-w-0">
				<ThisWeek planCrew={firstCrew?.id} />
			</div>
			<div class="min-w-0 space-y-10">
				<!-- Around right now: the reason to open the app — people. Not a
				     heading over nothing while the banner says its read failed. -->
				{#if !liveError || friendsOnline.length > 0}
					<section>
						<h2 class="section-title">Around right now</h2>
						<AroundNow />
						{#if friendsOnline.length > 0}
							<div class="mt-3"><FriendsAround list={friendsOnline} /></div>
						{/if}
					</section>
				{/if}
				<!-- The last few rides: what you did, one line each, the log a click
				     away. Nothing until they are read: "No rides yet" is an answer. -->
				{#if rides}
					<RecentRides
						rides={recent}
						ondelete={(ride) =>
							(rides = rides?.filter((r) => r.id !== ride.id) ?? null)}
					/>
				{/if}
			</div>
		</div>
	{/if}

	<!-- You, in numbers. The level's receipts, form and the weeks have pages of
	     their own; here a number shows once it has something to say: FTP once
	     it is the rider's own, the level from the first ride on. -->
	{#if ftpTile || counted}
		<div
			class="border-frame mt-10 flex flex-wrap items-end gap-x-12 gap-y-4 border-t pt-6"
			data-testid="home-tiles"
		>
			<dl class="flex gap-12">
				{#if ftpTile}
					<Stat
						label={wkgNow ? `FTP · ${wkgNow} w/kg` : 'FTP'}
						value={String(account.me?.ftpWatts)}
						unit="W"
					/>
				{/if}
				{#if counted}
					<Stat label="level" value={String(levelFromXp(xp))} />
				{/if}
			</dl>
			{#if counted}
				<a
					href="/u/me"
					class="btn-link link-standalone text-xs sm:ml-auto pointer-coarse:min-h-11"
				>
					Medals and achievements →
				</a>
			{/if}
		</div>
	{/if}
</main>

{#if opening}
	<!-- Named for what the rider pressed (#2176): a crewless rider pressed
	     "Join a crew" and the dialog announced itself as "Open a room". -->
	<Modal
		label={joinFirst ? 'Join a crew' : 'Start a crew'}
		onclose={() => (opening = false)}
		class="max-w-sm"
	>
		<StartOrJoin />
	</Modal>
{/if}
