<script lang="ts">
	import { navDrawer } from '#lib/nav/drawer.svelte.ts';
	import { page } from '$app/state';
	import { setMuted } from '#lib/sound/cues.ts';
	import { account, voiceUp } from '#lib/account.svelte.ts';
	import { device } from '#lib/device.svelte.ts';
	import { channelConnection } from '#lib/channel/connection.svelte.ts';
	import { ownRoad } from '#lib/ride/free-ride-controls.ts';
	import { publishHud } from '#lib/hud/feed.ts';
	import { hudMap } from '#lib/ride/map-view.ts';
	import { cadenceBand, hudBlock } from '#lib/workout/block.ts';
	import { freeRideLabel } from '#lib/ride/free-ride.svelte.ts';
	import { toasts } from '#lib/toast.svelte.ts';
	import { confirm } from '#lib/confirm.svelte.ts';
	import { banAsk } from '#lib/crew-flows.ts';
	import { pickStage, sourceLabel } from '#lib/channel/stage.ts';
	import { createRiders } from '#lib/channel/riders.svelte.ts';
	import { coachOf } from '#lib/channel/tick-session.ts';
	import { createSessionSounds } from '#lib/session/session-sounds.svelte.ts';
	import CheerLayer from '#lib/channel/CheerLayer.svelte';
	import CheerDeck from '#lib/channel/CheerDeck.svelte';
	import Jukebox from '#lib/channel/Jukebox.svelte';
	import { roadsideShown } from '#lib/channel/RoadsideDeck.svelte';
	import BoardToggle from '#lib/board/BoardToggle.svelte';
	import EmojiPicker from '#lib/emoji/EmojiPicker.svelte';
	import NowBarPopover from '#lib/nav/NowBarPopover.svelte';
	import { nowPanel } from '#lib/nav/now-panel.svelte.ts';
	import SmilePlus from '@lucide/svelte/icons/smile-plus';
	import Soundboard from '#lib/board/Soundboard.svelte';
	import ChannelStatus from '#lib/channel/ChannelStatus.svelte';
	import SessionLayers, {
		createSessionLayers,
	} from '#lib/session/SessionLayers.svelte';
	import { setChannelContext } from '#lib/channel/context.ts';
	import {
		channelContextValue,
		type ChannelShellProps,
	} from '#lib/channel/context-value.svelte.ts';
	import { readNotes, shouldRejoinVoice, tabId } from '#lib/channel/rejoin.ts';
	import { takeVoice, type VoiceIntent } from '#lib/channel/voice-intent.ts';
	import { stageSlot } from '#lib/channel/stage-slot.svelte.ts';
	import { modals } from '#lib/modals.svelte.ts';

	let props: ChannelShellProps = $props();

	// #173: the connection outlives this page — you stay in the channel while
	// you browse. Leaving is the rail's explicit button, never unmount.
	// svelte-ignore state_referenced_locally
	const connection = channelConnection.join(props.address);
	const live = connection.live;
	const av = connection.av;
	// Owned by the connection, not by this component (#521): the trainer and
	// what it has recorded outlive every navigation while you are in the
	// channel, and the ride's metrics keep one seq stream for the whole
	// session (#522).
	const profile = connection.profile;
	const recording = connection.recording;
	const rideCtl = connection.ride;
	// The rail's "voice is busy" link lands you IN the channel, not next to it
	// (#251): ?voice=1 auto-joins once on mount; join() is idempotent.
	if (page.url.searchParams.has('voice') && voiceUp(account.me)) void av.join();

	// A refresh puts you back in voice (#480), beside the click below. The
	// note this tab left behind says which channel and how recently; rejoin.ts
	// decides, and the mic comes back exactly as the rider left it — the
	// camera does not, because nothing here opens a capture device that was
	// already shut. Waits for the account: a reload is precisely the cold
	// start where avEnabled is not known yet at init.
	//
	// A click on this channel in the sidebar is the other way in (#2702): the
	// rider tapped it, so it joins, with the mic and a live camera carried
	// from the channel they left. Taken on every mount so a click whose page
	// never arrived cannot join a later one.
	let rejoinAsked = false;
	$effect(() => {
		if (rejoinAsked || !account.loaded) return;
		rejoinAsked = true;
		const clicked = takeVoice(props.address.key, Date.now());
		if (page.url.searchParams.has('voice')) return; // that mount is spoken for
		if (clicked) {
			if (voiceUp(account.me)) void joinClicked(clicked);
			return;
		}
		const back = shouldRejoinVoice({
			notes: readNotes(),
			tab: tabId(),
			// The note is keyed by the place (#2449).
			key: props.address.key,
			avEnabled: voiceUp(account.me),
			now: Date.now(),
		});
		if (back) void av.join({ mic: back.mic });
	});

	async function joinClicked(clicked: VoiceIntent) {
		await av.join(clicked.mic === undefined ? {} : { mic: clicked.mic });
		if (clicked.cam && av.status === 'live' && !av.camOn) await av.toggleCam();
	}

	// Space is push-to-talk while that mode is on — never while typing.

	// The channel's pack governs the cue mixer while you are here ('silent' =
	// visual cues only); leaving restores sound for the rest of the app.
	$effect(() => {
		if (props.soundPack === 'silent') {
			setMuted(true);
			return () => setMuted(false);
		}
	});

	// Roles change while you stand in the channel: the tick's roster carries the
	// new one, the page's fetched prop is frozen at open (rider report).
	const myRole = $derived(
		live.tick?.roster.find((rider) => rider.id === account.me?.id)?.role ??
			props.role,
	);
	// The session's coach drives it (#2438): whoever opened it, until they
	// hand it off. With none open — a done one included (#2596) — anyone here
	// may open one with a pick.
	const coach = $derived(coachOf(live.tick?.state));
	const canControl = $derived(coach ? coach === account.me?.id : true);
	// Managing the crew's playlists and calendar stays a crew role's, never
	// the session's: the tick carries the crew's word for it (#2438).
	const canManage = $derived(myRole === 'owner' || myRole === 'admin');

	// A confirm, not an undo (#1674, #2542): lifting a ban restores plain
	// membership and not the private channels it took, so an Undo promised a
	// restore it could not perform. The Members page's question, word for
	// word. Said once the server took it: a refused ban used to toast
	// "Banned" beside the refusal (audit 2026-09-09).
	async function ban(userId: string, name: string) {
		if (!(await confirm(banAsk(name)))) return;
		const ok = await props.onRole(userId, 'banned');
		if (ok !== false) toasts.push(`Banned ${name} from the crew.`);
	}
	// Who may ban whom is the Members page's rule (docs/SPEC.md): the crew's
	// owner and admins, never on the owner. Your own row drops it in
	// personMenu.
	function banOf(userId: string, name: string) {
		if (!canManage) return undefined;
		const role = (props.members ?? []).find((m) => m.id === userId)?.role;
		return role === 'owner' ? undefined : () => ban(userId, name);
	}
	// The coach hands the session to someone riding in it (#2636; SPEC's
	// roles), from the screen they ride on — a phone is given none of the
	// coach's controls. Never to a spectator or a free rider beside it: the
	// hub refuses, since joining is theirs to do (ADR-0059, #2829). Said by
	// the event line once the hub takes it.
	function handOffOf(userId: string, name: string) {
		if (!coach || coach !== account.me?.id || userId === coach) return;
		if (device.spectator) return;
		if (!riders.some((r) => r.id === userId && r.inSession)) return;
		return { name, onSelect: () => live.handOff(userId) };
	}

	const shared = $derived(connection.shared());
	const running = $derived(shared?.phase === 'running');
	const phase = $derived(
		shared?.phase === 'countdown'
			? ('countdown' as const)
			: shared?.phase === 'running' || shared?.phase === 'paused'
				? ('live' as const)
				: ('lounge' as const),
	);
	const segments = $derived(connection.segments());

	// The roster with live numbers on it, plus you and the block you are in —
	// one module, fed by ticks (riders.svelte.ts).
	// The HUD feed (ADR-0041, #1665): published from the channel, not the
	// Training place, so the floating window follows the ride to the Lounge,
	// and says what ChannelStatus would.
	$effect(() => {
		const phase = live.tick?.state.phase;
		const free = connection.freeRide;
		const session =
			phase === 'countdown' || phase === 'running' || phase === 'paused';
		// A free ride is a ride too (#2843) — unless the rider has joined the
		// session beside it, whose numbers are the ones that count.
		if (!session && !free.recording) return;
		const you = roster.you;
		// The roster says 0 for a heart rate nobody sends.
		const pulse = {
			cadence: you.cadence,
			heartRate: you.hr > 0 ? you.hr : undefined,
		};
		const fault =
			live.status !== 'live'
				? ('channel' as const)
				: rideCtl.fault
					? ('trainer' as const)
					: undefined;
		if (free.recording && !connection.joined()) {
			publishHud({
				watts: you.watts,
				...pulse,
				target: free.mode === 'watts' ? free.watts : 0,
				remaining: 0,
				elapsed: free.seconds,
				label: freeRideLabel(free.road),
				fault,
				road: free.road?.readout,
				speedKph: you.watts > 0 || free.road ? free.live.speedKph : 0,
				map: free.road
					? hudMap({ ...free.road, road: free.road.profile })
					: undefined,
			});
			return;
		}
		publishHud({
			watts: you.watts,
			...pulse,
			target: you.target,
			remaining: Math.max(
				0,
				(shared?.totalSeconds ?? 0) - (shared?.elapsed ?? 0),
			),
			label: shared?.workoutName || 'Session ride',
			block: hudBlock(roster.block),
			fault,
			// Slot 1's own readout, so the two never part (#3639).
			road: roster.block?.road,
			speedKph: roster.ridden
				? roster.ridden.mps * 3.6
				: you.watts > 0
					? recording.live.speedKph
					: 0,
			map: roster.ridden ? hudMap(roster.ridden) : undefined,
		});
	});

	const roster = createRiders({
		live,
		av,
		recording,
		myId: () => account.me?.id,
		myName: () => account.me?.displayName,
		myTarget: () => rideCtl.target,
		fallback: () => ({
			ftp: profile.current.ftp,
			kg: profile.current.kg,
			coach: coach === account.me?.id,
		}),
		running: () => running,
		shared: () => shared,
		bias: () => rideCtl.bias,
		segments: () => segments,
		workout: () => connection.workout(),
	});
	const riders = $derived(roster.riders);

	// ── One view, focus instead of layouts (#181 feedback) ───────────────────
	// The Metrics/Video/Media tabs are gone: tiles always fuse camera and
	// metrics, media lives in the panel/dock, and tapping a tile spotlights
	// that rider. Ephemeral by design — a focus is a glance, not a preference.
	let focusId = $state<string | null>(null);
	// The music is the call's, on a crew session's page too: a session has no
	// deck of its own (docs/SESSIONS.md).
	const music = $derived(channelConnection.call);
	const deck = $derived(music?.live.tick?.jukebox);
	// The stage's menu, named (#280): av knows the tracks, only this page
	// knows whose they are.
	// The jukebox video is a stage source, and it leads (#316): what everyone
	// is watching together belongs on the stage, never in a window pasted over
	// the cam grid. A rider who wants a share instead picks it.
	// A pool track is heard, not seen (#267): no picture, so no seat — offering
	// one drew a black tile the dock never flew into (#1141).
	// The player in its corner needs the place to stop short of it. A seat
	// changing hands is a frame without one: acting on that frame shrank the
	// room, which moved the picture, which freed the seat again.
	const noSeat = $derived(!!deck?.current && !stageSlot.seated);
	let cornered = $state(false);
	$effect(() => {
		if (!noSeat) {
			cornered = false;
			return;
		}
		const settled = setTimeout(() => (cornered = true), 400);
		return () => clearTimeout(settled);
	});

	const stageSources = $derived([
		...(deck?.current?.videoId
			? [
					{
						key: 'jukebox',
						kind: 'jukebox' as const,
						gen: deck.current.videoId,
						label: deck.current.title || 'the jukebox',
					},
				]
			: []),
		...av.stageSources.map((source) => {
			const rider = riders.find((candidate) => candidate.id === source.id);
			return {
				key: source.key,
				kind: source.kind,
				riderId: source.id,
				gen: String(source.gen),
				label: sourceLabel(source.kind, rider?.name, rider?.you),
			};
		}),
	]);
	const onStage = $derived(pickStage(stageSources, av.stagePick));

	// ── Sounds follow state (riders are not watching) ─────────────────────────
	// The cues themselves are session-sounds.svelte.ts; what stays here is the
	// ranking, because only this component can see all four sources at once.
	//
	// `down` (reconnecting or offline) and not `!== 'live'`: the first connect
	// of every channel entry passes through `connecting`, and a connection that
	// has not dropped must not announce that it came back.
	const faultKind = $derived(
		live.down
			? 'channel'
			: rideCtl.fault && connection.riding()
				? 'trainer'
				: av.status === 'reconnecting' || av.status === 'failed'
					? 'voice'
					: av.status === 'live' && av.micFault
						? 'mic'
						: null,
	);
	createSessionSounds({
		phase: () => shared?.phase,
		countdownRemaining: () => shared?.countdownRemaining,
		fault: () => faultKind,
		sprint: () => live.tick?.sprint ?? rideCtl.blockSprint,
		guard: () => rideCtl.guard,
		spiral: () => rideCtl.spiralActive,
		block: () => (running ? roster.block?.index : undefined),
		// For the legs in the session, never a rider on their own ride beside it.
		leadIn: () =>
			running && roster.you.inSession ? roster.block?.leadIn : undefined,
		cadenceSide: () =>
			running && roster.you.inSession
				? cadenceBand(roster.block, roster.you.cadence)?.side
				: undefined,
		game: () => live.tick?.game ?? null,
		me: () => account.me?.id,
		coach: () => coach,
		race: () => roster.race,
		startLine: () => live.tick?.startLine,
	});

	// TV mode and the picker are the session's layers (SessionLayers.svelte):
	// the context opens them, Escape below closes them.
	const layers = createSessionLayers();

	// ADR-0020: the shell keeps the state, the places render the surface.
	// `props` goes in as the reactive object, not as its values: the context's
	// getters read through it on access, which is what keeps a place live when
	// the page re-fetches members or the announcement. The warning is about
	// capturing a value here, and this captures the reference — proved by
	// context-value.svelte.test.ts rather than argued.
	// svelte-ignore state_referenced_locally
	setChannelContext(
		channelContextValue({
			props,
			connection,
			roster,
			segments: () => segments,
			phase: () => phase,
			canControl: () => canControl,
			canManage: () => canManage,
			myRole: () => myRole,
			stageSources: () => stageSources,
			onStage: () => onStage,
			focusId: () => focusId,
			setFocus: (id) => (focusId = id),
			openTv: () => (layers.tv = true),
			openPicker: (intent) =>
				layers.openPicker(intent, undefined, ownRoad(connection.freeRide.road)),
			banOf,
			handOffOf,
		}),
	);

	// The now bar's panels close with the channel's page.
	$effect(() => () => (nowPanel.open = null));
	// The ride sheet's Start a session and My own workout (#4616), answered
	// where the picker is: by the call's own shell, never a session's beside it.
	$effect(() => {
		const ask = nowPanel.picker;
		if (!ask || channelConnection.call?.address.key !== props.address.key)
			return;
		nowPanel.picker = null;
		const pick = ask.pick ?? undefined;
		if (ask.intent === 'ride')
			layers.openPicker('ride', pick, undefined, { opens: 'workouts' });
		else layers.openPicker('start', pick, ownRoad(connection.freeRide.road));
	});
	let pickerAt = $state<HTMLElement | null>(null);
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key !== 'Escape') return;
		// The topmost layer only (audit 2026-09-09): one Escape used to close
		// TV mode, the picker, the sheet and the tile focus all at once — and
		// the layout's drawer on top of them (#1625).
		// …and a Modal of its own (the summary, #1969) answers first.
		// The picker counts itself modal for the jukebox dock's sake — it is
		// this shell's own layer, so only a count ABOVE it means something is
		// stacked on top (#1974). It also answers Escape itself (#2513);
		// whichever runs first closes it and the other finds nothing to do.
		const mine = layers.setup.open ? 1 : 0;
		if (navDrawer.open || modals.open > mine) return;
		if (layers.tv) layers.tv = false;
		else if (layers.setup.open) layers.setup.open = false;
		else focusId = null;
	}}
