<script lang="ts">
	import StatusMark from '#lib/status-line/StatusMark.svelte';
	// The crew's Home (ADR-0058, #2451): what is live or next leads the page,
	// then who is around, because a rider opening the crew wants to know
	// whether to get on the bike. Presence only (ADR-0010's radar): who is
	// online or in which voice channel, never a number of theirs. Re-read on
	// every lobby ping, which is how a session starting elsewhere reaches it.
	import Avatar from '#lib/components/Avatar.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import NotifyOffer from '#lib/components/NotifyOffer.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import WorkoutShape from '#lib/components/WorkoutShape.svelte';
	import { hoverCard } from '#lib/rider-card/rider-card.svelte.ts';
	import { voiceChannelPath } from '#lib/channels.ts';
	import { joinSessionPath } from '#lib/channel/address.ts';
	import { fetchCrewRecaps, type Crew } from '#lib/crew.ts';
	import {
		planCrewSession,
		fetchCrewSchedule,
		type CrewPlan,
		planDue,
		planPath,
		planPlace,
		pressAnswer,
		startCrewPlan,
		startedPath,
	} from '#lib/crew-schedule.ts';
	import { type LiveChannel } from '#lib/crews-live.ts';
	import { crewLive } from '#lib/nav/crew-live.svelte.ts';
	import { formatDuration, formatWhen } from '#lib/format.ts';
	import { minuteClock } from '#lib/minute-clock.svelte.ts';
	import { presence } from '#lib/presence.svelte.ts';
	import { latestRead, pingFollower } from '#lib/stale.ts';
	import type { SessionRecap } from '#lib/protocol.ts';
	import SessionRecapCard from '#lib/session/SessionRecapCard.svelte';
	import RsvpRow from '#lib/session/RsvpRow.svelte';
	import type { RsvpAnswer } from '#lib/session/rsvp.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { untrack, type Snippet } from 'svelte';
	import { friends, friendsAround } from '#lib/friends/friends.svelte.ts';
	import FriendsAround from '#lib/friends/FriendsAround.svelte';
	import CalendarClock from '@lucide/svelte/icons/calendar-clock';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Copy from '@lucide/svelte/icons/copy';
	import Radio from '@lucide/svelte/icons/radio';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import { goto } from '$app/navigation';
	import { account } from '#lib/account.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import type { ControlRoute, LiveSession } from '#lib/protocol.ts';
	import {
		onPickerDoor,
		type PickerDoor,
	} from '#lib/session/picker-door.svelte.ts';
	import SessionPicker from '#lib/session/SessionPicker.svelte';
	import {
		startCrewSession,
		startRideTogether,
	} from '#lib/session/crew-session.ts';
	import { customWorkouts } from '#lib/workout/custom.svelte.ts';
	import { buildShelf } from '#lib/workout/shelf.ts';
	import type { Workout } from '#lib/workout/types.ts';
	import { segmentsDuration } from '#lib/workout/engine.ts';
	import { parseSharedSegments } from '#lib/workout/shared.ts';
	import { shareInviteLink } from '#lib/crew-flows.ts';
	import { shareVerb } from '#lib/share.ts';
	import PlanStart from './PlanStart.svelte';

	let {
		crew,
		head,
		children,
	}: {
		crew: Crew;
		/** The page's header, with this page's actions in it. */
		head: Snippet<[Snippet]>;
		/** What the crew wrote down, beside who is around. */
		children: Snippet;
	} = $props();

	// Who is where is the sidebar's read (#4565): one answer for the app, and
	// the lobby ping already re-reads it. Null until it has landed.
	crewLive.arrive();
	const mine = $derived(crewLive.crew(crew.id));
	const voice = $derived<LiveChannel[] | null>(
		crewLive.loaded
			? (mine?.channels.filter((c) => c.kind === 'voice') ?? [])
			: null,
	);
	// The crew's own sessions (docs/SESSIONS.md), in no voice channel.
	const sessions = $derived<LiveSession[]>(mine?.sessions ?? []);
	// Undefined until the schedule has been read: "nothing planned" is an answer.
	let next = $state<CrewPlan | null | undefined>(undefined);
	let latest = $state<SessionRecap | null>(null);
	let error = $state<string | null>(null);
	// The failure is a not_found — no crew of yours any more — so no Retry.
	let gone = $state(false);

	async function load(id: string) {
		const [schedule, recaps] = await Promise.all([
			fetchCrewSchedule(id),
			fetchCrewRecaps(id),
		]);
		if (id !== crew.id) return;
		if (schedule.ok) next = schedule.data.sessions[0] ?? null;
		// Oldest first from the server, as the Members page reads them.
		if (recaps.ok) latest = recaps.data.recaps.at(-1) ?? null;
		// The crew's totals are the Members page's.
		const failed = [schedule, recaps].find((res) => !res.ok);
		error =
			failed && !failed.ok ? failed.error.message : (crewLive.error ?? null);
		gone = !!failed && !failed.ok && failed.error.error === 'not_found';
	}
	// By the id, not the row: a ping hands this a new `crew` for the same
	// crew, and each one used to read again beside the ping's own (#4565).
	const crewId = $derived(crew.id);
	const reread = latestRead(() => load(untrack(() => crew.id)));
	$effect(() => {
		crewId;
		void reread();
	});
	const pinged = pingFollower(untrack(() => presence.version));
	$effect(() => {
		if (!pinged(presence.version)) return;
		void reread();
	});

	// Every ride that is on: the crew's own sessions, then a voice channel's.
	const riding = $derived([
		...sessions.map((session) => ({ session, place: '' })),
		...(voice ?? []).flatMap((c) =>
			c.session ? [{ session: c.session, place: ` · in ${c.name}` }] : [],
		),
	]);
	const around = $derived(
		(voice ?? []).filter((c) => !c.session && c.occupants?.length),
	);
	// Crew-mates with WattRoom open who stand in none of those channels.
	const online = $derived(
		crew.people.filter(
			(p) =>
				p.online &&
				p.id !== account.me?.id &&
				!around.some((c) => c.occupants?.some((o) => o.id === p.id)),
		),
	);
	const elsewhere = $derived(
		friendsAround(friends.list ?? [], crew.id).filter(
			(f) => !crew.people.some((p) => p.id === f.id),
		),
	);

	const segments = $derived(next ? parseSharedSegments(next.workoutJson) : []);
	// A road asks for no watts, so it has no shape to draw.
	const shape = $derived(segments.filter((seg) => seg.kind !== 'road'));
	// The page's one filled button: a ride that is on or due comes first.
	const startLeads = $derived.by(() => {
		void minuteClock.now;
		return riding.length === 0 && !(next && planDue(next.startsAt));
	});

	async function answer(plan: CrewPlan, pressed: RsvpAnswer) {
		const res = await pressAnswer(crew.id, plan, pressed);
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		await reread();
	}

	// Start a session of the crew's own (docs/SESSIONS.md): the picker's
	// workout, opened on the server, then its page. A phone plans, never starts.
	let picking = $state(false);
	// A workout or a road taken to this crew, or a workout built from its
	// picker: the address opens the picker on it.
	let asked = $state.raw<Partial<PickerDoor>>({});
	onPickerDoor((door) => {
		if (device.spectator) return;
		asked = door;
		picking = true;
	});
	let starting = $state(false);
	const custom = customWorkouts();
	const shelf = $derived(buildShelf(custom.all));
	async function startSession(picked: Workout, route?: ControlRoute) {
		starting = true;
		const res = await startCrewSession(crew.id, picked, route);
		starting = false;
		if (!res.ok) {
			toasts.push(res.error.message, { tone: 'error' });
			return;
		}
		picking = false;
		void goto(joinSessionPath(crew.id, res.data.id));
	}

	async function startPlan(plan: CrewPlan) {
		starting = true;
		const res = await startCrewPlan(crew.id, plan.id);
		starting = false;
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		else void goto(startedPath(crew.id, res.data));
	}

	async function rideTogether() {
		starting = true;
		const res = await startRideTogether(crew.id);
		starting = false;
		if (res.ok) picking = false;
		if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
		else void goto(joinSessionPath(crew.id, res.data.id));
	}
