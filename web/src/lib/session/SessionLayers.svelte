<script module lang="ts">
	import { createSessionSetup } from '#lib/session/session-setup.svelte.ts';
	import type { PickerIntent } from '#lib/channel/context.ts';
	import type { ControlRoute } from '#lib/protocol.ts';
	import type { RideWho } from '#lib/session/ride-choice.ts';

	/**
	 * What the shell opens over a voice channel for its session: TV mode and
	 * the picker. The shell's context flips these for the places, and its one
	 * Escape handler reads them to close the topmost layer first; the
	 * component below draws them.
	 */
	export function createSessionLayers() {
		let tv = $state(false);
		let pick = $state<string>();
		let road = $state<string>();
		let opens = $state<'workouts' | 'roads'>();
		let together = $state(true);
		// The ride sheet (#4616): with whom, then what, pre-filled by its door.
		const ride = $state<{
			open: boolean;
			who: RideWho | null;
			pick: string | null;
		}>({ open: false, who: null, pick: null });
		const setup = createSessionSetup();
		return {
			get tv() {
				return tv;
			},
			set tv(next: boolean) {
				tv = next;
			},
			/** The picker: open, intent, and the shelf it offers. */
			setup,
			/** The workout the picker opens on, when one was asked for. */
			get pick() {
				return pick;
			},
			/** The road it opens on (#4224): the one being ridden, or the one
			 *  chosen before the editor took the rider away. */
			get road() {
				return road;
			},
			/** The tab the picker opens on, when the ride sheet chose one. */
			get opens() {
				return opens;
			},
			/** Whether the picker offers Each on their own at its top: not when
			 *  the ride sheet already asked and the rider chose otherwise. */
			get together() {
				return together;
			},
			ride,
			openPicker(
				intent: PickerIntent = 'start',
				id?: string,
				on?: string,
				from?: { opens: 'workouts' | 'roads' },
			) {
				setup.intent = intent;
				pick = id;
				road = on;
				opens = from?.opens;
				together = !from;
				setup.open = true;
			},
			openRide(who: RideWho | null = null, id: string | null = null) {
				ride.who = who;
				ride.pick = id;
				ride.open = true;
			},
		};
	}
</script>