/>

<!-- The sidebar is the layout's (one instance across navigation). The people,
     the jukebox and the cheers open as a sheet from the now bar. -->
<div class="bg-surface text-ink flex h-full overflow-hidden">
	<main class="relative flex min-w-0 flex-1 flex-col overflow-hidden">
		<SessionLayers
			{layers}
			{connection}
			{roster}
			{shared}
			{segments}
			{phase}
			placeName={props.name}
			crewName={props.crewName}
			code={props.code}
			onSchedule={props.onSchedule}
		/>
		<CheerLayer cheers={live.tick?.cheers} />
		<!-- The board floats over the channel and is dragged where the rider
		     wants it (#877); it plays whether or not it is on screen. -->
		<Soundboard
			fires={live.tick?.board}
			roster={live.tick?.roster}
			shifting={connection.shifting()}
			onFire={(clipId) => live.fireClip(clipId)}
			onStop={() => live.stopClip()}
		/>

		<ChannelStatus />

		<!-- The jukebox dock floats over this column's bottom-right and RMF
		     says nothing may cover the player — so the content reserves the
		     dock's footprint rather than the player sitting on live data.
		     Seated on the lounge's stage it is content, and needs no gutter.

		     No default for the height, on purpose (#1702): keepSize removes
		     --pane-jukebox-dock-h while the dock is hidden, which is every
		     track the dock does not show — a pool track (ADR-0015: heard, not
		     seen) or a muted mix. An absent variable makes the whole calc()
		     invalid, so the gutter falls back to 0 and goes with the player. A
		     default resurrected it: 332px of nothing on every place, and the
		     Chat place's h-full column wore it worst — its composer floated
		     that far up the pane.

		     Below md the player spans the phone beside the people button, and
		     a gutter the place scrolls through left the roadside deck under it
		     mid-scroll (#4185). There the place stops above the player
		     instead: its height, its corner's 1rem and a 1rem gap. -->
		<!-- The place's body: scrolls down, never sideways, and named so the
		     phone-width walk of the places can measure it (#1376). Not
		     page-body — the root layout's wraps this whole shell. -->
		<div
			data-testid="place-body"
			class="min-h-0 flex-1 overflow-y-auto {cornered
				? 'max-md:mb-[calc(var(--pane-jukebox-dock-h)+2rem)] md:pb-[calc(var(--pane-jukebox-dock-h)+1.5rem)]'
				: ''}"
		>
			{@render props.children()}
		</div>
	</main>
</div>

{#if nowPanel.open === 'music' && music}
	<NowBarPopover
		label="The jukebox"
		anchor={nowPanel.music}
		onclose={() => (nowPanel.open = null)}
	>
		<div class="p-3">
			<Jukebox
				jukebox={deck}
				send={music.live.jukebox}
				refusal={music.live.jukeboxRefusal}
				address={music.address}
				targetRpm={live.tick?.state?.targetRpm ?? 0}
				riding={connection.riding()}
			/>
		</div>
	</NowBarPopover>
{:else if nowPanel.open === 'react'}
	<NowBarPopover
		label="Cheers and the soundboard"
		anchor={nowPanel.react}
		onclose={() => (nowPanel.open = null)}
	>
		<!-- What you throw into the channel (#2722): never typing. While a
		     roadside deck is on screen, the cheers are its alone (#3941). -->
		<div class="flex flex-col gap-2 p-3">
			{#if !roadsideShown()}<CheerDeck
					onCheer={(key) => live.cheer(key)}
				/>{/if}
			<div class="flex gap-2">
				<BoardToggle />
				<button
					onclick={(e) => (pickerAt = pickerAt ? null : e.currentTarget)}
					aria-label="More reactions"
					aria-expanded={!!pickerAt}
					title="More reactions"
					class="border-muted/20 hover:border-muted/50 text-muted hover:text-ink flex min-h-11 w-11 shrink-0 items-center justify-center rounded border"
				>
					<SmilePlus size={18} />
				</button>
			</div>
		</div>
	</NowBarPopover>
{/if}
{#if pickerAt}
	<EmojiPicker
		anchor={pickerAt}
		quick={account.cheers}
		crewId={props.address.crew}
		onPick={(key) => {
			live.cheer(key);
			pickerAt = null;
		}}
		onClose={() => (pickerAt = null)}
	/>
{/if}