</script>

{#snippet actions()}
	<!-- Always here, with the way to plan one (#2572): a session is the crew's
	     own, in no voice channel (WATTROOM.md), so nothing sends the rider to
	     the Lounge to start one. Planning opens the Schedule's picker. -->
	<a
		href="/crew/{crew.id}/schedule?plan"
		class="btn max-lg:flex-1 {device.spectator
			? 'btn-primary'
			: 'btn-secondary'}"
	>
		<CalendarClock size={15} class="max-sm:hidden" /> Plan a session
	</a>
	{#if !device.spectator}
		<button
			onclick={() => ((asked = {}), (picking = true))}
			class="btn max-lg:flex-1 {startLeads ? 'btn-primary' : 'btn-secondary'}"
		>
			<Radio size={15} class="max-sm:hidden" /> Start a session
		</button>
	{/if}
{/snippet}

{@render head(actions)}

{#if error}
	<div class="mt-6">
		<Banner tone="error">
			{error}
			{#snippet action()}
				<!-- Permanent (#1677, #2880): a Retry would answer the same. -->
				{#if gone}
					<a href="/home" class="btn-link text-xs">Home</a>
				{:else}
					<button
						onclick={() => (void crewLive.reload(), void load(crew.id))}
						class="btn-link text-xs"
					>
						Retry
					</button>
				{/if}
			{/snippet}
		</Banner>
	</div>
{/if}

{#if picking}
	<SessionPicker
		{shelf}
		pick={asked.pick}
		road={asked.road}
		opens={asked.opens}
		shelfError={custom.error}
		onRetryShelf={() => void custom.retry()}
		intent="start"
		ftp={account.me?.ftpWatts ?? 200}
		busy={starting}
		channelName={crew.name}
		onStart={(workout, route) => void startSession(workout, route)}
		onTogether={() => void rideTogether()}
		onPlan={async (workoutName, workoutJson, startsAt) => {
			const res = await planCrewSession(crew.id, {
				workoutName,
				workoutJson,
				startsAt,
			});
			if (!res.ok) return res.error.message;
			picking = false;
			toasts.push(
				`${workoutName} is planned for ${formatWhen(res.data.startsAt)}.`,
				{ href: planPath(crew.id, res.data.id) },
			);
			await load(crew.id);
		}}
		onClose={() => (picking = false)}
	/>
{/if}

{#if riding.length > 0}
	<ul class="lead-card divide-frame mt-6 divide-y">
		{#each riding as { session, place }, i (session.id)}
			<li
				class="flex flex-wrap items-end gap-x-6 gap-y-5 px-4 py-5 sm:px-6 sm:py-6"
			>
				<div class="min-w-0 flex-1 basis-64">
					<p class="text-muted flex items-center gap-2 text-sm tabular-nums">
						<span class="bg-ok size-2 shrink-0 rounded-full"></span>
						Riding now · {formatDuration(session.elapsed)}
					</p>
					<h2
						class={i === 0
							? 'mt-1 line-clamp-2 text-3xl leading-tight font-semibold tracking-tight break-words sm:text-4xl'
							: 'section-title mt-1 line-clamp-2 break-words'}
					>
						{session.workout}
					</h2>
					<p class="text-muted mt-1 text-sm break-words">
						{session.coachName} coaching · {session.riders.length} riding{place}
					</p>
				</div>
				<!-- The session's own page, as Home and the start notification
				     go (#1332, #2635): one door, one place it leads. -->
				<a
					href={joinSessionPath(crew.id, session.id)}
					class="btn btn-lg max-sm:w-full {i === 0
						? 'btn-primary'
						: 'btn-secondary'}"
				>
					Join the ride
				</a>
			</li>
		{/each}
	</ul>
{/if}

{#if next}
	<!-- What the crew comes for, so it leads until something is running. -->
	{@const leads = riding.length === 0}
	<section class={leads ? 'lead-card mt-6' : 'mt-8'} aria-label="next up">
		<div class={leads ? 'px-4 py-5 sm:px-6 sm:pt-6' : ''}>
			<p class="text-muted text-sm tabular-nums">
				Next up · {formatWhen(next.startsAt, true)}
			</p>
			<!-- To its own row on the Schedule (#2608): where it is moved, shared
			     and answered alongside the rest of the calendar. -->
			<h2
				class={leads
					? 'mt-1 text-3xl leading-tight font-semibold tracking-tight sm:text-4xl'
					: 'section-title mt-0.5'}
			>
				<a
					href={planPath(crew.id, next.id)}
					title={next.workoutName}
					class="line-clamp-2 break-words hover:underline"
				>
					{next.workoutName}
				</a>
			</h2>
			<p class="text-muted mt-1 text-sm break-words">
				{[
					formatDuration(segmentsDuration(segments)),
					planPlace(next),
					`planned by ${next.createdBy}`,
				]
					.filter(Boolean)
					.join(' · ')}
			</p>
			<div class="mt-4 flex flex-wrap items-start gap-x-6 gap-y-3">
				<div class="min-w-0 flex-1 basis-72">
					<RsvpRow
						plan={next}
						onChoose={(word) => next && void answer(next, word)}
					/>
				</div>
				<PlanStart
					plan={next}
					busy={starting}
					onstart={() => next && void startPlan(next)}
				/>
			</div>
		</div>
		{#if leads && shape.length > 0}
			<!-- It fades into the ground it stands on, as Home's does. -->
			<div class="relative">
				<WorkoutShape
					segments={shape}
					ftp={account.me?.ftpWatts ?? 200}
					class="h-24 w-full opacity-90 sm:h-36"
				/>
				<div
					class="to-surface-raised/70 absolute inset-0 bg-linear-to-b from-transparent"
				></div>
			</div>
		{/if}
	</section>
	<!-- The crew is where WattRoom opens (#2576), so the first plan a rider
	     sees is usually this one (ADR-0042, #2612). -->
	<NotifyOffer />
{:else if next === null && riding.length === 0}
	<div class="mt-6">
		<EmptyState>
			Nothing planned. A plan shows on everyone's Home and in their calendar.
		</EmptyState>
	</div>
{:else if next === undefined && riding.length === 0 && !error}
	<Skeleton class="mt-6 h-56" />
{/if}

<div
	class="mt-10 grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:gap-14"
>
	<div class="grid min-w-0 grid-cols-1 content-start gap-10">
		<section>
			<div class="flex min-h-9 items-center justify-between gap-3">
				<h2 class="section-title">Around now</h2>
				{#if crew.code}
					<button
						onclick={() => crew.code && shareInviteLink(crew.code)}
						class="btn btn-secondary btn-xs shrink-0"
						title="Crew code {crew.code}: anyone with it joins {crew.name}"
					>
						<Copy size={13} />
						{shareVerb()} invite link
					</button>
				{/if}
			</div>
			{#if around.length + online.length > 0}
				<ul class="divide-frame mt-1 divide-y">
					{#each around as channel (channel.id)}
						<!-- Standing in a voice channel, which is not being on its call
						     (#2854): "in voice" is LiveKit's word for the call alone. -->
						<li>
							<a
								href={voiceChannelPath(crew.id, channel.id)}
								class="hover:bg-ink/5 -mx-2 flex min-h-14 items-center gap-3 rounded px-2 py-2"
							>
								<Volume2 size={16} class="text-muted shrink-0" />
								<span class="min-w-0 flex-1">
									<span class="block truncate font-medium" title={channel.name}>
										{channel.name}
									</span>
									<!-- Who is in there now, each with their status (ADR-0060). -->
									<span class="text-muted line-clamp-2 text-sm break-words">
										{#each channel.occupants ?? [] as o, i (o.id)}{i > 0
												? ', '
												: ''}{o.name}<StatusMark
												line={o.statusLine}
												size={12}
											/>{/each}
									</span>
								</span>
								<ChevronRight size={16} class="text-muted shrink-0" />
							</a>
						</li>
					{/each}
					{#if online.length > 0}
						<li class="flex flex-wrap gap-x-4 gap-y-1 py-2">
							{#each online as person (person.id)}
								<a
									href="/u/{person.id}"
									class="flex min-h-11 max-w-full min-w-0 items-center gap-2 text-sm hover:underline"
									{@attach hoverCard(() => person.id)}
								>
									<Avatar
										name={person.displayName}
										avatarUrl={person.avatarUrl}
										xp={person.totalXp}
										status="online"
										size={28}
									/>
									<span class="truncate">{person.displayName}</span>
									<StatusMark line={person.statusLine} size={12} />
								</a>
							{/each}
						</li>
					{/if}
				</ul>
			{:else if voice}
				<p class="text-muted mt-1 text-sm">Nobody else right now.</p>
			{/if}
			{#if elsewhere.length > 0}
				<!-- Your friends outside this crew (#2586): WattRoom opens here now,
				     and Home's row of who is around was the only place they showed. -->
				<h3 class="eyebrow mt-4">Friends elsewhere</h3>
				<div class="mt-2"><FriendsAround list={elsewhere} /></div>
			{/if}
		</section>

		{#if latest}
			<section>
				<h2 class="section-title">Latest session</h2>
				<div class="mt-1"><SessionRecapCard recap={latest} /></div>
			</section>
		{/if}
	</div>
	<div class="min-w-0">{@render children()}</div>
</div>