<script lang="ts">
	import { account } from '#lib/account.svelte.ts';
	import { useChannel } from '#lib/channel/context.ts';
	import { goto } from '$app/navigation';
	import { takePickerDoor } from '#lib/session/doors.ts';
	import { page } from '$app/state';
	import { joinSessionPath, sessionPath } from '#lib/channel/address.ts';
	import {
		startCrewGame,
		startCrewSession,
		startRideTogether,
	} from '#lib/session/crew-session.ts';
	import type { GameStart } from '#lib/session/modes.ts';
	import { liveSessionId } from '#lib/channel/tick-session.ts';
	import { planDue, startCrewPlan, startedPath } from '#lib/crew-schedule.ts';
	import { device } from '#lib/device.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { resumeKm, type LostRoad } from '#lib/channel/lost-road.ts';
	import { loadNextLeg, nextLegAt } from '#lib/road/next-leg.ts';
	import { flatten } from '#lib/workout/engine.ts';
	import type { Workout, Segment } from '#lib/workout/types.ts';
	import type { SessionState } from '#lib/protocol.ts';
	import { countModal, modals } from '#lib/modals.svelte.ts';
	import SessionSummary from '#lib/ride/SessionSummary.svelte';
	import RidePictures from '#lib/ride/RidePictures.svelte';
	import ChannelStatus from '#lib/channel/ChannelStatus.svelte';
	import type { channelConnection } from '#lib/channel/connection.svelte.ts';
	import type { ChannelShellProps } from '#lib/channel/context-value.svelte.ts';
	import type { createRiders } from '#lib/channel/riders.svelte.ts';
	import type { Phase } from '#lib/channel/types.ts';
	import SessionPicker from '#lib/session/SessionPicker.svelte';
	import RideChoice from '#lib/session/RideChoice.svelte';
	import { ownRoad } from '#lib/ride/free-ride-controls.ts';
	import TrainerOverview from '#lib/session/TrainerOverview.svelte';
	import { needsTrainer } from '#lib/session/sensor-status.ts';
	import TvOverlay from '#lib/session/TvOverlay.svelte';
	import { createSummary } from '#lib/session/summary.svelte.ts';

	// The session's own layers over the live shell (#686's seams, one more):
	// TV mode, the picker and the summary at its close, with the pick → start
	// hand-off they share. The shell keeps the connection and the roster;
	// these only read them.

	let {
		layers,
		connection,
		roster,
		shared,
		segments,
		phase,
		placeName,
		crewName,
		code,
		onSchedule,

		/** The crew the channel belongs to: the closing card's eyebrow. */
	}: {
		layers: ReturnType<typeof createSessionLayers>;
		connection: ReturnType<typeof channelConnection.join>;
		roster: ReturnType<typeof createRiders>;
		shared: SessionState | undefined;
		segments: Segment[];
		phase: Phase;
		placeName: string;
		crewName?: string;
		code?: string;
		onSchedule: ChannelShellProps['onSchedule'];
	} = $props();

	const live = $derived(connection.live);
	// The picker asks for a trainer before Start while there is none (#2594).
	const unpaired = $derived(
		needsTrainer(connection.ride.trainer, live.pairing),
	);
	const riders = $derived(roster.riders);
	const you = $derived(roster.you);
	// A plan on its way holds the picker (#2609): each POST is a plan and a
	// mail to every member, so a second tap before the first answers was a
	// duplicate on the calendar and in everyone's inbox.
	let planning = $state(false);

	// The next leg of a road session (#3103), planned as the picker plans:
	// one POST at a time, the refusal told, the success toasted by the plan.
	async function planNextLeg(ended: LostRoad) {
		if (planning) return;
		planning = true;
		try {
			const leg = await loadNextLeg(ended);
			const refusal = leg.ok
				? await onSchedule(
						leg.workout.name,
						JSON.stringify(leg.workout),
						nextLegAt(ended).toISOString(),
					)
				: leg.error;
			if (refusal) toasts.push(refusal, { tone: 'error' });
		} finally {
			planning = false;
		}
	}

	// ── Composed, not owned (code-quality.md): the summary that reads the
	// recording and the roster — each its own module, wired here to the
	// connection. ─────────────────────────────────────────────────────────────
	// The shell joins one connection per mount and never swaps it, so its
	// recording is this layer's for as long as the layer is.
	// svelte-ignore state_referenced_locally
	const summary = createSummary({
		recording: connection.recording,
		phase: () => shared?.phase,
		startedAt: () =>
			live.tick ? live.tick.at - live.tick.state.elapsed * 1000 : undefined,
		myName: () => account.me?.displayName,
		myId: () => account.me?.id,
		myExecution: () => you.execution,
		sessionId: () => shared?.id,
		workoutName: () => shared?.workoutName,
		// A session on a road is a bunch ride (SPEC glossary); a game says so.
		kind: () =>
			live.tick?.game ? 'Game' : shared?.route ? 'Bunch ride' : 'Workout',
		// Who rode is the session's riders (#2635): the channel's roster also
		// holds phones and people who were only in the call.
		riders: () => riders.filter((r) => r.inSession),
		ftp: () => you.ftp,
		race: () => live.tick?.game?.race?.results,
	});
	// The close is read on the summary (#2601): TV mode drew over it, and its
	// "Exit TV mode (esc)" dismissed a summary nobody had seen. TV steps aside
	// the moment there is one to read.
	$effect(() => {
		if (summary.card) layers.tv = false;
	});

	// ── Coach controls ────────────────────────────────────────────────────────
	const channel = useChannel();
	function startWorkout(picked: Workout, route?: ControlRoute) {
		// The workout this channel has planned, now (#2606): started through
		// the plan, as its card and the Schedule start it, so it is marked and
		// stops offering itself — a bare pick left it listed for its grace and
		// the Schedule's Start now refused against the session it became.
		const plan = channel.plan;
		if (plan && plan.workoutName === picked.name && planDue(plan.startsAt)) {
			layers.setup.open = false;
			void startCrewPlan(channel.address.crew, plan.id).then((res) => {
				channel.reloadPlan();
				if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
				else void goto(startedPath(channel.address.crew, res.data), GO);
			});
			return;
		}
		// A session is the crew's, never the call's (docs/SESSIONS.md): it
		// opens on its own, and this tab goes to it. The call stays.
		if (channel.address.channel) {
			layers.setup.open = false;
			void startCrewSession(channel.address.crew, picked, route).then((res) => {
				if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
				else void goto(joinSessionPath(channel.address.crew, res.data.id), GO);
			});
			return;
		}
		const flat = flatten(picked);
		const total = flat.reduce(
			(t, s) => Math.max(t, s.startSeconds + s.seconds),
			0,
		);
		// On a road the pick waits on its start line (#3228).
		live.pickAndStart(
			{ name: picked.name, json: JSON.stringify(picked), totalSeconds: total },
			route,
			!!route,
		);
		layers.setup.open = false;
	}

	// The tab that pressed Start goes where the ride is (#2599): the session's
	// own address, once the tick names it — the count-in happens there, and
	// the voice channel's lobby left the coach looking at camera tiles while
	// the timeline started without them. Only this tab, and only its own
	// start: a refusal lets go, and nobody else's start moves anyone.
	// Whether it follows is the live connection's (#3103): a resume from
	// the status banner starts a session the same way.
	const GO = { reset: false };
	// The session riding here that this rider is not in: what the ride
	// sheet offers to join (#4616).
	const running = $derived(
		shared && !channel.you.inSession
			? liveSessionId({ phase: shared.phase, id: shared.id ?? '' })
			: undefined,
	);
	const inRide = $derived(riders.filter((r) => r.inSession).length);
	// A game is a session (docs/SESSIONS.md): from a call it opens one of the
	// crew's own and this tab goes to it; the call and its room stay.
	function startGame(game: GameStart) {
		if (!channel.address.channel) {
			live.control('game', undefined, game);
			live.follow();
			return;
		}
		void startCrewGame(channel.address.crew, game).then((res) => {
			if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
			else void goto(joinSessionPath(channel.address.crew, res.data.id), GO);
		});
	}
	$effect(() => {
		const id = liveSessionId(live.tick?.state);
		if (!live.following || !id) return;
		live.followed();
		const to = sessionPath(channel.address.crew, id);
		if (page.url.pathname !== to) void goto(to, GO);
	});
	// The picker door (#4082): the editor, opened from this picker, comes
	// back with it open on what the rider built.
	$effect(() => {
		const door = takePickerDoor(page.url);
		if (!door) return;
		goto(door.rest, { shallow: true, replace: true, state: page.state });
		layers.openPicker(door.intent, door.pick, door.road);
	});
</script>

{#if layers.tv}
	<TvOverlay
		{riders}
		idle={channel.youUnmeasured}
		{segments}
		total={shared?.totalSeconds ?? 0}
		elapsed={shared?.elapsed ?? 0}
		block={roster.block}
		{placeName}
		{code}
		live={phase === 'live'}
		workoutName={shared?.workoutName ?? ''}
		playing={!!live.tick?.jukebox?.current}
		sprint={live.tick?.sprint ?? connection.ride.blockSprint}
		stats={connection.recording.live}
		lthr={connection.profile.current.lthr}
		game={live.tick?.game ?? null}
		countdown={phase === 'countdown'
			? {
					remaining: shared?.countdownRemaining ?? 0,
					title: shared?.workoutName ?? '',
				}
			: undefined}
		onJoin={phase !== 'lounge' && !channel.you.inSession && !device.spectator
			? () => channel.control('join')
			: undefined}
		onExit={() => (layers.tv = false)}
	>
		{#snippet status()}
			<ChannelStatus />
		{/snippet}
	</TvOverlay>
{/if}

{#if layers.setup.open}
	<SessionPicker
		shelf={layers.setup.shelf}
		pick={layers.pick}
		road={layers.road}
		opens={layers.opens}
		shelfError={layers.setup.custom.error}
		onRetryShelf={() => void layers.setup.custom.retry()}
		intent={layers.setup.intent}
		channelName={crewName ?? placeName}
		ftp={connection.profile.current.ftp}
		gameRunning={!!live.tick?.game}
		sessionOpen={phase !== 'lounge'}
		busy={planning}
		onPlan={async (name, json, at) => {
			if (planning) return;
			planning = true;
			try {
				// Closed only once the server took it (#1766): a refused time used
				// to leave a closed picker — the workout and the time to choose
				// again. The refusal goes back to the picker, under the field (#2613).
				const refusal = await onSchedule(name, json, at);
				if (refusal) return refusal;
				layers.setup.open = false;
			} finally {
				planning = false;
			}
		}}
		onRide={device.spectator
			? undefined
			: (workout) => {
					// Beside the session, on this channel's riding surface (#2329).
					layers.setup.open = false;
					void connection.ownRide.start(workout);
				}}
		onStart={device.spectator
			? // A phone plans, and does not start (#1767). The Sessions place
				// opens this picker on a spectator device now, and the picker
				// already has the shape for one that only plans — an absent
				// `onStart` — so the gate lands here rather than as a second
				// branch inside it, taking the "Start it now instead" flip with
				// it. Starting belongs to the screen the coach rides on, which
				// is the gate SessionControls wears.
				undefined
			: (workout, route) => startWorkout(workout, route)}
		onStartGame={device.spectator
			? // A game IS a session, started the same way.
				undefined
			: (game) => {
					layers.setup.open = false;
					startGame(game);
				}}
		onTogether={device.spectator || !layers.together
			? undefined
			: () => {
					layers.setup.open = false;
					void startRideTogether(channel.address.crew).then((res) => {
						if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
						else
							void goto(joinSessionPath(channel.address.crew, res.data.id), GO);
					});
				}}
		trainer={unpaired ? trainerCard : undefined}
		onClose={() => (layers.setup.open = false)}
	/>
{/if}

{#if layers.ride.open}
	<RideChoice
		channelName={placeName}
		running={running
			? { workout: shared?.workoutName || 'the session', riders: inRide }
			: null}
		who={layers.ride.who}
		pick={layers.ride.pick}
		onAlone={(id) => {
			layers.ride.open = false;
			void goto(id ? `/ride?w=${encodeURIComponent(id)}` : '/ride?alone');
		}}
		onJoin={() => {
			layers.ride.open = false;
			if (running)
				void goto(joinSessionPath(channel.address.crew, running), GO);
		}}
		onJoinOwn={(id) => {
			// Chosen in the full picker, then ridden beside the session (#2329).
			layers.ride.open = false;
			layers.openPicker('ride', id ?? undefined, undefined, {
				opens: 'workouts',
			});
		}}
		onJoinFree={() => {
			layers.ride.open = false;
			void goto(channel.address.training);
		}}
		onStartBunch={() => {
			layers.ride.open = false;
			layers.openPicker('start', undefined, ownRoad(connection.freeRide.road), {
				opens: 'roads',
			});
		}}
		onStartWorkout={(id) => {
			layers.ride.open = false;
			layers.openPicker('start', id ?? undefined, undefined, {
				opens: 'workouts',
			});
		}}
		onStartEach={() => {
			layers.ride.open = false;
			void startRideTogether(channel.address.crew).then((res) => {
				if (!res.ok) toasts.push(res.error.message, { tone: 'error' });
				else void goto(joinSessionPath(channel.address.crew, res.data.id), GO);
			});
		}}
		onClose={() => (layers.ride.open = false)}
	/>
{/if}

{#snippet trainerCard()}<TrainerOverview compact />{/snippet}

<svelte:window
	onkeydown={(event) =>
		event.key === 'Escape' &&
		summary.card &&
		modals.open <= 1 &&
		summary.dismiss()}
/>

{#if summary.card}
	{@const card = summary.card}
	<!-- The summary has to call out (#359). It used to render at the bottom of
	     the main column, so a session ended while you were looking at the stage
	     and nothing said so — a modal is the session telling you it is over.
	     It draws the close, not the live values (#2603): the coach's next pick
	     turned the phase back to idle and took everyone's summary with it. -->
	<!-- It fills the content column, not the window (#4041): the sidebar stays
	     on screen. SessionLayers sits inside the shell's relative <main>, so
	     absolute inset-0 is that column. Escape answers only while no Modal
	     is above it. -->
	<div
		{@attach countModal}
		role="dialog"
		aria-label="Session summary"
		data-testid="session-card"
		class="bg-surface page absolute inset-0 z-40 overflow-y-auto"
	>
		<SessionSummary
			title={card.workoutName || placeName}
			kind={card.kind}
			crew={crewName}
			samples={card.samples}
			ftp={card.ftp}
			execution={card.execution}
			medal={summary.medal}
			savedXp={summary.rideXp}
			batzen={summary.rideBatzen}
			road={summary.roadSamples
				? { samples: summary.roadSamples, timed: false }
				: undefined}
			{placeName}
			riders={card.riders}
			race={card.race}
			you={account.me?.id}
		>
			{#snippet actions()}
				<!-- The end links forward (#1331): the ride the session saved for
				     you, found by the session it belongs to once the save lands.
				     Following it is done with the summary: coming back to the
				     channel must not open it again. -->
				{#if summary.rideId}
					<a
						href="/history/{summary.rideId}"
						onclick={() => summary.dismiss()}
						class="btn btn-secondary"
					>
						See your ride
					</a>
				{:else if summary.rideLate}
					<!-- A save slower than the looks, or a look refused (#2631):
					     the ride lands on Rides, and the rider is told so. -->
					<a
						href="/history"
						onclick={() => summary.dismiss()}
						class="btn btn-secondary"
					>
						Your ride lands on Rides
					</a>
				{/if}
				<!-- The next leg (#3103): the road this coach's session rode,
				     from where the bunch stopped, a week on. -->
				{#if live.endedRoad}
					{@const ended = live.endedRoad}
					<button
						onclick={() => void planNextLeg(ended)}
						disabled={planning}
						class="btn btn-secondary"
					>
						Plan next {nextLegAt(ended).toLocaleDateString(undefined, {
							weekday: 'long',
						})} from km {resumeKm(ended)}
					</button>
				{/if}
				<RidePictures rideId={summary.rideId ?? undefined} />
				<!-- The page is already the channel's under it (#2600): the
				     session's address lets go when it ends. -->
				<button onclick={() => summary.dismiss()} class="btn btn-primary">
					Done
				</button>
			{/snippet}
		</SessionSummary>
	</div>
{/if}
